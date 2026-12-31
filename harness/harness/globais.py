"""Configurações da apresentação inteira pedidas em português: relógio, tema, cor, transição etc.

É o código que lê o pedido, sem modelo: aqui um número errado estraga a aula.
"""
import json
import re
import unicodedata

from .catalogo import OPCOES

MAXIMO_DO_RELOGIO = 2 * 60 * 60  # o mesmo limite do editor
_CORES = {'azul': 'blue', 'turquesa': 'teal', 'verde': 'green', 'ambar': 'amber', 'laranja': 'orange',
          'vermelho': 'red', 'vermelha': 'red', 'rosa': 'pink', 'roxo': 'purple', 'roxa': 'purple',
          'ardosia': 'slate', 'cinza': 'slate', 'padrao': 'petroleo'}
_TRANSICOES = {'nenhuma': 'none', 'sem': 'none', 'fade': 'fade', 'esmaecer': 'fade', 'deslizar': 'slide',
               'deslizante': 'slide', 'cubo': 'cube', 'virar': 'flip', 'flip': 'flip', 'morph': 'morph',
               'editorial': 'editorial', 'parallax': 'parallax', 'queimar': 'burn'}
_LIGAR = r'\b(?:ativ|lig[au]|mostr|habilit|coloqu|adicion|us[ae]|quero|configur|defin|ajust|mud[ae]|bot[ae]|por(?! favor| fim| enquanto)|ponha|exib|deix|abr[aei]|maximiz)'
_DESLIGAR = r'\b(?:desativ|deslig|escond|ocult|tir[ae]|remov|desabilit|sem|fech(?:a|e)(?!d)|recolh(?:a|e)|nao (?:mostr|permit|exib|quero|us|ativ|lig|deix|gir|avanc))\w*'
# Onde começa outra ordem: "ligue o relógio e desligue o contador".
_OUTRA_ORDEM = r'(?:[,;.]| e| mas)\s+(?=%s|%s)' % (_LIGAR, _DESLIGAR)
_SO_NESTE_SLIDE = r'\b(?:(?:neste|nesse|deste|desse|no) slide|do slide atual)\b'


def _simples(texto):
    return ''.join(c for c in unicodedata.normalize('NFD', str(texto).lower()) if unicodedata.category(c) != 'Mn')


def _pergunta(f):
    """Pergunta não muda nada, a não ser o "pode ligar o relógio?"."""
    return f.endswith('?') and not re.search(r'\b(pode|consegue)\b', f)


def _desliga(f, alvo):
    """Se a ordem que cita `alvo` é de desligar. Sem verbo nela, vale a frase inteira."""
    ordens = re.split(_OUTRA_ORDEM, re.sub(r'\bsem (?:mudar|alterar|mexer)[^,;.]*', '', f))
    ordem = next((o for o in ordens if re.search(alvo, o)), f)
    if not re.search('%s|%s' % (_LIGAR, _DESLIGAR), ordem):
        ordem = f
    return bool(re.search(_DESLIGAR, ordem))


def _limitar(opcao, valor):
    return min(max(valor, opcao.get('minimo', valor)), opcao.get('maximo', valor))


def _duracao(segundos):
    minutos, resto = divmod(segundos, 60)
    partes = ['%d minuto(s)' % minutos] if minutos else []
    if resto:
        partes.append('%d segundo(s)' % resto)
    return ' e '.join(partes)


def decidir(frase, tipos=None):
    """Quem lê o pedido: ('aula', interpretar) ou ('opcao', no_catalogo), ou None.

    `tipos` são os blocos do slide: se a frase cita uma opção de um deles, ela é do bloco, não da apresentação.
    """
    opcao = no_catalogo(frase, tipos)
    do_bloco = opcao and tipos and opcao[0]['escopo'] == 'bloco' and opcao[0]['bloco'] in tipos
    achado = None if do_bloco else interpretar(frase)
    if achado:
        return 'aula', achado
    return ('opcao', opcao) if opcao else None


