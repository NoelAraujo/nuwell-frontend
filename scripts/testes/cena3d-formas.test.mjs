// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-formas.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import formas from '../../src/lib/cenas3d/catalog/formas.js';
import { sceneData } from '../../src/lib/cenas3d/catalog/data.js';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
import { registrar } from '../../src/lib/cenas3d/catalog/registro.js';
import { motorDeCena, motorDeMontagem } from '../../src/lib/cenas3d/montagem.ts';
import { arquivosDeImagem } from '../../src/lib/blocos/cena3d/imagens.ts';
import { validarDadosCena3d } from '../../src/lib/blocos/cena3d/modelo.ts';

registrar(formas);
const pecas = new Map(formas.groups.flatMap((g) => g.parts).map((p) => [p.id, p]));
const padroes = (id) => Object.fromEntries(pecas.get(id).params.map((p) => [p.key, p.value]));
const leituras = (id, mudancas = {}) => Object.fromEntries(pecas.get(id).readings({ ...padroes(id), ...mudancas }));

test('a disciplina oferece as formas e a camada com os parâmetros combinados', () => {
  for (const id of [
    'for-cubo',
    'for-esfera',
    'for-cilindro',
    'for-cone',
    'for-piramide',
    'for-cristal',
    'for-toro',
    'for-seta',
    'for-texto',
    'for-camada',
  ])
    assert.ok(pecas.has(id), id);
  const chaves = (id) => pecas.get(id).params.map((p) => p.key);
  for (const chave of ['largura', 'profundidade', 'altura', 'material', 'opacidade', 'organico', 'respirar'])
    assert.ok(chaves('for-cubo').includes(chave), `cubo: ${chave}`);
  assert.deepEqual(chaves('for-cilindro').slice(0, 5), ['raioBase', 'raioTopo', 'altura', 'oco', 'parede']);
  assert.ok(chaves('for-piramide').includes('lados'));
  assert.deepEqual(chaves('for-camada'), [
    'largura',
    'comprimento',
    'fundo',
    'encaixe',
    'espessura',
    'opacidade',
    'elevacao',
  ]);
  const camada = pecas.get('for-camada');
  assert.deepEqual(
    camada.params.find((p) => p.key === 'fundo').options.map(([id]) => id),
    ['transparente', 'cor', 'imagem', 'relevo', 'agua', 'rocha'],
  );
  assert.deepEqual(camada.params.find((p) => p.key === 'elevacao').max, 400);
  assert.equal(chaves('for-seta').includes('organico'), false, 'seta não tem contorno orgânico');
});

test('"respirar" e as opções dependentes só aparecem quando fazem efeito', () => {
  const respirar = pecas.get('for-esfera').params.find((p) => p.key === 'respirar');
  assert.equal(respirar.when({ organico: 0 }), false);
  assert.equal(respirar.when({ organico: 30 }), true);
  const parede = pecas.get('for-cilindro').params.find((p) => p.key === 'parede');
  assert.equal(parede.when({ oco: false, organico: 0 }), false);
  assert.equal(parede.when({ oco: true, organico: 0 }), true);
  const encaixe = pecas.get('for-camada').params.find((p) => p.key === 'encaixe');
  assert.deepEqual([encaixe.when({ fundo: 'cor' }), encaixe.when({ fundo: 'imagem' })], [false, true]);
});

test('as leituras de volume e área conferem com as fórmulas e somem com o contorno orgânico', () => {
  assert.deepEqual(leituras('for-cubo', { largura: 10, profundidade: 20, altura: 30 }), {
    Volume: '6.000 cm³',
    'Área da superfície': '2.200 cm²',
    Diagonal: '37,4 cm',
  });
  assert.equal(leituras('for-esfera', { raio: 10 }).Volume, '4.190 cm³');
  assert.equal(leituras('for-cone', { raio: 30, altura: 60 }).Volume, '56.500 cm³');
  assert.equal(leituras('for-cilindro', { raioBase: 30, raioTopo: 30, altura: 60 }).Volume, '1,7×10⁵ cm³');
  assert.equal(leituras('for-toro', { raioMaior: 30, raioTubo: 10 }).Volume, '59.200 cm³');
  assert.equal(leituras('for-piramide', { lados: 4, raio: 10, altura: 30 }).Volume, '2.000 cm³');
  const oco = leituras('for-cilindro', { oco: true, parede: 5, raioBase: 20, raioTopo: 20, altura: 10 });
  assert.equal(oco['Capacidade interna'], '7.070 cm³');
  for (const id of pecas.keys()) {
    const peca = pecas.get(id);
    if (peca.readings && peca.params.some((p) => p.key === 'organico'))
      assert.deepEqual(peca.readings({ ...padroes(id), organico: 40 }), [], `${id}: orgânico sem leituras`);
  }
});

