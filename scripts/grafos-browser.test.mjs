// MEMÓRIA: não remover este import. Execute via npm test -- scripts/grafos-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test('Grafos 3D no estúdio (3 modos), recarga, apresentação e múltiplos grafos no slide', { timeout: 100000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-grafos-studio-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    const { abrirPastaDeProjetos } = await import('../vite/projetos.ts');
    const pasta = abrirPastaDeProjetos(root);
    const vazio =
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Teste' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'Teste' },
          g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['.']] },
        },
      ]
        .map((x) => JSON.stringify(x))
        .join('\n') + '\n';
    const criado = await pasta.salvar('demo', vazio, null);
    assert.equal(criado.status, 200, JSON.stringify(criado).slice(0, 200));

    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({
      channel: 'chrome',
      headless: true,
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
      waitUntil: 'networkidle',
    });

    const id = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.addBlock('grafos');
    });
    const abrir = async (blockId = id) => {
      await page.evaluate(async (bid) => {
        const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
        estadoEstudio.abrir(1, bid);
      }, blockId);
      await page.locator('dialog[open]').waitFor();
    };
    const atual = (blockId = id) =>
      page.evaluate(async (bid) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return JSON.parse(JSON.stringify(editor.slides[0].blocks.find((b) => b.id === bid).data));
      }, blockId);

    page.setDefaultTimeout(9000);
    // Verifica renderização Three.js no preview do slide
    const blocoPreview = page.locator('#main-preview .grafos-bloco').first();
    await blocoPreview.waitFor();
    assert.equal(await blocoPreview.getAttribute('data-grafos-vertices'), '4');
    await blocoPreview.locator('canvas.grafos-canvas').waitFor();

    // Abre o estúdio e valida o palco Three.js + 3 modos
    await abrir();
    await page.locator('.grafos-palco-estudio canvas.grafos-canvas').waitFor();
    await page.locator('.painel-grafo').waitFor();

    // Modo Construir: edita título, adiciona vértice, testa 3D -> 2D preservando Z
    await page.locator('.painel-grafo input[maxlength="240"]').first().fill('Aula de rotas');
    await page.locator('.painel-grafo').getByRole('button', { name: '+ Vértice', exact: true }).click();
    assert.equal((await atual()).vertices.length, 4); // rascunho isolado antes de Aplicar

    // Testa sub-aba Matriz e Código (erro não destrói estado válido)
    await page.locator('.painel-grafo').getByRole('tab', { name: 'Matriz', exact: true }).click();
    await page.locator('.matriz-tabela').waitFor();
    await page.locator('.painel-grafo').getByRole('tab', { name: 'Código', exact: true }).click();
    await page.locator('.area-codigo').fill('A -> A : 1');
    await page.locator('.painel-grafo').getByRole('button', { name: 'Aplicar código', exact: true }).click();
    await page.locator('.painel-grafo [role="alert"]').first().waitFor();
    await page.locator('.painel-grafo').getByRole('tab', { name: 'Grafo', exact: true }).click();

    // Testa modo Explorar (histograma de graus)
    await page.locator('dialog[open] [aria-controls=studio-picker-popover]').click();
    await page.locator('[data-module-tool=grafosExplorar]').click();
    await page.locator('.explorar-painel .histograma').waitFor();

    // Testa modo Demonstrar (Dijkstra + porEtapas + pseudocódigo + comparar)
    await page.locator('dialog[open] [aria-controls=studio-picker-popover]').click();
    await page.locator('[data-module-tool=grafosAula]').click();
    await page.locator('.demonstrar-painel select').first().selectOption('Dijkstra');
    await page.locator('.demonstrar-painel input[type=checkbox]').first().check();
    await page.locator('.demonstrar-painel .pseudo').waitFor();

    // Aplica e fecha
    await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.locator('dialog[open]').waitFor({ state: 'hidden' });

    const salvo = await atual();
    assert.equal(salvo.vertices.length, 5);
    assert.equal(salvo.algoritmo, 'Dijkstra');
    assert.equal(salvo.vertices[1].z, 1); // Z original preservado

    // Aguarda autosave e recarrega
    await page.waitForFunction(async () =>
      (await (await fetch('/api/projetos/demo')).text()).includes('Aula de rotas'),
    );
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await blocoPreview.getAttribute('data-grafos-vertices'), '5');

    // Adiciona um segundo grafo no mesmo slide para testar isolamento
    const id2 = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.addBlock('grafos');
    });
    assert.equal((await atual(id2)).vertices.length, 4);
    assert.equal((await atual(id)).vertices.length, 5);

    // Apresentação: avança e volta passo com setas sem sujar o passo salvo
    await page.evaluate(async () => {
      const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
      presentationMotion.setTransition('none');
      presentationMotion.updateAnimation('mode', 'spotlight');
    });
    await page.locator('#present-trigger').click();
    const aula = page.locator('dialog[open] .grafos-bloco').first();
    await aula.waitFor();
    await page.locator('dialog[open]').evaluate((el) => el.focus());
    await page.keyboard.press('ArrowRight');
    await aula.locator('.grafos-status').filter({ hasText: /Visite A/ }).waitFor();
    await page.keyboard.press('ArrowLeft');
    await aula.locator('.grafos-status').waitFor({ state: 'detached' });
    assert.equal((await atual(id)).passo, 0);

    // Controles interativos na apresentação (Comparar)
    await aula.getByRole('button', { name: 'Comparar', exact: true }).click();
    await aula.locator('.grafos-comparar table').waitFor();

    assert.deepEqual(erros, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
    await rm(root, { recursive: true, force: true });
  }
});
