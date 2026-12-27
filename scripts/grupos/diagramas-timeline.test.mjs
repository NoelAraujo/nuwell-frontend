// Grupo da linha do tempo: apresentação entre slides ligados, extras e repartir em slides.
// TEST_CONCURRENCY=1 npm test -- scripts/grupos/diagramas-timeline.test.mjs
import { criarGrupoIsolado, cenariosDe } from './diagramas-base.mjs';
import { assert } from './grupo.mjs';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

const eventosIniciais = [
  { quando: '1957', titulo: 'Sputnik 1', texto: 'Primeiro satélite.' },
  { quando: '1961', titulo: 'Vostok 1', texto: 'Primeiro voo humano.' },
  { quando: '1969', titulo: 'Apollo 11', texto: 'Pouso na Lua.' },
  { quando: '1971', titulo: 'Salyut 1', texto: 'Primeira estação.' },
  { quando: '2001', titulo: 'ISS', texto: 'Estação internacional.' },
];

const variosSlides = cenariosDe(
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Timeline vários slides apresentação' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'PARTE 1' },
      g: { base: 'grid-four', colunas: [1], linhas: [1], areas: [['t1']] },
    },
    {
      i: 't1',
      T: 'timeline',
      d: {
        linha: 'historia',
        orientacao: 'horizontal',
        destaque: 1,
        eventos: [
          { quando: '1957', titulo: 'E1' },
          { quando: '1961', titulo: 'E2' },
        ],
      },
    },
    {
      i: 's0000002',
      T: 'slide',
      d: { categoria: 'PARTE 2' },
      g: { base: 'grid-four', colunas: [1], linhas: [1], areas: [['t2']] },
    },
    {
      i: 't2',
      T: 'timeline',
      d: {
        linha: 'historia',
        orientacao: 'horizontal',
        destaque: 0,
        eventos: [
          { quando: '1969', titulo: 'E3' },
          { quando: '1971', titulo: 'E4' },
        ],
      },
    },
    {
      i: 's0000003',
      T: 'slide',
      d: { categoria: 'FIM' },
      g: { base: 'grid-four', colunas: [1], linhas: [1], areas: [['fim']] },
    },
    { i: 'fim', T: 'titulo', d: { titulo: 'Fim' } },
  ],
  ['parte1', 'parte2', 'fimDaLinha'],
);
const deExtras = cenariosDe(
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Timeline extras' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'A' },
      g: { base: 'grid-four', colunas: [1], linhas: [1], areas: [['tempo']] },
    },
    {
      i: 'tempo',
      T: 'timeline',
      d: {
        eventos: [
          { quando: '1957', titulo: 'Sputnik 1' },
          { quando: '1969', titulo: 'Apollo 11' },
        ],
      },
    },
    {
      i: 's0000002',
      T: 'slide',
      d: { categoria: 'B' },
      g: { base: 'grid-four', colunas: [1], linhas: [1], areas: [['fim']] },
    },
    { i: 'fim', T: 'titulo', d: { titulo: 'Fim' } },
  ],
  ['extras', 'fimExtras'],
);
const deRepartir = cenariosDe(
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Timeline repartir temporário' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'HISTÓRIA', rodape: 'Rodapé teste' },
      g: { base: 'grid-four', colunas: [1], linhas: [1], areas: [['linha']] },
    },
    { i: 'linha', T: 'timeline', d: { eventos: eventosIniciais } },
  ],
  ['repartir'],
);
delete deExtras.fimExtras; // o mesmo slide "Fim" de fimDaLinha serve aos extras
const grupo = criarGrupoIsolado('diagramas-timeline', { ...variosSlides, ...deExtras, ...deRepartir });
const PARTES = ['parte1', 'parte2', 'fimDaLinha'];

