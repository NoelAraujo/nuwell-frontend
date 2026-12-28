import { conferir } from '../conferirEsquema.ts';
import { ESQUEMA_DADOS_GRAFOS } from './esquema.ts';
import type { ArestaGrafo, DadosGrafos, VerticeGrafo } from '../../grafos/tipos.ts';

export type {
  AlgoritmoGrafo,
  ArestaGrafo,
  CameraGrafo,
  DadosGrafos,
  FormaVertice,
  ModoGrafo,
  PlanoGrafo,
  Posicao3D,
  QuadroGrafo,
  ResultadoComparacao,
  TipoGeradorGrafo,
  TipoLayoutGrafo,
  VerticeGrafo,
  VisualGrafo,
} from '../../grafos/tipos.ts';

const padroes = {
  porEtapas: false,
  titulo: '',
  dirigido: true,
  pesos: true,
  plano: '2d',
  modoInicial: 'construir',
  algoritmo: 'BFS',
  passo: 0,
  saltos: 2,
  velocidade: 800,
  profundidade: 100,
  ocultarExterior: false,
  mostrarDistancias: false,
  zoom: 1,
  giro: 25,
  inclinacao: 20,
  rolagem: 0,
  dx: 0,
  dy: 0,
  dz: 0,
} as const;

export function criarDadosGrafos(): DadosGrafos {
  return {
    ...padroes,
    titulo: 'Rotas e custos',
    vertices: [
      { id: 'A', x: -7, y: 0, z: 0 },
      { id: 'B', x: -3, y: 4, z: 1 },
      { id: 'C', x: 3, y: 4, z: -1 },
      { id: 'D', x: 7, y: 0, z: 0 },
    ],
    arestas: [
      { de: 'A', para: 'D', peso: 9 },
      { de: 'A', para: 'B', peso: 2 },
      { de: 'B', para: 'C', peso: 0 },
      { de: 'C', para: 'D', peso: 3 },
    ],
    origem: 'A',
    destino: 'D',
  };
}

export function completarDadosGrafos(d: Record<string, unknown>): DadosGrafos {
  const vertices = Array.isArray(d.vertices) ? (d.vertices as VerticeGrafo[]).map((v) => ({ ...v })) : [];
  const arestas = Array.isArray(d.arestas) ? (d.arestas as ArestaGrafo[]).map((a) => ({ ...a })) : [];
  return {
    ...padroes,
    origem: vertices[0]?.id ?? '',
    destino: vertices.at(-1)?.id ?? '',
    ...d,
    vertices,
    arestas,
  } as DadosGrafos;
}

export function tirarPadroesGrafos(d: Record<string, unknown>) {
  const compacto = { ...d };
  for (const [k, v] of Object.entries(padroes)) if (compacto[k] === v) delete compacto[k];
  return compacto;
}

export function validarDadosGrafos(valor: unknown): string | null {
  const erro = conferir(valor, ESQUEMA_DADOS_GRAFOS, 'grafos');
  if (erro) return erro;
  const d = completarDadosGrafos(valor as Record<string, unknown>);
  const ids = new Set(d.vertices.map((v) => v.id));
  if (ids.size !== d.vertices.length) return 'grafos.vertices: IDs repetidos.';
  for (const campo of ['origem', 'destino'] as const)
    // Destino vazio é válido: a busca percorre tudo.
    if (ids.size && !(campo === 'destino' && d.destino === '') ? !ids.has(d[campo]) : d[campo] !== '') return 'grafos.' + campo + ': vértice inexistente.';
  const pares = new Set<string>();
  for (const [i, a] of d.arestas.entries()) {
    if (a.de === a.para || !ids.has(a.de) || !ids.has(a.para)) return 'grafos.arestas[' + i + ']: extremos inválidos.';
    const par = [a.de, a.para];
    if (!d.dirigido) par.sort();
    const chave = JSON.stringify(par);
    if (pares.has(chave)) return 'grafos.arestas[' + i + ']: ligação repetida.';
    pares.add(chave);
  }
  return null;
}

/** Renomeia um vértice preservando todas as referências em arestas, origem e destino. */
export function renomearVerticeGrafo(d: DadosGrafos, idAntigo: string, idNovo: string): DadosGrafos {
  const limpo = idNovo.trim();
  if (!limpo || limpo === idAntigo || d.vertices.some((v) => v.id === limpo)) return d;
  return {
    ...d,
    vertices: d.vertices.map((v) => (v.id === idAntigo ? { ...v, id: limpo } : v)),
    arestas: d.arestas.map((a) => ({
      ...a,
      de: a.de === idAntigo ? limpo : a.de,
      para: a.para === idAntigo ? limpo : a.para,
    })),
    origem: d.origem === idAntigo ? limpo : d.origem,
    destino: d.destino === idAntigo ? limpo : d.destino,
  };
}
