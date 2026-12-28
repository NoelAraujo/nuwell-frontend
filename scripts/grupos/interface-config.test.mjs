/**
 * Configurações globais (controles reais, palco, busca) e a relação com as do slide.
 * Origem: global-settings e global-settings-ux-config (scripts/*-browser.test.mjs), sem os passos
 * que exigem recarregar a página (persistência no F5 e aba lembrada do slide).
 */
import { criarGrupoDeInterface, assert, aguardarCondicao } from './interface-base.mjs';

const near = (a, b, epsilon = 1.1) => assert.ok(Math.abs(a - b) <= epsilon, `${a} deveria aproximar ${b}`);
const rotulos = { categoria: 'Categoria', rodape: 'Rodapé', cantosRetos: false };
const centro = (id) => ({ base: 'center', colunas: [1], linhas: [1], areas: [[id]] });
const { caso } = criarGrupoDeInterface('interface-config', {
  um: {
    d: { ...rotulos, credito: 'Crédito' },
    g: centro('title'),
    blocos: [{ i: 'title', T: 'titulo', d: { titulo: 'Slide de auditoria', subtitulo: 'Configurações reais' } }],
  },
  dois: {
    d: rotulos,
    g: centro('text'),
    blocos: [{ i: 'text', T: 'texto', d: { texto: 'Segundo slide da auditoria.' } }],
  },
});

