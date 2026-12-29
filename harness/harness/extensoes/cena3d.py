"""Cena 3D: descobrir peças e cenas, montar circuitos e montagens e criar etapas.

A geometria, as ligações e a física ficam em `cena3d.mjs`, que roda o próprio código do editor no Node.
O modelo nunca informa coordenadas.
"""

import copy
import json
from functools import lru_cache
import re
import subprocess
from pathlib import Path

from ..estilos import funcao

SCRIPT = Path(__file__).with_suffix('.mjs')
TIPOS = ('cena3d',)
PALAVRAS = (r'\b3\s?-?d\b|maquete|simula|protoboard|circuit|eletr[oôó]|resistor|capacitor|indutor|\bled\b|transistor|diodo|'
            r'arduino|oscilosc|mult[ií]metro|[óo]ptic|[óo]tic[ao]\b|laser|\blentes?\b|espelho|prisma|f[ií]sica|'
            r'qu[ií]mic|mec[âa]nic|p[êe]ndulo|\bcpu\b|\bgpu\b|processador|mem[óo]ria|hardware|computador|computa[çc]|'
            r'mol[ée]cul|[áa]tomo|reator|motor\b|s[óo]lidos? geom')

_S = {'type': 'string'}
_B = {'type': 'boolean'}
_ITENS = {'type': 'array', 'items': {'type': 'object', 'properties': {
    'id': _S, 'peca': _S, 'nome': _S, 'params': {'type': 'object'}}, 'required': ['id', 'peca']}}
_ETAPAS = {'type': 'array', 'description': (
    'Uma pergunta ou observação curta por etapa, dentro da cena. Use $...$ para LaTeX em nota, destaque e nome. '
    'Com vários equipamentos, identifique o alvo em foco e aproxime antes da leitura. '
    'Separe previsão, observação e resposta. Deixe as contas longas para outro slide.'), 'items': {'type': 'object', 'properties': {
    'nome': _S, 'nota': _S, 'destaque': _S, 'foco': {'type': 'array', 'items': _S},
    'vista': {'type': 'object', 'description': 'Câmera opcional com giro, inclinacao, zoom (40 a 400), panX e panY (de -3 a 3; 1 desloca a cena cerca de um palco).'},
    'params': {'type': 'object', 'description': '{"id da peça": {parâmetro: valor}}'}}, 'required': ['nome']}}

FERRAMENTAS = [
    funcao('cena3d_catalogo',
           'O que existe em 3D (consulte no máximo 2 vezes e monte). Sem argumentos lista as disciplinas; disciplina lista cenas prontas e peças; '
           'busca procura; peca mostra terminais e parâmetros; cena descreve uma cena pronta.',
           {'disciplina': _S, 'busca': _S, 'peca': _S, 'cena': _S}),
    funcao('cena3d_circuitikz',
           'Converte uma figura Circuitikz em protoboard 3D no mesmo slide e preserva a figura. '
           'Informe figura (id) ou omita se houver só uma figura TikZ. Para código fornecido diretamente, use codigo. '
           'Use bloco apenas para substituir uma cena 3D existente.',
           {'figura': _S, 'codigo': _S, 'slide': _S, 'bloco': _S, 'titulo': _S, 'protoboard': _B}),
    funcao('cena3d_circuito',
           'Monta em 3D um circuito eletrônico na protoboard, com fios, a partir das ligações. Confere a física '
           '(recusa curto, peça queimada e circuito aberto). Peças comuns, sem precisar consultar, com terminais '
           'e parâmetros: elx-fonte(pos,neg; tensao), elx-pilhas(pos,neg), elx-bateria9(pos,neg), '
           'elx-gerador(pos,neg), elx-resistor(a,b; R em ohms), elx-led(a,k; cor), elx-lampada(a,b), '
           'elx-capacitor-eletrolitico(a é o +,b; C em µF), elx-chave(a,b; ligada), elx-botao(a,b; apertado), '
           'elx-bc547(c,b,e), elx-voltimetro(pos,neg), elx-multimetro(com,vma), elx-osciloscopio(ch1,ch2,gnd). Ex.: componentes=[{"id":"f","peca":"elx-fonte",'
           '"params":{"tensao":5}},{"id":"r1","peca":"elx-resistor","params":{"R":330}},{"id":"d1","peca":"elx-led"}], '
           'ligacoes=["f.pos r1.a","r1.b d1.a","d1.k f.neg"].',
           {'componentes': _ITENS, 'ligacoes': {'type': 'array', 'items': _S, 'description': 'cada texto é um nó'},
            'etapas': _ETAPAS, 'nota': _S, 'titulo': _S, 'protoboard': _B, 'slide': _S, 'bloco': _S},
           ['componentes', 'ligacoes']),
    funcao('cena3d_montar',
           'Cria uma cena 3D (não é para circuito eletrônico: use cena3d_circuito). Informe cena (id de cena pronta) '
           'OU pecas, posicionadas sozinhas, sem sobrepor. Se há cena pronta do assunto, use cena direto, sem '
           'consultar: elx-cena-ohm, elx-cena-divisor, elx-cena-rc (capacitor), elx-cena-led, fis-cena-pendulo, '
           'cpt-cena-base-cpu, cpt-cena-memoria-hierarquia, opt-cena-imagem (lentes). '
           'Para óptica ponha a fonte primeiro. fluxos=["cpu1>mem1"] anima o caminho entre peças.',
           {'cena': _S, 'pecas': _ITENS, 'arranjo': {'type': 'string', 'enum': ['linha', 'grade', 'circulo', 'pilha']},
            'fluxos': {'type': 'array', 'items': _S}, 'etapas': _ETAPAS, 'nota': _S, 'titulo': _S, 'slide': _S, 'bloco': _S}),
    funcao('cena3d_etapa',
           'Cria (ou atualiza, pelo nome) uma etapa de apresentação de uma cena 3D: nota do cartão, foco, parâmetros e câmera.',
           {'nome': _S, 'nota': _S, 'destaque': _S, 'foco': {'type': 'array', 'items': _S}, 'params': {'type': 'object'},
            'vista': {'type': 'object', 'description': '{"giro":graus,"inclinacao":0 de cima a 90 de frente,"zoom":40 a 400}'},
            'bloco': _S, 'slide': _S}, ['nome']),
]


