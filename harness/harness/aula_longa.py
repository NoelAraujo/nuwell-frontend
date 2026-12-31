"""Aulas longas (10 a 40 slides) para modelos pequenos.

O harness decide a sequência de tipos e a disposição; o modelo preenche um slide por
chamada, com um esquema próprio. Nas contas, o modelo escolhe uma fórmula definida no
começo da aula e dá os valores; o resultado e as alternativas erradas vêm do SymPy.
Um slide que falha duas vezes é pulado e citado na mensagem final, sem perder os outros.
"""
import copy
import json
import random
import re
import sys
import textwrap
import time
from contextlib import nullcontext

from . import aula_ondas, sympy_local, tarefas
from .extensoes import cena3d

_S = {'type': 'string'}
_PEDE = re.compile(r'\b(1\d|2\d|3\d|40)\s+slides\b')
_TEMA = re.compile(r'\b(?:sobre|aula de|aula da|aula do)\s+(.+?)(?:[,.;:]|\s+(?:para|com|em)\s+|$)', re.I)
_ANIMADOS = {'cordas-vibrantes': 'Cordas vibrantes', 'ondas-sonoras': 'Ondas sonoras',
             'interferencia': 'Interferência'}
# Abertura e fechamento são fixos; o miolo repete este ciclo.
# 'valores', 'codigo', 'mapa', 'deducao' e 'desafios' não chamam o modelo: saem das fórmulas e do roteiro.
_CICLO = ('explicacao', 'visual', 'deducao', 'conta', 'caixa', 'valores', 'desafio', 'grafico',
          'experimento', 'tabela', 'conta', 'quiz', 'visual', 'codigo', 'votacao', 'desafios', 'explicacao', 'mapa')
_UMA_VEZ = {'mapa', 'desafios', 'experimento'}
# No roteiro pronto, o modelo só completa o que faltar.
# Sem quiz do modelo (costuma ter duas opções certas); o roteiro já traz os seus.
_CICLO_PRONTO = ('explicacao', 'votacao', 'caixa', 'desafio')
_POR_CAPITULO = 6


def disponivel(modelo):
    return modelo.lower().split('/')[-1].startswith('qwen')


def reconhecer(frase, pedido):
    f = tarefas._simples(frase)
    achado = _PEDE.search(f) or _PEDE.search(tarefas._simples(pedido))
    if not achado or not re.search(r'\b(crie|faca|monte|gere|preciso|quero|aula)\b', f):
        return None
    tema = _TEMA.search(frase) or _TEMA.search(pedido)
    if not tema:
        return None
    return {'total': int(achado[1]), 'tema': tema[1].strip()[:80], 'frase': frase}


def _obj(obrigatorios, **props):
    return {'type': 'object', 'required': list(obrigatorios), 'properties': props}


def _lista(item, minimo, maximo):
    return {'type': 'array', 'minItems': minimo, 'maxItems': maximo, 'items': item}


class Falha(ValueError):
    pass


def _txt(dados, campo, maximo, minimo=3):
    v = dados.get(campo)
    if not isinstance(v, str) or len(v.strip()) < minimo:
        raise Falha('Faltou o campo %s.' % campo)
    v = v.strip()
    if len(v) > maximo:
        raise Falha('O campo %s passou de %d caracteres. Encurte.' % (campo, maximo))
    return v


def _itens(dados, campo, minimo, maximo, tamanho):
    """Lista de textos; o que passar do tamanho é cortado na última palavra."""
    v = dados.get(campo)
    if not isinstance(v, list):
        raise Falha('Faltou a lista %s.' % campo)
    bons = [_cortar(i, tamanho) for i in v if isinstance(i, str) and i.strip()]
    if len(bons) < minimo:
        raise Falha('A lista %s precisa de %d itens ou mais.' % (campo, minimo))
    return bons[:maximo]


