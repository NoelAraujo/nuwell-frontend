// MEMÓRIA: não remover este import. Use npm test -- scripts/annotations-persistence-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { abrir } from '../src/lib/deck/ndjson.ts';

test(
  'anotações: aplicar, autosave, recarregar, cancelar e histórico na aplicação real',
  { timeout: 120000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-annotations-persist-'));
    const previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      const file = join(root, 'projetos/demo/deck.ndjson');
      await mkdir(join(root, 'projetos/demo'), { recursive: true });
      await writeFile(
        file,
        [
          { f: 'nuwell/deck/1', v: 3, t: 'Anotações persistentes' },
          {
            i: 's0000001',
            T: 'slide',
            d: { categoria: 'Teste', rodape: '', cantosRetos: false },
            g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['eq']] },
          },
          { i: 'eq', T: 'equacao', d: { latex: 'x+x=2', legenda: '' } },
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
        executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
      });
      const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const open = async () => {
        await page.evaluate(async () => {
          const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
          estadoEstudio.abrir(1, 'eq');
          estadoEstudio.ferramentaAtiva = 'annotate';
        });
        await page.locator('.eq-annotations-stage .katex').waitFor();
      };
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      await page.locator('#main-preview [data-block="eq"]').waitFor();
      await open();
      await page.getByText('Selecionar pela fonte ou estrutura', { exact: true }).click();
      await page.getByLabel('Fonte LaTeX', { exact: true }).evaluate((el) => {
        el.focus();
        el.setSelectionRange(2, 3);
        el.dispatchEvent(new Event('select', { bubbles: true }));
      });
      await page.getByLabel('Título', { exact: true }).fill('Segunda ocorrência');
      await page.getByRole('button', { name: 'Adicionar comentário', exact: true }).click();
      await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
      await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await page.locator('dialog.block-studio-reference[open]').waitFor({ state: 'detached' });
      let persisted;
      for (let attempt = 0; attempt < 100; attempt++) {
        const result = abrir(await readFile(file, 'utf8'));
        if (result.ok && result.deck.slides[0].blocks[0].data.anotacoesEquacao?.comentarios.length) {
          persisted = result.deck.slides[0].blocks[0].data.anotacoesEquacao;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 80));
      }
      assert.ok(persisted, 'autosave grava o documento no arquivo real');
      assert.deepEqual(persisted.alvos[0].seletor, { tipo: 'trecho', inicio: 2, fim: 3, latex: 'x' });
      assert.equal(persisted.comentarios[0].posicoes, undefined);
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('#main-preview .eq-note').first().waitFor();
      const saved = await readFile(file, 'utf8');
      await open();
      await page.evaluate(async () => {
        const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
        const original = JSON.stringify(sessaoEstudio.rascunho.data.anotacoesEquacao.alvos);
        sessaoEstudio.atualizarDados({ latex: 'x+z=2' });
        if (sessaoEstudio.rascunho.data.anotacoesEquacao.alvos[0].seletor.tipo !== 'pendente')
          throw Error('Termo alterado não virou pendência');
        sessaoEstudio.atualizarDados({ latex: 'x+x=2' });
        if (JSON.stringify(sessaoEstudio.rascunho.data.anotacoesEquacao.alvos) !== original)
          throw Error('Restaurar a fonte não recuperou os alvos de origem');
      });
      await page
        .getByRole('group', { name: 'Composição da anotação', exact: true })
        .getByRole('button', { name: 'Na margem', exact: true })
        .click();
      await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
      assert.equal(await readFile(file, 'utf8'), saved, 'cancelar não grava o rascunho');
      await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const before = editor.paraNDJSON();
        const result = editor.aplicarOperacoes([{ op: 'set', s: 's0000001', i: 'eq', d: { latex: 'a+x+x=2' } }]);
        if (!result.ok) throw Error(result.erro);
        const after = editor.paraNDJSON();
        editor.desfazer();
        if (editor.paraNDJSON() !== before) throw Error('Desfazer não restaurou fonte e anotações');
        editor.refazer();
        if (editor.paraNDJSON() !== after) throw Error('Refazer não restaurou fonte e anotações');
      });
      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      await server?.close();
      await rm(root, { recursive: true, force: true });
      if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = previous;
    }
  },
);
