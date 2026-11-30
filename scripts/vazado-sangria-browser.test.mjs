// MEMÓRIA: não remover este import. Execute via npm test -- scripts/vazado-sangria-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarAssentar, aguardarCondicao } from './aguardar.mjs';
import { criarDadosVazado } from '../src/lib/blocos/vazado/modelo.ts';

test('vazado: sangria, grade, foco, rótulos, proporções, miniatura e apresentação', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-vazado-sangria-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos/demo/imagens'), { recursive: true });
    const dados = criarDadosVazado();
    dados.texto = 'Abertura';
    dados.fundo.tipo = 'imagem';
    dados.fundo.imagem = 'imagens/grande.svg';
    dados.fundo.alt = 'Imagem grande para testar movimento e filtros';
    dados.efeitos.desfoque = 1;
    dados.efeitos.saturacao = 1.25;
    dados.movimento = { kenBurns: true, parallax: true, entrada: true };
    await writeFile(
      join(root, 'projetos/demo/imagens/grande.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" width="3840" height="2160"><defs><linearGradient id="g"><stop stop-color="#133"/><stop offset=".5" stop-color="#e86"/><stop offset="1" stop-color="#214"/></linearGradient></defs><rect width="3840" height="2160" fill="url(#g)"/><circle cx="1900" cy="1000" r="700" fill="#fff" fill-opacity=".4"/></svg>',
    );
    await writeFile(
      join(root, 'projetos/demo/imagens/clara.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="#fff"/></svg>',
    );
    // Vagas e uma célula parcial: sangria deve ignorar a posição original na grade.
    const deck =
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Sangria vazado' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'ABERTURA', rodape: 'Rodapé de teste' },
          g: {
            base: 'bento',
            colunas: [1, 1],
            linhas: [1, 1],
            areas: [
              ['abertura', '.'],
              ['.', '.'],
            ],
            vagas: [
              { l0: 0, l1: 1, c0: 1, c1: 2 },
              { l0: 1, l1: 2, c0: 0, c1: 2 },
            ],
          },
        },
        { i: 'abertura', T: 'vazado', d: dados },
        {
          i: 's0000002',
          T: 'slide',
          d: { categoria: 'CONTEÚDO', rodape: '' },
          g: { base: 'grid-four', colunas: [1], linhas: [1], areas: [['conteudo']] },
        },
        { i: 'conteudo', T: 'texto', d: { texto: 'Segundo slide' } },
      ]
        .map((x) => JSON.stringify(x))
        .join('\n') + '\n';
    await writeFile(join(root, 'projetos/demo/deck.ndjson'), deck);
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    page.setDefaultTimeout(12000);
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    const palco = page.locator('#main-preview .deck-slide');
    const bloco = palco.locator('[data-block="abertura"]');
    await bloco.waitFor();
    if ((await page.locator('#slide-estrutura-trigger').getAttribute('aria-pressed')) === 'true')
      await page.locator('#slide-estrutura-trigger').click();
    const evidence = 'docs/evidencias/vazado';
    await mkdir(evidence, { recursive: true });
    const medir = async (locator) =>
      locator.evaluate((el) => {
        const a = el.getBoundingClientRect(),
          b = el.querySelector('[data-block="abertura"]').getBoundingClientRect();
        const board = getComputedStyle(el.querySelector('.deck-board')),
          content = getComputedStyle(el.querySelector('.deck-content'));
        return {
          larguraSlide: a.width,
          alturaSlide: a.height,
          proporcao: a.width / a.height,
          bordas: [b.left - a.left, b.top - a.top, a.right - b.right, a.bottom - b.bottom],
          padding: board.padding,
          altura: content.height,
          raio: getComputedStyle(el).borderRadius,
          rolagem: el.querySelector('.deck-content').hasAttribute('data-rolagem'),
          vagas: el.querySelectorAll('.deck-vaga').length,
          area: el.querySelector('[data-block="abertura"]').style.gridArea,
        };
      });
    const conferir = async (locator) => {
      const m = await medir(locator);
      assert.ok(
        m.bordas.every((n) => Math.abs(n) < 1),
        JSON.stringify(m),
      );
      assert.equal(m.padding, '0px');
      assert.equal(m.raio, '0px');
      assert.equal(m.rolagem, false);
      assert.equal(m.vagas, 0);
      assert.equal(m.area, '');
      return m;
    };
    await conferir(palco);
    assert.equal(await palco.locator('.deck-header,.deck-footer').count(), 0);
    assert.equal(await page.locator('.slide-swap-trigger').count(), 0);
    await page.evaluate(async () => {
      const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
      contentScale.alturaAcompanha = true;
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      window.gradeReservada = JSON.parse(JSON.stringify(editor.slide.grid));
      editor.slide.grid = { colunas: [1], linhas: [1], areas: [['abertura']], rolagem: true };
    });
    await conferir(palco);
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.slide.grid = window.gradeReservada;
    });
    // O mesmo nó com foco deve sobreviver à volta para grade e para sangria.
    await bloco.focus();
    await page.keyboard.press('Enter');
    await page.locator('.block-tools-toolbar').waitFor();
    const barra = await page.locator('.block-tools-toolbar').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: innerWidth, height: innerHeight };
    });
    assert.ok(
      barra.left >= 0 && barra.top >= 0 && barra.right <= barra.width && barra.bottom <= barra.height,
      'barra fora do recorte do slide e dentro da janela',
    );
    await bloco.focus();
    await page.evaluate(() => {
      window.blocoOriginal = document.querySelector('#main-preview [data-block="abertura"]');
    });
    const antes = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return JSON.stringify(editor.slide.blocks[0].data);
    });
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const { criarBloco } = await import('/src/lib/deck/editar.ts');
      editor.slides[0] = criarBloco(editor.slide, 'texto', 'abertura').slide;
    });
    await page.waitForFunction(() => !document.querySelector('#main-preview .deck-slide[data-sangria]'));
    const grade = await medir(palco);
    assert.ok(grade.bordas.some((n) => n > 1));
    assert.equal(await page.locator('.slide-swap-trigger').count(), 1);
    assert.equal(
      await page.evaluate(() => document.activeElement === window.blocoOriginal),
      true,
      'foco preservado ao inserir segundo bloco',
    );
    assert.equal(await bloco.getAttribute('class').then((c) => c.includes('is-selected')), true);
    await palco.screenshot({ path: join(evidence, 'fase03-grade.png') });
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const { apagarBloco } = await import('/src/lib/deck/editar.ts');
      const outro = editor.slide.blocks.find((b) => b.id !== 'abertura');
      editor.slides[0] = apagarBloco(editor.slide, outro.id).slide;
    });
    await page.waitForFunction(() => document.querySelector('#main-preview .deck-slide[data-sangria]'));
    await conferir(palco);
    assert.equal(
      await page.evaluate(() => document.activeElement === window.blocoOriginal),
      true,
      'foco preservado ao voltar à sangria',
    );
    assert.equal(
      await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return JSON.stringify(editor.slide.blocks[0].data);
      }),
      antes,
    );
    // A opção por bloco mantém grade e expõe as vagas; sem alterar texto ou efeitos.
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.slide.blocks[0].data.tela.modo = 'grade';
    });
    await page.waitForFunction(() => !document.querySelector('#main-preview .deck-slide[data-sangria]'));
    assert.ok((await medir(palco)).bordas.some((n) => n > 1));
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.slide.blocks[0].data.tela.modo = 'automatica';
      editor.slide.blocks[0].data.tela.rotulos = true;
    });
    await palco.locator('.deck-header').waitFor();
    await conferir(palco);
    const labels = await palco.locator('.deck-header,.deck-footer').evaluateAll((els) =>
      els.map((el) => ({
        color: getComputedStyle(el).color,
        background: getComputedStyle(el).backgroundColor,
        z: getComputedStyle(el).zIndex,
      })),
    );
    assert.ok(labels.every((l) => l.color === 'rgb(255, 255, 255)' && l.background.includes('0.733')));
    await palco.screenshot({ path: join(evidence, 'fase03-rotulos.png') });
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.slide.blocks[0].data.tela.rotulos = false;
    });
    const medidas = [];
    for (const [width, height, square] of [
      [1600, 900, false],
      [1000, 1000, true],
      [1200, 800, false],
      [800, 1200, false],
    ]) {
      await page.evaluate(
        async (p) => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          editor.slideWidthPx = p.width;
          editor.slideHeightPx = p.height;
          editor.slide.square = p.square;
        },
        { width, height, square },
      );
      await aguardarAssentar(page, { alvo: '#main-preview .deck-slide' });
      await aguardarAssentar(page, { alvo: '.mesa-thumb-button .deck-slide' });
      const medida = await conferir(palco);
      assert.ok(Math.abs(medida.proporcao - width / height) < 0.01, JSON.stringify(medida));
      medidas.push({ width, height, square, ...medida });
      const thumb = page.locator('.mesa-thumb-button .deck-slide').first();
      const miniatura = await conferir(thumb);
      assert.ok(Math.abs(miniatura.proporcao - width / height) < 0.02);
    }
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.slideWidthPx = 1600;
      editor.slideHeightPx = 900;
      editor.slide.square = false;
    });
    await aguardarAssentar(page, { alvo: '#main-preview .deck-slide' });
    await palco.screenshot({ path: join(evidence, 'fase03-sangria.png') });
    // O editor e a miniatura não animam; a apresentação ativa movimento somente no slide ao vivo.
    const editorVazado = page.locator('#main-preview [data-block="abertura"] .vazado');
    assert.equal(
      await editorVazado.evaluate(
        (el) => el.classList.contains('animar-entrada') || Boolean(el.querySelector('.ken-burns')),
      ),
      false,
    );
    assert.equal(await page.locator('.mesa-thumb-button .vazado.ken-burns').count(), 0);
    await page.evaluate(async () => {
      (await import('/src/lib/slides/presentationMotion.svelte.ts')).presentationMotion.setTransition('fade');
    });
    await page.setViewportSize({ width: 3840, height: 2160 });
    await page.locator('#present-trigger').click();
    const dialog = page.locator('#presentation-dialog');
    await dialog.waitFor({ state: 'visible' });
    const live = dialog.locator('.present-flow-live .deck-slide').first();
    await live.waitFor();
    // A janela de apresentação entra em tela cheia: espera a caixa do slide parar de mudar.
    await aguardarCondicao(page, () => {
      const el = document.querySelector('#presentation-dialog .present-flow-live .deck-slide');
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const caixa = `${r.x}|${r.y}|${r.width}|${r.height}`;
      const estavel = window.__caixaSlideAoVivo === caixa;
      window.__caixaSlideAoVivo = caixa;
      return estavel && r.width > 0 && r.height > 0;
    });
    await conferir(live);
    assert.equal(await page.evaluate(() => Boolean(document.fullscreenElement)), true);
    const tipografiaAoVivo = await live.locator('.vazado').evaluate((el) => {
      const texto = el.querySelector('mask text');
      if (!texto) throw new Error('Texto do bloco ausente na apresentação');
      const caixa = el.getBoundingClientRect();
      return {
        fonte: Number.parseFloat(getComputedStyle(texto).fontSize),
        larguraTexto: texto.getBBox().width,
        largura: caixa.width,
        y: Number(texto.getAttribute('y')),
        altura: caixa.height,
      };
    });
    assert.ok(
      tipografiaAoVivo.fonte > 0 && tipografiaAoVivo.larguraTexto <= tipografiaAoVivo.largura * 0.9,
      JSON.stringify(tipografiaAoVivo),
    );
    assert.ok(Math.abs(tipografiaAoVivo.y / tipografiaAoVivo.altura - 0.5) < 0.01, JSON.stringify(tipografiaAoVivo));
    const imagemAoVivo = live.locator('.vazado-imagem');
    const imagemMovimento = live.locator('.vazado-imagem-movimento');
    const filtroEstatica = await editorVazado.locator('.vazado-imagem').evaluate((el) => getComputedStyle(el).filter);
    await page.waitForFunction(() => {
      const img = document.querySelector('#presentation-dialog .present-flow-live .vazado-imagem');
      return img?.complete && img.naturalWidth === 3840;
    });
    await page.waitForFunction(() => {
      const canvas = document.querySelector('#presentation-dialog .present-flow-live .vazado-imagem-movimento');
      return canvas?.width === 1280 && canvas.dataset.preprocessamentoMs !== undefined;
    });
    assert.equal(
      await live
        .locator('.vazado')
        .evaluate((el) => el.classList.contains('animar-entrada') && el.classList.contains('parallax-ativo')),
      true,
    );
    assert.match(await imagemMovimento.evaluate((el) => getComputedStyle(el).animationName), /vazado-ken-burns/);
    const caixaParallax = await live.locator('.vazado').boundingBox();
    const caixaCanvas = await imagemMovimento.boundingBox();
    assert.ok(caixaParallax);
    assert.ok(
      caixaCanvas &&
        caixaCanvas.x <= caixaParallax.x &&
        caixaCanvas.y <= caixaParallax.y &&
        caixaCanvas.x + caixaCanvas.width >= caixaParallax.x + caixaParallax.width &&
        caixaCanvas.y + caixaCanvas.height >= caixaParallax.y + caixaParallax.height,
      'a textura de movimento cobre toda a área do bloco',
    );
    await page.mouse.move(caixaParallax.x + caixaParallax.width * 0.8, caixaParallax.y + caixaParallax.height * 0.7);
    await page.waitForFunction(() => {
      const el = document.querySelector('#presentation-dialog .present-flow-live .vazado-parallax-fundo');
      return Number.parseFloat(getComputedStyle(el).getPropertyValue('--vazado-parallax-x')) !== 0;
    });
    await page.evaluate(() =>
      document
        .querySelector('#presentation-dialog .present-flow-live .vazado-cena')
        .dispatchEvent(new PointerEvent('pointerleave', { bubbles: true, pointerType: 'mouse' })),
    );
    await page.waitForFunction(
      () =>
        Math.abs(
          Number.parseFloat(
            getComputedStyle(
              document.querySelector('#presentation-dialog .present-flow-live .vazado-parallax-fundo'),
            ).getPropertyValue('--vazado-parallax-x'),
          ),
        ) < 0.05,
    );
    const primeiroPassoParallax = await page.evaluate(
      ({ x, y }) =>
        new Promise((resolve) => {
          const cena = document.querySelector('#presentation-dialog .present-flow-live .vazado-cena');
          const fundo = document.querySelector('#presentation-dialog .present-flow-live .vazado-parallax-fundo');
          cena.dispatchEvent(
            new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y }),
          );
          requestAnimationFrame(() =>
            resolve(Number.parseFloat(getComputedStyle(fundo).getPropertyValue('--vazado-parallax-x'))),
          );
        }),
      { x: caixaParallax.x + caixaParallax.width * 0.8, y: caixaParallax.y + caixaParallax.height * 0.7 },
    );
    assert.ok(
      Math.abs(primeiroPassoParallax) > 0 && Math.abs(primeiroPassoParallax) < caixaParallax.width * 0.018 * 0.5,
      'o parallax amortece o primeiro deslocamento do ponteiro',
    );
    await page.waitForFunction(() => {
      const animations = document.querySelector('#presentation-dialog .present-flow-live .vazado-cena').getAnimations();
      return animations.length > 0 && animations.every((animation) => animation.playState !== 'running');
    });
    const custoFiltros = await page.evaluate(async (filtroEstatica) => {
      const img = document.querySelector('#presentation-dialog .present-flow-live .vazado-imagem');
      const canvas = document.querySelector('#presentation-dialog .present-flow-live .vazado-imagem-movimento');
      const scene = img.closest('.vazado-cena');
      const animacaoOriginal = canvas.style.animation;
      const animacaoCenaOriginal = scene.style.animation;
      const medir = async () => {
        const intervals = [];
        let anterior = performance.now();
        const fim = anterior + 800;
        await new Promise((resolve) => {
          const quadro = (agora) => {
            intervals.push(agora - anterior);
            anterior = agora;
            if (agora < fim) requestAnimationFrame(quadro);
            else resolve();
          };
          requestAnimationFrame(quadro);
        });
        const ordenados = intervals.slice(1).sort((a, b) => a - b);
        return {
          frames: ordenados.length,
          mediaMs: ordenados.reduce((soma, n) => soma + n, 0) / ordenados.length,
          p95Ms: ordenados[Math.floor(ordenados.length * 0.95)] ?? 0,
        };
      };
      const emMovimento = await medir();
      canvas.style.animation = 'none';
      scene.style.animation = 'none';
      const semAnimacao = await medir();
      canvas.style.animation = animacaoOriginal;
      scene.style.animation = animacaoCenaOriginal;
      return {
        larguraCamada: img.closest('.vazado-parallax-fundo').clientWidth,
        larguraSlide: img.closest('.deck-slide').clientWidth,
        viewport: [innerWidth, innerHeight],
        imagem: [img.naturalWidth, img.naturalHeight],
        proxy: [canvas.width, canvas.height],
        filtroEstatica,
        filterOriginal: getComputedStyle(img).filter,
        filterMovimento: canvas.dataset.filtroAplicado,
        preprocessamentoMs: Number(canvas.dataset.preprocessamentoMs),
        emMovimento,
        semAnimacao,
      };
    }, filtroEstatica);
    const blurPreprocessado = custoFiltros.filterMovimento.match(/blur\(([\d.]+)px\)/);
    assert.ok(blurPreprocessado, `desfoque pré-processado ausente: ${custoFiltros.filterMovimento}`);
    const desfoqueCqw =
      ((Number(blurPreprocessado[1]) * custoFiltros.larguraCamada) /
        custoFiltros.proxy[0] /
        custoFiltros.larguraSlide) *
      100;
    assert.ok(
      Math.abs(desfoqueCqw - dados.efeitos.desfoque) < 0.02,
      `o movimento deve preservar o desfoque configurado: ${desfoqueCqw} cqw`,
    );
    assert.ok(
      custoFiltros.preprocessamentoMs < 50,
      `o pré-processamento bloqueou a apresentação: ${custoFiltros.preprocessamentoMs}ms`,
    );
    assert.equal(
      await imagemMovimento.evaluate((el) => getComputedStyle(el).filter),
      'none',
      'o filtro não é recalculado a cada quadro',
    );
    await mkdir(evidence, { recursive: true });
    await writeFile(
      join(evidence, 'fase06-filtros-4k.json'),
      JSON.stringify({ navegador: 'Chrome headless', amostraMs: 800, ...custoFiltros }, null, 2) + '\n',
    );
    await live.screenshot({ path: join(evidence, 'fase06-apresentacao.png') });
    await page.emulateMedia({ media: 'print' });
    await page.waitForFunction(() => matchMedia('print').matches);
    assert.equal(await imagemMovimento.evaluate((el) => getComputedStyle(el).animationName), 'none');
    assert.equal(await live.locator('.vazado-parallax-fundo').evaluate((el) => getComputedStyle(el).transform), 'none');
    await page.emulateMedia({ media: 'screen' });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
    await page.waitForFunction(
      () =>
        !document
          .querySelector('#presentation-dialog .present-flow-live .vazado')
          ?.classList.contains('animar-entrada'),
    );
    assert.equal(await imagemAoVivo.evaluate((el) => getComputedStyle(el).animationName), 'none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForFunction(() =>
      document.querySelector('#presentation-dialog .present-flow-live .vazado')?.classList.contains('aba-oculta'),
    );
    assert.equal(await live.locator('.vazado').evaluate((el) => el.classList.contains('parallax-ativo')), false);
    await page.evaluate(() => {
      delete document.hidden;
      delete document.visibilityState;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForFunction(
      () =>
        !document.querySelector('#presentation-dialog .present-flow-live .vazado')?.classList.contains('aba-oculta'),
    );
    const inicioNavegacao = Date.now();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() =>
      document.querySelector('#presentation-dialog .present-flow-live [data-block="conteudo"]'),
    );
    assert.ok(Date.now() - inicioNavegacao < 2500, 'a navegação por teclado não espera a animação do fundo');
    await page.waitForFunction(() => document.querySelector('#presentation-dialog [data-presentation-static] .vazado'));
    assert.equal(
      await dialog
        .locator('[data-presentation-static] .vazado-imagem')
        .evaluate((el) => getComputedStyle(el).animationName),
      'none',
    );
    await page.waitForFunction(
      () => !document.querySelector('#presentation-dialog [data-presentation-static] .vazado'),
    );
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() =>
      document.querySelector('#presentation-dialog .present-flow-live [data-block="abertura"] .vazado.animar-entrada'),
    );
    const entradaAoRetornar = await live
      .locator('.vazado-cena')
      .evaluate((el) => el.getAnimations().some((animation) => animation.playState === 'running'));
    assert.equal(entradaAoRetornar, true, 'voltar ao slide repete a animação de entrada');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => !document.fullscreenElement);
    assert.equal(
      await page
        .locator('#main-preview [data-block="abertura"] .vazado')
        .evaluate((el) => el.classList.contains('animar-entrada')),
      false,
      'sair da apresentação deixa o editor estático',
    );
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const bloco = editor.slide.blocks.find((item) => item.id === 'abertura');
      if (!bloco) throw new Error('Bloco de abertura ausente');
      bloco.data.fundo.imagem = 'imagens/clara.svg';
      bloco.data.fundo.alt = 'Imagem clara para evidência';
      bloco.data.movimento = { kenBurns: false, parallax: false, entrada: false };
    });
    await page.waitForFunction(() => {
      const img = document.querySelector('#main-preview [data-block="abertura"] .vazado-imagem');
      return img?.complete && img.naturalWidth === 1600;
    });
    await page.locator('#present-trigger').click();
    const dialogClaro = page.locator('#presentation-dialog');
    await dialogClaro.waitFor({ state: 'visible' });
    const liveClaro = dialogClaro.locator('.present-flow-live .deck-slide').first();
    await liveClaro.waitFor();
    await page.waitForFunction(() => {
      const img = document.querySelector('#presentation-dialog .present-flow-live .vazado-imagem');
      return img?.complete && img.naturalWidth === 1600;
    });
    await liveClaro.screenshot({ path: join(evidence, 'fase07-imagem-clara.png') });
    await page.keyboard.press('Escape');
    await dialogClaro.waitFor({ state: 'hidden' });
    const touchContext = await browser.newContext({
      viewport: { width: 1440, height: 960 },
      hasTouch: true,
      reducedMotion: 'no-preference',
    });
    const touchPage = await touchContext.newPage();
    await touchPage.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
      waitUntil: 'networkidle',
    });
    await touchPage.locator('#present-trigger').click();
    await touchPage.locator('#presentation-dialog .present-flow-live .vazado').waitFor();
    assert.equal(
      await touchPage.evaluate(() => matchMedia('(pointer: coarse)').matches),
      true,
      'o contexto emula ponteiro de toque',
    );
    assert.equal(
      await touchPage
        .locator('#presentation-dialog .present-flow-live .vazado')
        .evaluate((el) => el.classList.contains('parallax-ativo')),
      false,
      'toque não ativa parallax',
    );
    await touchPage.keyboard.press('Escape');
    await touchContext.close();
    await page.setViewportSize({ width: 780, height: 820 });
    await aguardarAssentar(page, { alvo: '#main-preview .deck-slide' });
    await conferir(palco);
    await bloco.focus();
    await page.keyboard.press('Enter');
    await page.locator('.block-tools-toolbar').waitFor();
    const cabe = await page.locator('.block-tools-toolbar').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
    });
    assert.equal(cabe, true);
    await page.screenshot({ path: join(evidence, 'fase03-janela-estreita.png') });
    await writeFile(join(evidence, 'fase03-geometria.json'), JSON.stringify(medidas, null, 2) + '\n');
    assert.deepEqual(erros, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
