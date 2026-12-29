// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao, aguardarFontes } from '../lib/aguardar.mjs';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.estudio-no-slide-${process.pid}`;
let server;
let browser;

try {
  const links = (await readFile(`${root}index.html`, 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  await writeFile(
    `${root}${fixture}.svelte`,
    `<script lang="ts">
import BlockStudioDialog from '/src/lib/block-studio/BlockStudioDialog.svelte';
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
import { sessaoEstudio } from '/src/lib/block-studio/sessao.svelte';
import { estadoEstudio } from '/src/lib/state/editorStudio.svelte';
import { editor } from '/src/lib/state/editor.svelte';
const blocks = [
  { id: 'title', type: 'titulo', data: { titulo: 'Slide de diagnóstico', subtitulo: 'Prévia do título' } },
  { id: 'body', type: 'texto', data: { texto: 'Texto visível para validar o contexto do slide.' } },
  { id: 'eq', type: 'equacao', data: { latex: 'y=x^2', legenda: '' } },
];
const source = editor.slides[0];
editor.slides = [{ ...source, id: 1, layout: 'coluna', category: 'Diagnóstico', number: '01', footer: 'Rodapé', blocks, grid: { colunas: [1], linhas: [1, 1, 1], areas: [['title'], ['body'], ['eq']] } }];
editor.active = 0;
editor.title = 'Diagnóstico no slide';
if (!estadoEstudio.abrir(1, 'eq')) throw new Error('Não foi possível abrir a sessão de fixture.');
estadoEstudio.vista = 'slide';
window.eqStudio = estadoEstudio;
window.eqEditor = editor;
window.eqSession = sessaoEstudio;
let referenceWidth = $state(780);
window.setReferenceWidth = value => { referenceWidth = value; };
</script>
<BlockStudioDialog />
<div class="reference-slide" style:width={referenceWidth + 'px'} style="position:fixed;left:-10000px;top:0;visibility:hidden">
  <DeckSlide slide={editor.slides[0]} skeleton={false} ariaHidden unlabelled />
</div>`,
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.locator('.block-studio-reference[open]').waitFor();
  await page.locator('.real-slide-preview .deck-slide').waitFor();
  await aguardarFontes(page);
  // A prévia e a referência precisam ter a mesma geometria estável antes das medições.
  await aguardarCondicao(
    page,
    () => {
      const preview = document.querySelector('.real-slide-preview .deck-content')?.getBoundingClientRect();
      const reference = document.querySelector('.reference-slide .deck-content')?.getBoundingClientRect();
      if (!preview || !reference || preview.height === 0) return false;
      const medida = `${preview.width}|${preview.height}|${reference.width}|${reference.height}`;
      const anterior = window.__medidaEstudioAnterior;
      window.__medidaEstudioAnterior = medida;
      window.__medidaEstudioEstavel = anterior === medida ? (window.__medidaEstudioEstavel ?? 0) + 1 : 0;
      return window.__medidaEstudioEstavel >= 2;
    },
    undefined,
    { mensagem: 'a geometria da prévia do estúdio não estabilizou' },
  );

  const assertLayout = async () => {
    const width = await page
      .locator('.real-slide-preview .deck-slide')
      .evaluate((el) => el.getBoundingClientRect().width);
    await page.evaluate((value) => window.setReferenceWidth(value), width);
    const sizes = await page.evaluate(() => {
      const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
      const preview = rect('.real-slide-preview .deck-content');
      const reference = rect('.reference-slide .deck-content');
      const equation = document.querySelector('.real-slide-preview [data-block="eq"] > div');
      return {
        preview: preview.height,
        reference: reference.height,
        font: parseFloat(getComputedStyle(equation).fontSize),
      };
    });
    assert.ok(Math.abs(sizes.preview - sizes.reference) < 1, JSON.stringify(sizes));
    assert.ok(sizes.preview > width * 0.45, 'slide grid keeps its height');
    assert.ok(sizes.font > 1, 'equation font remains visible');
  };
  await assertLayout();
  const originalCell = await page.locator('.real-slide-preview [data-block="eq"]').boundingBox();
  await page.evaluate(() => {
    window.eqStudio.ferramentaAtiva = 'plot';
    window.eqSession.atualizarDados({ grafico: { ativo: true } });
  });
  await page.waitForFunction(() => {
    const graph = document.querySelector('.real-slide-preview [data-block="eq"] .js-plotly-plot');
    return (
      graph?.data?.length &&
      graph.querySelector('.scatterlayer .js-line') &&
      !document.querySelector('.eq-plot[aria-busy="true"]')
    );
  });
  const graphCell = await page.locator('.real-slide-preview [data-block="eq"]').boundingBox();
  for (const key of ['x', 'y', 'width', 'height'])
    assert.ok(
      Math.abs(originalCell[key] - graphCell[key]) < 1,
      'live graph preserves the original cell alongside other blocks',
    );
  assert.equal(
    await page.locator('.real-slide-preview [data-block="body"]').count(),
    1,
    'neighbor blocks remain in the slide',
  );
  await page.evaluate(() => {
    window.eqSession.atualizarDados({ grafico: { ativo: false } });
    window.eqStudio.ferramentaAtiva = 'latex';
  });
  await page.locator('.real-slide-preview [data-block="eq"] .math-latex').count();
  await page.screenshot({ path: '/tmp/estudio-no-slide.png' });
  await page.locator('[data-host-view="block"]').click();
  await page.locator('.eq-preview').waitFor();
  await page.locator('[data-host-view="slide"]').click();
  await assertLayout();
  await page.evaluate(() => {
    window.eqStudio.zoom = 140;
  });
  const ratio = await page.locator('.real-slide-preview .deck-slide').evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return rect.width / rect.height;
  });
  assert.ok(Math.abs(ratio - 16 / 9) < 0.01, 'zoom preserves slide proportions');
  await page.evaluate(() => {
    window.eqStudio.zoom = 100;
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await assertLayout();
  await page.screenshot({ path: '/tmp/estudio-no-slide-mobile.png' });
  await page.evaluate(() =>
    window.eqSession.adicionarBloco({
      id: 'graph',
      type: 'figura',
      data: {
        tipo: 'imagem',
        imagem:
          'data:image/svg+xml,' +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><path d="M0 180Q160 -160 320 180" fill="none" stroke="blue" stroke-width="4"/></svg>',
          ),
        alt: 'Gráfico preparado',
        legenda: '',
      },
    }),
  );
  await page.waitForFunction(() => {
    const image = document.querySelector('.real-slide-preview [data-block="graph"] img');
    return image?.naturalWidth > 0 && image.getBoundingClientRect().height > 10;
  });
  assert.equal(
    await page.evaluate(() => window.eqEditor.slide.blocks.length),
    3,
    'preview never inserts pending blocks into the real deck',
  );
  assert.deepEqual(errors, []);
  console.log(
    'PASS: No slide matches normal renderer dimensions on desktop/mobile, survives view switching and zoom, and shows pending figures',
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(`${root}${fixture}${ext}`).catch(() => {})));
}
