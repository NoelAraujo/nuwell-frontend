// Grupo de tamanhos na apresentação: proporção, dimensões do slide e escala de imagem.
// TEST_CONCURRENCY=1 npm test -- scripts/grupos/apresentacao-dimensoes.test.mjs
import { readFile } from 'node:fs/promises';
import { criarGrupoIsolado, cenariosDe } from './diagramas-base.mjs';
import { assert, aguardarCondicao } from './grupo.mjs';
import { aguardarAssentar } from '../lib/aguardar.mjs';

const TOLERANCIA = 0.01;
const JANELAS = [
  [1440, 1000],
  [1920, 800],
  [900, 1200],
];

const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Proporção da apresentação', sw: 1920, sh: 1080 },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'PROPORÇÃO' },
    g: {
      base: 'split',
      colunas: [1.2, 0.8],
      linhas: [0.18, 1],
      areas: [
        ['titulo', 'titulo'],
        ['texto', 'figura'],
      ],
    },
  },
  { i: 'titulo', T: 'titulo', d: { titulo: 'Proporção da apresentação', semSubtitulo: true } },
  {
    i: 'texto',
    T: 'texto',
    d: {
      texto:
        'A figura ocupa a coluna da direita. Com a proporção do slide, ela mantém as mesmas frações do palco em qualquer janela; com preencher a tela, acompanha a janela.',
    },
  },
  {
    i: 'figura',
    T: 'figura',
    d: {
      tipo: 'imagem',
      imagem: 'imagens/jupiter.jpg',
      alt: 'Júpiter',
      legenda: 'A Grande Mancha Vermelha é uma tempestade maior que a Terra.',
      estiloLegenda: 'academica',
    },
  },
];

const medir = (page, seletor) =>
  page.evaluate((seletor) => {
    const slide = document.querySelector(seletor);
    if (!slide) return null;
    const sr = slide.getBoundingClientRect();
    const blocos = [...slide.querySelectorAll('[data-block]')].map((bloco) => {
      const r = bloco.getBoundingClientRect();
      return {
        id: bloco.getAttribute('data-block'),
        fx: (r.left - sr.left) / sr.width,
        fy: (r.top - sr.top) / sr.height,
        fw: r.width / sr.width,
        fh: r.height / sr.height,
        dentro:
          r.left >= sr.left - 1.5 && r.top >= sr.top - 1.5 && r.right <= sr.right + 1.5 && r.bottom <= sr.bottom + 1.5,
      };
    });
    return {
      rect: { w: sr.width, h: sr.height, x: sr.x, y: sr.y },
      proporcao: sr.width / sr.height,
      blocos,
      viewport: { w: innerWidth, h: innerHeight },
    };
  }, seletor);

const vazado = [
  { f: 'nuwell/deck/1', v: 3, t: 'Dimensões', sw: 2560, sh: 1440 },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'TESTE' },
    g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['tela']] },
  },
  { i: 'tela', T: 'vazado', d: { texto: 'Tela inteira', fundo: { cor: '#285e71' } } },
];
const records = [
  { f: 'nuwell/deck/1', v: 3, t: 'Imagem', sw: 1440, sh: 1000 },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'TESTE', rodape: '' },
    g: {
      base: 'split',
      colunas: [1.1, 0.9],
      linhas: [0.2, 1],
      areas: [
        ['e-titulo', 'e-titulo'],
        ['e-texto', 'foto'],
      ],
    },
  },
  { i: 'e-titulo', T: 'titulo', d: { semSubtitulo: true, titulo: 'Imagem no palco e na apresentação' } },
  {
    i: 'e-texto',
    T: 'texto',
    d: { texto: 'Texto ao lado da imagem para medir o encaixe no mesmo arranjo.' },
  },
  {
    i: 'foto',
    T: 'figura',
    d: {
      tipo: 'imagem',
      imagem: '/api/projetos/demo/imagens/sol.jpg',
      alt: 'Sol',
      legenda: '',
      estiloLegenda: 'nenhuma',
    },
  },
];

const svg = (w, h) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="#2f6fed"/>
  <circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 3}" fill="#f5b301"/>
