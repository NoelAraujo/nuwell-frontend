// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { writeFile, readFile, unlink } from 'node:fs/promises';
import { aguardarAssentar, aguardarFontes } from '../lib/aguardar.mjs';
const root = new URL('../../', import.meta.url).pathname;
const fixture = `.equacao-comentarios-topo-${process.pid}`;
const links = (await readFile(root + 'index.html', 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
await writeFile(
  root + fixture + '.svelte',
  `<script>
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
import {editor} from '/src/lib/state/editor.svelte';
window.eqEditor = editor;
const eq={id:'eq',type:'equacao',data:{latex:'x+x=2',tamanho:44,cor:'#df3333',legenda:'Comentários em ocorrências diferentes.',anotacoesEquacao:{estilo:'proximos',alvos:[{id:'primeiro',seletor:{tipo:'trecho',inicio:0,fim:1,latex:'x'}},{id:'segundo',seletor:{tipo:'trecho',inicio:2,fim:3,latex:'x'}}],comentarios:[{id:'a',alvo:'primeiro',titulo:'Primeira ocorrência'},{id:'b',alvo:'segundo',titulo:'Segunda ocorrência'}]}}};
editor.slides=[{...editor.slides[0],blocks:[eq,{id:'neighbor',type:'equacao',data:{latex:'x=1',legenda:''}}],grid:{colunas:[1],linhas:[1,3],areas:[['eq'],['neighbor']]}}];
</script><div class="composition-stage"><div class="main-preview" style="width:calc(100vw - 40px);margin-top:130px"><DeckSlide slide={editor.slides[0]} editMode={true}/></div></div>`,
);
await writeFile(
  root + fixture + '.html',
  `<!doctype html><html><head>${links}</head><body><script type="module">import {mount} from 'svelte';import F from './${fixture}.svelte';mount(F,{target:document.body});</script></body></html>`,
);
const server = await createServer({ root, server: { host: '127.0.0.1', port: 0, hmr: false } });
await server.listen();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 820 } });
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/' + fixture + '.html');
  await page.locator('.eq-note').first().waitFor();
  await aguardarFontes(page);
  await aguardarAssentar(page, { alvo: '.eq-note' });
  await page.locator('[data-block="neighbor"]').evaluate((el) => (el.style.background = 'white'));
  for (const [width, size] of [
    [1100, 80],
    [780, 44],
    [390, 24],
  ]) {
    await page.setViewportSize({ width, height: 820 });
    await page.evaluate((size) => {
      window.eqEditor.slides[0].blocks[0].data.tamanho = size;
    }, size);
    await page.waitForFunction(() => {
      const block = document.querySelector('[data-block="eq"]').getBoundingClientRect();
      return [...document.querySelectorAll('.eq-note')].every((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.width > 0 &&
          r.height > 0 &&
          r.left >= block.left - 1 &&
          r.right <= block.right + 1 &&
          r.top >= block.top - 1 &&
          r.bottom <= block.bottom + 1
        );
      });
    });
    assert.equal(await page.locator('.eq-note').count(), 2);
    assert.equal(await page.locator('.katex-error').count(), 0);
    await page.screenshot({ path: `/tmp/equacao-comentarios-primeiro-bloco-${width}.png` });
  }
  console.log('PASS: comments for repeated terms stay within their equation block across viewport sizes');
} finally {
  await browser.close();
  await server.close();
  await unlink(root + fixture + '.html');
  await unlink(root + fixture + '.svelte');
}
