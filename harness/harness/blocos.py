"""Ferramentas de montagem de aula: um modelo local altera um deck Nuwell, uma chamada por vez.

Poucas ferramentas genéricas mais atalhos. Os campos de cada bloco saem do próprio
o esquema do editor (`src/lib/deck/esquema.ts`), sob demanda, por `descrever_bloco`. Toda mudança só é
guardada se o deck inteiro passar em `validar_offline`.
"""

import copy
import importlib.util
import os
import subprocess
import json
import re
import sys
from collections import deque
from pathlib import Path

from . import estilos, extensoes, material, precisao

PROJETO = Path(__file__).resolve().parents[2]
ESQUEMA_GERADO = PROJETO / 'harness' / 'deck.schema.json'


def _gerar_esquema():
    """O esquema vem do codec do editor a cada partida, para nunca ficar para trás."""
    codigo = ("import('./src/lib/deck/esquema.ts')"
              ".then(m => process.stdout.write(JSON.stringify(m.ESQUEMA_REGISTROS)))")
    try:
        saida = subprocess.run(['node', '-e', codigo], cwd=PROJETO, capture_output=True, check=True, timeout=60).stdout
    except (OSError, subprocess.SubprocessError) as erro:
        raise RuntimeError('Não foi possível ler o esquema do editor. O harness precisa do Node 22 ou mais novo.') from erro
    provisorio = ESQUEMA_GERADO.with_suffix('.%d.tmp' % os.getpid())
    provisorio.write_bytes(saida)
    os.replace(provisorio, ESQUEMA_GERADO)


def _carregar_nuwell():
    spec = importlib.util.spec_from_file_location('nuwell_do_editor', PROJETO / 'vite' / 'templates' / 'nuwell.py')
    modulo = importlib.util.module_from_spec(spec)
    antes, sys.dont_write_bytecode = sys.dont_write_bytecode, True
    try:
        spec.loader.exec_module(modulo)
    finally:
        sys.dont_write_bytecode = antes
    _gerar_esquema()
    modulo.ESQUEMA = ESQUEMA_GERADO
    return modulo


nuwell = _carregar_nuwell()
ESQUEMA, RAMOS = nuwell.carregar_esquema()
TIPOS = [t for t in RAMOS if t not in (None, 'slide')]

MODALIDADES = {'quiz': 'quiz', 'votacao': 'votacao', 'votação': 'votacao', 'resposta-aberta': 'resposta-aberta',
               'resposta_aberta': 'resposta-aberta', 'sequencia-grafo': 'sequencia-grafo'}
APELIDOS = {'grafo': 'grafos', 'linha-do-tempo': 'timeline', 'linha_do_tempo': 'timeline', 'linha do tempo': 'timeline',
            'equação': 'equacao', 'código': 'codigo', 'título': 'titulo', 'imagem': 'figura', 'vídeo': 'video',
            'comparação': 'comparacao', 'citação': 'citacao', 'relógio': 'relogio', 'cronometro': 'relogio',
            'cena': 'cena3d', 'objeto-3d': 'objeto3d', 'número': 'indicador'}

# Uma linha por tipo (vai no resultado de descrever_bloco sem tipo conhecido).
RESUMOS = {
    'titulo': 'capa ou abertura', 'texto': 'parágrafo', 'lista': 'tópicos ou passos', 'caixa': 'destaque, alerta ou exemplo',
    'citacao': 'citação com fonte', 'indicador': 'número grande', 'equacao': 'fórmula em LaTeX', 'codigo': 'código',
    'tabela': 'tabela e gráfico de dados', 'timeline': 'linha do tempo', 'grafos': 'grafo interativo',
    'atividade': 'quiz, votação, resposta aberta ou sequência no grafo', 'figura': 'imagem, Mermaid ou TikZ',
    'video': 'vídeo', 'relogio': 'relógio ou cronômetro', 'formas': 'diagrama de formas animado',
    'vazado': 'palavra gigante recortada sobre um fundo', 'dinamico': 'fundo animado com título',
    'comparacao': 'antes e depois', 'dispositivo': 'tela em celular ou notebook', 'objeto3d': 'modelo 3D de arquivo',
    'movimento': 'simulação de cinemática',
    'cena3d': 'simulação 3D pronta (física, química, óptica...)', 'fonte': 'código LaTeX cru',
    'artigo': 'páginas de um artigo com trechos destacados',
}

# Exemplo mínimo de `dados` de cada tipo. Os testes conferem que todos são aceitos.
EXEMPLOS = {
    'titulo': {'titulo': 'Busca em largura', 'subtitulo': 'Algoritmos em grafos'},
    'texto': {'texto': 'A busca visita o grafo por camadas.'},
    'lista': {'titulo': 'Passos', 'itens': ['Enfileire a origem.', 'Visite os vizinhos.'], 'ordenada': True},
    'caixa': {'titulo': 'Atenção', 'texto': 'A fila define a ordem.', 'estilo': 'alerta'},
    'citacao': {'texto': 'Simplicidade é pré-requisito de confiabilidade.', 'fonte': 'Dijkstra'},
    'indicador': {'valor': '42', 'unidade': '%', 'legenda': 'Acertos da turma'},
    'equacao': {'latex': 'O(V+E)', 'legenda': 'Custo da busca'},
    'codigo': {'linguagem': 'python', 'codigo': 'fila = [origem]\nprint(fila)'},
    'tabela': {'cabecalhos': ['Vértice', 'Nível'], 'linhas': [['A', '0'], ['B', '1']]},
    'timeline': {'eventos': [{'quando': '1945', 'titulo': 'Zuse'}, {'quando': '1959', 'titulo': 'Moore'}]},
    'grafos': {'vertices': ['A', 'B', 'C', 'D'], 'arestas': ['A-B', 'A-C', 'B-D'], 'origem': 'A'},
    'atividade': {'modalidade': 'quiz', 'pergunta': 'Qual estrutura a busca usa?', 'opcoes': ['Fila', 'Pilha'], 'indiceCorreto': 0},
    'figura': {'mermaid': 'graph LR\nA-->B', 'legenda': 'Fluxo'},
    'video': {'url': '', 'legenda': 'O professor escolhe o vídeo no editor.'},
    'relogio': {'modo': 'cronometro', 'duracaoSegundos': 300, 'titulo': 'Tempo da atividade'},
    'formas': {'formas': [{'id': 'a', 'base': {'forma': 'circulo', 'rotulo': 'Entrada'}},
                          {'id': 'b', 'base': {'forma': 'quadrado', 'rotulo': 'Saída'}}],
               'ligacoes': [{'id': 'l1', 'de': 'a', 'para': 'b'}]},
    'vazado': {'texto': 'GRAFOS', 'fundo': {'tipo': 'cor', 'cor': '#14161a'}},
    'dinamico': {'estilo': 'aurora', 'titulo': 'Boas-vindas'},
    'comparacao': {'inicial': {'nome': 'Antes'}, 'revelada': {'nome': 'Depois'}},
    'dispositivo': {'aparelho': 'celular'},
    'objeto3d': {'modelo': {'arquivo': '', 'nome': 'Coração'}},
    'cena3d': {'cena': 'fis-cena-pendulo'},
    'movimento': {'cena': 'mru'},
    'artigo': {'titulo': 'Artigo da aula'},
    'fonte': {'formato': 'latex', 'codigo': '\\begin{center}Olá\\end{center}', 'motivo': 'Trecho em LaTeX puro.'},
}

NOTAS = {
    'atividade': 'quiz e votacao usam opcoes; só quiz usa indiceCorreto (começa em 0). resposta-aberta usa permiteTexto, '
                 'permiteImagem e maxCaracteres. sequencia-grafo exige um bloco grafos no mesmo slide (referencias e '
                 'gabarito são preenchidos se faltarem).',
    'grafos': 'arestas como "A-B" ou "A-B:5" (com peso). Não informe coordenadas: use layout=auto|niveis|circulo|forca|grade. '
              'Também aceita gerar={"modelo":"ring","n":8} (tree, bipartite, neural, smallworld, random, hypercube, grid, '
              'communities, complete, ring, star).',
    'lista': 'Não escreva "1." nem "-" nos itens. Subitens: estrutura=[{"texto":"a","filhos":[{"texto":"b"}]}].',
    'figura': 'Use mermaid ou tikz para desenhar. Deixe imagem vazio se o professor não informou o arquivo.',
    'video': 'url só se o professor informou; senão use "".',
    'objeto3d': 'modelo.arquivo só se o professor informou (modelos/x.glb); senão use "".',
    'cena3d': 'cena pronta: descrever_bloco("cena3d:fisica") lista as cenas. Disciplinas: %s.'
              % ', '.join(d['id'] for d in RAMOS['cena3d']['properties']['d']['x-nuwell-disciplinas']),
    'movimento': 'Simulação interativa de física básica (2D em motor="formas", 3D em motor="formas3d"). '
                 'cenas: mru, mruv, obliquo, circular, pendulo, plano-inclinado. '
                 'estilos: classico, estroboscopico, quadro-negro, tecnico. quadriculado=true liga malha no fundo. '
                 'reproducao="continuo" (padrão) ou "passos". '
                 'Escolha corpo realista coerente com o contexto físico — '
                 'parábola/voo: basquete, futebol, golfinho, aguia; '
                 'órbita/aeroespacial: satelite-real, falcon9, aviao, helicoptero; '
                 'rampa/plano inclinado: caixa-carga, skate, bicicleta, van, tartaruga; '
                 'MRU/MRUV: maria-fumaca, trem-bala, formula1, esportivo, moto, navio, guepardo, zebra, cavalo, capivara, barata-real '
                 '(também aceita vetores clássicos: esfera, bola, carrinho, barata, foguete, caixa, satelite, disco).',
    'formas': 'Cada forma tem id e base (forma, x, y, rotulo...). passos, nasce e mud animam o diagrama.',
    'equacao': 'Escreva o LaTeX sem cifrões. Gráficos em grafico, mapa de calor em heatmap.',
    'codigo': 'atividades={"typing":true} pede para os alunos digitarem o código.',
    'dinamico': 'cores só com paleta="custom".',
    'vazado': 'texto com até 3 linhas curtas.',
    'artigo': 'As páginas são imagens que o professor importa no editor; não invente caminhos, páginas nem destaques. '
              'Para destacar e montar seminário use ver_artigo, destacar_no_artigo e seminario_do_artigo.',
}

CAMPOS_DE_ARQUIVO = ('imagem', 'url', 'arquivo', 'poster')
MARCADOR_NUMERO = re.compile(r'^(?:\d{1,3}[.)]|[a-z]\)|[-*•–])\s+')
MARCADOR_PONTO = re.compile(r'^[-*•–]\s+')
CAMINHOS = re.compile(r'https?://[^\s"\'<>)\]]+|(?:imagens|modelos|videos)/[\w.-]+|[\w-]+\.(?:png|jpe?g|webp|gif|svg|avif|mp4|webm|glb)\b', re.I)
PESOS = {'grafos': 3, 'cena3d': 3, 'objeto3d': 3, 'figura': 3, 'formas': 3, 'video': 3}
CHAVES_CFG = tuple(RAMOS[None]['properties']['cfg']['properties'])
CHAVES_AP = tuple(RAMOS[None]['properties']['ap']['properties'])
CHAVES_M = tuple(RAMOS[None]['properties']['m']['properties'])
CHAVES_SLIDE = tuple(RAMOS['slide']['properties']['d']['properties'])
CHAVES_GRADE = ('base', 'colunas', 'linhas', 'grade', 'areas', 'rolagem', 'vagas', 'unificacoes')


def _erro(mensagem):
    raise ValueError(mensagem)


# --- Conversão guiada pelo esquema -------------------------------------------

def _resolver(regra, raiz):
    if '$id' in regra:
        raiz = regra
    while '$ref' in regra:
        alvo = raiz
        for parte in regra['$ref'].lstrip('#/').split('/'):
            alvo = alvo[parte]
        regra = alvo
    return regra, raiz


def _talvez_json(valor):
    if isinstance(valor, str) and valor.strip()[:1] in ('[', '{'):
        try:
            return json.loads(valor)
        except ValueError:
            pass
    return valor


def converter(valor, regra, raiz=ESQUEMA):
    """Converte texto em número, booleano, lista ou objeto quando o esquema não deixa dúvida."""
    regra, raiz = _resolver(regra, raiz)
    if 'oneOf' in regra:
        def cabe(v, sub):
            return nuwell.erro_do_esquema(v, sub, raiz, 'x') is None
        if any(cabe(valor, sub) for sub in regra['oneOf']):
            return valor
        for sub in regra['oneOf']:
            novo = converter(copy.deepcopy(valor), sub, raiz)
            if cabe(novo, sub):
                return novo
        return _talvez_json(valor)
    for sub in regra.get('allOf', []):
        valor = converter(valor, sub, raiz)
    tipo = regra.get('type')
    if tipo == 'object':
        valor = _talvez_json(valor)
        if isinstance(valor, dict):
            props, extras = regra.get('properties', {}), regra.get('additionalProperties')
            for chave, item in valor.items():
                sub = props.get(chave) or (extras if isinstance(extras, dict) else None)
                if sub and item is not None:
                    valor[chave] = converter(item, sub, raiz)
    elif tipo == 'array':
        valor = _talvez_json(valor)
        itens = regra.get('items')
        if isinstance(valor, str) and itens and _resolver(itens, raiz)[0].get('type') == 'string':
            valor = [linha.strip() for linha in valor.split('\n') if linha.strip()]
        if isinstance(valor, list):
            prefixo = regra.get('prefixItems', [])
            for i, item in enumerate(valor):
                sub = prefixo[i] if i < len(prefixo) else itens
                if sub:
                    valor[i] = converter(item, sub, raiz)
    elif tipo in ('number', 'integer') and isinstance(valor, str):
        texto = valor.strip()
        if re.fullmatch(r'-?\d+', texto):
            valor = int(texto)
        elif re.fullmatch(r'-?\d+[.,]\d+', texto):
            valor = float(texto.replace(',', '.'))
    elif tipo == 'integer' and isinstance(valor, float) and valor.is_integer():
        valor = int(valor)
    elif tipo == 'boolean' and isinstance(valor, str):
        texto = valor.strip().lower()
        if texto in ('true', 'sim', 'verdadeiro'):
            valor = True
        elif texto in ('false', 'não', 'nao', 'falso'):
            valor = False
    elif tipo == 'string' and nuwell.eh_numero(valor):
        valor = str(valor)
    opcoes = regra.get('enum') or ([regra['const']] if 'const' in regra else [])
    if opcoes and valor not in opcoes:
        for opcao in opcoes:
            if str(valor).strip().lower() == str(opcao).lower():
                return opcao
    return valor


