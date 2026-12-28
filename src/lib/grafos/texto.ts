import {
  LIMITE_VERTICES,
  type ArestaGrafo,
  type DadosGrafos,
  type VerticeGrafo,
} from './tipos.ts';
import { calcularLayout } from './layouts.ts';

const TOKEN = String.raw`("(?:\\.|[^"\\])*"|[^\s:"]+?)`;
const ATTRS = String.raw`(?:\s+cor=(#[a-f\d]{6}|#[a-f\d]{3}))?(?:\s+rotulo=${TOKEN})?`;
const RE_VERTICE = new RegExp(String.raw`^isolado\s+${TOKEN}${ATTRS}$`, 'i');
const RE_ARESTA = new RegExp(
  String.raw`^${TOKEN}\s*(->|--)\s*${TOKEN}(?:\s*:\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?))?${ATTRS}$`,
  'i',
);

function decodificarToken(valor: string): string {
  const texto = valor.startsWith('"') ? JSON.parse(valor) : valor;
  if (typeof texto !== 'string' || !texto.trim()) throw new Error('Nome ou rótulo vazio.');
  return texto;
}

export interface ResultadoTextoGrafo {
  vertices: VerticeGrafo[];
  arestas: ArestaGrafo[];
  dirigido?: boolean;
}

/**
 * Interpreta a sintaxe textual de grafos (`A -> B : 2`, `A -- B : 0`, `isolado A cor=#5845d9 rotulo="Servidor"`).
 * Quando `anteriores` é informado, preserva posições e estilos dos vértices que mantiveram o mesmo ID.
 */
export function parsearTextoGrafo(
  texto: string,
  anteriores: readonly VerticeGrafo[] = [],
  plano: '2d' | '3d' = '3d',
): ResultadoTextoGrafo {
  const previos = new Map(anteriores.map((v) => [v.id, v]));
  const vertices: VerticeGrafo[] = [];
  const arestas: ArestaGrafo[] = [];
  const ids = new Map<string, number>();
  const pares = new Set<string>();
  let dirigido: boolean | undefined;

  function obterIndice(raw: string): number {
    const id = decodificarToken(raw);
    if (!ids.has(id)) {
      if (vertices.length >= LIMITE_VERTICES) throw new Error(`Máximo de ${LIMITE_VERTICES} vértices.`);
      ids.set(id, vertices.length);
      const existente = previos.get(id);
      vertices.push(
        existente
          ? { ...existente }
          : { id, x: NaN, y: NaN, z: plano === '2d' ? 0 : NaN, grupo: (vertices.length % 3) + 1 },
      );
    }
    return ids.get(id)!;
  }

  for (const [i, linha] of texto.split(/\r?\n/).entries()) {
    const entrada = linha.trim();
    if (!entrada) continue;
    try {
      const decl = RE_VERTICE.exec(entrada);
      if (decl) {
        const [, nome, cor, rotulo] = decl;
        const v = vertices[obterIndice(nome)];
        if (cor) v.cor = cor;
        if (rotulo) v.rotulo = decodificarToken(rotulo);
        continue;
      }
      const match = RE_ARESTA.exec(entrada);
      if (!match) throw new Error('Formato inválido.');
      const [, deRaw, seta, paraRaw, pesoRaw = '1', cor, rotulo] = match;
      const a = obterIndice(deRaw);
      const b = obterIndice(paraRaw);
      const peso = Number(pesoRaw);
      if (!Number.isFinite(peso)) throw new Error('Peso inválido.');
      if (a === b) throw new Error('Laços não são aceitos.');
      const ehDirigido = seta === '->';
      if (dirigido === undefined) dirigido = ehDirigido;
      else if (dirigido !== ehDirigido) throw new Error('Não misture -> e --.');
      const chave = dirigido || a < b ? `${a}:${b}` : `${b}:${a}`;
      if (pares.has(chave)) throw new Error('Ligação duplicada.');
      pares.add(chave);
      const aresta: ArestaGrafo = { de: vertices[a].id, para: vertices[b].id, peso };
      if (cor) aresta.cor = cor;
      if (rotulo) aresta.rotulo = decodificarToken(rotulo);
      arestas.push(aresta);
    } catch (e) {
      const msg = e instanceof SyntaxError ? 'Texto entre aspas inválido.' : (e as Error).message;
      throw new Error(`Linha ${i + 1}: ${msg}`, { cause: e });
    }
  }

  const temNovos = vertices.some((v) => !Number.isFinite(v.x));
  if (temNovos) {
    const calculados = calcularLayout(
      vertices.map((v) => ({
        ...v,
        x: Number.isFinite(v.x) ? v.x : 0,
        y: Number.isFinite(v.y) ? v.y : 0,
        z: Number.isFinite(v.z) ? v.z : 0,
      })),
      arestas,
      'force',
      { plano, dirigido: dirigido ?? false, respeitarFixos: false },
    );
    vertices.forEach((v, i) => {
      if (!Number.isFinite(v.x)) {
        v.x = calculados[i].x;
        v.y = calculados[i].y;
        v.z = plano === '2d' ? 0 : calculados[i].z;
      }
    });
  }

  return { vertices, arestas, dirigido };
}

