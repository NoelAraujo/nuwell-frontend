# Cenas aquáticas

`index.ts` exporta `cenas` com cinco estilos (`cardume`, `agua`, `plancton`,
`aguas-vivas`, `correntes`). Tudo é desenhado no canvas lógico 1000 × 600
(`ctx.scale` a partir de `largura`/`altura`), dentro de `save()`/`restore()`.

- **Determinismo:** posições e fases vêm de um hash inteiro (`rnd(i, k)`); nada
  de `Math.random`. t = 0 já é uma pose completa.
- **Cores:** só `cores.manchas[0..3]` e `cores.fundo` (olho dos peixes);
  transparência via `globalAlpha`.
- **Área de título:** entidades ficam em faixas de cima/baixo e colunas
  laterais; `pesoCentro(x, y)` atenua o que passa pelo miolo.
- **Laços:** quem sai da tela reaparece fora da área visível (`envolver`), sem
  saltos na imagem.

| Estilo      | Formas                                                                                                                                   | Entidades                     |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| cardume     | peixes com corpo, cauda articulada, dorsal, opérculo e olho; 4 grupos em sentidos opostos; bolhas                                        | 42 peixes + 10 bolhas         |
| agua        | 6 linhas de onda nítidas, faixas chapadas, reflexos sobre as cristas, feixes de luz leves, rede de cáusticas com vértices compartilhados | ~160 células numa única rede  |
| plancton    | diatomácea cêntrica e penada, radiolário, copépode, dinoflagelado, cadeia de células, volvox                                             | 28 organismos + 18 partículas |
| aguas-vivas | sino com borda recortada, subumbrela, gônadas, tentáculos e braços orais ondulantes; pulso empurra a subida                              | 8 águas-vivas + 16 partículas |
| correntes   | linhas de fluxo com traço tracejado andando (`lineDashOffset`), partículas com rastro, dois vórtices em espiral                          | 12 linhas, 30 + 14 partículas |