# --- Descrição compacta -------------------------------------------------------

def _tipo_curto(regra, raiz, nivel):
    regra, raiz = _resolver(regra, raiz)
    if 'const' in regra:
        return json.dumps(regra['const'], ensure_ascii=False)
    if 'enum' in regra:
        return '|'.join(str(v) for v in regra['enum'])
    if 'oneOf' in regra:
        return _tipo_curto(regra['oneOf'][0], raiz, nivel)
    for sub in regra.get('allOf', []):
        if 'properties' in _resolver(sub, raiz)[0]:
            regra = _resolver(sub, raiz)[0]
    tipo = regra.get('type')
    if tipo == 'object' or 'properties' in regra:
        props = regra.get('properties')
        if not props:
            return 'objeto'
        if nivel > 0:
            exigidos = regra.get('required', [])
            return '{%s}' % ', '.join('%s%s: %s' % (k, '*' if k in exigidos else '', _tipo_curto(v, raiz, nivel - 1))
                                      for k, v in props.items())
        return '{%s}' % ','.join(props)
    if tipo == 'array':
        return '[%s]' % _tipo_curto(regra.get('items', {}), raiz, nivel)
    nome = {'string': 'texto', 'number': 'número', 'integer': 'inteiro', 'boolean': 'sim/não'}.get(tipo, 'valor')
    if 'minimum' in regra and 'maximum' in regra and regra['maximum'] < 100000:
        nome += ' %s..%s' % (regra['minimum'], regra['maximum'])
    return nome


def _campos(regra, raiz=ESQUEMA):
    regra, raiz = _resolver(regra, raiz)
    exigidos = regra.get('required', [])
    return '\n'.join('- %s%s: %s' % (k, '*' if k in exigidos else '', _tipo_curto(v, raiz, 0))
                     for k, v in regra.get('properties', {}).items())


def _descer(regra, caminho, raiz=ESQUEMA):
    for parte in caminho:
        regra, raiz = _resolver(regra, raiz)
        if regra.get('type') == 'array':
            regra, raiz = _resolver(regra['items'], raiz)
        if parte not in regra.get('properties', {}):
            _erro('Não existe o campo "%s". Campos: %s.' % (parte, ', '.join(regra.get('properties', {}))))
        regra = regra['properties'][parte]
    regra, raiz = _resolver(regra, raiz)
    if regra.get('type') == 'array':
        regra, raiz = _resolver(regra['items'], raiz)
    return regra, raiz


# --- Ferramentas --------------------------------------------------------------

_f = estilos.funcao
_S, _I, _O = {'type': 'string'}, {'type': 'integer'}, {'type': 'object'}
_L = {'type': 'array', 'items': _S}
_SLIDE = {'type': 'string', 'description': 'id ou número; vazio = slide atual'}

FERRAMENTAS = [
    _f('ver_aula', 'Mostra os slides e blocos. Com bloco, mostra os dados dele.', {'bloco': _S, 'slide': _SLIDE}),
    _f('descrever_bloco', 'Campos e exemplo de um tipo de bloco, ou de "slide", "aula", "aparencia". '
       'Chame antes de usar um tipo sem atalho.', {'tipo': _S}, ['tipo']),
    _f('novo_slide', 'Cria um slide vazio; os próximos blocos entram nele.', {'categoria': _S}, ['categoria']),
    _f('adicionar_texto', 'Parágrafo.', {'texto': _S}, ['texto']),
    _f('adicionar_lista', 'Tópicos, sem "1." nem "-" nos itens.', {'titulo': _S, 'itens': _L, 'ordenada': {'type': 'boolean'}}, ['itens']),
    _f('adicionar_codigo', 'Trecho de código.', {'linguagem': _S, 'codigo': _S, 'titulo': _S}, ['linguagem', 'codigo']),
    _f('adicionar_quiz', 'Quiz: múltipla escolha com uma correta.', {'pergunta': _S, 'opcoes': _L,
       'correta': {'type': 'string', 'description': 'o texto exato da opção certa'}}, ['pergunta', 'opcoes', 'correta']),
    _f('adicionar_caixa', 'Caixa de destaque: curiosidade, alerta ou exemplo.', {'titulo': _S, 'texto': _S}, ['texto']),
    _f('adicionar_tabela', 'Tabela para comparar dados.', {'cabecalhos': _L,
       'linhas': {'type': 'array', 'items': {'type': 'array', 'items': _S}, 'description': 'uma lista de células por linha'}},
       ['cabecalhos', 'linhas']),
    _f('adicionar_formula', 'Fórmula ou equação matemática (não é código).',
       {'latex': {'type': 'string', 'description': 'LaTeX sem cifrões'}, 'legenda': _S}, ['latex']),
    _f('adicionar_linha_do_tempo', 'Marcos em ordem cronológica.',
       {'eventos': {'type': 'array', 'items': {'type': 'object', 'properties': {'quando': _S, 'titulo': _S, 'texto': _S},
                                               'required': ['quando', 'titulo']}}}, ['eventos']),
    _f('adicionar_grafo_com_atividade', 'Slide com grafo e atividade de tocar nos vértices na ordem da busca.',
       {'titulo': _S, 'vertices': _L, 'arestas': {'type': 'array', 'items': _S, 'description': '"A-B" ou "A-B:peso"'},
        'origem': _S, 'destino': _S, 'pergunta': _S, 'algoritmo': {'type': 'string', 'enum': ['BFS', 'DFS']},
        'layout': {'type': 'string', 'enum': ['auto', 'niveis', 'circulo', 'forca', 'grade']}},
       ['vertices', 'arestas', 'pergunta']),
    _f('adicionar_bloco', 'Cria um bloco de um dos tipos aceitos no slide atual (ou no slide indicado).',
       {'tipo': {'type': 'string', 'enum': list(TIPOS)}, 'dados': _O, 'aparencia': _O, 'slide': _SLIDE},
       ['tipo', 'dados']),
    _f('alterar_bloco', 'Muda só os campos informados de um bloco; null apaga.',
       {'bloco': _S, 'dados': _O, 'aparencia': _O, 'slide': _SLIDE}, ['bloco']),
    _f('remover_bloco', 'Apaga um bloco.', {'bloco': _S, 'slide': _SLIDE}, ['bloco']),
    _f('remover_slide', 'Apaga um slide inteiro.', {'slide': _S}, ['slide']),
    _f('mover', 'Muda a ordem: posição (começa em 1) de um bloco no slide ou, sem bloco, do slide.',
       {'posicao': _I, 'bloco': _S, 'slide': _SLIDE}, ['posicao']),
    _f('dividir_slide', 'Divide (quebra) um slide (título + uma lista ou texto) em vários slides, sem reescrever o conteúdo: '
       'sem quantidade, um item/parágrafo/frase por slide; quantidade agrupa em N slides. Copia título e visual.',
       {'slide': _SLIDE, 'quantidade': {'type': 'integer', 'minimum': 2}}, []),
    _f('duplicar_slide', 'Duplica um slide inteiro (blocos, visual e configurações) logo depois dele; a cópia fica atual.',
       {'slide': _SLIDE}, []),
    _f('estilizar_blocos', 'Aplica a mesma aparência aos blocos inteiros do tipo, sem mudar o conteúdo; slides aceita "2-5", '
       '"2,4" ou "todas". "corTexto":"destaque" usa a cor de destaque.',
       {'tipo': _S, 'aparencia': _O, 'slides': {'type': 'string', 'description': 'ex.: "2-5", "2,4" ou "todas"'}},
       ['tipo', 'aparencia', 'slides']),
    _f('configurar_slide', 'Categoria, rodapé, notas, transição, animação, fundo, colunas e grade.',
       {'slide': _SLIDE, 'config': _O}, ['config']),
    _f('colorir', 'Muda a cor do texto ou do fundo de um bloco inteiro, sem mexer no conteúdo.',
       {'bloco': _S, 'cor_do_texto': {'type': 'string', 'description': 'nome (vermelho, azul escuro) ou #rrggbb'},
        'cor_do_fundo': _S}, ['bloco']),
    _f('estilo_da_caixa', 'Muda o estilo de uma caixa que já existe.',
       {'bloco': _S, 'estilo': {'type': 'string', 'enum': ['normal', 'alerta', 'exemplo']}}, ['bloco', 'estilo']),
    _f('organizar_em_colunas', 'Divide o slide atual em colunas.', {'colunas': _I}, ['colunas']),
    _f('mudar_tema', 'Tema claro ou escuro da apresentação.',
       {'tema': {'type': 'string', 'enum': ['claro', 'escuro']}}, ['tema']),
    _f('mudar_transicao', 'Transição do slide atual.',
       {'transicao': {'type': 'string', 'enum': ['nenhuma', 'esmaecer', 'deslizar', 'cubo', 'virar']}}, ['transicao']),
    _f('configurar_aula', 'Título, tema, cores, tamanho, margens, autor.', {'config': _O}, ['config']),
    _f('adicionar_material', 'Nota do Material do aluno (texto de estudo fora do slide). Só existe com o material ligado.',
       {'slide': _SLIDE, 'categoria': {'type': 'string', 'enum': list(material.CATEGORIAS)}, 'texto': _S,
        'bloco': {'type': 'string', 'description': 'id do bloco explicado; vazio = texto livre do slide'}},
       ['categoria', 'texto']),
]
ESTILOS = estilos.dos_blocos(RAMOS, TIPOS)
FERRAMENTAS_DE_ESTILO = estilos.ferramentas(ESTILOS)
# Atalhos que só dizem o tipo: os argumentos já são os dados do bloco.
_ATALHOS = {'adicionar_texto': 'texto', 'adicionar_lista': 'lista', 'adicionar_codigo': 'codigo',
            'adicionar_tabela': 'tabela', 'adicionar_linha_do_tempo': 'timeline', 'adicionar_caixa': 'caixa'}
_NOMES = {f['function']['name']: f['function']['parameters'] for f in FERRAMENTAS + FERRAMENTAS_DE_ESTILO + precisao.FERRAMENTAS
           + extensoes.FERRAMENTAS}

PROMPT = """Você monta aulas em slides chamando ferramentas, uma de cada vez.
- Escreva em português do Brasil, com frases completas.
- Para cada slide: novo_slide e depois os blocos (poucos, de 1 a 3 por slide).
- Uma montagem com vários equipamentos exige aproximação e uma pergunta por etapa dentro do 3D. Use cena3d_montar ou cena3d_circuito. Reserve a tela à cena e, se útil, ao esquema. Coloque previsão e cálculo em slides separados. Use $...$ para fórmulas em nota e destaque.
- Se pedirem vários slides, cada assunto vai num slide. Para dividir ou quebrar um slide existente, use dividir_slide (uma chamada, sem reescrever o conteúdo); para conteúdo novo, chame novo_slide a cada assunto. Para mudar só um trecho, use formatar_trecho; para o bloco inteiro, use estilizar_blocos.
- Use os atalhos adicionar_...; para outros tipos, chame descrever_bloco antes.
- Nunca invente arquivos, imagens ou endereços da internet.
- Se uma ferramenta responder com erro, corrija os argumentos e chame de novo.
- Para trocar ou corrigir algo existente, use só alterar_bloco com o id do bloco; não adicione nada.
- Quando terminar, responda em uma frase."""


