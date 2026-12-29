import json

from .. import autoria
from ..estilos import funcao
from .cena3d import _ETAPAS

TIPOS = ()
_S = {'type': 'string'}
PALAVRAS = r'aula|dedu[zç]|demonstr|previs|experimento|laborat[oó]rio|demonstra|pedag[oó]g|revise'
CAMPOS = ('titulo', 'cena', 'previsao', 'observacao', 'interpretacao')
FERRAMENTAS = [
    funcao('padroes_de_autoria', 'Consulta padrões pedagógicos e critérios para escolher visualizações.'),
    funcao('criar_deducao',
           'Cria um slide com uma dedução inteira em um bloco alinhado, resultado em destaque e conferência. Prefira a vários blocos '
           'de equação. Até 6 passos; divida as mais longas.',
           {'titulo': _S, 'passos': {'type': 'array', 'items': _S, 'description':
               'Uma linha em LaTeX por passo, sem $. Continue uma linha começando por =. O alinhamento é automático.'},
            'resultado': {'type': 'string', 'description': 'Equação final em LaTeX; sai dentro de uma caixa.'},
            'comentario': {'type': 'string', 'description': 'Conferência ou interpretação curta, com $...$.'},
            'tikz': {'type': 'string', 'description': 'Figura opcional ao lado: \\begin{tikzpicture}...'},
            'categoria': _S}, ['titulo', 'passos']),
    funcao('criar_pergunta',
           'Cria um slide de quiz com contexto opcional e gabarito comentado no clique seguinte. Sem gabarito, retome a resposta depois.',
           {'titulo': _S, 'pergunta': _S, 'opcoes': {'type': 'array', 'items': _S},
            'correta': {'type': 'string', 'description': 'Texto da alternativa certa, igual ao de opcoes.'},
            'gabarito': {'type': 'string', 'description': 'Explicação da resposta.'}, 'contexto': _S, 'categoria': _S},
           ['titulo', 'pergunta', 'opcoes', 'correta']),
    funcao('revisar_aula', 'Localiza possíveis problemas de densidade e cartões ocultos no deck.'),
    funcao('criar_experimento', 'Cria três slides com previsão, observação na cena 3D do catálogo e interpretação. '
           'Com etapas, você define foco, zoom e perguntas depois da visão geral, no lugar das etapas do catálogo. '
           'Consulte os ids das peças em cena3d_catalogo.',
           {**{campo: {'type': 'string'} for campo in CAMPOS}, 'etapas': _ETAPAS}, CAMPOS),
]


def executar(projeto, nome, args):
    if nome == 'criar_experimento':
        return autoria.experiencia(projeto, **args)
    if nome in ('criar_deducao', 'criar_pergunta'):
        return (autoria.deducao if nome == 'criar_deducao' else autoria.pergunta)(projeto, **args)
    resultado = autoria.revisar(projeto) if nome == 'revisar_aula' else autoria.PADROES
    return json.dumps(resultado, ensure_ascii=False)
