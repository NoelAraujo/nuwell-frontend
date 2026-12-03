/**
 * Descompactação de ZIP com limite no tamanho REAL, não no cabeçalho.
 *
 * O `fflate.unzipSync` decompõe a entrada inteira antes de o chamador conferir
 * `originalSize`; um ZIP que declara pouco no cabeçalho e infla muito pode
 * estourar a memória. Aqui usamos o `Unzip` em streaming e contamos cada bloco
 * entregue pelo inflate, abortando antes de guardar o próximo.
 *
 * Limites (todos compartilhados entre ZIPs aninhados):
 * - orçamento total de bytes descompactados (padrão LIMITE_IMPORTACAO);
 * - teto por entrada (padrão LIMITE_IMPORTACAO);
 * - razão de compressão real por entrada (padrão 500:1);
 * - número máximo de entradas (padrão 500).
 *
 * O fluxo também alimenta o `Unzip` em blocos pequenos: um DEFLATE de 4 KB pode
 * render até ~4 MB, então a checagem acontece antes de acumular muito mais.
 */

import { Unzip, UnzipInflate, unzipSync, type UnzipFileInfo } from 'fflate';
import { LIMITE_IMPORTACAO, formatarTamanhoArquivo } from './pacote.ts';

export const LIMITE_ENTRADAS_ZIP = 500;
export const RAZAO_COMPRESSAO_MAXIMA = 500;
export const PROFUNDIDADE_MAXIMA_ZIP = 3;

/** Bloco de entrada comprimida; limita o quanto um único inflate pode alocar. */
const BLOCO_ZIP = 4 * 1024;
const INTERVALO_CESSAO_MS = 12;
const INTERVALO_PROGRESSO_MS = 80;

export type CodigoErroZip = 'zip-bomba' | 'zip-invalido';

/** Erro tipado para que a UI/worker distingam bomba de ZIP corrompido. */
export class ErroZipSeguro extends Error {
  readonly codigo: CodigoErroZip;

  constructor(codigo: CodigoErroZip, mensagem: string, opcoes?: ErrorOptions) {
    super(mensagem, opcoes);
    this.name = 'ErroZipSeguro';
    this.codigo = codigo;
  }
}

export function ehErroZipSeguro(erro: unknown): erro is ErroZipSeguro {
  return erro instanceof ErroZipSeguro;
}

export interface OrcamentoZip {
  /** Bytes já descompactados em todos os ZIPs do mesmo pacote. */
  bytesTotais: number;
  /** Entradas de arquivo (diretórios não contam) em todos os ZIPs. */
  entradas: number;
}

export interface ProgressoDescompactacao {
  bytesDescompactados: number;
  bytesComprimidos: number;
  totalComprimido: number;
  entrada?: string;
}

export interface OpcoesProcessarZip {
  rotulo: string;
  orcamento?: OrcamentoZip;
  limiteTotal?: number;
  limitePorEntrada?: number;
  maxEntradas?: number;
  razaoMaxima?: number;
  /** 0 no ZIP principal; cada aninhado soma 1. */
  profundidade?: number;
  /** Prefixo dos nomes quando este ZIP veio de dentro de outro. */
  prefixo?: string;
  /** Expande `.zip` dentro do pacote, sempre com o mesmo orçamento. */
  expandirAninhados?: boolean;
  signal?: AbortSignal;
  ceder?: () => Promise<void>;
  onprogresso?: (progresso: ProgressoDescompactacao) => void;
  aoArquivo: (nome: string, bytes: Uint8Array, profundidade: number) => void;
}

interface ConfiguracaoZip {
  rotulo: string;
  orcamento: OrcamentoZip;
  limiteTotal: number;
  limitePorEntrada: number;
  maxEntradas: number;
  razaoMaxima: number;
  profundidade: number;
  prefixo: string;
  expandirAninhados: boolean;
  signal?: AbortSignal;
  onprogresso?: (progresso: ProgressoDescompactacao) => void;
  aoArquivo: OpcoesProcessarZip['aoArquivo'];
}