def _segundos(f):
    """'33 minutos', '1h30', '1 hora e meia', '90 segundos'. None se não houver duração."""
    total, achou = 0, False
    hora = re.search(r'\b(\d+|uma?)\s*(?:h(?:oras?)?)(?:\s*(?:e\s*)?(\d{1,2}|meia)(?!\s*(?:segundo|s\b)))?(?![a-z])', f)
    if hora:
        total += 3600 * (1 if hora[1].startswith('um') else int(hora[1]))
        if hora[2]:
            total += 1800 if hora[2] == 'meia' else 60 * int(hora[2])
        achou = True
    else:
        minutos = re.search(r'\b(\d+)\s*(?:min(?:utos?)?)\b', f)
        if minutos:
            total, achou = 60 * int(minutos[1]), True
    segundos = re.search(r'\b(\d+)\s*(?:segundos?|seg\b)', f)
    if segundos:
        total, achou = total + int(segundos[1]), True
    return total if achou else None


def interpretar(frase):
    """(config para configurar_aula, [o que muda em palavras]) ou (None, motivo) ou None."""
    f = _simples(frase).strip()
    # "no slide 3" é um bloco naquele slide, e pergunta não muda nada.
    if _pergunta(f):
        return None
    if re.search(_SO_NESTE_SLIDE + r'|\b(num bloco|bloco|linha do tempo|timeline)\b', f):
        return None
    # Frase que cita um bloco trata do bloco, e quem cuida disso é o catálogo.
    if re.search(r'\b(grafo|vertices?|arestas?|tabela|equacao|movimento|cena|objeto 3d|modelo 3d|camera|etapas?|quiz|votacao|atividade|video|figura|codigo|citacao)\b', f):
        return None
    cfg, ditos, raiz = {}, [], {}
    acao = bool(re.search('%s|%s' % (_LIGAR, _DESLIGAR), f))
    termometro_como_base = bool(re.search(
        r'(?:\b(?:com base|basead\w*|de acordo|conforme|segundo|pelo|pela|a partir d[eo]|levando em conta)\b.{0,80}\btermometro\b'
        r'|\btermometro\b.{0,80}\b(?:para|pra)\s+(?:mudar|escolher|definir|reorganizar|arrumar|ajustar|decidir|guiar)\b)', f))

    # Trocar o modo do relógio ("duração" ou "horário de término") é uma opção do catálogo.
    if (re.search(r'\b(relogio|cronometro|timer|tempo da apresentacao)\b', f) and not re.search(r'\b(modo|base) d', f)) or \
            re.search(r'\b(apresentacao|aula)\b.*\b(duracao|dura|durar)\b', f):
        relogio = {}
        segundos = _segundos(f)
        fim = re.search(r'\b(?:ate|termin\w*|acab\w*|fim)\b[^\d]*\b(\d{1,2})(?::|h)(\d{2})?\b', f)
        avanco = bool(re.search(r'\bavanc', f))
        desligar = _desliga(f, r'relogio|cronometro|timer|tempo da|\bdura')
        sem_avanco = avanco and _desliga(f, r'\bavanc')
        soma = segundos and re.search(r'\b(aument|acrescent|som[ae]|adicione mais|diminu|reduz|tir[ae])', f) \
            and re.search(r'\bem \d|\bmais \d|\btir[ae] \d|\bacrescent', f)
        if sem_avanco:
            relogio['avancarAuto'] = False
            ditos.append('avanço automático desligado')
        elif soma:
            sinal = -1 if re.search(r'\b(diminu|reduz|tir[ae])', f) else 1
            relogio.update(ativo=True, modo='duration', segundos=('relativo', sinal * segundos))
            ditos.append('relógio %s em %s' % ('reduzido' if sinal < 0 else 'aumentado', _duracao(segundos)))
        elif desligar and not segundos:
            relogio['ativo'] = False
            ditos.append('relógio desligado')
        elif fim and int(fim[1]) < 24 and int(fim[2] or 0) < 60:
            hora = '%02d:%02d' % (int(fim[1]), int(fim[2] or 0))
            relogio.update(ativo=True, modo='end-time', horarioFim=hora)
            ditos.append('relógio ligado, terminando às %s' % hora)
        elif segundos is not None:
            if not 0 < segundos <= MAXIMO_DO_RELOGIO:
                return None, 'O relógio aceita de 1 segundo até 2 horas.'
            relogio.update(ativo=True, modo='duration', segundos=segundos)
            ditos.append('relógio ligado com %s' % _duracao(segundos))
        elif acao:
            relogio['ativo'] = True
            ditos.append('relógio ligado')
        if avanco and not sem_avanco:
            relogio.update(avancarAuto=True, ativo=True)
            ditos.append('avanço automático ligado')
        if relogio:
            cfg['cronometro'] = relogio

    if re.search(r'\b(tema|modo) (escuro|claro|do sistema)\b', f):
        nome = re.search(r'\b(tema|modo) (escuro|claro|do sistema)\b', f)[2]
        cfg['tema'] = {'escuro': 'dark', 'claro': 'light', 'do sistema': 'system'}[nome]
        ditos.append('tema %s' % nome)

    destaque = re.search(r'\b(?:cor de destaque|destaque da apresentacao|cor da apresentacao|cor principal)\b\D*?\b(%s)\b'
                         % '|'.join(_CORES), f)
    if destaque:
        cfg['acento'] = _CORES[destaque[1]]
        ditos.append('cor de destaque %s' % destaque[1])

    if re.search(r'\btransic', f):
        tipo = next((v for k, v in _TRANSICOES.items() if re.search(r'\b%s\b' % k, f)), None)
        if _desliga(f, 'transic'):
            tipo = 'none'
        if tipo:
            cfg['transicao'] = tipo
            ditos.append('transição %s' % ('desligada' if tipo == 'none' else tipo))

    for padrao, chave, nome in ((r'(contador|numero) d[eo]s? slides?|numeracao dos slides', 'mostrarContador', 'contador de slides'),
                                (r'\brotulos?\b', 'mostrarRotulos', 'rótulos dos slides'),
                                (r'\btermometro\b', 'entropia', 'termômetro')):
        if acao and re.search(padrao, f) and not (chave == 'entropia' and termometro_como_base):
            desligar = _desliga(f, padrao)
            cfg[chave] = not desligar
            ditos.append('%s %s' % (nome, 'desligado' if desligar else 'ligado'))

    autor = re.search(r'\b(?:o autor|autoria)\b[^:]*?(?:\bé\b|\be\b(?!\s+(?:o|a|os|as)\b)|:|\bpara\b)\s+(.{2,80}?)[.!]?$', frase.strip(), re.I)
    if autor:
        raiz['autor'] = autor[1].strip()
        ditos.append('autor %s' % autor[1].strip())

    if cfg:
        raiz['cfg'] = cfg
    return (raiz, ditos) if raiz else None


