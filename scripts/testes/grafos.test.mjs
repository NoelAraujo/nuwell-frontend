// MEMÓRIA: não remover este import. Execute via npm test -- scripts/grafos.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parsear, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { criarDadosGrafos, renomearVerticeGrafo } from '../../src/lib/blocos/grafos/modelo.ts';
import { quadrosGrafo, compararAlgoritmos, PSEUDOCODIGO, histogramaGraus } from '../../src/lib/blocos/grafos/quadros.ts';
import { projetarPontosSvg, renderizarGrafoSvg } from '../../src/lib/blocos/grafos/svg.ts';
import { apagar, temaGrafo } from '../../src/lib/blocos/grafos/tema.ts';
import { contrastRatio } from '../../src/lib/block-studio/cores.ts';
import { gerarGrafo, NOMES_GERADORES } from '../../src/lib/grafos/geradores.ts';
import { calcularLayout, separarComunidades } from '../../src/lib/grafos/layouts.ts';
import {
  parsearTextoGrafo,
  formatarTextoGrafo,
  parsearAvulsoV1,
  formatarAvulsoV1,
} from '../../src/lib/grafos/texto.ts';
import { collectSlideFragments } from '../../src/lib/slides/slideFragments.ts';

const wire = (d = {}, T = 'grafos') =>
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Grafos' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'Grafos' },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['modelo']] },
    },
    { i: 'modelo', T, d },
  ]
    .map((r) => JSON.stringify(r))
    .join('\n') + '\n';

const ler = (d = {}) => {
  const r = parsear(wire(d));
  assert.equal(r.ok, true, r.erro);
  return r.deck;
};

test('Grafos preserva a cena, câmera estendida e aceita o bloco vazio', () => {
  ler();
  const d = {
    ...criarDadosGrafos(),
    plano: '3d',
    giro: 44,
    inclinacao: 15,
    rolagem: 5,
    dx: 1.5,
    dy: -0.5,
    dz: 0.25,
    modoInicial: 'demonstrar',
    velocidade: 600,
    profundidade: 2,
    ocultarExterior: true,
    mostrarDistancias: true,
    passo: 2,
  };
  const r = parsear(paraNDJSON(ler(d)));
  assert.ok(r.ok, r.erro);
  assert.deepEqual(r.deck.slides[0].blocks[0].data, d);
  for (const patch of [
    { origem: 'Z' },
    { vertices: [d.vertices[0], d.vertices[0]] },
    { arestas: [...d.arestas, d.arestas[0]] },
    { passo: -1 },
    { arestas: [{ de: 'A', para: 'A', peso: 2 }] },
    { velocidade: 50 },
  ])
    assert.equal(parsear(wire({ ...d, ...patch })).ok, false);
});

test('BFS minimiza saltos, Dijkstra respeita peso zero e comparação funciona', () => {
  const d = criarDadosGrafos();
  const qBfs = quadrosGrafo(d);
  assert.deepEqual(qBfs.at(-1).active, [0]);
  assert.ok(qBfs.at(-1).line >= 0 && qBfs.at(-1).line < PSEUDOCODIGO.BFS.length);
  const qDij = quadrosGrafo({ ...d, algoritmo: 'Dijkstra' });
  assert.match(qDij.at(-1).msg, /custo 5/);
  assert.equal(qDij.at(-1).custo, 5);
  assert.deepEqual(qDij.at(-1).rota, [0, 1, 2, 3]);
  const comp = compararAlgoritmos(d, ['BFS', 'Dijkstra']);
  assert.equal(comp[0].custo, 1);
  assert.equal(comp[1].custo, 5);
  assert.deepEqual(comp[1].rota, ['A', 'B', 'C', 'D']);
  for (const algoritmo of ['DFS', 'Prim', 'Kruskal', 'Propagação'])
    assert.ok(quadrosGrafo({ ...d, dirigido: false, algoritmo }).length > 1);
});

