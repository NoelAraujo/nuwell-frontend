// MEMÓRIA: não remover este import. Use npm test -- scripts/tabelaSelecao-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

// A seleção feita na prévia da tabela e a do painel de controles são o MESMO
// estado: clicar numa célula muda "Linha ativa", escolher no painel muda a
// prévia, e "Remover linha" remove a linha que o usuário clicou.
test('estúdio de tabela: prévia e painel compartilham a linha selecionada', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-tabela-selecao-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(root, 'projetos', 'demo', 'deck.ndjson'),
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Tabela' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'TESTE', rodape: '', cantosRetos: false },
          g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['tab']], rolagem: true },
        },
        {
          i: 'tab',
          T: 'tabela',
          d: {
            cabecalhos: ['Região', 'Q1'],
            linhas: [
              ['Região', 'Q1'],
              ['Norte', '1'],
              ['Sul', '2'],
              ['Leste', '3'],
            ],
          },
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
    await page.locator('#main-preview [data-block="tab"]').click({ position: { x: 40, y: 20 } });
    await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
    const dialog = page.locator('dialog.block-studio-reference[open]');
    await dialog.waitFor({ state: 'visible' });
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.ferramentaAtiva = 'structure';
    });
    const linhaNoPainel = dialog.locator('.studio-options-detail select').first();
    await linhaNoPainel.waitFor();

    // prévia → painel
    await dialog.locator('[data-cell-input="3,1"]').click();
    await assert.doesNotReject(
      () =>
        page.waitForFunction(
          () => document.querySelector('dialog[open] .studio-options-detail select')?.value === '3',
          null,
          { timeout: 3000 },
        ),
      'clicar na linha 3 da prévia deveria marcar "Linha ativa" = 3 no painel',
    );

    // painel → prévia
    await linhaNoPainel.selectOption('2');
    await assert.doesNotReject(
      () =>
        page.waitForFunction(
          () => document.querySelector('dialog[open] tr[data-row="2"]')?.classList.contains('is-row-selected'),
          null,
          { timeout: 3000 },
        ),
      'escolher a linha 2 no painel deveria selecioná-la na prévia',
    );

    // a ação age sobre a linha clicada na prévia
    await dialog.locator('[data-cell-input="1,1"]').click();
    await dialog.getByRole('button', { name: 'Remover linha', exact: true }).click();
    const restantes = await page.evaluate(async () => {
      const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
      return sessaoEstudio.rascunho.data.linhas.map((l) => l[0]);
    });
    assert.deepEqual(restantes, ['Região', 'Sul', 'Leste']);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    await rm(root, { recursive: true, force: true });
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
  }
});
