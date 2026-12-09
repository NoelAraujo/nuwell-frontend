// Pacote portável `.nuwell.zip`: empacota `deck.ndjson` + assets binários
// (`imagens/` e `modelos/`) referenciados no deck para backup e compartilhamento.
//
// As funções puras (`extrairAssetsDoNDJSON`, `reescreverUrlsAssetsNDJSON`,
// `criarPacoteNuwellBytes`, `lerPacoteNuwellBytes`) não dependem de DOM nem de
// `fetch`, facilitando testes diretos em Node.

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { abrir } from '../deck/ndjson.ts';
import {
  assetValido,
  nomeValido,
  ROTA,
  slugDoTitulo,
  tipoDoAsset,
  urlDoAsset,
  type PastaAsset,
} from '../deck/projetos.ts';
import { salvarAssetProjeto } from './api.ts';
import { externalizarImagens } from './imagensExternas.ts';

export const FORMATO_PACOTE_NUWELL = 'nuwell/pacote/1' as const;
export const VERSAO_PACOTE_NUWELL = 1 as const;

export interface AssetReferenciado {
  pasta: PastaAsset;
  arquivo: string;
  urlOriginal: string;
}

export interface AssetBinario {
  pasta: PastaAsset;
  arquivo: string;
  bytes: Uint8Array;
}

export interface ManifestoPacoteNuwell {
  formato: typeof FORMATO_PACOTE_NUWELL;
  versao: typeof VERSAO_PACOTE_NUWELL;
  exportadoEm: string;
  projeto: string;
  titulo: string;
  assets: Array<{
    pasta: PastaAsset;
    arquivo: string;
    caminho: string;
  }>;
  /** Imagens que eram `data:` no deck e saíram para `imagens/<arquivo>`; a leitura as devolve. */
  embutidas?: string[];
}

export type ResultadoLeituraPacote =
  | {
      ok: true;
      ndjson: string;
      titulo: string;
      projetoOrigem: string;
      assets: AssetBinario[];
      manifesto: ManifestoPacoteNuwell | null;
    }
  | {
      ok: false;
      erro: string;
    };

const REGEX_URL_ASSET = new RegExp(
  `${ROTA.replace(/\//g, '\\/')}\\/([a-z0-9][a-z0-9-]{0,59})\\/(imagens|modelos)\\/([^"'\\s\\\\)]+)`,
  'gi',
);

const REGEX_CAMINHO_ASSET_ZIP = /^(?:assets\/)?(imagens|modelos)\/([^/]+)$/;

function localizarRaizDeckNoZip(arquivos: Record<string, Uint8Array>): { prefixo: string; bytes: Uint8Array } | null {
  if (arquivos['deck.ndjson']) return { prefixo: '', bytes: arquivos['deck.ndjson'] };
  for (const [caminho, bytes] of Object.entries(arquivos)) {
    if (caminho.startsWith('__MACOSX/')) continue;
    if (caminho.endsWith('/deck.ndjson') && caminho.split('/').length === 2) {
      return { prefixo: caminho.slice(0, -'deck.ndjson'.length), bytes };
    }
  }
  return null;
}

function chaveAsset(pasta: PastaAsset, arquivo: string): string {
  return `${pasta}/${arquivo}`;
}

function decodificarComponenteSeguro(valor: string): string | null {
  try {
    return decodeURIComponent(valor);
  } catch {
    return null;
  }
}

function bytesParaBlob(bytes: Uint8Array, tipo: string): Blob {
  const copia = new Uint8Array(bytes.byteLength);
  copia.set(bytes);
  return new Blob([copia.buffer], { type: tipo });
}

function lerManifestoOpcional(bytes: Uint8Array | undefined): ManifestoPacoteNuwell | null {
  if (!bytes) return null;
  try {
    const parsed = JSON.parse(strFromU8(bytes)) as Partial<ManifestoPacoteNuwell>;
    if (parsed.formato === FORMATO_PACOTE_NUWELL && parsed.versao === VERSAO_PACOTE_NUWELL) {
      return parsed as ManifestoPacoteNuwell;
    }
  } catch {
    // Manifesto opcional: se corrompido, seguimos com os arquivos de assets/ e o deck válido.
  }
  return null;
}

