// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-apresentacao-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const executar = promisify(execFile);
// Capturas para conferir a olho; o teste não depende delas.
const CAPTURAS = join(tmpdir(), 'nuwell-cena3d-capturas');

/** Texto; física pronta; química parada na etapa 2. */
function montarDeck(page) {
  return page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const { criarDadosCena3d } = await import('/src/lib/blocos/cena3d/modelo.ts');
    const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
    presentationMotion.setTransition('none');
    presentationMotion.updateAnimation('mode', 'fragments');
    editor.slideWidthPx = 1920;
    editor.slideHeightPx = 1080;
    const blocos = [
      { type: 'texto', data: { texto: 'Aula de hoje' } },
      { type: 'cena3d', data: { ...criarDadosCena3d('fis-cena-pendulo'), transicao: 200 } },
      { type: 'cena3d', data: { ...criarDadosCena3d('qui-cena-vsepr'), etapa: 1, porEtapas: false } },
    ];
    editor.slides = blocos.map((bloco, i) => ({
      id: i + 1,
      layout: 'columns',
      number: '',
      category: '',
      footer: '',
      square: false,
      blocks: [{ id: 'bloco', ...bloco }],
      grid: { base: 'columns', colunas: [1], linhas: [1], areas: [['bloco']] },
    }));
    editor.selectSlide(0);
  });
}

