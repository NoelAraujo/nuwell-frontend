/**
 * Importador multi-formato que roda 100% no navegador (site estático, ADR-001 item 5.1).
 *
 * A conversão pesada roda em um Web Worker (`workerImportacao.ts`) com progresso
 * e cancelamento; quando o Worker não está disponível (CSP, navegador antigo,
 * `postMessage` recusado), o mesmo núcleo roda na thread principal com yields.
 * O resultado é idêntico porque os dois caminhos chamam `nucleoImportacao.ts`.
 *
 * Nada aqui importa `node:*` nem `vite/*`. A gravação no IndexedDB fica sempre
 * na thread principal, depois que o Worker devolve o pacote preparado.
 */

import { abrir } from '../deck/ndjson.ts';
import { slugDoTitulo } from '../deck/projetos.ts';
import { EXTENSOES_CODIGO_COM_PONTO } from '../blocos/codigo/codigoExtensoes.ts';
import { BancoNavegador, bancoNavegador } from '../projetos/bancoNavegador.ts';
import { gravarDeckImportadoNoCliente } from '../workspace/backupNavegador.ts';
import {
  prepararImportacaoNavegadorCore,
  type EntradaImportacao,
  type EstagioImportacaoNavegador,
  type ImportacaoPreparada,
  type OpcoesPrepararImportacao as OpcoesPrepararImportacaoCore,
} from './nucleoImportacao.ts';
import { ErroZipSeguro } from './zipSeguro.ts';
import { LIMITE_IMPORTACAO, type DiagnosticoImportacao } from './pacote.ts';
import type { RespostaImportacaoWorker } from './workerImportacao.ts';

export { LIMITE_IMPORTACAO as LIMITE_IMPORTACAO_NAVEGADOR };
export { ErroZipSeguro, ehErroZipSeguro, type CodigoErroZip } from './zipSeguro.ts';

export {
  abrirArquivosNavegador,
  LIMITE_ARQUIVOS_NAVEGADOR,
  type AssetNavegador,
  type EntradaImportacao,
  type EstagioImportacaoNavegador,
  type FaseProgressoImportacao,
  type ImportacaoPreparada,
  type ProgressoImportacaoNavegador,
} from './nucleoImportacao.ts';

/**
 * O que o importador do cliente cobre hoje. Fica de fora o que nenhum conversor do
 * frontend lê (CSV, vídeo, áudio) e o PDF, que o modo servidor anuncia mas não
 * converte. `.json` continua sendo backup do nuwell, tratado antes deste módulo.
 */
export const EXTENSOES_IMPORTACAO_NAVEGADOR = [
  '.ndjson',
  '.json',
  '.tex',
  '.md',
  '.markdown',
  '.pptx',
  '.odp',
  '.ipynb',
  '.html',
  '.htm',
  '.org',
  '.zip',
  '.bib',
  ...EXTENSOES_CODIGO_COM_PONTO,
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.svg',
  '.avif',
] as const;

export const ACCEPT_IMPORT_NAVEGADOR = EXTENSOES_IMPORTACAO_NAVEGADOR.join(',');

export interface OpcoesPrepararImportacao extends OpcoesPrepararImportacaoCore {
  /** Injeção para testes; o padrão é usar Worker quando o navegador oferece. */
  usarWorker?: boolean;
}

export interface OpcoesImportarNoNavegador extends OpcoesPrepararImportacao {
  arquivos: ReadonlyArray<EntradaImportacao | File>;
  projetoId: string;
  pastaId?: string;
  titulo?: string;
  substituirId?: string;
  /** O dashboard reabre o projeto pelo ID e dispensa hidratar o texto ao concluir. */
  devolverTextoComImagens?: boolean;
  onprogress?: (estagio: EstagioImportacaoNavegador) => void;
  /** Injeção para testes; o app usa o singleton `bancoNavegador`. */
  banco?: BancoNavegador;
}

export interface ResultadoImportacaoNavegador {
  id: string;
  texto: string;
  titulo: string;
  slides: number;
  diagnosticos: DiagnosticoImportacao[];
  assetsGravados: number;
  origemGravada: number;
}

function lancarSeAbortado(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Importação cancelada.', 'AbortError');
}

const cederPadrao = () => new Promise<void>((resolver) => setTimeout(resolver, 0));

function erroAbortado(): DOMException {
  return new DOMException('Importação cancelada.', 'AbortError');
}

