// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';
const root = new URL('../../', import.meta.url).pathname;
const fixture = `.text-scroll-${process.pid}`;
let server, browser;
try {
  const links = (await readFile(root + 'index.html', 'utf8')).match(/<link[^>]+>/g).join('\n');
  await writeFile(
    root + fixture + '.svelte',
    `<script lang="ts">
import PresentationDialog from '/src/lib/components/PresentationDialog.svelte';
import {editor} from '/src/lib/state/editor.svelte';
import {contentScale} from '/src/lib/zoom/contentScale.svelte';
import {presentationMotion} from '/src/lib/slides/presentationMotion.svelte';
import {presentationNavigation} from '/src/lib/presentation/presentationNavigation.svelte';
let player;
const texto=Array.from({length:24},(_,i)=>'Trecho '+i+': '+('Este texto precisa de leitura e revelação gradual dentro da apresentação ').repeat(4)+'.').join(' ');
editor.slides=[{...editor.slides[0],id:1,layout:'coluna',blocks:[{id:'text',type:'texto',data:{texto}}],grid:{colunas:[1],linhas:[1],areas:[['text']],rolagem:true}}];editor.active=0;
contentScale.set(2);presentationNavigation.scrollBeforeAdvance=true;
presentationMotion.setTransition('none');presentationMotion.updateAnimation('mode','reveal');presentationMotion.updateAnimation('appearStyle','blur-dim');presentationMotion.updateAnimation('equationMorph',false);presentationMotion.updateAnimation('granularity',{block:'parts',text:'sentence',list:'item'});
</script><button id="open" onclick={()=>player.open(0)}>Abrir</button><PresentationDialog bind:this={player} />`,
  );
  await writeFile(
    root + fixture + '.html',
    `<!doctype html><html><head>${links}</head><body><script type="module">import {mount} from 'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.body});</script></body></html>`,
  );
  server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  browser = await chromium.launch({ headless: true, executablePath: '/usr/bin/chromium-browser' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  // A small clipped tail must not trigger a nearly full-page jump, even when scaled.
  const geometry = await page.evaluate(async () => {
    const { fragmentPageScrollTop } = await import('/src/lib/presentation/fragmentScroll.ts');
    const { visibleSlideScrollLimit } = await import('/src/lib/presentation/visibleSlideScroll.ts');
    const root = document.createElement('div');
    root.className = 'deck-slide';
    root.dataset.presentationMode = 'reveal';
    root.dataset.appearStyle = 'blur-dim';
    root.style.cssText = 'position:fixed;left:0;top:0;transform:scale(1.5);transform-origin:top left';
    root.innerHTML =
      '<div style="height:100px;width:400px;overflow:auto"><div id="active" style="height:120px">Atual</div><div data-fragment-state="future" style="height:1000px">Futuro</div></div>';
    document.body.append(root);
    const scroll = root.firstElementChild,
      fragment = scroll.firstElementChild;
    const forward = fragmentPageScrollTop(scroll, fragment, 1);
    scroll.scrollTop = forward;
    const again = fragmentPageScrollTop(scroll, fragment, 1);
    const limit = visibleSlideScrollLimit(scroll);
    root.dataset.presentationMode = 'spotlight';
    const spotlightLimit = visibleSlideScrollLimit(scroll);
    root.remove();
    return { forward, again, limit, spotlightLimit };
  });
  assert.ok(geometry.forward <= 29 && geometry.forward >= 20, JSON.stringify(geometry));
  assert.equal(geometry.again, geometry.forward);
  assert.ok(geometry.limit < 40, 'blurred future is not a scrolling destination');
  assert.equal(geometry.spotlightLimit, geometry.limit, 'spotlight also follows the revealed step');
  await page.locator('#open').click();
  const samples = [];
  for (let i = 0; i < 32; i++) {
    const state = await page.evaluate(() => {
      const scroller = document.querySelector('#presentation-dialog .deck-content');
      const active = scroller.querySelector('[data-fragment-state="current"]');
      return { top: scroller.scrollTop, step: Number(active?.dataset.fragmentIndex ?? 0) };
    });
    samples.push(state);
    if (samples.length > 1)
      assert.ok(
        state.top >= samples.at(-2).top - 2,
        `forward reveal must not bounce upward: ${JSON.stringify(samples)}`,
      );
    await page.keyboard.press('ArrowRight');
    // A tecla pode rolar o slide (smooth scroll) antes de avançar o fragmento; espera o efeito assentar.
    await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const scroller = document.querySelector('#presentation-dialog .deck-content');
          if (!scroller) return reject(new Error('scroller da apresentação ausente'));
          const inicio = performance.now();
          let anteriorTop = scroller.scrollTop;
          let estaveis = 0;
          const quadro = () => {
            const top = scroller.scrollTop;
            const semAnimacaoFinita = document
              .getAnimations()
              .every((a) => a.playState !== 'running' || a.effect?.getComputedTiming?.().iterations === Infinity);
            estaveis = top === anteriorTop && semAnimacaoFinita ? estaveis + 1 : 0;
            anteriorTop = top;
            if (estaveis >= 3) return resolve(true);
            if (performance.now() - inicio > 8000) return reject(new Error('a revelação não assentou'));
            requestAnimationFrame(quadro);
          };
          requestAnimationFrame(quadro);
        }),
    );
  }
  assert.ok(samples.at(-1).step > 4, `text must keep revealing: ${JSON.stringify(samples)}`);
  assert.ok(samples.at(-1).top > 100, 'long text scrolls');
  assert.deepEqual(errors, []);
  console.log(
    'PASS: bounded page movement, scaled slide, blurred future excluded, forward text reveal without upward bouncing',
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(root + fixture + ext).catch(() => {})));
}