const doisQuadros = (page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const dialogGlobal = (page) => page.locator('dialog[data-janela="global-settings"]');
async function abrirGlobais(page, secao) {
  const dialog = dialogGlobal(page);
  if (!(await dialog.isVisible())) await page.locator('.settings-button').click();
  await dialog.waitFor({ state: 'visible' });
  await page.locator(`[data-global-section="${secao}"]`).click();
  await doisQuadros(page);
}
async function abrirEditor(abrir) {
  const page = await abrir('um', { viewport: { width: 1440, height: 900 } });
  // Depois do caso que abre a apresentação, o primeiro carregamento sob demanda do Vite de desenvolvimento
  // não chega e a janela de configurações não abre; um segundo carregamento resolve.
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('#main-preview h1').waitFor();
  page.setDefaultTimeout(8000);
  await page.locator('#main-preview h1').waitFor();
  return page;
}
const ocultarEntropia = (page) => page.addStyleTag({ content: '.entropy-wrap { display: none !important; }' });

caso('configurações globais: controles reais e palco', async ({ t, abrir, semErros }) => {
  const page = await abrirEditor(abrir);
  const dialog = dialogGlobal(page);
  const settle = () => doisQuadros(page);
  const nav = (secao) => abrirGlobais(page, secao);
  const state = () =>
    page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
      const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
      const { presentationTimer } = await import('/src/lib/state/presentationTimer.svelte.ts');
      const { presentationNavigation } = await import('/src/lib/presentation/presentationNavigation.svelte.ts');
      const { accent } = await import('/src/lib/state/accent.svelte.ts');
      const { presentationSurround } = await import('/src/lib/state/presentationSurround.svelte.ts');
      return JSON.parse(
        JSON.stringify({
          zoom: editor.zoom,
          width: editor.slideWidthPx,
          height: editor.slideHeightPx,
          labels: editor.showSlideLabels,
          counter: editor.showSlideCounter,
          collapsed: editor.filmstripCollapsed,
          contentScale: contentScale.value,
          altura: contentScale.alturaAcompanha,
          scroll: presentationNavigation.scrollBeforeAdvance,
          auto: editor.timerAutoAdvance,
          timerMode: editor.timerMode,
          seconds: editor.timerSeconds,
          endTime: editor.timerEndTime,
          timer: presentationTimer.snapshot,
          motion: {
            transition: presentationMotion.transition,
            transitionSpeed: presentationMotion.transitionSpeed,
            animation: presentationMotion.animation,
          },
          accent: accent.value,
          surround: {
            intensity: presentationSurround.intensity,
            size: presentationSurround.imageSize,
            opacity: presentationSurround.imageOpacity,
            position: presentationSurround.imagePosition,
            hasImage: Boolean(presentationSurround.image),
          },
          title: editor.title,
          metadata: editor.metadados,
        }),
      );
    });
  const geometry = () =>
    page.evaluate(() => {
      const stage = document.querySelector('.composition-stage'),
        frame = document.querySelector('.slide-frame'),
        main = document.querySelector('#main-preview');
      const css = getComputedStyle(stage),
        rect = main.getBoundingClientRect();
      return {
        width: rect.width,
        height: rect.height,
        frame: frame.getBoundingClientRect().width,
        scale: getComputedStyle(main).scale,
        availableWidth: stage.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight),
        availableHeight:
          stage.clientHeight -
          parseFloat(css.paddingTop) -
          parseFloat(css.paddingBottom) -
          parseFloat(getComputedStyle(frame).paddingBottom),
      };
    });
  await t.test('as configurações ocupam o espaço à direita da navegação', async () => {
    await nav('dimensions');
    assert.equal(await dialog.locator('.global-settings-preview').count(), 0);
    const corpo = await dialog.locator('.composition-settings-body').boundingBox();
    const campos = await dialog.locator('.settings-panels').boundingBox();
    near(campos.x + campos.width, corpo.x + corpo.width);
  });
  await t.test('zoom 100% ocupa o espaço útil; 60% altera quadro e moldura; reset restaura', async () => {
    await nav('workspace');
    const full = await geometry();
    near(full.width, Math.min(full.availableWidth, (full.availableHeight * 16) / 9));
    await page.locator('#zoom').fill('60');
    await settle();
    const small = await geometry();
    near(small.width, full.width * 0.6);
    near(small.frame, small.width);
    assert.equal(small.scale, 'none');
    assert.equal((await state()).zoom, 60);
    await dialog.locator('.janela-alca .janela-acoes > button').last().click();
    await settle();
    near((await geometry()).width, full.width * 0.6);
    await nav('workspace');
    // Exercita também arrasto real: fill() sozinho não cobre interação do ponteiro.
    const track = await page.locator('#zoom').boundingBox();
    await page.mouse.move(track.x + 8, track.y + track.height / 2);
    await page.mouse.down();
    await page.mouse.move(track.x + track.width - 8, track.y + track.height / 2, { steps: 12 });
    await page.mouse.up();
    await settle();
    assert.ok((await state()).zoom >= 99);
    near((await geometry()).width, full.width);
    await page.locator('#global-workspace .settings-slider-value button').click();
    await settle();
    near((await geometry()).width, full.width);
  });
  await t.test(
    'presets, dimensões manuais e cm/px alteram a proporção real sem trocar escala de conteúdo',
    async () => {
      await nav('dimensions');
      for (const [id, ratio] of [
        ['800x600', 4 / 3],
        ['hd', 16 / 9],
        ['full-hd', 16 / 9],
        ['2.5k', 16 / 9],
        ['4k', 16 / 9],
        ['a4-portrait', 210 / 297],
        ['a4-landscape', 297 / 210],
      ]) {
        await page.locator('#global-slide-format').selectOption(id);
        await settle();
        const g = await geometry();
        near(g.width / g.height, ratio, 0.003);
        assert.ok(g.width <= g.availableWidth + 1 && g.height <= g.availableHeight + 1);
      }
      await page.locator('#global-slide-unit').selectOption('cm');
      await page.locator('#global-slide-width').fill('25.4');
      await page.locator('#global-slide-width').press('Tab');
      await page.locator('#global-slide-height').fill('12.7');
      await page.locator('#global-slide-height').press('Tab');
      await settle();
      near((await state()).width, 960, 0.02);
      near((await state()).height, 480, 0.02);
      near((await geometry()).width / (await geometry()).height, 2, 0.003);
      await page.locator('#global-slide-unit').selectOption('px');
      assert.equal(await page.locator('#global-slide-width').inputValue(), '960');
      await page.locator('#global-slide-width').fill('');
      await page.locator('#global-slide-width').press('Tab');
      assert.equal((await state()).width, 960);
      await page.locator('#global-slide-format').selectOption('full-hd');
      await settle();
      assert.equal((await state()).contentScale, 1);
    },
  );
  await t.test('rótulos saem do DOM, contador e altura/rolagem respondem aos switches', async () => {
    await nav('labels');
    // Os rótulos começam desligados: liga primeiro para provar que desligar os tira do DOM.
    await page.locator('#global-slide-labels').click();
    await settle();
    assert.ok((await page.locator('#main-preview .deck-header,#main-preview .deck-footer').count()) > 0);
    await page.locator('#global-slide-labels').click();
    await settle();
    assert.equal(
      await page
        .locator(
          '#main-preview .deck-header,#main-preview .deck-footer,.mesa-thumb-button .deck-header,.mesa-thumb-button .deck-footer',
        )
        .count(),
      0,
    );
    await page.locator('#global-slide-counter').click();
    await nav('projection');
    await page.locator('#global-altura-acompanha').click();
    await page.locator('#global-scroll-before-advance').click();
    await settle();
    const s = await state();
    assert.equal(s.labels, false);
    assert.equal(s.counter, false);
    assert.equal(s.altura, false);
    assert.equal(s.scroll, true);
    assert.ok((await page.locator('#main-preview .deck-content').getAttribute('data-rolagem')) === null);
  });
  await t.test('switch da Mesa recolhe, abre e não deixa controles para fora do viewport', async () => {
    await nav('workspace');
    assert.equal((await state()).collapsed, true, 'a mesa começa recolhida no dock');
    assert.equal(await page.locator('.filmstrip-body').isVisible(), false);
    await page.locator('#global-filmstrip').click();
    await settle();
    assert.equal((await state()).collapsed, false);
    assert.equal(await page.locator('.filmstrip-body').isVisible(), true);
    await page.locator('#global-filmstrip').click();
    await settle();
    assert.equal((await state()).collapsed, true);
    await page.locator('.filmstrip-body').waitFor({ state: 'hidden' });
    const bounds = await page.locator('.mesa-bar').boundingBox();
    assert.ok(bounds.y + bounds.height <= 900.5);
  });
  await t.test('todos os efeitos de transição e velocidade chegam ao estado usado pelo player', async () => {
    await nav('transition');
    const select = page.locator('#global-transition-options select');
    const options = await select.locator('option').evaluateAll((els) => els.map((x) => x.value));
    assert.equal(options.length, 10);
    for (const option of options) {
      await select.selectOption(option);
      assert.equal((await state()).motion.transition, option);
    }
    await page.locator('#slide-transition-speed').fill('1.7');
    assert.equal((await state()).motion.transitionSpeed, 1.7);
  });
  const valores = (select) => select.locator('option').evaluateAll((els) => els.map((x) => x.value));
  await t.test('modos, aparições, destaques e velocidade da animação estão ligados ao estado real', async () => {
    await nav('animation');
    const mode = page.locator('#global-animation-options select');
    for (const option of ['static', 'reveal', 'spotlight']) {
      await mode.selectOption(option);
      assert.equal((await state()).motion.animation.mode, option);
    }
    await mode.selectOption('reveal');
    const appear = page.locator('#global-animation-appear-style select');
    for (const option of await valores(appear)) {
      await appear.selectOption(option);
      assert.equal((await state()).motion.animation.appearStyle, option);
    }
    await mode.selectOption('spotlight');
    const spotlight = page.locator('#global-animation-spotlight-style select');
    for (const option of await valores(spotlight)) {
      await spotlight.selectOption(option);
      assert.equal((await state()).motion.animation.spotlightStyle, option);
    }
    await page.locator('#fragment-speed').fill('1.6');
    assert.equal((await state()).motion.animation.speed, 1.6);
  });
  await t.test('todas as granularidades e opções de morph funcionam nas subpáginas', async () => {
    await nav('animation');
    await page.locator('#global-animation-steps-link').click();
    for (const [id, key] of [
      ['text', 'text'],
      ['list', 'list'],
      ['table', 'table'],
      ['code', 'code'],
      ['blocks', 'block'],
    ]) {
      const select = page.locator(`#global-animation-${id} select`);
      for (const option of await valores(select)) {
        await select.selectOption(option);
        assert.equal((await state()).motion.animation.granularity[key], option);
      }
    }
    await nav('animation');
    await page.locator('#global-animation-equations-link').click();
    await page.locator('#global-equation-morph').click();
    assert.equal((await state()).motion.animation.equationMorph, true);
    for (const [id, key] of [
      ['style', 'equationMorphStyle'],
      ['completion', 'equationMorphCompletionView'],
    ]) {
      const select = page.locator(`#global-equation-morph-${id} select`);
      for (const option of await valores(select)) {
        await select.selectOption(option);
        assert.equal((await state()).motion.animation[key], option);
      }
    }
  });
  await t.test('cronômetro depende de habilitação, configura duração/horário e reinicia o motor', async () => {
    await nav('timer');
    assert.equal(await page.locator('#global-timer-auto-advance').isDisabled(), true);
    await page.locator('#global-timer-enabled').click();
    await page.locator('#global-timer-auto-advance').click();
    assert.equal((await state()).auto, true);
    await page.locator('#global-timer-seconds').fill('600');
    await page.locator('#global-timer-reset').click();
    const timed = await state();
    assert.equal(timed.seconds, 600);
    assert.equal(timed.timer.totalSeconds, 600);
    assert.equal(timed.timer.running, true);
    const timerBounds = await page.evaluate(() => ({
      stage: document.querySelector('.composition-stage').getBoundingClientRect().bottom,
      timer: document.querySelector('.stage-timer-row').getBoundingClientRect().bottom,
    }));
    assert.ok(
      timerBounds.timer <= timerBounds.stage + 0.5,
      `cronômetro deve caber no palco em zoom100: ${JSON.stringify(timerBounds)}`,
    );
    await page.locator('#global-timer-enabled').click();
    await settle();
    assert.equal((await state()).auto, false);
    assert.equal((await state()).timer.running, false);
    await page.locator('#global-timer-end-time-mode').click();
    await page.locator('#global-timer-end-time').fill('22:37');
    assert.equal((await state()).timerMode, 'end-time');
    assert.equal((await state()).endTime, '22:37');
    await page.locator('#global-timer-duration-mode').click();
    await page.locator('#global-timer-seconds').fill('0');
    await page.locator('#global-timer-enabled').click();
    assert.equal((await state()).timer.running, false);
    assert.equal((await state()).timer.secondsLeft, 0);
    await page.locator('#global-timer-seconds').fill('600');
  });
  await t.test('nome, metadados, idioma e cores alteram os consumidores reais', async () => {
    if (await dialog.isVisible()) {
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
    }
    await page.locator('#document-title').click();
    await page.locator('input:focus').fill('Título atualizado pela auditoria');
    await page.keyboard.press('Enter');
    await nav('dimensions');
    await page.locator('#global-deck-metadata').click();
    await page.locator('#deck-metadata-author').fill('Autora de teste');
    await page.locator('.deck-metadata-dialog button[type="submit"]').click();
    assert.equal((await state()).metadata.autor, 'Autora de teste');
    assert.equal((await state()).title, 'Título atualizado pela auditoria');
    await nav('theme');
    await page.locator('#global-language [role="radio"]').nth(1).click();
    assert.equal(await page.locator('html').getAttribute('lang'), 'en-US');
    for (const button of await page.locator('[id^="global-accent-"][role="radio"]').all()) {
      const expected = (await button.getAttribute('id')).replace('global-accent-', '');
      await button.click();
      assert.equal((await state()).accent, expected);
      // Petróleo é a escala base: o App remove o data-accent em vez de gravá-lo.
      assert.equal(await page.locator('html').getAttribute('data-accent'), expected === 'petroleo' ? null : expected);
    }
  });
  await t.test('fundo e marca da apresentação são ajustáveis e pesquisáveis', async () => {
    await nav('surround');
    await page.locator('#global-settings-search').fill('logo');
    await page.getByRole('option', { name: 'Image or logo Setting' }).click();
    await settle();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'presentation-surround-image-button');
    await page.locator('#global-settings-search').fill('opacity');
    await page.locator('.global-settings-search-result').click();
    await settle();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'presentation-surround-image-opacity');
    await page.locator('#presentation-surround-intensity').fill('55');
    await page.locator('#presentation-surround-image-position').selectOption('bottom-left');
    await page.locator('#presentation-surround-image-size').fill('18');
    await page.locator('#presentation-surround-image-opacity').fill('65');
    await page.locator('#presentation-surround-image-file').setInputFiles({
      name: 'logo.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        'base64',
      ),
    });
    await aguardarCondicao(page, async () =>
      Boolean((await import('/src/lib/state/presentationSurround.svelte.ts')).presentationSurround.image),
    );
    assert.deepEqual((await state()).surround, {
      intensity: 55,
      size: 18,
      opacity: 65,
      position: 'bottom-left',
      hasImage: true,
    });
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.locator('#present-trigger').click();
    await page.locator('#presentation-dialog[open]').waitFor();
    const preview = await page.evaluate(() => {
      const mark = document.querySelector('#presentation-dialog .presentation-surround-image img');
      return {
        width: getComputedStyle(mark).width,
        viewportWidth: window.innerWidth,
        opacity: getComputedStyle(mark).opacity,
        position: mark.dataset.position,
      };
    });
    assert.equal(preview.position, 'bottom-left');
    assert.equal(preview.opacity, '0.65');
    near(parseFloat(preview.width), preview.viewportWidth * 0.18);
    await page.keyboard.press('Escape');
    await page.locator('#presentation-dialog').waitFor({ state: 'hidden' });
  });
  await t.test('preferências e dimensões sobrevivem ao F5 e reabrem a categoria ativa', async () => {
    await nav('workspace');
    await page.locator('#zoom').fill('73');
    await nav('theme');
    const before = await state();
    await page.evaluate(async () => {
      const { autossave } = await import('/src/lib/projetos/autossave.svelte.ts');
      if (!(await autossave.flush())) throw Error('Falha ao salvar projeto temporário');
    });
    await page.reload({ waitUntil: 'networkidle' });
    await dialog.waitFor({ state: 'visible' });
    await settle();
    const after = await state();
    for (const key of [
      'zoom',
      'width',
      'height',
      'unit',
      'labels',
      'counter',
      'collapsed',
      'contentScale',
      'altura',
      'scroll',
      'timerEnabled',
      'auto',
      'timerMode',
      'seconds',
      'endTime',
      'motion',
      'accent',
      'surround',
      'title',
      'metadata',
    ])
      assert.deepEqual(after[key], before[key], key);
    assert.equal(await page.locator('html').getAttribute('lang'), 'en-US');
    assert.equal(await page.locator('[data-global-section="theme"]').getAttribute('aria-pressed'), 'true');
    near(
      (await geometry()).width,
      Math.min((await geometry()).availableWidth, ((await geometry()).availableHeight * 16) / 9) * 0.73,
    );
  });
  await t.test('celular preserva proporção, zoom e a barra inferior dentro da tela', async () => {
    await nav('workspace');
    await page.locator('#zoom').fill('73');
    await nav('theme');
    await page.setViewportSize({ width: 390, height: 844 });
    await settle();
    const g = await geometry();
    near(g.width / g.height, 16 / 9, 0.003);
    assert.ok(g.width <= g.availableWidth + 1 && g.height <= g.availableHeight + 1);
    const bounds = await page.locator('.mesa-bar').boundingBox();
    assert.ok(bounds.y + bounds.height <= 844.5);
  });
  await t.test('o menu oferece exportação PDF depois de mudar a resolução', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await settle();
    await nav('dimensions');
    await page.locator('#global-slide-format').selectOption('4k');
    await settle();
    assert.equal(await page.locator('#global-slide-width').inputValue(), '3840');
    assert.equal(await page.locator('#global-slide-height').inputValue(), '2160');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.locator('#file-menu-trigger').click();
    const pdfExport = page.locator('#export-pdf-trigger');
    assert.equal(await pdfExport.isEnabled(), true);
    assert.match(await pdfExport.innerText(), /Gerar PDF|Generate PDF/i);
  });
  semErros();
});

