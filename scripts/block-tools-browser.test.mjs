// MEMÓRIA: não remover este import. Use npm test -- scripts/block-tools-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarAssentar } from './aguardar.mjs';

const DECK =
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Fase 1 — barra contextual' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'TESTE', rodape: '', cantosRetos: false },
      g: { base: 'coluna', colunas: [1], linhas: [1, 1], areas: [['title'], ['intro']], rolagem: true },
    },
    { i: 'title', T: 'titulo', d: { titulo: 'Título original', subtitulo: 'Subtítulo de teste' } },
    { i: 'intro', T: 'texto', d: { texto: 'Parágrafo de teste para a barra contextual.' } },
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

async function waitFor(fn, label, timeout = 6000) {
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

test(
  'barra contextual real: seis ações, editar, duplicar, excluir, inserir, mais, foco e posicionamento',
  { timeout: 90000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-block-tools-'));
    const previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
      await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), DECK);
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await launchBrowser();
      const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      await page.locator('#main-preview [data-block="title"]').waitFor();

      const ndjson = () =>
        page.evaluate(async () => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return editor.paraNDJSON();
        });
      const deck = async () => {
        const texto = await ndjson();
        const linhas = texto
          .trim()
          .split('\n')
          .map((linha) => JSON.parse(linha));
        const slide = linhas.find((linha) => linha.T === 'slide');
        const blocks = linhas.filter((linha) => linha.i && linha.T !== 'slide');
        return {
          texto,
          slide,
          blocks,
          ids: blocks.map((bloco) => bloco.i),
          areas: slide.g.areas.flat().filter((nome) => nome !== '.'),
        };
      };
      const toolbar = page.locator('.block-tools-toolbar');
      const abrirBarra = async (id = 'title') => {
        // Clique sem hit-testing: o painel Estrutura e o botão flutuante de inserir
        // podem cobrir o bloco em viewports estreitos.
        await page.locator(`#main-preview [data-block="${id}"]`).dispatchEvent('click');
        await toolbar.waitFor({ state: 'visible' });
      };
      const rectDentroDaViewport = async () => {
        const rect = await toolbar.boundingBox();
        const viewport = page.viewportSize();
        assert.ok(rect, 'a barra precisa ter caixa');
        assert.ok(rect.x >= 0, `left ${rect.x} < 0`);
        assert.ok(rect.x + rect.width <= viewport.width + 0.5, `right ${rect.x + rect.width} > ${viewport.width}`);
        assert.ok(rect.y >= 0, `top ${rect.y} < 0`);
        assert.ok(rect.y + rect.height <= viewport.height + 0.5, `bottom ${rect.y + rect.height} > ${viewport.height}`);
        return rect;
      };
      const antes = await deck();

      // 1. Seis botões principais (inclui Cor), sem seletor de tipo.
      await abrirBarra('title');
      const labels = await toolbar
        .locator('button')
        .evaluateAll((elementos) => elementos.map((elemento) => elemento.textContent.trim()));
      assert.deepEqual(labels, ['Editar texto', 'Cor', 'Configurar bloco', 'Duplicar', 'Inserir depois', 'Excluir']);
      assert.equal(await toolbar.locator('button').count(), 6);
      assert.equal(await toolbar.locator('select').count(), 0, 'a barra não pode ter seletor de tipo de bloco');

      // 2. A estrutura organiza os blocos; a barra contextual edita no próprio slide.
      assert.equal(
        await page
          .locator('.estrutura button[aria-label^="Editar conteúdo"], .estrutura button[aria-label^="Edit content"]')
          .count(),
        0,
      );
      await toolbar.getByRole('button', { name: 'Editar texto', exact: true }).click();
      const campoTitulo = page.locator('#main-preview [data-block="title"] [data-inline-field="titulo"]');
      await campoTitulo.waitFor({ state: 'visible' });
      assert.equal(await campoTitulo.getAttribute('contenteditable'), 'plaintext-only');
      assert.equal(await campoTitulo.innerText(), 'Título original');
      assert.equal(await page.locator('dialog[open]').count(), 0, 'editar no palco não abre modal de conteúdo');
      await toolbar.getByRole('button', { name: 'Concluir edição', exact: true }).click();
      assert.equal(await ndjson(), antes.texto, 'entrar e sair da edição não altera o NDJSON');

      // 3. Duplicar cria um bloco novo, reancora a barra e o desfazer restaura.
      await abrirBarra('title');
      await toolbar.getByRole('button', { name: 'Duplicar', exact: true }).click();
      const duplicado = await waitFor(async () => {
        const estado = await deck();
        return estado.ids.length === 3 && estado.ids.includes('title-2') ? estado : null;
      }, 'duplicar cria title-2');
      assert.deepEqual(duplicado.ids, ['title', 'title-2', 'intro']);
      await toolbar.waitFor({ state: 'visible' });
      await aguardarAssentar(page, { alvo: '.block-tools-toolbar' });
      const caixaBarra = await toolbar.boundingBox();
      const caixaDuplicado = await page.locator('#main-preview [data-block="title-2"]').boundingBox();
      assert.ok(caixaBarra && caixaDuplicado, 'barra e cópia precisam estar no DOM');
      const acima = Math.abs(caixaBarra.y + caixaBarra.height - caixaDuplicado.y) <= 24;
      const abaixo = Math.abs(caixaBarra.y - (caixaDuplicado.y + caixaDuplicado.height)) <= 24;
      const alinhada = (cx) => cx.x < caixaDuplicado.x + caixaDuplicado.width && cx.x + cx.width > caixaDuplicado.x;
      assert.ok((acima || abaixo) && alinhada(caixaBarra), 'a barra deve reancorar no bloco duplicado');
      await page.keyboard.press('Control+z');
      await waitFor(async () => (await ndjson()) === antes.texto, 'desfazer a duplicação');

      // 4. Excluir com a Estrutura aberta remove do NDJSON e da grade; desfazer restaura.
      await page.locator('#slide-estrutura-trigger').click();
      await abrirBarra('title');
      await toolbar.getByRole('button', { name: 'Excluir', exact: true }).click();
      const removido = await waitFor(async () => {
        const estado = await deck();
        return estado.ids.length === 1 && estado.ids[0] === 'intro' ? estado : null;
      }, 'excluir o título');
      assert.ok(!removido.ids.includes('title'));
      assert.equal(await page.locator('#main-preview [data-block="title"]').count(), 0);
      assert.equal(await page.locator('#main-preview .deck-content > [data-block]:not([hidden])').count(), 1);
      await page.keyboard.press('Control+z');
      await waitFor(async () => (await ndjson()) === antes.texto, 'desfazer a exclusão');
      assert.equal(await page.locator('#main-preview [data-block="title"]').count(), 1);

      // 5. Inserir abre a paleta ancorada; Esc fecha.
      await abrirBarra('title');
      await toolbar.getByRole('button', { name: 'Inserir depois', exact: true }).click();
      const paleta = page.locator('.estrutura-paleta');
      await paleta.waitFor({ state: 'visible' });
      const caixaPaleta = await paleta.boundingBox();
      assert.ok(caixaPaleta && caixaPaleta.width > 0 && caixaPaleta.height > 0);
      await page.keyboard.press('Escape');
      await paleta.waitFor({ state: 'hidden' });

      // 6. Cancelar restaura o conteúdo do bloco antes de entrar na edição.
      await abrirBarra('title');
      await toolbar.getByRole('button', { name: 'Editar texto', exact: true }).click();
      await campoTitulo.fill('Rascunho para descartar');
      await toolbar.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await waitFor(async () => (await ndjson()) === antes.texto, 'cancelar restaura o texto original');

      // 7. Esc fecha e devolve o foco ao bloco; clique fora fecha.
      await abrirBarra('title');
      await page.keyboard.press('Escape');
      await toolbar.waitFor({ state: 'hidden' });
      assert.equal(await page.evaluate(() => document.activeElement?.dataset?.block), 'title');
      await abrirBarra('title');
      await page.locator('#main-preview .deck-header').click();
      await toolbar.waitFor({ state: 'hidden' });

      // 8. Viewport estreito/alto, zoom do palco e janela baixa: barra inteira visível.
      await page.setViewportSize({ width: 480, height: 900 });
      await aguardarAssentar(page);
      await abrirBarra('title');
      await rectDentroDaViewport();
      const slider = page.locator('.content-scale-slider').first();
      if (await slider.isVisible().catch(() => false)) {
        await slider.fill('160');
        await aguardarAssentar(page, { alvo: '.block-tools-toolbar' });
        await rectDentroDaViewport();
      }
      await page.locator('.composition-stage').evaluate((elemento) => {
        elemento.scrollTop = 60;
      });
      await aguardarAssentar(page, { alvo: '.block-tools-toolbar' });
      await rectDentroDaViewport();
      await page.setViewportSize({ width: 1200, height: 520 });
      await aguardarAssentar(page, { alvo: '.block-tools-toolbar' });
      await rectDentroDaViewport();

      assert.deepEqual(errors, []);
      console.log(
        'Barra contextual: 6 ações, editar, duplicar, excluir, inserir, mais, foco e posicionamento verificados.',
      );
    } finally {
      await browser?.close();
      await server?.close();
      if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = previous;
      await rm(root, { recursive: true, force: true });
    }
  },
);
