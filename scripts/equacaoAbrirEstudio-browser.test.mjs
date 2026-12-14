// MEMÓRIA: não remover este import. Use npm test -- scripts/equacaoAbrirEstudio-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test('Configurar bloco abre e reabre o estúdio de cada equação', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-abrir-equacao-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(root, 'projetos', 'demo', 'deck.ndjson'),
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Abrir equações' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'TESTE', rodape: '', cantosRetos: false },
          g: { base: 'coluna', colunas: [1], linhas: [1, 1], areas: [['eq-a'], ['eq-b']], rolagem: true },
        },
        { i: 'eq-a', T: 'equacao', d: { latex: 'y=1/x', legenda: 'Primeira equação', grafico: { ativo: false } } },
        {
          i: 'eq-b',
          T: 'equacao',
          d: { latex: '\\begin{aligned}y&=x^2\\\\z&=x+1\\end{aligned}', legenda: 'Segunda equação' },
        },
      ]
        .map(JSON.stringify)
        .join('\n') + '\n',
    );
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    if ((await page.locator('#slide-estrutura-trigger').getAttribute('aria-pressed')) === 'true')
      await page.locator('#slide-estrutura-trigger').click();
    // Reproduz transformar a equação em gráfico e aplicar antes de tentar reabrir.
    await page.locator('#main-preview [data-block="eq-a"]').click({ position: { x: 40, y: 30 } });
    await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
    const initialDialog = page.locator('dialog.block-studio-reference[open]');
    await initialDialog.waitFor({ state: 'visible' });
    await page.evaluate(async () => {
      const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      sessaoEstudio.atualizarDados({ grafico: { ativo: true } });
      estadoEstudio.ferramentaAtiva = 'plot';
    });
    await initialDialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await initialDialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await initialDialog.waitFor({ state: 'detached' });
    await page.locator('#main-preview [data-block="eq-a"] .js-plotly-plot').waitFor();
    for (let i = 0; i < 6; i++) {
      const id = i % 2 ? 'eq-b' : 'eq-a';
      await page.locator(`#main-preview [data-block="${id}"]`).click({ position: { x: 40, y: 30 } });
      await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
      const dialog = page.locator('dialog.block-studio-reference[open]');
      await dialog.waitFor({ state: 'visible', timeout: 5000 });
      assert.equal(
        await page.evaluate(async () => {
          const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
          return sessaoEstudio.endereco.blockId;
        }),
        id,
      );
      if (i === 0) {
        await page.waitForTimeout(1200);
        assert.equal(
          await dialog.locator('[data-tool]').getAttribute('data-tool'),
          'plot',
          'reabrir mantém o menu de gráficos',
        );
        assert.equal(
          await page.evaluate(
            async () =>
              (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.grafico.ativo,
          ),
          true,
          'reabrir mantém o gráfico ativo',
        );

        // Uma nova abertura pode chegar antes do evento close nativo da janela anterior.
        await page.evaluate(async () => {
          const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
          const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
          const address = { ...sessaoEstudio.endereco };
          document.querySelector('dialog.block-studio-reference').close();
          estadoEstudio.abrir(address.slideId, address.blockId);
        });
        await dialog.waitFor({ state: 'visible', timeout: 5000 });
      }
      if (i % 3 === 0) await page.keyboard.press('Escape');
      else await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    await rm(root, { recursive: true, force: true });
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
  }
});
