# Laboratório de eletrônica: contrato entre módulos

Como no laboratório de óptica (`../optics/CONTRATO.md`): cada peça descreve só o que é eletricamente, e o sistema
liga as peças, resolve o circuito e devolve a cada uma o que acontece nela. As peças não sabem umas das outras.

```
peça.circuit(v, o) ──► connect() ──► createCircuit() ──► step(dt) ──► k.onCircuit(fn) / readings(v, state)
  (catalog/eletronica)   netlist.js      solver.js (puro)                system.js (liga ao motor 3D)
```

`solver.js` e `netlist.js` são puros (sem DOM, sem Three.js): a CLI em Node usa os mesmos arquivos.

## Unidades e espaço

1 unidade do kit = 1 mm no tamanho 80. Z para cima. Terminais em z = 4, em coordenadas múltiplas de 25
(uma peça de dois terminais usa x = −50 e x = +50, y = 0). Terminais de peças diferentes a até 6 mm se ligam.

## `circuit(v, o)` de uma peça

```js
{ terminals: { a: [-50, 0, 4], b: [50, 0, 4] },          // nomes livres
  elements: [{ id: 'r', type: 'R', nodes: ['a', 'b'], R: v.R, pmax: 0.25 }] } // nó que não é terminal é interno
```

Opcionais: `wire: true` marca um condutor, que ganha as bolinhas de corrente; `path: [[x, y, z]...]` (no kit) é o caminho
delas quando o fio não é reto. `probes` está em "Sondas".

| type | nodes (ordem) | campos (SI) |
| --- | --- | --- |
| `R` | a, b | `R`, `pmax`? W |
| `C` | +, − | `C`, `ic`? V, `vmax`? |
| `L` | a, b | `L`, `ic`? A, `imax`? |
| `V` | +, − | `V`, `rs`? Ω, `wave`? `'dc'|'sine'|'square'|'triangle'`, `amp`, `freq` Hz, `offset`, `phase` rad, `imax`? |
| `I` | de, para | `I` |
| `D` | ânodo, cátodo | `Is`, `n`, `rs`?, `vz`? (ruptura zener, V), `imax`? (LED e zener são diodos) |
| `Q` | coletor, base, emissor | `kind` `'npn'|'pnp'`, `beta`, `Is`?, `pmax`? |
| `M` | dreno, porta, fonte | `kind` `'nmos'|'pmos'`, `vth`, `k` A/V², `pmax`? |
| `OPAMP` | entrada+, entrada−, saída[, V+, V−] | `gain`, `vmin`, `vmax`, `rout`?; com V+/V−: `headHigh`?, `headLow`? (V, 1,5) |
| `SW` | a, b | `closed` |
| `GATE` | entradas…, saída | `fn` `'not'|'and'|'or'|'nand'|'nor'|'xor'`, `vhigh` V |
| `TIMER555` | gnd, trig, out, reset, ctrl, thresh, disch, vcc | — |
| `GND` | a | referência 0 V |

Fio é `R` de 0,01 Ω. Sem `GND`, a referência de cada ilha é o terminal − da primeira fonte (ou o primeiro nó).

## API do núcleo

```js
// netlist.js
connect(pieces, { tolerance = 6 }) // pieces: [{ id, terminals: { nome: [x,y,z] no laboratório }, elements }]
//  → { elements: [{ ...el, key: `${id}:${el.id}`, nodes: [netId] }], nets: { `${id}.${terminal}`: netId }, count }
// solver.js
createCircuit(netlist) → {
  dc(),                 // ponto de operação (capacitor aberto, indutor em curto)
  step(dt),             // transitório; pode subdividir por dentro
  reset(), t,
  voltage(netId),       // V
  current(key),         // A, positiva do primeiro para o segundo nó (Q: coletor; M: dreno; V: sai pelo +)
  currents(key),        // por terminal, entrando na peça, na ordem de `nodes`
  power(key),           // W dissipada (negativa em fonte que fornece)
  converged,            // false se Newton não fechou
}
```

## O que a peça recebe

`k.onCircuit(fn)` é chamado a cada quadro simulado com
`{ v: { terminal: volts }, i: { elementId: amperes }, p: { elementId: watts }, stress: { elementId: razão sobre o máximo }, t }`.
`readings(v, state)` recebe o mesmo objeto (ou `undefined` quando a peça não está em um circuito).
Com `stress > 1` a peça mostra o dano (escurece, fumaça, filamento rompido); quem decide o visual é a peça.