caso('submenus de animação mantêm o título perto do botão de voltar', async ({ abrir }) => {
  const page = await abrirEditor(abrir);
  await ocultarEntropia(page);
  await abrirGlobais(page, 'animation');
  const voltar = page.locator('.settings-subpage-back');
  const titulo = page.locator('#global-animation-page-title');
  for (const secao of ['steps', 'equations']) {
    await page.locator(`#global-animation-${secao}-link`).click();
    await voltar.waitFor();
    const botao = await voltar.boundingBox();
    const cabecalho = await titulo.boundingBox();
    const vao = cabecalho.y - botao.y - botao.height;
    assert.ok(vao >= 0 && vao <= 8, `distância entre botão e título: ${vao}px`);
    await voltar.click();
  }
});

caso(
  'A1: configurações globais de transição/animação não apagam as sobrescritas por slide',
  async ({ abrir, semErros }) => {
    const page = await abrirEditor(abrir);
    await ocultarEntropia(page);
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const [primeiro, segundo] = editor.slides;
      editor.setSlideTransition(primeiro.id, { transition: 'cube', speed: 1.4 });
      editor.setSlideAnimation(segundo.id, { mode: 'reveal', appearStyle: 'zoom', speed: 1.6 });
    });
    await abrirGlobais(page, 'transition');
    await page.locator('#slide-transition-speed').fill('1.8');
    await page.locator('#global-transition-options select').selectOption('flip');
    await abrirGlobais(page, 'animation');
    await page.locator('#fragment-speed').fill('1.5');
    const depois = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const { presentationMotion, resolveSlideTransition, resolveSlideAnimation } =
        await import('/src/lib/slides/presentationMotion.svelte.ts');
      return JSON.parse(
        JSON.stringify({
          globalTransition: presentationMotion.transition,
          globalSpeed: presentationMotion.transitionSpeed,
          globalAnimationSpeed: presentationMotion.animation.speed,
          slides: editor.slides.map((slide) => ({
            id: slide.id,
            motion: slide.motion ?? null,
            transition: resolveSlideTransition(slide, presentationMotion),
            animation: resolveSlideAnimation(slide, presentationMotion.animation),
          })),
        }),
      );
    });
    assert.equal(depois.globalTransition, 'flip', 'a transição global foi alterada pelo controle real');
    assert.equal(depois.globalSpeed, 1.8, 'a velocidade global foi alterada pelo controle real');
    assert.equal(depois.globalAnimationSpeed, 1.5, 'a velocidade global da animação foi alterada');
    assert.deepEqual(
      depois.slides[0].motion?.transition,
      { transition: 'cube', speed: 1.4 },
      'a transição própria do slide 1 não pode ser apagada ao mexer no global',
    );
    assert.equal(depois.slides[0].transition.transition, 'cube', 'o slide 1 continua usando a transição própria');
    assert.equal(depois.slides[0].transition.speed, 1.4, 'o slide 1 continua usando a velocidade própria');
    assert.ok(
      depois.slides[1].motion?.animation,
      'a animação própria do slide 2 não pode ser apagada ao mexer no global',
    );
    assert.equal(depois.slides[1].motion.animation.mode, 'reveal', 'o slide 2 mantém o modo próprio');
    assert.equal(depois.slides[1].motion.animation.appearStyle, 'zoom', 'o slide 2 mantém o estilo próprio');
    assert.equal(depois.slides[1].motion.animation.speed, 1.6, 'o slide 2 mantém a velocidade própria');
    assert.equal(depois.slides[1].animation.animation.mode, 'reveal', 'o slide 2 continua com a animação própria');
    assert.equal(depois.slides[1].animation.animation.speed, 1.6, 'o slide 2 continua com a velocidade própria');
    semErros();
  },
);

