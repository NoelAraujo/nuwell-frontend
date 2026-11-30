// MEMÓRIA: não remover este import. Execute via npm test -- scripts/objeto3d-controles-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

// Todo campo numérico do estúdio do objeto 3D tem um slider ao lado (e continua aceitando valores fora da faixa do slider).
const rotulo = { id: 'r1', texto: 'Ponta', ponto: { x: 0, y: 0, z: 0.2 }, caixa: { x: 0.7, y: 0.3 } };
const records = [
  { f: 'nuwell/deck/1', v: 3, t: 'Controles 3D' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: '3D' },
    g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['m']] },
  },
  { i: 'm', T: 'objeto3d', d: { rotulos: [rotulo] } },
];

test('objeto3d: cada campo numérico dos controles tem slider', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-object3d-controles-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server;
  let browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(root, 'projetos', 'demo', 'deck.ndjson'),
      records.map((r) => JSON.stringify(r)).join('\n') + '\n',
    );
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(1, 'm');
    });
    const dialog = page.locator('dialog[open]');
    await dialog.waitFor();
    const abrir = async (id) => {
      const voltar = dialog.locator('[data-options-back]');
      if (await voltar.count()) await voltar.click();
      await dialog.locator(`[data-module-tool="${id}"], [data-options-open="${id}"]`).first().click();
      // Sem modelo no rascunho o estúdio abre o catálogo; "Voltar ao modelo" revela os controles numéricos.
      if (id === 'object3dModel') {
        const voltarAoModelo = dialog.getByRole('button', { name: 'Voltar ao modelo', exact: true });
        if (await voltarAoModelo.count()) await voltarAoModelo.click();
      }
    };
    const camposNumericos = () =>
      dialog.locator('.object3d-controls input[type=number], .object3d-controls [role=spinbutton]').count();
    const sliders = () => dialog.locator('.object3d-controls input[type=range]').count();

    for (const [ferramenta, esperado] of [
      ['object3dModel', 7],
      ['object3dCamera', 8],
      ['object3dLight', 1],
      ['object3dAnimation', 2],
    ]) {
      await abrir(ferramenta);
      assert.equal(await sliders(), esperado, `${ferramenta}: sliders`);
      assert.equal(await camposNumericos(), esperado, `${ferramenta}: cada slider com o seu campo numérico`);
    }
    await abrir('object3dLabels');
    await page.evaluate(async () => {
      (await import('/src/lib/block-studio/objeto3d/ui.svelte.ts')).uiObjeto3d.selecionado = 'r1';
    });
    await dialog.locator('input[aria-label="Ponto X"]').first().waitFor();
    assert.equal(await sliders(), 5, 'rótulo: ponto x/y/z e caixa x/y');
    assert.equal(await camposNumericos(), 5);

    // O campo numérico aceita valores além da faixa do slider (a escala, a intensidade e as distâncias não têm teto no arquivo).
    await abrir('object3dModel');
    const escala = dialog.locator('input[aria-label="Escala do modelo"]').last();
    await escala.fill('8');
    await escala.press('Enter');
    const gravada = await page.evaluate(
      async () => (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.modelo.escala,
    );
    assert.equal(gravada, 8, 'escala acima do máximo do slider continua válida');
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
