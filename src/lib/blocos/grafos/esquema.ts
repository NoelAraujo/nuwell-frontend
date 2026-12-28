const texto = { type: 'string', maxLength: 240 };
const id = { type: 'string', minLength: 1, maxLength: 64, pattern: '^\\S(?:[^\\r\\n]*\\S)?$' };
const numero = { type: 'number', minimum: -1e6, maximum: 1e6 };
const cor = { type: 'string', pattern: '^#(?:[a-fA-F0-9]{3}|[a-fA-F0-9]{6})$' };
const logico = { type: 'boolean' };
const inteiro = (minimum: number, maximum: number) => ({ type: 'integer', minimum, maximum });

const vertice = {
  type: 'object',
  additionalProperties: false,
  required: ['id', 'x', 'y', 'z'],
  properties: {
    id,
    x: numero,
    y: numero,
    z: numero,
    rotulo: texto,
    cor,
    grupo: inteiro(1, 64),
    forma: { enum: ['sphere', 'cube', 'disc', 'cylinder'] },
    tamanho: { type: 'number', minimum: 0.6, maximum: 2 },
    fixo: logico,
    icone: { type: 'string', maxLength: 32 },
    modelo: texto,
  },
};

const aresta = {
  type: 'object',
  additionalProperties: false,
  required: ['de', 'para', 'peso'],
  properties: { de: id, para: id, peso: { type: 'number' }, cor, destaque: inteiro(1, 2), rotulo: texto },
};

export const ESQUEMA_DADOS_GRAFOS = {
  type: 'object',
  additionalProperties: false,
  properties: {
    figuraTikz: {
      type: 'object',
      additionalProperties: false,
      required: ['tikz', 'alt', 'legenda'],
      properties: {
        tikz: { type: 'string', minLength: 1 },
        alt: { type: 'string' },
        legenda: { type: 'string' },
        tikzMotor: { enum: ['auto', 'proprio', 'tex'] },
        tikzBibliotecas: { type: 'array', items: { type: 'string' } },
      },
    },
    porEtapas: logico,
    conjuntos: { type: 'array', maxItems: 6, items: texto },
    nomes: { enum: ['nenhum', 'letras', 'numeros'] },
    titulo: texto,
    dirigido: logico,
    pesos: logico,
    plano: { enum: ['2d', '3d'] },
    modoInicial: { enum: ['construir', 'explorar', 'demonstrar'] },
    vertices: { type: 'array', maxItems: 64, items: vertice },
    arestas: { type: 'array', maxItems: 4032, items: aresta },
    origem: texto,
    destino: texto,
    algoritmo: { enum: ['BFS', 'DFS', 'Dijkstra', 'Prim', 'Kruskal', 'Propagação'] },
    passo: inteiro(0, 10000),
    saltos: inteiro(0, 64),
    velocidade: inteiro(150, 1800),
    profundidade: inteiro(0, 100),
    ocultarExterior: logico,
    mostrarDistancias: logico,
    zoom: { type: 'number', minimum: 0.1, maximum: 5 },
    giro: numero,
    inclinacao: numero,
    rolagem: numero,
    dx: numero,
    dy: numero,
    dz: numero,
  },
};
