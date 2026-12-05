import { ZOOM_DEFAULT, ZOOM_MAX, ZOOM_MIN, clampZoom } from '../zoom/zoomLimits.ts';
import { armazenamentoLocal, type Armazenamento } from '../windows/armazenamento.ts';
import type { SlideDimensionUnit } from '../presentation/slideDimensions';

const KEY = 'nuwell-novo-frontend:editor-view-preferences';
const LEGACY_CONTENT_SCALE_KEY = 'nuwellContentScale';
export const MAX_TIMER_SECONDS = 2 * 60 * 60;
const VERSION = 1;

/**
 * Cores selecionáveis de destaque — as mesmas opções do nuwell-frontend
 * (`src/theme/index.ts` → `html[data-accent]`). `petroleo` é a cor nativa e o
 * padrão do editor: fica na lista para a seção abrir com ele marcado e para
 * poder voltar a ele. `amostra` é o `deep` de cada escala, usado no cabeçalho
 * e nas ações; no padrão, a amostra é a própria escala base (`--accent`).
 */
export const ACENTO_OPCOES = [
  { value: 'petroleo', rotulo: 'Padrão', amostra: '#356fd1' },
  { value: 'blue', rotulo: 'Azul', amostra: '#326fd2' },
  { value: 'teal', rotulo: 'Turquesa', amostra: '#0e8073' },
  { value: 'green', rotulo: 'Verde', amostra: '#17833f' },
  { value: 'amber', rotulo: 'Âmbar', amostra: '#97691b' },
  { value: 'orange', rotulo: 'Laranja', amostra: '#b85510' },
  { value: 'red', rotulo: 'Vermelho', amostra: '#d03b3b' },
  { value: 'pink', rotulo: 'Rosa', amostra: '#d72665' },
  { value: 'purple', rotulo: 'Roxo', amostra: '#8155e4' },
  { value: 'slate', rotulo: 'Ardósia', amostra: '#4a6585' },
] as const;

export type AcentoEditor = (typeof ACENTO_OPCOES)[number]['value'] | 'petroleo';
export type TemaEditor = 'light' | 'dark' | 'system';

function validarAcento(value: unknown): AcentoEditor {
  return value === 'petroleo' || ACENTO_OPCOES.some((opcao) => opcao.value === value)
    ? (value as AcentoEditor)
    : 'petroleo';
}

function validarTema(value: unknown): TemaEditor {
  if (value === 'dark' || value === 'system') return value;
  return 'light';
}

/** Onde a sessão anterior parou: o slide é encontrado por id; o índice é a reserva. */
export interface UltimoSlideEditado {
  /** Slug do título do deck: evita restaurar a posição num projeto diferente. */
  projeto: string;
  slideId: number;
  indice: number;
}

export interface EditorViewPreferences {
  filmstripCollapsed: boolean;
  zoom: number;
  selectionHighlight: boolean;
  timerEnabled: boolean;
  timerAutoAdvance: boolean;
  showSlideCounter: boolean;
  showSlideLabels: boolean;
  timerSeconds: number;
  timerMode: 'duration' | 'end-time';
  timerEndTime: string;
  slideUnit: SlideDimensionUnit;
  contentScale: number;
  alturaAcompanha: boolean;
  ultimoSlide: UltimoSlideEditado | null;
  acento: AcentoEditor;
  tema: TemaEditor;
  /** Permite enviar código para compiladores remotos (Judge0/Wandbox) em linguagens sem runtime local. */
  execucaoRemotaCodigo: boolean;
  /** Usa o kernel Linux em WebAssembly (unkernel) no navegador para executar shell e linguagens compiladas localmente. */
  unkernelAtivo: boolean;
  /** URL opcional de uma imagem ARM64 (.erofs, ex.: /distros/alpine.erofs) para compiladores no unkernel. */
  unkernelDistroUrl: string;
  /** Converte automaticamente URLs soltas de imagem/GIF/vídeo em blocos de texto para mídia embutida. */
  autoEmbedUrls: boolean;
  /** Normaliza a escala do conteúdo para 100% ao exportar PDF (evita cortes e barras de rolagem). */
  pdfNormalizarZoom: boolean;
  /** O painel de estrutura reabre como estava: aberto/fechado e fixado ou flutuante. */
  estruturaAberta: boolean;
  estruturaFixada: boolean;
}

const DEFAULTS: EditorViewPreferences = {
  filmstripCollapsed: false,
  zoom: 100,
  selectionHighlight: true,
  timerEnabled: false,
  timerAutoAdvance: false,
  showSlideCounter: true,
  showSlideLabels: false,
  timerSeconds: 300,
  timerMode: 'duration',
  timerEndTime: '17:00',
  slideUnit: 'px',
  contentScale: ZOOM_DEFAULT,
  alturaAcompanha: true,
  ultimoSlide: null,
  acento: 'petroleo',
  tema: 'light',
  execucaoRemotaCodigo: false,
  unkernelAtivo: false,
  unkernelDistroUrl: '',
  autoEmbedUrls: true,
  pdfNormalizarZoom: true,
  estruturaAberta: true,
  estruturaFixada: false,
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validarEscala(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < ZOOM_MIN || value > ZOOM_MAX) return fallback;
  return clampZoom(value);
}

