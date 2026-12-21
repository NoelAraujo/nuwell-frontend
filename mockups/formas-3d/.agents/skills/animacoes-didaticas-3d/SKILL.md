---
name: animacoes-didaticas-3d
description: >-
  Guia de criação e refinamento de cenas e animações didáticas no estúdio 3D
  (mockups/formas-3d). Use ao criar, revisar ou melhorar cenas prontas, etapas,
  zoom/enquadramento, destaques visuais e anotações explicativas para apresentação em aula.
---

# Animações e cenas didáticas no Estúdio 3D

Esta skill define o padrão visual, narrativo e técnico para criar cenas 3D legíveis para sala de aula e projetor em `mockups/formas-3d`. Use `cenaMachZehnder` em `src/lib/cenas3d/catalog/optica/avancada.js` como implementação de referência.

## 1. Regra de ouro: mostre, não diga apenas

- **Uma única ideia por etapa.** Não misture visão geral, alteração de parâmetro e efeito em dois detectores na mesma etapa.
- **Sequência Antes → Ação → Depois com a mesma câmera:**
  1. **Visão geral** (`zoom: 100–115`): apresenta a montagem e o caminho principal.
  2. **Antes (close-up no detector 1, e se houver, no detector 2)**: fixa uma câmera dedicada (`camAnteparo`, `camMedidor`) mostrando o estado inicial com clareza.
  3. **Ação (close-up na peça ajustada)**: foca exclusivamente na peça cujo parâmetro muda (ex.: micrômetro, polarizador, prisma, lente).
  4. **Depois (mesma câmera de Antes em cada detector)**: voltar exatamente à mesma `camAnteparo` / `camMedidor` torna a diferença imediata ao alternar etapas.
- **Nunca pule para um estado visualmente idêntico.** Em interferência, não salte de `0` direto para `λ` (as franjas parecem iguais); mostre `0` → `λ/2` (inversão claro ↔ escuro).
- **Todo clique muda algo visível.** Entre etapas vizinhas muda um parâmetro, o foco (esmaecendo alguma peça), o giro (8° ou mais) ou o zoom (1,3 vez ou mais). Se a visão geral e o "Antes" são a mesma imagem, junte os dois. `scripts/cena3d-contrato.test.mjs` confere.

## 2. Câmera, zoom e orientação espacial

- **Mesa fixa (`lockHorizon`)**: cenas com `opt-mesa` ativam automaticamente o modo turntable (eixo Z vertical, `roll = 0`, `tilt` entre `5°` e `88°`), mantendo a noção espacial estável ao girar a cena.
- **Zoom generoso + `pan` por etapa**: `stepValues` em `src/lib/cenas3d/catalog/data.js` aceita `{ turn, tilt, zoom, pan: [px, py] }` (zoom até `280`).
- **Sentido do `pan`**: `py` positivo desce a cena (contra o cartão) e negativo sobe. Centralize o assunto entre o cabeçalho e o cartão.
  - Use `zoom: 200–250` nos close-ups, ajustando `pan` para centralizar a peça longe do cabeçalho (topo) e do cartão explicativo (base).
  - Para anteparos e telas, posicione a câmera **de frente para a face ativa** (não de raspão) e use `ampliacao` alta + `grade: true` para tornar deslocamentos óbvios.
- **Tempo de transição**: o usuário ajusta a duração pelo seletor **Transição** (`#stepDuration`) na barra de etapas. Evite depender de uma duração fixa única.

## 3. Destaque visual limpo

- **Foco por opacidade (`focus`)**: passe `focus: [obj1, ...]` no objeto de metadados de `step(...)`. O motor (`engine.setFocus`) esmaece automaticamente os demais itens para `16%` de opacidade (preservando `opt-mesa` e `opt-destaque`); as cores dos itens em foco não mudam, porque informam.
- **Círculo no chão (`opt-destaque`)**: quando precisar reforçar a posição de uma peça na mesa, use `opt-destaque` com `ativo: true` apenas nas etapas desejadas — ele desenha somente um círculo fino e discreto no plano da mesa, sem auras verticais nem marcadores excessivos.
- **Sentido dos feixes**: o sistema óptico (`src/lib/cenas3d/optics/system.js`) já desenha pontas de seta discretas ao longo de segmentos ≥ 45 mm.

## 4. Legibilidade para aula e projetor

- **Cartão explicativo da etapa (`#stepNote`)**: passe `{ badge, phase, focus, note }` no 4º argumento de `step(nome, vista, mudancas, meta)`:
  - `note`: texto curto (1–2 linhas) que o aluno lê em 3 segundos.
  - `badge`: equação ou variação medida (ex.: `Δd = 224 nm → ΔOPL = λ/2`, `0,03 mW → 4,87 mW`).
  - `phase` (opcional, interferência): `'in'` ou `'out'` para exibir o mini-diagrama de duas ondas.
  - Mantenha o cartão limpo (borda uniforme sem barra lateral colorida; tipografia grande em `styles/scene.css`, ampliada automaticamente no modo **Apresentar** `#presentBtn`).
- **Pins por etapa (`pin(texto, obj, ponto, [dx, dy], cor, [etapas])`)**:
  - Use no máximo 1–3 pins curtos por etapa, filtrados pelo array `steps` para não poluir as outras etapas.
  - Posicione `[dx, dy]` **ao lado** da peça para nunca cobrir a face ativa do anteparo, o visor de um medidor ou o topo da janela.
  - Em `src/objects/annotations.js`, pins cuja âncora 3D sai do enquadramento desaparecem automaticamente (nunca comprimir na borda).

## 5. Verificação obrigatória antes de concluir

1. **Conferir números reais na CLI (nunca inventar valores nos textos):**
   ```sh
   node mockups/formas-3d/formas3d.mjs nova /tmp/teste-cena --cena <id-da-cena>
   node mockups/formas-3d/formas3d.mjs feixe /tmp/teste-cena --etapa N
   ```
   Os valores escritos em `badge`, `note` e `pin` devem bater exatamente com as leituras calculadas (atenção a sinais de fase e potência coerente em `opt-medidor`).
2. **Atenção a caches de textura em mudanças sutis:** detectores que desenham canvas em `k.onLight` devem incluir `Math.round(((h.opl || 0) - o0) * 1e9)` na assinatura de cache (precisão de picômetro relativa, evitando congelamento de textura em deslocamentos nanométricos).
3. **Rodar testes pelo limitador de memória:**
   ```sh
   ./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-cenas-optica.mjs
   ./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-catalogo.mjs optica --so <id-da-cena> --fotos /tmp/fotos-cena
   ```
4. **Inspecionar visualmente as capturas PNG** (comparando _Antes_ e _Depois_ lado a lado) para confirmar que:
   - a mudança física é claramente visível no anteparo/visor;
   - nenhum pin cobre a tela do detector ou o cabeçalho;
   - o texto descreve fielmente o que está desenhado na imagem.
