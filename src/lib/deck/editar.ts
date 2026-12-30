// GESTOS DE EDIÇÃO DO DECK — criar, duplicar e apagar bloco; duplicar e apagar
// slide (docs/PLANO-NDJSON-IA.md, F0c).
//
// Puro: recebe o slide (ou o deck) e devolve NOVOS, sem tocar em Svelte nem no DOM.
// Roda no Node (`node --test scripts/editar.test.mjs`), como o `deck/grade.ts`.
//
// ⚠️ Os imports de runtime daqui levam extensão `.ts` de propósito: é o que o Node
// exige para carregar o módulo no teste. O `import type` não precisa (é apagado).

import { limparReferenciasAtividade } from '../blocos/atividade/ligacao.ts';
import { desvincularCopiaTimeline } from '../blocos/timeline/ligacao.ts';

import {
  PESO_INTRINSECO_BLOCO,
  VAZIO,
  inserirEmDirecao,
  inserirJunto,
  inserirLinha,
  remover,
  retangulos,
  type DirecaoInsercao,
  type Grade,
} from './grade.ts';
import { blocoNovo, type OpcoesDeBloco } from './catalogo.ts';
import { idsDeSala, sufixoDeBloco } from '../colaboracao/ids.ts';
import type { Block, BlockId, BlockType, Slide } from '../types.ts';

export const padNumber = (number: number) => String(number).padStart(2, '0');

/** Id livre entre os `usados`, a partir de `base` (`percent` → `percent-2`). */
export function idLivre(usados: Iterable<BlockId>, base: BlockId): BlockId {
  const tomados = new Set(usados);
  if (idsDeSala.ativo) return `${base.replace(/(-x[a-z0-9]{5}|-\d+)$/, '')}-${sufixoDeBloco()}`;
  if (!tomados.has(base)) return base;
  const raiz = base.replace(/-\d+$/, '');
  let n = 2;
  while (tomados.has(`${raiz}-${n}`)) n++;
  return `${raiz}-${n}`;
}

/**
 * A grade de um slide sem nenhum bloco visível: uma célula só, e o slide rola.
 * Serve para o slide novo (uma linha com o bloco que acabou de nascer) e para o
 * slide que ficou vazio depois de apagar o último bloco (uma célula `.`, porque
 * grade sem linha nenhuma é inválida — ver `validarGrade`).
 */
const gradeDeUmaCelula = (nome: BlockId, rolagem = false): Grade => ({
  colunas: [1],
  linhas: [1],
  areas: [[nome]],
  ...(rolagem && { rolagem: true }),
});

/**
 * Cópia profunda dos dados. É `JSON` de propósito: o que chega do editor é um
 * PROXY do `$state` do Svelte, e `structuredClone` NÃO clona proxy (`DataCloneError`
 * — o gesto de duplicar morria só no navegador, nunca no teste puro). O conteúdo é
 * JSON puro (texto, número, lista), então a ida e volta é fiel — e é a mesma forma
 * que o `deck.ndjson` vai guardar no F1.
 */
const copiar = <T>(valor: T): T => JSON.parse(JSON.stringify(valor)) as T;

/** O slide com o bloco novo e o id que ele recebeu. */
export interface BlocoInserido {
  slide: Slide;
  id: BlockId;
}

/**
 * O slide com um bloco novo de `tipo`. `depois` é o id do bloco que fica ANTES
 * dele; sem `depois`, o bloco novo entra no FIM. O id sai do próprio tipo
 * (`texto`, `texto-2`): é ele que a grade usa como nome da área e que a IA vai
 * escrever à mão no `areas` (F1).
 *
 * Com `direcao`, o bloco novo entra exatamente naquele lado do bloco `depois`
 * (abrindo uma coluna ou linha proporcional); sem ela, divide a área do vizinho.
 */
export function criarBloco(
  slide: Slide,
  tipo: BlockType,
  depois: BlockId | null = null,
  opcoes: OpcoesDeBloco = {},
  idioma: 'pt-BR' | 'en-US' = 'pt-BR',
  vaga?: number,
  direcao?: DirecaoInsercao,
): BlocoInserido {
  const id = idLivre(
    slide.blocks.map((bloco) => bloco.id),
    tipo,
  );
  const bloco = blocoNovo(tipo, id, opcoes, idioma);
  const vizinho = depois ? slide.blocks.find((existente) => existente.id === depois) : undefined;
  const pesos = {
    novo: PESO_INTRINSECO_BLOCO[tipo] ?? 1,
    vizinho: vizinho ? (PESO_INTRINSECO_BLOCO[vizinho.type] ?? 1) : 1,
  };
  // Mantendo a composição, o slide vazio continua com as áreas reservadas dele.
  let grade: Grade;
  if (direcao && depois && vizinho && retangulos(slide.grid).has(depois)) {
    grade = inserirEmDirecao(slide.grid, id, depois, direcao, pesos.novo);
  } else if (slide.blocks.length || slide.grid.vagas) {
    if (slide.layout === 'stack' && !slide.grid.vagas?.length && slide.grid.colunas.length === 1) {
      grade = inserirLinha(slide.grid, id, depois, depois !== null, pesos.novo);
    } else {
      grade = inserirJunto(slide.grid, id, depois, depois !== null, vaga, pesos);
    }
  } else {
    grade = gradeDeUmaCelula(id, slide.layout === 'coluna' || Boolean(slide.grid.rolagem));
  }
  return { slide: { ...slide, blocks: [...slide.blocks, bloco], grid: grade }, id };
}

