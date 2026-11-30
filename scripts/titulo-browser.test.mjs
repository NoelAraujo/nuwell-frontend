// MEMÓRIA: não remover este import. Use npm test -- scripts/titulo-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const TITULO = 'Título original';
const SUBTITULO = 'Subtítulo de teste';
const DECK =
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Estúdio do título' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'TESTE', rodape: '', cantosRetos: false },
      g: { base: 'bento-tower', colunas: [1], linhas: [1, 1], areas: [['title'], ['intro']] },
    },
    { i: 'title', T: 'titulo', d: { titulo: TITULO, subtitulo: SUBTITULO } },
    { i: 'intro', T: 'texto', d: { texto: 'Parágrafo de teste para o estúdio do título.' } },
  ]
    .map((item) => JSON.stringify(item))
    .join('\n') + '\n';

async function launchBrowser() {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true });
  } catch {
    for (const executablePath of ['/usr/bin/chromium-browser', '/usr/bin/chromium', '/usr/bin/google-chrome']) {
      try {
        return await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
      } catch {
        /* tenta o próximo */
      }
    }
    throw new Error('Chrome/Chromium não encontrado para o teste de navegador.');
  }
}

async function waitFor(fn, label, timeout = 8000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
      last = value;
    } catch (error) {
      last = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error(`${label} (último valor: ${String(last)})`);
}

