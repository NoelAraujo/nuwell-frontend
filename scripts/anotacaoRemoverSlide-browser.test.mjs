// MEMÓRIA: não remover este import. Use npm test -- scripts/anotacaoRemoverSlide-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao, aguardarSalvo } from './aguardar.mjs';

// Apagar o slide enquanto a anotação ainda está no debounce: o texto entra no
// slide ANTES da fotografia do histórico, então desfazer devolve slide + anotação.
test('anotação pendente entra no desfazer da remoção do slide', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-nota-remover-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    const linhas = [{ f: 'nuwell/deck/1', v: 3, t: 'Notas' }];
    for (let i = 1; i <= 2; i++) {
      linhas.push({
        i: `s000000${i}`,
        T: 'slide',
        d: { categoria: `S${i}`, rodape: '', cantosRetos: false },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [[`t${i}`]], rolagem: true },
      });
      linhas.push({ i: `t${i}`, T: 'titulo', d: { titulo: `Slide ${i}`, subtitulo: '' } });
    }
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(root, 'projetos', 'demo', 'deck.ndjson'),
      linhas.map((l) => JSON.stringify(l)).join('\n') + '\n',
    );
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.locator('#filmstrip-items .mesa-item-wrap').nth(1).waitFor();
    await aguardarCondicao(
      page,
      async () => {
        const { autossave } = await import('/src/lib/projetos/autossave.svelte.ts');
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return autossave.pronto && editor.slides.length === 2;
      },
      undefined,
      { mensagem: 'o editor não terminou de carregar a fixture' },
    );
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const { slideNotes } = await import('/src/lib/state/slideNotes.svelte.ts');
      editor.active = 1;
      slideNotes.open();
    });
    const campo = page.locator('#slide-notes-textarea');
    await campo.waitFor();
    await campo.pressSequentially('lembrete importante');
    // remove na hora (< 500 ms de debounce), pelo mesmo caminho dos atalhos/menu
    const antes = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const id = editor.slides[1].id;
      editor.removeSlides([id]);
      return { id, n: editor.slides.length };
    });
    assert.equal(antes.n, 1);
    await aguardarSalvo(page);
    const depois = await page.evaluate(async (id) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.desfazer();
      const s = editor.slides.find((x) => x.id === id);
      return { n: editor.slides.length, notes: s?.notes };
    }, antes.id);
    assert.equal(depois.n, 2);
    assert.equal(depois.notes, 'lembrete importante');
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    await rm(root, { recursive: true, force: true });
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
  }
});