function extrairAssetsDoZip(arquivos: Record<string, Uint8Array>, prefixo = ''): AssetBinario[] {
  const assets: AssetBinario[] = [];
  const vistos = new Set<string>();
  for (const [caminho, bytes] of Object.entries(arquivos)) {
    if (caminho.startsWith('__MACOSX/')) continue;
    if (prefixo && !caminho.startsWith(prefixo)) continue;
    const relativo = prefixo ? caminho.slice(prefixo.length) : caminho;
    const match = REGEX_CAMINHO_ASSET_ZIP.exec(relativo);
    if (!match) continue;
    const pasta = match[1] as PastaAsset;
    const arquivo = match[2]!;
    const chave = chaveAsset(pasta, arquivo);
    if (assetValido(pasta, arquivo) && !vistos.has(chave)) {
      vistos.add(chave);
      assets.push({ pasta, arquivo, bytes });
    }
  }
  return assets;
}

/**
 * Varre o NDJSON em busca de referências a assets do projeto
 * (`/api/projetos/<nome>/(imagens|modelos)/<arquivo>`), validando e deduplicando.
 */
export function extrairAssetsDoNDJSON(ndjson: string): AssetReferenciado[] {
  const encontrados = new Map<string, AssetReferenciado>();
  REGEX_URL_ASSET.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = REGEX_URL_ASSET.exec(ndjson)) !== null) {
    const pasta = match[2]!.toLowerCase() as PastaAsset;
    const arquivo = decodificarComponenteSeguro(match[3]!);
    if (!arquivo || !assetValido(pasta, arquivo)) continue;
    const chave = chaveAsset(pasta, arquivo);
    if (!encontrados.has(chave)) {
      encontrados.set(chave, { pasta, arquivo, urlOriginal: match[0] });
    }
  }
  return [...encontrados.values()];
}

/**
 * Reescreve URLs de assets presentes no pacote para apontarem para `projetoDestino`.
 */
export function reescreverUrlsAssetsNDJSON(
  ndjson: string,
  projetoDestino: string,
  assets: ReadonlyArray<Pick<AssetBinario, 'pasta' | 'arquivo'>>,
): string {
  if (!nomeValido(projetoDestino) || assets.length === 0) return ndjson;
  const conjunto = new Set(assets.map(a => chaveAsset(a.pasta, a.arquivo)));
  REGEX_URL_ASSET.lastIndex = 0;
  return ndjson.replace(REGEX_URL_ASSET, (trecho, _proj, pastaBruta: string, arquivoBruto: string) => {
    const pasta = pastaBruta.toLowerCase() as PastaAsset;
    const arquivo = decodificarComponenteSeguro(arquivoBruto);
    if (!arquivo || !conjunto.has(chaveAsset(pasta, arquivo))) return trecho;
    return urlDoAsset(projetoDestino, pasta, arquivo);
  });
}

/**
 * Monta os bytes de um arquivo `.nuwell.zip` contendo `manifest.json`, `deck.ndjson`
 * e todos os assets binários em `assets/<pasta>/<arquivo>`.
 */
export function criarPacoteNuwellBytes(params: {
  ndjson: string;
  titulo: string;
  projeto: string;
  assets?: ReadonlyArray<AssetBinario>;
  exportadoEm?: string;
  embutidas?: string[];
  /** Arquivos extras do pacote, como a cópia da edição em grupo (`colaboracao/…`). */
  extras?: Record<string, Uint8Array>;
}): Uint8Array {
  const assets = (params.assets ?? []).filter(a => assetValido(a.pasta, a.arquivo));
  const manifesto: ManifestoPacoteNuwell = {
    formato: FORMATO_PACOTE_NUWELL,
    versao: VERSAO_PACOTE_NUWELL,
    exportadoEm: params.exportadoEm ?? new Date().toISOString(),
    projeto: params.projeto || slugDoTitulo(params.titulo),
    titulo: params.titulo,
    assets: assets.map(a => ({
      pasta: a.pasta,
      arquivo: a.arquivo,
      caminho: `assets/${chaveAsset(a.pasta, a.arquivo)}`,
    })),
    ...(params.embutidas?.length ? { embutidas: params.embutidas } : {}),
  };

  const entradas: Record<string, Uint8Array> = {
    'manifest.json': strToU8(JSON.stringify(manifesto, null, 2)),
    'deck.ndjson': strToU8(params.ndjson),
    ...params.extras,
  };

  for (const asset of assets) {
    entradas[`assets/${chaveAsset(asset.pasta, asset.arquivo)}`] = asset.bytes;
  }

  return zipSync(entradas, { level: 6 });
}

