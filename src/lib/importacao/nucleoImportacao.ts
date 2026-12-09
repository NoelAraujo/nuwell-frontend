/**
 * Núcleo puro da importação no navegador.
 *
 * Roda igual na thread principal (fallback) e no Web Worker: não importa
 * `node:*`, `vite/*` nem toca no IndexedDB. O `clienteNavegador` é quem grava
 * o resultado no `BancoNavegador`.
 *
 * A descompactação de ZIP passa por `zipSeguro.ts`, que conta o tamanho REAL
 * durante o inflate (orçamento total, por entrada, razão e número de entradas).
 * PPTX/ODP usam o mesmo caminho antes de entregar as entradas aos conversores.
 */

import { abrirDocumento, paraNDJSON, type Deck } from '../deck/ndjson.ts';
import { arquivoValido, tipoDaImagem } from '../deck/projetos.ts';
import { converterBeamer } from './beamer.ts';
import { converterJupyter } from './jupyter.ts';
import { converterMarkdown } from './markdown.ts';
import { converterOdp } from './odp.ts';
import { converterRevealHtml } from './revealHtml.ts';
import { converterPptx } from './pptx.ts';
import {
  converterCodigoAvulso,
  converterImagensAvulsas,
  converterOrg,
  linguagemDoArquivoCodigo,
} from './auxiliares.ts';
import type { ResultadoImportacao } from './comum.ts';
import { LIMITE_IMPORTACAO, type DiagnosticoImportacao } from './pacote.ts';
import {
  ErroZipSeguro,
  LIMITE_ENTRADAS_ZIP,
  extrairZipSeguroAsync,
  processarZipSeguro,
  processarZipSeguroAsync,
  type OrcamentoZip,
  type ProgressoDescompactacao,
} from './zipSeguro.ts';
import type { Slide } from '../types.ts';

export const LIMITE_ARQUIVOS_NAVEGADOR = 500;
export const LIMITE_ARQUIVOS_DESCOMPACTADOS = LIMITE_IMPORTACAO;

export interface EntradaImportacao {
  nome: string;
  bytes: Uint8Array;
}

export interface AssetNavegador {
  arquivo: string;
  bytes: Uint8Array;
  tipo: string;
}

export interface ImportacaoPreparada {
  deck: Deck;
  texto: string;
  diagnosticos: DiagnosticoImportacao[];
  principal: string;
  /** Todos os arquivos do pacote (texto e binário), inclusive os `__assets__/`. */
  arquivos: Map<string, Uint8Array>;
  /** Imagens referenciadas pelos slides, prontas para `banco.gravarImagem`. */
  assets: AssetNavegador[];
  ehMarkdown: boolean;
}

export type EstagioImportacaoNavegador = 'prepare' | 'commit' | 'adopt';

export type FaseProgressoImportacao = 'lendo' | 'descompactando' | 'validando' | 'convertendo' | 'assets';

export interface ProgressoImportacaoNavegador {
  estagio: EstagioImportacaoNavegador;
  fase: FaseProgressoImportacao;
  /** 0–100 quando há uma medida confiável; ausente nas etapas indivisíveis. */
  porcentagem?: number;
  detalhe?: string;
}

export interface OpcoesPrepararImportacao {
  principal?: string;
  referenciarAssets?: boolean;
  signal?: AbortSignal;
  ceder?: () => Promise<void>;
  onprogresso?: (progresso: ProgressoImportacaoNavegador) => void;
}

export interface OpcoesAbrirArquivos {
  signal?: AbortSignal;
  ceder?: () => Promise<void>;
  onprogresso?: (progresso: ProgressoImportacaoNavegador) => void;
}

function lancarSeAbortado(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Importação cancelada.', 'AbortError');
}

const cederPadrao = () => new Promise<void>((resolver) => setTimeout(resolver, 0));

function ehArquivo(valor: EntradaImportacao | File): valor is File {
  return typeof File !== 'undefined' && valor instanceof File;
}