// Opens the real application against an isolated temporary project.
test('título integrado: seleção, rich NDJSON, cancelar, histórico e recarregar', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-titulo-integrado-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), DECK);
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, strictPort: false, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await launchBrowser();
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.locator('#main-preview [data-block="title"]').waitFor();
    const state = () =>
      page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.paraNDJSON();
      });
    const open = async () => {
      await page.locator('#main-preview [data-block="title"]').click();
      const toolbar = page.locator('.block-tools-toolbar');
      await toolbar.waitFor({ state: 'visible' });
      await toolbar.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
      await page.locator('.titulo-editor [data-text="title"]').waitFor();
    };
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.slide.blocks.find((b) => b.id === 'title').data.subtitulo = '';
    });
    // Clique simples seleciona; duplo clique edita. O lápis conclui sem perder o subtítulo.
    await page.locator('#main-preview [data-block="title"]').click();
    assert.equal(
      await page.locator('#main-preview [data-inline-field="subtitulo"]').count(),
      0,
      'clique simples não entra em edição',
    );
    await page.locator('#main-preview [data-block="title"]').dblclick();
    const inlineSubtitle = page.locator('#main-preview [data-inline-field="subtitulo"]');
    await inlineSubtitle.fill('Subtítulo digitado no palco');
    await page.locator('.slide-edit-trigger').click();
    await waitFor(
      async () => (await state()).includes('Subtítulo digitado no palco'),
      'salvar subtítulo ao concluir pelo lápis',
    );
    assert.equal(
      (await page.locator('#main-preview [data-block="title"] > p').innerText()).replaceAll('\u00AD', ''),
      'Subtítulo digitado no palco',
    );
    assert.equal(await page.locator('#main-preview [data-block="title"] > p').isVisible(), true);
    await page.keyboard.press('Control+z');
    await page.evaluate(async (value) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.slide.blocks.find((b) => b.id === 'title').data.subtitulo = value;
    }, SUBTITULO);
    const originalBlocks = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const original = JSON.parse(JSON.stringify(editor.slide.blocks));
      editor.slide.blocks[1] = { id: 'intro', type: 'equacao', data: { latex: 'y=x', legenda: '' } };
      return original;
    });
    for (const caption of ['Legenda sem duplicação', 'Legenda atualizada']) {
      await page.keyboard.press('Escape'); // fecha o menu "Figuras desta equação" (popover manual) aberto pela iteração anterior
      await page.locator('#main-preview [data-block="intro"]').dblclick({ position: { x: 4, y: 4 } });
      await page.locator('#main-preview [data-inline-field="legenda"]').fill(caption);
      await page.locator('.slide-edit-trigger').click();
      assert.equal(
        (await page.locator('#main-preview [data-block="intro"] > p').innerText()).replace(/\u00ad/g, ''),
        caption,
      );
      const savedCaption = await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slide.blocks.find((block) => block.id === 'intro').data.legenda;
      });
      assert.equal(savedCaption, caption, 'legenda é salva uma única vez, sem repetir o texto');
    }
    await page.evaluate(async (blocks) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.slide.blocks = blocks;
    }, originalBlocks);
    const studio = page.locator('dialog[data-janela="block-title-studio"]');
    const field = studio.locator('[data-text="title"]');
    const select = async (start, end) => {
      await field.evaluate(
        (el, { start, end }) => {
          el.focus();
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          const nodes = [];
          let offset = 0,
            node;
          while ((node = walker.nextNode())) {
            nodes.push({ node, start: offset, end: offset + node.length });
            offset += node.length;
          }
          const a = nodes.find((n) => n.end >= start),
            b = nodes.find((n) => n.end >= end);
          const range = document.createRange();
          range.setStart(a.node, start - a.start);
          range.setEnd(b.node, end - b.start);
          const s = window.getSelection();
          s.removeAllRanges();
          s.addRange(range);
          document.dispatchEvent(new Event('selectionchange'));
        },
        { start, end },
      );
      await studio.locator('.selection-bar').waitFor({ state: 'visible' });
    };
    const original = await state();
    await open();
    await field.fill('Teste editado 😀');
    await select(0, 5);
    await studio.locator('.selection-bar [data-mark="bold"]').click();
    await studio.locator('.selection-bar [data-mark="superscript"]').click();
    await select(6, 13);
    await studio.locator('[data-selection-highlight]').evaluate((el) => {
      el.value = '#ffff00';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await studio.locator('[data-action="cancel"]').click();
    await studio.waitFor({ state: 'hidden' });
    assert.equal(await state(), original);
    await open();
    await field.fill('Teste editado 😀');
    await select(0, 5);
    await studio.locator('.selection-bar [data-mark="bold"]').click();
    await studio.locator('.selection-bar [data-mark="superscript"]').click();
    await studio.locator('[data-selection-color]').evaluate((el) => {
      el.value = '#ff0000';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await select(6, 13);
    await studio.locator('[data-selection-highlight]').evaluate((el) => {
      el.value = '#ffff00';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await studio.locator('button[data-view="slide"]').click();
    await studio.locator('.real-slide-preview .deck-slide').waitFor({ state: 'visible' });
    await page.screenshot({ path: join(root, 'titulo-desktop.png') });
    await studio.locator('button[data-view="block"]').click();
    await studio.locator('[data-action="apply"]').click();
    await studio.waitFor({ state: 'hidden' });
    const saved = await state(),
      record = saved
        .trim()
        .split('\n')
        .map(JSON.parse)
        .find((r) => r.i === 'title');
    assert.ok(Array.isArray(record.d.titulo));
    assert.equal(record.d.titulo[0].a.bold, true);
    assert.equal(record.d.titulo[0].a.script, 'super');
    assert.equal(record.d.titulo[0].a.color, '#ff0000');
    assert.ok(record.d.titulo.some((r) => r?.a?.highlight === '#ffff00'));
    assert.equal(record.d.formatacao, undefined);
    const styled = page.locator('#main-preview [data-block="title"] .titulo-texto>span').first();
    assert.equal(await styled.evaluate((el) => getComputedStyle(el).color), 'rgb(255, 0, 0)');
    assert.equal(await styled.evaluate((el) => getComputedStyle(el).verticalAlign), 'super');
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.desfazer();
    });
    assert.equal(await state(), original);
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.refazer();
    });
    assert.equal(await state(), saved);
    // Source edits feed the visual renderer through the production reader.
    const updated = saved.trim().split('\n').map(JSON.parse);
    updated.find((r) => r.i === 'title').d.titulo[0].a.color = '#0000ff';
    const edited = updated.map(JSON.stringify).join('\n') + '\n';
    await page.evaluate(async (text) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const r = editor.abrirNDJSON(text);
      if (!r.ok) throw Error(r.erro);
    }, edited);
    assert.equal(await styled.evaluate((el) => getComputedStyle(el).color), 'rgb(0, 0, 255)');
    await waitFor(async () => {
      const file = await readFile(join(root, 'projetos', 'demo', 'deck.ndjson'), 'utf8');
      return file.includes('#0000ff');
    }, 'arquivo salvo');
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#main-preview [data-block="title"] .titulo-texto>span').first().waitFor();
    assert.match(await state(), /#0000ff/);
    await open();
    await studio.getByRole('button', { name: 'Todas as opções', exact: true }).click();
    assert.equal(await studio.locator('details[open]').count(), 0);
    await studio.locator('summary').filter({ hasText: 'Disposição' }).click();
    await page.setViewportSize({ width: 700, height: 900 });
    await page.screenshot({ path: join(root, 'titulo-compacto.png') });
    await studio.locator('[data-action="cancel"]').click();
    await studio.waitFor({ state: 'hidden' });
    // Duas equações vizinhas se tornam um aligned, em um gesto desfazível.
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.slides = [
        {
          ...editor.slide,
          blocks: [
            { id: 'eq-a', type: 'equacao', data: { latex: 'y=1/t', legenda: 'Primeira' } },
            { id: 'eq-b', type: 'equacao', data: { latex: 'z=t^2', legenda: 'Segunda' } },
          ],
          grid: { colunas: [1], linhas: [1, 1], areas: [['eq-a'], ['eq-b']], rolagem: true },
        },
      ];
      editor.active = 0;
    });
    await page.locator('#main-preview [data-block="eq-a"]').click({ position: { x: 20, y: 10 } });
    await page.getByRole('button', { name: 'Unir equações', exact: true }).click();
    await page.getByRole('menuitem', { name: 'z=t^2', exact: true }).click();
    await waitFor(async () => {
      const text = await state();
      return text.includes('aligned') && !text.includes('"i":"eq-b"');
    }, 'unir equações no NDJSON');
    assert.equal(await page.locator('#main-preview [data-block="eq-b"]').count(), 0);
    await page.keyboard.press('Control+z');
    await waitFor(
      async () => (await page.locator('#main-preview [data-block="eq-b"]').count()) === 1,
      'desfazer restaura a segunda equação',
    );
    assert.deepEqual(errors, []);
    console.log('Capturas:', join(root, 'titulo-desktop.png'), join(root, 'titulo-compacto.png'));
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
  }
});
