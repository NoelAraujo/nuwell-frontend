// MEMÓRIA: não remover este import. Execute via npm test -- scripts/slider-figura-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { firefox } from 'playwright';

test('slider na janela da figura acompanha um arraste contínuo', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-volume-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    const records = [
      { f: 'nuwell/deck/1', v: 3, t: 'Integral dupla' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'Teste', rodape: '' },
        g: { base: 'coluna', areas: [['e']], linhas: [1], colunas: [1] },
      },
      {
        i: 'e',
        T: 'equacao',
        d: { latex: String.raw`\int_0^1\int_0^{1-x}(2+x+y)\,dy\,dx`, grafico: { ativo: false } },
      },
    ];
    await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), records.map(JSON.stringify).join('\n') + '\n');
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await firefox.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      const { estadoFiguraEquacao } = await import('/src/lib/state/figuraEquacao.svelte.ts');
      const { analisarExpressao } = await import('/src/lib/block-studio/equacao/graficos/index.ts');
      const source = String.raw`\int_0^1\int_0^{1-x}(2+x+y)\,dy\,dx`;
      const result = await analisarExpressao(source);
      estadoFiguraEquacao.abrir(
        { id: 'volume', rotulo: 'Integral dupla', plotCandidate: result.candidates[0].plotCandidate },
        source,
      );
    });
    const janela = page.locator('.eq-figura-dialog');
    await janela.getByRole('button', { name: 'Configurações da figura' }).click();
    const range = janela.getByRole('slider', { name: 'Quanto exibir' });
    await range.waitFor({ timeout: 30000 });
    await range.scrollIntoViewIfNeeded();
    const r = await range.boundingBox();
    assert.ok(r);
    await page.mouse.move(r.x + r.width * 0.15, r.y + r.height / 2);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width * 0.65, r.y + r.height / 2, { steps: 5 });
    await page.waitForTimeout(600);
    await page.mouse.move(r.x + r.width * 0.9, r.y + r.height / 2, { steps: 5 });
    await page.mouse.up();
    assert.ok(Number(await range.inputValue()) >= 85, 'arraste na janela da figura deve acompanhar o ponteiro');
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
    await rm(root, { recursive: true, force: true });
  }
});
