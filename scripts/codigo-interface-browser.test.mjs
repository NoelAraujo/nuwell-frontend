// MEMÓRIA: não remover este import. Execute via npm test -- scripts/codigo-interface-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { interpretarLinhasDestacadas } from '../src/lib/blocos/codigo/linhas.ts';

test('interpreta intervalos sem expandir números inválidos ou fora da fonte', () => {
  assert.deepEqual(interpretarLinhasDestacadas('1, 3-5, 3', 5), [1, 3, 4, 5]);
  assert.deepEqual(interpretarLinhasDestacadas('', 1), []);
  for (const valor of ['0', '2-1', '2-999999999999', '1.2', '-1', '1,', 'abc'])
    assert.equal(interpretarLinhasDestacadas(valor, 5), null, valor);
});

test(
  'código: fonte literal, números sem contaminar cópia, destaque, wrap, compacto e estúdio real',
  { timeout: 120000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-codigo-interface-'));
    const previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    const source = '\tconst valor = "<>& á";  \n\nconsole.log(valor);\n';
    const records = [
      { f: 'nuwell/deck/1', v: 3, t: 'Código' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'Código', rodape: '' },
        g: { base: 'coluna', areas: [['c']], linhas: [1], colunas: [1], rolagem: true },
      },
      {
        i: 'c',
        T: 'codigo',
        d: {
          codigo: source,
          linguagem: 'javascript',
          titulo: 'Exemplo literal',
          numeracao: true,
          quebraDeLinha: true,
          linhasDestacadas: [1, 3],
          compacto: true,
        },
      },
    ];
    let server, browser;
    try {
      await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
      await writeFile(
        join(root, 'projetos', 'demo', 'deck.ndjson'),
        records.map((r) => JSON.stringify(r)).join('\n') + '\n',
      );
      server = await createServer({ logLevel: 'error', server: { hmr: false, port: 0, host: '127.0.0.1' } });
      await server.listen();
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.stack || error.message));
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: {
            writeText: async (value) => {
              window.__copiedCode = value;
            },
          },
        });
      });
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      const block = page.locator('#main-preview [data-block="c"]');
      await block.locator('.deck-code-frame').waitFor();
      assert.equal(
        await page.locator('.filmstrip .deck-code-action').count(),
        0,
        'miniaturas não contêm comandos focáveis',
      );
      const pre = block.locator('pre');
      assert.equal(await pre.isVisible(), false);
      assert.equal(await block.locator('.deck-code-title').innerText(), 'Exemplo literal');
      await block.getByRole('button', { name: 'Expandir código', exact: true }).click();
      assert.equal(await pre.isVisible(), true);
      assert.equal(
        await pre.locator('code').textContent(),
        source,
        'HTML destacado preserva fonte literal incluindo tabs, espaços e newline final',
      );
      assert.equal(await pre.locator('.deck-code-line').count(), 4);
      assert.equal(await pre.locator('.deck-code-highlighted').count(), 2);
      assert.equal(await pre.locator('.deck-code-line').first().getAttribute('data-line-number'), '1');
      assert.equal(
        await pre
          .locator('.deck-code-line')
          .first()
          .evaluate((el) => getComputedStyle(el).whiteSpace),
        'pre-wrap',
      );
      assert.equal(
        await block.locator('.deck-code-toolbar').getByRole('button', { name: 'Copiar código', exact: true }).count(),
        0,
      );
      await block.getByRole('button', { name: 'Recolher código', exact: true }).click();
      assert.equal(await pre.isVisible(), false);

      // Menu de contexto por botão direito no bloco de código.
      await block.locator('.deck-code-title').click({ button: 'right' });
      const ctxMenu = page.locator('.deck-code-menu[role="menu"]');
      await ctxMenu.waitFor();
      await ctxMenu.getByRole('menuitem', { name: 'Copiar código' }).click();
      await page.waitForFunction(() => window.__copiedCode !== undefined);
      assert.equal(await page.evaluate(() => window.__copiedCode), source);

      // Usa os controles reais do modal (CodigoEstudio.svelte) e confirma que mantêm foco e gravam campos canônicos.
      await page.evaluate(async () => {
        const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
        estadoEstudio.abrir(1, 'c');
      });
      const dialog = page.locator('dialog.generic-studio[open]');
      await dialog.waitFor();
      const ferramenta = async (id) => {
        await page.evaluate(async (id) => {
          const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
          estadoEstudio.modo = 'todas';
          estadoEstudio.ferramentaAtiva = id;
        }, id);
        await dialog.locator(`[data-tool="${id}"] [data-tool-slot]`).waitFor();
      };
      await ferramenta('spacing');
      await dialog.locator('[data-k="numeracao"]').click();
      await dialog.locator('[data-k="quebraDeLinha"]').click();
      await dialog.locator('[data-k="compacto"]').click();
      await ferramenta('language');
      await dialog.locator('select[data-k="linguagem"]').selectOption('python');
      await ferramenta('highlightLines');
      await dialog.locator('input[data-k="linhasDestacadas"]').fill('2-3');
      await ferramenta('codeStyle');
      await dialog.getByRole('button', { name: /Claro editorial/i }).click();
      await ferramenta('editCode');
      const titleInput = dialog.locator('input[data-k="titulo"]');
      await titleInput.click();
      await page.keyboard.press('Control+a');
      await page.keyboard.type('Título salvo');
      assert.equal(
        await titleInput.evaluate((el) => document.activeElement === el),
        true,
        'não deve perder foco ao digitar no título',
      );
      await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
      // Aplicar não fecha mais o estúdio (ajustes em série): fechar por Cancelar, que não desfaz o aplicado.
      await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      const saved = await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return JSON.parse(
          editor
            .paraNDJSON()
            .split('\n')
            .find((line) => JSON.parse(line || '{}').i === 'c'),
        );
      });
      assert.equal(saved.d.codigo, source);
      assert.equal(saved.d.titulo, 'Título salvo');
      assert.deepEqual(saved.d.linhasDestacadas, [2, 3]);
      assert.equal(saved.aparencia?.corFundo, '#f8fafc');
      assert.equal(saved.aparencia?.corTexto, '#0f172a');
      for (const key of ['numeracao', 'quebraDeLinha', 'compacto'])
        assert.equal(saved.d[key], undefined, `padrão ${key} omitido`);
      const renderedStyle = await page.locator('#main-preview .deck-code-frame').evaluate((el) => ({
        tone: el.getAttribute('data-code-tone'),
        bg: getComputedStyle(el).backgroundColor,
      }));
      assert.equal(renderedStyle.tone, 'light');
      assert.equal(renderedStyle.bg, 'rgb(248, 250, 252)');

      // Menu de contexto: fecha ao clicar em outra área dentro do próprio bloco e ao apertar Escape
      const codeLine = page.locator('#main-preview .deck-code-line').first();
      await codeLine.click({ button: 'right' });
      const codeMenu = page.locator('.deck-code-menu[role="menu"]');
      await codeMenu.waitFor({ state: 'visible' });
      await page.locator('#main-preview .deck-code-title').click();
      await codeMenu.waitFor({ state: 'hidden' });

      await codeLine.click({ button: 'right' });
      await codeMenu.waitFor({ state: 'visible' });
      await page.keyboard.press('Escape');
      await codeMenu.waitFor({ state: 'hidden' });

      // Modo dedicado "Destacar várias linhas…" começa desligado e permite destacar múltiplas linhas seguidas no palco
      const highlightsBefore = await page.locator('#main-preview .deck-code-highlighted').count();
      const codeLine2 = page.locator('#main-preview .deck-code-line').nth(1);
      await codeLine.click();
      assert.equal(await page.locator('#main-preview .deck-code-highlighted').count(), highlightsBefore);
      await codeLine.click({ button: 'right' });
      await codeMenu.waitFor({ state: 'visible' });
      await codeMenu.getByRole('menuitem', { name: /Destacar várias linhas/i }).click();
      await codeMenu.waitFor({ state: 'hidden' });
      assert.equal(await block.locator('.deck-code-frame.is-highlight-mode').count(), 1);
      await codeLine.click();
      assert.equal(await page.locator('#main-preview .deck-code-highlighted').count(), highlightsBefore + 1);
      assert.equal(
        await block.locator('.deck-code-frame.is-highlight-mode').count(),
        1,
        'modo destaque permanece ativo após destacar a 1ª linha',
      );
      await codeLine2.click();
      assert.equal(
        await page.locator('#main-preview .deck-code-highlighted').count(),
        highlightsBefore + 2,
        'permite destacar a 2ª linha sem sair do modo',
      );
      await codeLine2.click();
      assert.equal(
        await page.locator('#main-preview .deck-code-highlighted').count(),
        highlightsBefore + 1,
        'permite remover destaque da 2ª linha no mesmo modo',
      );
      await block.getByRole('button', { name: 'Concluir', exact: true }).click();
      assert.equal(await block.locator('.deck-code-frame.is-highlight-mode').count(), 0);
      await codeLine.click();
      assert.equal(await page.locator('#main-preview .deck-code-highlighted').count(), highlightsBefore + 1);

      // Toggles de visualização no menu: numeração, quebra de linha e compactar/mostrar código
      await codeLine.click({ button: 'right' });
      await codeMenu.waitFor({ state: 'visible' });
      await codeMenu.getByRole('menuitem', { name: 'Mostrar numeração' }).click();
      await codeMenu.waitFor({ state: 'hidden' });
      assert.equal(await page.locator('#main-preview .deck-code-renderer.deck-code-numbered').count(), 1);

      await codeLine.click({ button: 'right' });
      await codeMenu.waitFor({ state: 'visible' });
      await codeMenu.getByRole('menuitem', { name: 'Ativar quebra de linha' }).click();
      await codeMenu.waitFor({ state: 'hidden' });
      assert.equal(await page.locator('#main-preview .deck-code-renderer.deck-code-wrap').count(), 1);

      await codeLine.click({ button: 'right' });
      await codeMenu.waitFor({ state: 'visible' });
      await codeMenu.getByRole('menuitem', { name: 'Compactar código' }).click();
      await codeMenu.waitFor({ state: 'hidden' });
      assert.equal(await page.locator('#main-preview .deck-code-collapsed').isVisible(), true);

      // Janela de execução de código: reposicionamento (drag) e redimensionamento (resize)
      await block.locator('.deck-code-title').click({ button: 'right' });
      await codeMenu.waitFor({ state: 'visible' });
      await codeMenu.getByRole('menuitem', { name: 'Executar código' }).click();
      const runModal = page.locator('dialog.run-code-overlay[open]');
      await runModal.waitFor({ state: 'visible' });
      const initialRunBox = await runModal.boundingBox();
      assert.ok(initialRunBox, 'modal de execução visível');

      // Arrastar pelo cabeçalho
      const runHeaderBox = await runModal.locator('.run-code-header').boundingBox();
      await page.mouse.move(runHeaderBox.x + 120, runHeaderBox.y + runHeaderBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(runHeaderBox.x + 120 - 80, runHeaderBox.y + runHeaderBox.height / 2 - 40, { steps: 4 });
      await page.mouse.up();
      const movedRunBox = await runModal.boundingBox();
      assert.ok(
        movedRunBox.x < initialRunBox.x - 40,
        `esperava x menor ao arrastar (${movedRunBox.x} < ${initialRunBox.x})`,
      );
      assert.ok(
        movedRunBox.y < initialRunBox.y - 20,
        `esperava y menor ao arrastar (${movedRunBox.y} < ${initialRunBox.y})`,
      );

      // Redimensionar pela alça sudeste
      const runResizeSeBox = await runModal.locator('.run-code-resize-handle.borda-se').boundingBox();
      await page.mouse.move(runResizeSeBox.x + runResizeSeBox.width / 2, runResizeSeBox.y + runResizeSeBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(runResizeSeBox.x + 120, runResizeSeBox.y + 80, { steps: 4 });
      await page.mouse.up();
      const resizedRunBox = await runModal.boundingBox();
      assert.ok(
        resizedRunBox.width > movedRunBox.width + 60,
        `esperava largura maior (${resizedRunBox.width} > ${movedRunBox.width})`,
      );
      assert.ok(
        resizedRunBox.height > movedRunBox.height + 40,
        `esperava altura maior (${resizedRunBox.height} > ${movedRunBox.height})`,
      );

      // Cliques rápidos em Aumentar fonte vão além de 200% (até 500%) sem selecionar o texto do botão Executar
      assert.equal((await runModal.locator('.run-code-output-heading').innerText()).trim(), 'Saída');
      const zoomInBtn = runModal.getByRole('button', { name: 'Aumentar fonte', exact: true });
      for (let i = 0; i < 15; i += 1) {
        await zoomInBtn.click({ delay: 5 });
      }
      assert.equal((await runModal.locator('.run-code-zoom-value').innerText()).trim(), '250%');
      assert.equal(await page.evaluate(() => window.getSelection()?.toString() ?? ''), '');

      // Ao executar e exibir o badge de tempo, o rótulo duplicado "Saída" no topo some
      await runModal.getByRole('button', { name: 'Executar', exact: true }).click();
      await runModal.locator('.run-code-status-pill:not(.is-running)').waitFor({ state: 'visible' });
      const headingAfterRun = (await runModal.locator('.run-code-output-heading').innerText()).trim();
      assert.equal(
        headingAfterRun.includes('Saída'),
        false,
        `rótulo duplicado "Saída" deve sumir quando o tempo aparece: "${headingAfterRun}"`,
      );
      assert.equal(headingAfterRun.includes('ms'), true);

      await runModal.getByRole('button', { name: 'Fechar', exact: true }).click();
      await runModal.waitFor({ state: 'hidden' });

      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      await server?.close();
      if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = previous;
      await rm(root, { recursive: true, force: true });
    }
  },
);

