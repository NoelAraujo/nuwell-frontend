// IMAGENS FORA DO TEXTO DO DECK (modo navegador).
//
// Imagem local entra no deck como `data:image/...;base64,...`. Gravar isso dentro do texto do
// projeto fazia o deck pesar dezenas de MB (30 fotos = 31 MB): cada autosave regravava tudo no
// IndexedDB, e o arquivo sincronizado com o disco ficava ilegível para o `nuwell.py` e para
// agentes. Aqui o texto GUARDADO troca cada `data:` por `imagens/<sha256>.<ext>` e o binário vai
// como asset do projeto; ao ler, a referência vira uma URL de imagem. No editor,
// projetos grandes usam URLs temporárias dos blobs para evitar reconstruir o Base64.
import { assetValido } from '../deck/projetos.ts';

const PREFIXO_DATA_IMAGEM = 'data:image/';
const TIPOS_DATA_IMAGEM = ['png', 'jpeg', 'webp', 'gif', 'avif', 'svg+xml'] as const;
const MIN_BASE64_EXTERNALIZAR = 400;
const REFERENCIA = /imagens\/[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|webp|gif|avif|svg)/gi;
const BLOCO_COM_REFERENCIA_PROPRIA = /"T":"(?:vazado|dispositivo|timeline|objeto3d|artigo)"/;
const URL_BLOB = /blob:[^"\s<>()]+/g;

function ehCharBase64(codigo: number): boolean {
  return (
    (codigo >= 65 && codigo <= 90) || // A-Z
    (codigo >= 97 && codigo <= 122) || // a-z
    (codigo >= 48 && codigo <= 57) || // 0-9
    codigo === 43 || // +
    codigo === 47 || // /
    codigo === 61 // =
  );
}

interface MatchDataImagem {
  inicio: number;
  fim: number;
  tipoMime: string;
  url: string;
}

/**
 * Localiza data URIs de imagem em base64 sem regex com quantificador longo:
 * no V8, `[A-Za-z0-9+/=]{400,}` em imagens de vários MB estoura a pilha do Irregexp
 * (`RangeError: Maximum call stack size exceeded`). Esta varredura é O(N) e O(1) de pilha.
 */
function encontrarDataUrlsImagem(texto: string): MatchDataImagem[] {
  const encontrados: MatchDataImagem[] = [];
  let pos = 0;
  while (pos < texto.length) {
    const inicio = texto.indexOf(PREFIXO_DATA_IMAGEM, pos);
    if (inicio === -1) break;
    const aposPrefixo = inicio + PREFIXO_DATA_IMAGEM.length;
    let tipoMime: string | null = null;
    let inicioBase64 = -1;
    for (const tipo of TIPOS_DATA_IMAGEM) {
      const marcador = `${tipo};base64,`;
      if (texto.startsWith(marcador, aposPrefixo)) {
        tipoMime = tipo;
        inicioBase64 = aposPrefixo + marcador.length;
        break;
      }
    }
    if (!tipoMime || inicioBase64 < 0) {
      pos = aposPrefixo;
      continue;
    }
    let fim = inicioBase64;
    while (fim < texto.length && ehCharBase64(texto.charCodeAt(fim))) fim += 1;
    if (fim - inicioBase64 >= MIN_BASE64_EXTERNALIZAR) {
      encontrados.push({ inicio, fim, tipoMime, url: texto.slice(inicio, fim) });
    }
    pos = fim;
  }
  return encontrados;
}
const EXTENSAO: Readonly<Record<string, string>> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
  gif: 'gif',
  avif: 'avif',
  'svg+xml': 'svg',
};
const TIPO_POR_EXTENSAO: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  svg: 'image/svg+xml',
};
const LIMITE_CACHE_BYTES = 96 * 1024 * 1024;

export interface ImagemExterna {
  arquivo: string;
  tipo: string;
  bytes: Uint8Array;
}

