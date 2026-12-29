// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.equacao-configuracoes-${process.pid}`;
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
import { uiEquacao } from '/src/lib/block-studio/equacao/ui.svelte';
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
window.eqUI = uiEquacao;
</script>
<BlockStudioDialog />
<section class="original-outside-dialog" aria-label="Slide original fora do diálogo">
  <DeckSlide slide={editor.slides[0]} skeleton={false} ariaHidden unlabelled />
</section>
<style>.original-outside-dialog { width: min(920px, 100%); margin: 24px auto; }</style>`,
  );
  await writeFile(
    `${root}${fixture}.html`,
    `<!doctype html><html><head>${links}</head><body><script type="module">import {mount} from 'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.body});</script></body></html>`,
  );

  server = await createServer({ server: { host: '127.0.0.1', port: 0, watch: { ignored: ['**/.equacao-*'] } } });
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
    args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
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

  const plotSelector = '.eq-preview .eq-plot .js-plotly-plot';
  const waitPlot = async () =>
    page.waitForFunction(
      () => window.eqUI.pronto && document.querySelector('.eq-preview .js-plotly-plot')?.data?.length,
    );
  const checkPlot = async (condition) =>
    page
      .waitForFunction(
        ({ selector, source }) => {
          const plot = document.querySelector(selector);
          return window.eqUI.pronto && plot && new Function('plot', `return (${source})(plot)`)(plot);
        },
        { selector: plotSelector, source: condition.toString() },
      )
      .catch(async (error) => {
        const state = await page.evaluate(() => ({
          ready: window.eqUI.pronto,
          error: window.eqUI.erro,
          options: window.eqSession.rascunho?.data.grafico?.opcoes,
          axis: document.querySelector('.eq-preview .js-plotly-plot')?.layout?.yaxis,
        }));
        throw new Error(`${error.message}; ${condition}; ${JSON.stringify(state)}`);
      });
  await page.getByRole('switch', { name: 'Ativar gráfico', exact: true }).click();
  await waitPlot();
  assert.equal(await page.locator('#eq-legend-position').inputValue(), 'top-right');
  await page.locator('#eq-legend-position').selectOption('bottom');
  await checkPlot((p) => p.layout.legend.orientation === 'h' && p.layout.legend.yref === 'container');
  assert.equal(
    await page.locator(plotSelector).evaluate((p) => {
      const legend = p.querySelector('g.legend').getBoundingClientRect();
      const title = p.querySelector('.xtitle').getBoundingClientRect();
      return legend.top >= title.bottom + 4;
    }),
    true,
    'bottom legend reserves room for the x-axis title',
  );
  await page.locator('#eq-legend-position').selectOption('top-left');
  await checkPlot((p) => p.layout.legend.x === 0 && p.layout.legend.y === 1);
  const seriesKey = await page.evaluate(() => window.eqUI.series[0].key);
  const curve = page.locator('.eq-series').first();
  const curveColors = curve.locator('.shared-color-control');
  assert.equal(
    await curveColors.locator('[data-color-control-value]').count(),
    5,
    'curve uses shared accent suggestions',
  );
  const preset = await curveColors
    .locator('[data-color-control-value]')
    .nth(1)
    .getAttribute('data-color-control-value');
  await curveColors.locator('[data-color-control-value]').nth(1).click();
  await checkPlot((p) => /^#[\da-f]{6}$/i.test(p.data[0].line.color));
  await page.waitForFunction(
    ({ key, expected }) => window.eqSession.rascunho.data.grafico.opcoes.seriesStyles[key].color === expected,
    { key: seriesKey, expected: preset },
  );
  await page.waitForFunction(() => Boolean(window.NuwellStudioColors));
  await curveColors.locator('input[type=color]').click();
  const picker = page.locator('[data-nuwell-color-picker]');
  await picker.locator('[data-ncp="hex"]').fill('#d95f02');
  await checkPlot((p) => p.data[0].line.color === '#d95f02');
  assert.equal(await picker.count(), 1, 'redrawing curve retains the picker');
  await page.screenshot({ path: '/tmp/equacao-cor-curva.png' });
  await page.keyboard.press('Escape');
  await curve.locator('select').selectOption('dot');
  await checkPlot((p) => p.data[0].line.dash === 'dot');
  const width = curve.locator('input[type=range]');
  await width.focus();
  await width.press('End');
  await checkPlot((p) => p.data[0].line.width === 8);
  await curve.getByRole('switch', { name: /^Marcadores:/ }).click();
  await checkPlot((p) => p.data[0].mode.includes('markers'));
  await curve.getByRole('switch', { name: /^Visível:/ }).click();
  await checkPlot((p) => p.data[0].visible === false);
  await curve.getByRole('switch', { name: /^Visível:/ }).click();
  await checkPlot((p) => p.data[0].visible === true);

  const axisName = page.getByRole('textbox', { name: 'Nome do eixo X', exact: true });
  await axisName.focus();
  for (const char of 'Tempo') {
    await axisName.pressSequentially(char);
    assert.equal(
      await axisName.evaluate((el) => el === document.activeElement),
      true,
      'axis-title typing retains focus',
    );
  }
  await page.getByRole('textbox', { name: 'Unidade do eixo X', exact: true }).fill('s');
  await checkPlot((p) => p.layout.xaxis.title.text === 'Tempo (s)');
  await page.locator('#eq-hover-mode').selectOption('none');
  await checkPlot((p) => p.layout.hovermode === false);
  await page.locator('#eq-hover-precision').selectOption('3');
  await checkPlot((p) => p.layout.xaxis.hoverformat === '.3f');
  const precisionSelect = page.locator('#eq-hover-precision');
  for (const [value, text] of [
    ['0', '0 casas decimais'],
    ['1', '1 casa decimal'],
    ['auto', 'Automática'],
    ['3', '3 casas decimais'],
  ]) {
    await precisionSelect.selectOption(value);
    await checkPlot((p) => Boolean(p.data.length));
    assert.equal(
      await precisionSelect.evaluate((el) => el.selectedOptions[0]?.textContent),
      text,
      'precision selection stays visible after state updates',
    );
  }
  const colors = await precisionSelect.evaluate((el) => {
    const parent = el.parentElement;
    parent.style.color = '#ffffff';
    parent.style.webkitTextFillColor = 'transparent';
    const result = {
      color: getComputedStyle(el).color,
      fill: getComputedStyle(el).webkitTextFillColor,
      expected: getComputedStyle(el.closest('.eq-option-field')).color,
      option: getComputedStyle(el.selectedOptions[0]).color,
    };
    parent.style.removeProperty('color');
    parent.style.removeProperty('-webkit-text-fill-color');
    return result;
  });
  assert.equal(colors.color, colors.expected, 'select text uses the explicit interface text token');
  assert.equal(colors.fill, colors.expected, 'select text is resilient to inherited transparent text fill');
  assert.equal(colors.option, colors.expected, 'popup options have their own readable text color');
  const disabledColors = await precisionSelect.evaluate((el) => {
    el.disabled = true;
    const style = getComputedStyle(el);
    const result = { color: style.color, fill: style.webkitTextFillColor, opacity: style.opacity };
    el.disabled = false;
    return result;
  });
  assert.equal(disabledColors.fill, disabledColors.color, 'disabled text retains a visible fill');
  assert.equal(disabledColors.opacity, '1', 'disabled selects avoid compounded opacity');
  await page.emulateMedia({ forcedColors: 'active' });
  const forcedColors = await precisionSelect.evaluate((el) => ({
    color: getComputedStyle(el).color,
    background: getComputedStyle(el).backgroundColor,
  }));
  assert.notEqual(
    forcedColors.color,
    forcedColors.background,
    'high contrast mode keeps select text distinct from its background',
  );
  await page.emulateMedia({ forcedColors: 'none' });

  await page.locator('#eq-drag-mode').selectOption('pan');
  await checkPlot((p) => p.layout.dragmode === 'pan');
  const rangeBefore = await page.locator(plotSelector).evaluate((p) => [...p._fullLayout.xaxis.range]);
  await page.locator(plotSelector).evaluate(async (p) => {
    await window.Plotly.relayout(p, { 'xaxis.range': [2, 3] });
  });
  await page.getByRole('button', { name: 'Restaurar vista', exact: true }).click();
  await checkPlot((p) => p._fullLayout.xaxis.range[0] !== 2 || p._fullLayout.xaxis.range[1] !== 3);
  assert.deepEqual(
    await page.locator(plotSelector).evaluate((p) => p._fullLayout.xaxis.range),
    rangeBefore,
    'reset restores the applied range',
  );
  assert.equal(
    await page.locator(plotSelector).evaluate((p) => p.data[0].line.color),
    '#d95f02',
    'reset preserves curve appearance',
  );

  await page.locator('#eq-scale-Y').selectOption('log');
  await checkPlot((p) => p.layout.yaxis.type === 'log' && p._fullLayout.yaxis.range.every(Number.isFinite));
  await page.locator('#eq-config-windowYMin').fill('-1');
  await page.waitForFunction(() => window.eqUI.erro.includes('positivos'));
  assert.equal(
    await page.getByRole('button', { name: 'Aplicar', exact: true }).isDisabled(),
    true,
    'invalid logarithmic limits cannot be applied',
  );
  await page.locator('#eq-config-windowYMin').fill('0.1');
  await checkPlot((p) => p.layout.yaxis.type === 'log' && Math.abs(p.layout.yaxis.range[0] + 1) < 0.0001);
  await page.locator('#eq-scale-Y').selectOption('linear');
  await checkPlot((p) => p.layout.yaxis.type === 'linear' && p._fullLayout.yaxis.range[1] > 10);

  await page.getByRole('textbox', { name: 'Título do gráfico', exact: true }).fill('Curva $x^2$');
  await page.evaluate(() => {
    window.figureBeforeExportOptions = document.querySelector('.eq-preview .js-plotly-plot');
  });
  await page.locator('#eq-export-scale').selectOption('2');
  assert.equal(
    await page.locator('#eq-export-scale').evaluate((el) => el.selectedOptions[0]?.textContent),
    'Alta (2×)',
    'resolution selection stays visible',
  );
  await page.locator('#eq-export-background').selectOption('transparent');
  await waitPlot();
  assert.equal(
    await page.evaluate(
      () => window.figureBeforeExportOptions === document.querySelector('.eq-preview .js-plotly-plot'),
    ),
    true,
    'export options preserve the live chart and its view',
  );
  const bg = await page.locator(plotSelector).evaluate((p) => p.layout.paper_bgcolor);
  const downloadPromise = page.waitForEvent('download');
  await page.locator('[data-action="eq-export-png"]').click();
  const download = await downloadPromise;
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const bytes = Buffer.concat(chunks);
  assert.equal(bytes.readUInt32BE(16), 1280);
  assert.equal(bytes.readUInt32BE(20), 800);
  const alpha = await page.evaluate(async (encoded) => {
    const img = new Image();
    img.src = `data:image/png;base64,${encoded}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, 1, 1).data[3];
  }, bytes.toString('base64'));
  assert.equal(alpha, 0, 'transparent PNG keeps alpha');
  assert.equal(
    await page.locator(plotSelector).evaluate((p) => p.layout.paper_bgcolor),
    bg,
    'export restores the live background',
  );
  await page.locator('#eq-export-background').selectOption('white');
  await waitPlot();
  const whitePromise = page.waitForEvent('download');
  await page.locator('[data-action="eq-export-png"]').click();
  const whiteDownload = await whitePromise;
  const whiteChunks = [];
  for await (const chunk of await whiteDownload.createReadStream()) whiteChunks.push(chunk);
  const whitePixel = await page.evaluate(async (encoded) => {
    const img = new Image();
    img.src = `data:image/png;base64,${encoded}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return [...ctx.getImageData(0, 0, 1, 1).data];
  }, Buffer.concat(whiteChunks).toString('base64'));
  assert.deepEqual(whitePixel, [255, 255, 255, 255], 'white export has an opaque white background');

  await page.getByRole('textbox', { name: /Descrição da figura/ }).fill('Parábola com tempo no eixo horizontal');
  await waitPlot();
  await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await page.locator('.block-studio-reference').waitFor({ state: 'detached' });
  const saved = await page.evaluate(() => window.eqEditor.slide.blocks[0].data.grafico.opcoes);
  assert.equal(saved.legendPosition, 'top-left');
  assert.equal(saved.axisXUnit, 's');
  assert.equal(saved.seriesStyles[seriesKey].color, '#d95f02');
  assert.equal(saved.exportScale, 2);
  await page.waitForFunction(
    () =>
      document.querySelector('.original-outside-dialog .equation-slide-visualization')?.getAttribute('aria-label') ===
      'Parábola com tempo no eixo horizontal',
  );
  await page.evaluate(() => {
    window.eqStudio.abrir(1, 'eq');
    window.eqStudio.ferramentaAtiva = 'plot';
  });
  await waitPlot();
  assert.equal(await page.locator('#eq-legend-position').inputValue(), 'top-left');
  assert.equal(await page.getByRole('textbox', { name: 'Nome do eixo X', exact: true }).inputValue(), 'Tempo');
  assert.equal(
    await precisionSelect.evaluate((el) => el.selectedOptions[0]?.textContent),
    '3 casas decimais',
    'saved precision is displayed on reopening',
  );
  assert.equal(
    await page.locator('#eq-export-scale').evaluate((el) => el.selectedOptions[0]?.textContent),
    'Alta (2×)',
    'saved resolution is displayed on reopening',
  );
  await precisionSelect.scrollIntoViewIfNeeded();
  await page.screenshot({ path: '/tmp/equacao-dropdown-texto.png' });
  await page.locator('#eq-legend-position').scrollIntoViewIfNeeded();
  await page.screenshot({ path: '/tmp/equacao-configuracoes-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 620, height: 900 });
  await page.locator('#eq-legend-position').scrollIntoViewIfNeeded();
  assert.equal(
    await page
      .getByRole('switch', { name: 'Mostrar legenda', exact: true })
      .evaluate((el) => getComputedStyle(el).height),
    '20px',
    'mobile switches keep the shared geometry',
  );
  await page.screenshot({ path: '/tmp/equacao-configuracoes-mobile.png', fullPage: true });
  assert.equal(
    await page.locator('.eq-advanced-options').evaluate((el) => {
      const panel = el.closest('aside').getBoundingClientRect();
      return [...el.querySelectorAll('input,select,textarea')].every((field) => {
        const rect = field.getBoundingClientRect();
        return rect.left >= panel.left && rect.right <= panel.right;
      });
    }),
    true,
    'advanced controls fit inside the narrow sidebar',
  );
  await page.setViewportSize({ width: 1280, height: 980 });

  await page.evaluate(() =>
    window.eqSession.atualizarDados({ latex: 'z=x^2+y^2', grafico: { ativo: true, familia: 'surface_3d' } }),
  );
  await page.locator('#eq-camera-view').waitFor();
  await waitPlot();
  assert.equal(await page.locator('.eq-series').count(), 0, 'surfaces do not expose curve styles');
  await page.locator('#eq-camera-view').selectOption('top');
  await checkPlot((p) => p.layout.scene.camera.eye.z === 2.5 && p.layout.scene.camera.eye.x === 0);
  await page.getByRole('textbox', { name: 'Nome do eixo Z', exact: true }).fill('Altura');
  await page.getByRole('textbox', { name: 'Unidade do eixo Z', exact: true }).fill('m');
  await checkPlot((p) => p.layout.scene.zaxis.title.text === 'Altura (m)');
  await page
    .locator(plotSelector)
    .evaluate((p) => window.Plotly.relayout(p, { 'scene.camera.eye': { x: 1, y: 1, z: 1 } }));
  await page.getByRole('button', { name: 'Restaurar vista', exact: true }).click();
  await checkPlot((p) => p.layout.scene.camera.eye.z === 2.5);

  await page.evaluate(() =>
    window.eqSession.atualizarDados({
      latex: 'F(x,y)=(-y,x)',
      grafico: { ativo: true, familia: 'vector_field_2d', opcoes: { exportScale: 2 } },
    }),
  );
  await page.waitForFunction(() => window.eqUI.pronto && window.eqUI.campo);
  assert.equal(
    await page.locator('#eq-export-background').count(),
    0,
    'canvas does not offer unsupported transparency',
  );
  assert.equal(await page.locator('#eq-legend-position').count(), 0, 'canvas does not offer Plotly legend placement');
  assert.equal(
    await page.getByRole('switch', { name: /Mostrar legenda/i }).count(),
    0,
    'canvas does not expose an unimplemented legend toggle',
  );
  assert.equal(await page.locator('#eq-scale-X').count(), 0, 'canvas does not offer unsupported logarithmic axes');
  await page.getByRole('button', { name: 'Restaurar vista', exact: true }).click();
  await page.evaluate(() => {
    window.fieldBeforeExportOptions = document.querySelector('.equation-field-host canvas');
  });
  await page.locator('#eq-export-scale').selectOption('1');
  await page.locator('#eq-export-scale').selectOption('2');
  await page.getByRole('textbox', { name: /Descrição da figura/ }).fill('Campo de vetores');
  assert.equal(
    await page.evaluate(
      () => window.fieldBeforeExportOptions === document.querySelector('.equation-field-host canvas'),
    ),
    true,
    'export preferences and description preserve the animated field and trajectories',
  );
  const canvasDownloadPromise = page.waitForEvent('download');
  await page.locator('[data-action="eq-export-png"]').click();
  const canvasDownload = await canvasDownloadPromise;
  const canvasChunks = [];
  for await (const chunk of await canvasDownload.createReadStream()) canvasChunks.push(chunk);
  assert.equal(Buffer.concat(canvasChunks).readUInt32BE(16), 1280, 'canvas PNG supports the same resolution setting');
  assert.deepEqual(errors, [], 'new configurations produce no uncaught browser errors');
  console.log(
    'PASS: legend, curve appearance, axes/log validation, hover, view reset, 3D cameras, exports, persistence and contextual canvas controls',
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(`${root}${fixture}${ext}`).catch(() => {})));
}
