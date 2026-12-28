import type { Camera } from './camera.ts';
import type { VistaMotor } from './enquadramento.ts';

const LIMIAR_DE_ARRASTE = 4;

interface Ponto {
  x: number;
  y: number;
}
type Modo = 'nenhum' | 'orbita' | 'pan' | 'pinca';

export interface OpcoesGestos {
  canvas: HTMLCanvasElement;
  camera: Camera;
  vista: () => VistaMotor;
  girar: () => boolean;
  /** Tamanho do palco em pixels de layout (não afetado por `transform: scale`). */
  palco: () => { largura: number; altura: number };
  /** Um gesto passou a comandar a câmera. */
  aoAssumirCamera: () => void;
  /** Duplo clique: volta à vista da etapa. */
  restaurar: () => void;
}

/** Liga os gestos do ponteiro ao canvas. Devolve a função que os desliga. */
export function ligarGestos(opcoes: OpcoesGestos): () => void {
  const { canvas, camera } = opcoes;
  const ponteiros = new Map<number, Ponto>();
  let modo: Modo = 'nenhum';
  let inicio: Ponto = { x: 0, y: 0 };
  let movido = false;
  let vistaInicial: VistaMotor = [];
  let distanciaInicial = 0;

  /** Pixels de layout: o palco pode estar com `transform: scale` ou zoom. */
  function layout(e: { clientX: number; clientY: number }): Ponto {
    const caixa = canvas.getBoundingClientRect();
    const k = caixa.width ? canvas.clientWidth / caixa.width : 1;
    return { x: (e.clientX - caixa.left) * k, y: (e.clientY - caixa.top) * k };
  }

  function aoPressionar(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Sem poder girar, o clique segue para o slide.
    if (!opcoes.girar()) return;
    const p = layout(e);
    ponteiros.set(e.pointerId, p);
    if (ponteiros.size === 2) {
      const [a, b] = [...ponteiros.values()] as [Ponto, Ponto];
      modo = 'pinca';
      opcoes.aoAssumirCamera();
      distanciaInicial = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      vistaInicial = opcoes.vista().slice();
    } else if (ponteiros.size === 1) {
      inicio = p;
      movido = false;
      modo = e.shiftKey ? 'pan' : 'orbita';
      vistaInicial = opcoes.vista().slice();
    } else return;
    canvas.setPointerCapture(e.pointerId);
  }

  function aoMover(e: PointerEvent) {
    if (!ponteiros.has(e.pointerId)) return;
    const p = layout(e);
    ponteiros.set(e.pointerId, p);
    if (modo === 'pinca') {
      const [a, b] = [...ponteiros.values()] as [Ponto, Ponto];
      camera.aproximar((vistaInicial[3]! * Math.hypot(a.x - b.x, a.y - b.y)) / distanciaInicial);
      return;
    }
    const dx = p.x - inicio.x;
    const dy = p.y - inicio.y;
    if (!movido && Math.hypot(dx, dy) < LIMIAR_DE_ARRASTE) return;
    if (!movido && modo !== 'nenhum') {
      // A vista pode ter andado desde o toque, se uma transição estava em curso.
      opcoes.aoAssumirCamera();
      vistaInicial = opcoes.vista().slice();
    }
    movido = true;
    if (modo === 'orbita') camera.orbitar(vistaInicial, dx, dy);
    else if (modo === 'pan') camera.deslocar(vistaInicial, dx, dy);
  }

  function aoSoltar(e: PointerEvent) {
    if (!ponteiros.delete(e.pointerId)) return;
    // Com um dedo só não há mais pinça; o próximo toque recomeça o gesto.
    if (!ponteiros.size || modo === 'pinca') modo = 'nenhum';
  }

  function aoRolar(e: WheelEvent) {
    if (!opcoes.girar()) return;
    e.preventDefault();
    const unidade = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? opcoes.palco().altura : 1;
    const quantidade = (e.deltaY || e.deltaX) * unidade;
    opcoes.aoAssumirCamera();
    camera.aproximar(opcoes.vista()[3]! - quantidade * (e.shiftKey ? 0.016 : 0.08));
  }
  function aoDuploClique() {
    if (opcoes.girar()) opcoes.restaurar();
  }

  canvas.addEventListener('pointerdown', aoPressionar);
  canvas.addEventListener('pointermove', aoMover);
  canvas.addEventListener('pointerup', aoSoltar);
  canvas.addEventListener('pointercancel', aoSoltar);
  canvas.addEventListener('wheel', aoRolar, { passive: false });
  canvas.addEventListener('dblclick', aoDuploClique);
  return () => {
    canvas.removeEventListener('pointerdown', aoPressionar);
    canvas.removeEventListener('pointermove', aoMover);
    canvas.removeEventListener('pointerup', aoSoltar);
    canvas.removeEventListener('pointercancel', aoSoltar);
    canvas.removeEventListener('wheel', aoRolar);
    canvas.removeEventListener('dblclick', aoDuploClique);
  };
}