export function formatarTextoGrafo(d: Pick<DadosGrafos, 'vertices' | 'arestas' | 'dirigido'>): string {
  const quote = JSON.stringify;
  const attrs = (item: { cor?: string; rotulo?: string }) =>
    (item.cor ? ` cor=${item.cor}` : '') + (item.rotulo ? ` rotulo=${quote(item.rotulo)}` : '');
  const seta = d.dirigido ? ' -> ' : ' -- ';
  return [
    ...d.vertices.map((v) => `isolado ${quote(v.id)}${attrs(v)}`),
    ...d.arestas.map((e) => `${quote(e.de)}${seta}${quote(e.para)} : ${e.peso}${attrs(e)}`),
  ].join('\n');
}

/** Converte NDJSON avulso `grafo` v1 (múltiplas linhas) em patch de `DadosGrafos` + avisos. */
export function parsearAvulsoV1(ndjson: string): { dados: Partial<DadosGrafos>; avisos: string[] } {
  const linhas = ndjson
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!linhas.length) throw new Error('Esperava registros de grafo.');

  const header = JSON.parse(linhas[0]) as Record<string, unknown>;
  if (!header || typeof header !== 'object' || Array.isArray(header)) throw new Error('Linha 1: esperado um objeto.');
  if (header.f !== 'grafo' || header.v !== 1) throw new Error('Formato avulso desconhecido. Esperava grafo v1.');

  const avisos: string[] = [];
  const vertices: VerticeGrafo[] = [];
  const arestas: ArestaGrafo[] = [];
  const ids = new Set<string>();

  for (let i = 1; i < linhas.length; i++) {
    const row = JSON.parse(linhas[i]) as Record<string, unknown>;
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error(`Linha ${i + 1}: esperado um objeto.`);
    if (row.tipo === 'vertice') {
      if (arestas.length) throw new Error(`Linha ${i + 1}: vértice após aresta.`);
      const id = String(row.id ?? '');
      if (!id || ids.has(id) || vertices.length >= LIMITE_VERTICES) {
        throw new Error(`Linha ${i + 1}: vértice repetido ou além do limite de ${LIMITE_VERTICES}.`);
      }
      ids.add(id);
      const v: VerticeGrafo = {
        id,
        x: Number(row.x),
        y: Number(row.y),
        z: row.z === undefined ? 0 : Number(row.z),
      };
      if (row.rotulo !== undefined) v.rotulo = String(row.rotulo);
      if (row.cor !== undefined) v.cor = String(row.cor);
      if (row.grupo !== undefined) v.grupo = Number(row.grupo);
      if (row.forma !== undefined) v.forma = row.forma as VerticeGrafo['forma'];
      if (row.tamanho !== undefined) v.tamanho = Number(row.tamanho);
      if (row.fixo !== undefined) v.fixo = Boolean(row.fixo);
      vertices.push(v);
    } else if (row.tipo === 'aresta') {
      const a: ArestaGrafo = {
        de: String(row.de ?? ''),
        para: String(row.para ?? ''),
        peso: row.peso === undefined ? 1 : Number(row.peso),
      };
      if (row.cor !== undefined) a.cor = String(row.cor);
      if (row.rotulo !== undefined) a.rotulo = String(row.rotulo);
      if (row.destaque === 1 || row.destaque === 2) a.destaque = row.destaque;
      arestas.push(a);
    } else {
      throw new Error(`Linha ${i + 1}: tipo de registro inválido.`);
    }
  }

  const dados: Partial<DadosGrafos> = {
    titulo: typeof header.titulo === 'string' ? header.titulo : '',
    dirigido: typeof header.dirigido === 'boolean' ? header.dirigido : false,
    pesos: typeof header.pesos === 'boolean' ? header.pesos : true,
    plano: header.plano === '2d' || header.plano === '3d' ? header.plano : '3d',
    vertices,
    arestas,
  };
  if (typeof header.origem === 'string') dados.origem = header.origem;
  if (typeof header.destino === 'string') dados.destino = header.destino;
  if (typeof header.algoritmo === 'string') dados.algoritmo = header.algoritmo as DadosGrafos['algoritmo'];
  if (header.passo === 'fim') dados.passo = 10000;
  else if (typeof header.passo === 'number') dados.passo = header.passo;
  if (typeof header.saltos === 'number') dados.saltos = header.saltos;
  if (typeof header.velocidade === 'number') dados.velocidade = header.velocidade;
  if (typeof header.zoom === 'number') dados.zoom = header.zoom;
  if (typeof header.giro === 'number') dados.giro = header.giro;
  if (typeof header.inclinacao === 'number') dados.inclinacao = header.inclinacao;
  if (typeof header.rolagem === 'number') dados.rolagem = header.rolagem;
  if (typeof header.dx === 'number') dados.dx = header.dx;
  if (typeof header.dy === 'number') dados.dy = header.dy;
  if (typeof header.dz === 'number') dados.dz = header.dz;
  if (header.modo === 'construir' || header.modo === 'explorar' || header.modo === 'demonstrar') {
    dados.modoInicial = header.modo;
  }
  if (typeof header.profundidade === 'number') dados.profundidade = header.profundidade;
  if (typeof header.ocultar === 'boolean') dados.ocultarExterior = header.ocultar;
  if (typeof header.distancias === 'boolean') dados.mostrarDistancias = header.distancias;
  if (Array.isArray(header.conjuntos)) dados.conjuntos = header.conjuntos.map(String).slice(0, 6);

  for (const ignorado of ['painel', 'apresentar', 'selecao', 'reproduzir']) {
    if (header[ignorado] !== undefined) {
      avisos.push(`Campo transitório "${ignorado}" do formato avulso foi ignorado.`);
    }
  }

  return { dados, avisos };
}

