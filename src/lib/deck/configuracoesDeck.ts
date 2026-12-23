// Configurações globais da apresentação (salvas em `cabecalho.cfg` do `deck.ndjson`).
// Cada apresentação é isolada: mudar tema, transições, entorno, cronômetro ou
// preferências de execução em uma apresentação nunca interfere nas demais.
//
// Puro, sem Svelte e sem DOM: roda no Node (`ndjson.test.mjs`).

import {
  DEFAULT_ANIMATION_SETTINGS,
  TRANSITIONS,
  clampMotionSpeed,
  normalizeAnimationSettings,
  type SlideAnimationSettings,
  type SlideTransition,
} from '../slides/presentationMotionConfig.ts';
import { ZOOM_DEFAULT, ZOOM_MAX, ZOOM_MIN } from '../zoom/zoomLimits.ts';

export type TemaDoDeck = 'light' | 'dark' | 'system';
export type PosicaoImagemEntorno = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type ProporcaoApresentacao = 'tela' | 'slide';

export interface EntornoDoDeck {
  intensidade?: number;
  imagem?: string | null;
  tamanhoImagem?: number;
  opacidadeImagem?: number;
  posicaoImagem?: PosicaoImagemEntorno;
}

export interface CronometroDoDeck {
  ativo?: boolean;
  avancarAuto?: boolean;
  segundos?: number;
  modo?: 'duration' | 'end-time';
  horarioFim?: string;
}

export interface ExecucaoCodigoDoDeck {
  remota?: boolean;
  unkernel?: boolean;
  distroUrl?: string;
}

export interface ConfiguracoesDoDeck {
  tema?: TemaDoDeck;
  acento?: string;
  escalaConteudo?: number;
  alturaAcompanha?: boolean;
  conteudoPodePassar?: boolean;
  transicao?: SlideTransition;
  velocidadeTransicao?: number;
  animacao?: SlideAnimationSettings;
  entorno?: EntornoDoDeck;
  proporcao?: ProporcaoApresentacao;
  rolarAntesDeAvancar?: boolean;
  mostrarContador?: boolean;
  mostrarRotulos?: boolean;
  entropia?: boolean;
  cronometro?: CronometroDoDeck;
  execucaoCodigo?: ExecucaoCodigoDoDeck;
  autoEmbed?: boolean;
  pdfNormalizarZoom?: boolean;
}

export const CONFIG_DECK_PADRAO = {
  tema: 'light' as TemaDoDeck,
  acento: 'petroleo',
  escalaConteudo: ZOOM_DEFAULT,
  alturaAcompanha: true,
  conteudoPodePassar: false,
  transicao: 'fade' as SlideTransition,
  velocidadeTransicao: 1,
  animacao: DEFAULT_ANIMATION_SETTINGS,
  entorno: {
    intensidade: 100,
    imagem: null as string | null,
    tamanhoImagem: 12,
    opacidadeImagem: 25,
    posicaoImagem: 'top-right' as PosicaoImagemEntorno,
  },
  proporcao: 'tela' as ProporcaoApresentacao,
  rolarAntesDeAvancar: false,
  mostrarContador: true,
  mostrarRotulos: false,
  entropia: true,
  cronometro: {
    ativo: false,
    avancarAuto: false,
    segundos: 300,
    modo: 'duration' as 'duration' | 'end-time',
    horarioFim: '17:00',
  },
  execucaoCodigo: {
    remota: false,
    unkernel: false,
    distroUrl: '',
  },
  autoEmbed: true,
  pdfNormalizarZoom: true,
} as const;

const TRANSICOES_VALIDAS = new Set<string>(TRANSITIONS.map((t) => t.id));
const POSICOES_ENTORNO = new Set<string>(['top-left', 'top-right', 'bottom-left', 'bottom-right']);
const PROPORCOES_VALIDAS = new Set<string>(['tela', 'slide']);

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

