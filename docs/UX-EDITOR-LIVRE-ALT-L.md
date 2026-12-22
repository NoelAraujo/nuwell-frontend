# Especificação de UX — Editor Livre → `Alt+L` (Caminho 1)

> **Status:** Validado em protótipo interativo ([mockups/ux-criacao-blocos/index.html](../mockups/ux-criacao-blocos/index.html))  
> **Objetivo:** Documentar **todos os detalhes de interação, comportamento visual, contrato de dados e plano de testes unitários** antes de levar a experiência para o editor oficial (`SlideStage.svelte`, `DeckSlide.svelte`, `editor.svelte.ts`, `ndjson.ts`).

---

## 1. Princípio Central (Caminho 1)

O usuário não deve escolher entre "só editor de texto rígido" ou "só PowerPoint bagunçado":

1. **Criação e edição livres sem atrito:** o usuário escreve, desenha blocos (`Shift + arraste`), move e redimensiona livremente sem lutar contra uma grade invisível fragmentada nem clicar em `+` nas bordas.
2. **Organização instantânea sob demanda (`Alt+L`):** a qualquer momento, `Alt+L` compila os blocos livres para um **layout estruturado em `Grade`** (limpo para `deck.ndjson`, PDF, projeção e IA), com preview animado ao vivo e **100% reversível** (`Esc` / `Alt+Shift+L`).
3. **WYSIWYG real:** em repouso, o slide se parece com o **slide final** — sem caixinhas artificiais, sem cabeçalhos de card e sem legendas/anotações poluindo a tela.

---

## 2. Aparência Visual e Chrome Sob Demanda

### 2.1 Superfícies em repouso (WYSIWYG)
- **`titulo`, `texto`, `lista`:** fundo transparente, borda `1px solid transparent`, sem caixa cinza nem cabeçalho fixo — o conteúdo repousa direto sobre o papel do slide.
- **Blocos com superfície editorial própria no slide final:**
  - `equacao`: fundo azul muito suave (`#f6f9fe`), borda sutil (`rgba(163, 196, 250, 0.45)`), centralizado.
  - `codigo`: fundo escuro editorial (`#1f2b31`), fonte monoespaçada clara.
  - `citacao`: barra lateral esquerda de acento (`3px solid var(--accent-700)`) e fundo suave.
  - `caixa`: fundo de destaque (`var(--warning-bg)`) com borda quente sutil.
  - `figura`: área de imagem/placeholder limpa com legenda editável.
  - `dinamico` (**Fundo dinâmico**): bloco próprio da grade com superfície animada e paletas reais do Nuwell (`aurora`, `oceano`, `entardecer`, etc., conforme `src/lib/blocos/dinamico/modelo.ts`).
  - `composto` (ou área unificada): superfície suave agrupando múltiplos sub-blocos preservados.
- **Sem ruído na tela:** não exibir legendas de atalho no header, rodapés instrucionais no slide, halos pontilhados ("Grupo magnético") nem barras de debug no palco oficial.

### 2.2 Pílula flutuante do bloco (alto contraste)
- **Visual:** padrão claro do Nuwell — fundo branco (`var(--n-0)`), borda `1px solid var(--n-300)`, texto escuro (`var(--n-900)`), sombra leve (`0 4px 14px rgb(22 43 77 / 12%)`), `border-radius: 999px`.
- **Conteúdo (da esquerda para a direita):**
  1. **Grip SVG de 6 pontos** (`11×14px`, 2 colunas × 3 linhas de círculos `r=1.15`, **nunca** caractere Unicode `⋮⋮` que espaça demais na fonte).
  2. **Seletor de tipo (`<tipo> ▾`):** `white-space: nowrap`, nunca quebra em 2 linhas mesmo em caixas estreitas; clicar abre o menu de tipos de bloco.
  3. **Divisor vertical** (`1px solid var(--n-200)`).
  4. **Ícone SVG Dividir Vertical** (`14×14px`, retângulo dividido ao meio verticalmente) — hover azul (`--accent-050` / `--accent-700`); ativo em azul sólido quando o corte guiado está ligado.
  5. **Ícone SVG Dividir Horizontal** (`14×14px`, retângulo dividido ao meio horizontalmente) — mesmo comportamento.
     - *(Se o bloco for `composto` / unificado, os dois botões de dividir dão lugar ao ícone **Separar**.)*
  6. **Ícone SVG Pin (`Fixar livre`)** (`13×13px`) — quando ativo, fundo âmbar `#fef3c7` e tinta `#b45309`.
  7. **Ícone SVG Excluir (`×`)** (`13×13px`) — hover vermelho claro `#fdecec` e tinta `var(--danger)`.
