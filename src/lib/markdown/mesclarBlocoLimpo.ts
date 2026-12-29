import { transicionarModalidadeAtividade } from '../blocos/atividade/formatacao.ts';
import type { ModalidadeAtividade } from '../blocos/atividade/modelo.ts';
import { reconciliarLinhasDestacadasCodigo } from '../blocos/codigo/modelo.ts';
import { coresDaPaleta, type PaletaNomeadaDinamico } from '../blocos/dinamico/modelo.ts';
import { ajustarFormatacao } from '../blocos/titulo/texto.ts';
import { reconciliarDocumentoAnotacoes } from '../math/annotations/reconcile.ts';
import type { Block, BlockType } from '../types.ts';
import { emUmaLinha } from './serializar.ts';

type Dados = Record<string, unknown>;
type MescladorLimpo = (prev: Dados, novoData: Dados, anterior: Block) => Dados;

const clonar = <T>(valor: T): T => JSON.parse(JSON.stringify(valor)) as T;

/** Texto que voltou igual em uma linha mantém as quebras originais. */
export function comQuebras(anterior: string, novo: string): string {
  return /\n/.test(anterior) && emUmaLinha(anterior) === emUmaLinha(novo) ? anterior : novo;
}

const ASSINATURAS_BLOCO: Record<BlockType, (data: Dados) => string> = {
  titulo: (d) => `${String(d.titulo ?? '')} ${String(d.subtitulo ?? '')}`.trim(),
  texto: (d) => String(d.texto ?? '').trim(),
  lista: (d) => `${String(d.titulo ?? '')} ${Array.isArray(d.itens) ? d.itens.join(' ') : ''}`.trim(),
  equacao: (d) => `${String(d.latex ?? '')} ${String(d.legenda ?? '')}`.trim(),
  codigo: (d) => `${String(d.linguagem ?? '')} ${String(d.codigo ?? '')}`.trim(),
  tabela: (d) => `${Array.isArray(d.cabecalhos) ? d.cabecalhos.join(' ') : ''}`.trim(),
  citacao: (d) => `${String(d.texto ?? '')} ${String(d.fonte ?? '')}`.trim(),
  figura: (d) => `${String(d.imagem ?? '')} ${String(d.tikz ?? '')} ${String(d.alt ?? '')}`.trim(),
  indicador: (d) => `${String(d.valor ?? '')} ${String(d.legenda ?? '')}`.trim(),
  caixa: (d) => `${String(d.titulo ?? '')} ${String(d.texto ?? '')}`.trim(),
  timeline: (d) =>
    Array.isArray(d.eventos) ? d.eventos.map((e) => String((e as Dados).titulo ?? '')).join(' ') : '',
  video: (d) => `${String(d.url ?? '')} ${String(d.legenda ?? '')}`.trim(),
  artigo: (d) => String(d.titulo ?? ''),
  grafos: (d) => String(d.titulo ?? ''),
  cena3d: (d) => String(d.titulo ?? ''),
  movimento: (d) => String(d.titulo ?? ''),
  formas: (d) =>
    Array.isArray(d.formas)
      ? d.formas.map((f) => String((f as { base?: { rotulo?: string } }).base?.rotulo ?? '')).join(' ')
      : '',
  relogio: (d) => `${String(d.modo ?? '')} ${String(d.titulo ?? '')}`.trim(),
  comparacao: (d) =>
    `${String((d.inicial as Dados | undefined)?.imagem ?? '')} ${String((d.revelada as Dados | undefined)?.imagem ?? '')}`.trim(),
  dinamico: (d) => `${String(d.titulo ?? '')} ${String(d.subtitulo ?? '')}`.trim(),
  dispositivo: (d) =>
    `${String(d.aparelho ?? '')} ${String(((d.telas as Dados | undefined)?.principal as Dados | undefined)?.imagem ?? '')}`.trim(),
  vazado: (d) => String(d.texto ?? '').trim(),
  objeto3d: (d) => String((d.modelo as Dados | undefined)?.arquivo ?? '').trim(),
  atividade: (d) => `${String(d.titulo ?? '')} ${String(d.pergunta ?? '')}`.trim(),
  fonte: (d) => String(d.codigo ?? '').trim(),
};

