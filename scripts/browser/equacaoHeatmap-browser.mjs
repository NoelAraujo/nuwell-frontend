// MEMÓRIA: não remover este import. Execute via ./scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.equacao-heatmap-${process.pid}`;
let server;
let browser;

try {
  const links = (await readFile(`${root}index.html`, 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  await writeFile(
    `${root}${fixture}.svelte`,
    `<script lang="ts">
import BlockStudioDialog from '/src/lib/block-studio/BlockStudioDialog.svelte';
import { estadoEstudio } from '/src/lib/state/editorStudio.svelte';
import { sessaoEstudio } from '/src/lib/block-studio/sessao.svelte';
import { editor } from '/src/lib/state/editor.svelte';
const block = { id: 'eq', type: 'equacao', data: { latex: 'y=x^2', legenda: '', grafico: { ativo: false } } };
const source = editor.slides[0];
editor.slides = [{ ...source, id: 1, layout: 'coluna', category: 'Teste', number: '01', footer: 'Rodapé',
  blocks: [block], grid: { colunas: [1], linhas: [1], areas: [['eq']] } }];
editor.active = 0;
if (!estadoEstudio.abrir(1, 'eq')) throw new Error('Não foi possível abrir o bloco de teste.');
estadoEstudio.ferramentaAtiva = '';
estadoEstudio.modo = 'todas';
window.eqSession = sessaoEstudio;
window.eqEditor = editor;
</script>
<BlockStudioDialog />`,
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
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/projetos/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.locator('.block-studio-reference[open]').waitFor();

  const heatmapTool = page.locator('[data-options-open="equationHeatmap"]');
  assert.equal(await heatmapTool.count(), 0, 'heatmap tool stays hidden for a non-matrix equation');
  await page.getByRole('button', { name: 'Todas as opções', exact: true }).click();
  await page.evaluate(() =>
    window.eqSession.atualizarDados({
      latex: '\\begin{bmatrix}1&2&3\\\\4&5&6\\end{bmatrix}\\cdot\\begin{bmatrix}1&0\\\\0&1\\\\1&1\\end{bmatrix}',
    }),
  );
  await heatmapTool.waitFor();
  await heatmapTool.click();

  const heatmapToggle = page.getByRole('switch', { name: 'Ativar mapa de calor', exact: true });
  await heatmapToggle.waitFor();
  await heatmapToggle.click();
  await page.waitForFunction(() => window.eqSession.rascunho.data.heatmap.ativo === true);
  await page.locator('.eq-plot .nmh-matrix-wrapper .js-plotly-plot').waitFor();
  assert.match(await page.locator('.eq-plot-head strong').innerText(), /mapa de calor/i);
  assert.equal(await heatmapToggle.getAttribute('aria-checked'), 'true');
  const zeroToggle = page.getByRole('switch', { name: 'Exibir zero nas células', exact: true });
  const hideLabelsToggle = page.getByRole('switch', { name: 'Ocultar números (só cores)', exact: true });
  const heatmapPalette = page.getByRole('combobox', { name: 'Paleta de cores', exact: true });
  await zeroToggle.waitFor();
  await hideLabelsToggle.waitFor();
  await heatmapPalette.waitFor();
  await zeroToggle.click();
  await page.waitForFunction(() => window.eqSession.rascunho.data.heatmap.showZero === true);
  await page.getByRole('button', { name: 'Voltar às opções', exact: true }).click();
  assert.equal(
    await page.locator('[data-options-open="plot"]').count(),
    0,
    'matrizes não oferecem a ferramenta de gráfico',
  );
  await page.locator('[data-options-open="equationHeatmap"]').click();
  await page.getByRole('switch', { name: 'Exibir zero nas células', exact: true }).waitFor();
  await page.getByRole('switch', { name: 'Ocultar números (só cores)', exact: true }).waitFor();
  await page.getByRole('combobox', { name: 'Paleta de cores', exact: true }).waitFor();
  assert.equal(
    await page.getByRole('switch', { name: 'Ativar gráfico', exact: true }).count(),
    0,
    'heatmap has its own controls, separate from expression graphs',
  );
  await page.screenshot({ path: '/tmp/novo-equacao-heatmap-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await heatmapToggle.scrollIntoViewIfNeeded();
  await page.screenshot({ path: '/tmp/novo-equacao-heatmap-mobile.png' });
  assert.deepEqual(errors, [], `sem erros no navegador: ${errors.join(' | ')}`);

  await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await page.locator('.block-studio-reference').waitFor({ state: 'detached' });
  const saved = await page.evaluate(() => window.eqEditor.slide.blocks[0].data.heatmap);
  assert.equal(saved.ativo, true);
  assert.equal(saved.showZero, true);
  console.log('PASS heatmap: detector numérico, opção condicional, renderização e persistência');
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(`${root}${fixture}${ext}`).catch(() => {})));
}
