/**
 * Serializador puro `Deck → Markdown` nos modos `limpo` e `completo` (NDJSON).
 *
 * Gera o texto Markdown + `MapaMarkdown` com faixas de linhas exatas (1-based)
 * por slide e por bloco. Sem Svelte e sem DOM.
 */
import {
  ESPACO_PADRAO_DOS_BLOCOS,
  MARGEM_PADRAO_DO_SLIDE,
  RAIO_PADRAO_DOS_BLOCOS,
  idDeSlide,
  type Deck,
} from '../deck/ndjson.ts';
import { ordenarBlocosVisualmente } from '../deck/layoutLivre.ts';
import { DEFAULT_SLIDE_HEIGHT_PX, DEFAULT_SLIDE_WIDTH_PX } from '../presentation/slideDimensions.ts';
import type { Block, Slide } from '../types.ts';
import type {
  FaixaBloco,
  FaixaSlide,
  ModoMarkdown,
  OpcoesSerializacaoMarkdown,
  ResultadoSerializacao,
} from './tipos.ts';
import {
  blocoJsonExtras,
  CAMPOS_JSON_DINAMICO,
  converterInlineDeckParaMarkdown,
  emUmaLinha,
  temQuebra,
} from './serializadores/comuns.ts';
import { serializarBloco } from './serializadores/index.ts';

export { CAMPOS_JSON_DINAMICO, converterInlineDeckParaMarkdown, emUmaLinha };

/** Serializa cabeçalho do deck (`:::header` no Limpo, `:::deck` no Completo). */
function serializarCabecalho(deck: Deck, modo: ModoMarkdown): string[] {
  if (modo === 'limpo') {
    const autor = deck.metadados?.autor?.trim();
    const instituicao = deck.metadados?.instituicao?.trim();
    const primeiroSlide = deck.slides[0];
    const primeiroBloco = primeiroSlide ? ordenarBlocosVisualmente(primeiroSlide).visiveis[0] : undefined;
    const primeiroEhMesmoTitulo =
      primeiroBloco?.type === 'titulo' && (primeiroBloco.data.titulo ?? '').trim() === (deck.titulo ?? '').trim();

    if (!autor && !instituicao && (!deck.titulo?.trim() || primeiroEhMesmoTitulo)) {
      return [];
    }
    const linhas = [':::header'];
    if (deck.titulo?.trim()) linhas.push(`titulo: ${converterInlineDeckParaMarkdown(emUmaLinha(deck.titulo), modo)}`);
    if (autor) linhas.push(`autor: ${autor}`);
    if (instituicao) linhas.push(`instituicao: ${instituicao}`);
    linhas.push(':::');
    return linhas;
  }

  const linhas = [':::deck'];
  linhas.push(`titulo: ${emUmaLinha(deck.titulo ?? '')}`);
  const meta = deck.metadados;
  if (meta?.autor) linhas.push(`autor: ${meta.autor}`);
  if (meta?.instituicao) linhas.push(`instituicao: ${meta.instituicao}`);
  if (meta?.data) linhas.push(`data: ${meta.data}`);
  if (meta?.assunto) linhas.push(`assunto: ${meta.assunto}`);
  if (meta?.idioma) linhas.push(`idioma: ${meta.idioma}`);

  const tamanhoPadrao =
    !deck.slideSize ||
    (deck.slideSize.widthPx === DEFAULT_SLIDE_WIDTH_PX && deck.slideSize.heightPx === DEFAULT_SLIDE_HEIGHT_PX);
  if (!tamanhoPadrao && deck.slideSize) {
    linhas.push(`largura: ${deck.slideSize.widthPx}`);
    linhas.push(`altura: ${deck.slideSize.heightPx}`);
  }

  if (deck.aparencia) {
    if (deck.aparencia.raio !== undefined && deck.aparencia.raio !== RAIO_PADRAO_DOS_BLOCOS) {
      linhas.push(`raio: ${deck.aparencia.raio}`);
    }
    if (deck.aparencia.espaco !== undefined && deck.aparencia.espaco !== ESPACO_PADRAO_DOS_BLOCOS) {
      linhas.push(`espaco: ${deck.aparencia.espaco}`);
    }
    if (deck.aparencia.margem !== undefined && deck.aparencia.margem !== MARGEM_PADRAO_DO_SLIDE) {
      linhas.push(`margem: ${deck.aparencia.margem}`);
    }
  }

  const extras: Record<string, unknown> = {};
  if (meta?.referencias && Object.keys(meta.referencias).length) {
    extras.referencias = meta.referencias;
  }
  const blocoJson = blocoJsonExtras(extras);
  if (blocoJson.length) {
    linhas.push('');
    linhas.push(...blocoJson);
  }
  linhas.push(':::');
  return linhas;
}

