// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-estudio-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink, mkdir, rm, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { abrir } from '../src/lib/deck/ndjson.ts';
import { aguardarCondicao } from './aguardar.mjs';

const root = new URL('../', import.meta.url).pathname;
const capturas = process.env.TIKZ_CAPTURAS || join(tmpdir(), 'tikz-estudio-capturas');
const fixtureName = `.tikz-estudio-${process.pid}`;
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

test('estúdio TikZ edita geometria no diálogo real e preserva o documento', { timeout: 120000 }, async () => {
  let server, browser, temporaryProjectRoot;
  const previousProjectRoot = process.env.NUWELL_PROJECT_ROOT;
  try {
    const links = (await readFile(root + 'index.html', 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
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
    const deck =
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Fixture estúdio TikZ' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'Teste', rodape: '', cantosRetos: false },
          g: {
            base: 'coluna',
            colunas: [1],
            linhas: [1, 1, 1, 1],
            areas: [['fig2d'], ['fig3d'], ['existing'], ['fallback']],
          },
        },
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
      ]
        .map(JSON.stringify)
        .join('\n') + '\n';
    await mkdir(capturas, { recursive: true });
    temporaryProjectRoot = await mkdtemp(join(tmpdir(), 'tikz-estudio-'));
    process.env.NUWELL_PROJECT_ROOT = temporaryProjectRoot;
    const projectFile = `${temporaryProjectRoot}/projetos/fixture/deck.ndjson`;
    await mkdir(`${temporaryProjectRoot}/projetos/fixture`, { recursive: true });
    await writeFile(projectFile, deck);
    await writeFile(
      root + fixtureName + '.svelte',
      `<script lang="ts">
import BlockStudioDialog from '/src/lib/block-studio/BlockStudioDialog.svelte';
import { editor } from '/src/lib/state/editor.svelte.ts';
import { estadoEstudio } from '/src/lib/state/editorStudio.svelte.ts';
import { sessaoEstudio } from '/src/lib/block-studio/sessao.svelte.ts';
import { tick } from 'svelte';
const resultado=editor.abrirNDJSON(${JSON.stringify(deck)});if(!resultado.ok)throw Error(resultado.erro);
const bridge = window as any;
bridge.editor=editor; bridge.studio=estadoEstudio; bridge.session=sessaoEstudio;
bridge.openStudio=async(id:string)=>{estadoEstudio.abrir(1,id);await tick()};
bridge.block=(id:string)=>editor.slides[0]?.blocks.find(b=>b.id===id);
bridge.ready=true;
</script><button id="open-fixture" type="button" onclick={()=>bridge.openStudio('fig2d')}>Abrir figura fixture</button><BlockStudioDialog />`,
    );
    await writeFile(
      root + fixtureName + '.html',
      `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">${links}</head><body><main></main><script type="module">import{mount,tick}from'svelte';import Fixture from './${fixtureName}.svelte';mount(Fixture,{target:document.querySelector('main')});await tick();window.fixtureReady=true;</script></body></html>`,
    );
    server = await createServer({
      root,
      logLevel: 'error',
      cacheDir: `${temporaryProjectRoot}/.vite`,
      server: { hmr: false, port: 0, host: '127.0.0.1', watch: { ignored: ['**/docs/**'] } },
    });
    await server.listen();
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixtureName}.html`, {
      waitUntil: 'networkidle',
    });
    await page.waitForFunction(() => window.fixtureReady);
    await aguardarCondicao(page, async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.slides[0]?.blocks.some((b) => b.id === 'fig2d');
    });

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
    const parsedApplied = abrir(appliedNdjson);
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
    const duplicatedNdjson = abrir(await page.evaluate(() => window.editor.paraNDJSON()));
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
      abrir(await page.evaluate(() => window.editor.paraNDJSON())).ok,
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
    assert.ok((await readFile(root + 'scripts/figure-fullscreen-browser.mjs', 'utf8')).includes('PresentationDialog'));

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
    await browser?.close();
    await server?.close();
    await Promise.all(
      [`${root}${fixtureName}.svelte`, `${root}${fixtureName}.html`].map((path) => unlink(path).catch(() => {})),
    );
    if (temporaryProjectRoot) await rm(temporaryProjectRoot, { recursive: true, force: true });
    if (previousProjectRoot === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previousProjectRoot;
  }
});

// Aplicação real contra um projeto temporário: arraste 2D → aplicar → autosave em disco → recarregar → reabrir.
test(
  'estúdio TikZ: arraste, aplicar, gravar em disco, recarregar e reabrir preservam a geometria',
  { timeout: 120000 },
  async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), 'tikz-estudio-real-'));
    const previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = projectRoot;
    let server, browser;
    try {
      await mkdir(capturas, { recursive: true });
      await mkdir(join(projectRoot, 'projetos', 'demo'), { recursive: true });
      const deck =
        [
          { f: 'nuwell/deck/1', v: 3, t: 'Persistência TikZ' },
          {
            i: 's0000001',
            T: 'slide',
            d: { categoria: 'Teste', rodape: '', cantosRetos: false },
            g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['fig']] },
          },
          {
            i: 'fig',
            T: 'figura',
            d: {
              tipo: 'imagem',
              imagem: '',
              alt: 'fig',
              legenda: '',
              tikz: source2d,
              tikzBibliotecas: [],
              opcoesLatex: '',
            },
          },
        ]
          .map(JSON.stringify)
          .join('\n') + '\n';
      const arquivo = join(projectRoot, 'projetos', 'demo', 'deck.ndjson');
      await writeFile(arquivo, deck);
      server = await createServer({
        root,
        logLevel: 'error',
        cacheDir: join(projectRoot, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await chromium.launch({
        headless: true,
        executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
      });
      const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const url = `http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`;
      const abrirEstudio = async () => {
        await page.locator('#main-preview [data-block="fig"]').click();
        const toolbar = page.locator('.block-tools-toolbar');
        await toolbar.waitFor({ state: 'visible' });
        await toolbar.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
        await page.locator('dialog.tikz-studio[open]').waitFor();
      };
      const studio = page.locator('dialog.tikz-studio[open]');
      const deckModelo = () =>
        page.evaluate(async () => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return JSON.parse(
            JSON.stringify(editor.slides[0].blocks.find((b) => b.id === 'fig').data.figuraModelo ?? null),
          );
        });
      const doDisco = async () => {
        const r = (await readFile(arquivo, 'utf8'))
          .trim()
          .split('\n')
          .map(JSON.parse)
          .find((x) => x.i === 'fig');
        return r?.d?.figuraModelo ?? null;
      };

      await page.goto(url, { waitUntil: 'networkidle' });
      await page.locator('#main-preview [data-block="fig"]').waitFor();
      await abrirEstudio();
      await studio.locator('.tikz-elements li button').first().waitFor();
      await studio.locator('.tikz-elements li button').first().click();
      const caixa = await studio.locator('.tikz-editor-selection rect').boundingBox();
      assert.ok(caixa);
      const x = caixa.x + caixa.width / 2,
        y = caixa.y + caixa.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 70, y - 40, { steps: 10 });
      await page.mouse.up();
      await page.waitForFunction(() => Boolean(document.querySelector('dialog.tikz-studio[open]')));
      await studio.screenshot({ path: join(capturas, 'tikz-estudio-arrastado.png') });
      assert.equal(await deckModelo(), null, 'arrastar não escreve no deck antes de Aplicar');
      await studio.getByRole('button', { name: 'Aplicar', exact: true }).click();
      await studio.waitFor({ state: 'detached' });
      const aplicado = await deckModelo();
      assert.ok(aplicado, 'Aplicar grava o modelo no bloco');
      const ponto = aplicado.elementos[0].trechos[0].pontos[0];
      assert.ok(ponto[0] > 0.1 && ponto[1] > 0.1, 'segmento deslocado para direita e para cima');
      const t0 = Date.now();
      let gravado = null;
      while (Date.now() - t0 < 8000 && !(gravado = await doDisco())) await new Promise((r) => setTimeout(r, 100));
      assert.deepEqual(gravado, aplicado, 'o autosave grava o modelo exato em deck.ndjson');
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('#main-preview [data-block="fig"]').waitFor();
      assert.deepEqual(await deckModelo(), aplicado, 'recarregar a página restaura o modelo do disco');
      await abrirEstudio();
      await studio.locator('.tikz-elements li button').first().waitFor();
      await studio.screenshot({ path: join(capturas, 'tikz-estudio-reaberto.png') });
      assert.deepEqual(
        await page.evaluate(
          async () => (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.figuraModelo,
        ),
        aplicado,
        'reabrir o estúdio mostra a geometria salva',
      );
      await studio.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await studio.waitFor({ state: 'detached' });
      assert.deepEqual(await deckModelo(), aplicado, 'cancelar após reabrir não altera o bloco');
      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      await server?.close();
      await rm(projectRoot, { recursive: true, force: true });
      if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = previous;
    }
  },
);