class Projeto:
    def __init__(self, texto_ndjson: str | None = None):
        self.cabecalho = {'f': nuwell.FORMATO, 'v': nuwell.VERSAO, 't': 'Aula nova'}
        self.slides = []  # {'i', 'd', 'g', 'blocos': [registro]}
        self.atual = None
        self.arquivos = set()
        self.trava = None  # id do único slide que pode mudar
        self.alvo = None   # tipo de bloco que o pedido citou
        self.frase = ''    # o que o professor pediu no ajuste fino
        self.material_liberado = False  # Material do aluno: só com a opção ligada ou pedido explícito
        if texto_ndjson and texto_ndjson.strip():
            nuwell.validar_offline(texto_ndjson)
            itens = [json.loads(linha) for linha in texto_ndjson.lstrip('\ufeff').split('\n') if linha.strip()]
            self.cabecalho = itens[0]
            for item in itens[1:]:
                if item['T'] == 'slide':
                    self.slides.append({**{k: item[k] for k in ('i', 'd', 'g')}, 'blocos': []})
                else:
                    self.slides[-1]['blocos'].append(item)
                self._coletar_arquivos(item.get('d'))
            if len(self.slides) == 1 and not self.slides[0]['blocos'] and self.slides[0]['d'] == {'categoria': '', 'rodape': ''}:
                self.slides = []
            if self.slides:
                self.atual = self.slides[-1]['i']

    def repartir(self, slides_antes, quantos):
        """Se a execução criou UM slide com blocos suficientes para `quantos`, deixa um assunto em cada."""
        novos = self.slides[slides_antes:]
        if quantos < 2 or len(novos) != 1:
            return False
        origem = novos[0]
        unidades = []  # uma atividade fica junto do grafo que ela usa
        for bloco in origem['blocos']:
            usados = bloco['d'].get('referencias') or []
            junto = next((u for u in unidades if any(b['i'] in usados for b in u)), None)
            junto.append(bloco) if junto is not None else unidades.append([bloco])
        if len(unidades) < quantos:
            return False
        antes = copy.deepcopy((self.cabecalho, self.slides, self.atual))
        try:
            for i in range(1, quantos):
                destino = self._criar_slide(origem['d'].get('categoria') or 'aula')
                for unidade in (unidades[i:] if i == quantos - 1 else [unidades[i]]):
                    for bloco in unidade:
                        origem['blocos'].remove(bloco)
                        _desencaixar(origem, bloco['i'])
                        destino['blocos'].append(bloco)
                        _encaixar(destino, bloco)
            nuwell.validar_offline(self.ndjson())
        except Exception:
            self.cabecalho, self.slides, self.atual = antes
            return False
        return True

    # --- arquivos citados ---

    def permitir_arquivos(self, texto: str):
        """Libera os caminhos e endereços que o professor escreveu no pedido."""
        self.arquivos.update(c.rstrip('.,;:') for c in CAMINHOS.findall(texto or ''))

    def _coletar_arquivos(self, valor):
        if isinstance(valor, dict):
            for chave, item in valor.items():
                if chave in CAMPOS_DE_ARQUIVO and isinstance(item, str) and item:
                    self.arquivos.add(item)
                self._coletar_arquivos(item)
        elif isinstance(valor, list):
            for item in valor:
                self._coletar_arquivos(item)

    def _conferir_arquivos(self, valor, caminho='dados'):
        if isinstance(valor, dict):
            for chave, item in valor.items():
                if chave in CAMPOS_DE_ARQUIVO and isinstance(item, str) and item and item not in self.arquivos:
                    _erro('%s.%s: "%s" não foi informado pelo professor. Não invente arquivos nem endereços; '
                          'use "" (o professor escolhe no editor) ou retire o campo.' % (caminho, chave, item))
                self._conferir_arquivos(item, '%s.%s' % (caminho, chave))
        elif isinstance(valor, list):
            for i, item in enumerate(valor):
                self._conferir_arquivos(item, '%s[%d]' % (caminho, i))

    # --- saída ---

    def blocos_do_slide(self, ref=None):
        return copy.deepcopy(self._slide(ref)['blocos'])

    def dados_para_consulta(self):
        return {'cabecalho': copy.deepcopy(self.cabecalho),
                'slides': [{'n': n, 'd': copy.deepcopy(s['d']), 'blocos': copy.deepcopy(s['blocos'])}
                           for n, s in enumerate(self.slides, 1)]}

    def numero_atual(self):
        return self._numero(self._slide(None))

    def percurso(self, dados, algoritmo):
        return _percurso(dict(dados, algoritmo=algoritmo))

    def definir_atual(self, ident):
        self.atual = self._slide(ident)['i']

    def definir_trava(self, ligar):
        """Com a trava, só o slide atual pode mudar."""
        self.trava = (self.atual or self.slides[-1]['i']) if ligar and self.slides else None

    def definir_material(self, ligar):
        """Liga ou desliga o Material do aluno para a execução em curso (ver material.py)."""
        self.material_liberado = bool(ligar)

    def definir_alvo(self, tipo):
        """Tipo de bloco que o pedido citou; os ajustes finos agem nele."""
        self.alvo = tipo

    def aplicar_fino(self, comando, args, pedido):
        """Executa um ajuste fino e confere contra o pedido; se não bater, desfaz. Devolve o que mudou."""
        self.frase = precisao.frase_do_professor(pedido)
        antes = copy.deepcopy((self.cabecalho, self.slides, self.atual))
        try:
            slide = self._slide(None)
            velho = copy.deepcopy(slide)
            args = self._pelo_nome(comando, dict(args), pedido)
            self.executar(comando, args)
            return conferir(comando, args, pedido, velho, self._slide(None))
        except ValueError:
            self.cabecalho, self.slides, self.atual = antes
            raise

    def _pelo_nome(self, comando, args, pedido):
        """"Tire a Terra" vale pelo item citado, mesmo que o modelo conte errado."""
        if comando not in ('trocar_item', 'remover_item', 'adicionar_item'):
            return args
        frase = precisao.frase_do_professor(pedido)
        fora = _simples(re.sub(r'["“][^"”]*["”]', ' ', frase))
        listas = [b for b in self._slide(None)['blocos'] if b['T'] == 'lista']
        if len(listas) != 1:
            return args
        itens = listas[0]['d'].get('itens') or []
        citados = precisao.itens_citados(fora, itens)
        if len(citados) != 1:
            return args
        if comando == 'adicionar_item':
            if re.search(r'\bdepois d', fora):
                args['posicao'] = citados[0] + 1
            elif re.search(r'\bantes d', fora):
                args['posicao'] = citados[0]
        elif precisao._posicao(frase) is None:
            args['posicao'] = citados[0]
        elif precisao._posicao(frase) not in (citados[0], citados[0] - len(itens) - 1):
            _erro('O pedido cita a posição e um item que não está nela. Diga só um dos dois.')
        return args

    def resumo_fino(self):
        """O texto do slide atual, para o modelo preencher os valores."""
        return [{'tipo': b['T'], **{k: v for k, v in b['d'].items() if k in ('titulo', 'texto', 'itens')}}
                for b in self._slide(None)['blocos']]

    def ferramentas(self, pedido='') -> list[dict]:
        """Os estilos por tipo só entram para os blocos que o slide atual tem, para a lista ficar curta."""
        atual = [s for s in self.slides if s['i'] == self.atual] or self.slides[-1:]
        presentes = {'estilo_' + b['T'] for s in atual for b in s['blocos']}
        base = [f for f in FERRAMENTAS if self.material_liberado or f['function']['name'] != 'adicionar_material']
        return copy.deepcopy(base + [f for f in FERRAMENTAS_DE_ESTILO
                                            if not f['function']['name'].startswith('estilo_')
                                            or f['function']['name'] in presentes | {'estilo_da_caixa'}]
                             + extensoes.pertinentes(pedido, {b['T'] for s in atual for b in s['blocos']}))

    def prompt_sistema(self) -> str:
        return PROMPT

    def ndjson(self) -> str:
        registros = [self.cabecalho]
        slides = self.slides or [{'i': 's0000001', 'd': {'categoria': '', 'rodape': ''}, 'g': _grade_vazia(), 'blocos': []}]
        for slide in slides:
            registros.append({'i': slide['i'], 'T': 'slide', 'd': slide['d'], 'g': slide['g']})
            registros.extend(slide['blocos'])
        return ''.join(json.dumps(r, ensure_ascii=False, allow_nan=False) + '\n' for r in registros)

    def resumo(self) -> dict:
        return {'titulo': self.cabecalho['t'], 'slides': [
            {'id': s['i'], 'categoria': s['d'].get('categoria', ''),
             'blocos': [{'id': b['i'], 'tipo': b['T'], 'rotulo': _rotulo(b)} for b in s['blocos']]}
            for s in self.slides]}

    # --- execução ---

    def executar(self, nome: str, args: dict) -> str:
        """Aplica um comando. Só guarda se o deck inteiro continuar válido."""
        args = _talvez_json(args)
        if args is None:
            args = {}
        if not isinstance(args, dict):
            _erro('Os argumentos precisam ser um objeto JSON.')
        if nome not in _NOMES:
            _erro('Ferramenta desconhecida: %s. Disponíveis: %s.' % (nome, ', '.join(_NOMES)))
        args = {k: v for k, v in args.items() if v is not None and v != ''}
        faltam = [k for k in _NOMES[nome]['required'] if k not in args
                  and not (k in ('dados', 'config') and len(args) > (1 if k == 'dados' else 0))
                  and not (k == 'correta' and ('indiceCorreto' in args or 'opcoes' not in args))]
        if faltam:
            _erro('Falta informar: %s.' % ', '.join(faltam))
        estado = copy.deepcopy((self.cabecalho, self.slides, self.atual))
        try:
            tipo = nome[len('estilo_'):] if nome.startswith('estilo_') else None
            if nome in extensoes.DONO:
                resposta = extensoes.DONO[nome].executar(self, nome, copy.deepcopy(args))
            elif tipo in ESTILOS:
                resposta = self._estilo(tipo, copy.deepcopy(args))
            elif nome in _ATALHOS:
                dados = copy.deepcopy(args)
                resposta = self._adicionar(_ATALHOS[nome], dados, dados.pop('slide', None))
            else:
                resposta = getattr(self, '_cmd_' + nome)(copy.deepcopy(args))
            trava = self.trava
            if trava and [s for s in estado[1] if s['i'] != trava] != [s for s in self.slides if s['i'] != trava]:
                _erro('O professor está em outro slide, e este comando mexeria fora dele. Blocos do slide atual: %s.'
                      % (', '.join('%s (%s)' % (b['i'], b['T']) for s in estado[1] if s['i'] == trava
                                   for b in s['blocos']) or 'nenhum'))
            if (self.cabecalho, self.slides) != estado[:2]:
                nuwell.validar_offline(self.ndjson())
            return resposta
        except Exception as erro:
            self.cabecalho, self.slides, self.atual = estado
            if isinstance(erro, ValueError):
                raise ValueError(self._explicar(str(erro), nome, args)) from None
            raise ValueError('Argumentos em formato inesperado (%s: %s). Veja descrever_bloco.'
                             % (type(erro).__name__, erro)) from None

    def _explicar(self, mensagem, nome, args):
        achado = re.match(r'Linha \d+(?:, slide (s\d+))?(?:, bloco "([^"]+)")?(?:, campo \w+)?: (.*)', mensagem, re.S)
        if not achado:
            return mensagem[:700]
        slide, bloco, texto = achado.groups()
        tipo = next((b['T'] for s in self.slides for b in s['blocos'] if b['i'] == bloco and s['i'] == slide), None)
        tipo = tipo or str(args.get('tipo') or nome.replace('adicionar_', ''))
        tipo = APELIDOS.get(tipo, 'atividade' if tipo in MODALIDADES or tipo == 'quiz' else tipo)
        desconhecido = re.search(r'campo desconhecido: item\.(d|aparencia)\.([\w.\[\]]+)\.', texto)
        if desconhecido and tipo in TIPOS:
            caminho = [re.sub(r'\[\d+\]', '', p) for p in desconhecido.group(2).split('.')][:-1]
            try:
                regra = _descer(RAMOS[tipo]['properties'][desconhecido.group(1)], caminho)[0]
                texto += ' Campos aceitos: %s.' % ', '.join(regra.get('properties', {}))
            except ValueError:
                pass
        texto = texto.replace('item.d.', 'dados.').replace('item.d ', 'dados ').replace('item.', '')
        if 'fora do formato' in texto and re.search(r'cor|Color|borda', texto):
            texto += ' Cores usam #rrggbb.'
        dica = ' Veja descrever_bloco("%s").' % (tipo if tipo in TIPOS else 'aula' if nome == 'configurar_aula' else 'slide')
        onde = 'bloco %s (%s): ' % (bloco, tipo) if bloco else ''
        return (onde + texto)[:700] + dica

    # --- localização ---

    def _slide(self, ref=None):
        if not self.slides:
            _erro('A aula não tem slides. Chame novo_slide antes.')
        if ref is None:
            ref = self.atual or self.slides[-1]['i']
        texto = str(ref).strip()
        for slide in self.slides:
            if slide['i'] == texto:
                return slide
        if texto.isdigit() and 1 <= int(texto) <= len(self.slides):
            return self.slides[int(texto) - 1]
        _erro('Slide "%s" não existe. Slides: %s.' % (ref, ', '.join(s['i'] for s in self.slides)))

    def _bloco(self, ident, slide=None):
        trava = self.trava  # com a trava, só se procura no slide atual
        onde = [self._slide(slide)] if slide is not None else [s for s in self.slides if not trava or s['i'] == trava]
        achados = [(s, b) for s in onde for b in s['blocos'] if b['i'] == str(ident)]
        if len(achados) == 1:
            return achados[0]
        if not achados:
            alvo = _simples(ident)
            alvo = {'paragrafo': 'texto', 'topicos': 'lista', 'formula': 'equacao'}.get(alvo, alvo)
            achados = [(s, b) for s in onde for b in s['blocos'] if b['T'] == alvo] \
                or [(s, b) for s in onde for b in s['blocos'] if _simples(b['d'].get('titulo') or '') == alvo]
            if len(achados) > 1:  # com vários do mesmo tipo, o do slide atual
                achados = [(s, b) for s, b in achados if s['i'] == self.atual] or achados
            if len(achados) == 1:
                return achados[0]
        if achados:
            _erro('Há mais de um bloco "%s". Informe também o slide.' % ident)
        existentes = ['%s (%s, %s)' % (b['i'], b['T'], s['i']) for s in self.slides for b in s['blocos']]
        _erro('Bloco "%s" não existe. Blocos: %s.' % (ident, ', '.join(existentes) or 'nenhum'))

    def _novo_id(self):
        usados = {b['i'] for s in self.slides for b in s['blocos']}
        n = 1
        while 'b%d' % n in usados:
            n += 1
        return 'b%d' % n

    def _numero(self, slide):
        return self.slides.index(slide) + 1

    def _slides_da_estilizacao(self, valor):
        if isinstance(valor, list):
            tokens = valor
        elif isinstance(valor, (int, float)) and not isinstance(valor, bool):
            tokens = [int(valor)]
        else:
            texto = _simples(str(valor if valor is not None else '')).strip()
            if re.fullmatch(r'(?:tod[ao]s?|toda a aula|aula|all|\*)(?:\s+(?:os|as)\s+slides?)?', texto):
                return list(self.slides)
            tokens = [parte for parte in re.split(r'[,;]', texto) if parte.strip()]
        escolhidos, vistos = [], set()
        for token in tokens:
            token = re.sub(r'^slides?\s+', '', str(token).strip(), flags=re.I)
            if not token:
                continue
            faixa = re.fullmatch(r'(\d+)\s*[-–—]\s*(\d+)', token)
            if faixa:
                inicio, fim = sorted((int(faixa.group(1)), int(faixa.group(2))))
                if inicio < 1 or fim > len(self.slides):
                    _erro('Os slides %s-%s não existem; a aula tem %d slides.' % (inicio, fim, len(self.slides)))
                trecho = self.slides[inicio - 1:fim]
            else:
                trecho = [self._slide(token)]
            for slide in trecho:
                if slide['i'] not in vistos:
                    vistos.add(slide['i'])
                    escolhidos.append(slide)
        if not escolhidos:
            _erro('Informe slides, como "2-5", "2,4" ou "todas".')
        return escolhidos

    # --- consultas ---

    def _cmd_ver_aula(self, args):
        if 'bloco' in args:
            slide, bloco = self._bloco(args['bloco'], args.get('slide'))
            if bloco['T'] == 'artigo':  # o texto das páginas não cabe aqui: use ver_artigo
                bloco = copy.deepcopy(bloco)
                for pagina in bloco['d'].get('paginas', []):
                    pagina.pop('linhas', None)
            return json.dumps({'slide': slide['i'], **{k: v for k, v in bloco.items() if k != 'i'}}, ensure_ascii=False)[:2500]
        if 'slide' in args:
            slide = self._slide(args['slide'])
            return json.dumps({'id': slide['i'], 'config': slide['d'], 'grade': slide['g'],
                               'blocos': self.resumo()['slides'][self._numero(slide) - 1]['blocos']}, ensure_ascii=False)[:2500]
        linhas = ['Aula: %s' % self.cabecalho['t']]
        for n, s in enumerate(self.resumo()['slides'], 1):
            linhas.append('%d. %s %s: %s' % (n, s['id'], s['categoria'],
                          '; '.join('%s %s "%s"' % (b['id'], b['tipo'], b['rotulo'][:30]) for b in s['blocos']) or 'vazio'))
        return '\n'.join(linhas)

    def _cmd_descrever_bloco(self, args):
        pedido = str(args['tipo']).strip()
        tipo, _, detalhe = pedido.partition(':')
        if not detalhe:
            tipo, _, detalhe = tipo.partition('.')
        tipo = APELIDOS.get(tipo.lower(), tipo.lower())
        if tipo in MODALIDADES:
            tipo, detalhe = 'atividade', ''
        if tipo == 'aparencia':
            base = RAMOS['texto']['properties']['aparencia']
            if detalhe:
                return _campos(*_descer(base, detalhe.split('.')))
            return ('Argumento aparencia de adicionar_bloco e alterar_bloco (cores em #rrggbb):\n%s\n'
                    '- pos: [x,y,largura,altura] em %% (posição livre)\n- pinned: sim/não\n- abreEspaco: sim/não (entra ocupando o espaço dos outros marcados)\n'
                    '- grupo: 1 a 99; blocos com o mesmo número aparecem no mesmo clique\n'
                    'Detalhe: descrever_bloco("aparencia.titulo").' % _campos(base))
        if tipo == 'slide':
            base = RAMOS['slide']['properties']['d']
            if detalhe:
                return _campos(*_descer(base, detalhe.split('.')))
            return ('configurar_slide(config={...}):\n%s\nGrade: colunas (2 ou larguras [2,1]), linhas (alturas), '
                    'grade ([["b1","b2"],["b3","b3"]]), base, rolagem, vagas, unificacoes. '
                    'transicao e animacao aceitam um texto ("fade", "reveal"); fundo aceita uma cor.\n'
                    'Exemplo: config={"categoria":"Grafos","transicao":"fade","colunas":2}' % _campos(base))
        if tipo == 'aula':
            cab = RAMOS[None]['properties']
            if detalhe:
                return _campos(*_descer(cab['cfg'], detalhe.split('.')))
            return ('configurar_aula(config={...}); null apaga:\n- titulo: texto\n- largura, altura: pixels (juntos)\n%s\n%s\n%s\n'
                    'Exemplo: config={"titulo":"Grafos","tema":"dark","acento":"#2563eb","autor":"Ana"}'
                    % (_campos(cab['cfg']), _campos(cab['ap']), _campos(cab['m'])))
        if tipo not in TIPOS:
            _erro('Tipo "%s" não existe. Tipos: %s.' % (pedido, '; '.join('%s (%s)' % (t, RESUMOS[t]) for t in TIPOS)))
        regra = RAMOS[tipo]['properties']['d']
        if tipo == 'cena3d' and detalhe:
            cenas = [c for c in regra['x-nuwell-cenas'] if c['disciplina'] == detalhe]
            if cenas:
                return '\n'.join('- %s: %s (etapas: %d)' % (c['id'], c['nome'], len(c['etapas'])) for c in cenas)
        if detalhe:
            return 'Campos de %s.%s:\n%s' % (tipo, detalhe, _campos(*_descer(regra, detalhe.split('.'))))
        texto = '%s: %s.\nCampos de dados (* obrigatório):\n%s' % (tipo, RESUMOS[tipo], _campos(regra))
        if tipo == 'grafos':
            texto = ('grafos: grafo interativo.\nCampos de dados:\n- vertices*: ["A","B"]\n- arestas*: ["A-B"]\n- layout ou gerar\n'
                     '- outros: %s' % ', '.join(k for k in regra['properties'] if k not in ('vertices', 'arestas')))
        if tipo in NOTAS:
            texto += '\n' + NOTAS[tipo]
        if '{' in texto:
            texto += '\nDetalhe de um campo com {...}: descrever_bloco("%s.campo").' % tipo
        return texto + '\nExemplo: adicionar_bloco(tipo="%s", dados=%s)' % (tipo, json.dumps(EXEMPLOS[tipo], ensure_ascii=False))

    # --- slides ---

    def _criar_slide(self, categoria):
        usados = {s['i'] for s in self.slides}
        n = len(self.slides) + 1
        while 's%07d' % n in usados:
            n += 1
        slide = {'i': 's%07d' % n, 'd': {'categoria': str(categoria)[:80], 'rodape': ''}, 'g': _grade_vazia(), 'blocos': []}
        self.slides.append(slide)
        self.atual = slide['i']
        return slide

    def _cmd_novo_slide(self, args):
        categoria = str(args.get('categoria') or '')
        if re.fullmatch(r'[sb]\d+', categoria.strip()):
            _erro('categoria é um rótulo, não um id de slide ou bloco. Use um nome curto (ex.: constelacoes); para '
                  'acrescentar um bloco a um slide existente, passe slide=... para adicionar_bloco.')
        slide = self._criar_slide(categoria)
        return 'Slide %d (%s) criado. Adicione os blocos.' % (self._numero(slide), slide['i'])

    def _cmd_remover_slide(self, args):
        slide = self._slide(args['slide'])
        self.slides.remove(slide)
        if self.atual == slide['i']:
            self.atual = self.slides[-1]['i'] if self.slides else None
        return 'Slide %s removido.' % slide['i']

    def _cmd_mover(self, args):
        posicao = converter(args['posicao'], {'type': 'integer'})
        if not isinstance(posicao, int):
            _erro('posicao precisa ser um número inteiro (começa em 1).')
        if 'bloco' in args:
            slide, bloco = self._bloco(args['bloco'], args.get('slide'))
            lista, item = slide['blocos'], bloco
        else:
            item = self._slide(args.get('slide'))
            lista = self.slides
        antigos = [b['i'] for b in lista] if 'bloco' in args else []
        lista.remove(item)
        lista.insert(max(0, min(len(lista), posicao - 1)), item)
        if antigos:  # as células da grade mantêm o desenho; os nomes trocam de lugar
            troca = dict(zip(antigos, (b['i'] for b in lista)))
            slide['g']['areas'] = [[troca.get(n, n) for n in linha] for linha in slide['g']['areas']]
        return 'Ordem alterada.'

    def _cmd_dividir_slide(self, args):
        """Parte a lista/texto de um slide em vários, sem o modelo reescrever o conteúdo."""
        sobrando = set(args) - {'slide', 'quantidade'}
        if sobrando:
            _erro('Argumento desconhecido em dividir_slide: %s.' % ', '.join(sorted(sobrando)))
        slide = self._slide(args.get('slide'))
        conteudo = [b for b in slide['blocos'] if b['T'] in ('lista', 'texto')]
        if len(conteudo) != 1:
            if not conteudo:
                _erro('O slide %s não tem lista nem texto para dividir.' % slide['i'])
            _erro('O slide %s tem mais de um bloco de conteúdo (%s); dividir_slide exige um só. '
                  'Separe os blocos ou use duplicar_slide.' % (slide['i'], ', '.join(b['i'] for b in conteudo)))
        alvo = conteudo[0]
        outros = [b for b in slide['blocos'] if b['i'] != alvo['i'] and b['T'] != 'titulo']
        if outros:
            _erro('A divisão automática exige só o título e o bloco de conteúdo. Outros blocos: %s.'
                  % ', '.join('%s (%s)' % (b['i'], b['T']) for b in outros))
        titulos = [b for b in slide['blocos'] if b['T'] == 'titulo']
        if len(titulos) > 1:
            _erro('Há mais de um bloco de título no slide; deixe um e tente de novo.')
        titulo = titulos[0] if titulos else None
        dados_originais = copy.deepcopy(alvo['d'])
        estrutura = None
        if alvo['T'] == 'lista':
            itens = dados_originais.get('itens')
            if not isinstance(itens, list) or not itens or not all(isinstance(i, str) for i in itens):
                _erro('A lista está incompleta; revise o conteúdo manualmente.')
            if any(not i.strip() for i in itens):
                _erro('A lista contém item vazio e não pode ser dividida automaticamente.')
            if any(re.search(r'^[ \t]+\S', i, re.M) for i in itens):
                _erro('A lista parece ter subitens por indentação; mantenha os grupos juntos e divida manualmente.')
            estrutura = dados_originais.get('estrutura')
            if estrutura is not None:
                if not isinstance(estrutura, list) or len(estrutura) != len(itens):
                    _erro('A estrutura hierárquica da lista não corresponde aos itens; revise manualmente.')
                if any(isinstance(i, dict) and i.get('filhos') for i in estrutura):
                    _erro('A lista tem subitens; divida manualmente para não separar um item dos filhos.')
                if not estrutura:
                    estrutura = None
                    dados_originais.pop('estrutura', None)
            unidades = itens
            tipo_corte = 'itens'
            juncao = ''
        else:
            texto = dados_originais.get('texto')
            if not isinstance(texto, str):
                _erro('O texto está incompleto; revise o conteúdo manualmente.')
            if re.search(r'(?:\r\n|\n){3,}|\r\n\n|\n\r\n|\r?\n[ \t]+\r?\n', texto):
                _erro('Há sequências ambíguas de linhas vazias; ajuste os parágrafos manualmente.')
            paragrafos = re.split(r'\r\n\r\n|\n\n', texto)
            if any(not p.strip() for p in paragrafos):
                _erro('Há parágrafo vazio ou delimitador ambíguo no texto; revise manualmente.')
            if len(paragrafos) > 1:
                unidades = [p.strip() for p in paragrafos]
                tipo_corte = 'paragrafos'
                juncao = '\n\n'
            else:
                unidades = _segmentar_frases(texto)
                if not unidades:
                    _erro('Não reconheci duas frases completas; separe o texto em parágrafos ou divida manualmente.')
                tipo_corte = 'frases'
                juncao = ' '
        total = len(unidades)
        if total < 2:
            _erro('O bloco tem um só %s; não há o que dividir.' % {'itens': 'item', 'paragrafos': 'parágrafo',
                                                                     'frases': 'frase'}[tipo_corte])
        quantidade = args.get('quantidade')
        if quantidade is not None:
            quantidade = converter(quantidade, {'type': 'integer'})
            if not isinstance(quantidade, int) or isinstance(quantidade, bool):
                _erro('quantidade precisa ser um número inteiro.')
            if quantidade < 2 or quantidade > total:
                _erro('quantidade precisa ficar entre 2 e %d (unidades disponíveis).' % total)
            grupos = _grupos_equilibrados(total, quantidade)
        else:
            grupos = _grupos_equilibrados(total, total)

        def segmento(ini, fim):
            dados = copy.deepcopy(dados_originais)
            if alvo['T'] == 'lista':
                dados['itens'] = copy.deepcopy(unidades[ini:fim])
                if estrutura:
                    dados['estrutura'] = copy.deepcopy(estrutura[ini:fim])
                else:
                    dados.pop('estrutura', None)
                if dados.get('ordenada') and ini > 0:
                    dados['inicio'] = (dados.get('inicio') or 1) + ini
            else:
                dados['texto'] = juncao.join(unidades[ini:fim])
            return dados

        atual_antes = self.atual
        posicao = self.slides.index(slide)
        alvo_id = alvo['i']
        alvo['d'] = segmento(*grupos[0])
        novos = []
        for ini, fim in grupos[1:]:
            novo, mapa = self._clonar_slide(slide)
            for bloco in novo['blocos']:
                if bloco['i'] == mapa[alvo_id]:
                    bloco['d'] = segmento(ini, fim)
                    break
            novos.append(novo)
        if novos:
            restantes = self.slides[:-len(novos)]
            self.slides = restantes[:posicao + 1] + novos + restantes[posicao + 1:]
        self.atual = atual_antes if atual_antes in {s['i'] for s in self.slides} else slide['i']
        finais = [slide] + novos
        return 'Slide %s, bloco %s (%s), dividido em %d slides: %s.%s' % (
            slide['i'], alvo['i'], alvo['T'], len(finais),
            ', '.join('%s (%d)' % (s['i'], self._numero(s)) for s in finais),
            ' Título copiado.' if titulo else '')

    def _clonar_slide(self, origem):
        """Copia um slide inteiro; devolve a cópia e o mapa de IDs antigos para novos."""
        novo = self._criar_slide(origem['d'].get('categoria') or 'aula')
        novo['d'] = copy.deepcopy(origem['d'])
        novo['g'] = copy.deepcopy(origem['g'])
        novo['blocos'] = copy.deepcopy(origem['blocos'])
        mapa = {}
        for bloco in novo['blocos']:
            antigo = bloco['i']
            bloco['i'] = self._novo_id()
            mapa[antigo] = bloco['i']
        for bloco in novo['blocos']:
            dados = bloco.get('d')
            if isinstance(dados, dict) and isinstance(dados.get('referencias'), list):
                dados['referencias'] = [mapa.get(r, r) for r in dados['referencias']]
        novo['g'] = _trocar_ids(novo['g'], mapa)
        return novo, mapa

    def _cmd_duplicar_slide(self, args):
        sobrando = set(args) - {'slide'}
        if sobrando:
            _erro('Argumento desconhecido em duplicar_slide: %s.' % ', '.join(sorted(sobrando)))
        origem = self._slide(args.get('slide'))
        novo, _ = self._clonar_slide(origem)
        self.slides.remove(novo)
        self.slides.insert(self.slides.index(origem) + 1, novo)
        self.atual = novo['i']
        return 'Slide %d (%s) duplicado como slide %d (%s).' % (
            self._numero(origem), origem['i'], self._numero(novo), novo['i'])

    def _cmd_configurar_slide(self, args):
        config = _talvez_json(args.pop('config', {}))
        ref = args.pop('slide', None)
        if not isinstance(config, dict):
            _erro('config precisa ser um objeto, como {"categoria": "Grafos"}.')
        config = {**args, **config}
        ref = config.pop('slide', ref)
        slide = self._slide(ref)
        estranhas = [k for k in config if k not in CHAVES_SLIDE and k not in CHAVES_GRADE]
        if estranhas:
            _erro('Configuração de slide desconhecida: %s. Aceitas: %s.'
                  % (', '.join(estranhas), ', '.join(CHAVES_SLIDE + CHAVES_GRADE)))
        if 'material' in config and not self.material_liberado:
            _erro('O Material do aluno está desligado nesta execução: o professor recebe só os slides. '
                  'Não escreva o campo material.')
        if not config:
            _erro('Informe o que mudar. Veja descrever_bloco("slide").')
        dados = {k: v for k, v in config.items() if k in CHAVES_SLIDE}
        for chave, campo in (('transicao', 'transition'), ('animacao', 'mode'), ('fundo', 'cor')):
            valor = _talvez_json(dados.get(chave))
            if isinstance(valor, str):
                dados[chave] = {campo: valor}
                if chave == 'fundo':
                    dados[chave]['tipo'] = 'cor'
                if chave == 'transicao':
                    dados[chave]['speed'] = slide['d'].get('transicao', {}).get('speed', 1)
        if isinstance(dados.get('transicao'), dict):
            dados['transicao'] = {'transition': 'fade', 'speed': 1, **slide['d'].get('transicao', {}), **dados['transicao']}
        dados = converter(dados, RAMOS['slide']['properties']['d'])
        self._conferir_arquivos(dados, 'config')
        slide['d'] = nuwell.mesclar(slide['d'], dados, 'config')
        grade = {k: _talvez_json(v) for k, v in config.items() if k in CHAVES_GRADE}
        if grade:
            self._ajustar_grade(slide, grade)
        return 'Slide %s configurado.' % slide['i']

    def _ajustar_grade(self, slide, pedido):
        g = slide['g']
        nomes = [b['i'] for b in slide['blocos']]
        areas = pedido.pop('grade', None) or pedido.pop('areas', None)
        colunas = pedido.pop('colunas', None)
        linhas = pedido.pop('linhas', None)
        if areas is not None:
            if not (isinstance(areas, list) and areas and all(isinstance(a, list) and a for a in areas)):
                _erro('grade precisa ser uma lista de linhas, como [["b1","b2"],["b3","b3"]].')
            areas = [[str(n) for n in linha] for linha in areas]
            fora = [n for n in nomes if not any(n in linha for linha in areas)]
            if fora:
                _erro('A grade precisa incluir todos os blocos do slide; faltam: %s.' % ', '.join(fora))
            g.update(areas=areas, linhas=[1] * len(areas), colunas=[1] * len(areas[0]))
            g.pop('vagas', None)
        if colunas is not None:
            pesos = colunas if isinstance(colunas, list) else None
            total = len(pesos) if pesos else converter(colunas, {'type': 'integer'})
            if not isinstance(total, int) or not 1 <= total <= 6:
                _erro('colunas precisa ser um número de 1 a 6 ou uma lista de larguras, como [2,1].')
            if total != len(g['colunas']):
                if areas is not None:
                    _erro('colunas não combina com a grade informada.')
                g['areas'] = _em_colunas(nomes, total)
                g['linhas'] = [1] * len(g['areas'])
                g.pop('vagas', None)
                g.pop('unificacoes', None)
                g['base'] = 'columns' if total > 1 else 'coluna'
            g['colunas'] = converter(pesos, {'type': 'array', 'items': {'type': 'number'}}) if pesos else [1] * total
        if linhas is not None:
            g['linhas'] = converter(linhas, {'type': 'array', 'items': {'type': 'number'}})
        g.update(converter(pedido, RAMOS['slide']['properties']['g']))

    def _cmd_adicionar_material(self, args):
        if not self.material_liberado:
            _erro('O Material do aluno está desligado nesta execução: o professor recebe só os slides. '
                  'Não use adicionar_material.')
        slide = self._slide(args.get('slide'))
        usados = {m['id'] for s in self.slides for m in s['d'].get('material') or []}
        try:
            nota = material.conferir_nota(slide, args.get('categoria', 'explicacao'), args.get('texto'),
                                          args.get('bloco'), usados)
        except ValueError as problema:
            _erro(str(problema))
        slide['d'].setdefault('material', []).append(nota)
        return 'Nota "%s" (%s) adicionada ao material do slide %s.' % (nota['id'], nota['cat'], slide['i'])

    def _cmd_configurar_aula(self, args):
        config = _talvez_json(args.pop('config', {}))
        if not isinstance(config, dict):
            _erro('config precisa ser um objeto, como {"titulo": "Grafos"}.')
        config = {**args, **config}
        if not config:
            _erro('Informe o que mudar. Veja descrever_bloco("aula").')
        novo = {}
        nomes = {'titulo': 't', 'largura': 'sw', 'altura': 'sh'}
        for chave, valor in config.items():
            chave = nomes.get(chave, chave)
            if chave in ('t', 'sw', 'sh'):
                novo[chave] = valor
            elif chave in ('cfg', 'ap', 'm'):
                valor = _talvez_json(valor)
                if valor is None:
                    novo[chave] = None
                    continue
                if not isinstance(valor, dict):
                    _erro('%s precisa ser um objeto.' % chave)
                novo.setdefault(chave, {}).update(valor)
            else:
                grupo = 'cfg' if chave in CHAVES_CFG else 'ap' if chave in CHAVES_AP else 'm' if chave in CHAVES_M else None
                if not grupo:
                    _erro('Configuração desconhecida: %s. Aceitas: titulo, largura, altura, %s.'
                          % (chave, ', '.join(CHAVES_CFG + CHAVES_AP + CHAVES_M)))
                novo.setdefault(grupo, {})[chave] = valor
        if 't' in novo and not novo['t']:
            _erro('O título não pode ficar vazio.')
        for chave in ('sw', 'sh'):
            if novo.get(chave) is not None:
                outro = 'sh' if chave == 'sw' else 'sw'
                novo.setdefault(outro, self.cabecalho.get(outro, 1080 if outro == 'sh' else 1920))
        for chave in ('sw', 'sh', 'ap', 'cfg', 'm', 't'):
            if novo.get(chave) is not None:
                novo[chave] = converter(novo[chave], RAMOS[None]['properties'][chave])
        self.cabecalho = nuwell.mesclar(self.cabecalho, novo, 'config')
        for grupo in ('cfg', 'ap', 'm'):
            if not self.cabecalho.get(grupo, True):
                del self.cabecalho[grupo]
        return 'Aula configurada.'

    # --- blocos ---

    def _cmd_adicionar_formula(self, args):
        ref = args.pop('slide', None)
        if isinstance(args.get('latex'), str):  # \[ ... \] e $...$ vêm sobrando
            args['latex'] = re.sub(r'^\s*(\\\[|\\\(|\$+)|(\\\]|\\\)|\$+)\s*$', '', args['latex']).strip()
        return self._adicionar('equacao', args, ref)

    def _cmd_colorir(self, args):
        slide, bloco = self._bloco(args['bloco'], args.get('slide'))
        cores = {campo: _cor(args[nome]) for nome, campo in (('cor_do_texto', 'corTexto'), ('cor_do_fundo', 'corFundo'))
                 if args.get(nome)}
        if not cores:
            _erro('Informe cor_do_texto ou cor_do_fundo.')
        if 'corFundo' in cores and 'corTexto' not in cores and _escura(cores['corFundo']):
            cores['corTexto'] = '#ffffff'  # para continuar legível
        self._aparencia(bloco, cores)
        return 'Cores do bloco %s alteradas.' % bloco['i']

    def _cmd_estilizar_blocos(self, args):
        sobrando = set(args) - {'tipo', 'aparencia', 'slides'}
        if sobrando:
            _erro('Argumento desconhecido em estilizar_blocos: %s.' % ', '.join(sorted(sobrando)))
        tipo = _simples(str(args.get('tipo') or ''))
        tipo = APELIDOS.get(tipo, 'atividade' if tipo in MODALIDADES or tipo == 'quiz' else tipo)
        if tipo not in TIPOS:
            _erro('Tipo "%s" não existe. Tipos: %s.' % (args.get('tipo'), ', '.join(TIPOS)))
        aparencia = _talvez_json(args.get('aparencia'))
        if not isinstance(aparencia, dict) or not aparencia:
            _erro('Informe em aparencia o que mudar, como {"corTexto": "destaque"}.')
        slides = self._slides_da_estilizacao(args.get('slides'))
        aparencia = _trocar_destaque(aparencia)
        alterados = 0
        for slide in slides:
            for bloco in slide['blocos']:
                if bloco['T'] != tipo:
                    continue
                self._aparencia(bloco, copy.deepcopy(aparencia))
                alterados += 1
        if not alterados:
            _erro('Nenhum bloco do tipo %s nos slides informados.' % tipo)
        return 'Aparência aplicada a %d bloco(s) do tipo %s.' % (alterados, tipo)

    def _cmd_estilo_da_caixa(self, args):
        slide, bloco = self._bloco(args['bloco'], args.get('slide'))
        if bloco['T'] != 'caixa':
            _erro('O bloco %s é %s, não uma caixa.' % (bloco['i'], bloco['T']))
        self._preparar(slide, bloco, {'estilo': args['estilo']}, novo=False)
        return 'Estilo da caixa %s alterado.' % bloco['i']

    def _cmd_organizar_em_colunas(self, args):
        return self._cmd_configurar_slide({'config': {'colunas': args['colunas']}})

    def _cmd_mudar_tema(self, args):
        tema = _simples(args['tema'])
        tema = {'escuro': 'dark', 'claro': 'light'}.get(tema, tema)
        return self._cmd_configurar_aula({'config': {'tema': tema}})

    def _cmd_mudar_transicao(self, args):
        nome = _simples(args['transicao'])
        nome = {'nenhuma': 'none', 'esmaecer': 'fade', 'deslizar': 'slide', 'cubo': 'cube', 'virar': 'flip'}.get(nome, nome)
        return self._cmd_configurar_slide({'config': {'transicao': nome}})

    def _alvo(self, aceitos, serve=lambda bloco: True):
        """O bloco do slide atual em que um ajuste fino age."""
        slide = self._slide(None)
        candidatos = [b for b in slide['blocos'] if (aceitos is None or b['T'] in aceitos) and serve(b)]
        citado = self.alvo
        if citado:
            candidatos = [b for b in candidatos if b['T'] == citado]
        if len(candidatos) == 1:
            return slide, candidatos[0]
        if not candidatos:
            _erro('O slide atual não tem %s que aceite este ajuste.' % (citado or 'um bloco'))
        _erro('Há mais de um bloco possível (%s). Diga qual no pedido.'
              % ', '.join(b['T'] for b in candidatos))

    def _itens(self, posicao=None):
        slide, bloco = self._alvo(('lista',))
        # Com subitens, mexe na estrutura: trocar só 'itens' apagaria os filhos.
        itens = list(bloco['d'].get('estrutura') or bloco['d'].get('itens') or [])
        indice = None
        if posicao is not None:
            numero = converter(posicao, {'type': 'integer'})
            if not isinstance(numero, int) or not (1 <= numero <= len(itens) or numero == -1):
                _erro('A lista tem %d itens; não existe o item %s.' % (len(itens), posicao))
            indice = len(itens) - 1 if numero == -1 else numero - 1
        return slide, bloco, itens, indice

    def _gravar_itens(self, slide, bloco, itens):
        campo = 'estrutura' if itens and isinstance(itens[0], dict) else 'itens'
        self._preparar(slide, bloco, {campo: itens}, novo=False)
        return 'Lista alterada: %d itens.' % len(itens)

    def _cmd_trocar_item(self, args):
        slide, bloco, itens, i = self._itens(args['posicao'])
        texto = str(args['texto'])
        itens[i] = {**itens[i], 'texto': texto} if isinstance(itens[i], dict) else texto
        return self._gravar_itens(slide, bloco, itens)

    def _cmd_remover_item(self, args):
        slide, bloco, itens, i = self._itens(args['posicao'])
        del itens[i]
        return self._gravar_itens(slide, bloco, itens)

    def _cmd_adicionar_item(self, args):
        slide, bloco, itens, _ = self._itens()
        posicao = converter(args.get('posicao', len(itens) + 1), {'type': 'integer'})
        texto = str(args['texto'])
        novo = {'texto': texto} if bloco['d'].get('estrutura') else texto
        itens.insert(max(0, min(len(itens), posicao - 1)), novo)
        return self._gravar_itens(slide, bloco, itens)

    def _cmd_trocar_trecho(self, args):
        de, para = str(args['de']), str(args['para'])
        def troca(valor):
            if isinstance(valor, str):
                return valor.replace(de, para)
            if isinstance(valor, list):
                return [troca(v) for v in valor]
            return valor
        tem = lambda b: any(troca(v) != v for v in b['d'].values())
        slide, bloco = self._alvo(None, tem)
        dados = {k: troca(v) for k, v in bloco['d'].items() if troca(v) != v}
        if bloco['d'].get('estrutura') and 'itens' in dados:
            dados['estrutura'] = precisao.com_textos(bloco['d']['estrutura'], dados.pop('itens'))
        self._preparar(slide, bloco, dados, novo=False)
        return 'Trecho trocado.'

    def _cmd_mudar_titulo(self, args):
        slide, bloco = self._alvo(None, lambda b: 'titulo' in RAMOS[b['T']]['properties']['d']['properties']
                                  and (self.alvo or b['d'].get('titulo')))
        self._preparar(slide, bloco, {'titulo': str(args['titulo'])}, novo=False)
        return 'Título alterado.'

    def _cmd_numerar_lista(self, args):
        slide, bloco = self._alvo(('lista',))
        estilo = {'numeros': '1.', 'letras': 'a)', 'romanos': 'i.'}.get(_simples(args['com']))
        if not estilo:
            _erro('Numere com numeros, letras ou romanos.')
        self._preparar(slide, bloco, {'ordenada': True, 'estiloNumero': estilo}, novo=False)
        return 'Lista numerada.'

    def _cmd_alinhar(self, args):
        lado = _simples(args['lado'])
        # "Alinhe o título": só contam os blocos que têm um.
        so_titulo = 'titulo' in _simples(self.frase) and not self.alvo
        _, bloco = self._alvo(None, (lambda b: b['d'].get('titulo')) if so_titulo else (lambda b: True))
        self._aparencia(bloco, {'alinhamento': estilos.EM_INGLES.get(lado, lado)})
        return 'Bloco %s alinhado.' % bloco['T']

    def _cmd_cor_da_borda(self, args):
        _, bloco = self._alvo(None)
        self._aparencia(bloco, {'borda': _cor(args['cor'])})
        return 'Borda aplicada no bloco %s.' % bloco['T']

    def _cmd_cor_do_titulo(self, args):
        _, bloco = self._alvo(None, lambda b: b['d'].get('titulo'))
        titulo = {**bloco.get('aparencia', {}).get('titulo', {}), 'titleColor': _cor(args['cor'])}
        self._aparencia(bloco, {'titulo': titulo})
        return 'Cor do título alterada.'

    def _cmd_tamanho_da_letra(self, args):
        atual = self._slide(None)['d'].get('escalaTexto', 1)
        fator = {'maior': 1.2, 'menor': 1 / 1.2}.get(_simples(args['mudanca']))
        if not fator:
            _erro('Use maior ou menor.')
        return self._cmd_configurar_slide({'config': {'escalaTexto': round(min(5, max(0.5, atual * fator)), 2)}})

    def _estilo(self, tipo, args):
        ident = args.pop('bloco')
        slide, bloco = self._bloco(ident, args.pop('slide', None))
        if bloco['T'] != tipo:
            _erro('O bloco %s é %s: use estilo_%s.' % (bloco['i'], bloco['T'], bloco['T']))
        dados = {}
        for nome, valor in args.items():
            if nome not in ESTILOS[tipo]:
                _erro('%s não tem o ajuste "%s". Ajustes: %s.' % (tipo, nome, ', '.join(ESTILOS[tipo])))
            caminho, parametro = ESTILOS[tipo][nome]
            opcoes = parametro.get('enum')
            if opcoes and str(valor) not in opcoes:
                valor = estilos.EM_INGLES.get(_simples(valor), valor)
            elif parametro['type'] == 'string' and not opcoes and 'cor' in nome.lower():
                valor = _cor(valor)
            elif parametro['type'] in ('number', 'integer'):  # fora da faixa vira o limite
                numero = converter(valor, {'type': parametro['type']})
                if isinstance(numero, (int, float)):
                    valor = min(parametro.get('maximum', numero), max(parametro.get('minimum', numero), numero))
            if len(caminho) == 1:
                dados[caminho[0]] = valor
            else:
                dados.setdefault(caminho[0], {})[caminho[1]] = valor
        if not dados:
            _erro('Informe o que mudar: %s.' % ', '.join(ESTILOS[tipo]))
        if 'focoImagem' in dados:
            dados['focoImagem'] = {'x': 0.5, 'y': 0.5, **bloco['d'].get('focoImagem', {}), **dados['focoImagem']}
        for grupo in estilos.COM_ATIVO:
            if grupo in dados and grupo in ESTILOS_COM_ATIVO.get(tipo, ()):
                dados[grupo].setdefault('ativo', True)
        self._preparar(slide, bloco, dados, novo=False)
        return 'Estilo do bloco %s alterado.' % bloco['i']

    def _cmd_aparencia_bloco(self, args):
        slide, bloco = self._bloco(args.pop('bloco'), args.pop('slide', None))
        campos = {'borda': 'borda', 'cor_secundaria': 'corSecundaria', 'alinhamento': 'alinhamento',
                  'alinhamento_vertical': 'alinhamentoVertical', 'espaco': 'espaco'}
        novo = {}
        for nome, valor in args.items():
            if nome not in campos:
                _erro('Ajuste desconhecido: %s. Ajustes: %s.' % (nome, ', '.join(campos)))
            if nome in ('borda', 'cor_secundaria'):
                valor = _cor(valor)
            elif nome.startswith('alinhamento'):
                valor = estilos.EM_INGLES.get(_simples(valor), valor)
            novo[campos[nome]] = valor
        if not novo:
            _erro('Informe o que mudar: %s.' % ', '.join(campos))
        self._aparencia(bloco, novo)
        return 'Aparência do bloco %s alterada.' % bloco['i']

    def _cmd_fundo_do_slide(self, args):
        ref = args.pop('slide', None)
        if not args:
            _erro('Informe cor, opacidade, desfoque ou texto.')
        antes = self._slide(ref)['d'].get('fundo') or {}
        fundo = {**antes, **args}
        if 'cor' in args:
            fundo.update(cor=_cor(args['cor']), tipo='cor')
        fundo.setdefault('tipo', 'cor')
        return self._cmd_configurar_slide({'slide': ref, 'config': {'fundo': fundo}})

    def _cmd_animacao_do_slide(self, args):
        ref = args.pop('slide', None)
        campos = {'modo': 'mode', 'entrada': 'appearStyle', 'destaque': 'spotlightStyle', 'velocidade': 'speed'}
        if not args or any(n not in campos for n in args):
            _erro('Informe: %s.' % ', '.join(campos))
        antes = self._slide(ref)['d'].get('animacao') or {}
        animacao = {**antes, **{campos[n]: v for n, v in args.items()}}
        animacao.setdefault('mode', 'spotlight' if 'destaque' in args else 'reveal')
        return self._cmd_configurar_slide({'slide': ref, 'config': {'animacao': animacao}})

    def _cmd_texto_do_slide(self, args):
        ref = args.pop('slide', None)
        campos = {'escala': 'escalaTexto', 'espacamento': 'espacamento'}
        if not args or any(n not in campos for n in args):
            _erro('Informe escala ou espacamento.')
        return self._cmd_configurar_slide({'slide': ref, 'config': {campos[n]: v for n, v in args.items()}})

    def _cmd_aparencia_da_aula(self, args):
        campos = {'cor_de_destaque': 'acento', 'escala_do_conteudo': 'escalaConteudo',
                  'cantos_arredondados': 'raio', 'espaco_entre_blocos': 'espaco', 'margem': 'margem'}
        if not args or any(n not in campos for n in args):
            _erro('Informe: %s.' % ', '.join(campos))
        config = {campos[n]: v for n, v in args.items()}
        if 'acento' in config:
            config['acento'] = _cor(config['acento'])
        return self._cmd_configurar_aula({'config': config})

    def _cmd_adicionar_quiz(self, args):
        correta = args.pop('correta', None)
        opcoes = _talvez_json(args.get('opcoes'))
        if correta is not None and isinstance(opcoes, list):
            args['indiceCorreto'] = _indice_da_resposta(correta, opcoes)
        return self._adicionar('quiz', args, args.pop('slide', None))

    def _cmd_adicionar_bloco(self, args):
        tipo, ref, aparencia = args.pop('tipo'), args.pop('slide', None), args.pop('aparencia', None)
        # Modelos pequenos às vezes põem o alvo dentro dos dados; o campo não existe em bloco algum.
        bruto = args.get('dados')
        if ref is None and isinstance(bruto, dict) and 'slide' in bruto:
            ref = bruto.pop('slide')
        dados = _juntar_dados(args)
        if tipo in ('cena3d', 'cena'):
            dados = extensoes.cena3d.orientar(dados)
        resultado = self._adicionar(tipo, dados, ref, aparencia)
        if tipo in ('cena3d', 'cena'):
            extensoes.cena3d.ampliar_palco(self._slide(ref))
        return resultado

    def _cmd_adicionar_grafo_com_atividade(self, args):
        pergunta = args.pop('pergunta')
        ref = args.pop('slide', None)
        algoritmo = str(args.pop('algoritmo', 'BFS')).upper()
        slide = self._slide(ref) if ref is not None else self._slide() if self.slides and not self._slide()['blocos'] else None
        if slide is None:
            slide = self._criar_slide(args.get('titulo') or 'Grafos')
        args['algoritmo'] = algoritmo
        self._adicionar('grafos', args, slide['i'])
        grafo = slide['blocos'][-1]
        self._adicionar('atividade', {'modalidade': 'sequencia-grafo', 'pergunta': pergunta, 'referencias': [grafo['i']]},
                        slide['i'])
        atividade = slide['blocos'][-1]
        return 'Slide %s criado com o grafo %s e a atividade %s. Gabarito: %s.' % (
            slide['i'], grafo['i'], atividade['i'], ', '.join(atividade['d']['gabarito']))

    def _adicionar(self, tipo, dados, ref=None, aparencia=None):
        tipo = str(tipo).strip().lower()
        tipo = APELIDOS.get(tipo, tipo)
        if tipo in MODALIDADES or tipo == 'quiz':
            dados = {**dados, 'modalidade': MODALIDADES.get(tipo, tipo)}
            tipo = 'atividade'
        if tipo not in TIPOS:
            _erro('Tipo "%s" não existe. Tipos: %s.' % (tipo, ', '.join(TIPOS)))
        slide = self._slide(ref)
        bloco = {'i': self._novo_id(), 'T': tipo, 'd': {}}
        dados = _apelidos_de_campo(tipo, {k: v for k, v in dados.items() if v is not None})
        self._preparar(slide, bloco, dados, novo=True)
        self._aparencia(bloco, aparencia)
        slide['blocos'].append(bloco)
        _encaixar(slide, bloco)
        self.atual = slide['i']
        return 'Bloco %s (%s) adicionado ao slide %d (%s).' % (bloco['i'], tipo, self._numero(slide), slide['i'])

    def _cmd_alterar_bloco(self, args):
        ident, ref, aparencia = args.pop('bloco'), args.pop('slide', None), args.pop('aparencia', None)
        slide, bloco = self._bloco(ident, ref)
        dados = _apelidos_de_campo(bloco['T'], _juntar_dados(args))
        if not dados and not aparencia:
            _erro('Informe em dados ou em aparencia o que mudar.')
        caminho = _o_que_muda_o_percurso(bloco['d']) if bloco['T'] == 'grafos' else None
        if dados:
            self._preparar(slide, bloco, dados, novo=False)
        self._aparencia(bloco, aparencia)
        # O gabarito acompanha o grafo novo; mudar só o título ou o desenho não mexe nele.
        if bloco['T'] == 'grafos' and _o_que_muda_o_percurso(bloco['d']) != caminho:
            for outro in slide['blocos']:
                d = outro['d']
                if d.get('modalidade') == 'sequencia-grafo' and bloco['i'] in d.get('referencias', []):
                    fundo = 'profundidade' in _simples(d.get('pergunta', ''))
                    d['gabarito'] = _percurso(dict(bloco['d'], algoritmo='DFS') if fundo else bloco['d'])
        return 'Bloco %s alterado.' % bloco['i']

    def _aparencia(self, bloco, aparencia):
        if not aparencia:
            return
        aparencia = _talvez_json(aparencia)
        if not isinstance(aparencia, dict):
            _erro('aparencia precisa ser um objeto, como {"corTexto": "#112233"}.')
        for chave in ('pos', 'pinned', 'grupo', 'abreEspaco'):
            if chave in aparencia:
                valor = aparencia.pop(chave)
                if valor in (None, ''):
                    bloco.pop(chave, None)
                else:
                    bloco[chave] = converter(valor, RAMOS[bloco['T']]['properties'][chave])
        aparencia = {k: None if v == '' else v for k, v in aparencia.items()}
        aparencia = converter(aparencia, RAMOS[bloco['T']]['properties']['aparencia'])
        novo = nuwell.mesclar(bloco.get('aparencia'), aparencia, 'aparencia')
        if novo:
            bloco['aparencia'] = novo
        else:
            bloco.pop('aparencia', None)

    def _preparar(self, slide, bloco, dados, novo):
        """Aplica `dados` sobre o bloco, completando o que o modelo não precisa saber."""
        tipo, antes = bloco['T'], bloco['d']
        if tipo == 'grafos':
            bloco['d'] = _montar_grafo(antes, dados)
            return
        if tipo == 'caixa':
            dados = _ajustar_caixa(dados)
        campos = RAMOS[tipo]['properties']['d']['properties']
        estranhos = [k for k in dados if k not in campos]
        if estranhos:
            _erro('Campo desconhecido em dados de %s: %s. Campos aceitos: %s. Veja descrever_bloco("%s").'
                  % (tipo, ', '.join(estranhos), ', '.join(campos), tipo))
        if tipo == 'artigo' and ('paginas' in dados or 'destaques' in dados):
            _erro('Páginas vêm do editor e destaques saem do texto: use destacar_no_artigo ou arrumar_destaques.')
        dados = converter(dados, RAMOS[tipo]['properties']['d'])
        if tipo in ('texto', 'lista', 'caixa', 'titulo'):
            dados = _negrito(dados)
        self._conferir_arquivos(dados)
        d = nuwell.mesclar(antes, dados, 'dados') if not novo else dados
        if tipo == 'lista':
            _limpar_lista(d, dados, antes)
        elif tipo == 'caixa':
            for parte in d.get('conteudo', []):
                if isinstance(parte, dict) and 'estrutura' in parte:
                    _limpar_itens(parte['estrutura'], parte.get('ordenada'))
        elif tipo == 'figura':
            d.setdefault('tipo', 'imagem')
            if d.get('tikz') and dados.get('escalaImagem', 1) > 1:
                _erro('Ampliar TikZ com escalaImagem faz a figura sumir. Use \\begin{tikzpicture}[scale=1.6, transform shape].')
            if 'tikz' in dados and 'tikzMotor' not in d and _COR_TIKZ.search(d['tikz']):
                d['tikzMotor'] = 'tex'  # o motor próprio troca as cores pelas do tema: vetores ficariam iguais
        elif tipo == 'fonte':
            d.setdefault('formato', 'latex')
        elif tipo == 'formas':
            _completar_formas(d)
        elif tipo == 'atividade':
            self._completar_atividade(slide, d, dados, antes)
        elif tipo == 'equacao' and isinstance(d.get('anotacoesEquacao'), dict):
            for alvo in d['anotacoesEquacao'].get('alvos', []):
                sel = alvo.get('seletor', {}) if isinstance(alvo, dict) else {}
                trecho = sel.get('latex')
                if sel.get('tipo') in ('trecho', 'matriz') and trecho and 'inicio' not in sel:
                    inicio = d.get('latex', '').find(trecho)
                    if inicio >= 0:
                        sel.update(inicio=inicio, fim=inicio + len(trecho))
        bloco['d'] = d

    def _completar_atividade(self, slide, d, dados, antes):
        modalidade = d.get('modalidade')
        if antes and modalidade != antes.get('modalidade'):
            proibidos = {'quiz': ('permiteTexto', 'permiteImagem', 'maxCaracteres', 'gabarito'),
                         'votacao': ('permiteTexto', 'permiteImagem', 'maxCaracteres', 'gabarito', 'indiceCorreto'),
                         'sequencia-grafo': ('opcoes', 'indiceCorreto', 'permiteTexto', 'permiteImagem', 'maxCaracteres')}
            for campo in proibidos.get(modalidade, ('opcoes', 'indiceCorreto', 'gabarito')):
                if campo not in dados:
                    d.pop(campo, None)
        opcoes, certo = d.get('opcoes'), d.get('indiceCorreto')
        if modalidade == 'quiz':
            if isinstance(certo, str) and opcoes and certo in opcoes:
                d['indiceCorreto'] = opcoes.index(certo)
            if 'indiceCorreto' not in d:
                _erro('Informe dados.indiceCorreto (começa em 0): a posição da resposta certa em opcoes.')
        if modalidade != 'sequencia-grafo':
            return
        grafos = {b['i']: b['d'] for b in slide['blocos'] if b['T'] == 'grafos'}
        if not grafos:
            _erro('A atividade sequencia-grafo exige um bloco grafos no mesmo slide. Adicione o grafo antes '
                  '(ou use adicionar_grafo_com_atividade).')
        refs = d.get('referencias') or [list(grafos)[-1]]
        if any(r not in grafos for r in refs):
            _erro('dados.referencias precisa citar um grafo deste slide: %s.' % ', '.join(grafos))
        d['referencias'] = refs
        grafo = grafos[refs[0]]
        ids = [v['id'] for v in grafo.get('vertices', [])]
        if not d.get('gabarito'):
            d['gabarito'] = _percurso(grafo)
        if any(v not in ids for v in d['gabarito']):
            _erro('dados.gabarito só pode citar vértices do grafo: %s.' % ', '.join(ids))

    def _cmd_remover_bloco(self, args):
        slide, bloco = self._bloco(args['bloco'], args.get('slide'))
        usam = [b['i'] for b in slide['blocos'] if bloco['i'] in b['d'].get('referencias', []) and b is not bloco
                and b['T'] == 'atividade' and b['d'].get('modalidade') == 'sequencia-grafo']
        if usam:
            _erro('A atividade %s usa o bloco %s. Remova a atividade antes.' % (', '.join(usam), bloco['i']))
        slide['blocos'].remove(bloco)
        for outro in slide['blocos']:
            if bloco['i'] in outro['d'].get('referencias', []):
                outro['d']['referencias'].remove(bloco['i'])
        _desencaixar(slide, bloco['i'])
        return 'Bloco %s removido.' % bloco['i']


