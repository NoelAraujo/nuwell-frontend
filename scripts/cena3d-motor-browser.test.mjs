// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-motor-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const PAGINA = `<!doctype html><html><body style="margin:0;background:#f4f6fb;font-family:system-ui,sans-serif">
<div id="a" style="width:800px;height:450px;position:relative"></div>
<div id="b" style="width:800px;height:450px;position:relative"></div>
<script type="module" src="/scripts/fixtures/cena3d-motor.svelte.js"></script></body></html>`;
const PAGINA_DO_MOTOR = `<!doctype html><html><body style="margin:0;background:#f4f6fb;font-family:system-ui,sans-serif">
<div id="palco" style="width:800px;height:450px;position:relative;margin:10px"></div>
<script type="module" src="/scripts/fixtures/cena3d-motor.svelte.js"></script></body></html>`;
// Capturas para conferir a olho contra o mockup; o teste não depende delas.
const CAPTURAS = join(tmpdir(), 'nuwell-cena3d-capturas');

async function iniciar(pasta) {
  const server = await createServer({
    logLevel: 'error',
    cacheDir: join(pasta, '.vite'),
    server: { hmr: false, host: '127.0.0.1', port: 0 },
    plugins: [
      {
        name: 'cena3d-pagina',
        configureServer(v) {
          for (const [rota, pagina] of [
            ['/cena3d.html', PAGINA],
            ['/motor.html', PAGINA_DO_MOTOR],
          ])
            v.middlewares.use(rota, async (_req, res) => {
              res.setHeader('content-type', 'text/html');
              res.end(await v.transformIndexHtml(rota, pagina));
            });
        },
      },
    ],
  });
  await server.listen();
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl', '--enable-unsafe-swiftshader'],
  });
  return { server, browser };
}

/** Fração de pixels que diferem do fundo da página (#f4f6fb). */
const preenchimento = (page, png) =>
  page.evaluate(async (base64) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
    c.drawImage(bitmap, 0, 0);
    const { data } = c.getImageData(0, 0, bitmap.width, bitmap.height);
    let diferentes = 0;
    for (let i = 0; i < data.length; i += 4)
      if (Math.abs(data[i] - 0xf4) + Math.abs(data[i + 1] - 0xf6) + Math.abs(data[i + 2] - 0xfb) > 24) diferentes++;
    return diferentes / (data.length / 4);
  }, png.toString('base64'));

test(
  'duas cenas 3D coexistem, trocam de etapa, baixam só a disciplina pedida e liberam o WebGL',
  { timeout: 240000 },
  async () => {
    const pasta = await mkdtemp(join(tmpdir(), 'nuwell-cena3d-'));
    let server, browser;
    try {
      ({ server, browser } = await iniciar(pasta));
      const page = await browser.newPage({ viewport: { width: 820, height: 920 } });
      const erros = [];
      const catalogo = [];
      page.on('pageerror', (e) => erros.push(e.message));
      page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && erros.push(m.text()));
      page.on('request', (r) => /cenas3d\/catalog\/[a-z]+\.js/.test(r.url()) && catalogo.push(r.url()));
      await page.addInitScript(() => {
        window.contextos = [];
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (tipo, ...resto) {
          const ctx = original.call(this, tipo, ...resto);
          if (tipo === 'webgl2' && ctx) window.contextos.push(ctx);
          return ctx;
        };
      });
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/cena3d.html`);
      await page.waitForFunction(() => window.pronto);
      const DISCIPLINAS = [
        'fisica',
        'campos',
        'quimica',
        'processos',
        'mecanica',
        'eletrica',
        'optica',
        'matematica',
        'formas',
      ];
      const disciplinasPedidas = () =>
        [...new Set(catalogo.map((u) => u.match(/catalog\/([a-z]+)\.js/)[1]))]
          .filter((d) => DISCIPLINAS.includes(d))
          .sort();
      const aguardarPronto = (seletor) =>
        page.waitForSelector(`${seletor} .cena3d[data-pronto="true"]`, { timeout: 90000 });
      const imagem = (seletor) => page.locator(`${seletor} .cena3d`).screenshot();

      // Óptica com foco e física, lado a lado.
      await page.evaluate(() => {
        window.a = window.montarCena(document.getElementById('a'), 'opt-cena-mach-zehnder', {
          props: { apresentacao: true },
        });
        window.b = window.montarCena(document.getElementById('b'), 'fis-cena-pendulo', {
          props: { apresentacao: true },
        });
      });
      await Promise.all([aguardarPronto('#a'), aguardarPronto('#b')]);
      await page.waitForTimeout(500);
      assert.deepEqual(disciplinasPedidas(), ['fisica', 'optica'], 'só as disciplinas usadas foram baixadas');
      assert.equal(await page.evaluate(() => window.contextos.length), 2, 'um contexto WebGL por cena viva');
      const antes = await imagem('#a');
      assert.ok((await preenchimento(page, antes)) > 0.02, 'a cena de óptica desenhou algo');
      assert.ok((await preenchimento(page, await imagem('#b'))) > 0.02, 'a cena de física desenhou algo');
      await mkdir(CAPTURAS, { recursive: true });
      await page.locator('#a .cena3d').screenshot({ path: join(CAPTURAS, 'opt-mach-zehnder-etapa0.png') });
      await page.locator('#b .cena3d').screenshot({ path: join(CAPTURAS, 'fis-pendulo-etapa0.png') });

      // Troca de etapa anima e muda a imagem.
      await page.evaluate(() => (window.a.props.etapa = 2));
      await page.waitForFunction(() => document.querySelector('#a .cena3d')?.dataset.etapa === '2');
      await page.waitForTimeout(900);
      const depois = await imagem('#a');
      assert.ok(!antes.equals(depois), 'a etapa 3 desenha diferente da etapa 1');
      await page.locator('#a .cena3d').screenshot({ path: join(CAPTURAS, 'opt-mach-zehnder-etapa2.png') });

      // A transição termina: sem peça animada, nenhum quadro novo é desenhado.
      const quadrosEm = (ms) =>
        page.evaluate(async (espera) => {
          window.quadros = 0;
          const original = WebGL2RenderingContext.prototype.clear;
          WebGL2RenderingContext.prototype.clear = function (...args) {
            if (this.canvas.closest('#a')) window.quadros++;
            return original.apply(this, args);
          };
          await new Promise((r) => setTimeout(r, espera));
          WebGL2RenderingContext.prototype.clear = original;
          return window.quadros;
        }, ms);
      assert.equal(await quadrosEm(600), 0, 'a cena parada não redesenha depois da transição');

      // Química entra por cima de um bloco estático; a disciplina só é pedida agora.
      assert.ok(!disciplinasPedidas().includes('quimica'));
      await page.evaluate(() => {
        window.b.desmontar();
        window.b = window.montarCena(document.getElementById('b'), 'qui-cena-vsepr', { props: { apresentacao: true } });
      });
      await aguardarPronto('#b');
      await page.waitForTimeout(500);
      assert.ok(disciplinasPedidas().includes('quimica'), 'a química foi baixada ao pedir a cena de química');
      assert.ok(!disciplinasPedidas().includes('processos'), 'disciplinas não usadas continuam de fora');
      await page.locator('#b .cena3d').screenshot({ path: join(CAPTURAS, 'qui-vsepr-etapa0.png') });

      // Terceira cena no mesmo slide: só duas ficam vivas, e a mais antiga recupera a vaga quando a terceira sai.
      const canvases = () => page.locator('.cena3d canvas').count();
      await page.evaluate(() => {
        const extra = document.createElement('div');
        extra.id = 'extra';
        extra.style.cssText = 'position:absolute;top:0;left:0;width:300px;height:170px';
        document.body.append(extra);
        window.extra = window.montarCena(extra, 'fis-cena-pendulo', { props: { apresentacao: true } });
      });
      await aguardarPronto('#extra');
      assert.equal(await canvases(), 2, 'no máximo duas cenas vivas');
      assert.equal(await page.locator('#a canvas').count(), 0, 'a mais antiga cede a vaga');
      await page.waitForSelector('#a img[src^="data:image/png"]', { timeout: 90000 });
      await page.evaluate(() => window.extra.desmontar());
      await aguardarPronto('#a');
      assert.equal(await canvases(), 2, 'a vaga volta para quem esperava');

      // Estático: sem contexto WebGL próprio; etapa diferente da primeira vira instantâneo sob demanda.
      const contextosVivos = () => page.evaluate(() => window.contextos.filter((c) => !c.isContextLost()).length);
      await page.evaluate(() => {
        window.c = window.montarCena(document.getElementById('a'), 'opt-cena-reflexao', {
          props: { estatico: true, etapa: 1 },
        });
      });
      await page.waitForSelector('#a img[src^="data:image/png"]', { timeout: 90000 });
      await page.evaluate(() => document.dispatchEvent(new CustomEvent('nuwell:preparar-figuras')));
      await page.waitForFunction(() => document.querySelectorAll('#a .cena3d-cartao').length === 2, null, {
        timeout: 90000,
      });
      await page.evaluate(() => document.dispatchEvent(new CustomEvent('nuwell:finalizar-exportacao')));
      assert.ok(await page.locator('#a .cena3d-cartao').last().innerText(), 'a imagem estática leva o texto da etapa');
      assert.ok((await contextosVivos()) <= 3, 'o estático usa no máximo um motor compartilhado fora da tela');

      // Liberação: ao desmontar, todos os contextos dos blocos vivos são perdidos.
      await page.evaluate(() => {
        window.a.desmontar();
        window.b.desmontar();
        window.c.desmontar();
      });
      await page.waitForTimeout(500);
      assert.ok((await contextosVivos()) <= 1, 'só o motor compartilhado pode sobrar, e ele some sozinho depois');
      assert.deepEqual(erros, [], 'nenhum erro no console');
    } finally {
      await browser?.close();
      await server?.close();
      await rm(pasta, { recursive: true, force: true });
    }
  },
);

