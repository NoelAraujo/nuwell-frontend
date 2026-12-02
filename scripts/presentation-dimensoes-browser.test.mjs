// MEMÓRIA: não remover este import. Execute via npm test -- scripts/presentation-dimensoes-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarAssentar } from './aguardar.mjs';
test('ajuste à tela sem sair do editor e apresentação em tela cheia', { timeout: 45000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-player-dimensoes-')),
    anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos/demo'), { recursive: true });
    await writeFile(
      join(root, 'projetos/demo/deck.ndjson'),
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Dimensões', sw: 2560, sh: 1440 },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'TESTE' },
          g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['tela']] },
        },
        { i: 'tela', T: 'vazado', d: { texto: 'Tela inteira', fundo: { cor: '#285e71' } } },
      ]
        .map((x) => JSON.stringify(x))
        .join('\n') + '\n',
    );
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--window-size=2560,1600'] });
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      screen: { width: 1280, height: 712 },
    });
    page.setDefaultTimeout(10000);
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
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
        await mkdir('docs/evidencias/apresentacao', { recursive: true });
        await config.screenshot({ path: 'docs/evidencias/apresentacao/usar-minha-tela.png' });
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
    const mobile = await browser.newPage({
      viewport: { width: 390, height: 844 },
      screen: { width: 2560, height: 1600 },
    });
    mobile.setDefaultTimeout(10000);
    await mobile.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
      waitUntil: 'networkidle',
    });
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
    await mobile
      .locator('dialog[data-janela="global-settings"]')
      .screenshot({ path: 'docs/evidencias/apresentacao/usar-minha-tela-mobile.png' });
    await mobile.close();
    await mkdir('docs/evidencias/apresentacao', { recursive: true });
    await writeFile('docs/evidencias/apresentacao/dimensoes-player.json', JSON.stringify(relatorio, null, 2) + '\n');
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