def _cortar(texto, tamanho):
    """Corta na última palavra inteira que couber."""
    texto = texto.strip()
    if len(texto) <= tamanho:
        return texto
    frases = re.match(r'(.{%d,}[.!?])(?:\s|$)' % (tamanho // 3), texto[:tamanho], re.S)
    if frases:
        return frases[1]
    return texto[:tamanho].rsplit(' ', 1)[0].rstrip(' ,;:')


_BASES = ({'m': 7, 's': 11, 'kg': 13, 'A': 17, 'K': 19}, {'m': 23, 's': 29, 'kg': 31, 'A': 37, 'K': 41})
_DERIVADAS = {'Hz': {'s': -1}, 'N': {'kg': 1, 'm': 1, 's': -2}, 'J': {'kg': 1, 'm': 2, 's': -2},
              'W': {'kg': 1, 'm': 2, 's': -3}, 'Pa': {'kg': 1, 'm': -1, 's': -2}, 'g': {'kg': 1},
              'cm': {'m': 1}, 'mm': {'m': 1}, 'km': {'m': 1}, 'ms': {'s': 1}, 'kHz': {'s': -1}, 'V': {
                  'kg': 1, 'm': 2, 's': -3, 'A': -1}, 'ohm': {'kg': 1, 'm': 2, 's': -3, 'A': -2}, 'C': {'A': 1, 's': 1}}


def _dimensao(unidade):
    """'kg/m' -> {'kg': 1, 'm': -1}. None quando a unidade não é reconhecida."""
    texto = str(unidade).strip().replace('²', '^2').replace('³', '^3').replace('Ω', 'ohm').replace('·', '*')
    if tarefas._simples(texto) in ('', 'adimensional', '-', '1', 'sem unidade', 'n/a', 'nenhuma'):
        return {}
    total, sinal = {}, 1
    for parte in re.split(r'([/* .])', texto):
        if parte == '/':
            sinal = -1
        elif parte.strip(' *.'):
            achado = re.fullmatch(r'\(?([A-Za-z]+)(?:\^?(-?\d))?\)?', parte)
            if not achado:
                return None
            nome, expoente = achado[1], int(achado[2] or 1) * sinal
            base = _DERIVADAS.get(nome) or ({nome: 1} if nome in _BASES[0] else None)
            if base is None:
                return None
            for chave, grau in base.items():
                total[chave] = total.get(chave, 0) + grau * expoente
    return total


def _unidades_batem(f):
    """Análise dimensional pelo SymPy: a razão fórmula/unidade do resultado não muda com as bases."""
    dims = [_dimensao(g['unidade']) for g in f['grandezas']]
    saida = _dimensao(f['unidade'])
    if saida is None or any(d is None for d in dims):
        return True
    razoes = []
    for bases in _BASES:
        def valor(d):
            v = 1.0
            for chave, grau in d.items():
                v *= bases[chave] ** grau
            return v
        r = sympy_local.calcular('avaliar', expressao=f['expressao'],
                                 matriz={g['simbolo']: valor(d) for g, d in zip(f['grandezas'], dims)})
        if not r['ok']:
            return False
        razoes.append(float(r['resultado']) / valor(saida))
    return abs(razoes[0] - razoes[1]) <= 1e-6 * abs(razoes[0])


def _formula(f):
    """O modelo costuma mandar "f = n*v/(2*L)" e listar a incógnita entre as grandezas."""
    expr = str(f['expressao']).split('=')[-1].strip().replace('π', 'pi').replace('^', '**')
    usados = set(re.findall(r'[A-Za-z_]\w*', expr)) - {'pi', 'sqrt', 'sin', 'cos', 'exp', 'log'}
    grandezas = [{**g, 'simbolo': g['simbolo'].strip()} for g in f['grandezas'] if g['simbolo'].strip() in usados]
    if not usados or usados != {g['simbolo'] for g in grandezas}:
        raise ValueError('símbolo sem grandeza declarada')
    incognita = str(f['incognita']).strip()
    if incognita in usados:
        raise ValueError('a incógnita aparece na própria fórmula')
    for g in grandezas:
        nome = tarefas._simples(g.get('significado', ''))
        if g['simbolo'].startswith('lam') and 'comprimento de onda' not in nome:
            raise ValueError('lam só pode ser o comprimento de onda')
    nova = {**f, 'expressao': expr, 'grandezas': grandezas, 'incognita': incognita}
    if not _unidades_batem(nova):
        raise ValueError('unidades incoerentes')
    return nova


def _bonito(valor, chave=''):
    """Fórmulas em texto corrido como o aluno lê; LaTeX, código e desenhos ficam intactos."""
    if chave in ('latex', 'codigo', 'mermaid', 'deducao', 'grafico', 'montagem', 'tikz', 'formas'):
        return valor
    if isinstance(valor, dict):
        return {k: _bonito(v, k) for k, v in valor.items()}
    if isinstance(valor, list):
        return [_bonito(v, chave) for v in valor]
    if isinstance(valor, str) and '$' not in valor and '\\' not in valor:
        valor = re.sub(r'\bsqrt\b\s*', '√', valor)
        valor = re.sub(r'(?<=[\w)])\s*(?<!\*)\*(?!\*)\s*(?=[\w(√])', '·', valor)
        return re.sub(r'\blam\b', 'λ', valor)
    return valor


def _contagem_errada(frases):
    """Corda presa nas duas pontas: o harmônico n tem n ventres e n+1 nós."""
    for f in frases:
        s = tarefas._simples(f)
        if 'tubo' in s:
            continue
        a = re.search(r'\b(\d) nos e (\d) ventres', s)
        b = re.search(r'\b(\d) ventres e (\d) nos\b', s)
        if (a and int(a[1]) != int(a[2]) + 1) or (b and int(b[2]) != int(b[1]) + 1):
            return f
        harmonico = re.search(r'\b(\d)\D{0,4}harmonico', s)
        ventres = re.search(r'\b(\d) ventres', s)
        if harmonico and ventres and harmonico[1] != ventres[1]:
            return f


def _constante(g):
    """g = 9,8 (ou 10) m/s² é da natureza: não se dobra nem vira coluna de tabela."""
    return g['simbolo'] == 'g' and 9.7 <= float(g['exemplo']) <= 10


def _num(valor):
    """Número como o aluno lê: até 4 algarismos significativos, com vírgula."""
    texto = '%.4g' % float(valor)
    if 'e' in texto:
        texto = ('%.2f' % float(valor)).rstrip('0').rstrip('.')
    return texto.replace('.', ',')


class Gerador:
    def __init__(self, cliente, cancelamento, modelo, plano, emitir):
        self.cliente, self.cancelamento, self.modelo = cliente, cancelamento, modelo
        self.plano, self.emitir = plano, emitir
        self.titulos, self.formulas, self.pulados = [], [], []
        self.usos, self.valores_feitos, self.codigos_feitos = 0, 0, 0
        self.reprovadas, self.repetidos = [], set()
        self.tempos = {}
        self.visuais = self._catalogo(plano['tema'])
        self.deducoes = 0
        self.usados = []

    # ---------- chamadas ----------
    def pedir(self, formato, instrucao, contexto, erro=None, temperatura=None):
        sistema = ('Você é professor e escreve slides de aula em português do Brasil, para o ensino médio. '
                   'Frases curtas e corretas. Responda somente com o JSON do esquema. ' + instrucao)
        if erro:
            sistema += ' A tentativa anterior falhou: %s Corrija.' % str(erro)[:300]
        # Folga maior que a de precisao._json: o planejamento com fórmulas passa de 900 tokens.
        corpo = {'model': self.modelo, 'format': formato, 'think': False,
                 'options': {'temperature': temperatura if temperatura is not None else 0.4 if erro else 0.2,
                             'num_predict': 1800},
                 'messages': [{'role': 'system', 'content': sistema}, {'role': 'user', 'content': contexto}]}
        texto = ''.join((p.get('message') or {}).get('content') or ''
                        for p in self.cliente.chat(corpo, self.cancelamento))
        try:
            achado = json.loads(texto)
        except ValueError:
            return {}
        return achado if isinstance(achado, dict) else {}

    def tentar(self, nome, formato, instrucao, contexto, montar):
        erro = None
        for _ in range(2):
            self.cancelamento.conferir()
            inicio = time.perf_counter()
            dados = self.pedir(formato, instrucao, contexto, erro)
            self.tempos.setdefault(nome, []).append(time.perf_counter() - inicio)
            try:
                if not dados:
                    raise Falha('A resposta não veio em JSON completo; escreva menos.')
                return montar(dados)
            except (Falha, ValueError, KeyError, TypeError) as falha:
                erro = falha
                print('aula_longa: %s recusado: %s' % (nome, falha), file=sys.stderr)
        self.pulados.append('%s (%s)' % (nome, str(erro)[:120]))
        return None

    def _catalogo(self, tema):
        """Peças e cenas 3D do catálogo que combinam com as palavras do tema."""
        achados = {}
        for palavra in re.findall(r'[a-z]{4,}', tarefas._simples(tema)):
            try:
                resumo = cena3d.chamar('catalogo', {'busca': palavra.rstrip('s')})['resumo']
            except ValueError:
                continue
            for ident, nome in re.findall(r'\b((?:fis|mec|opt|cam|mat|ele)-[a-z0-9-]+) \(([^)]*)\)', resumo):
                achados.setdefault(ident, nome)
        return dict(list(achados.items())[:8])

    # ---------- começo da aula ----------
    def preparar(self):
        tema = self.plano['tema']
        formato = _obj(['capitulos', 'formulas'], capitulos=_lista(_S, 5, 5), formulas=_lista(_obj(
            ['nome', 'situacao', 'expressao', 'incognita', 'unidade', 'grandezas'], nome=_S, situacao=_S,
            expressao=_S, incognita=_S, unidade=_S, grandezas=_lista(_obj(['simbolo', 'significado', 'unidade', 'exemplo'], simbolo=_S,
                                              significado=_S, unidade=_S, exemplo={'type': 'number'}), 1, 4)), 2, 5))

        def montar(d):
            capitulos = _itens(d, 'capitulos', 4, 5, 60)
            if any('formula' in tarefas._simples(c) for c in capitulos) and 'capitulos' not in self.repetidos:
                self.repetidos.add('capitulos')
                raise Falha('Os capítulos são assuntos (ex.: reflexão, nós e ventres, aplicações), não fórmulas.')
            boas = []
            for f in d.get('formulas') or []:
                try:
                    f = _formula(f)
                    nomes = [g['simbolo'] for g in f['grandezas']]
                    valores = {g['simbolo']: g['exemplo'] for g in f['grandezas']}
                    r = sympy_local.calcular('avaliar', expressao=f['expressao'], matriz=valores)
                    repetida = any(f['expressao'].replace(' ', '') == b['expressao'].replace(' ', '') for b in boas)
                    if r['ok'] and len(set(nomes)) == len(nomes) and not repetida:
                        boas.append(f)
                except (KeyError, TypeError, AttributeError, ValueError):
                    continue
            if not boas:
                raise Falha('Nenhuma fórmula pôde ser calculada: use nomes simples (v, L, n, f, T, mu, lam) e '
                            'declare em grandezas todos os símbolos da expressão.')
            return capitulos, boas

        saida = self.tentar('roteiro', formato, (
            'Planeje a aula: cinco capítulos curtos, em ordem didática (são assuntos, não nomes de fórmulas), e '
            'as fórmulas corretas do tema. Em cada fórmula, situacao é uma frase SEM números que descreve o caso '
            'exato em que ela vale (ex.: "Uma corda de violão vibra presa nas duas pontas."), expressao é só o lado direito em sintaxe Python (ex.: "n*v/(2*L)"), incognita é o símbolo '
            'calculado, as fórmulas são diferentes entre si, e grandezas lista TODOS os símbolos da expressão com unidade do SI e um exemplo numérico '
            'realista. Para velocidade use v; "lam" é só o comprimento de onda.'), 'Tema: %s.' % tema, montar)
        if not saida:
            raise ValueError('O modelo não conseguiu planejar a aula: %s' % '; '.join(self.pulados))
        capitulos, self.formulas = saida
        return capitulos

    def contexto(self, capitulo, extra=''):
        texto = 'Tema da aula: %s. Parte atual: %s.' % (self.plano['tema'], capitulo)
        if self.titulos:
            texto += ' Títulos já usados (não repita o assunto): %s.' % '; '.join(self.titulos[-10:])
        texto += ' Fórmulas corretas: %s.' % '; '.join(
            '%s: %s = %s' % (f['nome'], f['incognita'], f['expressao']) for f in self.formulas)
        return texto + (' ' + extra if extra else '')

    def revisar(self, frases):
        """Recusa o slide se o modelo, sem pensar, apontar uma afirmação errada (medido: 7/8, 0,8 s)."""
        errada = _contagem_errada(frases)
        if errada:
            self.reprovadas.append(errada)
            raise Falha('Numa corda presa, o harmônico n tem n ventres e n+1 nós.')
        formato = _obj(['avaliacoes'], avaliacoes=_lista(_obj(
            ['justificativa', 'correta'], justificativa=_S, correta={'type': 'boolean'}), len(frases), len(frases)))
        inicio = time.perf_counter()
        d = self.pedir(formato, 'Agora você é revisor de Física: para cada frase numerada, na ordem, justifique em '
                       'poucas palavras e diga se ela está correta.',
                       'Tema: %s.\n%s' % (self.plano['tema'], '\n'.join(
                           '%d. %s' % (i + 1, f) for i, f in enumerate(frases))), temperatura=0)
        self.tempos.setdefault('revisao', []).append(time.perf_counter() - inicio)
        for frase, a in zip(frases, d.get('avaliacoes') or []):
            if isinstance(a, dict) and a.get('correta') is False:
                self.reprovadas.append(frase)
                raise Falha('A frase "%s" está errada: %s' % (frase, str(a.get('justificativa'))[:150]))

    # ---------- slides ----------
    def titulo(self, d):
        titulo = _cortar(_txt(d, 'titulo', 400).split(':')[-1] if len(str(d.get('titulo'))) > 55
                         else _txt(d, 'titulo', 400), 55)
        # Sem preposição solta no fim depois do corte.
        titulo = re.sub(r'(?:\s+(?:a|o|e|de|da|do|em|na|no|para|com|entre))+$', '', titulo)
        titulo = _bonito(titulo[:1].upper() + titulo[1:])
        chave = tarefas._simples(titulo)
        if chave in (tarefas._simples(x) for x in self.titulos) and chave not in self.repetidos:
            self.repetidos.add(chave)
            raise Falha('O título "%s" já foi usado; escreva outro, sobre o ponto específico deste slide.' % titulo)
        return titulo

    def _slide(self, projeto, categoria, titulo, blocos, colunas=(1,), areas=None, linhas=None):
        slide = projeto._criar_slide(categoria)
        projeto._adicionar('titulo', {'titulo': titulo, 'semSubtitulo': True})
        for tipo, dados in blocos:
            projeto._adicionar(tipo, _bonito(dados))
        # Slide só de texto sobra muito espaço: letra maior.
        if all(tipo in ('texto', 'lista', 'caixa') for tipo, _ in blocos):
            slide['d']['escalaTexto'] = 1.3
        ids = [b['i'] for b in slide['blocos']]
        corpo = ids[1:]
        if areas is None:
            areas = [[n] * len(colunas) for n in corpo]
        else:
            areas = [[corpo[k] for k in linha] for linha in areas]
        pesos = linhas or [1] * len(areas)
        slide['g'].update(colunas=list(colunas), areas=[[ids[0]] * len(colunas)] + areas + [['.'] * len(colunas)],
                          linhas=[1.25] + [round(8.25 * p / sum(pesos), 3) for p in pesos] + [0.5], rolagem=False)
        self.titulos.append(titulo)
        return slide

    def abertura(self, projeto, capitulos):
        formato = _obj(['titulo', 'subtitulo'], titulo=_S, subtitulo=_S)

        def montar(d):
            estilo = 'cordas-vibrantes' if re.search(r'cord|estacion|som|music', tarefas._simples(
                self.plano['tema'])) else 'interferencia'
            slide = projeto._criar_slide('Capa')
            projeto._adicionar('dinamico', {'estilo': estilo, 'paleta': 'aurora', 'titulo': _txt(d, 'titulo', 50),
                                            'subtitulo': _txt(d, 'subtitulo', 90)})
            slide['g'].update(colunas=[1], areas=[[slide['blocos'][0]['i']]], linhas=[1], rolagem=False)
            self.titulos.append(d['titulo'])
            return True

        self.tentar('abertura', formato, 'Escreva o título (até 40 caracteres) e o subtítulo da capa.',
                    'Tema: %s.' % self.plano['tema'], montar)
        self._slide(projeto, 'Roteiro', 'O que vamos ver', [
            ('lista', {'itens': capitulos, 'ordenada': True})])

    def explicacao(self, projeto, capitulo):
        formato = _obj(['titulo', 'texto', 'topicos'], titulo=_S, texto=_S, topicos=_lista(_S, 3, 3))

        def montar(d):
            titulo, texto = self.titulo(d), _cortar(_txt(d, 'texto', 600, 40), 340)
            topicos = _itens(d, 'topicos', 3, 3, 120)
            self.revisar([texto] + topicos)
            self._slide(projeto, 'Explicação', titulo, [
                ('texto', {'texto': texto}), ('lista', {'itens': topicos})], linhas=[3, 5])
            return True

        return self.tentar('explicacao', formato, 'Explique uma ideia: texto de até duas frases (menos de 280 '
                           'caracteres) e três tópicos curtos.', self.contexto(capitulo), montar)

    def caixa(self, projeto, capitulo):
        formato = _obj(['titulo', 'destaque', 'itens'], titulo=_S, destaque=_S, itens=_lista(_S, 3, 3))

        def montar(d):
            destaque, itens = _cortar(_txt(d, 'destaque', 400, 20), 220), _itens(d, 'itens', 3, 3, 110)
            titulo = self.titulo(d)
            self.revisar([destaque] + itens)
            self._slide(projeto, 'Ideia-chave', titulo, [('caixa', {
                'titulo': 'Guarde isto', 'texto': destaque, 'conteudo': [
                    {'tipo': 'texto', 'texto': destaque},
                    {'tipo': 'lista', 'ordenada': False, 'estrutura': [{'texto': i} for i in itens]}]})])
            return True

        return self.tentar('caixa', formato, 'Uma ideia-chave ou definição (destaque, até 180 caracteres) e três '
                           'consequências curtas.', self.contexto(capitulo), montar)

    def tabela(self, projeto, capitulo):
        formato = _obj(['titulo', 'cabecalhos', 'linhas'], titulo=_S, cabecalhos=_lista(_S, 3, 3),
                       linhas=_lista(_lista(_S, 3, 3), 3, 4))

        def montar(d):
            cab = _itens(d, 'cabecalhos', 3, 3, 25)
            linhas = [[_cortar(str(c), 80) for c in linha] for linha in d.get('linhas') or []
                      if isinstance(linha, list) and len(linha) == 3][:4]
            if len(linhas) < 3:
                raise Falha('A tabela precisa de 3 linhas com 3 colunas.')
            self._slide(projeto, 'Comparação', self.titulo(d), [('tabela', {
                'cabecalhos': cab, 'linhas': linhas, 'estilo': {'alinhamento': 'center', 'zebra': True}})])
            return True

        return self.tentar('tabela', formato, 'Uma tabela comparativa de 3 colunas e 3 linhas, com células curtas, '
                           'sem LaTeX.', self.contexto(capitulo), montar)

    def visual(self, projeto, capitulo):
        opcoes = [o for o in self.visuais if self.usados.count(o) < 2
                  and not ('tubo' in tarefas._simples(capitulo) and o.endswith('estacionaria'))] or list(_ANIMADOS)
        formato = _obj(['titulo', 'visual', 'harmonico', 'observe'], titulo=_S,
                       visual={'type': 'string', 'enum': opcoes}, harmonico={'type': 'integer'}, observe=_S)
        nomes = '; '.join('%s = %s' % (o, self.visuais.get(o) or _ANIMADOS.get(o)) for o in opcoes)

        def montar(d):
            ident = d.get('visual')
            if ident not in opcoes:
                raise Falha('Escolha um visual da lista.')
            titulo, observe = self.titulo(d), _cortar(_txt(d, 'observe', 600, 15), 190)
            self.revisar([observe])
            if ident in _ANIMADOS:
                self._slide(projeto, 'Visual', titulo, [('dinamico', {
                    'estilo': ident, 'paleta': 'oceano', 'titulo': _ANIMADOS[ident], 'subtitulo': observe})])
            else:
                n = d.get('harmonico') if isinstance(d.get('harmonico'), int) else 2
                n = min(6, max(1, n))
                if ident.endswith('estacionaria'):
                    observe = ('Corda presa nas duas pontas, %d.º harmônico: %d %s e %d nós, contando as pontas.'
                               % (n, n, 'ventre' if n == 1 else 'ventres', n + 1))
                    titulo = 'Corda vibrando: %d.º harmônico' % n
                if '-cena-' in ident:
                    dados = {'cena': ident}
                else:
                    peca = {'id': 'peca', 'peca': ident, 'x': 0, 'y': 0,
                            'params': {'n': n} if ident.endswith('estacionaria') else {}}
                    dados = {'cena': '', 'montagem': {'pecas': [peca], 'marcas': [], 'etapas': [
                        {'nome': 'Observe', 'nota': observe, 'params': {},
                         'vista': {'giro': -8, 'inclinacao': 80, 'zoom': 220}}]}}
                self._slide(projeto, 'Visual 3D', titulo, [('cena3d', dados), ('texto', {'texto': observe})],
                            linhas=[7.4, 1.4])
            self.usados.append(ident)
            return True

        return self.tentar('visual', formato, 'Escolha o visual que ilustra esta parte e diga o que observar. '
                           'harmonico vai de 1 a 6. Visuais: ' + nomes, self.contexto(capitulo), montar)

    def grafico(self, projeto, capitulo):
        formato = _obj(['titulo', 'expressao', 'observe'], titulo=_S, expressao=_S, observe=_S)

        def montar(d):
            expr = _txt(d, 'expressao', 80, 1)
            r = sympy_local.calcular('simplificar', expressao=expr)
            if not r['ok'] or set(re.findall(r'[A-Za-z_]+', expr)) - {'x', 'sin', 'cos', 'pi', 'exp', 'sqrt'}:
                raise Falha('expressao deve depender só de x, com sin, cos e pi. Ex.: "sin(2*pi*x)".')
            latex = sympy_local.calcular('expandir', expressao=expr)['entrada_latex']
            titulo, observe = self.titulo(d), _cortar(_txt(d, 'observe', 600, 15), 190)
            self.revisar([observe])
            self._slide(projeto, 'Gráfico', titulo, [
                ('texto', {'texto': observe}),
                ('equacao', {'latex': 'y = ' + latex, 'grafico': {'ativo': True, 'xMin': 0, 'xMax': 2}})],
                linhas=[1.6, 7.2])
            return True

        return self.tentar('grafico', formato, 'Dê a forma de uma onda no espaço, y em função de x, para desenhar '
                           'de 0 a 2 (ex.: "sin(3*pi*x)"), e diga o que observar.', self.contexto(capitulo), montar)

    def _impar(self, formula):
        expr = formula['expressao'].replace(' ', '')
        return bool(re.search(r'\bn\b', expr)) and '2*n' not in expr and bool(re.search(r'\(4\*|/4\b', expr))

    def _proxima(self):
        """Fórmula e valores da vez: a mesma fórmula volta com outros números."""
        indice, volta = self.usos % len(self.formulas), self.usos // len(self.formulas)
        self.usos += 1
        formula = self.formulas[indice]
        valores = {}
        for g in formula['grandezas']:
            v = g['exemplo']
            if g['simbolo'] == 'n':
                v = (int(v) + volta - 1) % 5 + 1
                if self._impar(formula):
                    v = 2 * v - 1
            elif volta and not _constante(g):
                v = float('%.3g' % (v * (2, 0.5, 1.5)[(volta - 1) % 3]))
                v = int(v) if v == int(v) else v
            valores[g['simbolo']] = v
        return formula, valores

    def _calcular(self, formula, valores):
        r = sympy_local.calcular('avaliar', expressao=formula['expressao'], matriz=valores)
        if not r['ok']:
            raise Falha(r['erro'])
        return r

    def _unidade(self, texto):
        texto = str(texto).strip()[:12]
        return '' if tarefas._simples(texto) in ('adimensional', '-', '1', 'sem unidade') else texto

    def _enunciado(self, formula, valores):
        # Dados escritos pelo harness: o enunciado não pode divergir da conta.
        dados = '; '.join(('%s = %s %s' % (g['significado'].lower(), _num(valores[g['simbolo']]),
                                           self._unidade(g['unidade']))).strip() for g in formula['grandezas'])
        situacao = str(formula.get('situacao') or '').strip()
        if not situacao or re.search(r'\d', situacao):
            situacao = 'Considere o caso abaixo.'
        situacao = situacao.rstrip('.') + '.'
        return '%s Dados: %s. Calcule: %s.' % (_cortar(situacao, 160), dados, formula['nome'].lower())

    def _latex_alvo(self, formula):
        alvo = formula['incognita']
        if alvo == 'lam':
            return '\\lambda'
        base, _, indice = alvo.partition('_')
        return base + ('_{%s}' % indice if indice else '')

    def conta(self, projeto, capitulo, indice=None):
        if indice is None:
            formula, valores = self._proxima()
        else:
            formula = self.formulas[indice]
            valores = {g['simbolo']: g['exemplo'] for g in formula['grandezas']}
        r = self._calcular(formula, valores)
        alvo, unidade = self._latex_alvo(formula), self._unidade(formula['unidade'])
        final = _num(r['resultado']).replace(',', '{,}') + ('\\ \\text{%s}' % unidade if unidade else '')
        passos = [{'nome': 'Fórmula', 'latex': '%s = \\alvo{%s}' % (alvo, r['formula_latex'])},
                  {'nome': 'Substituir', 'latex': '%s = \\alvo{%s}' % (alvo, r['latex'])},
                  {'nome': 'Resultado', 'latex': '%s = \\boxed{%s}' % (alvo, final)}]
        corpo = ' \\\\\n'.join('&' + p['latex'].replace('\\alvo{', '{') for p in passos)
        self._slide(projeto, 'Exemplo resolvido', _cortar('Exemplo: ' + formula['nome'].lower(), 60), [
            ('texto', {'texto': self._enunciado(formula, valores)}),
            ('equacao', {'latex': '\\begin{aligned}\n' + corpo + '\n\\end{aligned}', 'tamanho': 40,
                         'deducao': {'ativo': True, 'modo': 'conta', 'nota': 'termo', 'passos': passos}})],
            linhas=[2.2, 6.4])

    def desafio(self, projeto, capitulo):
        formula, valores = self._proxima()
        resposta = float(self._calcular(formula, valores)['resultado'])
        unidade = self._unidade(formula['unidade'])
        certa = ('%s %s' % (_num(resposta), unidade)).strip()
        opcoes = []
        for fator in (2, 0.5, 4, 0.25, 1.5):
            opcao = ('%s %s' % (_num(resposta * fator), unidade)).strip()
            if opcao != certa and opcao not in opcoes:
                opcoes.append(opcao)
        opcoes = opcoes[:3] + [certa]
        random.Random(certa + formula['nome']).shuffle(opcoes)
        self._slide(projeto, 'Desafio', _cortar('Desafio: ' + formula['nome'].lower(), 60), [('atividade', {
            'modalidade': 'quiz', 'titulo': 'Sua vez', 'pergunta': self._enunciado(formula, valores),
            'opcoes': opcoes, 'indiceCorreto': opcoes.index(certa), 'durationSeconds': 120})])

    def valores(self, projeto, capitulo):
        """Tabela com gráfico: varia a primeira grandeza (n, se houver) e calcula no SymPy."""
        if self.valores_feitos >= len(self.formulas):
            return self.explicacao(projeto, capitulo)
        formula = self.formulas[self.valores_feitos]
        self.valores_feitos += 1
        grandezas = formula['grandezas']
        variaveis = [g for g in grandezas if not _constante(g)] or grandezas
        varia = next((g for g in variaveis if g['simbolo'] == 'n'), variaveis[-1])
        nome, base = varia['simbolo'], varia['exemplo']
        linhas = []
        impar = nome == 'n' and self._impar(formula)
        for k in ((1, 3, 5, 7, 9) if impar else (1, 2, 3, 4, 5)):
            valores = {g['simbolo']: g['exemplo'] for g in grandezas}
            valores[nome] = k if nome == 'n' else float('%.3g' % (base * k))
            linhas.append([_num(valores[nome]), _num(self._calcular(formula, valores)['resultado'])])
        def rotulo(texto, unidade, simbolo):
            if len(texto) > 22:
                texto = simbolo.replace('mu', 'μ').replace('lam', 'λ').replace('rho', 'ρ')
            return texto + (' (%s)' % unidade if unidade else '')
        cab = [rotulo(varia['significado'], self._unidade(varia['unidade']), nome),
               rotulo(formula['incognita'], self._unidade(formula['unidade']), formula['incognita'])]
        fixos = '; '.join(('%s = %s %s' % (g['significado'].lower(), _num(g['exemplo']),
                                           self._unidade(g['unidade']))).strip() for g in grandezas if g is not varia)
        self._slide(projeto, 'Valores', _cortar('Como varia: ' + formula['nome'].lower(), 60), [
            ('tabela', {'cabecalhos': cab, 'linhas': linhas, 'estilo': {'alinhamento': 'center', 'zebra': True},
                        'grafico': {'ativo': True, 'visao': 'ambos', 'tipo': 'barras', 'colunaX': 0,
                                    'series': [1], 'mostrarValores': True, 'proporcaoPainel': 50}}),
            ('texto', {'texto': 'Valores fixos: %s.' % fixos if fixos else 'Valores calculados pelo SymPy.'})],
            linhas=[7.4, 1.4])

    def codigo(self, projeto, capitulo):
        if self.codigos_feitos >= len(self.formulas):
            return self.caixa(projeto, capitulo)
        formula = self.formulas[-1 - self.codigos_feitos]
        self.codigos_feitos += 1
        linhas = ['from math import sqrt, pi, sin, cos, exp, log', '']
        linhas += ['%s = %s  # %s %s' % (g['simbolo'], g['exemplo'], g['significado'].lower(),
                                          self._unidade(g['unidade'])) for g in formula['grandezas']]
        alvo = re.sub(r'\W', '', formula['incognita']) or 'resultado'
        linhas += ['', '%s = %s' % (alvo, formula['expressao']), 'print(%s)' % alvo]
        self._slide(projeto, 'Código', _cortar('Em Python: ' + formula['nome'].lower(), 60), [
            ('codigo', {'codigo': '\n'.join(linhas), 'linguagem': 'python', 'numeracao': True})])

    def mapa(self, projeto, capitulo):
        limpo = lambda s: '<br/>'.join(textwrap.wrap(re.sub(r'[\[\]{}()"<>|]', '', s), 18))
        fonte = 'graph TD\nA["%s"]' % limpo(self.plano['tema'].capitalize())
        for i, c in enumerate(self.capitulos):
            fonte += '\nA --> C%d["%s"]' % (i, limpo(c))
        self._slide(projeto, 'Mapa', 'Onde estamos', [
            ('figura', {'imagem': '', 'mermaid': fonte, 'alt': 'Mapa da aula', 'legenda': 'Mapa da aula',
                        'estiloLegenda': 'nenhuma'})])

    def pronto(self, projeto, pagina):
        """Slide já montado (roteiro pronto): entra como está, sem chamar o modelo."""
        self._slide(projeto, pagina['categoria'], pagina['titulo'], pagina['blocos'], colunas=pagina['colunas'],
                    areas=pagina['areas'], linhas=pagina['linhas'])

    def secao(self, projeto, numero):
        slide = projeto._criar_slide('Parte %d' % numero)
        projeto._adicionar('vazado', {
            'texto': 'PARTE %d' % numero,
            'fundo': {'tipo': 'gradiente', 'gradiente': {'inicio': aula_ondas.AZUL, 'fim': aula_ondas.ROXO,
                                                        'angulo': 20}},
            'visual': {'familia': 'cartaz', 'peso': 900, 'espacamento': 0.02, 'tamanho': 30, 'largura': 0.95},
            'veu': {'cor': '#0b1020', 'opacidade': 1}})
        slide['g'].update(colunas=[1], areas=[[slide['blocos'][0]['i']]], linhas=[1], rolagem=False)

    def _isolar(self, formula):
        """Isola uma grandeza no SymPy e confere voltando ao valor do exemplo."""
        valores = {g['simbolo']: g['exemplo'] for g in formula['grandezas']}
        saida = float(self._calcular(formula, valores)['resultado'])
        equacao = '%s = %s' % (formula['incognita'], formula['expressao'])
        for g in reversed(formula['grandezas']):
            alvo = g['simbolo']
            if alvo == 'n' or _constante(g):
                continue
            r = sympy_local.calcular('resolver', expressao=equacao, variavel=alvo)
            isolada = str(r.get('resultado') or '')[1:-1]
            if not r['ok'] or not isolada or ', ' in isolada:
                continue
            dados = {k: v for k, v in valores.items() if k != alvo}
            dados[formula['incognita']] = saida
            conferida = sympy_local.calcular('avaliar', expressao=isolada, matriz=dados)
            if conferida['ok'] and abs(float(conferida['resultado']) - valores[alvo]) <= 1e-6 * abs(valores[alvo]):
                return g, isolada, dados, conferida

    def deducao(self, projeto, capitulo):
        while self.deducoes < len(self.formulas):
            formula = self.formulas[self.deducoes]
            self.deducoes += 1
            achado = self._isolar(formula)
            if not achado:
                continue
            g, isolada, dados, r = achado
            latex = lambda texto: re.sub(r'\blam\b', r'\\lambda', texto)
            alvo = self._latex_alvo({'incognita': g['simbolo']})
            alvo = '\\mu' if alvo == 'mu' else alvo
            unidade = self._unidade(g['unidade'])
            final = _num(r['resultado']).replace(',', '{,}') + ('\\ \\text{%s}' % unidade if unidade else '')
            original = self._calcular(formula, {x['simbolo']: x['exemplo'] for x in formula['grandezas']})
            passos = [
                ('Partimos de', '%s = %s' % (self._latex_alvo(formula), latex(original['formula_latex'])),
                 formula['nome'] + '.'),
                ('Isolamos', '%s = %s' % (alvo, latex(r['formula_latex'])),
                 'Deixamos %s sozinho de um lado.' % g['significado'].lower()),
                ('Substituímos', '%s = %s' % (alvo, latex(r['latex'])), 'Com os valores conhecidos.'),
                ('Resultado', '%s = \\boxed{%s}' % (alvo, final), 'Volta ao valor de partida: confere.')]
            self._slide(projeto, 'Dedução', _cortar('Isolando: ' + g['significado'].lower(), 55),
                        [aula_ondas.deducao(passos)])
            return
        return self.conta(projeto, capitulo)

    def desafios(self, projeto, capitulo):
        itens = []
        for _ in range(2):
            formula, valores = self._proxima()
            resposta = _num(self._calcular(formula, valores)['resultado'])
            solucao = ('%s = %s %s' % (formula['incognita'], resposta, self._unidade(formula['unidade']))).strip()
            itens.append({'texto': self._enunciado(formula, valores), 'solucao': _bonito(solucao)})
        self._slide(projeto, 'Desafios', 'Resolva e depois confira', [
            ('lista', {'itens': [i['texto'] for i in itens], 'estrutura': itens, 'ordenada': True,
                       'estiloNumero': 'a)'})])

    def experimento(self, projeto, capitulo):
        formato = _obj(['titulo', 'passos', 'pergunta', 'seguranca'], titulo=_S, passos=_lista(_S, 3, 3),
                       pergunta=_S, seguranca=_S)

        def montar(d):
            passos = _itens(d, 'passos', 3, 3, 70)
            pergunta, seguranca = _txt(d, 'pergunta', 180, 10), _cortar(_txt(d, 'seguranca', 300, 10), 110)
            titulo = self.titulo(d)
            self.revisar(passos + [seguranca])
            self._slide(projeto, 'Experimento', titulo, [
                aula_ondas.lista(passos, 'Passo a passo', ordenada=True),
                aula_ondas.atividade('resposta-aberta', 'Resultado do grupo', pergunta, 300, maxCaracteres=400),
                ('relogio', {'modo': 'cronometro', 'titulo': 'Tempo do grupo', 'duracaoSegundos': 300}),
                aula_ondas.caixa('Segurança', seguranca, estilo='alerta')],
                colunas=(1.4, 1), areas=[[0, 1], [3, 2]], linhas=(1.5, 1.2))
            return True

        return self.tentar('experimento', formato, 'Um experimento simples e seguro, com material de casa: três '
                           'passos curtos, uma pergunta de observação e um aviso de segurança.',
                           self.contexto(capitulo), montar)

    def votacao(self, projeto, capitulo):
        formato = _obj(['titulo', 'pergunta', 'opcoes'], titulo=_S, pergunta=_S, opcoes=_lista(_S, 3, 3))

        def montar(d):
            self._slide(projeto, 'Previsão', self.titulo(d), [('atividade', {
                'modalidade': 'votacao', 'titulo': 'O que você acha?', 'pergunta': _txt(d, 'pergunta', 220, 10),
                'opcoes': _itens(d, 'opcoes', 3, 3, 90), 'durationSeconds': 60})])
            return True

        return self.tentar('votacao', formato, 'Uma pergunta de previsão ou opinião, para a turma votar antes da '
                           'explicação, com três opções.', self.contexto(capitulo), montar)

    def quiz(self, projeto, capitulo):
        formato = _obj(['titulo', 'pergunta', 'certa', 'erradas'], titulo=_S, pergunta=_S, certa=_S,
                       erradas=_lista(_S, 3, 3))

        def montar(d):
            certa = _txt(d, 'certa', 90, 1)
            erradas = [e for e in _itens(d, 'erradas', 3, 3, 90) if tarefas._simples(e) != tarefas._simples(certa)]
            if len(set(erradas)) != 3:
                raise Falha('As três alternativas erradas precisam ser diferentes entre si e da certa.')
            opcoes = erradas + [certa]
            random.Random(certa).shuffle(opcoes)
            titulo, pergunta = self.titulo(d), _txt(d, 'pergunta', 220, 10)
            self.revisar(['%s Resposta: %s' % (pergunta, certa)])
            self._slide(projeto, 'Quiz', titulo, [('atividade', {
                'modalidade': 'quiz', 'titulo': 'Conceito', 'pergunta': pergunta,
                'opcoes': opcoes, 'indiceCorreto': opcoes.index(certa), 'durationSeconds': 60})])
            return True

        return self.tentar('quiz', formato, 'Uma pergunta conceitual, sem contas, com uma alternativa certa e três '
                           'erradas plausíveis.', self.contexto(capitulo), montar)

    def fechamento(self, projeto, capitulos):
        formato = _obj(['resumo', 'pergunta'], resumo=_lista(_S, 4, 4), pergunta=_S)

        def montar(d):
            self._slide(projeto, 'Resumo', 'Para levar', [
                ('lista', {'itens': _itens(d, 'resumo', 3, 4, 120), 'ordenada': True})])
            self._slide(projeto, 'Saída', 'Antes de sair', [('atividade', {
                'modalidade': 'resposta-aberta', 'titulo': 'Responda', 'pergunta': _txt(d, 'pergunta', 180, 10),
                'durationSeconds': 180})])
            return True

        self.tentar('fechamento', formato, 'Quatro frases de resumo e uma pergunta aberta de saída.',
                    'Tema: %s. Partes da aula: %s.' % (self.plano['tema'], '; '.join(capitulos)), montar)


def _passo(g, candidato, tipo, capitulo):
    g.emitir('etapa', nome='preparando')
    g.cancelamento.conferir()
    try:
        getattr(g, tipo)(candidato, capitulo)
    except ValueError as falha:
        g.pulados.append('%s (%s)' % (tipo, str(falha)[:120]))


def _ciclo_livre(g, candidato, plano):
    capitulos = g.capitulos = g.preparar()
    g.abertura(candidato, capitulos)
    miolo = max(0, plano['total'] - 4)  # capa, roteiro, resumo e saída
    # Aula grande: cada parte ganha uma abertura, que conta no total pedido.
    divisorias = len(capitulos) if miolo >= 20 else 0
    miolo -= divisorias
    ondulatorio = re.search(r'\b(?:onda|som\b|acustic|vibra|oscila|music|luz|optic)', tarefas._simples(plano['tema']))
    ciclo, atual = [t for t in _CICLO if ondulatorio or t not in ('visual', 'grafico')], None
    for indice in range(miolo):
        tipo = ciclo.pop(0)
        if tipo not in _UMA_VEZ:
            ciclo.append(tipo)
        parte = min(indice * len(capitulos) // max(1, miolo), len(capitulos) - 1)
        if divisorias and parte != atual:
            g.secao(candidato, parte + 1)
            atual = parte
        _passo(g, candidato, tipo, capitulos[parte])
    g.fechamento(candidato, capitulos)


def _roteiro_pronto(g, candidato, plano):
    capitulos = g.capitulos = list(aula_ondas.CAPITULOS)
    g.formulas = [_formula(f) for f in aula_ondas.FORMULAS]
    tema = plano['tema']
    capa = candidato._criar_slide('Capa')
    candidato._adicionar('dinamico', {'estilo': 'cordas-vibrantes', 'paleta': 'aurora',
                                      'titulo': _cortar(tema[:1].upper() + tema[1:], 30),
                                      'subtitulo': 'Do pulso na corda ao som dos instrumentos'})
    capa['g'].update(colunas=[1], areas=[[capa['blocos'][0]['i']]], linhas=[1], rolagem=False)
    g.mapa(candidato, capitulos[0])
    itens, livres = aula_ondas.escolher(max(0, plano['total'] - 4))
    extras, ciclo = [0] * len(capitulos), 0
    for k in range(livres):
        extras[k % len(capitulos)] += 1
    for parte, capitulo in enumerate(capitulos):
        for _, _, item in (i for i in itens if i[0] == parte):
            g.emitir('etapa', nome='preparando')
            if item == 'secao':
                g.secao(candidato, parte + 1)
            elif isinstance(item, int):
                g.conta(candidato, capitulo, item)
            else:
                g.pronto(candidato, item())
        for _ in range(extras[parte]):
            antes = len(candidato.slides)
            _passo(g, candidato, _CICLO_PRONTO[ciclo % len(_CICLO_PRONTO)], capitulo)
            ciclo += 1
            if len(candidato.slides) == antes:  # o modelo não preencheu: entra um exemplo calculado
                _passo(g, candidato, 'desafio', capitulo)
    g.pronto(candidato, aula_ondas.resumo())
    g.pronto(candidato, aula_ondas.saida())


def criar(projeto, cliente, cancelamento, modelo, plano, emitir):
    """Gera a aula num candidato e só grava se o deck original não mudou."""
    inicio = time.perf_counter()
    original = getattr(projeto, 'projeto', None)
    trava = projeto.trava if original is not None else nullcontext()
    if original is None:
        original = projeto
    with trava:
        foto = original.ndjson()
        candidato = copy.deepcopy(original)
    candidato.definir_trava(False)
    antes = len(candidato.slides)

    g = Gerador(cliente, cancelamento, modelo, plano, emitir)
    emitir('etapa', nome='preparando')
    if aula_ondas.disponivel(tarefas._simples(plano['tema'])):
        _roteiro_pronto(g, candidato, plano)
    else:
        _ciclo_livre(g, candidato, plano)

    novos = candidato.slides[antes:]
    if len(novos) < 5:
        raise ValueError('Quase nenhum slide ficou válido: %s' % '; '.join(g.pulados[:4]))
    with trava:
        cancelamento.conferir()
        if original.ndjson() != foto:
            raise ValueError('A apresentação mudou durante a geração. Nenhum slide foi adicionado.')
        original.definir_trava(False)
        original.slides.extend(novos)
        original.atual = candidato.atual
    total = time.perf_counter() - inicio
    medidas = ', '.join('%s %dx %.1fs' % (k, len(v), sum(v)) for k, v in sorted(g.tempos.items()))
    print('aula_longa: %d slides em %.1fs | %s' % (len(novos), total, medidas), file=sys.stderr)
    for frase in g.reprovadas:
        print('aula_longa: revisor reprovou: %s' % frase, file=sys.stderr)
    texto = 'Criei %d slides sobre %s em %d segundos. As contas foram calculadas pelo SymPy local.' % (
        len(novos), plano['tema'], round(total))
    if g.pulados:
        texto += ' Pulei %d que o modelo não preencheu direito: %s.' % (len(g.pulados), '; '.join(g.pulados[:3]))
    return texto
