"""Planeja a aula e delega um slide por fase, com validação antes da publicação."""
import copy
import json
import re
from contextlib import nullcontext

from . import agente, verificador
from .ollama import Cancelado, ErroOllama

MAX_SLIDES_PLANO = 12
_DELEGAR = re.compile(r'^\s*(?:use|usar)\s+subagentes?\b(?:\s+para\b)?\s*[:,-]?\s*', re.I)
_BLOCOS_VALIDOS = (
    'titulo', 'texto', 'lista', 'caixa', 'citacao', 'indicador', 'equacao',
    'codigo', 'tabela', 'timeline', 'grafos', 'atividade', 'figura', 'movimento', 'cena3d',
)


def _esquema_plano(max_slides):
    return {
        'type': 'object',
        'required': ['titulo', 'slides'],
        'properties': {
            'titulo': {'type': 'string'},
            'slides': {
                'type': 'array',
                'minItems': 1,
                'maxItems': max_slides,
                'items': {
                    'type': 'object',
                    'required': ['categoria', 'titulo', 'objetivo'],
                    'properties': {
                        'categoria': {'type': 'string'},
                        'titulo': {'type': 'string'},
                        'objetivo': {'type': 'string'},
                        'blocos': {'type': 'array', 'items': {'type': 'string'}},
                        'criterio': {'type': 'string'},
                    },
                },
            },
        },
    }


def _extrair_json(texto):
    limpo = (texto or '').strip()
    if limpo.startswith('```'):
        limpo = re.sub(r'^```(?:json)?\s*|\s*```$', '', limpo, flags=re.I).strip()
    try:
        obj = json.loads(limpo)
        return obj if isinstance(obj, dict) else {}
    except ValueError:
        achado = re.search(r'\{[\s\S]*\}', limpo)
        if not achado:
            return {}
        try:
            obj = json.loads(achado.group(0))
            return obj if isinstance(obj, dict) else {}
        except ValueError:
            return {}


def normalizar_plano(bruto, pedido, max_slides=MAX_SLIDES_PLANO):
    """Normaliza e valida um plano em dicionário; levanta ValueError se vazio."""
    if not isinstance(bruto, dict):
        raise ValueError('O plano precisa ser um objeto JSON.')
    slides_brutos = bruto.get('slides')
    if not isinstance(slides_brutos, list) or not slides_brutos:
        raise ValueError('O modelo não devolveu slides no plano.')
    slides = []
    for i, item in enumerate(slides_brutos[:max_slides], 1):
        if not isinstance(item, dict):
            continue
        titulo = str(item.get('titulo') or '').strip()[:120]
        categoria = str(item.get('categoria') or ('Slide %d' % i)).strip()[:60]
        objetivo = str(item.get('objetivo') or titulo).strip()[:240]
        if not titulo and not objetivo:
            continue
        blocos = [str(b).strip().lower() for b in (item.get('blocos') or [])
                  if str(b).strip().lower() in _BLOCOS_VALIDOS][:4]
        criterio = str(item.get('criterio') or 'Slide completo, claro e sem blocos vazios.').strip()[:180]
        slides.append({
            'categoria': categoria or ('Slide %d' % i),
            'titulo': titulo or categoria,
            'objetivo': objetivo,
            'blocos': blocos or ['titulo', 'texto'],
            'criterio': criterio,
        })
    if not slides:
        raise ValueError('Nenhum slide válido encontrado no plano.')
    titulo_aula = str(bruto.get('titulo') or '').strip()[:120] or str(pedido).strip()[:80]
    return {'titulo': titulo_aula, 'objetivo': str(pedido).strip(), 'slides': slides}


