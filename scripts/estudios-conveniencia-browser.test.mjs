// MEMÓRIA: não remover este import. Use npm test -- scripts/estudios-conveniencia-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

// Um slide por conveniência do estúdio: gráfico de equação com prévia, Aplicar sem
// fechar, "Editar pergunta"/"Substituir imagem" e ordenação de tabela persistida.
const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Conveniência dos estúdios' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'TESTE', rodape: '' },
    g: {
      base: 'coluna',
      areas: [['eq'], ['t1'], ['at1'], ['fig1']],
      linhas: [1, 1, 1, 1],
      colunas: [1],
      rolagem: true,
    },
  },
  {
    i: 'eq',
    T: 'equacao',
    d: { latex: 'y=x^2', legenda: 'Parábola', grafico: { ativo: true, xMin: -2, xMax: 2 } },
  },
  {
    i: 't1',
    T: 'tabela',
    d: {
      cabecalhos: ['Região', 'Q1'],
      linhas: [
        ['Norte', '124'],
        ['Sul', '143'],
        ['Leste', '82'],
      ],
    },
  },
  {
    i: 'at1',
    T: 'atividade',
    d: {
      modalidade: 'quiz',
      pergunta: 'Qual é a derivada de $x^2$?',
      opcoes: ['2x', 'x', 'x^3'],
      indiceCorreto: 0,
    },
  },
  { i: 'fig1', T: 'figura', d: { tipo: 'imagem', imagem: '', alt: 'Gráfico pendente', legenda: '' } },
];

const abrir = (page, blockId) =>
  page.evaluate(
    async ([s, b]) => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(s, b);
    },
    [1, blockId],
  );

const dadosDoBloco = (page, blockId) =>
  page.evaluate(async (id) => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    return editor.slides[0].blocks.find((bloco) => bloco.id === id)?.data;
  }, blockId);

