// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-aparencia-troca-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test(
  'troca de tema: PNG muda, voltar ao tema reutiliza o cache e renders concorrentes não se contaminam',
  { timeout: 120000 },
  async () => {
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
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await browser.newPage({ deviceScaleFactor: 1 });
      const erros = [];
      page.on('pageerror', (e) => erros.push(e.message));
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/scripts/tikz-imagem-browser-fixture.html`, {
        waitUntil: 'networkidle',
      });
      await page.waitForFunction(() => Boolean(window.tikz));
      const r = await page.evaluate(async () => {
        const { tikz } = window;
        const figura = await tikz.compilar(String.raw`\draw[thick] (0,0)--(3,2); \node at (1,2) {$x^2$};`);
        const claro = tikz.identidadePorCor('#182923');
        const escuro = tikz.identidadePorCor('#f2f2e8');
        tikz.limparCacheImagensTikz();
        // Concorrência: dois temas pedidos ao mesmo tempo, mais um terceiro idêntico ao primeiro.
        const [a, b, a2] = await Promise.all([
          tikz.renderizarImagemFigura(figura, claro),
          tikz.renderizarImagemFigura(figura, escuro),
          tikz.renderizarImagemFigura(figura, claro),
        ]);
        const antes = tikz.estadoRenderizadorTikz().quadros;
        const volta = await tikz.renderizarImagemFigura(figura, claro);
        const quadrosNaVolta = tikz.estadoRenderizadorTikz().quadros - antes;
        // A identidade passada não pode ser mantida por referência: mutar depois não altera o cache.
        const mutavel = tikz.identidadePorCor('#182923');
        const antesMut = await tikz.renderizarImagemFigura(figura, mutavel);
        mutavel.tinta = '#ff0000';
        mutavel.texto = '#ff0000';
        const depoisMut = await tikz.renderizarImagemFigura(figura, claro);
        return {
          distintos: a.png !== b.png,
          igual: a.png === a2.png,
          voltaIgual: volta.png === a.png,
          quadrosNaVolta,
          mutIgual: antesMut.png === depoisMut.png,
        };
      });
      assert.equal(r.distintos, true, 'tema claro e escuro geram PNGs diferentes');
      assert.equal(r.igual, true, 'pedidos concorrentes do mesmo tema coincidem');
      assert.equal(r.voltaIgual, true, 'voltar ao tema anterior devolve o mesmo PNG');
      assert.equal(r.quadrosNaVolta, 0, 'voltar ao tema anterior vem do cache, sem novo desenho WebGL');
      assert.equal(r.mutIgual, true, 'mutar a identidade depois do pedido não altera o resultado em cache');
      assert.deepEqual(erros, []);
    } finally {
      await browser?.close();
      await server.close();
    }
  },
);
