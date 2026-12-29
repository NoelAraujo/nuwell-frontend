// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.equacao-alinhamento-vertical-${process.pid}`;
let server;
let browser;
try {
  const links = (await readFile(`${root}index.html`, 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  await writeFile(
    `${root}${fixture}.svelte`,
    `<script lang="ts">
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
import BlockStudioDialog from '/src/lib/block-studio/BlockStudioDialog.svelte';
import { editor } from '/src/lib/state/editor.svelte';
import { estadoEstudio } from '/src/lib/state/editorStudio.svelte';
import { sessaoEstudio } from '/src/lib/block-studio/sessao.svelte';
let editing = $state(false);
const eq = { id: 'eq', type: 'equacao', data: { latex: 'y=x^2', legenda: 'Legenda da equação', alinhamento: 'left' } };
editor.slides = [{ ...editor.slides[0], id: 1, blocks: [eq], grid: { colunas: [1], linhas: [1], areas: [['eq']] } }];
editor.active = 0;
estadoEstudio.abrir(1, 'eq');
estadoEstudio.ferramentaAtiva = 'latex';
estadoEstudio.vista = 'slide';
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
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/projetos/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);

  await page.evaluate(() => {
    window.eqFormula = (block) =>
      block.querySelector('math-field')?.shadowRoot?.querySelector('.ML__latex') ??
      block.querySelector('.katex-html, .ML__latex, math-field');
  });
  const settle = async () => {
    await page.evaluate(() => document.fonts.ready);
    let previous = '',
      stable = 0;
    for (let attempt = 0; attempt < 30; attempt++) {
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const snapshot = await page.locator('.composition-stage [data-block="eq"]').evaluate((block) => {
        const formula = window.eqFormula(block);
        if (!formula) return '';
        const rect = formula.getBoundingClientRect();
        return JSON.stringify([rect.x, rect.y, rect.width, rect.height, getComputedStyle(formula).fontSize]);
      });
      stable = snapshot && snapshot === previous ? stable + 1 : 0;
      if (stable >= 3) return;
      previous = snapshot;
    }
    throw Error('A geometria da equação não estabilizou.');
  };
  const vertical = page.getByRole('group', { name: 'Alinhamento vertical', exact: true });
  for (const [label, value, css] of [
    ['No topo', 'top', 'flex-start'],
    ['Centralizado', 'center', 'center'],
    ['Na base', 'bottom', 'flex-end'],
  ]) {
    await vertical.getByRole('button', { name: label, exact: true }).click();
    await page.waitForFunction((expected) => window.eqSession.rascunho.data.alinhamentoVertical === expected, value);
    await page.waitForFunction((expected) => {
      const block = document.querySelector('.real-slide-preview [data-block="eq"]');
      return block && getComputedStyle(block).alignItems === expected;
    }, css);
    assert.equal(await vertical.getByRole('button', { name: label, exact: true }).getAttribute('aria-pressed'), 'true');
    assert.equal(
      await page.locator('.real-slide-preview [data-block="eq"]').evaluate((el) => getComputedStyle(el).alignItems),
      css,
    );
    assert.equal(
      await page.evaluate(() => window.eqEditor.slide.blocks[0].data.alinhamentoVertical),
      undefined,
      'preview stays in draft',
    );
  }
  await page.locator('[data-host-view="block"]').click();
  const blockPositions = [];
  for (const label of ['No topo', 'Centralizado', 'Na base']) {
    await vertical.getByRole('button', { name: label, exact: true }).click();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    blockPositions.push(await page.locator('.eq-preview math-field').evaluate((el) => el.getBoundingClientRect().top));
  }
  assert.ok(
    blockPositions[0] < blockPositions[1] - 10 && blockPositions[1] < blockPositions[2] - 10,
    `block preview follows vertical alignment: ${blockPositions}`,
  );
  await page.locator('[data-host-view="slide"]').click();
  await vertical.getByRole('button', { name: 'Centralizado', exact: true }).click();
  await page.screenshot({ path: '/tmp/equacao-alinhamento-vertical-controles.png' });
  await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await page.locator('.block-studio-reference').waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => window.eqEditor.slide.blocks[0].data.alinhamentoVertical), 'center');
  assert.equal(await page.evaluate(() => window.eqEditor.desfazer()), true);
  assert.equal(await page.evaluate(() => window.eqEditor.slide.blocks[0].data.alinhamentoVertical), undefined);
  assert.equal(await page.evaluate(() => window.eqEditor.refazer()), true);

  // Compara a geometria real nos dois eixos, com e sem comentários e em ambos os modos.
  for (const width of [1100, 390]) {
    await page.setViewportSize({ width, height: 820 });
    for (const layout of ['coluna', 'split']) {
      await page.evaluate((value) => {
        window.eqEditor.slides[0].layout = value;
      }, layout);
      for (const annotations of [false, true]) {
        await page.evaluate((active) => {
          window.eqEditor.slides[0].blocks[0].data.anotacoesEquacao = active
            ? {
                estilo: 'proximos',
                alvos: [{ id: 'alvo-x', seletor: { tipo: 'trecho', inicio: 2, fim: 3, latex: 'x' } }],
                comentarios: [{ id: 'a', alvo: 'alvo-x', titulo: 'Comentário' }],
              }
            : undefined;
        }, annotations);
        for (const editing of [false, true]) {
          await page.evaluate((value) => window.setEditing(value), editing);
          const positions = [];
          for (const value of ['top', 'center', 'bottom']) {
            await page.evaluate((value) => {
              window.eqEditor.slides[0].blocks[0].data.alinhamentoVertical = value;
            }, value);
            await page.waitForFunction(() =>
              window.eqFormula(document.querySelector('.composition-stage [data-block="eq"]')),
            );
            await settle();
            positions.push(
              await page.locator('.composition-stage [data-block="eq"]').evaluate((block) => {
                const formula = window.eqFormula(block).getBoundingClientRect();
                return formula.top + formula.height / 2;
              }),
            );
          }
          assert.ok(
            positions[0] < positions[1] - 10 && positions[1] < positions[2] - 10,
            `vertical options move the expression at ${width}, annotations=${annotations}, editing=${editing}: ${positions}`,
          );
          await page.evaluate(() => {
            window.eqEditor.slides[0].blocks[0].data.alinhamentoVertical = 'center';
          });
          const horizontalPositions = [];
          const horizontalOffsets = [];
          for (const alignment of ['left', 'center', 'right']) {
            await page.evaluate((value) => {
              window.eqEditor.slides[0].blocks[0].data.alinhamento = value;
            }, alignment);
            await settle();
            horizontalPositions.push(
              await page.locator('.composition-stage [data-block="eq"]').evaluate((block) => {
                const formula = window.eqFormula(block).getBoundingClientRect();
                return formula.top + formula.height / 2;
              }),
            );
            horizontalOffsets.push(
              await page
                .locator('.composition-stage [data-block="eq"]')
                .evaluate((block) => window.eqFormula(block).getBoundingClientRect().left),
            );
          }
          assert.ok(
            horizontalOffsets[0] < horizontalOffsets[1] - 10 && horizontalOffsets[1] < horizontalOffsets[2] - 10,
            `horizontal options move the expression: ${horizontalOffsets}`,
          );
          assert.ok(
            Math.max(...horizontalPositions) - Math.min(...horizontalPositions) < 2,
            `horizontal alignment preserves the vertical position (${width}/${layout}, annotations=${annotations}, editing=${editing}): ${horizontalPositions}`,
          );
        }
      }
    }
    await page.screenshot({ path: `/tmp/equacao-alinhamento-vertical-${width}.png` });
  }
  assert.deepEqual(errors, []);
  console.log(
    'PASS: vertical control previews, applies, undoes and redoes; both axes remain independent in saved and editable equations, with comments, at desktop and mobile widths',
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['svelte', 'html'].map((ext) => unlink(`${root}${fixture}.${ext}`).catch(() => {})));
}
