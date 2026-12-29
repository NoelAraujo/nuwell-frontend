"""Planejamento explícito e execução em fatias com verificação e rollback por slide.

Inspirado na decomposição de longo horizonte e no ciclo propor → verificar → confirmar/descartar
do Autolith: em vez de gerar uma aula longa em uma única chamada (onde o contexto degrada),
planeja o roteiro em JSON e executa um slide por vez com verificação simbólica atômica.
"""
import copy
import json
import re

from . import agente, verificador
from .ollama import Cancelado, ErroOllama

MAX_SLIDES_PLANO = 12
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


def _snapshot(projeto):
    alvo = getattr(projeto, 'projeto', projeto)
    if all(hasattr(alvo, a) for a in ('cabecalho', 'slides', 'atual')):
        return copy.deepcopy((alvo.cabecalho, alvo.slides, alvo.atual))
    return None


def _restaurar(projeto, snap):
    if snap is None:
        return False
    alvo = getattr(projeto, 'projeto', projeto)
    alvo.cabecalho, alvo.slides, alvo.atual = snap
    return True


def _prompt_fatia(plano, indice, etapa, projeto, memoria=None):
    """Monta um pedido curto e focado só na fatia atual, evitando poluição de contexto."""
    slides = projeto.resumo().get('slides') or []
    ja_feitos = ', '.join('%d. %s' % (i, s.get('categoria') or 'slide') for i, s in enumerate(slides[-8:], max(1, len(slides) - 7)))
    blocos = ', '.join(etapa.get('blocos') or ['titulo', 'texto'])
    linhas = [
        'Aula: "%s" (etapa %d de %d do plano).' % (plano['titulo'], indice, len(plano['slides'])),
        'Crie APENAS um novo slide para esta etapa (não altere nem recrie os slides anteriores).',
        'Categoria do slide: %s' % etapa['categoria'],
        'Título do slide: %s' % etapa['titulo'],
        'Objetivo pedagógico: %s' % etapa['objetivo'],
        'Blocos sugeridos: %s' % blocos,
        'Critério de verificação: %s' % etapa['criterio'],
    ]
    if memoria is not None and memoria.regras:
        linhas.append('Regras do professor: ' + '; '.join(r['texto'] for r in memoria.regras[-6:]) + '.')
    if ja_feitos:
        linhas.append('Slides já prontos na aula (não repetir): %s.' % ja_feitos)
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
                   somente_pendentes=False):
    """Executa um plano slide por slide com verificação simbólica e rollback atômico por fatia.

    Com `somente_pendentes=True`, pula etapas já marcadas como 'concluido' e reexecuta só
    as etapas pendentes, falhas ou canceladas.
    """
    etapas = plano.get('slides') or []
    if memoria is not None and not somente_pendentes:
        memoria.definir_plano(plano.get('objetivo') or plano.get('titulo') or '', etapas, titulo=plano.get('titulo') or '')
    emitir('inicio', modelo=modelo, pedido=plano.get('objetivo') or plano.get('titulo') or '')
    emitir('plano', titulo=plano.get('titulo', ''), total=len(etapas), slides=etapas)

    # Define título da aula se ainda estiver no padrão
    if plano.get('titulo') and projeto.resumo().get('titulo') in ('', 'Aula nova'):
        try:
            projeto.executar('configurar_aula', {'config': {'titulo': plano['titulo']}})
            emitir('aula', resumo=projeto.resumo())
        except Exception:
            pass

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

        snap = _snapshot(projeto)
        foto_antes = projeto.ndjson()
        slides_antes = len(projeto.resumo().get('slides') or [])
        fim_fatia = {}

        def repassar(tipo, **campos):
            if tipo == 'fim':
                fim_fatia.update(campos)
            elif tipo != 'inicio':
                emitir(tipo, **campos)

        prompt = _prompt_fatia(plano, indice, etapa, projeto, memoria=memoria)
        estado_fatia = agente.executar(
            projeto, prompt, modelo, repassar, cancelamento, cliente,
            pensar=pensar, temperatura=temperatura, contexto=contexto,
            max_voltas=max_voltas, memoria=memoria, arquivo_saida=arquivo_saida,
        )

        mudou = projeto.ndjson() != foto_antes
        slides_depois = len(projeto.resumo().get('slides') or [])
        novos = set(range(slides_antes + 1, slides_depois + 1))
        diag = verificador.verificar(projeto, escopo_slides=novos) if novos else {'ok': False, 'erros': [{'mensagem': 'Nenhum slide novo foi criado.'}], 'avisos': [], 'resumo': 'Nenhum slide criado.'}

        if estado_fatia == 'cancelado':
            if mudou and (not novos or not diag['ok']):
                _restaurar(projeto, snap)
                emitir('aula', resumo=projeto.resumo())
            if memoria is not None:
                memoria.atualizar_etapa_plano(indice, 'cancelado')
            estado_final = 'cancelado'
            break

        if mudou and novos and diag['ok']:
            concluidos += 1
            falhas_seguidas = 0
            if memoria is not None:
                memoria.atualizar_etapa_plano(indice, 'concluido')
            emitir('etapa_plano', indice=indice, total=len(etapas), titulo=etapa['titulo'], situacao='concluido')
            continue

        # Rollback atômico da fatia quebrada ou sem conteúdo válido
        motivo = fim_fatia.get('mensagem') or (diag['erros'][0]['mensagem'] if diag['erros'] else 'Fatia não produziu um slide válido.')
        if mudou and _restaurar(projeto, snap):
            emitir('aula', resumo=projeto.resumo())
            motivo = 'Fatia revertida: ' + motivo
        falhas += 1
        falhas_seguidas += 1
        if memoria is not None:
            memoria.atualizar_etapa_plano(indice, 'falhou', motivo)
            memoria.registrar_falha('plano:%d' % indice, motivo)
        emitir('etapa_plano', indice=indice, total=len(etapas), titulo=etapa['titulo'], situacao='falhou', erro=motivo)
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
        concluidos, len(etapas), (', %d com falha (revertidos)' % falhas) if falhas else '')
    emitir('fim', estado=estado_final, mensagem=mensagem)
    return estado_final