def planejar(cliente, cancelamento, modelo, pedido, projeto=None, temperatura=0.2, max_slides=8):
    """Pede ao modelo um roteiro estruturado em JSON (uma ideia por slide)."""
    max_slides = max(1, min(int(max_slides), MAX_SLIDES_PLANO))
    existente = ''
    if projeto is not None and projeto.resumo().get('slides'):
        existente = '\nSlides já existentes (continue a partir deles sem repetir):\n' + agente.descrever_aula(projeto.resumo(), 800)
    sistema = (
        'Você planeja aulas para projeção no Nuwell em português do Brasil.\n'
        'Devolva APENAS um JSON com {"titulo": "...", "slides": [{"categoria": "...", "titulo": "...", '
        '"objetivo": "...", "blocos": ["titulo", "texto"], "criterio": "..."}]}.\n'
        'Regras: uma ideia principal por slide; no máximo %d slides; use tipos de bloco entre: %s; '
        'título curto e informativo; inclua ao menos uma atividade ou exemplo quando fizer sentido.'
        % (max_slides, ', '.join(_BLOCOS_VALIDOS))
    )
    corpo = {
        'model': modelo,
        'think': False,
        'options': {'temperature': temperatura, 'num_predict': 1400},
        'messages': [
            {'role': 'system', 'content': sistema},
            {'role': 'user', 'content': 'Pedido do professor: %s%s' % (pedido, existente)},
        ],
    }
    if getattr(cliente, 'formato_fixo', False):
        corpo['format'] = _esquema_plano(max_slides)
    texto = ''.join((p.get('message') or {}).get('content') or '' for p in cliente.chat(corpo, cancelamento))
    return normalizar_plano(_extrair_json(texto), pedido, max_slides=max_slides)


def pedido_delegado(pedido):
    """Reconhece a opção explícita no pedido, inclusive quando vem do editor."""
    frase = pedido.split('Pedido do professor:', 1)[-1]
    prefixo = _DELEGAR.match(frase)
    return frase[prefixo.end():].strip() if prefixo else None


def _projeto_e_trava(projeto):
    protegido = getattr(projeto, 'projeto', None)
    return (protegido, projeto.trava) if protegido is not None else (projeto, nullcontext())


def _executar_fase(projeto, plano, indice, etapa, modelo, emitir, cancelamento, cliente,
                   pensar, temperatura, contexto, max_voltas, memoria, arquivo_saida, material):
    """Delega um slide com contexto próprio e publica somente o resultado validado."""
    original, trava = _projeto_e_trava(projeto)
    with trava:
        candidato = copy.deepcopy(original)
        foto = original.ndjson()
        anteriores = copy.deepcopy(original.slides)
        cabecalho = copy.deepcopy(original.cabecalho)
    prompt = _prompt_fatia(plano, indice, etapa, candidato, memoria=memoria)
    fim = {}

    def repassar(tipo, **campos):
        if tipo == 'fim':
            fim.update(campos)
        elif tipo in ('etapa', 'ferramenta', 'resultado', 'verificacao'):
            emitir(tipo, **campos)

    estado = agente.executar(
        candidato, prompt, modelo, repassar, cancelamento, cliente,
        pensar=pensar, temperatura=temperatura, contexto=contexto,
        max_voltas=max_voltas, arquivo_saida=arquivo_saida, material=material, fase=True,
    )
    cancelamento.conferir()
    if estado != 'concluido':
        return fim.get('mensagem') or 'O subagente não concluiu a fase.'
    if candidato.cabecalho != cabecalho or candidato.slides[:len(anteriores)] != anteriores:
        return 'O subagente alterou conteúdo fora da fase.'
    if len(candidato.slides) != len(anteriores) + 1:
        return 'A fase precisa produzir exatamente um slide.'
    diagnostico = verificador.verificar(candidato, escopo_slides={len(candidato.slides)})
    if not diagnostico['ok']:
        return diagnostico['erros'][0]['mensagem']

    with trava:
        cancelamento.conferir()
        if original.ndjson() != foto:
            return 'A apresentação mudou enquanto a fase estava em execução.'
        if plano.get('titulo') and original.resumo()['titulo'] in ('', 'Aula nova'):
            candidato.executar('configurar_aula', {'config': {'titulo': plano['titulo']}})
        original.cabecalho = candidato.cabecalho
        original.slides.append(candidato.slides[-1])
        original.atual = candidato.slides[-1]['i']
        original.arquivos.update(candidato.arquivos)
    emitir('aula', resumo=projeto.resumo())
    return None


