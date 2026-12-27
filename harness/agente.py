"""Ciclo do agente: conversa com o modelo, executa as ferramentas no projeto e emite os eventos."""
import json
import re

from .ollama import Cancelado, ErroOllama, sem_ferramentas

MAX_VOLTAS = 20
CARACTERES_POR_TOKEN = 3        # estimativa conservadora para português e JSON
MAX_CHAMADAS_POR_VOLTA = 16
MAX_ERROS_SEGUIDOS = 8


class _Limite(Exception):
    pass


def _cortar(texto, maximo):
    return texto if len(texto) <= maximo else texto[:maximo] + ' […cortado]'


def _tamanho(objeto):
    return len(json.dumps(objeto, ensure_ascii=False))


def _encurtar(valor, maximo=80):
    if isinstance(valor, str):
        return _cortar(valor, maximo)
    if isinstance(valor, list):
        curta = [_encurtar(v, maximo) for v in valor[:4]]
        return curta + ['…'] if len(valor) > 4 else curta
    if isinstance(valor, dict):
        return {k: _encurtar(v, maximo) for k, v in valor.items()}
    return valor


NUMEROS = {'dois': 2, 'duas': 2, 'três': 3, 'quatro': 4, 'cinco': 5, 'seis': 6, 'oito': 8}


def _repartir(projeto, pedido, slides_antes, emitir):
    """Modelos pequenos pedem um slide e empilham nele o que era para vários: o harness reparte."""
    achado = re.search(r'\b([2-9]|1\d|%s)\s+slides\b' % '|'.join(NUMEROS), pedido, re.I)
    if not achado or not hasattr(projeto, 'repartir'):
        return
    quantos = NUMEROS.get(achado[1].lower()) or int(achado[1])
    if projeto.repartir(slides_antes, quantos):
        emitir('aula', resumo=projeto.resumo())


SO_DESIGN = ('colorir', 'estilo_da_caixa', 'organizar_em_colunas', 'mudar_tema', 'mudar_transicao')
DE_DESIGN = SO_DESIGN + ('ver_aula', 'mover', 'remover_bloco', 'remover_slide')
_PEDE_DESIGN = re.compile(r'\b(mov[ae]|reorden|de lugar|cor\b|cores|fundo|colunas?|tema|transi|estilo|remov|apag)', re.I)
_PEDE_TEXTO = re.compile(r'\b(adicion|cri[ae]|acrescent|escrev|inclu|explique|monte|troque o t|reescrev|corrij|resum)', re.I)


def _escolher_ferramentas(todas, pedido):
    """Pedido só de design recebe só ferramentas de design: assim o modelo não tem como reescrever o texto."""
    do_professor = pedido.split('Pedido do professor:')[-1].split('\n')[0]
    so_design = _PEDE_DESIGN.search(do_professor) and not _PEDE_TEXTO.search(do_professor)
    nome = lambda f: f['function']['name']
    escolhidas = [f for f in todas if (nome(f) in DE_DESIGN if so_design else nome(f) not in SO_DESIGN)]
    return escolhidas or todas


def descrever_aula(resumo, maximo=1500):
    """Resumo em poucas linhas da aula atual, para o modelo saber o que já existe."""
    linhas = ['Título: %s' % resumo.get('titulo', '')]
    for slide in resumo.get('slides') or []:
        blocos = '; '.join('%s %s "%s"' % (b.get('id'), b.get('tipo'), _cortar(str(b.get('rotulo', '')), 40))
                           for b in slide.get('blocos') or [])
        linhas.append('Slide %s (%s): %s' % (slide.get('id'), slide.get('categoria'), blocos or 'vazio'))
    return _cortar('\n'.join(linhas), maximo)


def compactar(inicio, voltas, limite, resumo):
    """Monta as mensagens a enviar dentro do limite de caracteres.

    `inicio` são as mensagens de sistema e do usuário; `voltas` é uma lista de listas (resposta do modelo
    seguida dos resultados). A última volta vai inteira; as anteriores são encurtadas e, se preciso,
    as mais antigas saem, substituídas pelo estado atual da aula.
    """
    def juntar(blocos):
        return [m for bloco in blocos for m in bloco]

    if _tamanho(inicio + juntar(voltas)) <= limite:
        return inicio + juntar(voltas)
    curtas = []
    for bloco in voltas[:-1]:
        novo = []
        for m in bloco:
            m = dict(m)
            if m['role'] == 'tool':
                m['content'] = _cortar(m['content'], 160)
            else:
                m['content'] = _cortar(m.get('content', ''), 160)
                if m.get('tool_calls'):
                    m['tool_calls'] = [{'function': {'name': c['function']['name'],
                                                     'arguments': _encurtar(c['function']['arguments'])}}
                                       for c in m['tool_calls']]
            novo.append(m)
        curtas.append(novo)
    curtas += voltas[-1:]
    aviso = []
    while len(curtas) > 1 and _tamanho(inicio + aviso + juntar(curtas)) > limite:
        curtas.pop(0)
        aviso = [{'role': 'user', 'content': 'As chamadas mais antigas foram omitidas. Não repita o que já está '
                  'na aula. Estado atual:\n' + descrever_aula(resumo)}]
    return inicio + aviso + juntar(curtas)