def _json(valor):
    """Modelos pequenos mandam listas e objetos como texto."""
    if isinstance(valor, str) and valor.strip()[:1] in ('[', '{'):
        try:
            return _json(json.loads(valor))
        except ValueError:
            return valor
    if isinstance(valor, list):
        return [_json(v) for v in valor]
    if isinstance(valor, dict):
        return {k: _json(v) for k, v in valor.items()}
    return valor


def chamar(acao, pedido):
    try:
        feito = subprocess.run(['node', str(SCRIPT)], input=json.dumps({**pedido, 'acao': acao}), capture_output=True,
                               text=True, check=True, timeout=90)
        saida = json.loads(feito.stdout)
    except (OSError, subprocess.SubprocessError, ValueError) as erro:
        detalhe = (getattr(erro, 'stderr', '') or str(erro)).strip()[-300:]
        raise ValueError('Não foi possível usar o catálogo 3D (%s).' % detalhe) from None
    if 'erro' in saida:
        raise ValueError(saida['erro'][:900])
    return saida


def _cena_do_slide(projeto, args):
    """O bloco cena3d pedido; sem id, o único do slide atual."""
    if 'bloco' in args:
        slide, bloco = projeto._bloco(args['bloco'], args.get('slide'))
        if bloco['T'] != 'cena3d':
            raise ValueError('O bloco %s não é uma cena 3D.' % bloco['i'])
        return bloco
    cenas = [b for b in projeto._slide(args.get('slide'))['blocos'] if b['T'] == 'cena3d']
    if len(cenas) != 1:
        raise ValueError('Informe bloco: o id da cena 3D (há %d neste slide).' % len(cenas))
    return cenas[0]


def atalho(frase, tipos_presentes):
    if 'figura' in tipos_presentes and re.fullmatch(
            r'(?:converta|converter|transforme|transformar) (?:(?:o|este|esse) )?(?:circuiti?kz|tikz|circuito) '
            r'(?:pra|para|em) (?:uma )?(?:protoboard )?3d[.!]?', frase.strip(), re.I):
        return 'cena3d_circuitikz', {}