// ---------------------------------------------------------------------------------------------------------------
// Gestos do estúdio, ancorar, marcas, fluxos e recarga: o motor sozinho, numa página mínima.

const VISTA = { giro: -28, inclinacao: 62, zoom: 100 };
const peca = (id, x, y, cor, extra = {}) => ({ id, peca: 'for-cubo', x, y, cor, tamanho: 80, ...extra });
const PINCADA = '#555555';
const base = (marcas = [], extras = []) => ({
  pecas: [
    peca('p1', -150, 0, '#e53935'),
    peca('p2', 0, 0, '#43a047'),
    peca('p3', 150, 0, '#1e88e5'),
    peca('p4', 0, 150, '#fdd835', { travada: true }),
    ...extras,
  ],
  marcas,
  etapas: [{ nome: 'Vista', vista: VISTA }],
});
const PIN = { tipo: 'pin', texto: 'Aqui', ancoras: [{ peca: 'p3', ponto: [34, 34, 60] }], dx: 0, dy: -70, cor: PINCADA };

/** Centro (px do canvas) de cada cor, pelo matiz, numa captura do quadro atual. */
const centros = (page) =>
  page.evaluate(async () => {
    const png = await window.h.motor.capturar(800, 450);
    const bitmap = await createImageBitmap(await (await fetch(png)).blob());
    const c = new OffscreenCanvas(800, 450).getContext('2d');
    c.drawImage(bitmap, 0, 0);
    const { data } = c.getImageData(0, 0, 800, 450);
    const faixas = {
      vermelho: [[-15, 12]],
      verde: [[95, 150]],
      azul: [[200, 235]],
      amarelo: [[44, 66]],
      magenta: [[255, 335]],
    };
    const soma = Object.fromEntries(Object.keys(faixas).map((n) => [n, [0, 0, 0]]));
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]].map((v) => v / 255);
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (data[i + 3] < 250 || max < 0.3 || (max - min) / max < 0.5) continue;
      let h =
        max === r
          ? ((g - b) / (max - min)) * 60
          : max === g
            ? (2 + (b - r) / (max - min)) * 60
            : (4 + (r - g) / (max - min)) * 60;
      if (h > 345) h -= 360;
      const x = (i / 4) % 800;
      const y = Math.floor(i / 4 / 800);
      for (const [nome, lista] of Object.entries(faixas))
        if (lista.some(([a, z]) => h >= a && h <= z)) {
          soma[nome][0] += x;
          soma[nome][1] += y;
          soma[nome][2]++;
        }
    }
    return Object.fromEntries(
      Object.entries(soma).map(([n, [sx, sy, k]]) => [n, k > 150 ? { x: sx / k, y: sy / k, k } : null]),
    );
  });

