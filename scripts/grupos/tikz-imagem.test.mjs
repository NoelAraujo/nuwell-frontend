// TikZ: PNG/WebGL, rótulos e coordenador de compilação, em fixtures (uma aba por caso).
// Use: TEST_CONCURRENCY=1 npm test -- scripts/grupos/tikz-imagem.test.mjs
import { before } from 'node:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarGrupo, assert } from './grupo.mjs';
import { naBancada } from './tikz-bancada.mjs';
import { ensureTikzCore } from '../lib/tikz-test-fixture.mjs';

const grupo = criarGrupo('tikz-imagem', {});
before(ensureTikzCore);

const fixtureImagem = '/scripts/fixtures/tikz-imagem-browser-fixture.html';

grupo.caso('PNG TikZ, limites, câmera, cache e ciclo WebGL no Chrome', async () => {
  await naBancada(grupo, { deviceScaleFactor: 1 }, async ({ page, origin, erros: pageErrors }) => {
    await page.goto(origin + fixtureImagem, { waitUntil: 'networkidle' });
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
    await page.screenshot({ path: join(tmpdir(), 'tikz-grupo-imagem.png'), fullPage: true });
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
      let avisar;
      const restaurou = new Promise((resolve) => (avisar = resolve));
      const aoRestaurar = () => {
        restaurado = true;
        avisar();
      };
      canvas.addEventListener('webglcontextrestored', aoRestaurar, { once: true });
      ext.restoreContext();
      await Promise.race([restaurou, new Promise((resolve) => setTimeout(resolve, 1000))]);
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
  });
});

grupo.caso('rótulos KaTeX e texto são compostos em PNG sem contaminação do canvas', async () => {
  await naBancada(grupo, {}, async ({ page, origin, erros: errors }) => {
    await page.goto(origin + '/scripts/fixtures/tikz-rotulos-canvas-fixture.html', { waitUntil: 'networkidle' });
    const result = await page.evaluate(() => ({ png: window.png, svg: window.svg, resultado: window.resultado }));
    assert.match(result.png, /^data:image\/png;base64,/);
    assert.match(result.svg, /<defs><style>[\s\S]*\.katex/);
    const urls = [...result.svg.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)].map((m) => m[2]);
    assert.ok(
      urls.every((url) => url.startsWith('data:')),
      'SVG não mantém fontes externas',
    );
    assert.equal(result.resultado.rotulos.length, 2);
    assert.ok(result.resultado.rotulos[0].largura > 20);
    assert.ok(result.resultado.rotulos[0].altura > 20);
    assert.ok(result.resultado.rotulos[0].x < 120, 'x/y de entrada representa o centro do rótulo');
    assert.ok(Math.abs(result.resultado.rotulos[1].x + result.resultado.rotulos[1].largura / 2 - 520) < 1);
    assert.ok(result.resultado.limites.maxX > 500);
    assert.deepEqual(errors, []);
    const pixels = await page.evaluate(() => {
      const c = document.querySelector('canvas'),
        x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let alpha = 0,
        red = 0,
        left = 0,
        right = 0;
      for (let y = 0; y < c.height; y++)
        for (let xx = 0; xx < c.width; xx++) {
          const i = (y * c.width + xx) * 4;
          if (x[i + 3] > 0) {
            alpha++;
            if (xx < 500) left++;
            if (xx > 800) right++;
            if (x[i] > x[i + 1] && x[i] > x[i + 2]) red++;
          }
        }
      return { alpha, red, left, right };
    });
    assert.ok(pixels.alpha > 200, 'PNG contém pixels de glifos');
    assert.ok(pixels.red > 10, 'PNG contém a tinta vermelha do texto');
    assert.ok(pixels.left > 100, 'primeiro rótulo aparece na primeira posição distante');
    assert.ok(pixels.right > 100, 'segundo rótulo aparece na segunda posição distante');
    const screenshot = await page.locator('#out').screenshot();
    assert.ok(screenshot.byteLength > 1000, 'captura renderizada da fórmula complexa e do texto');
  });
});