# --- Grade --------------------------------------------------------------------

def _grade_vazia():
    return {'base': 'coluna', 'areas': [['.']], 'linhas': [1], 'colunas': [1], 'rolagem': True}


def _em_colunas(nomes, total):
    linhas = [nomes[i:i + total] for i in range(0, len(nomes), total)] or [[]]
    linhas[-1] = linhas[-1] + ['.'] * (total - len(linhas[-1]))
    return linhas


_COR_TIKZ = re.compile(r'\b(?:red|green|blue|cyan|magenta|yellow|orange|purple|violet|brown|teal|pink|olive|lime)\b'
                      r'|\\definecolor|\\colorlet')


def _negrito(valor):
    """**assim** apareceria com os asteriscos. Fórmulas entre $ ficam como estão."""
    if isinstance(valor, dict):
        return {k: v if k in ('latex', 'tikz') else _negrito(v) for k, v in valor.items()}
    if isinstance(valor, list):
        return [_negrito(v) for v in valor]
    if not isinstance(valor, str) or '**' not in valor:
        return valor
    partes = re.split(r'(\$\$.*?\$\$|\$[^$]*\$)', valor, flags=re.S)
    formulas = partes[1::2]
    texto = ''.join(p if i % 2 == 0 else '\0' for i, p in enumerate(partes))
    texto = re.sub(r'\*\*(?=\S)(.+?)(?<=\S)\*\*', r'\\textbf{\1}', texto)
    return re.sub('\0', lambda _: formulas.pop(0), texto)


