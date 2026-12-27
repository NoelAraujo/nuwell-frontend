// Grupo do estúdio da linha do tempo: rascunho isolado, validação, aplicar, histórico e recarga.
// TEST_CONCURRENCY=1 npm test -- scripts/grupos/diagramas-timeline-estudio.test.mjs
import { readFile } from 'node:fs/promises';
import { criarGrupoIsolado, cenariosDe } from './diagramas-base.mjs';
import { assert } from './grupo.mjs';

const eventosIniciais = [
  { quando: '1969', titulo: 'Pouso na Lua', texto: 'A Apollo 11 chega à Lua.' },
  { quando: '1957', titulo: 'Primeiro satélite' },
  { quando: '1961', titulo: 'Primeiro humano no espaço' },
];
// Espera de propósito: passa o debounce real para provar que o rascunho NÃO chega ao autosave.
const PAUSA_PROVA_ISOLAMENTO_RASCUNHO_MS = 1000;

async function aguardarArquivo(caminho, condicao) {
  for (let tentativa = 0; tentativa < 80; tentativa++) {
    const texto = await readFile(caminho, 'utf8');
    if (condicao(texto)) return texto;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw Error('O autosave temporário não alcançou o conteúdo esperado.');
}

const cenarios = cenariosDe(
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Timeline estúdio temporário' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'HISTÓRIA' },
      g: { base: 'grid-four', colunas: [1, 1, 1, 1], linhas: [1], areas: [['linha', 'vizinho', '.', '.']] },
    },
    { i: 'linha', T: 'timeline', d: { eventos: eventosIniciais } },
    { i: 'vizinho', T: 'texto', d: { texto: 'A corrida espacial em contexto.' } },
    {
      i: 's0000002',
      T: 'slide',
      d: { categoria: 'FIM' },
      g: { base: 'grid-four', colunas: [1], linhas: [1], areas: [['fim']] },
    },
    { i: 'fim', T: 'titulo', d: { titulo: 'Fim' } },
  ],
  ['estudio', 'fimEstudio'],
);
const grupo = criarGrupoIsolado('diagramas-timeline-estudio', cenarios);

