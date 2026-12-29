# Plano: editor do mockup Formas 3D como editor do bloco `cena3d`

## Decisões
1. **Fonte única.** O site não copia o mockup: um plugin Vite (`vite/formas3d.ts`) serve a própria pasta
   `mockups/formas-3d` em `/formas3d/` (dev) e a emite no build; o `editor.js` é empacotado na hora do mesmo `src/`.
2. **iframe** de tela inteira dentro de um `<dialog>` modal. CSS, ids e atalhos ficam isolados; a janela é a do mockup.
   Mensagens `postMessage` da mesma origem (`mockups/formas-3d/src/core/embed.js`).
3. **Sem mudança de esquema.** "Concluir" converte a cena do mockup para `montagem` (formato que slide, apresentação,
   exportação, codec e `nuwell.py` já entendem). Abrir faz o caminho inverso. Sem edição, nada é gravado.
4. **Sem perda silenciosa.** O que o slide ainda não desenha (várias camadas, gráficos, trajetórias, GLB, sólidos
   básicos...) é listado; só um segundo "Concluir" grava sem esses itens.
5. Gravar passa por `sessaoEstudio.aplicar()` (operações canônicas: desfazer e autosave do site).

## Segunda etapa (aprovada)
O que o motor não desenha (camadas, fundos, desenhos, gráficos, trajetórias, GLB, sólidos, efeitos, diagrama) vai
inteiro em `d.estudio`, e o slide, a apresentação e o HTML exportado o mostram com o próprio mockup (`?palco`), em um
iframe. `montagem` continua junto, para miniaturas, PDF e nomes das etapas. O editor guarda rascunho automático.

## Passos
1. `vite/formas3d.ts` + registro em `vite.config.ts`.
2. `embed.js` no mockup; em modo embutido não usa o `localStorage` do mockup.
3. `blocos/cena3d/estudio.ts` (conversão) e `montagemDoMotor` em `cenas3d/montagem.ts`.
4. `block-studio/cena3d/Formas3dJanela.svelte`, aberta ao configurar um bloco `cena3d`; "Opções do slide" volta ao
   estúdio, que só tem as opções de slide (`Cena3dOpcoes.svelte`: título, etapas na apresentação, notas, giro). O
   editor 3D antigo do site foi removido; não há segundo caminho de edição.
5. Testes de conversão e do fluxo completo no navegador.
