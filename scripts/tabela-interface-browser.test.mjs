// MEMÓRIA: não remover este import. Execute via npm test -- scripts/tabela-interface-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Tabela' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Dados', rodape: '' },
    g: { base: 'coluna', areas: [['t1']], linhas: [1], colunas: [1] },
  },
  {
    i: 't1',
    T: 'tabela',
    d: {
      cabecalhos: ['Região', 'Q1', 'Q2'],
      linhas: [
        ['Norte', '124', '180'],
        ['Sul', '143', '210'],
        ['Leste', '82', '95'],
      ],
    },
  },
];

async function abrirEstudio(page, slideId, blockId) {
  await page.evaluate(
    async ([s, b]) => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(s, b);
    },
    [slideId, blockId],
  );
  const dialog = page.locator('dialog.generic-studio[open]');
  await dialog.waitFor();
  return dialog;
}

async function ferramenta(page, dialog, id) {
  await page.evaluate(async (id) => {
    const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
    estadoEstudio.modo = 'todas';
    estadoEstudio.ferramentaAtiva = id;
  }, id);
  await dialog.locator(`[data-tool="${id}"] [data-tool-slot]`).waitFor();
}

test(
  'tabela: estúdio ativa heatmap, gráfico multi-série no slide e insere bloco figura ao lado',
  { timeout: 180000 },
  async () => {
    const raiz = await mkdtemp(join(tmpdir(), 'nuwell-tabela-interface-'));
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = raiz;
    let servidor, navegador;
    try {
      await mkdir(join(raiz, 'projetos', 'demo'), { recursive: true });
      await writeFile(
        join(raiz, 'projetos', 'demo', 'deck.ndjson'),
        registros.map((r) => JSON.stringify(r)).join('\n') + '\n',
      );
      servidor = await createServer({ logLevel: 'error', server: { hmr: false, port: 0, host: '127.0.0.1' } });
      await servidor.listen();
      navegador = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await navegador.newPage({ viewport: { width: 1440, height: 960 } });
      const erros = [];
      page.on('pageerror', (erro) => erros.push(erro.stack || erro.message));
      await page.goto(`http://127.0.0.1:${servidor.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });

      const bloco = page.locator('#main-preview [data-block="t1"]');
      await bloco.locator('.tbl-slide-table').waitFor();
      assert.equal(await bloco.locator('tbody tr').count(), 3);

      const dialog = await abrirEstudio(page, 1, 't1');

      // 1. Ativa Mapa de Calor e legenda
      await ferramenta(page, dialog, 'heatmap');
      await dialog.getByRole('switch', { name: 'Ativar mapa de calor' }).click();
      await dialog.getByRole('switch', { name: 'Mostrar legenda da escala' }).click();
      await dialog.locator('.tbl-heat-title').waitFor();

      // 2. Ativa Gráfico no bloco (modo Tabela + Gráfico) e prepara bloco figura ao lado
      await ferramenta(page, dialog, 'chart');
      await dialog.getByRole('switch', { name: 'Exibir gráfico no bloco' }).click();
      await dialog.locator('.tbl-chart svg').waitFor();
      await dialog.getByRole('button', { name: 'Inserir gráfico como bloco ao lado' }).click();
      await dialog.getByText(/Gráfico preparado para entrar ao lado/).waitFor();

      // 3. Aplica alterações e verifica renderização no slide real
      await dialog.getByRole('button', { name: 'Aplicar' }).click();
      await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });

      // No slide: modo dividido (tabela + gráfico), células com heatmap e novo bloco figura
      await bloco.locator('.tbl-slide-split').waitFor();
      await bloco.locator('.tbl-slide-chart-svg svg').waitFor();
      assert.ok((await bloco.locator('td.tbl-cell-heat').count()) >= 6, 'células numéricas devem ter heatmap');
      await bloco.locator('.tbl-slide-heat-legend').waitFor();

      const figuraDerivada = page.locator('#main-preview [data-block="t1-grafico"]');
      await figuraDerivada.waitFor();
      const imgSrc = await figuraDerivada.locator('img').getAttribute('src');
      assert.ok(imgSrc && imgSrc.startsWith('data:image/svg+xml;base64,'));

      // 4. Clicar no nome da coluna no slide ordena crescente e depois decrescente
      await bloco.locator('th .tbl-slide-sort-btn', { hasText: 'Q1' }).click();
      assert.equal(await bloco.locator('tbody tr').first().locator('td').first().innerText(), 'Leste');
      await bloco.locator('th .tbl-slide-sort-btn', { hasText: 'Q1' }).click();
      assert.equal(await bloco.locator('tbody tr').first().locator('td').first().innerText(), 'Sul');

      // 5. Modo Somente gráfico oculta controles de heatmap; desabilitar gráfico restaura a tabela
      const dialog2 = await abrirEstudio(page, 1, 't1');
      await ferramenta(page, dialog2, 'chart');
      await dialog2.locator('select').first().selectOption('grafico');
      await ferramenta(page, dialog2, 'heatmap');
      await dialog2.getByRole('button', { name: 'Mostrar tabela + gráfico' }).waitFor();
      assert.equal(await dialog2.getByRole('switch', { name: 'Ativar mapa de calor' }).count(), 0);
      await ferramenta(page, dialog2, 'chart');
      await dialog2.getByRole('switch', { name: 'Exibir gráfico no bloco' }).click();
      await dialog2.locator('.tbl-table').waitFor();
      await dialog2.getByRole('button', { name: 'Aplicar' }).click();
      await dialog2.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialog2.waitFor({ state: 'detached' });
      await bloco.locator('.tbl-slide-table').waitFor();
      assert.equal(await bloco.locator('.tbl-slide-chart').count(), 0);

      assert.deepEqual(erros, [], 'não deve haver erros de página');
    } finally {
      if (navegador) await navegador.close();
      if (servidor) await servidor.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
      await rm(raiz, { recursive: true, force: true });
    }
  },
);
