// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
/** Real presentation dialog regression for content zoom in browser fullscreen. */
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarAssentar } from '../lib/aguardar.mjs';
const root = new URL('../../', import.meta.url).pathname;
const name = `.figure-fullscreen-${process.pid}`;
let server, browser;
try {
  const links = (await readFile(root + 'index.html', 'utf8')).match(/<link[^>]+>/g).join('\n');
  const image =
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#078080"/></svg>',
    );
  await writeFile(
    root + name + '.svelte',
    `<script lang="ts">
import {tick} from 'svelte';
import PresentationDialog from '/src/lib/components/PresentationDialog.svelte';
import {editor} from '/src/lib/state/editor.svelte.ts';
import {contentScale} from '/src/lib/zoom/contentScale.svelte.ts';
import {presentationMotion} from '/src/lib/slides/presentationMotion.svelte.ts';
let player=$state<PresentationDialog>();
const image=${JSON.stringify(image)};
const makeSlide=(id:number)=>({...editor.slides[0],id,layout:'coluna',square:false,category:'Zoom',number:String(id),footer:'',credit:'',grid:{colunas:[1],linhas:[1],areas:[['image']],rolagem:true},blocks:[{id:'image',type:'figura',data:{tipo:'imagem',imagem:image,alt:'Fullscreen zoom fixture',legenda:'',opcoesLatex:'width=25%,height=auto,keepaspectratio'}}]});
editor.title='Fullscreen zoom';editor.slides=[makeSlide(1),makeSlide(2),makeSlide(3)];editor.active=0;editor.timerEnabled=false;editor.showSlideCounter=true;
contentScale.set(1);contentScale.alturaAcompanha=false;
presentationMotion.updateAnimation('mode','static');presentationMotion.setTransition('none');presentationMotion.setTransitionSpeed(2);
const bridge=window as any;bridge.openPlayer=async(index=0)=>{await player?.open(index);await tick()};bridge.setTransition=(v:string)=>presentationMotion.setTransition(v as any);bridge.setMode=(v:string)=>presentationMotion.updateAnimation('mode',v as any);
</script>
<button id="request-fullscreen" onclick={()=>document.documentElement.requestFullscreen()}>Enter fullscreen</button>
<PresentationDialog bind:this={player}/>`,
  );
  await writeFile(
    root + name + '.html',
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">${links}</head><body><main></main><script type="module">import{mount,tick}from'svelte';import Fixture from './${name}.svelte';mount(Fixture,{target:document.querySelector('main')});await tick();window.ready=true;</script></body></html>`,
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${name}.html`);
  await page.waitForFunction(() => window.ready);
  await page.locator('#request-fullscreen').click();
  await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
  await page.evaluate(() => window.openPlayer(0));
  const dialog = page.locator('dialog#presentation-dialog[open]');
  await dialog.waitFor();
  await page.waitForFunction(() => {
    const images = [...document.querySelectorAll('dialog[open] .present-rendered-slide img')];
    return images.length === 1 && images.every((i) => i.complete && i.naturalWidth === 400);
  });
  const slider = dialog.locator('.content-scale-slider');
  const zoom = async (n) => {
    await slider.evaluate((el, v) => {
      el.value = String(v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, n);
    await aguardarAssentar(page, { alvo: 'dialog[open] .present-rendered-slide' });
  };
  const measure = () =>
    page.evaluate(() => {
      const slide = document.querySelector('dialog[open] .present-rendered-slide'),
        img = slide?.querySelector('img'),
        box = img?.getBoundingClientRect();
      return {
        dialogOpen: document.querySelector('dialog[open]')?.open,
        fullscreen: Boolean(document.fullscreenElement),
        scale: getComputedStyle(document.querySelector('dialog[open]')).getPropertyValue('--deck-content-scale').trim(),
        zoom: document.querySelector('dialog[open] .content-scale-value')?.textContent,
        slideWidth: slide?.clientWidth,
        imageWidth: img?.offsetWidth,
        imageHeight: img?.offsetHeight,
        boundsWidth: box?.width,
        boundsHeight: box?.height,
        imageStyle: img?.getAttribute('style'),
        slideClass: slide?.className,
      };
    });
  const one = await measure();
  assert.equal(one.dialogOpen, true);
  assert.equal(one.fullscreen, true);
  assert.equal(one.scale, '1');
  assert.ok(
    one.imageWidth > 0 && one.slideWidth > 0,
    `fullscreen slide and media are laid out: ${JSON.stringify(one)}`,
  );
  await zoom(110);
  const oneTen = await measure();
  assert.equal(oneTen.scale, '1.1');
  assert.equal(oneTen.zoom, '110%');
  assert.ok(
    oneTen.imageWidth > one.imageWidth * 1.05 && oneTen.imageWidth <= one.imageWidth * 1.12 + 1,
    `110% changes physical width without a jump: ${JSON.stringify({ one, oneTen })}`,
  );
  await zoom(200);
  const two = await measure();
  assert.equal(two.scale, '2');
  assert.equal(two.zoom, '200%');
  assert.ok(
    two.imageWidth > one.imageWidth * 1.5,
    `200% changes physical width in the real dialog: ${JSON.stringify({ one, two })}`,
  );
  await zoom(50);
  const half = await measure();
  assert.equal(half.scale, '0.5');
  assert.equal(half.zoom, '50%');
  assert.ok(
    half.imageWidth < one.imageWidth * 0.6,
    `50% shrinks physical width in the real dialog: ${JSON.stringify({ one, half })}`,
  );

  await page.evaluate(() => {
    window.setMode('static');
    window.setTransition('fade');
  });
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() =>
    document.querySelector('dialog[open] .present-slide-counter')?.textContent?.includes('2'),
  );
  await aguardarAssentar(page, { alvo: 'dialog[open] .present-rendered-slide' });
  const faded = await measure();
  assert.equal(faded.dialogOpen, true);
  assert.equal(faded.fullscreen, true);
  assert.equal(faded.scale, '0.5');
  assert.ok(faded.imageWidth > 0, `fade transition leaves live media sized: ${JSON.stringify(faded)}`);

  await page.evaluate(() => window.setTransition('cube'));
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(
    () => document.querySelector('dialog[open] .swiper-slide-active .present-rendered-slide img')?.complete,
    { timeout: 45000 },
  );
  const cubed = await measure();
  assert.equal(cubed.dialogOpen, true);
  assert.equal(cubed.fullscreen, true);
  assert.equal(cubed.scale, '0.5');
  assert.ok(cubed.imageWidth > 0, `swiper live face keeps media dimensions: ${JSON.stringify(cubed)}`);
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify(
      { result: 'PASS', noneTransition: { one, oneTen, two, half }, fadeTransition: faded, swiperCube: cubed, errors },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(root + name + ext).catch(() => {})));
}