test('Sem destino, a busca percorre tudo o que alcança e termina na árvore', () => {
  const d = { ...criarDadosGrafos(), destino: '' };
  for (const [algoritmo, ordem] of [
    ['DFS', 'A → D → B → C'],
    ['BFS', 'A → D → B → C'],
    ['Dijkstra', 'A → B → C → D'],
  ]) {
    const quadros = quadrosGrafo({ ...d, algoritmo });
    assert.equal(quadros.at(-1).msg, 'Percurso completo · ' + ordem);
    assert.equal(quadros.at(-1).active.length, 3);
    assert.equal(quadros.at(-1).rota, undefined);
  }
  // As setas já percorridas ficam marcadas até o fim, também ao retroceder.
  const dfs = quadrosGrafo({ ...d, algoritmo: 'DFS' });
  const trilha = dfs.map((q) => q.percorridas.length);
  assert.deepEqual(trilha, [...trilha].sort((a, b) => a - b));
  assert.equal(trilha.at(-1), 3);
  const volta = dfs.findIndex((q) => q.msg.startsWith('Volte'));
  const svg = renderizarGrafoSvg({ ...d, algoritmo: 'DFS' }, { etapa: volta + 1 });
  assert.equal(dfs[volta].active.length, 0);
  assert.equal(svg.match(/<line[^>]*stroke-width="6.5"/g).length, trilha[volta]);
  // A volta mostra onde a busca foi parar: na frase, no anel e na seta.
  assert.equal(dfs[volta].msg, 'Volte de D para A');
  assert.deepEqual([dfs[volta].atual, dfs[volta].volta], [0, { de: 3, para: 0 }]);
  assert.match(svg, /class="grafo-volta"/);
  assert.equal(dfs.at(-2).msg, 'Busca encerrada em A');
  // Visitado e não visitado precisam se distinguir de longe, no claro e no escuro.
  for (const fundo of ['#ffffff', '#171b20']) {
    const tema = temaGrafo(fundo, '#2f8f5b', fundo === '#ffffff' ? '#243c30' : '#eef2ef');
    assert.ok(contrastRatio(tema.visitado, apagar(tema.vertice, tema)) >= 3, fundo);
  }
  // No Dijkstra, um caminho melhor troca a seta que chega ao vértice (A → D sai, C → D entra).
  const melhor = quadrosGrafo({ ...d, algoritmo: 'Dijkstra' });
  assert.ok(melhor.some((q) => q.percorridas.includes(0)));
  assert.ok(!melhor.at(-1).percorridas.includes(0));
  const lido = ler(d);
  assert.equal(lido.slides[0].blocks[0].data.destino, '');
  assert.equal(parsear(paraNDJSON(lido)).deck.slides[0].blocks[0].data.destino, '');
  assert.equal(parsear(wire({ ...d, origem: '' })).ok, false);
});

test('Avanço da aula começa no passo configurado e é opcional', () => {
  const d = { ...criarDadosGrafos(), porEtapas: true, passo: 2 };
  const slide = ler(d).slides[0];
  slide.autoFragment = false;
  assert.equal(collectSlideFragments(slide, {}).length, quadrosGrafo(d).length - 1);
  slide.blocks[0].data.porEtapas = false;
  assert.equal(collectSlideFragments(slide, {}).length, 0);
});

test('Restrições dos algoritmos e componentes desconectados', () => {
  const d = criarDadosGrafos();
  const resultado = (patch) => quadrosGrafo({ ...d, ...patch }).at(-1);
  assert.deepEqual(resultado({ destino: 'A' }).active, []);
  assert.match(resultado({ algoritmo: 'Prim' }).msg, /sem direção/);
  assert.match(resultado({ arestas: [] }).msg, /inalcançável/);
  assert.match(resultado({ algoritmo: 'Dijkstra', arestas: [{ de: 'A', para: 'D', peso: -1 }] }).msg, /não negativos/);
  for (const algoritmo of ['Prim', 'Kruskal']) {
    assert.match(resultado({ algoritmo, dirigido: false }).msg, /custo 5/);
    assert.match(resultado({ algoritmo, dirigido: false, arestas: [] }).msg, /Floresta/);
  }
  assert.equal(resultado({ algoritmo: 'Propagação', saltos: 0 }).visited.length, 1);
  assert.ok(
    quadrosGrafo({ ...d, algoritmo: 'DFS', arestas: d.arestas.slice(1, 3) }).some((q) => q.msg.startsWith('Volte de')),
  );
});