/** Serializa a diretiva `:::slide sNNNNNNN` do Modo Completo. */
function serializarDiretivaSlide(slide: Slide): string[] {
  const linhas = [`:::slide ${idDeSlide(slide.id)}`];
  linhas.push(`layout: ${slide.layout}`);
  if (slide.category !== '') linhas.push(`categoria: ${slide.category}`);
  if (slide.footer !== '') linhas.push(`rodape: ${slide.footer}`);
  if (slide.credit !== undefined) linhas.push(`credito: ${slide.credit}`);
  if (slide.spacing !== undefined) linhas.push(`espacamento: ${slide.spacing}`);
  if (slide.contentScale !== undefined) linhas.push(`escalaTexto: ${slide.contentScale}`);
  if (slide.square) linhas.push(`cantosRetos: true`);
  if (slide.semRotulos) linhas.push(`semRotulos: true`);
  if (slide.autoFragment !== undefined) linhas.push(`fragmentacaoAutomatica: ${slide.autoFragment}`);
  if (slide.hidden !== undefined) linhas.push(`oculto: ${slide.hidden}`);
  if (slide.marked !== undefined) linhas.push(`marcado: ${slide.marked}`);
  if (slide.subslide) linhas.push(`subslide: true`);
  if (slide.motion?.transition) {
    const { transition, speed } = slide.motion.transition;
    linhas.push(speed !== 1 ? `transicao: ${transition} ${speed}` : `transicao: ${transition}`);
  }
  if (slide.secao !== undefined) linhas.push(`secao: ${slide.secao}`);
  if (slide.subsecao !== undefined) linhas.push(`subsecao: ${slide.subsecao}`);

  const extras: Record<string, unknown> = {};
  if (slide.notes !== undefined) {
    if (temQuebra(slide.notes)) extras.notas = slide.notes;
    else linhas.push(`notas: ${slide.notes}`);
  }
  if (slide.grid.colunas.length) linhas.push(`colunas: ${slide.grid.colunas.join(', ')}`);
  if (slide.grid.linhas.length) linhas.push(`linhas: ${slide.grid.linhas.join(', ')}`);
  if (slide.grid.rolagem) linhas.push(`rolagem: true`);
  if (slide.grid.areas.length) {
    linhas.push('areas:');
    for (const linhaArea of slide.grid.areas) {
      linhas.push(`  ${linhaArea.join(' ')}`);
    }
  }
  if (slide.grid.vagas !== undefined) extras.vagas = slide.grid.vagas;
  if (slide.referencias !== undefined) extras.referencias = slide.referencias;
  if (slide.origem !== undefined) extras.origem = slide.origem;
  if (slide.fundo !== undefined) extras.fundo = slide.fundo;
  if (slide.motion?.animation !== undefined) extras.animacao = slide.motion.animation;

  const blocoJson = blocoJsonExtras(extras);
  if (blocoJson.length) {
    linhas.push('');
    linhas.push(...blocoJson);
  }
  linhas.push(':::');
  return linhas;
}

/**
 * Serializa um `Deck` completo para Markdown (`limpo` ou `completo`)
 * e devolve o `MapaMarkdown` com as faixas de linhas exatas (1-based).
 */
export function deckParaMarkdown(deck: Deck, opcoes: OpcoesSerializacaoMarkdown = {}): ResultadoSerializacao {
  const modo: ModoMarkdown = opcoes.modo ?? 'limpo';
  const linhasSaida: string[] = [];
  const faixasSlides: FaixaSlide[] = [];

  const adicionarLinhas = (novas: readonly string[]): { inicio: number; fim: number } => {
    const inicio = linhasSaida.length + 1;
    linhasSaida.push(...novas);
    const fim = linhasSaida.length;
    return { inicio, fim };
  };

  const cabecalho = serializarCabecalho(deck, modo);
  if (cabecalho.length) adicionarLinhas(cabecalho);

  deck.slides.forEach((slide, indiceSlide) => {
    if (indiceSlide > 0) {
      linhasSaida.push('', '---', '');
    } else if (linhasSaida.length > 0) {
      linhasSaida.push('');
    }

    const slideLinhaInicio = linhasSaida.length + 1;
    const blocosFaixa: FaixaBloco[] = [];
    const { visiveis, ocultos: ocultosSlide } = ordenarBlocosVisualmente(slide);

    if (modo === 'completo') {
      adicionarLinhas(serializarDiretivaSlide(slide));
    } else if (deck.slides.length > 1 && !visiveis.length) {
      // Sem marca, o slide vazio sumiria na volta e deslocaria os seguintes.
      adicionarLinhas([':::slide', ':::']);
    }

    const ocultos = modo === 'completo' ? ocultosSlide : [];
    const listaOrdenada: Array<{ bloco: Block; oculto: boolean }> = [
      ...visiveis.map((bloco) => ({ bloco, oculto: false })),
      ...ocultos.map((bloco) => ({ bloco, oculto: true })),
    ];

    listaOrdenada.forEach(({ bloco, oculto }, idxBloco) => {
      if (idxBloco > 0 || modo === 'completo') {
        if (linhasSaida.length >= slideLinhaInicio) linhasSaida.push('');
      }
      const linhasBloco = serializarBloco(bloco, modo, oculto);
      const { inicio, fim } = adicionarLinhas(linhasBloco);
      blocosFaixa.push({
        slideId: slide.id,
        blockId: bloco.id,
        tipo: bloco.type,
        linhaInicio: inicio,
        linhaFim: fim,
      });
    });

    const slideLinhaFim = Math.max(slideLinhaInicio, linhasSaida.length);
    faixasSlides.push({
      slideId: slide.id,
      linhaInicio: slideLinhaInicio,
      linhaFim: slideLinhaFim,
      blocos: blocosFaixa,
    });
  });

  return {
    texto: linhasSaida.join('\n') + (linhasSaida.length ? '\n' : ''),
    mapa: { slides: faixasSlides },
  };
}
