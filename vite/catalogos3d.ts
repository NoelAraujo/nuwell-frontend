import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { gzipSync } from 'node:zlib';
import { normalizarGrab3d, urlGrab3d, type ModeloCatalogo3d } from '../src/lib/blocos/objeto3d/catalogos.ts';

const INDEX = 'https://grab3d.com/api/v1/models.json';
/** Não é proxy de URLs arbitrárias: destinos vêm somente do índice validado. */
export function criarCatalogos3d(fetcher: typeof fetch = fetch) {
  let cache: ModeloCatalogo3d[] | undefined,
    vence = 0,
    pendente: Promise<ModeloCatalogo3d[]> | undefined;
  async function buscar(url: string, signal?: AbortSignal): Promise<Response> {
    let atual = url;
    for (let i = 0; i < 5; i++) {
      if (!urlGrab3d(atual)) throw new Error('Destino do catálogo não permitido.');
      const controller = new AbortController(),
        prazo = setTimeout(() => controller.abort(), 30000);
      let resposta: Response;
      try {
        resposta = await fetcher(atual, {
          redirect: 'manual',
          signal: signal ? AbortSignal.any([signal, controller.signal]) : controller.signal,
          headers: { 'user-agent': 'nuwell/1.0 (3D catalog browser)' },
        });
      } finally {
        clearTimeout(prazo);
      }
      if ([301, 302, 303, 307, 308].includes(resposta.status)) {
        const destino = resposta.headers.get('location');
        await resposta.body?.cancel();
        if (!destino) throw new Error('Redirecionamento inválido.');
        atual = new URL(destino, atual).href;
        continue;
      }
      if (!resposta.ok) {
        await resposta.body?.cancel();
        throw new Error(`Catálogo indisponível (${resposta.status}). Tente novamente.`);
      }
      return resposta;
    }
    throw new Error('O catálogo redirecionou muitas vezes.');
  }
  async function listar() {
    if (cache && Date.now() < vence) return cache;
    if (!pendente)
      pendente = (async () => {
        const resposta = await buscar(INDEX, AbortSignal.timeout(30000));
        const modelos = normalizarGrab3d(await resposta.json());
        cache = modelos;
        vence = Date.now() + 15 * 60 * 1000;
        return modelos;
      })().finally(() => (pendente = undefined));
    return pendente;
  }
  const json = (res: ServerResponse, status: number, corpo: unknown) => {
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    res.end(JSON.stringify(corpo));
  };
  async function atender(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith('/api/modelos3d/')) return false;
    if (req.method !== 'GET') {
      json(res, 405, { erro: 'Use GET.' });
      return true;
    }
    try {
      if (url.pathname === '/api/modelos3d/catalogo') {
        const corpo = Buffer.from(JSON.stringify({ fonte: 'Grab3D', modelos: await listar() }));
        // São ~2 MB de JSON (milhares de modelos): comprimir reduz para ~10%.
        const gzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
        const enviado = gzip ? gzipSync(corpo) : corpo;
        res.writeHead(200, {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          vary: 'Accept-Encoding',
          'content-length': String(enviado.length),
          ...(gzip ? { 'content-encoding': 'gzip' } : {}),
        });
        res.end(enviado);
        return true;
      }
      if (url.pathname === '/api/modelos3d/miniatura') {
        // O site é isolado (COEP require-corp): imagem de outra origem sem CORP é bloqueada.
        // A miniatura passa pelo mesmo servidor, só a partir do índice validado.
        const id = url.searchParams.get('id');
        const modelo = id && /^[a-z0-9][a-z0-9-]*$/.test(id) ? (await listar()).find((m) => m.id === id) : undefined;
        if (!modelo?.miniatura) {
          json(res, 404, { erro: 'Miniatura não encontrada.' });
          return true;
        }
        const resposta = await buscar(modelo.miniatura);
        const tipo = resposta.headers.get('content-type') ?? '';
        if (!resposta.body || !/^image\/(png|jpeg|webp|avif|gif)\b/i.test(tipo)) {
          await resposta.body?.cancel();
          json(res, 502, { erro: 'Miniatura inválida.' });
          return true;
        }
        const bytes = Buffer.from(await resposta.arrayBuffer());
        res.writeHead(200, {
          'content-type': tipo,
          'content-length': String(bytes.length),
          'cache-control': 'public, max-age=86400',
          'x-content-type-options': 'nosniff',
        });
        res.end(bytes);
        return true;
      }
      if (url.pathname !== '/api/modelos3d/arquivo') {
        json(res, 404, { erro: 'Catálogo não encontrado.' });
        return true;
      }
      const id = url.searchParams.get('id'),
        variante = url.searchParams.get('variante');
      if (!id || !/^[a-z0-9][a-z0-9-]*$/.test(id) || !['full', 'light'].includes(variante ?? '')) {
        json(res, 400, { erro: 'Modelo ou variante inválida.' });
        return true;
      }
      const modelo = (await listar()).find((m) => m.id === id),
        arquivo = modelo?.arquivos.find((a) => a.variante === variante);
      if (!arquivo) {
        json(res, 404, { erro: 'Modelo não encontrado no catálogo.' });
        return true;
      }
      if (res.destroyed) return true;
      const controller = new AbortController(),
        cancelar = () => {
          if (!res.writableEnded) controller.abort();
        };
      res.on('close', cancelar);
      try {
        const resposta = await buscar(arquivo.url, controller.signal);
        if (!resposta.body) throw new Error('O catálogo retornou um arquivo vazio.');
        const headers: Record<string, string> = {
          'content-type': 'model/gltf-binary',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        };
        const tamanho = resposta.headers.get('content-length');
        if (tamanho && !resposta.headers.get('content-encoding')) headers['content-length'] = tamanho;
        res.writeHead(200, headers);
        await pipeline(Readable.fromWeb(resposta.body as import('node:stream/web').ReadableStream), res, {
          signal: controller.signal,
        });
      } finally {
        res.off('close', cancelar);
      }
    } catch (e) {
      if (!res.headersSent && !res.destroyed)
        json(res, 502, { erro: e instanceof Error ? e.message : 'Falha ao acessar o catálogo.' });
      else if (!res.writableEnded) res.destroy();
    }
    return true;
  }
  return { listar, atender };
}
