// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.annotations-authoring-${process.pid}`;
const projectRoot = await mkdtemp(join(tmpdir(), 'nuwell-annotation-authoring-'));
const previousRoot = process.env.NUWELL_PROJECT_ROOT;
process.env.NUWELL_PROJECT_ROOT = projectRoot;
const evidence = join(root, 'docs/evidencias/anotacoes-ux');
const initial = {
  estilo: 'proximos',
  alvos: [{ id: 'primeiro-x', seletor: { tipo: 'trecho', inicio: 0, fim: 1, latex: 'x' } }],
  comentarios: [],
  marcas: [{ id: 'marca-original', alvo: 'primeiro-x', tipo: 'cor', cor: '#397b8b' }],
};
let server, browser;
try {
  await mkdir(evidence, { recursive: true });
  const links = (await readFile(join(root, 'index.html'), 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  await writeFile(
    join(root, `${fixture}.svelte`),
    `<script lang="ts">
import BlockStudioDialog from '/src/lib/block-studio/BlockStudioDialog.svelte';
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
import { editor } from '/src/lib/state/editor.svelte';
import { sessaoEstudio } from '/src/lib/block-studio/sessao.svelte';
import { estadoEstudio } from '/src/lib/state/editorStudio.svelte';
import { analisarEstruturaEquacao } from '/src/lib/math/annotations/structure';
import { codificarIdAnotacao } from '/src/lib/math/annotations/render';
const latex = 'x+x=2';
editor.slides=[{...editor.slides[0],id:1,category:'Anotações',blocks:[{id:'eq',type:'equacao',data:{latex,legenda:'',anotacoesEquacao:${JSON.stringify(initial)}}}],grid:{colunas:[1],linhas:[1],areas:[['eq']]}}]; editor.active=0;
window.uxEditor=editor; window.uxSession=sessaoEstudio;
window.uxNodes=analisarEstruturaEquacao(latex).nos.filter(no=>no.tipo==='simbolo'&&no.latex==='x').map(no=>codificarIdAnotacao(no.id));
window.uxOpen=()=>{estadoEstudio.abrir(1,'eq');estadoEstudio.ferramentaAtiva='annotate';}; window.uxOpen();
</script><BlockStudioDialog />{#if !estadoEstudio.aberto}<div id="saved-slide"><DeckSlide slide={editor.slides[0]} skeleton={false}/></div>{/if}`,
  );
  await writeFile(
    join(root, `${fixture}.html`),
    `<!doctype html><html><head>${links}</head><body><script type="module">import{mount}from'svelte';import F from'./${fixture}.svelte';mount(F,{target:document.body});</script></body></html>`,
  );
  server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false, ws: false } });
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, hasTouch: true });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  const dialog = page.locator('dialog.block-studio-reference[open]');
  const panel = dialog.locator('[data-annotation-controls]');
  const draft = () => page.evaluate(() => JSON.parse(JSON.stringify(window.uxSession.rascunho.data.anotacoesEquacao)));
  const saved = () =>
    page.evaluate(() => JSON.parse(JSON.stringify(window.uxEditor.slide.blocks[0].data.anotacoesEquacao)));
  const settle = () =>
    page.evaluate(async () => {
      await document.fonts.ready;
      for (let i = 0; i < 6; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
    });
  const selectX = async (index) => {
    const token = await page.evaluate((i) => window.uxNodes[i], index);
    await dialog.locator(`.eq-annotations-stage [data-annotation-node~="${token}"]`).first().click();
    await settle();
    assert.ok(await dialog.locator('.eq-node-selected').count());
  };
  await panel.getByRole('group', { name: 'Composição da anotação', exact: true }).waitFor();
  assert.equal(await dialog.locator('.preview .eq-annotation-form').count(), 0, 'edição usa o painel do próprio modal');
  assert.equal(await panel.locator('.eq-annotation-form').count(), 1);
  assert.equal(
    await panel.getByLabel('Fonte LaTeX', { exact: true }).isVisible(),
    false,
    'fonte avançada começa recolhida',
  );
  await panel.getByRole('button', { name: 'Editar marca', exact: true }).click();
  await panel
    .getByRole('group', { name: 'Marca no termo', exact: true })
    .getByRole('button', { name: 'Seta', exact: true })
    .click();
  await dialog.locator('.eq-mark-arrow').waitFor({ state: 'attached' });
  assert.ok(
    await dialog.locator('.eq-mark-arrow').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return Math.max(r.width, r.height) >= 24 && parseFloat(getComputedStyle(el).strokeWidth) >= 2;
    }),
    'seta tem comprimento e traço visíveis',
  );
  await settle();
  assert.deepEqual(await draft(), initial, 'trocar tipo mostra prévia e não confirma a edição');
  const colors = panel.getByRole('group', { name: 'Cor da marca', exact: true }).first();
  const swatches = colors.locator('.studio-swatch');
  assert.equal(await swatches.count(), 4, 'tons harmônicos ficam junto da cor personalizada');
  const harmonic = await swatches.nth(1).getAttribute('data-color-control-value');
  await swatches.nth(1).click();
  await settle();
  assert.equal(await swatches.nth(1).getAttribute('aria-pressed'), 'true');
  assert.equal(
    await dialog.locator('svg marker path').getAttribute('fill'),
    harmonic,
    'cor harmônica chega à ponta da seta',
  );
  assert.deepEqual(await draft(), initial);

  await page.waitForFunction(() => Boolean(window.NuwellStudioColors));
  await colors.locator('.studio-color-custom').click();
  const picker = dialog.locator('[data-nuwell-color-picker]');
  await picker.waitFor();
  assert.equal(await picker.locator('.ncp-alpha-row').isVisible(), false, 'cores do contrato são opacas');
  await picker.locator('[data-ncp="hex"]').fill('#c25a3c');
  await picker.locator('[data-ncp="hex"]').dispatchEvent('input');
  await picker.locator('[data-ncp="close"]').click();
  await settle();
  assert.equal(await dialog.locator('svg marker path').getAttribute('fill'), '#c25a3c');
  await panel.locator('.eq-annotation-controls').evaluate((el) => (el.closest('.panel-content').scrollTop = 0));
  await dialog.screenshot({ path: join(evidence, 'desktop.png') });
  await panel.getByRole('button', { name: 'Salvar marca', exact: true }).click();
  const changed = await draft();
  assert.equal(changed.marcas.length, 1);
  assert.deepEqual(changed.marcas[0], { ...initial.marcas[0], tipo: 'seta', cor: '#c25a3c' });
  assert.deepEqual(changed.alvos, initial.alvos, 'editar preserva identidade e alvo');
  assert.deepEqual(await saved(), initial, 'modal ainda é rascunho');
  await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(await saved(), changed);
  await page.locator('#saved-slide .eq-mark-arrow').waitFor({ state: 'attached' });

  await page.evaluate(() => window.uxOpen());
  await panel.getByRole('group', { name: 'Composição da anotação', exact: true }).waitFor();
  await selectX(1);
  await panel.getByText('Marcar um termo sem comentário', { exact: true }).click();
  await panel
    .getByRole('group', { name: 'Marca no termo', exact: true })
    .getByRole('button', { name: 'Seta', exact: true })
    .click();
  await settle();
  assert.equal(await dialog.locator('.eq-mark-arrow').count(), 2, 'a nova seta aparece antes de confirmar');
  assert.deepEqual(await draft(), changed, 'prévia não cria alvo, marca ou posição no documento');
  await panel.getByRole('button', { name: 'Adicionar seta', exact: true }).click();
  const twoMarks = await draft();
  assert.equal(twoMarks.marcas.length, 2);
  assert.equal(
    twoMarks.alvos.find((item) => item.id === twoMarks.marcas[1].alvo).seletor.inicio,
    2,
    'segunda ocorrência x é inequívoca',
  );
  assert.equal(JSON.stringify(twoMarks).includes('preview:'), false);
  assert.equal(
    await panel.getByRole('button', { name: 'Adicionar seta', exact: true }).isDisabled(),
    true,
    'adicionar encerra a seleção, evitando duplicação acidental',
  );

  await selectX(0);
  await panel
    .getByRole('group', { name: 'Marca no termo', exact: true })
    .getByRole('button', { name: 'Chave', exact: true })
    .click();
  await settle();
  assert.deepEqual(await draft(), twoMarks);
  await panel.getByRole('button', { name: 'Limpar seleção', exact: true }).click();
  await settle();
  assert.deepEqual(await draft(), twoMarks);
  await panel.getByRole('button', { name: 'Comentário', exact: true }).click();
  await selectX(1);
  await panel.getByLabel('Título', { exact: true }).fill('Segunda variável');
  await panel.getByLabel('Comentário', { exact: true }).fill('Comentário editável.');
  await panel.getByRole('button', { name: 'Adicionar comentário', exact: true }).click();
  await dialog.locator('.eq-note').first().click();
  await panel.locator('.eq-comment-edit').waitFor();
  assert.equal(
    await panel.locator('.eq-comment-edit').getByLabel('Título', { exact: true }).inputValue(),
    'Segunda variável',
    'clique simples no cartão abre os dados atuais',
  );
  await panel.locator('.eq-comment-edit').getByLabel('Comentário', { exact: true }).fill('Texto alterado no painel.');
  await panel.locator('.eq-comment-edit').getByRole('button', { name: 'Salvar', exact: true }).click();
  assert.equal((await draft()).comentarios[0].texto, 'Texto alterado no painel.');
  assert.equal(
    await panel.getByRole('combobox', { name: /^Composição/ }).count(),
    0,
    'dropdown duplicado foi removido',
  );
  const beforeComposition = await draft();
  const composition = panel.getByRole('group', { name: 'Composição da anotação', exact: true });
  for (const [name, style] of [
    ['Seta', 'chamadas'],
    ['Chave', 'chaves'],
    ['Na margem', 'margem'],
    ['Comentário', 'proximos'],
  ]) {
    await composition.getByRole('button', { name, exact: true }).click();
    await settle();
    const doc = await draft();
    assert.equal(doc.estilo, style, `${name} muda a composição real da anotação`);
    assert.deepEqual(doc.marcas, beforeComposition.marcas, 'composição não cria nem converte uma marca no termo');
    assert.deepEqual(doc.comentarios, beforeComposition.comentarios, 'troca preserva os comentários');
    assert.equal(await composition.getByRole('button', { name, exact: true }).getAttribute('aria-pressed'), 'true');
    if (style === 'proximos') assert.equal(await dialog.locator('.eq-annotation-connector').count(), 0);
    else
      assert.ok(await dialog.locator('.eq-annotation-connector').count(), 'botão muda o desenho visível da anotação');
  }

  await panel.getByText('Selecionar pela fonte ou estrutura', { exact: true }).click();
  await panel.getByLabel('Fonte LaTeX', { exact: true }).waitFor();
  await panel.getByText('Selecionar pela fonte ou estrutura', { exact: true }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  await settle();
  await dialog.locator('.preview').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(evidence, 'mobile-preview.png') });
  await panel.locator('.eq-selection-context').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(evidence, 'mobile-controls.png') });
  assert.equal(
    await panel.locator('.eq-annotation-controls').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    true,
    'controles não geram rolagem horizontal',
  );
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(await saved(), changed, 'cancelar descarta todas as adições do segundo ciclo');
  await page.evaluate(() => window.uxOpen());
  await panel.getByRole('group', { name: 'Composição da anotação', exact: true }).waitFor();
  assert.equal(
    await panel.locator('.eq-annotation-controls').count(),
    1,
    'reabrir não duplica controles movidos ao painel',
  );
  assert.deepEqual(await draft(), changed);
  assert.deepEqual(errors, []);
  console.log(
    'PASS: seleção direta, prévia sem persistência, cor harmônica/personalizada, editar marca sem duplicar, duas ocorrências, comentário, painel responsivo e ciclos Aplicar/Cancelar.',
  );
} finally {
  await browser?.close();
  await server?.close();
  await rm(join(root, `${fixture}.svelte`), { force: true });
  await rm(join(root, `${fixture}.html`), { force: true });
  await rm(projectRoot, { force: true, recursive: true });
  if (previousRoot === undefined) delete process.env.NUWELL_PROJECT_ROOT;
  else process.env.NUWELL_PROJECT_ROOT = previousRoot;
}
