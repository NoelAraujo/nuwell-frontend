---
name: animacoes-didaticas-3d
description: >-
  Guia de criação e refinamento de cenas e animações didáticas no estúdio 3D
  (mockups/formas-3d). Use ao criar, revisar ou melhorar cenas prontas, etapas,
  zoom/enquadramento, destaques visuais e anotações explicativas para apresentação em aula.
  Vale para óptica, eletrônica e as demais disciplinas, inclusive revisões em lote por vários agentes.
---

# Animações e cenas didáticas no Estúdio 3D

Esta skill define o padrão visual, narrativo e técnico para criar cenas 3D legíveis para sala de aula e projetor em `mockups/formas-3d`. Use `cenaMachZehnder` em `src/lib/cenas3d/catalog/optica/avancada.js` como implementação de referência.

## 0. O que a cena do interferômetro ensina (vale para qualquer disciplina)

Leia `cenaMachZehnder` inteira antes de criar ou revisar. O roteiro dela:

| Etapa | Papel | Câmera | Foco | Cartão |
| --- | --- | --- | --- | --- |
| 1. A montagem | orientar | geral | tudo | o caminho em uma frase |
| 2. Antes: saída 1 | fixar o estado inicial | `camAnteparo` | o anteparo | o que olhar e onde |
| 3. Antes: saída 2 | idem | `camMedidor` | o medidor | valor inicial |
| 4. A ação | uma única mudança | close na peça | a peça | grandeza e consequência |
| 5. Depois: saída 1 | comparar | `camAnteparo` | o anteparo | o que mudou |
| 6. Depois: saída 2 | fechar | `camMedidor` | o medidor | `0,03 mW → 4,87 mW` |

Princípios que daí saem:

1. **Todo efeito tem um instrumento que o mostra** (anteparo, visor, osciloscópio, LED). Se a grandeza não aparece na cena, acrescente o instrumento.
2. **O texto diz onde olhar** ("a linha no centro da grade"), não só o que aconteceu.
3. **Contraste máximo:** escolha valores que invertam o resultado (claro ↔ escuro, apagado ↔ aceso), não 10% a mais.
4. **Só uma coisa muda entre o Antes e o Depois.** A câmera e o resto ficam iguais.
5. **Rótulos poucos e por etapa** (1 a 3 `pin`).
6. **Sem prever o que o aluno não vê:** nada de afirmar um efeito que o desenho não mostra.

## Eletrônica

- Cenas em `src/lib/cenas3d/catalog/eletronica/cenas.js`; motor e geometria da protoboard em `src/lib/cenas3d/circuits/CONTRATO.md`.
- O aluno monta em **protoboard**: prefira cenas nela, com jumpers curtos e planos, vermelho no +, preto no terra, uma cor por sinal, sem fio passando sobre componente ou sobre o furo que a etapa explica.
- Siga o caminho da corrente da esquerda (alimentação) para a direita (saída).
- O efeito precisa ser visível em tempo de aula: piscar entre 0,5 e 2 Hz, carga de capacitor de 1 a 5 s; sinais rápidos, no osciloscópio com a base de tempo que mostre 2 a 4 períodos.
- Visor, tela e cor de resistor precisam ser legíveis no close-up; o cartão e a barra da simulação não podem cobrir o circuito.
- Confira os números: `node mockups/formas-3d/formas3d.mjs circuito <pasta> --etapa N --tempo S`.

## Revisão em lote (vários agentes)

- Cada agente recebe uma lista **fechada** de ids de cena e não edita as cenas dos outros. Cenas do mesmo arquivo são editadas só com trocas pontuais, relendo o trecho antes.
- Não altere motor, peças nem estilos; defeito fora das cenas vai para o relato.
- Antes de mudar, fotografe todas as etapas; aplique a lista da seção 0; fotografe de novo e compare.
- Testes e navegador só pelo limitador (`AGENTS.md`); saída 75 significa ocupado: espere.
- Não faça commit. Relate por cena: problema visto, o que mudou, como foi conferido e o que continua ruim.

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
- **Zoom generoso + `pan` por etapa**: `stepValues` em `src/lib/cenas3d/catalog/data.js` aceita `{ turn, tilt, zoom, pan: [x, y] }` (zoom até `280`; `pan` em fração da tela, ex.: `[-0.12, 0.14]`, nunca em pixels).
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
