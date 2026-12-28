"""Cobertura: todo campo do esquema do editor precisa poder ser descoberto e gravado pelo assistente.

Um campo novo no site entra aqui sozinho, pelo esquema gerado. Se o teste falhar, ensine o harness a
definir o campo; só acrescente uma exceção com o motivo.
"""
import copy
import re
import unittest

from harness import blocos
from harness.blocos import EXEMPLOS, TIPOS, Projeto, nuwell
from harness.catalogo import OPCOES
from harness.extensoes import recursos

# caminho final -> por que o assistente não define
EXCECOES = {
    'f': 'marca do formato do arquivo',
    'v': 'versão do formato',
    'i': 'identificador do registro, gerado pelo harness',
    'T': 'tipo do registro: escolhido ao criar o bloco',
}
SO_NO_EDITOR = {'distroUrl': 'endereço do executor remoto: para onde o código dos alunos é enviado fica com o professor'}
# Tipos com módulo próprio em extensoes/: a gravação é testada lá. A descoberta é conferida aqui também.
DE_OUTROS_MODULOS = {'cena3d', 'artigo', 'grafos', 'atividade', 'formas'}

# Regras que o esquema não diz (arquivo, referência cruzada, combinação): o que precisa existir antes.
ALVO = {'id': 'a1', 'seletor': {'tipo': 'trecho', 'latex': 'x', 'inicio': 0, 'fim': 1}}
MATRIZ = {'id': 'm1', 'seletor': {'tipo': 'matriz', 'latex': 'x', 'inicio': 0, 'fim': 1}}
REGIAO = {'id': 'a1', 'seletor': {'tipo': 'regiaoMatriz', 'matriz': 'm1', 'linhas': [0, 1], 'colunas': [0, 1]}}
PENDENTE = {'id': 'a1', 'seletor': {'tipo': 'pendente', 'motivo': 'mudou'}}


