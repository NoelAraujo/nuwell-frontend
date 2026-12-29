// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarAssentar } from '../lib/aguardar.mjs';
const root = new URL('../../', import.meta.url).pathname,
  fixture = `.slide-rolagem-${process.pid}`;
let server, browser;
try {
  const links = (await readFile(root + 'index.html', 'utf8')).match(/<link[^>]+>/g).join('\n');
  const image =
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="800"><rect width="200" height="800" fill="teal"/></svg>',
    );
  await writeFile(
    root + fixture + '.svelte',
    `<script>
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
import ContentScaleDock from '/src/lib/components/ContentScaleDock.svelte';
import {contentScale} from '/src/lib/zoom/contentScale.svelte';
contentScale.alturaAcompanha=false;contentScale.set(1);
window.scale=contentScale;
const slide={id:1,layout:'coluna',square:false,category:'Teste',number:'01',footer:'',contentScale:1.5,blocks:[
{id:'text',type:'texto',data:{texto:${JSON.stringify('Texto longo para conferir os limites verticais do slide. '.repeat(35))}}},
{id:'image',type:'figura',data:{tipo:'imagem',imagem:${JSON.stringify(image)},alt:'Imagem alta',legenda:''}}
],grid:{colunas:[1],linhas:[1,1],areas:[['text'],['image']],rolagem:true}};
</script>
<ContentScaleDock/>
{#each ['palco','apresentacao','miniatura'] as context}<div data-context={context} style:width={context==='miniatura'?'240px':'850px'} style:--deck-content-scale={contentScale.css}><DeckSlide {slide} alturaAcompanha={contentScale.alturaAcompanha} skeleton={false}/></div>{/each}`,
  );
  await writeFile(
    root + fixture + '.html',
    `<!doctype html><html><head>${links}</head><body><script type="module">import{mount}from'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.body});</script></body></html>`,
  );
  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true,
  });
  const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.waitForFunction(() => [...document.images].every((image) => image.complete && image.naturalWidth));
  const measurements = () =>
    page.locator('[data-context] .deck-content').evaluateAll((elements) =>
      elements.map((el) => ({
        fixed: el.hasAttribute('data-altura-fixa'),
        scroll: el.hasAttribute('data-rolagem'),
        height: el.clientHeight,
        total: el.scrollHeight,
        overflow: getComputedStyle(el).overflowY,
        blocks: [...el.children].map((b) => ({
          bottom: b.getBoundingClientRect().bottom,
          max: el.getBoundingClientRect().bottom,
          overflow: getComputedStyle(b).overflowY,
        })),
        image: el.querySelector('img')?.getBoundingClientRect().height,
        figure: el.querySelector('figure')?.getBoundingClientRect().height,
      })),
    );
  for (const scale of [1, 2, 5]) {
    await page.evaluate((value) => window.scale.set(value), scale);
    await aguardarAssentar(page, { alvo: '[data-context="palco"] .deck-content' });
    const containedText = await page.locator('[data-context] [data-block="text"]').evaluateAll((blocks) =>
      blocks.every((block) => {
        const bounds = block.getBoundingClientRect();
        const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
        let text;
        while ((text = walker.nextNode())) {
          if (!text.textContent.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(text);
          for (const rect of range.getClientRects())
            if (
              rect.width &&
              rect.height &&
              (rect.left < bounds.left - 1 ||
                rect.right > bounds.right + 1 ||
                rect.top < bounds.top - 1 ||
                rect.bottom > bounds.bottom + 1)
            )
              return false;
        }
        return true;
      }),
    );
    assert.ok(containedText, 'todo o texto renderizado cabe no bloco, sem depender do corte por overflow');
    for (const item of await measurements()) {
      assert.ok(item.fixed && !item.scroll);
      assert.equal(item.overflow, 'hidden');
      for (const block of item.blocks) {
        assert.ok(block.bottom <= block.max + 1);
        assert.equal(block.overflow, 'hidden');
      }
      assert.ok(item.image <= item.figure + 1, 'imagem não cresce além do bloco');
    }
  }
  await page.evaluate(() => {
    window.scale.set(2);
    window.scale.alturaAcompanha = true;
  });
  await aguardarAssentar(page, { alvo: '[data-context="palco"] .deck-content' });
  for (const item of await measurements()) {
    assert.ok(item.scroll && !item.fixed);
    assert.ok(item.total > item.height, 'ligada permite rolagem');
  }
  await page.evaluate(() => (window.scale.alturaAcompanha = false));
  await aguardarAssentar(page, { alvo: '[data-context="palco"] .deck-content' });
  for (const item of await measurements()) {
    assert.ok(item.fixed && !item.scroll);
    for (const block of item.blocks) assert.ok(block.bottom <= block.max + 1);
  }
  assert.deepEqual(errors, []);
  console.log(
    'Rolagem desligada respeitada em layouts com rolagem, escalas 100–500%, texto/imagem e três tamanhos; ligar/desligar restaura a geometria.',
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all([
    unlink(root + fixture + '.svelte').catch(() => {}),
    unlink(root + fixture + '.html').catch(() => {}),
  ]);
}
