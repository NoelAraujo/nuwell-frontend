// AVISO DE MEMÓRIA: rode via `npm test -- scripts/exportacao-html-browser.test.mjs` (limitador cgroup de 4 GiB).
import './exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { chromium } from 'playwright';
import { detectarRecursosHtml } from '../src/lib/exportacao/htmlRecursos.ts';
import { gerarHtmlApresentacao } from '../src/lib/exportacao/gerarHtmlApresentacao.ts';
import { DEFAULT_ANIMATION_SETTINGS } from '../src/lib/slides/presentationMotionConfig.ts';

const SCRIPTS = {
  nucleo: fs.readFileSync(new URL('../src/lib/exportacao/player/nucleo.js', import.meta.url), 'utf8'),
  flow: fs.readFileSync(new URL('../src/lib/exportacao/player/flow.js', import.meta.url), 'utf8'),
  morph: fs.readFileSync(new URL('../src/lib/exportacao/player/morph.js', import.meta.url), 'utf8'),
  etapas: fs.readFileSync(new URL('../src/lib/exportacao/player/etapas.js', import.meta.url), 'utf8'),
};

const PNG_1X1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

async function abrirNavegador() {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true });
  } catch {
    for (const executablePath of ['/usr/bin/chromium-browser', '/usr/bin/chromium', '/usr/bin/google-chrome']) {
      if (fs.existsSync(executablePath)) {
        return await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
      }
    }
    throw new Error('Nenhum navegador Chromium/Chrome encontrado.');
  }
}

test('HTML exportado funciona 100% offline: fragmentos, transição Flow, zoom, notas e sem controles de edição', async () => {
  const fragCss = fs.readFileSync(new URL('../src/styles/presentation-fragments.css', import.meta.url), 'utf8');
  const recursos = detectarRecursosHtml({
    slides: [
      {
        id: 1,
        number: '01',
        category: '',
        footer: '',
        credit: '',
        square: false,
        layout: 'stack',
        grid: { colunas: [1], linhas: [1], areas: [['b1']], rolagem: false },
        blocks: [{ id: 'b1', type: 'texto', data: { texto: 'Slide 1' } }],
        notes: 'Nota secreta do slide 1',
      },
      {
        id: 2,
        number: '02',
        category: '',
        footer: '',
        credit: '',
        square: false,
        layout: 'stack',
        grid: { colunas: [1], linhas: [1], areas: [['b1']], rolagem: false },
        blocks: [{ id: 'b1', type: 'texto', data: { texto: 'Slide 2' } }],
        notes: 'Nota do slide 2',
      },
    ],
    transicaoGlobal: 'editorial',
    animacaoGlobal: { ...DEFAULT_ANIMATION_SETTINGS, mode: 'reveal' },
  });

  const { html, bytes, modulosIncluidos } = gerarHtmlApresentacao({
    titulo: 'Demo Offline',
    idioma: 'pt-BR',
    tema: 'claro',
    accent: '#2563eb',
    width: 960,
    height: 540,
    initialZoom: 1,
    transition: 'editorial',
    transitionSpeed: 2,
    incluirNotas: true,
    slides: [
      {
        id: 1,
        notes: 'Nota secreta do slide 1',
        html: `<article class="deck-slide" data-presentation-mode="reveal" data-appear-style="fade">
          <div class="deck-content">
            <h1 data-fragment="" data-fragment-index="0" data-fragment-state="current">Título 1</h1>
            <p data-fragment="" data-fragment-index="1" data-fragment-state="future">Segundo ponto</p>
            <img src="${PNG_1X1}" alt="Foto" data-nw-base-w="200" data-nw-base-h="100" style="width:200px;height:100px">
          </div>
        </article>`,
      },
      {
        id: 2,
        notes: 'Nota do slide 2',
        html: `<article class="deck-slide" data-presentation-mode="reveal" data-appear-style="fade">
          <div class="deck-content"><h1>Slide 2</h1></div>
        </article>`,
      },
    ],
    cssConteudo: `.deck-slide{background:#fff;color:#111;padding:32px}\n${fragCss}`,
    recursos,
    scripts: SCRIPTS,
  });

  assert.ok(bytes < 150 * 1024, `HTML enxuto deve ficar abaixo de 150 KB (atual: ${bytes} bytes)`);
  assert.deepEqual(modulosIncluidos, ['player-flow', 'player-core']);

  const browser = await abrirNavegador();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    const erros = [];
    page.on('pageerror', (e) => erros.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error') erros.push(m.text());
    });

    // Bloqueia 100% da rede para provar execução offline real.
    await page.route('**/*', (route) => route.abort());
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(200);

    // 1) Sem controles de edição, mesa de slides nem estrutura.
    assert.equal(await page.locator('[contenteditable]').count(), 0);
    assert.equal(await page.locator('.filmstrip, .editor-header, .block-tools-toolbar').count(), 0);

    // 2) Fragmentos: passo 0 -> passo 1 via ArrowRight
    const frag1 = page.locator('[data-nw-slide="0"] [data-fragment-index="1"]');
    assert.equal(await frag1.getAttribute('data-fragment-state'), 'future');
    await page.keyboard.press('ArrowRight');
    assert.equal(await frag1.getAttribute('data-fragment-state'), 'current');
    assert.equal(await page.locator('#nw-goto').inputValue(), '1');

    // 3) Transição Flow para o slide 2
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(450);
    assert.equal(await page.locator('#nw-goto').inputValue(), '2');
    assert.equal(await page.locator('[data-nw-slide="1"]').evaluate((el) => el.classList.contains('is-active')), true);

    // 4) Bloco de notas (tecla N) exibe nota do slide atual (somente leitura)
    assert.equal(await page.locator('#nw-notes').isHidden(), true);
    await page.keyboard.press('n');
    assert.equal(await page.locator('#nw-notes').isVisible(), true);
    assert.equal((await page.locator('#nw-notes-body').textContent())?.trim(), 'Nota do slide 2');

    // Volta para slide 1 e verifica que as notas acompanham
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(450);
    assert.equal((await page.locator('#nw-notes-body').textContent())?.trim(), 'Nota secreta do slide 1');

    // 5) Zoom altera `--deck-content-scale` e redimensiona a imagem proporcionalmente
    await page.locator('#nw-zoom-input').fill('150');
    await page.locator('#nw-zoom-input').dispatchEvent('input');
    const zoomState = await page.evaluate(() => {
      const stage = document.getElementById('nw-stage');
      const img = document.querySelector('img[data-nw-base-w]');
      return {
        scale: stage?.style.getPropertyValue('--deck-content-scale'),
        imgW: img instanceof HTMLElement ? img.style.width : '',
      };
    });
    assert.equal(zoomState.scale, '1.5');
    assert.equal(zoomState.imgW, '300px');

    assert.deepEqual(erros, [], `Erros inesperados na página offline: ${erros.join('; ')}`);
  } finally {
    await browser.close();
  }
});