def _prompt_fatia(plano, indice, etapa, projeto, memoria=None):
    """Monta um pedido curto e focado só na fatia atual, evitando poluição de contexto."""
    slides = projeto.resumo().get('slides') or []
    ja_feitos = agente.descrever_aula({'titulo': plano['titulo'], 'slides': slides[-4:]}, 600)
    blocos = ', '.join(etapa.get('blocos') or ['titulo', 'texto'])
    linhas = [
        'Crie APENAS um novo slide para esta etapa (não altere nem recrie os slides anteriores).',
        'Você é o subagente da aula "%s" (etapa %d de %d do plano).' % (plano['titulo'], indice, len(plano['slides'])),
        'Categoria do slide: %s' % etapa['categoria'],
        'Título do slide: %s' % etapa['titulo'],
        'Objetivo pedagógico: %s' % etapa['objetivo'],
        'Blocos sugeridos: %s' % blocos,
        'Critério de verificação: %s' % etapa['criterio'],
    ]
    if memoria is not None and memoria.regras:
        linhas.append('Regras do professor: ' + '; '.join(r['texto'] for r in memoria.regras[-6:]) + '.')
    if slides:
        linhas.append('Resumo dos slides já aprovados:\n' + ja_feitos)
    if plano.get('objetivo'):
        linhas.append('Objetivo geral e material do professor:\n' + plano['objetivo'])
    return '\n'.join(linhas)


def plano_da_memoria(memoria):
    """Reconstrói o dicionário de plano a partir de `memoria.plano` para retomada."""
    if memoria is None or not memoria.plano or not memoria.plano.get('etapas'):
        return None
    p = memoria.plano
    return {
        'titulo': p.get('titulo') or p.get('objetivo') or 'Aula',
        'objetivo': p.get('objetivo') or p.get('titulo') or '',
        'slides': [
            {
                'indice': et.get('indice', i),
                'categoria': et.get('categoria') or ('Slide %d' % i),
                'titulo': et.get('titulo') or et.get('categoria') or ('Slide %d' % i),
                'objetivo': et.get('objetivo') or et.get('titulo') or '',
                'blocos': list(et.get('blocos') or ['titulo', 'texto']),
                'criterio': et.get('criterio') or 'Slide completo, claro e sem blocos vazios.',
                'estado': et.get('estado') or 'pendente',
            }
            for i, et in enumerate(p['etapas'], 1)
        ],
    }