function blobDeBytes(bytes: Uint8Array, tipo: string): Blob {
  const copia = new Uint8Array(bytes.byteLength);
  copia.set(bytes);
  return new Blob([copia.buffer], { type: tipo });
}

class ErroWorkerIndisponivel extends Error {
  constructor(mensagem: string, opcoes?: ErrorOptions) {
    super(mensagem, opcoes);
    this.name = 'ErroWorkerIndisponivel';
  }
}

function erroDoWorker(erro: { nome: string; mensagem: string; codigo?: string }): Error {
  if (erro.codigo === 'zip-bomba' || erro.codigo === 'zip-invalido') {
    return new ErroZipSeguro(erro.codigo, erro.mensagem);
  }
  const reconstruido = new Error(erro.mensagem);
  reconstruido.name = erro.nome;
  return reconstruido;
}

function criarWorkerImportacao(): Worker {
  return new Worker(new URL('./workerImportacao.ts', import.meta.url), { type: 'module' });
}

/**
 * Prepara no Worker e devolve o mesmo `ImportacaoPreparada` do caminho local.
 * Só lança `ErroWorkerIndisponivel` se o worker não chegou a produzir nenhuma
 * mensagem; erros de conversão (ZIP bomb, formato inválido) são propagados.
 */
function prepararComWorker(
  entradas: ReadonlyArray<EntradaImportacao | File>,
  opcoes: OpcoesPrepararImportacao,
): Promise<ImportacaoPreparada> {
  return new Promise((resolver, rejeitar) => {
    let worker: Worker;
    try {
      worker = criarWorkerImportacao();
    } catch (erro) {
      rejeitar(
        new ErroWorkerIndisponivel('O navegador não conseguiu iniciar o Worker de importação.', { cause: erro }),
      );
      return;
    }

    let finalizado = false;
    let recebeuMensagem = false;
    const finalizar = (resultado?: ImportacaoPreparada, erro?: unknown): void => {
      if (finalizado) return;
      finalizado = true;
      opcoes.signal?.removeEventListener('abort', abortar);
      worker.terminate();
      if (resultado) resolver(resultado);
      else rejeitar(erro ?? new Error('O Worker de importação não devolveu um resultado.'));
    };
    const abortar = () => finalizar(undefined, erroAbortado());
    const falhaDoWorker = (mensagem: string, causa?: unknown): void => {
      finalizar(
        undefined,
        recebeuMensagem
          ? new Error(mensagem, causa === undefined ? undefined : { cause: causa })
          : new ErroWorkerIndisponivel(mensagem, causa === undefined ? undefined : { cause: causa }),
      );
    };

    if (opcoes.signal?.aborted) {
      finalizar(undefined, erroAbortado());
      return;
    }
    opcoes.signal?.addEventListener('abort', abortar, { once: true });

    worker.onmessage = (evento: MessageEvent<RespostaImportacaoWorker>) => {
      recebeuMensagem = true;
      const resposta = evento.data;
      if (resposta?.tipo === 'progresso') {
        opcoes.onprogresso?.(resposta.progresso);
        return;
      }
      if (resposta?.tipo === 'resultado') {
        finalizar(resposta.preparada);
        return;
      }
      if (resposta?.tipo === 'erro') {
        finalizar(undefined, erroDoWorker(resposta.erro));
        return;
      }
      falhaDoWorker('O Worker de importação devolveu uma resposta inválida.');
    };
    worker.onerror = (evento) => {
      evento.preventDefault();
      falhaDoWorker('O Worker de importação falhou inesperadamente.', evento.error);
    };
    worker.onmessageerror = () => {
      falhaDoWorker('Não foi possível ler o resultado do Worker de importação.');
    };

    try {
      worker.postMessage({
        entradas: [...entradas],
        ...(opcoes.principal && { principal: opcoes.principal }),
        ...(opcoes.referenciarAssets && { referenciarAssets: true }),
      });
    } catch (erro) {
      falhaDoWorker('O navegador não conseguiu enviar os arquivos ao Worker de importação.', erro);
    }
  });
}