test('HTML gerado com zoom alto abre com a imagem do tamanho capturado (sem zoom em dobro)', async () => {
  const slide = {
    id: 1,
    number: '01',
    category: '',
    footer: '',
    credit: '',
    square: false,
    layout: 'stack',
    grid: { colunas: [1], linhas: [1], areas: [['b1']], rolagem: false },
    blocks: [{ id: 'b1', type: 'texto', data: { texto: 'Slide 1' } }],
    notes: '',
  };
  const recursos = detectarRecursosHtml({
    slides: [slide],
    transicaoGlobal: 'none',
    animacaoGlobal: { ...DEFAULT_ANIMATION_SETTINGS, mode: 'static' },
  });
  // O editor já entrega a imagem medida em 270%: o player não pode multiplicar de novo.
  const { html } = gerarHtmlApresentacao({
    titulo: 'Zoom alto',
    idioma: 'pt-BR',
    tema: 'claro',
    accent: '#356fd1',
    width: 960,
    height: 540,
    initialZoom: 2.7,
    transition: 'none',
    transitionSpeed: 1,
    incluirNotas: false,
    slides: [
      {
        id: 1,
        notes: '',
        html: `<article class="deck-slide"><div class="deck-content"><figure class="d-photo" style="width:600px;height:300px">
          <img src="${PNG_1X1}" alt="Foto" data-nw-base-w="540" data-nw-base-h="270" style="width:540px;height:270px">
        </figure></div></article>`,
      },
    ],
    cssConteudo: '.deck-slide{background:#fff;color:#111}',
    recursos,
    scripts: SCRIPTS,
  });

  const browser = await abrirNavegador();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    await page.route('**/*', (route) => route.abort());
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(200);
    const largura = () => page.locator('img[data-nw-base-w]').evaluate((img) => img.style.width);

    assert.equal(await page.locator('#nw-zoom-input').inputValue(), '270', 'o controle aceita zoom acima de 200%');
    assert.equal(await largura(), '540px');

    // Diminuir o zoom reduz a imagem na mesma proporção; voltar a 270% devolve o tamanho capturado.
    await page.locator('#nw-zoom-input').fill('135');
    await page.locator('#nw-zoom-input').dispatchEvent('input');
    assert.equal(await largura(), '270px');
    await page.locator('#nw-zoom-input').fill('270');
    await page.locator('#nw-zoom-input').dispatchEvent('input');
    assert.equal(await largura(), '540px');

    // A cor de destaque precisa ser uma cor CSS válida, não o nome da opção do editor.
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()), '#356fd1');
  } finally {
    await browser.close();
  }
});