def executar_plano(projeto, plano, modelo, emitir, cancelamento, cliente, pensar=False,
                   temperatura=0.5, contexto=8192, max_voltas=12, memoria=None, arquivo_saida=None,
                   somente_pendentes=False, material=False):
    """Delega cada fase a uma execução isolada e aceita somente slides verificados.

    Com `somente_pendentes=True`, pula etapas já marcadas como 'concluido' e reexecuta só
    as etapas pendentes, falhas ou canceladas.
    """
    etapas = plano.get('slides') or []
    if memoria is not None and not somente_pendentes:
        memoria.definir_plano(plano.get('objetivo') or plano.get('titulo') or '', etapas, titulo=plano.get('titulo') or '')
    emitir('inicio', modelo=modelo, pedido=plano.get('objetivo') or plano.get('titulo') or '')
    emitir('plano', titulo=plano.get('titulo', ''), total=len(etapas), slides=etapas)

    if not isinstance(cliente, agente._Contador):
        cliente = agente._Contador(cliente, emitir)

    ja_concluidos = sum(1 for e in etapas if somente_pendentes and e.get('estado') == 'concluido')
    concluidos, falhas, falhas_seguidas = ja_concluidos, 0, 0
    executadas = 0
    estado_final = 'concluido'
    for indice, etapa in enumerate(etapas, 1):
        if somente_pendentes and etapa.get('estado') == 'concluido':
            continue
        executadas += 1
        if cancelamento.cancelado:
            estado_final = 'cancelado'
            if memoria is not None:
                memoria.atualizar_etapa_plano(indice, 'cancelado')
            break

        emitir('etapa_plano', indice=indice, total=len(etapas), titulo=etapa['titulo'], situacao='executando')
        if memoria is not None:
            memoria.atualizar_etapa_plano(indice, 'executando')

        try:
            motivo = _executar_fase(projeto, plano, indice, etapa, modelo, emitir, cancelamento, cliente,
                                    pensar, temperatura, contexto, max_voltas, memoria, arquivo_saida, material)
        except Cancelado:
            if memoria is not None:
                memoria.atualizar_etapa_plano(indice, 'cancelado')
            emitir('etapa_plano', indice=indice, total=len(etapas), titulo=etapa['titulo'], situacao='cancelado')
            estado_final = 'cancelado'
            break
        if motivo is None:
            concluidos += 1
            falhas_seguidas = 0
            if memoria is not None:
                memoria.atualizar_etapa_plano(indice, 'concluido')
            emitir('etapa_plano', indice=indice, total=len(etapas), titulo=etapa['titulo'], situacao='concluido')
            continue

        motivo = 'Fatia descartada: ' + motivo
        falhas += 1
        falhas_seguidas += 1
        if memoria is not None:
            memoria.atualizar_etapa_plano(indice, 'falhou', motivo)
            memoria.registrar_falha('plano:%d' % indice, motivo)
        emitir('etapa_plano', indice=indice, total=len(etapas), titulo=etapa['titulo'], situacao='falhou', erro=motivo)
        if cliente.esgotado:
            estado_final = 'limite'
            break
        if falhas_seguidas >= 3 and concluidos == ja_concluidos:
            estado_final = 'erro'
            break

    if somente_pendentes and executadas == 0:
        mensagem = 'Todas as %d etapa(s) do plano já estavam concluídas.' % len(etapas)
        emitir('fim', estado='concluido', mensagem=mensagem)
        return 'concluido'

    if estado_final == 'concluido' and concluidos == ja_concluidos and falhas > 0:
        estado_final = 'erro'
    mensagem = 'Plano concluído: %d de %d slide(s) criado(s)%s.' % (
        concluidos, len(etapas), (', %d com falha (descartados)' % falhas) if falhas else '')
    if estado_final == 'limite':
        mensagem += ' O orçamento de tokens foi atingido.'
    emitir('fim', estado=estado_final, mensagem=mensagem)
    return estado_final


def delegar(projeto, pedido, modelo, emitir, cancelamento, cliente, pensar=False, temperatura=0.5,
            contexto=8192, max_voltas=12, memoria=None, arquivo_saida=None, material=False,
            conversa=False, historico=(), termometro=()):
    """Coordena o plano e seus subagentes sob o mesmo orçamento e cancelamento."""
    if not pedido:
        emitir('fim', estado='erro', mensagem='Escreva o que os subagentes devem criar.')
        return 'erro'
    cliente = agente._Contador(cliente, emitir)
    emitir('etapa', nome='preparando')
    try:
        roteiro = planejar(cliente, cancelamento, modelo, pedido, projeto=projeto)
        cancelamento.conferir()
    except Cancelado:
        emitir('fim', estado='cancelado', mensagem='A delegação foi cancelada.')
        return 'cancelado'
    except (ValueError, ErroOllama, agente._Limite) as erro:
        estado = 'limite' if isinstance(erro, agente._Limite) else 'erro'
        emitir('fim', estado=estado, mensagem=str(erro))
        return estado
    return executar_plano(projeto, roteiro, modelo, emitir, cancelamento, cliente, pensar=pensar,
                          temperatura=temperatura, contexto=contexto, max_voltas=min(max_voltas, 12),
                          memoria=memoria, arquivo_saida=arquivo_saida, material=material)
