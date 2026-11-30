# Cenas de físico-química

`index.ts` exporta `cenas` com as chaves `moleculas`, `cristal`, `magnetismo`,
`interferencia` e `difusao`. Tudo é função pura de `t` (sem estado entre quadros,
sem `Math.random`); as cores vêm só de `cores.manchas` e `cores.fundo`.

- **moleculas**: 10 moléculas (benzeno, água, metano, CO₂, amônia, etanol
  simplificado) em bola-e-vareta 3D girando, nas bordas. Ligações bicolores,
  ligação dupla com dois traços. Cor por elemento: C=manchas[0], H=[1], O=[2], N=[3].
- **cristal**: rede iônica alternada (íons grandes/pequenos) levemente inclinada,
  com onda de fônon e agitação térmica de poucos px; duas células unitárias
  tracejadas, uma vacância e um átomo intersticial que salta a cada 4 s.
- **magnetismo**: dois ímãs antiparalelos nas laterais com linhas de dipolo
  (r = C·sen²θ), setas N→S, traçadores em cometa e 14 bússolas orientadas pelo
  campo somado dos dois dipolos.
- **interferencia**: fenda dupla à esquerda, ondas planas chegando, cristas
  circulares das duas fendas, hipérboles de ventre (sólidas) e de nó (tracejadas)
  e perfil de franjas no anteparo à direita. A separação das fendas oscila devagar.
- **difusao**: duas gotas de soluto nos cantos com isolinhas de concentração se
  expandindo, pontos de solvente agitados e 16 partículas com trilha de
  movimento browniano aparente (soma de senoides avaliada no passado).

A função `foco` reduz o alfa até ~0,2 na região central (títulos). Linhas
longas usam `tracarPorFoco`, que agrupa segmentos em 5 níveis de alfa (um
`stroke` por nível). Elementos que nascem/somem (traçadores, frentes, hipérboles
extremas) entram e saem com alfa suave, sem flashes.
