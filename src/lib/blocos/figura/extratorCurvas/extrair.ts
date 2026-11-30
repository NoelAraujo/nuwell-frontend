// Orquestrador de alto nível do extrator de curvas para o frontend.
// Carrega o motor sob demanda (code-splitting) para não pesar no bundle inicial.

import type { CurvaExtraida, DadosCurvasExtraidas } from './tipos.ts';

interface CurvaBruta {
  name?: string;
  x?: number[];
  y?: number[];
  color?: string;
  dash?: string;
}

interface ResultadoBrutoExtracao {
  traces?: CurvaBruta[];
  xRange?: [number, number];
  yRange?: [number, number];
  xLabel?: string;
  yLabel?: string;
  title?: string;
}

interface PipelineLike {
  extract(canvas: HTMLCanvasElement, options?: Record<string, unknown>): Promise<ResultadoBrutoExtracao>;
}

const PALETA_SERIES_FALLBACK = ['#d03b3b', '#17833f', '#8155e4', '#b85510', '#0e8073'];

function lerCorAcentoAtiva(): string {
  if (typeof document === 'undefined') return '';
  return getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
}

function obterPaletaFallback(): string[] {
  const acento = lerCorAcentoAtiva();
  return acento ? [acento, ...PALETA_SERIES_FALLBACK] : PALETA_SERIES_FALLBACK;
}

function intervaloValido(range: unknown): range is [number, number] {
  return Array.isArray(range) && range.length === 2 && Number.isFinite(range[0]) && Number.isFinite(range[1]);
}

async function carregarImagemEmCanvas(imagemSrc: string): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = imagemSrc;
  try {
    await img.decode();
  } catch {
    throw new Error('Não foi possível carregar a imagem para extrair curvas.');
  }

  const largura = img.naturalWidth || img.width;
  const altura = img.naturalHeight || img.height;
  if (largura <= 0 || altura <= 0) {
    throw new Error('A imagem selecionada não possui dimensões válidas.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = largura;
  canvas.height = altura;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D indisponível neste navegador.');
  ctx.drawImage(img, 0, 0);
  return canvas;
}

type CurvaBrutaComPontos = CurvaBruta & { x: number[]; y: number[] };

function temPontos(t: CurvaBruta): t is CurvaBrutaComPontos {
  return Array.isArray(t.x) && Array.isArray(t.y) && t.x.length > 1 && t.x.length === t.y.length;
}

function normalizarCurvas(tracesBrutos: CurvaBruta[] | undefined): CurvaExtraida[] {
  const paleta = obterPaletaFallback();
  return (tracesBrutos ?? []).filter(temPontos).map((t, idx) => ({
    name: t.name?.trim() || `Curva ${idx + 1}`,
    x: t.x,
    y: t.y,
    color: t.color?.trim() || paleta[idx % paleta.length],
    ...(t.dash === 'dash' || t.dash === 'dot' || t.dash === 'dashdot' ? { dash: t.dash } : {}),
  }));
}

/**
 * Carrega uma imagem em `<canvas>` e executa o pipeline de extração de curvas
 * (classificador + OCR de eixos + legenda + separação de curvas).
 */
export async function extrairCurvasDeImagem(
  imagemSrc: string,
  opcoes: {
    xRange?: [number, number];
    yRange?: [number, number];
    onProgresso?: (etapa: string) => void;
  } = {},
): Promise<DadosCurvasExtraidas> {
  if (!imagemSrc.trim()) throw new Error('A figura não possui imagem para extrair curvas.');

  opcoes.onProgresso?.('Carregando imagem…');
  const canvas = await carregarImagemEmCanvas(imagemSrc);

  opcoes.onProgresso?.('Analisando gráfico e separando curvas…');
  const mod = await import('./index.ts');
  const Pipeline = mod.Pipeline as unknown as PipelineLike & (new () => PipelineLike);

  const runner: PipelineLike = typeof Pipeline === 'function' ? new Pipeline() : Pipeline;
  if (typeof runner?.extract !== 'function') {
    throw new Error('Motor de extração de curvas indisponível.');
  }

  let bruto: ResultadoBrutoExtracao;
  try {
    bruto = await runner.extract(canvas, {
      ...(opcoes.xRange ? { xRange: opcoes.xRange } : {}),
      ...(opcoes.yRange ? { yRange: opcoes.yRange } : {}),
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'SecurityError') {
      throw new Error('A imagem está bloqueada por CORS e não pode ser analisada no navegador.', { cause });
    }
    throw cause instanceof Error ? cause : new Error('Falha ao executar o motor de extração de curvas.');
  }

  const traces = normalizarCurvas(bruto?.traces);
  if (!traces.length) {
    throw new Error('Nenhuma curva numérica foi identificada automaticamente nesta imagem.');
  }

  return {
    traces,
    ...(bruto.title?.trim() ? { title: bruto.title.trim() } : {}),
    ...(bruto.xLabel?.trim() ? { xLabel: bruto.xLabel.trim() } : {}),
    ...(bruto.yLabel?.trim() ? { yLabel: bruto.yLabel.trim() } : {}),
    ...(intervaloValido(bruto.xRange) ? { xRange: bruto.xRange } : {}),
    ...(intervaloValido(bruto.yRange) ? { yRange: bruto.yRange } : {}),
  };
}