test('Todos os 11 geradores produzem grafos válidos com posições finitas e respeitam limite de 64', () => {
  const tipos = Object.keys(NOMES_GERADORES);
  assert.equal(tipos.length, 11);
  for (const tipo of tipos) {
    const res = gerarGrafo(tipo, {}, { plano: '3d', semente: 42 });
    assert.ok(res.vertices.length >= 2 && res.vertices.length <= 64, tipo);
    for (const v of res.vertices) {
      assert.ok(Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z), tipo);
    }
    const check = parsear(wire(res));
    assert.equal(check.ok, true, `${tipo}: ${check.erro}`);
  }
  assert.throws(() => gerarGrafo('tree', { n: 100 }), /64|<= 64/);
  assert.throws(() => gerarGrafo('neural', { layers: '100,10' }), /64/);
});

test('Layouts preservam vértices fixos e coordenada Z no modo 2D', () => {
  const d = criarDadosGrafos();
  d.vertices[0].fixo = true;
  const origA = { ...d.vertices[0] };
  const origBz = d.vertices[1].z;

  for (const tipo of ['force', 'circle', 'sphere', 'spiral', 'groups', 'layers', 'levels']) {
    const res = calcularLayout(d.vertices, d.arestas, tipo, {
      plano: '2d',
      dirigido: d.dirigido,
      origem: d.origem,
      respeitarFixos: true,
    });
    assert.equal(res[0].x, origA.x, `${tipo}: fixo X`);
    assert.equal(res[0].y, origA.y, `${tipo}: fixo Y`);
    assert.equal(res[1].z, origBz, `${tipo}: Z preservado em 2D`);
  }

  const sep = separarComunidades(d.vertices, 50, '2d');
  assert.equal(sep[0].x, origA.x);
  assert.equal(sep[1].z, origBz);
});

test('Sintaxe textual, formato avulso v1, renomeação, histograma e escape SVG', () => {
  const d = criarDadosGrafos();
  const txt = formatarTextoGrafo(d);
  const parsed = parsearTextoGrafo(txt, d.vertices, '3d');
  assert.equal(parsed.vertices.length, 4);
  assert.equal(parsed.arestas.length, 4);
  assert.equal(parsed.dirigido, true);
  assert.equal(parsed.vertices[1].z, d.vertices[1].z);

  assert.throws(() => parsearTextoGrafo('A -> A : 1'), /Laços/);
  assert.throws(() => parsearTextoGrafo('A -> B : 1\nB -- C : 2'), /misture/);

  const v1 = formatarAvulsoV1(d);
  const volta = parsearAvulsoV1(v1);
  assert.equal(volta.dados.vertices?.length, 4);
  assert.equal(volta.dados.arestas?.length, 4);

  const ren = renomearVerticeGrafo(d, 'A', 'Origem');
  assert.equal(ren.origem, 'Origem');
  assert.ok(ren.arestas.some((a) => a.de === 'Origem' && a.para === 'D'));

  const hist = histogramaGraus(d.vertices, d.arestas);
  assert.ok(hist.length > 0);

  const xss = {
    ...d,
    titulo: '<script>alert(1)</script> & "aspas"',
    vertices: d.vertices.map((v, i) => (i === 0 ? { ...v, rotulo: '<b>α & β</b>' } : v)),
  };
  const svg = renderizarGrafoSvg(xss, { etapa: 1 });
  assert.ok(!svg.includes('<script>'));
  assert.ok(svg.includes('&lt;script&gt;'));
  assert.ok(svg.includes('&lt;b&gt;α &amp; β&lt;/b&gt;'));
});

