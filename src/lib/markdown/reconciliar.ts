/**
 * Reconciliador puro `Markdown → Operacao[]` (Modo Limpo e Modo Completo).
 *
 * - Modo Limpo: preserva IDs estáveis, `grid`, `aparencia`, blocos ocultos e todos
 *   os campos profundos não exibidos no Markdown.
 * - Modo Completo: aplica todas as alterações de deck, slide, grade, aparência e
 *   dados completos, gerando `Operacao[]` mínimas compatíveis com `transacao()`.
 *
 * Sem Svelte e sem DOM.
 */
import { completarPadroes, idDeSlide, validar, type Deck } from '../deck/ndjson.ts';
import { diferenciarDecks, transacao } from '../deck/operacoes.ts';
import { idLivre, materialSemVinculosOrfaos, renumerar } from '../deck/editar.ts';
import {
  PESO_INTRINSECO_BLOCO,
  VAZIO,
  distribuir,
  inserirJunto,
  inserirLinha,
  ordemDeLeitura,
  remover,
  type Grade,
} from '../deck/grade.ts';
import { ordenarBlocosVisualmente } from '../deck/layoutLivre.ts';
import { reconciliarDocumentoAnotacoes } from '../math/annotations/reconcile.ts';
import { reconciliarLinhasDestacadasCodigo } from '../blocos/codigo/modelo.ts';
import { limparReferenciasAtividade } from '../blocos/atividade/ligacao.ts';
import type { Block, BlockId, BlockType, Slide } from '../types.ts';
import { parsearMarkdownEstendido } from './parsear.ts';
import { assinaturaTextoBloco, comQuebras, mesclarDadosBlocoLimpo } from './mesclarBlocoLimpo.ts';
import type {
  BlocoParseado,
  DiagnosticoMarkdown,
  OpcoesReconciliacaoMarkdown,
  ResultadoReconciliacao,
  SlideParseado,
} from './tipos.ts';

const clonar = <T>(valor: T): T => JSON.parse(JSON.stringify(valor)) as T;

const gradeVazia = (): Grade => ({ colunas: [1], linhas: [1], areas: [[VAZIO]] });

function proximoIdSlide(usados: ReadonlySet<number>): number {
  let candidato = 1;
  while (usados.has(candidato)) candidato += 1;
  return candidato;
}

function similaridadeTexto(a: string, b: string): number {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  if (a === b) return 1;
  const tokA = new Set(a.toLowerCase().split(/\s+/).filter(Boolean));
  const tokB = new Set(b.toLowerCase().split(/\s+/).filter(Boolean));
  if (!tokA.size || !tokB.size) return 0;
  let inter = 0;
  for (const t of tokA) if (tokB.has(t)) inter += 1;
  return (2 * inter) / (tokA.size + tokB.size);
}

function assinaturaSlide(blocos: readonly { type: BlockType; data: Record<string, unknown> }[]): string {
  return blocos.map((b) => `${b.type}:${assinaturaTextoBloco(b.type, b.data)}`).join('\n');
}

