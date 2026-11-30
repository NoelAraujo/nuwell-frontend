# Cenas do grupo cosmos

Arquivo único: `index.ts`, que exporta `cenas: Record<string, DesenharCena>`.
Plano lógico de 1000 × 600 (a cena aplica `scale(largura/1000, altura/600)`, que
não muda nada quando o host já entrega 1000 × 600).

| Chave                  | Composição                                                                                                                                                                                        | Movimento                                                                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `estrelas`             | 3 camadas (26 + 16 + 8 estrelas; as próximas em forma de estrela de 4 pontas), 2 constelações com linhas, galáxia espiral no canto superior direito                                               | paralaxe diagonal (3,2 / 7,5 / 15 px/s), braços da galáxia girando, brilho lento                                                                             |
| `orbitas`              | Sol com coroa e raios em (790, 468); 5 órbitas circulares vistas inclinadas (elipses), cinturão de asteroides; planeta com anéis e lua no canto superior esquerdo                                 | períodos de 6 s a ~70 s (3ª lei de Kepler escalada), planetas passam atrás/na frente do Sol, sombra voltada para o lado oposto ao Sol                        |
| `espaco-tempo`         | lençol em perspectiva afundado por massa principal (direita, embaixo), companheira em órbita e poço menor à esquerda; curvas de nível; raio de luz desviado vs. trajetória reta tracejada         | companheira com período de 11 s, deriva lenta da massa, ondulação leve do lençol, fóton percorrendo o raio a cada 9 s                                        |
| `ondas-gravitacionais` | binária em (175, 432) emitindo frentes com deformação quadrupolar; anel de partículas livres (polarização +); interferômetro em L; sinal "chirp" no topo                                          | binária com 4,5 s, frentes a 34 px/s nascendo pequenas e sumindo aos poucos; anel e braços oscilam com 5 s                                                   |
| `pulsar`               | estrela de nêutrons em (815, 232), feixes em cone com degradê até a cor de fundo, linhas de campo dipolares, toros equatoriais, remanescente de supernova, radiotelescópio e curva de luz embaixo | eixo magnético inclinado (χ ≈ 60°) girando em torno do eixo de rotação a cada 8 s; curva de luz sincronizada (pulso + interpulso); halo varia de forma suave |

Notas:

- Pseudoaleatório por hash inteiro (`acaso`), sem `Math.random`; t = 0 é sempre igual.
- `pesoCentro` atenua elementos pontuais dentro de 20–80% × 30–70%; as massas e
  objetos principais ficam fora dessa faixa. Linhas longas (órbitas externas,
  frentes de onda, feixes do pulsar) cruzam o centro com transparência baixa.
- Só `cores.manchas` e `cores.fundo`; transparência via `globalAlpha`. O único
  degradê (feixes do pulsar) vai de uma mancha até `cores.fundo`.
- Alocações por quadro: poucos objetos pequenos (3 poços em `espaco-tempo`,
  1 degradê por feixe, vetores de tracejado).
- Não foi rodado teste nem build neste grupo (verificação fica com o integrador).
