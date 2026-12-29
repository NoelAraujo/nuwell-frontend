/**
 * Transições do palco do editor. A navegação anima a entrada do destino.
 * No arraste de blocos entre slides, uma cópia anima a saída da origem.
 */

const DURACAO_SAIDA_MS = 320;
const DURACAO_ENTRADA_MS = 420;
const DURACAO_NAVEGACAO_MS = 150;
/** Opacidade do slide nas pontas da transição (saindo e antes de entrar). */
const OPACIDADE_NO_TRANSITO = 0.72;

export type CapturaSlide = {
  elemento: HTMLElement;
  caixa: DOMRect;
  caixaPalco: DOMRect;
  largura: number;
  altura: number;
  escala: number;
};

/** Uma transição em curso: a saída, a entrada e a camada que isola a cópia do resto da página. */
interface TransicaoEmCurso {
  saida: Animation;
  entrada: Animation;
  camada: HTMLElement;
  palco: HTMLElement;
}
let transicaoSlide: TransicaoEmCurso | null = null;
let entradaNavegacao: Animation | null = null;

export function capturarSlideDoPalco() {
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const palco = document.querySelector<HTMLElement>('.composition-stage');
  const preview = palco?.querySelector<HTMLElement>('.main-preview');
  if (!palco || !preview) return null;
  // Mede palco e preview enquanto o layout ainda está limpo (antes da troca do DOM),
  // evitando dois reflows síncronos dentro de `animarTrocaDeSlide`.
  const caixaPalco = palco.getBoundingClientRect();
  const caixa = preview.getBoundingClientRect();
  const estilo = getComputedStyle(preview);
  return {
    elemento: preview.cloneNode(true) as HTMLElement,
    caixa,
    caixaPalco,
    largura: Number.parseFloat(estilo.width) || caixa.width,
    altura: Number.parseFloat(estilo.height) || caixa.height,
    escala: Number.parseFloat(estilo.scale) || 1,
  } satisfies CapturaSlide;
}

/** Tira da tela tudo o que a transição criou. */
function desmontarTransicao(transicao: TransicaoEmCurso) {
  transicao.saida.cancel();
  transicao.entrada.cancel();
  transicao.camada.remove();
  transicao.palco.classList.remove('is-transferindo-slide');
}

export function cancelarTransicaoSlide() {
  entradaNavegacao?.cancel();
  entradaNavegacao = null;
  if (!transicaoSlide) return;
  desmontarTransicao(transicaoSlide);
  transicaoSlide = null;
}

/** Dá direção à troca no editor animando apenas o palco que já está na tela. */
export function animarEntradaDoSlide(indoParaSlideSeguinte: boolean) {
  cancelarTransicaoSlide();
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const preview = document.querySelector<HTMLElement>('.composition-stage .main-preview');
  if (!preview || typeof preview.animate !== 'function') return;

  const deslocamento = indoParaSlideSeguinte ? 12 : -12;
  const entrada = preview.animate(
    [
      { transform: `translateX(${deslocamento}px)`, opacity: 0.9 },
      { transform: 'translateX(0)', opacity: 1 },
    ],
    { duration: DURACAO_NAVEGACAO_MS, easing: 'ease-out' },
  );
  entradaNavegacao = entrada;
  void entrada.finished
    .catch(() => undefined)
    .then(() => {
      if (entradaNavegacao === entrada) entradaNavegacao = null;
    });
}

/** Anima o slide inteiro: origem sai para um lado e destino entra pelo outro. */
export function animarTrocaDeSlide(origem: CapturaSlide | null, indoParaSlideSeguinte: boolean) {
  cancelarTransicaoSlide();
  if (!origem || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const palco = document.querySelector<HTMLElement>('.composition-stage');
  const preview = palco?.querySelector<HTMLElement>('.main-preview');
  if (!palco || !preview || typeof preview.animate !== 'function') return;

  const { elemento: copia, caixa, caixaPalco } = origem;
  const { escala, largura: larguraLayout, altura: alturaLayout } = origem;
  const deslocamentoEscalaX = (larguraLayout - caixa.width) / 2;
  const deslocamentoEscalaY = (alturaLayout - caixa.height) / 2;
  copia.removeAttribute('id');
  copia.querySelectorAll('[id]').forEach((elemento) => elemento.removeAttribute('id'));
  copia.setAttribute('aria-hidden', 'true');
  copia.inert = true;
  Object.assign(copia.style, {
    position: 'absolute',
    left: `${caixa.left - caixaPalco.left - deslocamentoEscalaX}px`,
    top: `${caixa.top - caixaPalco.top - deslocamentoEscalaY}px`,
    width: `${larguraLayout}px`,
    height: `${alturaLayout}px`,
    margin: '0',
    scale: String(escala),
    pointerEvents: 'none',
    transformOrigin: 'center center',
    contain: 'layout style paint',
    willChange: 'transform, opacity',
  });
  const camada = document.createElement('div');
  Object.assign(camada.style, {
    position: 'fixed',
    left: `${caixaPalco.left}px`,
    top: `${caixaPalco.top}px`,
    width: `${caixaPalco.width}px`,
    height: `${caixaPalco.height}px`,
    overflow: 'hidden',
    contain: 'layout style paint',
    zIndex: 'var(--layer-slide-chrome)',
    pointerEvents: 'none',
  });
  camada.append(copia);
  document.body.append(camada);

  const direcao = indoParaSlideSeguinte ? 1 : -1;
  const distancia = Math.ceil(Math.max(window.innerWidth, caixa.width + caixaPalco.width / 2));
  palco.classList.add('is-transferindo-slide');
  const saida = copia.animate(
    [
      { transform: 'translateX(0)', opacity: 1 },
      { transform: `translateX(${-direcao * distancia}px)`, opacity: OPACIDADE_NO_TRANSITO },
    ],
    { duration: DURACAO_SAIDA_MS, easing: 'cubic-bezier(.4,0,1,1)', fill: 'both' },
  );
  const entrada = preview.animate(
    [
      { transform: `translateX(${direcao * distancia}px)`, opacity: OPACIDADE_NO_TRANSITO },
      { transform: 'translateX(0)', opacity: 1 },
    ],
    { duration: DURACAO_ENTRADA_MS, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'both' },
  );
  const atual: TransicaoEmCurso = { saida, entrada, camada, palco };
  transicaoSlide = atual;
  void Promise.allSettled([saida.finished, entrada.finished]).then(() => {
    if (transicaoSlide !== atual) return;
    desmontarTransicao(atual);
    transicaoSlide = null;
  });
}