- **Regra de CSS global do Nuwell (`AGENTS.md`):** como `src/styles/base.css` aplica `button { display: inline-flex; justify-content: center; border: 1px solid var(--line); min-height: 32px; }`, todos os botões da pílula, menu `/` e barra múltipla devem resetar explicitamente `border: 0`, `min-height: 0` e alinhar itens de menu com `display: flex; justify-content: flex-start; text-align: left;`.
- **Posicionamento (nunca cobre o texto!):**
  - Padrão: `bottom: calc(100% + 6px); left: 0; width: max-content; white-space: nowrap;` (100% acima da caixa).
  - Quando o bloco está perto do topo (`y < 10%`): classe `is-near-top` posiciona **logo abaixo** da caixa (`top: calc(100% + 6px); bottom: auto;`) — jamais por cima da primeira linha de texto.
  - Quando o bloco está perto da borda direita (`x > 62%`): classe `is-near-right` ancora à direita (`left: auto; right: 0;`) para não vazar do palco.
- **Anti-fuga ao mover o mouse (obrigatório):**
  - **Ponte invisível (`::after` de `12px`)** preenchendo o vão entre a borda do bloco e a pílula (abaixo da pílula no padrão; acima da pílula quando `is-near-top`), mantendo `:hover` contínuo durante a travessia.
  - **Delay assimétrico:** entrada imediata (`transition-delay: 0ms`), saída com folga (`transition-delay: 280ms`).
  - Também permanece visível enquanto `:focus-within`, `.is-selected`, `.is-dragging` ou `.card-bar:hover`.

### 2.3 Modo Preview Limpo (`👁`)
- Botão na toolbar (ou atalho) que oculta 100% de contornos, pílulas, alças de borda/canto, launcher de blocos vazios e barras de seleção múltipla, exibindo exatamente o slide final.

---

## 3. Seleção e Criação no Palco

### 3.1 Arraste normal no vazio (sem `Shift`) — Laço de Seleção
- **Clique simples no vazio:** limpa seleção atual (`selectedId = null`, `multiSelected.clear()`), fecha dock `Alt+L` ou modo de corte ativo. **Não cria bloco acidentalmente.**
- **Arrastar no vazio (`dist >= 6px`):** desenha retângulo de seleção (`.select-marquee`, roxo suave) e seleciona em tempo real todos os blocos cujo bounding box intersecta o retângulo.
- **Ao soltar:**
  - `0` blocos atingidos → seleção vazia.
  - `1` bloco atingido → seleciona individualmente (`selectedId`).
  - `2+` blocos atingidos → mantém `multiSelected` e exibe a **Barra Flutuante de Seleção Múltipla** (Seção 7).

### 3.2 `Shift` + Arraste / Clique no vazio — Criação de Bloco
- Enquanto `Shift` estiver pressionado sobre o canvas, cursor muda para `crosshair`.
- **`Shift + arraste` (`dist >= 6px`):** desenha retângulo tracejado azul com badge `＋ Criar bloco aqui`; ao soltar, cria bloco na posição e tamanho desenhados (respeitando `minW: 18%`, `minH: 12%` e limites do palco `0..100%`) e foca o cursor digitando dentro.
- **`Shift + clique` (`dist < 6px`):** cria bloco de texto com largura padrão (`30% × 12%`) ancorado no ponto clicado e foca o cursor.
- **Regra crítica (bug já validado e corrigido):** blocos criados explicitamente (`Shift + arraste`, `Shift + clique` ou divisão) **NUNCA** são deletados automaticamente no evento `blur` quando vazios. A remoção é sempre intencional (`×` ou tecla `Delete` com bloco selecionado fora de edição de texto).

