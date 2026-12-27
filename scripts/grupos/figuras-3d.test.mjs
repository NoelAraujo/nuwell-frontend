// Figuras de equação: giro 3D com o arrasto e entrada inválida.
import { chromium } from 'playwright';
import { criarGrupo, assert } from './grupo.mjs';

// grupo.mjs não aceita argumentos do Chrome; o WebGL por software dos originais entra por aqui.
const lancar = chromium.launch.bind(chromium);
chromium.launch = (opcoes) => lancar({ ...opcoes, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });

// Agrupa o caso 3D de figuras-interacao-browser.test.mjs. Deck separado das famílias: trocar de projeto a partir do deck das famílias (vários
// contextos WebGL vivos no palco e nas miniaturas) emite "Cannot read properties of null (reading 'gl')".
const slide = (categoria, id, d) => ({
  d: { categoria, rodape: '' },
  g: { base: 'coluna', areas: [[id]], linhas: [1], colunas: [1], rolagem: true },
  blocos: [{ i: id, T: 'equacao', d }],
});

const grupo = criarGrupo('figuras-3d', {
  girar: slide('Superfície', 'girar', {
    latex: 'z=x^2+y^2',
    legenda: '',
    grafico: { ativo: true, familia: 'surface_3d' },
  }),
  parabola: slide('Parábola', 'parabola', {
    latex: 'y=x^2',
    legenda: '',
    grafico: { ativo: true, familia: 'explicit_2d', xMin: -2, xMax: 2 },
  }),
  invalido: slide('Entrada inválida', 'invalido', { latex: 'y=\\frac{1}{', legenda: '', grafico: { ativo: true } }),
});

