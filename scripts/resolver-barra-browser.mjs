// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
/**
 * E2E do botão "Calcular" da barra do bloco: aparece só quando o motor reconhece uma
 * ferramenta na equação, abre a resolução num diálogo e fecha a barra.
 *
 *   node scripts/resolver-barra-browser.mjs
 */
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('../', import.meta.url).pathname;
const fixture = `.resolver-barra-${process.pid}`;
let server;
let browser;

// Prova de AUSÊNCIA: depois da análise, o botão Calcular não pode aparecer por um tempo.
const PRAZO_CONFIRMAR_SEM_BOTAO_MS = 300;
const SISTEMA = '\\begin{cases}x+y=3\\\\x-y=1\\end{cases}';
const PRODUTO = '\\begin{bmatrix}1&2&3\\\\4&5&6\\end{bmatrix}\\cdot\\begin{bmatrix}1&0\\\\0&1\\\\1&1\\end{bmatrix}';

try {
  const links = (await readFile(`${root}index.html`, 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  await writeFile(
    `${root}${fixture}.svelte`,
    `<script lang="ts">
import { onMount } from 'svelte';
import BlockTools from '/src/lib/components/BlockTools.svelte';
import ResolucaoHost from '/src/lib/block-studio/equacao/ResolucaoHost.svelte';
import { editor } from '/src/lib/state/editor.svelte';
const sourceSlide = editor.slides[0];
editor.slides = [{ ...sourceSlide, id: 1, blocks: [
  { id: 'eq', type: 'equacao', data: { latex: ${JSON.stringify(PRODUTO)}, legenda: '' } },
  { id: 'eq2', type: 'equacao', data: { latex: 'y=x^2', legenda: '' } },
  { id: 'eq3', type: 'equacao', data: { latex: ${JSON.stringify(SISTEMA)}, legenda: '' } },
], grid: { colunas: [1], linhas: [1, 1, 1], areas: [['eq'], ['eq2'], ['eq3']] } }];
editor.active = 0;
let alvo = $state('');
let pronto = $state(false);
onMount(() => { pronto = true; });
window.escolher = (id) => { window.fechouBarra = false; alvo = id; };
window.fechouBarra = false;
const bloco = $derived(editor.slides[0].blocks.find((b) => b.id === alvo));
</script>
<div data-block="eq" id="a-eq" tabindex="-1" style="margin:80px 40px 0">bloco 1</div>
<div data-block="eq2" id="a-eq2" tabindex="-1" style="margin:40px">bloco 2</div>
<div data-block="eq3" id="a-eq3" tabindex="-1" style="margin:40px">bloco 3</div>
{#if pronto && bloco}
  {#key alvo}
    <BlockTools block={bloco} anchor={document.getElementById('a-' + alvo)!} onclose={() => { window.fechouBarra = true; alvo = ''; }} onedit={() => {}} oninsert={() => {}} />
  {/key}
{/if}
<ResolucaoHost />`,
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
  const page = await browser.newPage({ viewport: { width: 1240, height: 900 } });
  page.setDefaultTimeout(25000);
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.waitForFunction(() => typeof window.escolher === 'function');

  const botao = page.locator('[data-block-resolver]');

  // ── equação comum: nada para resolver, sem botão ──
  await page.evaluate(() => window.escolher('eq2'));
  await page.getByRole('toolbar').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Configurar bloco' }).count(), 1, 'a barra abriu');
  // espera a análise terminar (o motor é o mesmo da barra) antes de afirmar que o botão NÃO existe
  await page.evaluate(() =>
    import('/src/lib/block-studio/equacao/graficos/index.ts').then((m) => m.analisarExpressao('y=x^2')),
  );
  await page.waitForTimeout(PRAZO_CONFIRMAR_SEM_BOTAO_MS);
  assert.equal(await botao.count(), 0, 'y=x² não tem ferramenta: sem botão Calcular');

  // ── produto matricial: o botão aparece e abre a resolução ──
  await page.evaluate(() => window.escolher('eq'));
  await botao.waitFor();
  assert.equal((await botao.innerText()).trim(), 'Calcular');
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/barra-resolver.png`,
      clip: { x: 0, y: 40, width: 760, height: 120 },
    });
  await botao.click();
  const modal = page.locator('.eq-math-dialog[open]');
  await modal.locator('[data-produto-matricial] .pm-formula').waitFor();
  assert.equal(await modal.locator('.pm-tabela').count(), 3, 'A, B e C na tela');
  assert.equal(await page.evaluate(() => window.fechouBarra), true, 'a barra fecha ao abrir a resolução');
  assert.equal(await page.getByRole('toolbar').count(), 0);

  // anda um passo e fecha
  await modal.getByRole('button', { name: 'Próximo passo' }).click();
  await modal.getByRole('button', { name: 'Fechar ferramenta matemática', exact: true }).click();
  assert.equal(await page.locator('.eq-math-dialog').count(), 0, 'fechar remove o diálogo');

  // ── reabrir pela barra de novo começa do zero ──
  await page.evaluate(() => window.escolher('eq'));
  await botao.waitFor();
  await botao.click();
  await modal.locator('[data-produto-matricial] .pm-formula').waitFor();
  assert.equal(await modal.locator('.pm-passos input').inputValue(), '1', 'reabrir começa no passo 1');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.eq-math-dialog').count(), 0, 'Esc fecha o diálogo');

  // ── um sistema linear: o mesmo botão abre a calculadora com os três métodos ──
  await page.evaluate(() => window.escolher('eq3'));
  await botao.waitFor();
  assert.equal((await botao.innerText()).trim(), 'Calcular');
  await botao.click();
  const sl = page.locator('.eq-math-dialog[open] [data-sistema-linear]');
  await sl.locator('.sl-metodos').waitFor();
  assert.equal((await page.locator('.eq-math-dialog[open] .janela-titulo').innerText()).trim(), 'Sistema linear');
  assert.equal(await sl.locator('[role=tab]').count(), 3, 'Gauss, Cramer e gráfico');
  await sl.locator('[data-metodo=grafico]').click();
  await sl.locator('.slg').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.eq-math-dialog').count(), 0, 'Esc fecha o diálogo');

  assert.deepEqual(pageErrors, [], `sem exceções: ${pageErrors.join(' | ')}`);
  console.log('resolver-barra-browser: OK');
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(`${root}${fixture}${ext}`).catch(() => {})));
}