function validarUltimoSlide(value: unknown): UltimoSlideEditado | null {
  if (!isObject(value)) return null;
  const { projeto, slideId, indice } = value;
  if (typeof projeto !== 'string' || projeto === '') return null;
  if (typeof slideId !== 'number' || !Number.isInteger(slideId) || slideId < 0) return null;
  if (typeof indice !== 'number' || !Number.isInteger(indice) || indice < 0) return null;
  return { projeto, slideId, indice };
}

function validarZoom(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= 60 && value <= 100
    ? value
    : DEFAULTS.zoom;
}

function validarTempoCronometro(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(MAX_TIMER_SECONDS, Math.floor(value)))
    : DEFAULTS.timerSeconds;
}

function validarHorario(value: unknown): string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : DEFAULTS.timerEndTime;
}

function validarModoCronometro(value: unknown): EditorViewPreferences['timerMode'] {
  return value === 'end-time' ? 'end-time' : 'duration';
}

function booleanoOu(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function validarUrlDistro(value: unknown): string {
  if (typeof value !== 'string') return DEFAULTS.unkernelDistroUrl;
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length > 500) return DEFAULTS.unkernelDistroUrl;
  if (/^(https?:\/\/|\/|idb:\/\/)/i.test(trimmed)) return trimmed;
  return DEFAULTS.unkernelDistroUrl;
}

/** Campo a campo: o que é inválido volta ao padrão; vale para o JSON lido e para o patch aplicado. */
function validarPreferencias(fonte: Partial<Record<keyof EditorViewPreferences, unknown>>): EditorViewPreferences {
  return {
    filmstripCollapsed: booleanoOu(fonte.filmstripCollapsed, DEFAULTS.filmstripCollapsed),
    zoom: validarZoom(fonte.zoom),
    selectionHighlight: booleanoOu(fonte.selectionHighlight, DEFAULTS.selectionHighlight),
    timerEnabled: booleanoOu(fonte.timerEnabled, DEFAULTS.timerEnabled),
    timerAutoAdvance: fonte.timerEnabled === true && fonte.timerAutoAdvance === true,
    showSlideCounter: booleanoOu(fonte.showSlideCounter, DEFAULTS.showSlideCounter),
    showSlideLabels: booleanoOu(fonte.showSlideLabels, DEFAULTS.showSlideLabels),
    timerSeconds: validarTempoCronometro(fonte.timerSeconds),
    timerMode: validarModoCronometro(fonte.timerMode),
    timerEndTime: validarHorario(fonte.timerEndTime),
    slideUnit: fonte.slideUnit === 'cm' ? 'cm' : DEFAULTS.slideUnit,
    contentScale: validarEscala(fonte.contentScale, DEFAULTS.contentScale),
    alturaAcompanha: booleanoOu(fonte.alturaAcompanha, DEFAULTS.alturaAcompanha),
    ultimoSlide: validarUltimoSlide(fonte.ultimoSlide),
    acento: validarAcento(fonte.acento),
    tema: validarTema(fonte.tema),
    execucaoRemotaCodigo: booleanoOu(fonte.execucaoRemotaCodigo, DEFAULTS.execucaoRemotaCodigo),
    unkernelAtivo: booleanoOu(fonte.unkernelAtivo, DEFAULTS.unkernelAtivo),
    unkernelDistroUrl: validarUrlDistro(fonte.unkernelDistroUrl),
    autoEmbedUrls: booleanoOu(fonte.autoEmbedUrls, DEFAULTS.autoEmbedUrls),
    pdfNormalizarZoom: booleanoOu(fonte.pdfNormalizarZoom, DEFAULTS.pdfNormalizarZoom),
    estruturaAberta: booleanoOu(fonte.estruturaAberta, DEFAULTS.estruturaAberta),
    estruturaFixada: booleanoOu(fonte.estruturaFixada, DEFAULTS.estruturaFixada),
  };
}

/** Normaliza JSON desconhecido sem confiar em propriedades ou valores persistidos. */
export function normalizarPreferenciasEditor(
  raw: string | null,
  legacyScale: string | null = null,
): EditorViewPreferences {
  let value: unknown;
  if (raw !== null) {
    try {
      value = JSON.parse(raw) as unknown;
    } catch {
      value = null;
    }
  }
  if (!isObject(value) || value.version !== VERSION) {
    const legacyValue = legacyScale === null || legacyScale.trim() === '' ? NaN : Number(legacyScale);
    return {
      ...DEFAULTS,
      contentScale: Number.isFinite(legacyValue)
        ? validarEscala(legacyValue, DEFAULTS.contentScale)
        : DEFAULTS.contentScale,
    };
  }
  return validarPreferencias(value);
}

/** Store pequeno, best-effort e injetável para cobrir JSON inválido e storage bloqueado. */
export function criarPreferenciasEditor(storage: Armazenamento = armazenamentoLocal()) {
  let current = normalizarPreferenciasEditor(storage.ler(KEY), storage.ler(LEGACY_CONTENT_SCALE_KEY));
  return {
    ler(): EditorViewPreferences {
      return { ...current };
    },
    atualizar(patch: Partial<EditorViewPreferences>): EditorViewPreferences {
      const next = { ...current, ...patch };
      current = validarPreferencias(next);
      const encoded = JSON.stringify({ version: VERSION, ...current });
      storage.gravar(KEY, encoded);
      // Mantém leitores antigos da escala compatíveis durante a migração v1.
      storage.gravar(LEGACY_CONTENT_SCALE_KEY, String(current.contentScale));
      return { ...current };
    },
  };
}

export const editorViewPreferences = criarPreferenciasEditor();
