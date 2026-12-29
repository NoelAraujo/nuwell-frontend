// MEMÓRIA: não remover este import. Execute via ./scripts/teste-memoria-limitada.sh node scripts/entropia-tabela-browser.mjs [chromium].
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { converterMarkdown } from '../../src/lib/importacao/markdown.ts';
const { deck } = converterMarkdown(`## A tensão cresce com a corrente

A tabela apresenta três leituras feitas nos mesmos terminais de um resistor mantido à temperatura constante durante todo o ensaio.

| Corrente (A) | Tensão (V) |
|---|---|
| 1 | 5 |
| 2 | 10 |
| 3 | 15 |

A razão entre a tensão e a corrente vale cinco ohms em todas as linhas. Esse valor é a resistência.`);
const temp = (process.env.NUWELL_PROJECT_ROOT = await mkdtemp(join(tmpdir(), 'entropia-tabela-')));
const file = 'entropia-tabela-' + process.pid + '.html';
let server, browser;
try {
  const css = (await readFile('index.html', 'utf8')).match(/<link rel="stylesheet"[^>]+>/g).join('\n');
  await writeFile(
    file,
    `<!doctype html><html lang="pt-BR"><head>${css}<style>.main-preview{width:1060px!important}</style></head>
<body><script type="module">
import { mount } from 'svelte';
import SlideStage from '/src/lib/components/SlideStage.svelte';
import { editor } from '/src/lib/state/editor.svelte';
import { contentScale } from '/src/lib/zoom/contentScale.svelte';
editor.slides=${JSON.stringify(deck.slides)};
editor.active=0;
editor.entropyEnabled=true;
editor.showSlideLabels=true;
contentScale.alturaAcompanha=false;
window.editor=editor;
window.escala=contentScale;
mount(SlideStage,{target:document.body});
</script></body></html>`,
    { flag: 'wx' },
  );
  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, ws: false }, logLevel: 'error' });
  await server.listen();
  browser = await chromium.launch({ executablePath: process.argv[2] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(10000);
  const erros = [];
  page.on('pageerror', (e) => {
    erros.push(e.message);
    console.error(e.message);
  });
  page.on('console', (m) => {
    if (m.type() === 'warning') console.log(m.text().slice(0, 200));
  });
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/' + file);
  const pill = page.locator('.entropy-pill'),
    card = page.locator('[data-redistribuir-tabela]');
  await pill.click();
  const antes = await page.evaluate(() => JSON.stringify(window.editor.slide));

  await card.waitFor();
  const fontes = () =>
    page.evaluate(() => {
      const medida = (tipo) =>
        Math.round(
          Math.min(
            ...Array.from(document.querySelectorAll('#main-preview [data-block-type="' + tipo + '"]')).flatMap((b) => {
              const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
              const valores = [];
              while (walker.nextNode()) {
                const no = walker.currentNode;
                if (!no.textContent.trim()) continue;
                const el = no.parentElement;
                if (el.getBoundingClientRect().height)
                  valores.push(parseFloat(getComputedStyle(el).fontSize) * el.currentCSSZoom);
              }
              return valores;
            }),
          ),
        );
      return [medida('texto'), medida('tabela')];
    });
  const [textoAntes, tabelaAntes] = await fontes();
  const [antesPrevisto, depoisPrevisto, scorePrevisto] = (await card.locator('p').innerText())
    .match(/\d+/g)
    .map(Number);
  assert.equal(antesPrevisto, textoAntes);
  assert.ok(depoisPrevisto > antesPrevisto);
  assert.ok(
    await page
      .locator('.entropy-sug-card')
      .filter({ hasText: /Dividir em 2 slides|Split into 2 slides/ })
      .count(),
  );
  assert.equal(await page.evaluate(() => JSON.stringify(window.editor.slide)), antes);
  assert.equal(
    (await page.locator('.entropy-sug-card').first().getAttribute('data-redistribuir-tabela')) !== null,
    true,
  );
  await card.locator('button').click();
  await page.waitForFunction(
    (score) => document.querySelector('.entropy-pill').title.includes('H ' + score + ','),
    scorePrevisto,
  );
  assert.deepEqual(await fontes(), [depoisPrevisto, tabelaAntes]);
  console.log({ antesPrevisto, depoisPrevisto, tabelaAntes, scorePrevisto });
  const depois = await page.evaluate(() => JSON.stringify(window.editor.slide));
  assert.notDeepEqual(JSON.parse(depois).grid.linhas, JSON.parse(antes).grid.linhas);
  assert.deepEqual(JSON.parse(depois).blocks, JSON.parse(antes).blocks);
  assert.ok(await page.evaluate(() => window.editor.desfazer()));
  assert.deepEqual(await page.evaluate(() => JSON.parse(JSON.stringify(window.editor.slide))), JSON.parse(antes));
  await pill.click();
  await card.waitFor();
  await page.evaluate(() => (window.escala.alturaAcompanha = true));
  await card.waitFor({ state: 'detached' });
  assert.ok(await page.locator('.entropy-action-btn').count());
  assert.deepEqual(erros, []);
} finally {
  await browser?.close();
  await server?.close();
  await rm(file, { force: true });
  await rm(temp, { recursive: true, force: true });
}
