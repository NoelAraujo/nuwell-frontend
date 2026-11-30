// MEMÓRIA: não remover este import. Execute via npm test -- scripts/vazado-ajustes-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

test('vazado: itálico visível, imagem carregada após editar e prévia de movimento', { timeout: 60000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'vazado-ajustes-')),
    anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos/demo/imagens'), { recursive: true });
    await writeFile(
      join(root, 'projetos/demo/imagens/cena.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="#eee"/><circle cx="200" cy="150" r="80" fill="#168"/><path d="M400 0L800 450H400Z" fill="#f80"/></svg>',
    );
    const deck =
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Ajustes vazado' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'TESTE' },
          g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['vazado']] },
        },
        {
          i: 'vazado',
          T: 'vazado',
          d: { texto: 'Italico visivel', fundo: { tipo: 'imagem', imagem: 'imagens/cena.svg' } },
        },
      ]
        .map((x) => JSON.stringify(x))
        .join('\n') + '\n';
    await writeFile(join(root, 'projetos/demo/deck.ndjson'), deck);
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, host: '127.0.0.1', port: 0 },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, reducedMotion: 'no-preference' });
    page.setDefaultTimeout(10000);
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(1, 'vazado');
    });
    const preview = page.locator('dialog[open] .vazado');
    await preview.waitFor();
    const ferramenta = async (id) => {
      const voltar = page.locator('dialog[open] [data-options-back]');
      if (await voltar.count()) await voltar.click();
      const rapida = page.locator(`dialog[open] [data-module-tool="${id}"]`);
      if (await rapida.count()) await rapida.click();
      else await page.locator(`dialog[open] [data-options-open="${id}"]`).click();
    };
    const carregou = () =>
      page.waitForFunction(() => {
        const el = document.querySelector('dialog[open] .vazado');
        return (
          el?.querySelector('img')?.naturalWidth > 0 &&
          el.querySelector('.vazado-cena').getAttribute('aria-busy') === 'false' &&
          !el.textContent.includes('Carregando imagem')
        );
      });
    await carregou();
    await ferramenta('vazadoText');
    await page.waitForFunction(() => document.querySelector('dialog[open] .vazado-mascara text')?.getBBox().width > 0);
    await preview.evaluate(async () => {
      await document.fonts.ready;
    });
    await mkdir('docs/evidencias/vazado', { recursive: true });
    const normal = await preview.screenshot({ path: 'docs/evidencias/vazado/ajuste-italico-antes.png' });
    await page.getByRole('switch', { name: 'Itálico', exact: true }).click();
    assert.equal(await preview.locator('mask text').evaluate((el) => getComputedStyle(el).fontStyle), 'italic');
    await carregou();
    const italic = await preview.screenshot({ path: 'docs/evidencias/vazado/ajuste-italico-depois.png' });
    assert.ok(!normal.equals(italic), 'itálico altera pixels da prévia');
    await page.locator('#vazado-texto').fill('$E=mc^2$');
    await preview.locator('mask svg path').first().waitFor({ state: 'attached' });
    const formula = preview.locator('mask > svg');
    assert.notEqual(await formula.evaluate((el) => getComputedStyle(el).transform), 'none');
    await page.getByRole('switch', { name: 'Itálico', exact: true }).click();
    assert.equal(await formula.evaluate((el) => getComputedStyle(el).transform), 'none');
    await carregou();
    await ferramenta('vazadoMotion');
    await page.getByRole('switch', { name: 'Zoom lento (Ken Burns)', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('dialog[open] .vazado.usa-proxy-movimento .ken-burns'));
    const movimento = preview.locator('canvas.ken-burns');
    const antes = await movimento.evaluate((el) => getComputedStyle(el).transform);
    // Espera o efeito do Ken Burns: o transform precisa mudar, sem pausa fixa.
    await aguardarCondicao(
      page,
      (transformInicial) => {
        const el = document.querySelector('dialog[open] .ken-burns');
        return el && getComputedStyle(el).transform !== transformInicial;
      },
      antes,
      { mensagem: 'o Ken Burns não se moveu' },
    );
    const depois = await movimento.evaluate((el) => getComputedStyle(el).transform);
    assert.notEqual(antes, depois);
    assert.equal(await movimento.evaluate((el) => getComputedStyle(el).animationDuration), '12s');
    await carregou();
    await page.getByRole('switch', { name: 'Parallax', exact: true }).click();
    const quadro = await preview.boundingBox();
    await page.mouse.move(quadro.x + quadro.width * 0.9, quadro.y + quadro.height * 0.9);
    await page.waitForFunction(
      () =>
        Math.abs(
          parseFloat(
            document.querySelector('dialog[open] .vazado-parallax-fundo').style.getPropertyValue('--vazado-parallax-x'),
          ),
        ) > 3,
    );
    assert.equal(await page.locator('#main-preview .ken-burns').count(), 0, 'palco continua parado');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => !document.querySelector('dialog[open] .ken-burns'));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await ferramenta('vazadoText');
    assert.equal(await preview.locator('.ken-burns').count(), 0, 'sair da ferramenta pausa a prévia');
    assert.deepEqual(erros, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
