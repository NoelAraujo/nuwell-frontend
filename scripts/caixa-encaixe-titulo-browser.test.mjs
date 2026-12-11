// MEMÓRIA: não remover este import. Execute via npm test -- scripts/caixa-encaixe-titulo-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';

// Por caixa: o título cabe inteiro (sem reticências) e o tamanho real da letra do corpo.
const MEDIR = `(sel) => [...document.querySelectorAll(sel + ' .d-box')].map((caixa) => {
  const h2 = caixa.querySelector('h2');
  const corpo = caixa.querySelector('.caixa-corpo');
  const letra = (el) => parseFloat(getComputedStyle(el).fontSize) * Number(getComputedStyle(el).zoom || 1);
  const recortados = [h2, ...h2.querySelectorAll('*')].filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible');
  return { titulo: h2.textContent.trim(), cortado: recortados.length > 0, letraTitulo: letra(h2), letraCorpo: letra(corpo) };
})`;

function conferir(caixas, onde) {
  assert.equal(caixas.length, 3, `${onde}: três caixas`);
  for (const caixa of caixas) assert.equal(caixa.cortado, false, `${onde}: título "${caixa.titulo}" cortado`);
  const corpos = caixas.map((c) => c.letraCorpo);
  assert.ok(
    Math.max(...corpos) - Math.min(...corpos) < 1,
    `${onde}: corpo com tamanhos diferentes ${corpos.join(', ')}`,
  );
  // O título longo encolhe sozinho; o corpo não acompanha a saturação do título.
  assert.ok(caixas[2].letraTitulo < caixas[0].letraTitulo, `${onde}: título longo deveria saturar antes`);
}

test('caixas: título satura para caber, corpo igual nas três, no editor e no HTML após mudar o zoom', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'nuwell-caixa-titulo-'));
  process.env.NUWELL_PROJECT_ROOT = pasta;
  const vite = await createServer({
    logLevel: 'error',
    cacheDir: join(pasta, '.vite'),
    server: { port: 0, hmr: false },
  });
  await vite.listen();
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const contexto = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const page = await contexto.newPage();
    page.setDefaultTimeout(20_000);
    await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/?tela=editor`);
    await page.locator('#main-preview').waitFor();
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      (await import('/src/lib/zoom/contentScale.svelte.ts')).contentScale.set(2.7);
      const caixa = (id, titulo) => ({ id, type: 'caixa', data: { titulo, texto: 'Texto curto da caixa.' } });
      editor.slides = [
        {
          id: 301,
          layout: 'center',
          square: false,
          category: '',
          number: '',
          footer: '',
          blocks: [caixa('a', 'Modelo Digital'), caixa('b', 'Sombra Digital'), caixa('c', 'Gêmeo Perfeito Integrado')],
          grid: { base: 'stack', colunas: [1, 1, 1], linhas: [1], areas: [['a', 'b', 'c']] },
        },
      ];
      editor.selectSlide(0);
    });
    await page.waitForTimeout(1500);
    conferir(await page.evaluate(`(${MEDIR})('.main-preview')`), 'editor');

    await page.locator('#file-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Gerar HTML/ }).click();
    const baixa = page.waitForEvent('download', { timeout: 40_000 });
    await page.locator('.html-export-dialog button[type=submit]').click();
    const arquivo = join(pasta, 'caixa.html');
    await (await baixa).saveAs(arquivo);

    const html = await contexto.newPage();
    await html.goto('file://' + arquivo, { waitUntil: 'load' });
    await html.waitForTimeout(600);
    await html.evaluate(() =>
      document.querySelectorAll('[data-fragment-index]').forEach((e) => e.setAttribute('data-fragment-state', 'past')),
    );
    conferir(await html.evaluate(`(${MEDIR})('.is-active')`), 'HTML a 270%');

    // O player reencaixa os blocos quando o zoom muda, para cima e para baixo.
    for (const zoom of ['400', '120']) {
      await html.locator('#nw-zoom-input').fill(zoom);
      await html.locator('#nw-zoom-input').dispatchEvent('input');
      await html.waitForTimeout(400);
      conferir(await html.evaluate(`(${MEDIR})('.is-active')`), `HTML a ${zoom}%`);
    }
  } finally {
    await browser.close();
    await vite.close();
    await rm(pasta, { recursive: true, force: true });
  }
});
