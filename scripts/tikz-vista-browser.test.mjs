// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-vista-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { chromium } from 'playwright';
import { aguardarAssentar } from './aguardar.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const fixture = await mkdtemp(join(root, '.tmp-tikz-vista-'));
let server, browser;
// Pausas de propósito para provar AUSÊNCIA de efeito em cada janela observada.
const PAUSA_PROVA_SEM_EFEITO_INTERATIVO_MS = 160;
const PAUSA_PROVA_SEM_RENDER_CONTINUO_MS = 250;
const PAUSA_PROVA_SEM_RENDER_FORA_DE_VISTA_MS = 100;
async function portaLivre() {
  const socket = createNetServer();
  await new Promise((resolve, reject) => socket.listen(0, '127.0.0.1', resolve).once('error', reject));
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  return port;
}
function startVite(port) {
  return new Promise((resolve, reject) => {
    server = spawn(
      process.execPath,
      ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
      { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let errors = '';
    server.stderr.on('data', (chunk) => {
      errors += chunk;
    });
    server.once('error', reject);
    const timeout = setTimeout(() => reject(new Error('Vite startup timed out: ' + errors)), 15000);
    server.stdout.on('data', (chunk) => {
      const match = /http:\/\/127\.0\.0\.1:\d+\//.exec(String(chunk));
      if (match) {
        clearTimeout(timeout);
        resolve(match[0]);
      }
    });
  });
}

try {
  const fixtureSrc = join(fixture, 'src');
  await mkdir(fixtureSrc, { recursive: true });
  await writeFile(
    join(fixture, 'index.html'),
    `<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Teste de rotação</title></head><body><div id="app"></div><script type="module" src="/` +
      basename(fixture) +
      `/src/main.ts"></script></body></html>`,
  );
  await writeFile(
    join(fixtureSrc, 'main.ts'),
    `import { mount } from 'svelte'; import App from './App.svelte'; mount(App, { target: document.getElementById('app')! });`,
  );
  await writeFile(
    join(fixtureSrc, 'App.svelte'),
    `
<script lang="ts">
  import { onMount } from 'svelte'
  import FiguraTikzPropria from '../../src/lib/components/FiguraTikzPropria.svelte'
  import { resolverIdentidadeFigura } from '../../src/lib/tikz/proprio/identidade.ts'
  import { renderizarImagemFigura } from '../../src/lib/tikz/proprio/imagem.ts'
  import { estadoRenderizadorTikz } from '../../src/lib/tikz/proprio/renderizador.ts'
  import type { Figura } from '../../src/lib/tikz/proprio/modelo.ts'
  const identidade = resolverIdentidadeFigura({tinta:'#243c30', texto:'#243c30', secundaria:'#58645d', acento:'#55886a', familiaTexto:'sans-serif', tamanhoTextoPx:16})
  function modelo(z=1): Figura { return { versao:1, unidade:'cm', dimensao:3, camera:{posicao:[5,-7,6], alvo:[0,0,0], cima:[0,0,1]}, elementos:[
    {id:'eixo-x',tipo:'traco',papel:'azul',trechos:[{pontos:[[-3,0,0],[3,0,0]],fechado:false}],traco:true,peso:2,tracejado:'solido',setaInicio:false,setaFim:true,preenchimento:null,opacidade:1},
    {id:'eixo-y',tipo:'traco',papel:'vermelho',trechos:[{pontos:[[0,-3,0],[0,3,0]],fechado:false}],traco:true,peso:2,tracejado:'solido',setaInicio:false,setaFim:true,preenchimento:null,opacidade:1},
    {id:'diagonal',tipo:'traco',papel:'verde',trechos:[{pontos:[[-2,-2,-2*z],[2,2,2*z]],fechado:false}],traco:true,peso:3,tracejado:'solido',setaInicio:false,setaFim:false,preenchimento:null,opacidade:1},
    {id:'ponto',tipo:'ponto',papel:'laranja',pos:[1,1,2*z],tamanho:4}
  ]}}
  let figura = $state(modelo())
  let imagem = $state<any>()
  let interactive = $state(true)
  let escondido = $state(false)
  let renderCallbacks = $state(0)
  let resolucoes = $state<number[]>([])
  let cameras = $state<any[]>([])
  let erros = $state<string[]>([])
  let eventosPai = $state(0)
  let ultimaContagem = $state(0)
  let marcacoes = $state<string[]>([])
  const onimagem = (nova:any) => { renderCallbacks += 1; marcacoes = [...marcacoes, JSON.stringify(nova.camera)]; resolucoes = [...resolucoes, nova.resolucao]; cameras = [...cameras, nova.camera]; imagem = nova }
  onMount(async () => { imagem = await renderizarImagemFigura(figura, identidade, {resolucao:1}); (window as any).__figura = figura; (window as any).__estado = () => estadoRenderizadorTikz(); (window as any).__callbacks = () => renderCallbacks; (window as any).__eventosPai = () => eventosPai; (window as any).__marcacoes = () => marcacoes; (window as any).__resolucoes = () => resolucoes; (window as any).__cameras = () => cameras; (window as any).__pngEntrada = () => imagem.png; (window as any).__raceFigura = () => { const node = document.querySelector('.preview.desktop .figura-tikz-propria') as HTMLDivElement; node.setPointerCapture = () => {}; node.hasPointerCapture = () => false; const bounds = node.getBoundingClientRect(); node.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:91,button:0,clientX:bounds.x+20,clientY:bounds.y+20})); node.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerId:91,clientX:bounds.x+120,clientY:bounds.y+80})); requestAnimationFrame(() => { figura = modelo(-1.7); (window as any).__figura = figura; void renderizarImagemFigura(figura, identidade, {resolucao:1}).then(nova => { imagem = nova }) }) } })
  async function trocarModelo() { figura = modelo(-1.7); (window as any).__figura = figura; imagem = await renderizarImagemFigura(figura, identidade, {resolucao:1}) }
  function erro(entrada:unknown) { erros = [...erros, String(entrada)] }
</script>
<svelte:head><link rel="stylesheet" href="/` +
      basename(fixture) +
      `/design.css"></svelte:head>
<main class="deck-slide"><section class="fixture-parent" onpointerdown={() => eventosPai += 1} onkeydown={() => eventosPai += 1}>
  <div class="topbar"><button id="toggle" onclick={() => interactive = !interactive}>Alternar interação</button><button id="hide" onclick={() => escondido = !escondido}>Ocultar quadro</button><button id="replace" onclick={trocarModelo}>Trocar modelo</button><output id="error">{erros.join('|')}</output></div>
  {#if imagem}<div class="preview-row" class:hidden={escondido}>
    <div class="preview desktop"><span>Desktop</span><FiguraTikzPropria {figura} {imagem} {identidade} {interactive} label="Eixos no espaço" {onimagem} onerro={erro} /></div>
    <div class="preview mobile"><span>Mobile</span><FiguraTikzPropria {figura} {imagem} {identidade} {interactive} label="Eixos no espaço" {onimagem} onerro={erro} /></div>
  </div>{/if}
</section></main>
`,
  );
  await writeFile(
    join(fixture, 'design.css'),
    `@import '/src/styles/base.css'; :root{--accent:#55886a}.deck-slide{width:100vw;height:100vh;aspect-ratio:auto;container-type:inline-size;padding:1rem;background:#eef2ed}.fixture-parent{height:100%;display:flex;flex-direction:column;gap:1rem}.topbar{display:flex;gap:.5rem;align-items:center}.topbar button{font:var(--deck-font-sm);padding:.5rem}.preview-row{display:grid;grid-template-columns:minmax(0,2fr) minmax(240px,1fr);gap:1rem;flex:1;min-height:0}.preview{position:relative;min-height:0;display:grid;place-items:center;background:#fff;border:1px solid #ccd5ce;border-radius:var(--deck-radius,8px);overflow:hidden}.preview>span{position:absolute;inset:.5rem auto auto .6rem;font:var(--deck-font-sm);color:#58645d}.preview :global(.figura-tikz-propria){width:90%;height:88%;margin-top:1rem}.preview.mobile{width:100%;max-width:360px;justify-self:center}.hidden{display:none!important}@media(max-width:720px){.deck-slide{padding:.5rem}.preview-row{grid-template-columns:1fr;grid-template-rows:minmax(340px,1fr) minmax(540px,1.4fr);overflow:auto}.preview.desktop{min-height:340px}.preview.mobile{min-height:540px}}
`,
  );
  const port = await portaLivre();
  const origin = await startVite(port);
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 }, deviceScaleFactor: 1 });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(origin + basename(fixture) + '/');
  const img = page.locator('.preview.desktop img');
  await img.waitFor({ timeout: 30000 });
  await page.waitForFunction(() => window.__estado?.().quadros >= 1, null, { timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('.preview.desktop img')?.naturalWidth > 0, null, {
    timeout: 30000,
  });
  const originalSrc = await img.getAttribute('src');
  const beforeModel = await page.evaluate(() => JSON.stringify(window.__figura));
  const beforeCallbacks = await page.evaluate(() => window.__callbacks());
  const frameBox = await page.locator('.preview.desktop .figura-tikz-propria').boundingBox();
  await page.mouse.move(frameBox.x + frameBox.width * 0.45, frameBox.y + frameBox.height * 0.45);
  await page.mouse.down();
  await page.mouse.move(frameBox.x + frameBox.width * 0.7, frameBox.y + frameBox.height * 0.62, { steps: 5 });
  await page.mouse.up();
  await page.waitForFunction((src) => document.querySelector('.preview.desktop img')?.src !== src, originalSrc, {
    timeout: 10000,
  });
  await page.waitForFunction(
    (base) => window.__callbacks?.() > base && window.__resolucoes?.().at(-1) === 2,
    beforeCallbacks,
    { timeout: 10000 },
  );
  const rotatedSrc = await img.getAttribute('src');
  assert.notEqual(rotatedSrc, originalSrc, 'drag must produce a different PNG');
  assert.equal(
    await page.evaluate(() => JSON.stringify(window.__figura)),
    beforeModel,
    'temporary camera must not mutate the model',
  );
  assert.ok(await page.evaluate(() => document.querySelector('.preview.desktop img')?.alt === 'Eixos no espaço'));
  assert.ok(
    await page
      .locator('.preview.desktop img')
      .evaluate((node) => node.decoding === 'async' && node.naturalWidth > 0 && node.naturalHeight > 0),
  );
  assert.equal(await page.evaluate(() => window.__eventosPai()), 0, 'active pointer gesture must not bubble to parent');
  await page.locator('.preview.desktop .figura-tikz-propria').focus();
  const callbacksBeforeArrow = await page.evaluate(() => window.__callbacks());
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction((src) => document.querySelector('.preview.desktop img')?.src !== src, rotatedSrc, {
    timeout: 10000,
  });
  await page.waitForFunction(
    (base) => window.__callbacks?.() > base && window.__resolucoes?.().at(-1) === 2,
    callbacksBeforeArrow,
    { timeout: 10000 },
  );
  const keySrc = await img.getAttribute('src');
  assert.notEqual(keySrc, rotatedSrc, 'arrow keys must rotate');
  assert.equal(
    await page.evaluate(() => window.__eventosPai()),
    0,
    'active arrow keys must not reach presentation handler',
  );
  const callbacksBeforeHome = await page.evaluate(() => window.__callbacks());
  await page.keyboard.press('Home');
  await page.waitForFunction(
    (base) => window.__callbacks?.() > base && window.__resolucoes?.().at(-1) === 2,
    callbacksBeforeHome,
    { timeout: 10000 },
  );
  assert.deepEqual(
    await page.evaluate(() => window.__cameras().at(-1)),
    { posicao: [5, -7, 6], alvo: [0, 0, 0], cima: [0, 0, 1] },
    'Home must restore original camera',
  );
  assert.notEqual(await img.getAttribute('src'), rotatedSrc, 'Home must produce the original view PNG');

  await page.locator('#toggle').click();
  const passiveSource = await img.getAttribute('src');
  const passiveFrame = await page.evaluate(() => window.__estado().quadros);
  const passiveBox = await page.locator('.preview.desktop .figura-tikz-propria').boundingBox();
  await page.mouse.move(passiveBox.x + passiveBox.width * 0.4, passiveBox.y + passiveBox.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(passiveBox.x + passiveBox.width * 0.7, passiveBox.y + passiveBox.height * 0.65, { steps: 4 });
  await page.mouse.up();
  await page.locator('.preview.desktop .figura-tikz-propria').focus();
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(PAUSA_PROVA_SEM_EFEITO_INTERATIVO_MS);
  assert.equal(await img.getAttribute('src'), passiveSource, 'interactive=false must ignore pointer and keys');
  assert.equal(await page.evaluate(() => window.__estado().quadros), passiveFrame, 'interactive=false must not draw');
  await page.locator('#toggle').click();

  const stillFrame = await page.evaluate(() => window.__estado().quadros);
  await page.waitForTimeout(PAUSA_PROVA_SEM_RENDER_CONTINUO_MS);
  assert.equal(
    await page.evaluate(() => window.__estado().quadros),
    stillFrame,
    'idle component must not continuously render',
  );
  await page.locator('#hide').click();
  const hiddenFrame = await page.evaluate(() => window.__estado().quadros);
  await page.waitForTimeout(PAUSA_PROVA_SEM_RENDER_FORA_DE_VISTA_MS);
  assert.equal(
    await page.evaluate(() => window.__estado().quadros),
    hiddenFrame,
    'out-of-view component must suspend rendering',
  );
  await page.locator('#hide').click();

  await aguardarAssentar(page, { alvo: '.preview.desktop' });
  const callbacksBeforeRace = await page.evaluate(() => window.__callbacks());
  await page.evaluate(() => window.__raceFigura());
  await page.waitForFunction(
    () =>
      window.__pngEntrada?.().includes('data:image/png') &&
      window.__figura?.elementos?.[2]?.trechos?.[0]?.pontos?.[0]?.[2] === 3.4,
  );
  await page.waitForFunction(
    () => document.querySelector('.preview.desktop img')?.src === window.__pngEntrada(),
    null,
    { timeout: 10000 },
  );
  const callbacksAfterRace = await page.evaluate(() => window.__callbacks());
  const raceMarks = await page.evaluate((from) => window.__marcacoes().slice(from), callbacksBeforeRace);
  assert.equal(
    callbacksAfterRace,
    callbacksBeforeRace,
    'obsolete in-flight result must not call onimagem after model changes: ' + JSON.stringify(raceMarks),
  );
  assert.equal(
    await page.evaluate(() => JSON.stringify(window.__figura.camera.posicao)),
    JSON.stringify([5, -7, 6]),
    'replacement prop must remain authoritative',
  );

  const focus = page.locator('.preview.desktop .figura-tikz-propria');
  await page.locator('#replace').focus();
  await page.keyboard.press('Tab');
  assert.equal(
    await focus.evaluate((node) => node === document.activeElement),
    true,
    'Tab must reach the interactive frame',
  );
  const ring = await focus.evaluate(
    (node) => getComputedStyle(node).outlineStyle !== 'none' && parseFloat(getComputedStyle(node).outlineWidth) > 0,
  );
  assert.ok(ring, 'interactive frame needs a visible keyboard focus ring');
  const desktop = join(tmpdir(), 'tikz-vista-desktop-mobile.png');
  await page.screenshot({ path: desktop, fullPage: true });
  await page.setViewportSize({ width: 430, height: 900 });
  await page.screenshot({ path: join(tmpdir(), 'tikz-vista-mobile.png'), fullPage: true });
  assert.deepEqual(pageErrors, []);
  console.log(`TikZ vista browser PASS. Capturas: ${desktop} e ${join(tmpdir(), 'tikz-vista-mobile.png')}`);
} finally {
  await browser?.close();
  if (server?.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise((resolve) => server.once('exit', resolve));
  }
  await rm(fixture, { recursive: true, force: true });
}
