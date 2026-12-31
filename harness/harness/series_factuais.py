"""Séries factuais com contexto isolado por ficha e uma única publicação."""
import copy
import re
from contextlib import nullcontext


from . import fontes_zodiaco, tarefas


def reconhecer(frase):
    f = tarefas._simples(frase)
    if tarefas.pede_atividade(f):
        return False
    return all(re.search(p, f) for p in (
        r'\b(crie|criar|faca|monte|refaca|gere|quero)\b', r'\b(12|doze) slides\b',
        r'\b(constelac|signo|zodiaco)', r'\b(nascimento|datas?|periodo)',
        r'\bcav[ae]leiros? de ouro\b'))


def planejar(cliente, cancelamento, modelo, frase, datas):
    for tentativa in range(3):
        cancelamento.conferir()
        r = tarefas._pedir(cliente, cancelamento, modelo, {'signos': tarefas._lista(12)},
                           'Planeje a apresentação. Liste uma vez cada signo da fonte em ordem zodiacal. '
                           'Preserve a grafia. Sem datas ou números.',
                           frase + '\nFonte: ' + ', '.join(datas), temperatura=tentativa * 0.2)
        nomes = r.get('signos')
        if nomes == list(datas):
            return nomes
    raise ValueError('O modelo não conseguiu ordenar os 12 signos.')


def preencher(cliente, cancelamento, modelo, nome, datas, personagens):
    campos = {'periodo': {'type': 'string'}, 'cavaleiro': {'type': 'string'}}
    fonte = '\n'.join(f'{s}: {d}' for s, d in datas.items()) + '\n' + ', '.join(personagens)
    pedido = f'Fontes:\n{fonte}\nGere apenas a ficha de {nome}.'
    for tentativa in range(3):
        cancelamento.conferir()
        r = tarefas._pedir(cliente, cancelamento, modelo, campos,
                           'Consulte as fontes e extraia o período e o Cavaleiro de Ouro do signo solicitado. '
                           'Use as datas por extenso, sem ano. Inclua o signo no nome do cavaleiro. '
                           'Se houver sucessores, use o primeiro personagem listado para essa casa.',
                           pedido, temperatura=tentativa * 0.15)
        periodo, cavaleiro = r.get('periodo'), r.get('cavaleiro')
        if isinstance(cavaleiro, str) and cavaleiro + ' de ' + nome in personagens:
            cavaleiro += ' de ' + nome
        if (isinstance(periodo, str) and termos(periodo) == termos(datas[nome])
                and cavaleiro == next(n for n in personagens if n.endswith(' de ' + nome))):
            return dict(constelacao=nome, periodo=formatar(periodo), cavaleiro=cavaleiro)
        # Em caso de erro, reduza a leitura ao trecho da fonte pertinente.
        trecho = [n for n in personagens if n.endswith(' de ' + nome)]
        campos = {'periodo': {'type': 'string', 'enum': list(datas.values())},
                  'cavaleiro': {'type': 'string', 'enum': personagens}}
        pedido = f'Fonte de datas: {nome} — {datas[nome]}. Lista de personagens: {", ".join(trecho)}. '
        pedido += f'Extraia o período e o primeiro nome completo da casa de {nome}.'
    raise ValueError(f'Não consegui validar a ficha de {nome}.')


def termos(periodo):
    return re.findall(r'\d+|[a-zç]{3,}', periodo.lower())


def formatar(periodo):
    inicio, mes, fim, ultimo = termos(periodo)
    return f'{inicio} de {mes} a {fim} de {ultimo}'


def montar(projeto, dados):
    nome = dados['constelacao']
    projeto.executar('novo_slide', {'categoria': nome})
    projeto.executar('adicionar_bloco', {'tipo': 'titulo', 'dados': {
        'titulo': f'Constelação de {nome}', 'semSubtitulo': True}})
    for titulo, texto in [('Período de nascimento (aprox.)', dados['periodo']),
                          ('Cavaleiro de Ouro', dados['cavaleiro'])]:
        projeto.executar('adicionar_bloco', {'tipo': 'caixa', 'dados': {'titulo': titulo, 'texto': texto}})
    titulo, periodo, cavaleiro = [b['i'] for b in projeto.slides[-1]['blocos']]
    projeto.executar('configurar_slide', {'config': {
        'fragmentacaoAutomatica': False, 'grade': [[titulo, titulo], [periodo, cavaleiro]],
        'linhas': [1, 3]}})


def criar(projeto, cliente, cancelamento, modelo, frase, emitir):
    original = getattr(projeto, 'projeto', None)
    trava = projeto.trava if original is not None else nullcontext()
    if original is None:
        original = projeto
    with trava:
        foto = original.ndjson()
        candidato = copy.deepcopy(original)
    candidato.definir_trava(False)
    substituir = re.match(r'^(?:por favor,? )?(substitua|refaca) (?:todos )?os slides (?:atuais|existentes)\b',
                           tarefas._simples(frase))
    if substituir:
        candidato.slides.clear()
        candidato.atual = None
    inicio = len(candidato.slides)
    if not inicio:
        candidato.executar('configurar_aula', {'config': {'titulo': 'As 12 casas do Zodíaco'}})
    datas, personagens = fontes_zodiaco.consultar()
    for nome in planejar(cliente, cancelamento, modelo, frase, datas):
        emitir('etapa', nome='preparando')
        dados = preencher(cliente, cancelamento, modelo, nome, datas, personagens)
        emitir('ferramenta', nome='novo_slide', args=dados)
        montar(candidato, dados)
    with trava:
        cancelamento.conferir()
        if original.ndjson() != foto:
            raise ValueError('A apresentação mudou durante a geração. Nenhum slide foi gravado.')
        original.definir_trava(False)
        original.cabecalho, original.slides = candidato.cabecalho, candidato.slides
        original.atual = original.slides[inicio]['i']
    return 'Criei 12 slides com os períodos de nascimento e os Cavaleiros de Ouro.'