caso(
  'A4: a cor padrão (petróleo) aparece na lista, abre marcada e pode ser reescolhida',
  async ({ abrir, semErros }) => {
    const page = await abrirEditor(abrir);
    await ocultarEntropia(page);
    await abrirGlobais(page, 'theme');
    // O padrão (petróleo) não tem cartão próprio: a lista o mostra como azul.
    assert.equal(await page.locator('[id^="global-accent-"][role="radio"]').count(), 9);
    for (const amostra of await page.locator('#global-accent-options [role="radio"]').all()) {
      const cor = () => amostra.evaluate(el => getComputedStyle(el).backgroundColor);
      const inicial = await cor();
      await amostra.hover();
      assert.equal(await cor(), inicial, await amostra.getAttribute('aria-label'));
      assert.equal(await amostra.getAttribute('title'), null);
    }
    const azul = page.locator('#global-accent-blue');
    assert.equal(await azul.getAttribute('aria-checked'), 'true', 'no primeiro uso o azul aparece marcado');
    assert.equal(
      await page.locator('[id^="global-accent-"][role="radio"][aria-checked="true"]').count(),
      1,
      'exatamente uma cor fica marcada na abertura',
    );
    await page.locator('[id^="global-accent-"][role="radio"]:not(#global-accent-blue)').first().click();
    await azul.click();
    assert.equal(await azul.getAttribute('aria-checked'), 'true', 'o azul volta a ficar marcado');
    assert.equal(await page.locator('html').getAttribute('data-accent'), 'blue', 'o azul escolhido chega à interface');
    semErros();
  },
);

