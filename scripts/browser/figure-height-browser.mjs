// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
/** Real slider + global growth preference: tall media must grow the grid row. */
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarAssentar } from '../lib/aguardar.mjs';
const root = new URL('../../', import.meta.url).pathname;
const name = `.figure-height-${process.pid}`;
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
let options=$state('width=\\\\linewidth,height=0.45\\\\textheight,keepaspectratio');
const slide=$derived({id:1,layout:'coluna',square:false,category:'Altura',number:'01',footer:'',blocks:[{id:'image',type:'figura',data:{tipo:'imagem',imagem:${JSON.stringify(image)},alt:'Retrato',legenda:'',opcoesLatex:options}},{id:'after',type:'texto',data:{texto:'Conteúdo depois da figura'}}],grid:{colunas:[1],linhas:[1,1],areas:[['image'],['after']],rolagem:true}});
</script>
<ContentScaleDock/>
<label><input type="checkbox" checked={contentScale.alturaAcompanha} onchange={e=>contentScale.alturaAcompanha=e.currentTarget.checked}/>Permitir rolagem no slide</label>
<select aria-label="Opções" bind:value={options}><option value="width=\\\\linewidth,height=0.45\\\\textheight,keepaspectratio">height 0.45</option><option value="width=\\\\linewidth,height=0.28\\\\textheight,keepaspectratio">height 0.28</option><option value="height=0.52\\\\textheight,keepaspectratio">height 0.52</option><option value="scale=0.22">scale</option><option value="">natural</option><option value="width=\\\\linewidth,trim=10 20 10 20,clip">crop</option></select>
<div id="stage" style:--deck-content-scale={contentScale.css}><DeckSlide {slide} alturaAcompanha={contentScale.alturaAcompanha} skeleton={false}/></div>
<div id="presentation" style:--deck-content-scale={contentScale.css}><DeckSlide {slide} alturaAcompanha={contentScale.alturaAcompanha} skeleton={false}/></div>
<div id="thumbnail"><DeckSlide {slide} skeleton={false}/></div>`,
  );
  await writeFile(
    root + name + '.html',
    `<!doctype html><html><head>${links}<style>#stage,#presentation{width:900px}#thumbnail{width:320px}</style></head><body><main></main><script type="module">import{mount}from'svelte';import Fixture from './${name}.svelte';mount(Fixture,{target:document.querySelector('main')})</script></body></html>`,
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
  await page.waitForFunction(
    () => document.images.length === 3 && [...document.images].every((i) => i.complete && i.naturalWidth),
  );
  const settle = () => aguardarAssentar(page, { alvo: '#stage' });
  const zoom = async (n) => {
    await page.locator('.content-scale-slider').evaluate((el, v) => {
      el.value = String(v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, n);
    await settle();
  };
  const measure = () =>
    page.evaluate(() =>
      Object.fromEntries(
        ['stage', 'presentation', 'thumbnail'].map((id) => {
          const root = document.querySelector('#' + id),
            node = root.querySelector('img'),
            viewport = node.parentElement,
            img = node.getBoundingClientRect(),
            figure = root.querySelector('figure').getBoundingClientRect(),
            after = root.querySelector('.d-intro').getBoundingClientRect(),
            content = root.querySelector('.deck-content');
          return [
            id,
            {
              zoom: document.querySelector('.content-scale-value')?.textContent,
              mediaScale: getComputedStyle(node).getPropertyValue('--deck-content-scale'),
              imageStyle: node.getAttribute('style'),
              imageWidth: img.width,
              imageOffsetWidth: node.offsetWidth,
              imageHeight: img.height,
              imageOffsetHeight: node.offsetHeight,
              viewportWidth: viewport.offsetWidth,
              viewportHeight: viewport.offsetHeight,
              imageBottom: img.bottom,
              figureHeight: figure.height,
              figureOffsetHeight: root.querySelector('figure').offsetHeight,
              figureBottom: figure.bottom,
              afterTop: after.top,
              scrollHeight: content.scrollHeight,
              clientHeight: content.clientHeight,
            },
          ];
        }),
      ),
    );
  const fixed = await measure();
  await zoom(200);
  const fixedBig = await measure();
  assert.ok(
    fixedBig.stage.imageOffsetWidth <= fixedBig.stage.viewportWidth + 1 &&
      fixedBig.stage.imageOffsetHeight <= fixedBig.stage.viewportHeight + 1,
    'fixed mode remains within the original cell at 200%',
  );
  await zoom(50);
  const fixedSmall = await measure();
  assert.ok(
    fixedSmall.stage.imageOffsetWidth < fixed.stage.imageOffsetWidth * 0.6,
    'fixed mode physically shrinks to 50%',
  );
  await zoom(100);
  const fixedRestored = await measure();
  assert.ok(
    Math.abs(fixedRestored.stage.imageOffsetWidth - fixed.stage.imageOffsetWidth) < 2,
    'fixed mode restores the 100% baseline',
  );
  await page.getByLabel('Permitir rolagem no slide').check();
  await zoom(200);
  const grown = await measure();
  for (const surface of ['stage', 'presentation']) {
    assert.ok(grown[surface].figureHeight > fixed[surface].figureHeight * 1.15, JSON.stringify({ fixed, grown }));
    assert.ok(
      grown[surface].imageOffsetHeight > fixed[surface].imageOffsetHeight * 1.5,
      'explicit height option must not cap zoom',
    );
    assert.ok(grown[surface].afterTop >= grown[surface].figureBottom - 1, 'next block is pushed down');
    assert.ok(grown[surface].imageBottom <= grown[surface].figureBottom + 1, 'image is contained in expanded block');
  }
  await zoom(500);
  const overflow = await measure();
  assert.ok(
    overflow.stage.scrollHeight > overflow.stage.clientHeight,
    'slide scrolls when permitted content exceeds its available height',
  );
  assert.equal(grown.thumbnail.figureHeight, fixed.thumbnail.figureHeight);
  await page.locator('#stage').evaluate((node) => (node.style.scale = '.5'));
  await zoom(300);
  const scaled = await measure();
  assert.ok(
    Math.abs(scaled.stage.figureHeight * 2 - scaled.presentation.figureHeight) < 2,
    'height accounts for canvas display zoom',
  );
  await page.locator('#stage').evaluate((node) => (node.style.scale = '1'));
  await zoom(100);
  const small = await measure();
  assert.ok(
    grown.stage.figureHeight > small.stage.figureHeight * 1.5,
    `height shrinks back with zoom ${JSON.stringify({ grown, small })}`,
  );
  for (const [option, label] of [
    ['scale=0.22', 'scale'],
    ['', 'natural'],
    ['width=\\\\linewidth,trim=10 20 10 20,clip', 'crop'],
    ['width=\\\\linewidth,height=0.28\\\\textheight,keepaspectratio', 'height 0.28'],
    ['height=0.52\\\\textheight,keepaspectratio', 'height 0.52'],
  ]) {
    await page.getByLabel('Opções').selectOption({ label });
    await zoom(100);
    const start = await measure();
    await zoom(200);
    const next = await measure();
    if (['crop', 'natural', 'height 0.28', 'height 0.52'].includes(label)) {
      assert.ok(next.stage.viewportWidth <= start.stage.viewportWidth + 1, 'full-cell media remains bounded at 200%');
      await zoom(50);
      const half = await measure();
      assert.ok(half.stage.imageOffsetWidth < start.stage.imageOffsetWidth * 0.6, `${label} physically shrinks at 50%`);
    } else
      assert.ok(
        next.stage.figureOffsetHeight > start.stage.figureOffsetHeight * 1.5,
        `portrait ${option} responds to zoom: ${JSON.stringify({ start, next })}`,
      );
    assert.ok(next.stage.afterTop >= next.stage.figureBottom - 1);
    await zoom(100);
    const back = await measure();
    assert.ok(
      Math.abs(back.stage.figureOffsetHeight - start.stage.figureOffsetHeight) < 2,
      'zoom cycle does not accumulate',
    );
  }
  await page.getByLabel('Opções').selectOption({ label: 'height 0.45' });
  await zoom(100);
  await page.getByLabel('Permitir rolagem no slide').uncheck();
  await settle();
  const restored = await measure();
  assert.ok(Math.abs(restored.stage.figureHeight - fixed.stage.figureHeight) < 1, 'disabling restores original layout');
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify(
      {
        result: 'PASS',
        fixed: fixed.stage,
        grown: grown.stage,
        thumbnailUnchanged: true,
        restored: restored.stage,
        errors,
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.html', '.svelte'].map((ext) => unlink(root + name + ext).catch(() => {})));
}