def _origem_tikz(projeto, slide, args):
    figura = args.pop('figura', None)
    if 'codigo' in args:
        if figura:
            raise ValueError('Escolha figura ou codigo para converter.')
        return slide
    if figura:
        origem, bloco = projeto._bloco(figura, slide)
        if bloco['T'] != 'figura' or not bloco['d'].get('tikz'):
            raise ValueError('O bloco %s não é uma figura TikZ.' % bloco['i'])
    else:
        origem = projeto._slide(slide)
        figuras = [b for b in origem['blocos'] if b['T'] == 'figura' and b['d'].get('tikz')]
        if len(figuras) != 1:
            raise ValueError('Informe figura: o id do esquema TikZ (há %d neste slide).' % len(figuras))
        bloco = figuras[0]
    args['codigo'] = bloco['d']['tikz']
    return origem['i']


@lru_cache(maxsize=24)
def _roteiros(prefixo):
    return chamar('roteiros', {'prefixo': prefixo})['ajustes']


def orientar(dados):
    if dados.get('estudio'):
        return dados
    if dados.get('montagem'):
        return chamar('orientar', {'dados': dados})['dados']
    cena = dados.get('cena')
    if isinstance(cena, str) and '-' in cena:
        montagem = _roteiros(cena.split('-', 1)[0]).get(cena)
        if montagem:
            return {**dados, 'montagem': copy.deepcopy(montagem)}
    return dados


def ampliar_palco(slide):
    """Reserva a projeção para a cena. Preserva conteúdo e grades com outros tipos de bloco."""
    blocos = slide['blocos']
    cenas = [b for b in blocos if b['T'] == 'cena3d']
    if len(cenas) != 1 or any(b['T'] not in ('titulo', 'figura', 'cena3d') for b in blocos):
        return
    if any(b.get('pos') or b.get('pinned') for b in blocos):
        return
    titulos = [b['i'] for b in blocos if b['T'] == 'titulo']
    figuras = [b['i'] for b in blocos if b['T'] == 'figura']
    if len(titulos) > 1 or len(figuras) > 1:
        return
    colunas = [30, 70] if figuras else [100]
    slide['g'] = dict(base='split' if figuras else 'stack', colunas=colunas, rolagem=False,
                      linhas=([1.15] if titulos else []) + [8.85],
                      areas=([[titulos[0]] * len(colunas)] if titulos else []) + [figuras + [cenas[0]['i']]])
    slide['d']['fragmentacaoAutomatica'] = False
    for b in blocos:
        b.pop('abreEspaco', None)


def executar(projeto, nome, args):
    args = _json(args)
    acao = nome[len('cena3d_'):]
    if acao == 'catalogo':
        resposta = chamar(acao, args)['resumo']
        # Com o histórico encurtado, modelos repetem a consulta até acabar o limite de voltas.
        projeto.cena3d_consultas = getattr(projeto, 'cena3d_consultas', 0) + 1
        if projeto.cena3d_consultas > 3:
            return ('Você já consultou o catálogo %d vezes: monte AGORA com cena3d_montar ou cena3d_circuito.\n%s'
                    % (projeto.cena3d_consultas, resposta))
        return resposta
    if acao == 'etapa':
        bloco = _cena_do_slide(projeto, args)
        etapa = {k: v for k, v in args.items() if k not in ('bloco', 'slide')}
        saida = chamar(acao, {'dados': bloco['d'], 'etapa': etapa})
        bloco['d'] = saida['dados']
        return 'Bloco %s: %s' % (bloco['i'], saida['resumo'])
    slide, ref = args.pop('slide', None), args.pop('bloco', None)
    if acao == 'circuitikz':
        slide = _origem_tikz(projeto, slide, args)
    bloco = _cena_do_slide(projeto, {'bloco': ref, 'slide': slide}) if ref else None
    if not bloco and projeto.slides:
        projeto._slide(slide)  # slide inexistente falha antes de montar
    saida = chamar(acao, args)
    projeto.cena3d_consultas = 0
    if not projeto.slides:  # aula vazia: a cena ganha o próprio slide
        projeto._criar_slide(str(args.get('titulo') or 'Cena 3D'))
        slide = None
    if bloco:
        for chave in ('cena', 'montagem', 'estudio', 'etapa'):
            bloco['d'].pop(chave, None)
        bloco['d'].update(saida['dados'])
        return 'Bloco %s refeito. %s' % (bloco['i'], saida['resumo'])
    criado = projeto._adicionar('cena3d', saida['dados'], slide)
    ampliar_palco(projeto._slide(slide))
    return '%s %s' % (criado, saida['resumo'])
