import { nomesDasEtapas } from '../blocos/cena3d/modelo.ts';
import { quadrosGrafo } from '../blocos/grafos/quadros.ts';
import { ordemDeLeitura } from '../deck/grade.ts';
import type { Block, Slide } from '../types';
import type { FragmentGranularity } from './presentationMotion.svelte';
import { equationMorphRows, textMorphSegments } from './equationMorph/equationMorphUtils.ts';
import { deducaoAtiva, quadrosDeducao } from '../block-studio/equacao/deducao/quadros.ts';
import { etapasDaFigura } from '../tikz/etapas.ts';
import { splitText } from './textFragments.ts';
import { groupCodeLinesIntoBlocks, NOT_A_STEP } from './codeBlockGrouping.ts';
export { splitText } from './textFragments.ts';

export interface SlideFragment {
  blockId: string;
  part: string;
  /** Blocos do mesmo grupo aparecem no mesmo clique (ver `scheduleFragments`). */
  grupo?: number;
}

function textParts(text: string, granularity: FragmentGranularity['text']): number {
  return granularity === 'block' ? 1 : splitText(text, granularity).length;
}

/** Cliques que a figura TikZ do bloco pede; imagem, modelo e Mermaid têm prioridade sobre o código. */
function etapasDoTikz(block: Block): number {
  if (block.type !== 'figura' || block.data.figuraModelo || block.data.mermaid !== undefined) return 0;
  return etapasDaFigura(block.data.tikz);
}

