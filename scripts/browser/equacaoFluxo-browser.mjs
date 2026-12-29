// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.equacao-fluxo-${process.pid}`;
let server;
let browser;

try {
  const links = (await readFile(`${root}index.html`, 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  await writeFile(
    `${root}${fixture}.svelte`,
    `<script lang="ts">
import BlockStudioDialog from '/src/lib/block-studio/BlockStudioDialog.svelte';
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
import { estadoEstudio } from '/src/lib/state/editorStudio.svelte';
import { sessaoEstudio } from '/src/lib/block-studio/sessao.svelte';
import { editor } from '/src/lib/state/editor.svelte';
const blocks = [
  { id: 'eq', type: 'equacao', data: { latex: 'y=x^2', legenda: 'Expressão original', tamanho: 32, alinhamento: 'center', grafico: { ativo: false } } },
  { id: 'eq-neighbor', type: 'equacao', data: { latex: 'y=\\cos(x)', legenda: 'Equação vizinha', grafico: { ativo: false } } },
];
const source = editor.slides[0];
editor.slides = [{ ...source, id: 1, layout: 'coluna', category: 'Teste', number: '01', footer: 'Rodapé', blocks, grid: { colunas: [1], linhas: [1, 1], areas: [['eq'], ['eq-neighbor']] } }];
editor.active = 0;
editor.title = 'Fluxo de equação';
if (!estadoEstudio.abrir(1, 'eq')) throw new Error('Não foi possível abrir a sessão de fixture.');
estadoEstudio.ferramentaAtiva = 'plot';
window.eqSession = sessaoEstudio;
window.eqEditor = editor;
window.eqStudio = estadoEstudio;
</script>
<BlockStudioDialog />
<section class="original-outside-dialog" aria-label="Slide original fora do diálogo">
  <DeckSlide slide={editor.slides[0]} skeleton={false} ariaHidden unlabelled />
</section>
<style>.original-outside-dialog { width: 920px; margin: 24px auto; }</style>`,
  );
  await writeFile(
    `${root}${fixture}.html`,
    `<!doctype html><html><head>${links}</head><body><script type="module">import {mount} from 'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.body});</script></body></html>`,
  );

  server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 980 }, acceptDownloads: true });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/projetos/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.locator('.block-studio-reference[open]').waitFor();

  const graphInDialog = page.locator('.eq-preview .eq-plot .js-plotly-plot');
  const waitForGraph = async (selector = '.eq-preview .eq-plot .js-plotly-plot') => {
    try {
      await page.waitForFunction((target) => {
        const plot = document.querySelector(target);
        const path = plot?.querySelector('.scatterlayer .js-line');
        return Boolean(plot?.data?.length && path && (path.getAttribute('d')?.length ?? 0) > 100);
      }, selector);
    } catch (error) {
      const state = await page.evaluate(() => ({
        active: window.eqSession.rascunho.data.grafico?.ativo,
        tool: window.eqStudio.ferramentaAtiva,
        graphMarkup: document.querySelector('.eq-preview .eq-plot')?.innerHTML?.slice(0, 500),
        statuses: [...document.querySelectorAll('.eq-preview [role="status"]')].map((el) => el.textContent),
      }));
      throw new Error(`${error.message}; graph state: ${JSON.stringify(state)}`, { cause: error });
    }
  };

  // Loading the plot tool is inert until its explicit activation switch is enabled.
  const activeSwitch = page.getByRole('switch', { name: 'Ativar gráfico', exact: true });
  assert.equal(await activeSwitch.getAttribute('aria-checked'), 'false', 'equation graph starts disabled');
  assert.equal(await graphInDialog.count(), 0, 'opening the plot tool does not generate a graph');
  assert.equal(await page.evaluate(() => window.eqSession.rascunho.data.grafico.ativo), false);

  // The graph search term, title, and x-axis language all lead to the plot tool.
  const search = page.getByRole('searchbox');
  for (const query of ['título', 'eixo x', 'gráfico']) {
    await search.fill(query);
    assert.equal(await page.locator('[data-options-open="plot"]').count(), 1, `search "${query}" finds graph settings`);
    assert.equal(await page.locator('[data-options-open="figure"]').count(), 0, 'figure export tool is absent');
    assert.equal(await page.locator('[data-options-open="matrix"]').count(), 0, 'matrix solver tool is absent');
  }
  await search.fill('');
  await page.locator('[data-options-open="plot"]').click();

  await activeSwitch.click();
  assert.equal(await activeSwitch.getAttribute('aria-checked'), 'true');
  await waitForGraph();
  assert.equal(
    await page.evaluate(() => window.eqSession.rascunho.data.grafico.ativo),
    true,
    'activation is part of the equation draft',
  );

  // Other equation tools are unavailable while the graph is active.
  await page.locator('[data-options-back]').click();
  for (const tool of ['latex', 'annotate', 'steps']) {
    assert.equal(
      await page.locator(`[data-options-open="${tool}"]`).isDisabled(),
      true,
      `${tool} is disabled while graph mode is active`,
    );
  }
  assert.equal(await page.locator('[data-options-open="plot"]').isDisabled(), false, 'plot remains accessible');

  // Deactivate, edit the expression, and exercise the native range through a drag gesture.
  await page.locator('[data-options-open="plot"]').click();
  await activeSwitch.click();
  assert.equal(await activeSwitch.getAttribute('aria-checked'), 'false', 'graph can be explicitly deactivated');
  await page.locator('[data-options-back]').click();
  await page.locator('[data-options-open="latex"]').click();
  const expression = page.locator('#eq-latex-source');
  await expression.waitFor();
  await expression.focus();
  await page.evaluate(() => {
    window.originalLatexField = document.querySelector('#eq-latex-source');
  });
  for (const character of ' + x') {
    await expression.pressSequentially(character);
    assert.equal(
      await expression.evaluate((el) => el === document.activeElement && el === window.originalLatexField),
      true,
      'typing retains the same focused textarea',
    );
  }
  assert.match(await expression.inputValue(), /\+ x$/);

  // These controls must change the real MathLive editor, not only stored metadata.
  for (const [label, mode] of [
    ['Texto comum', 'text'],
    ['LaTeX', 'latex'],
    ['Fórmula', 'math'],
  ]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await page.waitForFunction((expected) => document.querySelector('.eq-live math-field')?.mode === expected, mode);
    assert.equal(await page.evaluate(() => window.eqSession.rascunho.data.modoEscrita), mode);
  }

  const size = page.locator('#eq-size');
  await size.waitFor();
  const bounds = await size.boundingBox();
  assert.ok(bounds && bounds.width > 100, 'size slider has a usable drag track');
  await page.mouse.move(bounds.x + bounds.width * 0.12, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.82, bounds.y + bounds.height / 2, { steps: 12 });
  await page.mouse.up();
  const draggedSize = Number(await size.inputValue());
  assert.ok(draggedSize >= 50, `size slider follows a drag, got ${draggedSize}`);
  assert.equal(
    await page.evaluate(() => window.eqSession.rascunho.data.tamanho),
    draggedSize,
    'drag value persists in the draft',
  );

  // The steps slider reveals only the selected prefix of an aligned expression.
  await page.locator('[data-options-back]').click();
  await page.locator('[data-options-open="steps"]').click();
  await page.evaluate(() =>
    window.eqSession.atualizarDados({
      latex: '\\begin{aligned}x &= 1 \\\\ y &= 2 \\\\ z &= 3\\end{aligned}',
      linhasVisiveis: 1,
    }),
  );
  const steps = page.locator('#eq-visible-steps');
  await steps.waitFor();
  assert.equal(await steps.getAttribute('max'), '3', 'step slider range follows the aligned row count');
  const stepMath = page.locator('.eq-step-view .latex-math');
  await page.waitForFunction(() =>
    document.querySelector('.eq-step-view .latex-math')?.getAttribute('data-latex')?.includes('x'),
  );
  assert.doesNotMatch(
    (await stepMath.getAttribute('data-latex')) ?? '',
    /z\s*&=/,
    'first step hides later aligned rows',
  );
  await steps.focus();
  await steps.press('End');
  await page.waitForFunction(() => window.eqSession.rascunho.data.linhasVisiveis === 3);
  assert.match((await stepMath.getAttribute('data-latex')) ?? '', /z\s*&=/, 'last step reveals all aligned rows');
  await steps.press('Home');
  await page.waitForFunction(() => window.eqSession.rascunho.data.linhasVisiveis === 1);
  assert.doesNotMatch(
    (await stepMath.getAttribute('data-latex')) ?? '',
    /z\s*&=/,
    'returning to the first step hides later rows again',
  );
  await page.evaluate(() => window.eqSession.atualizarDados({ latex: 'y=x^2' }));

  // Compare mode replaces the preview in place in both block and slide views.
  const compare = page.locator('[data-host-compare]');
  await compare.click();
  assert.equal(await page.locator('.studio-original').count(), 0, 'comparison does not add a second preview surface');
  assert.equal(
    await page.locator('.generic-preview-content .deck-slide').count(),
    1,
    'block comparison renders the original slide in place',
  );
  const previewCanvas = page.locator('.preview-canvas');
  const canvasBefore = await previewCanvas.boundingBox();
  await compare.click();
  assert.equal(
    await page.locator('.generic-preview-content .deck-slide').count(),
    0,
    'edited equation preview returns in place',
  );
  const canvasAfter = await previewCanvas.boundingBox();
  assert.ok(
    canvasBefore &&
      canvasAfter &&
      Math.abs(canvasBefore.x - canvasAfter.x) < 1 &&
      Math.abs(canvasBefore.y - canvasAfter.y) < 1,
    'preview stays in the same canvas',
  );

  await page.locator('[data-host-view="slide"]').click();
  await compare.click();
  assert.equal(
    await page.locator('.studio-original').count(),
    0,
    'slide comparison does not create a second preview surface',
  );
  assert.equal(
    await page.locator('.generic-preview-content .real-slide-preview .deck-slide').count(),
    1,
    'slide comparison keeps the source slide renderer in place',
  );
  await compare.click();
  assert.equal(
    await page.locator('.generic-preview-content .real-slide-preview .deck-slide').count(),
    1,
    'slide comparison closes without leaving the view',
  );
  await page.locator('[data-host-view="block"]').click();

  // Fit and zoom use the canvas geometry and can return to a fitted state.
  const content = page.locator('.preview-canvas .generic-preview-content');
  const fit = page.locator('[data-host-fit]');
  const initialZoom = await content.evaluate((el) => getComputedStyle(el).zoom);
  await page.getByRole('button', { name: '+' }).click();
  const zoomed = await content.evaluate((el) => getComputedStyle(el).zoom);
  assert.notEqual(zoomed, initialZoom, 'zoom changes the preview canvas scale');
  await fit.click();
  assert.equal(await content.evaluate((el) => getComputedStyle(el).zoom), '1', 'fit resets preview geometry to 100%');

  // Save the same equation block, then verify the regular slide renderer consumes the graph recipe.
  await page.locator('[data-options-back]').click();
  await page.locator('[data-options-open="plot"]').click();
  const graphSwitch = page.getByRole('switch', { name: 'Ativar gráfico', exact: true });
  if ((await graphSwitch.getAttribute('aria-checked')) !== 'true') await graphSwitch.click();
  await waitForGraph();
  const legendAndAxis = await graphInDialog.evaluate((plot) => {
    const legend = plot.querySelector('g.legend')?.getBoundingClientRect();
    const axis = plot.querySelector('.xtitle')?.getBoundingClientRect();
    return {
      x: plot._fullLayout.legend.x,
      y: plot._fullLayout.legend.y,
      orientation: plot._fullLayout.legend.orientation,
      separated: Boolean(legend && axis && legend.bottom + 8 < axis.top),
    };
  });
  assert.deepEqual(
    legendAndAxis,
    { x: 1, y: 1, orientation: 'v', separated: true },
    'legend sits in the upper right and stays clear of the x-axis title',
  );
  const title = page.getByRole('textbox', { name: 'Título do gráfico', exact: true });
  await title.fill('');
  await title.focus();
  await page.evaluate(() => {
    window.originalGraphTitle = document.querySelector('#eq-graph-title');
  });
  for (const character of 'meu titulo $x^2$') {
    await title.pressSequentially(character);
    assert.equal(
      await title.evaluate((el) => el === document.activeElement && el === window.originalGraphTitle),
      true,
      'typing the graph title keeps the original focused input',
    );
  }
  await page.waitForFunction(() => document.querySelector('.equation-plot-title-math .katex'));
  assert.match(
    await page.locator('.equation-plot-title-math .katex').innerText(),
    /x/,
    'math in the graph title is rendered with KaTeX',
  );
  const svgDownloadPromise = page.waitForEvent('download');
  await page.locator('button[data-action="eq-export-svg"]').click();
  const svgDownload = await svgDownloadPromise;
  const svgStream = await svgDownload.createReadStream();
  let downloadedSvg = '';
  for await (const chunk of svgStream) downloadedSvg += chunk.toString();
  assert.match(downloadedSvg, /<g aria-label="meu titulo \$x\^2\$">/, 'SVG download carries the accessible math title');
  const mathOverlay = downloadedSvg.match(/<g aria-label="meu titulo \$x\^2\$">([\s\S]*?)<\/g>/)?.[1] ?? '';
  assert.match(mathOverlay, /<svg[^>]*>[\s\S]*?<path\b/, 'SVG download includes vector paths for the math title');
  assert.doesNotMatch(downloadedSvg, /<foreignObject\b/i, 'SVG export does not rely on foreignObject');

  const pngPromise = page.waitForEvent('download');
  await page.locator('[data-action="eq-export-png"]').click();
  const pngDownload = await pngPromise;
  const pngChunks = [];
  for await (const chunk of await pngDownload.createReadStream()) pngChunks.push(chunk);
  const png = Buffer.concat(pngChunks);
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG button downloads a valid image');
  const titleInk = await page.evaluate(async (encoded) => {
    const image = new Image();
    image.src = `data:image/png;base64,${encoded}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, 36).data;
    let ink = 0;
    for (let i = 0; i < pixels.length; i += 4) if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) < 180) ink++;
    return ink;
  }, png.toString('base64'));
  assert.ok(titleInk > 20, 'PNG title is visibly drawn over the graph background');
  const graphZoom = page.locator('#eq-figure-zoom');
  await graphZoom.waitFor();
  const graphZoomBounds = await graphZoom.boundingBox();
  assert.ok(graphZoomBounds && graphZoomBounds.width > 100, 'figure zoom slider has a usable drag track');
  const canvasBeforeZoom = await page
    .locator('.eq-preview .equation-visualization-canvas')
    .evaluate((el) => getComputedStyle(el).transform);
  await graphZoom.focus();
  await graphZoom.press('End');
  await page.waitForFunction(() => window.eqSession.rascunho.data.grafico.zoom === 200);
  const canvasAfterZoom = await page
    .locator('.eq-preview .equation-visualization-canvas')
    .evaluate((el) => getComputedStyle(el).transform);
  assert.notEqual(canvasAfterZoom, canvasBeforeZoom, 'figure zoom changes the graph canvas geometry');
  await page.getByRole('button', { name: 'Preencher bloco', exact: true }).click();
  assert.equal(await page.evaluate(() => window.eqSession.rascunho.data.grafico.ajuste), 'fill');
  const titleInside = async (selector) => {
    await page.waitForFunction((selector) => {
      const host = document.querySelector(selector);
      const title = host?.querySelector('.equation-plot-title-math');
      if (!host || !title || !title.textContent?.trim()) return false;
      const h = host.getBoundingClientRect(),
        t = title.getBoundingClientRect();
      return t.top >= h.top - 1 && t.bottom <= h.bottom + 1 && t.left >= h.left - 1 && t.right <= h.right + 1;
    }, selector);
  };
  await titleInside('.eq-preview .eq-plot');
  await page.evaluate(() =>
    window.eqSession.atualizarDados({ grafico: { ...window.eqSession.rascunho.data.grafico, zoom: 100 } }),
  );
  await page.waitForFunction(() => {
    const host = document.querySelector('.eq-preview .eq-plot')?.getBoundingClientRect();
    const canvas = document.querySelector('.eq-preview .equation-visualization-canvas')?.getBoundingClientRect();
    return host && canvas && Math.abs(host.height - canvas.height) <= 3 && Math.abs(host.width - canvas.width) <= 3;
  });
  await titleInside('.eq-preview .eq-plot');
  await page.locator('[data-host-view="slide"]').click();
  await waitForGraph('.real-slide-preview .eq-plot .js-plotly-plot');
  await titleInside('.real-slide-preview .eq-plot');
  await page.evaluate(() =>
    window.eqSession.atualizarDados({ grafico: { ...window.eqSession.rascunho.data.grafico, zoom: 200 } }),
  );
  await titleInside('.real-slide-preview .eq-plot');
  await page.locator('[data-host-view="block"]').click();
  await waitForGraph();
  await titleInside('.eq-preview .eq-plot');

  await page.getByRole('button', { name: /aplicar/i }).click();
  await page.locator('.block-studio-reference').waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => window.eqStudio.aberto), false, 'Apply closes the studio after saving');
  assert.equal(await page.evaluate(() => window.eqSession.rascunho), null, 'Apply releases the saved draft');
  await page.waitForFunction(
    () => window.eqEditor.slide.blocks.find((block) => block.id === 'eq')?.data.grafico?.ativo === true,
  );
  assert.equal(
    await page.evaluate(() => window.eqEditor.slide.blocks.length),
    2,
    'apply keeps the original two-block slide',
  );
  assert.equal(
    await page.evaluate(() => window.eqEditor.slide.blocks[0].type),
    'equacao',
    'apply updates the existing equation block',
  );
  assert.equal(
    await page.evaluate(() => window.eqEditor.slide.blocks[0].id),
    'eq',
    'apply preserves the equation block identity',
  );
  assert.equal(
    await page.evaluate(() => window.eqEditor.slide.blocks[1].id),
    'eq-neighbor',
    'the neighboring equation remains intact',
  );

  const persistentGraph = page.locator('.original-outside-dialog .equation-slide-visualization .js-plotly-plot');
  await waitForGraph('.original-outside-dialog .equation-slide-visualization .js-plotly-plot');
  assert.ok(await persistentGraph.count(), 'the regular DeckSlide renderer displays the saved equation graph');
  await titleInside('.original-outside-dialog .equation-slide-visualization');
  assert.equal(await page.evaluate(() => window.eqStudio.abrir(1, 'eq')), true, 'the saved equation can be reopened');
  await page.locator('.block-studio-reference[open]').waitFor();
  assert.equal(
    await page.evaluate(() => window.eqSession.rascunho.data.grafico.titulo),
    'meu titulo $x^2$',
    'reopening keeps the applied graph title',
  );
  assert.equal(
    await page.evaluate(() => window.eqSession.rascunho.data.grafico.zoom),
    200,
    'reopening keeps the applied zoom',
  );
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.locator('.block-studio-reference').waitFor({ state: 'detached' });
  assert.deepEqual(errors, [], 'the flow produces no uncaught browser errors');
  await page.screenshot({ path: '/tmp/equacao-fluxo-browser.png', fullPage: true });
  console.log(
    'PASS: equation graph activation, editing, comparison, fit/zoom, apply, and persistent DeckSlide rendering',
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(`${root}${fixture}${ext}`).catch(() => {})));
}