grupo.caso(
  'timeline entre slides: deslizar H/V, corte, clique em marco, ida e volta e toque',
  async ({ montar, erros }) => {
    const { page } = await montar(PARTES, {
      titulo: 'Timeline vários slides apresentação',
      viewport: { width: 1280, height: 800 },
      toque: true,
      tempo: 8000,
    });
    const errors = erros;
    await page.locator('#main-preview .timeline').waitFor();

    // Verifica opção "Deslizar" / "Corte" no estúdio e propagação por toda a linha
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(1, 't1');
    });
    const dialog = page.locator('dialog.block-studio-reference[open]');
    await dialog.waitFor();
    await dialog.locator('.studio-picker-trigger').click();
    await dialog.locator('[data-module-tool="timelinePresentation"]').click();
    await dialog.locator('#timeline-transicao').selectOption('corte');
    await dialog.locator('#timeline-transicao').selectOption('deslizar');
    await dialog.locator('.studio-picker-trigger').click();
    await dialog.locator('[data-options-open="timelineLayout"]').click();
    await dialog.getByRole('button', { name: 'Vertical', exact: true }).click();
    await dialog.getByRole('button', { name: 'Aplicar e fechar', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });

    const orientacoes = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return [editor.slides[0].blocks[0].data.orientacao, editor.slides[1].blocks[0].data.orientacao];
    });
    assert.deepEqual(orientacoes, ['vertical', 'vertical']);
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.desfazer();
    });

    // Inicia apresentação no slide 1
    await page.evaluate(async () => {
      const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
      presentationMotion.setTransition('fade');
    });
    await page.locator('#present-trigger').click();
    const player = page.locator('#presentation-dialog[open]');
    const live = player.locator('.present-flow-live');
    const aguardarTransicao = () =>
      page.waitForFunction(
        () => !document.querySelector('#presentation-dialog .present-flow-leaving')?.children.length,
      );
    await live.locator('.timeline .evento.atual[aria-label^="1957"]').waitFor();

    // Avança no slide 1 (1957 -> 1961)
    await page.keyboard.press('ArrowRight');
    await live.locator('.timeline .evento.atual[aria-label^="1961"]').waitFor();

    // Próximo ArrowRight vai para o slide 2 (1969) com transição contínua
    await page.keyboard.press('ArrowRight');
    await live.locator('.timeline .evento.atual[aria-label^="1969"]').waitFor();
    await aguardarTransicao();

    // Clique num marco seleciona apenas o evento sem trocar de slide
    await live.locator('[data-timeline-evento="1"]').click();
    await live.locator('.timeline .evento.atual[aria-label^="1971"]').waitFor();
    assert.equal(await player.locator('.present-slide-counter').textContent(), '2 / 3');

    // Voltar para o slide 1 (foco no player) restaura o último evento do slide 1 (1961), e não o destaque inicial
    await player.focus();
    await page.keyboard.press('ArrowLeft');
    await live.locator('.timeline .evento.atual[aria-label^="1961"]').waitFor();
    await aguardarTransicao();
    await page.keyboard.press('ArrowLeft');
    await live.locator('.timeline .evento.atual[aria-label^="1957"]').waitFor();

    // Voltar a avançar para o slide 2 (já visitado) continua no primeiro evento do slide 2 (1969)
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await live.locator('.timeline .evento.atual[aria-label^="1969"]').waitFor();
    await aguardarTransicao();

    // Avança para o slide 3 (fora da linha)
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await live.getByText('Fim', { exact: true }).waitFor();
    await aguardarTransicao();

    // Gesto de toque (swipe para direita) volta ao slide 2
    await page.evaluate(() => {
      const vp = document.querySelector('#presentation-dialog .present-transition-viewport');
      const touchStart = new Touch({ identifier: 1, target: vp, clientX: 200, clientY: 300 });
      const touchEnd = new Touch({ identifier: 1, target: vp, clientX: 500, clientY: 300 });
      vp.dispatchEvent(
        new TouchEvent('touchstart', { touches: [touchStart], changedTouches: [touchStart], bubbles: true }),
      );
      vp.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [touchEnd], bubbles: true }));
    });
    await live.locator('.timeline .evento.atual[aria-label^="1969"]').waitFor();
    assert.equal(await player.locator('.present-slide-counter').textContent(), '2 / 3');
    await aguardarTransicao();

    // Fecha apresentação e verifica transição pura (vertical + corte + reduced-motion)
    await player.evaluate((el) => el.close());
    await player.waitFor({ state: 'hidden' });

    const modos = await page.evaluate(async () => {
      const { transicaoEntreSlidesTimeline } = await import('/src/lib/blocos/timeline/ligacao.ts');
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const h = transicaoEntreSlidesTimeline(editor.slides, 1, 2);
      const fora = transicaoEntreSlidesTimeline(editor.slides, 2, 3);
      editor.slides[0].blocks[0].data.orientacao = 'vertical';
      const v = transicaoEntreSlidesTimeline(editor.slides, 1, 2);
      editor.slides[0].blocks[0].data.transicao = 'corte';
      const c = transicaoEntreSlidesTimeline(editor.slides, 1, 2);
      return { h, fora, v, c };
    });
    assert.deepEqual(modos.h, { mesmaLinha: true, preset: 'slide-x' });
    assert.equal(modos.fora, null);
    assert.deepEqual(modos.v, { mesmaLinha: true, preset: 'slide-y' });
    assert.deepEqual(modos.c, { mesmaLinha: true, preset: 'none' });
    assert.deepEqual(errors, []);
  },
);

