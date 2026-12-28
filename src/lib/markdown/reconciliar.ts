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
import { idLivre, renumerar } from '../deck/editar.ts';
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
import { ajustarFormatacao } from '../blocos/titulo/texto.ts';
import { reconciliarDocumentoAnotacoes } from '../math/annotations/reconcile.ts';
import { reconciliarLinhasDestacadasCodigo } from '../blocos/codigo/modelo.ts';
import { limparReferenciasAtividade } from '../blocos/atividade/ligacao.ts';
import { transicionarModalidadeAtividade } from '../blocos/atividade/formatacao.ts';
import type { ModalidadeAtividade } from '../blocos/atividade/modelo.ts';
import { coresDaPaleta, type PaletaNomeadaDinamico } from '../blocos/dinamico/modelo.ts';
import type { Block, BlockId, BlockType, Slide } from '../types.ts';
import { emUmaLinha } from './serializar.ts';
import { parsearMarkdownEstendido } from './parsear.ts';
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

/** Texto resumido de um bloco para cálculo de similaridade no pareamento. */
function assinaturaTextoBloco(type: BlockType, data: Record<string, unknown>): string {
  switch (type) {
    case 'titulo':
      return `${String(data.titulo ?? '')} ${String(data.subtitulo ?? '')}`.trim();
    case 'texto':
      return String(data.texto ?? '').trim();
    case 'lista':
      return `${String(data.titulo ?? '')} ${Array.isArray(data.itens) ? data.itens.join(' ') : ''}`.trim();
    case 'equacao':
      return `${String(data.latex ?? '')} ${String(data.legenda ?? '')}`.trim();
    case 'codigo':
      return `${String(data.linguagem ?? '')} ${String(data.codigo ?? '')}`.trim();
    case 'tabela':
      return `${Array.isArray(data.cabecalhos) ? data.cabecalhos.join(' ') : ''}`.trim();
    case 'citacao':
      return `${String(data.texto ?? '')} ${String(data.fonte ?? '')}`.trim();
    case 'figura':
      return `${String(data.imagem ?? '')} ${String(data.tikz ?? '')} ${String(data.alt ?? '')}`.trim();
    case 'indicador':
      return `${String(data.valor ?? '')} ${String(data.legenda ?? '')}`.trim();
    case 'caixa':
      return `${String(data.titulo ?? '')} ${String(data.texto ?? '')}`.trim();
    case 'timeline':
      return Array.isArray(data.eventos)
        ? data.eventos.map((e) => String((e as Record<string, unknown>).titulo ?? '')).join(' ')
        : '';
    case 'video':
      return `${String(data.url ?? '')} ${String(data.legenda ?? '')}`.trim();
    case 'artigo':
    case 'grafos':
    case 'cena3d':
    case 'movimento':
      return String(data.titulo ?? '');
    case 'formas':
      return Array.isArray(data.formas)
        ? data.formas.map((f) => String((f as { base?: { rotulo?: string } }).base?.rotulo ?? '')).join(' ')
        : '';
    case 'relogio':
      return `${String(data.modo ?? '')} ${String(data.titulo ?? '')}`.trim();
    case 'comparacao':
      return `${String((data.inicial as Record<string, unknown> | undefined)?.imagem ?? '')} ${String((data.revelada as Record<string, unknown> | undefined)?.imagem ?? '')}`.trim();
    case 'dinamico':
      return `${String(data.titulo ?? '')} ${String(data.subtitulo ?? '')}`.trim();
    case 'dispositivo':
      return `${String(data.aparelho ?? '')} ${String(((data.telas as Record<string, unknown> | undefined)?.principal as Record<string, unknown> | undefined)?.imagem ?? '')}`.trim();
    case 'vazado':
      return String(data.texto ?? '').trim();
    case 'objeto3d':
      return String((data.modelo as Record<string, unknown> | undefined)?.arquivo ?? '').trim();
    case 'atividade':
      return `${String(data.titulo ?? '')} ${String(data.pergunta ?? '')}`.trim();
    case 'fonte':
      return String(data.codigo ?? '').trim();
  }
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

/** Texto que voltou igual em uma linha mantém as quebras originais. */
function comQuebras(anterior: string, novo: string): string {
  return /\n/.test(anterior) && emUmaLinha(anterior) === emUmaLinha(novo) ? anterior : novo;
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

/** Mescla dados editados no Modo Limpo preservando TODOS os campos ocultos do bloco original. */
function mesclarDadosBlocoLimpo(anterior: Block, novoData: Record<string, unknown>): Record<string, unknown> {
  const prev = clonar(anterior.data) as unknown as Record<string, unknown>;

  switch (anterior.type) {
    case 'titulo': {
      const proxTitulo =
        typeof novoData.titulo === 'string'
          ? comQuebras(String(prev.titulo ?? ''), novoData.titulo)
          : String(prev.titulo ?? '');
      const proxSub =
        typeof novoData.subtitulo === 'string' ? comQuebras(String(prev.subtitulo ?? ''), novoData.subtitulo) : '';
      const parcial: Record<string, unknown> = {
        titulo: proxTitulo,
        subtitulo: proxSub,
      };
      if (proxSub) delete prev.semSubtitulo;
      else if (prev.semSubtitulo) parcial.semSubtitulo = true;
      const ajustado = ajustarFormatacao(prev as { titulo: string; subtitulo: string }, parcial);
      return { ...prev, ...ajustado };
    }

    case 'texto':
      return { ...prev, texto: String(novoData.texto ?? '') };

    case 'lista': {
      const prox: Record<string, unknown> = {
        ...prev,
        titulo: String(novoData.titulo ?? ''),
        itens: Array.isArray(novoData.itens) ? novoData.itens : [],
      };
      if (novoData.ordenada) prox.ordenada = true;
      else delete prox.ordenada;
      if (Array.isArray(novoData.estrutura)) prox.estrutura = novoData.estrutura;
      return prox;
    }

    case 'equacao': {
      const latexAnterior = typeof prev.latex === 'string' ? prev.latex : '';
      const latexNovo = typeof novoData.latex === 'string' ? novoData.latex : latexAnterior;
      const prox: Record<string, unknown> = {
        ...prev,
        latex: latexNovo,
        legenda: String(novoData.legenda ?? ''),
      };
      if (prev.latex === undefined && typeof novoData.latex === 'string') {
        delete prox.numerador;
        delete prox.denominador;
        delete prox.resultado;
      }
      if (prev.anotacoesEquacao && latexNovo !== latexAnterior) {
        prox.anotacoesEquacao = reconciliarDocumentoAnotacoes(
          prev.anotacoesEquacao as Parameters<typeof reconciliarDocumentoAnotacoes>[0],
          latexAnterior,
          latexNovo,
        );
      }
      return prox;
    }

    case 'codigo': {
      const candidato: Record<string, unknown> = {
        ...prev,
        linguagem: String(novoData.linguagem ?? ''),
        codigo: String(novoData.codigo ?? ''),
      };
      return reconciliarLinhasDestacadasCodigo(prev, candidato).dados;
    }

    case 'tabela':
      return {
        ...prev,
        cabecalhos: Array.isArray(novoData.cabecalhos) ? novoData.cabecalhos : [],
        linhas: Array.isArray(novoData.linhas) ? novoData.linhas : [],
      };

    case 'citacao':
      return {
        ...prev,
        texto: String(novoData.texto ?? ''),
        fonte: String(novoData.fonte ?? ''),
      };

    case 'figura': {
      const prox = { ...prev };
      if (typeof novoData.tikz === 'string') {
        prox.tikz = novoData.tikz;
      } else {
        prox.imagem = String(novoData.imagem ?? '');
        prox.alt = String(novoData.alt ?? '');
        if (typeof novoData.legenda === 'string') prox.legenda = novoData.legenda;
        if (typeof novoData.fonte === 'string') prox.fonte = novoData.fonte;
      }
      return prox;
    }

    case 'indicador':
      return {
        ...prev,
        valor: String(novoData.valor ?? ''),
        unidade: String(novoData.unidade ?? ''),
        legenda: String(novoData.legenda ?? ''),
      };

    case 'caixa': {
      const prox: Record<string, unknown> = {
        ...prev,
        titulo: comQuebras(String(prev.titulo ?? ''), String(novoData.titulo ?? '')),
        texto: String(novoData.texto ?? ''),
        estilo: novoData.estilo ?? prev.estilo ?? 'normal',
      };
      if (Array.isArray(novoData.conteudo)) {
        prox.conteudo = novoData.conteudo;
      } else if (prox.texto !== String(prev.texto ?? '')) {
        delete prox.conteudo;
      }
      return prox;
    }

    case 'timeline': {
      const eventos = Array.isArray(novoData.eventos)
        ? novoData.eventos
        : Array.isArray(prev.eventos)
          ? prev.eventos
          : [];
      const maxDestaque = Math.max(0, eventos.length - 1);
      const destaquePrev = typeof prev.destaque === 'number' && Number.isInteger(prev.destaque) ? prev.destaque : 0;
      return {
        ...prev,
        eventos,
        destaque: Math.max(0, Math.min(destaquePrev, maxDestaque)),
      };
    }

    case 'artigo':
    case 'grafos':
    case 'cena3d':
    case 'formas':
    case 'movimento':
      return { ...prev, ...novoData };

    case 'relogio':
      return {
        ...prev,
        modo: novoData.modo === 'relogio' ? 'relogio' : 'cronometro',
        ...(novoData.titulo !== undefined ? { titulo: String(novoData.titulo) } : {}),
        ...(novoData.duracaoSegundos !== undefined ? { duracaoSegundos: Number(novoData.duracaoSegundos) } : {}),
        ...(novoData.mostrarSegundos !== undefined ? { mostrarSegundos: Boolean(novoData.mostrarSegundos) } : {}),
        ...(novoData.mostrarData !== undefined ? { mostrarData: Boolean(novoData.mostrarData) } : {}),
        ...(novoData.formato12h !== undefined ? { formato12h: Boolean(novoData.formato12h) } : {}),
      };

    case 'video':
      return {
        ...prev,
        url: String(novoData.url ?? prev.url ?? ''),
        ...(novoData.legenda !== undefined ? { legenda: String(novoData.legenda) } : {}),
        ...(novoData.poster !== undefined ? { poster: String(novoData.poster) } : {}),
        ...(novoData.loop !== undefined ? { loop: Boolean(novoData.loop) } : {}),
        ...(novoData.mudo !== undefined ? { mudo: Boolean(novoData.mudo) } : {}),
      };

    case 'comparacao': {
      const nIni = (novoData.inicial ?? {}) as Record<string, unknown>;
      const nRev = (novoData.revelada ?? {}) as Record<string, unknown>;
      const nRel = (novoData.revelacao ?? {}) as Record<string, unknown>;
      const pIni = (prev.inicial ?? {}) as Record<string, unknown>;
      const pRev = (prev.revelada ?? {}) as Record<string, unknown>;
      const pRel = (prev.revelacao ?? {}) as Record<string, unknown>;
      return {
        ...prev,
        inicial: {
          ...pIni,
          imagem: nIni.imagem ?? pIni.imagem,
          nome: nIni.nome ?? pIni.nome,
          descricao: nIni.descricao ?? pIni.descricao,
        },
        revelada: {
          ...pRev,
          imagem: nRev.imagem ?? pRev.imagem,
          nome: nRev.nome ?? pRev.nome,
          descricao: nRev.descricao ?? pRev.descricao,
        },
        revelacao: { ...pRel, ...nRel },
      };
    }

    case 'dinamico': {
      const prox = { ...prev };
      if (novoData.titulo !== undefined) prox.titulo = novoData.titulo;
      if (novoData.subtitulo !== undefined) prox.subtitulo = novoData.subtitulo;
      if (novoData.estilo !== undefined) prox.estilo = novoData.estilo;
      if (novoData.alinhamento !== undefined) prox.alinhamento = novoData.alinhamento;
      if (novoData.paleta !== undefined && novoData.paleta !== prev.paleta) {
        prox.paleta = novoData.paleta;
        if (novoData.paleta !== 'custom') {
          prox.cores = coresDaPaleta(novoData.paleta as PaletaNomeadaDinamico);
        }
      }
      return prox;
    }

    case 'dispositivo': {
      const prox = { ...prev };
      for (const k of ['aparelho', 'orientacao', 'cor', 'fundo'] as const) {
        if (novoData[k] !== undefined) prox[k] = novoData[k];
      }
      const pTelas = clonar(prev.telas ?? {}) as Record<string, Record<string, unknown>>;
      const nTelas = (novoData.telas ?? {}) as Record<string, Record<string, unknown>>;
      if (nTelas.principal) {
        pTelas.principal = {
          ...(pTelas.principal ?? {}),
          imagem: nTelas.principal.imagem ?? '',
          alt: nTelas.principal.alt ?? '',
        };
      }
      if (nTelas.secundaria?.imagem) {
        pTelas.secundaria = {
          ...(pTelas.secundaria ?? { alt: '', ajuste: 'preencher' }),
          imagem: nTelas.secundaria.imagem,
        };
      }
      prox.telas = pTelas;
      return prox;
    }

    case 'vazado': {
      const prox = { ...prev };
      if (novoData.texto !== undefined) prox.texto = novoData.texto;
      const pFundo = clonar(prev.fundo ?? {}) as Record<string, unknown>;
      const nFundo = (novoData.fundo ?? {}) as Record<string, unknown>;
      if (nFundo.tipo !== undefined) pFundo.tipo = nFundo.tipo;
      if (nFundo.cor !== undefined) pFundo.cor = nFundo.cor;
      if (nFundo.imagem !== undefined) pFundo.imagem = nFundo.imagem;
      if (nFundo.gradiente && typeof nFundo.gradiente === 'object') {
        const pg = (pFundo.gradiente ?? {}) as Record<string, unknown>;
        const ng = nFundo.gradiente as Record<string, unknown>;
        pFundo.gradiente = { ...pg, inicio: ng.inicio ?? pg.inicio, fim: ng.fim ?? pg.fim };
      }
      prox.fundo = pFundo;
      const pVis = clonar(prev.visual ?? {}) as Record<string, unknown>;
      const nVis = (novoData.visual ?? {}) as Record<string, unknown>;
      if (nVis.alinhamento !== undefined) pVis.alinhamento = nVis.alinhamento;
      prox.visual = pVis;
      return prox;
    }

    case 'objeto3d': {
      const prox = { ...prev };
      const pMod = clonar(prev.modelo ?? {}) as Record<string, unknown>;
      const nMod = (novoData.modelo ?? {}) as Record<string, unknown>;
      if (nMod.arquivo !== undefined) pMod.arquivo = nMod.arquivo;
      if (nMod.nome !== undefined) pMod.nome = nMod.nome;
      if (nMod.escala !== undefined) pMod.escala = nMod.escala;
      prox.modelo = pMod;
      const pCred = clonar(prev.credito ?? {}) as Record<string, unknown>;
      const nCred = (novoData.credito ?? {}) as Record<string, unknown>;
      for (const k of ['autor', 'licenca', 'fonte'] as const) if (nCred[k] !== undefined) pCred[k] = nCred[k];
      prox.credito = pCred;
      return prox;
    }

    case 'atividade': {
      const prox = { ...prev };
      // Trocar o tipo no Markdown descarta o que o novo tipo não aceita (alternativas, gabarito…).
      if (novoData.modalidade !== undefined) {
        const troca = transicionarModalidadeAtividade(anterior.data, novoData.modalidade as ModalidadeAtividade);
        for (const k of troca?.unset ?? []) delete prox[k];
      }
      for (const k of ['modalidade', 'titulo', 'pergunta', 'opcoes', 'indiceCorreto', 'gabarito'] as const) {
        if (novoData[k] !== undefined) prox[k] = novoData[k];
      }
      return prox;
    }

    case 'fonte':
      return { ...prev, codigo: String(novoData.codigo ?? '') };
  }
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
      return JSON.stringify(ant.pos) !== JSON.stringify(b.pos) || ant.pinned !== b.pinned || ant.grupo !== b.grupo || ant.abreEspaco !== b.abreEspaco;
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