def no_catalogo(frase, tipos=None):
    """(opção, valor) do catálogo, ou None. Vence o sinônimo mais longo; o valor é lido pelo tipo."""
    f = _simples(frase).strip()
    if len(f) > 160 or _pergunta(f):
        return None
    candidatos = sorted(((len(s), o, s) for o in OPCOES for s in o['sinonimos']
                         if s in f and re.search(r'(?<![a-z0-9])%s(?![a-z0-9])' % re.escape(s), f)),
                        # Entre áreas que usam as mesmas palavras, vence o bloco que o slide tem.
                        key=lambda c: (tipos is not None and c[1]['escopo'] == 'bloco' and c[1]['bloco'] not in tipos, -c[0]))
    so_o_slide = bool(re.search(_SO_NESTE_SLIDE, f))
    for _, opcao, sinonimo in candidatos:
        if re.search(r'\bsobre\b', f) and not re.search(r'\bsobre\b', sinonimo):
            continue
        if so_o_slide and opcao['escopo'] == 'aula' and 'slide' not in sinonimo:
            continue  # "neste slide" não muda a apresentação inteira
        # O valor não pode sair das palavras que só dizem qual é a opção.
        resto = re.sub(r'(?<![a-z0-9])%s(?![a-z0-9])' % re.escape(sinonimo), ' ', f)
        valor = None
        if opcao['tipo'] == 'liga':
            if _desliga(f, re.escape(sinonimo)):
                valor = False
            elif re.search(_LIGAR, f) or re.search(r'\bpermit', f):
                valor = True
        elif opcao['tipo'] == 'escolha':
            palavra = max((p for p in opcao['valores'] if re.search(r'(?<![a-z0-9])%s(?![a-z0-9])' % re.escape(p), resto)),
                          key=len, default=None)
            valor = opcao['valores'].get(palavra)
        elif opcao['tipo'] == 'numero':
            resto = re.sub(r'\bslide \d+\b', ' ', resto)  # "no slide 26" diz onde, não quanto
            resto = re.sub(r'\b3d\b', ' ', resto)  # o 3 de "3D" não é um valor
            numero = re.search(r'-?\d+(?:[.,]\d+)?', resto)
            if numero:
                valor = float(numero[0].replace(',', '.'))
                if resto[numero.end():].lstrip().startswith('%') and opcao.get('maximo', 101) <= 10:
                    valor /= 100  # "150%" num ajuste que é um fator
                if opcao['caminho'] in ('sw', 'sh') and re.match(r'\s*(cm\b|centimetro)', resto[numero.end():]):
                    valor = round(valor * 96 / 2.54)  # o arquivo guarda pixels
                valor = int(valor) if valor.is_integer() else valor
            elif 'passo' in opcao and re.search(r'\b(aument|diminu|reduz|mais|menos|maior|menor|devagar)', f):
                sinal = -1 if re.search(r'\b(diminu|reduz|menos|menor|devagar|lent)', f) else 1
                valor = ('relativo', sinal * opcao['passo'])
            if isinstance(valor, (int, float)):
                valor = _limitar(opcao, valor)
        else:
            # Primeiro o que está entre aspas; só depois o que vem após "para".
            texto = re.search(r'["“](.+?)["”]', frase) or re.search(r'(?::| para | como )\s*(.+?)[.!]?$', frase.strip())
            valor = texto[1].strip() if texto else None
        if valor is not None:
            return opcao, valor
    return None


