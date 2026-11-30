export interface ConfiguracaoCanvas {
  titulo?: string;
  /** `nativo`: a tela tem o tamanho exato do bloco, sem escala (a figura nasce e é exportada nesse tamanho). */
  ajuste?: 'contain' | 'fill' | 'nativo';
  zoom?: number;
  /** Escala global (slider de zoom × escala do slide). Quando presente, substitui `zoom` e satura no tamanho do bloco. */
  escalaGlobal?: number;
  opcoes?: Record<string, unknown>;
}

/** Tamanho fixo da tela em que o motor desenha a figura (px locais, antes da escala). */
const TELA_BASE = { largura: 640, altura: 400 } as const;
const LIMITE_ZOOM = { min: 0.1, max: 4 } as const;
const ESCALA_MINIMA = 0.05;
/** Diferença (px) a partir da qual a tela mudou de tamanho e o motor precisa redesenhar. */
const TOLERANCIA_TAMANHO = 0.5;
/** Folga (px) de cada lado do título, para ele não encostar nas bordas da tela. */
const FOLGA_DO_TITULO = 12;
const CLASSE_TITULO = '.equation-plot-title-math';
/** Elementos que formam a expressão desenhada pelo motor (matrizes, textos e expoentes), sem o título. */
const SELETOR_CONTEUDO = '.nmh-matrix-wrapper, .nmh-math-text, .nmh-matrix-script';

interface Area {
  largura: number;
  altura: number;
}
interface CaixaConteudo extends Area {
  desvioX: number;
  desvioY: number;
}

/**
 * Caixa REAL do conteúdo desenhado, em px locais da tela (sem a escala atual) e o desvio do seu centro em relação ao centro
 * da tela. A tela do motor tem tamanho fixo (640×400), mas a expressão costuma ocupar uma fração dela: escalar a tela até
 * caber no bloco desperdiçava o espaço (a figura "saturava" com o bloco ainda quase vazio).
 */
function medirConteudo(canvas: HTMLElement): CaixaConteudo | null {
  const escalaAtual = new DOMMatrixReadOnly(getComputedStyle(canvas).transform).a || 1;
  let esquerda = Infinity,
    topo = Infinity,
    direita = -Infinity,
    base = -Infinity;
  canvas.querySelectorAll<HTMLElement>(SELETOR_CONTEUDO).forEach((elemento) => {
    const caixa = elemento.getBoundingClientRect();
    if (!caixa.width || !caixa.height) return;
    esquerda = Math.min(esquerda, caixa.left);
    topo = Math.min(topo, caixa.top);
    direita = Math.max(direita, caixa.right);
    base = Math.max(base, caixa.bottom);
  });
  if (!Number.isFinite(esquerda)) return null;
  const tela = canvas.getBoundingClientRect();
  return {
    largura: (direita - esquerda) / escalaAtual,
    altura: (base - topo) / escalaAtual,
    desvioX: ((esquerda + direita) / 2 - (tela.left + tela.right) / 2) / escalaAtual,
    desvioY: ((topo + base) / 2 - (tela.top + tela.bottom) / 2) / escalaAtual,
  };
}

/** Tamanho da tela e escala que a faz caber (`contain`) ou cobrir (`fill`) o bloco. No `fill` a tela acompanha o bloco. */
function dimensionarTela(bloco: Area, preencher: boolean): { tela: Area; encaixeDaTela: number } {
  const razaoLargura = bloco.largura / TELA_BASE.largura,
    razaoAltura = bloco.altura / TELA_BASE.altura;
  const encaixeDaTela = preencher ? Math.max(razaoLargura, razaoAltura) : Math.min(razaoLargura, razaoAltura);
  return {
    encaixeDaTela,
    tela: preencher ? { largura: bloco.largura / encaixeDaTela, altura: bloco.altura / encaixeDaTela } : TELA_BASE,
  };
}

const limitarZoom = (zoom: number | undefined) =>
  Math.max(LIMITE_ZOOM.min, Math.min(LIMITE_ZOOM.max, Number(zoom ?? 100) / 100));

/**
 * Escala da figura. Sem escala global vale o zoom da própria figura sobre o encaixe da tela (gráficos). Com escala global
 * a figura cresce com o slider e para quando o CONTEÚDO ocupa o bloco: nunca passa da área disponível.
 */
function escolherEscala(
  config: ConfiguracaoCanvas,
  bloco: Area,
  encaixeDaTela: number,
  conteudo: CaixaConteudo | null,
): number {
  if (config.ajuste === 'nativo') return 1;
  if (config.escalaGlobal === undefined) return encaixeDaTela * limitarZoom(config.zoom);
  const encaixe = conteudo ? Math.min(bloco.largura / conteudo.largura, bloco.altura / conteudo.altura) : encaixeDaTela;
  return Math.max(ESCALA_MINIMA, Math.min(encaixe, config.escalaGlobal));
}

function ajustarTitulo(canvas: HTMLElement, tela: Area, bloco: Area, escala: number) {
  const titulo = canvas.querySelector<HTMLElement>(CLASSE_TITULO);
  if (!titulo) return;
  titulo.style.left = '50%';
  titulo.style.right = 'auto';
  titulo.style.transform = 'translateX(-50%)';
  titulo.style.width = `${Math.max(1, Math.min(tela.largura, bloco.largura / escala) - FOLGA_DO_TITULO)}px`;
}

function temTituloVisivel(config: ConfiguracaoCanvas): boolean {
  const mostra = !config.opcoes || config.opcoes.showTitle !== false;
  return mostra && Boolean(String(config.titulo ?? '').trim());
}

/**
 * Ajusta a tela da figura ao bloco: define o tamanho dela, a escala e a posição (centralizada no conteúdo, quando medido) e
 * alinha o título. Devolve se a tela mudou de tamanho, caso em que o motor precisa redesenhar.
 */
export function ajustarCanvasVisualizacao(
  host: HTMLElement,
  canvas: HTMLElement,
  config: ConfiguracaoCanvas = {},
): boolean {
  const bloco: Area = { largura: host.clientWidth, altura: host.clientHeight };
  if (bloco.largura <= 0 || bloco.altura <= 0) return false;
  const preencher = config.ajuste === 'fill';
  const nativo = config.ajuste === 'nativo';
  const { tela, encaixeDaTela } = nativo ? { tela: bloco, encaixeDaTela: 1 } : dimensionarTela(bloco, preencher);

  const mudou =
    Math.abs(canvas.clientWidth - tela.largura) > TOLERANCIA_TAMANHO ||
    Math.abs(canvas.clientHeight - tela.altura) > TOLERANCIA_TAMANHO;
  canvas.style.width = `${tela.largura}px`;
  canvas.style.height = `${tela.altura}px`;

  // Mede depois de dimensionar: só o conteúdo desenhado importa quando o tamanho vem da escala global.
  const conteudo = config.escalaGlobal !== undefined && !preencher ? medirConteudo(canvas) : null;
  const escala = escolherEscala(config, bloco, encaixeDaTela, conteudo);
  const centralizar = conteudo
    ? ` translate(${(-conteudo.desvioX * escala).toFixed(2)}px, ${(-conteudo.desvioY * escala).toFixed(2)}px)`
    : '';

  canvas.style.top =
    temTituloVisivel(config) && tela.altura * escala > bloco.altura ? `${(tela.altura * escala) / 2}px` : '50%';
  canvas.style.transform = `translate(-50%, -50%)${centralizar} scale(${escala})`;
  ajustarTitulo(canvas, tela, bloco, escala);
  return mudou;
}
