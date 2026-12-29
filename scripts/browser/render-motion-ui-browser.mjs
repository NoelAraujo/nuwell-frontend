// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
/** Palco/player isolados: não importa App nem inicia autosave. Requer Vite. */
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../../', import.meta.url));
const name = `.render-motion-ui-${process.pid}`;
const html = `${root}${name}.html`;
const component = `${root}${name}.svelte`;
const links = (await readFile(`${root}index.html`, 'utf8')).match(/<link[^>]+>/g).join('\n');
const tall = String.raw`\begin{align*}\dfrac{a+\dfrac{b}{c}}{d+\dfrac{e}{f}} &= 1 \\ x &= 1 \\ \dfrac{a+\dfrac{b}{c}}{d+\dfrac{e}{f}} &= 2 \\ x &= 2\end{align*}`;

await writeFile(
  component,
  `<script lang="ts">
import {tick} from 'svelte';
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
import PresentationDialog from '/src/lib/components/PresentationDialog.svelte';
import {editor} from '/src/lib/state/editor.svelte.ts';
import {contentScale} from '/src/lib/zoom/contentScale.svelte.ts';
import {presentationMotion} from '/src/lib/slides/presentationMotion.svelte.ts';
import {presentationNavigation} from '/src/lib/presentation/presentationNavigation.svelte.ts';
let player=$state<PresentationDialog>();
const longText=('Este é um trecho extenso de leitura para testar o conteúdo ampliado e a rolagem dentro do slide. '.repeat(90));
const newTypes:any[]=[
 {id:'code',type:'codigo',data:{codigo:'const markup = "<script> literal";\\nconsole.log(markup);',linguagem:'js'}},
 {id:'table',type:'tabela',data:{cabecalhos:Array.from({length:10},(_,index)=>'Campo '+(index+1)),linhas:[Array.from({length:10},(_,index)=>index===9?'IDENTIFICADOR_SEM_QUEBRA_'.repeat(8):'Valor '+(index+1))]}},
 {id:'box',type:'caixa',data:{titulo:'Caixa visível',texto:'Conteúdo da caixa de teste.',estilo:'exemplo'}},
 {id:'source',type:'fonte',data:{formato:'latex',codigo:'\\\\begin{tikzpicture}\\\\draw (0,0) -- (1,1);\\\\end{tikzpicture}',motivo:'Fonte LaTeX preservada'}},
 {id:'image',type:'figura',data:{tipo:'imagem',imagem:'https://fixture.invalid/asset.svg',alt:'Ativo de teste',legenda:'Imagem do fixture'}},
];
const slide=(id:number,blocks:any[])=>({...editor.slides[0],id,layout:'coluna',category:'Teste UI',number:String(id),footer:'',credit:'',grid:{colunas:[1],linhas:blocks.map(()=>1),areas:blocks.map(block=>[block.id]),rolagem:true},blocks});
const tall=${JSON.stringify(tall)};
const staticSlide=slide(1,newTypes);
const columnsSlide={...editor.slides[0],id:2,layout:'columns',category:'Duas colunas',number:'02',footer:'',credit:'',grid:{colunas:[1,1],linhas:[1],areas:[['left','right']]},blocks:[
 {id:'left',type:'texto',data:{texto:'Coluna esquerda'}},{id:'right',type:'texto',data:{texto:'Coluna direita'}},
]};
const longSlide=slide(3,[
 {id:'long-text',type:'texto',data:{texto:longText}},
 {id:'last-equation',type:'equacao',data:{latex:tall,legenda:'Etapas de uma derivação longa'}},
]);
editor.title='Fixture E6/E7';editor.slides=[staticSlide,columnsSlide,longSlide];editor.active=0;
contentScale.set(1);presentationNavigation.scrollBeforeAdvance=true;
presentationMotion.setTransition('none');
presentationMotion.updateAnimation('mode','static');
presentationMotion.updateAnimation('equationMorph',false);
presentationMotion.updateAnimation('equationMorphCompletionView','last');
const bridge=window as any;bridge.editor=editor;bridge.contentScale=contentScale;bridge.motion=presentationMotion;
bridge.openPlayer=async(index=0)=>{await player?.open(index);await tick()};
</script>
<main style="--deck-content-scale:{contentScale.css}">
 <section id="stage" style="width:900px"><DeckSlide slide={staticSlide} skeleton={false} alturaAcompanha /></section>
 <section id="thumbnail" style="width:320px"><DeckSlide slide={staticSlide} ariaHidden skeleton={false} imageLoading="eager" /></section>
 <section id="columns" style="width:900px"><DeckSlide slide={columnsSlide} skeleton={false} alturaAcompanha /></section>
 <button id="open-fullscreen" type="button" onclick={() => document.documentElement.requestFullscreen()}>Fullscreen</button>
 <PresentationDialog bind:this={player} />
</main>
`,
);
await writeFile(
  html,
  `<!doctype html><html lang="en"><head><meta charset="utf-8">${links}</head><body><main id="target"></main><script type="module">import{mount,tick}from'svelte';import Fixture from './${name}.svelte';mount(Fixture,{target:document.querySelector('#target')});await tick();window.ready=true;</script></body></html>`,
);

