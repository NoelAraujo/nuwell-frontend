import type { AlgoritmoGrafo, ArestaGrafo, DadosGrafos, QuadroGrafo, ResultadoComparacao, VerticeGrafo } from './tipos.ts';

export interface VizinhoGrafo {
  indice: number;
  aresta: number;
  peso: number;
}

export const ALGORITMOS_GRAFO: readonly AlgoritmoGrafo[] = [
  'BFS',
  'DFS',
  'Dijkstra',
  'Prim',
  'Kruskal',
  'Propagação',
] as const;

export const PSEUDOCODIGO: Readonly<Record<AlgoritmoGrafo, readonly string[]>> = {
  BFS: [
    'fila ← [origem]; dist[origem] ← 0',
    'enquanto fila não vazia:',
    '  retirar v da fila',
    '  para cada vizinho u de v:',
    '    se u não visitado: dist[u] ← dist[v] + 1; enfileirar u',
  ],
  DFS: [
    'pilha ← [origem]',
    'marcar o vértice atual como visitado',
    'visitar cada vizinho novo em profundidade',
    'retirar o vértice da pilha (retroceder)',
  ],
  Dijkstra: [
    'dist[origem] ← 0; fila ← {(0, origem)}',
    'enquanto fila não vazia:',
    '  retirar vértice v de menor distância',
    '  para cada aresta (v, u) de peso w:',
    '    se dist[v] + w < dist[u]: atualizar dist[u] e predecessor[u]',
  ],
  Prim: [
    'escolher uma raiz inicial',
    'expandir pela aresta de menor peso na fronteira',
    'somar pesos das arestas aceitas',
  ],
  Kruskal: [
    'ordenar todas as arestas do menor para o maior peso',
    'unir componentes distintos sem formar ciclos',
    'somar pesos das arestas aceitas',
  ],
  Propagação: [
    'ativar origem no salto 0',
    'para salto de 1 até limite:',
    '  ativar vizinhos ainda não alcançados',
  ],
};

export function construirAdjacencia(
  vertices: readonly VerticeGrafo[],
  arestas: readonly ArestaGrafo[],
  dirigido: boolean,
) {
  const indices = new Map(vertices.map((v, i) => [v.id, i]));
  const lista: VizinhoGrafo[][] = vertices.map(() => []);
  arestas.forEach(({ de, para, peso }, aresta) => {
    const a = indices.get(de);
    const b = indices.get(para);
    if (a === undefined || b === undefined || !Number.isFinite(peso)) return;
    lista[a].push({ indice: b, aresta, peso });
    if (!dirigido) lista[b].push({ indice: a, aresta, peso });
  });
  return { indices, lista };
}

export function grausVertices(vertices: readonly VerticeGrafo[], arestas: readonly ArestaGrafo[]): number[] {
  const indices = new Map(vertices.map((v, i) => [v.id, i]));
  const graus = vertices.map(() => 0);
  for (const a of arestas) {
    const i = indices.get(a.de);
    const j = indices.get(a.para);
    if (i !== undefined) graus[i]++;
    if (j !== undefined) graus[j]++;
  }
  return graus;
}

export function histogramaGraus(vertices: readonly VerticeGrafo[], arestas: readonly ArestaGrafo[]) {
  const mapa = new Map<number, number>();
  for (const g of grausVertices(vertices, arestas)) mapa.set(g, (mapa.get(g) ?? 0) + 1);
  return [...mapa.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([grau, quantidade]) => ({ grau, quantidade }));
}

export function distanciasBfs(
  vertices: readonly VerticeGrafo[],
  arestas: readonly ArestaGrafo[],
  dirigido: boolean,
  origemId: string,
): number[] {
  if (!vertices.length) return [];
  const { indices, lista } = construirAdjacencia(vertices, arestas, dirigido);
  const origem = indices.get(origemId) ?? 0;
  const dist = vertices.map(() => Infinity);
  dist[origem] = 0;
  const fila = [origem];
  while (fila.length) {
    const v = fila.shift()!;
    for (const { indice } of lista[v]) {
      if (dist[indice] === Infinity) {
        dist[indice] = dist[v] + 1;
        fila.push(indice);
      }
    }
  }
  return dist;
}

