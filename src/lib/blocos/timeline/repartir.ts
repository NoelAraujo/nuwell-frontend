import { apagarBloco } from '../../deck/editar.ts';
import { ordemDeLeitura } from '../../deck/grade.ts';
import { idDeSlide } from '../../deck/ndjson.ts';
import { transacao, type Operacao } from '../../deck/operacoes.ts';
import type { Block, Slide } from '../../types.ts';
import { agruparLinhasTimeline } from './ligacao.ts';
import { validarDadosTimeline, type EventoTimeline } from './modelo.ts';

export type OpcoesReparticao = {
  slides?: number;
  eventosPorSlide?: number;
  quebras?: readonly number[];
};
type Timeline = Extract<Block, { type: 'timeline' }>;
const copiar = <T>(valor: T): T => JSON.parse(JSON.stringify(valor)) as T;

export function planejarRepartirLinha(eventos: readonly EventoTimeline[], opcoes: OpcoesReparticao) {
  const { slides, eventosPorSlide, quebras = [] } = opcoes;
  if ((slides === undefined) === (eventosPorSlide === undefined))
    throw Error('Informe a quantidade de slides ou o máximo de eventos por slide.');
  const quantidade = slides ?? eventosPorSlide!;
  if (!Number.isSafeInteger(quantidade) || quantidade < 1 || !eventos.length)
    throw Error('Informe uma quantidade inteira positiva e adicione eventos.');
  const cortes = [...new Set(quebras)].sort((a, b) => a - b);
  if (cortes.some((corte) => !Number.isSafeInteger(corte) || corte <= 0 || corte >= eventos.length))
    throw Error('A quebra precisa vir antes de um evento depois do primeiro.');
  const limites = [0, ...cortes, eventos.length];
  const grupos = limites.slice(1).map((fim, i) => {
    const inicio = limites[i]!;
    return { inicio, fim, partes: eventosPorSlide ? Math.ceil((fim - inicio) / eventosPorSlide) : 1 };
  });
  if (slides !== undefined) {
    if (slides < grupos.length || slides > eventos.length)
      throw Error('A quantidade de slides não comporta as quebras ou os eventos.');
    for (let faltam = slides - grupos.length; faltam > 0; faltam--) {
      let maior = grupos[0]!;
      for (const grupo of grupos) {
        if ((grupo.fim - grupo.inicio) / grupo.partes > (maior.fim - maior.inicio) / maior.partes) maior = grupo;
      }
      maior.partes++;
    }
  }
  return grupos.flatMap(({ inicio, fim, partes }) => {
    const tamanho = fim - inicio;
    const base = Math.floor(tamanho / partes);
    const sobra = tamanho % partes;
    let cursor = inicio;
    return Array.from({ length: partes }, (_, i) => {
      const fimParte = cursor + base + Number(i < sobra);
      const trecho = copiar(eventos.slice(cursor, fimParte));
      cursor = fimParte;
      return trecho;
    });
  });
}

export function origemReparticao(slides: readonly Slide[], slideId: number, bloco: Timeline) {
  const origem = slides.find((slide) => slide.id === slideId);
  if (!origem || !ordemDeLeitura(origem.grid).includes(bloco.id))
    throw Error('O bloco precisa estar visível na grade.');
  const vinculados = bloco.data.linha ? agruparLinhasTimeline(slides).get(bloco.data.linha)?.trechos : undefined;
  const trechos = vinculados?.length ? vinculados : [{ slideId, bloco, inicio: 0 }];
  const eventos = trechos.flatMap(
    (trecho) => (trecho.slideId === slideId && trecho.bloco.id === bloco.id ? bloco : trecho.bloco).data.eventos,
  );
  return { trechos, eventos };
}

export type PreviaReparticao = ReturnType<typeof prepararReparticao>;

