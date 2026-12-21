# Laboratório de óptica: contrato entre módulos

A luz é calculada entre as peças da cena. Cada peça do catálogo descreve seus **elementos ópticos** em `optics(v, o)`. O sistema posiciona os elementos no espaço do laboratório, traça os raios a partir das fontes, desenha os feixes e devolve a cada peça o que chegou nela. As peças não sabem umas das outras.

```
peça.optics(v, o) ──► space.place() ──► trace() ──► desenho dos feixes (system.js)
  (kit, puro)          (matriz → lab)    (puro)  └─► k.onLight(fn) e readings(v, light) de cada peça
```

`trace.js`, `space.js`, `light.js` e `waves.js` são **puros**: sem DOM e sem Three.js. A CLI (Node) usa os mesmos arquivos.

## Unidades e espaços

- **Lab**: espaço local do grupo `root` do motor, que é o espaço das camadas. **1 unidade = 1 mm.** Z para cima. Uma cena cabe em ±450 mm.
- **Kit**: espaço local da peça (o mesmo de `build`). No tamanho padrão (80), 1 unidade do kit = 1 mm do lab. Com `o.size3 = s`, o fator é `s/80`.
- Comprimentos **físicos** dados como parâmetro (`f`, `R`, larguras de fenda em µm, linhas/mm) **não** escalam com o tamanho da peça. Posições e aberturas (`at`, `radius`, `size`, `polygon`) escalam.
- **Eixo óptico**: toda peça de bancada põe o centro óptico em `z = 60` do kit (constante `AXIS` em `space.js`), sobre a base em `z = 0`. Assim os feixes ficam horizontais sem ajuste.
- A luz sai das fontes ao longo de **+x do kit**. Elementos de transmissão têm `normal: [1, 0, 0]` por padrão.
- `o.turn` positivo gira no sentido horário visto de cima (`holder.rotation.z = −turn`).

## Elementos (`optics(v, o)` devolve uma lista)

Campos comuns: `id` (único na peça), `type`, `at: [x,y,z]`, `normal: [x,y,z]`, `up` (padrão `[0,0,1]`), abertura `radius` **ou** `size: [w, h]` (w ao longo de `side = up × normal`, h ao longo de `up`), `main: true` no elemento principal (padrão: o primeiro). Coordenadas locais na superfície: `u` ao longo de `side`, `v` ao longo de `up`.