/** Cache `data:` -> nome do arquivo (evita decodificar e hashear MBs a cada autosave). */
const nomePorDataUrl = new Map<string, { arquivo: string; tipo: string }>();
/** Cache `projeto/arquivo` -> `data:` (evita reler o blob a cada leitura do deck). */
const dataUrlPorChave = new Map<string, string>();
const urlLocalPorChave = new Map<string, string>();
const imagemPorUrlLocal = new Map<string, { projeto: string; arquivo: string; blob: Blob }>();
let bytesNoCache = 0;

function bytesDeBase64(base64: string): Uint8Array {
  const binario = atob(base64);
  const saida = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) saida[i] = binario.charCodeAt(i);
  return saida;
}

async function sha256Curto(bytes: Uint8Array): Promise<string> {
  const copia = new Uint8Array(bytes);
  const resumo = new Uint8Array(await crypto.subtle.digest('SHA-256', copia));
  let hex = '';
  for (let i = 0; i < 8; i += 1) hex += resumo[i]!.toString(16).padStart(2, '0');
  return hex;
}

function lembrarDataUrl(chave: string, dataUrl: string) {
  if (dataUrlPorChave.has(chave)) return;
  dataUrlPorChave.set(chave, dataUrl);
  bytesNoCache += dataUrl.length;
  for (const antiga of dataUrlPorChave.keys()) {
    if (bytesNoCache <= LIMITE_CACHE_BYTES || antiga === chave) break;
    bytesNoCache -= dataUrlPorChave.get(antiga)!.length;
    dataUrlPorChave.delete(antiga);
  }
}

/** Esquece o cache de um projeto (excluído ou com os assets removidos). */
export function esquecerImagensDoProjeto(projeto: string): void {
  const prefixo = `${projeto}/`;
  for (const chave of [...dataUrlPorChave.keys()]) {
    if (!chave.startsWith(prefixo)) continue;
    bytesNoCache -= dataUrlPorChave.get(chave)!.length;
    dataUrlPorChave.delete(chave);
  }
  for (const [chave, url] of urlLocalPorChave) {
    if (!chave.startsWith(prefixo)) continue;
    URL.revokeObjectURL(url);
    urlLocalPorChave.delete(chave);
    imagemPorUrlLocal.delete(url);
  }
}

/**
 * Troca cada `data:` de imagem por `imagens/<hash>.<ext>`. `jaGravada` diz quais arquivos o
 * projeto já tem; só as que faltam voltam em `novas` (com os bytes) para serem gravadas.
 */
export async function externalizarImagens(
  texto: string,
  jaGravada: (arquivo: string) => boolean,
): Promise<{ texto: string; novas: ImagemExterna[] }> {
  const ocorrencias = encontrarDataUrlsImagem(texto);
  if (!ocorrencias.length) return { texto, novas: [] };
  const trocas = new Map<string, string>();
  const novas = new Map<string, ImagemExterna>();
  for (const { url: dataUrl, tipoMime } of ocorrencias) {
    if (trocas.has(dataUrl)) continue;
    let nome = nomePorDataUrl.get(dataUrl);
    let bytes: Uint8Array | undefined;
    if (!nome) {
      const virgula = dataUrl.indexOf(',');
      bytes = bytesDeBase64(dataUrl.slice(virgula + 1));
      const arquivo = `${await sha256Curto(bytes)}.${EXTENSAO[tipoMime] ?? 'png'}`;
      nome = { arquivo, tipo: TIPO_POR_EXTENSAO[arquivo.split('.').pop()!] ?? 'image/png' };
      nomePorDataUrl.set(dataUrl, nome);
      if (nomePorDataUrl.size > 64) nomePorDataUrl.delete(nomePorDataUrl.keys().next().value!);
    }
    trocas.set(dataUrl, `imagens/${nome.arquivo}`);
    if (!jaGravada(nome.arquivo) && !novas.has(nome.arquivo)) {
      bytes ??= bytesDeBase64(dataUrl.slice(dataUrl.indexOf(',') + 1));
      novas.set(nome.arquivo, { arquivo: nome.arquivo, tipo: nome.tipo, bytes });
    }
  }
  const partes: string[] = [];
  let cursor = 0;
  for (const match of ocorrencias) {
    partes.push(texto.slice(cursor, match.inicio), trocas.get(match.url) ?? match.url);
    cursor = match.fim;
  }
  partes.push(texto.slice(cursor));
  return { texto: partes.join(''), novas: [...novas.values()] };
}

