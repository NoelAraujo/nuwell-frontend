#!/usr/bin/env node
// Servidor estático do site oficial (Railway). Só serve `dist/`: sem dependências, sem listagem de
// diretório, sem rotas de arquivo. Regras: docs/ROTAS-LOCAIS-E-PUBLICAS.md, seção C.2.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Catálogo 3D (Grab3D): o navegador não fala direto com grab3d.com (CORS e COEP), então o catálogo,
// as miniaturas e os .glb passam por este servidor. Só destinos do índice validado, só GET.
import { criarCatalogos3d } from '../vite/catalogos3d.ts';
import { criarProxyUnkernelDistros } from '../vite/unkernelDistros.ts';

const catalogo3d = criarCatalogos3d();
const unkernelDistros = criarProxyUnkernelDistros();
const RAIZ = resolve(process.env.NUWELL_DIST ?? fileURLToPath(new URL('../dist', import.meta.url)));
const PORTA = Number(process.env.PORT ?? 8080);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gz': 'application/gzip',
  '.pdf': 'application/pdf',
};
const COMPACTAVEIS = new Set(['.html', '.js', '.mjs', '.css', '.svg', '.json', '.txt', '.xml', '.ttf', '.otf']);

// Desfaz o service worker de versões antigas do site, sem apagar IndexedDB/localStorage (projetos).
const KILL_SWITCH = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  await self.registration.unregister();
  for (const key of await caches.keys()) await caches.delete(key);
  await self.clients.claim();
})()));
`;
const CAMINHOS_SW = new Set(['/sw.js', '/service-worker.js', '/coi-serviceworker.js']);

const CABECALHOS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

function responder(res, status, corpo, extras = {}) {
  res.writeHead(status, { ...CABECALHOS, 'Cache-Control': 'no-store', ...extras });
  res.end(corpo);
}

/** Caminho de arquivo dentro de `dist`, ou null (fora da raiz, NUL, `..`). */
function resolverArquivo(caminho) {
  if (caminho.includes('\0')) return null;
  const arquivo = resolve(RAIZ, `.${caminho}`);
  if (arquivo !== RAIZ && !arquivo.startsWith(RAIZ + sep)) return null;
  return arquivo;
}

function destino(url) {
  const { pathname, searchParams } = new URL(url, 'http://localhost');
  let caminho;
  try {
    caminho = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (caminho === '/' || caminho === '/homepage' || caminho === '/homepage/') {
    const app = caminho === '/' && ['projeto', 'tela', 'code', 'sala'].some((chave) => searchParams.has(chave));
    return app ? '/index.html' : '/homepage/index.html';
  }
  if (/^\/(projetos|editor|stats|status)\/?$/.test(caminho) || /^\/join(\/.*)?$/.test(caminho)) return '/index.html';
  return caminho;
}

const servidor = createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD')
    return responder(res, 405, 'Método não permitido', { Allow: 'GET, HEAD' });
  if (req.url === '/health') return responder(res, 200, 'ok');
  if (req.url?.startsWith('/api/modelos3d/')) {
    if (req.method !== 'GET') return responder(res, 405, 'Método não permitido', { Allow: 'GET' });
    void catalogo3d.atender(req, res).then((tratado) => {
      if (!tratado && !res.headersSent) responder(res, 404, 'Não encontrado');
    });
    return;
  }
  if (req.url?.startsWith('/api/unkernel/distros/')) {
    void unkernelDistros.atender(req, res).then((tratado) => {
      if (!tratado && !res.headersSent) responder(res, 404, 'Não encontrado');
    });
    return;
  }
  const caminho = destino(req.url ?? '/');
  if (caminho === null) return responder(res, 400, 'Requisição inválida');
  if (CAMINHOS_SW.has(caminho)) {
    return responder(res, 200, req.method === 'HEAD' ? '' : KILL_SWITCH, {
      'Content-Type': 'application/javascript; charset=utf-8',
    });
  }
  const arquivo = resolverArquivo(caminho.endsWith('/') ? `${caminho}index.html` : caminho);
  if (!arquivo || !existsSync(arquivo) || !statSync(arquivo).isFile()) return responder(res, 404, 'Não encontrado');

  const extensao = extname(arquivo).toLowerCase();
  const tipo = MIME[extensao] ?? 'application/octet-stream';
  const comHash = caminho.startsWith('/assets/');
  const cabecalhos = {
    ...CABECALHOS,
    'Content-Type': tipo,
    'Cache-Control': comHash ? 'public, max-age=31536000, immutable' : 'no-cache',
    Vary: 'Accept-Encoding',
  };
  let enviar = arquivo;
  if (
    COMPACTAVEIS.has(extensao) &&
    /\bbr\b/.test(String(req.headers['accept-encoding'] ?? '')) &&
    existsSync(`${arquivo}.br`)
  ) {
    enviar = `${arquivo}.br`;
    cabecalhos['Content-Encoding'] = 'br';
  }
  cabecalhos['Content-Length'] = statSync(enviar).size;
  res.writeHead(200, cabecalhos);
  if (req.method === 'HEAD') return res.end();
  createReadStream(enviar).pipe(res);
});

servidor.listen(PORTA, '0.0.0.0', () => console.log(`Nuwell estático em :${PORTA} (${RAIZ})`));