class Cobertura(unittest.TestCase):
    maxDiff = None

    def test_todo_campo_e_descoberto(self):
        projeto = Projeto()
        for alvo in ['aula', 'slide'] + TIPOS:
            vistos, fila = set(), [()]
            while fila:
                caminho = fila.pop()
                texto = projeto.executar('ver_campos', {'alvo': alvo, 'campo': '.'.join(caminho)})
                self.assertLess(len(texto), 3300, (alvo, caminho))
                for nome, tipo in re.findall(r'^- ([\w*]+?)\*?: (.*)$', texto, re.M):
                    filho = caminho + (nome,)
                    vistos.add(filho)
                    if '{' in tipo and nome not in caminho:  # 'filhos' se repete
                        self.assertLess(len(filho), 9)
                        fila.append(filho)
            faltam = sorted('.'.join(c) for c in folhas(recursos.raiz_de(alvo))
                            if c not in vistos and c[-1] not in EXCECOES)
            with self.subTest(alvo):
                self.assertEqual(faltam, [])

    def test_pedido_com_varios_assuntos_vai_pelo_caminho_completo(self):
        for frase in ('Na tabela, ligue o mapa de calor e deixe as linhas zebradas.',
                      'Mostre o gráfico dessa equação, com x de -5 até 5.',
                      'Configure a aula: cronômetro de 10 minutos ligado e autor Prof. Silva.',
                      'No gráfico, coloque uma linha de referência no valor 6.'):
            self.assertTrue(recursos.detalhado(frase), frase)
        for frase in ('Numere a lista.', 'Ligue o cronômetro.', 'Mude o título para "Gráfico e margem".',
                      'Deixe o tema escuro.', 'Quantos slides têm gráfico e margem?'):
            self.assertFalse(recursos.detalhado(frase), frase)

    def test_o_que_o_modelo_costuma_mandar(self):
        projeto = Projeto()
        projeto.executar('novo_slide', {'categoria': 'x'})
        projeto.executar('adicionar_bloco', {'tipo': 'equacao', 'dados': {'latex': 'b^2-4ac'}})
        projeto.executar('definir_campo', {'alvo': 's0000001', 'campo': 'slide.aparencia.margem', 'valor': '3'})
        projeto.executar('definir_campo', {'alvo': 'b1', 'campo': 'equacao.anotacoesEquacao', 'valor': {
            'alvos': [{'seletor': {'latex': '4ac'}}], 'comentarios': [{'titulo': 'Produto'}]}})
        nuwell.validar_offline(projeto.ndjson())
        self.assertEqual(projeto.slides[0]['d']['aparencia'], {'margem': 3})

    def test_configuracoes_do_editor_fora_do_esquema(self):
        fonte = (blocos.PROJETO / 'src' / 'lib' / 'deck' / 'configuracoesDeck.ts').read_text()
        aula = recursos.filhos(recursos.raiz_de('aula'))
        for interface, grupo in (('ConfiguracoesDoDeck', None), ('EntornoDoDeck', 'entorno'),
                                 ('CronometroDoDeck', 'cronometro'), ('ExecucaoCodigoDoDeck', 'execucaoCodigo')):
            corpo = re.search(r'interface %s \{(.*?)\n\}' % interface, fonte, re.S)[1]
            nomes = set(re.findall(r'^  (\w+)\??:', corpo, re.M))
            campos = set(recursos.filhos(aula[grupo])) if grupo else set(aula)
            with self.subTest(interface):
                self.assertEqual(nomes - campos - set(SO_NO_EDITOR), set())

    def test_nenhum_objeto_sem_campos_descritos(self):
        def opacos(variantes, caminho=()):
            campos = recursos.filhos(variantes)
            if not campos:
                return ['.'.join(caminho)] if any(r.get('type') == 'object' for r, _ in variantes) else []
            return [o for n, sub in campos.items() if n not in caminho for o in opacos(sub, caminho + (n,))]
        for alvo in ['aula', 'slide'] + [t for t in TIPOS if t not in DE_OUTROS_MODULOS]:
            with self.subTest(alvo):
                self.assertEqual(opacos(recursos.raiz_de(alvo)), [])

    def test_o_alvo_cobre_todas_as_chaves_dos_registros(self):
        self.assertEqual(set(blocos.RAMOS['texto']['properties']) - {'d', 'i', 'T'}, {'aparencia', 'pos', 'pinned', 'grupo', 'abreEspaco'})
        self.assertEqual(set(blocos.RAMOS['slide']['properties']) - {'i', 'T'}, {'d', 'g'})
        self.assertEqual(set(blocos.RAMOS[None]['properties']) - {'f', 'v'}, {'t', 'sw', 'sh', 'cfg', 'ap', 'm'})

    def test_todo_campo_e_gravado(self):
        for alvo in ['aula', 'slide'] + [t for t in TIPOS if t not in DE_OUTROS_MODULOS]:
            falhas = []
            for folha in sorted(folhas(recursos.raiz_de(alvo))):
                if folha[-1] in EXCECOES:
                    continue
                problema = gravar(alvo, folha)
                if problema:
                    falhas.append('%s: %s' % ('.'.join(folha), problema[:200]))
            with self.subTest(alvo):
                self.assertEqual(falhas, [])

    def test_opcoes_do_editor_tem_preferencia_no_site(self):
        pasta = blocos.PROJETO / 'src' / 'lib' / 'harness' / 'preferencias'
        no_site = set()
        for arquivo in pasta.glob('*.ts'):
            no_site.update(re.findall(r"'(editor\.\w+)'", arquivo.read_text()))
        no_harness = {o['id'] for o in OPCOES if o['escopo'] == 'editor'}
        self.assertEqual(no_site ^ no_harness, set())


# --- o esquema em caminhos ----------------------------------------------------

def folhas(variantes, caminho=()):
    campos = recursos.filhos(variantes)
    if not campos:
        return {caminho} if caminho else set()
    achadas = set()
    for nome, sub in campos.items():
        # itens dentro de itens (lista.estrutura.filhos.filhos...) contam uma vez só
        achadas |= {caminho + (nome,)} if nome in caminho and recursos.filhos(sub) else folhas(sub, caminho + (nome,))
    return achadas