test('as cenas prontas têm etapas, fluxos e camadas desenhadas', () => {
  const cenas = new Map(formas.scenes.map((c) => [c.id, c]));
  assert.deepEqual([...cenas.keys()], ['for-cena-terreno-camadas', 'for-cena-piramide-dados', 'for-cena-solidos']);
  const terreno = sceneData(cenas.get('for-cena-terreno-camadas'));
  const [camada] = terreno.layers;
  assert.deepEqual(
    camada.objects.map((o) => o.params.fundo),
    ['rocha', 'agua', 'relevo'],
  );
  assert.ok(camada.objects.every((o) => o.desenho?.length));
  const [montada, afastada] = terreno.steps.frames;
  const elevacoes = (etapa) => camada.objects.map((o) => etapa.params[o.id]?.elevacao ?? 0);
  assert.deepEqual(elevacoes(montada), [0, 0, 0]);
  assert.deepEqual(elevacoes(afastada), [0, 95, 190]);

  const piramide = motorDeCena(cenas.get('for-cena-piramide-dados'));
  const fluxos = piramide.marcas.filter((m) => m.type === 'flow');
  assert.equal(fluxos.length, 3);
  assert.deepEqual(Object.keys(fluxos[0]).sort(), [
    'anchors',
    'color',
    'densidade',
    'efeito',
    'id',
    'idaEVolta',
    'largura',
    'type',
    'velocidade',
  ]);
  assert.equal(sceneData(cenas.get('for-cena-solidos')).steps.frames.length, 4);
});

test('os campos da imagem da camada são validados e os arquivos listados sem repetição', () => {
  const montagem = {
    pecas: [
      { id: 'a', peca: 'for-camada', x: 0, y: 0, imagem: 'foto.png', params: { fundo: 'imagem' } },
      { id: 'b', peca: 'for-camada', x: 0, y: 0, imagem: 'foto.png' },
      {
        id: 'c',
        peca: 'for-camada',
        x: 0,
        y: 0,
        imagem: 'outra.webp',
        desenho: [{ tipo: 'texto', x: 0, y: 0, w: 100, h: 30, cor: '#fff', texto: 'Oi' }],
      },
    ],
    marcas: [],
    etapas: [{ nome: 'Vista', vista: { giro: 0, inclinacao: 60, zoom: 100 } }],
  };
  assert.equal(validarDadosCena3d({ cena: '', montagem }), null);
  assert.deepEqual(arquivosDeImagem(montagem), ['foto.png', 'outra.webp']);
  assert.deepEqual(arquivosDeImagem(undefined), []);
});

const raizDoProjeto = (arquivo) => new URL(`../../${arquivo}`, import.meta.url);

test('o exemplo de montagem do LEIA.md e do SKILL.md passa pelo nuwell.py e pelo codec', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'nuwell-formas-py-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await copyFile(raizDoProjeto('vite/templates/nuwell.py'), join(dir, 'nuwell.py'));
  await writeFile(join(dir, 'deck.schema.json'), JSON.stringify(ESQUEMA_REGISTROS));
  const exemplos = [];
  for (const [arquivo, padrao] of [
    ['src/lib/cenas3d/catalog/LEIA.md', /```json montagem\n([\s\S]*?)```/],
    ['vite/templates/SKILL.md', /```json\n(\{\s*"pecas"[\s\S]*?)```/],
  ]) {
    const achado = padrao.exec(await readFile(raizDoProjeto(arquivo), 'utf8'));
    assert.ok(achado, `${arquivo}: falta o exemplo`);
    exemplos.push(JSON.parse(achado[1]));
  }
  assert.deepEqual(exemplos[0], exemplos[1], 'os dois documentos mostram o mesmo exemplo');
  await writeFile(join(dir, 'montagem.json'), JSON.stringify(exemplos[0]));
  const { stdout } = await promisify(execFile)(
    'python3',
    [join(dir, 'nuwell.py'), 'cena3d', '--bloco', 'cena', '--arquivo', 'montagem.json'],
    { cwd: dir, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', NUWELL_URL: '' } },
  );
  const { ok, registro } = JSON.parse(stdout);
  assert.ok(ok, stdout);
  assert.deepEqual(registro.d.montagem, exemplos[0]);
  assert.equal(validarDadosCena3d({ cena: '', ...registro.d }), null);
  const { etapas } = motorDeMontagem(registro.d.montagem);
  assert.equal(etapas.length, 2);
  assert.deepEqual(etapas[1].focus, ['caixa']);
  assert.equal(etapas[1].params.folha.elevacao, 60);
});

