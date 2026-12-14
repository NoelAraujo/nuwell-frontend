// A PASTA `projetos/` E A API — docs/PLANO-NDJSON-IA.md §4 (F1).
//
// Duas partes no mesmo arquivo:
//
// - `abrirPastaDeProjetos(raiz)`: o NÚCLEO, com a raiz explícita. Não importa nada
//   do Vite em tempo de execução, então o teste roda ele contra uma pasta temporária
//   (`node --test scripts/projetos.test.mjs`) — inclusive o 409 e a recusa de `..`.
// - `projetos()`: o PLUGIN do Vite, casca fina: liga o núcleo nas rotas (`GET`/`PUT`)
//   e no watcher que avisa a página quando o arquivo muda POR FORA.
//
// Por que plugin (e não o `serve.mjs` de antes): o dev server agora é o Vite, e o
// plugin é o único lugar com middleware + watcher + HMR no mesmo processo. Ele só
// existe no dev (`apply: 'serve'`); o `npm run build` continua estático.

import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Transform, type Readable } from 'node:stream';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import type { EnvironmentModuleNode, Plugin } from 'vite';
import { abrir } from '../src/lib/deck/ndjson.ts';
import {
  assetValido,
  tipoDoAsset,
  type PastaAsset,
  ARQUIVO,
  PASTA,
  PASTA_DE_IMAGENS,
  ROTA,
  LIMITE_IMAGEM_PROJETO,
  LIMITE_VIDEO_PROJETO,
  arquivoValido,
  baseDeImagemValida,
  extensaoPelosBytes,
  nomeValido,
  tipoDaImagem,
  type ProjetoNoDisco,
  type ResumoDeProjeto,
} from '../src/lib/deck/projetos.ts';

/** Teto do corpo do `PUT`: um deck grande tem ~100 KB; 8 MB é folga de sobra. */
const TAMANHO_MAXIMO = 8 * 1024 * 1024;
const TAMANHO_MAXIMO_IMAGEM = LIMITE_IMAGEM_PROJETO;

export type ResultadoDoSalvamento =
  { status: 200; revisao: string } | { status: 400 | 409; erro: string; revisao?: string };

/** O `t` do cabeçalho, lido da 1ª linha (sem parsear o deck inteiro). */
function tituloDoTexto(texto: string): string {
  const primeira = texto.split('\n', 1)[0] ?? '';
  try {
    const cabecalho = JSON.parse(primeira) as { t?: unknown };
    return typeof cabecalho.t === 'string' ? cabecalho.t : '';
  } catch {
    return '';
  }
}

/**
 * O núcleo da pasta de projetos, com a raiz explícita (é o que o torna testável).
 * Nada aqui conhece HTTP: `salvar` devolve `status` + `erro`, e quem vira resposta
 * HTTP é o middleware do plugin.
 */