import { mkdtemp, rm, writeFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';

test('nuwell.py grafo: gerar, editar vértices/arestas, renomear, layout, exportar v1 e dois grafos no slide', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'nuwell-grafos-cli-'));
  try {
    await copyFile('vite/templates/nuwell.py', join(dir, 'nuwell.py'));
    await writeFile(join(dir, 'deck.schema.json'), JSON.stringify(ESQUEMA_REGISTROS));
    const deck =
      [
        { f: 'nuwell/deck/1', v: 3, t: 'CLI Grafos' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'Grafos' },
          g: { base: 'coluna', colunas: [1, 1], linhas: [1], areas: [['g1', 'g2']] },
        },
        { i: 'g1', T: 'grafos', d: criarDadosGrafos() },
        { i: 'g2', T: 'grafos', d: criarDadosGrafos() },
      ]
        .map((r) => JSON.stringify(r))
        .join('\n') + '\n';
    await writeFile(join(dir, 'deck.ndjson'), deck);

    const cli = (...args) => {
      const res = spawnSync('python3', ['nuwell.py', ...args], { cwd: dir, encoding: 'utf8' });
      return { status: res.status, out: res.stdout ? JSON.parse(res.stdout) : null, stderr: res.stderr };
    };

    const listar = cli('listar');
    assert.equal(listar.status, 0);
    let rev = listar.out.revisao;

    // 1. Simular alteração de peso em g1 (não muda revisão)
    const sim = cli('grafo', '--slide', 's0000001', '--bloco', 'g1', '--edit-aresta', 'A:D', '--peso', '1', '--base', rev, '--simular');
    assert.equal(sim.status, 0);
    assert.equal(cli('listar').out.revisao, rev);

    // 2. Gravar alteração de peso + renomear + adicionar vértice + layout + câmera em g1
    const ed = cli(
      'grafo', '--slide', 's0000001', '--bloco', 'g1',
      '--edit-aresta', 'A:D', '--peso', '1',
      '--add-vertice', 'E:2,-3,1',
      '--add-aresta', 'D:E:4',
      '--renomear-vertice', 'A=Origem',
      '--plano', '3d', '--zoom', '1.4', '--giro', '30',
      '--algoritmo', 'Dijkstra', '--por-etapas', 'true',
      '--base', rev,
    );
    assert.equal(ed.status, 0, JSON.stringify(ed));
    const rev2 = cli('listar').out.revisao;
    assert.notEqual(rev2, rev);

    // 3. Revisão vencida falha sem alterar o deck
    const vencida = cli('grafo', '--slide', 's0000001', '--bloco', 'g1', '--peso', '9', '--edit-aresta', 'Origem:D', '--base', rev);
    assert.notEqual(vencida.status, 0);

    // 4. Gerar modelo parametrizado em g2 preservando g1 intacto
    const ger = cli(
      'grafo', '--slide', 's0000001', '--bloco', 'g2',
      '--gerar', 'communities', '--param', 'groups=3', '--param', 'each=4', '--semente', '7',
      '--base', rev2,
    );
    assert.equal(ger.status, 0, JSON.stringify(ger));

    // 5. Inspecionar g1 e g2 (independência confirmada) e exportar v1
    const insp1 = cli('grafo', '--slide', 's0000001', '--bloco', 'g1', '--inspecionar');
    const insp2 = cli('grafo', '--slide', 's0000001', '--bloco', 'g2', '--inspecionar');
    assert.equal(insp1.out.vertices, 5);
    assert.equal(insp1.out.origem, 'Origem');
    assert.equal(insp1.out.algoritmo, 'Dijkstra');
    assert.equal(insp2.out.vertices, 12);

    const exp = cli('grafo', '--slide', 's0000001', '--bloco', 'g1', '--exportar-v1');
    assert.equal(exp.status, 0);
    assert.match(exp.out.ndjson, /"f":"grafo","v":1/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('grafo estático (PDF, miniatura): ocupa o bloco e nenhum vértice sai do quadro com zoom', () => {
  const v = (id, x, y) => ({ id, x, y, z: 0, tamanho: 1.6 });
  const dados = Object.assign(criarDadosGrafos(), {
    titulo: 'Exemplo',
    plano: '2d',
    zoom: 1.5,
    vertices: [v('0', -5.8, 0), v('1', 5.8, 4), v('2', -2.1, 4), v('3', -2.1, -4)],
    arestas: [],
  });
  for (const p of projetarPontosSvg(dados).values()) {
    assert.ok(p.x - p.r >= 0 && p.x + p.r <= 720, `vértice ${p.id} cortado na largura`);
    assert.ok(p.y - p.r >= 36 && p.y + p.r <= 400, `vértice ${p.id} cortado na altura ou sob o título`);
  }
  // Sem isto, o `svg { flex: 0 0 16px }` dos ícones encolhe o desenho a 16 px dentro do bloco.
  assert.match(renderizarGrafoSvg(dados), /^<svg[^>]*style="[^"]*flex:1 1 100%/);
});