/** Texto resumido de um bloco para cálculo de similaridade no pareamento. */
export function assinaturaTextoBloco(type: BlockType, data: Dados): string {
  return ASSINATURAS_BLOCO[type](data);
}

const mesclarDireto: MescladorLimpo = (prev, novoData) => ({ ...prev, ...novoData });

const MESCLADORES_LIMPO: Record<BlockType, MescladorLimpo> = {
  titulo(prev, novoData) {
    const proxTitulo =
      typeof novoData.titulo === 'string'
        ? comQuebras(String(prev.titulo ?? ''), novoData.titulo)
        : String(prev.titulo ?? '');
    const proxSub =
      typeof novoData.subtitulo === 'string' ? comQuebras(String(prev.subtitulo ?? ''), novoData.subtitulo) : '';
    const parcial: Dados = { titulo: proxTitulo, subtitulo: proxSub };
    if (proxSub) delete prev.semSubtitulo;
    else if (prev.semSubtitulo) parcial.semSubtitulo = true;
    const ajustado = ajustarFormatacao(prev as { titulo: string; subtitulo: string }, parcial);
    return { ...prev, ...ajustado };
  },

  texto: (prev, novoData) => ({ ...prev, texto: String(novoData.texto ?? '') }),

  lista(prev, novoData) {
    const prox: Dados = {
      ...prev,
      titulo: String(novoData.titulo ?? ''),
      itens: Array.isArray(novoData.itens) ? novoData.itens : [],
    };
    if (novoData.ordenada) prox.ordenada = true;
    else delete prox.ordenada;
    if (Array.isArray(novoData.estrutura)) prox.estrutura = novoData.estrutura;
    return prox;
  },

  equacao(prev, novoData) {
    const latexAnterior = typeof prev.latex === 'string' ? prev.latex : '';
    const latexNovo = typeof novoData.latex === 'string' ? novoData.latex : latexAnterior;
    const prox: Dados = {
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
  },

  codigo(prev, novoData) {
    const candidato: Dados = {
      ...prev,
      linguagem: String(novoData.linguagem ?? ''),
      codigo: String(novoData.codigo ?? ''),
    };
    return reconciliarLinhasDestacadasCodigo(prev, candidato).dados;
  },

  tabela: (prev, novoData) => ({
    ...prev,
    cabecalhos: Array.isArray(novoData.cabecalhos) ? novoData.cabecalhos : [],
    linhas: Array.isArray(novoData.linhas) ? novoData.linhas : [],
  }),

  citacao: (prev, novoData) => ({
    ...prev,
    texto: String(novoData.texto ?? ''),
    fonte: String(novoData.fonte ?? ''),
  }),

  figura(prev, novoData) {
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
  },

  indicador: (prev, novoData) => ({
    ...prev,
    valor: String(novoData.valor ?? ''),
    unidade: String(novoData.unidade ?? ''),
    legenda: String(novoData.legenda ?? ''),
  }),

  caixa(prev, novoData) {
    const prox: Dados = {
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
  },

  timeline(prev, novoData) {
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
  },

  artigo: mesclarDireto,
  grafos: mesclarDireto,
  cena3d: mesclarDireto,
  formas: mesclarDireto,
  movimento: mesclarDireto,

  relogio: (prev, novoData) => ({
    ...prev,
    modo: novoData.modo === 'relogio' ? 'relogio' : 'cronometro',
    ...(novoData.titulo !== undefined ? { titulo: String(novoData.titulo) } : {}),
    ...(novoData.duracaoSegundos !== undefined ? { duracaoSegundos: Number(novoData.duracaoSegundos) } : {}),
    ...(novoData.mostrarSegundos !== undefined ? { mostrarSegundos: Boolean(novoData.mostrarSegundos) } : {}),
    ...(novoData.mostrarData !== undefined ? { mostrarData: Boolean(novoData.mostrarData) } : {}),
    ...(novoData.formato12h !== undefined ? { formato12h: Boolean(novoData.formato12h) } : {}),
  }),

  video: (prev, novoData) => ({
    ...prev,
    url: String(novoData.url ?? prev.url ?? ''),
    ...(novoData.legenda !== undefined ? { legenda: String(novoData.legenda) } : {}),
    ...(novoData.poster !== undefined ? { poster: String(novoData.poster) } : {}),
    ...(novoData.loop !== undefined ? { loop: Boolean(novoData.loop) } : {}),
    ...(novoData.mudo !== undefined ? { mudo: Boolean(novoData.mudo) } : {}),
  }),

  comparacao(prev, novoData) {
    const nIni = (novoData.inicial ?? {}) as Dados;
    const nRev = (novoData.revelada ?? {}) as Dados;
    const nRel = (novoData.revelacao ?? {}) as Dados;
    const pIni = (prev.inicial ?? {}) as Dados;
    const pRev = (prev.revelada ?? {}) as Dados;
    const pRel = (prev.revelacao ?? {}) as Dados;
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
  },

  dinamico(prev, novoData) {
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
  },

  dispositivo(prev, novoData) {
    const prox = { ...prev };
    for (const k of ['aparelho', 'orientacao', 'cor', 'fundo'] as const) {
      if (novoData[k] !== undefined) prox[k] = novoData[k];
    }
    const pTelas = clonar(prev.telas ?? {}) as Record<string, Dados>;
    const nTelas = (novoData.telas ?? {}) as Record<string, Dados>;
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
  },

  vazado(prev, novoData) {
    const prox = { ...prev };
    if (novoData.texto !== undefined) prox.texto = novoData.texto;
    const pFundo = clonar(prev.fundo ?? {}) as Dados;
    const nFundo = (novoData.fundo ?? {}) as Dados;
    if (nFundo.tipo !== undefined) pFundo.tipo = nFundo.tipo;
    if (nFundo.cor !== undefined) pFundo.cor = nFundo.cor;
    if (nFundo.imagem !== undefined) pFundo.imagem = nFundo.imagem;
    if (nFundo.gradiente && typeof nFundo.gradiente === 'object') {
      const pg = (pFundo.gradiente ?? {}) as Dados;
      const ng = nFundo.gradiente as Dados;
      pFundo.gradiente = { ...pg, inicio: ng.inicio ?? pg.inicio, fim: ng.fim ?? pg.fim };
    }
    prox.fundo = pFundo;
    const pVis = clonar(prev.visual ?? {}) as Dados;
    const nVis = (novoData.visual ?? {}) as Dados;
    if (nVis.alinhamento !== undefined) pVis.alinhamento = nVis.alinhamento;
    prox.visual = pVis;
    return prox;
  },

  objeto3d(prev, novoData) {
    const prox = { ...prev };
    const pMod = clonar(prev.modelo ?? {}) as Dados;
    const nMod = (novoData.modelo ?? {}) as Dados;
    if (nMod.arquivo !== undefined) pMod.arquivo = nMod.arquivo;
    if (nMod.nome !== undefined) pMod.nome = nMod.nome;
    if (nMod.escala !== undefined) pMod.escala = nMod.escala;
    prox.modelo = pMod;
    const pCred = clonar(prev.credito ?? {}) as Dados;
    const nCred = (novoData.credito ?? {}) as Dados;
    for (const k of ['autor', 'licenca', 'fonte'] as const) if (nCred[k] !== undefined) pCred[k] = nCred[k];
    prox.credito = pCred;
    return prox;
  },

  atividade(prev, novoData, anterior) {
    const prox = { ...prev };
    // Trocar o tipo no Markdown descarta o que o novo tipo não aceita (alternativas, gabarito…).
    if (novoData.modalidade !== undefined && anterior.type === 'atividade') {
      const troca = transicionarModalidadeAtividade(anterior.data, novoData.modalidade as ModalidadeAtividade);
      for (const k of troca?.unset ?? []) delete prox[k];
    }
    for (const k of ['modalidade', 'titulo', 'pergunta', 'opcoes', 'indiceCorreto', 'gabarito'] as const) {
      if (novoData[k] !== undefined) prox[k] = novoData[k];
    }
    return prox;
  },

  fonte: (prev, novoData) => ({ ...prev, codigo: String(novoData.codigo ?? '') }),
};

/** Mescla dados editados no Modo Limpo preservando TODOS os campos ocultos do bloco original. */
export function mesclarDadosBlocoLimpo(anterior: Block, novoData: Dados): Dados {
  const prev = clonar(anterior.data) as unknown as Dados;
  return MESCLADORES_LIMPO[anterior.type](prev, novoData, anterior);
}