## Peças, fios e cenas

- Ids com prefixo `elx-`. Cada arquivo de `../catalog/eletronica/` exporta `{ groups, scenes }`.
- Fio: peça `elx-fio` com parâmetros `dx`, `dy` (mm, múltiplos de 6,25) do ponto da peça até a outra ponta.
  Terminais: `a: [0,0,4]`, `b: [dx,dy,4]`. Assim cena e CLI montam circuitos só com `part()`.
- Visual: usar os materiais de `./look.js`. Peça reconhecível sem rótulo, proporções de componente real (ampliadas),
  terminais metálicos, marcações impressas corretas (faixas do resistor conforme o valor, polaridade, código).
- `build` pode rodar a cada quadro nas transições: menos de 30 ms; textura em canvas é cacheada por chave.

## Elementos adicionais

| type | nodes | campos |
| --- | --- | --- |
| `K` | p1, p2, s1, s2 | transformador: `ratio` N1/N2, `L1` H, `coupling` 0–1 |
| `REG` | entrada, comum, saída | regulador linear: `vout` (7805 = 5), `dropout`, `imax` |
| `FF` | set/D/J…, clk, q, qn[, set, clear] | `fn` `'d'|'jk'|'t'|'sr'`, `vhigh`, `setClear`?, `activeLow`?; muda na borda de subida (`sr` é latch) |
| `COUNTER` | clk, reset, q0, q1, q2, q3 | `modulo` (10 ou 16), `vhigh` |
| `SEG7` | b0, b1, b2, b3 | decodificador para exibição: o estado fica em `state.digit` |

Relé: a peça declara a bobina (`R`/`L`) e um `SW` cujo campo `controlledBy: 'idDaBobina'`, `pickup` A, `drop` A.
Com `invert: true` o contato é normalmente fechado: abre quando a bobina atraca.

`OPAMP` com os dois nós de alimentação: a saída satura em V+ − `headHigh` e V− + `headLow` (`vmin`/`vmax` são
ignorados), a corrente de saída sai de V+ ou entra em V−, e sem tensão entre eles a saída fica solta. A corrente
quiescente, se importar, é um `R` entre os pinos. Com três nós nada muda.

`GATE`, `FF`, `COUNTER` e `SEG7` de um chip levam `supply: '<id>'`, o elemento (resistor) entre VCC e GND: a saída vai
ao VCC ou ao GND do chip e o limiar é VCC/2 acima desse GND. Chip não usa elemento `GND`: o pino é um nó como os
outros. `R` com `vmax` queima por sobretensão (74HC: 7 V); o `vmax` do `C` vale para o pico, retido por 1 s.

PWM do `MCU` é a fonte Thevenin média; só numa junção sem capacitor no caminho (LED, base) vale a corrente média.

Em regime periódico o estado traz `ac: true` e, após um ciclo, `pm: { elementId: watts médios com sinal }`;
`leituras.js` rotula as grandezas como instantâneas e mostra a potência média.

`FF` com `setClear: true` leva dois nós a mais no fim, set e clear, assíncronos (clear vence). Ativos em nível
alto, ou em nível baixo com `activeLow: true`; nesse caso a peça precisa de um pull-up, porque pino solto lê 0 V.

Motor CC: `R` (armadura) + `L` + (`C` ∥ `R`) em série entre os terminais. A tensão no paralelo é a f.c.e.m.
`e = K·ω`; `C = J/K²` é a inércia e o `R` paralelo é `K²/b` (atrito mais carga). Rotação: `ω = e/K`, com
`e = i(R paralelo) · R paralelo`. Eixo travado: `R` paralelo ≈ 1 mΩ.
Potenciômetro: dois `R`. LDR, NTC e similares: `R` calculado de um parâmetro (luz, temperatura).

## Sondas e osciloscópio

Entre dois quadros o solver dá muitos passos. A peça que precisa da forma de onda declara `probes: ['ch1', 'ch2', 'gnd']`
(nomes de terminais) e recebe em `state.samples = { t: number[], ch1: number[], ... }` as amostras novas desde a
chamada anterior (no máximo 400 por quadro). O osciloscópio guarda o próprio histórico e desenha base de tempo,
volts por divisão e gatilho.

