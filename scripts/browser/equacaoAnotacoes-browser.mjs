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
const fixture = `.annotations-v3-${process.pid}`;
const projectRoot = await mkdtemp(join(tmpdir(), 'nuwell-annotations-'));
const previousRoot = process.env.NUWELL_PROJECT_ROOT;
process.env.NUWELL_PROJECT_ROOT = projectRoot;
let server, browser;
try {
  const links = (await readFile(join(root, 'index.html'), 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  await writeFile(
    join(root, fixture + '.svelte'),
    `<script>
import BlockStudioDialog from '/src/lib/block-studio/BlockStudioDialog.svelte';
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
import {editor} from '/src/lib/state/editor.svelte';
import {estadoEstudio} from '/src/lib/state/editorStudio.svelte';
import {sessaoEstudio} from '/src/lib/block-studio/sessao.svelte';
const bloco = {id:'eq',type:'equacao',data:{latex:'x+x=2',legenda:''}};
editor.slides=[{...editor.slides[0],id:1,category:'Anotações',blocks:[bloco],grid:{colunas:[1],linhas:[1],areas:[['eq']]}}];
editor.active=0;
window.eqEditor=editor;window.eqStudio=estadoEstudio;window.eqSession=sessaoEstudio;
window.eqOpen=()=>{estadoEstudio.abrir(1,'eq');estadoEstudio.ferramentaAtiva='annotate';};
window.eqOpen();
</script><BlockStudioDialog/><main id="saved" style="width:900px;max-width:100vw"><DeckSlide slide={editor.slide}/></main>`,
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
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.locator('.eq-annotations-stage .katex').waitFor();
  assert.equal(await page.locator('.eq-annotations-stage .katex-error').count(), 0);
  await page.getByText('Selecionar pela fonte ou estrutura', { exact: true }).click();
  const source = page.getByLabel('Fonte LaTeX', { exact: true });
  await source.evaluate((el) => {
    el.focus();
    el.setSelectionRange(2, 3);
    el.dispatchEvent(new Event('select', { bubbles: true }));
  });
  await page.getByLabel('Título', { exact: true }).fill('Segunda ocorrência');
  await page.getByRole('button', { name: 'Adicionar comentário', exact: true }).click();
  await page.waitForFunction(() => window.eqSession.rascunho.data.anotacoesEquacao?.comentarios.length === 1);
  const created = await page.evaluate(() =>
    JSON.parse(JSON.stringify(window.eqSession.rascunho.data.anotacoesEquacao)),
  );
  assert.deepEqual(created.alvos[0].seletor, { tipo: 'trecho', inicio: 2, fim: 3, latex: 'x' });
  assert.equal(created.comentarios[0].posicoes, undefined);
  for (const estilo of ['chamadas', 'chaves', 'margem', 'proximos']) {
    await page
      .getByRole('group', { name: 'Composição da anotação', exact: true })
      .getByRole('button', {
        name: { chamadas: 'Seta', chaves: 'Chave', margem: 'Na margem', proximos: 'Comentário' }[estilo],
        exact: true,
      })
      .click();
    await page.locator('.eq-annotations-stage .eq-note').first().waitFor();
    assert.equal(await page.locator('.eq-annotations-stage .katex-error').count(), 0);
    assert.equal(
      await page.evaluate(() => window.eqSession.rascunho.data.anotacoesEquacao.comentarios[0].posicoes),
      undefined,
    );
    if (estilo !== 'proximos') {
      await page.waitForFunction(() =>
        [...document.querySelectorAll('.eq-annotations-stage .eq-annotation-connector')].some(
          (el) => (el.getAttribute('points') ?? el.getAttribute('d') ?? '').length > 0,
        ),
      );
      const svg = await page.locator('.eq-annotations-stage svg.eq-leaders').boundingBox();
      const stage = await page.locator('.eq-annotations-stage').boundingBox();
      assert.ok(
        svg.width >= stage.width - 3 && svg.height >= stage.height - 3,
        'overlay uses the complete canvas instead of icon dimensions',
      );
    }
    await page.locator('.eq-annotations-stage').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `/tmp/anotacoes-v3-${estilo}.png` });
  }
  const note = page.locator('.eq-annotations-stage .eq-note').first();
  await note.scrollIntoViewIfNeeded();
  const box = await note.boundingBox();
  await page.mouse.move(box.x + 8, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + 65, box.y + 45, { steps: 5 });
  await page.mouse.up();
  await page.waitForFunction(() =>
    Boolean(window.eqSession.rascunho.data.anotacoesEquacao.comentarios[0].posicoes?.proximos),
  );
  await page.getByRole('button', { name: 'Organizar automaticamente', exact: true }).click();
  assert.equal(
    await page.evaluate(() => window.eqSession.rascunho.data.anotacoesEquacao.comentarios[0].posicoes?.proximos),
    undefined,
  );
  await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await page.waitForFunction(() => !window.eqStudio.aberto);
  await page.locator('#saved .eq-note').first().waitFor();
  assert.equal(
    await page.evaluate(() => window.eqEditor.slide.blocks[0].data.anotacoesEquacao.comentarios[0].titulo),
    'Segunda ocorrência',
  );
  await page.evaluate(() => window.eqOpen());
  await page.locator('.eq-annotations-stage .eq-note').first().waitFor();
  await page.evaluate(() => window.eqSession.atualizarDados({ latex: 'y+x+x=2' }));
  assert.equal(await page.evaluate(() => window.eqSession.rascunho.data.anotacoesEquacao.alvos[0].seletor.inicio), 4);
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.waitForFunction(() => !window.eqStudio.aberto);
  assert.equal(await page.evaluate(() => window.eqEditor.slide.blocks[0].data.latex), 'x+x=2');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#saved .eq-note').first().waitFor();
  await page.screenshot({ path: '/tmp/anotacoes-v3-mobile.png' });
  assert.deepEqual(errors, []);
  console.log('PASS: source occurrence, four styles, manual position/reset, Apply/reopen and Cancel');
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(join(root, fixture + ext)).catch(() => {})));
  await rm(projectRoot, { recursive: true, force: true });
  if (previousRoot === undefined) delete process.env.NUWELL_PROJECT_ROOT;
  else process.env.NUWELL_PROJECT_ROOT = previousRoot;
}