/** Pareia slides parseados contra `deckAtual.slides` preservando IDs estáveis. */
function parearSlides(
  atuais: readonly Slide[],
  parseados: readonly SlideParseado[],
  modoCompleto: boolean,
): Array<Slide | null> {
  const resultado: Array<Slide | null> = Array.from({ length: parseados.length }, () => null);
  const usados = new Set<number>();

  // 1. No Modo Completo, pareamento exato por ID explícito (`s0000001`)
  if (modoCompleto) {
    const porId = new Map(atuais.map((s) => [s.id, s]));
    parseados.forEach((sp, idx) => {
      if (sp.idExplicito !== undefined && porId.has(sp.idExplicito) && !usados.has(sp.idExplicito)) {
        resultado[idx] = porId.get(sp.idExplicito)!;
        usados.add(sp.idExplicito);
      }
    });
  }

  // 2. Pareamento por alta similaridade de conteúdo (suporta reordenação, inserção e remoção)
  const assinaturasAtuais = atuais.map((s) => {
    const { visiveis: vis } = ordenarBlocosVisualmente(s);
    return assinaturaSlide(vis.map((b) => ({ type: b.type, data: b.data as unknown as Record<string, unknown> })));
  });
  const assinaturasNovas = parseados.map((sp) =>
    assinaturaSlide(sp.blocos.filter((b) => !b.oculto).map((b) => ({ type: b.type, data: b.data }))),
  );

  const candidatos: Array<{ idxNovo: number; idxAtual: number; score: number }> = [];
  for (let i = 0; i < parseados.length; i += 1) {
    if (resultado[i]) continue;
    for (let j = 0; j < atuais.length; j += 1) {
      if (usados.has(atuais[j]!.id)) continue;
      const sim = similaridadeTexto(assinaturasNovas[i]!, assinaturasAtuais[j]!);
      if (sim >= 0.45) {
        const bonusPos = Math.max(0, 0.1 - Math.abs(i - j) * 0.02);
        candidatos.push({ idxNovo: i, idxAtual: j, score: sim + bonusPos });
      }
    }
  }
  candidatos.sort((a, b) => b.score - a.score);
  for (const c of candidatos) {
    if (resultado[c.idxNovo] || usados.has(atuais[c.idxAtual]!.id)) continue;
    resultado[c.idxNovo] = atuais[c.idxAtual]!;
    usados.add(atuais[c.idxAtual]!.id);
  }

  // 3. Fallback posicional para slides editados no mesmo índice
  for (let i = 0; i < parseados.length; i += 1) {
    if (resultado[i]) continue;
    if (i < atuais.length && !usados.has(atuais[i]!.id)) {
      resultado[i] = atuais[i]!;
      usados.add(atuais[i]!.id);
    }
  }

  return resultado;
}

/** Pareia blocos parseados contra blocos visíveis existentes no slide (Modo Limpo). */
function parearBlocosLimpo(visiveisAtuais: readonly Block[], parseados: readonly BlocoParseado[]): Array<Block | null> {
  const resultado: Array<Block | null> = Array.from({ length: parseados.length }, () => null);
  const usados = new Set<BlockId>();

  // 1. Por ID explícito se fornecido
  const porId = new Map(visiveisAtuais.map((b) => [b.id, b]));
  parseados.forEach((bp, idx) => {
    if (
      bp.idExplicito &&
      porId.has(bp.idExplicito) &&
      porId.get(bp.idExplicito)!.type === bp.type &&
      !usados.has(bp.idExplicito)
    ) {
      resultado[idx] = porId.get(bp.idExplicito)!;
      usados.add(bp.idExplicito);
    }
  });

  // 2. Por mesmo tipo + maior similaridade de texto
  const candidatos: Array<{ idxNovo: number; idxAtual: number; score: number }> = [];
  for (let i = 0; i < parseados.length; i += 1) {
    if (resultado[i]) continue;
    const bp = parseados[i]!;
    const txtNovo = assinaturaTextoBloco(bp.type, bp.data);
    for (let j = 0; j < visiveisAtuais.length; j += 1) {
      const ba = visiveisAtuais[j]!;
      if (usados.has(ba.id) || ba.type !== bp.type) continue;
      const txtAtual = assinaturaTextoBloco(ba.type, ba.data as unknown as Record<string, unknown>);
      const sim = similaridadeTexto(txtNovo, txtAtual);
      const bonusPos = Math.max(0, 0.15 - Math.abs(i - j) * 0.03);
      candidatos.push({ idxNovo: i, idxAtual: j, score: sim + bonusPos });
    }
  }
  candidatos.sort((a, b) => b.score - a.score);
  for (const c of candidatos) {
    if (resultado[c.idxNovo] || usados.has(visiveisAtuais[c.idxAtual]!.id)) continue;
    resultado[c.idxNovo] = visiveisAtuais[c.idxAtual]!;
    usados.add(visiveisAtuais[c.idxAtual]!.id);
  }

  return resultado;
}

/** Constrói grade padrão empilhada (`stack`) para um slide novo sem grade explícita. */
function gradePadraoParaBlocos(idsVisiveis: readonly BlockId[], blocos?: readonly Block[]): Grade {
  if (!idsVisiveis.length) return gradeVazia();
  const porId = blocos ? new Map(blocos.map((b) => [b.id, b.type])) : null;
  return {
    colunas: [1],
    linhas: idsVisiveis.map((id) => {
      const tipo = porId?.get(id);
      return tipo ? (PESO_INTRINSECO_BLOCO[tipo] ?? 1) : 1;
    }),
    areas: idsVisiveis.map((id) => [id]),
  };
}

