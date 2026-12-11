// ONDE O DECK MORA E COMO SE CHAMA — docs/PLANO-NDJSON-IA.md §4 (F1).
//
// Puro: sem `fs`, sem Svelte e sem DOM. O SERVIDOR (o plugin do Vite, que tem o Node)
// e o NAVEGADOR (que só monta a URL da API) usam ESTE módulo, então os dois nunca
// divergem sobre o nome da pasta, o nome do arquivo e as regras de nome.
//
// ⚠️ O nome do projeto vira CAMINHO no disco. Por isso a validação daqui é a
// barreira que impede sair de `projetos/`: o formato aceito não tem `.`, `/` nem `\`,
// então `..` é impossível por construção — não é uma lista de casos proibidos.

export const PASTA = 'projetos';
export const ARQUIVO = 'deck.ndjson';
export const PASTA_DE_IMAGENS = 'imagens';
/** Teto do download externo e do comparador; uploads locais usam fluxo sem teto de bytes. */
export const LIMITE_IMAGEM_PROJETO = 20 * 1024 * 1024;
/** O prefixo das rotas da API (o plugin registra, o cliente chama). */
export const ROTA = '/api/projetos';

/** As extensões que a rota de imagem serve. Fora daqui, 404: a rota não serve qualquer arquivo. */
export const TIPOS_DE_IMAGEM: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  avif: 'image/avif',
};

/** `[a-z0-9-]`, começando por letra ou número. Sem ponto, sem barra: nada escapa da pasta. */
const NOME = /^[a-z0-9][a-z0-9-]{0,59}$/;
/** Arquivo de imagem: sem barra, sem começar por ponto. */
const ARQUIVO_DE_IMAGEM = /^[a-z0-9][a-z0-9._-]*$/i;

/**
 * O nome da pasta a partir do título do deck:
 * `"Cidade de 15 minutos"` → `"cidade-de-15-minutos"`. Título sem nada aproveitável
 * (só emoji, por exemplo) vira `"apresentacao"`, que é um nome válido.
 */
export function slugDoTitulo(titulo: string): string {
  const limpo = titulo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // tira os acentos (combining marks)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');
  return limpo || 'apresentacao';
}

/** Um nome de projeto que não escapa de `projetos/`. */
export function nomeValido(nome: string): boolean {
  return NOME.test(nome);
}

/** Um arquivo de imagem dentro de `projetos/<nome>/imagens/`. */
export function arquivoValido(arquivo: string): boolean {
  return ARQUIVO_DE_IMAGEM.test(arquivo) && tipoDaImagem(arquivo) !== null;
}

/** O `content-type` pela extensão; `null` quando não é uma imagem que a rota serve. */
export function tipoDaImagem(arquivo: string): string | null {
  const extensao = arquivo.includes('.') ? arquivo.split('.').pop()!.toLowerCase() : '';
  return TIPOS_DE_IMAGEM[extensao] ?? null;
}

/** Nome-base (sem extensão) aceito para uma imagem baixada de um endereço. */
export const baseDeImagemValida = (base: string) => /^[a-z0-9][a-z0-9_-]{0,79}$/i.test(base);

/**
 * A extensão de uma imagem pelos PRIMEIROS BYTES, não pelo que o servidor de
 * origem diz: é o que decide o nome do arquivo de uma imagem baixada por URL.
 * `null` quando não é nenhum dos formatos que a rota de imagem serve.
 */
export function extensaoPelosBytes(bytes: Uint8Array): string | null {
  const ascii = (inicio: number, fim: number) => String.fromCharCode(...bytes.subarray(inicio, fim));
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(1, 4) === 'PNG') return 'png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes.length >= 6 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) return 'gif';
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (bytes.length >= 12 && ascii(4, 8) === 'ftyp' && /^avi[fs]$/.test(ascii(8, 12))) return 'avif';
  const inicio = new TextDecoder('utf-8')
    .decode(bytes.subarray(0, 2048))
    .replace(/^\uFEFF/, '')
    .trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(inicio)) return 'svg';
  return null;
}