def _ajustar_titulo(slide, blocos):
    """Título sozinho na primeira linha usa só a altura dele. Pesos escolhidos por alguém ficam."""
    g = slide['g']
    dono = g['areas'][0][0]
    titulo = next((b for b in blocos if b['i'] == dono and b['T'] == 'titulo'), None)
    if not titulo or len(g['linhas']) < 2 or any(n != dono for n in g['areas'][0]):
        return
    fator = 0.32 if titulo['d'].get('subtitulo') else 0.17
    anterior = round(fator * sum(g['linhas'][1:-1]), 2)
    if g['linhas'][0] in (1, anterior):
        g['linhas'][0] = round(fator * sum(g['linhas'][1:]), 2)


def _encaixar(slide, bloco):
    """Põe o bloco na primeira célula livre depois do último; sem vaga, abre uma linha. Sempre com rolagem."""
    g, nome, peso = slide['g'], bloco['i'], PESOS.get(bloco['T'], 1)
    g.pop('vagas', None)
    g['rolagem'] = True
    areas = g['areas']
    if all(n == '.' for linha in areas for n in linha):
        g['areas'] = [[nome] + ['.'] * (len(g['colunas']) - 1)]
        g['linhas'] = [peso]
        return
    ultima = areas[-1]
    ocupadas = [i for i, n in enumerate(ultima) if n != '.']
    livre = ocupadas[-1] + 1 if ocupadas else 0
    if livre < len(ultima):
        ultima[livre] = nome
        g['linhas'][-1] = max(g['linhas'][-1], peso)
    else:
        areas.append([nome] * len(g['colunas']))
        g['linhas'].append(peso)
        _ajustar_titulo(slide, slide['blocos'])