/** Reconcilia um slide no Modo Limpo (preservador). */
function reconciliarSlideLimpo(anterior: Slide | null, parseado: SlideParseado, idSlide: number): Slide {
  const base: Slide = anterior
    ? clonar(anterior)
    : {
        id: idSlide,
        layout: 'stack',
        square: false,
        category: '',
        number: '',
        footer: '',
        blocks: [],
        grid: gradeVazia(),
      };

  const { visiveis: visiveisAntes, ocultos: ocultosAntes } = ordenarBlocosVisualmente(base);

  const pareados = parearBlocosLimpo(visiveisAntes, parseado.blocos);
  const idsUsados = new Set<BlockId>(base.blocks.map((b) => b.id));

  const novosVisiveis: Block[] = [];
  const idsMantidos = new Set<BlockId>();

  parseado.blocos.forEach((bp, idx) => {
    const match = pareados[idx];
    if (match) {
      idsMantidos.add(match.id);
      const dataMesclada = completarPadroes(match.type, mesclarDadosBlocoLimpo(match, bp.data));
      novosVisiveis.push({
        id: match.id,
        type: match.type,
        data: dataMesclada,
        ...(match.aparencia ? { aparencia: clonar(match.aparencia) } : {}),
        ...(match.pos ? { pos: clonar(match.pos) } : {}),
        ...(match.pinned !== undefined ? { pinned: match.pinned } : {}),
        ...(match.grupo !== undefined ? { grupo: match.grupo } : {}),
        ...(match.abreEspaco ? { abreEspaco: true } : {}),
      } as unknown as Block);
    } else {
      const idNovo = bp.idExplicito && !idsUsados.has(bp.idExplicito) ? bp.idExplicito : idLivre(idsUsados, bp.type);
      idsUsados.add(idNovo);
      const dataCompleta = completarPadroes(bp.type, clonar(bp.data));
      novosVisiveis.push({
        id: idNovo,
        type: bp.type,
        data: dataCompleta,
        ...(bp.aparencia ? { aparencia: clonar(bp.aparencia) } : {}),
      } as unknown as Block);
    }
  });

  // Reordenação bidirecional (Markdown → Palco) para blocos livres móveis (`pos` e `!pinned`)
  const moveisLivresAntes = visiveisAntes.filter((b) => idsMantidos.has(b.id) && b.pos && !b.pinned);
  const moveisLivresDepois = novosVisiveis.filter((b) => b.pos && !b.pinned);
  if (
    moveisLivresAntes.length === moveisLivresDepois.length &&
    moveisLivresAntes.some((b, idx) => b.id !== moveisLivresDepois[idx]!.id)
  ) {
    const slotsPos = moveisLivresAntes.map((b) => clonar(b.pos!));
    moveisLivresDepois.forEach((bloco, idx) => {
      bloco.pos = slotsPos[idx]!;
    });
  }

  // Atualiza grade preservando o layout do slide
  let novaGrade: Grade = clonar(base.grid);
  let blocosOcultos = clonar(ocultosAntes);

  // 1. Remove da grade os blocos visíveis que sumiram
  const removidos = visiveisAntes.filter((b) => !idsMantidos.has(b.id));
  for (const rem of removidos) {
    novaGrade = remover(novaGrade, rem.id);
    blocosOcultos = limparReferenciasAtividade(blocosOcultos, rem.id);
  }

  // 2. Insere na grade os blocos recém-adicionados (blocos livres com `pos` ficam fora da grade)
  const idsNaGradeAgora = new Set(ordemDeLeitura(novaGrade));
  novosVisiveis.forEach((bloco, idx) => {
    if (bloco.pos) return;
    if (!idsNaGradeAgora.has(bloco.id)) {
      const vizinho = idx > 0 ? novosVisiveis[idx - 1]!.id : null;
      const peso = PESO_INTRINSECO_BLOCO[bloco.type] ?? 1;
      if (idsNaGradeAgora.size === 0 && !novaGrade.vagas) {
        novaGrade = {
          colunas: [1],
          linhas: [peso],
          areas: [[bloco.id]],
          ...(novaGrade.rolagem || base.layout === 'coluna' ? { rolagem: true } : {}),
        };
      } else if (base.layout === 'stack' && !novaGrade.vagas?.length && novaGrade.colunas.length === 1) {
        novaGrade = inserirLinha(
          novaGrade,
          bloco.id,
          vizinho && idsNaGradeAgora.has(vizinho) ? vizinho : null,
          true,
          peso,
        );
      } else {
        novaGrade = inserirJunto(novaGrade, bloco.id, vizinho && idsNaGradeAgora.has(vizinho) ? vizinho : null, true);
      }
      idsNaGradeAgora.add(bloco.id);
    }
  });

  // 3. Se o usuário reordenou blocos visíveis na grade, redistribui pelas mesmas áreas
  const ordemAtualGrade = ordemDeLeitura(novaGrade);
  const ordemDesejada = novosVisiveis.filter((b) => !b.pos && idsNaGradeAgora.has(b.id)).map((b) => b.id);
  if (ordemAtualGrade.length === ordemDesejada.length && ordemAtualGrade.some((id, idx) => id !== ordemDesejada[idx])) {
    novaGrade = distribuir(novaGrade, ordemDesejada);
  }

  // Limpa referências de atividade para blocos removidos nos novosVisiveis também
  let blocosFinais: Block[] = [...novosVisiveis, ...blocosOcultos];
  for (const rem of removidos) {
    blocosFinais = limparReferenciasAtividade(blocosFinais, rem.id);
  }

  return {
    ...base,
    ...materialSemVinculosOrfaos(base.material, blocosFinais),
    id: idSlide,
    blocks: blocosFinais,
    grid: novaGrade,
  };
}