const eventosDe = (page, tipo) => page.evaluate((t) => window.h.eventos.filter((e) => e.tipo === t), tipo);
const limparEventos = (page) => page.evaluate(() => (window.h.eventos.length = 0));
const quadrosEm = (page, ms) =>
  page.evaluate(async (espera) => {
    let n = 0;
    const original = WebGL2RenderingContext.prototype.clear;
    WebGL2RenderingContext.prototype.clear = function (...args) {
      n++;
      return original.apply(this, args);
    };
    await new Promise((r) => setTimeout(r, espera));
    WebGL2RenderingContext.prototype.clear = original;
    return n;
  }, ms);

test(
  'o estúdio move, gira, redimensiona e ancora; marcas e fluxos aparecem; recarregar não perde o gesto',
  { timeout: 280000 },
  async () => {
    const pasta = await mkdtemp(join(tmpdir(), 'nuwell-cena3d-motor-'));
    let server, browser;
    try {
      ({ server, browser } = await iniciar(pasta));
      const page = await browser.newPage({ viewport: { width: 840, height: 480 } });
      const erros = [];
      page.on('pageerror', (e) => erros.push(e.message));
      page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && erros.push(m.text()));
      await page.addInitScript(() => {
        // Conta o que a página cria e libera no WebGL, para provar que destruir() não deixa nada para trás.
        window.gl = { vivos: {}, desenhos: [] };
        const pares = {
          Buffer: 'Buffer',
          Texture: 'Texture',
          Program: 'Program',
          Framebuffer: 'Framebuffer',
          VertexArray: 'VertexArray',
          Renderbuffer: 'Renderbuffer',
        };
        for (const nome of Object.keys(pares)) {
          const criar = WebGL2RenderingContext.prototype[`create${nome}`];
          const apagar = WebGL2RenderingContext.prototype[`delete${nome}`];
          WebGL2RenderingContext.prototype[`create${nome}`] = function (...a) {
            window.gl.vivos[nome] = (window.gl.vivos[nome] ?? 0) + 1;
            return criar.apply(this, a);
          };
          WebGL2RenderingContext.prototype[`delete${nome}`] = function (obj) {
            if (obj) window.gl.vivos[nome]--;
            return apagar.apply(this, [obj]);
          };
        }
        const limpar = WebGL2RenderingContext.prototype.clear;
        WebGL2RenderingContext.prototype.clear = function (...a) {
          window.gl.desenhos.push(0);
          return limpar.apply(this, a);
        };
        for (const nome of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
          const original = WebGL2RenderingContext.prototype[nome];
          WebGL2RenderingContext.prototype[nome] = function (...a) {
            window.gl.desenhos[window.gl.desenhos.length - 1]++;
            return original.apply(this, a);
          };
        }
        window.addEventListener('contextmenu', (e) => (window.menuDoNavegador = !e.defaultPrevented));
      });
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/motor.html`);
      await page.waitForFunction(() => window.pronto);
      await page.evaluate((m) => window.criarMotor(document.getElementById('palco'), m), base([PIN]));
      await page.waitForTimeout(300);
      const caixa = await page.locator('#palco canvas').boundingBox();
      const tela = ({ x, y }) => ({ x: caixa.x + x, y: caixa.y + y });
      const ir = async ({ x, y }, opcoes) => page.mouse.move(...Object.values(tela({ x, y })), opcoes);
      const arrastar = async (de, para, { botao = 'left', teclas = [] } = {}) => {
        for (const t of teclas) await page.keyboard.down(t);
        await ir(de);
        await page.mouse.down({ button: botao });
        await ir(para, { steps: 8 });
        await page.mouse.up({ button: botao });
        for (const t of teclas) await page.keyboard.up(t);
        await page.waitForTimeout(80);
      };
      const vistaAtual = () => page.evaluate(() => window.h.motor.vista());
      const soma = (a, d) => ({ x: a.x + d.x, y: a.y + d.y });
      const perto = (a, b, tol, texto) =>
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) <= tol, `${texto}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
      assert.deepEqual(await page.evaluate(() => window.h.falhas), []);

      const inicial = await centros(page);
      for (const cor of ['vermelho', 'verde', 'azul', 'amarelo']) assert.ok(inicial[cor], `a peça ${cor} aparece`);
      const vistaInicial = await vistaAtual();

      // 1. Duas peças andam juntas, mantendo o deslocamento em relação ao ponto agarrado (nada de salto para o cursor).
      await page.evaluate(() => (window.h.grupoIds = ['p1', 'p2']));
      const agarrado = soma(inicial.vermelho, { x: 12, y: 9 });
      const passo = { x: 70, y: 35 };
      await arrastar(agarrado, soma(agarrado, passo));
      const mover = await eventosDe(page, 'transformar');
      assert.ok(mover.length > 2, 'avisa durante o arraste');
      assert.deepEqual(Object.keys(mover.at(-1).args[0]).sort(), ['p1', 'p2'], 'as duas peças do gesto');
      assert.equal(mover.at(-1).args[1], true, 'o último aviso marca o fim');
      assert.ok(
        mover.slice(0, -1).every((e) => e.args[1] === false),
        'só o último é o fim',
      );
      const depois = await centros(page);
      perto(depois.vermelho, soma(inicial.vermelho, passo), 5, 'a peça agarrada acompanha o cursor');
      perto(depois.verde, soma(inicial.verde, passo), 5, 'a outra peça anda o mesmo tanto');
      perto(depois.azul, inicial.azul, 2, 'a terceira peça fica');
      assert.deepEqual(await vistaAtual(), vistaInicial, 'mover peças não gira a cena');
      await page.evaluate(() => (window.h.grupoIds = null));

      // 2. Ctrl + arrastar gira (0,5° por pixel); com Shift, de 15 em 15°.
      await limparEventos(page);
      await arrastar(depois.azul, soma(depois.azul, { x: 60, y: 0 }), { teclas: ['Control'] });
      const girou = (await eventosDe(page, 'transformar')).at(-1);
      assert.deepEqual(Object.keys(girou.args[0]), ['p3']);
      assert.deepEqual(Object.keys(girou.args[0].p3), ['giro']);
      assert.ok(Math.abs(girou.args[0].p3.giro - 30) <= 2, `giro de 30°, veio ${girou.args[0].p3.giro}`);
      await limparEventos(page);
      await arrastar(depois.azul, soma(depois.azul, { x: 50, y: 0 }), { teclas: ['Control', 'Shift'] });
      const passos = (await eventosDe(page, 'transformar')).at(-1).args[0].p3.giro;
      assert.equal(passos % 15, 0, `giro em passos de 15°, veio ${passos}`);
      assert.deepEqual(await vistaAtual(), vistaInicial, 'girar a peça não gira a cena');

      // 3. Ctrl + roda redimensiona (8 a 500) e avisa o fim depois de uma pausa.
      await limparEventos(page);
      await ir(depois.verde.x ? soma(depois.verde, { x: 0, y: 0 }) : depois.verde);
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, -100);
      await page.keyboard.up('Control');
      await page.waitForTimeout(500);
      const roda = await eventosDe(page, 'transformar');
      const tamanho = roda.at(-1).args[0].p2.tamanho;
      assert.ok(tamanho > 85 && tamanho < 100, `a roda para cima aumenta o tamanho (${tamanho})`);
      assert.equal(roda.at(-1).args[1], true, 'depois da pausa vem o aviso de fim');
      assert.ok(roda.slice(0, -1).every((e) => e.args[1] === false));
      for (const [delta, limite] of [
        [-30000, 500],
        [30000, 8],
      ]) {
        await page.keyboard.down('Control');
        await page.mouse.wheel(0, delta);
        await page.keyboard.up('Control');
        await page.waitForTimeout(400);
        assert.equal((await eventosDe(page, 'transformar')).at(-1).args[0].p2.tamanho, limite);
      }
      assert.deepEqual(await vistaAtual(), vistaInicial, 'a roda com Ctrl não aproxima a cena');
      await page.evaluate(() => window.h.motor.transformar({ p2: { tamanho: 80 } }));

      // 4. Peça travada nunca se move: o arraste gira a cena.
      await limparEventos(page);
      const travada = (await centros(page)).amarelo;
      await arrastar(travada, soma(travada, { x: 80, y: 0 }));
      assert.deepEqual(await eventosDe(page, 'transformar'), []);
      assert.notEqual((await vistaAtual()).giro, vistaInicial.giro, 'a cena girou');
      assert.deepEqual(await eventosDe(page, 'escolher'), [], 'arrastar não escolhe');
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, -100);
      await page.keyboard.up('Control');
      await page.waitForTimeout(400);
      assert.deepEqual(await eventosDe(page, 'transformar'), [], 'nem a roda a redimensiona');
      await page.evaluate((v) => window.h.motor.mostrarVista(v, 0), VISTA);
      await page.waitForTimeout(100);
      assert.deepEqual(await vistaAtual(), vistaInicial);

      // 5. Ancorar: o clique devolve o ponto da peça, sem escolher nem arrastar; arrastar gira a cena.
      await page.evaluate((m) => window.h.carregar(m, 0), base([PIN]));
      await page.waitForTimeout(200);
      await page.evaluate(() => window.h.motor.definirModo('ancorar'));
      assert.equal(await page.locator('#palco canvas').evaluate((c) => c.style.cursor), 'crosshair');
      await limparEventos(page);
      const alvoMovel = (await centros(page)).verde;
      await arrastar(alvoMovel, soma(alvoMovel, { x: 50, y: 20 }));
      assert.deepEqual(await eventosDe(page, 'transformar'), [], 'ancorar não arrasta peças');
      assert.deepEqual(await eventosDe(page, 'ancorar'), [], 'arrastar não ancora');
      assert.notDeepEqual(await vistaAtual(), vistaInicial, 'arrastar gira a cena');
      const clique = soma((await centros(page)).verde, { x: 9, y: -6 });
      await ir(clique);
      await page.mouse.down();
      await page.mouse.up();
      const ancorado = await eventosDe(page, 'ancorar');
      assert.equal(ancorado.length, 1);
      assert.equal(ancorado[0].args[0].peca, 'p2');
      assert.equal(ancorado[0].args[0].ponto.length, 3);
      assert.deepEqual(await eventosDe(page, 'escolher'), [], 'no modo ancorar o clique não escolhe');
      const pino = { tipo: 'pin', texto: 'Ponto', ancoras: [ancorado[0].args[0]], dx: 0, dy: -60, cor: PINCADA };
      await page.evaluate((m) => window.h.carregar(m, 0, { manterCamera: true }), { ...base([pino]) });
      await page.waitForTimeout(200);
      const guia = await page
        .locator('#palco .cena3d-guia')
        .first()
        .evaluate((g) => ({ x: parseFloat(g.style.left), y: parseFloat(g.style.top) }));
      perto(guia, clique, 4, 'o pin gravado reaparece onde foi clicado');
      await page.evaluate(() => window.h.motor.definirModo('escolher'));
      await page.evaluate((v) => window.h.motor.mostrarVista(v, 0), VISTA);
      await page.waitForTimeout(100);

      // 6. Escolher: peça, fundo, soma com Shift e marca.
      await page.evaluate((m) => window.h.carregar(m, 0, { manterCamera: true }), base([PIN]));
      await page.waitForTimeout(200);
      await limparEventos(page);
      const c0 = await centros(page);
      await ir(c0.azul);
      await page.mouse.down();
      await page.mouse.up();
      await page.keyboard.down('Shift');
      await ir(c0.verde);
      await page.mouse.down();
      await page.mouse.up();
      await page.keyboard.up('Shift');
      await ir({ x: 20, y: 20 });
      await page.mouse.down();
      await page.mouse.up();
      const marca = await page.locator('#palco .cena3d-pin').boundingBox();
      await page.mouse.click(marca.x + marca.width / 2, marca.y + marca.height / 2);
      assert.deepEqual(
        (await eventosDe(page, 'escolher')).map((e) => e.args),
        [
          [{ tipo: 'peca', id: 'p3' }, false],
          [{ tipo: 'peca', id: 'p2' }, true],
          [null, false],
          [{ tipo: 'marca', indice: 0 }, false],
        ],
      );

      // 7. Botão direito: menu com tudo o que está sob o cursor, da frente para trás, sem repetir.
      await page.evaluate(
        (m) => window.h.carregar(m, 0, { manterCamera: true }),
        base([PIN], [peca('p5', -150, 0, '#8e24aa', { altura: 25 })]),
      );
      await page.waitForTimeout(200);
      await limparEventos(page);
      const c1 = await centros(page);
      assert.ok(c1.magenta, 'a peça de cima aparece');
      const sobre = c1.magenta;
      await page.mouse.click(...Object.values(tela(sobre)), { button: 'right' });
      const menu = await eventosDe(page, 'menu');
      assert.equal(menu.length, 1);
      const [alvos, mx, my] = menu[0].args;
      assert.deepEqual(alvos.slice(0, 2), [
        { tipo: 'peca', id: 'p5' },
        { tipo: 'peca', id: 'p1' },
      ]);
      assert.equal(new Set(alvos.map((a) => JSON.stringify(a))).size, alvos.length, 'sem repetição');
      perto({ x: mx, y: my }, tela(sobre), 1, 'posição da janela');
      assert.equal(await page.evaluate(() => window.menuDoNavegador), false, 'sem o menu do navegador');
      await limparEventos(page);
      await arrastar(c1.verde, soma(c1.verde, { x: 60, y: 10 }), { botao: 'right' });
      assert.deepEqual(await eventosDe(page, 'menu'), [], 'arrastar com o botão direito não abre o menu');
      assert.notEqual((await vistaAtual()).giro, vistaInicial.giro, 'e gira a cena');

      // 8. Duplo clique: abre a peça; no fundo, restaura a vista.
      await limparEventos(page);
      await ir(c1.azul);
      await page.mouse.dblclick(...Object.values(tela((await centros(page)).azul)));
      assert.deepEqual(
        (await eventosDe(page, 'abrir')).map((e) => e.args[0]),
        ['p3'],
      );
      await page.mouse.dblclick(caixa.x + 15, caixa.y + 15);
      await page.waitForTimeout(700);
      assert.deepEqual(await vistaAtual(), vistaInicial, 'o fundo restaura a vista');
      assert.deepEqual(await page.evaluate(() => window.h.falhas), []);
      assert.deepEqual(erros, [], 'nenhum erro no console');
    } finally {
      await browser?.close();
      await server?.close();
      await rm(pasta, { recursive: true, force: true });
    }
  },
);
