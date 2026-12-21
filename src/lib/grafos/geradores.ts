import {
  LIMITE_VERTICES,
  type ArestaGrafo,
  type PlanoGrafo,
  type TipoGeradorGrafo,
  type VerticeGrafo,
} from './tipos.ts';
import { calcularLayout } from './layouts.ts';

export interface ControleGerador {
  chave: string;
  rotulo: string;
  rotuloEn: string;
  padrao: number | string;
  min?: number;
  max?: number;
}

export const NOMES_GERADORES: Readonly<Record<TipoGeradorGrafo, { pt: string; en: string }>> = {
  tree: { pt: 'Árvore', en: 'Tree' },
  bipartite: { pt: 'Bipartido', en: 'Bipartite' },
  neural: { pt: 'Rede neural', en: 'Neural network' },
  smallworld: { pt: 'Pequeno mundo', en: 'Small world' },
  random: { pt: 'Aleatório', en: 'Random' },
  hypercube: { pt: 'Hipercubo', en: 'Hypercube' },
  grid: { pt: 'Grade 3D', en: '3D Grid' },
  communities: { pt: 'Comunidades', en: 'Communities' },
  complete: { pt: 'Completo', en: 'Complete' },
  ring: { pt: 'Anel', en: 'Ring' },
  star: { pt: 'Estrela', en: 'Star' },
};

export const CONTROLES_GERADORES: Readonly<Record<TipoGeradorGrafo, readonly ControleGerador[]>> = {
  tree: [
    { chave: 'n', rotulo: 'Vértices', rotuloEn: 'Vertices', padrao: 12, min: 2, max: 64 },
    { chave: 'branch', rotulo: 'Ramificação', rotuloEn: 'Branching', padrao: 2, min: 1, max: 8 },
  ],
  bipartite: [
    { chave: 'left', rotulo: 'Parte A', rotuloEn: 'Part A', padrao: 5, min: 1, max: 32 },
    { chave: 'right', rotulo: 'Parte B', rotuloEn: 'Part B', padrao: 5, min: 1, max: 32 },
  ],
  neural: [
    { chave: 'layers', rotulo: 'Camadas (ex. 3,5,2)', rotuloEn: 'Layers (e.g. 3,5,2)', padrao: '3,5,2' },
    { chave: 'density', rotulo: 'Densidade', rotuloEn: 'Density', padrao: 0.7, min: 0, max: 1 },
  ],
  smallworld: [
    { chave: 'n', rotulo: 'Vértices', rotuloEn: 'Vertices', padrao: 16, min: 3, max: 64 },
    { chave: 'k', rotulo: 'Vizinhos', rotuloEn: 'Neighbors', padrao: 4, min: 2, max: 12 },
    { chave: 'rewire', rotulo: 'Reconexão', rotuloEn: 'Rewire prob.', padrao: 0.15, min: 0, max: 1 },
  ],
  random: [
    { chave: 'n', rotulo: 'Vértices', rotuloEn: 'Vertices', padrao: 16, min: 1, max: 64 },
    { chave: 'p', rotulo: 'Probabilidade', rotuloEn: 'Probability', padrao: 0.2, min: 0, max: 1 },
  ],
  hypercube: [{ chave: 'dim', rotulo: 'Dimensão', rotuloEn: 'Dimension', padrao: 3, min: 1, max: 6 }],
  grid: [
    { chave: 'x', rotulo: 'X', rotuloEn: 'X', padrao: 3, min: 1, max: 8 },
    { chave: 'y', rotulo: 'Y', rotuloEn: 'Y', padrao: 3, min: 1, max: 8 },
    { chave: 'z', rotulo: 'Z', rotuloEn: 'Z', padrao: 2, min: 1, max: 8 },
  ],
  communities: [
    { chave: 'groups', rotulo: 'Comunidades', rotuloEn: 'Communities', padrao: 3, min: 2, max: 8 },
    { chave: 'each', rotulo: 'Vértices por grupo', rotuloEn: 'Vertices per group', padrao: 5, min: 1, max: 16 },
    { chave: 'inside', rotulo: 'Densidade interna', rotuloEn: 'Internal density', padrao: 0.7, min: 0, max: 1 },
    { chave: 'outside', rotulo: 'Densidade externa', rotuloEn: 'External density', padrao: 0.08, min: 0, max: 1 },
  ],
  complete: [{ chave: 'n', rotulo: 'Vértices', rotuloEn: 'Vertices', padrao: 8, min: 1, max: 32 }],
  ring: [{ chave: 'n', rotulo: 'Vértices', rotuloEn: 'Vertices', padrao: 12, min: 3, max: 64 }],
  star: [{ chave: 'n', rotulo: 'Vértices', rotuloEn: 'Vertices', padrao: 12, min: 2, max: 64 }],
};

