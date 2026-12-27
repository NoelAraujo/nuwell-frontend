// MEMÓRIA: manter o portão. Execute npm test -- scripts/dinamico-experiencia-browser.test.mjs.
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import { ESTILOS_CIENTIFICOS } from '../src/lib/blocos/dinamico/cientifico/estilos.ts';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test('dinâmico: LaTeX, navegação única, cores compartilhadas e movimento perceptível', { timeout: 60000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-dinamico-ux-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos/demo'), { recursive: true });
    const deck = [
      { f: 'nuwell/deck/1', v: 3, t: 'Fundo com fórmulas' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'Fundo' },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['fundo']] },
      },
      {
        i: 'fundo',
        T: 'dinamico',
        d: { titulo: 'Energia $E=mc^2$', subtitulo: 'Probabilidade $\\frac{1}{2}$', velocidade: 3 },
      },
    ];
    await writeFile(join(root, 'projetos/demo/deck.ndjson'), deck.map((r) => JSON.stringify(r)).join('\n') + '\n');
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'no-preference' });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    const editor = page.locator('.main-preview .fundo-dinamico').first();
    await editor.locator('h1 .latex-math [aria-hidden=true]').waitFor();
    await editor.locator('p .latex-math [aria-hidden=true]').waitFor();
    assert.equal(await editor.locator('[data-movendo]').count(), 0);
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(1, 'fundo');
    });
    const dialog = page.locator('dialog.block-studio-reference[open]');
    await dialog.waitFor();
    const abrir = async (tool) => {
      const back = dialog.locator('[data-options-back]');
      if (await back.count()) await back.click();
      const item = dialog.locator(`[data-module-tool="${tool}"], [data-options-open="${tool}"]`);
      if (!(await item.isVisible())) await dialog.locator('.studio-picker-trigger').click();
      await item.click();
    };
    await abrir('dynamicStyle');
    assert.equal(await dialog.getByRole('tab').count(), 0, 'sem navegação interna duplicada');
    assert.equal(await dialog.locator('.shared-color-control').count(), 5, 'mesmo seletor de cores dos demais blocos');
    assert.equal(
      await dialog.locator('#dinamico-style option').count(),
      3 + ESTILOS_CIENTIFICOS.length,
      'gradientes e todos os estilos temáticos',
    );
    await dialog.locator('#dinamico-style').selectOption('partitura');
    await dialog.locator('canvas[data-cena="partitura"][data-pronto]').waitFor();
    await abrir('dynamicMotion');
    assert.equal(
      await dialog.locator('#dinamico-softness, #dinamico-grain').count(),
      0,
      'temas nítidos não oferecem controles de borrão',
    );
    await abrir('dynamicStyle');
    await dialog.locator('summary', { hasText: 'Paleta' }).click();
    await dialog.getByRole('button', { name: 'Papel', exact: true }).click();
    await dialog.locator('#dinamico-style').selectOption('aurora');
    await abrir('dynamicText');
    await dialog.locator('#dinamico-title').fill('Título $x^2+y^2$');
    await dialog.locator('#dinamico-subtitle').fill('Integral $\\int_0^1 x\\,dx$');
    await dialog.locator('.latex-math[data-latex="x^2+y^2"] [aria-hidden=true]').waitFor();
    await dialog.locator('summary', { hasText: 'Cor e contraste' }).click();
    const toggle = dialog.getByRole('switch', { name: 'Automática pelo pior contraste' });
    assert.deepEqual(
      await toggle.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const knob = el.querySelector('span').getBoundingClientRect();
        return [r.width, r.height, knob.width];
      }),
      [32, 20, 14],
    );
    await toggle.click();
    assert.equal(await dialog.locator('.shared-color-control').count(), 1);
    await dialog.getByRole('switch', { name: 'Automática pelo pior contraste' }).click();
    await abrir('dynamicMotion');
    const live = dialog.locator('.fundo-dinamico[data-movendo]').first();
    await live.waitFor();
    const movimento = await live
      .locator('.dinamico-mancha')
      .first()
      .evaluate((el) => {
        const animation = el.getAnimations()[0];
        animation.pause();
        const duration = Number(animation.effect.getTiming().duration);
        animation.currentTime = 0;
        const before = getComputedStyle(el).translate;
        animation.currentTime = duration;
        const after = getComputedStyle(el).translate;
        animation.play();
        return { duration, before, after };
      });
    assert.ok(movimento.duration < 8000, 'velocidade máxima com ciclo perceptível');
    assert.ok(Math.abs(parseFloat(movimento.after) - parseFloat(movimento.before)) >= 40, 'percurso amplo');
    assert.equal(await live.getByRole('button', { name: /Pausar|Retomar/ }).count(), 0, 'sem botão de pausa na prévia');
    // Animação é configuração do bloco: desligada, o fundo para; ligada de novo, volta a se mover.
    const interruptorAnimacao = dialog.getByRole('switch', { name: 'Animação' });
    await interruptorAnimacao.click();
    await page.waitForFunction(() => !document.querySelector('dialog.block-studio-reference[open] [data-movendo]'));
    await interruptorAnimacao.click();
    await dialog.locator('.fundo-dinamico[data-movendo]').first().waitFor();
    await abrir('dynamicText');
    await mkdir('docs/evidencias/foto-legenda-e-dinamico', { recursive: true });
    await dialog.screenshot({ path: 'docs/evidencias/foto-legenda-e-dinamico/estudio-dinamico-texto-latex.png' });
    await page.setViewportSize({ width: 1000, height: 800 });
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), 'janela sem overflow horizontal');
    await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
    // Aplicar não fecha mais o estúdio (ajustes em série): fechar por Cancelar, que não desfaz o aplicado.
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await editor.locator('h1 .latex-math[data-latex="x^2+y^2"]').waitFor();
    const saved = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.paraNDJSON();
    });
    assert.ok(saved.includes('Título $x^2+y^2$'));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(1, 'fundo');
    });
    await dialog.waitFor();
    assert.equal(await dialog.locator('[data-movendo]').count(), 0);
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
    await rm(root, { recursive: true, force: true });
  }
});
