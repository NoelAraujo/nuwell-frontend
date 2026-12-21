import type { Group, Mesh, Object3D, PerspectiveCamera } from 'three';
import { T } from '../three.js';
import type { AncoraMontagem } from '../tipos.ts';
import { ESCALA_DA_PECA } from './ancora.ts';

const COR_DO_CONTORNO = 0x4c6ef5;
/** Contornos acima das marcas (renderOrder 40) e do pulso (41). */
const ORDEM_DO_CONTORNO = 60;

export interface Selecao {
  /** Peças sob o ponto (pixels de layout do palco), da frente para trás, sem repetir. */
  pecasEm(x: number, y: number): string[];
  /** Onde o ponto cai no plano da peça, nas coordenadas da montagem (y para o fundo). */
  planoEm(x: number, y: number, id: string): [x: number, y: number] | null;
  /** Ponto da peça mais à frente sob o cursor, no sistema das âncoras (80 = 1:1). */
  pontoEm(x: number, y: number): AncoraMontagem | null;
  destacar(ids: string[]): void;
  /** Mantém os contornos colados nas peças. Devolve true se há contorno. */
  acompanhar(): boolean;
  liberar(): void;
}

function idDaPeca(no: Object3D): string | null {
  for (let p: Object3D | null = no; p; p = p.parent)
    if (typeof p.userData.id === 'string') return p.userData.id as string;
  return null;
}
const escondida = (no: Object3D) => {
  for (let p: Object3D | null = no; p; p = p.parent) if (!p.visible) return true;
  return false;
};

/** Escolha, arraste e contorno de peças com o ponteiro (só no estúdio). */
export function criarSelecao(
  camera: PerspectiveCamera,
  root: Group,
  solids: () => Map<string, Group>,
  palco: () => { largura: number; altura: number },
  invalidar: () => void,
): Selecao {
  const raio = new T.Raycaster();
  const contornos = new Map<string, InstanceType<typeof T.BoxHelper>>();

  function apontar(x: number, y: number) {
    const { largura, altura } = palco();
    raio.setFromCamera(new T.Vector2((2 * x) / largura - 1, 1 - (2 * y) / altura), camera);
  }
  /** Acertos em malhas visíveis, da frente para trás. */
  function acertos(x: number, y: number) {
    apontar(x, y);
    const visiveis = [...solids().values()].filter((g) => g.visible);
    return raio.intersectObjects(visiveis, true).filter(({ object }) => (object as Mesh).isMesh && !escondida(object));
  }
  function remover(contorno: InstanceType<typeof T.BoxHelper>) {
    contorno.removeFromParent();
    contorno.geometry.dispose();
    (contorno.material as { dispose(): void }).dispose();
  }
  function criarContorno(holder: Group) {
    const contorno = new T.BoxHelper(holder, COR_DO_CONTORNO);
    const material = contorno.material as InstanceType<typeof T.LineBasicMaterial>;
    material.depthTest = false;
    material.transparent = true;
    contorno.renderOrder = ORDEM_DO_CONTORNO;
    // As medidas da caixa já estão no espaço do mundo: dentro de `root` ela giraria duas vezes.
    root.parent?.add(contorno);
    return contorno;
  }

  return {
    pecasEm(x, y) {
      const ids: string[] = [];
      for (const { object } of acertos(x, y)) {
        const id = idDaPeca(object);
        if (id && !ids.includes(id)) ids.push(id);
      }
      return ids;
    },
    pontoEm(x, y) {
      for (const { object, point } of acertos(x, y)) {
        const id = idDaPeca(object);
        const rotor = id ? solids().get(id)?.children[0] : null;
        if (!id || !rotor) continue;
        root.updateMatrixWorld(true);
        const local = rotor.worldToLocal(point.clone());
        const arredondar = (n: number) => Math.round(n * ESCALA_DA_PECA * 100) / 100;
        return { peca: id, ponto: [arredondar(local.x), arredondar(local.y), arredondar(local.z)] };
      }
      return null;
    },
    planoEm(x, y, id) {
      const holder = solids().get(id);
      if (!holder) return null;
      apontar(x, y);
      root.updateMatrixWorld(true);
      const local = raio.ray
        .clone()
        .applyMatrix4(root.matrixWorld.clone().invert())
        .intersectPlane(new T.Plane(new T.Vector3(0, 0, 1), -holder.position.z), new T.Vector3());
      return local ? [local.x, local.y] : null;
    },
    destacar(ids) {
      const novos = new Set(ids);
      for (const [id, contorno] of contornos)
        if (!novos.has(id) || !solids().has(id)) {
          remover(contorno);
          contornos.delete(id);
        }
      for (const id of novos) {
        const holder = solids().get(id);
        if (holder && !contornos.has(id)) contornos.set(id, criarContorno(holder));
      }
      invalidar();
    },
    acompanhar() {
      for (const [id, contorno] of contornos) {
        const holder = solids().get(id);
        if (holder) contorno.setFromObject(holder);
        contorno.visible = !!holder?.visible;
      }
      return contornos.size > 0;
    },
    liberar() {
      for (const contorno of contornos.values()) remover(contorno);
      contornos.clear();
    },
  };
}