export interface ResultadoGerador {
  titulo: string;
  vertices: VerticeGrafo[];
  arestas: ArestaGrafo[];
  dirigido: boolean;
  origem: string;
  destino: string;
}

function criarRng(semente?: number): () => number {
  if (semente === undefined) return Math.random;
  let s = semente >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

export function gerarGrafo(
  tipo: TipoGeradorGrafo,
  opcoes: Record<string, string | number> = {},
  config: { plano?: PlanoGrafo; semente?: number } = {},
): ResultadoGerador {
  const controles = CONTROLES_GERADORES[tipo];
  if (!controles) throw new Error('Modelo desconhecido.');

  const vals: Record<string, string> = Object.fromEntries(controles.map((c) => [c.chave, String(c.padrao)]));
  for (const [k, v] of Object.entries(opcoes)) {
    if (!Object.hasOwn(vals, k)) throw new Error('Parâmetro desconhecido: ' + k);
    vals[k] = String(v);
  }

  const num = (k: string) => Number(vals[k]);

  for (const c of controles) {
    if (c.chave === 'layers') {
      if (!/^\d+(,\d+)+$/.test(vals.layers) || vals.layers.split(',').some((x) => Number(x) < 1)) {
        throw new Error('Camadas inválidas. Use inteiros positivos separados por vírgula (ex.: 3,5,2).');
      }
      continue;
    }
    const raw = vals[c.chave]?.trim();
    const v = Number(raw);
    if (!raw || !Number.isFinite(v)) throw new Error(`Parâmetro inválido: ${c.rotulo}.`);
    if (c.min !== undefined && v < c.min) throw new Error(`${c.rotulo} deve ser >= ${c.min}.`);
    if (c.max !== undefined && v > c.max) throw new Error(`${c.rotulo} deve ser <= ${c.max}.`);
    if (c.max !== undefined && c.max > 1 && !Number.isInteger(v)) {
      throw new Error(`${c.rotulo} deve ser um número inteiro.`);
    }
  }

  let n = Number(vals.n) || 0;
  if (tipo === 'hypercube') n = 2 ** num('dim');
  if (tipo === 'grid') n = num('x') * num('y') * num('z');
  if (tipo === 'bipartite') n = num('left') + num('right');
  if (tipo === 'communities') n = num('groups') * num('each');
  if (tipo === 'neural') n = vals.layers.split(',').reduce((acc, item) => acc + Number(item), 0);

  if (
    n < 1 ||
    n > LIMITE_VERTICES ||
    (tipo === 'smallworld' && (num('k') < 2 || num('k') >= n)) ||
    (tipo === 'hypercube' && (num('dim') < 1 || num('dim') > 6)) ||
    (tipo === 'tree' && num('branch') < 1)
  ) {
    throw new Error(`Confira os parâmetros. O limite é de ${LIMITE_VERTICES} vértices.`);
  }

  const rand = criarRng(config.semente);
  const verticesBase: VerticeGrafo[] = [];
  const arestas: ArestaGrafo[] = [];
  const pares = new Set<string>();

  for (let i = 0; i < n; i++) {
    const grupo =
      tipo === 'bipartite'
        ? i < num('left')
          ? 1
          : 2
        : tipo === 'communities'
          ? Math.floor(i / num('each')) + 1
          : 1;
    verticesBase.push({ id: `V${i + 1}`, x: 0, y: 0, z: 0, grupo });
  }

  const ligar = (a: number, b: number) => {
    if (a === b) return;
    const chave = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (pares.has(chave)) return;
    pares.add(chave);
    arestas.push({ de: verticesBase[a].id, para: verticesBase[b].id, peso: 1 });
  };

  if (tipo === 'tree') {
    const branch = Math.max(1, num('branch'));
    for (let i = 1; i < n; i++) ligar(Math.floor((i - 1) / branch), i);
  } else if (tipo === 'bipartite') {
    const left = num('left');
    for (let i = 0; i < left; i++) for (let j = left; j < n; j++) ligar(i, j);
  } else if (tipo === 'neural') {
    const camadas = vals.layers.split(',').map(Number);
    const densidade = num('density');
    let off = 0;
    for (let z = 0; z < camadas.length - 1; z++) {
      for (let i = off; i < off + camadas[z]; i++) verticesBase[i].grupo = z + 1;
      for (let i = off + camadas[z]; i < off + camadas[z] + camadas[z + 1]; i++) verticesBase[i].grupo = z + 2;
      for (let i = off; i < off + camadas[z]; i++) {
        for (let j = off + camadas[z]; j < off + camadas[z] + camadas[z + 1]; j++) {
          if (rand() < densidade) ligar(i, j);
        }
      }
      off += camadas[z];
    }
  } else if (tipo === 'hypercube') {
    const dim = num('dim');
    for (let i = 0; i < n; i++) {
      for (let bit = 0; bit < dim; bit++) {
        if (!(i & (1 << bit))) ligar(i, i ^ (1 << bit));
      }
    }
  } else if (tipo === 'grid') {
    const X = num('x'),
      Y = num('y'),
      Z = num('z');
    for (let z = 0; z < Z; z++) {
      for (let y = 0; y < Y; y++) {
        for (let x = 0; x < X; x++) {
          const i = x + X * (y + Y * z);
          if (x + 1 < X) ligar(i, i + 1);
          if (y + 1 < Y) ligar(i, i + X);
          if (z + 1 < Z) ligar(i, i + X * Y);
        }
      }
    }
  } else if (tipo === 'communities') {
    const inside = num('inside');
    const outside = num('outside');
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (rand() < (verticesBase[i].grupo === verticesBase[j].grupo ? inside : outside)) ligar(i, j);
      }
    }
  } else if (tipo === 'complete') {
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) ligar(i, j);
  } else if (tipo === 'star') {
    for (let i = 1; i < n; i++) ligar(0, i);
  } else if (tipo === 'ring' || tipo === 'smallworld') {
    const k = tipo === 'ring' ? 2 : Math.min(n - 1, num('k'));
    for (let i = 0; i < n; i++) {
      for (let d = 1; d <= Math.floor(k / 2); d++) ligar(i, (i + d) % n);
    }
    if (tipo === 'smallworld') {
      const rewire = num('rewire');
      for (const e of [...arestas]) {
        if (rand() < rewire) {
          const idx = arestas.indexOf(e);
          if (idx >= 0) arestas.splice(idx, 1);
          const a = verticesBase.findIndex((v) => v.id === e.de);
          const b = Math.floor(rand() * n);
          if (a >= 0 && b !== a && !arestas.some((x) => (x.de === e.de && x.para === verticesBase[b].id) || (x.de === verticesBase[b].id && x.para === e.de))) {
            arestas.push({ de: e.de, para: verticesBase[b].id, peso: 1 });
          }
        }
      }
    }
  } else if (tipo === 'random') {
    const p = num('p');
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (rand() < p) ligar(i, j);
      }
    }
  }

  const dirigido = tipo === 'neural';
  const vertices = calcularLayout(verticesBase, arestas, tipo === 'ring' ? 'circle' : 'force', {
    plano: config.plano ?? '3d',
    dirigido,
    respeitarFixos: false,
  });

  return {
    titulo: NOMES_GERADORES[tipo].pt,
    vertices,
    arestas,
    dirigido,
    origem: vertices[0]?.id ?? '',
    destino: vertices.at(-1)?.id ?? '',
  };
}