---

## 4. Entrada de Conteúdo e Blocos Ricos

Três entradas sincronizadas usando o mesmo catálogo de blocos do Nuwell (`src/lib/deck/catalogo.ts`):

1. **Launcher rápido no bloco vazio:**
   - Enquanto um bloco de texto estiver vazio (`text.trim() === ''`), exibe pílulas sutis logo abaixo do cursor: `Figura`, `Fundo dinâmico`, `Equação`, `Código`, `Lista` (e mais opções via `/`).
   - Assim que o usuário digita o primeiro caractere, o launcher desaparece imediatamente (`display: none`).
   - Cliques no launcher usam `mousedown: preventDefault()` + `pointerdown: stopPropagation()` para não disparar arrasto nem perder foco.
2. **Prefixos Markdown/LaTeX vivos (sem perder o caret):**
   - `# ` → `titulo`
   - `- ` → `lista` (inicia com bullet)
   - `> ` → `citacao`
   - `$$` → `equacao`
   - ```` ``` ```` → `codigo`
   - `! ` → `caixa`
3. **Slash Command `/` e Seletor `tipo ▾` na pílula:**
   - Digitar `/` no início de um bloco abre popover flutuante ancorado ao cursor/gatilho.
   - Navegação completa por teclado (`ArrowUp`, `ArrowDown`, `Enter`, `Escape`) e clique.
   - Clicar em `<tipo> ▾` na pílula permite converter qualquer bloco existente para outro tipo preservando o conteúdo quando compatível (ou aplicando template inicial quando vazio).

---

## 5. Manipulação Espacial Direta (Mover, Trocar e Redimensionar)

### 5.1 Arrastar blocos
- **Gatilhos:** arrastar pela pílula superior (`.card-bar`) **OU** pela borda/margem externa do bloco (nunca roubando seleção de texto dentro do `contenteditable`).
- **`Shift + clique` na pílula:** alterna inclusão/remoção do bloco em `multiSelected`.
- **Arraste individual:**
  - Move somente o bloco arrastado, mantendo todos os outros imóveis (se o dock `Alt+L` estiver aberto, fecha o dock automaticamente).
  - Exibe **guias magnéticas** (alinhamento ao centro horizontal `50%` e bordas `x`/`y` de outros blocos com limiar `~1.5%–1.8%`).
  - Atualiza dinamicamente `is-near-top` e `is-near-right` durante o movimento.
- **Arraste em grupo:** se o bloco arrastado pertence a `multiSelected` (`size >= 2`), todos os blocos do grupo se movem juntos preservando distâncias relativas (cada um limitado dentro de `0..100%`).
- **Troca de lugar (`⇄ Swap`) no modo estruturado:**
  - Quando `isStructured === true` e o bloco arrastado não é `pinned`, se o ponteiro passar sobre outro bloco não-`pinned`, o alvo destaca com borda tracejada azul e overlay `⇄ Solte para trocar de lugar`.
  - Ao soltar sobre o alvo, os dois trocam exatamente `{ x, y, w, h }` com transição suave (`260ms`). Se soltar fora de outro bloco, fica livre na nova posição.

### 5.2 Redimensionamento pelas 4 bordas + 4 cantos
- Todo bloco — **inclusive quando há apenas 1 bloco no slide** — possui 8 alças:
  - **4 bordas** (`n`, `s`, `e`, `w` — faixa clicável de `8px`, linha azul sutil de `2px` no hover, cursores `ns-resize` / `ew-resize`).
  - **4 cantos** (`nw`, `ne`, `sw`, `se` — círculos de `10px` brancos com borda azul `#356fd1`, visíveis no hover/seleção/redimensionamento).
