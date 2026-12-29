// TikZ: runtime no editor (um slide) e renderizador nos fixtures, num só Chrome e num só Vite.
// Use: TEST_CONCURRENCY=1 npm test -- scripts/grupos/tikz.test.mjs
import { before } from 'node:test';
import { mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarGrupo, assert } from './grupo.mjs';
import { naBancada, copiarProjeto } from './tikz-bancada.mjs';
import { ensureTikzCore, tikzProjectText } from '../lib/tikz-test-fixture.mjs';

const [, slideTikz, blocoTikz] = tikzProjectText()
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l));
const d = { categoria: 'Teste', rodape: '', cantosRetos: false };
const figura = {
  tipo: 'imagem',
  imagem: '',
  alt: 'fig',
  legenda: '',
  tikz: String.raw`\begin{tikzpicture}\draw[blue] (0,0) -- (2,1);\fill (0,0) circle (2pt);\end{tikzpicture}`,
  tikzBibliotecas: [],
  opcoesLatex: '',
};
const grupo = criarGrupo('tikz', {
  // Primeiro do deck: o caso do runtime lê editor.slides[0].
  diagrama: { blocos: [blocoTikz], d: slideTikz.d, g: slideTikz.g },
  disco: { d, blocos: [{ i: 'fig', T: 'figura', d: figura }] },
});
before(ensureTikzCore);

const capturas = process.env.TIKZ_CAPTURAS || join(tmpdir(), 'tikz-estudio-capturas');
const fixtureImagem = '/scripts/fixtures/tikz-imagem-browser-fixture.html';

grupo.caso('TikZ compiles locally in Chrome, including package diagrams, cache and errors', async ({ abrir }) => {
  await abrir('diagrama');
  const { projeto: projectName } = await copiarProjeto(grupo);
  // Aba nova: os pedidos de rede são observados desde o primeiro carregamento, sem preferência gravada.
  await naBancada(grupo, {}, async ({ page, origin }) => {
    const externalRequests = [];
    page.on('request', (request) => {
      if (!request.url().startsWith(origin) && !request.url().startsWith('blob:' + origin)) {
        externalRequests.push(request.url());
      }
    });
    await page.goto(origin + '/?projeto=' + projectName);
    // Sem preferência nem motor explícito, o renderizador próprio (SVG vetorial) assume;
    // o SVG do TeX só entra quando o motor é escolhido ou o próprio não está disponível.
    const figuraPropria = page.locator('.tikz-figure__own-image .tikz-svg-2d').first();
    await figuraPropria.waitFor({ timeout: 20_000 });
    assert.equal(await figuraPropria.getAttribute('role'), 'img', 'o renderizador próprio entrega um SVG acessível');
    // A parte seguinte exercita especificamente o runtime TeX→SVG, por escolha explícita.
    const troca = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const slide = editor.slides[0],
        bloco = slide.blocks.find((b) => b.id === 'diagram');
      return editor.updateBlockContent(slide.id, 'diagram', { ...bloco.data, tikzMotor: 'tex' });
    });
    assert.equal(troca.ok, true);
    await page.locator('#main-preview .tikz-figure svg').first().waitFor({ timeout: 20_000 });
    const compactFigure = page.locator('#main-preview .tikz-figure.compact[data-state="ready"] svg').first();
    await compactFigure.waitFor({ timeout: 10_000 });
    const skeletonCleared = await page
      .locator('#main-preview .tikz-figure.compact .tikz-figure__preview')
      .first()
      .evaluate((el) => ({
        skeleton: el.getAttribute('data-skeleton'),
        busy: el.getAttribute('aria-busy'),
      }));
    assert.equal(skeletonCleared.skeleton, null, 'skeleton attribute must clear once TikZ SVG is ready');
    assert.equal(skeletonCleared.busy, null, 'aria-busy must clear once TikZ SVG is ready');
    const initialFigureWidth = await compactFigure.evaluate((element) => element.getBoundingClientRect().width);
    await page.locator('.content-scale-slider').evaluate((slider) => {
      slider.value = '150';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForFunction(
      (width) => {
        const graphic = document.querySelector('#main-preview .tikz-figure.compact svg');
        return graphic && graphic.getBoundingClientRect().width > width + 1;
      },
      initialFigureWidth,
      { timeout: 5_000 },
    );

    const result = await page.evaluate(async () => {
      const { compileTikz, getCachedTikz } = await import('/src/lib/tikz/compiler.ts');
      const source = [
        '\\usetikzlibrary{positioning,arrows.meta}',
        '\\begin{tikzpicture}',
        '\\node (a) {A};',
        '\\node[right=1cm of a] (b) {B};',
        '\\draw[-{Stealth}] (a) -- (b);',
        '\\end{tikzpicture}',
      ].join('\n');
      const svg = await compileTikz(source);
      const syncCached = getCachedTikz(source);
      const started = performance.now();
      const cached = await compileTikz(source);
      const cacheMs = Math.round(performance.now() - started);
      const plot = await compileTikz(
        '\\begin{tikzpicture}\\begin{axis}[width=4cm,height=3cm]\\addplot[blue,domain=-2:2,samples=10] {x^2};\\end{axis}\\end{tikzpicture}',
      );
      const circuit = await compileTikz(
        '\\begin{circuitikz}\\draw (0,0) to[R,l=$R$] (2,0) to[battery] (2,2) -- (0,2) -- (0,0);\\end{circuitikz}',
      );
      let error = '';
      try {
        await compileTikz('\\begin{tikzpicture}\\draw (0,0) -- ;\\end{tikzpicture}');
      } catch (cause) {
        error = cause instanceof Error ? cause.message : String(cause);
      }
      let emptyError = '';
      try {
        await compileTikz('');
      } catch (cause) {
        emptyError = cause instanceof Error ? cause.message : String(cause);
      }
      return { svg, syncCached, cached, cacheMs, plot, circuit, error, emptyError };
    });

    assert.match(result.svg, /^<svg/);
    assert.equal(result.syncCached, result.svg);
    assert.equal(result.cached, result.svg);
    assert.ok(result.cacheMs < 20, 'in-memory SVG cache should return immediately');
    assert.match(result.plot, /^<svg/, 'PGFPlots source should compile in the browser');
    assert.match(result.circuit, /^<svg/, 'Circuitikz source should compile in the browser');
    assert.match(result.error, /TikZ não compilou/);
    assert.match(result.emptyError, /Adicione código TikZ/);
    assert.deepEqual(externalRequests, [], 'runtime assets must stay on the same origin');
  });
});