def _aninhar(destino, caminho, valor):
    partes = caminho.split('.')
    for parte in partes[:-1]:
        destino = destino.setdefault(parte, {})
    destino[partes[-1]] = valor


def aplicar_opcao(projeto, opcao, valor):
    """Grava uma opção de escopo aula, slide ou bloco. Devolve (ferramenta, argumentos)."""
    escopo, caminho = opcao['escopo'], opcao['caminho']
    dados = projeto.dados_para_consulta()
    bloco = None
    if escopo == 'aula':
        atual = dict(dados['cabecalho'], titulo=dados['cabecalho'].get('t'))
    elif escopo == 'slide':
        atual = dados['slides'][projeto.numero_atual() - 1]['d']
    else:
        bloco = next((b for b in projeto.blocos_do_slide(None) if b.get('T') == opcao['bloco']), None)
        if not bloco:
            raise ValueError('Este slide não tem um bloco do tipo %s.' % opcao['bloco'])
        atual = {'dados': bloco.get('d', {}), 'aparencia': bloco.get('aparencia', {})}
    if isinstance(valor, tuple):
        antes = atual
        for parte in caminho.split('.'):
            antes = antes.get(parte) if isinstance(antes, dict) else None
        valor = _limitar(opcao, round((opcao['padrao'] if antes is None else antes) + valor[1], 3))
    config = {}
    for chave, v in dict(opcao.get('tambem', {}) if valor is not False else {}, **{caminho: valor}).items():
        _aninhar(config, chave, v)
    if escopo == 'bloco':
        nome, args = 'alterar_bloco', dict(config, bloco=bloco['i'])
    else:
        nome, args = 'configurar_%s' % escopo, {'config': config}
    projeto.executar(nome, json.loads(json.dumps(args)))
    return nome, args