- **Restrições e feedback:**
  - Piso mínimo: `minW = 14%`, `minH = 9%`; travado dentro do palco (`x >= 0`, `y >= 0`, `x + w <= 100`, `y + h <= 96`).
  - HUD discreto no canto inferior direito do bloco durante o gesto exibindo `W% × H%`.
  - Desliga transição `is-morphing` durante o gesto para resposta 1:1 sem atraso; fecha dock `Alt+L` se aberto.
- **Histórico (Undo/Redo):** cada arrasto ou redimensionamento completo (`pointerdown` → `pointerup`) deve gravar **exatamente 1 entrada** no histórico do `editor.svelte.ts` (nunca 1 por pixel movido).

---

## 6. Divisão Guiada pela Pílula (Sem Botões na Toolbar)

- **Não existem botões de corte na toolbar superior.** A divisão vive exclusivamente na pílula contextual do bloco (`Dividir vertical` / `Dividir horizontal`).
- **Preview rápido no hover:** passar o mouse no ícone de dividir mostra linha tracejada `✂ 50/50` sobre o bloco.
- **Modo de corte guiado ao clicar:**
  - Clicar no ícone de dividir vertical ou horizontal ativa `cutTarget = { id, axis }` **apenas naquele bloco** (ícone fica azul ativo; cursor do bloco vira `crosshair`).
  - A linha tracejada acompanha o ponteiro em tempo real exibindo a proporção (`✂ 38/62`, `✂ 50/50`, etc.), limitada entre `22%` e `78%`.
  - **Clique no bloco:** divide exatamente na proporção apontada (com gap visual `2%` horizontal / `2.5%` vertical) e sai do modo de corte.
  - **Validação de tamanho mínimo:** recusa dividir se largura `< 24%` (vertical) ou altura `< 16%` (horizontal), exibindo aviso discreto.
  - **Split inteligente de conteúdo:** se o texto tiver `2+` linhas, distribui `ceil(n/2)` linhas para a primeira metade e o restante para a segunda; se tiver `1` linha, a segunda metade nasce vazia já focada para digitar.
  - **Cancelamento:** `Esc`, clicar fora do bloco ou clicar novamente no mesmo ícone.
  - **Isolamento de eventos:** `pointerdown` no modo de corte chama `stopImmediatePropagation()` e bloqueia `startDrag` / `attachResize` para nunca arrastar o bloco ao cortar.

---

## 7. Seleção Múltipla e Unificação Inteligente

### 7.1 Barra flutuante de seleção múltipla (`.multi-bar`)
- Aparece automaticamente quando `multiSelected.size >= 2` (e fora de Preview Limpo).
- Posicionada centralizada acima do bounding box combinado dos blocos selecionados (`left` limitado em `18%..82%`, `top >= 8%`).
- Ações:
  1. Badge `N selecionados`.
  2. **`⊕ Unificar`** (botão primário, atalho `Ctrl/Cmd + G`).
  3. **`✨ Alinhar`** (dispara Auto-Grid Parcial via `Alt+L` só nos selecionados).
  4. **`× Excluir`** (remove todos os selecionados em 1 passo de histórico).

### 7.2 Regras de Unificação (`mergeSelectedBoxes`)
- Ordena os selecionados na ordem natural de leitura (`y` ascendente, desempate por `x`).
- Calcula bounding box combinado (`minX`, `minY`, `maxR - minX`, `maxB - minY`); preserva `pinned` se algum item estava fixado.
- **Caso A — Todos os selecionados são textuais (`titulo`, `texto`, `lista`, `citacao`, `caixa`):**
  - Funde em **1 bloco editável único**.
  - Se todos têm o mesmo tipo, mantém esse tipo; se há `lista` misturada com `texto`, converte linhas soltas em bullets `•` dentro de uma única `lista`; caso contrário, vira `texto`.
