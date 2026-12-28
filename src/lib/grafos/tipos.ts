export type FormaVertice = 'sphere' | 'cube' | 'disc' | 'cylinder';
export type PlanoGrafo = '2d' | '3d';
export type ModoGrafo = 'construir' | 'explorar' | 'demonstrar';
export type AlgoritmoGrafo = 'BFS' | 'DFS' | 'Dijkstra' | 'Prim' | 'Kruskal' | 'Propagação';
export type TipoGeradorGrafo =
  | 'tree'
  | 'bipartite'
  | 'neural'
  | 'smallworld'
  | 'random'
  | 'hypercube'
  | 'grid'
  | 'communities'
  | 'complete'
  | 'ring'
  | 'star';
export type TipoLayoutGrafo = 'force' | 'circle' | 'sphere' | 'spiral' | 'groups' | 'layers' | 'levels';

export interface Posicao3D {
  x: number;
  y: number;
  z: number;
}

export interface VerticeGrafo extends Posicao3D {
  id: string;
  rotulo?: string;
  cor?: string;
  grupo?: number;
  forma?: FormaVertice;
  tamanho?: number;
  fixo?: boolean;
  icone?: string;
  modelo?: string;
}

export interface ArestaGrafo {
  de: string;
  para: string;
  peso: number;
  cor?: string;
  /** Realce com as cores do tema: 1 é a cor de destaque; 2, a segunda. */
  destaque?: number;
  rotulo?: string;
}

export interface CameraGrafo {
  zoom: number;
  giro: number;
  inclinacao: number;
  rolagem: number;
  dx: number;
  dy: number;
  dz: number;
}

export interface DadosGrafos extends CameraGrafo {
  figuraTikz?: {
    tikz: string;
    alt: string;
    legenda: string;
    tikzMotor?: 'auto' | 'proprio' | 'tex';
    tikzBibliotecas?: string[];
  };
  porEtapas: boolean;
  /** Rótulo dos nós sem texto próprio; ausente mantém o identificador. */
  nomes?: 'nenhum' | 'letras' | 'numeros';
  titulo: string;
  dirigido: boolean;
  pesos: boolean;
  plano: PlanoGrafo;
  modoInicial: ModoGrafo;
  vertices: VerticeGrafo[];
  arestas: ArestaGrafo[];
  origem: string;
  destino: string;
  algoritmo: AlgoritmoGrafo;
  passo: number;
  saltos: number;
  velocidade: number;
  profundidade: number;
  ocultarExterior: boolean;
  mostrarDistancias: boolean;
  /** Nomes dos conjuntos de vértices (por `grupo`), desenhados com um contorno em volta. */
  conjuntos?: string[];
}

export interface QuadroGrafo {
  msg: string;
  line: number;
  active: number[];
  /** Arestas por onde a busca já passou (a árvore até aqui); continuam destacadas nos passos seguintes. */
  percorridas?: number[];
  visited: number[];
  /** Vértice em que a busca está neste passo. */
  atual?: number;
  /** Ao retroceder: a aresta percorrida ao contrário, de `de` até `para`. */
  volta?: { de: number; para: number };
  pending: string;
  dist: Record<number, number>;
  pred: Record<number, number>;
  rota?: number[];
  custo?: number;
}

export interface VisualGrafo {
  nodes?: Record<number, string>;
  edges?: Record<number, string>;
  dim?: number[];
  hidden?: number[];
  labels?: Record<number, string>;
}

export interface ResultadoComparacao {
  algoritmo: AlgoritmoGrafo;
  passos: number;
  visitados: number;
  arestasAtivas: number;
  mensagemFinal: string;
  custo?: number;
  rota?: string[];
}

export const PALETA_GRUPOS = ['#6049dc', '#16a99b', '#f19a38', '#d94680', '#2b82d9', '#5ca632'] as const;
export const LIMITE_VERTICES = 64;
export const LIMITE_ARESTAS = 4032;
