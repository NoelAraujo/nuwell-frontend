"""Ciclo do agente: conversa com o modelo, executa as ferramentas no projeto e emite os eventos."""
import json
import re
import time

from . import consultas, extensoes, globais, material as material_aluno, precisao, recursos, tarefas, verificador
from .ollama import Cancelado, ErroOllama, sem_ferramentas

MAX_VOLTAS = 20
CARACTERES_POR_TOKEN = 3        # estimativa conservadora para português e JSON
MAX_CHAMADAS_POR_VOLTA = 16
MAX_ERROS_SEGUIDOS = 8
MAX_REPAROS = 2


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


SO_DESIGN = ('colorir', 'organizar_em_colunas', 'mudar_tema', 'mudar_transicao', 'aparencia_bloco',
             'fundo_do_slide', 'animacao_do_slide', 'texto_do_slide', 'aparencia_da_aula')
DE_DESIGN = SO_DESIGN + ('ver_aula', 'mover', 'remover_bloco', 'remover_slide', 'ver_campos', 'definir_campo')
_PEDE_DESIGN = re.compile(r'\b(mov[ae]|reorden|de lugar|cor\b|cores|fundo|colunas?|tema|transi|estilo|remov|apag'
                          r'|deix|zebr|bordas?\b|alinh|centraliz|tamanho|maior|menor|marcador|numer|orienta|horizontal'
                          r'|vertical|paleta|gr[aá]fico|anima|margem|margens|cantos|espa[cç]|destaque|mostr|ocult|escond)', re.I)
_PEDE_TEXTO = re.compile(r'\b(adicion|cri[ae]|acrescent|escrev|inclu|explique|monte|troque o t|reescrev|corrij|resum|mostre (um|uma)\b|mostrar (um|uma)\b)', re.I)


def _escolher_ferramentas(todas, pedido):
    """Pedido só de design recebe só ferramentas de design: assim o modelo não tem como reescrever o texto."""
    do_professor = pedido.split('Pedido do professor:')[-1].split('\n')[0]
    so_design = _PEDE_DESIGN.search(do_professor) and not _PEDE_TEXTO.search(do_professor)
    nome = lambda f: f['function']['name']
    escolhidas = [f for f in todas if nome(f) in extensoes.DONO or (nome(f) in DE_DESIGN or nome(f).startswith('estilo_') if so_design
                  else nome(f) not in SO_DESIGN and not nome(f).startswith('estilo_'))]
    return escolhidas or todas


def descrever_aula(resumo, maximo=1500):
    """Resumo em poucas linhas da aula atual, para o modelo saber o que já existe."""
    linhas = ['Título: %s' % resumo.get('titulo', '')]
    for slide in resumo.get('slides') or []:
        blocos = '; '.join('%s %s "%s"' % (b.get('id'), b.get('tipo'), _cortar(str(b.get('rotulo', '')), 40))
                           for b in slide.get('blocos') or [])
        linhas.append('Slide %s (%s): %s' % (slide.get('id'), slide.get('categoria'), blocos or 'vazio'))
    return _cortar('\n'.join(linhas), maximo)


