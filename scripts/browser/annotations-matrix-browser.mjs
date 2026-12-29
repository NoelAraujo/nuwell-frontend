// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.annotations-matrix-${process.pid}`;
const projectRoot = await mkdtemp(join(tmpdir(), 'nuwell-annotations-matrix-'));
const previousRoot = process.env.NUWELL_PROJECT_ROOT;
process.env.NUWELL_PROJECT_ROOT = projectRoot;
let server, browser;
try {
  const links = (await readFile(join(root, 'index.html'), 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  await writeFile(
    join(root, fixture + '.svelte'),
    `<script>
import BlockStudioDialog from '/src/lib/block-studio/BlockStudioDialog.svelte';
import { editor } from '/src/lib/state/editor.svelte';
import { estadoEstudio } from '/src/lib/state/editorStudio.svelte';
import { sessaoEstudio } from '/src/lib/block-studio/sessao.svelte';
import { analisarEstruturaEquacao } from '/src/lib/math/annotations/structure.ts';
import { codificarIdAnotacao } from '/src/lib/math/annotations/render.ts';
const latex = 'x+x=2+\\\\begin{pmatrix}1&2&3\\\\\\\\4&5&6\\\\\\\\7&8&9\\\\end{pmatrix}';
const bloco = {id:'eq',type:'equacao',data:{latex,legenda:''}};
editor.slides=[{...editor.slides[0],id:1,category:'Anotações',blocks:[bloco],grid:{colunas:[1],linhas:[1],areas:[['eq']]}}]; editor.active=0;
window.eqStudio=estadoEstudio; window.eqSession=sessaoEstudio; window.eqStructure=analisarEstruturaEquacao; window.eqEncode=codificarIdAnotacao; window.eqDeckBlock=()=>editor.slides[0].blocks[0];
window.eqOpen=()=>{estadoEstudio.abrir(1,'eq');estadoEstudio.ferramentaAtiva='annotate';}; window.eqOpen();
</script><BlockStudioDialog/>`,
  );
  await writeFile(
    join(root, fixture + '.html'),
    `<!doctype html><html><head>${links}</head><body><script type="module">import {mount} from 'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.body});</script></body></html>`,
  );
  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
    headless: true,
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, hasTouch: true });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.locator('.eq-annotations-stage .katex').waitFor();
  assert.equal(await page.locator('.eq-annotations-stage .katex-error').count(), 0);

  // A real touch tap may change the visual selection only. Cancel must discard
  // the session and leave the deck block untouched.
  const persistedBeforeTouch = await page.evaluate(() => JSON.parse(JSON.stringify(window.eqDeckBlock())));
  await page.getByRole('combobox', { name: /^Selecionar na fórmula/ }).selectOption('celula');
  const touchCell = await page.evaluate(() =>
    window
      .eqStructure(window.eqSession.rascunho.data.latex)
      .nos.find((node) => node.tipo === 'celula' && node.linha === 1 && node.coluna === 1),
  );
  const touchToken = await page.evaluate((id) => window.eqEncode(id), touchCell.id);
  const touchTarget = page.locator(`.eq-annotations-stage [data-annotation-node~="${touchToken}"]`).first();
  const touchBox = await touchTarget.boundingBox();
  assert.ok(touchBox && touchBox.width > 0 && touchBox.height > 0, 'touch cell has a rendered hit area');
  await page.touchscreen.tap(touchBox.x + touchBox.width / 2, touchBox.y + touchBox.height / 2);
  await page.waitForFunction(
    (id) =>
      [...document.querySelectorAll('.eq-annotations-stage [data-annotation-node]')].some(
        (el) =>
          el.dataset.annotationNode?.split(/\s+/).includes(window.eqEncode(id)) &&
          el.classList.contains('eq-node-selected'),
      ),
    touchCell.id,
  );
  assert.deepEqual(
    await page.evaluate(() => JSON.parse(JSON.stringify(window.eqSession.rascunho.data.anotacoesEquacao ?? null))),
    null,
    'touch selection alone does not create a persisted annotation',
  );
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.waitForFunction(() => !window.eqStudio.aberto && window.eqSession.rascunho === null);
  assert.deepEqual(
    await page.evaluate(() => JSON.parse(JSON.stringify(window.eqDeckBlock()))),
    persistedBeforeTouch,
    'cancel after touch leaves the deck block unchanged',
  );
  await page.evaluate(() => window.eqOpen());
  await page.locator('.eq-annotations-stage .katex').waitFor();
  await page.getByRole('combobox', { name: /^Selecionar na fórmula/ }).selectOption('celula');

  const clickNode = async (predicate) => {
    const node = await page.evaluate(predicate);
    assert.ok(node, 'structural node exists');
    if (node.tipo === 'linha' || node.tipo === 'coluna') {
      const advanced = page.locator('.eq-selection-advanced');
      if (!(await advanced.evaluate((el) => el.open))) await advanced.locator('summary').click();
      await page
        .locator('.eq-structure')
        .getByRole('button', { name: `${node.tipo}: ${node.latex}`, exact: true })
        .click();
      return node;
    }
    const id = await page.evaluate((id) => window.eqEncode(id), node.id);
    const wrapper = page.locator(`.eq-annotations-stage [data-annotation-node~="${id}"]`).first();
    await wrapper.scrollIntoViewIfNeeded();
    await wrapper.click();
    await page.waitForFunction(
      (id) =>
        [...document.querySelectorAll('.eq-annotations-stage [data-annotation-node]')].some(
          (el) =>
            el.dataset.annotationNode?.split(/\s+/).includes(window.eqEncode(id)) &&
            el.classList.contains('eq-node-selected'),
        ),
      node.id,
    );
    return node;
  };
  const addComment = async (title) => {
    await page.getByLabel('Título', { exact: true }).fill(title);
    await page.getByRole('button', { name: 'Adicionar comentário', exact: true }).click();
    await page.waitForFunction(
      (title) => window.eqSession.rascunho.data.anotacoesEquacao?.comentarios.some((item) => item.titulo === title),
      title,
    );
  };

  const repeatedX = await page.evaluate(() =>
    window
      .eqStructure(window.eqSession.rascunho.data.latex)
      .nos.filter((node) => node.tipo === 'simbolo' && node.latex === 'x'),
  );
  assert.equal(repeatedX.length, 2, 'x occurs twice');
  const secondX = repeatedX[1];
  await clickNode(
    (_node) =>
      window
        .eqStructure(window.eqSession.rascunho.data.latex)
        .nos.filter((item) => item.tipo === 'simbolo' && item.latex === 'x')[1],
  );
  await addComment('Segunda ocorrência de x');
  const firstDoc = await page.evaluate(() =>
    JSON.parse(JSON.stringify(window.eqSession.rascunho.data.anotacoesEquacao)),
  );
  assert.deepEqual(firstDoc.alvos.find((item) => item.id === firstDoc.comentarios[0].alvo).seletor, {
    tipo: 'trecho',
    inicio: secondX.inicio,
    fim: secondX.fim,
    latex: 'x',
  });

  const cells = await page.evaluate(() =>
    window.eqStructure(window.eqSession.rascunho.data.latex).nos.filter((node) => node.tipo === 'celula'),
  );
  assert.equal(cells.length, 9, 'matrix has nine structural cells');
  // Select a cell, a full row, a full column, and a rectangle with two corner clicks.
  await page.getByRole('combobox', { name: /^Selecionar na fórmula/ }).selectOption('celula');
  await clickNode((_node) =>
    window
      .eqStructure(window.eqSession.rascunho.data.latex)
      .nos.find((item) => item.tipo === 'celula' && item.linha === 1 && item.coluna === 1),
  );
  await addComment('Célula central');
  await clickNode((_node) =>
    window
      .eqStructure(window.eqSession.rascunho.data.latex)
      .nos.find((item) => item.tipo === 'linha' && item.linha === 0),
  );
  await addComment('Linha superior');
  await clickNode((_node) =>
    window
      .eqStructure(window.eqSession.rascunho.data.latex)
      .nos.find((item) => item.tipo === 'coluna' && item.coluna === 2),
  );
  await addComment('Coluna direita');
  await page.getByRole('button', { name: 'Selecionar região por dois cantos' }).click();
  await clickNode((_node) =>
    window
      .eqStructure(window.eqSession.rascunho.data.latex)
      .nos.find((item) => item.tipo === 'celula' && item.linha === 0 && item.coluna === 0),
  );
  await clickNode((_node) =>
    window
      .eqStructure(window.eqSession.rascunho.data.latex)
      .nos.find((item) => item.tipo === 'celula' && item.linha === 1 && item.coluna === 1),
  );
  await addComment('Retângulo dois por dois');
  const document = await page.evaluate(() =>
    JSON.parse(JSON.stringify(window.eqSession.rascunho.data.anotacoesEquacao)),
  );
  const regionComments = document.comentarios.slice(1);
  assert.equal(regionComments.length, 4);
  for (const comment of regionComments)
    assert.equal(document.alvos.find((item) => item.id === comment.alvo).seletor.tipo, 'regiaoMatriz');
  const matrixRef = document.alvos.find(
    (item) => item.id === document.alvos.find((target) => target.seletor.tipo === 'regiaoMatriz').seletor.matriz,
  );
  assert.equal(matrixRef?.seletor.tipo, 'matriz');
  assert.match(matrixRef.id, /^[A-Za-z0-9_-]+$/, 'matrix references use persistent-safe IDs');
  const rectangle = document.alvos.find((item) => item.id === regionComments[3].alvo).seletor;
  assert.deepEqual(rectangle.linhas, [0, 2]);
  assert.deepEqual(rectangle.colunas, [0, 2]);

  const pendingId = 'orphan-range';
  await page.evaluate((pendingId) => {
    const doc = JSON.parse(JSON.stringify(window.eqSession.rascunho.data.anotacoesEquacao));
    doc.alvos.push({ id: pendingId, seletor: { tipo: 'pendente', motivo: 'Selecione um alvo novo.' } });
    doc.comentarios[0].alvo = pendingId;
    window.eqSession.atualizarDados({ anotacoesEquacao: doc });
  }, pendingId);
  const nodeForReassociation = await page.evaluate(() =>
    window
      .eqStructure(window.eqSession.rascunho.data.latex)
      .nos.find((node) => node.tipo === 'simbolo' && node.latex === '2'),
  );
  await page.getByLabel('Novo alvo para reassociar').selectOption(`node:${nodeForReassociation.id}`);
  await page.getByRole('button', { name: 'Reassociar' }).click();
  await page.waitForFunction(
    () => window.eqSession.rascunho.data.anotacoesEquacao.comentarios[0].alvo !== 'orphan-range',
  );
  await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await page.waitForFunction(() => !window.eqStudio.aberto);
  assert.equal(await page.evaluate(() => window.eqSession.rascunho), null);
  assert.deepEqual(errors, []);
  console.log(
    'PASS: structural duplicate, matrix cell/row/column/rectangle, persistent matrix ID, and pending reassociation',
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(join(root, fixture + ext)).catch(() => {})));
  await rm(projectRoot, { recursive: true, force: true });
  if (previousRoot === undefined) delete process.env.NUWELL_PROJECT_ROOT;
  else process.env.NUWELL_PROJECT_ROOT = previousRoot;
}