/**
 * Desfaz a externalização da exportação. Sem isso, `imagens/<hash>` só resolveria no modo
 * navegador, e a imagem sumiria no modo com servidor ou sem projeto de destino.
 */
function reembutirImagens(ndjson: string, embutidas: readonly string[], assets: readonly AssetBinario[]): string {
  let texto = ndjson;
  for (const arquivo of embutidas) {
    const asset = assets.find((a) => a.pasta === 'imagens' && a.arquivo === arquivo);
    const tipo = asset && tipoDoAsset('imagens', arquivo);
    if (!asset || !tipo) continue;
    let binario = '';
    for (let i = 0; i < asset.bytes.length; i += 0x8000) {
      binario += String.fromCharCode(...asset.bytes.subarray(i, i + 0x8000));
    }
    const dataUrl = `data:${tipo.split(';')[0]};base64,${btoa(binario)}`;
    // O lookbehind poupa `/api/projetos/<nome>/imagens/<arquivo>`, que é outra referência.
    const referencia = new RegExp(`(?<![\\w/.-])imagens/${arquivo.replace(/\./g, '\\.')}`, 'g');
    texto = texto.replace(referencia, () => dataUrl);
  }
  return texto;
}

/**
 * Lê e valida um `.nuwell.zip` (puro, sem rede nem DOM).
 */
export function lerPacoteNuwellBytes(zipBytes: Uint8Array): ResultadoLeituraPacote {
  let arquivos: Record<string, Uint8Array>;
  try {
    arquivos = unzipSync(zipBytes);
  } catch {
    return { ok: false, erro: 'O arquivo não é um pacote ZIP válido.' };
  }

  const localizado = localizarRaizDeckNoZip(arquivos);
  if (!localizado) {
    return { ok: false, erro: 'O pacote .nuwell.zip não contém o arquivo deck.ndjson.' };
  }

  const manifesto = lerManifestoOpcional(arquivos[`${localizado.prefixo}manifest.json`]);
  const assets = extrairAssetsDoZip(arquivos, localizado.prefixo);
  const embutidas = Array.isArray(manifesto?.embutidas) ? manifesto.embutidas : [];
  const ndjson = reembutirImagens(strFromU8(localizado.bytes), embutidas, assets);
  const validado = abrir(ndjson);
  if (!validado.ok) {
    return { ok: false, erro: `O deck.ndjson dentro do pacote é inválido: ${validado.erro}` };
  }

  const titulo = manifesto?.titulo || validado.deck.titulo || 'Apresentação';
  const projetoOrigem = manifesto?.projeto || slugDoTitulo(titulo);

  return {
    ok: true,
    ndjson,
    titulo,
    projetoOrigem,
    assets,
    manifesto,
  };
}

/** Metadados da edição em grupo; só existem com a funcionalidade ligada. */
async function copiaDoGrupo(projeto: string): Promise<Record<string, Uint8Array>> {
  if (import.meta.env?.VITE_COLAB !== 'true') return {};
  const { arquivosDaCopia, lerCopia } = await import('../colaboracao/copia.ts');
  const copia = await lerCopia(projeto).catch(() => undefined);
  return copia ? arquivosDaCopia(copia) : {};
}

async function guardarCopiaDoGrupo(projeto: string, zip: Uint8Array): Promise<void> {
  if (import.meta.env?.VITE_COLAB !== 'true') return;
  const { copiaDosArquivos, gravarCopia } = await import('../colaboracao/copia.ts');
  const copia = copiaDosArquivos(unzipSync(zip));
  if (copia) await gravarCopia(projeto, copia).catch(() => {});
}

/**
 * Baixa todos os assets referenciados no NDJSON atual e gera o Blob do `.nuwell.zip`.
 */