grupo.caso(
  'troca de tema: PNG muda, voltar ao tema reutiliza o cache e renders concorrentes não se contaminam',
  async () => {
    await naBancada(grupo, { deviceScaleFactor: 1 }, async ({ page, origin, erros }) => {
      await page.goto(origin + fixtureImagem, { waitUntil: 'networkidle' });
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
    });
  },
);

grupo.caso('sobreposição 2D respeita a fonte e 3D mantém iluminação e profundidade', async () => {
  await naBancada(grupo, {}, async ({ page, origin }) => {
    await page.goto(origin + fixtureImagem);
    await page.waitForFunction(() => Boolean(window.tikz));
    const pixels = await page.evaluate(async () => {
      const figura = await window.tikz.compilar(
        String.raw`\draw[very thick,blue] (-1,0)--(1,0); \fill[red] (0,0) circle (3pt);`,
      );
      const reta = figura.elementos.find((e) => e.tipo === 'traco');
      const ponto = figura.elementos.find((e) => e.tipo === 'ponto');
      if (!reta || !ponto) throw new Error('O exemplo deve compilar uma reta e um ponto.');
      reta.cor = '#0000ff';
      ponto.cor = '#ff0000';
      const cores = [];
      for (const elementos of [
        [reta, ponto],
        [ponto, reta],
      ]) {
        const imagem = await window.tikz.renderizarImagemFigura({ ...figura, elementos }, window.tikz.identidade);
        const img = new Image();
        img.src = imagem.png;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        cores.push([...ctx.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data]);
      }
      return cores;
    });
    assert.ok(pixels[0][0] > 240 && pixels[0][2] < 15, `ponto posterior cobre a reta: ${pixels[0]}`);
    assert.ok(pixels[1][2] > 240 && pixels[1][0] < 15, `reta posterior cobre o ponto: ${pixels[1]}`);
    const rotulos = await page.evaluate(async () => {
      const figura = await window.tikz.compilar(String.raw`\node at (0,0) {H}; \fill[blue] (0,0) circle (3pt);`);
      const texto = figura.elementos.find((e) => e.tipo === 'texto'),
        ponto = figura.elementos.find((e) => e.tipo === 'ponto');
      texto.cor = '#ff0000';
      ponto.cor = '#0000ff';
      ponto.tamanho = 12;
      const vermelhos = [];
      for (const elementos of [
        [texto, ponto],
        [ponto, texto],
      ]) {
        const imagem = await window.tikz.renderizarImagemFigura({ ...figura, elementos }, window.tikz.identidade);
        const img = new Image();
        img.src = imagem.png;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 2] < 50 && d[i + 3] > 80) n++;
        vermelhos.push(n);
      }
      return vermelhos;
    });
    assert.equal(rotulos[0], 0, 'ponto posterior cobre todo o rótulo anterior');
    assert.ok(rotulos[1] > 20, 'rótulo posterior aparece sobre o ponto');
    const espacial = await page.evaluate(async () => {
      const base = {
        versao: 1,
        unidade: 'cm',
        dimensao: 3,
        camera: { posicao: [0, 0, 12], alvo: [0, 0, 0], cima: [0, 1, 0] },
      };
      const esfera = {
        id: 'esfera',
        tipo: 'esfera',
        papel: 'azul',
        cor: '#0000ff',
        centro: [0, 0, 0],
        raio: 1,
        opacidade: 1,
      };
      const cores = [];
      for (const z of [-0.5, 2]) {
        const reta = {
          id: 'reta',
          tipo: 'traco',
          papel: 'vermelho',
          cor: '#ff0000',
          trechos: [
            {
              pontos: [
                [-2, 0, z],
                [2, 0, z],
              ],
              fechado: false,
            },
          ],
          traco: true,
          peso: 3,
          tracejado: 'solido',
          setaInicio: false,
          setaFim: false,
          preenchimento: null,
          opacidade: 1,
        };
        const imagem = await window.tikz.renderizarImagemFigura(
          { ...base, elementos: [esfera, reta] },
          window.tikz.identidade,
        );
        const img = new Image();
        img.src = imagem.png;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        cores.push([...ctx.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data]);
      }
      return cores;
    });
    assert.ok(
      espacial[0][2] > 100 && espacial[0][0] < 80,
      `esfera azul iluminada oculta a reta traseira: ${espacial[0]}`,
    );
    assert.ok(espacial[1][0] > 200 && espacial[1][2] < 50, `reta frontal aparece na frente da esfera: ${espacial[1]}`);
  });
});

