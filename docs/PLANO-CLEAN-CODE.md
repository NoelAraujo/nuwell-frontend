# Plano de Refatoração Clean Code — `nuwell-frontend`

> **Worktree obrigatória:** `/home/nuwell/Documents/tests/nuwell-frontend-clean-code` (branch `refactor/clean-code`)
> **Nunca alterar `/home/nuwell/Documents/tests/nuwell-frontend` (`main`)** — outra sessão trabalha no harness no `main`.
> **Base:** auditoria estática de `src/` (2026-12-28) guiada por `~/.gemini/config/skills/clean-code/SKILL.md`, `AGENTS.md`, `docs/PADRAO-DE-CODIGO.md` e `docs/TESTES-E-MEMORIA.md`.

---

## Regras obrigatórias de execução

1. **Ler antes de mexer:** `AGENTS.md`, `docs/PADRAO-DE-CODIGO.md`, `docs/TESTES-E-MEMORIA.md` e `~/.gemini/config/skills/clean-code/SKILL.md`.
2. **Um commit pequeno e focado por subitem:** nunca misturar refatoração estrutural com mudança de comportamento nem rodar Prettier no legado inteiro (`npx eslint <arquivos tocados>` e `npx prettier --check <arquivos tocados>`).
3. **Preservar 100% do comportamento:** manter contratos públicos (`deck.ndjson`, APIs/métodos públicos, props externas, eventos, foco/teclado, acessibilidade, CSS visual e regras globais de `button` e `.titulo-editor svg` descritas em `AGENTS.md`).
4. **Regra de parada (Clean Code):** extrair função/módulo somente quando a interface resultante for mais simples que o corpo ou houver reuso real. Não criar abstrações artificiais nem wrappers vazios.
5. **Verificação sob limite de memória (obrigatório — nunca rodar sem proteção de 4 GiB):**
   - `npm run check` (inclui `svelte-check`, `check:layers`, `check:skeleton`, `check:content-scale`, `check:janelas`).
   - `npm test -- <arquivos relevantes>` para cada área refatorada.
   - `npx eslint <arquivos tocados>` com 0 erros.
6. **Progresso rastreável:** ao concluir e commitar cada subitem, marcar `[x]` neste arquivo com o hash do commit e registrar qualquer bloqueio/decisão relevante.

---

## Etapa 1 — Remoção de código morto / legado (~2.800 linhas)

- [x] **1.1 — Remover componentes 100% sem referências (~698L)**
  - Confirmar com `rg` em `src/`, `vite/` e `scripts/` que há zero usos dinâmicos ou estáticos:
    - `src/lib/blocos/codigo/UnkernelDistroCard.svelte` (461L)
    - `src/lib/components/SlideBlockInserter.svelte` (237L)
  - Remover ambos e validar `npm run check`.

- [x] **1.2 — Aposentar `BlockTools.svelte` (815L) e eliminar duplicação com `BlockQuickPopovers.svelte`**
  - `src/lib/components/BlockTools.svelte` não é importado em `src/`, apenas em:
    - `scripts/resolver-barra-browser.mjs`
    - `scripts/repro-estado-unico-hmr.mjs`
  - `BlockQuickPopovers.svelte` (584L) compartilha 67,6% (184 linhas) com `BlockTools.svelte`.
  - Verificar os dois scripts: migrar os testes para `BlockQuickPill.svelte` + `BlockQuickPopovers.svelte` (ou manter cobertura equivalente), remover `BlockTools.svelte` e validar os testes de barra/HMR.

- [x] **1.3 — Aposentar `ImportBeamerDialog.svelte` (1.289L)**
  - `src/lib/components/ImportBeamerDialog.svelte` não é importado em `src/`, apenas em `scripts/importacao-ui-browser.mjs`.
  - Confirmar se `DashboardDialogs.svelte` cobre 100% do fluxo de importação Beamer; se sim, migrar `scripts/importacao-ui-browser.mjs` para o fluxo atual (ou confirmar se o teste ainda é válido) e remover `ImportBeamerDialog.svelte`.
  - *Nota:* **não** remover `src/lib/components/WorkspacePreview.svelte` (247L) — é usado pelo harness `scripts/comparacao-render-browser.test.mjs`.

---

## Etapa 2 — Quebra de dialogs e componentes multi-seção (alto impacto, baixo risco)

- [x] **2.1 — Fatiar `src/lib/workspace/DashboardDialogs.svelte` (1.764L)**
  - Hoje empilha 6 modais independentes no mesmo arquivo com 22 `$state` resetados manualmente (`Nova apresentação`, `Importar`, `Mover`, `Renomear`, `Excluir`, `Nova pasta`).
  - Extrair um subcomponente dedicado por modal em `src/lib/workspace/dialogs/` (cada um dono do seu próprio estado e validação), mantendo `DashboardDialogs.svelte` como coordenador fino com a mesma API pública (`Props` e métodos exportados).
  - Validar com `npm run check` e testes de dashboard (`scripts/dashboard-projetos.test.mjs` e testes de browser do workspace).