caso(
  'B10: a busca das configurações encontra tema, PDF, embed, execução remota e ações da sessão',
  async ({ abrir, semErros }) => {
    const page = await abrirEditor(abrir);
    await ocultarEntropia(page);
    await page.locator('.settings-button').click();
    await dialogGlobal(page).waitFor({ state: 'visible' });
    const busca = page.locator('#global-settings-search');
    for (const [termo, rotulo, alvo] of [
      ['pdf', /PDF/, 'global-pdf-normalize'],
      ['tema', /Tema claro/, 'global-theme-light'],
      ['embed', /Auto-embed/, 'global-auto-embed'],
      ['remoto', /Execução remota/, 'global-remote-code'],
    ]) {
      await busca.fill(termo);
      const resultado = page.getByRole('option', { name: rotulo });
      await resultado.first().waitFor({ state: 'visible' });
      await resultado.first().click();
      await aguardarCondicao(page, (id) => document.activeElement?.id === id, alvo, {
        mensagem: `"${termo}" deveria focar #${alvo}`,
        timeout: 4000,
      });
    }
    // O unkernel saiu da interface: a busca não pode oferecer um controle que não existe.
    for (const termo of ['unkernel', 'linux', 'erofs']) {
      await busca.fill(termo);
      await page.locator('#global-settings-search-results').waitFor({ state: 'visible' });
      assert.equal(await page.getByRole('option', { name: /unkernel/i }).count(), 0, termo);
    }
    // Sem sessão ao vivo a busca precisa achar as três ações e levar à seção onde elas vivem.
    for (const [termo, rotulo] of [
      ['pausar sessao', /Pausar sessão/],
      ['novo codigo', /Gerar novo código/],
      ['desconectar', /Desconectar alunos/],
    ]) {
      await busca.fill(termo);
      const resultado = page.getByRole('option', { name: rotulo });
      await resultado.first().waitFor({ state: 'visible' });
      await resultado.first().click();
      assert.equal(
        await page.locator('[data-global-section="live"]').getAttribute('aria-pressed'),
        'true',
        `"${termo}" deveria abrir a seção Ao vivo`,
      );
    }
    semErros();
  },
);

