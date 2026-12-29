// Build estático do app (modo navegador) e o servidor que o entrega, para os testes sem backend.
// O build leva a maior parte do tempo: é feito UMA vez por processo e reaproveitado pelos casos.
import '../exigir-limite-memoria.mjs';
import { after } from 'node:test';
import { existsSync, statSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { build } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { player3d } from '../../vite/player3d.ts';

const RAIZ = fileURLToPath(new URL('../..', import.meta.url));

export const MIME = {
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

export function cabecalhos(tipo) {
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
    execFileSync(process.execPath, ['scripts/build/build-equation-engine.mjs'], { cwd: RAIZ, stdio: 'ignore' });
  }
  if (!existsSync(join(RAIZ, 'mockups/figuras-tikz/vendor/tikz-core.js'))) {
    execFileSync(process.execPath, ['scripts/build/build-tikz-core.mjs'], { cwd: RAIZ, stdio: 'ignore' });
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

let dist;
let compilacao;
/** Pasta do site compilado (só leitura para os casos). */
export async function distEstatico() {
  compilacao ??= (async () => {
    dist = await mkdtemp(join(tmpdir(), 'nuwell-dist-'));
    await compilarEstatico(dist);
    return dist;
  })();
  return compilacao;
}
after(async () => {
  if (dist) await rm(dist, { recursive: true, force: true });
});

export function servidorEstatico(dist, requisicoesApiProjetos) {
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
