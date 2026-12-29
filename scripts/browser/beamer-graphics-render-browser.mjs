// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
/** Verifica a escala gráfica natural do Taylor proporcional ao tamanho do slide. */
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../../', import.meta.url));
const name = `.beamer-graphics-render-${process.pid}`;
const htmlPath = `${root}${name}.html`;
const componentPath = `${root}${name}.svelte`;
const links = (await readFile(`${root}index.html`, 'utf8')).match(/<link[^>]+>/g).join('\n');
const ratioFixture = 'https://fixture.invalid/taylor-scale.svg';
const jpgFixture = 'https://fixture.invalid/getty_ts.jpg';
const trimFixture = 'https://fixture.invalid/eras_tour_ts.jpg';
const trimOptions = String.raw`width=\linewidth,trim=450 1300 450 50,clip`;
const jpgBytes = await readFile(`${root}projetos/taylor-swift-demo-beamer-modular-7be2cabf/origem/images/getty_ts.jpg`);
const trimBytes = await readFile(
  `${root}projetos/taylor-swift-demo-beamer-modular-7be2cabf/origem/images/eras_tour_ts.jpg`,
);
const component = `<script lang="ts">
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
const makeSlide=(id:number,image:string)=>({id,layout:'photo',square:false,category:'Taylor',number:'05',footer:'',credit:'',spacing:'normal',contentScale:1,grid:{colunas:[1],linhas:[1],areas:[['image']],rolagem:false},blocks:[{id:'image',type:'figura',data:{tipo:'imagem',imagem:image,alt:'Foto Taylor',legenda:'',opcoesLatex:'scale=0.22'}}]});
const svgSlide:any=makeSlide(1,${JSON.stringify(ratioFixture)});
const jpgSlide:any=makeSlide(2,${JSON.stringify(jpgFixture)});
const trimSlide:any={...makeSlide(3,${JSON.stringify(trimFixture)}),blocks:[{id:'image',type:'figura',data:{tipo:'imagem',imagem:${JSON.stringify(trimFixture)},alt:'Foto Taylor recortada',legenda:'',opcoesLatex:${JSON.stringify(trimOptions)}}}]};
</script>
<main><section id="stage" style="width:900px"><DeckSlide slide={svgSlide} skeleton={false} /></section><section id="thumbnail" style="width:320px"><DeckSlide slide={svgSlide} ariaHidden skeleton={false} /></section><section id="jpg-stage" style="width:900px"><DeckSlide slide={jpgSlide} skeleton={false} /></section><section id="jpg-thumbnail" style="width:320px"><DeckSlide slide={jpgSlide} ariaHidden skeleton={false} /></section><section id="trim-stage" style="width:900px"><DeckSlide slide={trimSlide} skeleton={false} /></section><section id="trim-thumbnail" style="width:320px"><DeckSlide slide={trimSlide} ariaHidden skeleton={false} /></section></main>`;
await writeFile(componentPath, component);
await writeFile(
  htmlPath,
  `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">${links}</head><body><main id="target"></main><script type="module">import{mount,tick}from'svelte';import Fixture from './${name}.svelte';mount(Fixture,{target:document.querySelector('#target')});await tick();window.ready=true;</script></body></html>`,
);

