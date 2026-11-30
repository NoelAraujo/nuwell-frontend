// MEMÓRIA: não remover este import. Use npm test -- scripts/figuraEstudioUpload-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

// PNG 2×2 vermelho.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4z8DAwMDAwMAAAP8BAfuw1wQAAAAASUVORK5CYII=',
  'base64',
);

// O estúdio de figura que o usuário abre (FiguraEstudio + runtime de public/figure-studio)
// troca a imagem e, ao aplicar, GRAVA os arquivos no projeto: o bloco aponta para
// um asset persistente em /api/projetos/<projeto>/imagens/, nunca para blob: ou data:.
test('estúdio de figura: substituir imagem e aplicar grava o arquivo no projeto', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-figura-upload-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    const pasta = join(root, 'projetos', 'demo');
    await mkdir(join(pasta, 'imagens'), { recursive: true });
    await writeFile(join(pasta, 'imagens', 'original.png'), PNG);
    await writeFile(
      join(pasta, 'deck.ndjson'),
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Figura' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'TESTE', rodape: '', cantosRetos: false },
          g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['fig']], rolagem: true },
        },
        {
          i: 'fig',
          T: 'figura',
          d: { tipo: 'imagem', imagem: '/api/projetos/demo/imagens/original.png', alt: '', legenda: '' },
        },
      ]
        .map((l) => JSON.stringify(l))
        .join('\n') + '\n',
    );
    const arquivoNovo = join(root, 'nova.png');
    await writeFile(arquivoNovo, PNG);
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
    if ((await page.locator('#slide-estrutura-trigger').getAttribute('aria-pressed')) === 'true')
      await page.locator('#slide-estrutura-trigger').click();
    await page.locator('#main-preview [data-block="fig"]').click({ position: { x: 40, y: 30 } });
    await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
    const aplicar = page.locator('[data-figure-apply]');
    await aplicar.waitFor({ state: 'visible', timeout: 20000 });
    // ferramenta "Substituir imagem", pela busca da aba "Todas as opções"
    await page.locator('[data-figure-mode="all"]').click();
    await page.locator('[data-figure-search]').fill('substituir');
    await page
      .locator('.block-studio-side')
      .getByText('Substituir imagem', { exact: true })
      .filter({ visible: true })
      .first()
      .click();
    await page.locator('[data-figure-file]').setInputFiles(arquivoNovo);
    // O upload é assíncrono: o histórico habilita o desfazer só quando o rasterizado terminou e `busy` caiu.
    await page.waitForFunction(() => {
      const desfazer = document.querySelector('dialog[open] [data-figure-undo]');
      return desfazer && !desfazer.disabled;
    });
    await aplicar.click();
    await aplicar.waitFor({ state: 'hidden', timeout: 20000 });

    const imagem = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.slides[0].blocks.find((b) => b.id === 'fig').data.imagem;
    });
    assert.match(imagem, /^\/api\/projetos\/demo\/imagens\/[^/…]+\.png$/, 'o bloco aponta para um asset do projeto');
    const nome = decodeURIComponent(imagem.split('/').pop());
    assert.ok((await readdir(join(pasta, 'imagens'))).includes(nome), `${nome} foi gravado em projetos/demo/imagens/`);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    await rm(root, { recursive: true, force: true });
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
  }
});