grupo.caso('compilação própria lazy, figura 3D, fallback TeX e interrupção de worker no Chrome', async () => {
  await naBancada(grupo, {}, async ({ page, origin, erros: errors }) => {
    const requests = [];
    page.on('request', (request) => requests.push(new URL(request.url()).pathname));
    await page.goto(origin + '/scripts/fixtures/tikz-proprio-fixture.html');
    await page.locator('#status').waitFor();
    const runtimeRequested = () => requests.some((path) => /tikz-core|worker\.ts|worker\.js|tikzjax/i.test(path));
    assert.equal(runtimeRequested(), false, 'a fixture vazia não deve carregar runtimes TikZ');

    await page.evaluate(() => window.importarCoordenadorTikz());
    assert.equal(runtimeRequested(), false, 'importar o coordenador não deve carregar o núcleo, worker nem TikZJax');

    const plano = await page.evaluate(() => window.compilarFiguraTikz('\\draw (0,0)--(1,1);'));
    assert.equal(plano.motor, 'proprio');
    assert.ok(plano.figura.elementos.length > 0);
    assert.equal(plano.avisos.length, 0);
    assert.ok(requests.some((path) => /tikz-core\.js$/.test(path)));
    assert.ok(requests.some((path) => /worker\.(?:ts|js)$/.test(path)));
    assert.equal(
      requests.some((path) => /tikzjax/i.test(path)),
      false,
    );

    const espacial = await page.evaluate(() => window.compilarFiguraTikz('\\draw (0,0,0)--(1,0,1);'));
    assert.equal(espacial.motor, 'proprio');
    assert.equal(espacial.figura.dimensao, 3);
    assert.ok(espacial.figura.elementos.length > 0);

    const fallback = await page.evaluate(() =>
      window.compilarFiguraTikz(
        '\\usetikzlibrary{patterns}\\begin{tikzpicture}\\fill[pattern=north east lines] (0,0) rectangle (1,1);\\end{tikzpicture}',
        { opcoesLatex: 'width=0.7\\linewidth' },
      ),
    );
    assert.equal(fallback.motor, 'tex');
    assert.match(fallback.svg, /<svg\b/);
    assert.deepEqual(fallback.fonte.libraries, ['patterns']);
    assert.equal(fallback.fonte.opcoesLatex, 'width=0.7\\linewidth');
    assert.ok(requests.some((path) => /tikzjax\.min\.js$/.test(path)));

    const translucido = await page.evaluate(() =>
      window.compilarFiguraTikz(String.raw`\fill[red,opacity=0.3] (0,0) circle (2pt);`),
    );
    assert.equal(translucido.motor, 'tex', 'ponto translúcido sem representação no modelo usa TeX');
    assert.equal(translucido.motivo.codigo, 'avisos');
    const forcarTranslucido = await page.evaluate(async () => {
      try {
        await window.compilarFiguraTikz(String.raw`\fill[red,opacity=0.3] (0,0) circle (2pt);`, { motor: 'proprio' });
        return null;
      } catch (erro) {
        return erro.motivo?.codigo;
      }
    });
    assert.equal(forcarTranslucido, 'avisos', 'próprio explícito não oculta a perda de transparência');

    const timeoutReal = await page.evaluate(() => window.testarTimeoutWorkerReal());
    assert.ok(timeoutReal.ms < 2_000, `o worker levou ${timeoutReal.ms}ms para terminar`);
    assert.ok(timeoutReal.batidas > 2, `a página registrou apenas ${timeoutReal.batidas} batidas de heartbeat`);
    assert.match(timeoutReal.mensagem, /excedeu|limite|elementos|recursos|máximo/i);
    const aposTimeout = await page.evaluate(() => window.compilarFiguraTikz('\\draw (0,0)--(2,2);'));
    assert.equal(aposTimeout.motor, 'proprio', 'uma figura normal deve compilar depois do timeout real');
    assert.ok(aposTimeout.figura.elementos.length > 0);

    const timeout = await page.evaluate(() => window.testarTimeoutWorker());
    assert.equal(timeout.encerrado, true, 'timeout deve terminar o worker pendente');
    assert.deepEqual(errors, []);
  });
});