export async function exportarPacoteNuwellBlob(params: {
  ndjson: string;
  titulo: string;
  projeto: string;
}): Promise<{ blob: Blob; assetsIncluidos: number; assetsFalharam: string[] }> {
  const referencias = extrairAssetsDoNDJSON(params.ndjson);
  const assets: AssetBinario[] = [];
  const assetsFalharam: string[] = [];

  await Promise.all(
    referencias.map(async ref => {
      const chave = chaveAsset(ref.pasta, ref.arquivo);
      try {
        const res = await fetch(ref.urlOriginal);
        if (!res.ok) {
          assetsFalharam.push(chave);
          return;
        }
        const buf = await res.arrayBuffer();
        assets.push({ pasta: ref.pasta, arquivo: ref.arquivo, bytes: new Uint8Array(buf) });
      } catch {
        assetsFalharam.push(chave);
      }
    }),
  );

  // Imagens inline (`data:image/...;base64,...`) saem do deck.ndjson e vão como arquivos
  // binários em `assets/imagens/<hash>.<ext>`, evitando decks de vários MB dentro do ZIP.
  const chavesIncluidas = new Set(assets.map((a) => chaveAsset(a.pasta, a.arquivo)));
  const externalizado = await externalizarImagens(params.ndjson, (arquivo) =>
    chavesIncluidas.has(chaveAsset('imagens', arquivo)),
  );
  for (const img of externalizado.novas) {
    assets.push({ pasta: 'imagens', arquivo: img.arquivo, bytes: img.bytes });
  }

  const bytes = criarPacoteNuwellBytes({
    ndjson: externalizado.texto,
    titulo: params.titulo,
    projeto: params.projeto,
    assets,
    embutidas: externalizado.novas.map((img) => img.arquivo),
    extras: await copiaDoGrupo(params.projeto),
  });

  return {
    blob: bytesParaBlob(bytes, 'application/zip'),
    assetsIncluidos: assets.length,
    assetsFalharam,
  };
}

async function enviarAssetsParaProjeto(
  projetoDestino: string,
  assets: ReadonlyArray<AssetBinario>,
): Promise<{ enviados: AssetBinario[]; falharam: string[] }> {
  const enviados: AssetBinario[] = [];
  const falharam: string[] = [];

  for (const asset of assets) {
    try {
      const mime = tipoDoAsset(asset.pasta, asset.arquivo) ?? 'application/octet-stream';
      const blob = bytesParaBlob(asset.bytes, mime);
      await salvarAssetProjeto(projetoDestino, asset.pasta, asset.arquivo, blob);
      enviados.push(asset);
    } catch {
      falharam.push(chaveAsset(asset.pasta, asset.arquivo));
    }
  }

  return { enviados, falharam };
}

/**
 * Lê um arquivo `.nuwell.zip`, envia os assets para `projetoDestino` (se disponível)
 * e devolve o NDJSON pronto para ser aberto no editor.
 */
export async function importarPacoteNuwellArquivo(
  file: File,
  projetoDestino: string | null,
): Promise<
  | { ok: true; ndjson: string; titulo: string; assetsEnviados: number; assetsFalharam: string[] }
  | { ok: false; erro: string }
> {
  let buf: ArrayBuffer;
  try {
    buf = await file.arrayBuffer();
  } catch {
    return { ok: false, erro: `Não foi possível ler o arquivo "${file.name}".` };
  }

  const lido = lerPacoteNuwellBytes(new Uint8Array(buf));
  if (!lido.ok) return lido;

  let ndjsonFinal = lido.ndjson;
  let assetsEnviados = 0;
  let assetsFalharam: string[] = [];

  if (projetoDestino && nomeValido(projetoDestino) && lido.assets.length > 0) {
    const { enviados, falharam } = await enviarAssetsParaProjeto(projetoDestino, lido.assets);
    assetsEnviados = enviados.length;
    assetsFalharam = falharam;
    if (enviados.length > 0) {
      ndjsonFinal = reescreverUrlsAssetsNDJSON(ndjsonFinal, projetoDestino, enviados);
    }
  }

  if (projetoDestino) await guardarCopiaDoGrupo(projetoDestino, new Uint8Array(buf));

  return {
    ok: true,
    ndjson: ndjsonFinal,
    titulo: lido.titulo,
    assetsEnviados,
    assetsFalharam,
  };
}
