import type { ArestaGrafo, PlanoGrafo, TipoLayoutGrafo, VerticeGrafo } from './tipos.ts';
import { distanciasBfs } from './algoritmos.ts';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function add(a: Vec3, b: Vec3, s = 1): void {
  a.x += b.x * s;
  a.y += b.y * s;
  a.z += b.z * s;
}

function len(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

/** Relaxamento por molas puro (sem Three.js) para rodar em Node e navegador. */
export function distribuirForcas(
  pontos: Vec3[],
  arestas: readonly { a: number; b: number }[],
  iteracoes = 145,
): void {
  if (!pontos.length) return;
  const velocidades: Vec3[] = pontos.map(() => ({ x: 0, y: 0, z: 0 }));
  const delta: Vec3 = { x: 0, y: 0, z: 0 };

  function empurrar(a: number, b: number, forca: number) {
    add(velocidades[a], delta, forca);
    add(velocidades[b], delta, -forca);
  }

  for (let step = 0; step < iteracoes; step++) {
    for (let i = 0; i < pontos.length; i++) {
      velocidades[i].x = pontos[i].x * -0.048;
      velocidades[i].y = pontos[i].y * -0.048;
      velocidades[i].z = pontos[i].z * -0.048;
    }
    for (let a = 0; a < pontos.length; a++) {
      for (let b = 0; b < a; b++) {
        delta.x = pontos[a].x - pontos[b].x;
        delta.y = pontos[a].y - pontos[b].y;
        delta.z = pontos[a].z - pontos[b].z;
        const d = len(delta);
        empurrar(a, b, 7 / Math.max(0.02, d ** 3));
      }
    }
    for (const { a, b } of arestas) {
      delta.x = pontos[a].x - pontos[b].x;
      delta.y = pontos[a].y - pontos[b].y;
      delta.z = pontos[a].z - pontos[b].z;
      const d = len(delta);
      empurrar(a, b, -0.4 * (1 - 3.6 / Math.max(0.01, d)));
    }
    const resfriamento = 0.32 * (1 - step / iteracoes);
    for (let i = 0; i < pontos.length; i++) {
      const v = velocidades[i];
      const l = len(v);
      const escala = l > 2 ? (2 / l) * resfriamento : resfriamento;
      add(pontos[i], v, escala);
    }
  }
  normalizarRaio(pontos, 7.7);
}

export function normalizarRaio(pontos: Vec3[], raioAlvo = 7.7): void {
  if (!pontos.length) return;
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const p of pontos) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const cz = (minZ + maxZ) / 2;
  let raio = 1;
  for (const p of pontos) {
    const d = Math.hypot(p.x - cx, p.y - cy, p.z - cz);
    if (d > raio) raio = d;
  }
  const fator = raioAlvo / raio;
  for (const p of pontos) {
    p.x = Number(((p.x - cx) * fator).toFixed(3));
    p.y = Number(((p.y - cy) * fator).toFixed(3));
    p.z = Number(((p.z - cz) * fator).toFixed(3));
  }
}

export interface OpcoesLayout {
  plano?: PlanoGrafo;
  dirigido?: boolean;
  origem?: string;
  respeitarFixos?: boolean;
}

export function calcularLayout(
  vertices: readonly VerticeGrafo[],
  arestas: readonly ArestaGrafo[],
  tipo: TipoLayoutGrafo,
  opcoes: OpcoesLayout = {},
): VerticeGrafo[] {
  const n = vertices.length;
  if (!n) return [];
  const plano2d = opcoes.plano === '2d';
  const respeitarFixos = opcoes.respeitarFixos ?? true;
  const grupos = [...new Set(vertices.map((v) => v.grupo ?? 1))];
  const d =
    tipo === 'levels'
      ? distanciasBfs(vertices, arestas, Boolean(opcoes.dirigido), opcoes.origem ?? vertices[0].id)
      : vertices.map(() => 0);
  const contadores = new Map<number, number>();

  const pontos: Vec3[] = vertices.map((v, i) => {
    const a = (i * 2 * Math.PI) / n;
    const g = (grupos.indexOf(v.grupo ?? 1) * 2 * Math.PI) / Math.max(1, grupos.length);
    const nivel = d[i] === Infinity ? -1 : d[i];
    const j = contadores.get(nivel) ?? 0;
    contadores.set(nivel, j + 1);

    let x = 7 * Math.cos(a);
    let y = 7 * Math.sin(a);
    let z = 0;

    if (tipo === 'force') {
      z = 4 * Math.sin(a * 3 + 0.3);
    } else if (tipo === 'sphere') {
      if (plano2d) {
        const cols = Math.ceil(Math.sqrt(n));
        x = i % cols;
        y = -Math.floor(i / cols);
        z = 0;
      } else {
        const yy = 1 - (2 * (i + 0.5)) / n;
        const r = Math.sqrt(Math.max(0, 1 - yy * yy));
        x = r * Math.cos(i * 2.4);
        y = yy;
        z = r * Math.sin(i * 2.4);
      }
    } else if (tipo === 'spiral') {
      x = Math.cos(i * 0.9) * 4;
      y = i - n / 2;
      z = Math.sin(i * 0.9) * 4;
    } else if (tipo === 'groups') {
      x = Math.cos(g) * 6 + Math.cos(i * 2.4) * 2;
      y = Math.sin(g) * 6 + Math.sin(i * 2.4) * 2;
      z = Math.sin(i);
    } else if (tipo === 'layers') {
      x = (i % 4) * 3;
      y = -Math.floor(i / 4) * 3;
      z = (i % 3) * 2;
    } else if (tipo === 'levels') {
      const totalNivel = d.filter((val) => val === d[i]).length;
      x = nivel * 4;
      y = 3 * (j - (totalNivel - 1) / 2);
      z = nivel * 1.5;
    }
    return { x, y, z: plano2d ? 0 : z };
  });

  if (tipo === 'force') {
    const mapa = new Map(vertices.map((v, i) => [v.id, i]));
    const pares = arestas
      .map((e) => ({ a: mapa.get(e.de)!, b: mapa.get(e.para)! }))
      .filter((e) => e.a !== undefined && e.b !== undefined);
    distribuirForcas(pontos, pares);
  } else {
    normalizarRaio(pontos, 7.7);
  }

  return vertices.map((v, i) => {
    if (respeitarFixos && v.fixo) return { ...v };
    return {
      ...v,
      x: pontos[i].x,
      y: pontos[i].y,
      z: plano2d ? v.z : pontos[i].z,
    };
  });
}

/** Separa comunidades pelo fator (0..100) a partir das posições base, preservando Z em 2D e vértices fixos. */
export function separarComunidades(
  base: readonly VerticeGrafo[],
  fator: number,
  plano: PlanoGrafo,
): VerticeGrafo[] {
  const grupos = [...new Set(base.map((v) => v.grupo ?? 1))];
  return base.map((v) => {
    if (v.fixo) return { ...v };
    const angulo = (2 * Math.PI * grupos.indexOf(v.grupo ?? 1)) / Math.max(1, grupos.length);
    const escala = 1 - fator * 0.005;
    const desloc = fator * 0.05;
    return {
      ...v,
      x: Number((v.x * escala + Math.cos(angulo) * desloc).toFixed(3)),
      y: Number((v.y * escala + Math.sin(angulo) * desloc).toFixed(3)),
      z: plano === '2d' ? v.z : Number((v.z * escala).toFixed(3)),
    };
  });
}