/** Exporta `DadosGrafos` para o formato NDJSON avulso `grafo` v1. */
export function formatarAvulsoV1(d: DadosGrafos): string {
  const header: Record<string, unknown> = {
    f: 'grafo',
    v: 1,
    titulo: d.titulo || 'Grafo',
    dirigido: d.dirigido,
    pesos: d.pesos,
    plano: d.plano,
    modo: d.modoInicial,
    zoom: Math.max(0.4, Math.min(2.22, d.zoom)),
    giro: d.giro,
    inclinacao: d.inclinacao,
    rolagem: d.rolagem,
    dx: d.dx,
    dy: d.dy,
    dz: d.dz,
    algoritmo: d.algoritmo,
    velocidade: d.velocidade,
    saltos: d.saltos,
    profundidade: d.profundidade,
    ocultar: d.ocultarExterior,
    distancias: d.mostrarDistancias,
  };
  if (d.conjuntos?.length) header.conjuntos = d.conjuntos;
  if (d.origem) header.origem = d.origem;
  if (d.destino || d.vertices.length) header.destino = d.destino;
  if (d.passo > 0) header.passo = d.passo;

  const linhas: Record<string, unknown>[] = [header];
  for (const v of d.vertices) {
    const item: Record<string, unknown> = { tipo: 'vertice', id: v.id, x: v.x, y: v.y, z: v.z };
    if (v.grupo !== undefined) item.grupo = v.grupo;
    if (v.forma !== undefined) item.forma = v.forma;
    if (v.tamanho !== undefined) item.tamanho = v.tamanho;
    if (v.fixo !== undefined) item.fixo = v.fixo;
    if (v.cor !== undefined) item.cor = v.cor;
    if (v.rotulo !== undefined) item.rotulo = v.rotulo;
    linhas.push(item);
  }
  for (const a of d.arestas) {
    const item: Record<string, unknown> = { tipo: 'aresta', de: a.de, para: a.para, peso: a.peso };
    if (a.cor !== undefined) item.cor = a.cor;
    if (a.rotulo !== undefined) item.rotulo = a.rotulo;
    if (a.destaque !== undefined) item.destaque = a.destaque;
    linhas.push(item);
  }
  return linhas.map((l) => JSON.stringify(l)).join('\n') + '\n';
}
