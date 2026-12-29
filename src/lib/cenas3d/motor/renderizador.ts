import type { Group, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { T } from '../three.js';
import { ambienteDeEstudio, luzDeBancada, luzesDeEstudio, sombrasSobDemanda } from '../palco.js';
import { liberarArvore } from './liberar.ts';

export interface Palco {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  /** Gira com a vista. Tudo o que pertence à cena fica aqui dentro. */
  root: Group;
  /** Chamar antes de desenhar, com as matrizes atualizadas. */
  sombrear(raiz: Group): void;
  /** Muda o tamanho do desenho; `largura` e `altura` em pixels de layout. */
  dimensionar(largura: number, altura: number, razao: number): void;
  liberar(): void;
}

/** Cria o renderizador transparente de uma cena. Lança se não houver WebGL 2. */
export function criarPalco(canvas: HTMLCanvasElement, aoPerderContexto: () => void): Palco {
  // Evita `powerPreference: 'high-performance'`: em notebooks híbridos (Intel + NVIDIA)
  // forçar troca de GPU na 1ª miniatura 3D faz a janela inteira piscar em branco.
  const contexto =
    canvas.getContext('webgl2', { antialias: true, alpha: true }) ??
    canvas.getContext('webgl2', { antialias: false, alpha: true });
  if (!contexto) throw new Error('WebGL 2 indisponível');
  const renderer = new T.WebGLRenderer({
    canvas,
    context: contexto,
    antialias: true,
    alpha: true,
  });
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.VSMShadowMap;
  const camera = new T.PerspectiveCamera(30, 1, 1, 8000);
  camera.position.z = 2200;
  const scene = new T.Scene();
  const root = new T.Group();
  const luz = luzDeBancada();
  root.add(luz, luz.target);
  scene.add(root, ...luzesDeEstudio());
  const ambiente = ambienteDeEstudio(renderer);
  scene.environment = ambiente?.texture ?? null;

  const perdeu = (evento: Event) => {
    evento.preventDefault();
    aoPerderContexto();
  };
  canvas.addEventListener('webglcontextlost', perdeu);

  return {
    renderer,
    scene,
    camera,
    root,
    sombrear: sombrasSobDemanda(renderer),
    dimensionar(largura, altura, razao) {
      renderer.setPixelRatio(razao);
      renderer.setSize(largura, altura, false);
    },
    liberar() {
      canvas.removeEventListener('webglcontextlost', perdeu);
      liberarArvore(scene);
      ambiente?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
