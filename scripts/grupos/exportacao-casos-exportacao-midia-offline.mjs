// Caso do grupo exportacao (veio de scripts/exportacao-midia-offline-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/exportacao-midia-offline-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

const VIDEO = Buffer.from(
  'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAJVEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEyTbuMU6uEHFO7a1OsggI/7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjMuMS4xMDNXQYxMYXZmNjMuMS4xMDNEiYhAeQAAAAAAABZUrmvXrgEAAAAAAABO14EBc8WIlqISCuZq1omcgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPjg4QF9eEA4JCwgSC6gSCagQJVsIRVuYEBVe6BAOwBAAAAAAAAAgAAElTDZ/pzc59jwIBnyJlFo4dFTkNPREVSRIeMTGF2ZjYzLjEuMTAzc3PVY8CLY8WIlqISCuZq1olnyKBFo4dFTkNPREVSRIeTTGF2YzYzLjEuMTAzIGxpYnZweGfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDAuNDAwMDAwMDAwAB9DtnVAiOeBAKO+gQAAgBADAJ0BKiAAIAAARwiFhYiFhIgCAgJ1qgP4A/oCCFkMvQD+/W7z/+OZNzDE/45t//FhPA4oyP/xUQCjlYEAZACxAQAFEKwAGAAYWC/0AAhwAKOVgQDIALEBAAUQrAAYABhYL/QACHAAo5WBASwAsQEABRCsABgAGFgv9AAIcAAcU7trkbuPs4EAt4r3gQHxggGx8IED',
  'base64',
);

test('exporta vídeo e GLBs Draco, Meshopt e KTX2 para abrir do disco sem rede', async () => {
  const raiz = await raizDaSessao();
  process.env.NUWELL_PROJECT_ROOT = raiz;
  const vite = await subirEditor({
    logLevel: 'error',
    cacheDir: join(raiz, '.vite'),
    server: { port: 0, hmr: false },
  });
  let browser;
  try {
    const projeto = join(raiz, 'projetos/demo');
    await mkdir(join(projeto, 'videos'), { recursive: true });
    await mkdir(join(projeto, 'modelos'), { recursive: true });
    await writeFile(join(projeto, 'videos/amostra.webm'), VIDEO);
    for (const tipo of ['draco', 'meshopt', 'basis']) {
      await writeFile(join(projeto, `modelos/${tipo}.glb`), await readFile(`scripts/fixtures/objeto3d/${tipo}.glb`));
    }
    await vite.listen();
    browser = await abrirNavegador({
      channel: 'chrome',
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    const contexto = await browser.newContext({ acceptDownloads: true });
    const page = await contexto.newPage();
    await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/?tela=editor`);
    page.setDefaultTimeout(15_000);
    await page.locator('#main-preview').waitFor();
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const { autossave } = await import('/src/lib/projetos/autossave.svelte.ts');
      const { criarDadosObjeto3d } = await import('/src/lib/blocos/objeto3d/modelo.ts');
      const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
      presentationMotion.animation.mode = 'static';
      autossave.nome = 'demo';
      editor.slides = ['draco', 'meshopt', 'basis'].map((tipo, i) => {
        const dados = criarDadosObjeto3d();
        dados.modelo.arquivo = `modelos/${tipo}.glb`;
        return {
          id: i + 1,
          layout: 'columns',
          number: '',
          category: '',
          footer: '',
          square: false,
          blocks: [
            { id: 'modelo', type: 'objeto3d', data: dados },
            {
              id: 'video',
              type: 'video',
              data: { url: 'videos/amostra.webm', mudo: true },
            },
          ],
          grid: { base: 'columns', colunas: [1, 1], linhas: [1], areas: [['modelo', 'video']] },
        };
      });
      editor.selectSlide(0);
    });

    for (const formato of ['html', 'zip']) {
      await page.locator('#file-menu-trigger').click();
      await page.getByRole('menuitem', { name: /Gerar HTML/ }).click();
      if (formato === 'zip') await page.locator('input[name=formato][value=zip]').check();
      const download = page.waitForEvent('download', { timeout: 45_000 });
      await page.locator('.html-export-dialog button[type=submit]').click();
      const destino = join(raiz, formato === 'html' ? 'demo.html' : 'demo.zip');
      await (await download).saveAs(destino);

      let documento = destino;
      if (formato === 'zip') {
        const entradas = unzipSync(await readFile(destino));
        documento = join(raiz, 'zip', 'index.html');
        for (const [nome, bytes] of Object.entries(entradas)) {
          const caminho = join(raiz, 'zip', nome);
          await mkdir(dirname(caminho), { recursive: true });
          await writeFile(caminho, bytes);
        }
        const videos = Object.keys(entradas).filter((nome) => nome.endsWith('.webm'));
        assert.equal(videos.length, 1);
        assert.ok(Buffer.from(entradas[videos[0]]).equals(VIDEO));
      }
      const offline = await contexto.newPage();
      offline.on('pageerror', (erro) => console.error(erro));
      offline.on('console', (msg) => {
        if (msg.type() === 'warning' || msg.type() === 'error') console.log(msg.text());
      });
      try {
        const pedidos = [];
        await offline.route(/^https?:/, (route) => {
          pedidos.push(route.request().url());
          return route.abort();
        });
        await offline.goto(pathToFileURL(documento).href);
        const video = offline.locator('.is-active video');
        await video.evaluate((el) => el.play());
        await offline.waitForFunction(() => document.querySelector('.is-active video')?.currentTime > 0);
        for (let i = 0; i < 3; i++) {
          const modelo = offline.locator('.is-active .objeto3d canvas');
          await modelo.waitFor({ state: 'visible', timeout: 15_000 });
          assert.ok(await modelo.evaluate((el) => el.width > 0 && el.height > 0));
          if (i < 2) await offline.locator('#nw-next-btn').click();
        }
        assert.deepEqual(pedidos, []);
      } finally {
        await offline.close();
      }
    }
  } finally {
    await browser?.close();
    await vite.close();
    await rm(raiz, { recursive: true, force: true });
  }
});