grupo.caso('seta em figura pequena tem ponta visível além da espessura da linha', async () => {
  await naBancada(grupo, {}, async ({ page, origin, erros: errosPagina }) => {
    await page.goto(origin + fixtureImagem);
    // Cache frio sob carga: o primeiro carregamento transforma/otimiza o módulo e pode levar bem
    // mais que os 30 s padrão do Playwright.
    await page
      .waitForFunction(() => Boolean(window.tikz), undefined, { timeout: 60000 })
      .catch((erro) => {
        throw new Error(`window.tikz não nasceu. Erros da página: ${errosPagina.join(' | ') || '(nenhum)'}`, {
          cause: erro,
        });
      });
    const alturas = await page.evaluate(async () => {
      const figura = await window.tikz.compilar(String.raw`\draw[->] (0,0)--(1,0);`);
      const linha = JSON.parse(JSON.stringify(figura));
      linha.elementos[0].setaFim = false;
      const saida = [];
      for (const modelo of [linha, figura]) {
        const imagem = await window.tikz.renderizarImagemFigura(modelo, window.tikz.identidade);
        const img = new Image();
        img.src = imagem.png;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
        let min = c.height,
          max = -1;
        for (let y = 0; y < c.height; y++)
          for (let x = 0; x < c.width; x++) {
            if (pixels[(y * c.width + x) * 4 + 3] > 80) {
              min = Math.min(min, y);
              max = Math.max(max, y);
            }
          }
        saida.push(max - min + 1);
      }
      return saida;
    });
    assert.ok(alturas[0] > 0, 'controle contém a linha');
    assert.ok(alturas[1] >= alturas[0] + 4, `ponta deve ultrapassar a linha (${alturas})`);
  });
});

