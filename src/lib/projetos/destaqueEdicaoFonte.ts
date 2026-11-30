import type { Block, BlockId, Slide } from '../types';

export interface FaixaLinhasSlide {
  inicio: number;
  fim: number;
}

export interface AlteracaoBlocoSlide {
  blockId: BlockId;
  trecho: string;
}

const NOME_HIGHLIGHT = 'fonte-editada';

function pertenceAoArquivo(
  slide: Slide,
  arquivoAberto: string,
  principal: string,
): boolean {
  if (!arquivoAberto) return false;
  const arq = slide.origem?.arquivo || principal;
  return arq === arquivoAberto;
}

/**
 * Calcula a faixa inclusiva (1-based) de linhas do slide ativo no arquivo aberto.
 * Usa `slide.origem.linha` até a linha imediatamente anterior ao próximo slide no mesmo arquivo.
 */
export function calcularFaixaSlideNoArquivo(
  slides: readonly Slide[],
  slideAtual: Slide | null,
  arquivoAberto: string,
  principal: string,
  totalLinhas: number,
): FaixaLinhasSlide | null {
  if (!slideAtual || !pertenceAoArquivo(slideAtual, arquivoAberto, principal)) return null;
  const inicio = slideAtual.origem?.linha;
  if (typeof inicio !== 'number' || !Number.isFinite(inicio) || inicio < 1) return null;

  const linhasNoArquivo = slides
    .filter(s => pertenceAoArquivo(s, arquivoAberto, principal))
    .map(s => s.origem?.linha)
    .filter((l): l is number => typeof l === 'number' && Number.isFinite(l) && l >= 1)
    .sort((a, b) => a - b);

  const proxima = linhasNoArquivo.find(l => l > inicio);
  const fimBruto = proxima ? proxima - 1 : totalLinhas;
  const fim = Math.max(inicio, Math.min(totalLinhas, fimBruto));
  return { inicio, fim };
}

/**
 * Dada uma linha (1-based) no arquivo aberto, retorna o índice do slide correspondente ou `-1`.
 */
export function encontrarSlidePorLinha(
  slides: readonly Slide[],
  arquivoAberto: string,
  principal: string,
  linha: number,
): number {
  if (!arquivoAberto || !Number.isFinite(linha) || linha < 1) return -1;
  let melhorIndice = -1;
  let melhorLinha = -1;
  for (let i = 0; i < slides.length; i++) {
    const s = slides[i];
    if (!pertenceAoArquivo(s, arquivoAberto, principal)) continue;
    const inicio = s.origem?.linha;
    if (typeof inicio !== 'number' || inicio < 1) continue;
    if (inicio <= linha && inicio >= melhorLinha) {
      melhorLinha = inicio;
      melhorIndice = i;
    }
  }
  return melhorIndice;
}

/** Extrai uma representação textual plana de um bloco para detectar trechos alterados. */
export function extrairTextoBloco(block: Block): string {
  switch (block.type) {
    case 'titulo':
      return [block.data.titulo, block.data.subtitulo, block.data.descricao].filter(Boolean).join('\n');
    case 'texto':
      return block.data.texto || '';
    case 'caixa':
      return [block.data.titulo, block.data.texto].filter(Boolean).join('\n');
    case 'lista':
      return [block.data.titulo, ...(block.data.itens ?? [])].filter(Boolean).join('\n');
    case 'indicador':
      return [block.data.valor, block.data.unidade, block.data.legenda].filter(Boolean).join(' ');
    case 'citacao':
      return [block.data.texto, block.data.fonte].filter(Boolean).join('\n');
    case 'timeline':
      return (block.data.eventos ?? [])
        .map(ev => [ev.quando, ev.titulo, ev.texto].filter(Boolean).join(' '))
        .filter(Boolean)
        .join('\n');
    case 'equacao':
      return [block.data.latex, block.data.legenda].filter(Boolean).join('\n');
    case 'codigo':
      return [block.data.titulo, block.data.codigo].filter(Boolean).join('\n');
    case 'figura':
      return [block.data.legenda, block.data.alt].filter(Boolean).join('\n');
    case 'fonte':
      return block.data.codigo || '';
    default:
      return '';
  }
}

