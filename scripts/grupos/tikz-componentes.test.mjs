// TikZ: DeckSlide (próprio, TeX, raster, exportação) e vista 3D interativa, em fixtures estáticos.
// Use: TEST_CONCURRENCY=1 npm test -- scripts/grupos/tikz-componentes.test.mjs
import { before } from 'node:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarGrupo, assert } from './grupo.mjs';
import { aguardarAssentar } from '../lib/aguardar.mjs';
import { naBancada } from './tikz-bancada.mjs';
import { ensureTikzCore } from '../lib/tikz-test-fixture.mjs';

const grupo = criarGrupo('tikz-componentes', {});
before(ensureTikzCore);
// Pausas de propósito para provar AUSÊNCIA de efeito em cada janela observada.
const PAUSA_PROVA_SEM_EFEITO_INTERATIVO_MS = 160;
const PAUSA_PROVA_SEM_RENDER_CONTINUO_MS = 250;
const PAUSA_PROVA_SEM_RENDER_FORA_DE_VISTA_MS = 100;
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/j3sAAAAASUVORK5CYII=';

grupo.caso('DeckSlide integra TikZ próprio, fallback raster/TeX e preparação para exportar', async () => {
  await naBancada(grupo, { viewport: { width: 1200, height: 900 } }, async ({ page, origin, erros: pageErrors }) => {
    await page.goto(origin + '/scripts/grupos/tikz-integracao-fixture.html');
    const own = (name) => page.locator(`[data-case="${name}"] .tikz-figure`);
    await Promise.all(
      ['model-only', 'forced-own', 'auto-off', 'library-fallback', 'source-race'].map((name) =>
        own(name).waitFor({ state: 'visible', timeout: 20_000 }),
      ),
    );
    await Promise.all(
      ['model-only', 'forced-own', 'auto-off', 'library-fallback'].map((name) =>
        own(name).waitFor({ state: 'attached' }),
      ),
    );
    await page.evaluate(() => window.__prepararExportacao());
    const states = await page.locator('.tikz-figure').evaluateAll((figures) =>
      figures.map((figure) => ({
        label: figure.getAttribute('aria-label'),
        state: figure.getAttribute('data-state'),
        message: figure.querySelector('.tikz-figure__error')?.textContent,
      })),
    );
    assert.ok(
      states.filter((figure) => figure.label !== 'figura-7').every((figure) => figure.state === 'ready'),
      JSON.stringify({ states, pageErrors }),
    );

    assert.equal(
      await own('model-only').locator('.tikz-figure__own-image .tikz-svg-2d').count(),
      1,
      'modelo-only renders with global own engine disabled',
    );
    assert.equal(
      await own('forced-own').locator('.tikz-figure__own-image .tikz-svg-2d').count(),
      1,
      'forced own engine generates SVG, including math labels',
    );
    assert.equal(
      await own('3d-export').locator('.tikz-figure__own-image img').count(),
      1,
      'export preparation mounts and renders a 3D TikZ figure below the viewport',
    );
    assert.equal(await own('auto-off').locator('svg').count(), 1, 'auto uses TeX while own engine is disabled');
    await page.evaluate(() => window.__habilitarAutoOn());
    await own('auto-on').waitFor({ state: 'visible' });
    await page.waitForFunction(
      () => document.querySelector('[data-case="auto-on"] .tikz-figure')?.getAttribute('data-state') === 'ready',
      null,
      { timeout: 60_000 },
    );
    assert.equal(
      await own('auto-on').locator('.tikz-figure__own-image .tikz-svg-2d').count(),
      1,
      'auto uses own SVG after enabling its global flag',
    );
    assert.equal(await own('library-fallback').locator('svg').count(), 1, 'TeX library fallback renders SVG');
    assert.equal(await page.locator('[data-case="raster-conflict"] .figure-media img').getAttribute('src'), png);
    assert.equal(
      await page.locator('[data-case="raster-conflict"] .tikz-figure').count(),
      0,
      'raster edit wins over model/source',
    );
    assert.ok(
      await page
        .locator('[data-case="model-only"] .tikz-figure')
        .evaluate((element) => element.classList.contains('grow')),
    );

    await page.evaluate(() => window.__mostrarPresentation3d());
    const presentationCase = page.locator('[data-case="presentation-3d"]');
    await presentationCase.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.__prepararPresentation3d());
    const presentationSurface = presentationCase.locator('.figura-tikz-propria');
    await presentationSurface.waitFor({ state: 'visible', timeout: 20_000 });
    assert.equal(
      await presentationSurface.getAttribute('role'),
      'group',
      'DeckSlide enables interactive 3D for presentation',
    );
    const initialView = await presentationSurface.locator('img').getAttribute('src');
    const bounds = await presentationSurface.boundingBox();
    assert.ok(bounds);
    // A moldura é aparada ao desenho: numa figura pequena o botão "Restaurar vista"
    // (canto inferior direito) alcança o centro. O arraste começa no quarto superior esquerdo.
    const origem = { x: bounds.x + bounds.width / 4, y: bounds.y + bounds.height / 4 };
    await page.mouse.move(origem.x, origem.y);
    await page.mouse.down();
    await page.mouse.move(origem.x + 70, origem.y + 24, { steps: 4 });
    await page.mouse.up();
    await page.waitForFunction(
      (previous) =>
        document.querySelector('[data-case="presentation-3d"] .figura-tikz-propria img')?.getAttribute('src') !==
        previous,
      initialView,
      { timeout: 15_000 },
    );
    const draggedView = await presentationSurface.locator('img').getAttribute('src');
    await page.evaluate(() => window.__prepararPresentation3d());
    const exportedView = await presentationSurface.locator('img').getAttribute('src');
    const similarity = await page.evaluate(
      async ([before, after]) => {
        const load = (src) =>
          new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = reject;
            image.src = src;
          });
        const [a, b] = await Promise.all([load(before), load(after)]);
        const width = Math.min(a.naturalWidth, b.naturalWidth),
          height = Math.min(a.naturalHeight, b.naturalHeight);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.drawImage(a, 0, 0, width, height);
        const pixelsA = context.getImageData(0, 0, width, height).data;
        context.clearRect(0, 0, width, height);
        context.drawImage(b, 0, 0, width, height);
        const pixelsB = context.getImageData(0, 0, width, height).data;
        let total = 0;
        for (let i = 0; i < pixelsA.length; i += 4)
          total +=
            Math.abs(pixelsA[i] - pixelsB[i]) +
            Math.abs(pixelsA[i + 1] - pixelsB[i + 1]) +
            Math.abs(pixelsA[i + 2] - pixelsB[i + 2]);
        return total / (width * height * 3);
      },
      [draggedView, exportedView],
    );
    assert.ok(
      similarity < 4,
      `export preserves temporary 3D camera immediately after drag (mean pixel delta ${similarity})`,
    );

    const larguraAnterior = parseFloat(await own('source-race').locator('svg').getAttribute('width'));
    await page.evaluate(() => window.__mudarFonteRace());
    await page.evaluate(() => window.__prepararRace());
    assert.equal(await own('source-race').getAttribute('data-state'), 'ready');
    const raceMarkup = await own('source-race')
      .locator('svg')
      .evaluate((svg) => svg.outerHTML);
    const larguraFinal = parseFloat(await own('source-race').locator('svg').getAttribute('width'));
    assert.ok(
      larguraFinal > larguraAnterior,
      `final source should replace the earlier render (${larguraAnterior} → ${larguraFinal})`,
    );
    assert.ok(raceMarkup.includes('data-tikzjax-theme-normalized="true"'));
    const larguraCaixaAntes = (await page.locator('[data-case="model-only"] .figure-media').boundingBox())?.width;
    await page.evaluate(() => window.__mudarZoom());
    await page.setViewportSize({ width: 900, height: 700 });
    const larguraCaixaDepois = (await page.locator('[data-case="model-only"] .figure-media').boundingBox())?.width;
    assert.ok(
      larguraCaixaAntes && larguraCaixaDepois && larguraCaixaDepois < larguraCaixaAntes,
      `figure geometry responds to viewport resize (${larguraCaixaAntes} → ${larguraCaixaDepois})`,
    );
    assert.ok(await presentationSurface.getAttribute('role'), '3D presentation remains interactive after zoom');
    assert.notEqual(draggedView, initialView, '3D drag changes only the rendered PNG');
    assert.deepEqual(pageErrors, []);
  });
});