## Velocidade da simulação

`state.speed` é o tempo simulado por segundo real. Na automática, a fonte ou o oscilador mais rápido faz um ciclo
por segundo (osciladores até 3 Hz ficam em tempo real); com um sinal muito mais lento ao lado, acelera para o
ciclo lento durar até 4 s, sem passar de 250 ciclos do rápido por segundo. Os osciladores são medidos na própria
simulação (`circuit.frequencies()`) e numa prévia curta (até 60 ms) sem as fontes rápidas. A prévia não alcança
um oscilador lento ao lado de outro oscilador rápido e caro; para isso há a escolha manual na barra
(`circuits.manual`).

## Terminais de instrumentos

Instrumentos e fontes de bancada têm bornes na frente (tipo banana), também em múltiplos de 25 e em z = 4,
para se ligarem com `elx-fio`.

## Aquecimento e dano

`stress` > 1 por mais de 0,5 s simulado = componente queimado: o sistema passa a tratá-lo como circuito aberto
até `reset()`, e a peça recebe `state.burnt = { elementId: true }`.

Em câmera lenta (`step(dt, real)` com `real > dt`), se a média por ciclo passa de 1 e se repete por três ciclos
(diferença até 5 %), o regime já é conhecido e o relógio térmico passa a contar o tempo real: queima em poucos
segundos assistidos. Um pico isolado ou um transitório que decai não se repete e segue a regra do tempo simulado.

## Protoboard (geometria obrigatória)

Unidade: 12,5 mm do kit = 1 passo de 2,54 mm real. Coordenadas relativas ao centro da placa, topo em z = 4.

- Colunas em x = i × 12,5.
- Duas metades, 5 furos por coluna em y = ±(18,75 + j × 12,5), j = 0..4. Os 5 furos de uma coluna e metade são o mesmo nó; o canal central separa as metades.
- Trilhas de alimentação: duas em cima e duas embaixo (+ e −), cada uma contínua ao longo da placa: `+cima` em y = 106,25, `−cima` em 93,75, `+baixo` em −93,75, `−baixo` em −106,25. Furos em grupos de cinco.
- Tamanhos (`boardLayout` em `look.js`, a fonte da geometria): `pequena` 17 colunas, `media` 30 (400 pontos), `grande` 63 (830 pontos). Coluna 1 à esquerda; `a`–`e` atrás (y > 0, `e` junto ao canal), `f`–`j` na frente. Nomes dos furos: `e12`, `+cima3`.
- A peça declara as ligações internas em `links: [[terminal, terminal, …], …]`. Tira sem nada encaixado não vira nó no solver. Peça com `links` e sem elementos é uma placa (`board`): seus terminais são furos, ficam fora de `sim.links()` e não recebem estado. `sim.stripOf('peça.terminal')` diz a tira do furo ou a tira em que o terminal está encaixado.
- Pernas de componente: `leg()` de `look.js` (desce no furo e dobra acima da placa).
- Na definição da peça: `board: true` na placa; `bench: true` no que não se encaixa (instrumentos, fontes, motores…), que se liga por jumpers.
- Três pernas (TO-92, TO-220, potenciômetro, trimpot): em linha, em x = −25, 0, 25.
- DIP: passo 12,5 entre pinos, fileiras em y = ±18,75 (`dipPins` com pitch 12.5 e row 18.75), a cavalo no canal.
- Peças de dois terminais mantêm x = ±50 (8 passos). `elx-fio` aceita `dx`/`dy` em passos de 6,25.
- No editor, soltar ou adicionar uma peça sobre a placa encaixa os terminais nos furos (`encaixe.js`: nunca dois terminais da mesma peça na mesma tira).

## Diagrama (esquemático)

`esquema.js` (puro) desenha o mesmo circuito com símbolos convencionais: `montarEsquema(peças)` →
`desenharEsquema(modelo, { tema, valores })` → SVG. As peças são as do `buildPiece` mais `type`, `values`, `name` e
`defName`. Fio, protoboard, placa, junção e terra não são símbolos. O editor (`mockups/formas-3d/src/circuits/diagrama.js`,
alternância 3D / Diagrama) e `formas3d.mjs esquema` usam este arquivo. Peça nova precisa de um `case` em `unitsOf`;
sem ele aparece como bloco com o nome de cada terminal.