/** Reconcilia um slide no Modo Completo (aplica tudo que veio do Markdown). */
function reconciliarSlideCompleto(anterior: Slide | null, parseado: SlideParseado, idSlide: number): Slide {
  const antigosPorId = new Map((anterior?.blocks ?? []).map((b) => [b.id, b]));
  const idsUsados = new Set<BlockId>();
  const blocos: Block[] = [];
  const idsVisiveis: BlockId[] = [];

  for (const bp of parseado.blocos) {
    const id = bp.idExplicito && !idsUsados.has(bp.idExplicito) ? bp.idExplicito : idLivre(idsUsados, bp.type);
    idsUsados.add(id);

    let dataFinal = completarPadroes(bp.type, clonar(bp.data));
    const antigo = antigosPorId.get(id);
    if (antigo && antigo.type === bp.type) {
      const prevData = antigo.data as unknown as Record<string, unknown>;
      if (bp.type === 'caixa' && typeof prevData.titulo === 'string' && typeof dataFinal.titulo === 'string') {
        dataFinal.titulo = comQuebras(prevData.titulo, dataFinal.titulo);
      }
      if (
        bp.type === 'equacao' &&
        dataFinal.anotacoesEquacao &&
        typeof dataFinal.latex === 'string' &&
        typeof prevData.latex === 'string' &&
        dataFinal.latex !== prevData.latex
      ) {
        if (JSON.stringify(dataFinal.anotacoesEquacao) === JSON.stringify(prevData.anotacoesEquacao)) {
          dataFinal.anotacoesEquacao = reconciliarDocumentoAnotacoes(
            dataFinal.anotacoesEquacao as Parameters<typeof reconciliarDocumentoAnotacoes>[0],
            prevData.latex,
            dataFinal.latex,
          );
        }
      }
      if (bp.type === 'codigo') {
        dataFinal = reconciliarLinhasDestacadasCodigo(prevData, dataFinal).dados;
      }
      if (bp.type === 'caixa' && dataFinal.conteudo && prevData.conteudo && dataFinal.texto !== prevData.texto) {
        if (JSON.stringify(dataFinal.conteudo) === JSON.stringify(prevData.conteudo)) {
          delete dataFinal.conteudo;
        }
      }
    }

    blocos.push({
      id,
      type: bp.type,
      data: dataFinal,
      ...(bp.aparencia ? { aparencia: clonar(bp.aparencia) } : {}),
      ...(antigo?.pos ? { pos: clonar(antigo.pos) } : {}),
      ...(antigo?.pinned !== undefined ? { pinned: antigo.pinned } : {}),
      ...(antigo?.grupo !== undefined ? { grupo: antigo.grupo } : {}),
      ...(antigo?.abreEspaco ? { abreEspaco: true } : {}),
    } as unknown as Block);

    if (!bp.oculto) idsVisiveis.push(id);
  }

  const grid: Grade = parseado.grid
    ? clonar(parseado.grid)
    : anterior && !parseado.temDiretivaSlide
      ? clonar(anterior.grid)
      : gradePadraoParaBlocos(idsVisiveis, blocos);

  return {
    id: idSlide,
    layout: parseado.layout ?? anterior?.layout ?? 'stack',
    square: parseado.square ?? false,
    category: parseado.category ?? '',
    number: '',
    footer: parseado.footer ?? '',
    ...(parseado.credit !== undefined ? { credit: parseado.credit } : {}),
    ...(parseado.spacing !== undefined ? { spacing: parseado.spacing } : {}),
    ...(parseado.contentScale !== undefined ? { contentScale: parseado.contentScale } : {}),
    ...(parseado.autoFragment !== undefined ? { autoFragment: parseado.autoFragment } : {}),
    ...(parseado.semRotulos ? { semRotulos: true } : {}),
    ...(parseado.notes !== undefined ? { notes: parseado.notes } : {}),
    // O Markdown não mostra os comentários do Material do aluno: eles ficam como estão.
    ...materialSemVinculosOrfaos(anterior?.material && clonar(anterior.material), blocos),
    ...(parseado.hidden !== undefined ? { hidden: parseado.hidden } : {}),
    ...(parseado.marked !== undefined ? { marked: parseado.marked } : {}),
    ...(parseado.subslide ? { subslide: true } : {}),
    ...(parseado.secao !== undefined ? { secao: parseado.secao } : {}),
    ...(parseado.subsecao !== undefined ? { subsecao: parseado.subsecao } : {}),
    ...(parseado.referencias !== undefined ? { referencias: clonar(parseado.referencias) } : {}),
    ...(parseado.motion !== undefined ? { motion: clonar(parseado.motion) } : {}),
    ...(parseado.origem !== undefined ? { origem: clonar(parseado.origem) } : {}),
    ...(parseado.fundo !== undefined ? { fundo: clonar(parseado.fundo) } : {}),
    blocks: blocos,
    grid,
  };
}