export function quadrosGrafo(d: Pick<DadosGrafos, 'algoritmo' | 'vertices' | 'arestas' | 'dirigido' | 'origem' | 'destino' | 'saltos'>): QuadroGrafo[] {
  const { algoritmo, vertices, arestas } = d;
  const quadros: QuadroGrafo[] = [];
  const visitados = new Set<number>();
  const dist: Record<number, number> = {};
  const pred: Record<number, number> = {};
  /** Por onde a busca chegou a cada vértice: a árvore até o passo atual. */
  const pai = new Map<number, { vertice: number; aresta: number }>();
  let pending = '';

  const nome = (i: number) => vertices[i]?.rotulo || vertices[i]?.id || String(i);

  function registrar(msg: string, line = 0, active: number[] = [], extra?: { rota?: number[]; custo?: number; atual?: number; volta?: QuadroGrafo['volta'] }) {
    quadros.push({
      msg,
      line,
      active: [...active],
      percorridas: [...pai.values()].map((via) => via.aresta),
      visited: [...visitados],
      pending,
      dist: { ...dist },
      pred: { ...pred },
      ...extra,
    });
  }

  if (!vertices.length) {
    registrar('Adicione vértices para começar.', 0);
    return quadros;
  }

  const { indices, lista } = construirAdjacencia(vertices, arestas, d.dirigido);
  const origem = indices.get(d.origem) ?? 0;
  // Destino vazio: o algoritmo percorre tudo o que alcança, sem parar em vértice nenhum.
  const completo = d.destino === '';
  const destino = completo ? -1 : (indices.get(d.destino) ?? vertices.length - 1);

  if (algoritmo === 'Prim' || algoritmo === 'Kruskal') {
    if (d.dirigido) {
      registrar('Escolha uma rede sem direção para obter uma árvore geradora.', 0);
      return quadros;
    }
    const ordenadas = arestas
      .map(({ de, para, peso }, i) => ({ a: indices.get(de)!, b: indices.get(para)!, peso, i }))
      .filter((e) => e.a !== undefined && e.b !== undefined && Number.isFinite(e.peso))
      .sort((a, b) => a.peso - b.peso);
    const componentes = vertices.map((_, i) => i);
    const escolhidas: number[] = [];
    let custo = 0;

    if (algoritmo === 'Kruskal') {
      pending = `${ordenadas.length} arestas ordenadas`;
      registrar('Ordene as arestas do menor para o maior peso.', 0, []);
      for (const e of ordenadas) {
        const antigo = componentes[e.b];
        if (componentes[e.a] === antigo) continue;
        componentes.forEach((c, i) => {
          if (c === antigo) componentes[i] = componentes[e.a];
        });
        escolhidas.push(e.i);
        custo += e.peso;
        visitados.add(e.a);
        visitados.add(e.b);
        componentes.forEach((c, i) => {
          dist[i] = c + 1;
        });
        pending = `${escolhidas.length} arestas · custo ${custo}`;
        registrar(`Una ${nome(e.a)} e ${nome(e.b)} · custo ${custo}`, 1, escolhidas, { custo });
      }
    } else {
      let raiz = origem;
      while (raiz >= 0) {
        visitados.add(raiz);
        dist[raiz] = 0;
        pending = `${escolhidas.length} arestas · custo ${custo}`;
        registrar('Inicie em ' + nome(raiz), 0, escolhidas, { custo });
        for (;;) {
          const proxima = ordenadas.find((e) => visitados.has(e.a) !== visitados.has(e.b));
          if (!proxima) break;
          const de = visitados.has(proxima.a) ? proxima.a : proxima.b;
          const para = de === proxima.a ? proxima.b : proxima.a;
          escolhidas.push(proxima.i);
          custo += proxima.peso;
          visitados.add(para);
          dist[para] = proxima.peso;
          pred[para] = de;
          pending = `${escolhidas.length} arestas · custo ${custo}`;
          registrar(`Una ${nome(de)} e ${nome(para)} · custo ${custo}`, 1, escolhidas, { custo });
        }
        raiz = vertices.findIndex((_, i) => !visitados.has(i));
      }
    }

    const tipo = escolhidas.length === vertices.length - 1 ? 'Árvore' : 'Floresta';
    pending = `${escolhidas.length} arestas · custo ${custo}`;
    registrar(`${tipo} geradora mínima · custo ${custo}`, 2, escolhidas, { custo });
    return quadros;
  }

  const ponderado = algoritmo === 'Dijkstra';
  const propagacao = algoritmo === 'Propagação';
  const ehDfs = algoritmo === 'DFS';

  if (ponderado && arestas.some((e) => e.peso < 0)) {
    registrar('Dijkstra exige pesos não negativos.', 0);
    return quadros;
  }

  const distancia = vertices.map(() => Infinity);
  const fronteira: number[] = [];
  distancia[origem] = 0;
  dist[origem] = 0;

  function atualizarFronteira() {
    if (ponderado) fronteira.sort((a, b) => distancia[a] - distancia[b]);
    const titulo = ponderado ? 'Fila de prioridade' : ehDfs ? 'Pilha' : 'Fila';
    const itens = fronteira.map((i) => (ponderado ? `${nome(i)} (${distancia[i]})` : nome(i)));
    pending = `${titulo} · ${itens.join(' → ') || 'vazia'}`;
  }

  function visitar(v: number, line: number) {
    visitados.add(v);
    const via = pai.get(v);
    if (via) pred[v] = via.vertice;
    dist[v] = distancia[v];
    atualizarFronteira();
    registrar('Visite ' + nome(v), line, via ? [via.aresta] : [], { atual: v });
  }

  function profundidade(v: number): boolean {
    fronteira.push(v);
    visitar(v, v === origem ? 0 : 2);
    if (v === destino) return true;
    for (const { indice, aresta } of lista[v]) {
      if (visitados.has(indice)) continue;
      distancia[indice] = distancia[v] + 1;
      pai.set(indice, { vertice: v, aresta });
      if (profundidade(indice)) return true;
    }
    fronteira.pop();
    atualizarFronteira();
    const anterior = pai.get(v)?.vertice;
    // O passo mostra onde a busca foi parar, não só de onde ela saiu.
    if (anterior === undefined) registrar(`Busca encerrada em ${nome(v)}`, 3, [], { atual: v });
    else registrar(`Volte de ${nome(v)} para ${nome(anterior)}`, 3, [], { atual: anterior, volta: { de: v, para: anterior } });
    return false;
  }

  if (ehDfs) {
    profundidade(origem);
  } else {
    fronteira.push(origem);
    while (fronteira.length) {
      if (ponderado) fronteira.sort((a, b) => distancia[a] - distancia[b]);
      const v = fronteira.shift()!;
      if (visitados.has(v)) continue;
      visitar(v, propagacao ? 1 : 2);
      if (!propagacao && v === destino) break;
      if (propagacao && distancia[v] >= d.saltos) continue;
      for (const { indice, aresta, peso } of lista[v]) {
        const nova = distancia[v] + (ponderado ? peso : 1);
        if (visitados.has(indice) || nova >= distancia[indice]) continue;
        distancia[indice] = nova;
        dist[indice] = nova;
        pai.set(indice, { vertice: v, aresta });
        pred[indice] = v;
        if (!fronteira.includes(indice)) fronteira.push(indice);
        atualizarFronteira();
        registrar(`${nome(indice)} · distância ${nova}`, propagacao ? 2 : 4, [aresta], { atual: v });
      }
    }
  }

  if (propagacao) {
    registrar(
      'Vértices alcançados · ' + visitados.size,
      2,
      [...pai.values()].map((e) => e.aresta),
    );
  } else if (completo) {
    // `visitados` guarda a ordem da visita; as arestas de `pai` formam a árvore da busca.
    const arvore = [...visitados].flatMap((v) => pai.get(v)?.aresta ?? []);
    registrar('Percurso completo · ' + [...visitados].map(nome).join(' → '), ehDfs ? 3 : 1, arvore);
  } else if (!visitados.has(destino)) {
    registrar('Destino inalcançável.', ehDfs ? 3 : 1);
  } else {
    const caminho = [destino];
    const ligacoes: number[] = [];
    while (caminho[0] !== origem) {
      const anterior = pai.get(caminho[0])!;
      ligacoes.unshift(anterior.aresta);
      caminho.unshift(anterior.vertice);
    }
    const custoFinal = ponderado ? distancia[destino] : ligacoes.length;
    const resumo = ponderado
      ? 'custo ' + distancia[destino]
      : ligacoes.length + (ligacoes.length === 1 ? ' aresta' : ' arestas');
    registrar(caminho.map(nome).join(' → ') + ' · ' + resumo, ehDfs ? 2 : 4, ligacoes, {
      rota: caminho,
      custo: custoFinal,
    });
  }
  return quadros;
}

export function compararAlgoritmos(
  d: Pick<DadosGrafos, 'vertices' | 'arestas' | 'dirigido' | 'origem' | 'destino' | 'saltos'>,
  algoritmos: readonly AlgoritmoGrafo[],
): ResultadoComparacao[] {
  const nome = (i: number) => d.vertices[i]?.rotulo || d.vertices[i]?.id || String(i);
  return algoritmos.map((algoritmo) => {
    const quadros = quadrosGrafo({ ...d, algoritmo });
    const ultimo = quadros.at(-1);
    return {
      algoritmo,
      passos: quadros.length,
      visitados: ultimo?.visited.length ?? 0,
      arestasAtivas: ultimo?.active.length ?? 0,
      mensagemFinal: ultimo?.msg ?? '',
      custo: ultimo?.custo,
      rota: ultimo?.rota?.map(nome),
    };
  });
}
