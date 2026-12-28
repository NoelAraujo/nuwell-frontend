// Caso do grupo palco (veio de scripts/annotations-persistence-browser.test.mjs).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { abrir } from '../../src/lib/deck/ndjson.ts';

export const cenarios = {
  anotacoes: {
    d: { categoria: 'Teste', rodape: '', cantosRetos: false },
    g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['eq']] },
    blocos: [{ i: 'eq', T: 'equacao', d: { latex: 'x+x=2', legenda: '' } }],
  },
};

export function registrar(caso, grupo) {
  caso('anotações: aplicar, autosave, recarregar, cancelar e histórico na aplicação real', async ({ carregar }) => {
    const { page, slide, indice, irParaOSlide } = await carregar('anotacoes', {
      viewport: { width: 1440, height: 960 },
    });
    const file = grupo.arquivo;
    const errors = grupo.erros;
    const open = async () => {
      await page.evaluate(async (slide) => {
        const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
        estadoEstudio.abrir(slide, 'eq');
        estadoEstudio.ferramentaAtiva = 'annotate';
      }, slide);
      await page.locator('.eq-annotations-stage .katex').waitFor();
    };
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
      if (result.ok && result.deck.slides[indice].blocks[0].data.anotacoesEquacao?.comentarios.length) {
        persisted = result.deck.slides[indice].blocks[0].data.anotacoesEquacao;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    assert.ok(persisted, 'autosave grava o documento no arquivo real');
    assert.deepEqual(persisted.alvos[0].seletor, { tipo: 'trecho', inicio: 2, fim: 3, latex: 'x' });
    assert.equal(persisted.comentarios[0].posicoes, undefined);
    await page.reload({ waitUntil: 'networkidle' });
    await irParaOSlide();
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
    await page.evaluate(
      async (s) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const before = editor.paraNDJSON();
        const result = editor.aplicarOperacoes([{ op: 'set', s, i: 'eq', d: { latex: 'a+x+x=2' } }]);
        if (!result.ok) throw Error(result.erro);
        const after = editor.paraNDJSON();
        editor.desfazer();
        if (editor.paraNDJSON() !== before) throw Error('Desfazer não restaurou fonte e anotações');
        editor.refazer();
        if (editor.paraNDJSON() !== after) throw Error('Refazer não restaurou fonte e anotações');
      },
      `s${String(indice + 1).padStart(7, '0')}`,
    );
    assert.deepEqual(errors, []);
  });
}
