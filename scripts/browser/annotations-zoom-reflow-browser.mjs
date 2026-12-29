// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { writeFile, unlink, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarAssentar } from '../lib/aguardar.mjs';

// Verificação de ausência de reflow: depois de assentar, a geometria não pode mudar.
// A pausa é a janela em que uma segunda passada de layout apareceria.
const ESPERA_ESTABILIDADE_MS = 150;

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.annotations-reflow-${process.pid}`;
const projectRoot = await mkdtemp(join(tmpdir(), 'nuwell-reflow-'));
const previousRoot = process.env.NUWELL_PROJECT_ROOT;
process.env.NUWELL_PROJECT_ROOT = projectRoot;
let server, browser;
const documento = {
  estilo: 'chamadas',
  alvos: [
    { id: 'a', seletor: { tipo: 'trecho', inicio: 6, fim: 7, latex: 'a' } },
    { id: 'b', seletor: { tipo: 'trecho', inicio: 9, fim: 10, latex: 'b' } },
  ],
  comentarios: [
    { id: 'ca', alvo: 'a', titulo: 'meu A', texto: 'nao sei', posicoes: { chamadas: { x: 0.12, y: 0.14 } } },
    {
      id: 'cb',
      alvo: 'b',
      titulo: 'meu B',
      texto: 'parece legal, mas vai cair na prova',
      posicoes: { chamadas: { x: 0.33, y: 0.81 } },
    },
  ],
};
try {
  await writeFile(
    join(root, `${fixture}.svelte`),
    `<script>
import EquacaoAnotada from '/src/lib/block-studio/equacao/EquacaoAnotada.svelte';
let zoom = $state(1);
const documento = ${JSON.stringify(documento)};
window.reflowFixture = { zoom(value) { zoom = value; }, documento() { return JSON.parse(JSON.stringify(documento)); } };
</script>
<main style="width:100%;height:650px;font-size:{zoom * 40}px;--panel:#fff;--ink:#171717;--line:#ccc;--muted:#555;--accent:#397b8b"><EquacaoAnotada latex={'\\\\frac{a}{b} = c'} {documento}/></main>`,
  );
  await writeFile(
    join(root, `${fixture}.html`),
    `<!doctype html><html><body><script type="module">import {mount} from 'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.body});</script></body></html>`,
  );
  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, ws: false } });
  await server.listen();
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 850 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.locator('.eq-note').nth(1).waitFor();
  await page.evaluate(() => document.fonts.ready);
  const read = () =>
    page.evaluate(() => {
      const box = (element) => {
        const r = element.getBoundingClientRect();
        return { x: r.x, y: r.y, largura: r.width, altura: r.height };
      };
      return {
        area: box(document.querySelector('.eq-annotations-readonly')),
        formula: box(document.querySelector('.katex-html')),
        notes: [...document.querySelectorAll('.eq-note')].map(box),
      };
    });
  const overlap = (a, b) =>
    Math.min(a.x + a.largura, b.x + b.largura) - Math.max(a.x, b.x) > 1 &&
    Math.min(a.y + a.altura, b.y + b.altura) - Math.max(a.y, b.y) > 1;
  for (const width of [1200, 560]) {
    await page.setViewportSize({ width, height: 850 });
    for (const zoom of [1, 3.1, 5, 1]) {
      await page.evaluate((value) => window.reflowFixture.zoom(value), zoom);
      await aguardarAssentar(page, { alvo: '.eq-note' });
      const geometry = await read();
      if (zoom === 3.1) await page.screenshot({ path: `/tmp/nuwell-annotations-reflow-${width}.png` });
      for (const note of geometry.notes) {
        assert.ok(
          !overlap(note, geometry.formula),
          `sem colisão com fórmula: ${width}/${zoom}: ${JSON.stringify(geometry)}`,
        );
        assert.ok(note.x >= geometry.area.x - 1 && note.y >= geometry.area.y - 1);
        assert.ok(note.x + note.largura <= geometry.area.x + geometry.area.largura + 1);
        assert.ok(note.y + note.altura <= geometry.area.y + geometry.area.altura + 1);
      }
      assert.ok(!overlap(...geometry.notes), 'notas separadas');
      assert.equal(await page.locator('.eq-layout-status').textContent(), '', 'sem aviso falso de sobreposição');
      await page.waitForTimeout(ESPERA_ESTABILIDADE_MS);
      assert.deepEqual(await read(), geometry, 'geometria estabiliza');
      assert.deepEqual(
        await page.evaluate(() => window.reflowFixture.documento()),
        documento,
        'sem regravar overrides',
      );
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    'PASS: anotações respeitam fórmula, limites, estabilidade e posições persistidas em dois tamanhos e quatro zooms',
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(join(root, `${fixture}${ext}`)).catch(() => {})));
  await rm(projectRoot, { recursive: true, force: true });
  if (previousRoot === undefined) delete process.env.NUWELL_PROJECT_ROOT;
  else process.env.NUWELL_PROJECT_ROOT = previousRoot;
}
