# Fixtures dos testes

Os textos são **autorais ou sintéticos**: foram escritos para este projeto e
não reproduzem obras de terceiros. As fotografias do corpus de importação são
material da NASA em domínio público, com crédito e identificador NASA em
[`corpus-importacao/CREDITOS.md`](corpus-importacao/CREDITOS.md). As imagens
foram reduzidas para no máximo 800 px no maior lado.

| Pasta | Formato | Comportamento coberto |
| --- | --- | --- |
| `importacao-minima/` | `.pptx`, `.odp`, `.ipynb`, `.reveal.html` | importação no navegador de quatro formatos com conteúdo mínimo de astronomia (título, texto, lista e código); PPTX/ODP gerados por `scripts/gerar-fixtures-importacao-minima.mjs` |
| `corpus-importacao/beamer-simples/` | `.tex` + `.bib` + JPEG | importação Beamer de arquivo único, imagens locais, referências e conteúdo "Leis de Kepler" |
| `corpus-importacao/figuras-legenda-beamer/` | `.tex` + `.bib` + JPEG | figuras com legenda, `\cite`, numeração (Terra e Lua) |
| `corpus-importacao/figuras-legenda-markdown/` | `.md` + WebP/JPEG | `:::figure`, `@fig:` e imagem fora de bloco (Terra e Lua) |
| `corpus-importacao/figuras-legenda-reveal/` | `.html` (reveal) + WebP/JPEG | `<figure>`/`<figcaption>` com numeração contínua (Terra e Lua) |
| `corpus-importacao/tabelas/` | `.tex`, `.md`, `.csv` | tabelas de planetas e dados tabulares (orbitais e gravidade) |
| `corpus-importacao/fisica-passo-a-passo/` | `.tex` | 16 slides, exercícios de gravitação, equações preservadas, round trip |
| `beamer/composto-zips.zip` | ZIP | Beamer composto (`\input`, citações, TikZ, código, caixas, tabela/timeline) |
| `contratos/live-activity.json` | JSON | mensagens aceitas/rejeitadas do contrato de atividade ao vivo |
| `tikz/` | JS | compilador TikZ de referência e exemplos (paridade) |

## Créditos das imagens

| Imagens | NASA ID | Crédito | Data |
| --- | --- | --- | --- |
| `terra.jpg` (beamer-simples e figuras-legenda-beamer) e `terra.webp` (figuras-legenda-markdown/reveal) | PIA18033 | NASA | 2012-01-30 |
| `marte.jpg` (beamer-simples) | PIA24173 | NASA/JPL-Caltech/MSSS | 2020-11-12 |
| `lua.jpg` (figuras-legenda-beamer/markdown/reveal) | KSC-20240819-PH-JBS01_0022 | NASA/KSC | 2024-08-19 |

As páginas de origem e os arquivos derivados estão listados em
[`corpus-importacao/CREDITOS.md`](corpus-importacao/CREDITOS.md).

## Regras
- Mantenha o menor caso útil; nomeie pelo comportamento, não pelo assunto.
- Textos devem ser autorais e em pt-BR; fatos astronômicos são livres.
- Imagens só de domínio público da NASA, com linha em `CREDITOS.md`.
- Testes que **escrevem** usam raiz temporária (`mkdtemp` + `NUWELL_PROJECT_ROOT`) e removem-na em `finally`. Nunca escreva nestas pastas.
- Adicionou arquivo? Registre a origem aqui (autoral/sintético/NASA) e atualize `docs/FIXTURES-TESTES.md`.
