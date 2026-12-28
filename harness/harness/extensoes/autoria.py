import json

from .. import autoria
from ..estilos import funcao
from .cena3d import _ETAPAS

TIPOS = ()
PALAVRAS = r'aula|experimento|laborat[oó]rio|demonstra|pedag[oó]g|revise'
CAMPOS = ('titulo', 'cena', 'previsao', 'observacao', 'interpretacao')
FERRAMENTAS = [
    funcao('padroes_de_autoria', 'Consulta padrões pedagógicos e critérios para escolher visualizações.'),
    funcao('revisar_aula', 'Localiza possíveis problemas de densidade e cartões ocultos no deck.'),
    funcao('criar_experimento', 'Cria três slides com previsão, observação na cena 3D do catálogo e interpretação. '
           'Com etapas, você define foco, zoom e perguntas depois da visão geral, no lugar das etapas do catálogo. '
           'Consulte os ids das peças em cena3d_catalogo.',
           {**{campo: {'type': 'string'} for campo in CAMPOS}, 'etapas': _ETAPAS}, CAMPOS),
]


def executar(projeto, nome, args):
    if nome == 'criar_experimento':
        return autoria.experiencia(projeto, **args)
    resultado = autoria.revisar(projeto) if nome == 'revisar_aula' else autoria.PADROES
    return json.dumps(resultado, ensure_ascii=False)
