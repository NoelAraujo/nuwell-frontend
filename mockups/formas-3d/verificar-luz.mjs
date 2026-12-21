// MEMÓRIA: não remover este import. Use ./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-luz.mjs
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
//
// Uso: verificar-luz.mjs [--foto CAMINHO.png]
// Peças mínimas de teste (laser, espelho, anteparo) trocam src/catalog/optica/geometrica.js: o teste
// confere o sistema (traçado, feixes, onLight, readings) sem depender das peças finais do catálogo.
import '../../scripts/exigir-limite-memoria.mjs';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const photo = args.includes('--foto') ? args[args.indexOf('--foto') + 1] : null;
const here = fileURLToPath(new URL('.', import.meta.url));

const pieces = `
const nm = (v) => Number(v);
const fmt = (x) => (Math.round(x * 100) / 100).toString().replace('.', ',');
const received = (light) =>
  Object.values(light?.hits || {}).flat().reduce((sum, h) => sum + h.power, 0);
export default {
  groups: [
    {
      name: 'Teste',
      parts: [
        {
          id: 'opt-laser',
          name: 'Laser',
          icon: 'M3 12h18',
          params: [
            { key: 'ligado', label: 'Ligado', value: true },
            { key: 'lambda', label: 'Comprimento de onda', unit: 'nm', min: 380, max: 750, step: 1, value: 633 },
            { key: 'potencia', label: 'Potência', unit: 'mW', min: 0.1, max: 100, value: 5 },
          ],
          optics: (v) => [
            { id: 'fonte', type: 'source', at: [0, 0, 60], normal: [1, 0, 0], wavelength: nm(v.lambda), power: v.potencia, on: v.ligado, beam: 1.5 },
          ],
          build(k) {
            k.box(60, 24, 24, '#273548', { at: [-10, 0, 60] });
          },
        },
        {
          id: 'opt-espelho',
          name: 'Espelho',
          icon: 'M3 12h18',
          params: [],
          optics: () => [{ id: 'espelho', type: 'mirror', at: [0, 0, 60], normal: [-1, 0, 0], size: [60, 60] }],
          build(k) {
            k.box(4, 60, 60, '#8ea2bb', { at: [0, 0, 60] });
          },
        },
        {
          id: 'opt-anteparo',
          name: 'Anteparo',
          icon: 'M3 12h18',
          params: [],
          readings: (v, light) => [['Potência recebida', fmt(received(light)) + ' mW']],
          optics: () => [{ id: 'tela', type: 'screen', at: [0, 0, 60], normal: [-1, 0, 0], size: [160, 160] }],
          build(k) {
            k.box(4, 160, 120, '#f8fafc', { at: [0, 0, 60] });
          },
        },
      ],
    },
  ],
  scenes: [],
};`;
const swap = {
  name: 'luz-de-teste',
  setup(b) {
    b.onLoad({ filter: /src\/catalog\/optica\/geometrica\.js$/ }, () => ({ contents: pieces, loader: 'js' }));
    b.onLoad({ filter: /src\/catalog\/optica\/(ondas|instrumentos|avancada)\.js$/ }, () => ({
      contents: 'export default { groups: [], scenes: [] };',
      loader: 'js',
    }));
  },
};
const { outputFiles } = await build({
  absWorkingDir: here,
  entryPoints: ['src/main.js'],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'Formas3D',
  plugins: [swap],
});
// O mesmo catálogo (com as peças de teste) empacotado para Node, como faz a CLI formas3d.mjs.
const cli = await build({
  absWorkingDir: here,
  entryPoints: ['src/catalog/cli.js'],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  logLevel: 'silent',
  plugins: [swap],
});
globalThis.window ??= { lib3: { THREE: await import('three') } };
const C = await import('data:text/javascript;base64,' + Buffer.from(cli.outputFiles[0].text).toString('base64'));