/**
 * Cópia do bloco `id` logo DEPOIS dele, com id livre (`percent` → `percent-2`).
 * A cópia é profunda: mexer nela não mexe no original (é o mesmo cuidado do
 * `structuredClone` do `deck/mover.ts`).
 */
export function duplicarBloco(slide: Slide, id: BlockId): BlocoInserido | null {
  const posicao = slide.blocks.findIndex((bloco) => bloco.id === id);
  if (posicao < 0) return null;
  const origem = slide.blocks[posicao]!;
  const novoId = idLivre(
    slide.blocks.map((bloco) => bloco.id),
    id,
  );
  const copia = { ...copiar(origem), id: novoId };
  desvincularCopiaTimeline(copia);
  const blocks = [...slide.blocks];
  blocks.splice(posicao + 1, 0, copia);
  const peso = PESO_INTRINSECO_BLOCO[origem.type] ?? 1;
  return {
    slide: {
      ...slide,
      blocks,
      grid: inserirJunto(slide.grid, novoId, id, true, undefined, { novo: peso, vizinho: peso }),
    },
    id: novoId,
  };
}

/**
 * Comentários do Material do aluno depois de uma mudança nos blocos: a nota de um bloco
 * que sumiu continua no slide como texto livre. Devolve um pedaço para espalhar no slide.
 */
export function materialSemVinculosOrfaos(
  material: Slide['material'],
  blocks: readonly Block[],
): Pick<Slide, 'material'> {
  if (!material?.length) return {};
  const ids = new Set(blocks.map((bloco) => bloco.id));
  return {
    material: material.map((item) => {
      if (item.blockId === undefined || ids.has(item.blockId)) return item;
      const { blockId: _sumiu, ...livre } = item;
      return livre;
    }),
  };
}

/**
 * Tira o bloco do slide (da lista E da grade). Apagar o ÚLTIMO é permitido: o
 * slide fica só com a célula vazia, que é uma grade válida. Quem avisa é a
 * interface — o gesto em si não tem opinião.
 */
export function apagarBloco(slide: Slide, id: BlockId): { slide: Slide; ficouSemBlocos: boolean } {
  const blocks = limparReferenciasAtividade(
    slide.blocks.filter((bloco) => bloco.id !== id),
    id,
  );
  const ficouSemBlocos = blocks.length === 0;
  return {
    slide: {
      ...slide,
      ...materialSemVinculosOrfaos(slide.material, blocks),
      blocks,
      grid: ficouSemBlocos && !slide.grid.vagas ? gradeDeUmaCelula(VAZIO) : remover(slide.grid, id),
    },
    ficouSemBlocos,
  };
}

/**
 * Renumera o deck: o número do canto é DERIVADO da posição. É por isso que ele
 * nunca entra no `deck.ndjson` (F1) — quem guarda a ordem é a lista de slides.
 */
export function renumerar(slides: readonly Slide[]): Slide[] {
  return slides.map((slide, indice) => ({ ...slide, number: padNumber(indice + 1) }));
}

/** Cópia do slide `indice`, logo depois dele. Os blocos mantêm os ids: o id é único DENTRO do slide. */
export function duplicarSlide(slides: readonly Slide[], indice: number): { slides: Slide[]; indice: number } | null {
  const origem = slides[indice];
  if (!origem) return null;
  const copia = { ...copiar(origem), id: Math.max(...slides.map((slide) => slide.id)) + 1 };
  copia.blocks.forEach(desvincularCopiaTimeline);
  const novos = [...slides];
  novos.splice(indice + 1, 0, copia);
  return { slides: renumerar(novos), indice: indice + 1 };
}

/** Apaga o slide `indice`. O deck precisa de ao menos um slide: com um só, devolve `null`. */
export function apagarSlide(slides: readonly Slide[], indice: number): { slides: Slide[]; indice: number } | null {
  if (slides.length <= 1 || !slides[indice]) return null;
  const novos = slides.filter((_, posicao) => posicao !== indice);
  return { slides: renumerar(novos), indice: Math.min(indice, novos.length - 1) };
}