def _desencaixar(slide, nome):
    g = slide['g']
    g.pop('vagas', None)
    if 'unificacoes' in g:
        g['unificacoes'] = [u for u in ([n for n in grupo if n != nome] for grupo in g['unificacoes']) if len(u) > 1]
        if not g['unificacoes']:
            del g['unificacoes']
    areas = [['.' if n == nome else n for n in linha] for linha in g['areas']]
    linhas = [i for i, linha in enumerate(areas) if any(n != '.' for n in linha)]
    colunas = [c for c in range(len(g['colunas'])) if any(areas[i][c] != '.' for i in linhas)]
    if not linhas:
        g.update(areas=[['.']], linhas=[1], colunas=[1])
        return
    g['areas'] = [[areas[i][c] for c in colunas] for i in linhas]
    g['linhas'] = [g['linhas'][i] for i in linhas]
    g['colunas'] = [g['colunas'][c] for c in colunas]


# --- Completar dados ----------------------------------------------------------

def _juntar_dados(args):
    """Modelos às vezes mandam os campos soltos, fora de `dados`."""
    dados = _talvez_json(args.pop('dados', {}))
    if not isinstance(dados, dict):
        _erro('dados precisa ser um objeto JSON, como {"texto": "..."}.')
    return {**args, **dados}