test(
  'código: destaque de linhas no palco aparece na tela cheia e menu funciona em tela cheia',
  { timeout: 120000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-codigo-fs-'));
    const previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      await mkdir(join(root, 'projetos/demo'), { recursive: true });
      const fsRecords = [
        { f: 'nuwell/deck/1', v: 3, t: 'Destaque código tela cheia' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'Código' },
          g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['c']] },
        },
        {
          i: 'c',
          T: 'codigo',
          d: {
            titulo: 'exemplo.js',
            linguagem: 'javascript',
            codigo: 'const a = 1;\nconst b = 2;\nconsole.log(a + b);',
            numeracao: true,
          },
        },
      ];
      await writeFile(
        join(root, 'projetos/demo/deck.ndjson'),
        fsRecords.map((x) => JSON.stringify(x)).join('\n') + '\n',
      );
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });

      const block = page.locator('#main-preview [data-block="c"]');
      await block.locator('.deck-code-line').first().waitFor({ state: 'visible' });

      // 1) No palco: entra no modo "Destacar várias linhas…" e destaca linha 1 e linha 2 em sequência.
      await block.locator('.deck-code-menu-trigger').click();
      const stageMenu = page.locator('.deck-code-menu[role="menu"]');
      await stageMenu.waitFor({ state: 'visible' });
      await stageMenu.getByRole('menuitem', { name: /Destacar várias linhas/i }).click();
      await stageMenu.waitFor({ state: 'hidden' });
      const antes = await page.evaluate(() => {
        const el = document.querySelector('#main-preview [data-block="c"] .deck-code-frame');
        window.__codeFrameBefore = el;
        return { hasClass: el?.classList.contains('is-highlight-mode') ?? false };
      });
      await block.locator('.deck-code-line').nth(0).click();
      const depois = await page.evaluate(() => {
        const el = document.querySelector('#main-preview [data-block="c"] .deck-code-frame');
        return {
          sameDomNode: el === window.__codeFrameBefore,
          hasClass: el?.classList.contains('is-highlight-mode') ?? false,
          highlighted: document.querySelectorAll('#main-preview [data-block="c"] .deck-code-highlighted').length,
        };
      });
      assert.deepEqual(
        { antes, depois },
        { antes: { hasClass: true }, depois: { sameDomNode: true, hasClass: true, highlighted: 1 } },
      );
      await block.locator('.deck-code-line').nth(1).click();
      assert.equal(
        await block.locator('.deck-code-highlighted').count(),
        2,
        '2º clique deve destacar a linha 2 no palco',
      );
      await block.locator('.deck-code-line').nth(1).click();
      assert.equal(await block.locator('.deck-code-highlighted').count(), 1);
      await block.getByRole('button', { name: 'Concluir', exact: true }).click();
      assert.equal(await block.locator('.deck-code-frame.is-highlight-mode').count(), 0);

      // 2) Entra em modo tela cheia (#presentation-dialog) e verifica que o destaque do palco aparece.
      await page.getByRole('button', { name: 'Apresentar' }).click();
      const presentDialog = page.locator('#presentation-dialog[open]');
      await presentDialog.waitFor({ state: 'visible' });
      assert.equal(
        await presentDialog.locator('.deck-code-highlighted').count(),
        1,
        'destaque feito no palco deve aparecer no modo tela cheia',
      );

      // 3) No modo tela cheia: abre o menu do bloco de código, entra no modo destaque e destaca a linha 2.
      await presentDialog.locator('.deck-code-menu-trigger').click();
      const presentMenu = presentDialog.locator('.deck-code-menu[role="menu"]');
      await presentMenu.waitFor({ state: 'visible' });
      await presentMenu.getByRole('menuitem', { name: /Destacar várias linhas/i }).click();
      await presentMenu.waitFor({ state: 'hidden' });
      await presentDialog.locator('.deck-code-line').nth(1).click();
      assert.equal(
        await presentDialog.locator('.deck-code-temp-highlighted').count(),
        1,
        'destaque ao clicar deve funcionar dentro do modo tela cheia',
      );

      // 1º Escape sai do modo destaque sem encerrar a apresentação; 2º Escape fecha a tela cheia.
      await page.keyboard.press('Escape');
      assert.equal(await presentDialog.locator('.deck-code-frame.is-highlight-mode').count(), 0);
      await page.keyboard.press('Escape');
      await presentDialog.waitFor({ state: 'hidden' });
      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      await server?.close();
      if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = previous;
      await rm(root, { recursive: true, force: true });
    }
  },
);