grupo.caso(
  'timeline: estúdio mantém rascunho isolado, valida, aplica e restaura com histórico',
  async ({ montar, erros }) => {
    const {
      page,
      arquivo,
      texto: inicial,
    } = await montar(['estudio', 'fimEstudio'], {
      titulo: 'Timeline estúdio temporário',
      viewport: { width: 1440, height: 1000 },
      movimento: 'reduce',
      tempo: 8000,
    });
    const errors = erros;
    await page.locator('#main-preview [data-block="linha"] .timeline').waitFor();
    const atual = () =>
      page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return JSON.parse(JSON.stringify(editor.slides[0].blocks.find((b) => b.id === 'linha').data));
      });
    const rascunho = () =>
      page.evaluate(async () => {
        const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
        return JSON.parse(JSON.stringify(sessaoEstudio.rascunho.data));
      });
    const abrir = async (id = 'linha') => {
      await page.evaluate(async (id) => {
        const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
        if (!estadoEstudio.abrir(1, id)) throw Error('Não abriu o estúdio da linha do tempo.');
      }, id);
      const dialog = page.locator('dialog.block-studio-reference[open]');
      await dialog.waitFor();
      if (!(await dialog.locator('[data-timeline-estudio]').count())) {
        await dialog.locator('.studio-picker-trigger').click();
        await dialog.locator('[data-module-tool="timelineEvents"]').click();
      }
      await dialog.locator('.timeline').waitFor();
      return dialog;
    };
    const tab = async (dialog, nome) => {
      const ferramenta = {
        eventos: 'timelineEvents',
        layout: 'timelineLayout',
        aparencia: 'timelineAppearance',
        apresentacao: 'timelinePresentation',
      }[nome];
      const atual = dialog.locator('.studio-options-detail > .tool');
      if ((await atual.getAttribute('data-tool')) !== ferramenta) {
        await dialog.locator('.studio-picker-trigger').click();
        await dialog.locator(`[data-options-open="${ferramenta}"]`).click();
      }
      assert.equal(await atual.getAttribute('data-tool'), ferramenta);
    };
    const aplicar = async (dialog) => {
      await dialog.getByRole('button', { name: 'Aplicar e fechar', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
    };
    const cancelar = async (dialog) => {
      await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
    };
    // As interações específicas abaixo usam os nomes acessíveis do estúdio.
    let dialog = await abrir();
    assert.equal(await page.locator('dialog[open]').count(), 1, 'configuração permanece em uma única janela');
    for (const vista of ['block', 'slide']) {
      await dialog.locator(`[data-host-view="${vista}"]`).click();
      const largura = () =>
        dialog.locator('.generic-preview-content .deck-slide').evaluate((el) => el.getBoundingClientRect().width);
      const base = await largura();
      await dialog.getByRole('button', { name: /Aumentar zoom|Zoom in/ }).click();
      assert.ok((await largura()) > base * 1.08, 'zoom aumenta o tamanho visível da prévia');
      await dialog.locator('[data-host-fit]').click();
      assert.ok(Math.abs((await largura()) - base) < 2, '100% restaura o tamanho inicial');
    }
    await dialog.locator('[data-host-view="block"]').click();
    const razaoOriginal = await page
      .locator('#main-preview [data-block="linha"] .timeline')
      .evaluate((el) => el.clientWidth / el.clientHeight);
    const razaoPrevia = await dialog.locator('.timeline').evaluate((el) => el.clientWidth / el.clientHeight);
    assert.ok(
      Math.abs(razaoPrevia - razaoOriginal) < 0.06,
      `prévia respeita a proporção da célula real do slide (${razaoPrevia.toFixed(3)} vs. ${razaoOriginal.toFixed(3)})`,
    );
    const medidas = await dialog.locator('[data-timeline-medidas]').getAttribute('data-timeline-medidas');
    assert.match(medidas ?? '', /^[1-9]\d+(\.\d+)?x[1-9]\d+(\.\d+)?$/, 'estúdio recebe medidas da célula real');
    for (const nome of ['eventos', 'layout', 'aparencia', 'apresentacao']) {
      await tab(dialog, nome);
      assert.equal(await page.locator('dialog[open]').count(), 1);
    }
    await tab(dialog, 'eventos');
    await dialog.locator('#timeline-titulo-0').fill('Alteração descartada');
    await page.waitForTimeout(PAUSA_PROVA_ISOLAMENTO_RASCUNHO_MS);
    assert.deepEqual((await atual()).eventos, eventosIniciais);
    assert.equal(await readFile(arquivo, 'utf8'), inicial, 'edição em rascunho não chega ao autosave');
    await cancelar(dialog);
    assert.deepEqual((await atual()).eventos, eventosIniciais);
    assert.equal(await readFile(arquivo, 'utf8'), inicial);

    dialog = await abrir();
    await tab(dialog, 'eventos');
    await dialog.locator('[data-timeline-add]').click();
    await dialog.locator('#timeline-quando-3').waitFor();
    await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
    assert.equal(await dialog.isVisible(), true, 'evento incompleto impede Aplicar');
    assert.deepEqual((await atual()).eventos, eventosIniciais);
    await dialog
      .getByRole('alert')
      .filter({ hasText: /quando|titulo/ })
      .first()
      .waitFor();
    await dialog.locator('#timeline-quando-3').fill('Ano zero');
    await dialog.locator('#timeline-titulo-3').fill('Evento temporário');
    await dialog.locator('.settings-disclosure > summary').filter({ hasText: 'Detalhes do evento' }).click();
    await dialog.locator('#timeline-texto-3').fill('Texto com $x^2$ e \\textbf{ênfase}.');
    await dialog.locator('#timeline-valor-3').fill('0');
    assert.equal((await rascunho()).eventos[3].valor, 0, 'zero numérico é preservado');
    await dialog.getByRole('button', { name: 'Subir evento 4', exact: true }).click();
    assert.equal((await rascunho()).eventos[2].titulo, 'Evento temporário');
    await dialog.getByRole('button', { name: 'Descer evento 3', exact: true }).click();
    assert.equal((await rascunho()).eventos[3].titulo, 'Evento temporário');
    await dialog.getByRole('button', { name: 'Remover evento 4', exact: true }).click();
    assert.deepEqual((await rascunho()).eventos, eventosIniciais);

    await dialog.locator('[data-timeline-toggle-import]').click();
    await dialog.locator('#timeline-colar').fill('1971 | Estação espacial | Texto\nLinha inválida');
    await dialog.locator('[data-timeline-import]').click();
    assert.equal((await rascunho()).eventos.length, 3, 'colar inválido recusa o lote inteiro');
    await dialog
      .getByRole('status')
      .filter({ hasText: /Linha 2/ })
      .waitFor();
    await dialog
      .locator('#timeline-colar')
      .fill('1971 | Estação espacial | Cooperação\n2001 | Nova missão | Texto com $x^2$');
    await dialog.locator('[data-timeline-import]').click();
    assert.deepEqual(
      (await rascunho()).eventos.map((e) => e.quando),
      ['1969', '1957', '1961', '1971', '2001'],
      'colar conserva a ordem explícita',
    );
    await dialog.locator('[data-timeline-sort]').click();
    assert.deepEqual(
      (await rascunho()).eventos.map((e) => e.quando),
      ['1957', '1961', '1969', '1971', '2001'],
    );
    await dialog.getByRole('button', { name: 'Editar evento 1', exact: true }).click();
    await dialog.locator('#timeline-titulo-0').fill('Sputnik salvo');

    await tab(dialog, 'layout');
    await dialog
      .getByRole('group', { name: 'Orientação' })
      .getByRole('button', { name: 'Vertical', exact: true })
      .click();
    await dialog
      .getByRole('group', { name: 'Espaçamento' })
      .getByRole('button', { name: 'Proporcional', exact: true })
      .click();
    await tab(dialog, 'eventos');
    await dialog.locator('#timeline-quando-0').fill('Sem data numérica');
    await dialog
      .getByRole('status')
      .filter({ hasText: /Sem datas numéricas|Alguns eventos não têm data numérica/ })
      .waitFor();
    await dialog.locator('#timeline-quando-0').fill('1957');
    await tab(dialog, 'layout');
    await dialog.locator('#timeline-detalhe').click();
    await dialog
      .getByRole('status')
      .filter({ hasText: /A célula real não comporta todos os títulos/ })
      .waitFor();
    assert.equal(await dialog.locator('.timeline').getAttribute('data-timeline-orientacao'), 'vertical');
    await tab(dialog, 'aparencia');
    await dialog.getByRole('group', { name: 'Marcador' }).getByRole('button', { name: 'Losango', exact: true }).click();
    const cores = dialog.locator('.shared-color-control').locator('[data-color-control-value]');
    await cores.nth(0).click();
    assert.equal((await rascunho()).cor, 'var(--harmonia-annotation-0)');
    await cores.nth(1).click();
    assert.equal((await rascunho()).cor, 'var(--harmonia-annotation-1)');
    assert.match(await dialog.locator('.studio-color-hex').textContent(), /^#[0-9A-F]{6}$/);
    await tab(dialog, 'apresentacao');
    await dialog
      .getByRole('group', { name: 'Avanço dos eventos' })
      .getByRole('button', { name: 'Revelar um a um', exact: true })
      .click();
    await dialog.locator('#timeline-destaque-slider').evaluate((slider) => {
      slider.value = '2';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await dialog.locator('.timeline [data-timeline-evento="1"]').click();
    assert.equal(
      await dialog.locator('.timeline').getAttribute('data-timeline-selecionado'),
      '1',
      'clique na prévia seleciona evento',
    );
    assert.equal(
      await dialog.locator('.studio-options-detail > .tool').getAttribute('data-tool'),
      'timelineEvents',
      'clique na prévia abre Eventos para editar o marco',
    );
    assert.equal((await rascunho()).destaque, 2, 'seleção da prévia não muda destaque persistente');
    assert.deepEqual((await atual()).eventos, eventosIniciais, 'todas as abas editam só o rascunho');
    await aplicar(dialog);
    const salvo = await atual();
    assert.deepEqual(
      salvo.eventos.map((e) => e.quando),
      ['1957', '1961', '1969', '1971', '2001'],
    );
    assert.equal(salvo.eventos[0].titulo, 'Sputnik salvo');
    assert.equal(salvo.orientacao, 'vertical');
    assert.equal(salvo.escala, 'proporcional');
    assert.equal(salvo.detalhe, false);
    assert.equal(salvo.marcador, 'losango');
    assert.equal(salvo.cor, 'var(--harmonia-annotation-1)');
    assert.equal(salvo.destaque, 2);
    assert.equal(salvo.revelacao, 'um-a-um');
    await aguardarArquivo(arquivo, (texto) => texto.includes('Sputnik salvo'));
    const undo = await page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.desfazer());
    assert.equal(undo, true);
    assert.deepEqual((await atual()).eventos, eventosIniciais, 'Aplicar cria uma única entrada de histórico');
    const redo = await page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.refazer());
    assert.equal(redo, true);
    assert.deepEqual(await atual(), salvo);
    await aguardarArquivo(arquivo, (texto) => texto.includes('Sputnik salvo'));

    dialog = await abrir();
    await tab(dialog, 'layout');
    await dialog.locator('[data-host-reset]').click();
    assert.equal((await rascunho()).orientacao, 'vertical', 'Redefinir restaura a versão aplicada no início da sessão');
    assert.deepEqual(await atual(), salvo, 'Redefinir aguarda confirmação');
    await cancelar(dialog);
    assert.deepEqual(await atual(), salvo);
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#main-preview .timeline').waitFor();
    assert.deepEqual(await atual(), salvo, 'reabrir recupera todos os campos aplicados');

    await page.evaluate(async () => {
      const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
      presentationMotion.setTransition('none');
    });
    await page.locator('#present-trigger').click();
    const player = page.locator('#presentation-dialog[open]');
    const linha = player.locator('.present-flow-live .timeline');
    const esperarEvento = (indice) =>
      linha.locator(`.evento.atual[aria-label^="${salvo.eventos[indice].quando}"]`).waitFor();
    await esperarEvento(0);
    assert.equal(await linha.locator('.evento').count(), 1);
    await page.keyboard.press('ArrowRight');
    await esperarEvento(1);
    await linha.locator('[data-timeline-evento="0"]').click();
    await esperarEvento(0);
    await page.keyboard.press('ArrowRight');
    await esperarEvento(1);
    await player.focus();
    for (let indice = 2; indice < salvo.eventos.length; indice++) {
      await page.keyboard.press('ArrowRight');
      await esperarEvento(indice);
    }
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await player.locator('.present-flow-live').getByText('Fim', { exact: true }).waitFor();
    await page.keyboard.press('ArrowLeft');
    await esperarEvento(salvo.destaque);
    await player.evaluate((el) => el.close());
    await player.waitFor({ state: 'hidden' });

    await page.setViewportSize({ width: 390, height: 844 });
    dialog = await abrir();
    await tab(dialog, 'eventos');
    await dialog.locator('.studio-picker-trigger').press('Enter');
    await dialog.locator('[data-options-open="timelineLayout"]').press('Enter');
    await dialog.getByRole('group', { name: 'Orientação' }).waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
      'janela cabe no viewport móvel',
    );
    await cancelar(dialog);
    await page.setViewportSize({ width: 1440, height: 1000 });

    dialog = await abrir();
    await tab(dialog, 'eventos');
    for (let quantidade = 5; quantidade > 0; quantidade--)
      await dialog.getByRole('button', { name: `Remover evento ${quantidade}`, exact: true }).click();
    assert.deepEqual((await rascunho()).eventos, []);
    assert.equal((await rascunho()).destaque ?? 0, 0, 'lista vazia restaura destaque válido');
    await aplicar(dialog);
    await aguardarArquivo(arquivo, (texto) => !texto.includes('Sputnik salvo'));
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#main-preview .timeline').getByText('Adicionar eventos').waitFor();
    dialog = await abrir();
    await tab(dialog, 'eventos');
    await dialog.locator('[data-timeline-add]').click();
    await dialog.locator('#timeline-quando-0').fill('2026');
    await dialog.locator('#timeline-titulo-0').fill('Novo começo');
    await aplicar(dialog);
    assert.equal((await atual()).eventos[0].titulo, 'Novo começo', 'estado vazio pode ser reeditado e aplicado');
    await page.locator('#slide-inserir-trigger').click();
    // A inserção hoje é pelo catálogo: escolhe o tipo e clica numa área vazia do slide.
    const catalogo = page.getByRole('dialog', { name: 'Catálogo de blocos' });
    await catalogo.getByRole('textbox', { name: 'Buscar bloco' }).fill('Linha do tempo');
    await catalogo.getByRole('button', { name: /^Linha do tempo/ }).click();
    const conteudo = page.locator('#main-preview .deck-content');
    const caixa = await conteudo.boundingBox();
    await conteudo.click({ position: { x: caixa.width * 0.75, y: caixa.height * 0.5 } });
    await page.locator('#main-preview .timeline').nth(1).waitFor();
    const novoBloco = page.locator('#main-preview [data-block-type="timeline"]:not([data-block="linha"])');
    const novoId = await novoBloco.getAttribute('data-block');
    dialog = await abrir(novoId);
    await tab(dialog, 'eventos');
    await dialog.locator('#timeline-titulo-0').fill('Evento inserido pelo menu');
    await aplicar(dialog);
    await aguardarArquivo(arquivo, (texto) => texto.includes('Evento inserido pelo menu'));
    await page.reload({ waitUntil: 'networkidle' });
    await novoBloco.locator('.evento[aria-label$="Evento inserido pelo menu"]').waitFor({ state: 'attached' });
    const totalSlides = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.slides.length;
    });
    assert.equal(totalSlides, 2, 'inserir e reabrir o bloco preserva os slides');
    assert.deepEqual(errors, []);
  },
);