caso(
  'B10: as configurações do slide reabrem na última aba usada, inclusive depois de recarregar',
  async ({ abrir, semErros }) => {
    const pagina = await abrirEditor(abrir);
    await ocultarEntropia(pagina);
    const dialog = pagina.locator('dialog[data-janela="slide-settings"]');
    const abrirDoSlide = async () => {
      await pagina.locator('#slide-settings-trigger').click();
      await dialog.waitFor({ state: 'visible' });
    };
    const fechar = async () => {
      await dialog.getByRole('button', { name: 'Fechar configurações do slide' }).click();
      await dialog.waitFor({ state: 'hidden' });
    };

    await abrirDoSlide();
    await dialog.locator('[data-slide-section="animation"]').click();
    assert.equal(await dialog.locator('[data-slide-section="animation"]').getAttribute('aria-pressed'), 'true');
    await fechar();

    await abrirDoSlide();
    assert.equal(
      await dialog.locator('[data-slide-section="animation"]').getAttribute('aria-pressed'),
      'true',
      'reabrir precisa voltar na aba Animação',
    );
    await fechar();

    await pagina.evaluate(() => sessionStorage.clear());
    await pagina.reload({ waitUntil: 'networkidle' });
    await pagina.locator('.main-preview .deck-slide').first().waitFor();
    await ocultarEntropia(pagina);
    await abrirDoSlide();
    assert.equal(
      await dialog.locator('[data-slide-section="animation"]').getAttribute('aria-pressed'),
      'true',
      'a aba lembrada não pode depender só da sessão do navegador',
    );
    semErros();
  },
);
