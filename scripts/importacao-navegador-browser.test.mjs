// AVISO DE MEMÓRIA: rode via `./scripts/teste-memoria-limitada.sh node --test scripts/importacao-navegador-browser.test.mjs`
// ou `npm test -- scripts/importacao-navegador-browser.test.mjs` (cgroup de 4 GiB).
// O teste compila o site estático em pasta temporária, sobe um servidor com COOP/COEP
// e importa Beamer (com imagens) e Markdown no modo navegador, sem /api/projetos.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { build } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { player3d } from '../vite/player3d.ts';
import { chromium } from 'playwright';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const CORPUS = join(RAIZ, 'test-fixtures/corpus-importacao');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

function cabecalhos(tipo) {
  return {
    'content-type': tipo,
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-embedder-policy': 'require-corp',
    'cross-origin-resource-policy': 'same-origin',
    'x-content-type-options': 'nosniff',
  };
}

async function garantirArtefatosDeBuild() {
  if (!existsSync(join(RAIZ, 'src/lib/block-studio/equacao/graficos/engine.bundle.js'))) {
    execFileSync(process.execPath, ['scripts/build-equation-engine.mjs'], { cwd: RAIZ, stdio: 'ignore' });
  }
  if (!existsSync(join(RAIZ, 'mockups/figuras-tikz/vendor/tikz-core.js'))) {
    execFileSync(process.execPath, ['scripts/build-tikz-core.mjs'], { cwd: RAIZ, stdio: 'ignore' });
  }
}

async function compilarEstatico(destino) {
  await garantirArtefatosDeBuild();
  await build({
    configFile: false,
    logLevel: 'error',
    root: RAIZ,
    resolve: { alias: { $lib: join(RAIZ, 'src/lib') } },
    // `player3d()` resolve o módulo virtual que a exportação HTML importa sob demanda.
    plugins: [svelte(), player3d()],
    worker: { format: 'es' },
    build: {
      outDir: destino,
      emptyOutDir: true,
      rollupOptions: { input: join(RAIZ, 'index.html') },
    },
  });
}

function servidorEstatico(dist, requisicoesApiProjetos) {
  return createServer((req, res) => {
    void (async () => {
      try {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        const caminho = decodeURIComponent(url.pathname);
        if (caminho.startsWith('/api/projetos')) {
          requisicoesApiProjetos.push(caminho);
          res.writeHead(404, cabecalhos('text/plain; charset=utf-8'));
          res.end('sem servidor');
          return;
        }
        if (caminho === '/api/status') {
          // O app pergunta se há serviço local; responder 404 sujaria o console.
          res.writeHead(200, cabecalhos('application/json; charset=utf-8'));
          res.end(JSON.stringify({ servico: 'estatico', protocol: 1 }));
          return;
        }
        if (caminho.startsWith('/api/')) {
          res.writeHead(404, cabecalhos('text/plain; charset=utf-8'));
          res.end('sem servidor');
          return;
        }
        if (caminho === '/favicon.ico') {
          res.writeHead(204, cabecalhos('image/x-icon'));
          res.end();
          return;
        }
        const ehRotaDoApp = ['/', '/projetos', '/projetos/', '/editor', '/editor/'].includes(caminho);
        let arquivo = resolve(dist, `.${ehRotaDoApp ? '/index.html' : caminho}`);
        const dentro = arquivo === dist || arquivo.startsWith(dist + sep);
        if (!dentro || !existsSync(arquivo) || !statSync(arquivo).isFile()) {
          if (dentro && !extname(caminho)) arquivo = join(dist, 'index.html');
          else {
            res.writeHead(404, cabecalhos('text/plain; charset=utf-8'));
            res.end('não encontrado');
            return;
          }
        }
        const tipo = MIME[extname(arquivo).toLowerCase()] ?? 'application/octet-stream';
        res.writeHead(200, cabecalhos(tipo));
        res.end(await readFile(arquivo));
      } catch (erro) {
        res.writeHead(500, cabecalhos('text/plain; charset=utf-8'));
        res.end(String(erro));
      }
    })();
  });
}

function arquivoDeTeste(pasta, nome) {
  return {
    name: nome,
    mimeType: MIME[extname(nome).toLowerCase()] ?? 'application/octet-stream',
    buffer: readFileSync(join(pasta, nome)),
  };
}

async function abrirImportacao(page) {
  await page
    .getByRole('button', { name: /Importar apresentação|Import presentation/ })
    .first()
    .click();
  const dialog = page.locator('dialog[open]');
  await dialog.waitFor({ state: 'visible' });
  return dialog;
}

async function importar(page, dialog, arquivos) {
  await dialog.locator('input[type="file"]').setInputFiles(arquivos);
  await dialog.locator('button[type="submit"]').click();
  await page.waitForURL((url) => url.searchParams.has('projeto'), { timeout: 60000 });
  await page.locator('.filmstrip-slide').first().waitFor({ state: 'visible', timeout: 30000 });
}

