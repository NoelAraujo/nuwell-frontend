import { atenderPdf } from './pdf.ts';
/** Serviço reutilizado pelo Vite e pelo servidor de produção local. */
import { watch } from 'node:fs';
import { mkdir, readdir } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { atender as atenderProjetos, type NucleoDeProjetos } from './projetos.ts';
import { criarImportador } from './importacao.ts';
import { abrir, paraNDJSON, idDeSlide, serializar, type Deck } from '../src/lib/deck/ndjson.ts';
import { ESQUEMA_REGISTROS } from '../src/lib/deck/esquema.ts';
import { diferenciarDecks, transacao, type Operacao } from '../src/lib/deck/operacoes.ts';
import { assetValido, nomeValido, type PastaAsset, type ProjetoNoDisco } from '../src/lib/deck/projetos.ts';
import { LIMITE_IMPORTACAO, type PedidoImportacao } from '../src/lib/importacao/pacote.ts';
import type { WorkspaceCommand } from '../src/lib/workspace/types.ts';
import { criarCatalogos3d } from './catalogos3d.ts';
import { criarProxyUnkernelDistros } from './unkernelDistros.ts';
import { criarMonitorFonte } from './monitorFonte.ts';
import { abrirWorkspace, escolherPasta } from './workspace.ts';

type Mudanca = { type: 'patch'; nome: string; base: string; revisao: string; ops: Operacao[]; id?: string };

const enviar = (socket: WebSocket, data: unknown) => {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data));
};

function responder(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(JSON.stringify(data));
}

const LIMITE_CORPO_PADRAO = Math.ceil(24 * 1024 * 1024 * 1.4);
// Base64 ocupa 4 bytes a cada 3 bytes do arquivo, além do envelope JSON.
const LIMITE_CORPO_IMPORTACAO = Math.ceil(LIMITE_IMPORTACAO * 1.4);

async function lerTextoRequisicao(req: IncomingMessage, limite = LIMITE_CORPO_PADRAO): Promise<string> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += data.byteLength;
    if (size > limite) throw new Error(`Pedido excede ${Math.floor(limite / (1024 * 1024))} MB.`);
    chunks.push(data);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function corpo(req: IncomingMessage, limite?: number): Promise<unknown> {
  return JSON.parse(await lerTextoRequisicao(req, limite));
}

async function corpoOpcional(req: IncomingMessage): Promise<Record<string, unknown>> {
  const text = (await lerTextoRequisicao(req)).trim();
  if (!text) return {};
  const parsed = JSON.parse(text);
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
}