grupo.caso('timeline entre slides com movimento reduzido vira corte imediato', async ({ montar, erros }) => {
  const { page } = await montar(PARTES, {
    titulo: 'Timeline vários slides apresentação',
    viewport: { width: 1280, height: 800 },
    movimento: 'reduce',
    tempo: 8000,
  });
  const reducedPage = page;
  await reducedPage.locator('#present-trigger').click();
  const rPlayer = reducedPage.locator('#presentation-dialog[open]');
  const rLive = rPlayer.locator('.present-flow-live');
  await rLive.locator('.timeline .evento.atual[aria-label^="1957"]').waitFor();
  await reducedPage.keyboard.press('ArrowRight');
  await reducedPage.keyboard.press('ArrowRight');
  await rLive.locator('.timeline .evento.atual[aria-label^="1969"]').waitFor();

  assert.deepEqual(erros, []);
});

grupo.caso('timeline entre slides com transição cube: sem tela vazia depois de deslizar', async ({ montar, erros }) => {
  const { page } = await montar(PARTES, {
    titulo: 'Timeline vários slides apresentação',
    viewport: { width: 1280, height: 800 },
    tempo: 8000,
  });
  const cubePage = page;
  await cubePage.evaluate(async () => {
    const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
    presentationMotion.setTransition('cube');
  });
  await cubePage.locator('#present-trigger').click();
  const cPlayer = cubePage.locator('#presentation-dialog[open]');
  const faceAtiva = cPlayer.locator('.present-swiper-deck .swiper-slide-active');
  await faceAtiva.locator('.timeline .evento.atual[aria-label^="1957"]').waitFor();
  await cubePage.keyboard.press('ArrowRight');
  await faceAtiva.locator('.timeline .evento.atual[aria-label^="1961"]').waitFor();
  // Slide 1 -> Slide 2 (deslize contínuo da linha) e religação do Swiper no fim
  await cubePage.keyboard.press('ArrowRight');
  await faceAtiva.locator('.timeline .evento.atual[aria-label^="1969"]').waitFor();
  const box2 = await faceAtiva.locator('.deck-slide').boundingBox();
  assert.ok(
    box2 && box2.x >= 0 && box2.x + box2.width <= 1281 && box2.width > 800,
    `slide 2 fora da tela após deslize com cube: ${JSON.stringify(box2)}`,
  );
  // Slide 2 -> Slide 3 (transição cube 3D)
  await cubePage.keyboard.press('ArrowRight');
  await cubePage.keyboard.press('ArrowRight');
  await faceAtiva.getByText('Fim', { exact: true }).waitFor();
  await cubePage.waitForFunction(
    () => !document.querySelector('#presentation-dialog .present-transition-viewport')?.hasAttribute('data-flow-body'),
  );
  const box3 = await faceAtiva.locator('.deck-slide').boundingBox();
  assert.ok(
    box3 && box3.x >= 0 && box3.x + box3.width <= 1281 && box3.width > 800,
    `slide 3 fora da tela após cube: ${JSON.stringify(box3)}`,
  );

  assert.deepEqual(erros, []);
});