function blockParts(block: Block, granularity: FragmentGranularity, _equationMorph: boolean): string[] {
  if (block.type === 'titulo') return [];
  // Os eventos são a granularidade semântica da apresentação da timeline,
  // independente da granularidade genérica de blocos/texto. `d.animacao` não
  // é um override por bloco: a animação é global e `d.revelacao` define como
  // o componente apresenta os marcos. A divisão estrutural continua atômica:
  // dividir.ts move o bloco inteiro; isto só cria etapas de apresentação.
  if (block.type === 'timeline') return block.data.eventos.map((_, indice) => `evento:${indice}`);
  // O bloco chega no primeiro estado; cada clique seguinte é um passo da animação.
  if (block.type === 'grafos' && block.data.porEtapas)
    return [
      '$block',
      ...Array.from(
        { length: Math.max(0, quadrosGrafo(block.data).length - block.data.passo) },
        (_, i) => 'passo:' + (i + 1),
      ),
    ];
  if (block.type === 'cena3d' && block.data.porEtapas)
    return [
      '$block',
      ...Array.from(
        { length: Math.max(0, nomesDasEtapas(block.data).length - 1 - block.data.etapa) },
        (_, i) => `passo:${i + 1}`,
      ),
    ];
  if (block.type === 'artigo' && block.data.porEtapas)
    return [
      '$block',
      ...Array.from(
        { length: Math.max(0, block.data.destaques.length - block.data.passoInicial) },
        (_, i) => `passo:${i + 1}`,
      ),
    ];
  if (block.type === 'movimento') {
    // Tocando sozinho não gasta cliques.
    if (block.data.reproducao !== 'passos') return ['$block'];
    return ['$block', ...Array.from({ length: Math.max(0, block.data.passos - 1) }, (_, i) => `passo:${i + 1}`)];
  }
  if (block.type === 'formas')
    return ['$block', ...Array.from({ length: block.data.passos - 1 }, (_, i) => `passo:${i + 1}`)];
  if (block.type === 'video') return [];
  if (block.type === 'relogio') return [];
  // O gráfico ou mapa de calor ocupa o lugar da fórmula e entra como uma única figura.
  if (block.type === 'equacao' && (block.data.grafico?.ativo === true || block.data.heatmap?.ativo === true))
    return ['$block'];
  const deducao = block.type === 'equacao' ? deducaoAtiva(block.data) : undefined;
  if (deducao)
    return ['$block', ...Array.from({ length: quadrosDeducao(deducao).length - 1 }, (_, i) => `passo:${i + 1}`)];
  const etapas = etapasDoTikz(block);
  if (etapas) return ['$block', ...Array.from({ length: etapas }, (_, i) => `passo:${i + 1}`)];
  // Os outros blocos com interação própria são atômicos para a fragmentação de texto.
  if (
    block.type === 'atividade' ||
    block.type === 'grafos' ||
    block.type === 'cena3d' ||
    block.type === 'artigo' ||
    block.type === 'objeto3d' ||
    block.type === 'vazado' ||
    block.type === 'comparacao' ||
    block.type === 'dinamico' ||
    block.type === 'dispositivo'
  )
    return ['$block'];
  if (block.type === 'lista') {
    const modo = block.data.solucoes ?? 'cada';
    // A lista inteira num passo só: as soluções vêm depois, uma por clique.
    if (granularity.list === 'block') return ['$block', ...solutionParts(block.data.estrutura ?? [], modo)];
    return [
      ...(block.data.titulo.trim() ? ['list-title:0'] : []),
      ...listParts(block.data.estrutura ?? block.data.itens, '', modo),
    ];
  }
  const morphRows = block.type === 'equacao' ? equationMorphRows(block) : [];
  const textMorph = block.type === 'texto' ? textMorphSegments(block.data.texto, granularity.text) : [];
  const hasTextMorph = textMorph.some((segment) => segment.type === 'equation');
  if (
    granularity.block !== 'parts' &&
    morphRows.length === 0 &&
    !hasTextMorph &&
    !(block.type === 'texto' && granularity.text !== 'block') &&
    block.type !== 'codigo' &&
    block.type !== 'tabela'
  )
    return ['$block'];
  switch (block.type) {
    case 'texto': {
      if (hasTextMorph) {
        return textMorph.flatMap((segment) =>
          segment.type === 'equation' ? segment.rows.map((_, index) => `${segment.key}:${index}`) : [segment.key],
        );
      }
      return Array.from({ length: textParts(block.data.texto, granularity.text) }, (_, i) => `text:${i}`);
    }
    case 'indicador':
      return ['value:0', ...(block.data.legenda.trim() ? ['legend:0'] : [])];
    case 'figura':
      return ['image:0', ...(block.data.legenda.trim() || block.data.fonte?.trim() ? ['caption:0'] : [])];
    case 'equacao': {
      const caption = block.data.legenda.trim() ? ['caption:0'] : [];
      if (morphRows.length) return [...morphRows.map((_, index) => `equation:${index}`), ...caption];
      return block.data.latex !== undefined
        ? ['fraction:0', ...caption]
        : ['fraction:0', ...(block.data.resultado?.trim() ? ['result:0'] : []), ...caption];
    }
    case 'citacao':
      return ['quote:0', ...(block.data.fonte.trim() ? ['source:0'] : [])];
    case 'codigo': {
      if (granularity.code === 'block') return ['$block'];
      const lines = block.data.codigo.split('\n');
      if (granularity.code === 'line') return lines.flatMap((line, i) => (line.trim() ? [`code-line:${i}`] : []));
      const groups = groupCodeLinesIntoBlocks(lines.map((text) => ({ text })));
      return [
        ...new Set(
          lines.flatMap((line, i) => (line.trim() && groups[i] !== NOT_A_STEP ? [`code-group:${groups[i]}`] : [])),
        ),
      ];
    }
    case 'tabela': {
      if (granularity.table === 'table') return ['$block'];
      if (granularity.table === 'row')
        return [
          ...(block.data.cabecalhos.some((cell) => cell.trim()) ? ['table-row:header'] : []),
          ...block.data.linhas.flatMap((row, index) => (row.some((cell) => cell.trim()) ? [`table-row:${index}`] : [])),
        ];
      return [
        ...block.data.cabecalhos.flatMap((cell, i) => (cell.trim() ? [`header:${i}`] : [])),
        ...block.data.linhas.flatMap((row, r) => row.flatMap((cell, c) => (cell.trim() ? [`cell:${r}:${c}`] : []))),
      ];
    }
    case 'caixa': {
      const parts = block.data.titulo.trim() ? ['box-title:0'] : [];
      if (block.data.conteudo?.length)
        block.data.conteudo.forEach((item, i) => {
          if (item.tipo === 'lista') parts.push(...listParts(item.estrutura, `box:${i}`));
          else if ((item.tipo === 'texto' && item.texto.trim()) || (item.tipo === 'equacao' && item.latex.trim()))
            parts.push(`box-content:${i}`);
        });
      else if (block.data.texto.trim()) parts.push('box-content:0');
      return parts;
    }
    case 'fonte':
      return [
        ...(block.data.motivo.trim() ? ['reason:0'] : []),
        ...block.data.codigo.split('\n').flatMap((line, i) => (line.trim() ? [`source-line:${i}`] : [])),
      ];
  }
}

