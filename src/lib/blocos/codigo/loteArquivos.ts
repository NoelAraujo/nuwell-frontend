import { strFromU8, unzipSync } from 'fflate';
import { ehArquivoCodigo, linguagemPorExtensao } from './codigoExtensoes';
import { tituloDoNomeDoArquivo, type ItemCodigoLote, type RegrasLoteCodigo } from './loteCodigo';

export type OrdemFila = 'natural' | 'alfabetica' | 'linguagem' | 'manual';
export type ItemDaFila = ItemCodigoLote & { id: string };

const LIMITE_ARQUIVO_LOTE = 512 * 1024;
const LIMITE_ZIP = 24 * 1024 * 1024;
const LIMITE_ENTRADAS_ZIP = 500;
const PASTAS_IGNORADAS = new Set([
  '.git',
  '.hg',
  '.svn',
  'node_modules',
  'dist',
  'build',
  'coverage',
  '__pycache__',
  '.venv',
  'venv',
  'target',
  '.next',
  '.nuxt',
  '.idea',
  '.vscode',
]);

const colatorNatural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const colatorAlfabetico = new Intl.Collator(undefined, { sensitivity: 'base' });

export function regrasPadraoLoteCodigo(): RegrasLoteCodigo {
  return {
    modo: 'arquivo',
    tituloDoNome: true,
    mostrarLinguagem: true,
    executar: true,
    numeracao: false,
    quebraDeLinha: false,
    compactoAcimaDe20: true,
    tema: 'default',
  };
}

export function caminhoIgnorado(nome: string): boolean {
  const segmentos = nome.replace(/\\/g, '/').split('/').filter(Boolean);
  return segmentos.some((segmento) => segmento.startsWith('.') || PASTAS_IGNORADAS.has(segmento.toLowerCase()));
}

export function nomeBaseArquivo(nome: string): string {
  return nome.split(/[\\/]/).pop() ?? nome;
}

export function tituloParaItemLote(nome: string, tituloDoNome: boolean): string {
  return tituloDoNome ? tituloDoNomeDoArquivo(nome) : nomeBaseArquivo(nome);
}

export function ordenarItensLote(itens: readonly ItemDaFila[], ordem: Exclude<OrdemFila, 'manual'>): ItemDaFila[] {
  const comparar =
    ordem === 'natural'
      ? (a: ItemDaFila, b: ItemDaFila) => colatorNatural.compare(a.nome, b.nome)
      : ordem === 'alfabetica'
        ? (a: ItemDaFila, b: ItemDaFila) => colatorAlfabetico.compare(a.nome, b.nome)
        : (a: ItemDaFila, b: ItemDaFila) =>
            colatorAlfabetico.compare(a.linguagem, b.linguagem) || colatorNatural.compare(a.nome, b.nome);
  return [...itens].sort(comparar);
}

async function lerArquivoTexto(arquivo: File): Promise<string | null> {
  if (arquivo.size === 0 || arquivo.size > LIMITE_ARQUIVO_LOTE) return null;
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  if (bytes.includes(0)) return null;
  const texto = new TextDecoder('utf-8')
    .decode(bytes)
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n');
  return texto.trim() ? texto : null;
}

export interface ResultadoLeituraLote {
  adicionados: Array<{ nome: string; codigo: string; linguagem: string }>;
  ignorados: string[];
  erro: string;
}

/** Lê arquivos soltos, pastas (`webkitdirectory`) ou `.zip` respeitando limites de tamanho e filtro de código. */
export async function lerArquivosCodigoLote(
  arquivos: readonly File[],
  nomesExistentes: ReadonlySet<string>,
  label: (pt: string, en: string) => string,
): Promise<ResultadoLeituraLote> {
  const adicionados: Array<{ nome: string; codigo: string; linguagem: string }> = [];
  const vistos = new Set(nomesExistentes);
  const ignorados: string[] = [];
  let erro = '';

  const registrar = (nome: string, codigo: string) => {
    if (vistos.has(nome)) return;
    vistos.add(nome);
    adicionados.push({ nome, codigo, linguagem: linguagemPorExtensao(nome) || 'plaintext' });
  };

  for (const arquivo of arquivos) {
    const nome = arquivo.webkitRelativePath || arquivo.name;
    if (caminhoIgnorado(nome)) {
      ignorados.push(nome);
      continue;
    }
    if (/\.zip$/i.test(arquivo.name)) {
      if (arquivo.size > LIMITE_ZIP) {
        ignorados.push(arquivo.name);
        continue;
      }
      let entradas: Record<string, Uint8Array>;
      try {
        entradas = unzipSync(new Uint8Array(await arquivo.arrayBuffer()));
      } catch {
        erro = label(`Não foi possível abrir ${arquivo.name}.`, `Could not open ${arquivo.name}.`);
        continue;
      }
      const nomes = Object.keys(entradas);
      if (nomes.length > LIMITE_ENTRADAS_ZIP) {
        erro = label(
          `O .zip ${arquivo.name} tem arquivos demais (limite: ${LIMITE_ENTRADAS_ZIP}).`,
          `${arquivo.name} has too many files (limit: ${LIMITE_ENTRADAS_ZIP}).`,
        );
        continue;
      }
      let total = 0;
      for (const entrada of nomes) {
        if (entrada.endsWith('/') || entrada.startsWith('__MACOSX/') || caminhoIgnorado(entrada)) continue;
        if (!ehArquivoCodigo(entrada)) continue;
        const dados = entradas[entrada]!;
        if (!dados.byteLength || dados.byteLength > LIMITE_ARQUIVO_LOTE || dados.includes(0)) continue;
        total += dados.byteLength;
        if (total > LIMITE_ZIP) break;
        const texto = strFromU8(dados)
          .replace(/^\uFEFF/, '')
          .replace(/\r\n?/g, '\n');
        if (texto.trim()) registrar(entrada, texto);
      }
      continue;
    }
    if (!ehArquivoCodigo(nome)) {
      ignorados.push(nome);
      continue;
    }
    const texto = await lerArquivoTexto(arquivo);
    if (!texto) {
      ignorados.push(nome);
      continue;
    }
    registrar(nome, texto);
  }

  return { adicionados, ignorados, erro };
}