const PAGINA = '<!doctype html><html><body></body></html>';

/** Roda dentro da página: monta peças reais com o kit e confere geometria, desenho, imagens e exportação. */
async function conferirNoNavegador() {
  const { T } = await import('/src/lib/cenas3d/three.js');
  const { default: disciplina } = await import('/src/lib/cenas3d/catalog/formas.js');
  const { registrar } = await import('/src/lib/cenas3d/catalog/registro.js');
  const { makeItem } = await import('/src/lib/cenas3d/catalog/data.js');
  const { mountItem } = await import('/src/lib/cenas3d/catalog/mount.js');
  const { motorDeMontagem } = await import('/src/lib/cenas3d/montagem.ts');
  const { prepararImagens } = await import('/src/lib/blocos/cena3d/imagens.ts');
  const { imagemPronta } = await import('/src/lib/cenas3d/imagens.js');
  registrar(disciplina);
  const saida = { problemas: [], montadas: 0 };
  const montar = (id, params = {}, extra = {}) => {
    const o = { ...makeItem(id, { params, ...extra }), id: `${id}-${saida.montadas++}` };
    const raiz = new T.Group();
    const peca = mountItem(raiz, o, { visible: true }, new Map());
    return { o, raiz, peca };
  };
  const finito = (raiz) => {
    let ok = true;
    raiz.updateMatrixWorld(true);
    raiz.traverse((n) => {
      const a = n.geometry?.attributes.position.array;
      if (a && !a.every(Number.isFinite)) ok = false;
    });
    const caixa = new T.Box3().setFromObject(raiz);
    return ok && [...caixa.min.toArray(), ...caixa.max.toArray()].every(Number.isFinite) ? caixa : null;
  };

  // Peças nos extremos de cada parâmetro e em cada opção, com a animação em alguns instantes.
  for (const peca of disciplina.groups.flatMap((g) => g.parts)) {
    const casos = [{}];
    for (const p of peca.params) {
      if (p.options) casos.push(...p.options.map(([id]) => ({ [p.key]: id })));
      else if (typeof p.value === 'boolean') casos.push({ [p.key]: !p.value });
      else if (typeof p.value === 'number') casos.push({ [p.key]: p.min }, { [p.key]: p.max });
    }
    casos.push({ organico: 100, respirar: true }, { organico: 100, respirar: true, material: 'glass', opacidade: 5 });
    for (const params of casos) {
      const nome = `${peca.id} ${JSON.stringify(params)}`;
      try {
        const { raiz, peca: montada } = montar(peca.id, params);
        for (const t of [0.5, 3.7]) montada.tick(t);
        const caixa = finito(raiz);
        if (!caixa) saida.problemas.push(`${nome}: valores inválidos na geometria`);
        else if (peca.id !== 'for-camada' && peca.id !== 'for-texto' && caixa.min.z < -0.05)
          saida.problemas.push(`${nome}: abaixo da base (${caixa.min.z})`);
      } catch (erro) {
        saida.problemas.push(`${nome}: ${erro.message}`);
      }
    }
  }

  // Camadas: pega a malha com as faces pintadas e lê um pixel da textura.
  const face = (raiz) => {
    let achada;
    raiz.traverse((n) => {
      const m = [].concat(n.material ?? []).find((x) => x.map?.image instanceof HTMLCanvasElement);
      if (m && !achada) achada = m;
    });
    return achada;
  };
  const pixel = (material, fx, fy) => {
    const { image } = material.map;
    return [
      ...image.getContext('2d').getImageData(Math.floor(image.width * fx), Math.floor(image.height * fy), 1, 1).data,
    ];
  };
  const hex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  const sobre = { tipo: 'retangulo', x: 150, y: 150, w: 100, h: 100, cor: '#0000ff' };
  {
    const { raiz } = montar('for-camada', { fundo: 'cor' }, { color: '#ff0000', desenho: [sobre] });
    const m = face(raiz);
    saida.desenhoCentro = hex(...pixel(m, 0.5, 0.5).slice(0, 3));
    saida.fundoCanto = hex(...pixel(m, 0.05, 0.05).slice(0, 3));
    saida.opacaDepth = [m.transparent, m.depthWrite];
    const { raiz: transp } = montar('for-camada', { fundo: 'transparente' });
    const t = face(transp);
    saida.transparente = [t.transparent, t.depthWrite, pixel(t, 0.5, 0.5)[3]];
    saida.cliqueTransparente = new T.Raycaster(new T.Vector3(0, 0, 50), new T.Vector3(0, 0, -1)).intersectObject(
      transp,
      true,
    ).length;
    const { raiz: meia } = montar('for-camada', { fundo: 'cor', opacidade: 50 });
    saida.meia = [face(meia).transparent, face(meia).depthWrite];
    const { raiz: alta } = montar('for-camada', { fundo: 'cor', elevacao: 120, espessura: 10 });
    saida.elevada = [finito(alta).min.z * 80, finito(alta).max.z * 80].map(Math.round);
    saida.clique = new T.Raycaster(new T.Vector3(0, 0, 500), new T.Vector3(0, 0, -1)).intersectObject(
      alta,
      true,
    ).length;
    const { raiz: fina } = montar('for-camada', { fundo: 'cor', espessura: 0 });
    saida.fina = fina.children.length;
  }
  for (const fundo of ['relevo', 'agua', 'rocha']) {
    const { raiz } = montar('for-camada', { fundo, largura: 300, comprimento: 100 });
    saida[fundo] = pixel(face(raiz), 0.5, 0.5)[3];
  }

  // Imagem ausente e presente, pelo mesmo caminho do bloco: nome no projeto -> endereço -> decodificação.
  const cenaComImagem = (arquivo) =>
    motorDeMontagem({
      pecas: [
        {
          id: 'p1',
          peca: 'for-camada',
          x: 0,
          y: 0,
          imagem: arquivo,
          cor: '#00aa00',
          params: { fundo: 'imagem', encaixe: 'esticar' },
        },
      ],
      marcas: [],
      etapas: [{ nome: 'v', vista: { giro: 0, inclinacao: 60, zoom: 100 } }],
    });
  const lerCamada = (cena) => {
    const [o] = cena.objetos;
    const { raiz } = montar(
      'for-camada',
      { fundo: 'imagem', encaixe: 'esticar' },
      { color: o.color, imagem: o.imagem },
    );
    return hex(...pixel(face(raiz), 0.5, 0.5).slice(0, 3));
  };
  const ausente = cenaComImagem('nao-existe.png');
  await prepararImagens(ausente, 'demo');
  saida.imagemAusente = lerCamada(ausente);
  saida.urlResolvida = ausente.objetos[0].imagem;
  const presente = cenaComImagem('vermelho.png');
  await prepararImagens(presente, 'demo');
  saida.imagemPresente = lerCamada(presente);
  saida.imagemPronta = !!imagemPronta(presente.objetos[0].imagem);
  saida.semImagens = prepararImagens(motorDeMontagem({ pecas: [], marcas: [], etapas: [] }), 'demo');

  // Exportação: a imagem vai como data URL no bloco e o player a prepara antes de montar.
  const { MidiaHtml } = await import('/src/lib/exportacao/midiaHtml.ts');
  const { criarDadosCena3d } = await import('/src/lib/blocos/cena3d/modelo.ts');
  const dados = {
    ...criarDadosCena3d(''),
    montagem: {
      pecas: [
        { id: 'p1', peca: 'for-camada', x: 0, y: 0, imagem: 'vermelho.png' },
        { id: 'p2', peca: 'for-camada', x: 0, y: 0, imagem: 'nao-existe.png' },
      ],
      marcas: [],
      etapas: [{ nome: 'v', vista: { giro: 0, inclinacao: 60, zoom: 100 } }],
    },
  };
  const secao = document.createElement('div');
  secao.dataset.block = 'cena';
  const clone = document.createElement('div');
  clone.append(secao);
  await new MidiaHtml().preparar({ blocks: [{ id: 'cena', type: 'cena3d', data: dados }] }, clone, 'demo', 'html');
  const embutidas = JSON.parse(clone.querySelector('[data-nw-cena3d]').dataset.nwImagens ?? '[]');
  saida.embutidas = embutidas.map(([arquivo, url]) => [arquivo, url.slice(0, 22)]);
  const { comImagensEmbutidas } = await import('/src/lib/exportacao/player/cena3d.ts');
  const pronto = await comImagensEmbutidas(dados, embutidas);
  saida.playerUsaData = pronto.montagem.pecas.map((p) => p.imagem.slice(0, 11));
  saida.playerPronta = !!imagemPronta(pronto.montagem.pecas[0].imagem);
  return saida;
}

