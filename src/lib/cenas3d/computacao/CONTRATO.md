# Laboratório de computação: contrato comum

Público: engenharia. Conteúdo técnico e correto, não "informática básica".

- Cada área tem um arquivo de peças e cenas `catalog/computacao/<area>.js` (`{ groups, scenes }`) e, se precisar, modelos puros (sem DOM/Three) em `computacao/<area>.js`, com teste em `scripts/computacao-<area>.test.mjs`.
- Ids `cpt-…` e cenas `cpt-cena-…`, únicos por área: `cpt-<area>-…`.
- O comportamento vem de simulação do modelo (pipeline, cache, escalonador etc.), nunca de animação decorativa. Números nas leituras e nos textos são os calculados.
- Toda peça com tempo tem o parâmetro `ciclo` (0 = roda sozinha; n > 0 = congela no ciclo n), para etapas de aula repetíveis. Animação pelo retorno `(t, dt) => {}` do `build`, sem criar malhas por quadro (ver ../catalog/LEIA.md).
- Cores comuns: dados azul `#2f6fe4`, endereço laranja `#e8852a`, controle verde `#1f9d68`, parado/conflito vermelho `#d9443f`, ocioso cinza `#b9c0cc`, execução roxo `#5845d9`.
- Texto legível em projetor: rótulos grandes, poucos por vista; detalhe aparece no close.
- Chips reais: desenho próprio a partir de informação pública, com fonte citada em `model`; não copiar figuras de fabricantes.
