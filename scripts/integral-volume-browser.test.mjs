// MEMÓRIA: não remover este import. Execute via npm test -- scripts/integral-volume-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium, firefox } from 'playwright';

test('integral dupla aparece no estúdio e os controles alteram o gráfico', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-volume-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    const records = [
      { f: 'nuwell/deck/1', v: 3, t: 'Integral dupla' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'Teste', rodape: '' },
        g: { base: 'coluna', areas: [['e']], linhas: [1], colunas: [1] },
      },
      {
        i: 'e',
        T: 'equacao',
        d: { latex: String.raw`\int_0^1\int_0^{1-x}(2+x+y)\,dy\,dx`, grafico: { ativo: false } },
      },
    ];
    await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), records.map(JSON.stringify).join('\n') + '\n');
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = process.env.CHROME_PATH
      ? await chromium.launch({
          headless: true,
          executablePath: process.env.CHROME_PATH,
          args: ['--enable-unsafe-swiftshader'],
        })
      : await firefox.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    if ((await page.locator('#slide-estrutura-trigger').getAttribute('aria-pressed')) === 'true')
      await page.locator('#slide-estrutura-trigger').click();
    await page.locator('#main-preview [data-block="e"]').click({ position: { x: 40, y: 30 } });
    await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
    const dialog = page.locator('dialog.block-studio-reference[open]');
    await dialog.waitFor();
    await page.evaluate(async () => {
      const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      sessaoEstudio.atualizarDados({ grafico: { ativo: true } });
      estadoEstudio.ferramentaAtiva = 'plot';
    });
    await dialog.getByRole('switch', { name: 'Prismas de Riemann' }).waitFor({ timeout: 30000 });
    await dialog.locator('.js-plotly-plot').first().waitFor({ timeout: 30000 });
    await dialog
      .locator('.js-plotly-plot')
      .first()
      .evaluate(async (plot) => {
        await window.Plotly.relayout(plot, {
          'scene.camera': { eye: { x: 0.7, y: 1.3, z: 2.1 }, center: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 0, z: 1 } },
        });
      });
    const proporcao = dialog.getByRole('switch', { name: 'Manter proporção 1:1:1 dos eixos' });
    await proporcao.waitFor();
    assert.equal(await proporcao.getAttribute('aria-checked'), 'true');
    await proporcao.click();
    await page.waitForFunction(
      () =>
        Array.from(document.querySelectorAll('dialog[open] .js-plotly-plot')).some(
          (p) =>
            p.layout?.scene?.aspectmode === 'cube' &&
            Math.abs(p.layout.scene.camera.eye.x - 0.7) < 0.001 &&
            Math.abs(p.layout.scene.camera.eye.z - 2.1) < 0.001,
        ),
      null,
      { timeout: 30000 },
    );
    await proporcao.click();
    await page.waitForFunction(
      () =>
        Array.from(document.querySelectorAll('dialog[open] .js-plotly-plot')).some(
          (p) => p.layout?.scene?.aspectmode === 'data',
        ),
      null,
      { timeout: 30000 },
    );
    const slider = dialog.getByRole('slider', { name: 'Quanto exibir' });
    await slider.scrollIntoViewIfNeeded();
    await slider.evaluate((el) => {
      window.__sliderOriginal = el;
    });
    const rect = await slider.boundingBox();
    assert.ok(rect);
    await page.mouse.move(rect.x + rect.width * 0.4, rect.y + rect.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(1500);
    assert.ok(
      await slider.evaluate((el) => el === window.__sliderOriginal),
      'o slider deve continuar montado após a alteração',
    );
    await page.mouse.move(rect.x + rect.width * 0.85, rect.y + rect.height / 2, { steps: 8 });
    await page.mouse.up();
    assert.ok(Number(await slider.inputValue()) >= 80, 'o arraste deve continuar após a atualização do gráfico');
    const antesTeclado = Number(await slider.inputValue());
    await slider.press('ArrowLeft');
    assert.equal(Number(await slider.inputValue()), antesTeclado - 5, 'teclado continua funcionando');
    const toggle = dialog.getByRole('switch', { name: 'Prismas de Riemann' });
    await toggle.click();
    await page.waitForFunction(async () => {
      const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
      return sessaoEstudio.rascunho?.data?.grafico?.opcoes?.volumeRiemann === true;
    });
    await page.waitForFunction(
      () =>
        Array.from(document.querySelectorAll('dialog[open] .js-plotly-plot')).some((p) =>
          p.data?.some((t) => t.type === 'mesh3d' && t.flatshading),
        ),
      null,
      { timeout: 30000 },
    );
    await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.waitForFunction(
      () => {
        const plot = document.querySelector('#main-preview [data-block="e"] .js-plotly-plot');
        return (
          plot?.layout?.scene?.camera &&
          Math.abs(plot.layout.scene.camera.eye.x - 0.7) < 0.001 &&
          Math.abs(plot.layout.scene.camera.eye.z - 2.1) < 0.001
        );
      },
      null,
      { timeout: 10000 },
    );
    await page.locator('#main-preview [data-block="e"] .js-plotly-plot').evaluate(async (plot) => {
      await window.Plotly.relayout(plot, { 'scene.camera.eye': { x: 2.2, y: 0.8, z: 1.1 } });
    });
    await page.locator('#main-preview [data-block="e"]').click({ position: { x: 40, y: 30 } });
    await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
    await page.waitForFunction(
      () =>
        Array.from(document.querySelectorAll('dialog[open] .js-plotly-plot')).some(
          (p) => Math.abs((p.layout?.scene?.camera?.eye?.x ?? 0) - 2.2) < 0.001,
        ),
      null,
      { timeout: 30000 },
    );
    await dialog
      .locator('.js-plotly-plot')
      .first()
      .evaluate(async (plot) => {
        await window.Plotly.relayout(plot, {
          'scene.camera': { eye: { x: 1.2, y: 0.6, z: 1.8 }, center: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 0, z: 1 } },
        });
      });
    await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.waitForFunction(
      () =>
        Math.abs(
          (document.querySelector('#main-preview [data-block="e"] .js-plotly-plot')?.layout?.scene?.camera?.eye?.x ??
            0) - 1.2,
        ) < 0.001,
      null,
      { timeout: 30000 },
    );
    await page.locator('#main-preview [data-block="e"]').click({ position: { x: 40, y: 30 } });
    await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
    await dialog.locator('#eq-camera-view').waitFor();
    await dialog.locator('#eq-camera-view').selectOption('top');
    await page.waitForFunction(
      () =>
        Array.from(document.querySelectorAll('dialog[open] .js-plotly-plot')).some(
          (p) => p.layout?.scene?.camera?.eye?.z === 2.5 && p.layout.scene.camera.eye.x === 0,
        ),
      null,
      { timeout: 30000 },
    );
    await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.waitForFunction(
      () => {
        const camera = document.querySelector('#main-preview [data-block="e"] .js-plotly-plot')?.layout?.scene?.camera;
        return camera?.eye?.z === 2.5 && camera.eye.x === 0;
      },
      null,
      { timeout: 30000 },
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
    await rm(root, { recursive: true, force: true });
  }
});
