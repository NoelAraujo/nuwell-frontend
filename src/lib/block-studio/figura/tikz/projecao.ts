import * as THREE from 'three';
import type { ImagemFiguraTikz } from '../../../tikz/proprio/imagem.ts';
import type { Elemento, Figura, Vetor3 } from '../../../tikz/proprio/modelo.ts';

export type QuadroFigura = {
  larguraBase: number;
  alturaBase: number;
  centro: Vetor3;
  deslocX: number;
  deslocY: number;
  largura: number;
  altura: number;
};
export type ImagemProjetavel = ImagemFiguraTikz & { quadro: QuadroFigura };
export type PontoVista = [number, number];
export type AlvoFigura = {
  id: string;
  tipo: Elemento['tipo'];
  trechos?: Array<{ pontos: PontoVista[]; fechado: boolean }>;
  x: number;
  y: number;
  raio?: number;
  largura?: number;
  altura?: number;
  linha?: boolean;
  preenchido?: boolean;
  bounds: { x: number; y: number; largura: number; altura: number };
};

const PX_CM = 96 / 2.54;
const mais = (a: Vetor3, b?: Vetor3): Vetor3 => [a[0] + (b?.[0] ?? 0), a[1] + (b?.[1] ?? 0), a[2] + (b?.[2] ?? 0)];
const ponto = (x: number, y: number): PontoVista => [x, y];
const distSegmento = (p: PontoVista, a: PontoVista, b: PontoVista): number => {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
const dentroPoligono = (p: PontoVista, pontos: PontoVista[]) => {
  let dentro = false;
  for (let i = 0, j = pontos.length - 1; i < pontos.length; j = i++) {
    const [xi, yi] = pontos[i],
      [xj, yj] = pontos[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
};
function camera(imagem: ImagemProjetavel): THREE.PerspectiveCamera {
  const q = imagem.quadro,
    c = imagem.camera;
  const cam = new THREE.PerspectiveCamera(30, q.larguraBase / q.alturaBase, 0.0001, 1e9);
  cam.position.set(...c.posicao);
  cam.up.set(...c.cima);
  cam.lookAt(...c.alvo);
  cam.updateMatrixWorld(true);
  return cam;
}
function projetarPonto(
  figura: Figura,
  imagem: ImagemProjetavel,
  cam: THREE.PerspectiveCamera | null,
  p: Vetor3,
): PontoVista {
  const q = imagem.quadro;
  if (figura.dimensao === 2)
    return ponto(
      (p[0] - q.centro[0]) * PX_CM + q.larguraBase / 2 + q.deslocX,
      -(p[1] - q.centro[1]) * PX_CM + q.alturaBase / 2 + q.deslocY,
    );
  const v = new THREE.Vector3(...p).project(cam!);
  return ponto((v.x * 0.5 + 0.5) * q.larguraBase + q.deslocX, (-v.y * 0.5 + 0.5) * q.alturaBase + q.deslocY);
}

/** Projeta geometria no mesmo referencial de pixels da imagem, sem criar contexto WebGL. */
export function projetarElementos(figura: Figura, imagem: ImagemProjetavel): AlvoFigura[] {
  const cam = figura.dimensao === 3 ? camera(imagem) : null;
  const q = imagem.quadro;
  const rotulos = new Map((imagem.rotulos ?? []).map((r) => [r.id, r]));
  const result: AlvoFigura[] = [];
  for (const e of figura.elementos) {
    if (e.oculto) continue;
    const d = e.desloc;
    if (e.tipo === 'traco') {
      const trechos = e.trechos.map((t) => ({
        pontos: t.pontos.map((p) => projetarPonto(figura, imagem, cam, mais(p, d))),
        fechado: t.fechado,
      }));
      const todos = trechos.flatMap((t) => t.pontos);
      if (!todos.length) continue;
      const xs = todos.map((p) => p[0]),
        ys = todos.map((p) => p[1]);
      const x = Math.min(...xs),
        y = Math.min(...ys),
        largura = Math.max(...xs) - x,
        altura = Math.max(...ys) - y;
      result.push({
        id: e.id,
        tipo: e.tipo,
        trechos,
        x: x + largura / 2,
        y: y + altura / 2,
        largura,
        altura,
        linha: e.traco,
        preenchido: e.preenchimento !== null,
        bounds: { x, y, largura, altura },
      });
    } else if (e.tipo === 'texto') {
      const r = rotulos.get(e.id);
      const [x, y] = projetarPonto(figura, imagem, cam, mais(e.pos, d));
      const rx = r?.x ?? x,
        ry = r?.y ?? y;
      const largura = r?.largura ?? 0,
        altura = r?.altura ?? 0;
      result.push({
        id: e.id,
        tipo: e.tipo,
        x: rx + largura / 2,
        y: ry + altura / 2,
        largura,
        altura,
        bounds: { x: rx, y: ry, largura, altura },
      });
    } else {
      const centro = e.tipo === 'esfera' ? mais(e.centro, d) : mais(e.pos, d);
      const [x, y] = projetarPonto(figura, imagem, cam, centro);
      let raio: number;
      if (figura.dimensao === 2) raio = e.tipo === 'esfera' ? e.raio * PX_CM : 3 + e.tamanho * 1.5;
      else {
        const dist = new THREE.Vector3(...centro).distanceTo(cam!.position);
        const pxPorUnidade = q.alturaBase / (2 * dist * Math.tan(Math.PI / 12));
        raio = e.tipo === 'esfera' ? e.raio * pxPorUnidade : 2.2 + e.tamanho;
      }
      result.push({
        id: e.id,
        tipo: e.tipo,
        x,
        y,
        raio,
        largura: 2 * raio,
        altura: 2 * raio,
        bounds: { x: x - raio, y: y - raio, largura: 2 * raio, altura: 2 * raio },
      });
    }
  }
  return result;
}

/** Retorna o ID desenhado por baixo do ponto, priorizando o último elemento. */
export function selecionarNaImagem(alvos: readonly AlvoFigura[], x: number, y: number, tolerancia = 8): string | null {
  if (![x, y, tolerancia].every(Number.isFinite) || tolerancia < 0) return null;
  const p: PontoVista = [x, y];
  for (let i = alvos.length - 1; i >= 0; i--) {
    const a = alvos[i];
    if (
      a.tipo === 'texto' &&
      x >= a.bounds.x - tolerancia &&
      x <= a.bounds.x + a.bounds.largura + tolerancia &&
      y >= a.bounds.y - tolerancia &&
      y <= a.bounds.y + a.bounds.altura + tolerancia
    )
      return a.id;
    if (a.tipo === 'ponto' || a.tipo === 'esfera') {
      if (Math.hypot(x - a.x, y - a.y) <= (a.raio ?? 0) + tolerancia) return a.id;
      continue;
    }
    for (const t of a.trechos ?? []) {
      if ((t.fechado || a.preenchido) && t.pontos.length >= 3 && dentroPoligono(p, t.pontos)) return a.id;
      if (a.linha !== false) {
        for (let j = 1; j < t.pontos.length; j++)
          if (distSegmento(p, t.pontos[j - 1], t.pontos[j]) <= tolerancia) return a.id;
        if (t.fechado && t.pontos.length > 2 && distSegmento(p, t.pontos.at(-1)!, t.pontos[0]) <= tolerancia)
          return a.id;
      }
    }
  }
  return null;
}

/** Converte delta em pixels CSS para deslocamento no plano da câmera / plano XY. */
export function deslocamentoNaVista(figura: Figura, imagem: ImagemProjetavel, dx: number, dy: number): Vetor3 {
  if (![dx, dy].every(Number.isFinite)) return [0, 0, 0];
  if (figura.dimensao === 2) return [dx / PX_CM, -dy / PX_CM, 0];
  const cam = camera(imagem),
    q = imagem.quadro;
  const frente = new THREE.Vector3(...imagem.camera.alvo).sub(new THREE.Vector3(...cam.position));
  const distancia = frente.length();
  if (!Number.isFinite(distancia) || distancia < 1e-12 || q.alturaBase <= 0) return [0, 0, 0];
  frente.normalize();
  const cima = cam.up.clone().normalize();
  const direita = new THREE.Vector3().crossVectors(frente, cima).normalize();
  const escala = (2 * distancia * Math.tan(Math.PI / 12)) / q.alturaBase;
  const delta = direita.multiplyScalar(dx * escala).add(cima.multiplyScalar(-dy * escala));
  return [delta.x, delta.y, delta.z];
}