// Aplicação real: arraste 2D → aplicar → autosave em disco → recarregar → reabrir.
grupo.caso('estúdio TikZ: arraste, aplicar, gravar em disco, recarregar e reabrir preservam a geometria', async (g) => {
  await g.abrir('disco');
  const { projeto, arquivo } = await copiarProjeto(g);
  await mkdir(capturas, { recursive: true });
  // Aba avulsa: recarregar aqui não derruba a página compartilhada do grupo.
  await naBancada(g, { viewport: { width: 1440, height: 960 } }, async ({ page, origin, erros: errors }) => {
    page.setDefaultTimeout(10000);
    const url = `${origin}/?projeto=${projeto}`;
    const irAoSlide = () =>
      page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.active = 1;
      });
    const abrirEstudio = async () => {
      await page.locator('#main-preview [data-block="fig"]').click();
      const toolbar = page.locator('.block-quick-pill');
      await toolbar.waitFor({ state: 'visible' });
      await toolbar.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
      await page.locator('dialog.tikz-studio[open]').waitFor();
    };
    const studio = page.locator('dialog.tikz-studio[open]');
    const deckModelo = () =>
      page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return JSON.parse(
          JSON.stringify(editor.slides.flatMap((s) => s.blocks).find((b) => b.id === 'fig').data.figuraModelo ?? null),
        );
      });
    const doDisco = async () => {
      const r = (await readFile(arquivo, 'utf8'))
        .trim()
        .split('\n')
        .map(JSON.parse)
        .find((x) => x.i === 'fig');
      return r?.d?.figuraModelo ?? null;
    };

    await page.goto(url, { waitUntil: 'networkidle' });
    await irAoSlide();
    await page.locator('#main-preview [data-block="fig"]').waitFor();
    await abrirEstudio();
    await studio.locator('.tikz-elements li button').first().waitFor();
    await studio.locator('.tikz-elements li button').first().click();
    const caixa = await studio.locator('.tikz-editor-selection rect').boundingBox();
    assert.ok(caixa);
    const x = caixa.x + caixa.width / 2,
      y = caixa.y + caixa.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 70, y - 40, { steps: 10 });
    await page.mouse.up();
    await page.waitForFunction(() => Boolean(document.querySelector('dialog.tikz-studio[open]')));
    await studio.screenshot({ path: join(capturas, 'tikz-estudio-arrastado.png') });
    assert.equal(await deckModelo(), null, 'arrastar não escreve no deck antes de Aplicar');
    await studio.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await studio.waitFor({ state: 'detached' });
    const aplicado = await deckModelo();
    assert.ok(aplicado, 'Aplicar grava o modelo no bloco');
    const ponto = aplicado.elementos[0].trechos[0].pontos[0];
    assert.ok(ponto[0] > 0.1 && ponto[1] > 0.1, 'segmento deslocado para direita e para cima');
    const t0 = Date.now();
    let gravado = null;
    while (Date.now() - t0 < 8000 && !(gravado = await doDisco())) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(gravado, aplicado, 'o autosave grava o modelo exato em deck.ndjson');
    await page.reload({ waitUntil: 'networkidle' });
    await irAoSlide();
    await page.locator('#main-preview [data-block="fig"]').waitFor();
    assert.deepEqual(await deckModelo(), aplicado, 'recarregar a página restaura o modelo do disco');
    await abrirEstudio();
    await studio.locator('.tikz-elements li button').first().waitFor();
    await studio.screenshot({ path: join(capturas, 'tikz-estudio-reaberto.png') });
    assert.deepEqual(
      await page.evaluate(
        async () => (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.figuraModelo,
      ),
      aplicado,
      'reabrir o estúdio mostra a geometria salva',
    );
    await studio.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await studio.waitFor({ state: 'detached' });
    assert.deepEqual(await deckModelo(), aplicado, 'cancelar após reabrir não altera o bloco');
    assert.deepEqual(errors, []);
  });
});