| type        | Campos                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Física                                                                                                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `source`    | `normal` = direção. `wavelength` nm (380–750), array `[λ1, λ2, …]` (com `weights: [w1, w2, …]` opcional) ou `'branca'` (7 comprimentos: 410…650, potência dividida). `power` mW. `on`. `beam` raio do feixe (kit). `rays` ≥ 1 raios paralelos espalhados em `width` (kit) ao longo de `side`. `spread` ângulo total do leque (graus, no plano horizontal). `points: [[x,y,z]]` pontos emissores (objeto luminoso), cada um com o leque. `polarization`: `null` ou ângulo (graus a partir de `up`). `coherent` (padrão `true`). | —                                                                                                                                                                                                     |
| `lens`      | `f` mm (com sinal), `radius`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Lente fina ideal (fórmula vetorial: o raio passa pelo ponto do plano focal por onde passaria o raio paralelo que cruza o centro).                                                                     |
| `mirror`    | `R` mm (0 plano, > 0 côncavo para o lado da normal, < 0 convexo), `reflect` (padrão 0,98)                                                                                                                                                                                                                                                                                                                                                                                                                                      | Reflete pelo lado da normal; o verso absorve. Curvo: reflexão + focalização ideal com f = R/2.                                                                                                        |
| `splitter`  | `ratio` fração refletida (0,5), `polarizing` (PBS: reflete s, transmite p)                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Dois ramos. Reflete dos dois lados.                                                                                                                                                                   |
| `solid`     | `polygon: [[x,y]]` convexo, anti-horário, no plano xy do kit; `z: [z0, z1]`; `n` número ou material (`'vidro'`, `'flint'`, `'acrilico'`, `'agua'`, `'alcool'`, `'oleo'`, `'glicerina'`, `'calcita_o'`, `'calcita_e'`, `'diamante'`); `smooth: true` interpola normais (faces curvas); `birefringent: { axis, no?, ne? }` para cristal uniaxial                                                                                                                                                                                 | Snell com dispersão de Cauchy, Fresnel s/p (raio refletido parcial), reflexão total; se `birefringent`, divide em raio ordinário e extraordinário (walk-off de Poynting) com polarizações ortogonais. |
| `grating`   | `lines` por mm, `orders` máx. \|m\| (2), `reflective`                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | d sen θₘ = mλ no plano de `side`; fendas ao longo de `up`.                                                                                                                                            |
| `polarizer` | `axis` graus a partir de `up` girando para `side`                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Malus (Jones). Luz não polarizada: 50 %.                                                                                                                                                              |
| `waveplate` | `axis` graus, `retardance` em ondas (0,25 ou 0,5)                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Jones.                                                                                                                                                                                                |
| `slit`      | `count` (1, 2, N), `width` µm, `spacing` µm, `shape` (`'slit'` \| `'circle'` \| `'wire'`), fendas ao longo de `up`; `size` abertura                                                                                                                                                                                                                                                                                                                                                                                            | O raio central passa e carrega o padrão de Fraunhofer até o anteparo (anéis de Airy em `'circle'`; Babinet em `'wire'`).                                                                              |
| `fiber`     | `radius` entrada, `na` (padrão 0,22), `length` m (100), `attenuation` dB/km (0,2), `outAt`, `outNormal`, `path: [[x,y,z]]`, `coneRays` (1)                                                                                                                                                                                                                                                                                                                                                                                     | Aceita se sen θ ≤ NA, atenua em dB/km, guia ao longo de `path` e emite em `outAt` ao longo de `outNormal`.                                                                                            |
| `aperture`  | `radius` abertura, `outer` borda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Bloqueia entre `radius` e `outer`.                                                                                                                                                                    |
| `filter`    | `band: [λmin, λmax]` nm (opcional), `transmit` 0–1                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Passa banda e atenua.                                                                                                                                                                                 |
| `screen`    | `size`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Absorve e registra.                                                                                                                                                                                   |
| `meter`     | `radius`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Absorve e registra (medidor de potência).                                                                                                                                                             |
| `block`     | `box: [[x0,y0,z0],[x1,y1,z1]]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Absorve (corpo opaco).                                                                                                                                                                                |

## Raio e impacto (`trace.js`)

```js
place(element, matrix, scale) // space.js: matrix = Matrix4.elements (coluna), kit → lab; scale = kit → lab
trace(placed, { maxDepth: 40, minPower: 1e-3, escape: 1400 }) → {
  segments: [{ a, b, wavelength, power, rgb: [r,g,b] 0–1, radius, source, coherent }], // lab
  hits: [{ object, element, type, point, local: [u, v], dir, angle, power, wavelength, rgb,
           pol: { angle, degree } | null, opl, source, ray, emitter, pattern: [...], distance }],
  paths: { [sourceObjectId]: [{ object, element, type, event, point, angle, power, wavelength, distance }] },
}
```

- Cada elemento posicionado leva `object` (id do objeto) e `element` (id do elemento).
- `event`: `'emit' | 'reflect' | 'refract' | 'transmit' | 'split' | 'diffract' | 'polarize' | 'absorb' | 'tir' | 'escape'`.
- `paths` segue, a partir do raio central de cada fonte, o ramo de maior potência. `distance` é o caminho geométrico desde o evento anterior (mm), e `angle` é o ângulo de incidência com a normal (graus).
- `opl` é o caminho óptico desde a fonte (mm), usado na interferência. `pattern` lista fendas atravessadas (`{ count, width, spacing, axis, at }`) e `distance` é o caminho desde a última fenda.

`waves.js`: `screenImage(hits, { w, h, width, height, magnify }) → Uint8ClampedArray` RGBA com manchas (gaussianas no raio do feixe), padrões de fenda e franjas de dois feixes coerentes (mesma fonte e λ). `light.js`: `rgbOf(nm)`, `indexOf(material, nm)`, Jones.

## Peças (`src/catalog/optica/*.js`)

Prefixo `opt-`. Além do contrato de [../catalog/LEIA.md](../catalog/LEIA.md):

- `optics(v, o)` puro, em unidades do kit.
- `readings(v, light)`: `light` pode faltar (antes do primeiro traçado). É `{ hits: { [elementId]: impacto[] } }`.
- Em `build`, `k.onLight((light) => …)` recebe o mesmo `light` a cada traçado. Atualize texturas e números só quando mudarem.

Parâmetros fixos, usados por outras peças e cenas:

| Peça                | Parâmetros                                                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `opt-laser`         | `ligado`, `lambda` (nm, opções `'405'`,`'450'`,`'532'`,`'594'`,`'633'`,`'650'`), `potencia` mW, `raios` (1–9), `polarizado`, `angulo` |
| `opt-luz-branca`    | `ligado`, `raios`, `largura` mm                                                                                                       |
| `opt-objeto`        | `ligado`, `altura` mm, `abertura` graus                                                                                               |
| `opt-lente`         | `f` mm (−300 a 300, sem 0), `diametro` mm                                                                                             |
| `opt-espelho`       | `diametro` mm                                                                                                                         |
| `opt-espelho-curvo` | `R` mm (com sinal), `diametro`                                                                                                        |
| `opt-divisor`       | `razao` (0–1), `polarizador`                                                                                                          |
| `opt-prisma`        | `angulo` graus, `material`                                                                                                            |
| `opt-bloco`         | `forma` (`'semicilindro'`, `'retangulo'`, `'placa'`), `material`                                                                      |
| `opt-anteparo`      | `ampliacao` (1–50)                                                                                                                    |
| `opt-medidor`       | —                                                                                                                                     |
| `opt-fenda`         | `tipo` (`'simples'`,`'dupla'`,`'multipla'`), `largura` µm, `distancia` µm, `fendas`                                                   |
| `opt-rede`          | `linhas` por mm                                                                                                                       |
| `opt-polarizador`   | `eixo` graus                                                                                                                          |
| `opt-lamina`        | `tipo` (`'quarto'`, `'meia'`), `eixo` graus                                                                                           |
| `opt-filtro`        | `cor` (`'vermelho'`,`'verde'`,`'azul'`,`'neutro'`), `transmissao`                                                                     |
| `opt-iris`          | `abertura` mm                                                                                                                         |

## Sistema (`system.js`) e experiência (`ui.js`)

`editor.engine.optics`:

```js
result(); // último traçado
lightOf(objectId); // { hits: { [elementId]: impacto[] } }
elementsOf(objectId); // elementos posicionados (lab)
onTrace(fn); // fn(result) após cada traçado que mudou algo; devolve cancelar()
labToLayer(p, layer) / layerToLab(p, layer); // [x, y, z] lab ↔ { x, y, lift } do objeto na camada
invalidate(); // força novo traçado
```
