// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarAssentar } from '../lib/aguardar.mjs';
const root = new URL('../../', import.meta.url).pathname;
const fixture = `.figure-zoom-${process.pid}`;
let server, browser;
try {
  const links = (await readFile(root + 'index.html', 'utf8')).match(/<link[^>]+>/g).join('\n');
  const image =
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="teal"/></svg>',
    );
  await writeFile(
    root + fixture + '.svelte',
    `<script lang="ts">
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
import ContentScaleDock from '/src/lib/components/ContentScaleDock.svelte';
import {contentScale} from '/src/lib/zoom/contentScale.svelte';
contentScale.set(1);
contentScale.alturaAcompanha=true;
let options=$state('width=25%');
const slide=$derived({id:1,layout:'photo',square:false,category:'Zoom',number:'01',footer:'',blocks:[{id:'image',type:'figura',data:{tipo:'imagem',imagem:${JSON.stringify(image)},alt:'Fixture',legenda:'',opcoesLatex:options}}],grid:{colunas:[1],linhas:[1],areas:[['image']]}});
</script>
<ContentScaleDock />
<select aria-label="Opções" bind:value={options}><option value="width=25%">width</option><option value="scale=0.22">scale</option><option value="width=25%,angle=30">rotate</option><option value="width=\\\\linewidth,trim=20 20 20 20,clip">crop</option><option value="">natural</option></select>
<div id="stage" style:--deck-content-scale={contentScale.css}><DeckSlide {slide} alturaAcompanha={contentScale.alturaAcompanha} skeleton={false}/></div>
<div id="presentation" style:--deck-content-scale={contentScale.css}><DeckSlide {slide} alturaAcompanha={contentScale.alturaAcompanha} skeleton={false}/></div>
<div id="thumbnail"><DeckSlide {slide} skeleton={false}/></div>`,
  );
  await writeFile(
    root + fixture + '.html',
    `<!doctype html><html><head>${links}<style>#stage,#presentation{width:min(900px,90vw)}#thumbnail{width:320px}</style></head><body><main></main><script type="module">import{mount}from'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.querySelector('main')})</script></body></html>`,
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
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.waitForFunction(
    () => [...document.images].length === 3 && [...document.images].every((i) => i.complete && i.naturalWidth),
  );
  const zoom = async (value) => {
    await page.locator('.content-scale-slider').evaluate((el, v) => {
      el.value = String(v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    await aguardarAssentar(page, { alvo: '#stage img' });
  };
  const measure = () =>
    page.evaluate(() =>
      Object.fromEntries(
        ['stage', 'presentation', 'thumbnail'].map((id) => {
          const img = document.querySelector('#' + id + ' img'),
            box = img.getBoundingClientRect(),
            frame = img.parentElement.getBoundingClientRect();
          return [
            id,
            {
              w: box.width,
              ow: img.offsetWidth,
              h: box.height,
              oh: img.offsetHeight,
              fw: frame.width,
              fh: frame.height,
              transform: img.style.transform,
              scale: img.style.scale,
            },
          ];
        }),
      ),
    );
  const measurements = {};
  for (const option of ['width=25%', 'scale=0.22', 'width=25%,angle=30']) {
    await page.getByLabel('Opções').selectOption(option);
    await zoom(100);
    const base = await measure();
    await zoom(200);
    const bigger = await measure();
    await zoom(100);
    const back = await measure();
    await zoom(200);
    const repeated = await measure();
    await zoom(50);
    const smaller = await measure();
    for (const surface of ['stage', 'presentation']) {
      assert.ok(
        bigger[surface].ow > base[surface].ow * 1.2,
        `${option} must change physical width before available-width cap: ${JSON.stringify({ base, bigger })}`,
      );
      assert.ok(
        Math.abs(smaller[surface].ow / base[surface].ow - 0.5) < 0.04,
        `${option} 50% should halve physical width`,
      );
      assert.ok(Math.abs(repeated[surface].ow - bigger[surface].ow) < 2, `${option} repeated 200% must not accumulate`);
      assert.ok(Math.abs(back[surface].ow - base[surface].ow) < 2, `${option} 100% restores base`);
      assert.equal(bigger[surface].scale, '', 'viewer zoom is physical sizing, not CSS scale');
    }
    assert.ok(Math.abs(bigger.thumbnail.ow - base.thumbnail.ow) < 1, 'thumbnail stays unchanged');
    if (option.includes('angle'))
      assert.match(
        bigger.stage.transform,
        /rotate/,
        JSON.stringify({ option, base, bigger, smaller, html: await page.locator('#stage img').getAttribute('style') }),
      );
    measurements[option] = { base: base.stage.w, zoom200: bigger.stage.w, zoom50: smaller.stage.w };
  }
  await page.getByLabel('Opções').selectOption('width=25%');
  await zoom(500);
  const capped = await measure();
  assert.ok(capped.stage.ow <= capped.stage.fw + 1);
  await page.getByLabel('Opções').selectOption('');
  await zoom(100);
  const natural = await measure();
  await zoom(50);
  const naturalSmall = await measure();
  assert.ok(Math.abs(naturalSmall.stage.w / natural.stage.w - 0.5) < 0.02);
  await page.getByLabel('Opções').selectOption({ label: 'crop' });
  await zoom(100);
  const crop = await measure();
  await zoom(200);
  const cropBig = await measure();
  await zoom(50);
  const cropSmall = await measure();
  assert.ok(
    cropBig.stage.fw >= crop.stage.fw - 1 && cropBig.stage.fw <= cropBig.stage.ow + 1,
    `crop viewport grows to the cell cap at 200%: ${JSON.stringify({ crop, cropBig })}`,
  );
  assert.ok(
    cropSmall.stage.fw < crop.stage.fw * 0.8,
    `crop viewport shrinks at 50%: ${JSON.stringify({ crop, cropSmall })}`,
  );
  await page.getByLabel('Opções').selectOption('width=25%');
  await page.setViewportSize({ width: 800, height: 1000 });
  await aguardarAssentar(page, { alvo: '#stage' });
  await zoom(500);
  const narrow = await measure();
  assert.ok(narrow.stage.fw <= 720 + 1, `media viewport follows resized viewport ${JSON.stringify(narrow.stage)}`);
  assert.ok(
    narrow.stage.ow <= narrow.stage.fw + 1,
    `image remains within resized viewport ${JSON.stringify(narrow.stage)}`,
  );
  await page.setViewportSize({ width: 1200, height: 1000 });
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({ result: 'PASS', measurements, capped: capped.stage.w, frame: capped.stage.fw, errors }, null, 2),
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(root + fixture + ext).catch(() => {})));
}
