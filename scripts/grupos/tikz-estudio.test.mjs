// TikZ: estúdio de geometria no editor real, um slide por cenário.
// Use: TEST_CONCURRENCY=1 npm test -- scripts/grupos/tikz-estudio.test.mjs
import { mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrir as abrirNdjson } from '../../src/lib/deck/ndjson.ts';
import { criarGrupo, assert } from './grupo.mjs';

const root = new URL('../../', import.meta.url).pathname;
const capturas = process.env.TIKZ_CAPTURAS || join(tmpdir(), 'tikz-estudio-capturas');
const source2d = String.raw`\begin{tikzpicture}\draw[blue] (0,0) -- (2,1);\fill (0,0) circle (2pt);\end{tikzpicture}`;
const source3d = String.raw`\begin{tikzpicture}\draw (0,0,0) -- (1,1,1);\end{tikzpicture}`;
const figure2d = {
  versao: 1,
  unidade: 'cm',
  dimensao: 2,
  camera: { posicao: [0, 0, 10], alvo: [0, 0, 0], cima: [0, 1, 0] },
  elementos: [
    {
      id: 'segmento',
      tipo: 'traco',
      nome: 'Segmento',
      papel: 'azul',
      trechos: [
        {
          pontos: [
            [0, 0, 0],
            [2, 1, 0],
          ],
          fechado: false,
        },
      ],
      traco: true,
      peso: 1,
      tracejado: 'solido',
      setaInicio: false,
      setaFim: false,
      preenchimento: null,
      opacidade: 1,
    },
    { id: 'origem', tipo: 'ponto', nome: 'Origem', papel: 'vermelho', pos: [0, 0, 0], tamanho: 2 },
  ],
};

const data = (id, tikz, extra = {}) => ({
  tipo: 'imagem',
  imagem: '',
  alt: id,
  legenda: '',
  tikz,
  tikzBibliotecas: ['arrows.meta'],
  opcoesLatex: 'scale=1.2, line width=0.8pt',
  ...extra,
});
const d = { categoria: 'Teste', rodape: '', cantosRetos: false };
const grupo = criarGrupo('tikz-estudio', {
  // Primeiro do deck: as asserções usam o slide 0 / número 1.
  estudio: {
    d,
    blocos: [
      { i: 'fig2d', T: 'figura', d: data('fig2d', source2d) },
      { i: 'fig3d', T: 'figura', d: data('fig3d', source3d) },
      { i: 'existing', T: 'figura', d: data('existing', source2d, { figuraModelo: figure2d, tikzMotor: 'tex' }) },
      {
        i: 'fallback',
        T: 'figura',
        d: data('fallback', String.raw`\begin{circuitikz}\draw (0,0) to[R] (2,0);\end{circuitikz}`, {
          tikzMotor: 'tex',
        }),
      },
    ],
  },
});