function agora(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

function erroAbortado(): DOMException {
  return new DOMException('Importação cancelada.', 'AbortError');
}

function lancarSeAbortado(signal?: AbortSignal): void {
  if (signal?.aborted) throw erroAbortado();
}

function erroBomba(mensagem: string): ErroZipSeguro {
  return new ErroZipSeguro('zip-bomba', mensagem);
}

/** Erro do importador (caminho/duplicata/cancelamento), não do fflate. */
function erroDoImportador(erro: unknown): boolean {
  if (ehErroZipSeguro(erro)) return true;
  if (erro instanceof DOMException && erro.name === 'AbortError') return true;
  return erro instanceof Error && typeof (erro as { code?: unknown }).code !== 'number';
}

function juntarPrefixo(prefixo: string, nome: string): string {
  return prefixo ? `${prefixo}/${nome}` : nome;
}

function dirnamePosix(caminho: string): string {
  const indice = caminho.lastIndexOf('/');
  return indice < 0 ? '' : caminho.slice(0, indice);
}

function normalizarConfiguracao(opcoes: OpcoesProcessarZip): ConfiguracaoZip {
  return {
    rotulo: opcoes.rotulo,
    orcamento: opcoes.orcamento ?? { bytesTotais: 0, entradas: 0 },
    limiteTotal: opcoes.limiteTotal ?? LIMITE_IMPORTACAO,
    limitePorEntrada: opcoes.limitePorEntrada ?? LIMITE_IMPORTACAO,
    maxEntradas: opcoes.maxEntradas ?? LIMITE_ENTRADAS_ZIP,
    razaoMaxima: opcoes.razaoMaxima ?? RAZAO_COMPRESSAO_MAXIMA,
    profundidade: opcoes.profundidade ?? 0,
    prefixo: opcoes.prefixo ?? '',
    expandirAninhados: opcoes.expandirAninhados ?? false,
    signal: opcoes.signal,
    onprogresso: opcoes.onprogresso,
    aoArquivo: opcoes.aoArquivo,
  };
}

/**
 * Lê o diretório central sem descompactar nada para obter o tamanho comprimido
 * confiável de cada entrada. O streaming fornece `file.size` só quando o
 * cabeçalho local o declara; com data descriptor, o diretório central é a fonte.
 */
function metadadosDoZip(bytes: Uint8Array, config: ConfiguracaoZip): Map<string, UnzipFileInfo> {
  const metadados = new Map<string, UnzipFileInfo>();
  if (bytes.length < 22) return metadados;
  let quantidade = 0;
  try {
    unzipSync(bytes, {
      filter(info) {
        if (info.name.endsWith('/')) return false;
        quantidade += 1;
        if (quantidade > config.maxEntradas) {
          throw erroBomba(
            `ZIP excede o limite descompactado: mais de ${config.maxEntradas} entradas (proteção contra ZIP bomb).`,
          );
        }
        if (info.originalSize > config.limitePorEntrada) {
          throw erroBomba(
            `ZIP excede o limite descompactado: a entrada "${info.name}" declara ${formatarTamanhoArquivo(
              info.originalSize,
            )} (proteção contra ZIP bomb).`,
          );
        }
        metadados.set(info.name, info);
        return false;
      },
    });
  } catch (erro) {
    if (ehErroZipSeguro(erro)) throw erro;
    // ZIP corrompido: o streaming abaixo devolve o erro com o rótulo do pacote.
  }
  return metadados;
}

function contabilizarBytes(config: ConfiguracaoZip, quantidade: number): void {
  config.orcamento.bytesTotais += quantidade;
  if (config.orcamento.bytesTotais > config.limiteTotal) {
    throw erroBomba(
      `ZIP excede o limite descompactado: o conteúdo real passou de ${formatarTamanhoArquivo(
        config.limiteTotal,
      )} (proteção contra ZIP bomb).`,
    );
  }
}

function registrarEntrada(config: ConfiguracaoZip): void {
  config.orcamento.entradas += 1;
  if (config.orcamento.entradas > config.maxEntradas) {
    throw erroBomba(
      `ZIP excede o limite descompactado: mais de ${config.maxEntradas} entradas (proteção contra ZIP bomb).`,
    );
  }
}

function juntarPartes(partes: Uint8Array[], total: number): Uint8Array {
  if (partes.length === 1) return partes[0]!;
  const saida = new Uint8Array(total);
  let deslocamento = 0;
  for (const parte of partes) {
    saida.set(parte, deslocamento);
    deslocamento += parte.length;
  }
  return saida;
}

function* gerarProcessamentoZipSeguro(bytes: Uint8Array, opcoes: OpcoesProcessarZip): Generator<void, void, void> {
  const config = normalizarConfiguracao(opcoes);
  lancarSeAbortado(config.signal);
  if (config.profundidade > PROFUNDIDADE_MAXIMA_ZIP) {
    throw erroBomba(
      `ZIP excede o limite descompactado: aninhamento acima de ${PROFUNDIDADE_MAXIMA_ZIP} níveis (proteção contra ZIP bomb).`,
    );
  }

  const metadados = metadadosDoZip(bytes, config);
  const pendentes: Array<{ nome: string; bytes: Uint8Array; profundidade: number }> = [];
  let ultimoProgresso = 0;
  let entradaAtual = '';
  const totalComprimido = bytes.length;

  const avisar = (forcar = false): void => {
    if (!config.onprogresso) return;
    const agoraMs = agora();
    if (!forcar && agoraMs - ultimoProgresso < INTERVALO_PROGRESSO_MS) return;
    ultimoProgresso = agoraMs;
    config.onprogresso({
      bytesDescompactados: config.orcamento.bytesTotais,
      bytesComprimidos: bytes.length,
      totalComprimido,
      ...(entradaAtual && { entrada: entradaAtual }),
    });
  };

  const unzip = new Unzip((file) => {
    if (file.name.endsWith('/')) return;

    const declarado = metadados.get(file.name);
    if (declarado && declarado.originalSize > config.limitePorEntrada) {
      throw erroBomba(
        `ZIP excede o limite descompactado: a entrada "${file.name}" declara ${formatarTamanhoArquivo(
          declarado.originalSize,
        )} (proteção contra ZIP bomb).`,
      );
    }

    registrarEntrada(config);
    entradaAtual = file.name;
    const comprimido = declarado?.size ?? file.size ?? 0;
    const partes: Uint8Array[] = [];
    let totalEntrada = 0;

    file.ondata = (err, chunk, final) => {
      if (err) {
        // O UnzipInflate reentrega o erro do nosso próprio `ondata`; nesse caso
        // preserva a mensagem original (caminho, duplicata, cancelamento).
        if (erroDoImportador(err)) throw err;
        throw new ErroZipSeguro('zip-invalido', `ZIP inválido ou corrompido: ${config.rotulo}.`, {
          cause: err,
        });
      }
      lancarSeAbortado(config.signal);

      if (chunk.length) {
        totalEntrada += chunk.length;
        if (totalEntrada > config.limitePorEntrada) {
          throw erroBomba(
            `ZIP excede o limite descompactado: a entrada "${file.name}" passou de ${formatarTamanhoArquivo(
              config.limitePorEntrada,
            )} reais (proteção contra ZIP bomb).`,
          );
        }
        if (comprimido > 0 && totalEntrada / comprimido > config.razaoMaxima) {
          throw erroBomba(
            `ZIP excede a razão de compressão máxima de ${config.razaoMaxima}:1 na entrada "${file.name}" (proteção contra ZIP bomb).`,
          );
        }
        contabilizarBytes(config, chunk.length);
        partes.push(chunk);
        avisar();
      }

      if (final) {
        const conteudo = juntarPartes(partes, totalEntrada);
        const nomeCompleto = juntarPrefixo(config.prefixo, file.name);
        if (config.expandirAninhados && /\.zip$/i.test(file.name)) {
          pendentes.push({ nome: nomeCompleto, bytes: conteudo, profundidade: config.profundidade + 1 });
        } else {
          config.aoArquivo(nomeCompleto, conteudo, config.profundidade);
        }
        entradaAtual = '';
        avisar(true);
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);

  try {
    for (let deslocamento = 0; deslocamento < bytes.length; deslocamento += BLOCO_ZIP) {
      lancarSeAbortado(config.signal);
      unzip.push(bytes.subarray(deslocamento, deslocamento + BLOCO_ZIP), false);
      yield;
    }
    unzip.push(new Uint8Array(0), true);
  } catch (erro) {
    if (erroDoImportador(erro)) throw erro;
    throw new ErroZipSeguro('zip-invalido', `ZIP inválido ou corrompido: ${config.rotulo}.`, {
      cause: erro,
    });
  }

  for (const pendente of pendentes) {
    lancarSeAbortado(config.signal);
    yield* gerarProcessamentoZipSeguro(pendente.bytes, {
      ...opcoes,
      rotulo: pendente.nome,
      orcamento: config.orcamento,
      profundidade: pendente.profundidade,
      prefixo: dirnamePosix(pendente.nome),
    });
  }
  avisar(true);
}

function criarCessionador(ceder?: () => Promise<void>): (() => Promise<void>) | null {
  if (!ceder) return null;
  let ultimo = agora();
  return async () => {
    const agoraMs = agora();
    if (agoraMs - ultimo < INTERVALO_CESSAO_MS) return;
    ultimo = agoraMs;
    await ceder();
  };
}

/** Versão síncrona (importador de `.zip` chamado fora de fluxo assíncrono). */
export function processarZipSeguro(bytes: Uint8Array, opcoes: OpcoesProcessarZip): void {
  const gerador = gerarProcessamentoZipSeguro(bytes, opcoes);
  // Sem yield: a checagem de limites continua acontecendo bloco a bloco.
  while (!gerador.next().done) {
    // Consome os pontos de checagem sem entregar a thread principal.
  }
}

/** Versão assíncrona: cede a thread principal periodicamente (fallback sem worker). */
export async function processarZipSeguroAsync(bytes: Uint8Array, opcoes: OpcoesProcessarZip): Promise<void> {
  const ceder = criarCessionador(opcoes.ceder);
  const gerador = gerarProcessamentoZipSeguro(bytes, opcoes);
  while (!gerador.next().done) {
    if (ceder) await ceder();
  }
}

/** Extrai para um `Map` (usado no caminho de PPTX/ODP). */
export function extrairZipSeguro(
  bytes: Uint8Array,
  opcoes: Omit<OpcoesProcessarZip, 'aoArquivo'>,
): Map<string, Uint8Array> {
  const arquivos = new Map<string, Uint8Array>();
  processarZipSeguro(bytes, {
    ...opcoes,
    aoArquivo: (nome, conteudo) => {
      if (arquivos.has(nome)) throw new Error(`Arquivo repetido: ${nome}`);
      arquivos.set(nome, conteudo);
    },
  });
  return arquivos;
}

export async function extrairZipSeguroAsync(
  bytes: Uint8Array,
  opcoes: Omit<OpcoesProcessarZip, 'aoArquivo'>,
): Promise<Map<string, Uint8Array>> {
  const arquivos = new Map<string, Uint8Array>();
  await processarZipSeguroAsync(bytes, {
    ...opcoes,
    aoArquivo: (nome, conteudo) => {
      if (arquivos.has(nome)) throw new Error(`Arquivo repetido: ${nome}`);
      arquivos.set(nome, conteudo);
    },
  });
  return arquivos;
}

/** Só valida (contra bomba/corrupção) sem guardar as entradas. */
export function validarZipSeguro(bytes: Uint8Array, opcoes: Omit<OpcoesProcessarZip, 'aoArquivo'>): void {
  processarZipSeguro(bytes, { ...opcoes, aoArquivo: () => {} });
}

export async function validarZipSeguroAsync(
  bytes: Uint8Array,
  opcoes: Omit<OpcoesProcessarZip, 'aoArquivo'>,
): Promise<void> {
  await processarZipSeguroAsync(bytes, { ...opcoes, aoArquivo: () => {} });
}
