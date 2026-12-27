// MEMÓRIA: não remover este import. Execute via npm test -- scripts/importacao-worker-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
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
import { strToU8, zipSync } from 'fflate';

// Teste de navegador do Worker de importação: um PPTX sintético grande é
// convertido fora da thread principal. Medimos os quadros de requestAnimationFrame
// durante o trabalho e cancelamos no meio; se a conversão rodasse na main thread,
// os intervalos entre quadros explodiriam.

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const FIXTURES = join(RAIZ, 'test-fixtures/importacao-minima');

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

/**
 * PPTX sintético dentro do teto de 24 MB. Sem compressão (`level: 0`) para o
 * tamanho real ser previsível e não esbarrar no limite de razão de compressão.
 * Cada slide tem muitos parágrafos: a conversão de 500 slides é trabalho real.
 */
function criarPptxGrande() {
  const slides = 400;
  const paragrafosPorSlide = 320;
  const entradas = {};
  const texto = 'O Sistema Solar e as leis de Kepler explicam o movimento dos planetas. ';
  for (let s = 1; s <= slides; s += 1) {
    const paragrafos = [];
    for (let p = 0; p < paragrafosPorSlide; p += 1) {
      paragrafos.push(`<a:p><a:r><a:t>Slide ${s} parágrafo ${p}: ${texto}</a:t></a:r></a:p>`);
    }
    const xml =
      '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" ' +
      'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
      '<p:cSld><p:spTree><p:sp><p:txBody>' +
      paragrafos.join('') +
      '</p:txBody></p:sp></p:spTree></p:cSld></p:sld>';
    entradas[`ppt/slides/slide${s}.xml`] = strToU8(xml);
  }
  const zip = zipSync(entradas, { level: 0 });
  assert.ok(zip.length < 24 * 1024 * 1024, `PPTX sintético precisa caber em 24 MB (${zip.length} bytes)`);
  return zip;
}

test('importação grande roda no Worker sem congelar a UI e o cancelamento funciona', { timeout: 240000 }, async () => {
  const temporario = await mkdtemp(join(tmpdir(), 'nuwell-importacao-worker-'));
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
    await page
      .getByRole('button', { name: /Importar apresentação|Import presentation/ })
      .first()
      .click();
    const dialog = page.locator('dialog[open]');
    await dialog.waitFor({ state: 'visible' });

    const pptx = criarPptxGrande();
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'grande.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      buffer: Buffer.from(pptx),
    });

    await dialog.locator('button[type="submit"]').click();
    await dialog.locator('.dash-import-progress').waitFor({ state: 'visible', timeout: 10000 });

    // A amostra começa com o Worker já trabalhando e resolve depois de ~1,2 s.
    const amostragem = page.evaluate(
      () =>
        new Promise((resolver) => {
          const intervalos = [];
          let ultimo = performance.now();
          const inicio = ultimo;
          const quadro = (agora) => {
            intervalos.push(agora - ultimo);
            ultimo = agora;
            if (agora - inicio < 1200) requestAnimationFrame(quadro);
            else
              resolver({
                quadros: intervalos.length,
                maiorIntervalo: Math.max(...intervalos),
                duracao: agora - inicio,
              });
          };
          requestAnimationFrame(quadro);
        }),
    );
    // Só cancela depois que o Worker reporta progresso real (descompactando/validando),
    // garantindo que o trabalho pesado já começou fora da thread principal.
    await page.waitForFunction(() =>
      Boolean(document.querySelector('dialog[open] .dash-import-progress .dash-import-detail')?.textContent?.trim()),
    );

    const aindaAberto = await dialog.isVisible();
    assert.ok(aindaAberto, 'o PPTX sintético precisa continuar importando para o teste de cancelamento');
    const cancelar = dialog.getByRole('button', { name: /Cancelar importação|Cancel import/ });
    await cancelar.waitFor({ state: 'visible', timeout: 5000 });
    await cancelar.click();

    await dialog.locator('[role="alert"]').waitFor({ state: 'visible', timeout: 10000 });
    const mensagem = await dialog.locator('[role="alert"]').innerText();
    assert.match(mensagem, /cancelada|cancelled/i);

    const medida = await amostragem;
    assert.ok(medida.quadros >= 20, `esperava quadros suficientes durante a importação (${JSON.stringify(medida)})`);
    assert.ok(
      medida.maiorIntervalo < 250,
      `a UI não pode congelar durante a importação (maior intervalo entre quadros: ${medida.maiorIntervalo.toFixed(1)} ms)`,
    );

    // Fallback seguro: sem `Worker` global, o mesmo núcleo roda na main thread
    // com yields e a importação pequena continua funcionando.
    await dialog.getByRole('button', { name: /^Cancelar$|^Cancel$/ }).click();
    const contextoFallback = await navegador.newContext({ viewport: { width: 1440, height: 960 } });
    await contextoFallback.addInitScript(() => {
      Object.defineProperty(window, 'Worker', { value: undefined, configurable: true });
    });
    const pageFallback = await contextoFallback.newPage();
    const errosFallback = [];
    pageFallback.on('pageerror', (erro) => errosFallback.push(erro.message));
    pageFallback.on('console', (mensagem) => {
      if (mensagem.type() === 'error') errosFallback.push(mensagem.text());
    });
    await pageFallback.goto(`${origem}/?tela=projetos`, { waitUntil: 'domcontentloaded' });
    await pageFallback
      .getByRole('button', { name: /Importar apresentação|Import presentation/ })
      .first()
      .click();
    const dialogFallback = pageFallback.locator('dialog[open]');
    await dialogFallback.waitFor({ state: 'visible' });
    await dialogFallback.locator('input[type="file"]').setInputFiles({
      name: 'astronomia.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      buffer: readFileSync(join(FIXTURES, 'astronomia.pptx')),
    });
    await dialogFallback.locator('button[type="submit"]').click();
    await pageFallback.waitForURL((url) => url.searchParams.has('projeto'), { timeout: 60000 });
    await pageFallback.locator('.filmstrip-slide').first().waitFor({ state: 'visible', timeout: 30000 });
    assert.ok((await pageFallback.locator('.filmstrip-slide').count()) > 0, 'fallback sem Worker precisa abrir o deck');
    assert.deepEqual(errosFallback, [], 'fallback sem Worker não pode gerar erros');
    await contextoFallback.close();

    assert.deepEqual(requisicoesApiProjetos, [], 'o modo navegador não pode chamar /api/projetos*');
    assert.deepEqual(errosDePagina, [], 'sem erros de página');
    assert.deepEqual(errosDeConsole, [], 'sem erros de console');
  } finally {
    await navegador?.close().catch(() => {});
    if (servidor) await new Promise((resolver) => servidor.close(resolver)).catch(() => {});
    await rm(temporario, { recursive: true, force: true });
  }
});
