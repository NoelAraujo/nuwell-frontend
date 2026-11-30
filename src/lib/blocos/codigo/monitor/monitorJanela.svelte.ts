import { untrack } from 'svelte';
import { encaixar, type Retangulo, type Tamanho, type Viewport } from '../../../windows/retangulo';
import { armazenamentoLocal } from '../../../windows/armazenamento';
import { ZOOM_DEFAULT, ZOOM_MAX, ZOOM_MIN, clampZoom } from '../../../zoom/zoomLimits';

/** A janela só cresce pelos lados e pela base: a borda de cima fica livre para o arrasto e para o cabeçalho. */
export type BordaJanela = 's' | 'e' | 'w' | 'se' | 'sw';
export const BORDAS_JANELA: BordaJanela[] = ['s', 'e', 'w', 'se', 'sw'];
export const NOME_BORDA_JANELA: Record<BordaJanela, string> = {
  s: 'inferior',
  e: 'direita',
  w: 'esquerda',
  se: 'canto inferior direito',
  sw: 'canto inferior esquerdo',
};

const DEFAULT_STORAGE_KEY = 'nuwell:code-activity-monitor-bounds';
const DEFAULT_FONT_SCALE_STORAGE_KEY = 'nuwell:code-activity-monitor-font-scale';
const DEFAULT_PADRAO: Tamanho = { largura: 560, altura: 680 };
const DEFAULT_MINIMO: Tamanho = { largura: 380, altura: 440 };
const PASSO_TECLA = 16;
const PASSO_TECLA_GRANDE = 40;
const storage = armazenamentoLocal();

export interface OpcoesJanelaMonitor {
  storageKey?: string;
  fontScaleStorageKey?: string;
  padrao?: Tamanho;
  minimo?: Tamanho;
  /** Quando `true`, centraliza a janela no viewport na primeira abertura (em vez do canto superior direito). */
  centralizarInicial?: boolean;
}

function viewportAtual(): Viewport {
  if (typeof window === 'undefined') return { largura: 1280, altura: 800 };
  return { largura: window.innerWidth, altura: window.innerHeight };
}

function lerEscalaFonteInicial(fontScaleKey: string): number {
  const raw = storage.ler(fontScaleKey);
  if (!raw) return ZOOM_DEFAULT;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? clampZoom(parsed) : ZOOM_DEFAULT;
}

function retanguloInicial(
  storageKey: string,
  padrao: Tamanho,
  minimo: Tamanho,
  centralizarInicial: boolean,
): Retangulo {
  const vp = viewportAtual();
  const raw = storage.ler(storageKey);
  if (raw) {
    try {
      const salvo = JSON.parse(raw) as Partial<Retangulo>;
      if (
        typeof salvo.x === 'number' &&
        typeof salvo.y === 'number' &&
        typeof salvo.largura === 'number' &&
        typeof salvo.altura === 'number'
      ) {
        return encaixar({ x: salvo.x, y: salvo.y, largura: salvo.largura, altura: salvo.altura }, vp, minimo);
      }
    } catch {
      // Ignora geometria inválida salva no localStorage.
    }
  }
  const largura = Math.min(padrao.largura, Math.max(minimo.largura, vp.largura - 28));
  const altura = Math.min(padrao.altura, Math.max(minimo.altura, vp.altura - 48));
  const x = centralizarInicial
    ? Math.max(14, Math.round((vp.largura - largura) / 2))
    : Math.max(14, vp.largura - largura - 18);
  const y = centralizarInicial ? Math.max(14, Math.round((vp.altura - altura) / 2)) : 18;
  return encaixar({ x, y, largura, altura }, vp, minimo);
}