export async function criarServico(
  raiz: string,
  nucleo: NucleoDeProjetos,
  httpServer: import('node:events').EventEmitter | null,
) {
  const catalogos3d = criarCatalogos3d();
  const unkernelDistros = criarProxyUnkernelDistros();
  await mkdir(nucleo.pasta, { recursive: true });
  const workspace = abrirWorkspace(raiz, nucleo);
  await workspace.init();
  const importador = criarImportador(
    raiz,
    () => nucleo.pasta,
    (id) => nucleo.caminhoDoProjeto(id),
  );
  const ws = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 * 1024 });
  const subscriptions = new Map<WebSocket, string>();
  const cached = new Map<string, { projeto: ProjetoNoDisco; deck: Deck }>();
  const logs = new Map<string, Mudanca[]>();
  const answered = new Map<string, { request: string; resposta: unknown }>();
  const queues = new Map<string, Promise<unknown>>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  let closed = false;

  async function exclusive<T>(name: string, action: () => Promise<T>): Promise<T> {
    const next = (queues.get(name) ?? Promise.resolve()).catch(() => {}).then(action);
    queues.set(name, next);
    try {
      return await next;
    } finally {
      if (queues.get(name) === next) queues.delete(name);
    }
  }

  async function refresh(nome: string) {
    const projeto = await nucleo.ler(nome);
    if (!projeto) return null;
    const read = abrir(projeto.texto);
    if (!read.ok) {
      for (const [s, n] of subscriptions) {
        if (n === nome) enviar(s, { type: 'invalid', nome, erro: read.erro });
      }
      return null;
    }
    const old = cached.get(nome);
    const current = { projeto, deck: read.deck };
    cached.set(nome, current);
    if (old && old.projeto.revisao !== projeto.revisao) {
      const change: Mudanca = {
        type: 'patch',
        nome,
        base: old.projeto.revisao,
        revisao: projeto.revisao,
        ops: diferenciarDecks(old.deck, read.deck),
      };
      const log = logs.get(nome) ?? [];
      log.push(change);
      if (log.length > 64) log.shift();
      logs.set(nome, log);
      for (const [socket, project] of subscriptions) {
        if (project === nome) enviar(socket, change);
      }
    }
    return current;
  }

  const monitorFonte = criarMonitorFonte({
    nucleo,
    exclusive,
    aoAtualizarDeck: async (nome) => {
      await refresh(nome);
    },
    aoEmitirEvento: (nome, evento) => {
      for (const [socket, project] of subscriptions) {
        if (project === nome) enviar(socket, evento);
      }
    },
  });

  async function receive(socket: WebSocket, data: Buffer) {
    let request: Record<string, unknown>;
    try {
      request = JSON.parse(data.toString());
    } catch {
      return enviar(socket, { type: 'error', erro: 'Mensagem precisa ser JSON.' });
    }
    if (!request || typeof request !== 'object' || typeof request.nome !== 'string' || !nomeValido(request.nome)) {
      return enviar(socket, { type: 'error', erro: 'Projeto inválido.' });
    }
    const nome = request.nome;
    await exclusive(nome, async () => {
      if (request.type === 'subscribe') {
        subscriptions.delete(socket);
        const current = await refresh(nome);
        if (!current) return enviar(socket, { type: 'error', nome, erro: 'Projeto ausente ou inválido.' });
        subscriptions.set(socket, nome);
        void monitorFonte.garantirMonitor(nome).catch(() => {});
        const log = logs.get(nome) ?? [];
        const from = log.findIndex((c) => c.base === request.revisao);
        if (request.revisao === current.projeto.revisao) {
          return enviar(socket, { type: 'ready', nome, revisao: current.projeto.revisao });
        }
        if (from >= 0 && log.at(-1)?.revisao === current.projeto.revisao) {
          for (const change of log.slice(from)) enviar(socket, change);
          return enviar(socket, { type: 'ready', nome, revisao: current.projeto.revisao });
        }
        return enviar(socket, { type: 'snapshot', ...current.projeto, protocol: 1 });
      }
      if (request.type !== 'transaction' || subscriptions.get(socket) !== nome) {
        return enviar(socket, { type: 'error', erro: 'Inscreva-se antes de editar.' });
      }
      if (await monitorFonte.estaEmModoAoVivo(nome)) {
        return enviar(socket, {
          type: 'conflict',
          id: typeof request.id === 'string' ? request.id : undefined,
          nome,
          erro: 'Este projeto está em Modo Fonte ao Vivo (somente-leitura no deck.ndjson). Converta para projeto editável para editar pela web ou agentes.',
        });
      }
      if (
        typeof request.id !== 'string' ||
        !request.id ||
        request.id.length > 120 ||
        typeof request.base !== 'string' ||
        !Array.isArray(request.ops)
      ) {
        return enviar(socket, { type: 'error', erro: 'Transação malformada.' });
      }
      const key = `${nome}:${request.id}`;
      const requestText = JSON.stringify({ base: request.base, ops: request.ops });
      const prior = answered.get(key);
      if (prior) {
        return enviar(
          socket,
          prior.request === requestText
            ? prior.resposta
            : { type: 'error', id: request.id, erro: 'ID de operação reutilizado com outro conteúdo.' },
        );
      }
      const current = await refresh(nome);
      if (!current) return enviar(socket, { type: 'error', id: request.id, erro: 'Projeto ausente ou inválido.' });
      if (request.base !== current.projeto.revisao) {
        return enviar(socket, {
          type: 'conflict',
          id: request.id,
          nome,
          revisao: current.projeto.revisao,
          erro: 'A revisão mudou. Recarregue o documento antes de reaplicar.',
        });
      }
      const applied = transacao(current.deck, request.ops as Operacao[]);
      if (!applied.ok) return enviar(socket, { type: 'error', id: request.id, erro: applied.erro });
      const saved = await nucleo.salvar(nome, paraNDJSON(applied.deck), current.projeto.revisao);
      if (saved.status !== 200) {
        return enviar(socket, {
          type: saved.status === 409 ? 'conflict' : 'error',
          id: request.id,
          nome,
          erro: saved.erro,
        });
      }
      const ack = { type: 'ack', id: request.id, nome, revisao: saved.revisao };
      answered.set(key, { request: requestText, resposta: ack });
      if (answered.size > 2048) answered.delete(answered.keys().next().value!);
      enviar(socket, ack);
      await refresh(nome);
    });
  }

  ws.on('connection', (socket) => {
    socket.on('message', (data) => {
      void receive(socket, Buffer.from(data as Buffer)).catch((error) =>
        enviar(socket, { type: 'error', erro: (error as Error).message }),
      );
    });
    socket.on('close', () => subscriptions.delete(socket));
    socket.on('error', () => subscriptions.delete(socket));
  });

  const upgrade = (req: IncomingMessage, socket: import('node:stream').Duplex, head: Buffer) => {
    if (new URL(req.url ?? '/', 'http://localhost').pathname !== '/api/sincronizar') return;
    try {
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) {
        socket.destroy();
        return;
      }
    } catch {
      socket.destroy();
      return;
    }
    ws.handleUpgrade(req, socket, head, (s) => ws.emit('connection', s, req));
  };
  httpServer?.on('upgrade', upgrade);

  const watchers = new Map<string, ReturnType<typeof watch>>();
  function watchStorage(path: string) {
    if (watchers.has(path)) return;
    try {
      const watcher = watch(path, { recursive: true }, (_event, file) => {
        if (!file || closed) return;
        const parts = String(file).split(sep);
        if (parts.at(-1) !== 'deck.ndjson') return;
        const nome = parts.at(-2);
        if (!nome || !nomeValido(nome)) return;
        clearTimeout(timers.get(nome));
        timers.set(
          nome,
          setTimeout(() => {
            timers.delete(nome);
            void exclusive(nome, () => refresh(nome)).catch(() => {});
          }, 180),
        );
      });
      watchers.set(path, watcher);
    } catch {
      /* storage location might be temporarily unavailable */
    }
  }

  function syncStorageWatchers() {
    watchStorage(nucleo.pasta);
    for (const folder of workspace.snapshot().pastas) watchStorage(folder.caminho);
  }
  syncStorageWatchers();

  return {
    async atender(req: IncomingMessage, res: ServerResponse, next: () => void) {
      try {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const path = url.pathname;
        if (path === '/api/pdf') return await atenderPdf(req, res);
        if (await catalogos3d.atender(req, res)) return;
        if (await unkernelDistros.atender(req, res)) return;
        if (path === '/api/workspace' && req.method === 'GET') {
          await workspace.refresh();
          return responder(res, 200, workspace.snapshot());
        }
        if (path === '/api/workspace' && req.method === 'POST') {
          const body = await corpoOpcional(req);
          try {
            const result = await workspace.command(body as unknown as WorkspaceCommand);
            syncStorageWatchers();
            return responder(res, 200, result);
          } catch (error) {
            return responder(res, 400, { erro: (error as Error).message });
          }
        }
        if (path === '/api/workspace/pasta/escolher' && req.method === 'POST') {
          try {
            return responder(res, 200, { caminho: await escolherPasta() });
          } catch (error) {
            return responder(res, 501, { erro: (error as Error).message });
          }
        }
        if (path === '/api/deck.schema.json' && req.method === 'GET') {
          return responder(res, 200, ESQUEMA_REGISTROS);
        }
        if (path === '/api/deck/validar' && req.method === 'POST') {
          const body = await corpoOpcional(req);
          if (typeof body.texto !== 'string') return responder(res, 400, { erro: 'Informe o texto NDJSON.' });
          if (Buffer.byteLength(body.texto, 'utf8') > 8 * 1024 * 1024)
            return responder(res, 413, { erro: 'O deck excede 8 MB.' });
          const resultado = abrir(body.texto);
          if (!resultado.ok) return responder(res, 422, { erro: resultado.erro });
          return responder(res, 200, { ok: true, titulo: resultado.deck.titulo, slides: resultado.deck.slides.length });
        }
        const contexto = /^\/api\/projetos\/([^/]+)\/contexto$/.exec(path);
        if (contexto && req.method === 'GET') {
          const nome = decodeURIComponent(contexto[1]!);
          if (!nomeValido(nome)) return responder(res, 400, { erro: 'Projeto inválido.' });
          const projeto = await nucleo.ler(nome);
          if (!projeto) return responder(res, 404, { erro: 'Projeto não encontrado.' });
          const opened = abrir(projeto.texto);
          if (!opened.ok) return responder(res, 422, { erro: opened.erro });
          const deck = opened.deck;
          const slideId = url.searchParams.get('slide');
          const blockId = url.searchParams.get('bloco');
          if (blockId && !slideId) return responder(res, 400, { erro: 'Informe slide para selecionar um bloco.' });
          const slide = slideId ? deck.slides.find((s) => idDeSlide(s.id) === slideId) : undefined;
          if (slideId && !slide) return responder(res, 404, { erro: 'Slide não encontrado.' });
          if (blockId && !slide?.blocks.some((b) => b.id === blockId)) {
            return responder(res, 404, { erro: 'Bloco não encontrado neste slide.' });
          }
          const records = slide ? serializar({ titulo: deck.titulo, slides: [slide] }).slice(1) : [];
          return responder(res, 200, {
            nome,
            revisao: projeto.revisao,
            titulo: deck.titulo,
            ...(deck.metadados && { metadados: deck.metadados }),
            ...(deck.slideSize && { slideSize: deck.slideSize }),
            schema: '/api/deck.schema.json',
            slides: deck.slides.map((s) => ({
              i: idDeSlide(s.id),
              titulo: s.blocks.find((b) => b.type === 'titulo')?.data.titulo || s.category || s.number,
              blocos: s.blocks.map((b) => ({ i: b.id, T: b.type })),
            })),
            ...(slide && {
              selecao: {
                slide: records[0],
                blocos: records.slice(1).filter((record) => !blockId || ('i' in record && record.i === blockId)),
              },
            }),
          });
        }
        if (path === '/api/status') {
          return responder(res, 200, {
            servico: 'nuwell',
            protocol: 1,
            pasta: nucleo.pasta,
            pastaPadrao: nucleo.pastaPadrao,
          });
        }
        if (path === '/api/projetos-config' && req.method === 'GET') {
          return responder(res, 200, {
            pasta: nucleo.pasta,
            pastaPadrao: nucleo.pastaPadrao,
            customizada: nucleo.pasta !== nucleo.pastaPadrao,
          });
        }
        if (path === '/api/projetos-config' && req.method === 'PUT') {
          const body = await corpoOpcional(req);
          const novaPasta = typeof body.pasta === 'string' ? body.pasta : null;
          const result = await nucleo.definirPasta(novaPasta);
          if (result.status === 200) syncStorageWatchers();
          return responder(res, result.status, result.status === 200 ? result : { erro: result.erro });
        }
        if (path === '/api/importar/beamer' && req.method === 'POST') {
          const pedido = (await corpo(req, LIMITE_CORPO_IMPORTACAO)) as PedidoImportacao;
          return responder(res, 200, await importador.preparar(pedido));
        }
        const token = /^\/api\/importar\/beamer\/([a-f0-9-]+)$/.exec(path)?.[1];
        if (token && req.method === 'POST') {
          const opts = await corpoOpcional(req);
          const imported = await importador.gravar(token, {
            ...(typeof opts.nomeDestino === 'string' && { nomeDestino: opts.nomeDestino }),
            ...(typeof opts.substituir === 'string' && { substituir: opts.substituir }),
            ...(opts.preservarOrigem === true && { preservarOrigem: true }),
          });
          await workspace.refresh();
          return responder(res, 201, imported);
        }
        if (token && req.method === 'DELETE') {
          importador.cancelar(token);
          return responder(res, 200, { ok: true });
        }
        const monitorRota = /^\/api\/projetos\/([^/]+)\/monitor(?:\/(converter))?$/.exec(path);
        if (monitorRota) {
          const nome = decodeURIComponent(monitorRota[1]!);
          const sub = monitorRota[2];
          if (!nomeValido(nome)) return responder(res, 400, { erro: 'Projeto inválido.' });
          if (!sub && req.method === 'GET') {
            return responder(res, 200, await monitorFonte.obterEstado(nome));
          }
          if (!sub && req.method === 'POST') {
            const body = await corpoOpcional(req);
            const estado = await monitorFonte.ativar(nome, {
              ...(typeof body.principal === 'string' && { principal: body.principal }),
              ...(typeof body.seguirSlideEditado === 'boolean' && { seguirSlideEditado: body.seguirSlideEditado }),
            });
            return responder(res, 200, estado);
          }
          if (!sub && req.method === 'PATCH') {
            const body = await corpoOpcional(req);
            const estado = await monitorFonte.atualizar(nome, {
              ...(typeof body.pausado === 'boolean' && { pausado: body.pausado }),
              ...(typeof body.seguirSlideEditado === 'boolean' && { seguirSlideEditado: body.seguirSlideEditado }),
              ...(body.recompilar === true && { recompilar: true }),
            });
            return responder(res, 200, estado);
          }
          if (sub === 'converter' && req.method === 'POST') {
            return responder(res, 200, await monitorFonte.converter(nome));
          }
        }
        const assetsRota = /^\/api\/projetos\/([^/]+)\/assets$/.exec(path);
        if (assetsRota && req.method === 'GET') {
          const nome = decodeURIComponent(assetsRota[1]!);
          if (!nomeValido(nome)) return responder(res, 400, { erro: 'Projeto inválido.' });
          const listarPasta = async (pasta: PastaAsset): Promise<string[]> => {
            try {
              const entradas = await readdir(resolve(nucleo.caminhoDoProjeto(nome), pasta), {
                withFileTypes: true,
              });
              return entradas
                .filter((entrada) => entrada.isFile() && assetValido(pasta, entrada.name))
                .map((entrada) => entrada.name)
                .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
            } catch (erro) {
              if ((erro as NodeJS.ErrnoException).code === 'ENOENT') return [];
              throw erro;
            }
          };
          return responder(res, 200, {
            imagens: await listarPasta('imagens'),
            modelos: await listarPasta('modelos'),
          });
        }
        const origemListaRota = /^\/api\/projetos\/([^/]+)\/origem$/.exec(path);
        if (origemListaRota && req.method === 'GET') {
          const nome = decodeURIComponent(origemListaRota[1]!);
          if (!nomeValido(nome)) return responder(res, 400, { erro: 'Projeto inválido.' });
          return responder(res, 200, { arquivos: await monitorFonte.listarOrigem(nome) });
        }
        const origemArquivoRota = /^\/api\/projetos\/([^/]+)\/origem\/(.+)$/.exec(path);
        if (origemArquivoRota) {
          const nome = decodeURIComponent(origemArquivoRota[1]!);
          const caminhoRel = origemArquivoRota[2]!.split('/').map(decodeURIComponent).join('/');
          if (!nomeValido(nome)) return responder(res, 400, { erro: 'Projeto inválido.' });
          if (req.method === 'GET') {
            const urlObj = new URL(req.url || path, 'http://localhost');
            if (urlObj.searchParams.get('raw') === '1') {
              const bin = await monitorFonte.lerArquivoOrigemBinario(nome, caminhoRel);
              if (!bin) return responder(res, 404, { erro: 'Recurso de origem não encontrado.' });
              res.statusCode = 200;
              res.setHeader('Content-Type', bin.contentType);
              res.setHeader('Content-Length', String(bin.dados.length));
              res.setHeader('Cache-Control', 'no-cache');
              res.end(bin.dados);
              return;
            }
            const arq = await monitorFonte.lerArquivoOrigem(nome, caminhoRel);
            return arq ? responder(res, 200, arq) : responder(res, 404, { erro: 'Arquivo de origem não encontrado.' });
          }
          if (req.method === 'PUT') {
            const body = await corpoOpcional(req);
            if (typeof body.conteudo !== 'string') return responder(res, 400, { erro: 'Informe "conteudo".' });
            const revisao = typeof body.revisao === 'string' ? body.revisao : null;
            const salvo = await monitorFonte.salvarArquivoOrigem(nome, caminhoRel, body.conteudo, revisao);
            return responder(
              res,
              salvo.status,
              salvo.status === 200 ? { revisao: salvo.revisao } : { erro: salvo.erro, revisao: salvo.revisao ?? null },
            );
          }
        }
        const putDeckRota = /^\/api\/projetos\/([^/]+)$/.exec(path);
        if (putDeckRota && req.method === 'PUT') {
          const nome = decodeURIComponent(putDeckRota[1]!);
          if (nomeValido(nome) && (await monitorFonte.estaEmModoAoVivo(nome))) {
            return responder(res, 409, {
              erro: 'Este projeto está em Modo Fonte ao Vivo (somente-leitura no deck.ndjson). Converta para projeto editável antes de salvar alterações diretas.',
            });
          }
        }
        return await atenderProjetos(req, res, next, nucleo);
      } catch (error) {
        if (!res.headersSent) responder(res, 400, { erro: (error as Error).message });
        else res.end();
      }
    },
    async fechar() {
      closed = true;
      monitorFonte.fechar();
      for (const watcher of watchers.values()) watcher.close();
      for (const timer of timers.values()) clearTimeout(timer);
      httpServer?.off('upgrade', upgrade);
      for (const client of ws.clients) client.terminate();
      await new Promise<void>((resolve) => ws.close(() => resolve()));
    },
  };
}
