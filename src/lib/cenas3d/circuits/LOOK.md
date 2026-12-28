# `look.js`: componentes visuais do laboratório de eletrônica

```js
import * as L from '../../circuits/look.js'; // a partir de catalog/eletronica/
build(k, v) { const r = L.resistor(k, { ohms: v.R, tol: 5 }); }
```

## Convenções

- Toda função recebe o kit `k` e um objeto de opções, e devolve o que criou (em geral um `T.Group`).
- `at: [x, y, z]` posiciona o grupo; `to` é o grupo pai (padrão `k.root`). Exceção: em `wire`, `from`/`to` são as pontas e o pai é `parent`.
- Componentes de dois terminais: eixo X, terminais em `x = ±span/2`, `z = 4` (`span` padrão 100). Passe os mesmos pontos em `circuit()`.
- **Já incluem terminais/pernas e sombra de contato.** Não desenhe fios nem sombra por cima. `shadow: false` desliga a sombra (use em peça elevada ou dentro de um gabinete).
- Os métodos `.set()`, `.write()`, `.plot()`, `.place()` atualizam sem recriar malhas. Chame-os em `onCircuit` ou na animação.
- Meça o `build` completo: a primeira montagem custa de 1 a 6 ms por componente pequeno, cerca de 10 ms no TO-220, DIP-14 e medidor, 16 a 20 ms em gabinete completo, eletrolítico ou resistor (inclui texturas) e 26 ms na protoboard.

## Componentes

```js
resistor(k, { ohms = 1000, tol = 5, span, scale = 1, at, to, shadow })
  // faixas corretas; tol >= 5: 4 faixas, corpo bege; tol <= 2: 5 faixas, corpo azul. scale 1.35 ≈ 1 W
resistorBands(ohms, tol = 5) → ['marrom', 'preto', 'vermelho', 'ouro']
electrolytic(k, { farads = 470e-6, volts = 25, span, plusLeft = true, color = '#1b2f63', at, to, shadow })
  // + em x = −span/2 (nós C: [+, −]); faixa clara no lado −
ceramicCap(k, { farads = 100e-9, volts = 50, span, at, to, shadow })
filmCap(k, { farads = 220e-9, volts = 250, span, color = '#a8281f', at, to, shadow })
capCode(farads) → '104'
toroid(k, { turns = 24 /* 6–34 */, span, core = '#d9c53a', at, to, shadow })
diode(k, { kind = 'rectifier' | 'signal' | 'zener', label, span, at, to, shadow })
  // ânodo em −span/2, cátodo (anel) em +span/2
led(k, { color = 'red' | 'green' | 'blue' | 'yellow' | 'orange' | 'white' | '#hex', current = 0, imax = 0.02, span, at, to, shadow })
  → group.set(amperes)          // cúpula, pastilha, halo e luz na bancada; ânodo em −span/2
to92(k, { label = ['BC547', 'B'], terminals = [p1, p2, p3], at, to, shadow })
  // padrão [-25,0,4], [0,0,4], [25,0,4]; pinos na ordem esquerda, meio, direita (vistos de frente)
to220(k, { label = ['LM7805', 'NW 2652'], terminals = [p1, p2, p3], heatsink = true, at, to, shadow })
  // padrão [-25,0,4], [0,0,4], [25,0,4]
dipPins(pins = 8, { pitch = 12.5, row = 18.75 }) → [[x, y, 4], …]   // pino 1 à frente à esquerda, anti-horário
dip(k, { pins = 8 | 14 | 16, label = ['NE555P', 'NW 2652'], names /* pinagem impressa */, pitch, row, at, to, shadow })
  // use dipPins() com os mesmos pitch/row como terminais
```

## Fios, bornes, solda

```js
lead(k, [[x,y,z], …], { radius = 1.4, to, color, bend = 5 })   // arame com dobras arredondadas
leg(k, [[x,y,4], …], { lift = 10, radius, to, color, bend })   // perna: 1º ponto é o terminal; desce no furo
pad(k, at, { to })                                             // gota de solda no terminal
bananaJack(k, { at = [0,0,4], color = 'red', to })             // furo em `at`, voltado para −Y
wire(k, { from, to, color = 'red', radius = 2.8, rise, ends = 'pin' | 'plug' | 'none', bow = 0.07, parent })
  → group.place(from, to)
// cores: red, black, blue, green, yellow, white, orange (WIRE_COLORS) ou '#hex'
```

## Controles