/** Estado reativo de posição, tamanho, arraste e escala de fonte de uma janela flutuante. */
export function criarJanelaMonitor(opcoes: OpcoesJanelaMonitor = {}) {
  const storageKey = opcoes.storageKey ?? DEFAULT_STORAGE_KEY;
  const fontScaleKey = opcoes.fontScaleStorageKey ?? DEFAULT_FONT_SCALE_STORAGE_KEY;
  const padrao = opcoes.padrao ?? DEFAULT_PADRAO;
  const minimo = opcoes.minimo ?? DEFAULT_MINIMO;
  const centralizarInicial = opcoes.centralizarInicial ?? false;

  let collapsed = $state(false);
  let retangulo = $state<Retangulo>(retanguloInicial(storageKey, padrao, minimo, centralizarInicial));
  let fontScale = $state<number>(lerEscalaFonteInicial(fontScaleKey));
  let gesto: {
    tipo: 'arrasto' | 'redimensionamento';
    borda?: BordaJanela;
    pointerId: number;
    x: number;
    y: number;
    base: Retangulo;
  } | null = null;

  const fontPercent = $derived(Math.round(fontScale * 100));
  const fontAtMin = $derived(fontScale <= ZOOM_MIN + 1e-9);
  const fontAtMax = $derived(fontScale >= ZOOM_MAX - 1e-9);
  const fontAtDefault = $derived(Math.abs(fontScale - ZOOM_DEFAULT) < 1e-9);

  function salvarRetangulo(r: Retangulo) {
    storage.gravar(storageKey, JSON.stringify(r));
  }

  function ajustarEscalaFonte(proximo: number) {
    fontScale = clampZoom(proximo);
    storage.gravar(fontScaleKey, String(fontScale));
  }

  function sincronizarViewport() {
    const atual = untrack(() => retangulo);
    const proximo = encaixar(atual, viewportAtual(), minimo);
    if (
      proximo.x !== atual.x ||
      proximo.y !== atual.y ||
      proximo.largura !== atual.largura ||
      proximo.altura !== atual.altura
    ) {
      retangulo = proximo;
    }
  }

  function iniciarGesto(evento: PointerEvent, tipo: 'arrasto' | 'redimensionamento', borda?: BordaJanela) {
    if (evento.button !== 0) return;
    if (
      tipo === 'arrasto' &&
      evento.target instanceof Element &&
      evento.target.closest('button, a, input, select, textarea, [data-cam-no-drag]')
    ) {
      return;
    }
    evento.preventDefault();
    try {
      (evento.currentTarget as HTMLElement).setPointerCapture(evento.pointerId);
    } catch {
      return;
    }
    gesto = {
      tipo,
      borda,
      pointerId: evento.pointerId,
      x: evento.clientX,
      y: evento.clientY,
      base: { ...retangulo },
    };
  }

  function moverGesto(evento: PointerEvent) {
    if (!gesto || gesto.pointerId !== evento.pointerId) return;
    evento.preventDefault();
    const dx = evento.clientX - gesto.x;
    const dy = evento.clientY - gesto.y;
    const borda = gesto.borda ?? 'se';
    const oeste = borda.includes('w');
    const proposta =
      gesto.tipo === 'arrasto'
        ? { ...gesto.base, x: gesto.base.x + dx, y: gesto.base.y + dy }
        : {
            ...gesto.base,
            x: gesto.base.x + (oeste ? dx : 0),
            largura: gesto.base.largura + (borda.includes('e') ? dx : oeste ? -dx : 0),
            altura: gesto.base.altura + (borda.includes('s') ? dy : 0),
          };
    retangulo = encaixar(proposta, viewportAtual(), collapsed ? { largura: 320, altura: 64 } : minimo);
  }

  function encerrarGesto(evento: PointerEvent) {
    if (!gesto || gesto.pointerId !== evento.pointerId) return;
    const alvo = evento.currentTarget as HTMLElement;
    if (alvo.hasPointerCapture(evento.pointerId)) {
      alvo.releasePointerCapture(evento.pointerId);
    }
    gesto = null;
    salvarRetangulo(retangulo);
  }

  function redimensionarPeloTeclado(evento: KeyboardEvent, borda: BordaJanela = 'se') {
    if (collapsed) return;
    const passo = evento.shiftKey ? PASSO_TECLA_GRANDE : PASSO_TECLA;
    const oeste = borda.includes('w');
    const horizontal = oeste || borda.includes('e');
    const vertical = borda.includes('s');
    let dLargura = 0;
    let dAltura = 0;
    if (evento.key === 'ArrowLeft' && horizontal) dLargura = oeste ? passo : -passo;
    else if (evento.key === 'ArrowRight' && horizontal) dLargura = oeste ? -passo : passo;
    else if (evento.key === 'ArrowUp' && vertical) dAltura = -passo;
    else if (evento.key === 'ArrowDown' && vertical) dAltura = passo;
    else return;
    evento.preventDefault();
    retangulo = encaixar(
      {
        ...retangulo,
        x: retangulo.x - (oeste ? dLargura : 0),
        largura: retangulo.largura + dLargura,
        altura: retangulo.altura + dAltura,
      },
      viewportAtual(),
      minimo,
    );
    salvarRetangulo(retangulo);
  }

  return {
    get collapsed() {
      return collapsed;
    },
    set collapsed(value: boolean) {
      collapsed = value;
    },
    get retangulo() {
      return retangulo;
    },
    get fontScale() {
      return fontScale;
    },
    get fontPercent() {
      return fontPercent;
    },
    get fontAtMin() {
      return fontAtMin;
    },
    get fontAtMax() {
      return fontAtMax;
    },
    get fontAtDefault() {
      return fontAtDefault;
    },
    ajustarEscalaFonte,
    sincronizarViewport,
    iniciarGesto,
    moverGesto,
    encerrarGesto,
    redimensionarPeloTeclado,
  };
}
