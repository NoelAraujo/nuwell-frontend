// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.equacao-grafico-insercao-${process.pid}`;
const projetos = await mkdtemp(join(tmpdir(), 'nuwell-grafico-'));
const raizAnterior = process.env.NUWELL_PROJECT_ROOT;
process.env.NUWELL_PROJECT_ROOT = projetos;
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
import { contentScale } from '/src/lib/zoom/contentScale.svelte';
contentScale.set(1);
window.graphContentScale = contentScale;
const initial = { id: 'eq', type: 'equacao', data: { latex: 'y(t)=1/t', legenda: '', grafico: { ativo: true, xMin: -10, xMax: 10 } } };
const sourceSlide = editor.slides[0];
editor.slides = [{ ...sourceSlide, id: 1, blocks: [initial], grid: { colunas: [1], linhas: [1], areas: [['eq']], rolagem: true } }];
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

  server = await createServer({ cacheDir: join(projetos, '.vite'), server: { host: '127.0.0.1', port: 0 } });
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

  await page.locator('.eq-plot .js-plotly-plot').first().waitFor();
  await page.getByRole('button', { name: /aplicar/i }).click();
  await page.locator('#saved-equation-slide .equation-slide-visualization .js-plotly-plot').waitFor();
  for (const scroll of [true, false]) {
    await page.evaluate((value) => {
      window.eqEditor.slide.grid.rolagem = value;
    }, scroll);
    for (const width of [1100, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForFunction(() => {
        const host = document.querySelector('#saved-equation-slide .equation-slide-visualization');
        const path = host?.querySelector('.scatterlayer .js-line');
        return host?.clientHeight > 50 && path?.getAttribute('d')?.length > 100;
      });
      await page.waitForFunction(() => {
        const content = document.querySelector('#saved-equation-slide .deck-content');
        const canvas = content?.querySelector('.equation-visualization-canvas');
        if (!content || !canvas) return false;
        const bounds = content.getBoundingClientRect(),
          graph = canvas.getBoundingClientRect();
        return (
          content.scrollHeight <= content.clientHeight + 1 &&
          graph.top >= bounds.top - 1 &&
          graph.bottom <= bounds.bottom + 1 &&
          graph.left >= bounds.left - 1 &&
          graph.right <= bounds.right + 1
        );
      });
      assert.equal(await page.locator('.equation-graph-error').count(), 0);
    }
  }
  const legend = await page.locator('#saved-equation-slide .legendtext').allTextContents();
  assert.ok(
    legend.some((text) => text === 'y = 1 / t'),
    JSON.stringify(legend),
  );
  const tickSize = () =>
    page
      .locator('#saved-equation-slide .xtick text')
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const baseSize = await tickSize();
  await page.locator('#saved-equation-slide .js-plotly-plot').evaluate((el) => {
    window.originalPlot = el;
    return true;
  });
  for (const scale of [2, 1.5, 1]) {
    await page.evaluate((value) => window.graphContentScale.set(value), scale);
    await page.waitForFunction(
      ({ baseSize, scale }) => {
        const text = document.querySelector('#saved-equation-slide .xtick text');
        return text && Math.abs(parseFloat(getComputedStyle(text).fontSize) - baseSize * scale) < 0.1;
      },
      { baseSize, scale },
    );
    assert.equal(
      await page.locator('#saved-equation-slide .js-plotly-plot').evaluate((el) => el === window.originalPlot),
      true,
    );
  }
  await page.evaluate(() => {
    window.eqEditor.slide.contentScale = 1.5;
  });
  await page.waitForFunction(
    (base) =>
      Math.abs(
        parseFloat(getComputedStyle(document.querySelector('#saved-equation-slide .xtick text')).fontSize) - base * 1.5,
      ) < 0.1,
    baseSize,
  );
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(async () => {
    const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
    presentationMotion.updateAnimation('mode', 'reveal');
    presentationMotion.updateAnimation('appearStyle', 'fade');
    presentationMotion.updateAnimation('granularity', { ...presentationMotion.animation.granularity, block: 'parts' });
    const slide = window.eqEditor.slide;
    slide.layout = 'coluna';
    slide.blocks.unshift({ id: 'titulo', type: 'texto', data: { texto: 'Gráfico da função' } });
    slide.grid = { base: 'coluna', colunas: [1], linhas: [1, 4], areas: [['titulo'], ['eq']], rolagem: true };
    window.graphContentScale.set(1);
  });
  await page.getByRole('button', { name: 'Apresentar fixture' }).click();
  await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
  const slideApresentado = page.locator('#presentation-dialog .deck-content');
  await slideApresentado.locator('.scatterlayer .js-line').first().waitFor({ state: 'attached' });
  assert.notEqual(
    await slideApresentado.getAttribute('data-linhas-automaticas'),
    null,
    'a apresentação mantém a grade automática quando a rolagem está ligada',
  );
  const blocoGrafico = slideApresentado.locator('[data-block="eq"]');
  const texto = slideApresentado.locator('[data-block="titulo"] [data-fragment-state="current"]');
  await texto.waitFor();
  assert.equal(await blocoGrafico.getAttribute('data-fragment-state'), 'future');
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('#presentation-dialog [data-block="eq"]')).opacity === '0',
  );
  const geometria = () => blocoGrafico.evaluate((el) => [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight]);
  const antes = await geometria();
  await page.keyboard.press('ArrowRight');
  await slideApresentado.locator('[data-block="eq"][data-fragment-state="current"]').waitFor();
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('#presentation-dialog [data-block="eq"]')).opacity === '1',
  );
  assert.deepEqual(await geometria(), antes, 'revelar o gráfico mantém a geometria');
  await page.keyboard.press('ArrowLeft');
  await slideApresentado.locator('[data-block="eq"][data-fragment-state="future"]').waitFor({ state: 'attached' });
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('#presentation-dialog [data-block="eq"]')).opacity === '0',
  );
  const medidas = await slideApresentado.evaluate((conteudo) => {
    const quadro = conteudo.querySelector('.equation-slide-visualization');
    const figura = quadro.querySelector('.equation-visualization-canvas');
    const area = conteudo.getBoundingClientRect();
    const caixa = figura.getBoundingClientRect();
    return {
      largura: conteudo.clientWidth,
      larguraRolavel: conteudo.scrollWidth,
      altura: conteudo.clientHeight,
      alturaRolavel: conteudo.scrollHeight,
      figuraCabe:
        caixa.left >= area.left - 1 &&
        caixa.right <= area.right + 1 &&
        caixa.top >= area.top - 1 &&
        caixa.bottom <= area.bottom + 1,
    };
  });
  assert.ok(
    medidas.larguraRolavel <= medidas.largura + 1 && medidas.alturaRolavel <= medidas.altura + 1 && medidas.figuraCabe,
    `Título e figura devem caber no slide: ${JSON.stringify(medidas)}`,
  );
  assert.deepEqual(pageErrors, []);
  console.log('y(t)=1/t: gráfico aplicado e visível em layouts com e sem rolagem, desktop e celular.');
} finally {
  await browser?.close();
  await server?.close();
  if (raizAnterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
  else process.env.NUWELL_PROJECT_ROOT = raizAnterior;
  await rm(projetos, { recursive: true, force: true });
  await Promise.all([
    unlink(`${root}${fixture}.svelte`).catch(() => {}),
    unlink(`${root}${fixture}.html`).catch(() => {}),
  ]);
}