- [x] **2.2 — Fatiar `src/lib/components/GlobalSettingsDialog.svelte` (2.016L)**
  - Contém 12 seções inline num único markup de 1.469 linhas (`advanced`, `animation`, `blocks`, `dimensions`, `labels`, `live`, `projection`, `surround`, `theme`, `timer`, `transition`, `workspace`).
  - Extrair cada seção (ou pares coesos muito pequenos) para `src/lib/components/settings/`, deixando `GlobalSettingsDialog.svelte` focado em busca, navegação lateral, ciclo de abertura/fechamento e shell (~250–350L).
  - Validar com `npm run check` e `scripts/grupos/interface-config.test.mjs`.

- [x] **2.3 — Separar `src/lib/components/EntropyBadge.svelte` (1.485L)**
  - Extrair os 690L de `<style>` para arquivo CSS dedicado e separar o botão/badge compacto do painel/popover detalhado de diagnóstico (`EntropyPopover.svelte` ou equivalente).
  - Validar com `npm run check`, `scripts/nuwell-entropy.test.mjs` e `scripts/entropia-tabela-browser.mjs`.

- [x] **2.4 — Limpar `src/lib/components/ImportarCodigoLoteDialog.svelte` (1.789L)**
  - Extrair os 838L de `<style>` para arquivo CSS próprio e separar a árvore/lista de arquivos selecionáveis da prévia de slides gerados.
  - Validar com `npm run check` e testes de importação de código.

---

## Etapa 3 — Eliminar switches gigantes por tipo de bloco (*Shotgun Surgery*)

Substituir despachantes monolíticos por mapas tipados `Record<BlockType, Handler>` para que o compilador garanta exaustividade e cada tipo fique legível isoladamente.

- [x] **3.1 — Decompor `serializarBloco()` (760L, aninhamento 7) em `src/lib/markdown/serializar.ts` (1.141L)**
  - Trocar o switch/if-else gigante de 25 ramos por `Record<BlockType, SerializadorBloco>` dividido em módulos por família em `src/lib/markdown/serializadores/` (texto/estrutura, mídia/figura, código/tabela, matemática/ciência/3D).
  - Preservar saída byte-a-byte idêntica. Validar com `scripts/markdown-editor-avancado.test.mjs`, `scripts/markdown-ao-vivo.test.mjs` e demais testes de markdown/round-trip.

- [x] **3.2 — Decompor `mesclarDadosBlocoLimpo()` (278L, 22 ramos) em `src/lib/markdown/reconciliar.ts` (904L)**
  - Aplicar o mesmo padrão de mapa tipado `Record<BlockType, MescladorBloco>` com helpers compartilhados para campos comuns.
  - Validar com os mesmos testes de markdown/reconciliação.

- [x] **3.3 — Desacoplar `src/lib/block-studio/ferramentas.ts` (`renderizarFerramenta` 430L, 25 ramos) e `src/lib/block-studio/BlockStudioDialog.svelte` (1.550L, 81 imports)**
  - Quebrar `renderizarFerramenta()` em um registro tipado por tipo/categoria.
  - Em `BlockStudioDialog.svelte`, reduzir os 81 imports diretos via registro de editores/ferramentas e decompor `aplicar()` (~167L) em passos nomeados (validação, montagem do patch, persistência, fechamento).
  - Validar com `npm run check` e testes do estúdio de blocos.

- [x] **3.4 — Decompor avaliadores de entropia**
  - `avaliarOratoriaEDesign()` (355L, 16 ramos) em `src/lib/deck/entropia/oratoria.ts`.
  - `avaliarEntropiaSlide()` (298L) em `src/lib/deck/entropia/index.ts`.
  - Quebrar em regras/critérios pequenos com nomes que revelem intenção, mantendo pontuação idêntica. Validar com `scripts/nuwell-entropy.test.mjs`.

---

## Etapa 4 — Refatorações estruturais nos God Components & God Store

Executar em subcommits incrementais e sempre verificados.

- [x] **4.1 — Fatiar `src/lib/state/editor.svelte.ts` (2.699L, 99 métodos em 6 domínios)** `a109b31`
  - Verificação em 60e47e1 e após a extração reproduziu as mesmas duas falhas em blocos-editor-browser (medição de lista/texto e contagem de visuais de caixa). Os demais 32 casos passaram após a extração.
  - Manter `class Editor` como fachada 100% compatível com todos os chamadores atuais (não renomear métodos públicos existentes sem migrar todos os usos e testes).
  - Extrair operações coesas para módulos dedicados em `src/lib/state/editor/`:
    - histórico undo/redo (`historico.ts`)
    - operações de blocos (`blocos.ts`)
    - divisão/unificação na grade e posições livres (`grade.ts`)
    - operações de slides (`slides.ts`)
    - persistência / sincronização de sala e assistente (`persistencia.ts`)
  - Validar `npm run check` e suítes relevantes do editor.

