// MEMÓRIA: não remover este import. Execute via npm test -- scripts/figuras-interacao-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

// Aceitação da área de figuras: 2D com domínio editado no estúdio, persistência,
// palco × tela cheia com a mesma proporção, superfície 3D girável e entrada
// inválida que não derruba a página.
const URL_EDITOR = (porta, projeto = 'demo') => `http://127.0.0.1:${porta}/?projeto=${projeto}`;

function registrosDaFigura(latex, grafico, categoria) {
  return [
    { f: 'nuwell/deck/1', v: 3, t: 'Figuras' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria, rodape: '' },
      g: { base: 'coluna', areas: [['eq']], linhas: [1], colunas: [1], rolagem: true },
    },
    { i: 'eq', T: 'equacao', d: { latex, legenda: '', grafico } },
  ];
}

async function escreverProjeto(root, nome, registros) {
  await mkdir(join(root, 'projetos', nome), { recursive: true });
  await writeFile(
    join(root, 'projetos', nome, 'deck.ndjson'),
    registros.map((r) => JSON.stringify(r)).join('\n') + '\n',
  );
}

function abrirEditor(root) {
  return createServer({
    logLevel: 'error',
    cacheDir: join(root, '.vite'),
    server: { hmr: false, port: 0, host: '127.0.0.1' },
  });
}

test('2D: domínio editado persiste e palco/tela cheia mantêm proporção', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-figuras-2d-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server;
  let browser;
  try {
    await escreverProjeto(
      root,
      'demo',
      registrosDaFigura('y=x^2', { ativo: true, familia: 'explicit_2d', xMin: -2, xMax: 2 }, 'Parábola'),
    );
    server = await abrirEditor(root);
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const pageErrors = [];
    page.on('pageerror', (erro) => pageErrors.push(erro.message));

    await page.goto(URL_EDITOR(server.httpServer.address().port), { waitUntil: 'domcontentloaded' });
    await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
    const bloco = page.locator('#main-preview [data-block="eq"]');
    await bloco.locator('.js-plotly-plot').waitFor({ timeout: 30000 });
    await page.waitForFunction(
      () =>
        document.querySelector('#main-preview [data-block="eq"] .js-plotly-plot')?.layout?.xaxis?.range?.join(',') ===
        '-2,2',
      null,
      { timeout: 15000 },
    );

    const medir = (seletorSlide) =>
      page.evaluate((sel) => {
        const slide = document.querySelector(sel);
        const bloco = slide?.querySelector('[data-block="eq"]');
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
        document.querySelector('#main-preview [data-block="eq"] .js-plotly-plot')?.layout?.xaxis?.range?.join(',') ===
        '-1,1',
      null,
      { timeout: 15000 },
    );
    const msAplicar = Date.now() - inicioAplicar;
    assert.ok(msAplicar < 2000, `aplicar o novo domínio travou a inserção por ${msAplicar} ms`);

    // Persistência: grava o deck e recarrega a página.
    await page.evaluate(async () => {
      const { autossave } = await import('/src/lib/projetos/autossave.svelte.ts');
      await autossave.flush();
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    const blocoRecarregado = page.locator('#main-preview [data-block="eq"]');
    await blocoRecarregado.locator('.js-plotly-plot').waitFor({ timeout: 30000 });
    await page.waitForFunction(
      () =>
        document.querySelector('#main-preview [data-block="eq"] .js-plotly-plot')?.layout?.xaxis?.range?.join(',') ===
        '-1,1',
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
    // A figura mantém a proporção e a altura relativa ao slide nos dois modos.
    assert.ok(
      Math.abs(palcoDepois.canvas.altura / palcoDepois.slide.altura - tela.canvas.altura / tela.slide.altura) < 0.05,
      `altura relativa da figura difere: palco ${JSON.stringify(palcoDepois)} tela ${JSON.stringify(tela)}`,
    );
    assert.deepEqual(pageErrors, [], 'sem erro não tratado no console');
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});

test('3D gira com o arrasto e entrada inválida não quebra a página', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-figuras-3d-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server;
  let browser;
  try {
    await escreverProjeto(
      root,
      'demo',
      registrosDaFigura('z=x^2+y^2', { ativo: true, familia: 'surface_3d' }, 'Superfície'),
    );
    await escreverProjeto(root, 'invalido', registrosDaFigura('y=\\frac{1}{', { ativo: true }, 'Entrada inválida'));
    server = await abrirEditor(root);
    await server.listen();
    browser = await chromium.launch({
      channel: 'chrome',
      headless: true,
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const pageErrors = [];
    page.on('pageerror', (erro) => pageErrors.push(erro.message));
    const porta = server.httpServer.address().port;

    await page.goto(URL_EDITOR(porta), { waitUntil: 'domcontentloaded' });
    await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
    const grafico3d = page.locator('#main-preview [data-block="eq"] .js-plotly-plot');
    await grafico3d.waitFor({ timeout: 30000 });
    await page.waitForFunction(
      () => {
        const plot = document.querySelector('#main-preview [data-block="eq"] .js-plotly-plot');
        return Boolean(plot?._fullLayout?.scene?.camera?.eye && plot.querySelector('canvas'));
      },
      null,
      { timeout: 20000 },
    );
    const camera = () =>
      page.evaluate(() => {
        const plot = document.querySelector('#main-preview [data-block="eq"] .js-plotly-plot');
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
        const plot = document.querySelector('#main-preview [data-block="eq"] .js-plotly-plot');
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
    await page.goto(URL_EDITOR(porta, 'invalido'), { waitUntil: 'domcontentloaded' });
    await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
    const blocoInvalido = page.locator('#main-preview [data-block="eq"]');
    await blocoInvalido.waitFor({ timeout: 30000 });
    await page.locator('#main-preview [data-block="eq"] .equation-visualization-error').waitFor({ timeout: 20000 });
    const mensagem = await page.locator('#main-preview [data-block="eq"] .equation-visualization-error').textContent();
    assert.ok(mensagem && mensagem.trim().length > 0, 'entrada inválida mostra uma mensagem de erro');
    assert.equal(
      await page.locator('#main-preview [data-block="eq"] .js-plotly-plot').count(),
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
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