def _limpar_itens(itens, ordenada):
    marcador = MARCADOR_NUMERO if ordenada else MARCADOR_PONTO
    for item in itens or []:
        if isinstance(item, dict):
            if isinstance(item.get('texto'), str):
                item['texto'] = marcador.sub('', item['texto'].strip())
            _limpar_itens(item.get('filhos'), ordenada or item.get('ordenadaFilhos'))


def _limpar_lista(d, dados, antes):
    itens = d.get('itens')
    if 'itens' in dados and isinstance(itens, list):
        if 'estrutura' not in dados:
            d.pop('estrutura', None)
            if any(isinstance(i, dict) for i in itens):
                d['estrutura'] = [i if isinstance(i, dict) else {'texto': str(i)} for i in itens]
    soltos = d.get('itens')
    # O modelo às vezes numera os itens sem marcar a lista como ordenada: sairia "• 1. ...".
    if not d.get('ordenada') and isinstance(soltos, list) and len(soltos) > 1 and all(
            re.match(r'\s*\d{1,3}[.)]\s+', str(i)) for i in soltos):
        d['ordenada'] = True
    if d.get('estrutura'):
        _limpar_itens(d['estrutura'], d.get('ordenada'))
        d['itens'] = [i.get('texto', '') for i in d['estrutura'] if isinstance(i, dict)]
    elif isinstance(itens, list):
        marcador = MARCADOR_NUMERO if d.get('ordenada') else MARCADOR_PONTO
        d['itens'] = [marcador.sub('', str(i).strip()) for i in itens]
    if not d.get('itens'):
        _erro('A lista precisa de itens, como ["Primeiro.", "Segundo."].')
    nuwell.validar_lista(d, {})


def _grupos_equilibrados(total, quantidade):
    """Faixas contíguas [início, fim) o mais iguais possível; as primeiras recebem o resto."""
    base, extra = divmod(total, quantidade)
    faixas, inicio = [], 0
    for indice in range(quantidade):
        fim = inicio + base + (1 if indice < extra else 0)
        faixas.append((inicio, fim))
        inicio = fim
    return faixas


_ABREVIACOES = ('ex', 'p', 'pp', 'fig', 'eq', 'etc', 'sr', 'sra', 'dr', 'dra', 'prof', 'obs', 'aprox', 'vol', 'cap',
                'ed', 'n', 'no')


def _segmentar_frases(texto):
    """Corte conservador: só depois de pontuação final, com maiúscula/número adiante.
    Reúne abreviações e marcadores de lista para não gerar fragmentos sem sentido."""
    partes = re.split(r'(?<=[.!?…])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9"“\'(\[])', texto.strip())
    partes = [parte.strip() for parte in partes if parte.strip()]
    juntas = []
    for parte in partes:
        anterior = juntas[-1] if juntas else ''
        if anterior and (re.search(r'(?:^|\s)(?:%s)\.$' % '|'.join(_ABREVIACOES), anterior, re.I)
                         or re.fullmatch(r'(?:\d{1,2}|[A-Za-z])\.', anterior)):
            juntas[-1] += ' ' + parte
        else:
            juntas.append(parte)
    return juntas if len(juntas) > 1 else []


def _trocar_ids(valor, mapa):
    if isinstance(valor, str):
        return mapa.get(valor, valor)
    if isinstance(valor, list):
        return [_trocar_ids(item, mapa) for item in valor]
    if isinstance(valor, dict):
        return {chave: _trocar_ids(item, mapa) for chave, item in valor.items()}
    return valor


def _simples(texto):
    """Sem acentos, pontuação nas pontas nem maiúsculas, para comparar respostas."""
    return precisao._simples(str(texto)).strip(' .;:!?"\'')


def _indice_da_resposta(correta, opcoes):
    """O modelo pequeno erra o número do índice; o texto da resposta ele acerta."""
    alvo = _simples(correta)
    for i, opcao in enumerate(opcoes):
        if _simples(opcao) == alvo:
            return i
    if alvo.isdigit() and int(alvo) < len(opcoes):
        return int(alvo)
    if len(alvo) == 1 and 0 <= ord(alvo) - ord('a') < len(opcoes):
        return ord(alvo) - ord('a')
    _erro('A resposta certa "%s" não está entre as opções. Escreva em "correta" o texto igual ao de uma das opções, '
          'e inclua a resposta certa nas opções.' % correta)


_CORES = {'vermelho': '#c62828', 'azul': '#1e63d6', 'azul escuro': '#0d2a5c', 'azul claro': '#cfe3ff',
          'verde': '#1b7f3b', 'verde escuro': '#0f4d24', 'amarelo': '#f5c518', 'laranja': '#d9690f', 'roxo': '#6a3fc4',
          'rosa': '#d6336c', 'preto': '#111111', 'branco': '#ffffff', 'cinza': '#6b7280', 'cinza claro': '#e5e7eb',
          'marrom': '#7a4a26'}
_EM_INGLES = {'red': 'vermelho', 'blue': 'azul', 'dark blue': 'azul escuro', 'light blue': 'azul claro',
              'green': 'verde', 'yellow': 'amarelo', 'orange': 'laranja', 'purple': 'roxo', 'pink': 'rosa',
              'black': 'preto', 'white': 'branco', 'gray': 'cinza', 'grey': 'cinza'}


ESTILOS_COM_ATIVO = {t: {c[0] for c, _ in campos.values() if len(c) == 2 and c[1] == 'ativo'}
                     for t, campos in ESTILOS.items()}


def _cor(valor):
    nome = _simples(valor)
    if re.fullmatch(r'#[0-9a-f]{6}', nome):
        return nome
    nome = _EM_INGLES.get(nome, nome)
    if nome in _CORES:
        return _CORES[nome]
    _erro('Cor "%s" desconhecida. Use #rrggbb ou: %s.' % (valor, ', '.join(_CORES)))


_APELIDOS_DO_DESTAQUE = {'destaque', 'cor de destaque', 'cor do destaque', 'destaque da apresentacao',
                         'cor principal', 'cor da apresentacao', 'acento', 'accent'}