</svg>
`;

const medirImagem = (page, raiz) =>
  page.evaluate((raiz) => {
    const slide = document.querySelector(`${raiz} .deck-slide`) ?? document.querySelector(raiz);
    const figura = slide?.querySelector('.d-photo');
    const quadro = figura?.querySelector('.figure-media');
    const img = quadro?.querySelector('img');
    if (!slide || !figura || !quadro || !img) return null;
    const r = (el) => {
      const b = el.getBoundingClientRect();
      return { w: Math.round(b.width * 100) / 100, h: Math.round(b.height * 100) / 100 };
    };
    return {
      slide: r(slide),
      figura: r(figura),
      quadro: r(quadro),
      img: r(img),
      natural: { w: img.naturalWidth, h: img.naturalHeight },
      pronto: img.complete && img.naturalWidth > 0,
      base: { w: img.dataset.mediaBaseWidth, h: img.dataset.mediaBaseHeight },
      estilo: { width: img.style.width, height: img.style.height },
      estiloQuadro: quadro.getAttribute('style'),
    };
  }, raiz);

const grupo = criarGrupoIsolado('apresentacao-dimensoes', {
  ...cenariosDe(registros, ['proporcao']),
  ...cenariosDe(vazado, ['dimensoes']),
  ...cenariosDe(records, ['escala']),
});

const jupiter = await readFile('examples/tour-nuwell/imagens/jupiter.jpg');
const sol = await readFile('examples/tour-nuwell/imagens/sol.jpg');

grupo.caso(
  'proporção da apresentação: "slide" mantém a paridade com o palco; "tela" preenche a janela',
  async ({ montar, erros }) => {
    const { page } = await montar(['proporcao'], {
      titulo: 'Proporção da apresentação',
      cabecalho: { sw: 1920, sh: 1080 },
      imagens: { 'jupiter.jpg': jupiter },
      viewport: { width: 1440, height: 1000 },
      tempo: 15_000,
    });
    await page.locator('.mesa-thumb-button').first().waitFor({ state: 'attached' });

    const preparar = () =>
      page.evaluate(async () => {
        const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
        const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
        presentationMotion.setTransition('none');
        presentationMotion.updateAnimation('mode', 'static');
        contentScale.alturaAcompanha = false;
        contentScale.set(1);
      });
    await preparar();

    // --- Controle em Configurações: nome acessível, opções e teclado -------
    await page.locator('#settings-trigger').click();
    const config = page.locator('dialog[data-janela="global-settings"]');
    await config.waitFor();
    await page.locator('[data-global-section="projection"]').click();
    const select = page.locator('#presentation-proportion');
    await select.waitFor();
    assert.equal(
      await page.getByRole('combobox', { name: 'Proporção da apresentação' }).count(),
      1,
      'o seletor precisa de nome acessível',
    );
    assert.deepEqual(
      await select.locator('option').allTextContents(),
      ['Preencher a tela', 'Manter a proporção do slide'],
      'rótulos em pt-BR',
    );
    assert.equal(await select.inputValue(), 'tela', 'o padrão é preencher a tela');
    await select.focus();
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'presentation-proportion');
    // Dropdown próprio: a seta abre a lista, a seguinte anda nela e Enter escolhe.
    for (const tecla of ['ArrowDown', 'ArrowDown', 'Enter']) await page.keyboard.press(tecla);
    await aguardarCondicao(
      page,
      async () =>
        (await import('/src/lib/state/presentationProportion.svelte.ts')).presentationProportion.mode === 'slide',
      undefined,
      { mensagem: 'a seta para baixo não alterou a preferência' },
    );
    assert.equal(await select.inputValue(), 'slide', 'o seletor acompanhou a preferência');
    await page.keyboard.press('Escape');
    await config.waitFor({ state: 'hidden' });

    // Persistência: F5 lê o valor gravado pelo adaptador.
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('.mesa-thumb-button').first().waitFor({ state: 'attached' });
    assert.equal(
      await page.evaluate(
        async () => (await import('/src/lib/state/presentationProportion.svelte.ts')).presentationProportion.mode,
      ),
      'slide',
      'a preferência não sobreviveu ao F5',
    );
    await preparar();

    // --- Abre a apresentação e alterna os modos com ela aberta -------------
    await page.locator('.mesa-thumb-button').first().dispatchEvent('click');
    await page.locator('#present-trigger').click();
    await page.locator('#presentation-dialog[open]').waitFor();
    await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
    await page.locator('#presentation-dialog .present-rendered-slide').waitFor();
    await aguardarAssentar(page, { alvo: '#presentation-dialog .present-transition-viewport' });

    const definirModo = (modo) =>
      page.evaluate(async (modo) => {
        const { presentationProportion } = await import('/src/lib/state/presentationProportion.svelte.ts');
        presentationProportion.setMode(modo);
      }, modo);

    const aguardarModoSlide = (largura, altura) =>
      aguardarCondicao(
        page,
        () => {
          const frame = document.querySelector('#presentation-dialog .present-transition-viewport');
          const palco = document.querySelector('#main-preview .deck-slide');
          if (!frame || !palco) return false;
          const f = frame.getBoundingClientRect();
          const p = palco.getBoundingClientRect();
          return (
            f.width > 2 &&
            f.height > 2 &&
            p.width > 2 &&
            p.height > 2 &&
            Math.abs(f.width / f.height - p.width / p.height) < 0.005 &&
            f.width <= innerWidth + 1.5 &&
            f.height <= innerHeight + 1.5
          );
        },
        undefined,
        { mensagem: `slide ${largura}x${altura}: o quadro não assumiu a proporção do palco` },
      );

    const aguardarModoTela = (largura, altura) =>
      aguardarCondicao(
        page,
        () => {
          const frame = document.querySelector('#presentation-dialog .present-transition-viewport');
          if (!frame) return false;
          const f = frame.getBoundingClientRect();
          return (
            f.width > 2 &&
            f.height > 2 &&
            Math.abs(f.width / f.height - innerWidth / innerHeight) < 0.005 &&
            Math.abs(f.width - innerWidth) <= 1.5 &&
            Math.abs(f.height - innerHeight) <= 1.5
          );
        },
        undefined,
        { mensagem: `slide ${largura}x${altura}: o quadro não voltou a preencher a tela` },
      );

    const divergenciasParidade = (palco, tela, janela) => {
      const divergencias = [];
      if (!tela) return [`${janela}: não renderizou na apresentação`];
      if (Math.abs(palco.proporcao - tela.proporcao) > TOLERANCIA)
        divergencias.push(
          `${janela}: proporção diverge (palco ${palco.proporcao.toFixed(4)}, apresentação ${tela.proporcao.toFixed(4)})`,
        );
      for (const bloco of tela.blocos) {
        const origem = palco.blocos.find((candidato) => candidato.id === bloco.id);
        if (!origem) {
          divergencias.push(`${janela}: bloco ${bloco.id} ausente no palco`);
          continue;
        }
        for (const campo of ['fx', 'fy', 'fw', 'fh'])
          if (Math.abs(origem[campo] - bloco[campo]) > TOLERANCIA)
            divergencias.push(
              `${janela}: bloco ${bloco.id} ${campo} diverge (palco ${origem[campo].toFixed(4)}, apresentação ${bloco[campo].toFixed(4)})`,
            );
        if (!bloco.dentro) divergencias.push(`${janela}: bloco ${bloco.id} sai do slide`);
      }
      const centroX = tela.rect.x + tela.rect.w / 2;
      const centroY = tela.rect.y + tela.rect.h / 2;
      if (Math.abs(centroX - tela.viewport.w / 2) > 1.5)
        divergencias.push(
          `${janela}: slide fora do centro horizontal (${centroX.toFixed(1)} ≠ ${tela.viewport.w / 2})`,
        );
      if (Math.abs(centroY - tela.viewport.h / 2) > 1.5)
        divergencias.push(`${janela}: slide fora do centro vertical (${centroY.toFixed(1)} ≠ ${tela.viewport.h / 2})`);
      return divergencias;
    };

    for (const [largura, altura] of JANELAS) {
      const janela = `${largura}x${altura}`;
      await page.setViewportSize({ width: largura, height: altura });
      await aguardarAssentar(page, { alvo: '#main-preview .deck-slide' });

      // (a) Preencher a tela: comportamento atual — o quadro acompanha a janela.
      await definirModo('tela');
      await aguardarModoTela(largura, altura);
      await aguardarAssentar(page, { alvo: '#presentation-dialog .present-transition-viewport' });
      const telaTela = await medir(page, '#presentation-dialog .present-rendered-slide');
      assert.ok(telaTela, `${janela}: slide não renderizou em preencher a tela`);
      assert.ok(
        Math.abs(telaTela.proporcao - telaTela.viewport.w / telaTela.viewport.h) <= TOLERANCIA,
        `${janela}: preencher a tela deveria usar a proporção da janela (${JSON.stringify(telaTela.rect)})`,
      );
      assert.ok(
        Math.abs(telaTela.rect.w - telaTela.viewport.w) <= 1.5 &&
          Math.abs(telaTela.rect.h - telaTela.viewport.h) <= 1.5,
        `${janela}: preencher a tela deveria ocupar a janela inteira (${JSON.stringify(telaTela.rect)})`,
      );

      // (b) Manter a proporção do slide, ainda com a apresentação aberta.
      await definirModo('slide');
      await aguardarModoSlide(largura, altura);
      await aguardarAssentar(page, { alvo: '#presentation-dialog .present-transition-viewport' });
      const palco = await medir(page, '#main-preview .deck-slide');
      const telaSlide = await medir(page, '#presentation-dialog .present-rendered-slide');
      assert.deepEqual(
        divergenciasParidade(palco, telaSlide, janela),
        [],
        `paridade palco x apresentação em ${janela}`,
      );
      assert.ok(
        telaSlide.rect.w <= telaSlide.viewport.w + 1.5 && telaSlide.rect.h <= telaSlide.viewport.h + 1.5,
        `${janela}: slide maior que a janela em manter a proporção (${JSON.stringify(telaSlide.rect)})`,
      );
      const rolagem = await page.evaluate(() => {
        const dialog = document.querySelector('#presentation-dialog');
        return {
          documento: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
          janela: [innerWidth, innerHeight],
          dialogo: [dialog.scrollWidth, dialog.scrollHeight, dialog.clientWidth, dialog.clientHeight],
        };
      });
      assert.ok(
        rolagem.documento[0] <= rolagem.janela[0] + 1 && rolagem.documento[1] <= rolagem.janela[1] + 1,
        `${janela}: a página rolou (${JSON.stringify(rolagem)})`,
      );
      assert.ok(
        rolagem.dialogo[0] <= rolagem.dialogo[2] + 1 && rolagem.dialogo[1] <= rolagem.dialogo[3] + 1,
        `${janela}: o diálogo criou rolagem (${JSON.stringify(rolagem)})`,
      );

      // (c) Voltar para "tela" continua funcionando com a apresentação aberta.
      await definirModo('tela');
      await aguardarModoTela(largura, altura);
    }

    // Deixa "slide" gravado para a próxima abertura.
    await definirModo('slide');
    await aguardarModoSlide(900, 1200);
    await page.keyboard.press('Escape');
    await page.locator('#presentation-dialog').waitFor({ state: 'hidden' });
    await page.waitForFunction(() => !document.fullscreenElement);

    assert.deepEqual(erros, [], 'erros de página durante a apresentação');
  },
);

grupo.caso('ajuste à tela sem sair do editor e apresentação em tela cheia', async ({ montar, erros }) => {
  const { page } = await montar(['dimensoes'], {
    titulo: 'Dimensões',
    cabecalho: { sw: 2560, sh: 1440 },
    viewport: { width: 1280, height: 800 },
    tela: { width: 1280, height: 712 },
  });
  await page.locator('#main-preview .vazado').waitFor();
  await page.evaluate(() => {
    window.fullscreenEntries = 0;
    document.addEventListener('fullscreenchange', () => {
      if (document.fullscreenElement) window.fullscreenEntries++;
    });
  });
  const blocoNoPalco = page.locator('#main-preview [data-block="tela"]');
  await blocoNoPalco.dispatchEvent('click');
  assert.equal(await blocoNoPalco.evaluate((el) => el.classList.contains('is-selected')), true);
  await page.mouse.click(1, 1);
  assert.equal(await blocoNoPalco.evaluate((el) => el.classList.contains('is-selected')), false);
  const selecao = await page.evaluate(
    async () => (await import('/src/lib/state/editor.svelte.ts')).editor.selectedBlock,
  );
  assert.equal(selecao.blockId, 'tela');
  // O destaque do bloco agora vive nas configurações do slide: desligar e ligar
  // de novo reexibe o contorno dispensado pelo clique fora.
  await page.locator('#slide-settings-trigger').click();
  const configDoSlide = page.locator('dialog[data-janela="slide-settings"]');
  await configDoSlide.waitFor();
  await page.locator('#slide-highlight-trigger').click();
  await page.locator('#slide-highlight-trigger').click();
  await page.keyboard.press('Escape');
  await configDoSlide.waitFor({ state: 'hidden' });
  assert.equal(await blocoNoPalco.evaluate((el) => el.classList.contains('is-selected')), true);
  const relatorio = [];
  for (const [preset, tamanho] of [
    ['2.5k', [2560, 1440]],
    ['4k', [3840, 2160]],
    ['auto', [1280, 712]],
  ]) {
    await page.locator('#settings-trigger').click();
    const config = page.locator('dialog[data-janela="global-settings"]');
    await config.waitFor();
    await page.locator('[data-global-section="dimensions"]').click();
    if (preset === 'auto') {
      const entradas = await page.evaluate(() => window.fullscreenEntries);
      await page.locator('#global-use-screen').click();
      await page.waitForFunction(() => document.querySelector('#global-slide-height')?.value === '712');
      assert.equal(
        await page.evaluate(() => window.fullscreenEntries),
        entradas,
        'medir a tela não deve ativar tela cheia',
      );
    } else await page.locator('#global-slide-format').selectOption(preset);
    await page.waitForFunction(
      (t) =>
        document.querySelector('#global-slide-width')?.value === String(t[0]) &&
        document.querySelector('#global-slide-height')?.value === String(t[1]),
      tamanho,
    );
    assert.deepEqual(
      await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return [editor.slideWidthPx, editor.slideHeightPx];
      }),
      tamanho,
    );
    if (preset === 'auto') {
      assert.equal(
        await page.locator('#global-slide-format').inputValue(),
        'custom',
        'detecção independente da lista de presets',
      );
    }
    await page.locator('[data-global-section="dimensions"]').focus();
    await page.keyboard.press('Escape');
    await config.waitFor({ state: 'hidden' });
    await page.locator('#present-trigger').click();
    await page.locator('#presentation-dialog[open]').waitFor();
    await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
    await aguardarAssentar(page, { alvo: '#presentation-dialog .present-transition-viewport' });
    if (preset === '2.5k') {
      const slider = page.locator('#presentation-dialog .content-scale-slider');
      const antes = Number(await slider.inputValue());
      await page.keyboard.press('Control+=');
      assert.equal(Number(await slider.inputValue()), antes + 10);
      await page.keyboard.press('Control+-');
      assert.equal(Number(await slider.inputValue()), antes);
    }

    const m = await page.evaluate(() => {
      const rect = (s) => {
        const el = document.querySelector(s),
          r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      };
      return {
        fullscreen: Boolean(document.fullscreenElement),
        viewport: [innerWidth, innerHeight],
        dialog: rect('#presentation-dialog'),
        frame: rect('.present-transition-viewport'),
        slide: rect('#presentation-dialog .present-rendered-slide'),
        conteudo: rect('#presentation-dialog .vazado'),
      };
    });
    relatorio.push({ tamanho, ...m });
    const esperadoH = m.viewport[1];
    for (const nome of ['frame', 'slide', 'conteudo']) {
      const r = m[nome];
      assert.ok(
        Math.abs(r.x) < 1 && Math.abs(r.y) < 1 && Math.abs(r.w - m.viewport[0]) < 1 && Math.abs(r.h - esperadoH) < 1,
        JSON.stringify({ nome, ...m }),
      );
    }
    await page.keyboard.press('Escape');
    await page.locator('#presentation-dialog').waitFor({ state: 'hidden' });
    await page.waitForFunction(() => !document.fullscreenElement);
  }
  await page.evaluate(() => {
    document.documentElement.requestFullscreen = () => Promise.reject(new TypeError('Tela cheia indisponível'));
  });
  await page.locator('#present-trigger').click();
  const player = page.locator('#presentation-dialog');
  await player.waitFor({ state: 'visible' });
  // Um evento tardio de outra sessão de tela cheia não deve fechar o player: a pausa
  // existe para provar a AUSÊNCIA de efeito antes de disparar o evento.
  const ESPERA_EVENTO_TARDIO_MS = 300;
  await page.waitForTimeout(ESPERA_EVENTO_TARDIO_MS);
  await page.evaluate(() => document.dispatchEvent(new Event('fullscreenchange')));
  assert.equal(await player.isVisible(), true);
  await page.keyboard.press('Escape');
  await player.waitFor({ state: 'hidden' });
  await page.evaluate(async () => {
    delete document.documentElement.requestFullscreen;
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
    presentationMotion.updateAnimation('mode', 'reveal');
    presentationMotion.updateAnimation('appearStyle', 'fade');
    presentationMotion.updateAnimation('granularity', {
      ...presentationMotion.animation.granularity,
      block: 'parts',
    });
    editor.slide.blocks = [
      { id: 'normal', type: 'caixa', data: { titulo: 'Caixa', texto: 'Corpo da caixa', estilo: 'normal' } },
      { id: 'alerta', type: 'caixa', data: { titulo: 'Alerta', texto: 'Corpo do alerta', estilo: 'alerta' } },
    ];
    editor.slide.grid = {
      base: 'coluna',
      colunas: [1],
      linhas: [1, 1],
      areas: [['normal'], ['alerta']],
      rolagem: true,
    };
  });
  await page.locator('#present-trigger').click();
  await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
  const caixa = player.locator('[data-block="normal"]');
  const alerta = player.locator('[data-block="alerta"]');
  await caixa.locator('h2 [data-fragment-state="current"]').waitFor();
  assert.equal(await alerta.evaluate((el) => getComputedStyle(el).opacity), '0');
  const opacidadeCorpo = (bloco) => bloco.locator('.caixa-corpo').evaluate((el) => getComputedStyle(el).opacity);
  assert.equal(await opacidadeCorpo(caixa), '0', 'moldura da caixa aguarda seu conteúdo');
  await page.keyboard.press('ArrowRight');
  await caixa.locator('.caixa-corpo [data-fragment-state="current"]').waitFor();
  await page.keyboard.press('ArrowRight');
  await alerta.locator('h2 [data-fragment-state="current"]').waitFor();
  assert.equal(await opacidadeCorpo(alerta), '0', 'moldura do alerta aguarda seu conteúdo');
  await page.keyboard.press('ArrowRight');
  await alerta.locator('.caixa-corpo [data-fragment-state="current"]').waitFor();
  assert.equal(await opacidadeCorpo(alerta), '1');
  await page.evaluate(async () => {
    const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
    presentationMotion.updateAnimation('appearStyle', 'blur-dim');
  });
  await page.keyboard.press('ArrowLeft');
  await alerta.locator('h2 [data-fragment-state="current"]').waitFor();
  assert.equal(await alerta.locator('h2').evaluate((el) => getComputedStyle(el).opacity), '1');
  await page.keyboard.press('ArrowLeft');
  await alerta.locator('h2 [data-fragment-state="future"]').waitFor();
  assert.equal(await alerta.locator('h2').evaluate((el) => getComputedStyle(el).opacity), '0');

  await page.keyboard.press('Escape');
  await player.waitFor({ state: 'hidden' });

  assert.deepEqual(erros, []);
});

grupo.caso('"usar minha tela" numa janela móvel cabe e tem foco visível', async ({ montar }) => {
  const { page } = await montar(['dimensoes'], {
    titulo: 'Dimensões',
    cabecalho: { sw: 2560, sh: 1440 },
    viewport: { width: 390, height: 844 },
    tela: { width: 2560, height: 1600 },
  });
  const mobile = page;
  await mobile.locator('#settings-trigger').click();
  await mobile.locator('.settings-category-toggle').click();
  await mobile.locator('[data-global-section="dimensions"]').click();
  const action = mobile.locator('#global-use-screen');
  await action.scrollIntoViewIfNeeded();
  await action.focus();
  const geometria = await action.evaluate((el) => {
    const r = el.getBoundingClientRect(),
      s = getComputedStyle(el);
    return {
      left: r.left,
      right: r.right,
      height: r.height,
      viewport: innerWidth,
      fundo: s.backgroundColor,
      borda: s.borderTopWidth,
      outline: s.outlineWidth,
      icone: el.querySelector('svg') !== null,
    };
  });
  assert.ok(geometria.left >= 0 && geometria.right <= geometria.viewport && geometria.height >= 40);
  assert.equal(geometria.icone, true);
  assert.equal(geometria.borda, '1px');
  assert.ok(parseFloat(geometria.outline) >= 2);
});

grupo.caso('a imagem ocupa a mesma fração do slide no palco e na apresentação', async ({ montar }) => {
  const { page: pagina } = await montar(['escala'], {
    titulo: 'Imagem',
    cabecalho: { sw: 1440, sh: 1000 },
    imagens: {
      'sol.jpg': sol,
      'larga.svg': svg(1280, 360),
      'alta.svg': svg(360, 1280),
      'pequena.svg': svg(160, 90),
    },
    viewport: { width: 1440, height: 1000 },
  });
  await pagina.locator('.main-preview .deck-slide .d-photo img').waitFor();
  await pagina.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });

  const aguardarImagem = async (raiz) => {
    await aguardarCondicao(
      pagina,
      (raiz) => {
        const img = document.querySelector(`${raiz} .d-photo img`);
        return Boolean(img && img.complete && img.naturalWidth && img.style.width);
      },
      raiz,
      { mensagem: `a imagem de ${raiz} não terminou de medir` },
    );
    // O ResizeObserver aplica o zoom no quadro seguinte.
    await pagina.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };

  const abrir = async () => {
    await pagina.locator('#present-trigger').click();
    await aguardarCondicao(
      pagina,
      () => Boolean(document.querySelector('#presentation-dialog[open] .present-rendered-slide .d-photo img')),
      undefined,
      { mensagem: 'a apresentação não abriu com a imagem' },
    );
    await aguardarImagem('.present-rendered-slide');
    await pagina.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  const fechar = async () => {
    await pagina.keyboard.press('Escape');
    await aguardarCondicao(pagina, () => !document.querySelector('#presentation-dialog[open]'), undefined, {
      mensagem: 'a apresentação não fechou',
    });
    await pagina.locator('.main-preview .deck-slide .d-photo img').waitFor();
  };
  const definirImagem = async (imagem) => {
    await pagina.evaluate(async (imagem) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const bloco = editor.slide.blocks.find((b) => b.type === 'figura');
      editor.updateBlockContent(editor.slide.id, bloco.id, { ...bloco.data, imagem });
    }, imagem);
    await aguardarCondicao(
      pagina,
      () => {
        const img = document.querySelector('.main-preview .d-photo img');
        return Boolean(img && img.complete && img.naturalWidth && img.style.width);
      },
      undefined,
      { mensagem: 'a imagem nova do palco não terminou de medir' },
    );
  };

  const casos = [
    { nome: 'quadrada', imagem: '/api/projetos/demo/imagens/sol.jpg', altura: true },
    { nome: 'larga', imagem: '/api/projetos/demo/imagens/larga.svg', altura: true },
    { nome: 'alta', imagem: '/api/projetos/demo/imagens/alta.svg', altura: true },
    { nome: 'pequena', imagem: '/api/projetos/demo/imagens/pequena.svg', altura: true },
    { nome: 'quadrada-fixa', imagem: '/api/projetos/demo/imagens/sol.jpg', altura: false },
    { nome: 'larga-fixa', imagem: '/api/projetos/demo/imagens/larga.svg', altura: false },
    { nome: 'alta-fixa', imagem: '/api/projetos/demo/imagens/alta.svg', altura: false },
    { nome: 'pequena-fixa', imagem: '/api/projetos/demo/imagens/pequena.svg', altura: false },
  ];

  for (const caso of casos) {
    await pagina.evaluate(async (altura) => {
      const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
      if (contentScale.alturaAcompanha !== altura) contentScale.toggleAltura();
    }, caso.altura);
    await definirImagem(caso.imagem);
    await aguardarImagem('.main-preview');
    const palco = await medirImagem(pagina, '.main-preview');
    await abrir();
    const apresentacao = await medirImagem(pagina, '.present-rendered-slide');
    const fracoes = {
      palco: palco.img.w / palco.slide.w,
      apresentacao: apresentacao.img.w / apresentacao.slide.w,
    };
    console.log(caso.nome, JSON.stringify({ palco, apresentacao, fracoes }));
    assert.ok(palco.pronto && apresentacao.pronto, `${caso.nome}: as duas imagens precisam ter carregado`);
    assert.ok(
      Math.abs(fracoes.palco - fracoes.apresentacao) <= 0.02,
      `${caso.nome}: a imagem ocupa ${(fracoes.palco * 100).toFixed(1)}% da largura do slide no palco, mas ${(
        fracoes.apresentacao * 100
      ).toFixed(1)}% na apresentação`,
    );
    await fechar();
  }
});
