# Cenas científicas — grupo terra

`index.ts` exporta `cenas` com cinco estilos (Canvas 2D, lógico 1000 × 600):

| Chave        | Formas próprias                                                                                                                                                                              |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `topografia` | Curvas de nível por _marching squares_; níveis sobem devagar (anéis nascem nos picos), curva mestra a cada 5, depressão tracejada, cumes, cruzetas, barra de escala e seta norte.            |
| `vento`      | Isóbaras de altas/baixas que derivam e “respiram”, marcadores + / −, graticulado, 34 traçadores com cauda em degradê seguindo o vento geostrófico estilizado.                                |
| `chuva`      | Base de nuvem recortada no topo, gotas em forma de lágrima, ondulações elípticas concêntricas e respingos na faixa de água inferior.                                                         |
| `tectonica`  | 9 placas com nós que oscilam pouco; dorsais (linha dupla + faixas que se afastam), subducção (dentes + fossa), falhas transformantes (meias-setas opostas), epicentros e setas de movimento. |
| `ciclo-agua` | Sol, mar, relevo com neve, rio com fluxo, evaporação, nuvens, chuva sobre a montanha, infiltração e circuito tracejado horário nas bordas.                                                   |

Notas:

- Tudo é função pura de `t`; pseudoaleatório via `ruido()` (seno com hash), sem `Math.random`.
- Entidades com ciclo de vida (traçadores, gotas, epicentros, setas) entram e saem com rampa de opacidade: sem piscadas.
- O miolo (20–80 % × 30–70 %) fica leve por composição e por `pesoBorda()`, que reduz a opacidade de elementos móveis que atravessam o centro.
- `topografia` e `vento` alocam uma `Float32Array` de 81 × 49 por quadro (~16 KB); o resto usa apenas escalares e pequenos vetores.
- Transparências com `#rrggbb` usam `comAlfa()`; cores em outro formato caem no valor original.