def amostra(variantes, caminho=(), nome=''):
    """O menor valor válido pelo esquema que contém o caminho."""
    if caminho:
        for regra, raiz in variantes:
            if regra.get('type') == 'array':
                itens = [(r, x) for r, x in recursos._itens([(regra, raiz)])]
                if recursos._objetos(itens) and caminho[0] in recursos.filhos(itens):
                    return [amostra(itens, caminho, nome)] * max(1, regra.get('minItems', 1))
            props = regra.get('properties', {})
            extra = regra.get('additionalProperties')
            if caminho[0] == '*' and isinstance(extra, dict):
                return {'k': amostra(recursos._variantes(extra, raiz), caminho[1:])}
            if caminho[0] not in props:
                continue
            exigidos = list(dict.fromkeys(regra.get('required', []) + [caminho[0]]))
            for campo, outros in regra.get('dependentRequired', {}).items():
                if campo in exigidos:
                    exigidos += [o for o in outros if o not in exigidos]
            return {k: amostra(recursos._variantes(props[k], raiz), caminho[1:] if k == caminho[0] else (), k)
                    for k in exigidos}
        raise AssertionError('sem variante para %s' % (caminho,))
    regra, raiz = next((v for v in variantes if v[0].get('type') != 'null'), variantes[0])
    if 'const' in regra:
        return regra['const']
    if 'enum' in regra:
        return regra['enum'][-1] if regra['enum'][-1] != 'custom' else regra['enum'][0]
    tipo = regra.get('type')
    if tipo == 'boolean':
        return True
    if tipo in ('number', 'integer'):
        baixo = regra.get('minimum', regra.get('exclusiveMinimum', 0) + 1 if 'exclusiveMinimum' in regra else 1)
        return max(baixo, min(1, regra.get('maximum', 1)))
    if tipo == 'string':
        padrao = str(regra.get('pattern', ''))
        if '#' in padrao and 'data:image' not in padrao and 'imagens' not in padrao:
            return '#112233'
        if 'data:image' in padrao or nome in blocos.CAMPOS_DE_ARQUIVO:
            return 'imagens/a.png'
        return 'x' * max(1, regra.get('minLength', 1))
    if tipo == 'array':
        prefixo = regra.get('prefixItems')
        if prefixo:
            return [amostra(recursos._variantes(s, raiz)) for s in prefixo]
        sub = recursos._variantes(regra.get('items', {'type': 'string'}), raiz)
        return [amostra(sub) for _ in range(max(1, regra.get('minItems', 1)))]
    if tipo == 'object' or 'properties' in regra:
        props = regra.get('properties', {})
        return {k: amostra(recursos._variantes(props[k], raiz), (), k) for k in regra.get('required', [])}
    return 'x'


def contem(valor, caminho):
    if not caminho:
        return True
    if isinstance(valor, list):
        return any(contem(v, caminho) for v in valor)
    if caminho[0] == '*':
        return isinstance(valor, dict) and any(contem(v, caminho[1:]) for v in valor.values())
    return isinstance(valor, dict) and caminho[0] in valor and contem(valor[caminho[0]], caminho[1:])


def gravar(alvo, folha):
    """None se o campo foi gravado pelo caminho; senão o erro."""
    projeto = Projeto()
    projeto.arquivos.update({'imagens/a.png', 'modelos/a.glb', 'x'})
    projeto.executar('novo_slide', {'categoria': 'x'})
    projeto.executar('adicionar_texto', {'texto': 'um'})
    destino = alvo
    if alvo in TIPOS:
        dados = copy.deepcopy(EXEMPLOS[alvo])
        dados.update(PREPARO.get((alvo, folha[0]), {}))
        try:
            projeto.executar('adicionar_bloco', {'tipo': alvo, 'dados': dados})
        except ValueError as erro:
            return 'preparo: %s' % erro
        destino = 'b2'
    elif alvo == 'slide':
        projeto.executar('adicionar_texto', {'texto': 'dois'})
        if folha[0] == 'vagas':  # área reservada: célula vazia numa grade sem rolagem
            projeto.slides[0]['g'].update(areas=[['b1'], ['b2'], ['.']], linhas=[1, 1, 1], rolagem=False)
    valor = amostra(recursos.raiz_de(alvo), folha)[folha[0]]
    valor = AJUSTES.get((alvo, '.'.join(folha)), AJUSTES.get((alvo, folha[0]), lambda v: v))(valor)
    try:
        projeto.executar('definir_campo', {'alvo': destino, 'campo': folha[0], 'valor': valor})
        cabecalho, slide = projeto.cabecalho, projeto.slides[0]
        if alvo == 'aula':
            registro = {**cabecalho, **cabecalho.get('cfg', {}), **cabecalho.get('ap', {}), **cabecalho.get('m', {})}
        elif alvo == 'slide':
            registro = {**slide['d'], **slide['g']}
        else:
            bloco = next(b for b in slide['blocos'] if b['i'] == 'b2')
            registro = {**bloco['d'], **{k: bloco[k] for k in ('aparencia', 'pos', 'pinned', 'grupo', 'abreEspaco') if k in bloco}}
        if not contem(registro, folha):
            return 'não ficou no arquivo: %s' % str(registro)[:150]
        # e o mesmo campo, endereçado pelo caminho completo
        partes, atual = [], registro
        for nome in folha:
            if isinstance(atual, list):
                indice = next(i for i, v in enumerate(atual) if contem(v, folha[len([p for p in partes if not p.isdigit()]):]))
                partes.append(str(indice + 1))
                atual = atual[indice]
            nome = 'k' if nome == '*' else nome
            partes.append(nome)
            atual = atual[nome]
        projeto.executar('definir_campo', {'alvo': destino, 'campo': '.'.join(partes), 'valor': atual})
        nuwell.validar_offline(projeto.ndjson())
    except ValueError as erro:
        return str(erro)
    return None


