import { createHmac, createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

/**
 * Proxy somente leitura para as imagens Linux ARM64 (.erofs) do `unkernel`.
 * Necessário porque o site exige COEP (`require-corp`), o que bloqueia fetch direto para
 * GitHub Releases ou buckets externos sem cabeçalho CORP.
 *
 * Lista estrita de arquivos permitidos — não é proxy de URLs arbitrárias.
 * Suporta `GET`, `HEAD` e `Range` (`206 Partial Content`) para leitura sob demanda.
 */
const ARQUIVOS_OFICIAIS = new Set(['distros.json', 'alpine.erofs', 'debian.erofs']);
const ARQUIVO_COMPILADORES = 'nuwell-compilers.erofs';
const ARQUIVOS_PERMITIDOS = new Set([...ARQUIVOS_OFICIAIS, ARQUIVO_COMPILADORES]);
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

interface ConfigBucketS3 {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

function lerConfigBucket(): ConfigBucketS3 | null {
  const endpoint = (process.env.UNKERNEL_BUCKET_ENDPOINT ?? process.env.ENDPOINT ?? '').trim().replace(/\/+$/, '');
  const bucket = (process.env.UNKERNEL_BUCKET_NAME ?? process.env.BUCKET ?? '').trim();
  const region = (process.env.UNKERNEL_BUCKET_REGION ?? process.env.REGION ?? 'auto').trim() || 'auto';
  const accessKeyId = (process.env.UNKERNEL_BUCKET_ACCESS_KEY_ID ?? process.env.ACCESS_KEY_ID ?? '').trim();
  const secretAccessKey = (process.env.UNKERNEL_BUCKET_SECRET_ACCESS_KEY ?? process.env.SECRET_ACCESS_KEY ?? '').trim();
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;
  return { endpoint, bucket, region, accessKeyId, secretAccessKey };
}

function sha256Hex(dados: string): string {
  return createHash('sha256').update(dados).digest('hex');
}

function hmac(chave: Buffer | string, dados: string): Buffer {
  return createHmac('sha256', chave).update(dados).digest();
}

/** Assina um GET/HEAD S3 (AWS Signature V4, sem dependências externas). */
function assinarRequisicaoS3(
  cfg: ConfigBucketS3,
  method: string,
  objetoKey: string,
  extraHeaders: Record<string, string> = {},
): { url: string; headers: Record<string, string> } {
  const endpointUrl = new URL(cfg.endpoint);
  const pathPrefix = endpointUrl.pathname.replace(/\/+$/, '');
  const canonicalUri = `${pathPrefix}/${encodeURIComponent(cfg.bucket)}/${objetoKey
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')}`;
  const url = `${endpointUrl.origin}${canonicalUri}`;

  const agora = new Date();
  const amzDate = agora.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = 'UNSIGNED-PAYLOAD';

  const headersNorm: Record<string, string> = {
    host: endpointUrl.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  for (const [k, v] of Object.entries(extraHeaders)) {
    headersNorm[k.toLowerCase()] = v.trim();
  }

  const chavesOrdenadas = Object.keys(headersNorm).sort();
  const canonicalHeaders = chavesOrdenadas.map((k) => `${k}:${headersNorm[k]}\n`).join('');
  const signedHeaders = chavesOrdenadas.join(';');

  const canonicalRequest = [method, canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmac(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, cfg.region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const outHeaders: Record<string, string> = {
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    Authorization: `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    ...extraHeaders,
  };
  return { url, headers: outHeaders };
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

/** Serve um arquivo .erofs local do disco com suporte completo a HTTP Range (`206 Partial Content`). */
function servirArquivoLocalComRange(req: IncomingMessage, res: ServerResponse, caminho: string) {
  const tamanho = statSync(caminho).size;
  const baseHeaders: Record<string, string | number> = {
    'Content-Type': 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=3600',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
  };

  const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader);
    if (!match) {
      responderTexto(res, 416, 'Range inválido.', { 'Content-Range': `bytes */${tamanho}` });
      return;
    }
    let start = match[1] ? Number.parseInt(match[1], 10) : 0;
    let end = match[2] ? Number.parseInt(match[2], 10) : tamanho - 1;
    if (!match[1] && match[2]) {
      const suffix = Number.parseInt(match[2], 10);
      start = Math.max(0, tamanho - suffix);
      end = tamanho - 1;
    }
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= tamanho) {
      responderTexto(res, 416, 'Range fora dos limites.', { 'Content-Range': `bytes */${tamanho}` });
      return;
    }
    end = Math.min(end, tamanho - 1);
    const chunkLen = end - start + 1;
    res.writeHead(206, {
      ...baseHeaders,
      'Content-Range': `bytes ${start}-${end}/${tamanho}`,
      'Content-Length': chunkLen,
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    createReadStream(caminho, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, { ...baseHeaders, 'Content-Length': tamanho });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(caminho).pipe(res);
}

function resolverArquivoLocalCompiladores(): string | null {
  const candidatos = [process.env.UNKERNEL_LOCAL_EROFS?.trim(), '/tmp/erofs-out/nuwell-compilers.erofs'].filter(
    (c): c is string => Boolean(c),
  );
  for (const caminho of candidatos) {
    if (existsSync(caminho)) return caminho;
  }
  return null;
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

      const range = typeof req.headers.range === 'string' && req.headers.range.trim() ? req.headers.range.trim() : '';

      let destino: string;
      let headers: Record<string, string> = {
        'User-Agent': 'nuwell/1.0 (unkernel distro proxy)',
      };
      if (range) headers.Range = range;

      if (arquivo === ARQUIVO_COMPILADORES) {
        const local = resolverArquivoLocalCompiladores();
        if (local) {
          servirArquivoLocalComRange(req, res, local);
          return true;
        }
        const bucketCfg = lerConfigBucket();
        if (bucketCfg) {
          const assinada = assinarRequisicaoS3(bucketCfg, req.method, arquivo, range ? { Range: range } : {});
          destino = assinada.url;
          headers = assinada.headers;
        } else {
          responderTexto(
            res,
            503,
            'Imagem nuwell-compilers.erofs não configurada neste servidor (defina UNKERNEL_BUCKET_* ou UNKERNEL_LOCAL_EROFS).',
          );
          return true;
        }
      } else {
        const versao = obterVersaoUnkernel();
        destino = `https://github.com/pithings/unkernel/releases/download/v${encodeURIComponent(versao)}/${arquivo}`;
      }

      const controller = new AbortController();
      const prazo = setTimeout(() => controller.abort(), 30_000);
      const aoFechar = () => controller.abort();
      res.once('close', aoFechar);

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