- **Caso B — Tipos heterogêneos (ex.: `texto` + `equacao`, `figura` + `texto`, `codigo` + `texto`):**
  - Cria um **bloco composto** (mapeando para `unificacoes` da `Grade` no editor oficial), preservando cada parte com seu tipo e edição intactos.
  - Na pílula do bloco composto, exibe botão **Separar** (`unmergeBox`), que restaura as partes empilhadas dentro do retângulo atual.

---

## 8. Dock Flutuante `Alt+L`, Morphing e Conexão com o Termômetro

### 8.1 Fluxo de interação (Zero Medo)
1. Usuário aperta **`Alt+L`** (ou clica em `Organizar (Alt+L)`):
   - Salva `freeSnapshot` com as coordenadas livres originais (se ainda não houver snapshot).
   - Se `multiSelected.size >= 2`: executa **Auto-Grid Parcial** alinhando apenas os selecionados.
   - Senão: abre o **Dock Flutuante** na base do palco já aplicando preview do 1º layout.
2. **Navegação e preview ao vivo:**
   - Passar o mouse sobre qualquer miniatura ou usar **`←` / `→`** faz **morphing CSS suave** (`260ms cubic-bezier(0.22, 1, 0.36, 1)`) movendo os blocos para o novo layout sem perder foco nem conteúdo.
   - Blocos marcados com **`Pin` (`📌`)** não são movidos pelo `Alt+L`.
3. **Confirmação e reversão:**
   - **`Enter`** ou clique na miniatura confirma o layout e fecha o dock.
   - **`Esc`** (com dock aberto) ou **`Alt+Shift+L`** (ou botão `↩ Voltar ao livre` depois de confirmado) restaura exatamente as coordenadas do `freeSnapshot` **preservando qualquer edição de texto/tipo feita depois do `Alt+L`**.

### 8.2 Top 4 (Termômetro do Slide) + Expansor `▴ +N`
- **Visual do dock:** todos os botões com **mesma altura (`54px`)**, `white-space: nowrap` e `✓ Enter` / `Esc` empilhados à direita.
- **Integração planejada com `EntropyBadge` (`src/lib/deck/entropia/index.ts`):**
  - Ao abrir `Alt+L`, avaliar os layouts candidatos (`LAYOUTS` / `gradeDoLayout` + `inferirGradeDoRascunho`) com `avaliarEntropiaSlide()`.
  - Ordenar pelos **Top 4 layouts** que mantêm o termômetro sob controle (menor entropia / nível verde), sinalizados com o ponto verde discreto no canto superior direito da miniatura.
  - **Acesso rápido aos demais layouts:** botão **`▴ +N`** no próprio dock (ou tecla **`Tab`** com o dock aberto) expande o painel superior em grade de 4 colunas mostrando os layouts adicionais (*Invertido 4:6*, *3 Colunas*, *Destaque*, *Lateral 3:7*, etc.), todos com o mesmo morphing ao vivo no hover e navegáveis por `← / →`.

### 8.3 Inferência Espacial ("Rascunho")
- O layout `infer` lê a geometria livre desenhada pelo usuário:
  - Bloco `titulo` (ou bloco largo no topo `y < 14% && w > 45%`) vira faixa superior de largura total.
  - Blocos próximos verticalmente (sobreposição horizontal `>= 35%` e gap vertical `<= 11%`) são agrupados **silenciosamente** (sem desenhar halo na tela!) para ficarem empilhados na mesma coluna.
  - Clusters com centro `< 48%` vão para a coluna esquerda; `>= 48%` para a direita, preservando a proporção aproximada desenhada (limitada em `36%..64%`).

---

## 9. Arquitetura de Integração no Site Oficial (`nuwell-frontend`)