type ListItem = import('../importacao/beamer-estrutura').ListItem;
type ModoSolucoes = NonNullable<Extract<Block, { type: 'lista' }>['data']['solucoes']>;

/**
 * Itens na ordem de leitura. A solução de um item é um passo próprio: logo depois
 * dele (`cada`), depois do último item (`fim`) ou nenhum (`ocultas`).
 */
function listParts(items: (ListItem | string)[], prefix = '', modo: ModoSolucoes = 'cada'): string[] {
  const itens = (path: string, lista: (ListItem | string)[]): string[] =>
    lista.flatMap((item, index) => {
      const caminho = path ? `${path}.${index}` : `${index}`;
      if (typeof item === 'string') return item.trim() ? [`item:${caminho}`] : [];
      return [
        ...(item.texto.trim() || item.rotulo?.trim() ? [`item:${caminho}`] : []),
        ...(modo === 'cada' && item.solucao?.trim() ? [`solution:${caminho}`] : []),
        ...(item.filhos?.length ? itens(caminho, item.filhos) : []),
      ];
    });
  return [...itens(prefix, items), ...(modo === 'fim' ? solutionParts(items, modo, prefix) : [])];
}

/** Só as soluções, na ordem dos itens (`ocultas` não tem nenhuma). */
function solutionParts(items: readonly (ListItem | string)[], modo: ModoSolucoes, prefix = ''): string[] {
  if (modo === 'ocultas') return [];
  return items.flatMap((item, index) => {
    if (typeof item === 'string') return [];
    const caminho = prefix ? `${prefix}.${index}` : `${index}`;
    return [
      ...(item.solucao?.trim() ? [`solution:${caminho}`] : []),
      ...solutionParts(item.filhos ?? [], modo, caminho),
    ];
  });
}

/**
 * A grade em ordem de leitura e, depois, os blocos soltos (fora dela): por linhas, da
 * esquerda para a direita. Sem eles, um slide montado à mão não teria o que revelar.
 * Os fixados ficam sempre na tela.
 */
function ordemDaRevelacao(slide: Slide): string[] {
  const naGrade = ordemDeLeitura(slide.grid);
  const soltos = slide.blocks
    .flatMap((b) => (b.pos && !b.pinned && !naGrade.includes(b.id) ? [{ id: b.id, pos: b.pos }] : []))
    .sort((a, b) => a.pos[1] - b.pos[1]);
  const linhas: (typeof soltos)[] = [];
  let fim = -Infinity;
  for (const bloco of soltos) {
    const [, y, , h] = bloco.pos;
    // Mesma linha: o centro do bloco cai dentro da altura da linha atual.
    if (y + h / 2 < fim) linhas.at(-1)!.push(bloco);
    else {
      linhas.push([bloco]);
      fim = y + h;
    }
  }
  return [...naGrade, ...linhas.flatMap((linha) => linha.sort((a, b) => a.pos[0] - b.pos[0]).map((b) => b.id))];
}

/** Sequência de revelação na ordem visual da grade, ignorando blocos ocultos. */
export function collectSlideFragments(
  slide: Slide,
  granularity: FragmentGranularity,
  equationMorph = false,
): SlideFragment[] {
  const blocks = new Map(slide.blocks.map((block) => [block.id, block]));
  return ordemDaRevelacao(slide).flatMap((id) => {
    const block = blocks.get(id);
    if (!block) return [];
    const fragmento = (part: string): SlideFragment => ({
      blockId: id,
      part,
      ...(block.grupo !== undefined && { grupo: block.grupo }),
    });
    // Sem revelação automática o slide aparece inteiro, menos as soluções:
    // resposta de exercício nunca aparece antes do clique. A lista é o passo da
    // chegada (o primeiro passo já vem mostrado); as soluções, os seguintes.
    if (slide.autoFragment === false) {
      if (
        (block.type === 'formas' && block.data.passos > 1) ||
        (block.type === 'equacao' && deducaoAtiva(block.data)) ||
        etapasDoTikz(block) > 0 ||
        ((block.type === 'grafos' || block.type === 'cena3d' || block.type === 'artigo') && block.data.porEtapas)
      )
        return blockParts(block, granularity, equationMorph).map(fragmento);
      const solucoes =
        block.type === 'lista' ? solutionParts(block.data.estrutura ?? [], block.data.solucoes ?? 'cada') : [];
      return solucoes.length ? ['$block', ...solucoes].map(fragmento) : [];
    }
    return blockParts(block, granularity, equationMorph).map(fragmento);
  });
}
