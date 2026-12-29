/** Serviço local de produção: npm run build && npm run serve:local. Node >=24. */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { abrirPastaDeProjetos } from '../../vite/projetos.ts';
import { criarServico } from '../../vite/servico.ts';

const raiz = resolve(process.env.NUWELL_ROOT ?? process.cwd());
const dist = resolve(raiz, 'dist');
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
};

const server = createServer((req, res) => {
  void service
    .atender(req, res, () => {
      void (async () => {
        try {
          const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
          const pathname = decodeURIComponent(parsedUrl.pathname);
          const ehRaizHomepage =
            pathname === '/' &&
            !parsedUrl.searchParams.has('projeto') &&
            !parsedUrl.searchParams.has('tela') &&
            !parsedUrl.searchParams.has('code') &&
            !parsedUrl.searchParams.has('sala');
          const relativo =
            ehRaizHomepage || pathname === '/homepage' || pathname === '/homepage/'
              ? '/homepage/index.html'
              : pathname === '/' ||
                  pathname === '/projetos' ||
                  pathname === '/projetos/' ||
                  pathname === '/editor' ||
                  pathname === '/editor/' ||
                  pathname === '/join' ||
                  pathname.startsWith('/join/')
                ? '/index.html'
                : pathname;
          const path = resolve(dist, `.${relativo}`);
          if (!path.startsWith(dist + sep)) {
            res.writeHead(403);
            res.end();
            return;
          }
          const info = await stat(path);
          if (!info.isFile()) {
            res.writeHead(404);
            res.end('Não encontrado.');
            return;
          }
          const contentType = mime[extname(path)] ?? 'application/octet-stream';
          const headers: Record<string, string> = {
            'content-type': contentType,
            'x-content-type-options': 'nosniff',
          };
          if (contentType === 'image/svg+xml') {
            headers['content-security-policy'] =
              "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox";
          }
          res.writeHead(200, headers);
          res.end(await readFile(path));
        } catch (erro) {
          const code = (erro as NodeJS.ErrnoException)?.code;
          if (code && code !== 'ENOENT' && code !== 'ENOTDIR') {
            console.error('[nuwell:serve] Erro ao servir arquivo estático:', erro);
            if (!res.headersSent) {
              res.writeHead(500);
              res.end('Erro interno ao ler arquivo.');
              return;
            }
          }
          if (!res.headersSent) {
            res.writeHead(404);
            res.end('Não encontrado.');
          }
        }
      })();
    })
    .catch((erro) => {
      console.error('[nuwell:serve] Erro inesperado na requisição:', erro);
      if (!res.headersSent) {
        res.writeHead(500);
        res.end('Erro interno do servidor.');
      }
    });
});

const raizProjetos = resolve(process.env.NUWELL_PROJECT_ROOT ?? raiz);
const service = await criarServico(raizProjetos, abrirPastaDeProjetos(raizProjetos), server);
server.listen(Number(process.env.PORT ?? 5190), '127.0.0.1', () => {
  process.stdout.write(`Nuwell em http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}\n`);
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void service.fechar().finally(() => server.close());
  });
}
