// MEMÓRIA: não remover este import. Use npm test -- scripts/equacao-edicao-escala-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarAssentar, aguardarFontes } from './aguardar.mjs';

// Editar o texto de uma equação não pode encolher o campo: os botões internos do MathLive transbordavam o bloco,
// o `limitarConteudo` lia isso como "não cabe" e reduzia o campo a ~20% em QUALQUER escala (inclusive 350%).
const CASOS = {
  sistema: '\\begin{cases} 2x + y - z = 8 \\\\ -3x - y + 2z = -11 \\\\ -2x + y + 2z = -3 \\end{cases}',
  simples: 'x^2 + y^2 = 1',
};
const nomes = Object.keys(CASOS);
const records = [{ f: 'nuwell/deck/1', v: 3, t: 'Edição de equação' }];
nomes.forEach((nome, k) =>
  records.push(
    {
      i: `s${String(k + 1).padStart(7, '0')}`,
      T: 'slide',
      d: { categoria: nome, rodape: '' },
      g: { base: 'coluna', areas: [[`e${k + 1}`]], linhas: [1], colunas: [1] },
    },
    { i: `e${k + 1}`, T: 'equacao', d: { latex: CASOS[nome], legenda: '' } },
  ),
);

test('o campo de edição da equação não é reduzido pelo encaixe do bloco', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-edicao-escala-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server;
  let browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(root, 'projetos', 'demo', 'deck.ndjson'),
      records.map((r) => JSON.stringify(r)).join('\n') + '\n',
    );
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page
      .locator('.filmstrip .deck-slide')
      .nth(nomes.length - 1)
      .waitFor();
    await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
    const medir = (idBloco) =>
      page
        .locator('.main-preview .deck-slide')
        .first()
        .evaluate((slide, id) => {
          const bloco = slide.querySelector(`[data-block=${id}]`);
          const campo = bloco.querySelector('math-field');
          let zoom = 1;
          for (let n = campo; n && n !== slide; n = n.parentElement) zoom *= Number(getComputedStyle(n).zoom) || 1;
          return {
            zoom,
            scrollW: bloco.scrollWidth,
            clientW: bloco.clientWidth,
            altura: campo.getBoundingClientRect().height,
          };
        }, idBloco);
    for (let i = 0; i < nomes.length; i += 1) {
      // A barra do bloco selecionado pode cobrir a miniatura; troca de slide sem hit-testing.
      await page.locator('.mesa-thumb-button').nth(i).dispatchEvent('click');
      for (const escala of [1, 3.5]) {
        await page.evaluate(async (v) => {
          const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
          contentScale.set(v);
        }, escala);
        await aguardarAssentar(page, { alvo: `.main-preview [data-block="e${i + 1}"]` });
        await page
          .locator(`.main-preview [data-block=e${i + 1}]`)
          .first()
          .click({ position: { x: 20, y: 20 } });
        await page
          .getByRole('button', { name: /Editar texto/ })
          .first()
          .click();
        const campo = page.locator(`.main-preview [data-block="e${i + 1}"] math-field`).first();
        await campo.waitFor({ state: 'visible' });
        await aguardarFontes(page);
        await aguardarAssentar(page, { alvo: `.main-preview [data-block="e${i + 1}"]` });
        const r = await medir(`e${i + 1}`);
        assert.ok(
          r.scrollW <= r.clientW + 1,
          `${nomes[i]} · escala ${escala}: o bloco não pode ter transbordo horizontal (${r.scrollW} > ${r.clientW})`,
        );
        assert.ok(
          r.zoom >= (escala === 1 ? 0.9 : 0.4),
          `${nomes[i]} · escala ${escala}: o campo foi reduzido a ${(r.zoom * 100).toFixed(0)}% do tamanho`,
        );
        // Sai da edição pelo botão da barra: no campo de equação o Escape é do MathLive.
        await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
        await campo.waitFor({ state: 'hidden' });
      }
    }
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
