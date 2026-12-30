# Cenas de matemática

`index.ts` exporta `cenas` com cinco estilos (espaço lógico 1000 × 600, escalado):

- **cartesiano** — grade, eixos com setas, círculo trigonométrico na origem gerando seno
  (contínuo) e cosseno (tracejado) na faixa inferior; soma de Riemann com reta tangente
  móvel na faixa superior; rosácea polar (canto superior esquerdo); Lissajous à direita.
- **vetores** (`vetores.ts`) — setas sobre malha cartesiana, coloridas pela magnitude, com
  onda radial de brilho a cada 3 s e giro do campo em ciclo de 6 s. Fundo escuro: espiral
  linear com um zero deslocado. Fundo claro: papel milimetrado e campo quadrático com dois
  zeros. A luminância de `cores.fundo` escolhe o campo; o texto do bloco leva um halo próprio (`FundoDinamico.svelte`)
  e `areaLivre` apaga um lado inteiro só quando pedido.
- **grafo** — 22 nós na periferia, 35 arestas, sinais em ~2/3 das arestas (3,6–6,8 s por
  travessia) e anéis suaves na chegada; nós de grau ≥ 4 têm anel tracejado girando.
- **tesselacao** — favo hexagonal (70 células) em que cada célula é um cubo isométrico;
  uma onda diagonal gira as divisões 120° a cada ~7 s com pausa suave entre fases.
- **bits** — seis trilhas de circuito (cantos chanfrados, vias, pads) com pacotes
  esparsos de 8 bits; cada bit mantém o valor enquanto viaja; glifos 0/1 vetoriais.

Notas:

- Cor só de `cores.manchas` e `cores.fundo`, exceto a malha e os zeros de `vetores` (fundo usado para ocultar a trilha sob
  glifos e o interior dos nós). Transparência via `globalAlpha`.
- `pesoCentro` reduz a opacidade para 0,28 no miolo (20–80 % × 30–70 %).
- Pseudoaleatório por `ruido` (`cenas/comum.ts`, seno), sem `Math.random`; nenhum estado entre quadros.
  Alocações por quadro limitadas a pequenos `Float64Array`/`Uint8Array` e closures.
