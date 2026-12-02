import type { ArquivoOrigemResumo } from '../importacao/vinculoFonte';

export type TipoArquivoOrigem = 'tex' | 'bib' | 'estilo' | 'imagem' | 'pdf' | 'outro';

export interface NoPastaOrigem {
  tipo: 'pasta';
  nome: string;
  caminho: string;
  filhos: NoArvoreOrigem[];
}

export interface NoArquivoOrigem {
  tipo: 'arquivo';
  nome: string;
  caminho: string;
  arquivo: ArquivoOrigemResumo;
  extensao: TipoArquivoOrigem;
}

export type NoArvoreOrigem = NoPastaOrigem | NoArquivoOrigem;

const EXT_TEX = /\.(?:tex|md|markdown)$/i;
const EXT_BIB = /\.bib$/i;
const EXT_ESTILO = /\.(?:sty|cls)$/i;
const EXT_IMAGEM = /\.(?:png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const EXT_PDF = /\.pdf$/i;

export function tipoArquivoOrigem(caminho: string): TipoArquivoOrigem {
  if (EXT_TEX.test(caminho)) return 'tex';
  if (EXT_BIB.test(caminho)) return 'bib';
  if (EXT_ESTILO.test(caminho)) return 'estilo';
  if (EXT_IMAGEM.test(caminho)) return 'imagem';
  if (EXT_PDF.test(caminho)) return 'pdf';
  return 'outro';
}

export function formatarTamanhoArquivo(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Formato do arquivo principal do Modo Fonte ao Vivo; decide extensão e sintaxe do snippet. */
export type FormatoArquivoOrigem = 'latex' | 'markdown';

/** Extensão padrão ao criar um arquivo sem extensão no painel de origem. */
export function extensaoPadraoOrigem(formato: FormatoArquivoOrigem): string {
  return formato === 'markdown' ? 'md' : 'tex';
}

/** Referência ao arquivo na sintaxe do formato ativo (`\input`/`\includegraphics` ou Markdown). */
export function snippetArquivoParaFormato(caminho: string, formato: FormatoArquivoOrigem = 'latex'): string {
  const tipo = tipoArquivoOrigem(caminho);
  if (formato === 'markdown') {
    if (tipo === 'imagem') return `![](${caminho})`;
    if (tipo === 'tex') return `<!-- @include ${caminho} -->`;
    return caminho;
  }
  if (tipo === 'imagem') return `\\includegraphics[width=0.8\\linewidth]{${caminho}}`;
  if (tipo === 'tex') return `\\input{${caminho.replace(/\.tex$/i, '')}}`;
  if (tipo === 'bib') return `\\bibliography{${caminho.replace(/\.bib$/i, '')}}`;
  return caminho;
}

/** Compatibilidade: o snippet LaTeX é o caso `formato: 'latex'`. */
export function snippetLatexParaArquivo(caminho: string): string {
  return snippetArquivoParaFormato(caminho, 'latex');
}

function compararNatural(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function ordenarNos(nos: NoArvoreOrigem[]): NoArvoreOrigem[] {
  const ordenados = [...nos].sort((a, b) => {
    if (a.tipo !== b.tipo) return a.tipo === 'pasta' ? -1 : 1;
    if (a.tipo === 'arquivo' && b.tipo === 'arquivo') {
      if (a.arquivo.principal !== b.arquivo.principal) return a.arquivo.principal ? -1 : 1;
      if (a.arquivo.editavel !== b.arquivo.editavel) return a.arquivo.editavel ? -1 : 1;
    }
    return compararNatural(a.nome, b.nome);
  });
  for (const no of ordenados) {
    if (no.tipo === 'pasta') no.filhos = ordenarNos(no.filhos);
  }
  return ordenados;
}

/** Constrói a árvore hierárquica de pastas e arquivos de `origem/` (estilo Overleaf). */
export function construirArvoreArquivos(arquivos: readonly ArquivoOrigemResumo[], filtro = ''): NoArvoreOrigem[] {
  const termo = filtro.trim().toLowerCase();
  const filtrados = termo ? arquivos.filter((a) => a.caminho.toLowerCase().includes(termo)) : arquivos;

  const raiz: NoArvoreOrigem[] = [];
  const pastas = new Map<string, NoPastaOrigem>();

  const obterPasta = (caminhoPasta: string): NoPastaOrigem => {
    const existente = pastas.get(caminhoPasta);
    if (existente) return existente;
    const partes = caminhoPasta.split('/');
    const nome = partes[partes.length - 1] ?? caminhoPasta;
    const nova: NoPastaOrigem = { tipo: 'pasta', nome, caminho: caminhoPasta, filhos: [] };
    pastas.set(caminhoPasta, nova);
    if (partes.length === 1) {
      raiz.push(nova);
    } else {
      const pai = obterPasta(partes.slice(0, -1).join('/'));
      pai.filhos.push(nova);
    }
    return nova;
  };

  for (const arq of filtrados) {
    const norm = arq.caminho.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!norm) continue;
    const partes = norm.split('/');
    const nome = partes[partes.length - 1] ?? norm;
    const folha: NoArquivoOrigem = {
      tipo: 'arquivo',
      nome,
      caminho: norm,
      arquivo: arq,
      extensao: tipoArquivoOrigem(norm),
    };
    if (partes.length === 1) {
      raiz.push(folha);
    } else {
      const pai = obterPasta(partes.slice(0, -1).join('/'));
      pai.filhos.push(folha);
    }
  }

  return ordenarNos(raiz);
}

/** Soma erros de diagnóstico em todos os descendentes de uma pasta (para exibir na pasta recolhida). */
export function contarErrosNaSubarvore(no: NoArvoreOrigem, errosPorArquivo: ReadonlyMap<string, number>): number {
  if (no.tipo === 'arquivo') return errosPorArquivo.get(no.caminho) ?? 0;
  let total = 0;
  for (const filho of no.filhos) total += contarErrosNaSubarvore(filho, errosPorArquivo);
  return total;
}

/** Retorna todos os caminhos de pastas ancestrais de um arquivo (para auto-expandir ao selecionar). */
export function pastasAncestrais(caminho: string): string[] {
  const partes = caminho.replace(/\\/g, '/').split('/');
  const resultado: string[] = [];
  for (let i = 1; i < partes.length; i += 1) {
    resultado.push(partes.slice(0, i).join('/'));
  }
  return resultado;
}

export interface SnippetBeamer {
  id: string;
  rotuloPt: string;
  rotuloEn: string;
  antes: string;
  depois: string;
}

export const SNIPPETS_BEAMER: readonly SnippetBeamer[] = [
  {
    id: 'frame',
    rotuloPt: '+ Frame',
    rotuloEn: '+ Frame',
    antes: '\\begin{frame}{',
    depois: '}\n  \n\\end{frame}\n',
  },
  {
    id: 'columns',
    rotuloPt: 'Colunas',
    rotuloEn: 'Columns',
    antes: '\\begin{columns}[T]\n  \\begin{column}{0.48\\textwidth}\n    ',
    depois: '\n  \\end{column}\n  \\begin{column}{0.48\\textwidth}\n    \n  \\end{column}\n\\end{columns}\n',
  },
  {
    id: 'block',
    rotuloPt: 'Bloco',
    rotuloEn: 'Block',
    antes: '\\begin{block}{',
    depois: '}\n  \n\\end{block}\n',
  },
  {
    id: 'itemize',
    rotuloPt: 'Lista',
    rotuloEn: 'List',
    antes: '\\begin{itemize}\n  \\item ',
    depois: '\n  \\item \n\\end{itemize}\n',
  },
  {
    id: 'equation',
    rotuloPt: 'Equação',
    rotuloEn: 'Equation',
    antes: '\\[\n  ',
    depois: '\n\\]\n',
  },
  {
    id: 'figure',
    rotuloPt: 'Figura',
    rotuloEn: 'Figure',
    antes: '\\begin{figure}\n  \\centering\n  \\includegraphics[width=0.8\\linewidth]{',
    depois: '}\n\\end{figure}\n',
  },
];

/** Insere um snippet na seleção atual, mantendo o texto selecionado no ponto focal. */
export function inserirSnippetNoTexto(
  texto: string,
  inicio: number,
  fim: number,
  antes: string,
  depois = '',
): { texto: string; selecaoInicio: number; selecaoFim: number } {
  const selecionado = texto.slice(inicio, fim);
  const inserido = `${antes}${selecionado}${depois}`;
  const proximo = `${texto.slice(0, inicio)}${inserido}${texto.slice(fim)}`;
  const cursorInicio = inicio + antes.length;
  return {
    texto: proximo,
    selecaoInicio: cursorInicio,
    selecaoFim: cursorInicio + selecionado.length,
  };
}

/** Localiza todas as ocorrências (case-insensitive) de `termo` em `texto`. */
export function encontrarOcorrenciasTexto(texto: string, termo: string): Array<{ inicio: number; fim: number }> {
  const busca = termo.trim().toLowerCase();
  if (!busca) return [];
  const base = texto.toLowerCase();
  const resultados: Array<{ inicio: number; fim: number }> = [];
  let pos = 0;
  while (pos <= base.length - busca.length) {
    const idx = base.indexOf(busca, pos);
    if (idx < 0) break;
    resultados.push({ inicio: idx, fim: idx + busca.length });
    pos = idx + Math.max(1, busca.length);
  }
  return resultados;
}
