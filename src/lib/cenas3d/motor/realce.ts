import type { Scene, Vector3 } from 'three';
import { T } from '../three.js';

const COR_DO_REALCE = 0x4c6ef5;
/** Acima das marcas (40, 41) e igual aos contornos das peças. */
const ORDEM_DO_REALCE = 60;

export interface Realce {
  /** Marcas (por índice) que ganham linha e pontos de realce. */
  definir(indices: number[]): void;
  /** Cola o realce nas âncoras; chamado a cada quadro. */
  acompanhar(): void;
  limpar(): void;
  liberar(): void;
}

interface Um {
  linha: InstanceType<typeof T.Line>;
  pontos: InstanceType<typeof T.Points>;
  indice: number;
}

/** Linha e pontos sobre o trajeto de um feixe ou fluxo escolhido (um pin se realça pelo CSS). */
export function criarRealce(scene: Scene, ancoras: (indice: number) => (Vector3 | null)[]): Realce {
  const grupo = new T.Group();
  scene.add(grupo);
  let itens: Um[] = [];

  function criar(indice: number): Um {
    const n = ancoras(indice).length;
    const geometria = new T.BufferGeometry();
    geometria.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(n * 3), 3));
    const linha = new T.Line(
      geometria,
      new T.LineBasicMaterial({ color: COR_DO_REALCE, depthTest: false, transparent: true, opacity: 0.9 }),
    );
    const pontos = new T.Points(
      geometria,
      new T.PointsMaterial({ color: COR_DO_REALCE, size: 9, sizeAttenuation: false, depthTest: false }),
    );
    for (const no of [linha, pontos]) {
      no.renderOrder = ORDEM_DO_REALCE;
      no.frustumCulled = false;
      grupo.add(no);
    }
    return { linha, pontos, indice };
  }
  function limpar() {
    for (const { linha, pontos } of itens) {
      linha.geometry.dispose();
      (linha.material as { dispose(): void }).dispose();
      (pontos.material as { dispose(): void }).dispose();
    }
    grupo.clear();
    itens = [];
  }

  return {
    definir(indices) {
      limpar();
      itens = indices.map(criar);
    },
    acompanhar() {
      for (const { linha, pontos, indice } of itens) {
        const trajeto = ancoras(indice);
        const completo = trajeto.every(Boolean);
        linha.visible = pontos.visible = completo;
        if (!completo) continue;
        const posicao = linha.geometry.getAttribute('position');
        trajeto.forEach((p, i) => posicao.setXYZ(i, p!.x, p!.y, p!.z));
        posicao.needsUpdate = true;
      }
    },
    limpar,
    liberar() {
      limpar();
      grupo.removeFromParent();
    },
  };
}