grupo.caso('vista 3D: arraste, teclado, suspensão fora de vista, resultado obsoleto e foco', async () => {
  const opcoes = { viewport: { width: 1280, height: 760 }, deviceScaleFactor: 1 };
  await naBancada(grupo, opcoes, async ({ page, origin, erros: pageErrors }) => {
    await page.goto(origin + '/scripts/grupos/tikz-vista-fixture.html');
    const img = page.locator('.preview.desktop img');
    await img.waitFor({ timeout: 30000 });
    await page.waitForFunction(() => window.__estado?.().quadros >= 1, null, { timeout: 30000 });
    await page.waitForFunction(() => document.querySelector('.preview.desktop img')?.naturalWidth > 0, null, {
      timeout: 30000,
    });
    const originalSrc = await img.getAttribute('src');
    const beforeModel = await page.evaluate(() => JSON.stringify(window.__figura));
    const beforeCallbacks = await page.evaluate(() => window.__callbacks());
    const frameBox = await page.locator('.preview.desktop .figura-tikz-propria').boundingBox();
    await page.mouse.move(frameBox.x + frameBox.width * 0.45, frameBox.y + frameBox.height * 0.45);
    await page.mouse.down();
    await page.mouse.move(frameBox.x + frameBox.width * 0.7, frameBox.y + frameBox.height * 0.62, { steps: 5 });
    await page.mouse.up();
    await page.waitForFunction((src) => document.querySelector('.preview.desktop img')?.src !== src, originalSrc, {
      timeout: 10000,
    });
    await page.waitForFunction(
      (base) => window.__callbacks?.() > base && window.__resolucoes?.().at(-1) === 2,
      beforeCallbacks,
      { timeout: 10000 },
    );
    const rotatedSrc = await img.getAttribute('src');
    assert.notEqual(rotatedSrc, originalSrc, 'drag must produce a different PNG');
    assert.equal(
      await page.evaluate(() => JSON.stringify(window.__figura)),
      beforeModel,
      'temporary camera must not mutate the model',
    );
    assert.ok(await page.evaluate(() => document.querySelector('.preview.desktop img')?.alt === 'Eixos no espaço'));
    assert.ok(
      await page
        .locator('.preview.desktop img')
        .evaluate((node) => node.decoding === 'async' && node.naturalWidth > 0 && node.naturalHeight > 0),
    );
    assert.equal(
      await page.evaluate(() => window.__eventosPai()),
      0,
      'active pointer gesture must not bubble to parent',
    );
    await page.locator('.preview.desktop .figura-tikz-propria').focus();
    const callbacksBeforeArrow = await page.evaluate(() => window.__callbacks());
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction((src) => document.querySelector('.preview.desktop img')?.src !== src, rotatedSrc, {
      timeout: 10000,
    });
    await page.waitForFunction(
      (base) => window.__callbacks?.() > base && window.__resolucoes?.().at(-1) === 2,
      callbacksBeforeArrow,
      { timeout: 10000 },
    );
    const keySrc = await img.getAttribute('src');
    assert.notEqual(keySrc, rotatedSrc, 'arrow keys must rotate');
    assert.equal(
      await page.evaluate(() => window.__eventosPai()),
      0,
      'active arrow keys must not reach presentation handler',
    );
    const callbacksBeforeHome = await page.evaluate(() => window.__callbacks());
    await page.keyboard.press('Home');
    await page.waitForFunction(
      (base) => window.__callbacks?.() > base && window.__resolucoes?.().at(-1) === 2,
      callbacksBeforeHome,
      { timeout: 10000 },
    );
    assert.deepEqual(
      await page.evaluate(() => window.__cameras().at(-1)),
      { posicao: [5, -7, 6], alvo: [0, 0, 0], cima: [0, 0, 1] },
      'Home must restore original camera',
    );
    assert.notEqual(await img.getAttribute('src'), rotatedSrc, 'Home must produce the original view PNG');

    await page.locator('#toggle').click();
    const passiveSource = await img.getAttribute('src');
    const passiveFrame = await page.evaluate(() => window.__estado().quadros);
    const passiveBox = await page.locator('.preview.desktop .figura-tikz-propria').boundingBox();
    await page.mouse.move(passiveBox.x + passiveBox.width * 0.4, passiveBox.y + passiveBox.height * 0.4);
    await page.mouse.down();
    await page.mouse.move(passiveBox.x + passiveBox.width * 0.7, passiveBox.y + passiveBox.height * 0.65, { steps: 4 });
    await page.mouse.up();
    await page.locator('.preview.desktop .figura-tikz-propria').focus();
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(PAUSA_PROVA_SEM_EFEITO_INTERATIVO_MS);
    assert.equal(await img.getAttribute('src'), passiveSource, 'interactive=false must ignore pointer and keys');
    assert.equal(await page.evaluate(() => window.__estado().quadros), passiveFrame, 'interactive=false must not draw');
    await page.locator('#toggle').click();

    const stillFrame = await page.evaluate(() => window.__estado().quadros);
    await page.waitForTimeout(PAUSA_PROVA_SEM_RENDER_CONTINUO_MS);
    assert.equal(
      await page.evaluate(() => window.__estado().quadros),
      stillFrame,
      'idle component must not continuously render',
    );
    await page.locator('#hide').click();
    const hiddenFrame = await page.evaluate(() => window.__estado().quadros);
    await page.waitForTimeout(PAUSA_PROVA_SEM_RENDER_FORA_DE_VISTA_MS);
    assert.equal(
      await page.evaluate(() => window.__estado().quadros),
      hiddenFrame,
      'out-of-view component must suspend rendering',
    );
    await page.locator('#hide').click();

    await aguardarAssentar(page, { alvo: '.preview.desktop' });
    const callbacksBeforeRace = await page.evaluate(() => window.__callbacks());
    await page.evaluate(() => window.__raceFigura());
    await page.waitForFunction(
      () =>
        window.__pngEntrada?.().includes('data:image/png') &&
        window.__figura?.elementos?.[2]?.trechos?.[0]?.pontos?.[0]?.[2] === 3.4,
    );
    await page.waitForFunction(
      () => document.querySelector('.preview.desktop img')?.src === window.__pngEntrada(),
      null,
      { timeout: 10000 },
    );
    const callbacksAfterRace = await page.evaluate(() => window.__callbacks());
    const raceMarks = await page.evaluate((from) => window.__marcacoes().slice(from), callbacksBeforeRace);
    assert.equal(
      callbacksAfterRace,
      callbacksBeforeRace,
      'obsolete in-flight result must not call onimagem after model changes: ' + JSON.stringify(raceMarks),
    );
    assert.equal(
      await page.evaluate(() => JSON.stringify(window.__figura.camera.posicao)),
      JSON.stringify([5, -7, 6]),
      'replacement prop must remain authoritative',
    );

    const focus = page.locator('.preview.desktop .figura-tikz-propria');
    await page.locator('#replace').focus();
    await page.keyboard.press('Tab');
    assert.equal(
      await focus.evaluate((node) => node === document.activeElement),
      true,
      'Tab must reach the interactive frame',
    );
    const ring = await focus.evaluate(
      (node) => getComputedStyle(node).outlineStyle !== 'none' && parseFloat(getComputedStyle(node).outlineWidth) > 0,
    );
    assert.ok(ring, 'interactive frame needs a visible keyboard focus ring');
    const desktop = join(tmpdir(), 'tikz-grupo-vista.png');
    await page.screenshot({ path: desktop, fullPage: true });
    await page.setViewportSize({ width: 430, height: 900 });
    await page.screenshot({ path: join(tmpdir(), 'tikz-grupo-vista-mobile.png'), fullPage: true });
    assert.deepEqual(pageErrors, []);
  });
});