/** O caminho do deck, RELATIVO à raiz do projeto (quem tem o `fs` resolve contra ela). */
export const caminhoDoDeck = (nome: string) => `${PASTA}/${nome}/${ARQUIVO}`;
/** O caminho de uma imagem do projeto, relativo à raiz. */
export const caminhoDaImagem = (nome: string, arquivo: string) => `${PASTA}/${nome}/${PASTA_DE_IMAGENS}/${arquivo}`;

// --- URLs da API (o cliente usa; o plugin registra as mesmas) ----------------

export const urlDosProjetos = () => ROTA;
export const urlDoProjeto = (nome: string) => `${ROTA}/${encodeURIComponent(nome)}`;
export const urlDasImagens = (nome: string) => `${urlDoProjeto(nome)}/${PASTA_DE_IMAGENS}`;
/** Rota que baixa uma imagem de um endereço externo para dentro do projeto. */
export const urlDeImagemPorEndereco = (nome: string) => `${ROTA}/${encodeURIComponent(nome)}/imagens-url`;
export const urlDaImagem = (nome: string, arquivo: string) => `${urlDasImagens(nome)}/${encodeURIComponent(arquivo)}`;

// --- O que a API devolve -----------------------------------------------------

/** Um projeto na lista (sem carregar o deck inteiro). */
export interface ResumoDeProjeto {
  nome: string;
  /** O `t` do cabeçalho; vazio quando o arquivo não tem cabeçalho legível. */
  titulo: string;
  /** sha256 do texto: é o que o `PUT` confere para recusar com 409. */
  revisao: string;
  modificadoEm: string;
}

/** O deck lido do disco. */
export interface ProjetoNoDisco {
  nome: string;
  revisao: string;
  texto: string;
}

/** O que o navegador manda no `PUT`. */
export interface PedidoDeSalvamento {
  texto: string;
  /** A revisão que o cliente leu; `null` = "estou criando um arquivo que não existe". */
  revisao: string | null;
}

/** Metadados de upload local: sem teto próprio de bytes/dimensões, como os demais
 * uploads locais. Recusa vazios e dimensões inválidas; assinatura e decode devem
 * ser conferidos pelo chamador antes de usar o arquivo. Puro, sem DOM. */
export function validarMetadadosImagemProjeto(tamanho: number, largura?: number, altura?: number): string | null {
  if (!Number.isSafeInteger(tamanho) || tamanho <= 0) return 'A imagem está vazia ou tem tamanho inválido.';
  if (largura !== undefined || altura !== undefined) {
    if (!Number.isSafeInteger(largura) || !Number.isSafeInteger(altura) || largura! <= 0 || altura! <= 0) {
      return 'A imagem não tem dimensões válidas.';
    }
  }
  return null;
}

/** Assets de projeto compartilham transporte; modelos nunca usam o teto de imagens remotas. */
export const LIMITE_VIDEO_PROJETO = 600_000_000;
export type PastaAsset = 'imagens' | 'modelos' | 'videos';
export const modeloValido = (arquivo: string) => /^[a-z0-9][a-z0-9._-]*\.glb$/i.test(arquivo);
export const assetValido = (pasta: string, arquivo: string) =>
  pasta === 'imagens' ? arquivoValido(arquivo)
    : pasta === 'modelos' ? modeloValido(arquivo)
    : pasta === 'videos' && /^[a-z0-9][a-z0-9._-]*\.(mp4|webm)$/i.test(arquivo);
export const tipoDoAsset = (pasta: PastaAsset, arquivo: string) =>
  !assetValido(pasta, arquivo) ? null
    : pasta === 'modelos' ? 'model/gltf-binary'
    : pasta === 'videos' ? (arquivo.toLowerCase().endsWith('.mp4') ? 'video/mp4' : 'video/webm')
    : tipoDaImagem(arquivo);
export function urlDoAsset(projeto: string, pasta: PastaAsset, arquivo: string): string {
  if (!nomeValido(projeto) || !assetValido(pasta, arquivo)) throw new Error('Referência de asset inválida.');
  return `${ROTA}/${encodeURIComponent(projeto)}/${pasta}/${encodeURIComponent(arquivo)}`;
}
