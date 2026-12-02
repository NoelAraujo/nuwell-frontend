// MEMÓRIA: não remover este import. Execute via npm test -- scripts/markdown-imagens-locais-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

// Regressão do travamento do painel Markdown: imagens locais são `data:` no deck e o Markdown
// mostrava tudo (30 fotos = 31 MB; 3 teclas levavam 7 s). O painel agora exibe uma referência curta.
test(
  'painel Markdown não despeja imagens locais no texto e preserva a imagem ao editar',
  { timeout: 120000 },
  async () => {
    const dataUrl = `data:image/png;base64,${randomBytes(300_000).toString('base64')}`;
    const raiz = await mkdtemp(join(tmpdir(), 'nuwell-md-imagens-'));
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = raiz;
    let server, browser;
    try {
      await mkdir(join(raiz, 'projetos/demo'), { recursive: true });
      const registros = [
        { f: 'nuwell/deck/1', v: 3, t: 'Imagens grandes' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'T' },
          g: { base: 'bento', colunas: [1, 1], linhas: [1], areas: [['foto', 'texto']] },
        },
        { i: 'foto', T: 'figura', d: { imagem: dataUrl, alt: 'foto da aula' } },
        { i: 'texto', T: 'texto', d: { texto: 'Legenda' } },
      ];
      await writeFile(
        join(raiz, 'projetos/demo/deck.ndjson'),
        registros.map((r) => JSON.stringify(r)).join('\n') + '\n',
      );
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(raiz, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
      const erros = [];
      page.on('pageerror', (e) => erros.push(e.message));
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      await page.locator('#main-preview [data-block="foto"]').waitFor();
      await page.locator('#markdown-panel-trigger').click();
      const textarea = page.locator('.painel-markdown .md-textarea');
      await textarea.waitFor();

      for (const modo of [0, 1]) {
        await page.locator('.painel-markdown .md-mode-btn').nth(modo).click();
        await page.waitForFunction(() =>
          document.querySelector('.painel-markdown .md-textarea')?.value.includes('nuwell-local:'),
        );
        const texto = await textarea.inputValue();
        assert.ok(
          texto.length < 5000,
          `modo ${modo}: o painel mostra referência curta, não ${texto.length} caracteres`,
        );
        assert.ok(!texto.includes('base64,'), `modo ${modo}: sem base64 no texto do painel`);
      }

      // Editar o texto pelo painel aplica a edição e mantém a imagem inteira no deck.
      await textarea.click();
      await page.keyboard.press('Control+End');
      await page.keyboard.type('\n\n');
      await page.waitForFunction(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.paraNDJSON().includes('"foto"');
      });
      await page.waitForTimeout(1500);
      const estado = await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const figura = editor.slide.blocks.find((b) => b.id === 'foto');
        return { imagem: figura.data.imagem.length, alt: figura.data.alt };
      });
      assert.equal(estado.imagem, dataUrl.length, 'a imagem local continua inteira no deck');
      assert.equal(estado.alt, 'foto da aula');
      assert.deepEqual(erros, []);
    } finally {
      await browser?.close();
      await server?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
    }
  },
);