def anotacoes(doc):
    """Ids únicos, referências que existem e trechos que batem com o latex "x+1"."""
    alvo = doc['alvos'][0]
    alvo['id'] = 'a1'
    sel = alvo['seletor']
    doc['alvos'] = [alvo]
    if sel['tipo'] in ('trecho', 'matriz'):
        sel.update(latex='x', inicio=0, fim=1)
    elif sel['tipo'] == 'regiaoMatriz':
        sel.update(matriz='m1', linhas=[0, 1], colunas=[0, 1])
        doc['alvos'].append({'id': 'm1', 'seletor': {'tipo': 'matriz', 'latex': 'x', 'inicio': 0, 'fim': 1}})
    elif 'anterior' in sel:
        sel['anterior'].update({'latex': 'x', 'inicio': 0, 'fim': 1} if 'latex' in sel['anterior'] else {'matriz': 'm1'})
    for nome, ident in (('comentarios', 'c1'), ('marcas', 'k1')):
        for item in doc.get(nome, []):
            item.update(id=ident, alvo='a1')
            if nome == 'marcas':
                item['rotulo'] = 'x'
    return doc


def camera(modelo):
    modelo['camera'] = {'posicao': [0, 0, 5], 'alvo': [0, 0, 0], 'cima': [0, 1, 0]}
    return modelo


# dados que o bloco precisa ter antes, por (tipo, primeiro campo)
PREPARO = {('dinamico', 'cores'): {'paleta': 'custom', 'cores': {'fundo': '#000000', 'manchas': ['#112233'] * 4}},
           ('dispositivo', 'telas'): {'aparelho': 'conjunto'}, ('equacao', 'anotacoesEquacao'): {'latex': 'x+1'}}
# troca o valor genérico por um que respeite a regra que o esquema não diz
AJUSTES = {
    ('equacao', 'anotacoesEquacao'): anotacoes,
    ('figura', 'figuraModelo'): camera,
    ('tabela', 'cabecalhos'): lambda v: ['a', 'b'],
    ('tabela', 'linhas'): lambda v: [['1', '2']],
    ('aula', 'cronometro.horarioFim'): lambda v: {**v, 'horarioFim': '17:00'},
    ('slide', 'linhas'): lambda v: [1, 2],
    ('slide', 'areas'): lambda v: [['b1'], ['b2']],
    ('slide', 'unificacoes'): lambda v: [['b1', 'b2']],
    ('slide', 'vagas'): lambda v: [{'l0': 2, 'l1': 3, 'c0': 0, 'c1': 1}],
    ('objeto3d', 'modelo.arquivo'): lambda v: {**v, 'arquivo': 'modelos/a.glb'},
    ('objeto3d', 'camera.zoomMax'): lambda v: {**v, 'zoomMax': 10},
}


if __name__ == '__main__':
    unittest.main()