/** Valida `cabecalho.cfg` na leitura estrita do `deck.ndjson`. */
export function erroDasConfiguracoesDoDeck(valor: unknown): string | null {
  if (!ehObjeto(valor)) return 'Linha 1: cfg precisa ser um objeto.';
  if (valor.tema !== undefined && valor.tema !== 'light' && valor.tema !== 'dark' && valor.tema !== 'system') {
    return 'Linha 1: cfg.tema inválido.';
  }
  if (valor.acento !== undefined && typeof valor.acento !== 'string') {
    return 'Linha 1: cfg.acento precisa ser texto.';
  }
  if (
    valor.escalaConteudo !== undefined &&
    (typeof valor.escalaConteudo !== 'number' ||
      !Number.isFinite(valor.escalaConteudo) ||
      valor.escalaConteudo < ZOOM_MIN ||
      valor.escalaConteudo > ZOOM_MAX)
  ) {
    return 'Linha 1: cfg.escalaConteudo fora da faixa.';
  }
  if (
    valor.transicao !== undefined &&
    (typeof valor.transicao !== 'string' || !TRANSICOES_VALIDAS.has(valor.transicao))
  ) {
    return 'Linha 1: cfg.transicao inválida.';
  }
  if (
    valor.velocidadeTransicao !== undefined &&
    (typeof valor.velocidadeTransicao !== 'number' || !Number.isFinite(valor.velocidadeTransicao))
  ) {
    return 'Linha 1: cfg.velocidadeTransicao precisa ser número.';
  }
  if (valor.animacao !== undefined && !ehObjeto(valor.animacao)) {
    return 'Linha 1: cfg.animacao precisa ser objeto.';
  }
  if (valor.entorno !== undefined) {
    if (!ehObjeto(valor.entorno)) return 'Linha 1: cfg.entorno precisa ser objeto.';
    if (
      valor.entorno.posicaoImagem !== undefined &&
      (typeof valor.entorno.posicaoImagem !== 'string' || !POSICOES_ENTORNO.has(valor.entorno.posicaoImagem))
    ) {
      return 'Linha 1: cfg.entorno.posicaoImagem inválida.';
    }
  }
  if (
    valor.proporcao !== undefined &&
    (typeof valor.proporcao !== 'string' || !PROPORCOES_VALIDAS.has(valor.proporcao))
  ) {
    return 'Linha 1: cfg.proporcao inválida.';
  }
  if (valor.cronometro !== undefined && !ehObjeto(valor.cronometro)) {
    return 'Linha 1: cfg.cronometro precisa ser objeto.';
  }
  if (valor.execucaoCodigo !== undefined && !ehObjeto(valor.execucaoCodigo)) {
    return 'Linha 1: cfg.execucaoCodigo precisa ser objeto.';
  }
  return null;
}

/**
 * Remove campos iguais ao padrão antes de gravar `cabecalho.cfg` no `deck.ndjson`.
 * Devolve `undefined` quando tudo está no padrão (arquivos enxutos e compatíveis).
 */