test(
  'cena 3D na apresentação: aquece antes, avança por clique, libera ao sair e entra no PDF',
  { timeout: 200_000 },
  async () => {
    const raiz = await mkdtemp(join(tmpdir(), 'nuwell-cena3d-apresentacao-'));
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = raiz;
    let vite, browser;
    try {
      await mkdir(CAPTURAS, { recursive: true });
      vite = await createServer({ logLevel: 'error', cacheDir: join(raiz, '.vite'), server: { port: 0, hmr: false } });
      await vite.listen();
      browser = await chromium.launch({
        channel: 'chrome',
        args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl'],
      });
      const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, acceptDownloads: true });
      page.setDefaultTimeout(40_000);
      const erros = [];
      const pedidos = [];
      page.on('pageerror', (e) => erros.push(e.message));
      page.on('request', (r) => pedidos.push(r.url()));
      const pediu = (padrao) => pedidos.some((url) => padrao.test(url));
      const esperarPedido = async (padrao, mensagem) => {
        for (let i = 0; i < 400 && !pediu(padrao); i++) await new Promise((r) => setTimeout(r, 25));
        assert.ok(pediu(padrao), mensagem);
      };
      await page.addInitScript(() => {
        window.contextos = [];
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (tipo, ...resto) {
          const ctx = original.call(this, tipo, ...resto);
          if (tipo === 'webgl2' && ctx && !window.contextos.includes(ctx)) window.contextos.push(ctx);
          return ctx;
        };
      });
      const contextosVivos = () => page.evaluate(() => window.contextos.filter((c) => !c.isContextLost()).length);
      await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/?tela=editor`);
      await page.locator('#main-preview').waitFor();
      await montarDeck(page);

      // Slide de texto: nada de WebGL; o slide seguinte é aquecido em tempo ocioso.
      await page.locator('#present-trigger').click();
      const dialogo = page.locator('#presentation-dialog[open]');
      await dialogo.waitFor();
      await esperarPedido(/cenas3d\/motor\/motor/, 'o motor do próximo slide foi aquecido');
      await esperarPedido(/catalog\/fisica/, 'a disciplina do próximo slide foi aquecida');
      assert.equal(await dialogo.locator('canvas').count(), 0, 'aquecer não desenha');

      // Cena viva, um clique por etapa.
      const cena = dialogo.locator('.cena3d:not([aria-hidden])').last();
      await page.keyboard.press('ArrowRight');
      await dialogo.locator('.cena3d[data-pronto="true"][data-cena="fis-cena-pendulo"]').waitFor();
      // Quem chega à cena pelo Tab gira com as setas; depois de um clique, as setas voltam a ser dos slides.
      const canvas = cena.locator('canvas');
      const temFoco = () => canvas.evaluate((el) => el === document.activeElement);
      for (let i = 0; i < 40 && !(await temFoco()); i++) await page.keyboard.press('Tab');
      assert.ok(await temFoco(), 'Tab chega à cena');
      const parada = await canvas.screenshot();
      for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(200);
      assert.equal(await cena.getAttribute('data-etapa'), '0', 'girar não avança a apresentação');
      assert.ok(!parada.equals(await canvas.screenshot()), 'a seta girou a cena');
      await canvas.click();

      const total = await page.evaluate(
        async () =>
          (await import('/src/lib/cenas3d/indice.ts')).CENAS.find((c) => c.id === 'fis-cena-pendulo').etapas.length,
      );
      const vistos = new Set();
      for (let etapa = 0; etapa < total; etapa++) {
        if (etapa) await page.keyboard.press('ArrowRight');
        await dialogo.locator(`.cena3d[data-etapa="${etapa}"]`).waitFor();
        vistos.add(await cena.locator('.cena3d-cartao').innerText());
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(CAPTURAS, `apresentacao-etapa${etapa}.png`) });
      }
      assert.equal(vistos.size, total, 'cada etapa mostra o próprio texto');

      // O próximo avanço muda de slide: a cena anterior solta o WebGL.
      await page.keyboard.press('ArrowRight');
      await dialogo.locator('.cena3d[data-pronto="true"][data-cena="qui-cena-vsepr"]').waitFor();
      assert.equal(await dialogo.locator('.cena3d[data-cena="qui-cena-vsepr"]').getAttribute('data-etapa'), '1');
      await page.waitForTimeout(500);
      assert.ok((await contextosVivos()) <= 2, 'só a cena atual, e no máximo o motor das imagens paradas');
      await page.keyboard.press('Escape');
      await page.locator('#presentation-dialog').waitFor({ state: 'hidden' });

      // PDF: a cena pronta e a parada na etapa 2 saem como imagem, com o texto da etapa.
      const antes = await page.evaluate(() => {
        window.exportadas = [];
        const observador = new MutationObserver(() => {
          const paginas = [...document.querySelectorAll('#pdf-export-root .cena3d')];
          if (paginas.length)
            window.exportadas = paginas.map((c) => ({
              cena: c.dataset.cena,
              imagem: c.querySelector('img')?.src.slice(0, 15) ?? '',
              largura: c.querySelector('img')?.naturalWidth ?? 0,
              texto: c.querySelector('.cena3d-cartao')?.textContent ?? '',
              canvas: c.querySelectorAll('canvas').length,
            }));
        });
        observador.observe(document.body, { childList: true, subtree: true, attributes: true });
        return window.exportadas.length;
      });
      assert.equal(antes, 0);
      await page.locator('#file-menu-trigger').click();
      const baixar = page.waitForEvent('download', { timeout: 90_000 });
      await page.locator('#export-pdf-trigger').click();
      const pdf = join(raiz, 'cenas.pdf');
      await (await baixar).saveAs(pdf);
      const exportadas = await page.evaluate(() => window.exportadas);
      assert.equal(exportadas.length, 2);
      for (const { cena: id, imagem, texto, canvas } of exportadas) {
        assert.ok(imagem, `${id}: sem imagem no PDF`);
        assert.ok(texto.length > 20, `${id}: sem o texto da etapa no PDF`);
        assert.equal(canvas, 0, `${id}: o PDF não abre WebGL por slide`);
      }
      assert.equal(exportadas[1].imagem, 'data:image/png;', 'a etapa 2 foi desenhada para o PDF');
      assert.equal(exportadas[1].largura, 1600, 'com resolução de impressão');
      await executar('pdftoppm', ['-r', '60', '-png', pdf, join(CAPTURAS, 'pdf')]);
      assert.deepEqual(erros, []);
    } finally {
      await browser?.close();
      await vite?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
      await rm(raiz, { recursive: true, force: true });
    }
  },
);
