/**
 * Saída da abertura: o pêndulo do esqueleto do index.html para e o quadro do
 * símbolo cresce até ocupar o slide (protótipo em mockups/carregamento-pendulo/).
 *
 * 1. Assentar: lê o ângulo em que a animação CSS está e amortece a partir dele,
 *    sem pulo (θ = θ₀ · e^(−t/τ) · cos(ωt), com o mesmo ritmo do CSS).
 * 2. Crescer: um retângulo com o contorno branco parte da caixa do quadro e
 *    cresce até a caixa do slide; no fim ele se preenche de branco.
 *
 * O retângulo cresce até o slide do editor de verdade, que só existe depois de montar;
 * por isso a saída tem duas partes (antes e depois do `mount`). Com "menos
 * movimento", ou sem a abertura na página, não faz nada.
 */
const MEIO_PERIODO = 0.35; // segundos por ida, o mesmo do CSS do index.html
const TAU = 0.11; // amortecimento ao assentar
const DURACAO_ASSENTAR = 300; // ms
const DURACAO_CRESCER = 650; // ms
/** Largura do quadro do símbolo no `viewBox` de 64 (`index.html`): converte px da tela em unidades do desenho. */
const LARGURA_DO_QUADRO = 55.5;
/** Espessura do contorno do quadro nas mesmas unidades do `viewBox`. */
const ESPESSURA_DO_CONTORNO = 3.5;

function anguloAtual(elemento: Element): number {
  const transform = getComputedStyle(elemento).transform;
  if (!transform || transform === 'none') return 0;
  const m = new DOMMatrixReadOnly(transform);
  return (Math.atan2(m.b, m.a) * 180) / Math.PI;
}

function assentar(braco: SVGGElement, inicial: number): Promise<void> {
  braco.style.animation = 'none';
  const w = Math.PI / MEIO_PERIODO;
  return new Promise((resolve) => {
    const inicio = performance.now();
    const passo = (agora: number) => {
      const t = (agora - inicio) / 1000;
      const angulo = inicial * Math.exp(-t / TAU) * Math.cos(w * t);
      braco.style.transform = `rotate(${angulo.toFixed(2)}deg)`;
      if (agora - inicio < DURACAO_ASSENTAR) requestAnimationFrame(passo);
      else {
        braco.style.transform = 'rotate(0deg)';
        resolve();
      }
    };
    requestAnimationFrame(passo);
  });
}

/**
 * Parte 1, antes de montar o editor: o pêndulo assenta e um retângulo com o mesmo
 * contorno branco toma o lugar do quadro do símbolo. Ele sobrevive à saída do
 * esqueleto, para crescer depois até o slide do editor (`crescerAbertura`).
 */
export async function encerrarAbertura(): Promise<HTMLElement | null> {
  const slide = document.querySelector<HTMLElement>('[data-abertura]');
  const braco = slide?.querySelector<SVGGElement>('.abertura-braco');
  const quadro = slide?.querySelector<SVGRectElement>('.abertura-quadro');
  const pilha = slide?.querySelector<HTMLElement>('.abertura-pilha');
  if (!slide || !braco || !quadro || !pilha) return null;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null;

  await assentar(braco, anguloAtual(braco));

  const de = quadro.getBoundingClientRect();
  // Piso de 1,5 px: em tela pequena o contorno proporcional sumiria.
  const borda = Math.max(1.5, (de.width / LARGURA_DO_QUADRO) * ESPESSURA_DO_CONTORNO);
  // A mesma cor do contorno do quadro, que vem da cor de destaque (CSS do index.html).
  const corDoContorno = getComputedStyle(quadro).stroke || '#fff';
  const veu = document.createElement('div');
  veu.setAttribute('aria-hidden', 'true');
  Object.assign(veu.style, {
    position: 'fixed',
    pointerEvents: 'none',
    boxSizing: 'border-box',
    boxShadow: `inset 0 0 0 ${borda}px ${corDoContorno}`,
    zIndex: 'var(--layer-slide-chrome)',
    left: `${de.left}px`,
    top: `${de.top}px`,
    width: `${de.width}px`,
    height: `${de.height}px`,
  });
  document.body.append(veu);
  await pilha.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }).finished;
  return veu;
}

const quadros = (n: number) =>
  new Promise<void>((resolve) => {
    const passo = () => (--n <= 0 ? resolve() : requestAnimationFrame(passo));
    requestAnimationFrame(passo);
  });

/**
 * Parte 2, com o editor já montado: o contorno cresce até a caixa do slide de verdade
 * (`#main-preview`), se preenche de branco e some por cima dele. O slide fica
 * escondido enquanto isso, para o conteúdo só aparecer no fim.
 */
export async function crescerAbertura(veu: HTMLElement | null): Promise<void> {
  if (!veu) return;
  await quadros(2); // o editor desenha a primeira vez
  // O editor é montado no fim do <body>, depois do contorno, e seria pintado por cima
  // dele: o contorno volta a ser o último elemento, na camada do palco (layers.css).
  document.body.append(veu);
  const alvo = document.querySelector<HTMLElement>('#main-preview');
  if (alvo) {
    alvo.style.visibility = 'hidden';
    const de = veu.getBoundingClientRect();
    const ate = alvo.getBoundingClientRect();
    const caixa = (r: DOMRect) => ({
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
    });
    await veu.animate(
      [
        { ...caixa(de), backgroundColor: 'rgb(255 255 255 / 0)' },
        { ...caixa(ate), backgroundColor: 'rgb(255 255 255 / 0)', offset: 0.62 },
        { ...caixa(ate), backgroundColor: 'rgb(255 255 255 / 1)' },
      ],
      { duration: DURACAO_CRESCER, easing: 'cubic-bezier(.65,0,.25,1)', fill: 'forwards' },
    ).finished;
    alvo.style.removeProperty('visibility');
  }
  await veu.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' }).finished;
  veu.remove();
}
