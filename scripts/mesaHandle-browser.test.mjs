// MEMÓRIA: não remover este import. Execute via npm test -- scripts/mesaHandle-browser.test.mjs
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarAssentar } from './aguardar.mjs';

const records = [
  { f: 'nuwell/deck/1', v: 3, t: 'Mesa' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'A' },
    g: { base: 'coluna', areas: [['t']], linhas: [1], colunas: [1] },
  },
  { i: 't', T: 'titulo', d: { titulo: 'Olá', subtitulo: '' } },
];
test('duplo clique no handler da mesa segue a regra dos 50%', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-mesa-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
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
    await page.locator('.mesa-resize').waitFor();
    const estado = () =>
      page.evaluate(() => {
        const mesa = document.querySelector('.mesa-slides'),
          h = document.querySelector('.mesa-resize');
        return {
          colapsada: mesa.classList.contains('is-collapsed'),
          altura: Math.round(mesa.getBoundingClientRect().height),
          chevron: h.dataset.acao,
          max: Number(h.getAttribute('aria-valuemax')),
          valor: Number(h.getAttribute('aria-valuenow')),
        };
      });
    const arrastarPara = async (alvo) => {
      const b = await page.locator('.mesa-resize').boundingBox();
      const x = b.x + b.width / 2,
        y = b.y + b.height / 2;
      const atual = (await estado()).valor;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y - (alvo - atual), { steps: 6 });
      await page.mouse.up();
      await aguardarAssentar(page, { alvo: '.mesa-slides' });
    };
    // Registra a altura da mesa a cada quadro durante o duplo clique: a animação aparece como valores intermediários.
    const duplo = async () => {
      await page.evaluate(() => {
        window.__h = [];
        const mesa = document.querySelector('.mesa-slides');
        const laco = () => {
          window.__h.push(Math.round(mesa.getBoundingClientRect().height));
          if (window.__lendo) requestAnimationFrame(laco);
        };
        window.__lendo = true;
        requestAnimationFrame(laco);
      });
      await page.locator('.mesa-resize').dblclick({ position: { x: 20, y: 6 } });
      // Espera a transição de altura terminar; a animação continua ligada e é medida pelos quadros.
      await aguardarAssentar(page, { alvo: '.mesa-slides' });
      const alturas = await page.evaluate(() => {
        window.__lendo = false;
        return window.__h;
      });
      const intermediarios = new Set(alturas.filter((v) => v > Math.min(...alturas) && v < Math.max(...alturas)));
      console.log('alturas por quadro', JSON.stringify([...new Set(alturas)]));
      assert.ok(
        intermediarios.size >= 3,
        `a mesa deveria animar a altura (valores intermediários: ${intermediarios.size})`,
      );
    };
    const SOBE = 'expandir',
      DESCE = 'recolher';
    let e = await estado();
    console.log('inicial', JSON.stringify(e));
    const max = e.max;
    await arrastarPara(Math.round(max * 0.3));
    e = await estado();
    assert.ok(
      Math.abs(e.altura - 112) <= 2,
      `o arrasto deve seguir o ponteiro sem animação de atraso (altura ${e.altura})`,
    );
    console.log('30%', JSON.stringify(e));
    assert.equal(e.chevron, DESCE, 'abaixo de 50%: a seta aponta para baixo (recolher)');
    await duplo();
    e = await estado();
    console.log('após duplo clique a 30%', JSON.stringify(e));
    assert.ok(e.colapsada, 'abaixo de 50%: duplo clique recolhe');
    assert.equal(e.chevron, SOBE, 'recolhida: a seta aponta para cima (expandir)');
    await duplo();
    e = await estado();
    console.log('após duplo clique recolhida', JSON.stringify(e));
    assert.ok(!e.colapsada && e.valor >= max - 1, 'recolhida: duplo clique expande a 100%');
    assert.equal(e.chevron, DESCE, '100%: a seta aponta para baixo (recolher)');
    await arrastarPara(Math.round(max * 0.7));
    e = await estado();
    console.log('70%', JSON.stringify(e));
    assert.equal(e.chevron, SOBE, 'a partir de 50%: a seta aponta para cima (expandir)');
    await duplo();
    e = await estado();
    console.log('após duplo clique a 70%', JSON.stringify(e));
    assert.ok(!e.colapsada && e.valor >= max - 1, 'a partir de 50%: duplo clique expande a 100%');
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