export function configuracoesDoDeckNoArquivo(cfg?: ConfiguracoesDoDeck): ConfiguracoesDoDeck | undefined {
  if (!cfg) return undefined;
  const saida: ConfiguracoesDoDeck = {};

  if (cfg.tema && cfg.tema !== CONFIG_DECK_PADRAO.tema) saida.tema = cfg.tema;
  if (cfg.acento && cfg.acento !== CONFIG_DECK_PADRAO.acento) saida.acento = cfg.acento;
  if (cfg.escalaConteudo !== undefined && cfg.escalaConteudo !== CONFIG_DECK_PADRAO.escalaConteudo) {
    saida.escalaConteudo = cfg.escalaConteudo;
  }
  if (cfg.alturaAcompanha !== undefined && cfg.alturaAcompanha !== CONFIG_DECK_PADRAO.alturaAcompanha) {
    saida.alturaAcompanha = cfg.alturaAcompanha;
  }
  if (cfg.conteudoPodePassar !== undefined && cfg.conteudoPodePassar !== CONFIG_DECK_PADRAO.conteudoPodePassar) {
    saida.conteudoPodePassar = cfg.conteudoPodePassar;
  }
  if (cfg.transicao && cfg.transicao !== CONFIG_DECK_PADRAO.transicao) saida.transicao = cfg.transicao;
  if (cfg.velocidadeTransicao !== undefined) {
    const vel = clampMotionSpeed(cfg.velocidadeTransicao);
    if (vel !== CONFIG_DECK_PADRAO.velocidadeTransicao) saida.velocidadeTransicao = vel;
  }
  if (cfg.animacao) {
    const norm = normalizeAnimationSettings(cfg.animacao);
    if (JSON.stringify(norm) !== JSON.stringify(CONFIG_DECK_PADRAO.animacao)) {
      saida.animacao = norm;
    }
  }
  if (cfg.entorno) {
    const e: EntornoDoDeck = {};
    if (cfg.entorno.intensidade !== undefined && cfg.entorno.intensidade !== CONFIG_DECK_PADRAO.entorno.intensidade) {
      e.intensidade = cfg.entorno.intensidade;
    }
    if (cfg.entorno.imagem) e.imagem = cfg.entorno.imagem;
    if (
      cfg.entorno.tamanhoImagem !== undefined &&
      cfg.entorno.tamanhoImagem !== CONFIG_DECK_PADRAO.entorno.tamanhoImagem
    ) {
      e.tamanhoImagem = cfg.entorno.tamanhoImagem;
    }
    if (
      cfg.entorno.opacidadeImagem !== undefined &&
      cfg.entorno.opacidadeImagem !== CONFIG_DECK_PADRAO.entorno.opacidadeImagem
    ) {
      e.opacidadeImagem = cfg.entorno.opacidadeImagem;
    }
    if (cfg.entorno.posicaoImagem && cfg.entorno.posicaoImagem !== CONFIG_DECK_PADRAO.entorno.posicaoImagem) {
      e.posicaoImagem = cfg.entorno.posicaoImagem;
    }
    if (Object.keys(e).length > 0) saida.entorno = e;
  }
  if (cfg.proporcao && cfg.proporcao !== CONFIG_DECK_PADRAO.proporcao) saida.proporcao = cfg.proporcao;
  if (cfg.rolarAntesDeAvancar !== undefined && cfg.rolarAntesDeAvancar !== CONFIG_DECK_PADRAO.rolarAntesDeAvancar) {
    saida.rolarAntesDeAvancar = cfg.rolarAntesDeAvancar;
  }
  if (cfg.mostrarContador !== undefined && cfg.mostrarContador !== CONFIG_DECK_PADRAO.mostrarContador) {
    saida.mostrarContador = cfg.mostrarContador;
  }
  if (cfg.mostrarRotulos !== undefined && cfg.mostrarRotulos !== CONFIG_DECK_PADRAO.mostrarRotulos) {
    saida.mostrarRotulos = cfg.mostrarRotulos;
  }
  if (cfg.entropia !== undefined && cfg.entropia !== CONFIG_DECK_PADRAO.entropia) {
    saida.entropia = cfg.entropia;
  }
  if (cfg.cronometro) {
    const c: CronometroDoDeck = {};
    if (cfg.cronometro.ativo !== undefined && cfg.cronometro.ativo !== CONFIG_DECK_PADRAO.cronometro.ativo) {
      c.ativo = cfg.cronometro.ativo;
    }
    if (
      cfg.cronometro.avancarAuto !== undefined &&
      cfg.cronometro.avancarAuto !== CONFIG_DECK_PADRAO.cronometro.avancarAuto
    ) {
      c.avancarAuto = cfg.cronometro.avancarAuto;
    }
    if (cfg.cronometro.segundos !== undefined && cfg.cronometro.segundos !== CONFIG_DECK_PADRAO.cronometro.segundos) {
      c.segundos = cfg.cronometro.segundos;
    }
    if (cfg.cronometro.modo && cfg.cronometro.modo !== CONFIG_DECK_PADRAO.cronometro.modo) {
      c.modo = cfg.cronometro.modo;
    }
    if (cfg.cronometro.horarioFim && cfg.cronometro.horarioFim !== CONFIG_DECK_PADRAO.cronometro.horarioFim) {
      c.horarioFim = cfg.cronometro.horarioFim;
    }
    if (Object.keys(c).length > 0) saida.cronometro = c;
  }
  if (cfg.execucaoCodigo) {
    const ex: ExecucaoCodigoDoDeck = {};
    if (
      cfg.execucaoCodigo.remota !== undefined &&
      cfg.execucaoCodigo.remota !== CONFIG_DECK_PADRAO.execucaoCodigo.remota
    ) {
      ex.remota = cfg.execucaoCodigo.remota;
    }
    if (
      cfg.execucaoCodigo.unkernel !== undefined &&
      cfg.execucaoCodigo.unkernel !== CONFIG_DECK_PADRAO.execucaoCodigo.unkernel
    ) {
      ex.unkernel = cfg.execucaoCodigo.unkernel;
    }
    if (cfg.execucaoCodigo.distroUrl && cfg.execucaoCodigo.distroUrl !== CONFIG_DECK_PADRAO.execucaoCodigo.distroUrl) {
      ex.distroUrl = cfg.execucaoCodigo.distroUrl;
    }
    if (Object.keys(ex).length > 0) saida.execucaoCodigo = ex;
  }
  if (cfg.autoEmbed !== undefined && cfg.autoEmbed !== CONFIG_DECK_PADRAO.autoEmbed) {
    saida.autoEmbed = cfg.autoEmbed;
  }
  if (cfg.pdfNormalizarZoom !== undefined && cfg.pdfNormalizarZoom !== CONFIG_DECK_PADRAO.pdfNormalizarZoom) {
    saida.pdfNormalizarZoom = cfg.pdfNormalizarZoom;
  }

  return Object.keys(saida).length > 0 ? saida : undefined;
}