export function abrirPastaDeProjetos(raiz: string) {
  const pastaPadrao = resolve(raiz, PASTA);
  let pasta = pastaPadrao;
  let resolver: ((nome: string) => string | null) | null = null;
  const revisaoDe = (texto: string) => createHash('sha256').update(texto, 'utf8').digest('hex');
  const diretorioDe = (nome: string) => resolver?.(nome) ?? resolve(pasta, nome);
  const caminhoDe = (nome: string) => resolve(diretorioDe(nome), ARQUIVO);

  async function lerTexto(caminho: string): Promise<string | null> {
    try {
      return await readFile(caminho, 'utf8');
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw erro;
    }
  }

  const filas = new Map<string, Promise<unknown>>();
  async function exclusivo<T>(nome: string, action: () => Promise<T>): Promise<T> {
    const previous = filas.get(nome) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(action);
    filas.set(nome, next);
    try {
      return await next;
    } finally {
      if (filas.get(nome) === next) filas.delete(nome);
    }
  }

  return {
    definirResolutor(caminho: ((nome: string) => string | null) | null) {
      resolver = caminho;
    },
    caminhoDoDeck(nome: string) {
      return caminhoDe(nome);
    },
    caminhoDoProjeto(nome: string) {
      return diretorioDe(nome);
    },
    caminhoDasImagens(nome: string) {
      return resolve(diretorioDe(nome), PASTA_DE_IMAGENS);
    },
    get pasta() {
      return pasta;
    },
    get pastaPadrao() {
      return pastaPadrao;
    },

    async definirPasta(
      novaPasta: string | null,
    ): Promise<
      { status: 200; pasta: string; pastaPadrao: string; customizada: boolean } | { status: 400; erro: string }
    > {
      const limpo = (novaPasta ?? '').trim();
      const alvo = limpo ? (isAbsolute(limpo) ? resolve(limpo) : resolve(raiz, limpo)) : pastaPadrao;
      try {
        await mkdir(alvo, { recursive: true });
        pasta = alvo;
        return { status: 200, pasta, pastaPadrao, customizada: pasta !== pastaPadrao };
      } catch (erro) {
        return { status: 400, erro: `Não foi possível acessar ou criar a pasta "${alvo}": ${(erro as Error).message}` };
      }
    },

    /** Os projetos que existem, do mexido mais recente para o mais antigo. */
    async listar(): Promise<ResumoDeProjeto[]> {
      let entradas;
      try {
        entradas = await readdir(pasta, { withFileTypes: true });
      } catch {
        return []; // a pasta ainda não existe: lista vazia, não erro
      }
      const projetos: ResumoDeProjeto[] = [];
      for (const entrada of entradas) {
        if (!entrada.isDirectory() || !nomeValido(entrada.name)) continue;
        const caminho = caminhoDe(entrada.name);
        const texto = await lerTexto(caminho);
        if (texto === null) continue;
        const info = await stat(caminho);
        projetos.push({
          nome: entrada.name,
          titulo: tituloDoTexto(texto),
          revisao: revisaoDe(texto),
          modificadoEm: info.mtime.toISOString(),
        });
      }
      return projetos.sort((a, b) => b.modificadoEm.localeCompare(a.modificadoEm));
    },

    /** O deck do projeto, com a revisão. `null` quando não existe (ou o nome é inválido). */
    async ler(nome: string): Promise<ProjetoNoDisco | null> {
      if (!nomeValido(nome)) return null;
      const texto = await lerTexto(caminhoDe(nome));
      return texto === null ? null : { nome, revisao: revisaoDe(texto), texto };
    },

    /**
     * Grava o deck. As três recusas, nesta ordem:
     * 1. nome inválido → 400 (antes de tocar no disco: nada de `..`);
     * 2. deck que não abre no codec → 400 (o arquivo do usuário não vira lixo);
     * 3. revisão de origem diferente da que está no disco → 409 (outra sessão gravou).
     * A gravação é atômica: escreve num `.tmp` e renomeia, para uma queda no meio
     * do caminho não deixar `deck.ndjson` pela metade.
     */
    async salvar(nome: string, texto: string, revisaoDeOrigem: string | null): Promise<ResultadoDoSalvamento> {
      return exclusivo(nome, async (): Promise<ResultadoDoSalvamento> => {
        if (!nomeValido(nome)) {
          return {
            status: 400,
            erro: `Nome de projeto inválido: "${nome}". Use [a-z0-9-], começando por letra ou número.`,
          };
        }
        const conferido = abrir(texto);
        if (!conferido.ok) return { status: 400, erro: `O deck não abre: ${conferido.erro}` };

        const atual = await lerTexto(caminhoDe(nome));
        if (atual !== null) {
          const revisaoAtual = revisaoDe(atual);
          if (revisaoDeOrigem === null || revisaoDeOrigem !== revisaoAtual) {
            return { status: 409, erro: 'O arquivo mudou no disco desde a leitura.', revisao: revisaoAtual };
          }
        } else if (revisaoDeOrigem !== null) {
          return { status: 409, erro: 'O arquivo não existe mais no disco.' };
        }

        const destino = caminhoDe(nome);
        await mkdir(dirname(destino), { recursive: true });
        const temporario = `${destino}.tmp`;
        await writeFile(temporario, texto, 'utf8');
        await rename(temporario, destino);
        return { status: 200, revisao: revisaoDe(texto) };
      });
    },

    /** Os bytes de uma imagem do projeto. `null` = não existe, ou não é imagem que se sirva. */
    async imagem(nome: string, arquivo: string): Promise<{ bytes: Buffer; tipo: string } | null> {
      if (!nomeValido(nome) || !arquivoValido(arquivo)) return null;
      const tipo = tipoDaImagem(arquivo);
      if (!tipo) return null;
      try {
        return { bytes: await readFile(resolve(diretorioDe(nome), PASTA_DE_IMAGENS, arquivo)), tipo };
      } catch {
        return null;
      }
    },

    /** Grava um asset de imagem com rename atômico, sem aceitar caminhos fornecidos pelo cliente. */
    async salvarImagem(
      nome: string,
      arquivo: string,
      bytes: Buffer,
      tipo: string,
    ): Promise<{ status: 200 } | { status: 400; erro: string }> {
      if (!nomeValido(nome)) return { status: 400, erro: `Nome de projeto inválido: "${nome}".` };
      if (!arquivoValido(arquivo)) return { status: 400, erro: 'Nome ou formato de imagem inválido.' };
      if (tipoDaImagem(arquivo) !== tipo) return { status: 400, erro: 'O tipo do arquivo não corresponde à extensão.' };
      const pastaImagens = resolve(diretorioDe(nome), PASTA_DE_IMAGENS);
      const destino = resolve(pastaImagens, arquivo);
      const temporario = resolve(pastaImagens, `.${arquivo}.${randomUUID()}.tmp`);
      try {
        await mkdir(pastaImagens, { recursive: true });
        await writeFile(temporario, bytes, { flag: 'wx' });
        await rename(temporario, destino);
        return { status: 200 };
      } catch (erro) {
        await rm(temporario, { force: true }).catch(() => {});
        return { status: 400, erro: `Não foi possível salvar a imagem: ${(erro as Error).message}` };
      }
    },

    /** Upload em fluxo com publicação do arquivo somente após a gravação completa. */
    async salvarImagemFluxo(
      nome: string,
      arquivo: string,
      fluxo: Readable,
      tipo: string,
      pastaAsset: PastaAsset = 'imagens',
    ): Promise<{ status: 200 } | { status: 400 | 413; erro: string }> {
      if (!nomeValido(nome) || !assetValido(pastaAsset, arquivo) || tipoDoAsset(pastaAsset, arquivo) !== tipo) {
        fluxo.resume();
        return { status: 400, erro: 'Nome de projeto, arquivo ou formato de mídia inválido.' };
      }
      const pastaDestino = resolve(diretorioDe(nome), pastaAsset);
      const destino = resolve(pastaDestino, arquivo);
      const temporario = resolve(pastaDestino, `.${arquivo}.${randomUUID()}.tmp`);
      try {
        await mkdir(pastaDestino, { recursive: true });
        const escrita = createWriteStream(temporario, { flags: 'wx' });
        if (pastaAsset === 'videos') {
          let bytes = 0;
          const medir = new Transform({
            transform(chunk: Buffer, _encoding, callback) {
              bytes += chunk.length;
              // Continue consumindo o corpo para conseguir devolver HTTP 413.
              callback(null, bytes <= LIMITE_VIDEO_PROJETO ? chunk : undefined);
            },
          });
          await pipeline(fluxo, medir, escrita);
          if (bytes === 0 || bytes > LIMITE_VIDEO_PROJETO) {
            await rm(temporario, { force: true });
            return bytes === 0
              ? { status: 400, erro: 'O vídeo está vazio.' }
              : { status: 413, erro: 'O vídeo excede o limite de 600 MB.' };
          }
        } else {
          await pipeline(fluxo, escrita);
        }
        await rename(temporario, destino);
        return { status: 200 };
      } catch (erro) {
        await rm(temporario, { force: true }).catch(() => {});
        return { status: 400, erro: `Não foi possível salvar o arquivo: ${(erro as Error).message}` };
      }
    },

    /** Remove a pasta inteira do projeto (`projetos/<nome>`). */
    async excluir(nome: string): Promise<{ status: 200 } | { status: 400 | 404; erro: string }> {
      return exclusivo(nome, async () => {
        if (!nomeValido(nome)) return { status: 400, erro: `Nome de projeto inválido: "${nome}".` };
        const dir = resolve(pasta, nome);
        try {
          const info = await stat(dir);
          if (!info.isDirectory()) return { status: 404, erro: `Projeto "${nome}" não existe.` };
        } catch {
          return { status: 404, erro: `Projeto "${nome}" não existe.` };
        }
        await rm(dir, { recursive: true, force: true });
        return { status: 200 };
      });
    },

    /** Renomeia a pasta do projeto e atualiza referências locais de imagens no `deck.ndjson`. */
    async renomear(
      origem: string,
      destino: string,
    ): Promise<
      { status: 200; nome: string; revisao: string; texto: string } | { status: 400 | 404 | 409; erro: string }
    > {
      return exclusivo(origem, async () => {
        if (!nomeValido(origem) || !nomeValido(destino)) {
          return { status: 400, erro: 'Use apenas letras minúsculas, números e hífens no nome da pasta.' };
        }
        const dirOrigem = resolve(pasta, origem);
        const dirDestino = resolve(pasta, destino);
        const atual = await lerTexto(caminhoDe(origem));
        if (atual === null) return { status: 404, erro: `Projeto "${origem}" não existe.` };
        if (origem === destino) return { status: 200, nome: destino, revisao: revisaoDe(atual), texto: atual };
        try {
          await stat(dirDestino);
          return { status: 409, erro: `Já existe um projeto na pasta "${destino}".` };
        } catch {
          /* livre */
        }
        await rename(dirOrigem, dirDestino);
        const atualizado = ['imagens', 'videos'].reduce(
          (texto, pastaAsset) => texto.replaceAll(
            `${ROTA}/${encodeURIComponent(origem)}/${pastaAsset}/`,
            `${ROTA}/${encodeURIComponent(destino)}/${pastaAsset}/`,
          ),
          atual,
        );
        if (atualizado !== atual) {
          const caminhoNovo = caminhoDe(destino);
          const temp = `${caminhoNovo}.tmp`;
          await writeFile(temp, atualizado, 'utf8');
          await rename(temp, caminhoNovo);
        }
        return { status: 200, nome: destino, revisao: revisaoDe(atualizado), texto: atualizado };
      });
    },
  };
}