/** Remove formatação leve de Markdown/LaTeX inline para facilitar busca nos nós de texto do DOM. */
function limparMarcacaoInline(texto: string): string {
  return texto
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Calcula o trecho alterado entre dois textos (prefixo/sufixo comum),
 * expandindo até os limites da palavra para que edições curtas (ou exclusões) fiquem visíveis.
 */
export function calcularTrechoAlterado(anterior: string, atual: string): string {
  const a = limparMarcacaoInline(anterior);
  const b = limparMarcacaoInline(atual);
  if (!b || a === b) return '';

  let inicio = 0;
  const minLen = Math.min(a.length, b.length);
  while (inicio < minLen && a[inicio] === b[inicio]) inicio++;

  let fimA = a.length;
  let fimB = b.length;
  while (fimA > inicio && fimB > inicio && a[fimA - 1] === b[fimB - 1]) {
    fimA--;
    fimB--;
  }

  // Expande até os limites da palavra para dar contexto visual claro (especialmente em 1 letra ou deleção)
  let expInicio = inicio;
  while (expInicio > 0 && !/\s/.test(b[expInicio - 1])) expInicio--;
  let expFim = fimB;
  while (expFim < b.length && !/\s/.test(b[expFim])) expFim++;

  const trecho = b.slice(expInicio, expFim).trim();
  if (trecho) return trecho;
  return b.slice(Math.max(0, inicio - 6), Math.min(b.length, fimB + 6)).trim();
}

/**
 * Compara o snapshot anterior de blocos do mesmo slide com os blocos atuais
 * e retorna os blocos modificados + o trecho alterado em cada um.
 */
export function detectarBlocosAlterados(
  anterior: ReadonlyMap<BlockId, { json: string; texto: string }>,
  blocosAtuais: readonly Block[],
): AlteracaoBlocoSlide[] {
  const alteracoes: AlteracaoBlocoSlide[] = [];
  for (const bloco of blocosAtuais) {
    const jsonAtual = JSON.stringify(bloco.data);
    const textoAtual = extrairTextoBloco(bloco);
    const prev = anterior.get(bloco.id);
    if (!prev) {
      const trecho = limparMarcacaoInline(textoAtual).slice(0, 80);
      alteracoes.push({ blockId: bloco.id, trecho });
      continue;
    }
    if (prev.json !== jsonAtual) {
      const trecho = calcularTrechoAlterado(prev.texto, textoAtual);
      alteracoes.push({ blockId: bloco.id, trecho });
    }
  }
  return alteracoes;
}

export function criarSnapshotBlocos(blocos: readonly Block[]): Map<BlockId, { json: string; texto: string }> {
  const mapa = new Map<BlockId, { json: string; texto: string }>();
  for (const bloco of blocos) {
    mapa.set(bloco.id, {
      json: JSON.stringify(bloco.data),
      texto: extrairTextoBloco(bloco),
    });
  }
  return mapa;
}

/**
 * Encontra ocorrências de `trecho` nos nós de texto de `container` e retorna Ranges do DOM.
 * Não muta o DOM gerenciado pelo Svelte.
 */
function criarRangesParaTrecho(container: HTMLElement, trecho: string): Range[] {
  const agulha = trecho.trim();
  if (!agulha) return [];

  const nos: { node: Text; inicio: number; fim: number }[] = [];
  let textoCompleto = '';
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let atual = walker.nextNode();
  while (atual) {
    const t = atual as Text;
    const valor = t.nodeValue ?? '';
    if (valor.length > 0) {
      const inicio = textoCompleto.length;
      textoCompleto += valor;
      nos.push({ node: t, inicio, fim: textoCompleto.length });
    }
    atual = walker.nextNode();
  }

  if (!textoCompleto) return [];

  // Busca exata primeiro; se falhar por normalização de espaços, tenta sem diferenciar maiúsculas/espaços
  let idx = textoCompleto.indexOf(agulha);
  let tamanhoMatch = agulha.length;
  if (idx < 0) {
    const lowerTexto = textoCompleto.toLowerCase();
    const lowerAgulha = agulha.toLowerCase();
    idx = lowerTexto.indexOf(lowerAgulha);
  }
  if (idx < 0) {
    // Tenta a primeira palavra significativa do trecho alterado
    const palavra = agulha.split(/\s+/).find(p => p.length >= 2);
    if (palavra) {
      idx = textoCompleto.toLowerCase().indexOf(palavra.toLowerCase());
      tamanhoMatch = palavra.length;
    }
  }
  if (idx < 0) return [];

  const alvoInicio = idx;
  const alvoFim = idx + tamanhoMatch;
  const range = document.createRange();
  let definiuInicio = false;

  for (const item of nos) {
    if (!definiuInicio && alvoInicio >= item.inicio && alvoInicio < item.fim) {
      range.setStart(item.node, alvoInicio - item.inicio);
      definiuInicio = true;
    }
    if (definiuInicio && alvoFim > item.inicio && alvoFim <= item.fim) {
      range.setEnd(item.node, alvoFim - item.inicio);
      return [range];
    }
  }
  return [];
}

/**
 * Aplica destaque visual nas letras/palavras alteradas dentro dos blocos no palco
 * usando a CSS Custom Highlight API (`::highlight(fonte-editada)`), sem alterar o DOM do Svelte.
 */
export function aplicarDestaqueTextoNoPalco(alteracoes: readonly AlteracaoBlocoSlide[]): () => void {
  const cssGlobal = typeof CSS !== 'undefined' ? (CSS as unknown as { highlights?: Map<string, unknown> }) : undefined;
  const HighlightCtor = typeof globalThis !== 'undefined'
    ? (globalThis as unknown as { Highlight?: new (...ranges: AbstractRange[]) => unknown }).Highlight
    : undefined;

  if (!cssGlobal?.highlights || !HighlightCtor) {
    return () => {};
  }

  const ranges: Range[] = [];
  for (const alt of alteracoes) {
    if (!alt.trecho) continue;
    const el = document.querySelector<HTMLElement>(
      `.composition-stage .main-preview [data-block="${CSS.escape(alt.blockId)}"]`,
    );
    if (!el) continue;
    ranges.push(...criarRangesParaTrecho(el, alt.trecho));
  }

  if (ranges.length === 0) {
    cssGlobal.highlights.delete(NOME_HIGHLIGHT);
    return () => {};
  }

  const highlights = cssGlobal.highlights;
  const hl = new HighlightCtor(...ranges);
  highlights.set(NOME_HIGHLIGHT, hl);

  return () => {
    if (highlights.get(NOME_HIGHLIGHT) === hl) {
      highlights.delete(NOME_HIGHLIGHT);
    }
  };
}

export function limparDestaqueTextoNoPalco(): void {
  const cssGlobal = typeof CSS !== 'undefined' ? (CSS as unknown as { highlights?: Map<string, unknown> }) : undefined;
  cssGlobal?.highlights?.delete(NOME_HIGHLIGHT);
}