def _trocar_destaque(valor):
    """Troca o apelido 'destaque' pelo token de texto que acompanha o tema e o fundo."""
    if isinstance(valor, str):
        return 'var(--harmonia-text-0)' if _simples(valor) in _APELIDOS_DO_DESTAQUE else valor
    if isinstance(valor, list):
        return [_trocar_destaque(item) for item in valor]
    if isinstance(valor, dict):
        return {chave: _trocar_destaque(item) for chave, item in valor.items()}
    return valor


def _escura(cor):
    r, g, b = (int(cor[i:i + 2], 16) for i in (1, 3, 5))
    return 0.299 * r + 0.587 * g + 0.114 * b < 128


def conferir(comando, args, pedido, antes, depois):
    """A mudança tem de ser a que o professor pediu. Levanta ValueError; devolve a frase do que mudou."""
    frase = _simples(precisao.frase_do_professor(pedido))
    if antes == depois:
        _erro('Nada mudou no slide: talvez ele já esteja assim.')
    mudados = [(a, d) for a, d in zip(antes['blocos'], depois['blocos']) if a != d]
    if len(antes['blocos']) != len(depois['blocos']) or len(mudados) > 1:
        _erro('A mudança mexeria em mais de um bloco.')
    for campo in ('texto', 'titulo', 'para'):  # o modelo não pode inventar o texto novo
        if campo in args and _simples(str(args[campo])).strip(' .') not in frase:
            _erro('O texto "%s" não está no seu pedido. Escreva-o entre aspas.' % args[campo])
    if 'de' in args and _simples(str(args['de'])).strip(' .') not in frase:
        _erro('O trecho "%s" não está no seu pedido.' % args['de'])
    if comando == 'cor_da_borda' and not re.search(r'borda|contorn|moldura', frase):
        _erro('O pedido não fala em borda. Diga o que deve ganhar a cor.')
    a, d = mudados[0] if mudados else ({'d': {}}, {'d': {}})
    velhos, novos = a['d'].get('itens') or [], d['d'].get('itens') or []
    if comando == 'remover_item':
        saiu = next((i for i, item in enumerate(velhos) if i >= len(novos) or novos[i] != item), 0)
        return 'Item %d removido: "%s".' % (saiu + 1, velhos[saiu])
    if comando == 'trocar_item':
        trocados = [(i, v, n) for i, (v, n) in enumerate(zip(velhos, novos)) if v != n]
        if not trocados:
            _erro('Nada mudou na lista: talvez o item já esteja assim.')
        return 'Item %d: "%s" virou "%s".' % (trocados[0][0] + 1, trocados[0][1], trocados[0][2])
    if comando == 'adicionar_item':
        return 'Item acrescentado: "%s".' % args['texto']
    if comando == 'trocar_trecho':
        return 'Trocado "%s" por "%s".' % (args['de'], args['para'])
    return {'mudar_titulo': lambda: 'Título mudado para "%s".' % args['titulo'],
            'numerar_lista': lambda: 'Lista numerada com %s.' % args['com'],
            'alinhar': lambda: 'Bloco %s alinhado: %s.' % (d['T'], args['lado']),
            'cor_da_borda': lambda: 'Borda %s no bloco %s.' % (args['cor'], d['T']),
            'cor_do_titulo': lambda: 'Título do bloco %s na cor %s.' % (d['T'], args['cor']),
            'tamanho_da_letra': lambda: 'Letras do slide %s.' % (args['mudanca'] + 'es')}[comando]()


def _ajustar_caixa(dados):
    """Erros comuns de modelos pequenos na caixa: chamar o texto de "rotulo" e inventar um estilo."""
    dados = dict(dados)
    descricao = dados.pop('descricao', None)
    if isinstance(descricao, str) and descricao.strip():
        dados.setdefault('texto', descricao)
    solto = dados.pop('rotulo', None)
    if isinstance(solto, str) and solto.strip():
        dados.setdefault('titulo' if dados.get('texto') else 'texto', solto)
    if dados.get('estilo') is not None:
        estilo = str(dados['estilo']).strip().lower()
        dados['estilo'] = estilo if estilo in ('normal', 'alerta', 'exemplo') else 'normal'
    return dados


def _completar_formas(d):
    formas = d.get('formas')
    if not isinstance(formas, list):
        return
    for i, forma in enumerate(formas):
        if isinstance(forma, dict):
            forma.setdefault('id', 'f%d' % (i + 1))
            base = forma.setdefault('base', {})
            if isinstance(base, dict):
                base.setdefault('forma', 'arredondado')
                base.setdefault('x', 150 + 220 * (i % 4))
                base.setdefault('y', 150 + 180 * (i // 4))
    for i, ligacao in enumerate(d.get('ligacoes') or []):
        if isinstance(ligacao, dict):
            ligacao.setdefault('id', 'l%d' % (i + 1))


def _vizinhos(d):
    viz = {v['id']: [] for v in d.get('vertices', [])}
    for a in d.get('arestas', []):
        if a['de'] in viz and a['para'] in viz:
            viz[a['de']].append(a['para'])
            if not d.get('dirigido', True):
                viz[a['para']].append(a['de'])
    return viz


def _apelidos_de_campo(tipo, dados):
    """Modelos pequenos chamam o texto de "conteudo"."""
    if tipo in ('texto', 'caixa', 'citacao') and 'conteudo' in dados and 'texto' not in dados:
        dados = dict(dados)
        dados['texto'] = dados.pop('conteudo')
    return dados


def _o_que_muda_o_percurso(d):
    return ([v['id'] for v in d.get('vertices', [])], [(a['de'], a['para']) for a in d.get('arestas', [])],
            [d.get(c) for c in ('origem', 'destino', 'dirigido', 'algoritmo')])


def _percurso(d):
    """Ordem de visita (BFS ou DFS) da origem até o destino, se houver destino."""
    viz = _vizinhos(d)
    if not viz:
        _erro('O grafo não tem vértices.')
    origem = d.get('origem') if d.get('origem') in viz else next(iter(viz))
    fundo = d.get('algoritmo') == 'DFS'
    ordem, vistos, fila = [], set(), deque([origem])
    while fila:
        u = fila.pop() if fundo else fila.popleft()
        if fundo and u in vistos:
            continue
        ordem.append(u)
        vistos.add(u)
        if fundo:
            fila.extend(v for v in reversed(viz[u]) if v not in vistos)
        else:
            for v in viz[u]:
                if v not in vistos:
                    vistos.add(v)
                    fila.append(v)
    destino = d.get('destino')
    if destino in viz and destino != origem:
        if destino not in ordem:
            _erro('O destino %s não é alcançável a partir de %s. Ligue-o com uma aresta.' % (destino, origem))
        ordem = ordem[:ordem.index(destino) + 1]
    return ordem


def _ler_vertices(valor):
    valor = _talvez_json(valor)
    if isinstance(valor, str):
        valor = [p for p in re.split(r'[\s,;]+', valor) if p]
    if not isinstance(valor, list):
        _erro('vertices precisa ser uma lista, como ["A","B","C"].')
    return [copy.deepcopy(v) if isinstance(v, dict) else {'id': str(v).strip()} for v in valor]


def _ler_arestas(valor, ids):
    valor = _talvez_json(valor)
    if isinstance(valor, str):
        valor = [p for p in re.split(r'[,;\n]+', valor) if p.strip()]
    if not isinstance(valor, list):
        _erro('arestas precisa ser uma lista, como ["A-B","B-C"].')
    saida = []
    for item in valor:
        if isinstance(item, list) and len(item) in (2, 3):
            item = {'de': item[0], 'para': item[1], **({'peso': item[2]} if len(item) == 3 else {})}
        if isinstance(item, str):
            texto, peso = item.strip(), None
            com_peso = re.fullmatch(r'(.+?)\s*[:=]\s*(-?\d+(?:[.,]\d+)?)', texto)
            if com_peso:
                texto, peso = com_peso.group(1), com_peso.group(2)
            cortes = [(texto[:m.start()].strip(), texto[m.end():].strip()) for m in re.finditer(r'->|→|--|-|–', texto)]
            par = next(((a, b) for a, b in cortes if a in ids and b in ids), None)
            if not par:
                _erro('Aresta inválida: "%s". Use "A-B" com vértices que existem (%s).' % (item, ', '.join(ids)))
            item = {'de': par[0], 'para': par[1], **({'peso': peso} if peso is not None else {})}
        if not isinstance(item, dict):
            _erro('Cada aresta precisa ser um texto "A-B".')
        item = dict(item)
        item.setdefault('peso', 1)
        item['peso'] = converter(item['peso'], {'type': 'number'})
        saida.append(item)
    return saida


def _montar_grafo(antes, dados):
    dados = dict(dados)
    layout = str(dados.pop('layout', '')).strip().lower()
    gerar = _talvez_json(dados.pop('gerar', None))
    d = copy.deepcopy(antes) if antes else {'dirigido': False, 'plano': '2d'}
    campos = RAMOS['grafos']['properties']['d']['properties']
    estranhos = [k for k in dados if k not in campos]
    if estranhos:
        _erro('Campo desconhecido em dados de grafos: %s. Campos aceitos: layout, gerar, %s.'
              % (', '.join(estranhos), ', '.join(campos)))
    if gerar:
        gerar = {'modelo': gerar} if isinstance(gerar, str) else dict(gerar)
        modelo = gerar.pop('modelo', None)
        modelos = ('tree', 'bipartite', 'neural', 'smallworld', 'random', 'hypercube', 'grid', 'communities', 'complete', 'ring', 'star')
        if modelo not in modelos:
            _erro('gerar.modelo precisa ser um de: %s.' % ', '.join(modelos))
        feito = nuwell._grafo_gerar(modelo, ['%s=%s' % p for p in gerar.items()], plano=d.get('plano', '2d'), semente=1)
        d.update(feito)
        d.pop('passo', None)
    vertices, arestas = dados.pop('vertices', None), dados.pop('arestas', None)
    for chave, valor in dados.items():
        if valor is None:
            d.pop(chave, None)
        else:
            d[chave] = valor
    if vertices is not None:
        antigos = {v['id']: v for v in d.get('vertices', [])}
        d['vertices'] = [{**antigos.get(v.get('id'), {}), **v} for v in _ler_vertices(vertices)]
    lista = d.get('vertices', [])
    ids = [str(v.get('id')) for v in lista]
    if not ids:
        _erro('O grafo precisa de vertices, como ["A","B","C"].')
    if arestas is not None:
        d['arestas'] = _ler_arestas(arestas, ids)
        if any(a['peso'] != 1 for a in d['arestas']):
            d.setdefault('pesos', True)
    elif vertices is not None:
        d['arestas'] = [a for a in d.get('arestas', []) if a['de'] in ids and a['para'] in ids]
    d.setdefault('arestas', [])
    d.setdefault('pesos', False)
    for campo in ('origem', 'destino'):
        if campo in d and d[campo] not in ids and not (campo == 'destino' and d[campo] == ''):
            if campo in dados:
                _erro('%s "%s" não é um vértice. Vértices: %s.' % (campo, d[campo], ', '.join(ids)))
            del d[campo]
    d.setdefault('origem', ids[0])
    sem_posicao = any(not all(c in v for c in 'xy') for v in lista)
    if layout or sem_posicao or (antes and arestas is not None):
        d['vertices'] = _posicionar(d, layout or 'auto')
    for v in d['vertices']:
        v.setdefault('z', 0)
    return converter(d, RAMOS['grafos']['properties']['d'])


def _posicionar(d, layout):
    vertices, arestas = d['vertices'], d['arestas']
    tipos = {'niveis': 'levels', 'circulo': 'circle', 'forca': 'force', 'grade': 'sphere', 'auto': None}
    if layout not in tipos:
        _erro('layout precisa ser auto, niveis, circulo, forca ou grade.')
    tipo = tipos[layout]
    viz = _vizinhos({**d, 'dirigido': False})
    if tipo is None:  # a forma do grafo escolhe o desenho
        alcance = _percurso({'vertices': vertices, 'arestas': arestas, 'dirigido': False, 'origem': d['origem']})
        if len(alcance) == len(vertices) and len(arestas) == len(vertices) - 1:
            tipo = 'levels'
        elif len(vertices) > 2 and all(len(x) == 2 for x in viz.values()):
            tipo = 'circle'
        else:
            tipo = 'force'
    ordem = list(range(len(vertices)))
    if tipo == 'circle':  # segue as ligações para as arestas não se cruzarem
        caminho = _percurso({'vertices': vertices, 'arestas': arestas, 'dirigido': False, 'algoritmo': 'DFS',
                             'origem': d['origem']})
        posicao = {nome: i for i, nome in enumerate(caminho)}
        ordem.sort(key=lambda i: posicao.get(vertices[i]['id'], len(posicao)))
    soltos = [{k: v for k, v in vertices[i].items() if k not in ('x', 'y', 'z') or vertices[i].get('fixo')} for i in ordem]
    feitos = nuwell._grafo_layout(soltos, arestas, tipo, plano=d.get('plano', '2d'), dirigido=d.get('dirigido', False),
                                  origem=d['origem'])
    por_id = {v['id']: v for v in feitos}
    return [por_id[v['id']] for v in vertices]


def _rotulo(bloco):
    d = bloco['d']
    for chave in ('titulo', 'pergunta', 'texto', 'latex', 'valor', 'legenda', 'codigo', 'cena', 'mermaid', 'aparelho', 'estilo', 'modo'):
        valor = d.get(chave)
        if isinstance(valor, list):
            valor = ''.join(v if isinstance(v, str) else v.get('t', '') for v in valor)
        if isinstance(valor, str) and valor.strip():
            return ' '.join(valor.split())[:60]
    for chave in ('itens', 'cabecalhos'):
        if d.get(chave):
            return ', '.join(map(str, d[chave]))[:60]
    if d.get('eventos'):
        return ', '.join(e['titulo'] for e in d['eventos'])[:60]
    if d.get('vertices'):
        return '%d vértices' % len(d['vertices'])
    return RESUMOS[bloco['T']]