/** Prepara no Worker (padrão) ou no mesmo núcleo, com fallback seguro. */
export async function prepararImportacaoNavegador(
  entradas: ReadonlyArray<EntradaImportacao | File>,
  opcoes: OpcoesPrepararImportacao = {},
): Promise<ImportacaoPreparada> {
  if (opcoes.signal?.aborted) throw erroAbortado();
  if (opcoes.usarWorker !== false && typeof Worker !== 'undefined' && typeof window !== 'undefined') {
    try {
      return await prepararComWorker(entradas, opcoes);
    } catch (erro) {
      if (erro instanceof DOMException && erro.name === 'AbortError') throw erro;
      if (!(erro instanceof ErroWorkerIndisponivel)) throw erro;
      // Worker bloqueado por CSP/navegador: segue no núcleo com yields.
    }
  }
  if (opcoes.signal?.aborted) throw erroAbortado();
  const opcoesCore: OpcoesPrepararImportacaoCore = {
    ...(opcoes.principal && { principal: opcoes.principal }),
    ...(opcoes.referenciarAssets && { referenciarAssets: true }),
    ...(opcoes.signal && { signal: opcoes.signal }),
    ...(opcoes.ceder && { ceder: opcoes.ceder }),
    ...(opcoes.onprogresso && { onprogresso: opcoes.onprogresso }),
  };
  return prepararImportacaoNavegadorCore(entradas, opcoesCore);
}

/**
 * Prepara, grava no IndexedDB e adota a apresentação no workspace ativo.
 * Mídia de PPTX/ODP fica no IndexedDB e só é embutida quando o deck é lido.
 */
export async function importarNoNavegador(opcoes: OpcoesImportarNoNavegador): Promise<ResultadoImportacaoNavegador> {
  const banco = opcoes.banco ?? bancoNavegador;
  const ceder = opcoes.ceder ?? cederPadrao;

  opcoes.onprogress?.('prepare');
  const preparada = await prepararImportacaoNavegador(opcoes.arquivos, { ...opcoes, referenciarAssets: true });
  lancarSeAbortado(opcoes.signal);

  opcoes.onprogress?.('commit');
  async function gravarAssets(id: string): Promise<number> {
    let gravados = 0;
    for (const asset of preparada.assets) {
      lancarSeAbortado(opcoes.signal);
      await banco.gravarImagem(id, asset.arquivo, blobDeBytes(asset.bytes, asset.tipo));
      gravados++;
      await ceder();
    }
    return gravados;
  }
  let assetsGravados = opcoes.substituirId ? await gravarAssets(opcoes.substituirId) : 0;
  const gravada = await gravarDeckImportadoNoCliente({
    texto: preparada.texto,
    projetoId: opcoes.projetoId,
    ...(opcoes.pastaId && { pastaId: opcoes.pastaId }),
    ...(opcoes.titulo && { titulo: opcoes.titulo }),
    ...(opcoes.substituirId && { substituirId: opcoes.substituirId }),
    banco,
  });
  if (!gravada.id) throw new Error('Não foi possível criar a apresentação no navegador.');
  if (!opcoes.substituirId) {
    try {
      assetsGravados = await gravarAssets(gravada.id);
    } catch (erro) {
      await banco.excluirProjeto(gravada.id);
      throw erro;
    }
  }

  let origemGravada = 0;
  try {
    for (const [nome, bytes] of preparada.arquivos) {
      if (nome.startsWith('__assets__/')) continue;
      await banco.gravarOrigem(gravada.id, nome, blobDeBytes(bytes, 'application/octet-stream'));
      origemGravada++;
      await ceder();
    }
  } catch (erro) {
    preparada.diagnosticos.push({
      nivel: 'aviso',
      mensagem: `Os arquivos originais não puderam ser gravados no navegador: ${
        erro instanceof Error ? erro.message : String(erro)
      }`,
      arquivo: preparada.principal,
    });
  }
  lancarSeAbortado(opcoes.signal);

  opcoes.onprogress?.('adopt');
  await banco.workspaceCommand({
    acao: 'adotar-apresentacao',
    id: gravada.id,
    projetoId: opcoes.projetoId,
    ...(opcoes.pastaId && { pastaId: opcoes.pastaId }),
  });

  const salvo = opcoes.devolverTextoComImagens === false ? null : await banco.lerProjeto(gravada.id);
  const textoFinal = salvo?.texto ?? gravada.texto;
  const aberto = abrir(textoFinal);
  return {
    id: gravada.id,
    texto: textoFinal,
    titulo: aberto.ok ? aberto.deck.titulo : preparada.deck.titulo,
    slides: aberto.ok ? aberto.deck.slides.length : preparada.deck.slides.length,
    diagnosticos: preparada.diagnosticos,
    assetsGravados,
    origemGravada,
  };
}

/** Nome sugerido no formato do serviço local (título em slug), útil para logs/testes. */
export function nomeSugeridoDoDeck(titulo: string): string {
  return slugDoTitulo(titulo).slice(0, 43);
}
