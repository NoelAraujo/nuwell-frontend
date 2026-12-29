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
const fixture = `.annotations-keyboard-${process.pid}`;
const projectRoot = await mkdtemp(join(tmpdir(), 'nuwell-annotations-keyboard-'));
const previousRoot = process.env.NUWELL_PROJECT_ROOT;
process.env.NUWELL_PROJECT_ROOT = projectRoot;
const latex = String.raw`\begin{bmatrix}a&b\\c&d\end{bmatrix}`;
let server, browser;
try {
  const links = (await readFile(join(root, 'index.html'), 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  const fixtureSource = `<script lang="ts">
import BlockStudioDialog from '/src/lib/block-studio/BlockStudioDialog.svelte';
import EquacaoAnotacoes from '/src/lib/block-studio/equacao/EquacaoAnotacoes.svelte';
import { editor } from '/src/lib/state/editor.svelte';
import { estadoEstudio } from '/src/lib/state/editorStudio.svelte';
import { sessaoEstudio } from '/src/lib/block-studio/sessao.svelte';
import { analisarEstruturaEquacao } from '/src/lib/math/annotations/structure.ts';
import { codificarIdAnotacao } from '/src/lib/math/annotations/render.ts';
import { criarDocumentoAnotacoes } from '/src/lib/math/annotations/document.ts';
const latex = ${JSON.stringify(latex)};
const bloco = {id:'eq',type:'equacao',data:{latex,legenda:''}};
editor.slides=[{...editor.slides[0],id:1,category:'Teste',blocks:[bloco],grid:{colunas:[1],linhas:[1],areas:[['eq']]}}]; editor.active=0;
let passiveDoc = $state(criarDocumentoAnotacoes()); let onchangeCount = $state(0); let showPassive = $state(false);
function onchange() { onchangeCount += 1; }
window.eqStudio=estadoEstudio; window.eqSession=sessaoEstudio; window.eqEditor=editor;
window.eqStructure=analisarEstruturaEquacao; window.eqEncode=codificarIdAnotacao;
window.eqPassive = { count:()=>onchangeCount, document:()=>JSON.parse(JSON.stringify(passiveDoc)), show:()=>showPassive=true };
window.eqOpen=()=>{estadoEstudio.abrir(1,'eq');estadoEstudio.ferramentaAtiva='annotate';};
window.eqOpen();
</script>
<BlockStudioDialog />
<div id="passive-probe">{#if showPassive}<EquacaoAnotacoes {latex} anotacoes={passiveDoc} {onchange} />{/if}</div>`;
  await writeFile(join(root, `${fixture}.svelte`), fixtureSource);
  await writeFile(
    join(root, `${fixture}.html`),
    `<!doctype html><html><head>${links}</head><body><script type="module">import {mount} from 'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.body});</script></body></html>`,
  );

  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
    headless: true,
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  const dialog = page.locator('dialog.block-studio-reference[open]');
  await dialog.waitFor();
  await dialog.locator('.eq-annotations-stage .katex').waitFor();
  assert.equal(
    await page.evaluate(() => window.eqPassive.count()),
    0,
    'montagem/abertura não publica documento passivo',
  );
  assert.equal(await page.locator('dialog').evaluate((el) => el.open), true, 'o editor é um dialog nativo modal');

  const cells = await page.evaluate(() =>
    window.eqStructure(window.eqSession.rascunho.data.latex).nos.filter((node) => node.tipo === 'celula'),
  );
  assert.equal(cells.length, 4);
  await dialog.getByRole('combobox', { name: /^Selecionar na fórmula/ }).selectOption('celula');
  const firstId = await page.evaluate(
    (id) => window.eqEncode(id),
    cells.find((cell) => cell.linha === 0 && cell.coluna === 0).id,
  );
  const belowId = await page.evaluate(
    (id) => window.eqEncode(id),
    cells.find((cell) => cell.linha === 1 && cell.coluna === 0).id,
  );
  const firstCell = dialog.locator(`.eq-annotations-stage [data-annotation-node~="${firstId}"]`).first();
  await firstCell.focus();
  const hiddenAncestor = await firstCell.evaluate((el) => Boolean(el.closest('.katex-html[aria-hidden="true"]')));
  assert.equal(hiddenAncestor, false, 'nó de fórmula focável não fica sob aria-hidden');
  await page.keyboard.press('ArrowDown');
  const activeAfterDown = await page.evaluate(
    () => document.activeElement?.getAttribute('data-annotation-node')?.split(/\s+/) ?? [],
  );
  assert.ok(activeAfterDown.includes(belowId), 'ArrowDown move para célula da mesma coluna');
  await page.keyboard.press('ArrowUp');
  const activeAfterUp = await page.evaluate(
    () => document.activeElement?.getAttribute('data-annotation-node')?.split(/\s+/) ?? [],
  );
  assert.ok(activeAfterUp.includes(firstId), 'ArrowUp retorna à mesma coluna');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForFunction(
    (id) =>
      [...document.querySelectorAll('dialog .eq-annotations-stage [data-annotation-node]')].some(
        (el) => el.dataset.annotationNode?.split(/\s+/).includes(id) && el.classList.contains('eq-node-selected'),
      ),
    belowId,
  );
  assert.equal(await dialog.getByRole('button', { name: 'Adicionar comentário', exact: true }).isEnabled(), true);

  await dialog.getByLabel('Título', { exact: true }).fill('Nota pelo teclado');
  await page.keyboard.press('Tab');
  await dialog.getByRole('button', { name: 'Adicionar comentário', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.eqSession.rascunho.data.anotacoesEquacao?.comentarios.length === 1);
  const noteButton = dialog.locator('.eq-annotations-stage .eq-note').first();
  await noteButton.focus();
  await page.keyboard.press('Enter');
  await dialog.locator('.eq-comment-edit').waitFor();
  const editTitle = dialog.locator('.eq-comment-edit input[aria-label="Título"]');
  await editTitle.fill('t'.repeat(81));
  const save = dialog.locator('.eq-comment-edit').getByRole('button', { name: 'Salvar', exact: true });
  assert.equal(await save.isEnabled(), true, 'Salvar permanece disponível para validar texto inválido');
  await save.click();
  await assert.doesNotReject(() =>
    page.waitForFunction(() => document.activeElement?.getAttribute('aria-invalid') === 'true'),
  );
  assert.equal(await editTitle.getAttribute('aria-describedby'), 'eq-note-edit-error');
  assert.match(await dialog.locator('#eq-note-edit-error').innerText(), /80 caracteres/);
  await editTitle.fill('Título corrigido');
  await save.click();
  await dialog.locator('.eq-comment-edit').waitFor({ state: 'detached' });
  assert.equal(
    await noteButton.evaluate((el) => el === document.activeElement),
    true,
    'Salvar devolve foco ao botão que abriu a edição',
  );

  await dialog.getByRole('button', { name: 'Editar', exact: true }).focus();
  await page.keyboard.press('Enter');
  await dialog.locator('.eq-comment-edit').waitFor();
  await dialog.locator('.eq-comment-edit').getByRole('button', { name: 'Cancelar', exact: true }).click();
  await dialog.locator('.eq-comment-edit').waitFor({ state: 'detached' });
  assert.equal(
    await noteButton.evaluate((el) => el === document.activeElement),
    true,
    'Cancelar devolve foco a um acionador remanescente para a mesma anotação',
  );

  const beforeMove = await page.evaluate(() =>
    JSON.parse(JSON.stringify(window.eqSession.rascunho.data.anotacoesEquacao.comentarios[0].posicoes ?? {})),
  );
  await dialog.locator('.eq-note-position summary').click();
  await dialog.getByRole('button', { name: 'Mover Título corrigido para a direita' }).click();
  const moved = await page.evaluate(() => {
    const doc = window.eqSession.rascunho.data.anotacoesEquacao;
    return { style: doc.estilo, position: doc.comentarios[0].posicoes?.[doc.estilo] };
  });
  assert.ok(
    moved.position && Number.isFinite(moved.position.x) && Number.isFinite(moved.position.y),
    'alternativa single-pointer grava posição no estilo ativo',
  );
  if (beforeMove[moved.style])
    assert.ok(moved.position.x > beforeMove[moved.style].x, 'movimento para direita altera posição horizontal');

  // Adicionar também valida depois da ação, aponta o erro e mantém a ação habilitada.
  await dialog.getByText('Selecionar pela fonte ou estrutura', { exact: true }).click();
  const structureButton = dialog.locator('.eq-structure button').first();
  await structureButton.focus();
  await page.keyboard.press('Enter');
  const addButton = dialog.getByRole('button', { name: 'Adicionar comentário', exact: true });
  const title = dialog.getByLabel('Título', { exact: true });
  await title.fill('t'.repeat(81));
  assert.equal(await addButton.isEnabled(), true, 'Adicionar permanece disponível para validar texto inválido');
  await addButton.click();
  assert.equal(await title.getAttribute('aria-invalid'), 'true');
  assert.equal(await title.getAttribute('aria-describedby'), 'eq-note-form-error');
  assert.match(await dialog.locator('#eq-note-form-error').innerText(), /80 caracteres/);
  assert.equal(
    await title.evaluate((el) => el === document.activeElement),
    true,
    'Adicionar foca o primeiro campo inválido',
  );
  await title.fill('Título válido');
  const unlabeled = await dialog
    .locator('input, textarea, select, button')
    .evaluateAll(
      (elements) =>
        elements.filter(
          (el) => !el.disabled && !el.getAttribute('aria-label') && !el.labels?.length && !el.textContent?.trim(),
        ).length,
    );
  assert.equal(unlabeled, 0, 'controles habilitados têm nome/label visível');

  // Escape primeiro desfaz a seleção e mantém o dialog; o seguinte fecha o dialog nativo.
  await dialog.locator('.eq-annotations-stage [data-annotation-node]').first().focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  assert.equal(await dialog.evaluate((el) => el.open), true, 'primeiro Escape limpa a seleção sem fechar o editor');
  assert.equal(
    await dialog.getByRole('button', { name: 'Adicionar comentário', exact: true }).isEnabled(),
    false,
    'sem seleção, adicionar fica indisponível',
  );
  assert.equal(await dialog.getByRole('button', { name: 'Adicionar comentário', exact: true }).isEnabled(), false);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  assert.equal(
    await page.evaluate(() => window.eqPassive.count()),
    0,
    'abrir e cancelar não altera o contador passivo',
  );
  assert.equal(
    await page.evaluate(() => window.eqEditor.slides[0].blocks[0].data.anotacoesEquacao),
    undefined,
    'cancelar descarta o rascunho sem tocar no modelo',
  );
  await page.evaluate(() => window.eqPassive.show());
  await page.locator('#passive-probe .eq-live').waitFor();
  assert.equal(await page.evaluate(() => window.eqPassive.count()), 0, 'montar a variante passiva não chama onchange');

  assert.deepEqual(errors, []);
  console.log(
    'PASS: keyboard selection, Escape layering, validation/focus, note movement controls, native dialog and passive cancel',
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(join(root, `${fixture}${ext}`)).catch(() => {})));
  await rm(projectRoot, { recursive: true, force: true });
  if (previousRoot === undefined) delete process.env.NUWELL_PROJECT_ROOT;
  else process.env.NUWELL_PROJECT_ROOT = previousRoot;
}
