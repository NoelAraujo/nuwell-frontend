# Motor de transições sem GSAP

O motor de transições passou a usar `src/lib/slides/engine/timeline.ts`, uma
timeline tipada sobre a Web Animations API (WAAPI), no lugar da dependência
`gsap`. O helper foi portado do mockup aprovado em
`mockup/animacoes-gsap-vs-nativa/native.js` e cobre apenas o subconjunto que o
core e os presets usam: `to`, `fromTo`, `set`, `call`, `duration`,
`getChildren`, `eventCallback('onComplete')`, `kill` e `context().kill`.

As durações, delays, staggers, easings e a ordem/sobreposição foram mantidos.
O cubo, o flip e a moeda continuam no Swiper (MIT), em `swiperDeck.ts`, e não
foram tocados.

## Mapa de easings

| nome no motor | WAAPI |
|---|---|
| `none` / `linear` | `linear` |
| `power1.in` | `cubic-bezier(0.11, 0, 0.50, 0)` |
| `power1.out` | `cubic-bezier(0.50, 1, 0.89, 1)` |
| `power1.inOut` | `cubic-bezier(0.45, 0, 0.55, 1)` |
| `power2.in` | `cubic-bezier(0.32, 0, 0.67, 0)` |
| `power2.out` | `cubic-bezier(0.33, 1, 0.68, 1)` |
| `power2.inOut` | `cubic-bezier(0.65, 0, 0.35, 1)` |
| `power3.in` | `cubic-bezier(0.50, 0, 0.75, 0)` |
| `power3.out` | `cubic-bezier(0.25, 1, 0.50, 1)` |
| `power3.inOut` | `cubic-bezier(0.76, 0, 0.24, 1)` |
| `sine.in` / `sine.out` / `sine.inOut` | curvas de easings.net |
| `slide-x` / `slide-y` | `cubic-bezier(0.65, 0, 0.25, 1)` |

## Fidelidade

| ponto | GSAP fazia | agora | diferença |
|---|---|---|---|
| motor de animação | ticker próprio atualizando estilos inline | `element.animate()` + `setTimeout` para conclusão | a WAAPI resolve no próximo paint; a conclusão pode cair 1 frame depois do ticker antigo |
| composição de transform | matriz interna (`translate`, `rotate`, `skew`, `scale`) | string CSS na mesma ordem, com `translate3d`, `translate(%)`, `rotateX/Y/Z`, `skewX/Y`, `scale` | rotações 3D simultâneas podem arredondar de forma sub-pixel; os presets só combinam uma rotação por vez |
| `xPercent` / `yPercent` | matriz em px calculada com a largura/altura do elemento | `translate(xPercent%, yPercent%)` | equivalente visual; o navegador resolve a porcentagem no layout |
| `autoAlpha` | opacidade + `visibility` (`hidden`/`inherit`) | opacidade + `visibility` (`hidden`/`inherit`) | igual |
| `filter: 'none'` | interpolava pelo valor computado (`blur(0px)`) | anima `blur(0px)` e grava `none` no fim | igual na tela |
| `clearProps` | removia inline e limpava o cache interno | remove inline e zera o estado das propriedades conhecidas | só as propriedades que o motor usa são limpas |
| `context().kill()` | matava as animações criadas no contexto | cancela animações/timers e não faz `revert` | o core já reseta palco/peças depois do `kill`, como antes |
| `set` em instante futuro | tween de duração zero no instante | estado atualizado na criação e escrita inline agendada | inspeção do inline antes do instante pode diferir; o visual no instante é o mesmo |
| `call` / limpeza do burn | callback no instante, inclusive `travel + 0.02` | mesmo instante, incluído na duração declarada | igual |
| tween de objeto numérico (burn) | ticker interpolava `state.progress` e chamava `onUpdate` | `requestAnimationFrame` interpola e chama `onUpdate`; `paint(1)` no fim | mesmo progresso e mesma chamada de limpeza (970 ms a 1×) |
| keyframes (partículas) | cada passo com duração/ease próprios | keyframes WAAPI com offsets proporcionais e `easing` por intervalo | offsets e easings iguais; a interpolação é do navegador |
| `delay` de tween | somado à posição; sem posição, anexado ao fim | mesma regra (`posição + delay`) | igual |
| conclusão da timeline | callback no ticker, com `lagSmoothing` | `setTimeout` na duração declarada; estado final inline é gravado antes de cancelar os `fill: forwards` | sob bloqueio longo de main thread a WAAPI pode fechar alguns ms depois; sem `lagSmoothing` |
| movimento reduzido | fade de 120/160 ms no core | inalterado (o ramo continua no core) | igual |
| limpeza do burn/WebGL | `tl.call(releaseBurn, travel + 0.02)` | inalterado; o callback é disparado no mesmo instante | igual |
| cubo / flip / moeda | Swiper | Swiper (sem alteração) | nenhuma |

## O que não foi reproduzido

- `lagSmoothing` do ticker antigo não existe na WAAPI. Em bloqueios longos de
  main thread a duração de parede pode variar alguns milissegundos.
- O `clearProps` nativo cobre apenas as propriedades que este motor escreve
  (`transform`, `opacity`, `visibility`, `filter`, `clip-path`,
  `border-radius`, `transform-origin`). Propriedades CSS arbitrárias nunca
  foram usadas pelos presets.
- A composição de matriz do GSAP tem um caso de ordem para `rotationX`,
  `rotationY` e `rotationZ` simultâneos; os presets atuais nunca combinam mais
  de uma rotação no mesmo tween.
- `ease` recebido como função (a curva do `slide` era uma função JS) passou a
  ser a `cubic-bezier` equivalente, que é a mesma curva paramétrica.

## Verificação

- `npm run check:ci` (via limitador de memória).
- `npm test -- scripts/flowEngineCore.test.mjs scripts/flowEngine.test.mjs
  scripts/flowEngineConfig.test.mjs scripts/flowLines.test.mjs
  scripts/burn.test.mjs`.
- `node scripts/burnContextLost-browser.test.mjs` e
  `node scripts/burnMaskCache-browser.test.mjs` (via limitador).
- `scripts/timelineNativa.test.mjs` cobre easings, offsets, duração total,
  keyframes, `kill`/`context().kill` e tween de objeto numérico.
