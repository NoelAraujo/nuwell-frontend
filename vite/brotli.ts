// BROTLI NO LUGAR DO GZIP — o build sai pré-compactado e o preview o serve.
//
// Brotli compacta ~11–13% melhor que o gzip nos JS/CSS deste projeto (medido no
// build). O `vite preview` só compacta com gzip, na hora, e não tem opção para
// Brotli. Então:
//
// - `compactarPasta(dir)` / `compactarPastaAsync(dir)`: o NÚCLEO. Depois do build,
//   grava `<arquivo>.br` (qualidade 7 — ótimo equilíbrio entre taxa e tempo de build)
//   ao lado de cada arquivo de texto. Sem Vite em tempo de execução: o teste roda
//   contra uma pasta temporária (`node --test scripts/brotli.test.mjs`).
// - `arquivoBrotli(dir, url)`: qual `.br` responde a uma URL, sem sair da pasta.
// - `brotli()`: o PLUGIN, casca fina. Compacta em paralelo no fim do build e, no preview,
//   serve o `.br` a quem manda `Accept-Encoding: br`. Quem não aceita Brotli segue para
//   o gzip do próprio preview.
//
// No dev não há compressão: os arquivos não passam por rede, e compactar cada
// módulo na hora só gastaria CPU a cada recarga.

import { createReadStream, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, brotliCompressSync, constants } from 'node:zlib';
import type { Logger, Plugin } from 'vite';

const brotliCompressAsync = promisify(brotliCompress);

/** Qualidade 7: ~15-30x mais rápido que 11 com diferença mínima (~2-3%) no tamanho final. */
export const QUALIDADE_BROTLI = 7;

/** O que vale compactar. `woff2`, `webp`, `png`… já vêm compactados: Brotli não ganha nada. */
export const TIPOS: Readonly<Record<string, string>> = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

/** Abaixo disto o cabeçalho da compressão custa mais do que economiza (o mesmo teto do gzip do preview). */
export const TAMANHO_MINIMO = 1024;

function arquivosDe(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entrada) => {
    const caminho = join(dir, entrada.name);
    return entrada.isDirectory() ? arquivosDe(caminho) : [caminho];
  });
}

/**
 * Grava `<arquivo>.br` ao lado de cada arquivo compactável da pasta. Só grava quando
 * o `.br` fica MENOR que o original. Devolve os totais, para o log do build.
 */
export function compactarPasta(dir: string): { arquivos: number; antes: number; depois: number } {
  const total = { arquivos: 0, antes: 0, depois: 0 };
  for (const arquivo of arquivosDe(dir)) {
    if (!TIPOS[extname(arquivo).toLowerCase()]) continue;
    const original = readFileSync(arquivo);
    if (original.length < TAMANHO_MINIMO) continue;
    const compactado = brotliCompressSync(original, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: QUALIDADE_BROTLI,
        [constants.BROTLI_PARAM_SIZE_HINT]: original.length,
      },
    });
    if (compactado.length >= original.length) continue;
    writeFileSync(`${arquivo}.br`, compactado);
    total.arquivos++;
    total.antes += original.length;
    total.depois += compactado.length;
  }
  return total;
}

/**
 * Versão assíncrona em paralelo com concorrência limitada: aproveita a threadpool
 * da libuv sem estourar memória em containers de build (ex.: Railway).
 */
export async function compactarPastaAsync(dir: string): Promise<{ arquivos: number; antes: number; depois: number }> {
  const candidatos = arquivosDe(dir)
    .filter((arquivo) => Boolean(TIPOS[extname(arquivo).toLowerCase()]))
    .map((arquivo) => ({ arquivo, tamanho: statSync(arquivo).size }))
    .filter(({ tamanho }) => tamanho >= TAMANHO_MINIMO)
    .sort((a, b) => b.tamanho - a.tamanho);

  const total = { arquivos: 0, antes: 0, depois: 0 };
  if (!candidatos.length) return total;

  const concorrencia = Math.max(2, Math.min(availableParallelism(), 8));
  let proximo = 0;

  async function worker() {
    while (proximo < candidatos.length) {
      const item = candidatos[proximo++]!;
      const original = await readFile(item.arquivo);
      const compactado = await brotliCompressAsync(original, {
        params: {
          [constants.BROTLI_PARAM_QUALITY]: QUALIDADE_BROTLI,
          [constants.BROTLI_PARAM_SIZE_HINT]: original.length,
        },
      });
      if (compactado.length >= original.length) continue;
      await writeFile(`${item.arquivo}.br`, compactado);
      total.arquivos++;
      total.antes += original.length;
      total.depois += compactado.length;
    }
  }

  await Promise.all(Array.from({ length: Math.min(concorrencia, candidatos.length) }, () => worker()));
  return total;
}

/**
 * O `.br` que responde à URL, ou `null`. Barra final vira `index.html`. Nada fora da
 * pasta: `..` e afins são recusados depois de resolver o caminho.
 */
export function arquivoBrotli(dir: string, url: string): { arquivo: string; tipo: string } | null {
  let caminho: string;
  try {
    caminho = decodeURIComponent(url.split(/[?#]/, 1)[0] ?? '/');
  } catch {
    return null;
  }
  if (caminho.endsWith('/')) caminho += 'index.html';
  const raiz = resolve(dir);
  const original = resolve(raiz, `.${caminho}`);
  if (!original.startsWith(raiz + sep)) return null;
  const tipo = TIPOS[extname(original).toLowerCase()];
  const arquivo = `${original}.br`;
  if (!tipo || !existsSync(arquivo)) return null;
  return { arquivo, tipo };
}

export function brotli(): Plugin {
  let pasta = 'dist';
  let ehBuild = false;
  let logger: Logger | null = null;
  return {
    name: 'nuwell:brotli',
    configResolved(config) {
      pasta = resolve(config.root, config.build.outDir);
      ehBuild = config.command === 'build';
      logger = config.logger;
    },
    // `writeBundle` roda DEPOIS de gravar os arquivos (no Vite 8 o `closeBundle` dispara antes de `dist` existir); só o build compacta.
    async writeBundle() {
      if (!ehBuild) return;
      const { arquivos, antes, depois } = await compactarPastaAsync(pasta);
      const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
      logger?.info(`brotli: ${arquivos} arquivo(s), ${kb(antes)} → ${kb(depois)}`);
    },
    // Registrado ANTES do gzip do preview: quem aceita Brotli nem chega a ele.
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next();
        if (!/\bbr\b/.test(String(req.headers['accept-encoding'] ?? ''))) return next();
        const achado = arquivoBrotli(pasta, req.url ?? '/');
        if (!achado) return next();
        res.setHeader('Content-Type', achado.tipo);
        res.setHeader('Content-Encoding', 'br');
        res.setHeader('Content-Length', statSync(achado.arquivo).size);
        res.setHeader('Vary', 'Accept-Encoding');
        // Os arquivos de `assets/` têm hash no nome: nunca mudam. O resto (o HTML) revalida.
        res.setHeader(
          'Cache-Control',
          (req.url ?? '').startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
        );
        if (req.method === 'HEAD') return res.end();
        createReadStream(achado.arquivo).pipe(res);
      });
    },
  };
}