const problems = [];
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(8000);
  let where = 'início';
  page.on('pageerror', (e) =>
    problems.push(`${where}: ${e.message} ${(e.stack || '').split('\n').slice(1, 4).join(' | ')}`),
  );
  page.on('console', (m) => m.type() === 'error' && problems.push(`${where}: ${m.text().slice(0, 200)}`));
  await page.route('**/dist/editor.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: outputFiles[0].text }),
  );
  await page.goto(new URL('index.html', import.meta.url).href);
  const frames = () =>
    page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const state = () =>
    page.evaluate(() => {
      const F = Formas3D,
        { engine, layers } = F.editor,
        [, , screen] = layers[0].objects,
        r = engine.optics.result();
      // Direção (graus, no plano xy) do segmento que sai do espelho, na origem.
      const seg = r.segments.find(
        (s) => Math.hypot(s.a[0], s.a[1]) < 3 && Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) > 5,
      );
      const angle = seg ? (Math.atan2(seg.b[1] - seg.a[1], seg.b[0] - seg.a[0]) * 180) / Math.PI : null;
      const light = engine.optics.lightOf(screen.id),
        hits = Object.values(light?.hits || {}).flat();
      return {
        beams: r.segments.length,
        angle,
        hits: hits.map((h) => h.point),
        power: hits.reduce((sum, h) => sum + h.power, 0),
        maxX: Math.max(-1e9, ...r.segments.flatMap((s) => [s.a[0], s.b[0]])),
      };
    });

  where = 'cena';
  await page.evaluate(() => {
    Formas3D.openScene({
      id: 'luz',
      name: 'Teste de luz',
      build({ part, step }) {
        part('opt-laser', { x: -200, y: 0, name: 'Laser' });
        part('opt-espelho', { x: 0, y: 0, turn: 45, name: 'Espelho' });
        part('opt-anteparo', { x: 0, y: 250, turn: -90, name: 'Anteparo' });
        step('Luz', { turn: -28, tilt: 58, zoom: 150 });
      },
    });
  });
  await frames();
  await frames();

  // 1. O laser está ligado e há segmentos; o anteparo recebe o feixe refletido.
  let s = await state();
  assert.ok(s.beams >= 2, 'segmentos esperados (laser → espelho → anteparo), há ' + s.beams);
  assert.ok(Math.abs(s.angle - 90) < 0.5, 'espelho a 45° deve mandar o feixe a 90°, deu ' + s.angle);
  assert.equal(s.hits.length, 1, 'o anteparo deve receber um impacto');
  assert.ok(s.power > 4 && s.power <= 5, 'potência no anteparo ≈ 4,9 mW, deu ' + s.power);
  assert.ok(Math.abs(s.hits[0][0]) < 1 && Math.abs(s.hits[0][1] - 250) < 1, 'impacto em (0, 250): ' + s.hits[0]);

  // 2. O painel da peça mostra a potência (readings com luz).
  await page.evaluate(() => {
    const o = Formas3D.editor.layers[0].objects[2];
    Formas3D.select('solid', 0, o.id);
  });
  await frames();
  const reading = await page.innerText('#itemReadings');
  assert.match(reading, /Potência recebida\s*4,\d+ mW/, 'leitura do anteparo: ' + reading);

  // 3. Foto dos feixes e comparação com a CLI (objectMatrix puro contra o Three).
  const data = await page.evaluate(() =>
    JSON.parse(
      JSON.stringify({
        layers: Formas3D.editor.layers,
        index: 0,
        steps: Formas3D.editor.timeline.exportData(),
      }),
    ),
  );
  const placed = [];
  data.layers.forEach((l, layer) => {
    for (const o of l.objects) {
      const def = C.itemOf(o),
        { matrix, scale } = C.objectMatrix(o, l, { depth: 0 });
      for (const el of def.optics(C.valuesOf(o), o)) {
        const p = C.place(el, matrix, scale);
        p.object = o.id;
        p.element ??= el.id;
        placed.push(p);
      }
    }
  });
  const pure = C.trace(placed, {}).hits.find((h) => h.type === 'screen');
  assert.ok(pure, 'a CLI deve achar o impacto no anteparo');
  const dx = Math.hypot(...pure.point.map((v, i) => v - s.hits[0][i]));
  assert.ok(dx < 1, `impacto da CLI difere do navegador em ${dx.toFixed(3)} mm`);
  if (photo) await page.locator('#stage').screenshot({ path: photo });

  // 4. Girar o espelho 10° gira o feixe refletido 20°.
  where = 'giro';
  await page.evaluate(() => {
    Formas3D.editor.layers[0].objects[1].turn = 55;
    Formas3D.renderEditor();
  });
  await frames();
  const turned = await state();
  const delta = Math.abs(turned.angle - s.angle);
  assert.ok(Math.abs(delta - 20) < 0.5, 'girar 10° deve mover o feixe 20°, moveu ' + delta);

  // 5. Ocultar o espelho: o feixe segue em linha reta.
  where = 'ocultar';
  await page.evaluate(() => {
    const o = Formas3D.editor.layers[0].objects[1];
    o.turn = 45;
    o.hidden = true;
    Formas3D.renderEditor();
  });
  await frames();
  const hidden = await state();
  assert.ok(hidden.maxX > 400, 'sem o espelho o feixe deve seguir até longe, parou em x = ' + hidden.maxX);
  assert.equal(hidden.hits.length, 0, 'o anteparo não recebe mais luz');
  await page.evaluate(() => {
    Formas3D.editor.layers[0].objects[1].hidden = false;
    Formas3D.renderEditor();
  });
  await frames();

  // 6. Desligar o laser remove os feixes e zera a leitura.
  where = 'desligar';
  await page.evaluate(() => {
    const o = Formas3D.editor.layers[0].objects[0];
    o.params = { ...o.params, ligado: false };
    Formas3D.editor.engine.refreshItem(o.id);
  });
  await frames();
  assert.equal((await state()).beams, 0, 'laser desligado não deve ter feixes');
  const off = await page.evaluate(() => Formas3D.editor.engine.optics.result().segments.length);
  assert.equal(off, 0);
  assert.match(await page.innerText('#itemReadings'), /Potência recebida\s*0 mW/);

  // 7. Sem retraçar em quadros parados, e API de coordenadas coerente.
  where = 'api';
  await page.evaluate(() => {
    const o = Formas3D.editor.layers[0].objects[0];
    o.params = { ...o.params, ligado: true };
    Formas3D.editor.engine.refreshItem(o.id);
  });
  await frames();
  const api = await page.evaluate(() => {
    const { optics } = Formas3D.editor.engine;
    let traces = 0;
    const stop = optics.onTrace(() => traces++);
    Formas3D.renderEditor();
    return new Promise((done) =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          stop();
          const p = optics.layerToLab({ x: 100, y: 40, lift: 20 }, 0);
          done({
            traces,
            p,
            back: optics.labToLayer(p, 0),
            elements: optics.elementsOf(Formas3D.editor.layers[0].objects[1].id),
          });
        }),
      ),
    );
  });
  assert.equal(api.traces, 0, 'quadros sem mudança não devem retraçar');
  assert.ok(Math.abs(api.p[0] - 100) < 0.01 && Math.abs(api.p[1] + 40) < 0.01, 'layerToLab: ' + api.p);
  assert.ok(
    Math.abs(api.back.x - 100) < 0.01 && Math.abs(api.back.y - 40) < 0.01,
    'labToLayer: ' + JSON.stringify(api.back),
  );
  assert.equal(api.elements.length, 1, 'elementsOf do espelho');
} finally {
  await browser.close();
}
if (problems.length) {
  console.log('\nPROBLEMAS\n' + [...new Set(problems)].join('\n'));
  process.exitCode = 1;
} else console.log('Luz OK');
