import type { PerspectiveCamera, Quaternion } from 'three';
import { T } from '../three.js';
import { orientacao } from '../vista.js';

// As câmeras das cenas são ajustadas no palco do editor de cenas, que mede isto. O assunto fica na faixa livre
// entre o cabeçalho e o cartão da etapa, e é essa faixa que se encaixa na área livre de um bloco de qualquer formato.
const REFERENCIA = { largura: 678, altura: 638, escala: 0.825, topo: 0.52, livre: [70, 466] } as const;
const MARGEM = 0.02;

/** Vista de uma camada: [0, giro, inclinação, zoom, profundidade, giro lateral, panX, panY]. */
export type VistaMotor = number[];

export const COMPRIMENTO_DA_VISTA = 8;
export const completarVista = (valores: readonly number[]): VistaMotor =>
  Array.from({ length: COMPRIMENTO_DA_VISTA }, (_, i) => valores[i] ?? 0);

export interface Enquadramento {
  escala: number;
  q: Quaternion;
  /** Deslocamento do centro da cena em relação ao centro do palco, em pixels. */
  dx: number;
  dy: number;
  /** Quantas vezes o palco de referência foi ampliado. Pins acompanham. */
  ampliacao: number;
}

/** `ocupado`: altura (px) do cartão sobre a base do palco; a cena usa só o que sobra acima dele. */
export function enquadrar(vista: VistaMotor, largura: number, altura: number, ocupado = 0): Enquadramento {
  const [inicio, fim] = REFERENCIA.livre;
  const margem = altura * MARGEM;
  const livre = Math.max(altura * 0.25, altura - ocupado - 2 * margem);
  const ampliacao = Math.min(largura / REFERENCIA.largura, livre / (fim - inicio));
  const centroNaReferencia = (REFERENCIA.topo + vista[7]!) * REFERENCIA.altura - (inicio + fim) / 2;
  return {
    escala: (REFERENCIA.escala * ampliacao * vista[3]!) / 100,
    q: orientacao(vista),
    dx: vista[6]! * REFERENCIA.largura * ampliacao,
    dy: margem + livre / 2 + centroNaReferencia * ampliacao - altura / 2,
    ampliacao,
  };
}

export function aplicarEnquadramento(
  {
    camera,
    root,
  }: { camera: PerspectiveCamera; root: { quaternion: Quaternion; scale: { setScalar(n: number): void } } },
  { escala, q, dx, dy }: Enquadramento,
  largura: number,
  altura: number,
) {
  camera.fov = (2 * Math.atan(altura / 4400) * 180) / Math.PI;
  camera.aspect = largura / altura;
  camera.setViewOffset(largura, altura, -dx, -dy, largura, altura);
  camera.updateProjectionMatrix();
  root.quaternion.copy(q);
  root.scale.setScalar(escala);
  camera.updateMatrixWorld(true);
}

/** Ponto do mundo em pixels de layout do palco, e se está à frente da câmera. */
export function projetar(
  camera: PerspectiveCamera,
  ponto: InstanceType<typeof T.Vector3>,
  largura: number,
  altura: number,
) {
  const p = ponto.clone().project(camera);
  return { x: ((p.x + 1) * largura) / 2, y: ((1 - p.y) * altura) / 2, visivel: p.z >= -1 && p.z <= 1 };
}

/**
 * Deslocamento (fração do palco) que leva `ponto` (pixels de layout, na vista atual) ao lugar onde fica o centro da
 * cena sem deslocamento. O deslocamento só move a imagem depois da projeção, então um passo basta.
 */
export function deslocamentoParaCentralizar(
  vista: VistaMotor,
  ponto: { x: number; y: number },
  largura: number,
  altura: number,
  ocupado: number,
): [panX: number, panY: number] {
  const centrado = enquadrar([...vista.slice(0, 6), 0, 0], largura, altura, ocupado);
  const { ampliacao } = centrado;
  return [
    vista[6]! + (largura / 2 + centrado.dx - ponto.x) / (REFERENCIA.largura * ampliacao),
    vista[7]! + (altura / 2 + centrado.dy - ponto.y) / (REFERENCIA.altura * ampliacao),
  ];
}
