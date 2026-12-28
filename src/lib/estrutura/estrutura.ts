// A ESTRUTURA DO DECK: slides → blocos, na ordem de LEITURA de cada slide.
//
// A ordem sai da grade (`deck/grade.ts`), sem medir o DOM: de cima para baixo, da
// esquerda para a direita. Arrastar dentro do slide troca quem ocupa cada área
// (`deck/mover.ts`, `reordenar`); arrastar para outro slide tira o bloco de um e
// o põe no outro (`moverEntreSlides`).

import { hiddenBlocks, titleText } from '../data/slides';
import { ordemDeLeitura } from '../deck/grade';
import { NOME_DO_TIPO } from '../deck/catalogo';
import { tituloDaCena3d } from '../blocos/cena3d/modelo';
import { t } from '../state/idioma.svelte';
import type { Block, Slide } from '../types';

/** Nome do tipo de bloco na árvore — o MESMO do catálogo (`deck/catalogo.ts`), reexportado. */
export { NOME_DO_TIPO };

const umaLinha = (texto: string) => texto.replace(/\s+/g, ' ').trim();

/** O começo do conteúdo do bloco, para reconhecer a linha sem abrir o slide. */
export function resumoDoBloco(bloco: Block): string {
  switch (bloco.type) {
    case 'atividade':
      return umaLinha(bloco.data.pergunta || bloco.data.titulo || t('structure.summary.activity'));
    case 'grafos':
      return umaLinha(bloco.data.titulo || bloco.data.vertices.map((v) => v.rotulo || v.id).join(', '));
    case 'cena3d':
      return umaLinha(tituloDaCena3d(bloco.data));
    case 'formas':
      return bloco.data.formas
        .map((f) => f.base.rotulo.replace(/\n/g, ' '))
        .filter(Boolean)
        .join(', ');
    case 'movimento':
      return umaLinha(bloco.data.titulo || bloco.data.cena);
    case 'timeline':
      return umaLinha(
        bloco.data.eventos.map((evento) => `${evento.quando} ${evento.titulo}`).join(' · ') ||
          t('structure.summary.timeline'),
      );
    case 'video':
      return umaLinha(bloco.data.legenda || bloco.data.url || t('structure.summary.video'));
    case 'relogio':
      return umaLinha(
        bloco.data.titulo ||
          (bloco.data.modo === 'relogio' ? t('structure.summary.clockLive') : t('structure.summary.clock')),
      );
    case 'vazado':
      return umaLinha(bloco.data.texto || t('structure.summary.cutoutText'));
    case 'objeto3d':
      return umaLinha(bloco.data.modelo.nome || t('structure.summary.object3d'));
    case 'dispositivo':
      return t('structure.summary.device');
    case 'artigo':
      return umaLinha(bloco.data.titulo || t('structure.summary.article'));
    case 'dinamico':
      return umaLinha(bloco.data.titulo || bloco.data.subtitulo || t('structure.summary.dynamic'));
    case 'comparacao':
      return umaLinha(`${bloco.data.inicial.nome} / ${bloco.data.revelada.nome}`);
    case 'titulo':
      return umaLinha(bloco.data.titulo);
    case 'texto':
      return umaLinha(bloco.data.texto);
    case 'indicador':
      return umaLinha(`${bloco.data.valor}${bloco.data.unidade} ${bloco.data.legenda}`);
    case 'figura':
      return umaLinha(bloco.data.legenda || bloco.data.alt);
    case 'lista':
      return umaLinha(bloco.data.titulo);
    case 'equacao':
      return umaLinha(
        bloco.data.latex ?? `${bloco.data.numerador} / ${bloco.data.denominador} ${bloco.data.resultado}`,
      );
    case 'citacao':
      return umaLinha(bloco.data.texto);
    case 'codigo':
      return umaLinha(bloco.data.codigo);
    case 'tabela':
      return umaLinha(bloco.data.cabecalhos.join(' · ') || bloco.data.linhas[0]?.join(' · ') || '');
    case 'caixa':
      return umaLinha(bloco.data.titulo || bloco.data.texto);
    case 'fonte':
      return umaLinha(bloco.data.motivo || bloco.data.codigo);
  }
}

/** Uma linha de bloco na árvore. */
export interface LinhaDeBloco {
  id: string;
  nome: string;
  resumo: string;
}

/** Um slide na árvore: a fotografia que o painel desenha (e congela durante o arrasto). */
export interface NoDeSlide {
  id: number;
  titulo: string;
  visiveis: LinhaDeBloco[];
  ocultos: LinhaDeBloco[];
}

/** Como o painel traduz o tipo do bloco; o padrão mantém o nome canônico em pt. */
export type NomeDoTipo = (tipo: Block['type']) => string;

const linha = (bloco: Block, nomeDoTipo: NomeDoTipo): LinhaDeBloco => ({
  id: bloco.id,
  nome: nomeDoTipo(bloco.type),
  resumo: resumoDoBloco(bloco),
});

export function noDoSlide(slide: Slide, nomeDoTipo: NomeDoTipo = (tipo) => NOME_DO_TIPO[tipo]): NoDeSlide {
  const porId = new Map(slide.blocks.map((bloco) => [bloco.id, bloco]));
  const visiveis = ordemDeLeitura(slide.grid).flatMap((id) => {
    const bloco = porId.get(id);
    return bloco ? [linha(bloco, nomeDoTipo)] : [];
  });
  return {
    id: slide.id,
    titulo: titleText(slide),
    visiveis,
    ocultos: hiddenBlocks(slide).map((bloco) => linha(bloco, nomeDoTipo)),
  };
}

/** Move o item de `de` para `para` (os dois são índices da lista ANTES da mudança). */
export function mover<T>(lista: readonly T[], de: number, para: number): T[] {
  const nova = [...lista];
  if (de < 0 || de >= nova.length || de === para) return nova;
  const [item] = nova.splice(de, 1);
  nova.splice(Math.max(0, Math.min(para, nova.length)), 0, item!);
  return nova;
}

/**
 * Alt+↑/↓ (atalho de mover bloco ou slide): `-1` para cima, `1` para baixo, `null`
 * para qualquer outra tecla.
 */
export function teclaAltVertical(event: KeyboardEvent): -1 | 1 | null {
  if (!event.altKey) return null;
  if (event.key === 'ArrowUp') return -1;
  if (event.key === 'ArrowDown') return 1;
  return null;
}
