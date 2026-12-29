// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.equacao-escala-preview-${process.pid}`;
let server;
let browser;
try {
  const links = (await readFile(`${root}index.html`, 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  await writeFile(
    `${root}${fixture}.svelte`,
    `<script lang="ts">
import BlockStudioDialog from '/src/lib/block-studio/BlockStudioDialog.svelte';
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
import { editor } from '/src/lib/state/editor.svelte';
import { estadoEstudio } from '/src/lib/state/editorStudio.svelte';
import { sessaoEstudio } from '/src/lib/block-studio/sessao.svelte';
let editing = $state(false);
editor.slides = [{ ...editor.slides[0], id: 1, blocks: [
  { id: 'eq', type: 'equacao', data: { latex: 'y=x^2', legenda: '', tamanho: 44 } },
  { id: 'other', type: 'texto', data: { texto: 'Outro bloco' } }
], grid: { colunas: [1, 1], linhas: [1], areas: [['eq', 'other']] } }];
editor.active = 0;
estadoEstudio.abrir(1, 'eq');
estadoEstudio.ferramentaAtiva = 'latex';
window.eqEditor = editor;
window.eqStudio = estadoEstudio;
window.eqSession = sessaoEstudio;
window.setEditing = value => { editing = value; };
</script>
<BlockStudioDialog />
{#if !estadoEstudio.aberto}<div class="composition-stage"><div class="main-preview" style="width:100%"><DeckSlide slide={editor.slides[0]} editMode={editing} /></div></div>{/if}`,
  );
  await writeFile(
    `${root}${fixture}.html`,
    `<!doctype html><html><head>${links}</head><body><script type="module">import {mount} from 'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.body});</script></body></html>`,
  );
  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, ws: false } });
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1100, height: 820 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/projetos/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  const settle = () =>
    page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const annotation = {
    estilo: 'proximos',
    alvos: [{ id: 'alvo-x', seletor: { tipo: 'trecho', inicio: 2, fim: 3, latex: 'x' } }],
    comentarios: [{ id: 'a', alvo: 'alvo-x', titulo: 'Comentário' }],
  };
  const measure = async (selector) => {
    await page
      .locator(
        `${selector} .eq-annotations-equation, ${selector} .latex-math, ${selector} .katex, ${selector} math-field`,
      )
      .first()
      .waitFor();
    await settle();
    return page.locator(selector).evaluate((block) => {
      const target =
        block.querySelector('.eq-annotations-equation') ??
        block.querySelector(':scope > span') ??
        block.querySelector('.latex-math, .katex, math-field');
      if (!target) throw new Error('Equation preview has no measurable KaTeX content.');
      const slide = block.closest('.deck-slide');
      return { font: parseFloat(getComputedStyle(target).fontSize), slideWidth: slide.getBoundingClientRect().width };
    });
  };
  const samples = [];
  for (const width of [1100, 780]) {
    await page.setViewportSize({ width, height: 820 });
    for (const size of [24, 44, 64]) {
      await page.evaluate((size) => window.eqSession.atualizarDados({ tamanho: size }), size);
      await page.evaluate(() => {
        window.eqStudio.vista = 'bloco';
        window.eqStudio.ferramentaAtiva = 'latex';
      });
      await page.locator('.eq-live math-field').waitFor();
      await settle();
      assert.equal(
        await page.locator('.eq-live math-field').evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
        size,
        'block editor uses the selected size directly',
      );
      await page.evaluate(() => {
        window.eqStudio.ferramentaAtiva = 'annotate';
      });
      await page.locator('.eq-live.eq-annotations .eq-annotations-stage').waitFor();
      assert.equal(
        await page
          .locator('.eq-live.eq-annotations .eq-annotations-equation')
          .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
        size,
        'block annotation editor uses the same selected size',
      );
      await page.evaluate(() => {
        window.eqStudio.vista = 'slide';
        window.eqSession.atualizarDados({}, ['anotacoesEquacao']);
      });
      const plain = await measure('.real-slide-preview [data-block="eq"]');
      await page.evaluate((doc) => window.eqSession.atualizarDados({ anotacoesEquacao: doc }), annotation);
      await page.locator('.real-slide-preview .eq-note').waitFor();
      const annotated = await measure('.real-slide-preview [data-block="eq"]');
      assert.ok(
        Math.abs(plain.font - annotated.font) < 0.05,
        `comments preserve the proportional font at ${width}/${size}: ${plain.font} vs ${annotated.font}`,
      );
      assert.ok(annotated.font < size, 'slide preview reduces the isolated editor size for its smaller equation cell');
      samples.push({ width, size, ...annotated });
      assert.equal(
        await page.evaluate(() => window.eqSession.rascunho.data.tamanho),
        size,
        'preview scaling never changes saved size',
      );
    }
    await page.screenshot({ path: `/tmp/equacao-escala-preview-${width}.png` });
  }
  for (const size of [24, 44, 64]) {
    const [large, small] = samples.filter((sample) => sample.size === size);
    assert.ok(
      Math.abs(large.font / small.font - large.slideWidth / small.slideWidth) < 0.02,
      'font follows slide preview dimensions dynamically',
    );
  }
  await page.setViewportSize({ width: 1100, height: 820 });
  const preview = await measure('.real-slide-preview [data-block="eq"]');
  await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await page.locator('.block-studio-reference').waitFor({ state: 'detached' });
  const saved = await measure('.composition-stage [data-block="eq"]');
  assert.ok(
    Math.abs(saved.font / saved.slideWidth - preview.font / preview.slideWidth) < 0.001,
    'saved slide uses the same proportional font as its preview',
  );
  await page.evaluate(() => {
    window.eqEditor.slides[0].blocks[0].data.anotacoesEquacao = undefined;
  });
  const plainSaved = await measure('.composition-stage [data-block="eq"]');
  await page.evaluate(() => window.setEditing(true));
  await page.locator('.composition-stage math-field').waitFor();
  await settle();
  const editableFont = await page
    .locator('.composition-stage math-field')
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  assert.ok(Math.abs(editableFont - plainSaved.font) < 0.05, 'inline editing preserves the saved equation scale');
  assert.deepEqual(errors, []);
  console.log(
    'PASS: block editing keeps selected pixels; slide previews, comments, saved equations and inline editing share the dynamic slide scale',
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['svelte', 'html'].map((ext) => unlink(`${root}${fixture}.${ext}`).catch(() => {})));
}