| Camada | Arquivos afetados | Responsabilidade |
| :--- | :--- | :--- |
| **Motor puro (sem DOM/Svelte)** | `src/lib/deck/layoutLivre.ts` *(novo)* | Funções puras: inferência espacial, presets de layout, `splitBlocoLivre`, `mergeBlocos`, `unmergeBloco`, `intersecaoLaco`, `clampResize`, `compilarParaGrade` |
| **Ranqueamento Termômetro** | `src/lib/deck/entropia/ranquearLayouts.ts` *(novo)* | Chama `avaliarEntropiaSlide` nos layouts candidatos e devolve `{ top4, extras }` ordenados por saúde do termômetro |
| **Modelo & NDJSON** | `src/lib/types.ts`, `src/lib/deck/ndjson.ts`, `src/lib/deck/esquema.ts`, `vite/templates/nuwell.py` | Suporte opcional a posições livres (`pos: [x, y, w, h]` em `%` para blocos em rascunho ou fixados com `📌`), mantendo `Grade` (`g`) como saída canônica ao organizar com `Alt+L` |
| **Estado & Histórico** | `src/lib/state/editor.svelte.ts` | Operações transacionais (1 passo de Undo por gesto), snapshot reversível do `Alt+L`, seleção múltipla (`multiSelected`) |
| **UI do Palco** | `src/lib/components/SlideStage.svelte`, `DeckSlide.svelte`, `BlockQuickPill.svelte` *(novo)*, `LayoutAltLDock.svelte` *(novo)*, `MultiSelectBar.svelte` *(novo)* | Renderização WYSIWYG limpa, pílula com ponte `::after` + delay `280ms`, 8 alças de resize, laço de seleção, `Shift+arraste`, corte guiado pela pílula, dock `Alt+L` |

> **Atenção obrigatória de paridade:** qualquer campo novo aceito no `deck.ndjson` (ex.: `pos` em blocos livres/flutuantes) precisa entrar em `src/lib/deck/ndjson.ts`, `src/lib/deck/esquema.ts` e `vite/templates/nuwell.py` (conferido por `scripts/nuwell-offline.test.mjs`).

---

## 10. Plano de Testes Unitários (e Smoke Tests Leves)

> **Regra obrigatória (`AGENTS.md`):** todo arquivo `scripts/*.test.mjs` deve iniciar com `import './exigir-limite-memoria.mjs';` e ser executado sempre via `npm test -- scripts/<arquivo>.test.mjs` (cgroup de 4 GiB).

### 10.1 `scripts/layout-livre-inferencia.test.mjs` (puro, Node)
1. **Topo como título:** bloco `titulo` (ou bloco largo em `y < 14%`) recebe largura total no topo e empurra o corpo para baixo.
2. **Separação esquerda/direita:** blocos desenhados à esquerda (`avgX < 48`) e à direita (`avgX >= 48`) viram 2 colunas respeitando a proporção aproximada (clamp `36%..64%`).
3. **Agrupamento silencioso vertical:** 2 blocos empilhados próximos na esquerda permanecem na mesma coluna em `infer` e `split64`.
4. **Respeito ao `Pin` (`📌`):** blocos com `pinned: true` mantêm exatamente `{ x, y, w, h }` inalterados em todos os 8 presets (`infer`, `split64`, `bento`, `coluna`, `split46`, `cols3`, `heroTop`, `sidebar`).
5. **Auto-Grid Parcial:** passar `onlyIds` com 2+ IDs alinha apenas esses blocos dentro do bounding box deles e não altera os demais.
6. **Reversão preservando edições (`revertToFree`):** após `Alt+L`, editar texto/tipo de um bloco e reverter restaura as coordenadas originais do `freeSnapshot` **sem perder o texto nem o tipo editados**.
7. **Casos de borda:** slide vazio (`0` blocos), apenas `1` bloco, todos os blocos `pinned: true`.

### 10.2 `scripts/layout-livre-operacoes.test.mjs` (puro, Node)
1. **Laço de seleção (`hitTestMarquee`):**
   - Retorna apenas blocos que intersectam o retângulo de seleção.
   - Retângulo fora de todos os blocos retorna lista vazia.
   - Interseção parcial na borda inclui o bloco.
2. **Redimensionamento 8 alças (`applyResize`):**
   - Cada direção (`n`, `s`, `e`, `w`, `nw`, `ne`, `sw`, `se`) respeita `minW = 14`, `minH = 9` e nunca ultrapassa `0..100%` (`x + w <= 100`, `y + h <= 96`).
   - Puxar borda `w` ou `n` além do mínimo não inverte o bloco nem desloca a borda oposta.
