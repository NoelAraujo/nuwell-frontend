// MEMÓRIA: não remover este import. Execute via npm test -- scripts/figura-legenda-zoom-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';

// Frações da altura do slide: imagem, quadro da imagem e legenda; e se a imagem ficou dentro do bloco.
const MEDIR = `(sel) => {
  const s = document.querySelector(sel + ' .deck-slide').getBoundingClientRect();
  const fig = document.querySelector(sel + ' .d-photo');
  const b = fig.getBoundingClientRect();
  const img = fig.querySelector('.figure-media img').getBoundingClientRect();
  const quadro = fig.querySelector('.figure-media').getBoundingClientRect();
  const cap = fig.querySelector('figcaption').getBoundingClientRect();
  return { imagem: img.height / s.height, quadro: quadro.height / s.height, legenda: cap.height / s.height, imagemDentro: img.top >= b.top - 1 && img.bottom <= cap.top + 1 };
}`;

function conferir(medida, referencia, onde) {
  assert.ok(medida.imagemDentro, `${onde}: a imagem saiu do bloco ou ficou sob a legenda`);
  assert.ok(medida.legenda <= medida.quadro * 0.35 + 0.01, `${onde}: legenda ${medida.legenda} maior que o teto`);
  assert.ok(
    Math.abs(medida.imagem - referencia.imagem) < 0.03,
    `${onde}: imagem ${medida.imagem} ≠ ${referencia.imagem}`,
  );
}

test('figura com legenda em altura fixa: a legenda satura no zoom alto e a imagem não some, no editor e no HTML', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'nuwell-legenda-zoom-'));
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
    const zoomEditor = async (zoom) => {
      await page.evaluate(
        async (z) => (await import('/src/lib/zoom/contentScale.svelte.ts')).contentScale.set(z),
        zoom,
      );
      await page.waitForTimeout(1200);
      return page.evaluate(`(${MEDIR})('.main-preview')`);
    };
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="560"><rect width="1500" height="560" fill="#456"/></svg>';
      editor.slides = [
        {
          id: 401,
          layout: 'center',
          square: false,
          category: '',
          number: '',
          footer: '',
          blocks: [
            { id: 'tit', type: 'titulo', data: { titulo: 'A Base de Dados', subtitulo: '', semSubtitulo: true } },
            { id: 'txt', type: 'texto', data: { texto: '27 participantes, 10 eletrodos e 10 repetições por gesto.' } },
            { id: 'rod', type: 'texto', data: { texto: 'Pegadas complexas excluídas.' } },
            {
              id: 'fig',
              type: 'figura',
              data: {
                tipo: 'imagem',
                imagem: 'data:image/svg+xml;base64,' + btoa(svg),
                alt: 'Gestos',
                estiloLegenda: 'simples',
                legenda: 'Exercício 2: 15 gestos (repouso, movimentos de punho e de dedos).',
              },
            },
          ],
          grid: {
            base: 'stack',
            colunas: [1, 1],
            linhas: [0.5, 2, 0.4],
            areas: [
              ['tit', 'tit'],
              ['txt', 'fig'],
              ['rod', 'rod'],
            ],
          },
        },
      ];
      editor.selectSlide(0);
      const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
      if (contentScale.alturaAcompanha) contentScale.toggleAltura();
    });
    const em100 = await zoomEditor(1);
    // Antes, a partir de ~300% a legenda tomava o bloco e empurrava a imagem para fora.
    for (const zoom of [3, 5]) conferir(await zoomEditor(zoom), em100, `editor a ${zoom * 100}%`);

    await page.locator('#file-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Gerar HTML/ }).click();
    const baixa = page.waitForEvent('download', { timeout: 40_000 });
    await page.locator('.html-export-dialog button[type=submit]').click();
    const arquivo = join(pasta, 'legenda.html');
    await (await baixa).saveAs(arquivo);

    const html = await contexto.newPage();
    await html.goto('file://' + arquivo, { waitUntil: 'load' });
    await html.waitForTimeout(600);
    await html.evaluate(() =>
      document.querySelectorAll('[data-fragment-index]').forEach((e) => e.setAttribute('data-fragment-state', 'past')),
    );
    conferir(await html.evaluate(`(${MEDIR})('.is-active')`), em100, 'HTML a 500%');
    // O player refaz legenda e imagem quando o zoom muda: a 100% fica como o editor a 100%.
    for (const zoom of ['100', '300']) {
      await html.locator('#nw-zoom-input').fill(zoom);
      await html.locator('#nw-zoom-input').dispatchEvent('input');
      await html.waitForTimeout(500);
      const medida = await html.evaluate(`(${MEDIR})('.is-active')`);
      conferir(medida, em100, `HTML a ${zoom}%`);
      if (zoom === '100')
        assert.ok(
          Math.abs(medida.legenda - em100.legenda) < 0.02,
          `HTML a 100%: legenda ${medida.legenda} ≠ ${em100.legenda}`,
        );
    }
  } finally {
    await browser.close();
    await vite.close();
    await rm(pasta, { recursive: true, force: true });
  }
});
