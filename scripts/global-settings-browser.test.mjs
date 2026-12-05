// MEMÓRIA: não remover este import. Use npm test -- scripts/global-settings-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const near = (a, b, epsilon = 1.1) => assert.ok(Math.abs(a - b) <= epsilon, `${a} deveria aproximar ${b}`);
const records = [
  { f: 'nuwell/deck/1', v: 3, t: 'Auditoria isolada das configurações', sw: 1920, sh: 1080 },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Categoria', rodape: 'Rodapé', credito: 'Crédito', cantosRetos: false },
    g: { base: 'center', colunas: [1], linhas: [1], areas: [['title']] },
  },
  { i: 'title', T: 'titulo', d: { titulo: 'Slide de auditoria', subtitulo: 'Configurações reais' } },
  {
    i: 's0000002',
    T: 'slide',
    d: { categoria: 'Categoria', rodape: 'Rodapé', cantosRetos: false },
    g: { base: 'center', colunas: [1], linhas: [1], areas: [['text']] },
  },
  { i: 'text', T: 'texto', d: { texto: 'Segundo slide da auditoria.' } },
];

test(
  'configurações globais: controles reais, palco e recarga em projeto temporário',
  { timeout: 120_000 },
  async (t) => {
    const projectRoot = await mkdtemp(join(tmpdir(), 'nuwell-settings-'));
    await mkdir(join(projectRoot, 'projetos', 'auditoria'), { recursive: true });
    await writeFile(
      join(projectRoot, 'projetos', 'auditoria', 'deck.ndjson'),
      records.map((x) => JSON.stringify(x)).join('\n') + '\n',
    );
    const previousRoot = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = projectRoot;
    let server, browser;
    try {
      server = await createServer({
        root,
        logLevel: 'error',
        server: { host: '127.0.0.1', port: 0, strictPort: false },
      });
      await server.listen();
      const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(origin + '/?projeto=auditoria', { waitUntil: 'networkidle' });
      await page.locator('#main-preview h1').waitFor();
      const dialog = page.locator('dialog[data-janela="global-settings"]');
      const settle = () =>
        page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      async function nav(section) {
        if (!(await dialog.isVisible())) await page.locator('.settings-button').click();
        await page.locator(`[data-global-section="${section}"]`).click();
        await settle();
      }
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
              unit: editor.slideUnit,
              labels: editor.showSlideLabels,
              counter: editor.showSlideCounter,
              collapsed: editor.filmstripCollapsed,
              contentScale: contentScale.value,
              altura: contentScale.alturaAcompanha,
              scroll: presentationNavigation.scrollBeforeAdvance,
              timerEnabled: editor.timerEnabled,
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
        const slider = page.locator('#zoom');
        const track = await slider.boundingBox();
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
        await nav('blocks');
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
        await page.locator('#global-filmstrip').click();
        await settle();
        assert.equal((await state()).collapsed, true);
        assert.equal(await page.locator('.filmstrip-body').isVisible(), false);
        await page.locator('#global-filmstrip').click();
        await settle();
        assert.equal((await state()).collapsed, false);
        const bounds = await page.locator('.mesa-bar').boundingBox();
        assert.ok(bounds.y + bounds.height <= 900.5);
      });
      await t.test('todos os efeitos de transição e velocidade chegam ao estado usado pelo player', async () => {
        await nav('transition');
        const select = page.locator('#global-transition-options select');
        const options = await select.locator('option').evaluateAll((els) => els.map((x) => x.value));
        assert.equal(options.length, 9);
        for (const option of options) {
          await select.selectOption(option);
          assert.equal((await state()).motion.transition, option);
        }
        await page.locator('#slide-transition-speed').fill('1.7');
        assert.equal((await state()).motion.transitionSpeed, 1.7);
      });
      await t.test('modos, aparições, destaques e velocidade da animação estão ligados ao estado real', async () => {
        await nav('animation');
        const mode = page.locator('#global-animation-options select');
        for (const option of ['static', 'reveal', 'spotlight']) {
          await mode.selectOption(option);
          assert.equal((await state()).motion.animation.mode, option);
        }
        await mode.selectOption('reveal');
        const appear = page.locator('#global-animation-appear-style select');
        for (const option of await appear.locator('option').evaluateAll((els) => els.map((x) => x.value))) {
          await appear.selectOption(option);
          assert.equal((await state()).motion.animation.appearStyle, option);
        }
        await mode.selectOption('spotlight');
        const spotlight = page.locator('#global-animation-spotlight-style select');
        for (const option of await spotlight.locator('option').evaluateAll((els) => els.map((x) => x.value))) {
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
          for (const option of await select.locator('option').evaluateAll((els) => els.map((x) => x.value))) {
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
          for (const option of await select.locator('option').evaluateAll((els) => els.map((x) => x.value))) {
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
        await nav('dimensions');
        await page.locator('#project-title').fill('Título atualizado pela auditoria');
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
          assert.equal(
            await page.locator('html').getAttribute('data-accent'),
            expected === 'petroleo' ? null : expected,
          );
        }
      });
      await t.test('fundo e marca da apresentação são ajustáveis, pesquisáveis e persistem', async () => {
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
        await page.waitForFunction(async () => {
          const { presentationSurround } = await import('/src/lib/state/presentationSurround.svelte.ts');
          return Boolean(presentationSurround.image);
        });
        const settings = await state();
        assert.deepEqual(settings.surround, {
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
          const dialog = document.querySelector('#presentation-dialog'),
            mark = dialog.querySelector('.presentation-surround-image img');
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
      assert.deepEqual(errors, [], 'sem exceções de execução ao percorrer controles');
    } finally {
      await browser?.close();
      await server?.close();
      if (previousRoot === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = previousRoot;
      await rm(projectRoot, { recursive: true, force: true });
    }
  },
);
