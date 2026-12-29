// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
/** Metadados/round-trip isolados: não importa App nem inicia autosave. Requer Vite. */
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const root = fileURLToPath(new URL('../../', import.meta.url));
const name = `.conteudo-ui-${process.pid}`;
const html = `${root}${name}.html`;
const component = `${root}${name}.svelte`;
const links = (await readFile(`${root}index.html`, 'utf8')).match(/<link[^>]+>/g).join('\n');
await writeFile(
  component,
  `<script lang="ts">
import {tick} from 'svelte';
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
import MetadataDialog from '/src/lib/components/DeckMetadataDialog.svelte';
import {editor} from '/src/lib/state/editor.svelte.ts';
import {TIPOS,blocoNovo} from '/src/lib/deck/catalogo.ts';
let metadataDialog=$state<MetadataDialog>();
const blocks=TIPOS.map(type=>blocoNovo(type,type));
const table=blocks.find(block=>block.type==='tabela');if(table?.type==='tabela')table.data={cabecalhos:['Coluna A','Coluna B'],linhas:[['A','B']]};
const source=blocks.find(block=>block.type==='fonte');if(source?.type==='fonte')source.data={formato:'latex',codigo:'\\\\begin{tikzpicture}…',motivo:'Fonte preservada'};
editor.slides=[{...editor.slides[0],id:1,layout:'coluna',grid:{colunas:[1],linhas:blocks.map(()=>1),areas:blocks.map(block=>[block.id]),rolagem:true},blocks}];editor.active=0;
const bridge=window as any;bridge.editor=editor;bridge.openMetadata=async()=>{await metadataDialog?.open();await tick()};
</script>
<div style="width:900px"><DeckSlide slide={editor.slide} skeleton={false} alturaAcompanha /></div>
<MetadataDialog bind:this={metadataDialog} />
`,
);
await writeFile(
  html,
  `${links}<body><main id="target"></main><script type="module">import{mount,tick}from'svelte';import Fixture from './${name}.svelte';mount(Fixture,{target:document.querySelector('#target')});await tick();window.ready=true;</script>`,
);
let browser;
try {
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1200, height: 850 } });
  const errors = [];
  const api = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.route('**/api/**', (route) => {
    api.push(route.request().url());
    return route.abort();
  });
  await page.goto(`${process.env.VITE_URL || 'http://127.0.0.1:5190'}/${name}.html`);
  await page
    .waitForFunction(() => window.ready, { timeout: 12000 })
    .catch((error) => {
      throw Error(`${error.message}\nBrowser errors: ${errors.join(' | ')}`);
    });
  await page.evaluate(() => window.openMetadata());
  await page.locator('#deck-metadata-title').fill('Apresentação editada');
  await page.locator('#deck-metadata-author').fill('Autora de teste');
  await page.locator('.additional-details > summary').click();
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await page.locator('[data-reference-key]').fill('smith2024');
  await page.locator('[data-reference-value]').fill('Smith, 2024. Referência de teste.');
  await page.getByRole('button', { name: 'Salvar metadados', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('dialog.deck-metadata-dialog').open);
  const metadataResult = await page.evaluate(() => ({ title: window.editor.title, metadata: window.editor.metadados }));
  assert.equal(metadataResult.title, 'Apresentação editada');
  assert.equal(metadataResult.metadata.autor, 'Autora de teste');
  assert.equal(metadataResult.metadata.referencias.smith2024, 'Smith, 2024. Referência de teste.');
  const metadataUndo = await page.evaluate(() => {
    const ok = window.editor.desfazer();
    return { ok, title: window.editor.title, metadata: window.editor.metadados };
  });
  assert.equal(metadataUndo.ok, true);
  assert.equal(metadataUndo.title, 'Cidade de 15 minutos');
  assert.equal(metadataUndo.metadata, undefined);
  const metadataRedo = await page.evaluate(() => {
    const ok = window.editor.refazer();
    return { ok, title: window.editor.title, metadata: window.editor.metadados };
  });
  assert.equal(metadataRedo.ok, true);
  assert.equal(metadataRedo.title, 'Apresentação editada');
  assert.equal(metadataRedo.metadata.autor, 'Autora de teste');
  const metadataRoundtrip = await page.evaluate(() => {
    const saved = window.editor.paraNDJSON();
    const result = window.editor.abrirNDJSON(saved);
    return { result, saved, again: window.editor.paraNDJSON() };
  });
  assert.equal(metadataRoundtrip.result.ok, true);
  assert.equal(metadataRoundtrip.again, metadataRoundtrip.saved, 'metadata round-trip');
  assert.deepEqual(api, [], 'Edição não deve chamar API/parser');
  assert.deepEqual(errors, []);
  console.log('Metadados globais e referências: salvar/desfazer/refazer/reabrir passaram; sem chamadas de API/parser.');
} finally {
  await browser?.close();
  await Promise.all([unlink(html), unlink(component)]);
}
