# S-Score · estado da investigação em 16/12/2026

O S-Score estima a carga simultânea do slide. A próxima pergunta é se o custo das equações muda quando só a escrita do LaTeX muda e a projeção continua igual.

## Evidência disponível

| Conjunto                          | Resultado local                                                                                         | Limite da interpretação                                                                               |
| --------------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 28 casos de calibração            | 28 faixas aceitas                                                                                       | As regras foram ajustadas com esses exemplos.                                                         |
| 18 controles de estrutura         | 13 → 16 acertos, três vermelhos preservados                                                             | Os casos 9 e 18 ainda divergem, em sentidos opostos. Ambos têm tabelas.                               |
| 50 slides de cinco aulas novas    | 16 acertos exatos, 22 de 23 alertas esperados, 21 alertas extras, quatro de quatro vermelhos detectados | Cada aula foi avaliada pelo próprio agente que a escreveu. Falta avaliação independente por docentes. |
| 940 combinações de texto e imagem | O ajuste estrutural final preservou notas, faixas e códigos de sugestão                                 | As combinações reutilizam 188 imagens em cinco volumes de texto.                                      |

As quatro faixas são simples, OK, atenção e vermelho. Na contagem binária de alertas, atenção e vermelho contam como positivos. O motor marcou 27 vermelhos entre os 50 slides, incluindo os dez de álgebra. O julgamento dos autores pode misturar carga visual, dificuldade conceitual e qualidade da explicação. O resultado de 16/50 continua em aberto.

## Próximo experimento

1. Preparar pares inéditos de equações equivalentes. Variar espaços, quebras no arquivo, delimitadores e escrita de matrizes sem mudar o resultado renderizado. Incluir vetores, frações aninhadas e derivações em `aligned` com matrizes internas. Conferir a equivalência no navegador com a mesma fonte, escala e área.
2. Adicionar controles em que muda a projeção de fato. Comparar uma linha visível com cinco, uma matriz pequena com outra maior e passos revelados com todos os passos simultâneos. Separar casos de desenvolvimento e validação por aula antes de pontuar.
3. Registrar linhas visíveis, bits de texto, estrutura, conflito, pico, nota, faixa e primeira orientação. Comparar o mesmo conteúdo em um bloco e em vários. Verificar se o custo acompanha a carga exposta e se a ação recomendada reduz o problema.
4. Comparar cada alteração isoladamente. Procurar estabilidade nos pares equivalentes e sensibilidade nos controles de carga real. Medir alertas extras e omissões por disciplina. Preservar casos graves e não selecionar parâmetros pelo resultado das cinco aulas já examinadas.

### Onde procurar

- [modelo.ts](../src/lib/deck/entropia/modelo.ts) — `latexVisivelEquacao` conta quebras da fonte quando a expressão não está truncada. Comparar com o reconhecimento de ambientes em [etapas.ts](../src/lib/block-studio/equacao/etapas.ts). Uma linha interna de matriz pode ter custo visual sem ser uma etapa da derivação.
- [texto.ts](../src/lib/deck/entropia/texto.ts) — `contarComandosLatex` inclui sintaxe nos operadores e nos símbolos. Isolar o efeito de chaves, comandos de estilo e nomes de ambientes antes de alterar os pesos.
- [estrutura.ts](../src/lib/deck/entropia/estrutura.ts) e [markdown.ts](../src/lib/importacao/markdown.ts) — conferir se as alturas reservadas por `pesoLinhaMarkdown` refletem a área ocupada. Isolar a contribuição do número de blocos, principalmente depois do quarto.
- [diagnosticos.ts](../src/lib/deck/entropia/diagnosticos.ts) e [sugestoes.ts](../src/lib/deck/entropia/sugestoes.ts) — conferir se títulos, legendas e explicações de apoio geram orientações acionáveis. Testar tanto o editor quanto o modo de leitura.

## Decisões anteriores

- O gradiente usa 32 intervalos. Em fundo uniforme com ruído de luminância até ±3, o pico calculado é 6,71 e a largura do intervalo é 8. Essa garantia não vale perto de bordas.
- A penalidade por desequilíbrio de área é limitada ao excesso de carga apenas em uma coluna de texto com código ou equações. Estender o limite a todas as pilhas rebaixou 38 alertas com imagens. Remover a estrutura inteira elevou as omissões de 1 para 11 nas cinco aulas.
- Alterar os limiares gerais entre −10 e +10 pontos não superou 16/50. Manter os componentes interpretáveis. Os testes com redes neurais, Haar e índices de agrupamento não justificaram sua inclusão na nota individual.

## Verificação local

A partir da raiz do frontend, usar o [limitador de memória](TESTES-E-MEMORIA.md). Os conjuntos experimentais maiores ficam fora deste repositório.

```sh
npm test -- scripts/nuwell-entropy.test.mjs scripts/nuwell-entropy-oratoria.test.mjs scripts/otimizador-guloso.test.mjs scripts/dividir-bloco.test.mjs
npm run check
```
