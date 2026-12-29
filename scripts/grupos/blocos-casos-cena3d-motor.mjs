// Caso do grupo blocos (veio de scripts/cena3d-motor-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-motor-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

const PAGINA = `<!doctype html><html><body style="margin:0;background:#f4f6fb;font-family:system-ui,sans-serif">
<div id="a" style="width:800px;height:450px;position:relative"></div>
<div id="b" style="width:800px;height:450px;position:relative"></div>
<script type="module" src="/scripts/fixtures/cena3d-motor.svelte.js"></script></body></html>`;
// Capturas para conferir a olho contra o mockup; o teste não depende delas.
const CAPTURAS = join(tmpdir(), 'nuwell-cena3d-capturas');

async function iniciar(pasta) {
  const server = await subirEditor({
    logLevel: 'error',
    cacheDir: join(pasta, '.vite'),
    server: { hmr: false, host: '127.0.0.1', port: 0 },
    plugins: [
      {
        name: 'cena3d-pagina',
        configureServer(v) {
          v.middlewares.use('/cena3d.html', async (_req, res) => {
            res.setHeader('content-type', 'text/html');
            res.end(await v.transformIndexHtml('/cena3d.html', PAGINA));
          });
        },
      },
    ],
  });
  await server.listen();
  const browser = await abrirNavegador({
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
    const pasta = await raizDaSessao();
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