/**
 * Reconcilia o texto Markdown editado contra `deckAtual`, devolvendo o novo `Deck`
 * validado e as `Operacao[]` mínimas prontas para `editor.aplicarTransacao(ops)`.
 */
export function reconciliarMarkdownNoDeck(
  deckAtual: Deck,
  markdown: string,
  opcoes: OpcoesReconciliacaoMarkdown,
): ResultadoReconciliacao {
  const parsed = parsearMarkdownEstendido(markdown, {
    modo: opcoes.modo,
    idioma: opcoes.idioma,
    arquivo: opcoes.arquivo,
  });

  if (!parsed.ok) {
    return { ok: false, diagnosticos: parsed.diagnosticos };
  }

  const completo = opcoes.modo === 'completo';
  const diagnosticos: DiagnosticoMarkdown[] = [...parsed.diagnosticos];

  // 1. Cabeçalho do deck
  let titulo = deckAtual.titulo;
  let metadados = deckAtual.metadados ? clonar(deckAtual.metadados) : undefined;
  let slideSize = deckAtual.slideSize ? clonar(deckAtual.slideSize) : undefined;
  let aparencia = deckAtual.aparencia ? clonar(deckAtual.aparencia) : undefined;

  if (completo && parsed.cabecalho.completo) {
    titulo = parsed.cabecalho.titulo ?? '';
    metadados = parsed.cabecalho.metadados ? clonar(parsed.cabecalho.metadados) : undefined;
    slideSize = parsed.cabecalho.slideSize ? clonar(parsed.cabecalho.slideSize) : undefined;
    aparencia = parsed.cabecalho.aparencia ? clonar(parsed.cabecalho.aparencia) : undefined;
  } else if (parsed.cabecalho.explicito) {
    if (parsed.cabecalho.titulo !== undefined) titulo = parsed.cabecalho.titulo;
    if (parsed.cabecalho.metadados) {
      metadados = { ...(metadados ?? {}), ...parsed.cabecalho.metadados };
    }
  }

  titulo = comQuebras(deckAtual.titulo, titulo);

  // 2. Pareamento e reconciliação dos slides
  const markdownTotalmenteVazio = markdown.trim() === '';
  const pareados = parearSlides(deckAtual.slides, parsed.slides, completo);
  const idsUsadosSlide = new Set<number>(deckAtual.slides.map((s) => s.id));
  const idsAtribuidos = new Set<number>();

  const novosSlides: Slide[] = markdownTotalmenteVazio
    ? [
        {
          id: deckAtual.slides[0]?.id ?? 1,
          layout: 'stack',
          square: false,
          category: '',
          number: '01',
          footer: '',
          blocks: [],
          grid: gradeVazia(),
        },
      ]
    : parsed.slides.map((sp, idx) => {
        const match = pareados[idx] ?? null;
        let idSlide: number;
        if (completo && sp.idExplicito !== undefined && !idsAtribuidos.has(sp.idExplicito)) {
          idSlide = sp.idExplicito;
        } else if (match && !idsAtribuidos.has(match.id)) {
          idSlide = match.id;
        } else {
          idSlide = proximoIdSlide(new Set([...idsUsadosSlide, ...idsAtribuidos]));
        }
        idsUsadosSlide.add(idSlide);
        idsAtribuidos.add(idSlide);

        const slide = completo
          ? reconciliarSlideCompleto(match, sp, idSlide)
          : reconciliarSlideLimpo(match, sp, idSlide);
        if (slide.blocks.length > 0 && !slide.category && !slide.blocks.some((b) => b.type === 'titulo')) {
          const primeiroTimeline = slide.blocks.find((b) => b.type === 'timeline');
          const fallback = primeiroTimeline
            ? opcoes.idioma === 'en-US'
              ? 'Timeline'
              : 'Linha do tempo'
            : titulo.trim() || `Slide ${idx + 1}`;
          slide.category = fallback;
        }
        return slide;
      });

  const deckFinal: Deck = {
    titulo,
    ...(metadados && Object.keys(metadados).length ? { metadados } : {}),
    slides: renumerar(novosSlides),
    ...(slideSize ? { slideSize } : {}),
    ...(aparencia && Object.keys(aparencia).length ? { aparencia } : {}),
    // O Markdown não carrega as configurações globais: elas ficam como estão.
    ...(deckAtual.config ? { config: clonar(deckAtual.config) } : {}),
  };

  // 3. Validação estrita do Deck final
  const validacao = validar(deckFinal);
  if (!validacao.ok) {
    return {
      ok: false,
      diagnosticos: [
        ...diagnosticos,
        ...validacao.erros.map((mensagem) => ({
          nivel: 'erro' as const,
          mensagem,
          ...(opcoes.arquivo ? { arquivo: opcoes.arquivo } : {}),
        })),
      ],
    };
  }

  // 4. Gera Operacao[] mínimas e confirma aplicação via transacao()
  let ops = diferenciarDecks(deckAtual, deckFinal);
  // `diferenciarBlocos` não compara `pos`/`pinned`; se houve mudança sem alterar
  // a ordem de `slide.blocks`, garante `replace-slide` para a transação refletir.
  const slidesAtuaisPorId = new Map(deckAtual.slides.map((s) => [s.id, s]));
  const slidesJaSubstituidos = new Set(
    ops
      .filter((o) => o.op === 'replace-slide' || o.op === 'insert-slide')
      .map((o) => (o.op === 'replace-slide' ? o.s : idDeSlide(o.slide.id))),
  );
  for (const slideFinal of deckFinal.slides) {
    const sId = idDeSlide(slideFinal.id);
    if (slidesJaSubstituidos.has(sId)) continue;
    const slideAntes = slidesAtuaisPorId.get(slideFinal.id);
    if (!slideAntes || slideAntes.blocks.length !== slideFinal.blocks.length) continue;
    const mudouPosOuPinned = slideFinal.blocks.some((b, idx) => {
      const ant = slideAntes.blocks[idx]!;
      return (
        JSON.stringify(ant.pos) !== JSON.stringify(b.pos) ||
        ant.pinned !== b.pinned ||
        ant.grupo !== b.grupo ||
        ant.abreEspaco !== b.abreEspaco
      );
    });
    if (mudouPosOuPinned) {
      ops = [
        ...ops.filter((o) => !('s' in o && o.s === sId)),
        { op: 'replace-slide', s: sId, slide: clonar(slideFinal) },
      ];
    }
  }
  if (ops.length > 0) {
    const teste = transacao(deckAtual, ops);
    if (!teste.ok) {
      return {
        ok: false,
        diagnosticos: [
          ...diagnosticos,
          {
            nivel: 'erro',
            mensagem: `Falha ao aplicar transação: ${teste.erro}`,
            ...(opcoes.arquivo ? { arquivo: opcoes.arquivo } : {}),
          },
        ],
      };
    }
    return { ok: true, deck: teste.deck, ops, diagnosticos };
  }

  return { ok: true, deck: deckFinal, ops, diagnosticos };
}