def _argumentos(bruto):
    if isinstance(bruto, str):
        try:
            bruto = json.loads(bruto or '{}')
        except ValueError:
            raise ValueError('Os argumentos não são um JSON válido.')
    if bruto is None:
        return {}
    if not isinstance(bruto, dict):
        raise ValueError('Os argumentos precisam ser um objeto JSON.')
    return bruto


class _Protecao:
    """Impede que o modelo fique repetindo a mesma chamada."""

    def __init__(self):
        self.falhas = {}
        self.feitas = set()      # chamadas que mudaram a aula desde o último slide criado
        self.anterior = None
        self.repeticoes = 0
        self.erros_seguidos = 0

    def antes(self, assinatura):
        self.repeticoes = self.repeticoes + 1 if assinatura == self.anterior else 1
        self.anterior = assinatura
        if self.repeticoes >= 5:
            raise _Limite('O modelo ficou repetindo a mesma chamada e a execução foi interrompida.')
        if assinatura in self.feitas:
            return ('Você já fez exatamente esta chamada e ela deu certo. Não repita. Passe para a próxima '
                    'parte do pedido ou, se terminou, responda sem chamar ferramentas.')
        return None

    def depois(self, nome, assinatura, ok, mudou):
        aviso = ''
        if ok:
            self.erros_seguidos = 0
            if mudou:
                if 'slide' in nome:
                    self.feitas.clear()
                if nome.startswith('adicionar_'):
                    # Com conteúdo no slide, outro novo_slide igual já não é repetição.
                    self.feitas = {s for s in self.feitas if not s.startswith('novo_slide')}
                self.feitas.add(assinatura)
        else:
            self.erros_seguidos += 1
            vezes = self.falhas[assinatura] = self.falhas.get(assinatura, 0) + 1
            if vezes >= 3 or self.erros_seguidos >= MAX_ERROS_SEGUIDOS:
                raise _Limite('O modelo errou várias vezes seguidas sem se corrigir e a execução foi interrompida.')
            if vezes == 2:
                aviso = ' Você repetiu a mesma chamada com o mesmo erro. Mude os argumentos ou siga em frente.'
        return aviso


def _foto(projeto):
    try:
        return projeto.ndjson()
    except Exception:
        return None


def executar(projeto, pedido, modelo, emitir, cancelamento, cliente, pensar=False, temperatura=0.5,
             contexto=8192, max_voltas=MAX_VOLTAS):
    """Roda uma execução completa. `emitir(tipo, **campos)` recebe os eventos; o último é sempre `fim`."""
    emitir('inicio', modelo=modelo, pedido=pedido)
    try:
        estado, mensagem = _ciclo(projeto, pedido, modelo, emitir, cancelamento, cliente, pensar,
                                  temperatura, contexto, max_voltas)
    except Cancelado:
        estado, mensagem = 'cancelado', 'A execução foi cancelada. O que já foi montado continua na aula.'
    except _Limite as erro:
        estado, mensagem = 'limite', str(erro)
    except ErroOllama as erro:
        estado, mensagem = 'erro', str(erro)
    except Exception as erro:  # defeito nosso ou do projeto: a página precisa receber o fim
        estado, mensagem = 'erro', 'Ocorreu um erro interno no harness: %s: %s' % (type(erro).__name__, erro)
    emitir('fim', estado=estado, mensagem=mensagem)
    return estado