test('no navegador: extremos sem NaN, desenho pintado, camadas e imagens do projeto', { timeout: 240000 }, async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'nuwell-formas-'));
  let server, browser;
  try {
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(pasta, '.vite'),
      server: { hmr: false, host: '127.0.0.1', port: 0 },
      plugins: [
        {
          name: 'formas-pagina',
          configureServer(v) {
            v.middlewares.use('/formas.html', async (_req, res) => {
              res.setHeader('content-type', 'text/html');
              res.end(await v.transformIndexHtml('/formas.html', PAGINA));
            });
          },
        },
      ],
    });
    await server.listen();
    browser = await chromium.launch({
      channel: 'chrome',
      headless: true,
      args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl', '--enable-unsafe-swiftshader'],
    });
    const page = await browser.newPage();
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !/40[34]/.test(m.text()) && erros.push(m.text()));
    // PNG vermelho de 8 × 4; o outro arquivo não existe.
    const vermelho = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAEklEQVR4nGP4z8CAFWEXJUsCAFpeH+EeQoQoAAAAAElFTkSuQmCC',
      'base64',
    );
    await page.route('**/api/projetos/demo/imagens/vermelho.png', (r) =>
      r.fulfill({ contentType: 'image/png', body: vermelho }),
    );
    await page.route('**/api/projetos/demo/imagens/nao-existe.png', (r) => r.fulfill({ status: 404, body: '' }));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/formas.html`);
    const r = await page.evaluate(conferirNoNavegador);

    assert.deepEqual(r.problemas, [], r.problemas.join('\n'));
    assert.equal(r.desenhoCentro, '#0000ff', 'o desenho é pintado sobre o fundo');
    assert.equal(r.fundoCanto, '#ff0000', 'o fundo usa a cor da peça');
    assert.deepEqual(r.opacaDepth, [false, true], 'camada opaca escreve profundidade');
    assert.deepEqual(
      r.transparente,
      [true, false, 0],
      'camada transparente não escreve profundidade nem pinta o vazio',
    );
    assert.ok(r.cliqueTransparente > 0, 'a camada transparente continua clicável');
    assert.deepEqual(r.meia, [true, false], 'opacidade menor que 100 vira transparência ordenada');
    assert.deepEqual(r.elevada, [120, 130], 'elevação afasta a camada para cima');
    assert.ok(r.clique > 0, 'a camada é clicável');
    assert.equal(r.fina, 1, 'sem espessura é uma folha só');
    for (const fundo of ['relevo', 'agua', 'rocha']) assert.equal(r[fundo], 255, `mapa de ${fundo} pintado`);
    assert.equal(r.imagemAusente, '#00aa00', 'imagem ausente: a camada mostra a cor de fundo');
    assert.equal(r.urlResolvida, '/api/projetos/demo/imagens/nao-existe.png');
    assert.equal(r.imagemPresente, '#ff0000', 'imagem do projeto pintada na folha');
    assert.ok(r.imagemPronta);
    assert.equal(r.semImagens, null, 'sem imagens, nada a preparar');
    assert.deepEqual(
      r.embutidas.map(([a]) => a),
      ['vermelho.png'],
      'só a imagem que existe vai embutida',
    );
    assert.ok(r.embutidas[0][1].startsWith('data:image/png;base64'));
    assert.deepEqual(r.playerUsaData, ['data:image/', 'nao-existe.'], 'o player troca só o que foi embutido');
    assert.ok(r.playerPronta, 'o player decodifica a imagem antes de montar');
    assert.deepEqual(erros, [], erros.join('\n'));
  } finally {
    await browser?.close();
    await server?.close();
    await rm(pasta, { recursive: true, force: true });
  }
});
