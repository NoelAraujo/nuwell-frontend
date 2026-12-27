// Caso de vazado-renderer-browser, sobre o deck do grupo.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { assert } from './grupo.mjs';
import { EVIDENCIAS, preparar } from './fundos-comum.mjs';

export async function renderizador(grupo, cenarios) {
  const { page } = grupo;
  const evidence = EVIDENCIAS + '/vazado';
  await mkdir(evidence, { recursive: true });
  let liberarImagem;
  const imagemRetida = new Promise((resolve) => {
    liberarImagem = resolve;
  });
  await page.route('**/cena.svg', (route) =>
    imagemRetida.then(() =>
      route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#ee3355"/><circle cx="120" cy="30" r="20" fill="#33cc88"/></svg>',
      }),
    ),
  );
  // Recarrega antes: "MathJax não é carregado" olha os recursos baixados pela página inteira.
  await page.reload({ waitUntil: 'networkidle' });
  await preparar(grupo, cenarios, 'renderer', { viewport: { width: 1280, height: 900 } });
  // Slide de altura fixa: aqui se confere o texto dentro de um quadro (posição vertical e saturação).
  await page.evaluate(async () => {
    const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
    contentScale.alturaAcompanha = false;
  });
  const bloco = page.locator('#main-preview [data-block="rabre"] .vazado');
  await bloco.waitFor();
  await page.waitForFunction(() => {
    const svg = document.querySelector('#main-preview .vazado-mascara');
    return svg?.viewBox.baseVal.width > 1 && svg.querySelector('mask text')?.getBBox().width > 0;
  });
  const medicao = await bloco.evaluate((el) => {
    const svg = el.querySelector('.vazado-mascara');
    const mask = svg.querySelector('mask');
    const text = svg.querySelector('mask text');
    const box = el.getBoundingClientRect();
    return {
      label: el.querySelector('.vazado-cena').getAttribute('aria-label'),
      cor: getComputedStyle(el.querySelector('.vazado-fundo')).backgroundColor,
      texto: text.textContent,
      textoPx: text.getBBox().width,
      quadroPx: box.width,
      mascaraAplicada: svg.querySelector(`rect[mask="url(#${mask.id})"]`) !== null,
      status: el.querySelector('.vazado-status')?.textContent ?? '',
    };
  });
  assert.equal(medicao.label, 'W'.repeat(80));
  assert.equal(medicao.cor, 'rgb(255, 255, 255)');
  assert.equal(medicao.texto, 'W'.repeat(80));
  assert.ok(medicao.mascaraAplicada);
  assert.ok(medicao.textoPx <= medicao.quadroPx * 0.91, JSON.stringify(medicao));
  assert.equal(medicao.status, 'Escolher imagem');
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const bloco = editor.slide.blocks.find((item) => item.id === 'rabre');
    if (!bloco) throw new Error('Bloco de abertura ausente');
    bloco.data.texto = 'Texto vazado';
    bloco.data.fundo = { ...bloco.data.fundo, tipo: 'cor', cor: '#285e71' };
  });
  await page.waitForFunction(() => {
    const bloco = document.querySelector('#main-preview [data-block="rabre"] .vazado');
    return (
      // O vazado quebra linha como um parágrafo: o texto se confere juntando as linhas desenhadas.
      [...(bloco?.querySelectorAll('mask text') ?? [])].map((linha) => linha.textContent.trim()).join(' ') ===
        'Texto vazado' &&
      getComputedStyle(bloco.querySelector('.vazado-fundo')).backgroundColor === 'rgb(40, 94, 113)'
    );
  });
  await bloco.screenshot({ path: join(evidence, 'fase07-sem-imagem.png') });
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    editor.slide.blocks.find((item) => item.id === 'rabre').data.fundo.tipo = 'gradiente';
  });
  await page.waitForFunction(() =>
    getComputedStyle(
      document.querySelector('#main-preview [data-block="rabre"] .vazado-fundo'),
    ).backgroundImage.startsWith('linear-gradient'),
  );
  const textoMisto = page.locator('#main-preview [data-block="rerro"] .vazado-cena');
  assert.equal(await textoMisto.getAttribute('data-formula-mista'), '');
  assert.equal(
    (await page.locator('#main-preview [data-block="rerro"] mask text').allTextContents()).map((t) => t.trim()).join(' '),
    'Texto $\\frac{a}{b}$ misturado',
  );
  const mathjaxAntesDaFormula = await page.evaluate(() =>
    performance.getEntriesByType('resource').some((recurso) => /titleMath|mathjax-full/i.test(recurso.name)),
  );
  assert.equal(mathjaxAntesDaFormula, false, 'MathJax não é carregado para texto comum');
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const bloco = editor.slide.blocks.find((item) => item.id === 'rformula');
    bloco.data.texto = '$\\frac{a}{b} + \\sqrt{x} + \\sum_{i=1}^{n} x_i$';
    bloco.data.fundo = {
      ...bloco.data.fundo,
      tipo: 'imagem',
      imagem: 'imagens/cena.svg',
      alt: 'Círculo verde',
      foco: { x: 0.25, y: 0.75 },
    };
    bloco.data.efeitos = { ...bloco.data.efeitos, desfoque: 1, saturacao: 1.5, matiz: 30, vinheta: 0.4 };
    editor.slide.blocks.find((item) => item.id === 'rerro').data.texto = '$\\frac{$';
  });
  const formula = page.locator('#main-preview [data-block="rformula"] .vazado');
  await page.waitForFunction(() => {
    const svg = document.querySelector('#main-preview [data-block="rformula"] .vazado-mascara');
    return svg?.querySelector('mask > svg path[d]') !== null;
  });
  await page.waitForFunction(
    () =>
      document.querySelector('#main-preview [data-block="rformula"] .vazado-status')?.textContent ===
      'Carregando imagem…',
  );
  liberarImagem();
  assert.equal(
    await formula.locator('.vazado-cena').getAttribute('aria-label'),
    '$\\frac{a}{b} + \\sqrt{x} + \\sum_{i=1}^{n} x_i$. Círculo verde',
  );
  const geometriaFormula = await formula.locator('mask > svg').evaluate((el) => {
    const quadro = el.closest('.vazado').getBoundingClientRect();
    const x = Number(el.getAttribute('x'));
    const largura = Number(el.getAttribute('width'));
    return { x, largura, larguraQuadro: quadro.width };
  });
  assert.ok(geometriaFormula.largura <= geometriaFormula.larguraQuadro * 0.9 + 1, JSON.stringify(geometriaFormula));
  assert.ok(
    Math.abs(geometriaFormula.x + geometriaFormula.largura / 2 - geometriaFormula.larguraQuadro / 2) <= 1,
    JSON.stringify(geometriaFormula),
  );
  const imagem = formula.locator('.vazado-imagem');
  await page.waitForFunction(() => {
    const img = document.querySelector('#main-preview [data-block="rformula"] .vazado-imagem');
    return img?.complete && img.naturalWidth === 160;
  });
  const estiloImagem = await imagem.evaluate((el) => ({
    foco: el.style.objectPosition,
    filtro: getComputedStyle(el).filter,
  }));
  assert.equal(estiloImagem.foco, '25% 75%');
  assert.match(estiloImagem.filtro, /saturate\(1\.5\)/);
  assert.equal(await formula.locator('.vazado-vinheta').evaluate((el) => getComputedStyle(el).opacity), '0.4');
  const erro = page.locator('#main-preview [data-block="rerro"] .vazado');
  await page.waitForFunction(
    () =>
      document.querySelector('#main-preview [data-block="rerro"] .vazado-cena')?.getAttribute('aria-label') ===
      '$\\frac{$',
  );
  assert.equal((await erro.locator('mask text').allTextContents()).join('').trim(), '$\\frac{$');
  assert.equal(await erro.locator('.vazado-status').count(), 0, 'falha LaTeX não aparece como erro no slide');
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const bloco = editor.slide.blocks.find((item) => item.id === 'rerro');
    bloco.data.texto = 'Imagem ausente';
    bloco.data.fundo.tipo = 'imagem';
    bloco.data.fundo.imagem = 'imagens/ausente.svg';
  });
  await page.waitForFunction(
    () =>
      document.querySelector('#main-preview [data-block="rerro"] .vazado-status')?.textContent ===
      'Imagem indisponível.',
  );
  await page.evaluate(async () => {
    const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    contentScale.set(1.3);
    editor.slide.contentScale = 1.4;
  });
  await page.waitForFunction(() => {
    const bloco = document.querySelector('#main-preview [data-block="rabre"] .vazado');
    const texto = bloco?.querySelector('mask text');
    return texto && texto.getBBox().width <= bloco.getBoundingClientRect().width * 0.91;
  });
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const bloco = editor.slide.blocks.find((item) => item.id === 'rabre');
    if (!bloco) throw new Error('Bloco de abertura ausente');
    bloco.data.texto = 'Linha curta\nUma linha mais comprida para testar ajuste\nLinha final';
    bloco.data.visual = {
      ...bloco.data.visual,
      familia: 'titulo',
      tamanho: 1.5,
      largura: 0.8,
      posicaoVertical: 0.35,
      alinhamento: 'centro',
    };
    editor.slideWidthPx = 1600;
    editor.slideHeightPx = 900;
    editor.slide.square = false;
  });
  await page.waitForFunction(
    () => document.querySelectorAll('#main-preview [data-block="rabre"] mask text').length >= 3,
  );
  const medirLinhas = () =>
    page.locator('#main-preview [data-block="rabre"] .vazado').evaluate((el) => {
      const caixa = el.getBoundingClientRect();
      const elementoSlide = el.closest('.deck-slide');
      if (!elementoSlide) throw new Error('Slide do bloco ausente');
      const slide = elementoSlide.getBoundingClientRect();
      const linhas = [...el.querySelectorAll('mask text')].map((texto) => ({
        largura: texto.getBBox().width,
        y: Number(texto.getAttribute('y')),
        familia: getComputedStyle(texto).fontFamily,
      }));
      return { largura: caixa.width, altura: caixa.height, proporcao: slide.width / slide.height, linhas };
    });
  const antesDasFontes = await medirLinhas();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => {
    const bloco = document.querySelector('#main-preview [data-block="rabre"] .vazado');
    const linhas = [...(bloco?.querySelectorAll('mask text') ?? [])];
    return (
      Boolean(bloco) &&
      document.fonts.status === 'loaded' &&
      linhas.length >= 3 &&
      linhas.every((linha) => linha.getBBox().width <= bloco.getBoundingClientRect().width * 0.81)
    );
  });
  const depoisDasFontes = await medirLinhas();
  assert.ok(depoisDasFontes.linhas.length >= 3);
  assert.ok(
    antesDasFontes.linhas.length >= 3 &&
      depoisDasFontes.linhas.every((linha) => linha.largura <= depoisDasFontes.largura * 0.81),
  );
  assert.ok(
    Math.abs(depoisDasFontes.linhas.reduce((soma, linha) => soma + linha.y, 0) / depoisDasFontes.linhas.length / depoisDasFontes.altura - 0.35) <
      0.01,
  );
  assert.ok(depoisDasFontes.linhas.every((linha) => linha.familia.length > 0));
  assert.ok(Math.abs(depoisDasFontes.proporcao - 16 / 9) < 0.02);
  for (const familia of ['titulo', 'corpo', 'mono']) {
    await page.evaluate(async (familia) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const bloco = editor.slide.blocks.find((item) => item.id === 'rabre');
      if (!bloco) throw new Error('Bloco de abertura ausente');
      bloco.data.visual.familia = familia;
      await document.fonts.ready;
    }, familia);
    const medidaFonte = await medirLinhas();
    assert.ok(medidaFonte.linhas.length >= 3, familia);
    assert.ok(
      medidaFonte.linhas.every((linha) => linha.largura <= medidaFonte.largura * 0.81),
      familia,
    );
  }
  for (const [largura, altura, quadrado] of [
    [1600, 900, false],
    [1000, 1000, true],
    [1777, 1000, false],
  ]) {
    await page.evaluate(
      async (dimensao) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.slideWidthPx = dimensao.largura;
        editor.slideHeightPx = dimensao.altura;
        editor.slide.square = dimensao.quadrado;
        await document.fonts.ready;
      },
      { largura, altura, quadrado },
    );
    await page.waitForFunction(
      ({ largura, altura }) => {
        const slide = document.querySelector('#main-preview .deck-slide');
        if (!slide) return false;
        const caixa = slide.getBoundingClientRect();
        return Math.abs(caixa.width / caixa.height - largura / altura) < 0.02;
      },
      { largura, altura },
    );
    const medida = await medirLinhas();
    assert.ok(medida.linhas.length >= 3);
    assert.ok(
      medida.linhas.every((linha) => linha.largura <= medida.largura * 0.81),
      `${largura}×${altura}`,
    );
  }
  await page.evaluate(async () => {
    const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    contentScale.set(1);
    editor.slide.contentScale = 1;
    const bloco = editor.slide.blocks.find((item) => item.id === 'rabre');
    if (!bloco) throw new Error('Bloco de abertura ausente');
    bloco.data.texto = 'Zoom';
    bloco.data.visual = {
      ...bloco.data.visual,
      // Pequeno o bastante para não saturar na largura da coluna ao ampliar 1,82×.
      tamanho: 3,
      largura: 0.9,
      posicaoVertical: 0.35,
    };
    await document.fonts.ready;
  });
  const medirZoom = () =>
    page.locator('#main-preview [data-block="rabre"] .vazado').evaluate((el) => {
      const texto = el.querySelector('mask text');
      if (!texto) throw new Error('Texto do bloco ausente');
      return {
        fonte: Number.parseFloat(getComputedStyle(texto).fontSize),
        y: Number(texto.getAttribute('y')),
        altura: el.getBoundingClientRect().height,
      };
    });
  const zoomBase = await medirZoom();
  await page.evaluate(async () => {
    const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    contentScale.set(1.3);
    editor.slide.contentScale = 1.4;
    await document.fonts.ready;
  });
  await page.waitForFunction((fonte) => {
    const texto = document.querySelector('#main-preview [data-block="rabre"] mask text');
    if (!texto) return false;
    return Math.abs(Number.parseFloat(getComputedStyle(texto).fontSize) / fonte - 1.82) < 0.05;
  }, zoomBase.fonte);
  const zoomDepois = await medirZoom();
  assert.ok(Math.abs(zoomDepois.fonte / zoomBase.fonte - 1.82) < 0.05);
  assert.ok(Math.abs(zoomDepois.y / zoomDepois.altura - 0.35) < 0.01);
  assert.ok(Math.abs(zoomDepois.y - zoomBase.y) < 1);
  assert.deepEqual(grupo.erros, []);
}