export type NucleoDeProjetos = ReturnType<typeof abrirPastaDeProjetos>;

// --- A casca: rotas + watcher ----------------------------------------------

const responder = (res: import('node:http').ServerResponse, status: number, corpo: unknown) => {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.end(JSON.stringify(corpo));
};

/** O corpo do `PUT`, ou `null` quando passa do teto. */
function lerCorpo(req: import('node:http').IncomingMessage): Promise<string | null> {
  return new Promise((ok, falha) => {
    let dados = '';
    req.on('data', (pedaco: Buffer) => {
      dados += pedaco;
      if (dados.length > TAMANHO_MAXIMO) {
        ok(null);
        req.destroy();
      }
    });
    req.on('end', () => ok(dados));
    req.on('error', falha);
  });
}

const PRAZO_DO_DOWNLOAD_MS = 20_000;

/**
 * Baixa uma imagem (estática ou GIF animado) de um endereço http(s). Quem baixa é
 * o servidor porque o navegador esbarra em CORS na maioria dos sites. O formato
 * sai dos bytes, não do `content-type` da origem.
 */
export async function baixarImagem(
  endereco: string,
): Promise<{ ok: true; bytes: Buffer; extensao: string } | { ok: false; status: 400 | 413 | 502; erro: string }> {
  let url: URL;
  try {
    url = new URL(endereco);
  } catch {
    return { ok: false, status: 400, erro: 'O endereço não é válido.' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    return { ok: false, status: 400, erro: 'O endereço precisa começar com http:// ou https://.' };
  try {
    const resposta = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(PRAZO_DO_DOWNLOAD_MS),
      headers: { accept: 'image/*,*/*;q=0.5' },
    });
    if (!resposta.ok || !resposta.body)
      return { ok: false, status: 502, erro: `O endereço respondeu ${resposta.status}.` };
    const partes: Uint8Array[] = [];
    let tamanho = 0;
    for await (const parte of resposta.body as unknown as AsyncIterable<Uint8Array>) {
      tamanho += parte.length;
      if (tamanho > TAMANHO_MAXIMO_IMAGEM)
        return { ok: false, status: 413, erro: 'A imagem passou do limite de 20 MB.' };
      partes.push(parte);
    }
    const bytes = Buffer.concat(partes);
    const extensao = extensaoPelosBytes(bytes);
    if (!extensao)
      return {
        ok: false,
        status: 400,
        erro: 'O endereço não aponta para uma imagem (PNG, JPG, GIF, WebP, AVIF ou SVG).',
      };
    return { ok: true, bytes, extensao };
  } catch (erro) {
    const prazo = (erro as Error).name === 'TimeoutError';
    return {
      ok: false,
      status: 502,
      erro: prazo ? 'O endereço demorou demais para responder.' : 'Não foi possível baixar a imagem desse endereço.',
    };
  }
}