def compactar(inicio, voltas, limite, resumo, memoria=None, falhas=()):
    """Monta as mensagens a enviar dentro do limite de caracteres.

    `inicio` são as mensagens de sistema e do usuário; `voltas` é uma lista de listas (resposta do modelo
    seguida dos resultados). A última volta vai inteira; as anteriores são encurtadas e, se preciso,
    as mais antigas saem, substituídas pelo estado simbólico atual da aula e pelas falhas já vistas.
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
        partes = [
            'As chamadas mais antigas foram omitidas. Não repita o que já está na aula.',
            'Estado atual:\n' + descrever_aula(resumo),
        ]
        if memoria is not None:
            fatos = memoria.resumo_para_prompt()
            if fatos:
                partes.append('Fatos da sessão:\n' + fatos)
        if falhas:
            unicas = list(dict.fromkeys(str(f)[:120] for f in falhas))[-5:]
            partes.append('Erros já ocorridos nesta execução (não repita):\n- ' + '\n- '.join(unicas))
        aviso = [{'role': 'user', 'content': '\n\n'.join(partes)}]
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


_OUTROS_SLIDES = re.compile(r'\b(slides\b|(um|novo|outro|mais um) slide|slide \d|todos|todas|toda a (aula|apresenta))', re.I)


def _so_o_slide_atual(pedido):
    """O pedido veio do editor, com um slide aberto, e não fala de outros slides."""
    frase = precisao.frase_do_professor(pedido)
    return bool(re.search(r'professor está no slide \d', pedido)) and not _OUTROS_SLIDES.search(frase)


def _itens(projeto):
    """Os itens das listas do slide atual."""
    if not hasattr(projeto, 'resumo_fino'):
        return []
    try:
        return [i for b in projeto.resumo_fino() for i in b.get('itens') or []]
    except ValueError:
        return []


def _ajuste_fino(projeto, pedido, modelo, emitir, cancelamento, cliente, comando, alvo):
    """Tenta a ação escolhida; se a conferência recusar, pergunta de novo sem ela. Nada fica pela metade."""
    recusadas, primeiro = [], None
    while comando and len(recusadas) < 3:
        emitir('etapa', nome='preparando')
        projeto.definir_alvo(alvo)
        slide = json.dumps(projeto.resumo_fino(), ensure_ascii=False)
        args = precisao.valores(cliente, cancelamento, modelo, comando, pedido, slide)
        cancelamento.conferir()
        emitir('etapa', nome='conferindo')
        try:
            feito = projeto.aplicar_fino(comando, args, pedido)
        except (ValueError, KeyError, TypeError) as problema:
            primeiro = primeiro or (comando, args, 'Faltou um valor no pedido.'
                                    if isinstance(problema, KeyError) else str(problema))
            recusadas.append(comando)
            comando, alvo = precisao.classificar(cliente, cancelamento, modelo, pedido, recusadas, _itens(projeto))
            continue
        emitir('ferramenta', nome=comando, args=args)
        _feito(projeto, emitir, comando, feito)
        emitir('resposta', texto=feito)
        return 'concluido', feito
    comando, args, motivo = primeiro
    emitir('ferramenta', nome=comando, args=args)
    emitir('resultado', nome=comando, ok=False, texto='Erro: ' + motivo)
    return 'erro', 'Não fiz o ajuste, e nada mudou. ' + motivo


class _Contador:
    """Repassa o cliente e avisa quantos pedaços o modelo já escreveu."""

    def __init__(self, cliente, emitir):
        self.cliente, self.emitir, self.total = cliente, emitir, 0

    def __getattr__(self, nome):
        return getattr(self.cliente, nome)

    def chat(self, corpo, cancelamento):
        for pedaco in self.cliente.chat(corpo, cancelamento):
            m = pedaco.get('message') or {}
            if m.get('content') or m.get('thinking') or m.get('tool_calls'):
                self.total += 1
                if self.total % 4 == 1:
                    self.emitir('tokens', total=self.total)
            yield pedaco


def executar_em_todos(projeto, pedido, modelo, emitir, cancelamento, cliente, **opcoes):
    """O mesmo pedido em cada slide, um de cada vez. A falha de um não para os outros."""
    frase = precisao.frase_do_professor(pedido)
    origem, achado = globais.decidir(frase) or (None, None)
    # Pergunta se responde uma vez, e o que vale para a apresentação inteira se aplica uma vez.
    if (opcoes.get('conversa') or origem == 'aula' or (origem == 'opcao' and achado[0]['escopo'] in ('aula', 'editor'))
            or tarefas.reconhecer(frase)[0] == 'conversa'):
        return executar(projeto, pedido, modelo, emitir, cancelamento, cliente, **opcoes)
    emitir('inicio', modelo=modelo, pedido=pedido)
    slides = [s['id'] for s in projeto.resumo().get('slides') or []]
    mudados, falhas, estado, mensagem = 0, 0, 'concluido', ''
    for n, ident in enumerate(slides, 1):
        if cancelamento.cancelado:
            estado = 'cancelado'
            break
        antes = _foto(projeto)
        projeto.definir_atual(ident)
        emitir('slide', slide=n, de=len(slides), situacao='analisando')
        fim = {}

        def repassar(tipo, **campos):
            if tipo == 'fim':
                fim.update(campos)
            elif tipo != 'inicio':
                emitir(tipo, **campos)

        executar(projeto, 'O professor está no slide %d de %d.\n\nPedido do professor: %s' % (n, len(slides), frase),
                 modelo, repassar, cancelamento, cliente, **opcoes)
        mudou = _foto(projeto) != antes
        mudados += mudou
        # Um slide sem o que o pedido muda não é falha: ele só fica como estava.
        ruim = fim.get('estado') in ('erro', 'limite') and 'O slide atual não tem' not in fim.get('mensagem', '')
        falhas += ruim
        emitir('slide', slide=n, de=len(slides), situacao='alterado' if mudou else 'falhou' if ruim else 'igual')
        if fim.get('estado') == 'cancelado':
            estado = 'cancelado'
            break
        if ruim and not mudados and falhas >= 3:  # nada funciona: não insiste em 50 slides
            estado, mensagem = 'erro', fim.get('mensagem', '') + ' '
            break
    mensagem += '%d slide(s) alterado(s) e %d com falha.' % (mudados, falhas)
    emitir('fim', estado=estado, mensagem=mensagem)
    return estado


def executar(projeto, pedido, modelo, emitir, cancelamento, cliente, pensar=False, temperatura=0.5,
             contexto=8192, max_voltas=MAX_VOLTAS, conversa=False, historico=(), termometro=(),
             arquivo_saida=None, memoria=None, verificar_ao_final=True, material=False):
    """Roda uma execução completa. `emitir(tipo, **campos)` recebe os eventos; o último é sempre `fim`.

    `material`: opção "Material do aluno" ligada. Sem ela e sem pedido explícito, o professor recebe só slides."""
    emitir('inicio', modelo=modelo, pedido=pedido)
    liberado = material_aluno.liberado(precisao.frase_do_professor(pedido), material)
    if hasattr(projeto, 'definir_material'):
        projeto.definir_material(liberado)
    inicio_t = time.monotonic()
    cliente = _Contador(cliente, emitir)
    foto_inicio = _foto(projeto)
    rastro = {'ferramentas': [], 'erros': [], 'diagnostico': None, 'consulta_memoria': False, 'material': liberado}
    try:
        estado, mensagem = _ciclo(projeto, pedido, modelo, emitir, cancelamento, cliente, pensar,
                                  temperatura, contexto, max_voltas, conversa, list(historico),
                                  list(termometro), arquivo_saida, memoria, verificar_ao_final, rastro)
    except Cancelado:
        estado, mensagem = 'cancelado', 'A execução foi cancelada. O que já foi montado continua na aula.'
    except _Limite as erro:
        estado, mensagem = 'limite', str(erro)
        rastro['erros'].append(mensagem)
    except ErroOllama as erro:
        estado, mensagem = 'erro', str(erro)
        rastro['erros'].append(mensagem)
    except Exception as erro:  # defeito nosso ou do projeto: a página precisa receber o fim
        estado, mensagem = 'erro', 'Ocorreu um erro interno no harness: %s: %s' % (type(erro).__name__, erro)
        rastro['erros'].append(mensagem)
    if memoria is not None and not rastro['consulta_memoria']:
        mudou_geral = _foto(projeto) != foto_inicio
        memoria.registrar_telemetria(tokens=cliente.total, duracao=time.monotonic() - inicio_t)
        memoria.registrar_episodio(
            pedido=precisao.frase_do_professor(pedido),
            estado=estado,
            mudou=mudou_geral,
            ferramentas=rastro['ferramentas'],
            erros=rastro['erros'],
            slides_depois=len(projeto.resumo().get('slides') or []),
            diagnostico=rastro['diagnostico'],
        )
    emitir('fim', estado=estado, mensagem=mensagem)
    return estado


def _feito(projeto, emitir, nome, texto):
    emitir('resultado', nome=nome, ok=True, texto=texto)
    emitir('aula', resumo=projeto.resumo())


def _global(projeto, frase, emitir):
    """Configuração pedida em palavras, sem modelo. None quando o pedido não é disso."""
    origem, achado = globais.decidir(frase, _tipos(projeto)) or (None, None)
    if not origem:
        return None
    if origem == 'opcao':
        return _opcao(projeto, *achado, frase, emitir)
    config, ditos = achado
    if config is None:
        return 'erro', ditos
    relogio = config.get('cfg', {}).get('cronometro', {})
    if isinstance(relogio.get('segundos'), tuple):
        atual = projeto.dados_para_consulta()['cabecalho'].get('cfg', {}).get('cronometro', {}).get('segundos', 300)
        relogio['segundos'] = min(max(atual + relogio['segundos'][1], 1), globais.MAXIMO_DO_RELOGIO)
    emitir('etapa', nome='aplicando')
    emitir('ferramenta', nome='configurar_aula', args={'config': config})
    try:
        texto = str(projeto.executar('configurar_aula', {'config': json.loads(json.dumps(config))}))
    except ValueError as problema:
        emitir('resultado', nome='configurar_aula', ok=False, texto=str(problema))
        return 'erro', str(problema)
    _feito(projeto, emitir, 'configurar_aula', texto)
    return 'concluido', 'Configurei a apresentação: %s.' % ', '.join(ditos)


def _tipos(projeto):
    # O servidor entrega o projeto embrulhado (ProjetoProtegido): só os métodos existem.
    try:
        return {b.get('T') for b in projeto.blocos_do_slide(None)}
    except (ValueError, IndexError, AttributeError):  # apresentação vazia
        return set()


def _dito(opcao, valor, frase):
    """A palavra que o professor usou, e não o código gravado (um #hex, milissegundos)."""
    palavras = [p for p, v in opcao.get('valores', {}).items() if v == valor]
    dita = next((p for p in palavras if p in globais._simples(frase)), palavras[0] if palavras else None)
    return dita or str(valor)


def _opcao(projeto, opcao, valor, frase, emitir):
    """Qualquer outra opção do catálogo."""
    emitir('etapa', nome='aplicando')
    dito = {True: 'ligado', False: 'desligado'}.get(valor) if opcao['tipo'] == 'liga' else \
        None if isinstance(valor, tuple) else _dito(opcao, valor, frase)
    if opcao['escopo'] == 'editor':
        emitir('preferencia', id=opcao['id'], valor=list(valor) if isinstance(valor, tuple) else valor)
    else:
        try:
            nome, args = globais.aplicar_opcao(projeto, opcao, valor)
        except ValueError as problema:
            return 'erro', str(problema)
        emitir('ferramenta', nome=nome, args=args)
        _feito(projeto, emitir, nome, 'Feito.')
    return 'concluido', 'Ajustei %s%s.' % (opcao['rotulo'], ': %s' % dito if dito else '')


def _tarefa(projeto, pedido, modelo, emitir, cancelamento, cliente, temperatura, contexto,
            conversa, historico, termometro, arquivo_saida=None, memoria=None):
    """Atividade, revisão, slide novo ou conversa. None quando o pedido é de outro tipo."""
    frase = precisao.frase_do_professor(pedido)
    nome, detalhe = ('conversa', None) if conversa else tarefas.reconhecer(frase)
    if nome is None:
        return None
    if nome == 'conversa':  # a tela mostra só o diálogo, sem acompanhamento de edição
        emitir('modo', conversa=True)
    emitir('etapa', nome='preparando')

    def rodar(comando, args):
        emitir('etapa', nome='aplicando')
        emitir('ferramenta', nome=comando, args=args)
        _feito(projeto, emitir, comando, str(projeto.executar(comando, json.loads(json.dumps(args)))))

    def propor(mudancas, frase_final):
        emitir('proposta', slide=projeto.numero_atual(), mudancas=mudancas)
        emitir('resposta', texto=frase_final)

    try:
        if nome == 'atividade':
            comando, args, aviso = tarefas.atividade(projeto, cliente, cancelamento, modelo, detalhe, frase)
            cancelamento.conferir()
            rodar(comando, args)
            return 'concluido', ('A atividade foi criada. ' + aviso).strip()
        if nome == 'slide_novo':
            comandos = tarefas.slide_novo(projeto, cliente, cancelamento, modelo, frase)
            cancelamento.conferir()
            projeto.definir_trava(False)
            antes = len(projeto.resumo().get('slides') or [])
            for comando, args in comandos:
                rodar(comando, args)
            _repartir(projeto, pedido, antes, emitir)
            return 'concluido', 'O slide novo foi criado. Leia o texto antes de usar em aula.'
        if nome == 'qual':
            emitir('modo', conversa=True)
            emitir('resposta', texto='Você quer traduzir o texto dos slides para %s ou mudar o idioma dos menus '
                                     'do editor? Para os slides, diga "traduza este slide para %s".'
                                     % (detalhe, detalhe.split()[0]))
            return 'concluido', 'Nada foi alterado.'
        if nome == 'traduzir':
            mudancas = tarefas.traduzir(cliente, cancelamento, modelo, projeto.blocos_do_slide(None), detalhe)
            cancelamento.conferir()
            if not mudancas:
                return 'erro', 'Não consegui traduzir este slide, e nada mudou.'
            propor(mudancas, 'Confira a tradução para %s antes de aplicar.' % detalhe)
            return 'concluido', 'Nada foi alterado ainda.'
        if nome == 'revisar':
            mudancas = tarefas.revisar(cliente, cancelamento, modelo, projeto.blocos_do_slide(None), detalhe)
            cancelamento.conferir()
            if not mudancas:
                return 'concluido', 'O modelo não encontrou o que corrigir, e nada mudou.'
            if detalhe == 'conteudo':  # fato errado o modelo pode inventar: quem decide é a pessoa
                propor(mudancas, 'Confira a correção proposta antes de aplicar.')
                return 'concluido', 'Há uma proposta de correção. Nada foi alterado ainda.'
            emitir('etapa', nome='aplicando')
            feitas = tarefas.aplicar(projeto, mudancas)
            emitir('aula', resumo=projeto.resumo())
            return 'concluido', 'Revisão feita: ' + ' '.join(
                '"%s" virou "%s".' % (m['antes'][:80], m['depois'][:80]) for m in mudancas[:feitas])
        ajuda = tarefas.ajuda(frase)
        if ajuda:
            emitir('resposta', texto=ajuda)
            return 'concluido', 'Nada foi alterado.'
        pronta = consultas.responder(projeto, frase, termometro)
        if pronta:
            emitir('resposta', texto=pronta)
            return 'concluido', 'Nada foi alterado.'
        if tarefas.sobre_o_termometro(frase):
            emitir('resposta', texto=tarefas.relatorio(termometro))
            return 'concluido', 'Nada foi alterado.'
        if tarefas.propor(frase):
            mudancas = tarefas.reescrever(cliente, cancelamento, modelo, projeto.blocos_do_slide(None),
                                          frase, historico)
            cancelamento.conferir()
            if mudancas:
                propor(mudancas, 'Esta é a minha proposta. Peça ajustes ou aplique no slide.')
                return 'concluido', 'Nada foi alterado ainda.'
            emitir('resposta', texto='O modelo não conseguiu propor um texto diferente. Diga o que mudar, ou '
                                     'troque de modelo nas opções.')
            return 'concluido', 'Nada foi alterado.'
        emitir('etapa', nome='lendo')
        corpo = {'model': modelo, 'think': False,
                 'messages': tarefas.mensagens_da_conversa(projeto, frase, historico, termometro,
                                                           arquivo_saida=arquivo_saida, memoria=memoria),
                 'options': {'num_ctx': contexto, 'temperature': temperatura, 'num_predict': 700}}
        escreveu = False
        for pedaco in cliente.chat(corpo, cancelamento):
            texto = (pedaco.get('message') or {}).get('content')
            if texto:
                escreveu = True
                emitir('resposta', texto=texto)
        return ('concluido', 'Nada foi alterado.') if escreveu else ('erro', 'O modelo não respondeu.')
    except ValueError as problema:
        return 'erro', str(problema)


def _ciclo(projeto, pedido, modelo, emitir, cancelamento, cliente, pensar, temperatura, contexto, max_voltas,
           conversa, historico, termometro, arquivo_saida=None, memoria=None, verificar_ao_final=True, rastro=None):
    emitir('etapa', nome='entendendo')
    rastro = rastro if rastro is not None else {'ferramentas': [], 'erros': [], 'diagnostico': None, 'consulta_memoria': False}
    frase_inicial = precisao.frase_do_professor(pedido)
    if memoria is not None:
        resp_regra = memoria.aplicar_comando_regra(frase_inicial)
        if resp_regra:
            rastro['consulta_memoria'] = True
            emitir('modo', conversa=True)
            emitir('resposta', texto=resp_regra)
            return 'concluido', 'Nada foi alterado.'
        da_memoria = memoria.responder(frase_inicial, projeto)
        if da_memoria:
            rastro['consulta_memoria'] = True
            emitir('modo', conversa=True)
            emitir('resposta', texto=da_memoria)
            return 'concluido', 'Nada foi alterado.'
    pronta_direta = consultas.responder(projeto, frase_inicial, termometro)
    if pronta_direta:
        rastro['consulta_memoria'] = True
        emitir('modo', conversa=True)
        emitir('resposta', texto=pronta_direta)
        return 'concluido', 'Nada foi alterado.'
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
    if hasattr(projeto, 'definir_trava'):
        projeto.definir_trava(_so_o_slide_atual(pedido))
    achado = None if conversa else extensoes.atalho(
        precisao.frase_do_professor(pedido),
        {b.get('tipo') for s in projeto.resumo().get('slides') or [] for b in s.get('blocos') or []})
    if achado:
        nome, args = achado
        emitir('etapa', nome='aplicando')
        emitir('ferramenta', nome=nome, args=args)
        rastro['ferramentas'].append(nome)
        try:
            texto = str(projeto.executar(nome, json.loads(json.dumps(args))))
        except ValueError as problema:
            rastro['erros'].append('%s: %s' % (nome, problema))
            return 'erro', str(problema)
        _feito(projeto, emitir, nome, texto)
        return 'concluido', texto
    if getattr(cliente, 'formato_fixo', False) and projeto.resumo().get('slides') and hasattr(projeto, 'aplicar_fino'):
        frase = precisao.frase_do_professor(pedido)
        detalhado = any(getattr(m, 'detalhado', lambda _: False)(frase) for m in extensoes.MODULOS)
        feito = None if conversa or detalhado else _global(projeto, frase, emitir)
        if feito:
            return feito
        if historico and precisao.depende_do_anterior(frase):
            completa = precisao.completar(cliente, cancelamento, modelo, historico, frase)
            pedido = pedido.replace(frase, completa)
            emitir('entendido', pedido=completa)
        existente = not conversa and any(getattr(m, 'EXISTENTE', None) and m.EXISTENTE.search(frase)
                                         for m in extensoes.MODULOS)
        mudanca = detalhado and not precisao.pede_coisa_nova(pedido)  # "mostre o gráfico" não é conversa
        feito = None if existente or mudanca else _tarefa(projeto, pedido, modelo, emitir, cancelamento, cliente,
                                               temperatura, contexto, conversa, historico, termometro,
                                               arquivo_saida=arquivo_saida, memoria=memoria)
        if feito:
            return feito
        # Pedido sobre uma parte interna (vértice, aresta, forma) não é ajuste do bloco inteiro.
        direto = existente or detalhado or any(getattr(m, 'DIRETO', None) and m.DIRETO.search(frase) for m in extensoes.MODULOS)
        comando, alvo = (None, None) if direto else precisao.classificar(
            cliente, cancelamento, modelo, pedido, itens=_itens(projeto))
        cancelamento.conferir()
        if comando:
            return _ajuste_fino(projeto, pedido, modelo, emitir, cancelamento, cliente, comando, alvo)
    emitir('etapa', nome='lendo')
    ferramentas = _escolher_ferramentas(projeto.ferramentas(pedido), pedido)
    so_altera = (getattr(cliente, 'formato_fixo', False) and bool(projeto.resumo().get('slides'))
                 and not precisao.pede_coisa_nova(pedido))
    if so_altera:  # sem pedir nada novo, o modelo não recebe como criar
        ferramentas = [f for f in ferramentas
                       if not f['function']['name'].startswith(('adicionar_', 'novo_'))]
    conteudo = pedido
    if projeto.resumo().get('slides'):
        conteudo = ('Aula atual (continue a partir dela, sem recriar o que já existe):\n%s\n\nPedido: %s'
                    % (descrever_aula(projeto.resumo()), pedido))
    sistema = (projeto.prompt_sistema() + material_aluno.instrucoes(rastro.get('material'))
               + '\nData e hora atuais: ' + recursos.data_hora_atual() + '.')
    if memoria is not None:
        fatos_mem = memoria.resumo_para_prompt(projeto)
        if fatos_mem:
            sistema += '\n' + fatos_mem
    elif arquivo_saida:
        sistema += '\nArquivo da aula salvo no disco: %s.' % arquivo_saida
    inicio = [{'role': 'system', 'content': sistema}, {'role': 'user', 'content': conteudo}]

    reserva = min(contexto // 3, 3000)  # espaço deixado para a resposta
    limite = max((contexto - reserva) * CARACTERES_POR_TOKEN - _tamanho(ferramentas), 3000)
    maximo_resultado = min(max(limite // 3, 1000), 6000)

    voltas, protecao, vazias = [], _Protecao(), 0
    cortes = 0
    reparos = 0
    alterou = False
    slides_antes = len(projeto.resumo().get('slides') or [])
    slides_tocados = set()
    for volta_idx in range(max_voltas):
        cancelamento.conferir()
        emitir('etapa', nome='preparando')
        corpo = {'model': modelo, 'messages': compactar(inicio, voltas, limite, projeto.resumo(),
                                                        memoria=memoria, falhas=rastro['erros']),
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
            if so_altera and not alterou:
                return 'erro', 'Não consegui fazer esse pedido, e nada mudou. Tente escrever de outro jeito.'
            if texto.strip():
                _repartir(projeto, pedido, slides_antes, emitir)
                if verificar_ao_final and alterou and hasattr(projeto, 'dados_para_consulta'):
                    emitir('etapa', nome='conferindo')
                    escopo = slides_tocados or None
                    diag = verificador.verificar(projeto, escopo_slides=escopo)
                    rastro['diagnostico'] = diag
                    emitir('verificacao', ok=diag['ok'], erros=len(diag['erros']),
                           avisos=len(diag['avisos']), resumo=diag['resumo'], tentativa=reparos + 1)
                    if not diag['ok'] and reparos < MAX_REPAROS and volta_idx < max_voltas - 1:
                        reparos += 1
                        voltas.append([
                            {'role': 'assistant', 'content': texto},
                            {'role': 'user', 'content': verificador.formatar_para_modelo(diag)},
                        ])
                        continue
                return 'concluido', 'A execução terminou.' if alterou else 'O modelo não mudou nada na apresentação.'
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
            if so_altera and nome.startswith(('adicionar_', 'novo_')):
                erro = 'O pedido não pede nada novo: altere o que já existe.'
            mudou = False
            if erro is None:
                emitir('etapa', nome='aplicando')
                antes = _foto(projeto)
                try:
                    resultado = str(projeto.executar(nome, json.loads(json.dumps(args))))
                except ValueError as problema:
                    erro = str(problema)
                except Exception as problema:  # argumento com tipo ou formato inesperado
                    erro = 'Argumentos inválidos (%s: %s).' % (type(problema).__name__, problema)
                mudou = _foto(projeto) != antes
                alterou = alterou or mudou
                if mudou:
                    rastro['ferramentas'].append(nome)
                    if hasattr(projeto, 'numero_atual'):
                        atual_n = projeto.numero_atual()
                        if atual_n:
                            slides_tocados.add(atual_n)
                    total_atual = len(projeto.resumo().get('slides') or [])
                    if total_atual > slides_antes:
                        slides_tocados.update(range(slides_antes + 1, total_atual + 1))
            ok = erro is None
            if not ok:
                resultado = 'Erro: ' + erro
                rastro['erros'].append('%s: %s' % (nome, erro))
            resultado = _cortar(resultado, maximo_resultado)
            emitir('resultado', nome=nome, ok=ok, texto=resultado)
            if mudou:
                emitir('aula', resumo=projeto.resumo())
            aviso = '' if repetida else protecao.depois(nome, assinatura, ok, mudou)
            bloco.append({'role': 'tool', 'tool_name': nome, 'content': resultado + aviso})

    raise _Limite('O limite de %d voltas foi atingido. Peça para continuar se a aula estiver incompleta.'
                  % max_voltas)