- [x] **4.2 — Unificar base compartilhada de `PainelMarkdown.svelte` (3.702L) e `FonteAoVivoView.svelte` (2.767L)** `b889b44`
  - Juntos somam 6.469L e duplicam 151 linhas de lógica + 98 linhas de CSS (24,9% do `<style>`).
  - Extrair CSS compartilhado e o editor base com syntax overlay / busca / sincronização de scroll para um componente reutilizável, e mover popovers/autocomplete de `PainelMarkdown.svelte` para subcomponentes.
  - Validar com `npm run check`, `scripts/markdown-editor-avancado.test.mjs` e `scripts/markdown-ao-vivo.test.mjs`.

- [x] **4.3 — Reduzir acoplamento de `src/lib/components/DeckSlide.svelte` (2.978L, 46 `$props()`, 50 branches)** `60e47e1`
  - Mover os 668L de `<style>` para arquivo CSS próprio (verificando especificidade/escopo).
  - Extrair o despacho dos 25 tipos de bloco (`renderBloco`) para um componente/módulo dedicado (`DeckSlideBloco.svelte` ou mapa de renderizadores).
  - Onde seguro e sem quebrar chamadores externos, agrupar grupos coesos de props opcionais ou usar contexto interno entre `DeckSlide` e seus subcomponentes.
  - Validar `npm run check` e testes de renderização/palco/mesa (`scripts/grupos/interface-mesa.test.mjs`, `scripts/grupos/tresd.test.mjs`).

- [x] **4.4 — Enxugar orquestradores de UI restantes** `de8936c`
  - `src/lib/components/SlideStage.svelte` (2.211L, 64 funções, 12 `$effect`): extrair lógica pura de drag/resize/atalhos.
  - `src/lib/components/PresentationDialog.svelte` (2.031L, 44 funções): extrair controlador de navegação/fragmentos e controlador de sessão de atividades ao vivo.
  - `src/lib/estrutura/PainelEstrutura.svelte` (1.969L, 64 funções): extrair item de árvore e controlador de drag-and-drop.
  - `src/lib/components/Filmstrip.svelte` (1.550L, 45 funções): extrair menu contextual e lógica de seleção múltipla/reordenação.

---

## Etapa 5 — Funções monolíticas, duplicação residual, `catch {}` vazios e CSS

- [x] **5.1 — Decompor funções > 300 linhas com aninhamento profundo (Step-Down Rule + guard clauses)** `076f36a`
  - `criarMotorGrafo3D()` (632L) e `construirGrupoGrafo()` (303L) em `src/lib/blocos/grafos/motor3d.ts`
  - `trace()` (609L, aninhamento 9) em `src/lib/cenas3d/optics/trace.js`
  - `montarEditorTitulo()` (556L) em `src/lib/blocos/titulo/controlador.js`
  - `comando()` (416L, aninhamento 7) em `src/lib/math/annotations/render.ts` e `analisarEstruturaEquacao()` (342L) em `src/lib/math/annotations/structure.ts`
  - `converterMarkdown()` (396L, aninhamento 8) em `src/lib/importacao/markdown.ts` e `parsear()` (302L) em `src/lib/importacao/beamer.ts`

- [x] **5.2 — Eliminar duplicação entre importadores e estúdios de equação** `925d443`
  - Extrair utilitários comuns entre `src/lib/importacao/odp.ts` e `src/lib/importacao/pptx.ts` (64 linhas compartilhadas / 18,3%).
  - Extrair controles/layout repetidos nos estúdios de equação (`Determinante`, `Limite`, `ProdutoMatricial`, `Somatorio`, `SistemaLinear`) onde houver >= 3 ocorrências idênticas.

- [x] **5.3 — Auditar `catch {}` vazios no código de aplicação** `591579d`
  - Revisar `StudentSessionShell.svelte`, `popoverTopo.ts`, `modoArmazenamento.svelte.ts`, `picocRuntime.ts`, `painelEditor.js`, `exportacao/player/flow.js` e `exportacao/player/nucleo.js`: ou tratar/reportar com contexto, ou documentar explicitamente o motivo de ignorar quando for fallback intencional.

- [x] **5.4 — Modularizar CSS monolítico preservando ordem de cascata** `45ce82d`
  - Fatiar por domínio (via `@import` na mesma ordem exata) `src/styles/composition.css` (3.507L), `src/lib/workspace/dashboard.css` (2.716L) e `src/lib/blocos/titulo/titulo.css` (1.750L).
  - Atenção especial às regras globais de `AGENTS.md` (`button` em `base.css` e `.titulo-editor svg` em `titulo.css`).

- [x] **5.5 — Parâmetros posicionais excessivos em helpers 3D (opcional/incremental)**
  - Em `src/lib/cenas3d/catalog/` (ex.: `computacao/memoria.js`, `computacao/comunicacao.js`, `computacao/chips.js`, `mecanica.js`), converter helpers internos com 7–8 argumentos posicionais para objeto de opções onde melhorar clareza sem quebrar o catálogo (validar com `scripts/cena3d-contrato.test.mjs`).

---

## Critério de pronto por etapa
- `npm run check` verde (0 erros, 0 avisos).
- `npx eslint <arquivos tocados>` verde (0 erros).
- Testes unitários e de navegador do escopo alterados verdes (sempre sob limitador de 4 GiB).
- Diff limpo em `refactor/clean-code`, sem tocar `/home/nuwell/Documents/tests/nuwell-frontend` (`main`).