async function blobParaDataUrl(blob: Blob, tipo: string): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const leitor = new FileReader();
      leitor.onload = () => resolve(String(leitor.result));
      leitor.onerror = () => reject(leitor.error ?? new Error('Não foi possível ler a imagem do projeto.'));
      leitor.readAsDataURL(blob.type === tipo ? blob : blob.slice(0, blob.size, tipo));
    });
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${tipo};base64,${btoa(binario)}`;
}

/** Devolve o `data:` a cada `imagens/<hash>.<ext>` cujo asset existe no projeto; as outras ficam. */
export async function internalizarImagens(
  projeto: string,
  texto: string,
  lerAsset: (arquivo: string) => Promise<Blob | null>,
  usarUrlLocal = false,
): Promise<string> {
  // Estes blocos guardam `imagens/<arquivo>` e a resolvem pela rota do projeto: o validador deles
  // recusa `data:`/`blob:`, então a linha deles passa intacta.
  if (BLOCO_COM_REFERENCIA_PROPRIA.test(texto)) {
    const linhas = await Promise.all(
      texto
        .split('\n')
        .map((linha) =>
          BLOCO_COM_REFERENCIA_PROPRIA.test(linha) ? linha : internalizarImagens(projeto, linha, lerAsset, usarUrlLocal),
        ),
    );
    return linhas.join('\n');
  }
  const referencias = new Set(texto.match(REFERENCIA) ?? []);
  if (!referencias.size) return texto;
  const trocas = new Map<string, string>();
  for (const referencia of referencias) {
    const arquivo = referencia.slice('imagens/'.length);
    if (!assetValido('imagens', arquivo)) continue;
    const chave = `${projeto}/${arquivo}`;
    if (usarUrlLocal) {
      let url = urlLocalPorChave.get(chave);
      if (!url) {
        const blob = await lerAsset(arquivo);
        if (!blob) continue;
        url = URL.createObjectURL(blob);
        urlLocalPorChave.set(chave, url);
        imagemPorUrlLocal.set(url, { projeto, arquivo, blob });
      }
      trocas.set(referencia, url);
      continue;
    }
    let dataUrl = dataUrlPorChave.get(chave);
    if (!dataUrl) {
      const blob = await lerAsset(arquivo);
      if (!blob) continue;
      dataUrl = await blobParaDataUrl(blob, TIPO_POR_EXTENSAO[arquivo.split('.').pop()!] ?? blob.type);
      lembrarDataUrl(chave, dataUrl);
    }
    trocas.set(referencia, dataUrl);
  }
  return trocas.size ? texto.replace(REFERENCIA, (referencia) => trocas.get(referencia) ?? referencia) : texto;
}

/** Converte só URLs temporárias criadas aqui em referências que sobrevivem ao reload. */
export async function persistirUrlsLocais(
  texto: string,
  gravar: (arquivo: string, blob: Blob, origem: string) => Promise<void>,
): Promise<string> {
  if (imagemPorUrlLocal.size === 0) return texto;
  for (const url of new Set(texto.match(URL_BLOB) ?? [])) {
    const imagem = imagemPorUrlLocal.get(url);
    if (imagem) await gravar(imagem.arquivo, imagem.blob, imagem.projeto);
  }
  return texto.replace(URL_BLOB, (url) => {
    const imagem = imagemPorUrlLocal.get(url);
    return imagem ? `imagens/${imagem.arquivo}` : url;
  });
}

/** Reembute as imagens para as exportações que precisam funcionar fora da aba. */
export async function embutirUrlsLocais(texto: string): Promise<string> {
  if (imagemPorUrlLocal.size === 0) return texto;
  const trocas = new Map<string, string>();
  for (const url of new Set(texto.match(URL_BLOB) ?? [])) {
    const imagem = imagemPorUrlLocal.get(url);
    if (imagem) trocas.set(url, await blobParaDataUrl(imagem.blob, imagem.blob.type));
  }
  return trocas.size ? texto.replace(URL_BLOB, (url) => trocas.get(url) ?? url) : texto;
}
