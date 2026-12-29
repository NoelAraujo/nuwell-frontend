// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
/** Browser regression for zoom state established before a raster finishes loading. */
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarAssentar } from '../lib/aguardar.mjs';
const root = new URL('../../', import.meta.url).pathname;
const name = `.figure-flow-${process.pid}`;
let server, browser;
try {
  const links = (await readFile(root + 'index.html', 'utf8')).match(/<link[^>]+>/g).join('\n');
  const image =
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="800"><rect width="200" height="800" fill="teal"/></svg>',
    );
  await writeFile(
    root + name + '.svelte',
    `<script lang="ts">
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
import ContentScaleDock from '/src/lib/components/ContentScaleDock.svelte';
import {contentScale} from '/src/lib/zoom/contentScale.svelte';
contentScale.set(1); contentScale.alturaAcompanha=false;
let source=$state('');
let options=$state('width=\\\\linewidth,height=0.45\\\\textheight,keepaspectratio');
setTimeout(()=>source=${JSON.stringify(image)},700);
const slide=$derived({id:1,layout:'coluna',square:false,category:'Flow',number:'01',footer:'',blocks:[{id:'image',type:'figura',data:{tipo:'imagem',imagem:source,alt:'Late image',legenda:'',opcoesLatex:options}},{id:'after',type:'texto',data:{texto:'Texto depois da imagem'}}],grid:{colunas:[1],linhas:[1,1],areas:[['image'],['after']],rolagem:true}});
</script>
<ContentScaleDock />
<select aria-label="Opções" bind:value={options}><option value="width=20%,height=0.45\\\\textheight,scale=0.22,keepaspectratio">width/height/scale</option><option value="width=\\\\linewidth,height=0.45\\\\textheight,keepaspectratio">linewidth/height</option></select>
<div id="stage" style:--deck-content-scale={contentScale.css}><DeckSlide {slide} alturaAcompanha={contentScale.alturaAcompanha || contentScale.value > 1} skeleton={false}/></div>
<div id="thumbnail"><DeckSlide {slide} skeleton={false}/></div>`,
  );
  await writeFile(
    root + name + '.html',
    `<!doctype html><html><head>${links}<style>#stage{width:min(900px,90vw)}#thumbnail{width:320px}</style></head><body><main></main><script type="module">import{mount}from'svelte';import Fixture from './${name}.svelte';mount(Fixture,{target:document.querySelector('main')})</script></body></html>`,
  );
  server = await createServer({
    root,
    server: { port: 0, strictPort: false, host: '127.0.0.1', watch: { ignored: ['**/docs/**'] } },
    clearScreen: false,
  });
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${name}.html`);
  const slider = page.locator('.content-scale-slider');
  const zoom = async (n) => {
    await slider.evaluate((el, v) => {
      el.value = String(v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, n);
  };
  await zoom(200);
  await page.waitForFunction(
    () => [...document.images].length === 2 && [...document.images].every((i) => i.complete && i.naturalWidth === 200),
  );
  const measure = () =>
    page.evaluate(() => {
      const img = document.querySelector('#stage img'),
        figure = img.closest('figure'),
        after = document.querySelector('#stage .d-intro'),
        bounds = img.getBoundingClientRect();
      return {
        width: img.offsetWidth,
        height: img.offsetHeight,
        boundsWidth: bounds.width,
        boundsHeight: bounds.height,
        figureWidth: figure.offsetWidth,
        figureHeight: figure.offsetHeight,
        afterTop: after.getBoundingClientRect().top,
        figureBottom: figure.getBoundingClientRect().bottom,
        style: img.getAttribute('style'),
        zoom: document.querySelector('.content-scale-value').textContent,
        thumbnailWidth: document.querySelector('#thumbnail img').offsetWidth,
      };
    });
  const enlarged = await measure();
  assert.equal(enlarged.zoom, '200%');
  assert.ok(
    enlarged.width > 0 && enlarged.height > 0,
    `late image honors the already selected 200% zoom: ${JSON.stringify(enlarged)}`,
  );
  assert.ok(enlarged.afterTop >= enlarged.figureBottom - 1, 'text after the image is pushed below its expanded figure');
  await zoom(100);
  await aguardarAssentar(page, { alvo: '#stage img' });
  const reset = await measure();
  assert.ok(
    Math.abs(reset.width - enlarged.width / 2) < 3 && Math.abs(reset.height - enlarged.height / 2) < 3,
    `100% restores the 1x visual baseline: ${JSON.stringify({ enlarged, reset })}`,
  );
  assert.equal(reset.thumbnailWidth, enlarged.thumbnailWidth, 'thumbnail remains fixed');
  await page.getByLabel('Opções').selectOption({ label: 'width/height/scale' });
  await zoom(100);
  const oneX = await measure();
  await zoom(110);
  const oneTen = await measure();
  await zoom(120);
  const oneTwenty = await measure();
  await zoom(100);
  const returned = await measure();
  for (const [label, value, factor] of [
    ['110%', oneTen, 1.12],
    ['120%', oneTwenty, 1.22],
    ['returned 100%', returned, 1.12],
  ]) {
    assert.ok(
      value.width <= oneX.width * factor + 1 && value.width >= oneX.width * 0.88 - 1,
      `${label} physical width follows zoom without a layout jump: ${JSON.stringify({ oneX, value })}`,
    );
    assert.ok(
      value.boundsWidth <= oneX.boundsWidth * factor + 1 && value.boundsWidth >= oneX.boundsWidth * 0.88 - 1,
      `${label} rendered width follows zoom without a layout jump: ${JSON.stringify({ oneX, value })}`,
    );
  }
  assert.ok(Math.abs(returned.width - oneX.width) <= 1, '100% returns to the original fixed-mode width');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ result: 'PASS', enlarged, reset, errors }, null, 2));
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.html', '.svelte'].map((ext) => unlink(root + name + ext).catch(() => {})));
}