let browser;
try {
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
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
  let assetRequests = 0;
  await page.route('https://fixture.invalid/*', (route) => {
    assetRequests++;
    return route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#2563eb"/></svg>',
    });
  });
  await page.goto(`${process.env.VITE_URL || 'http://127.0.0.1:5193'}/${name}.html`);
  await page
    .waitForFunction(() => window.ready, { timeout: 15000 })
    .catch((error) => {
      throw Error(`${error.message}\nBrowser errors: ${errors.join(' | ')}`);
    });

  const selectorMap = { codigo: '.d-code', tabela: '.d-table', caixa: '.d-box', fonte: '.d-source' };
  for (const surface of ['#stage', '#thumbnail']) {
    for (const selector of Object.values(selectorMap))
      await page.locator(`${surface} ${selector}`).waitFor({ state: 'attached' });
  }
  const staticSurface = await page.evaluate(() => {
    const count = (surface) =>
      Object.fromEntries(
        ['.d-code', '.d-table', '.d-box', '.d-source'].map((selector) => [
          selector,
          document.querySelectorAll(`${surface} ${selector}`).length,
        ]),
      );
    return { stage: count('#stage'), thumbnail: count('#thumbnail') };
  });
  for (const counts of [staticSurface.stage, staticSurface.thumbnail])
    for (const count of Object.values(counts)) assert.equal(count, 1, 'all new block types are on stage and thumbnail');
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('#stage .d-photo img,#thumbnail .d-photo img')).every(
      (image) => image.complete && image.naturalWidth > 0,
    ),
  );

  const scale = await page.evaluate(async () => {
    const code = document.querySelector('#stage .d-code');
    const one = parseFloat(getComputedStyle(code).fontSize);
    window.contentScale.set(3);
    await new Promise(requestAnimationFrame);
    const three = parseFloat(getComputedStyle(code).fontSize);
    const scroller = document.querySelector('#stage .deck-content');
    return { one, three, ratio: three / one, stageScroll: scroller.scrollHeight > scroller.clientHeight };
  });
  assert.ok(scale.ratio > 2.9 && scale.ratio < 3.1, `stage zoom ratio: ${scale.ratio}`);
  assert.equal(scale.stageScroll, true, 'stage scrolls when content is enlarged');
  const tableOverflow = await page.evaluate(() => {
    const table = document.querySelector('#stage .d-table');
    return { scroll: table.scrollWidth, client: table.clientWidth };
  });
  assert.ok(
    tableOverflow.scroll > tableOverflow.client,
    `wide table scrolls horizontally: ${JSON.stringify(tableOverflow)}`,
  );
  const columns = await page.evaluate(() => {
    const left = document.querySelector('#columns [data-block="left"]').getBoundingClientRect();
    const right = document.querySelector('#columns [data-block="right"]').getBoundingClientRect();
    return { left: left.left, right: right.left, leftWidth: left.width };
  });
  assert.ok(
    columns.right > columns.left + columns.leftWidth * 0.8,
    `two-column layout is rendered: ${JSON.stringify(columns)}`,
  );

  await page.locator('#open-fullscreen').click();
  await page.waitForFunction(() => document.fullscreenElement === document.documentElement, { timeout: 3000 });
  await page.evaluate(() => window.openPlayer(0));
  const playerTypes = await page.evaluate(() =>
    Object.fromEntries(
      ['.d-code', '.d-table', '.d-box', '.d-source'].map((selector) => [
        selector,
        document.querySelectorAll(`#presentation-dialog ${selector}`).length,
      ]),
    ),
  );
  for (const count of Object.values(playerTypes)) assert.equal(count, 1, 'static player renders each new block type');
  await page.waitForFunction(() => {
    const image = document.querySelector('#presentation-dialog .d-photo img');
    return image?.complete && image.naturalWidth > 0;
  });
  const playerScale = await page.evaluate(() =>
    parseFloat(getComputedStyle(document.querySelector('#presentation-dialog .d-code')).fontSize),
  );
  assert.ok(playerScale > scale.one * 2.9, `player inherits content zoom (${playerScale}px)`);
  const playerScroll = await page.evaluate(() => {
    const el = document.querySelector('#presentation-dialog .deck-content');
    return el.scrollHeight > el.clientHeight;
  });
  assert.equal(playerScroll, true, 'player scrolls at 300% content scale');

  assert.equal(
    await page.locator('#presentation-dialog').evaluate((el) => el.open),
    true,
    'presentation remains open in fullscreen',
  );
  await page.evaluate(() => document.exitFullscreen());
  await page.waitForFunction(
    () => document.fullscreenElement === null && !document.querySelector('#presentation-dialog')?.matches(':modal'),
    { timeout: 3000 },
  );

  await page.evaluate(() => window.openPlayer(1));
  const playerColumns = await page.evaluate(() => {
    const left = document.querySelector('#presentation-dialog [data-block="left"]').getBoundingClientRect();
    const right = document.querySelector('#presentation-dialog [data-block="right"]').getBoundingClientRect();
    return { left: left.left, right: right.left, leftWidth: left.width };
  });
  assert.ok(
    playerColumns.right > playerColumns.left + playerColumns.leftWidth * 0.8,
    `two-column player layout: ${JSON.stringify(playerColumns)}`,
  );
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#presentation-dialog')?.matches(':modal'));

  await page.evaluate(async () => {
    window.motion.updateAnimation('mode', 'reveal');
    window.motion.updateAnimation('equationMorph', true);
    window.motion.updateAnimation('equationMorphCompletionView', 'last');
    window.motion.setTransition('none');
    await window.openPlayer(2);
  });
  const equation = page.locator('#presentation-dialog .equation-morph-fragment');
  const positioned = await page.evaluate(async () => {
    const scroller = document.querySelector('#presentation-dialog .deck-content');
    for (let attempt = 0; attempt < 50; attempt++) {
      const state = document.querySelector('#presentation-dialog .equation-morph-fragment')?.dataset.fragmentState;
      if (state === 'current')
        return { attempt, top: scroller.scrollTop, max: scroller.scrollHeight - scroller.clientHeight };
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 240));
    }
    return {
      attempt: 50,
      top: scroller.scrollTop,
      max: scroller.scrollHeight - scroller.clientHeight,
      state: document.querySelector('#presentation-dialog .equation-morph-fragment')?.dataset.fragmentState,
    };
  });
  assert.equal(
    await equation.getAttribute('data-fragment-state'),
    'current',
    `equation reached after scrolling: ${JSON.stringify(positioned)}`,
  );
  const initialScroll = await page.evaluate(async () => {
    const scroller = document.querySelector('#presentation-dialog .deck-content');
    scroller.scrollTop = scroller.scrollHeight;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    return {
      top: scroller.scrollTop,
      max: scroller.scrollHeight - scroller.clientHeight,
      rows: document.querySelectorAll('#presentation-dialog .equation-morph-fragment .morph-current').length,
    };
  });
  assert.ok(initialScroll.max > 4, `equation slide overflows: ${JSON.stringify(initialScroll)}`);
  assert.equal(initialScroll.top, initialScroll.max, 'scroller begins at its bottom edge');

  const morphSamples = [];
  for (let step = 0; step < 3; step++) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(60);
    const sample = await page.evaluate(async () => {
      const scroller = document.querySelector('#presentation-dialog .deck-content');
      const values = [];
      const started = performance.now();
      await new Promise((resolve) => {
        const frame = () => {
          values.push(scroller.scrollTop);
          if (performance.now() - started >= 1200) resolve();
          else requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      });
      return {
        min: Math.min(...values),
        max: Math.max(...values),
        samples: values.length,
        final: scroller.scrollTop,
        scrollHeight: scroller.scrollHeight,
        clientHeight: scroller.clientHeight,
      };
    });
    morphSamples.push(sample);
    assert.ok(sample.samples >= 60, `sampled each animation frame: ${sample.samples}`);
    assert.ok(sample.max - sample.min <= 4, `scrollTop jumped during morph ${step + 1}: ${JSON.stringify(sample)}`);
  }
  const finalEquationVisible = await page.evaluate(() => {
    const scroller = document.querySelector('#presentation-dialog .deck-content');
    const equation = document.querySelector('#presentation-dialog .equation-morph-fragment');
    const row = document.querySelector('#presentation-dialog .morph-current');
    const box = equation.getBoundingClientRect();
    const view = scroller.getBoundingClientRect();
    const text = row.innerText
      .normalize('NFKD')
      .replace(/[\u200b-\u200d]/g, '')
      .replace(/\s+/g, ' ');
    return {
      text,
      equationBottom: box.bottom,
      viewBottom: view.bottom,
      visible: box.top >= view.top - 2 && box.bottom <= view.bottom + 2,
    };
  });
  assert.match(finalEquationVisible.text, /x\s*=\s*2/, 'last equation row is x = 2');
  assert.equal(
    finalEquationVisible.visible,
    true,
    `final equation stays visible: ${JSON.stringify(finalEquationVisible)}`,
  );
  assert.ok(
    assetRequests >= 1,
    `slide asset was resolved (${assetRequests} request(s)); all three rendered images have naturalWidth > 0`,
  );
  assert.deepEqual(api, [], 'isolated rendering never calls project services');
  assert.deepEqual(errors, [], 'no browser errors');
  console.log(
    `Render/motion UI: static types/assets on stage/thumbnail/player; 300% zoom and scroll passed; fullscreen entered/exited; final equation visible; 3 × 1200 ms morph samples stable (max variation ${Math.max(...morphSamples.map((item) => item.max - item.min))} px); no API/parser calls or JS errors.`,
  );
} finally {
  await browser?.close();
  await Promise.all([unlink(html).catch(() => {}), unlink(component).catch(() => {})]);
}
