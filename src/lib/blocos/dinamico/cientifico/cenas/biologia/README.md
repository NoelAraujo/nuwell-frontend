# Cenas de biologia

`index.ts` exporta `cenas` com cinco desenhos em Canvas 2D (canvas lógico 1000 × 600):

| Chave           | O que aparece                                                                                                                                                                                                      | Movimento                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `polinizadores` | 10 abelhas listradas (7 em rota elíptica pelas bordas, 3 pairando em oito sobre flores), flores com haste e folha na base, ramo florido no canto superior direito, favos no canto superior esquerdo, pólen subindo | asas batendo (~5 Hz), flores balançando, rastro pontilhado                                                     |
| `borboletas`    | 8 borboletas (asas anterior e posterior, nervuras, ocelos, antenas) em faixas superior, inferior e laterais; três raminhos nos cantos                                                                              | asas abrindo e fechando por escala horizontal, com fases de planeio; travessia contínua com volta fora da tela |
| `celulas`       | 10 células com membrana em bicamada, núcleo com envelope poroso, nucléolo, cromatina, retículo, mitocôndrias com cristas e vesículas; 7 bacilos com flagelo; barra de escala                                       | contorno ondulando, deriva e rotação lentas                                                                    |
| `dna`           | duas hélices (topo e base) com sulcos maior e menor, pares de bases em 4 combinações de cor; anéis de purina/pirimidina subindo pelas laterais                                                                     | rotação de ~8 s por volta, eixo ondulando                                                                      |
| `neuronios`     | 6 neurônios (soma, dendritos ramificados em 3 níveis, axônio com mielina segmentada, botões terminais) e 4 astrócitos discretos                                                                                    | 2 pulsos por axônio (período 4,6–7 s) com rastro; botões acendem suavemente na chegada                         |

Notas:

- Aleatoriedade determinística via `ruido(n)` (`cenas/comum.ts`, hash de seno); `t = 0` sempre gera a mesma pose.
- O miolo do slide (20–80 % × 30–70 %) fica livre: as entidades moram nas bordas e `alivio(x, y)` reduz a opacidade de quem passar perto do título.
- Usa só `cores.manchas` e `cores.fundo`, com `globalAlpha`; nenhum estado global mutável, nenhum objeto do navegador no topo do módulo.
- `ctx.scale(largura / 1000, altura / 600)` dentro de `save()/restore()` protege contra tamanhos diferentes do esperado.