function caminhoSeguro(nome: string): string {
  const normalizado = nome.replace(/\\/g, '/').replace(/^\.\//, '');
  if (
    !normalizado ||
    normalizado.startsWith('/') ||
    normalizado.split('/').some((segmento) => !segmento || segmento === '..' || segmento === '.') ||
    /^[A-Za-z]:/.test(normalizado)
  ) {
    throw new Error(`Caminho inválido no pacote: ${nome}`);
  }
  return normalizado;
}

function basename(caminho: string): string {
  return caminho.split('/').pop() ?? '';
}

function dirname(caminho: string): string {
  const indice = caminho.lastIndexOf('/');
  return indice < 0 ? '' : caminho.slice(0, indice);
}

function normalizarPosix(caminho: string): string {
  const partes: string[] = [];
  for (const segmento of caminho.split('/')) {
    if (!segmento || segmento === '.') continue;
    if (segmento === '..') {
      partes.pop();
      continue;
    }
    partes.push(segmento);
  }
  return partes.join('/');
}

function extensao(caminho: string): string {
  const base = basename(caminho);
  const ponto = base.lastIndexOf('.');
  return ponto <= 0 || ponto === base.length - 1 ? '' : base.slice(ponto + 1).toLowerCase();
}

const REGEX_TEXTO_DOCUMENTO = /\.(tex|bib|md|markdown|ipynb|html|htm|org|csv|tsv)$/i;
const REGEX_DECK_CANDIDATO = /\.(tex|md|markdown|pptx|odp|ipynb|reveal\.html|html|htm|org)$/i;

function ehArquivoTexto(nome: string): boolean {
  return REGEX_TEXTO_DOCUMENTO.test(nome) || linguagemDoArquivoCodigo(nome) !== null;
}

const decodificador = new TextDecoder('utf-8');

function textoDeBytes(bytes: Uint8Array): string {
  return decodificador.decode(bytes);
}

function hashFallback(bytes: Uint8Array): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    const valor = bytes[i]!;
    h1 ^= valor;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= valor + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/** Nome de asset estável pelo conteúdo (24 hex, como o SHA-256 truncado do servidor). */
async function nomeDoAsset(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return hashFallback(bytes);
  const copia = new Uint8Array(bytes.byteLength);
  copia.set(bytes);
  const digest = new Uint8Array(await subtle.digest('SHA-256', copia));
  return [...digest]
    .map((valor) => valor.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 24);
}

function bytesParaDataUrl(bytes: Uint8Array, mime: string): string {
  if (typeof btoa !== 'function') throw new Error('Este navegador não consegue embutir imagens.');
  let binario = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binario += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return `data:${mime};base64,${btoa(binario)}`;
}

interface ColetorPacote {
  arquivos: Map<string, Uint8Array>;
  orcamento: OrcamentoZip;
  put(nome: string, bytes: Uint8Array): void;
  adicionarSimples(entrada: EntradaImportacao): void;
}

function criarColetor(): ColetorPacote {
  const arquivos = new Map<string, Uint8Array>();
  const orcamento: OrcamentoZip = { bytesTotais: 0, entradas: 0 };

  function put(nome: string, bytes: Uint8Array): void {
    const limpo = caminhoSeguro(nome);
    if (limpo.startsWith('__assets__/')) throw new Error('Pasta __assets__ é reservada ao importador.');
    if (arquivos.has(limpo)) throw new Error(`Arquivo repetido: ${limpo}`);
    if (bytes.byteLength > LIMITE_IMPORTACAO) throw new Error(`Arquivo excede ${formatarLimite(LIMITE_IMPORTACAO)}.`);
    if (arquivos.size >= LIMITE_ARQUIVOS_NAVEGADOR) {
      throw new Error(
        `O pacote descompactado excede ${formatarLimite(LIMITE_ARQUIVOS_DESCOMPACTADOS)} ou ${LIMITE_ARQUIVOS_NAVEGADOR} arquivos.`,
      );
    }
    arquivos.set(limpo, bytes);
  }

  function adicionarSimples(entrada: EntradaImportacao): void {
    if (entrada.bytes.byteLength > LIMITE_IMPORTACAO)
      throw new Error(`Arquivo excede ${formatarLimite(LIMITE_IMPORTACAO)}.`);
    orcamento.entradas += 1;
    if (orcamento.entradas > LIMITE_ARQUIVOS_NAVEGADOR) {
      throw new Error(`Selecione até ${LIMITE_ARQUIVOS_NAVEGADOR} arquivos da apresentação.`);
    }
    orcamento.bytesTotais += entrada.bytes.byteLength;
    if (orcamento.bytesTotais > LIMITE_IMPORTACAO) {
      throw new ErroZipSeguro(
        'zip-bomba',
        `O pacote descompactado excede ${formatarLimite(LIMITE_IMPORTACAO)} (proteção contra ZIP bomb).`,
      );
    }
    put(entrada.nome, entrada.bytes);
  }

  return { arquivos, orcamento, put, adicionarSimples };
}

function formatarLimite(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

function validarEntradas(entradas: ReadonlyArray<EntradaImportacao>): void {
  if (!Array.isArray(entradas) || !entradas.length || entradas.length > LIMITE_ARQUIVOS_NAVEGADOR) {
    throw new Error(`Selecione até ${LIMITE_ARQUIVOS_NAVEGADOR} arquivos da apresentação.`);
  }
  for (const entrada of entradas) {
    if (!entrada || typeof entrada.nome !== 'string' || !(entrada.bytes instanceof Uint8Array)) {
      throw new Error('Arquivo de importação inválido.');
    }
    if (entrada.bytes.byteLength > LIMITE_IMPORTACAO)
      throw new Error(`Arquivo excede ${formatarLimite(LIMITE_IMPORTACAO)}.`);
  }
}

function progressoDescompactacao(
  progresso: ProgressoDescompactacao,
  indice: number,
  total: number,
): ProgressoImportacaoNavegador {
  const fracao = Math.min(1, progresso.bytesDescompactados / LIMITE_IMPORTACAO);
  const base = (indice / Math.max(1, total)) * 100;
  return {
    estagio: 'prepare',
    fase: 'descompactando',
    porcentagem: Math.min(99, base + (fracao * 100) / Math.max(1, total)),
    ...(progresso.entrada && { detalhe: progresso.entrada }),
  };
}

function extrairZipSincrono(
  entrada: EntradaImportacao,
  coletor: ColetorPacote,
  opcoes: OpcoesAbrirArquivos,
  indice: number,
  total: number,
): void {
  processarZipSeguro(entrada.bytes, {
    rotulo: entrada.nome,
    orcamento: coletor.orcamento,
    expandirAninhados: true,
    ...(opcoes.signal && { signal: opcoes.signal }),
    ...(opcoes.onprogresso && {
      onprogresso: (progresso) => opcoes.onprogresso!(progressoDescompactacao(progresso, indice, total)),
    }),
    aoArquivo: (nome, bytes) => coletor.put(nome, bytes),
  });
}

async function extrairZipAssincrono(
  entrada: EntradaImportacao,
  coletor: ColetorPacote,
  opcoes: OpcoesAbrirArquivos,
  indice: number,
  total: number,
): Promise<void> {
  await processarZipSeguroAsync(entrada.bytes, {
    rotulo: entrada.nome,
    orcamento: coletor.orcamento,
    expandirAninhados: true,
    ceder: opcoes.ceder ?? cederPadrao,
    ...(opcoes.signal && { signal: opcoes.signal }),
    ...(opcoes.onprogresso && {
      onprogresso: (progresso) => opcoes.onprogresso!(progressoDescompactacao(progresso, indice, total)),
    }),
    aoArquivo: (nome, bytes) => coletor.put(nome, bytes),
  });
}

/**
 * Lê as entradas (File ou bytes já lidos), expande ZIPs e aplica os limites do
 * pacote descompactado. Protege contra traversal e bombas reais (não só o
 * tamanho declarado no cabeçalho), inclusive ZIPs aninhados.
 */
export function abrirArquivosNavegador(entradas: ReadonlyArray<EntradaImportacao>): Map<string, Uint8Array> {
  validarEntradas(entradas);
  const coletor = criarColetor();
  entradas.forEach((entrada, indice) => {
    if (/\.zip$/i.test(entrada.nome)) {
      extrairZipSincrono(entrada, coletor, {}, indice, entradas.length);
    } else {
      coletor.adicionarSimples(entrada);
    }
  });
  return coletor.arquivos;
}

export async function abrirArquivosNavegadorAsync(
  entradas: ReadonlyArray<EntradaImportacao>,
  opcoes: OpcoesAbrirArquivos = {},
): Promise<Map<string, Uint8Array>> {
  validarEntradas(entradas);
  const coletor = criarColetor();
  const ceder = opcoes.ceder ?? cederPadrao;
  for (const [indice, entrada] of entradas.entries()) {
    lancarSeAbortado(opcoes.signal);
    if (/\.zip$/i.test(entrada.nome)) {
      await extrairZipAssincrono(entrada, coletor, opcoes, indice, entradas.length);
    } else {
      coletor.adicionarSimples(entrada);
    }
    await ceder();
  }
  return coletor.arquivos;
}

function selecionarArquivoPrincipal(
  nomes: string[],
  textos: Record<string, string>,
  arquivos: Map<string, Uint8Array>,
  principalPedido?: string,
): { principal: string; codeFiles: string[]; imageFiles: string[] } {
  const texFiles = nomes.filter((nome) => /\.tex$/i.test(nome));
  const mains = texFiles.filter(
    (nome) => textos[nome] !== undefined && /\\documentclass(?:\[[^\]]*\])?\s*\{beamer\}/.test(textos[nome]!),
  );
  const deckCandidates = nomes.filter((nome) => REGEX_DECK_CANDIDATO.test(nome));
  const codeFiles = nomes.filter((nome) => linguagemDoArquivoCodigo(nome) !== null);
  const imageFiles = nomes.filter((nome) => arquivoValido(basename(nome)));

  let principal = '';
  if (principalPedido) {
    principal = caminhoSeguro(principalPedido);
  } else if (mains.length === 1) {
    principal = mains[0]!;
  } else if (texFiles.length === 1) {
    principal = texFiles[0]!;
  } else if (deckCandidates.length === 1) {
    principal = deckCandidates[0]!;
  } else if (deckCandidates.length === 0 && codeFiles.length > 0) {
    principal = codeFiles[0]!;
  } else if (deckCandidates.length === 0 && codeFiles.length === 0 && imageFiles.length > 0) {
    principal = imageFiles[0]!;
  }

  if (!principal || !arquivos.has(principal)) {
    const disponiveis = deckCandidates.join(', ') || 'nenhum';
    throw new Error(`Escolha o arquivo principal. Arquivos disponíveis: ${disponiveis}.`);
  }
  return { principal, codeFiles, imageFiles };
}

interface OpcoesConversao {
  principal: string;
  arquivos: Map<string, Uint8Array>;
  textos: Record<string, string>;
  codeFiles: string[];
  imageFiles: string[];
  principalExplicito: boolean;
  signal?: AbortSignal;
  ceder?: () => Promise<void>;
  onprogresso?: (progresso: ProgressoImportacaoNavegador) => void;
}

function progresso(opcoes: OpcoesConversao, fase: FaseProgressoImportacao, detalhe?: string): void {
  opcoes.onprogresso?.({ estagio: 'prepare', fase, ...(detalhe && { detalhe }) });
}

async function converterPorFormato(opcoes: OpcoesConversao): Promise<ResultadoImportacao> {
  const { principal, arquivos, textos, codeFiles, imageFiles, principalExplicito } = opcoes;

  if (/\.tex$/i.test(principal)) {
    progresso(opcoes, 'convertendo', principal);
    return converterBeamer(textos[principal]!, { filename: principal, files: textos });
  }
  if (/\.(md|markdown)$/i.test(principal)) {
    progresso(opcoes, 'convertendo', principal);
    return converterMarkdown(textos[principal]!, { filename: principal, files: textos });
  }
  if (/\.pptx$/i.test(principal)) {
    const bytes = arquivos.get(principal)!;
    progresso(opcoes, 'validando', principal);
    const internos = await extrairZipSeguroAsync(bytes, {
      rotulo: principal,
      expandirAninhados: false,
      ceder: opcoes.ceder ?? cederPadrao,
      ...(opcoes.signal && { signal: opcoes.signal }),
      ...(opcoes.onprogresso && {
        onprogresso: (p) =>
          opcoes.onprogresso!({
            estagio: 'prepare',
            fase: 'validando',
            porcentagem: Math.min(99, (p.bytesDescompactados / LIMITE_IMPORTACAO) * 100),
            detalhe: principal,
          }),
      }),
    });
    progresso(opcoes, 'convertendo', principal);
    return converterPptx(bytes, { filename: principal, arquivos: Object.fromEntries(internos) });
  }
  if (/\.odp$/i.test(principal)) {
    const bytes = arquivos.get(principal)!;
    progresso(opcoes, 'validando', principal);
    const internos = await extrairZipSeguroAsync(bytes, {
      rotulo: principal,
      expandirAninhados: false,
      ceder: opcoes.ceder ?? cederPadrao,
      ...(opcoes.signal && { signal: opcoes.signal }),
      ...(opcoes.onprogresso && {
        onprogresso: (p) =>
          opcoes.onprogresso!({
            estagio: 'prepare',
            fase: 'validando',
            porcentagem: Math.min(99, (p.bytesDescompactados / LIMITE_IMPORTACAO) * 100),
            detalhe: principal,
          }),
      }),
    });
    progresso(opcoes, 'convertendo', principal);
    return converterOdp(bytes, { filename: principal, arquivos: Object.fromEntries(internos) });
  }
  if (/\.ipynb$/i.test(principal)) {
    progresso(opcoes, 'convertendo', principal);
    return converterJupyter(textos[principal]!, { filename: principal });
  }
  if (/\.(reveal\.html|html|htm)$/i.test(principal)) {
    progresso(opcoes, 'convertendo', principal);
    return converterRevealHtml(textos[principal]!, { filename: principal });
  }
  if (/\.org$/i.test(principal)) {
    progresso(opcoes, 'convertendo', principal);
    return converterOrg(textos[principal]!, { filename: principal });
  }
  if (linguagemDoArquivoCodigo(principal) !== null) {
    progresso(opcoes, 'convertendo', principal);
    const selecionados = principalExplicito ? [principal] : codeFiles;
    return converterCodigoAvulso(selecionados.map((nome) => ({ nome, conteudo: textos[nome] ?? '' })));
  }
  if (arquivoValido(basename(principal))) {
    progresso(opcoes, 'convertendo', principal);
    const selecionadas = principalExplicito ? [principal] : imageFiles;
    return converterImagensAvulsas(selecionadas.map((nome) => ({ nome })));
  }
  throw new Error(`Formato não suportado para importação: ${principal}.`);
}

function extrairCaminhosGraficos(textos: Record<string, string>): string[] {
  return Object.values(textos).flatMap((fonte) =>
    [...fonte.matchAll(/\\graphicspath\s*\{((?:\s*\{[^{}]*\})+)\s*\}/g)].flatMap((match) =>
      [...match[1]!.matchAll(/\{([^{}]*)\}/g)].map((caminho) => caminho[1]!),
    ),
  );
}

/**
 * Materializa as imagens referenciadas pelos blocos `figura`: escolhe o arquivo no
 * pacote, grava a referência `data:` (fica no navegador, vale após recarregar) e
 * devolve os binários para o IndexedDB. Mesmas mensagens do fluxo do servidor.
 */
async function resolverImagensDosSlides(params: {
  slides: Slide[];
  arquivos: Map<string, Uint8Array>;
  principal: string;
  graphicPaths: string[];
  diagnosticos: DiagnosticoImportacao[];
  referenciarAssets?: boolean;
  signal?: AbortSignal;
  ceder?: () => Promise<void>;
  onprogresso?: (progresso: ProgressoImportacaoNavegador) => void;
}): Promise<Map<string, AssetNavegador>> {
  const { slides, arquivos, principal, graphicPaths, diagnosticos } = params;
  const dirPrincipal = dirname(principal);
  const assets = new Map<string, AssetNavegador>();
  const referenciasPorBytes = new Map<Uint8Array, { extensao: string; referencia: string }>();
  const ceder = params.ceder ?? cederPadrao;
  let indice = 0;

  const resolverReferencia = async (referencia: string): Promise<string | null> => {
    if (!referencia || /^(?:https?|data|blob):/i.test(referencia)) return referencia;

    const limpa = referencia.replace(/^\.\//, '');
    const caminhosCandidatos = [
      limpa,
      normalizarPosix(`${dirPrincipal}/${limpa}`),
      ...graphicPaths.map((caminho) => normalizarPosix(`${dirPrincipal}/${caminho}/${limpa}`)),
    ];
    const candidatos = [...arquivos.keys()].filter(
      (nome) =>
        caminhosCandidatos.includes(nome) ||
        (!/\.[a-z0-9]+$/i.test(limpa) && caminhosCandidatos.includes(nome.replace(/\.[^.]+$/, ''))),
    );

    if (candidatos.length !== 1) {
      diagnosticos.push({ nivel: 'aviso', mensagem: `Imagem ausente ou ambígua: ${referencia}`, arquivo: principal });
      return null;
    }

    const caminho = candidatos[0]!;
    const bytes = arquivos.get(caminho)!;
    const ext = extensao(caminho);
    const existente = referenciasPorBytes.get(bytes);
    if (existente?.extensao === ext) return existente.referencia;

    const arquivo = `${await nomeDoAsset(bytes)}.${ext}`;
    if (!arquivoValido(arquivo)) {
      diagnosticos.push({
        nivel: 'aviso',
        mensagem: `Formato de imagem não suportado: ${referencia}. Preserve a origem para converter.`,
        arquivo: principal,
      });
      return null;
    }

    const tipo = tipoDaImagem(arquivo)!;
    assets.set(arquivo, { arquivo, bytes, tipo });
    const referenciaFinal = params.referenciarAssets ? `imagens/${arquivo}` : bytesParaDataUrl(bytes, tipo);
    referenciasPorBytes.set(bytes, { extensao: ext, referencia: referenciaFinal });
    return referenciaFinal;
  };

  for (const slide of slides) {
    lancarSeAbortado(params.signal);
    if (slide.fundo?.tipo === 'imagem' && slide.fundo.imagem) {
      const resolvida = await resolverReferencia(slide.fundo.imagem);
      if (resolvida) slide.fundo.imagem = resolvida;
      else delete slide.fundo;
    }
    for (const block of slide.blocks) {
      if (block.type !== 'figura' || block.data.tikz !== undefined) continue;
      const resolvida = await resolverReferencia(block.data.imagem);
      block.data.imagem = resolvida ?? '';
    }
    indice += 1;
    params.onprogresso?.({
      estagio: 'prepare',
      fase: 'assets',
      porcentagem: Math.min(99, (indice / Math.max(1, slides.length)) * 100),
      detalhe: principal,
    });
    await ceder();
  }
  return assets;
}

/** Lê os `File` escolhidos e prepara deck, texto, avisos e assets sem gravar nada. */
export async function prepararImportacaoNavegadorCore(
  entradas: ReadonlyArray<EntradaImportacao | File>,
  opcoes: OpcoesPrepararImportacao = {},
): Promise<ImportacaoPreparada> {
  const ceder = opcoes.ceder ?? cederPadrao;
  const normalizadas: EntradaImportacao[] = [];
  let indiceArquivo = 0;
  for (const entrada of entradas) {
    lancarSeAbortado(opcoes.signal);
    if (ehArquivo(entrada)) {
      if (entrada.size > LIMITE_IMPORTACAO) {
        throw new Error(`Arquivo excede ${formatarLimite(LIMITE_IMPORTACAO)}.`);
      }
      opcoes.onprogresso?.({
        estagio: 'prepare',
        fase: 'lendo',
        porcentagem: Math.min(99, (indiceArquivo / Math.max(1, entradas.length)) * 100),
        detalhe: entrada.name,
      });
      let buffer: ArrayBuffer;
      try {
        buffer = await entrada.arrayBuffer();
      } catch {
        throw new Error(`Não foi possível ler o arquivo "${entrada.name}".`);
      }
      normalizadas.push({ nome: entrada.webkitRelativePath || entrada.name, bytes: new Uint8Array(buffer) });
    } else {
      normalizadas.push(entrada);
    }
    indiceArquivo += 1;
    await ceder();
  }
  lancarSeAbortado(opcoes.signal);

  const arquivos = await abrirArquivosNavegadorAsync(normalizadas, {
    ...(opcoes.signal && { signal: opcoes.signal }),
    ceder,
    ...(opcoes.onprogresso && { onprogresso: opcoes.onprogresso }),
  });
  await ceder();
  const textos: Record<string, string> = Object.fromEntries(
    [...arquivos].filter(([nome]) => ehArquivoTexto(nome)).map(([nome, bytes]) => [nome, textoDeBytes(bytes)]),
  );

  const { principal, codeFiles, imageFiles } = selecionarArquivoPrincipal(
    [...arquivos.keys()],
    textos,
    arquivos,
    opcoes.principal,
  );

  const resultado = await converterPorFormato({
    principal,
    arquivos,
    textos,
    codeFiles,
    imageFiles,
    principalExplicito: Boolean(opcoes.principal),
    ...(opcoes.signal && { signal: opcoes.signal }),
    ceder,
    ...(opcoes.onprogresso && { onprogresso: opcoes.onprogresso }),
  });
  await ceder();
  lancarSeAbortado(opcoes.signal);

  const arquivosParaResolver = opcoes.referenciarAssets ? new Map(arquivos) : arquivos;
  if (resultado.assetsExtraidos) {
    for (const [caminho, bytes] of Object.entries(resultado.assetsExtraidos)) {
      if (!arquivosParaResolver.has(caminho)) arquivosParaResolver.set(caminho, bytes);
    }
  }
  if (!resultado.deck.slides.length) throw new Error('A apresentação não contém slides importáveis.');
  const fatais = resultado.diagnosticos.filter((diagnostico) => diagnostico.nivel === 'erro');
  if (fatais.length) throw new Error(fatais.map((diagnostico) => diagnostico.mensagem).join('\n'));

  const assets = await resolverImagensDosSlides({
    slides: resultado.deck.slides,
    arquivos: arquivosParaResolver,
    principal,
    graphicPaths: extrairCaminhosGraficos(textos),
    diagnosticos: resultado.diagnosticos,
    ...(opcoes.referenciarAssets && { referenciarAssets: true }),
    ...(opcoes.signal && { signal: opcoes.signal }),
    ceder,
    ...(opcoes.onprogresso && { onprogresso: opcoes.onprogresso }),
  });
  await ceder();
  lancarSeAbortado(opcoes.signal);

  opcoes.onprogresso?.({ estagio: 'prepare', fase: 'validando', detalhe: principal });
  const validado = abrirDocumento(resultado.deck);
  if (!validado.ok) throw new Error(`Conversão inválida: ${validado.erro}`);
  const texto = paraNDJSON(resultado.deck);

  return {
    deck: resultado.deck,
    texto,
    diagnosticos: resultado.diagnosticos,
    principal,
    arquivos,
    assets: [...assets.values()],
    ehMarkdown: !/\.tex$/i.test(principal),
  };
}

export { LIMITE_ENTRADAS_ZIP };