test(
  'estúdios: prévia de gráfico, Aplicar sem fechar, editar pergunta, substituir imagem e ordenar tabela',
  { timeout: 180000 },
  async () => {
    const raiz = await mkdtemp(join(tmpdir(), 'nuwell-estudios-conveniencia-'));
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = raiz;
    let servidor;
    let navegador;
    try {
      await mkdir(join(raiz, 'projetos', 'demo'), { recursive: true });
      await writeFile(
        join(raiz, 'projetos', 'demo', 'deck.ndjson'),
        registros.map((registro) => JSON.stringify(registro)).join('\n') + '\n',
      );
      servidor = await createServer({
        logLevel: 'error',
        cacheDir: join(raiz, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await servidor.listen();
      navegador = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await navegador.newPage({ viewport: { width: 1440, height: 1000 } });
      const erros = [];
      page.on('pageerror', (erro) => erros.push(erro.stack || erro.message));
      await page.goto(`http://127.0.0.1:${servidor.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      await page.locator('.filmstrip .deck-slide').first().waitFor();
      await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });

      // A3: o estúdio de equação mostra o gráfico ativo, com o Aplicar liberado.
      await abrir(page, 'eq');
      const dialogoEq = page.locator('dialog.generic-studio[open]');
      await dialogoEq.waitFor();
      await dialogoEq.locator('.eq-plot .equation-visualization-canvas').waitFor({ state: 'attached', timeout: 30000 });
      const pronto = await aguardarCondicao(
        page,
        async () => {
          const { uiEquacao } = await import('/src/lib/block-studio/equacao/ui.svelte.ts');
          return uiEquacao.pronto;
        },
        undefined,
        { timeout: 30000, mensagem: 'o gráfico da equação não terminou na prévia do estúdio' },
      );
      assert.equal(pronto, true);
      assert.equal(await dialogoEq.getByRole('button', { name: 'Aplicar', exact: true }).isEnabled(), true);
      await dialogoEq.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialogoEq.waitFor({ state: 'detached' });

      // B6: Aplicar mantém a janela aberta, confirma e aceita um segundo Aplicar; Cancelar fecha.
      await abrir(page, 't1');
      const dialogoTabela = page.locator('dialog.generic-studio[open]');
      await dialogoTabela.waitFor();
      await page.evaluate(async () => {
        const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
        sessaoEstudio.atualizarDados({ cabecalhos: ['Região', 'Q1 (a)'] });
      });
      await dialogoTabela.getByRole('button', { name: 'Aplicar', exact: true }).click();
      await dialogoTabela.waitFor({ state: 'visible' });
      await dialogoTabela.getByText(/Alterações aplicadas/).waitFor();
      await page.evaluate(async () => {
        const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
        sessaoEstudio.atualizarDados({ cabecalhos: ['Região', 'Q1 (b)'] });
      });
      await dialogoTabela.getByRole('button', { name: 'Aplicar', exact: true }).click();
      await dialogoTabela.getByText(/Alterações aplicadas/).waitFor();
      assert.equal((await dadosDoBloco(page, 't1')).cabecalhos[1], 'Q1 (b)', 'o segundo Aplicar precisa gravar');
      await dialogoTabela.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialogoTabela.waitFor({ state: 'detached' });
      assert.equal(
        (await dadosDoBloco(page, 't1')).cabecalhos[1],
        'Q1 (b)',
        'Cancelar depois de Aplicar não desfaz o que foi gravado',
      );

      // "Aplicar e fechar" grava e fecha na mesma ação.
      await abrir(page, 't1');
      const dialogoFechar = page.locator('dialog.generic-studio[open]');
      await dialogoFechar.waitFor();
      await page.evaluate(async () => {
        const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
        sessaoEstudio.atualizarDados({ cabecalhos: ['Região', 'Q1 (c)'] });
      });
      await dialogoFechar.getByRole('button', { name: 'Aplicar e fechar', exact: true }).click();
      await dialogoFechar.waitFor({ state: 'detached' });
      assert.equal((await dadosDoBloco(page, 't1')).cabecalhos[1], 'Q1 (c)', 'Aplicar e fechar grava');

      // B12a: "Editar pergunta" abre o estúdio já no conteúdo da atividade.
      const blocoAtividade = page.locator('#main-preview [data-block="at1"]');
      await blocoAtividade.click({ position: { x: 20, y: 20 } });
      await page.getByRole('button', { name: 'Editar pergunta', exact: true }).click();
      const dialogoAtividade = page.locator('dialog.generic-studio[open]');
      await dialogoAtividade.waitFor();
      await dialogoAtividade.locator('[data-tool="activityContent"]').waitFor();
      assert.match(await dialogoAtividade.locator('[data-tool="activityContent"]').innerText(), /Enunciado|Conteúdo/i);
      await dialogoAtividade.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialogoAtividade.waitFor({ state: 'detached' });

      // B12b: o selo "Substituir imagem" abre o estúdio de figura já no modo de troca.
      const selo = page.locator('.main-preview [data-block="fig1"] .figure-placeholder-badge');
      await selo.waitFor();
      assert.equal(await selo.evaluate((el) => el.tagName), 'BUTTON', 'o selo precisa ser uma ação de verdade');
      await selo.click();
      const dialogoFigura = page.locator('dialog.block-studio--figure[open]');
      try {
        await dialogoFigura.waitFor({ timeout: 30000 });
      } catch (erro) {
        throw new Error(`${erro.message}\npageerrors: ${JSON.stringify(erros)}`, { cause: erro });
      }
      await dialogoFigura.locator('[data-figure-file]').waitFor({ state: 'visible', timeout: 30000 });
      await dialogoFigura.locator('[data-figure-close]').last().click();
      await dialogoFigura.waitFor({ state: 'detached' });

      // B12c: "Aplicar esta ordem aos dados" no cabeçalho persiste a ordem no deck.
      await abrir(page, 't1');
      const dialogoOrdenar = page.locator('dialog.generic-studio[open]');
      await dialogoOrdenar.waitFor();
      await dialogoOrdenar.locator('.tbl-sheet-col-head').nth(1).locator('button').click();
      await dialogoOrdenar.getByRole('menuitem', { name: 'Aplicar esta ordem aos dados' }).click();
      await dialogoOrdenar.getByRole('button', { name: 'Aplicar', exact: true }).click();
      await dialogoOrdenar.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialogoOrdenar.waitFor({ state: 'detached' });
      const linhas = (await dadosDoBloco(page, 't1')).linhas.map((linha) => linha[0]);
      assert.deepEqual(linhas, ['Leste', 'Norte', 'Sul'], 'a ordem aplicada pelo cabeçalho precisa chegar ao deck');

      assert.deepEqual(erros, [], 'não deve haver erros de página');
    } finally {
      await navegador?.close();
      await servidor?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
      await rm(raiz, { recursive: true, force: true });
    }
  },
);
