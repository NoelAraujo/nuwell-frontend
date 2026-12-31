"""Anotações estruturadas em uma equação: alvo no LaTeX + comentário."""
from .. import estilos

PALAVRAS = r'\b(?:anota\w*|anotacao|anotacoes|coment\w*)\b'
TIPOS = ()
_S = {'type': 'string'}
_ESTILOS = ('chamadas', 'chaves', 'margem', 'proximos')

FERRAMENTAS = [
    estilos.funcao('anotar_equacao',
                   'Adiciona uma anotação a um trecho do LaTeX de uma equação. O trecho precisa existir uma vez '
                   'na fórmula; alvo, posição, ids e estilo são preenchidos. Para várias anotações, chame uma '
                   'vez para cada trecho.',
                   {'bloco': _S, 'trecho': _S, 'titulo': _S, 'texto': _S,
                    'estilo': {'type': 'string', 'enum': list(_ESTILOS)}},
                   ['bloco', 'trecho']),
]


def _erro(mensagem):
    raise ValueError(mensagem)


def _novo_id(doc, prefixo):
    usados = set()
    for grupo in ('alvos', 'comentarios', 'marcas'):
        for item in doc.get(grupo) or []:
            if isinstance(item, dict) and isinstance(item.get('id'), str):
                usados.add(item['id'])
    n = 1
    while '%s%d' % (prefixo, n) in usados:
        n += 1
    return '%s%d' % (prefixo, n)


def executar(projeto, nome, args):
    if nome != 'anotar_equacao':
        _erro('Ferramenta desconhecida.')
    bloco = projeto._bloco(args['bloco'], args.get('slide'))[1]
    if bloco.get('T') != 'equacao':
        _erro('O bloco %s é %s, não uma equação.' % (bloco.get('i'), bloco.get('T')))
    dados = bloco.get('d') or {}
    latex = dados.get('latex')
    if not isinstance(latex, str) or not latex.strip():
        _erro('A equação ainda não tem uma fórmula em latex.')
    trecho = str(args.get('trecho') or '')
    if not trecho:
        _erro('Informe o trecho exato do LaTeX que a anotação destaca.')
    vezes = latex.count(trecho)
    if not vezes:
        _erro('O trecho "%s" não aparece no LaTeX da equação.' % trecho)
    if vezes > 1:
        _erro('O trecho "%s" aparece %d vezes no LaTeX; informe um trecho maior e único.' % (trecho, vezes))
    doc = dados.get('anotacoesEquacao')
    if doc is None:
        doc = {'estilo': 'chamadas', 'alvos': [], 'comentarios': []}
    elif not isinstance(doc, dict):
        _erro('As anotações da equação estão em formato inválido.')
    alvos = doc.get('alvos')
    comentarios = doc.get('comentarios')
    if not isinstance(alvos, list) or not isinstance(comentarios, list):
        _erro('As anotações da equação estão incompletas; revise o bloco.')
    if len(comentarios) >= 6:
        _erro('A equação já tem 6 comentários, o máximo do editor; edite ou remova um antes.')
    if len(alvos) >= 64:
        _erro('A equação já tem 64 alvos de anotação, o máximo do editor.')
    estilo = args.get('estilo')
    if estilo:
        if estilo not in _ESTILOS:
            _erro('Estilo desconhecido: %s. Aceitos: %s.' % (estilo, ', '.join(_ESTILOS)))
        doc['estilo'] = estilo
    elif not doc.get('estilo'):
        doc['estilo'] = 'chamadas'
    titulo = str(args.get('titulo') or '').strip() or trecho[:80] or 'Anotação'
    if len(titulo) > 80:
        _erro('O título da anotação aceita até 80 caracteres.')
    texto = args.get('texto')
    if texto is not None:
        texto = str(texto)
        if len(texto) > 240:
            _erro('O texto da anotação aceita até 240 caracteres.')
    alvo = _novo_id(doc, 'a')
    comentario = _novo_id(doc, 'c')
    inicio = latex.find(trecho)
    alvos.append({'id': alvo, 'seletor': {'tipo': 'trecho', 'inicio': inicio, 'fim': inicio + len(trecho),
                                          'latex': trecho}})
    item = {'id': comentario, 'alvo': alvo, 'titulo': titulo}
    if texto:
        item['texto'] = texto
    comentarios.append(item)
    doc['alvos'] = alvos
    doc['comentarios'] = comentarios
    dados['anotacoesEquacao'] = doc
    return 'Anotação "%s" adicionada ao trecho "%s" da equação %s.' % (titulo, trecho, bloco.get('i'))
