import type { Camera } from './camera.ts';
import type { VistaMotor } from './enquadramento.ts';

const PASSO_PX = 14;
const PASSO_ZOOM = 8;
const DIRECOES: Record<string, readonly [dx: number, dy: number]> = {
  ArrowLeft: [-PASSO_PX, 0],
  ArrowRight: [PASSO_PX, 0],
  ArrowUp: [0, -PASSO_PX],
  ArrowDown: [0, PASSO_PX],
};
const ZOOM: Record<string, number> = { '+': PASSO_ZOOM, '=': PASSO_ZOOM, '-': -PASSO_ZOOM };

export interface OpcoesTeclado {
  canvas: HTMLCanvasElement;
  camera: Camera;
  vista: () => VistaMotor;
  girar: () => boolean;
  /**
   * As teclas valem também depois de clicar na cena. Fora do estúdio, não: quem arrasta a cena durante a aula espera
   * que as setas e o passador continuem trocando de slide. Lá, só quem chegou pelo Tab gira com o teclado.
   */
  aposClique: boolean;
  /** O teclado passou a comandar a câmera. */
  aoAssumirCamera: () => void;
  /** Home: volta à vista da etapa. */
  restaurar: () => void;
}

/** Setas giram, Shift+setas deslocam, + e − aproximam, Home restaura. Devolve a função que desliga. */
export function ligarTeclado(opcoes: OpcoesTeclado): () => void {
  const { canvas, camera } = opcoes;
  let chegouPeloTeclado = false;

  const aoFocar = () => (chegouPeloTeclado = canvas.matches(':focus-visible'));
  const aoClicar = () => (chegouPeloTeclado = false);

  function comandar({ key, shiftKey }: KeyboardEvent): boolean {
    const direcao = DIRECOES[key];
    if (key === 'Home') opcoes.restaurar();
    else if (direcao) {
      opcoes.aoAssumirCamera();
      camera[shiftKey ? 'deslocar' : 'orbitar'](opcoes.vista().slice(), ...direcao);
    } else if (ZOOM[key]) {
      opcoes.aoAssumirCamera();
      camera.aproximar(opcoes.vista()[3]! + ZOOM[key]);
    } else return false;
    return true;
  }
  function aoTeclar(e: KeyboardEvent) {
    if (!opcoes.girar() || !(chegouPeloTeclado || opcoes.aposClique)) return;
    if (e.ctrlKey || e.metaKey || e.altKey || !comandar(e)) return;
    e.preventDefault();
    e.stopPropagation();
  }

  canvas.addEventListener('focus', aoFocar);
  canvas.addEventListener('pointerdown', aoClicar);
  canvas.addEventListener('keydown', aoTeclar);
  return () => {
    canvas.removeEventListener('focus', aoFocar);
    canvas.removeEventListener('pointerdown', aoClicar);
    canvas.removeEventListener('keydown', aoTeclar);
  };
}