```js
knob(k, { at, to, r = 18, value = 0.5 /* 0–1 */, axis = 'y' | 'z', color, scale = true, labels = ['0','5','10'], ink })
  → .set(fração)                // axis 'y': painel frontal; 'z': sobre a bancada. Em fundo escuro, ink: '#e8ecf2'
toggleSwitch(k, { at, to, on = false, axis = 'z' | 'y' })       → .set(bool)
pushButton(k, { at, to, pressed = false, color = 'red', axis = 'z' | 'y', r = 11 })  → .set(bool)
knifeSwitch(k, { at, to, closed = false, span = 100, shadow }) → .set(bool)   // chave faca didática
```

## Telas e instrumentos

Telas e painéis ficam em pé, olhando para −Y. Ponha-os cerca de 0,4 a 3 unidades à frente da face do gabinete.

```js
lcd(k, { w = 100, h = 40, at, to, lines = ['V = 5 V'], style = 'green' | 'blue' | 'grey' | 'led', frame = 5 })
  → .write(texto | [linhas])    // 'led' = sete segmentos vermelhos (dígitos, ponto, '-')
crt(k, { w = 150, h = 120, at, to, frame = 7, traces, info, back })
  → .plot(traces, info)         // traces: [{ points: [[x 0..10, y −4..4]], color, width }]
                                // info: ['CH1 1 V', 'M 1 ms', 'rodapé esq', 'rodapé dir']; TRACE_COLORS
sevenSegment(ctx, texto, x, y, altura, { color, off, glow }) → largura   // para canvas próprio
instrumentCase(k, { w = 220, d = 130, h = 110, at, to, color = '#3d4553', shadow })
  // face frontal em y = −d/2 (o friso vai até −d/2 + 0,5); centro vertical em z = 6 + h/2
faceplate(k, { w, h, at, to, color = '#d7dbe1', ink, key, paint: (g) => {}, flat = false, screws = true })
  // g.text(str, x, y, { size, color, bold, align }) · g.line(x1, y1, x2, y2, { width, color })
  // g.box(cx, cy, w, h, { color, fill, r, width }) · g.circle(x, y, r, { color, fill }) — mm, centro do painel, y para cima
  // passe `key` (incluindo os valores desenhados) para cachear a textura
analogMeter(k, { at, to, w = 130, h = 100, d = 45, value, min = 0, max = 10, unit = 'V', color, shadow }) → .set(valor)
```

Gabinete típico: `instrumentCase(k, { w, d, h })`, `faceplate(k, { w: w - 10, h: h - 10, at: [0, -d/2 - 0.6, 6 + h/2], ... })`
e, sobre ele, `crt`/`lcd`/`knob` com `y = -d/2 - 1`; `bananaJack` com `y ≈ -d/2 - 8`. Para o borne coincidir com o
terminal elétrico (`z = 4`), o gabinete precisa ficar atrás e acima dele ou ter um avental; caso contrário, declare
o terminal na altura real do borne (a tolerância de ligação é de 6 mm).

## Placas

```js
boardLayout('pequena' | 'media' | 'grande') → { w, d, cx, holes: [{ name, x, y }], links, numbers }   // pura
breadboard(k, { size = 'media', h = 4, at, to, shadow })      // furos de boardLayout; topo em z = h
pcb(k, { w = 200, d = 140, h = 4, tracks: [[[x,y], …]], pads: [[x,y]], silk: [{ text, at: [x,y], size }], at, to, shadow })
```

## Efeitos e utilitários

```js
const fx = burnEffect(k, grupoDoComponente, { at: [0, 0, 24], radius = 18, to })
fx.set(!!state?.burnt?.r);   // escurece, mancha a bancada, brasa e fumaça
return (t) => fx.tick(t);    // anima a fumaça
glow(k, { at, to, color, size, level }) → .set(0..1)             // halo (lâmpada, indicador)
contactShadow(k, w, d, { at, to, opacity })
decal(k, chaveUnica, w, h, (ctx, W, H) => {}, { at, to, face: 'top' | 'front', density = 6 })  // etiqueta transparente
material(cor, 'epoxy'|'plastic'|'rubber'|'paint'|'gloss'|'ceramic'|'chrome'|'metal'|'brushed'|'enamel', extra)
put(k, geometria, material, { at, to, rot, shadow })
texture(chave, w, h, pintar, { srgb, repeat })                   // CanvasTexture cacheada
si(4700, 'Ω') → '4,7 kΩ'
COLORS, LED_COLORS, WIRE_COLORS, TRACE_COLORS
```

## Cuidados

- A iluminação da cena é forte nas faces voltadas para cima e não há tone mapping: evite superfícies grandes quase brancas (use no máximo algo como `#b9b6aa`).
- Não defina `material.allowOverride = false` em planos transparentes: as cores deles entrariam na máscara do contorno de seleção. Sombras, etiquetas e halos daqui já ficam fora do contorno.
