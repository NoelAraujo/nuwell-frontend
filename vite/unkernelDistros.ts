import { existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

/**
 * Proxy somente leitura para as imagens oficiais (.erofs) da versão instalada do `unkernel`.
 * Necessário porque o site exige COEP (`require-corp`), o que bloqueia fetch direto para
 * GitHub Releases (redirecionamentos sem cabeçalho CORP).
 *
 * Lista estrita de arquivos permitidos — não é proxy de URLs arbitrárias.
 */
const ARQUIVOS_PERMITIDOS = new Set(['distros.json', 'alpine.erofs', 'debian.erofs']);
const PREFIXO_ROTA = '/api/unkernel/distros/';
const VERSAO_FALLBACK = '0.2.0-261124-75694e2';

let versaoCache: string | null = null;

function lerJsonSeguro(caminho: string): Record<string, unknown> | null {
  try {
    if (!existsSync(caminho)) return null;
    return JSON.parse(readFileSync(caminho, 'utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function obterVersaoUnkernel(): string {
  if (versaoCache) return versaoCache;
  const raiz = fileURLToPath(new URL('..', import.meta.url));
  const pkgModulo = lerJsonSeguro(`${raiz}/node_modules/unkernel/package.json`);
  if (typeof pkgModulo?.version === 'string' && pkgModulo.version.trim()) {
    versaoCache = pkgModulo.version.trim();
    return versaoCache;
  }
  const pkgApp = lerJsonSeguro(`${raiz}/package.json`);
  const deps = pkgApp?.dependencies as Record<string, unknown> | undefined;
  const spec = typeof deps?.unkernel === 'string' ? deps.unkernel.replace(/^[~^>=<\s]+/, '').trim() : '';
  versaoCache = spec || VERSAO_FALLBACK;
  return versaoCache;
}

function responderTexto(res: ServerResponse, status: number, corpo: string, extras: Record<string, string> = {}) {
  if (res.headersSent) return;
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
    ...extras,
  });
  res.end(corpo);
}

export function criarProxyUnkernelDistros(fetcher: typeof fetch = fetch) {
  return {
    async atender(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
      const { pathname } = new URL(req.url ?? '/', 'http://localhost');
      if (!pathname.startsWith(PREFIXO_ROTA)) return false;

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        responderTexto(res, 405, 'Método não permitido', { Allow: 'GET, HEAD' });
        return true;
      }

      const arquivo = pathname.slice(PREFIXO_ROTA.length);
      if (!ARQUIVOS_PERMITIDOS.has(arquivo)) {
        responderTexto(res, 404, 'Imagem não encontrada.');
        return true;
      }

      const versao = obterVersaoUnkernel();
      const destino = `https://github.com/pithings/unkernel/releases/download/v${encodeURIComponent(versao)}/${arquivo}`;

      const controller = new AbortController();
      const prazo = setTimeout(() => controller.abort(), 30_000);
      const aoFechar = () => controller.abort();
      res.once('close', aoFechar);

      const headers: Record<string, string> = {
        'User-Agent': 'nuwell/1.0 (unkernel distro proxy)',
      };
      const range = req.headers.range;
      if (typeof range === 'string' && range.trim()) {
        headers.Range = range.trim();
      }

      try {
        const resposta = await fetcher(destino, {
          method: req.method,
          headers,
          redirect: 'follow',
          signal: controller.signal,
        });
        clearTimeout(prazo);

        if (!resposta.ok && resposta.status !== 206) {
          await resposta.body?.cancel();
          responderTexto(res, resposta.status === 404 ? 404 : 502, `Falha ao obter imagem (${resposta.status}).`);
          return true;
        }

        const outHeaders: Record<string, string> = {
          'Content-Type': arquivo.endsWith('.json') ? 'application/json; charset=utf-8' : 'application/octet-stream',
          'Cache-Control': 'public, max-age=86400',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'X-Content-Type-Options': 'nosniff',
        };
        for (const chave of ['content-length', 'content-range', 'accept-ranges', 'etag']) {
          const valor = resposta.headers.get(chave);
          if (valor) outHeaders[chave] = valor;
        }

        res.writeHead(resposta.status, outHeaders);
        if (req.method === 'HEAD' || !resposta.body) {
          res.end();
          return true;
        }

        await pipeline(Readable.fromWeb(resposta.body as unknown as Parameters<typeof Readable.fromWeb>[0]), res);
        return true;
      } catch (erro) {
        clearTimeout(prazo);
        if (!res.headersSent) {
          const msg = erro instanceof Error ? erro.message : 'Erro ao baixar imagem.';
          responderTexto(res, 502, `Não foi possível baixar ${arquivo}: ${msg}`);
        } else if (!res.destroyed) {
          res.destroy();
        }
        return true;
      } finally {
        res.off('close', aoFechar);
      }
    },
  };
}
