// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.annotations-passive-${process.pid}`;
const projectRoot = await mkdtemp(join(tmpdir(), 'nuwell-annotations-passive-'));
const previousRoot = process.env.NUWELL_PROJECT_ROOT;
process.env.NUWELL_PROJECT_ROOT = projectRoot;
let server;
let browser;

const documentoInicial = {
  estilo: 'chamadas',
  alvos: [{ id: 'alvo-x', seletor: { tipo: 'trecho', inicio: 0, fim: 1, latex: 'x' } }],
  comentarios: [
    {
      id: 'nota-auto',
      alvo: 'alvo-x',
      titulo: 'Nota automática',
      texto: 'Texto que continua medindo corretamente após redimensionar o palco.',
    },
    {
      id: 'nota-manual',
      alvo: 'alvo-x',
      titulo: 'Nota com posição manual',
      texto: 'Esta nota mantém seu override apenas na composição de chamadas.',
      posicoes: { chamadas: { x: 0.31, y: 0.27 } },
    },
  ],
};

try {
  const links = (await readFile(join(root, 'index.html'), 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  await writeFile(
    join(root, `${fixture}.svelte`),
    `<script lang="ts">
import EquacaoAnotacoes from '/src/lib/block-studio/equacao/EquacaoAnotacoes.svelte';
let latex = $state('x+x=2');
let documento = $state(${JSON.stringify(documentoInicial)});
let chamadasOnchange = $state(0);
function onchange() { chamadasOnchange += 1; }
window.passiveFixture = {
  atualizarEstilo(estilo) { documento = { ...documento, estilo }; },
  obterDocumento() { return JSON.parse(JSON.stringify(documento)); },
  obterChamadasOnchange() { return chamadasOnchange; },
};
</script>
<main id="surface"><EquacaoAnotacoes {latex} anotacoes={documento} {onchange} /></main>`,
  );
  await writeFile(
    join(root, `${fixture}.html`),
    `<!doctype html><html><head>${links}</head><body><script type="module">import {mount} from 'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.body});</script></body></html>`,
  );

  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
    headless: true,
  });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.locator('.eq-annotations-stage .eq-note').nth(1).waitFor();
  await page.evaluate(() => document.fonts?.ready);

  const documentoBase = await page.evaluate(() => window.passiveFixture.obterDocumento());
  const estilos = ['chamadas', 'chaves', 'margem', 'proximos'];
  for (const estilo of estilos) {
    await page.evaluate((value) => window.passiveFixture.atualizarEstilo(value), estilo);
    await page.waitForFunction((expected) => window.passiveFixture.obterDocumento().estilo === expected, estilo);
    await page.locator('.eq-annotations-stage .eq-note').nth(1).waitFor();
    const recebido = await page.evaluate(() => window.passiveFixture.obterDocumento());
    assert.deepEqual(recebido, { ...documentoBase, estilo }, `prop externa preservada em ${estilo}`);
    assert.equal(
      await page.evaluate(() => window.passiveFixture.obterChamadasOnchange()),
      0,
      `render não chama onchange em ${estilo}`,
    );
    assert.deepEqual(
      recebido.comentarios[1].posicoes,
      documentoBase.comentarios[1].posicoes,
      'override manual continua só no documento fornecido',
    );
  }

  // Retorna à composição com override, para verificar foco e edição cancelada sem publicar.
  await page.evaluate(() => window.passiveFixture.atualizarEstilo('chamadas'));
  const docAntesInteracao = await page.evaluate(() => window.passiveFixture.obterDocumento());
  const notaManual = page.locator('.eq-annotations-stage .eq-note[data-annotation-comment="nota-manual"]');
  await notaManual.scrollIntoViewIfNeeded();
  await notaManual.click();
  assert.equal(await page.evaluate(() => window.passiveFixture.obterChamadasOnchange()), 0, 'clique simples é passivo');
  await notaManual.dblclick();
  await page.locator('.eq-comment-edit').waitFor();
  assert.equal(
    await page.locator('.eq-comment-edit input[aria-label="Título"]').inputValue(),
    documentoBase.comentarios[1].titulo,
  );
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.locator('.eq-comment-edit').waitFor({ state: 'detached' });
  assert.deepEqual(
    await page.evaluate(() => window.passiveFixture.obterDocumento()),
    docAntesInteracao,
    'Cancelar fecha a edição sem alterar o documento',
  );
  assert.equal(
    await page.evaluate(() => window.passiveFixture.obterChamadasOnchange()),
    0,
    'clique, duplo clique e Cancelar não publicam alterações',
  );

  const medidas = [];
  for (const viewport of [
    { width: 1200, height: 900 },
    { width: 980, height: 820 },
  ]) {
    await page.setViewportSize(viewport);
    for (const zoom of [0.75, 1, 1.25]) {
      await page.locator('#surface').evaluate((element, scale) => {
        element.style.zoom = String(scale);
      }, zoom);
      await page.evaluate(async () => {
        await document.fonts?.ready;
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
      });
      const leitura = await page.evaluate(() => {
        const stage = document.querySelector('.eq-annotations-stage');
        const notes = [...stage.querySelectorAll('.eq-note')];
        const stageBox = stage.getBoundingClientRect();
        return notes.map((note) => {
          const box = note.getBoundingClientRect();
          return {
            widthRatio: box.width / stageBox.width,
            heightRatio: box.height / stageBox.height,
            width: box.width,
            height: box.height,
          };
        });
      });
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))),
          ),
      );
      const leituraSeguinte = await page.evaluate(() => {
        const stage = document.querySelector('.eq-annotations-stage');
        const stageBox = stage.getBoundingClientRect();
        return [...stage.querySelectorAll('.eq-note')].map((note) => {
          const box = note.getBoundingClientRect();
          return {
            widthRatio: box.width / stageBox.width,
            heightRatio: box.height / stageBox.height,
            width: box.width,
            height: box.height,
          };
        });
      });
      assert.equal(leitura.length, 2);
      for (const [index, item] of leitura.entries()) {
        assert.ok(
          Number.isFinite(item.widthRatio) && Number.isFinite(item.heightRatio),
          `medida finita em viewport ${viewport.width} zoom ${zoom}`,
        );
        assert.ok(item.width > 0 && item.height > 0, 'nota conserva dimensões visíveis');
        assert.ok(
          Math.abs(item.widthRatio - leituraSeguinte[index].widthRatio) < 0.01,
          'largura normalizada estabiliza após resize',
        );
        assert.ok(
          Math.abs(item.heightRatio - leituraSeguinte[index].heightRatio) < 0.01,
          'altura normalizada estabiliza após resize',
        );
      }
      medidas.push({ viewport: viewport.width, zoom, leitura });
    }
  }
  for (const viewport of [1200, 980]) {
    const grupo = medidas.filter((item) => item.viewport === viewport);
    assert.equal(grupo.length, 3, `todos os níveis de zoom foram avaliados em ${viewport}`);
  }
  assert.deepEqual(
    await page.evaluate(() => window.passiveFixture.obterDocumento()),
    docAntesInteracao,
    'redimensionar e aplicar zoom não persiste medidas nem posições calculadas',
  );
  assert.equal(await page.evaluate(() => window.passiveFixture.obterChamadasOnchange()), 0);
  assert.deepEqual(errors, []);
  console.log(
    'PASS: props passivas nos quatro estilos, notas auto/manual, edição cancelada e medidas estáveis em resize/zoom',
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(join(root, `${fixture}${ext}`)).catch(() => {})));
  await rm(projectRoot, { recursive: true, force: true });
  if (previousRoot === undefined) delete process.env.NUWELL_PROJECT_ROOT;
  else process.env.NUWELL_PROJECT_ROOT = previousRoot;
}
