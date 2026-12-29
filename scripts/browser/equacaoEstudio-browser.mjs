// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.equacao-estudio-${process.pid}`;
let server;
let browser;

try {
  const links = (await readFile(`${root}index.html`, 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  await writeFile(
    `${root}${fixture}.svelte`,
    `<script lang="ts">
import BlockStudioDialog from '/src/lib/block-studio/BlockStudioDialog.svelte';
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
import PresentationDialog from '/src/lib/components/PresentationDialog.svelte';
let presentation;
import { estadoEstudio } from '/src/lib/state/editorStudio.svelte';
import { sessaoEstudio } from '/src/lib/block-studio/sessao.svelte';
import { editor } from '/src/lib/state/editor.svelte';
const initial = { id: 'eq', type: 'equacao', data: { latex: 'y=x^2', legenda: '', grafico: { ativo: true, xMin: -10, xMax: 10 } } };
const sourceSlide = editor.slides[0];
editor.slides = [{ ...sourceSlide, id: 1, blocks: [initial], grid: { colunas: [1], linhas: [1], areas: [['eq']] } }];
editor.active = 0;
editor.title = 'Teste equacao';
if (!estadoEstudio.abrir(1, 'eq')) throw new Error('Não foi possível abrir a sessão de fixture.');
estadoEstudio.ferramentaAtiva = 'plot';
window.eqSession = sessaoEstudio;
window.eqEditor = editor;
window.eqStudio = estadoEstudio;
</script>
<BlockStudioDialog />
{#if !estadoEstudio.aberto}<div id="saved-equation-slide"><DeckSlide slide={editor.slides[0]} /></div><button onclick={() => presentation.open(0, true)}>Apresentar fixture</button><PresentationDialog bind:this={presentation} />{/if}`,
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
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 }, acceptDownloads: true });
  page.setDefaultTimeout(15000);
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.route('**/api/projetos/**', async (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);

  await page.evaluate(() =>
    window.eqSession.atualizarDados({
      cor: '#e53935',
      tamanho: 40,
      alinhamento: 'right',
      legenda: 'Legenda compartilhada',
      grafico: { ativo: false },
    }),
  );
  for (const width of [1100, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const tool of ['latex', 'annotate', 'plot', 'steps']) {
      await page.evaluate((value) => {
        window.eqStudio.ferramentaAtiva = value;
      }, tool);
      const expression = page.locator(
        tool === 'latex'
          ? '.eq-live math-field'
          : tool === 'annotate'
            ? '.eq-annotations-stage .eq-annotations-equation'
            : '.eq-expression-surface',
      );
      await expression.waitFor();
      const format = await expression.evaluate((el) => {
        const style = getComputedStyle(el);
        return { color: style.color, size: style.fontSize, alignment: style.textAlign };
      });
      assert.deepEqual(
        format,
        { color: 'rgb(229, 57, 53)', size: '40px', alignment: 'right' },
        `${tool} shares draft formatting at ${width}px`,
      );
      assert.equal(await page.locator('.eq-caption').textContent(), 'Legenda compartilhada');
      await page.screenshot({ path: `/tmp/equacao-coesao-${tool}-${width}.png` });
    }
  }
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.evaluate(() => {
    window.eqStudio.ferramentaAtiva = 'plot';
    window.eqSession.atualizarDados({ grafico: { ativo: true, xMin: -10, xMax: 10 } });
  });

  const graph = page.locator('.eq-plot .js-plotly-plot');
  const waitForDrawnGraph = () =>
    page.waitForFunction(() => {
      const plot = document.querySelector('.eq-plot .js-plotly-plot');
      const loading = [...document.querySelectorAll('.eq-plot-wrap [role="status"]')].some((item) =>
        item.textContent?.includes('Gerando gráfico'),
      );
      const path = plot?.querySelector('.scatterlayer .js-line');
      if (!window.Plotly || loading || !plot?.data?.length || !path || (path.getAttribute('d')?.length ?? 0) < 100)
        return false;
      const bounds = path.getBBox();
      const svg = plot.querySelector('svg.main-svg');
      const svgBounds = svg?.getBoundingClientRect();
      return Boolean(
        svgBounds && bounds.width > 10 && bounds.height > 10 && svgBounds.width > 100 && svgBounds.height > 60,
      );
    });
  await waitForDrawnGraph();
  const title = page.getByRole('textbox', { name: 'Título do gráfico', exact: true });
  await title.focus();
  await page.evaluate(() => {
    window.originalTitleInput = document.activeElement;
    window.originalGraphNode = document.querySelector('.eq-plot .js-plotly-plot');
  });
  for (const character of 'Órbita de teste') {
    await title.pressSequentially(character);
    assert.equal(
      await title.evaluate((el) => el === document.activeElement && el === window.originalTitleInput),
      true,
      'typing retains the original focused input',
    );
  }
  await page.waitForFunction(
    () =>
      document.querySelector('.eq-plot .equation-plot-title-math')?.getAttribute('aria-label') === 'Órbita de teste',
  );
  assert.equal(
    await page.evaluate(() => window.originalGraphNode === document.querySelector('.eq-plot .js-plotly-plot')),
    true,
    'title updates reuse the existing plot',
  );
  await title.evaluate((el) => el.setSelectionRange(10, 10));
  await title.pressSequentially('novo ');
  assert.equal(await title.inputValue(), 'Órbita de novo teste', 'editing in the middle preserves the caret');
  await title.fill('');
  const gridSwitch = page.getByRole('switch', { name: 'Mostrar Grade de Fundo', exact: true });
  await gridSwitch.focus();
  await gridSwitch.press('Space');
  await page.waitForFunction(
    () =>
      window.eqSession.rascunho.data.grafico.opcoes.showGrid === false &&
      document.querySelector('.eq-plot .js-plotly-plot')?.layout?.xaxis?.showgrid === false,
  );
  const switchBox = await gridSwitch.boundingBox();
  assert.equal(switchBox.width, 32, 'switch keeps shared geometry inside the studio');
  assert.equal(switchBox.height, 20, 'global button rules do not enlarge the toggle');
  await gridSwitch.press('Space');
  await waitForDrawnGraph();
  assert.equal(await gridSwitch.getAttribute('aria-checked'), 'true');
  const representation = page.getByLabel('Representação detectada', { exact: true });
  assert.equal(
    await representation.evaluate((el) => getComputedStyle(el).appearance),
    'none',
    'select uses authored visual styling',
  );
  await representation.selectOption('explicit_2d');
  await waitForDrawnGraph();
  await page.locator('#eq-config-windowXMin').fill('-2');
  await page.locator('#eq-config-windowXMax').fill('3');
  await page.waitForFunction(
    () => document.querySelector('.eq-plot .js-plotly-plot')?.layout?.xaxis?.range?.join(',') === '-2,3',
  );
  await page.locator('.eq-axis-group').first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: '/tmp/eixos-agrupados-desktop.png' });
  await page.getByRole('button', { name: 'Usar automático para x mínimo', exact: true }).click();
  assert.equal(
    await page.evaluate(() => window.eqSession.rascunho.data.grafico.opcoes.windowXMin),
    '',
    'clear persists automatic, overriding legacy xMin',
  );
  assert.equal(await page.locator('#eq-config-windowXMin').inputValue(), '', 'automatic is not rendered as zero');
  await page.evaluate(() => window.eqSession.atualizarDados({ grafico: { ativo: true, xMin: -10, xMax: 10 } }));
  await waitForDrawnGraph();
  await page.getByRole('button', { name: 'Gerar gráfico', exact: true }).click();
  await waitForDrawnGraph();
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      ),
  );
  await page.locator('.panel-content').evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.locator('[data-tool-slot].studio-controls').evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.screenshot({ path: '/tmp/equacao-estudio.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await waitForDrawnGraph();
  await page.waitForFunction(() => {
    const plot = document.querySelector('.eq-plot .js-plotly-plot');
    const svg = plot?.querySelector('svg.main-svg');
    return Boolean(plot && svg && svg.getBoundingClientRect().width <= plot.getBoundingClientRect().width + 1);
  });
  await page.screenshot({ path: '/tmp/equacao-estudio-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1100, height: 800 });
  await waitForDrawnGraph();
  await page.locator('[data-host-view="slide"]').click();
  await waitForDrawnGraph();
  assert.equal(
    await page.locator('.real-slide-preview [data-block="eq"] .eq-plot').count(),
    1,
    'No slide renders the live graph in the equation cell',
  );
  assert.equal(
    await page.evaluate(() => window.eqEditor.slide.blocks[0].type),
    'equacao',
    'live graph preview does not replace the saved equation',
  );
  await page.screenshot({ path: '/tmp/equacao-grafico-no-slide.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await waitForDrawnGraph();
  await page.waitForFunction(() => {
    const container = document.querySelector('.is-embedded .eq-plot');
    const canvas = container?.querySelector('.js-plotly-plot');
    if (!container || !canvas) return false;
    const parent = container.getBoundingClientRect(),
      child = canvas.getBoundingClientRect();
    return child.width <= parent.width + 1 && child.height <= parent.height + 1;
  });
  await page.screenshot({ path: '/tmp/equacao-grafico-no-slide-mobile.png' });
  await page.setViewportSize({ width: 1100, height: 800 });
  await waitForDrawnGraph();
  const traceNames = () => graph.evaluate((el) => el.data?.map((trace) => trace.name ?? trace.type) ?? []);
  const firstTraces = await traceNames();
  assert.ok(
    firstTraces.length,
    `y=x^2 renders at least one Plotly trace; status=${await page.locator('[role="status"]').allInnerTexts()}, errors=${pageErrors}`,
  );
  const initialData = await graph.evaluate((el) => JSON.stringify(el.data));

  await page.evaluate(() => window.eqSession.atualizarDados({ latex: 'y=\\sin(x)' }));
  await waitForDrawnGraph();
  const changedData = await graph.evaluate((el) => JSON.stringify(el.data));
  assert.notEqual(changedData, initialData, 'changing the draft expression rerenders the graph');

  await page.evaluate(() => window.eqSession.atualizarDados({ grafico: { ativo: true, xMin: -2, xMax: 3 } }));
  await page.waitForFunction(() => {
    const layout = document.querySelector('.eq-plot .js-plotly-plot')?.layout;
    return layout?.xaxis?.range?.[0] === -2 && layout?.xaxis?.range?.[1] === 3;
  });

  await page.evaluate(() => {
    window.eqSession.atualizarDados({ latex: 'y=\\sin(x)' });
    window.eqSession.atualizarDados({ latex: 'y=\\cos(x)' });
  });
  await page.waitForFunction(() => {
    const plot = document.querySelector('.eq-plot .js-plotly-plot');
    const trace = plot?.data?.[0];
    if (!trace?.x?.length || !trace?.y?.length) return false;
    const zeroIndex = trace.x.reduce(
      (best, value, index) => (Math.abs(value) < Math.abs(trace.x[best]) ? index : best),
      0,
    );
    return Math.abs(trace.y[zeroIndex] - 1) < 0.05;
  });

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar gráfico SVG', exact: true }).click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /\.svg$/i, 'export button downloads SVG');

  await waitForDrawnGraph();
  const applied = await page.evaluate(() => window.eqSession.aplicar());
  assert.deepEqual(applied, { ok: true });
  assert.equal(
    await page.evaluate(() => window.eqEditor.slide.blocks.length),
    1,
    'applying updates the existing block',
  );
  assert.equal(await page.evaluate(() => window.eqEditor.slide.blocks[0].data.grafico.ativo), true);
  assert.equal(await page.evaluate(() => window.eqEditor.desfazer()), true, 'undo is available after applying');
  assert.equal(await page.evaluate(() => window.eqEditor.slide.blocks[0].data.latex), 'y=x^2');
  assert.equal(await page.evaluate(() => window.eqEditor.refazer()), true, 'redo restores the graph recipe');
  assert.equal(await page.evaluate(() => window.eqEditor.slide.blocks.length), 1);

  await page.evaluate(() => window.eqSession.atualizarDados({ latex: 'y=\\badcommand{' }));
  await page.waitForFunction(() => document.querySelector('.eq-validation.is-invalid'));
  await page.waitForTimeout(500);
  const invalidMessage = await page.locator('.eq-validation.is-invalid').innerText();
  assert.ok(invalidMessage.trim(), 'invalid expression reports an error');
  await page.evaluate(() => {
    window.eqStudio.fechar();
    const slide = window.eqEditor.slides[0];
    const eq = {
      id: 'eq',
      type: 'equacao',
      data: {
        latex: 'y=x^2',
        legenda: '',
        anotacoesEquacao: {
          estilo: 'proximos',
          alvos: [{ id: 'y', seletor: { tipo: 'trecho', inicio: 0, fim: 1, latex: 'y' } }],
          comentarios: [{ id: 'nota', alvo: 'y', titulo: 'Variável dependente' }],
        },
      },
    };
    window.eqEditor.slides = [
      {
        ...slide,
        blocks: [{ id: 'neighbor', type: 'equacao', data: { latex: 'x=1', legenda: '' } }, eq],
        grid: { colunas: [1], linhas: [1, 1], areas: [['neighbor'], ['eq']] },
      },
    ];
  });
  for (const width of [1100, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const notes = page.locator('#saved-equation-slide [data-block="eq"] .eq-note');
    await notes.first().waitFor();
    assert.equal(await notes.count(), 1);
    await page.waitForFunction(() => {
      const block = document.querySelector('#saved-equation-slide [data-block="eq"]').getBoundingClientRect();
      return [...document.querySelectorAll('#saved-equation-slide [data-block="eq"] .eq-note')].every((el) => {
        const rect = el.getBoundingClientRect();
        return (
          rect.top >= block.top - 1 &&
          rect.bottom <= block.bottom + 1 &&
          rect.left >= block.left - 1 &&
          rect.right <= block.right + 1
        );
      });
    });
    await page.screenshot({ path: `/tmp/equacao-comentarios-no-bloco-${width}.png` });
  }
  await page.getByRole('button', { name: 'Apresentar fixture', exact: true }).click();
  await page.locator('#presentation-dialog .eq-note').first().waitFor();
  await page.screenshot({ path: '/tmp/equacao-comentarios-fullscreen.png' });
  assert.deepEqual(pageErrors, [], 'invalid input does not produce uncaught browser errors');
  console.log(
    'PASS: equation graph renders, follows draft expression and domain, exports SVG, and reports invalid input without a loop',
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(`${root}${fixture}${ext}`).catch(() => {})));
}