grupo.caso('3D gira com o arrasto e entrada inválida não quebra a página', async ({ abrir, page: aba }) => {
  const pageErrors = [];
  const naPagina = (e) => pageErrors.push(e.message);
  aba.on('pageerror', naPagina);
  let estilo;
  try {
    const page = await abrir('girar', { viewport: { width: 1440, height: 1000 } });
    estilo = await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
    const grafico3d = page.locator('#main-preview [data-block="girar"] .js-plotly-plot');
    await grafico3d.waitFor({ timeout: 30000 });
    await page.waitForFunction(
      () => {
        const plot = document.querySelector('#main-preview [data-block="girar"] .js-plotly-plot');
        return Boolean(plot?._fullLayout?.scene?.camera?.eye && plot.querySelector('canvas'));
      },
      null,
      { timeout: 20000 },
    );
    const camera = () =>
      page.evaluate(() => {
        const plot = document.querySelector('#main-preview [data-block="girar"] .js-plotly-plot');
        return plot?._fullLayout?.scene?.camera?.eye ?? plot?.layout?.scene?.camera?.eye ?? null;
      });
    const antes = await camera();
    const caixa = await grafico3d.boundingBox();
    await page.mouse.move(caixa.x + caixa.width * 0.5, caixa.y + caixa.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(caixa.x + caixa.width * 0.72, caixa.y + caixa.height * 0.62, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction(
      (anterior) => {
        const plot = document.querySelector('#main-preview [data-block="girar"] .js-plotly-plot');
        const atual = plot?._fullLayout?.scene?.camera?.eye ?? plot?.layout?.scene?.camera?.eye;
        return Boolean(atual) && (atual.x !== anterior.x || atual.y !== anterior.y || atual.z !== anterior.z);
      },
      antes,
      { timeout: 10000 },
    );
    const depois = await camera();
    assert.notDeepEqual(depois, antes, 'arrastar a superfície gira a câmera 3D');
    assert.deepEqual(pageErrors, []);

    // Entrada inválida: erro na tela, sem exceção não tratada e editor ainda utilizável.
    await estilo.evaluate((no) => no.remove());
    await abrir('invalido', { viewport: { width: 1440, height: 1000 } });
    estilo = await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
    const blocoInvalido = page.locator('#main-preview [data-block="invalido"]');
    await blocoInvalido.waitFor({ timeout: 30000 });
    const erro = page.locator('#main-preview [data-block="invalido"] .equation-visualization-error');
    await erro.waitFor({ timeout: 20000 });
    const mensagem = await erro.textContent();
    assert.ok(mensagem && mensagem.trim().length > 0, 'entrada inválida mostra uma mensagem de erro');
    assert.equal(
      await page.locator('#main-preview [data-block="invalido"] .js-plotly-plot').count(),
      0,
      'entrada inválida não deixa um gráfico pela metade',
    );
    // A página continua interativa: dá para selecionar o bloco e configurá-lo.
    await blocoInvalido.click({ position: { x: 40, y: 30 } });
    await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
    await page.locator('dialog.block-studio-reference[open]').waitFor({ state: 'visible', timeout: 10000 });
    await page.keyboard.press('Escape');
    await page.locator('dialog.block-studio-reference[open]').waitFor({ state: 'detached', timeout: 10000 });
    assert.deepEqual(pageErrors, [], 'entrada inválida não gera exceção não tratada');
  } finally {
    aba.off('pageerror', naPagina);
    await estilo?.evaluate((no) => no.remove()).catch(() => {});
  }
});

grupo.caso('2D: domínio editado persiste e palco/tela cheia mantêm proporção', async ({ abrir, page: aba }) => {
  const pageErrors = [];
  const naPagina = (e) => pageErrors.push(e.message);
  aba.on('pageerror', naPagina);
  try {
    const page = await abrir('parabola', { viewport: { width: 1440, height: 1000 } });
    await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
    const bloco = page.locator('#main-preview [data-block="parabola"]');
    await bloco.locator('.js-plotly-plot').waitFor({ timeout: 30000 });
    await page.waitForFunction(
      () =>
        document
          .querySelector('#main-preview [data-block="parabola"] .js-plotly-plot')
          ?.layout?.xaxis?.range?.join(',') === '-2,2',
      null,
      { timeout: 15000 },
    );

    const medir = (seletorSlide) =>
      page.evaluate((sel) => {
        const slide = document.querySelector(sel);
        const bloco = slide?.querySelector('[data-block="parabola"]');
        const plot = bloco?.querySelector('.js-plotly-plot');
        const canvas = bloco?.querySelector('.equation-visualization-canvas');
        const caixa = (el) => {
          const r = el?.getBoundingClientRect();
          return r ? { x: r.x, y: r.y, largura: r.width, altura: r.height } : null;
        };
        return {
          slide: caixa(slide),
          bloco: caixa(bloco),
          canvas: caixa(canvas),
          range: Array.isArray(plot?.layout?.xaxis?.range) ? plot.layout.xaxis.range : null,
        };
      }, seletorSlide);

    const palco = await medir('#main-preview .deck-slide');
    assert.deepEqual(palco.range, [-2, 2], 'domínio inicial do deck chega ao eixo x');
    assert.ok(palco.canvas && palco.canvas.largura > 10 && palco.canvas.altura > 10, JSON.stringify(palco));

    // Edita o domínio no estúdio real e aplica.
    await bloco.click({ position: { x: 40, y: 30 } });
    await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
    const dialogo = page.locator('dialog.block-studio-reference[open]');
    await dialogo.waitFor({ state: 'visible' });
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.ferramentaAtiva = 'plot';
    });
    const xMin = page.locator('#eq-config-windowXMin');
    await xMin.waitFor({ state: 'visible' });
    await xMin.fill('-1');
    await page.locator('#eq-config-windowXMax').fill('1');
    await page.waitForFunction(
      () =>
        document
          .querySelector('dialog.block-studio-reference[open] .eq-plot .js-plotly-plot')
          ?.layout?.xaxis?.range?.join(',') === '-1,1',
      null,
      { timeout: 15000 },
    );
    const inicioAplicar = Date.now();
    await dialogo.getByRole('button', { name: 'Aplicar', exact: true }).click();
    // Aplicar não fecha mais o estúdio (ajustes em série): fechar por Cancelar, que não desfaz o aplicado.
    await dialogo.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await dialogo.waitFor({ state: 'detached' });
    await page.waitForFunction(
      () =>
        document
          .querySelector('#main-preview [data-block="parabola"] .js-plotly-plot')
          ?.layout?.xaxis?.range?.join(',') === '-1,1',
      null,
      { timeout: 15000 },
    );
    const msAplicar = Date.now() - inicioAplicar;
    assert.ok(msAplicar < 2000, `aplicar o novo domínio travou a inserção por ${msAplicar} ms`);

    // Persistência: grava o deck e recarrega a página.
    await grupo.recarregar();
    const blocoRecarregado = page.locator('#main-preview [data-block="parabola"]');
    await blocoRecarregado.locator('.js-plotly-plot').waitFor({ timeout: 30000 });
    await page.waitForFunction(
      () =>
        document
          .querySelector('#main-preview [data-block="parabola"] .js-plotly-plot')
          ?.layout?.xaxis?.range?.join(',') === '-1,1',
      null,
      { timeout: 15000 },
    );
    const palcoDepois = await medir('#main-preview .deck-slide');
    assert.deepEqual(palcoDepois.range, [-1, 1], 'domínio editado persiste após recarregar');

    // Tela cheia: abre a apresentação de verdade (fullscreen nativo).
    await page.evaluate(async () => {
      const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
      presentationMotion.updateAnimation('mode', 'static');
    });
    await page.locator('#present-trigger').click();
    await page.locator('#presentation-dialog[open]').waitFor({ timeout: 15000 });
    await page.waitForFunction(() => document.fullscreenElement === document.documentElement, null, {
      timeout: 15000,
    });
    await page.locator('#presentation-dialog .present-rendered-slide .js-plotly-plot').waitFor({ timeout: 30000 });
    await page.waitForFunction(
      () =>
        document
          .querySelector('#presentation-dialog .present-rendered-slide .js-plotly-plot')
          ?.layout?.xaxis?.range?.join(',') === '-1,1',
      null,
      { timeout: 15000 },
    );
    const tela = await medir('#presentation-dialog .present-rendered-slide');
    assert.deepEqual(tela.range, [-1, 1], 'tela cheia mantém o domínio editado');

    const razaoCanvas = (m) => m.canvas.largura / m.canvas.altura;
    // A figura tem tela fixa 640×400; em qualquer palco a proporção não muda.
    assert.ok(Math.abs(razaoCanvas(palcoDepois) - 1.6) < 0.02, `proporção no palco: ${razaoCanvas(palcoDepois)}`);
    assert.ok(Math.abs(razaoCanvas(tela) - 1.6) < 0.02, `proporção na tela cheia: ${razaoCanvas(tela)}`);
    // A célula do bloco ocupa a mesma fração do slide nos dois modos.
    assert.ok(
      Math.abs(palcoDepois.bloco.largura / palcoDepois.slide.largura - tela.bloco.largura / tela.slide.largura) < 0.02,
      `largura relativa do bloco difere: palco ${JSON.stringify(palcoDepois)} tela ${JSON.stringify(tela)}`,
    );
    // A tela cheia usa a proporção do monitor, então a célula pode variar alguns pontos
    // percentuais em relação ao palco; a figura não pode variar mais que isso.
    assert.ok(
      Math.abs(palcoDepois.bloco.altura / palcoDepois.slide.altura - tela.bloco.altura / tela.slide.altura) < 0.05,
      `altura relativa do bloco difere: palco ${JSON.stringify(palcoDepois)} tela ${JSON.stringify(tela)}`,
    );
    // A figura escala junto com o bloco, sem estourar a célula.
    for (const [modo, m] of [
      ['palco', palcoDepois],
      ['tela cheia', tela],
    ]) {
      const folga = 1;
      assert.ok(
        m.canvas.x >= m.bloco.x - folga &&
          m.canvas.x + m.canvas.largura <= m.bloco.x + m.bloco.largura + folga &&
          m.canvas.y >= m.bloco.y - folga &&
          m.canvas.y + m.canvas.altura <= m.bloco.y + m.bloco.altura + folga,
        `${modo}: figura fora da célula ${JSON.stringify(m)}`,
      );
    }
    // Nos dois modos a figura é a maior caixa 8:5 que cabe na célula: acompanha o bloco pela largura ou pela altura,
    // conforme a proporção do slide (a tela cheia usa a do monitor, que pode não ser 16:9).
    for (const [modo, m] of [
      ['palco', palcoDepois],
      ['tela cheia', tela],
    ]) {
      const esperada = Math.min(m.bloco.largura, m.bloco.altura * 1.6);
      assert.ok(
        Math.abs(m.canvas.largura - esperada) < 3,
        `${modo}: a figura não preenche a célula ${JSON.stringify(m)}`,
      );
    }
    assert.deepEqual(pageErrors, [], 'sem erro não tratado no console');
  } finally {
    aba.off('pageerror', naPagina);
  }
});
