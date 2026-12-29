// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Desempenho do TikZ próprio no Chrome real (etapa 6 do plano de figuras TikZ).
// Uso: node scripts/tikz-desempenho-browser.mjs [saida.json]   (padrão /tmp/tikz-desempenho.json)
// Os limites são gravados no JSON ANTES das medições e só então comparados.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import os from 'node:os';
import { writeFile } from 'node:fs/promises';

const saida = process.argv[2] ?? '/tmp/tikz-desempenho.json';
const N_FIGURAS = 24;

// Limites aceitáveis (servidor de desenvolvimento do Vite, Chrome headless, sem GPU dedicada garantida).
const LIMITES = {
  cargaInicialMs: 3000,
  requisicoesTikzNaCargaInicial: 0,
  importarRuntimeMs: 8000,
  primeiraCompilacaoMs: 8000,
  compilacaoFriaP50Ms: 500,
  compilacaoFriaP95Ms: 2000,
  compilacaoFriaMaxMs: 4000,
  compilacaoQuenteP95Ms: 10,
  desenhoFrioP95Ms: 800,
  desenhoQuenteP95Ms: 15,
  giro3dP50Ms: 100,
  giro3dP95Ms: 250,
  giro3dMaxMs: 600,
  figuras: N_FIGURAS,
  rendererCriacoes: 1,
  geometriasResiduais: 0,
  texturasResiduais: 0,
  workersVazando: 0,
  canvasNoDom: 0,
  crescimentoHeapMB: 150,
};

const quantil = (v, q) => {
  const o = [...v].sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.ceil(q * o.length) - 1)];
};
const resumo = (v) => ({
  n: v.length,
  min: +Math.min(...v).toFixed(2),
  p50: +quantil(v, 0.5).toFixed(2),
  p95: +quantil(v, 0.95).toFixed(2),
  max: +Math.max(...v).toFixed(2),
  media: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2),
});

function fonteDistinta(i) {
  if (i % 3 === 0)
    return `\\draw[->] (-2,0)--(${i + 2},0); \\draw (0,-1)--(0,${(i % 5) + 1}); \\node at (1,${(i % 4) + 1}) {$x_{${i}}^2$};`;
  if (i % 3 === 1)
    return `\\draw[thick] (-2,0,0)--(2,0,0); \\draw[blue] (0,-2,0)--(0,2,0); \\draw[red] (0,0,-2)--(0,0,${(i % 4) + 1}); \\draw (-1,-1,-1)--(${(i % 3) + 1},1,1); \\draw (${i / 10},0,0)--(${i / 10},1,1);`;
  return `\\foreach \\k in {1,...,${(i % 6) + 3}} {\\draw (\\k,0)--(\\k,${(i % 4) + 1});} \\node at (0,0) {Figura ${i}};`;
}

const cpus = os.cpus();
const relatorio = { ambiente: null, limites: LIMITES, medicoes: {}, veredito: null };
const falhas = [];
const conferir = (nome, valor, limite, tipo = 'max') => {
  const ok = tipo === 'max' ? valor <= limite : valor === limite;
  if (!ok) falhas.push(`${nome}: ${valor} (limite ${tipo === 'max' ? '≤' : '='} ${limite})`);
  return ok;
};