test(
  'importa Beamer e Markdown no build estático, grava no IndexedDB e não chama /api/projetos',
  { timeout: 240000 },
  async () => {
    const temporario = await mkdtemp(join(tmpdir(), 'nuwell-importacao-browser-'));
    const dist = join(temporario, 'dist');
    const requisicoesApiProjetos = [];
    const errosDeConsole = [];
    const errosDePagina = [];
    let servidor;
    let navegador;
    try {
      await compilarEstatico(dist);
      servidor = servidorEstatico(dist, requisicoesApiProjetos);
      await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
      const porta = servidor.address().port;
      const origem = `http://127.0.0.1:${porta}`;

      navegador = await chromium.launch({ channel: 'chrome', headless: true });
      const context = await navegador.newContext({ viewport: { width: 1440, height: 960 } });
      const page = await context.newPage();
      page.on('pageerror', (erro) => errosDePagina.push(erro.message));
      page.on('console', (mensagem) => {
        if (mensagem.type() === 'error') errosDeConsole.push(mensagem.text());
      });

      await page.goto(`${origem}/?tela=projetos`, { waitUntil: 'domcontentloaded' });
      await page
        .getByRole('button', { name: /Importar apresentação|Import presentation/ })
        .first()
        .waitFor({ timeout: 30000 });

      const dialogBeamer = await abrirImportacao(page);
      const pastaBeamer = join(CORPUS, 'beamer-simples');
      await importar(page, dialogBeamer, [
        arquivoDeTeste(pastaBeamer, 'apresentacao-beamer.tex'),
        arquivoDeTeste(pastaBeamer, 'terra.jpg'),
        arquivoDeTeste(pastaBeamer, 'marte.jpg'),
        arquivoDeTeste(pastaBeamer, 'referencias-kepler.bib'),
      ]);
      const slidesBeamer = await page.locator('.filmstrip-slide').count();
      assert.ok(slidesBeamer > 0, 'o Beamer precisa abrir com slides');

      const dadosAposBeamer = await page.evaluate(async () => {
        const abrir = () =>
          new Promise((resolver, rejeitar) => {
            const pedido = indexedDB.open('nuwell-workspace-db');
            pedido.onsuccess = () => resolver(pedido.result);
            pedido.onerror = () => rejeitar(pedido.error);
          });
        const db = await abrir();
        const ler = (loja) =>
          new Promise((resolver, rejeitar) => {
            const pedido = db.transaction(loja, 'readonly').objectStore(loja).getAll();
            pedido.onsuccess = () => resolver(pedido.result);
            pedido.onerror = () => rejeitar(pedido.error);
          });
        const decks = await ler('decks');
        const assets = await ler('assets');
        const origens = await ler('origens');
        db.close();
        return {
          decks: decks.length,
          assets: assets.length,
          origens: origens.length,
          imagensNoTexto: decks.some((deck) => String(deck.texto).includes('data:image/')),
          referencias: decks.flatMap((deck) =>
            (String(deck.texto).match(/imagens\/[a-z0-9._-]+\.(?:png|jpe?g|webp|gif|avif|svg)/gi) ?? []).map(
              (referencia) => `${deck.nome}/${referencia}`,
            ),
          ),
          chaves: assets.map((asset) => asset.chave),
          origensTex: origens.some((origem) => String(origem.caminho).endsWith('.tex')),
        };
      });
      assert.ok(dadosAposBeamer.decks >= 1);
      assert.ok(dadosAposBeamer.assets > 0, 'as imagens do Beamer precisam estar no IndexedDB');
      assert.ok(dadosAposBeamer.origens > 0, 'os arquivos originais precisam estar no IndexedDB');
      assert.equal(dadosAposBeamer.origensTex, true);
      // As imagens saem do texto guardado do deck e ficam como assets referenciados.
      assert.equal(dadosAposBeamer.imagensNoTexto, false);
      assert.ok(dadosAposBeamer.referencias.length > 0, 'o deck precisa referenciar as imagens');
      for (const chave of dadosAposBeamer.referencias)
        assert.ok(dadosAposBeamer.chaves.includes(chave), `asset ausente: ${chave}`);

      await page.goto(`${origem}/?tela=projetos`, { waitUntil: 'domcontentloaded' });
      await page
        .getByRole('button', { name: /Importar apresentação|Import presentation/ })
        .first()
        .waitFor({ timeout: 30000 });
      const dialogMarkdown = await abrirImportacao(page);
      const pastaMarkdown = join(CORPUS, 'figuras-legenda-markdown');
      await importar(page, dialogMarkdown, [
        arquivoDeTeste(pastaMarkdown, 'exemplo-figuras-legenda.md'),
        arquivoDeTeste(pastaMarkdown, 'terra.webp'),
        arquivoDeTeste(pastaMarkdown, 'lua.jpg'),
      ]);
      const slidesMarkdown = await page.locator('.filmstrip-slide').count();
      assert.ok(slidesMarkdown > 0, 'o Markdown precisa abrir com slides');

      const decksFinais = await page.evaluate(async () => {
        const db = await new Promise((resolver, rejeitar) => {
          const pedido = indexedDB.open('nuwell-workspace-db');
          pedido.onsuccess = () => resolver(pedido.result);
          pedido.onerror = () => rejeitar(pedido.error);
        });
        const decks = await new Promise((resolver, rejeitar) => {
          const pedido = db.transaction('decks', 'readonly').objectStore('decks').getAll();
          pedido.onsuccess = () => resolver(pedido.result);
          pedido.onerror = () => rejeitar(pedido.error);
        });
        db.close();
        return decks.length;
      });
      assert.ok(decksFinais >= 2, 'as duas importações precisam virar decks separados');

      assert.deepEqual(requisicoesApiProjetos, [], 'o modo navegador não pode chamar /api/projetos*');
      assert.deepEqual(errosDePagina, [], 'sem erros de página');
      assert.deepEqual(errosDeConsole, [], 'sem erros de console');
    } finally {
      await navegador?.close().catch(() => {});
      if (servidor) await new Promise((resolver) => servidor.close(resolver)).catch(() => {});
      await rm(temporario, { recursive: true, force: true });
    }
  },
);