grupo.caso(
  'timeline extras: parser Markdown, imagem no destaque, estilos visuais, sliders e cubo 3D',
  async ({ montar, erros }) => {
    const { page } = await montar(['extras', 'fimDaLinha'], {
      titulo: 'Timeline extras',
      movimento: 'reduce',
      tempo: 8000,
    });
    const errors = erros;
    await page.locator('#main-preview [data-block="tempo"] .timeline').waitFor();

    // 1. Abrir estúdio e importar tabela Markdown
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(1, 'tempo');
    });
    const dialog = page.locator('dialog.block-studio-reference[open]');
    await dialog.waitFor();
    await dialog.locator('.studio-picker-trigger').click();
    await dialog.locator('[data-module-tool="timelineEvents"]').click();

    await dialog.locator('[data-timeline-toggle-import]').click();
    await dialog
      .locator('#timeline-colar')
      .fill('| Data | Título | Texto |\n| --- | --- | --- |\n| 2024 | Artemis | Retorno à Lua |');
    await dialog.locator('[data-timeline-import]').click();
    assert.equal(await dialog.locator('.timeline-eventos li').count(), 3);

    // 2. Enviar imagem para o evento selecionado
    await dialog.locator('.settings-disclosure > summary').filter({ hasText: 'Detalhes do evento' }).click();
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'lua.png',
      mimeType: 'image/png',
      buffer: PNG_1X1,
    });
    await dialog.locator('.timeline-imagem-previa').waitFor();
    await dialog.locator('#timeline-alt-2').fill('Foto lunar');
    await dialog.locator('.timeline .detalhe-imagem').waitFor({ state: 'attached' });

    // 3. Escolher estilo visual estético (Cápsula) na aba Aparência
    await dialog.locator('.studio-picker-trigger').click();
    await dialog.locator('[data-options-open="timelineAppearance"]').click();
    await dialog.locator('[data-timeline-estilo-opcao="capsula"]').click();
    assert.equal(await dialog.locator('.timeline').getAttribute('data-timeline-estilo'), 'capsula');

    // 4. Usar slider de destaque inicial na aba Apresentação
    await dialog.locator('.studio-picker-trigger').click();
    await dialog.locator('[data-options-open="timelinePresentation"]').click();
    await dialog.locator('#timeline-destaque-slider').fill('2');
    await dialog.locator('#timeline-destaque-slider').dispatchEvent('input');

    await dialog.getByRole('button', { name: 'Aplicar e fechar', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });

    // Verifica no palco que estilo e imagem foram aplicados e sobrevivem ao reload
    await page.locator('#main-preview .timeline[data-timeline-estilo="capsula"]').waitFor();
    await page.locator('#main-preview .timeline .detalhe-imagem').waitFor();

    // 5. Verificar transição cube 3D visível (sem achatamento por overflow:hidden)
    await page.evaluate(async () => {
      const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
      presentationMotion.setTransition('cube');
    });
    await page.locator('#present-trigger').click();
    const player = page.locator('#presentation-dialog[open]');
    const vp = player.locator('.present-transition-viewport[data-flow-engine="false"]');
    await vp.waitFor();
    const cssVp = await vp.evaluate((el) => {
      const s = getComputedStyle(el);
      return { overflow: s.overflow, perspective: s.perspective };
    });
    assert.equal(cssVp.overflow, 'visible');
    assert.equal(cssVp.perspective, 'none');

    const faceBox = await player
      .locator('.present-swiper-deck.swiper-cube .swiper-slide-active .deck-slide')
      .boundingBox();
    assert.ok(
      faceBox && faceBox.x >= 0 && faceBox.x + faceBox.width <= 1441 && faceBox.width > 200 && faceBox.height > 100,
      'face do cubo 3D está centralizada e visível na tela cheia',
    );

    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    // A amostra precisa ser colhida DURANTE a transição do cubo: esperar o fim
    // mudaria o que o teste verifica. Pausa de meio de animação, nomeada.
    const AMOSTRA_DURANTE_TRANSICAO_MS = 150;
    await page.waitForTimeout(AMOSTRA_DURANTE_TRANSICAO_MS);
    const cubeMid = await player.evaluate(() => {
      const vp = document.querySelector('#presentation-dialog .present-transition-viewport');
      const rect = vp?.getBoundingClientRect();
      return {
        x: rect?.x ?? -1,
        right: rect?.right ?? -1,
        width: rect?.width ?? 0,
        facesVisiveis: [...document.querySelectorAll('#presentation-dialog .present-swiper-face')].filter(
          (s) => getComputedStyle(s).visibility === 'visible' && s.children.length > 0,
        ).length,
      };
    });
    assert.ok(
      cubeMid.x >= 0 && cubeMid.right <= 1441 && cubeMid.width > 1000,
      `viewport do cubo fora da tela: ${JSON.stringify(cubeMid)}`,
    );
    assert.ok(cubeMid.facesVisiveis >= 1, 'faces do cubo visíveis durante a transição');
    await player.locator('.present-swiper-deck .swiper-slide-active').getByText('Fim', { exact: true }).waitFor();

    await player.evaluate((el) => el.close());
    await player.waitFor({ state: 'hidden' });
    assert.deepEqual(errors, []);
  },
);