/** Os segmentos do caminho depois de `/api/projetos`, já decodificados. */
function segmentos(caminho: string): string[] | null {
  try {
    return caminho.slice(ROTA.length).split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return null; // `%` solto no meio
  }
}

function intervaloVideo(range: string, tamanho: number): { start: number; end: number } | null {
  const partes = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!partes || tamanho === 0) return null;
  const [, inicio, fim] = partes;
  if (!inicio && !fim) return null;
  const start = inicio ? Number(inicio) : Math.max(0, tamanho - Number(fim));
  const end = inicio && fim ? Math.min(Number(fim), tamanho - 1) : tamanho - 1;
  return start <= end ? { start, end } : null;
}

export async function atender(
  req: import('node:http').IncomingMessage,
  res: import('node:http').ServerResponse,
  proximo: () => void,
  nucleo: NucleoDeProjetos,
) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname !== ROTA && !url.pathname.startsWith(`${ROTA}/`)) return proximo();
  const partes = segmentos(url.pathname);
  if (!partes) return responder(res, 400, { erro: 'Caminho mal formado.' });
  const metodo = req.method ?? 'GET';

  if (partes.length === 0 && metodo === 'GET') {
    return responder(res, 200, {
      projetos: await nucleo.listar(),
      pasta: nucleo.pasta,
      pastaPadrao: nucleo.pastaPadrao,
      customizada: nucleo.pasta !== nucleo.pastaPadrao,
    });
  }

  if (partes.length === 1 && metodo === 'DELETE') {
    const saida = await nucleo.excluir(partes[0]!);
    return responder(res, saida.status, saida.status === 200 ? { ok: true } : { erro: saida.erro });
  }

  if (partes.length === 2 && partes[1] === 'renomear' && metodo === 'POST') {
    const corpo = await lerCorpo(req);
    if (corpo === null) return responder(res, 413, { erro: 'O corpo passou do tamanho máximo.' });
    let pedido: { nome?: unknown };
    try {
      pedido = JSON.parse(corpo) as typeof pedido;
    } catch {
      return responder(res, 400, { erro: 'O corpo precisa ser JSON.' });
    }
    if (typeof pedido.nome !== 'string') return responder(res, 400, { erro: 'Informe o novo nome ("nome").' });
    const saida = await nucleo.renomear(partes[0]!, pedido.nome.trim());
    return responder(
      res,
      saida.status,
      saida.status === 200 ? { nome: saida.nome, revisao: saida.revisao, texto: saida.texto } : { erro: saida.erro },
    );
  }

  if (partes.length === 1 && metodo === 'GET') {
    const projeto = await nucleo.ler(partes[0]!);
    return projeto ? responder(res, 200, projeto) : responder(res, 404, { erro: `Projeto "${partes[0]}" não existe.` });
  }

  if (partes.length === 1 && metodo === 'PUT') {
    const corpo = await lerCorpo(req);
    if (corpo === null) return responder(res, 413, { erro: 'O corpo passou do tamanho máximo.' });
    let pedido: { texto?: unknown; revisao?: unknown };
    try {
      pedido = JSON.parse(corpo) as typeof pedido;
    } catch {
      return responder(res, 400, { erro: 'O corpo precisa ser JSON.' });
    }
    if (typeof pedido.texto !== 'string') return responder(res, 400, { erro: 'Falta o texto do deck ("texto").' });
    const revisao = typeof pedido.revisao === 'string' ? pedido.revisao : null;
    const saida = await nucleo.salvar(partes[0]!, pedido.texto, revisao);
    return responder(
      res,
      saida.status,
      saida.status === 200 ? { revisao: saida.revisao } : { erro: saida.erro, revisao: saida.revisao ?? null },
    );
  }

  if (partes.length === 3 && partes[1] === 'videos' && (metodo === 'GET' || metodo === 'HEAD')) {
    const [projeto, , arquivo] = partes as [string, string, string];
    const tipo = tipoDoAsset('videos', arquivo);
    if (!nomeValido(projeto) || !tipo) return responder(res, 404, { erro: 'Vídeo não encontrado.' });
    const caminho = resolve(nucleo.caminhoDoProjeto(projeto), 'videos', arquivo);
    const info = await stat(caminho).catch(() => null);
    if (!info?.isFile()) return responder(res, 404, { erro: 'Vídeo não encontrado.' });

    const range = metodo === 'GET' ? req.headers.range : undefined;
    const intervalo = range ? intervaloVideo(range, info.size) : null;
    res.setHeader('accept-ranges', 'bytes');
    res.setHeader('cache-control', 'no-store');
    if (range && !intervalo) {
      res.writeHead(416, { 'content-range': `bytes */${info.size}` });
      return res.end();
    }
    if (intervalo) res.setHeader('content-range', `bytes ${intervalo.start}-${intervalo.end}/${info.size}`);
    res.writeHead(intervalo ? 206 : 200, {
      'content-type': tipo,
      'content-length': intervalo ? intervalo.end - intervalo.start + 1 : info.size,
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    });
    if (metodo === 'HEAD') return res.end();
    await pipeline(createReadStream(caminho, intervalo ?? undefined), res);
    return;
  }

  if (partes.length === 3 && partes[1] === 'modelos' && metodo === 'GET') {
    if (!nomeValido(partes[0]!) || !assetValido('modelos', partes[2]!))
      return responder(res, 404, { erro: 'Modelo não encontrado.' });
    const caminho = resolve(nucleo.caminhoDoProjeto(partes[0]!), 'modelos', partes[2]!);
    let info;
    try {
      info = await stat(caminho);
    } catch {
      return responder(res, 404, { erro: 'Modelo não encontrado.' });
    }
    if (!info.isFile()) return responder(res, 404, { erro: 'Modelo não encontrado.' });
    res.writeHead(200, {
      'content-type': 'model/gltf-binary',
      'content-length': info.size,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    await pipeline(createReadStream(caminho), res);
    return;
  }

  if (partes.length === 3 && partes[1] === PASTA_DE_IMAGENS && metodo === 'GET') {
    const imagem = await nucleo.imagem(partes[0]!, partes[2]!);
    if (!imagem) return responder(res, 404, { erro: 'Imagem não encontrada.' });
    res.statusCode = 200;
    res.setHeader('content-type', imagem.tipo);
    res.setHeader('cache-control', 'no-store');
    res.setHeader('x-content-type-options', 'nosniff');
    if (imagem.tipo === 'image/svg+xml') {
      res.setHeader(
        'content-security-policy',
        "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
      );
    }
    return res.end(imagem.bytes);
  }

  if (partes.length === 3 && (partes[1] === 'imagens' || partes[1] === 'modelos' || partes[1] === 'videos') && metodo === 'PUT') {
    const tipo = String(req.headers['content-type'] ?? '')
      .split(';', 1)[0]!
      .trim()
      .toLowerCase();
    if (partes[1] === 'videos' && Number(req.headers['content-length']) > LIMITE_VIDEO_PROJETO) {
      req.resume();
      return responder(res, 413, { erro: 'O vídeo excede o limite de 600 MB.' });
    }
    const saida = await nucleo.salvarImagemFluxo(partes[0]!, partes[2]!, req, tipo, partes[1] as PastaAsset);
    return responder(res, saida.status, saida.status === 200 ? { arquivo: partes[2] } : { erro: saida.erro });
  }

  if (partes.length === 2 && partes[1] === 'imagens-url' && metodo === 'POST') {
    // Exigir JSON obriga o navegador a um preflight: outra página não dispara o download.
    if (
      !String(req.headers['content-type'] ?? '')
        .toLowerCase()
        .startsWith('application/json')
    )
      return responder(res, 415, { erro: 'O corpo precisa ser JSON.' });
    const corpo = await lerCorpo(req);
    if (corpo === null) return responder(res, 413, { erro: 'O corpo passou do tamanho máximo.' });
    let pedido: { url?: unknown; base?: unknown };
    try {
      pedido = JSON.parse(corpo) as typeof pedido;
    } catch {
      return responder(res, 400, { erro: 'O corpo precisa ser JSON.' });
    }
    if (typeof pedido.url !== 'string' || typeof pedido.base !== 'string' || !baseDeImagemValida(pedido.base))
      return responder(res, 400, { erro: 'Informe o endereço ("url") e o nome do arquivo ("base").' });
    if (!nomeValido(partes[0]!)) return responder(res, 400, { erro: `Nome de projeto inválido: "${partes[0]}".` });
    const baixada = await baixarImagem(pedido.url.trim());
    if (!baixada.ok) return responder(res, baixada.status, { erro: baixada.erro });
    const arquivo = `${pedido.base}.${baixada.extensao}`;
    const saida = await nucleo.salvarImagem(partes[0]!, arquivo, baixada.bytes, tipoDaImagem(arquivo)!);
    return responder(res, saida.status, saida.status === 200 ? { arquivo } : { erro: saida.erro });
  }

  return responder(res, 404, { erro: `Rota desconhecida: ${metodo} ${url.pathname}.` });
}

/**
 * O plugin: `GET /api/projetos`, `GET|PUT /api/projetos/<nome>`,
 * `GET|PUT /api/projetos/<nome>/imagens/<arquivo>`, `POST /api/projetos/<nome>/imagens-url`
 * e o evento `deck:mudou` (HMR do Vite)
 * quando o `deck.ndjson` muda por fora.
 */
export function projetos(): Plugin {
  return {
    name: 'nuwell:projetos',
    apply: 'serve',
    hotUpdate: {
      // Executa depois do import-glob, que também inclui módulos ao criar/apagar
      // um projeto. Sem isso, ele pode voltar a propagar a recarga do documento.
      order: 'post',
      handler({ file, modules, timestamp }) {
        const partes = relative(resolve(this.environment.config.root, PASTA), file).split(sep);
        if (partes.length !== 2 || !nomeValido(partes[0]!) || partes[1] !== ARQUIVO) return;
        // O deck também é importado por `slides.ts` para a abertura inicial e o
        // build estático. Atualiza o cache para a próxima abertura, sem enviar
        // uma recarga que destruiria o DOM e o histórico da sessão atual.
        const invalidados = new Set<EnvironmentModuleNode>();
        // ⚠️ `isHmr` fica FALSE. A invalidação sobe pelos importadores
        // (`slides.ts` → `editor.svelte.ts` → todo componente). Com `true`, o Vite
        // carimba a cadeia inteira com `lastHMRTimestamp` e passa a servir
        // `editor.svelte.ts?t=…` para todo pedaço baixado DEPOIS (barra do bloco e
        // estúdio são sob demanda), sem atualizar o que a página já carregou:
        // nascia um SEGUNDO `editor`, com o deck inicial, e "Configurar bloco"
        // procurava o bloco no deck errado. Ver `scripts/repro-estado-unico-hmr.mjs`.
        for (const modulo of modules)
          this.environment.moduleGraph.invalidateModule(modulo, invalidados, timestamp, false);
        // O watcher já entrega a revisão por `deck:mudou`: o autosave ignora
        // a própria gravação e aplica as edições externas no editor vivo.
        return [];
      },
    },
    async configureServer(servidor) {
      const raizProjetos = process.env.NUWELL_PROJECT_ROOT ?? servidor.config.root;
      const nucleo = abrirPastaDeProjetos(raizProjetos);
      // A pasta existe desde o primeiro `GET`: o watcher precisa de onde olhar.
      await mkdir(nucleo.pasta, { recursive: true });
      const { criarServico } = await import('./servico.ts');
      const servico = await criarServico(raizProjetos, nucleo, servidor.httpServer);
      servidor.middlewares.use((req, res, proximo) => {
        void servico.atender(req, res, proximo);
      });
      servidor.httpServer?.once('close', () => {
        void servico.fechar();
      });

      servidor.watcher.add(nucleo.pasta);
      /** Um prazo por projeto: junta a rajada de eventos numa leitura só. */
      const prazos = new Map<string, ReturnType<typeof setTimeout>>();
      servidor.watcher.on('all', (evento, caminho) => {
        if (evento !== 'add' && evento !== 'change' && evento !== 'unlink') return;
        const [nome, arquivo] = relative(nucleo.pasta, caminho).split(sep);
        if (!nome || arquivo !== ARQUIVO) return;
        // ⚠️ `writeFile` TRUNCA e depois escreve: o watcher avisa no meio, e ler na
        // hora devolvia o arquivo vazio (o aviso saía com a revisão do texto vazio,
        // `e3b0c442…`). Espera o disco parar antes de ler, e de quebra junta a rajada
        // de eventos (o autosave e uma IA editando costumam vir em série) num só.
        clearTimeout(prazos.get(nome));
        prazos.set(
          nome,
          setTimeout(() => {
            prazos.delete(nome);
            void nucleo.ler(nome).then((projeto) => {
              servidor.ws.send({
                type: 'custom',
                event: 'deck:mudou',
                data: { nome, revisao: projeto?.revisao ?? null, existe: projeto !== null },
              });
            });
          }, 120),
        );
      });
    },
  };
}
