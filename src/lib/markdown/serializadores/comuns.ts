import { normalizarEstiloTitulo } from '../../blocos/titulo/ndjson.ts';
import { parseMathText } from '../../math/mathText.ts';
import type { Block, BlockAppearance, BlockType } from '../../types.ts';
import type { ModoMarkdown } from '../tipos.ts';

export type BlocoDeTipo<K extends BlockType> = Extract<Block, { type: K }>;

export interface ContextoSerializacaoBloco {
  modo: ModoMarkdown;
  completo: boolean;
  oculto: boolean;
  anexarCabecalhoComum: (linhas: string[], extras: Record<string, unknown>) => void;
}

export type SerializadorBloco<K extends BlockType> = (
  bloco: BlocoDeTipo<K>,
  ctx: ContextoSerializacaoBloco,
) => string[];

export const igualJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Campos de `:::dinamico` que vão e voltam pelo sub-bloco `json`. */
export const CAMPOS_JSON_DINAMICO = [
  'cores',
  'tela',
  'voo',
  'constelacoes',
  'fotoCeleste',
  'animarSemFoco',
  'alinhamentoVertical',
  'escalaTitulo',
  'escalaSubtitulo',
  'tituloVisivel',
  'subtituloVisivel',
] as const;

/**
 * Converte marcação inline do Deck (`\textbf{...}`, `\emph{...}`, `\textit{...}`)
 * para Markdown (`**...**`, `*...*`), preservando `$...$` e demais comandos LaTeX.
 */
export function converterInlineDeckParaMarkdown(texto: string, modo: ModoMarkdown = 'limpo'): string {
  if (!texto) return '';
  const converterTrecho = (trecho: string): string =>
    parseMathText(trecho)
      .map((parte) => {
        if (parte.latex !== undefined) return parte.text;
        let t = parte.text.replace(/\\textbf\{([^{}\n]+)\}/g, '**$1**').replace(/\\emph\{([^{}\n]+)\}/g, '*$1*');
        if (modo === 'limpo') {
          t = t.replace(/\\textit\{([^{}\n]+)\}/g, '*$1*');
        }
        return t;
      })
      .join('');

  // Código inline fica literal: converter `\textit`/`\textbf` dentro de crases
  // alteraria o texto na ida e volta do Modo Limpo.
  const saida: string[] = [];
  let ultimo = 0;
  for (const match of texto.matchAll(/(`+[^`\n]*`+)/g)) {
    const inicio = match.index!;
    if (inicio > ultimo) saida.push(converterTrecho(texto.slice(ultimo, inicio)));
    saida.push(match[0]);
    ultimo = inicio + match[0].length;
  }
  if (ultimo < texto.length) saida.push(converterTrecho(texto.slice(ultimo)));
  return saida.join('');
}

/** Escolhe uma cerca de crases que não colide com o conteúdo. */
export function cercaSegura(conteudo: string, minimo = 3): string {
  let tamanho = minimo;
  while (conteudo.includes('`'.repeat(tamanho))) tamanho += 1;
  return '`'.repeat(tamanho);
}

/** Escapa célula para tabela GFM. */
export function escaparCelulaTabela(texto: string, modo: ModoMarkdown): string {
  return converterInlineDeckParaMarkdown(texto, modo).replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

/** `true` quando o valor não cabe numa linha `chave: valor`. */
export function temQuebra(valor: string): boolean {
  return valor.includes('\n') || valor.includes('\r');
}

/** Cabeçalho e `# Título` ocupam uma linha; a reconciliação devolve as quebras. */
export function emUmaLinha(texto: string): string {
  return texto.trim().replace(/\s*\r?\n\s*/g, ' ');
}

/** Emite linhas de aparência de bloco (exceto `titulo`, que vai no `json` se presente). */
export function linhasAparencia(aparencia?: BlockAppearance): {
  linhas: string[];
  tituloEstilo?: Record<string, unknown>;
} {
  if (!aparencia) return { linhas: [] };
  const linhas: string[] = [];
  if (aparencia.corTexto) linhas.push(`corTexto: ${aparencia.corTexto}`);
  if (aparencia.corSecundaria) linhas.push(`corSecundaria: ${aparencia.corSecundaria}`);
  if (aparencia.corFundo) linhas.push(`corFundo: ${aparencia.corFundo}`);
  if (aparencia.borda) linhas.push(`borda: ${aparencia.borda}`);
  if (aparencia.alinhamento) linhas.push(`alinhamento: ${aparencia.alinhamento}`);
  if (aparencia.alinhamentoVertical) linhas.push(`alinhamentoVerticalBloco: ${aparencia.alinhamentoVertical}`);
  if (aparencia.espaco !== undefined) linhas.push(`espaco: ${aparencia.espaco}`);
  let tituloEstilo: Record<string, unknown> | undefined;
  if (aparencia.titulo) {
    const norm = normalizarEstiloTitulo(aparencia.titulo);
    if (norm && Object.keys(norm).length) tituloEstilo = norm as Record<string, unknown>;
  }
  return { linhas, tituloEstilo };
}

/** Emite bloco cercado `json` (ou `ndjson` para `codigo`) quando há extras profundos. */
export function blocoJsonExtras(extras: Record<string, unknown>, tag: 'json' | 'ndjson' = 'json'): string[] {
  const chaves = Object.keys(extras).filter((k) => extras[k] !== undefined);
  if (!chaves.length) return [];
  const limpo: Record<string, unknown> = {};
  for (const k of chaves) limpo[k] = extras[k];
  const json = JSON.stringify(limpo, null, 2);
  const cerca = cercaSegura(json, 3);
  return [`${cerca}${tag}`, ...json.split('\n'), cerca];
}

/** Anexa sub-bloco de extras (quando houver) e fecha a diretiva com `:::`. */
export function finalizarDiretiva(
  linhas: string[],
  extras: Record<string, unknown>,
  incluirExtras = true,
  tag: 'json' | 'ndjson' = 'json',
): string[] {
  const bj = incluirExtras ? blocoJsonExtras(extras, tag) : [];
  if (bj.length) {
    linhas.push('');
    linhas.push(...bj);
  }
  linhas.push(':::');
  return linhas;
}