grupo.caso(
  'timeline: repartir em slides, quebras manuais, redistribuir, reunir e undo/redo',
  async ({ montar, erros }) => {
    const { page } = await montar(['repartir'], {
      titulo: 'Timeline repartir temporário',
      viewport: { width: 1440, height: 1000 },
      movimento: 'reduce',
      tempo: 8000,
    });
    const errors = erros;
    await page.locator('#main-preview [data-block="linha"] .timeline').waitFor();

    const abrir = async (slideId = 1, id = 'linha') => {
      await page.evaluate(
        async ([sid, bid]) => {
          const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
          if (!estadoEstudio.abrir(sid, bid)) throw Error('Não abriu o estúdio da linha do tempo.');
        },
        [slideId, id],
      );
      const dialog = page.locator('dialog.block-studio-reference[open]');
      await dialog.waitFor();
      if (!(await dialog.locator('[data-timeline-estudio]').count())) {
        await dialog.locator('.studio-picker-trigger').click();
        await dialog.locator('[data-module-tool="timelineEvents"]').click();
      }
      await dialog.locator('.timeline').waitFor();
      return dialog;
    };

    const tab = async (dialog, ferramenta) => {
      const atual = dialog.locator('.studio-options-detail > .tool');
      if ((await atual.getAttribute('data-tool')) !== ferramenta) {
        await dialog.locator('.studio-picker-trigger').click();
        await dialog.locator(`[data-options-open="${ferramenta}"]`).click();
      }
    };

    const lerSlides = () =>
      page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return JSON.parse(JSON.stringify(editor.slides));
      });

    // 1. Repartir em 3 slides com quebra manual antes do índice 2 (1969)
    let dialog = await abrir(1, 'linha');
    await tab(dialog, 'timelineLayout');
    await dialog.locator('[data-timeline-repartir-abrir]').click();
    await dialog.locator('[data-timeline-qtd-slides]').fill('3');
    await dialog.locator('.timeline-quebras-detalhes summary').click();
    await dialog.locator('[data-timeline-quebra="2"]').check();

    const itensPrevia = dialog.locator('[data-timeline-previa-slides] li');
    assert.equal(await itensPrevia.count(), 3);
    await dialog.locator('[data-timeline-aplicar-repartir]').click();
    await dialog.waitFor({ state: 'hidden' });

    let slides = await lerSlides();
    assert.equal(slides.length, 3);
    const linhaId = slides[0].blocks[0].data.linha;
    assert.ok(linhaId);
    assert.equal(slides[1].blocks[0].data.linha, linhaId);
    assert.equal(slides[2].blocks[0].data.linha, linhaId);
    assert.equal(slides[1].category, 'HISTÓRIA');
    assert.equal(slides[1].footer, 'Rodapé teste');
    assert.equal('quebras' in slides[0].blocks[0].data, false);
    assert.deepEqual(
      slides.flatMap((s) => s.blocks[0].data.eventos),
      eventosIniciais,
    );

    // 2. Desfazer/refazer em um único passo
    assert.equal(
      await page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.desfazer()),
      true,
    );
    slides = await lerSlides();
    assert.equal(slides.length, 1);
    assert.equal(slides[0].blocks[0].data.linha, undefined);

    assert.equal(
      await page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.refazer()),
      true,
    );
    slides = await lerSlides();
    assert.equal(slides.length, 3);

    // 3. Adicionar evento em uma linha já repartida -> aviso de redistribuição e "Repartir de novo"
    dialog = await abrir(slides[0].id, 'linha');
    await tab(dialog, 'timelineEvents');
    await dialog.locator('[data-timeline-add]').click();
    const novoIndice = slides[0].blocks[0].data.eventos.length;
    await dialog.locator(`#timeline-quando-${novoIndice}`).fill('2024');
    await dialog.locator(`#timeline-titulo-${novoIndice}`).fill('Artemis');
    await dialog.locator('[data-timeline-redistribuir-aviso]').waitFor();
    await dialog.locator('[data-timeline-abrir-repartir]').click();
    await dialog.locator('[data-timeline-planejador]').waitFor();
    assert.equal(await dialog.locator('[data-timeline-previa-slides] li').count(), 3);
    await dialog.locator('[data-timeline-aplicar-repartir]').click();
    await dialog.waitFor({ state: 'hidden' });

    slides = await lerSlides();
    assert.equal(slides.length, 3);
    assert.equal(slides.flatMap((s) => s.blocks[0].data.eventos).length, 6);
    assert.ok(
      slides.flatMap((s) => s.blocks[0].data.eventos).some((ev) => ev.quando === '2024' && ev.titulo === 'Artemis'),
    );

    // 4. Reunir de volta a partir do 2º slide em uma transação única
    dialog = await abrir(slides[1].id, 'linha');
    await tab(dialog, 'timelineLayout');
    await dialog.locator('[data-timeline-reunir-abrir]').click();
    await dialog.locator('[data-timeline-previa-reunir]').waitFor();
    await dialog.locator('[data-timeline-aplicar-reunir]').click();
    await dialog.waitFor({ state: 'hidden' });

    slides = await lerSlides();
    assert.equal(slides.length, 1);
    assert.equal(slides[0].blocks[0].data.linha, undefined);
    assert.equal(slides[0].blocks[0].data.eventos.length, 6);

    assert.equal(
      await page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.desfazer()),
      true,
    );
    assert.equal((await lerSlides()).length, 3);

    assert.deepEqual(errors, []);
  },
);
