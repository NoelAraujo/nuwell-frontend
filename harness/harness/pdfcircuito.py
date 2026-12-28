"""Circuito descrito como fonte + malha (série e paralelo) -> esquema elétrico e protoboard 3D.

Os dois saem da mesma descrição, então nunca discordam. O modelo não informa posições nem ligações soltas.
Malha: lista em série; cada item é uma peça ou {"paralelo": [malha, malha, ...]}.
"""
import itertools

# peça: (catálogo 3D, terminal de entrada, de saída, parâmetro do valor, símbolo circuitikz, unidade)
PECAS = {
    'resistor': ('elx-resistor', 'a', 'b', 'R', 'R', r'\Omega'),
    'led': ('elx-led', 'a', 'k', None, 'leDo', ''),
    'lampada': ('elx-lampada', 'a', 'b', None, 'lamp', ''),
    'capacitor': ('elx-capacitor-eletrolitico', 'a', 'b', 'C', 'C', r'\mu F'),
    'chave': ('elx-chave', 'a', 'b', None, 'nos', ''),
    'botao': ('elx-botao', 'a', 'b', None, 'push button', ''),
}
_LETRA = {'resistor': 'R', 'led': 'D', 'lampada': 'L', 'capacitor': 'C', 'chave': 'S', 'botao': 'B'}
MAXIMO, PASSO, RAMO = 8, 2.4, 1.7


def _limpar(malha, fundo=0):
    saida = []
    for item in malha if isinstance(malha, list) else []:
        if not isinstance(item, dict):
            continue
        if item.get('paralelo') and fundo < 1:  # um nível basta e sempre desenha bem
            ramos = [r for r in (_limpar(r, fundo + 1) for r in item['paralelo'] if isinstance(r, list)) if r]
            if len(ramos) > 1:
                saida.append(ramos[:3])
            elif ramos:
                saida += ramos[0]
            continue
        peca = str(item.get('peca') or '').lower().replace('â', 'a')
        if peca in PECAS:
            valor = item.get('valor')
            try:
                valor = float(str(valor).replace(',', '.')) if valor not in (None, '') else None
            except ValueError:
                valor = None
            saida.append((peca, valor if valor and valor > 0 else None))
    return saida


def _numero(v):
    return ('%g' % v).replace('.', '{,}')


def _rotulo(peca, valor, n):
    nome = '%s_{%d}' % (_LETRA[peca], n)
    if valor is None:
        return '$%s$' % nome
    unidade = PECAS[peca][5]
    if peca == 'resistor' and valor >= 1000:
        valor, unidade = valor / 1000, r'k\Omega'
    return r'$%s=%s\,\mathrm{%s}$' % (nome, _numero(valor), unidade) if '\\' not in unidade else \
        r'$%s=%s\,%s$' % (nome, _numero(valor), unidade)


def montar(fonte, malha):
    """(componentes, ligacoes, circuitikz) ou None se não há o que montar."""
    malha = _limpar(malha)
    try:
        tensao = float(str(fonte).replace(',', '.'))
    except ValueError:
        tensao = 0
    total = sum(sum(map(len, i)) if isinstance(i, list) else 1 for i in malha)
    if not malha or not 0 < tensao <= 30 or total > MAXIMO:
        return None
    componentes = [{'id': 'f', 'peca': 'elx-fonte', 'params': {'tensao': tensao}}]
    contagem, novos_nos = {}, itertools.count(2)
    nos = {0: ['f.pos'], 1: ['f.neg']}
    desenho = []

    def por(item, entra, sai, x0, x1, y):
        peca, valor = item
        tipo, a, b, parametro, simbolo, _ = PECAS[peca]
        contagem[peca] = n = contagem.get(peca, 0) + 1
        ident = '%s%d' % (_LETRA[peca].lower(), n)
        params = {parametro: valor} if parametro and valor is not None else {}
        if peca == 'chave':
            params = {'ligada': True}
        componentes.append({'id': ident, 'peca': tipo, **({'params': params} if params else {})})
        nos.setdefault(entra, []).append('%s.%s' % (ident, a))
        nos.setdefault(sai, []).append('%s.%s' % (ident, b))
        desenho.append(r'\draw (%.2f,%.2f) to[%s,l={%s}] (%.2f,%.2f);' % (x0, y, simbolo, _rotulo(peca, valor, n), x1, y))

    ramos_max = max((len(i) for i in malha if isinstance(i, list)), default=1)
    altura = max(3.0, RAMO * ramos_max + .6)
    x, entra = 0.0, 0
    for posicao, item in enumerate(malha):
        sai = 1 if posicao == len(malha) - 1 else next(novos_nos)
        if isinstance(item, list):
            largura = PASSO * max(map(len, item))
            for k, ramo in enumerate(item):
                y = altura - RAMO * k
                passo, no = largura / len(ramo), entra
                for j, peca in enumerate(ramo):
                    fim = sai if j == len(ramo) - 1 else next(novos_nos)
                    por(peca, no, fim, x + j * passo, x + (j + 1) * passo, y)
                    no = fim
            baixo = altura - RAMO * (len(item) - 1)
            desenho += [r'\draw (%.2f,%.2f) -- (%.2f,%.2f);' % (v, altura, v, baixo) for v in (x, x + largura)]
        else:
            largura = PASSO
            por(item, entra, sai, x, x + largura, altura)
        x, entra = x + largura, sai
    volta = [r'\draw (0,0) to[battery1,l={$%s\,\mathrm{V}$},invert] (0,%.2f);' % (_numero(tensao), altura),
             r'\draw (%.2f,%.2f) -- (%.2f,0) -- (0,0);' % (x, altura, x)]
    tikz = r'\begin{circuitikz}[line width=0.8pt]' + ''.join(volta + desenho) + r'\end{circuitikz}'
    return componentes, [' '.join(t) for t in nos.values()], tikz
