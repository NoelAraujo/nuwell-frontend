# Procedência do código portado

> Rascunho da revisão de procedência/licença do item **4.2**: confirmar autoria e licença de cada linha antes de publicar. Os caminhos são relativos aos projetos de origem (`meutemplate` = meutemplate.com.br, `mockup/` = protótipos locais, não versionados).

Partes deste editor foram portadas ou desenhadas a partir de outros projetos do mesmo
autor. Quem mexer nelas deve olhar o original antes: lá estão os comentários com o
porquê de cada detalhe.

**meutemplate**: `meutemplate/frontend/`
(AGPL-3.0; o dono é o mesmo do nuwell, então o código pode ser portado).

| Original | Usado em | O quê |
| --- | --- | --- |
| `meutemplate/frontend/src/ui/listas.ts` | `src/lib/estrutura/PainelEstrutura.svelte` | painel de estrutura: SortableJS em fallback, abrir/fechar por hover e pela seta, abrir tudo ao pressionar com a linha como âncora, piscada depois de mover |
| `meutemplate/frontend/src/ui/arvore-blocos.mts` | `src/lib/estrutura/estrutura.ts` | a árvore como função pura |
| `meutemplate/frontend/css/ui.css` (`.lista-blocos`, `.filhos`, `.segurando`, `.destacado`, `[data-arrasto]`) | `src/lib/estrutura/estrutura.css` | estados da lista e abertura animada |
| `meutemplate/frontend/src/app/selecao.ts` e `meutemplate/frontend/css/artbook.css` (`.piscando`) | `src/lib/estrutura/estrutura.css`, `DeckSlide.svelte` | destaque no palco: bloco na mão durante o arrasto e piscada da posição final |
| `meutemplate/frontend/vendor/sortable/` | dependência `sortablejs@1.15.7` | a mesma versão |
| `meutemplate/docs/arquitetura/PLANO-EDICAO-COM-IA.md`, `meutemplate/frontend/src/projeto.mts`, `meutemplate/frontend/src/ia/` | `docs/PLANO-NDJSON-IA.md`, `src/lib/deck/ndjson.ts` | formato NDJSON e edição por IA — **F0, F0c e F1 feitos** (codec, `projetos/`, API e autosave); **F2..F6 pendentes** |
| `meutemplate/frontend/src/blocks/catalogo.mts` | `docs/PLANO-NDJSON-IA.md` (F0b) | campos dos blocos `figura`, `codigo`, `equacao`, `tabela` (plano) |
| `meutemplate/frontend/src/tikz/` | `docs/PLANO-NDJSON-IA.md` (F0b) | TikZ compilado no navegador (plano). O original baixa o TikZJax de CDN; aqui ele precisa ficar local |
| `meutemplate/frontend/vendor/mathlive/` | `docs/PLANO-NDJSON-IA.md` (F0b) | equação em LaTeX com MathLive (plano) |

**nuwell-frontend**: `nuwell-frontend-legado/`

| Original | Usado em | O quê |
| --- | --- | --- |
| `nuwell-frontend-legado/src/pages/SlidesView/SlidesView.module.css` (`.slide-surface`: `overflow-y: auto`, `overflow-x: hidden`; `overscroll-behavior: contain` em tela cheia) | `src/styles/composition.css` (`.deck-content[data-rolagem]`) | rolagem dentro do slide no layout "Uma coluna" |
| `nuwell-frontend-legado/src/pages/SlidesView/SlidesFullscreenZoom.tsx`, `SlidesViewport.tsx` (`applySlideMediaZoom`, `--slides-zoom`) e `src/lib/zoom/zoomLimits.ts` | `src/lib/zoom/`, `src/lib/components/ContentScaleDock.svelte`, `src/styles/content-scale.css` | tamanho do conteúdo dos blocos: zoom de visualização (50–500%), não salvo no deck ([docs/TAMANHO-DO-CONTEUDO.md](./docs/TAMANHO-DO-CONTEUDO.md)) |
| `nuwell-frontend-legado/src/components/overlays/BaseDraggableOverlay.tsx` (`overlay-pos:<título>` no `localStorage`, `clampX`/`clampY`, `userResized`) | `src/lib/windows/` | a solução funcional de memória de janela: posição/tamanho lembrados, encaixe no viewport, restauração no mount ([docs/JANELAS.md](./docs/JANELAS.md)) |

**teste-UI-slides (canvas)**: `mockup/teste-UI-slides/`

| Original | Usado em | O quê |
| --- | --- | --- |
| `mockup/teste-UI-slides/src/lib/components/layouts/LayoutPicker.svelte` e `mockup/teste-UI-slides/src/lib/data/layoutGoals.ts` | `src/lib/components/LayoutPicker.svelte` | seletor de layout por objetivo |
| `mockup/teste-UI-slides/src/lib/styles/layers.css` | `src/styles/layers.css` | escala de camadas (z-index) |
| `mockup/teste-UI-slides/src/lib/components/presentation/FloatingWindow.svelte` | `src/lib/windows/JanelaFlutuante.svelte`, `src/lib/windows/janelas.css` | a casca da janela: alça de arrastar no cabeçalho, pino de redimensionar (com setas), foco ao abrir, Esc da janela de cima |


