// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-imagem-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test('PNG TikZ, limites, câmera, cache e ciclo WebGL no Chrome', { timeout: 120000 }, async () => {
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
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/scripts/tikz-imagem-browser-fixture.html`, {
      waitUntil: 'networkidle',
    });
    await page.waitForFunction(() => Boolean(window.tikz));

    const inicial = await page.evaluate(async () => {
      const { tikz } = window;
      const figura2d = await tikz.compilar(
        String.raw`\draw[->] (-2,0)--(2,0); \draw[thick] (0,-1)--(0,1); \node at (0,1.4) {$\frac{x}{y}+\sqrt{2}$}; \node at (1.2,-0.4) {Um rótulo longo que se estende para fora do quadro original};`,
      );
      const figuraSemRotulo = await tikz.compilar(String.raw`\draw[->] (-2,0)--(2,0); \draw[thick] (0,-1)--(0,1);`);
      const figura3d = await tikz.compilar(
        String.raw`\draw[thick] (-2,0,0)--(2,0,0); \draw[blue,thick] (0,-2,0)--(0,2,0); \draw[red,thick] (0,0,-2)--(0,0,2); \draw[green,thick] (-1,-1,-1)--(1,1,1);`,
      );
      const a = await tikz.renderizarImagemFigura(figura2d, tikz.identidade);
      const semRotulo = await tikz.renderizarImagemFigura(figuraSemRotulo, tikz.identidade);
      const b = await tikz.renderizarImagemFigura(figura3d, tikz.identidade);
      const imagem2d = document.createElement('img');
      imagem2d.id = 'png-2d';
      imagem2d.src = a.png;
      document.querySelector('#imagens').append(imagem2d);
      const imagem3d = document.createElement('img');
      imagem3d.id = 'png-3d';
      imagem3d.src = b.png;
      document.querySelector('#imagens').append(imagem3d);
      window.__tikzMetadata = a;
      await Promise.all([imagem2d.decode(), imagem3d.decode()]);
      return { figura2d, figura3d, a, semRotulo, b, estado: tikz.estadoRenderizadorTikz() };
    });
    assert.match(inicial.a.png, /^data:image\/png;base64,/);
    assert.equal(inicial.a.larguraPt, (inicial.a.largura * 72) / 96);
    assert.equal(inicial.a.alturaPt, (inicial.a.altura * 72) / 96);
    assert.equal(inicial.a.resolucao, 2);
    assert.ok(inicial.a.rotulos.length >= 2, 'PNG inclui matemática e texto comum');
    for (const rotulo of inicial.a.rotulos) {
      assert.ok(rotulo.x >= 0 && rotulo.y >= 0, `rótulo ${rotulo.id} inicia dentro do PNG`);
      assert.ok(rotulo.x + rotulo.largura <= inicial.a.largura + 0.01, `rótulo ${rotulo.id} termina dentro do PNG`);
      assert.ok(rotulo.y + rotulo.altura <= inicial.a.altura + 0.01, `rótulo ${rotulo.id} cabe na altura do PNG`);
    }
    assert.ok(inicial.a.largura > inicial.semRotulo.largura, 'rótulo longo estende o quadro além da geometria');
    assert.equal(inicial.estado.criacoes, 1, '2D e 3D compartilham um renderer');
    assert.equal(inicial.estado.geometrias, 0, 'geometrias temporárias são liberadas após snapshot');
    const pixels = await page.evaluate(() =>
      Promise.all(
        ['png-2d', 'png-3d'].map(async (id) => {
          const img = document.getElementById(id),
            c = document.createElement('canvas');
          c.width = img.naturalWidth;
          c.height = img.naturalHeight;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0);
          const d = ctx.getImageData(0, 0, c.width, c.height).data;
          let alpha = 0;
          for (let i = 3; i < d.length; i += 4) if (d[i]) alpha++;
          return { w: c.width, h: c.height, alpha, cornerAlpha: d[3] };
        }),
      ),
    );
    for (const [i, info] of pixels.entries()) {
      const imagem = i === 0 ? inicial.a : inicial.b;
      assert.equal(info.w, imagem.largura * 2);
      assert.equal(info.h, imagem.altura * 2);
      assert.ok(info.alpha > 100, 'PNG contém pixels desenhados');
      assert.equal(info.cornerAlpha, 0, 'PNG mantém alpha transparente fora da cena');
    }
    await page.screenshot({ path: '/tmp/tikz-imagem-browser.png', fullPage: true });
    const pixelsRotulos = await page.evaluate(() => {
      const img = document.getElementById('png-2d'),
        c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      return window.__tikzMetadata.rotulos.map((r) => {
        const x = Math.max(0, Math.floor(r.x * 2)),
          y = Math.max(0, Math.floor(r.y * 2)),
          w = Math.ceil(r.largura * 2),
          h = Math.ceil(r.altura * 2);
        const d = ctx.getImageData(x, y, Math.min(w, c.width - x), Math.min(h, c.height - y)).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
        return n;
      });
    });
    assert.ok(
      pixelsRotulos.length >= 2 && pixelsRotulos.every((n) => n > 0),
      'fórmula e texto aparecem nas regiões reportadas',
    );

    const cacheHit = await page.evaluate(async () => {
      const { tikz } = window,
        figura = await tikz.compilar(String.raw`\draw (0,0)--(2,1);`);
      const a = await tikz.renderizarImagemFigura(figura, tikz.identidade),
        antes = tikz.estadoRenderizadorTikz();
      const b = await tikz.renderizarImagemFigura(figura, tikz.identidade),
        depois = tikz.estadoRenderizadorTikz();
      return { igual: a.png === b.png, antes, depois };
    });
    assert.equal(cacheHit.igual, true);
    assert.equal(cacheHit.antes.quadros, cacheHit.depois.quadros, 'cache hit não renderiza outro frame');

    const sequencia = await page.evaluate(async () => {
      const { tikz } = window;
      for (let i = 0; i < 20; i++) {
        const figura = await tikz.compilar(`\\draw (${i},0)--(${i + 1},${(i % 4) + 1});`);
        await tikz.renderizarImagemFigura(figura, tikz.identidadePorCor(i % 2 ? '#182923' : '#245e9b'));
      }
      return tikz.estadoRenderizadorTikz();
    });
    assert.equal(sequencia.criacoes, 1, '20 imagens alteradas reutilizam um único renderer');
    assert.equal(sequencia.geometrias, 0, 'snapshots limpam geometrias apesar do cache LRU');
    assert.ok(sequencia.quadros >= 22);

    const camera = await page.evaluate(async () => {
      const { tikz } = window;
      const figura = await tikz.compilar(
        String.raw`\draw[thick] (-2,0,0)--(2,0,0); \draw[blue,thick] (0,-2,0)--(0,2,0); \draw[red,thick] (0,0,-2)--(0,0,2); \draw[green,thick] (-1,-1,-1)--(1,1,1);`,
      );
      const frontal = await tikz.renderizarImagemFigura(figura, tikz.identidade);
      const angular = await tikz.renderizarImagemFigura(figura, tikz.identidade, {
        camera: { posicao: [7, 5, 8], alvo: [0, 0, 0], cima: [0, 1, 0] },
      });
      return { diferente: frontal.png !== angular.png, frontal, angular };
    });
    assert.equal(camera.diferente, true, 'câmera 3D altera os pixels do PNG');

    const context = await page.evaluate(async () => {
      const { tikz } = window;
      const canvas = window.__tikzCanvas;
      canvas.style.cssText = 'position:fixed;left:-10000px;top:0;width:64px;height:64px';
      document.body.append(canvas);
      const gl = canvas?.getContext('webgl2') ?? canvas?.getContext('webgl');
      const ext = gl?.getExtension('WEBGL_lose_context');
      if (!ext) throw new Error('WEBGL_lose_context indisponível no Chrome de teste');
      const figura = await tikz.compilar(String.raw`\draw (0,0)--(3,2);`);
      ext.loseContext();
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('evento webglcontextlost não chegou')), 3000);
        canvas.addEventListener(
          'webglcontextlost',
          () => {
            clearTimeout(timeout);
            resolve();
          },
          { once: true },
        );
      });
      const estadoPerdido = tikz.estadoRenderizadorTikz();
      let mensagem = '';
      try {
        await tikz.renderizarImagemFigura(figura, tikz.identidadePorCor('#a05025'));
      } catch (e) {
        mensagem = e.message;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
      let restaurado = false;
      const aoRestaurar = () => {
        restaurado = true;
      };
      canvas.addEventListener('webglcontextrestored', aoRestaurar, { once: true });
      ext.restoreContext();
      await new Promise((resolve) => setTimeout(resolve, 1000));
      canvas.removeEventListener('webglcontextrestored', aoRestaurar);
      let modoRecuperacao = 'evento-webglcontextrestored';
      if (!restaurado) {
        modoRecuperacao = 'renderer-reiniciado';
        tikz.reiniciarRenderizadorTikz();
      }
      tikz.limparCacheImagensTikz();
      let imagem = null,
        mensagemRestauro = '';
      try {
        imagem = await tikz.renderizarImagemFigura(figura, tikz.identidadePorCor('#a05025'));
      } catch (e) {
        mensagemRestauro = e.message;
      }
      return {
        estadoPerdido,
        mensagem,
        imagem,
        restaurado,
        mensagemRestauro,
        modoRecuperacao,
        estadoFinal: tikz.estadoRenderizadorTikz(),
      };
    });
    assert.equal(context.estadoPerdido.perdido, true);
    assert.match(context.mensagem, /contexto gráfico.*perdido/i);
    assert.ok(
      context.restaurado || context.modoRecuperacao === 'renderer-reiniciado',
      'restaura o contexto real ou reinicia o serviço',
    );
    assert.match(
      context.imagem?.png ?? '',
      /^data:image\/png/,
      'figura preservada recupera após restore e limpar cache',
    );
    assert.equal(context.estadoFinal.perdido, false);
    assert.equal(context.estadoFinal.criacoes, context.modoRecuperacao === 'renderer-reiniciado' ? 2 : 1);
    assert.equal(context.estadoFinal.ativo, true);

    const indisponivel = await page.evaluate(async () => {
      const { tikz } = window;
      tikz.destruirRenderizadorTikz();
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (tipo, ...args) {
        if (String(tipo).startsWith('webgl')) return null;
        return original.call(this, tipo, ...args);
      };
      try {
        const figura = await tikz.compilar(String.raw`\draw (0,0)--(4,1);`);
        try {
          await tikz.renderizarImagemFigura(figura, tikz.identidadePorCor('#ba3366'));
          return '';
        } catch (e) {
          return e.message;
        }
      } finally {
        HTMLCanvasElement.prototype.getContext = original;
      }
    });
    assert.match(indisponivel, /WebGL|contexto/i, 'ausência de WebGL retorna erro explícito');

    assert.deepEqual(pageErrors, []);
  } finally {
    await browser?.close();
    await server.close();
  }
});