def _ciclo(projeto, pedido, modelo, emitir, cancelamento, cliente, pensar, temperatura, contexto, max_voltas):
    capacidades = cliente.capacidades(modelo)
    cancelamento.conferir()
    if capacidades and 'tools' not in capacidades:
        raise ErroOllama(sem_ferramentas(modelo))
    pensar = bool(pensar) and 'thinking' in capacidades

    # Só o que o professor escreveu libera caminhos e endereços de imagem ou vídeo.
    if hasattr(projeto, 'permitir_arquivos'):
        try:
            projeto.permitir_arquivos(pedido)
        except AttributeError:  # projeto sem arquivos, como o falso dos testes
            pass
    ferramentas = _escolher_ferramentas(projeto.ferramentas(), pedido)
    conteudo = pedido
    if projeto.resumo().get('slides'):
        conteudo = ('Aula atual (continue a partir dela, sem recriar o que já existe):\n%s\n\nPedido: %s'
                    % (descrever_aula(projeto.resumo()), pedido))
    inicio = [{'role': 'system', 'content': projeto.prompt_sistema()}, {'role': 'user', 'content': conteudo}]

    reserva = min(contexto // 3, 3000)  # espaço deixado para a resposta
    limite = max((contexto - reserva) * CARACTERES_POR_TOKEN - _tamanho(ferramentas), 3000)
    maximo_resultado = min(max(limite // 3, 1000), 6000)

    voltas, protecao, vazias = [], _Protecao(), 0
    cortes = 0
    slides_antes = len(projeto.resumo().get('slides') or [])
    for _ in range(max_voltas):
        cancelamento.conferir()
        corpo = {'model': modelo, 'messages': compactar(inicio, voltas, limite, projeto.resumo()),
                 'tools': ferramentas, 'think': pensar,
                 'options': {'num_ctx': contexto, 'temperature': temperatura,
                             'num_predict': min(max(contexto // 2, 1024), 2048)}}
        texto, chamadas, motivo = [], [], None
        for pedaco in cliente.chat(corpo, cancelamento):
            mensagem = pedaco.get('message') or {}
            if mensagem.get('thinking'):
                emitir('pensando', texto=mensagem['thinking'])
            if mensagem.get('content'):
                texto.append(mensagem['content'])
                emitir('resposta', texto=mensagem['content'])
            chamadas.extend(mensagem.get('tool_calls') or [])
            if pedaco.get('done'):
                motivo = pedaco.get('done_reason')
        texto = ''.join(texto)

        if not chamadas:
            if motivo == 'length':
                cortes += 1
                if cortes == 1:  # modelos pequenos às vezes se perdem escrevendo: uma segunda chance
                    voltas.append([{'role': 'user', 'content': 'A sua resposta ficou longa demais e foi descartada. '
                                                               'Chame uma ferramenta agora, com textos curtos.'}])
                    continue
                raise _Limite('A resposta do modelo foi cortada por falta de espaço. Aumente o contexto ou '
                              'faça um pedido menor.')
            if texto.strip():
                _repartir(projeto, pedido, slides_antes, emitir)
                return 'concluido', 'A execução terminou.'
            vazias += 1
            if vazias >= 2:
                return 'erro', 'O modelo parou de responder sem concluir. Tente de novo ou escolha outro modelo.'
            voltas.append([{'role': 'user', 'content': 'Continue: chame a próxima ferramenta ou, se terminou, '
                                                       'escreva uma frase dizendo o que foi feito.'}])
            continue

        vazias = 0
        bloco = [{'role': 'assistant', 'content': texto, 'tool_calls': []}]
        voltas.append(bloco)
        for chamada in chamadas[:MAX_CHAMADAS_POR_VOLTA]:
            cancelamento.conferir()
            funcao = chamada.get('function') or {}
            nome = str(funcao.get('name') or '')
            erro = None
            try:
                args = _argumentos(funcao.get('arguments'))
            except ValueError as problema:
                args, erro = {}, str(problema)
            bloco[0]['tool_calls'].append({'function': {'name': nome, 'arguments': args}})
            assinatura = nome + json.dumps(funcao.get('arguments'), sort_keys=True, ensure_ascii=False)
            emitir('ferramenta', nome=nome, args=args)
            repetida = protecao.antes(assinatura)
            erro = erro or repetida
            mudou = False
            if erro is None:
                antes = _foto(projeto)
                try:
                    resultado = str(projeto.executar(nome, json.loads(json.dumps(args))))
                except ValueError as problema:
                    erro = str(problema)
                except Exception as problema:  # argumento com tipo ou formato inesperado
                    erro = 'Argumentos inválidos (%s: %s).' % (type(problema).__name__, problema)
                mudou = _foto(projeto) != antes
            ok = erro is None
            if not ok:
                resultado = 'Erro: ' + erro
            resultado = _cortar(resultado, maximo_resultado)
            emitir('resultado', nome=nome, ok=ok, texto=resultado)
            if mudou:
                emitir('aula', resumo=projeto.resumo())
            aviso = '' if repetida else protecao.depois(nome, assinatura, ok, mudou)
            bloco.append({'role': 'tool', 'tool_name': nome, 'content': resultado + aviso})

    raise _Limite('O limite de %d voltas foi atingido. Peça para continuar se a aula estiver incompleta.'
                  % max_voltas)