let vite;
let browser;
try {
  vite = await createServer({ root, server: { port: 0, strictPort: false, host: '127.0.0.1' }, clearScreen: false });
  await vite.listen();
  const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://fixture.invalid/*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="680" height="980"><rect width="680" height="980" fill="#167c68"/></svg>',
    }),
  );
  await page.route(jpgFixture, (route) => route.fulfill({ status: 200, contentType: 'image/jpeg', body: jpgBytes }));
  await page.route(trimFixture, (route) => route.fulfill({ status: 200, contentType: 'image/jpeg', body: trimBytes }));
  await page.goto(`${origin}/${name}.html`);
  await page.waitForFunction(() => window.ready);
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.d-photo img')].every((image) => image.complete && image.naturalWidth > 0),
  );
  const result = await page.evaluate(() =>
    Object.fromEntries(
      ['#stage', '#thumbnail', '#jpg-stage', '#jpg-thumbnail', '#trim-stage', '#trim-thumbnail'].map((surface) => {
        const figure = document.querySelector(`${surface} .d-photo`);
        const image = figure.querySelector('img');
        const box = image.getBoundingClientRect();
        const media = image.parentElement;
        const mediaBox = media.getBoundingClientRect();
        return [
          surface,
          {
            width: box.width,
            height: box.height,
            slideWidth: figure.closest('.deck-slide').getBoundingClientRect().width,
            naturalWidth: image.naturalWidth,
            naturalHeight: image.naturalHeight,
            mediaWidth: mediaBox.width,
            mediaHeight: mediaBox.height,
            mediaOverflow: getComputedStyle(media).overflow,
            imageLeft: Number.parseFloat(image.style.left || '0'),
            imageTop: Number.parseFloat(image.style.top || '0'),
            maxWidth: getComputedStyle(image).maxWidth,
            maxHeight: getComputedStyle(image).maxHeight,
            captions: figure.querySelectorAll('figcaption').length,
          },
        ];
      }),
    ),
  );
  const stage = result['#stage'];
  const thumbnail = result['#thumbnail'];
  const jpgStage = result['#jpg-stage'];
  const jpgThumbnail = result['#jpg-thumbnail'];
  const trimStage = result['#trim-stage'];
  const trimThumbnail = result['#trim-thumbnail'];
  for (const [full, mini] of [
    [stage, thumbnail],
    [jpgStage, jpgThumbnail],
  ]) {
    assert.ok(
      full.width < full.mediaWidth && full.height < full.mediaHeight,
      `scale shrinks the fitted image inside the stage cell: ${JSON.stringify(full)}`,
    );
    assert.ok(
      mini.width < mini.mediaWidth && mini.height < mini.mediaHeight,
      `scale shrinks the fitted image inside the thumbnail cell: ${JSON.stringify(mini)}`,
    );
    assert.ok(
      Math.abs(full.width / full.slideWidth - mini.width / mini.slideWidth) < 0.003,
      'scaled image keeps its proportion of slide width',
    );
    assert.ok(
      Math.abs(full.height / full.slideWidth - mini.height / mini.slideWidth) < 0.003,
      'scaled image keeps its proportion of slide height',
    );
  }
  assert.equal(jpgStage.naturalWidth, 1492);
  assert.equal(jpgStage.naturalHeight, 2048);
  assert.equal(trimStage.naturalWidth, 2073);
  assert.equal(trimStage.naturalHeight, 2591);
  for (const surface of [trimStage, trimThumbnail]) {
    assert.equal(surface.mediaOverflow, 'hidden');
    assert.ok(
      surface.width >= surface.mediaWidth - 2,
      `trimmed image covers crop viewport width: ${JSON.stringify(surface)}`,
    );
    assert.ok(
      surface.height >= surface.mediaHeight - 2,
      `trimmed image covers crop viewport height: ${JSON.stringify(surface)}`,
    );
    assert.ok(
      surface.imageLeft < 0 && surface.imageTop < 0,
      `intrinsic trim is applied before fitting the crop: ${JSON.stringify(surface)}`,
    );
  }
  for (const surface of [stage, thumbnail, jpgStage, jpgThumbnail]) {
    assert.equal(surface.maxWidth, 'none');
    assert.equal(surface.maxHeight, 'none');
    assert.equal(surface.captions, 0, 'empty caption bar is absent');
  }
  for (const surface of Object.values(result)) assert.equal(surface.captions, 0, 'empty caption bar is absent');
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({ result: 'PASS', stage, thumbnail, jpgStage, jpgThumbnail, trimStage, trimThumbnail }, null, 2),
  );
} finally {
  await browser?.close();
  await vite?.close();
  await Promise.all([unlink(htmlPath).catch(() => {}), unlink(componentPath).catch(() => {})]);
}
