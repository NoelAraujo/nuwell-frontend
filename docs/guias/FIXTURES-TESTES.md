# Fixtures dos testes obrigatórios (item 1.5)

Todas vivem no repositório; nenhuma lê `../nuwell-backend`, `../mockup` nem `docs/fontes`.

| Teste | Fixture | Comportamento coberto |
|---|---|---|
| `scripts/beamer-composto.test.mjs`, `beamer-parity-browser.mjs`, `beamer-taylor-visual-browser.mjs` | `test-fixtures/beamer/composto-zips.zip` (7,7 KB: `.tex`, `.bib`, imagens sintéticas 64×36) | importação de ZIP Beamer composto (`\input`, citações, TikZ, código, caixas, tabela/timeline), reabertura do deck |
| `scripts/grupos/estatico-casos-importacao-formatos.mjs` | `test-fixtures/importacao-minima/` (`.pptx`, `.odp`, `.ipynb`, `.reveal.html`) | importação ponta a ponta no navegador dos quatro formatos e abertura do deck no editor (conteúdo sintético de astronomia) |
| `scripts/beamer.test.mjs`, `scripts/mathText.test.mjs` | `test-fixtures/corpus-importacao/fisica-passo-a-passo/exercicios-fisica.tex` | 16 slides de Física, equações preservadas, round trip |
| `scripts/tikz-proprio.test.mjs`, `scripts/figuras-tikz-exemplos.test.mjs` | `test-fixtures/tikz/{exemplos,compilador}.js` (compilador de referência recuperado de `063a8c8^`) + `mockups/figuras-tikz/vendor/tikz-core.js` **gerado** | paridade do compilador TikZ próprio contra o de referência. Exige `npm run build:tikz-core` antes (offline, sem checkout externo) |
| `scripts/global-settings-*.test.mjs` | projeto temporário | preferências globais, palco, cronômetro, animações |
| `scripts/titulo-browser.test.mjs` | projeto temporário | edição de título/subtítulo, rich NDJSON, histórico |

## Opcionais (fora do comando padrão)
- `scripts/beamer-taylor-e2e.mjs`: `BEAMER_TAYLOR_ZIP=<zip>` para corpus próprio; sem a variável usa a fixture mínima.
- Auditorias de corpus (`auditar-paridade-beamer.mjs`, `pilha-backend-real.mjs`): exigem `BACKEND_DIR` explícito.

## Ajustes de expectativa feitos em 1.5 (testes desatualizados, não regressões de produto)
- `global-settings-preferences`: defaults ganharam `tema`, `autoEmbedUrls`, `pdfNormalizarZoom`, `execucaoRemotaCodigo`, `unkernelAtivo`, `unkernelDistroUrl`.
- `global-settings-browser`: `alturaAcompanha` já nasce `true`; o clique desliga e o stage passa a ter `data-altura-fixa` em vez de `data-rolagem`.
- `titulo-browser`: texto do palco vem com hifens suaves (U+00AD) da hifenização; o teste os remove. O segundo `dblclick` na equação clica no canto, pois o clique no centro abre o menu "Figuras desta equação" (**investigar com o dono do produto**: o duplo clique no centro de uma equação com figura detectável abre o menu e impede a edição inline).

## Pendente
`npm test` completo ainda estoura 4 GiB (OOM); rodar por grupos até a Etapa 4. Fixtures reorganizadas em 2.3 (ver `test-fixtures/README.md`): mídia de terceiros e pessoal removida do Git; `corpus-importacao/` só tem texto autoral e imagens sintéticas.

## Contratos do backend (item 1.6)
- **Fonte de verdade:** o backend mantém os schemas; o artefato versionado no frontend são `src/lib/backend/contratos/liveActivity.contract.ts` e `live-activity-defaults.ts`, com `sha256` do corpo no cabeçalho.
- `npm run contracts:check` (hook de commit): sem `BACKEND_DIR`, confere só a integridade dos artefatos versionados (detecta edição à mão), sem ler checkout irmão.
- Desenvolvimento conjunto: `BACKEND_DIR=../nuwell-backend npm run contracts:sync` regenera; com `BACKEND_DIR`, `contracts:check` compara com o backend.
- Mensagens aceitas/rejeitadas: `test-fixtures/contratos/live-activity.json`, exercitadas por `scripts/contratos-live.test.mjs`.
