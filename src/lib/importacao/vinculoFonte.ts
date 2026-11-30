/**
 * Contrato compartilhado do Modo Fonte ao Vivo (exclusivo para LaTeX em `projetos/<nome>/origem/`).
 * O valor `'markdown'` permanece em `FormatoFonte` apenas para migração de projetos legados.
 * Puro: usado pelo servidor (`vite/monitorFonte.ts`), cliente (`monitorFonte.svelte.ts`) e testes.
 */
import type { Deck } from '../deck/ndjson.ts';

export type ModoVinculoFonte = 'ao-vivo' | 'convertido';
export type FormatoFonte = 'markdown' | 'latex';
export type EstadoCompilacaoFonte = 'ao-vivo' | 'pausado' | 'compilando' | 'erro' | 'convertido' | 'inativo';

export interface DiagnosticoFonte {
  nivel: 'aviso' | 'erro';
  mensagem: string;
  arquivo?: string;
  linha?: number;
}

export interface VinculoFonteArquivo {
  versao: 1;
  modo: ModoVinculoFonte;
  pausado: boolean;
  formato: FormatoFonte;
  principal: string;
  seguirSlideEditado: boolean;
  ultimaRevisaoFonte: string;
  ultimaAtualizacaoEm: string;
  dependencias: string[];
}

export interface EstadoMonitorFonte {
  modo: ModoVinculoFonte | 'nenhum';
  estado: EstadoCompilacaoFonte;
  pausado: boolean;
  formato: FormatoFonte | null;
  principal: string;
  caminhoOrigem: string;
  seguirSlideEditado: boolean;
  ultimaAtualizacaoEm: string;
  dependencias: string[];
  diagnosticos: DiagnosticoFonte[];
}

export interface ArquivoOrigemResumo {
  caminho: string;
  editavel: boolean;
  tamanho: number;
  principal: boolean;
}

export const ARQUIVO_VINCULO_FONTE = 'vinculo-fonte.json';

const EXTENSOES_IGNORADAS =
  /\.(?:aux|log|out|toc|nav|snm|vrb|bbl|blg|fls|fdb_latexmk|synctex|synctex\.gz|tmp|swp|swo|bak)$/i;
const EXTENSOES_EDITAVEIS = /\.(?:md|markdown|tex|bib|cls|sty)$/i;

/** Verifica se um arquivo dentro de `origem/` é artefato temporário/auxiliar de compilador ou editor. */
export function arquivoTemporarioDeFonte(caminhoRelativo: string): boolean {
  const limpo = caminhoRelativo.replace(/\\/g, '/').trim();
  const base = limpo.split('/').pop() ?? '';
  if (!base || base.startsWith('.#') || base.endsWith('~')) return true;
  if (/(?:^|\/)(?:\.git|node_modules)(?:\/|$)/.test(limpo)) return true;
  return EXTENSOES_IGNORADAS.test(base);
}

/** Verifica se o arquivo em `origem/` pode ser editado no painel de código estilo Overleaf. */
export function arquivoEditavelDeFonte(caminhoRelativo: string): boolean {
  return EXTENSOES_EDITAVEIS.test(caminhoRelativo);
}

/** Normaliza e valida um caminho relativo seguro dentro de `origem/`. Retorna `null` se escapar ou for inválido. */
export function caminhoOrigemSeguro(caminhoRelativo: string): string | null {
  const norm = String(caminhoRelativo || '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .trim();
  if (!norm || norm.includes('\0') || norm.startsWith('/') || /^[A-Za-z]:/.test(norm)) return null;
  const partes = norm.split('/');
  if (partes.some((p) => !p || p === '.' || p === '..')) return null;
  return partes.join('/');
}

/**
 * Compara o deck anterior com o recém-compilado e retorna o índice (0-based)
 * do primeiro slide cujo conteúdo mudou — usado em "Seguir slide editado".
 */
export function detectarSlideModificado(anterior: Deck | null, novo: Deck): number | null {
  if (!anterior || !novo.slides.length) return null;
  const assinatura = (slide: Deck['slides'][number]) =>
    JSON.stringify({
      category: slide.category,
      blocks: slide.blocks.map((b) => ({ type: b.type, data: b.data })),
    });

  const assinaturasAntigas = anterior.slides.map(assinatura);
  const assinaturasNovas = novo.slides.map(assinatura);

  // 1. Primeiro índice em que o conteúdo diverge
  const minLen = Math.min(assinaturasAntigas.length, assinaturasNovas.length);
  for (let i = 0; i < minLen; i += 1) {
    if (assinaturasAntigas[i] !== assinaturasNovas[i]) return i;
  }
  // 2. Se adicionou slides no final, aponta para o último slide novo
  if (assinaturasNovas.length > assinaturasAntigas.length) {
    return assinaturasNovas.length - 1;
  }
  // 3. Se removeu slides no final, aponta para o novo último slide
  if (assinaturasNovas.length < assinaturasAntigas.length) {
    return Math.max(0, assinaturasNovas.length - 1);
  }
  return null;
}