const server = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { host: '127.0.0.1', port: 0 },
  appType: 'spa',
  logLevel: 'error',
});
let browser;
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'],
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 760 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const Original = window.Worker;
    window.__workers = { criados: 0, terminados: 0 };
    window.Worker = class extends Original {
      constructor(...args) {
        super(...args);
        window.__workers.criados += 1;
      }
      terminate() {
        window.__workers.terminados += 1;
        super.terminate();
      }
    };
  });
  const requisicoes = [];
  const erros = [];
  page.on('request', (r) => requisicoes.push({ t: Date.now(), caminho: new URL(r.url()).pathname }));
  page.on('pageerror', (e) => erros.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400 && !/favicon\.ico$/.test(r.url()))
      erros.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`);
  });

  const gpu = await page.evaluate(() => {
    const gl =
      document.createElement('canvas').getContext('webgl2') ?? document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return gl && ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl ? 'sem debug info' : 'sem WebGL';
  });
  relatorio.ambiente = {
    data: new Date().toISOString(),
    node: process.version,
    so: `${os.type()} ${os.release()}`,
    cpu: cpus[0]?.model,
    nucleos: cpus.length,
    memoriaTotalGB: +(os.totalmem() / 2 ** 30).toFixed(1),
    cargaMedia1min: +os.loadavg()[0].toFixed(2),
    chrome: browser.version(),
    headless: true,
    gpuWebgl: gpu,
    servidor: 'vite dev (sem minificação, transformações frias)',
    viewport: '1280x760@1x',
  };
  await writeFile(
    saida,
    JSON.stringify({ ...relatorio, veredito: 'limites registrados; medições pendentes' }, null, 2),
  );

  // 1) Carga inicial fria e runtime preguiçoso.
  const t0 = Date.now();
  await page.goto(`${origin}/scripts/fixtures/tikz-desempenho-fixture.html`, { waitUntil: 'load' });
  const nav = await page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0];
    return { domContentLoadedMs: n.domContentLoadedEventEnd, loadMs: n.loadEventEnd };
  });
  const padraoRuntime = /tikz-core|worker\.(?:ts|js)|tikzjax|three|proprio\//i;
  const aposCarga = requisicoes.filter((r) => padraoRuntime.test(r.caminho)).map((r) => r.caminho);
  relatorio.medicoes.cargaInicial = {
    ...nav,
    esperaTotalMs: Date.now() - t0,
    requisicoes: requisicoes.length,
    requisicoesTikz: aposCarga,
  };
  conferir('cargaInicialMs', nav.loadMs, LIMITES.cargaInicialMs);
  conferir('requisicoesTikzNaCargaInicial', aposCarga.length, LIMITES.requisicoesTikzNaCargaInicial, 'igual');

  const marca = requisicoes.length;
  const carga = await page.evaluate(() => window.carregarTikz());
  const primeira = await page.evaluate((src) => window.compilar(src), '\\draw (0,0)--(1,1);');
  const primeiraRender = await page.evaluate(async (src) => {
    const c = await window.compilar(src);
    return window.renderizar(c.figura, undefined, 1);
  }, '\\draw (0,0)--(2,1);');
  const runtimeCarregado = [
    ...new Set(
      requisicoes
        .slice(marca)
        .map((r) => r.caminho)
        .filter((p) => padraoRuntime.test(p)),
    ),
  ];
  relatorio.medicoes.runtimePreguicoso = {
    importarCoordenadorMs: +carga.importarCoordenadorMs.toFixed(1),
    importarRestoMs: +carga.importarRestoMs.toFixed(1),
    primeiraCompilacaoMs: +primeira.ms.toFixed(1),
    primeiroDesenhoMs: +primeiraRender.ms.toFixed(1),
    arquivosRuntime: runtimeCarregado.length,
    amostraArquivos: runtimeCarregado.slice(0, 12),
  };
  conferir('importarRuntimeMs', carga.importarCoordenadorMs + carga.importarRestoMs, LIMITES.importarRuntimeMs);
  conferir('primeiraCompilacaoMs', primeira.ms, LIMITES.primeiraCompilacaoMs);

  // 2) Compilação fria (cache limpo, fontes distintas) e quente (cache do coordenador).
  const fontes = Array.from({ length: N_FIGURAS }, (_, i) => fonteDistinta(i));
  if (new Set(fontes).size !== N_FIGURAS) throw new Error('As fontes de teste não são todas distintas.');
  await page.evaluate(() => window.limparCaches());
  const frias = [];
  const figuras = [];
  for (const src of fontes) {
    const r = await page.evaluate((s) => window.compilar(s), src);
    if (r.motor !== 'proprio') falhas.push(`compilação não usou o motor próprio: ${src}`);
    frias.push(r.ms);
    figuras.push(r.figura);
  }
  const quentes = [];
  for (let rep = 0; rep < 3; rep++)
    for (const src of fontes.slice(-12)) quentes.push((await page.evaluate((s) => window.compilar(s), src)).ms);
  relatorio.medicoes.compilacaoFria = resumo(frias);
  relatorio.medicoes.compilacaoQuente = {
    ...resumo(quentes),
    nota: 'só as 12 últimas fontes cabem no cache LRU de 40; todas estão nele',
  };
  conferir('compilacaoFriaP50Ms', quantil(frias, 0.5), LIMITES.compilacaoFriaP50Ms);
  conferir('compilacaoFriaP95Ms', quantil(frias, 0.95), LIMITES.compilacaoFriaP95Ms);
  conferir('compilacaoFriaMaxMs', Math.max(...frias), LIMITES.compilacaoFriaMaxMs);
  conferir('compilacaoQuenteP95Ms', quantil(quentes, 0.95), LIMITES.compilacaoQuenteP95Ms);

  // 3) Desenho frio/quente e recursos com 24 figuras distintas.
  await page.evaluate(() => {
    window.limparCaches();
    window.gc?.();
  });
  const heapAntes = await page.evaluate(() => performance.memory.usedJSHeapSize);
  const desenhoFrio = [];
  for (const f of figuras)
    desenhoFrio.push((await page.evaluate(([fig]) => window.renderizar(fig, undefined, 1), [f])).ms);
  const desenhoQuente = [];
  for (const f of figuras.slice(-6))
    for (let r = 0; r < 3; r++)
      desenhoQuente.push((await page.evaluate(([fig]) => window.renderizar(fig, undefined, 1), [f])).ms);
  relatorio.medicoes.desenhoFrio = resumo(desenhoFrio);
  relatorio.medicoes.desenhoQuente = {
    ...resumo(desenhoQuente),
    nota: 'cache de imagens tem 8 entradas; só as 6 últimas são repetidas',
  };
  conferir('desenhoFrioP95Ms', quantil(desenhoFrio, 0.95), LIMITES.desenhoFrioP95Ms);
  conferir('desenhoQuenteP95Ms', quantil(desenhoQuente, 0.95), LIMITES.desenhoQuenteP95Ms);

  // 4) Giro 3D: câmeras distintas em sequência (resolução 1, como no arraste).
  const fig3d = figuras.find((f) => f.dimensao === 3);
  const giro = await page.evaluate(async (fig) => {
    const tempos = [];
    let camera = fig.camera;
    for (let i = 0; i < 80; i++) {
      camera = window.orbitar(camera, 9, i % 2 ? 3 : -2);
      tempos.push((await window.renderizar(fig, camera, 1)).ms);
    }
    return tempos;
  }, fig3d);
  relatorio.medicoes.giro3d = {
    ...resumo(giro),
    primeiroMs: +giro[0].toFixed(2),
    semPrimeiros5: resumo(giro.slice(5)),
  };
  conferir('giro3dP50Ms', quantil(giro, 0.5), LIMITES.giro3dP50Ms);
  conferir('giro3dP95Ms', quantil(giro, 0.95), LIMITES.giro3dP95Ms);
  conferir('giro3dMaxMs', Math.max(...giro), LIMITES.giro3dMaxMs);

  // 5) Recursos depois de tudo.
  await page.evaluate(() => {
    window.limparCaches();
    window.gc?.();
  });
  await page.waitForTimeout(300);
  const fim = await page.evaluate(() => {
    window.gc?.();
    return {
      estado: window.estado(),
      workers: window.__workers,
      heap: performance.memory.usedJSHeapSize,
      canvasNoDom: document.querySelectorAll('canvas').length,
    };
  });
  const crescimento = (fim.heap - heapAntes) / 2 ** 20;
  relatorio.medicoes.recursos = {
    figurasProcessadas: figuras.length,
    renderer: fim.estado,
    workers: fim.workers,
    workersVazando: fim.workers.criados - fim.workers.terminados,
    canvasNoDom: fim.canvasNoDom,
    heapAntesMB: +(heapAntes / 2 ** 20).toFixed(1),
    heapDepoisMB: +(fim.heap / 2 ** 20).toFixed(1),
    crescimentoHeapMB: +crescimento.toFixed(1),
  };
  conferir('figuras', figuras.length, LIMITES.figuras, 'igual');
  conferir('rendererCriacoes', fim.estado.criacoes, LIMITES.rendererCriacoes, 'igual');
  conferir('geometriasResiduais', fim.estado.geometrias, LIMITES.geometriasResiduais, 'igual');
  conferir('texturasResiduais', fim.estado.texturas, LIMITES.texturasResiduais, 'igual');
  conferir('workersVazando', fim.workers.criados - fim.workers.terminados, LIMITES.workersVazando, 'igual');
  conferir('canvasNoDom', fim.canvasNoDom, LIMITES.canvasNoDom, 'igual');
  conferir('crescimentoHeapMB', crescimento, LIMITES.crescimentoHeapMB);
  if (erros.length) falhas.push(`erros no navegador: ${erros.slice(0, 3).join(' | ')}`);

  relatorio.veredito = falhas.length ? 'REPROVADO' : 'APROVADO';
  relatorio.falhas = falhas;
  relatorio.errosNavegador = erros;
} finally {
  await browser?.close();
  await server.close();
  await writeFile(saida, JSON.stringify(relatorio, null, 2));
}
console.log(JSON.stringify({ veredito: relatorio.veredito, falhas, saida }, null, 2));
process.exitCode = falhas.length ? 1 : 0;