3. **Divisão guiada (`splitBox`):**
   - Corte vertical em `ratio = 0.35` gera dois blocos somando `orig.w - gap`, na proporção `35/65`.
   - Corte horizontal em `ratio = 0.5` gera topo e base com `orig.h - gap`.
   - Clamp de `ratio` fora de `[0.22, 0.78]` é normalizado.
   - Bloco estreito (`w < 24`) recusa corte vertical; bloco baixo (`h < 16`) recusa corte horizontal.
   - **Split inteligente de conteúdo:** bloco com 3 linhas divide `2 + 1`; bloco com 1 linha mantém o texto no 1º e cria o 2º vazio.
4. **Unificação (`mergeBoxes`) e Separação (`unmergeBox`):**
   - `texto` + `texto` ordenados por `(y, x)` viram 1 `texto` concatenado no bounding box combinado.
   - `texto` + `lista` vira `lista` com linhas convertidas em bullets.
   - `texto` + `equacao` (ou `figura` + `texto`) vira `composto` preservando `parts` intactas.
   - `unmergeBox` restaura exatamente os blocos originais com tipos e conteúdos preservados.
   - Bloco `composto` + outro bloco achata `parts` sem aninhar `composto` dentro de `composto`.
5. **Troca de lugar (`swapBoxes`):** troca `{ x, y, w, h }` entre A e B mantendo `id`, `type`, `text` e demais blocos intactos.
6. **Prefixos vivos (`detectarPrefixoBloco`):** `# `, `- `, `> `, `$$`, ```` ``` ````, `! ` convertem tipo e removem apenas o prefixo sem corromper o restante do texto.

### 10.3 `scripts/layout-livre-termometro.test.mjs` (integração pura com Entropia)
1. **Ranqueamento Top 4:** dado um slide com blocos variados, `ranquearLayoutsPorEntropia` retorna exatamente 4 itens em `top4` e o restante em `extras`, ordenados do menor para o maior score de entropia.
2. **Estabilidade:** slide com 1 bloco grande ou 4 blocos nunca lança erro e sempre mantém `Rascunho` / `Coluna` acessíveis.
3. **Compilação para `Grade` válida:** o layout confirmado por `Alt+L` produz uma `Grade` que passa em `validarGrade()` (`src/lib/deck/grade.ts`) sem erros.

### 10.4 `scripts/layout-livre-ndjson.test.mjs` (contrato & paridade)
1. **Round-trip NDJSON:** salvar e reabrir slide com blocos em `Grade` + blocos `flutuantes` (`pos: [x, y, w, h]`) preserva 100% dos campos sem perda.
2. **Validação estrita:** `pos` inválido (negativo, `> 100`, menos de 4 números, `NaN`) é rejeitado tanto em `ndjson.ts` quanto em `esquema.ts` e `vite/templates/nuwell.py`.
3. **Slide limpo sem flutuantes:** após `Alt+L` sem blocos `pinned`, o NDJSON sai 100% idêntico ao formato atual (zero campo `pos` sobrando).

### 10.5 Smoke Test de Navegador (Playwright — opcional na entrega final)
1. Criar bloco com `Shift + arraste`, clicar fora e confirmar que o bloco **não** desaparece no `blur`.
2. Passar o mouse do bloco até a pílula superior e confirmar que a pílula permanece visível e clicável (ponte `::after` + delay `280ms`) e não sobrepõe o retângulo do texto.
3. Clicar em dividir vertical na pílula, clicar em `35%` da largura e verificar 2 blocos criados.
4. Selecionar 2 blocos com laço, clicar em `⊕ Unificar` na barra flutuante e verificar 1 bloco resultante.
5. Pressionar `Alt+L`, expandir `+4` com `Tab`, confirmar com `Enter` e desfazer com `Alt+Shift+L`.