grupo.caso('estúdio TikZ edita geometria no diálogo real e preserva o documento', async (g) => {
  const page = await g.abrir('estudio');
  const errors = g.erros;
  // No lugar do fixture com BlockStudioDialog: o diálogo do próprio editor e um botão que o abre.
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
    const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
    Object.assign(window, { editor, studio: estadoEstudio, session: sessaoEstudio });
    window.openStudio = async (id) => {
      estadoEstudio.abrir(1, id);
      await new Promise(requestAnimationFrame);
    };
    window.block = (id) => editor.slides[0]?.blocks.find((b) => b.id === id);
    const botao = document.createElement('button');
    botao.id = 'open-fixture';
    botao.type = 'button';
    botao.textContent = 'Abrir figura fixture';
    botao.style.cssText = 'position:fixed;left:0;bottom:0;z-index:2147483647';
    botao.onclick = () => window.openStudio('fig2d');
    document.body.append(botao);
  });
  try {
    await mkdir(capturas, { recursive: true });
    const open = async (id) => {
      if (id === 'fig2d' && !(await page.locator('dialog.tikz-studio[open]').count()))
        await page.locator('#open-fixture').click();
      else await page.evaluate((id) => window.openStudio(id), id);
      await page.locator('dialog.tikz-studio[open]').waitFor();
    };
    const dialog = page.locator('dialog.tikz-studio[open]');
    const studio = page.locator('dialog.tikz-studio[open]');
    // Recompilar pelo painel de código refaz a figura do TikZ e descarta o modelo de geometria.
    const recompilarDoCodigo = async () => {
      await studio.getByRole('button', { name: /^Código/ }).click();
      await studio.getByRole('button', { name: 'Salvar código e compilar', exact: true }).click();
    };
    const model = async () =>
      page.evaluate(() => JSON.parse(JSON.stringify(window.session.rascunho.data.figuraModelo ?? null)));
    const localFigure = async () =>
      page.evaluate(() => JSON.parse(JSON.stringify(window.session.rascunho.data.figuraModelo ?? null)));
    const deckData = async (id) => page.evaluate((id) => JSON.parse(JSON.stringify(window.block(id).data)), id);
    const waitForModel = () => page.waitForFunction(() => Boolean(window.session.rascunho.data.figuraModelo));
    // Opening exposes the editor but must not materialize a model in the deck.
    await open('fig2d');
    await page.locator('.tikz-elements li button').first().waitFor();
    await studio.locator('.tikz-editor-viewport img').waitFor();
    assert.equal(
      await studio.locator('.tikz-editor-viewport').count(),
      1,
      'TikZ renders inside the real editing viewport',
    );
    await studio.screenshot({ path: join(capturas, 'tikz-estudio-desktop.png') });
    assert.equal(await page.evaluate(() => window.block('fig2d').data.figuraModelo ?? null), null);
    assert.equal(await model(), null, 'opening does not materialize a model');
    await studio.locator('.tikz-elements li button').first().click();
    const color = studio.getByLabel('Cor', { exact: true });
    assert.equal(await color.inputValue(), 'azul');
    await color.selectOption('vermelho');
    await waitForModel();
    assert.equal((await localFigure()).elementos[0].papel, 'vermelho');
    assert.equal((await deckData('fig2d')).figuraModelo, undefined, 'edits remain local until Apply');
    const undo = studio.getByRole('button', { name: 'Desfazer', exact: true });
    const redo = studio.getByRole('button', { name: 'Refazer', exact: true });
    await undo.click();
    assert.equal(await model(), null, 'undo restores the source-only state');
    await redo.click();
    assert.equal((await localFigure()).elementos[0].papel, 'vermelho');
    const geometryBeforeMove = await localFigure();
    await studio.locator('.tikz-editor-viewport').focus();
    await page.keyboard.press('ArrowRight');
    const geometryAfterMove = await localFigure();
    assert.notDeepEqual(geometryAfterMove, geometryBeforeMove, 'keyboard moves the selected geometry');
    // Real 2D mouse drag: many pointer moves are exactly one history step.
    const antesArraste = await localFigure();
    await studio.getByRole('button', { name: 'Desfazer', exact: true }).click();
    await studio.getByRole('button', { name: 'Desfazer', exact: true }).click();
    assert.equal(await model(), null, 'undo twice (keyboard, colour) returns to the source-only state');
    await studio.locator('.tikz-elements li button').first().click();
    const caixa = await studio.locator('.tikz-editor-selection rect').boundingBox();
    assert.ok(caixa);
    await studio.locator('.tikz-editor-selection').waitFor({ state: 'attached' });
    const inicio = { x: caixa.x + caixa.width / 2, y: caixa.y + caixa.height / 2 };
    const antesCru = await page.evaluate(() =>
      JSON.parse(JSON.stringify(window.session.rascunho.data.figuraModelo ?? null)),
    );
    assert.equal(antesCru, null, 'selecting alone does not create the model');
    await page.mouse.move(inicio.x, inicio.y);
    await page.mouse.down();
    await page.mouse.move(inicio.x + 60, inicio.y - 30, { steps: 12 });
    await page.mouse.up();
    await waitForModel();
    const depoisArraste = await localFigure();
    const [p0, p1] = [antesArraste.elementos[0].trechos[0].pontos[0], depoisArraste.elementos[0].trechos[0].pontos[0]];
    assert.ok(p1[0] > p0[0] + 0.1 && p1[1] > p0[1] + 0.1, `mouse drag moved the segment right and up (${p0} -> ${p1})`);
    assert.deepEqual(depoisArraste.elementos[1], antesArraste.elementos[1], 'unselected elements stay put');
    await studio.getByRole('button', { name: 'Desfazer', exact: true }).click();
    assert.equal(await model(), null, 'one undo reverts the whole drag');
    await studio.getByRole('button', { name: 'Refazer', exact: true }).click();
    assert.deepEqual(await localFigure(), depoisArraste, 'one redo reapplies the whole drag');
    assert.equal(await studio.getByRole('button', { name: 'Refazer', exact: true }).isDisabled(), true);
    // Multi-selection, similar styles and deletion through the real controls.
    const itens = studio.locator('.tikz-elements li button');
    await itens.nth(1).click({ modifiers: ['Shift'] });
    assert.equal(
      await studio.locator('.tikz-elements li button[aria-pressed=true]').count(),
      2,
      'shift-click adds to the selection',
    );
    await studio.getByRole('button', { name: 'Excluir seleção', exact: true }).click();
    assert.equal((await localFigure()).elementos.length, 0, 'delete removes the whole selection');
    await studio.getByRole('button', { name: 'Desfazer', exact: true }).click();
    assert.equal((await localFigure()).elementos.length, 2, 'undo restores deleted elements');
    await itens.nth(0).click();
    await studio.getByRole('button', { name: 'Selecionar semelhantes', exact: true }).click();
    assert.equal(
      await studio.locator('.tikz-elements li button[aria-pressed=true]').count(),
      1,
      'similar selection keeps only same-style elements',
    );
    await studio.locator('.tikz-editor-viewport').focus();
    await page.keyboard.press('Control+Z');
    assert.equal(await model(), null, 'Ctrl+Z acts on the open studio (undoes the drag)');
    await page.keyboard.press('Control+Shift+Z');
    assert.deepEqual(await localFigure(), depoisArraste, 'Ctrl+Shift+Z redoes inside the studio');
    await studio.getByRole('button', { name: /^Código/ }).click();
    assert.equal(await studio.getByLabel('Código TikZ').inputValue(), source2d);
    assert.equal(await studio.getByLabel('Bibliotecas TikZ, separadas por vírgula').inputValue(), 'arrows.meta');
    assert.equal(await studio.getByLabel('Opções LaTeX').inputValue(), 'scale=1.2, line width=0.8pt');
    await studio.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      'open-fixture',
      'closing restores focus to the element that opened the dialog',
    );
    assert.equal(
      await page.evaluate(() => window.block('fig2d').data.figuraModelo ?? null),
      null,
      'cancel does not alter the deck block',
    );

    await open('fig2d');
    await page.locator('.tikz-elements li button').first().waitFor();
    await studio.locator('.tikz-elements li button').first().click();
    await studio.getByLabel('Cor', { exact: true }).selectOption('vermelho');
    await waitForModel();
    await studio.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    const applied = await deckData('fig2d');
    assert.equal(applied.figuraModelo.dimensao, 2);
    assert.equal(applied.figuraModelo.elementos[0].papel, 'vermelho');
    assert.equal(applied.tikz, source2d);
    assert.deepEqual(applied.tikzBibliotecas, ['arrows.meta']);
    assert.equal(applied.opcoesLatex, 'scale=1.2, line width=0.8pt');
    const appliedNdjson = await page.evaluate(() => window.editor.paraNDJSON());
    const parsedApplied = abrirNdjson(appliedNdjson);
    assert.equal(parsedApplied.ok, true, parsedApplied.ok ? '' : parsedApplied.erro);
    assert.deepEqual(
      parsedApplied.deck.slides[0].blocks.find((b) => b.id === 'fig2d').data.figuraModelo,
      applied.figuraModelo,
    );
    await page.evaluate(() => window.editor.desfazer());
    assert.equal((await deckData('fig2d')).figuraModelo, undefined, 'editor undo restores original source-only block');
    await page.evaluate(() => window.editor.refazer());
    assert.deepEqual(
      (await deckData('fig2d')).figuraModelo,
      applied.figuraModelo,
      'editor redo restores applied geometry',
    );
    await page.evaluate((ndjson) => window.editor.abrirNDJSON(ndjson), appliedNdjson);
    assert.deepEqual(
      (await deckData('fig2d')).figuraModelo,
      applied.figuraModelo,
      'reopening NDJSON preserves the model',
    );

    const duplicateId = await page.evaluate(() => window.editor.duplicateBlock('fig2d'));
    assert.ok(duplicateId);
    assert.deepEqual(await deckData(duplicateId), applied, 'duplicated block starts as a deep copy');
    await page.evaluate((id) => window.openStudio(id), duplicateId);
    await studio.waitFor();
    await studio.locator('.tikz-elements li button').first().click();
    await studio.getByLabel('Cor', { exact: true }).selectOption('verde');
    await waitForModel();
    await recompilarDoCodigo();
    await studio.getByRole('button', { name: 'Desfazer', exact: true }).click();
    assert.equal(
      (await model()).elementos[0].papel,
      'verde',
      'undo after returning to source restores the geometry view',
    );
    await studio.getByRole('button', { name: 'Refazer', exact: true }).click();
    assert.equal(await model(), null, 'redo returns to source and removes the draft geometry');
    await studio.getByLabel('Código TikZ', { exact: true }).waitFor();
    await studio.getByRole('button', { name: 'Desfazer', exact: true }).click();
    assert.equal((await model()).elementos[0].papel, 'verde', 'undo restores the geometry again');
    await studio.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(
      (await deckData('fig2d')).figuraModelo.elementos[0].papel,
      'vermelho',
      'editing a copy does not mutate the original',
    );
    assert.equal((await deckData(duplicateId)).figuraModelo.elementos[0].papel, 'verde');
    const duplicatedNdjson = abrirNdjson(await page.evaluate(() => window.editor.paraNDJSON()));
    assert.equal(duplicatedNdjson.ok, true, duplicatedNdjson.ok ? '' : duplicatedNdjson.erro);
    assert.equal(
      duplicatedNdjson.deck.slides[0].blocks.find((b) => b.id === duplicateId).data.figuraModelo.elementos[0].papel,
      'verde',
    );

    await open('existing');
    await studio.locator('.tikz-elements li button').first().waitFor();
    assert.equal((await model()).dimensao, 2, 'a stored model stays editable even when its source selects TeX');
    await studio.locator('.tikz-elements li button').first().click();
    await studio.getByLabel('Cor', { exact: true }).selectOption('verde');
    await waitForModel();
    await studio.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal((await deckData('existing')).tikzMotor, 'tex');
    assert.equal((await deckData('existing')).tikz, source2d);
    assert.equal((await deckData('existing')).figuraModelo.elementos[0].papel, 'verde');
    // Recompiling from the code removes the model on Apply, can be undone in the deck, and Cancel keeps it.
    await open('existing');
    await studio.locator('.tikz-elements li button').first().waitFor();
    await recompilarDoCodigo();
    await studio.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(
      (await deckData('existing')).figuraModelo.elementos[0].papel,
      'verde',
      'cancel keeps the previous model',
    );
    await open('existing');
    await studio.locator('.tikz-elements li button').first().waitFor();
    await recompilarDoCodigo();
    await studio.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(
      (await deckData('existing')).figuraModelo,
      undefined,
      'applying after recompiling from the code removes the model',
    );
    await page.evaluate(() => window.editor.desfazer());
    assert.equal(
      (await deckData('existing')).figuraModelo.elementos[0].papel,
      'verde',
      'deck undo restores the removed model',
    );

    await open('fig3d');
    await studio.locator('.tikz-elements li button').first().waitFor();
    await studio.locator('.tikz-elements li button').first().click();
    await studio.getByLabel('Cor', { exact: true }).selectOption('ciano');
    await waitForModel();
    assert.equal((await model()).dimensao, 3, 'source TikZ compiles to editable 3D geometry');
    await page.setViewportSize({ width: 390, height: 844 });
    await studio.screenshot({ path: join(capturas, 'tikz-estudio-mobile.png') });
    await page.setViewportSize({ width: 1440, height: 960 });
    const cameraBefore = (await model()).camera;
    await studio.getByRole('button', { name: 'Girar vista', exact: true }).click();
    const canvasBox = await studio.locator('.tikz-editor-viewport').boundingBox();
    assert.ok(canvasBox);
    await page.mouse.move(canvasBox.x + canvasBox.width * 0.6, canvasBox.y + canvasBox.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(canvasBox.x + canvasBox.width * 0.68, canvasBox.y + canvasBox.height * 0.56, { steps: 5 });
    await page.mouse.up();
    const cameraAfter = (await model()).camera;
    assert.notDeepEqual(cameraAfter, cameraBefore, 'dragging the 3D viewport changes the camera');
    await studio.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual((await deckData('fig3d')).figuraModelo.camera, cameraAfter);
    assert.equal(
      abrirNdjson(await page.evaluate(() => window.editor.paraNDJSON())).ok,
      true,
      '3D model passes NDJSON validation',
    );

    await open('fallback');
    assert.equal(await page.evaluate(() => window.session.rascunho.data.figuraModelo ?? null), null);
    await studio.getByText(/geometria não pode ser editada/i).waitFor();
    assert.equal(await studio.locator('.tikz-editor-viewport').count(), 0, 'TeX fallback has no editable geometry');
    const snapshot = await deckData('fallback');
    assert.equal(
      await studio.getByLabel('Código TikZ', { exact: true }).isEditable(),
      true,
      'TeX fallback still allows editing the code',
    );
    assert.equal(
      await studio.getByLabel('Motor de compilação', { exact: true }).isEditable(),
      true,
      'TeX fallback lets the user choose the engine',
    );
    await studio.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual(await deckData('fallback'), snapshot);
    assert.ok((await readFile(root + 'scripts/browser/figure-fullscreen-browser.mjs', 'utf8')).includes('PresentationDialog'));

    // Copiar slide: o modelo da cópia é independente do original.
    const copia = await page.evaluate(() => {
      const i = window.editor.duplicateSlide(0);
      const b = window.editor.slides[i].blocks.find((x) => x.id.startsWith('existing') || x.data?.alt === 'existing');
      b.data.figuraModelo.elementos[0].papel = 'rosa';
      return i;
    });
    assert.ok(copia !== null);
    assert.equal(
      (await deckData('existing')).figuraModelo.elementos[0].papel,
      'verde',
      'mutating the copied slide does not touch the original',
    );
    assert.deepEqual(errors, []);
  } finally {
    await page.evaluate(() => document.getElementById('open-fixture')?.remove());
  }
});