export function prepararReparticao(
  slides: readonly Slide[],
  slideId: number,
  bloco: Timeline,
  opcoes: OpcoesReparticao | 'reunir',
) {
  const erro = validarDadosTimeline(bloco.data);
  if (erro) throw Error(erro);
  const { trechos, eventos } = origemReparticao(slides, slideId, bloco);
  const partes = opcoes === 'reunir' ? [copiar(eventos)] : planejarRepartirLinha(eventos, opcoes);
  if (opcoes !== 'reunir' && partes.length < 2) throw Error('Escolha uma repartição com pelo menos dois slides.');
  const identidade = bloco.data.linha ?? `linha-${slideId}-${bloco.id}`.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 58);
  const existentes = new Set(
    slides.flatMap((slide) =>
      slide.blocks.flatMap((b) => (b.type === 'timeline' && b.data.linha ? [b.data.linha] : [])),
    ),
  );
  let linha = identidade;
  if (!bloco.data.linha) {
    for (let n = 2; existentes.has(linha); n++) linha = `${identidade.slice(0, 52)}-${n}`;
  }

  const alterados = new Map<number, Slide>();
  const ops: Operacao[] = [];
  // Reutiliza o primeiro slide. Remove somente os trechos antigos dos demais.
  const primeiro = trechos[0]!;
  const porId = new Map(slides.map((slide) => [slide.id, slide]));
  const base = porId.get(primeiro.slideId)!;
  const ocupados = new Set(porId.keys());
  let idNovo = 1;
  const novos: Slide[] = [];
  const copiarTrecho = (original: Timeline, eventos: EventoTimeline[]): Timeline => {
    const trecho = copiar(original);
    trecho.data.eventos = eventos;
    trecho.data.destaque = Math.min(trecho.data.destaque ?? 0, Math.max(0, eventos.length - 1));
    if (opcoes === 'reunir') {
      delete trecho.data.linha;
      delete trecho.data.visaoLinha;
      delete trecho.data.transicao;
    } else trecho.data.linha = linha;
    return trecho;
  };
  const mantido = copiarTrecho({ ...bloco, id: primeiro.bloco.id }, partes[0]!);
  alterados.set(base.id, { ...base, blocks: base.blocks.map((b) => (b.id === primeiro.bloco.id ? mantido : b)) });
  for (const trecho of trechos.slice(1)) {
    const atual = alterados.get(trecho.slideId) ?? porId.get(trecho.slideId)!;
    alterados.set(trecho.slideId, apagarBloco(atual, trecho.bloco.id).slide);
  }
  for (const [id, slide] of alterados) {
    const original = porId.get(id)!;
    // Slides com conteúdo ou notas próprios permanecem no deck.
    const {
      id: _id,
      number: _numero,
      blocks: _blocos,
      grid: _grade,
      notes: _notasOrig,
      material: _materialOrig,
      ...propriedades
    } = original;
    const {
      id: _baseId,
      number: _baseNumero,
      blocks: _baseBlocos,
      grid: _baseGrade,
      notes: _notasBase,
      material: _materialBase,
      ...propriedadesBase
    } = base;
    if (
      id !== base.id &&
      !slide.blocks.length &&
      !original.notes &&
      !original.material?.length &&
      JSON.stringify(propriedades) === JSON.stringify(propriedadesBase)
    ) {
      ops.push({ op: 'remove-slide', s: idDeSlide(id) });
    } else ops.push({ op: 'replace-slide', s: idDeSlide(id), slide });
  }
  let depois = idDeSlide(base.id);
  for (const eventos of partes.slice(1)) {
    while (ocupados.has(idNovo)) idNovo++;
    if (idNovo > 9999999) throw Error('O deck não tem IDs livres para os novos slides.');
    ocupados.add(idNovo);
    const trecho = copiarTrecho(bloco, eventos);
    const { notes: _notas, material: _material, ...modelo } = copiar(base);
    const tituloBase = base.blocks
      .find((b): b is Extract<Block, { type: 'titulo' }> => b.type === 'titulo')
      ?.data.titulo?.trim();
    const categoriaNovo = modelo.category?.trim() || tituloBase || 'Linha do tempo';
    const novo = {
      ...modelo,
      id: idNovo,
      number: '',
      category: categoriaNovo,
      blocks: [trecho],
      grid: {
        ...base.grid,
        areas: base.grid.areas.map((linha) => linha.map((id) => (id === primeiro.bloco.id ? trecho.id : '.'))),
        vagas: undefined,
      },
    };
    ops.push({ op: 'insert-slide', slide: novo, depois });
    novos.push(novo);
    depois = idDeSlide(idNovo);
  }
  return { partes, ops, novos, slideId: base.id, fonte: JSON.stringify(slides), rascunho: JSON.stringify(bloco) };
}

export type ResultadoAplicacaoReparticao =
  { ok: true; ops: Operacao[]; slideId: number } | { ok: false; stale: boolean; reason: string };

/** Valida que a prévia conserva todos os eventos e produz um deck válido via transação. */
export function validarPreviaReparticao(
  slides: readonly Slide[],
  slideId: number,
  bloco: Timeline,
  previa: PreviaReparticao,
): boolean {
  try {
    if (
      !previa ||
      !Array.isArray(previa.partes) ||
      !previa.partes.length ||
      !Array.isArray(previa.ops) ||
      !previa.ops.length
    )
      return false;
    if (previa.partes.some((parte) => !Array.isArray(parte) || !parte.length)) return false;
    if (previa.fonte !== JSON.stringify(slides) || previa.rascunho !== JSON.stringify(bloco)) return false;
    const { trechos, eventos } = origemReparticao(slides, slideId, bloco);
    if (previa.slideId !== trechos[0]!.slideId) return false;
    if (JSON.stringify(previa.partes.flat()) !== JSON.stringify(eventos)) return false;

    const simulacao = transacao({ titulo: 'Previa', slides: copiar([...slides]) }, previa.ops);
    if (!simulacao.ok) return false;
    const baseAtualizado = simulacao.deck.slides.find((slide) => slide.id === previa.slideId);
    const blocoAtualizado = baseAtualizado?.blocks.find(
      (item): item is Timeline => item.id === trechos[0]!.bloco.id && item.type === 'timeline',
    );
    if (!blocoAtualizado) return false;

    if (previa.partes.length === 1) {
      return (
        blocoAtualizado.data.linha === undefined &&
        blocoAtualizado.data.visaoLinha === undefined &&
        JSON.stringify(blocoAtualizado.data.eventos) === JSON.stringify(eventos)
      );
    }
    const linha = blocoAtualizado.data.linha;
    if (!linha) return false;
    const agrupada = agruparLinhasTimeline(simulacao.deck.slides).get(linha);
    return (
      !!agrupada &&
      agrupada.trechos.length === previa.partes.length &&
      JSON.stringify(agrupada.eventos) === JSON.stringify(eventos)
    );
  } catch {
    return false;
  }
}

/** Verifica atualidade e validade da prévia antes da aplicação atômica no editor. */
export function prepararAplicacaoReparticao(
  slides: readonly Slide[],
  slideId: number,
  bloco: Timeline,
  previa: PreviaReparticao,
): ResultadoAplicacaoReparticao {
  if (!previa || previa.fonte !== JSON.stringify(slides)) {
    return { ok: false, stale: true, reason: 'O deck mudou desde a geração da prévia.' };
  }
  if (!validarPreviaReparticao(slides, slideId, bloco, previa)) {
    return { ok: false, stale: false, reason: 'A prévia de repartição não conserva os eventos ou a estrutura válida.' };
  }
  return { ok: true, ops: previa.ops, slideId: previa.slideId };
}
