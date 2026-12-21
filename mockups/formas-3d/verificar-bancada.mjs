// MEMÓRIA: não remover este import. Use ./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-bancada.mjs
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
//
// Bancada óptica: caminho da luz, encaixe no feixe, Colocar no feixe, Mandar a luz para…, rotação fina com [ e ].
// Se as peças reais (src/lib/cenas3d/catalog/optica/geometrica.js) ainda não existem, usa peças mínimas de teste.
import '../../scripts/exigir-limite-memoria.mjs';
import { empacotarEditor } from './empacotar.mjs';
import { chromium } from 'playwright';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const photo = process.argv[2] === '--foto' ? process.argv[3] : null;
const here = fileURLToPath(new URL('.', import.meta.url));
const compartilhado = fileURLToPath(new URL('../../src/lib/cenas3d/', import.meta.url));
const real = readFileSync(compartilhado + 'catalog/optica/geometrica.js', 'utf8').includes('opt-laser');
const wavesMissing = !existsSync(compartilhado + 'optics/waves.js');
// Peças mínimas: só o que a bancada precisa (elementos ópticos e uma forma reconhecível).
const piece = (id, name, element, shape) => `{
  id: '${id}', name: '${name}', words: '${name}', icon: 'M3 12h18',
  params: [],
  size: 80,
  readings: () => [],
  build(k) { ${shape} },
  optics: () => [${element}],
}`;
const stubParts = `export default { scenes: [], groups: [{ name: 'Teste', parts: [
  ${piece('opt-laser', 'Laser', "{ id: 'src', type: 'source', at: [20, 0, 60], normal: [1, 0, 0], wavelength: 633, power: 5, on: true, beam: 1.5 }", "k.box(40, 16, 16, '#444', { at: [0, 0, 60] }); k.box(50, 50, 4, '#999', { at: [0, 0, 2] });")},
  ${piece('opt-espelho', 'Espelho', "{ id: 'face', type: 'mirror', at: [0, 0, 60], normal: [1, 0, 0], radius: 25, R: 0 }", "k.box(3, 50, 50, '#9bd', { at: [0, 0, 60] }); k.box(30, 30, 4, '#999', { at: [0, 0, 2] });")},
  ${piece('opt-lente', 'Lente', "{ id: 'lens', type: 'lens', at: [0, 0, 60], normal: [1, 0, 0], radius: 25, f: 120 }", "k.cylinder(25, 5, '#8cf', { axis: 'x', at: [0, 0, 60] }); k.box(30, 30, 4, '#999', { at: [0, 0, 2] });")},
  ${piece('opt-anteparo', 'Anteparo', "{ id: 'tela', type: 'screen', at: [0, 0, 60], normal: [1, 0, 0], size: [60, 60] }", "k.box(3, 60, 60, '#eee', { at: [0, 0, 60] }); k.box(30, 30, 4, '#999', { at: [0, 0, 2] });")},
] }] };`;
const plugin = {
  name: 'bancada',
  setup(b) {
    if (!real) b.onLoad({ filter: /cenas3d\/catalog\/optica\/geometrica\.js$/ }, () => ({ contents: stubParts }));
    if (wavesMissing)
      b.onLoad({ filter: /cenas3d\/catalog\/optica\/ondas\.js$/ }, () => ({
        contents: 'export default { groups: [], scenes: [] };',
      }));
  },
};
const { outputFiles } = await empacotarEditor({
  entryPoints: [],
  stdin: {
    contents:
      "export * from './src/main.js'; export * as ui from './src/optics/ui.js'; export * as aim from './src/optics/aim.js';",
    resolveDir: here,
  },
  write: false,
  plugins: [plugin],
});
console.log(real ? 'Peças reais de óptica' : 'Peças mínimas de teste', wavesMissing ? '(sem waves.js)' : '');

const problems = [];
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => {
    const text = 'erro: ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | ');
    if (!problems.includes(text)) problems.push(text);
  });
  page.on('console', (m) => m.type() === 'error' && problems.push('console: ' + m.text().slice(0, 200)));
  await page.route('**/dist/editor.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: outputFiles[0].text }),
  );
  await page.goto(new URL('index.html', import.meta.url).href);
  const frame = () =>
    page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  // Laser em −200 apontando para +x; espelho em 100 de frente para a luz; lente fora do eixo; anteparo ao lado.
  await page.evaluate(() => {
    const F = Formas3D;
    F.openScene({
      id: 'bancada',
      name: 'Bancada',
      build({ part, step }) {
        part('opt-laser', { x: -420, y: 0, name: 'Laser' });
        part('opt-espelho', { x: 100, y: 0, turn: 45, name: 'Espelho' });
        part('opt-lente', { x: -60, y: 60, turn: 37, name: 'Lente' });
        part('opt-anteparo', { x: 250, y: 120, turn: 180, name: 'Anteparo' });
        step('Bancada', { turn: 0, tilt: 55, zoom: 100 });
      },
    });
  });
  await page.waitForFunction(() => Formas3D.editor.engine.optics?.result().segments.length > 0);
  await frame();
  await frame();
  const info = (name) =>
    page.evaluate((name) => {
      const F = Formas3D,
        o = F.editor.layers[0].objects.find((o) => o.name === name),
        el = F.editor.engine.optics.elementsOf(o.id)[0];
      return { id: o.id, x: o.x, y: o.y, lift: o.lift, turn: o.turn, bank: o.bank, at: el?.at, normal: el?.normal };
    }, name);
  const pick = async (name) => {
    const { id } = await info(name);
    await page.evaluate((id) => Formas3D.select('solid', 0, id), id);
    await frame();
  };
  const screenAt = (name) =>
    page.evaluate(async (name) => {
      const F = Formas3D,
        o = F.editor.layers[0].objects.find((o) => o.name === name),
        el = F.editor.engine.optics.elementsOf(o.id)[0],
        r = F.stage.getBoundingClientRect(),
        [x, y] = F.ui.screenOf(el.at);
      return [r.left + x, r.top + y];
    }, name);
  const undo = async () => {
    await page.click('#undo');
    await frame();
  };

  // 1. Painel do caminho da luz
  await pick('Laser');
  assert.ok(await page.isVisible('#optics'), 'painel do caminho visível para o laser');
  const rows = await page.locator('#opticsPath .step').count();
  assert.ok(rows >= 2, 'caminho do laser lista emissão e impactos: ' + rows);
  assert.match(await page.innerText('#opticsPath'), /emite/);
  assert.match(await page.innerText('#opticsPath'), /Espelho/);
  await pick('Espelho');
  assert.equal(await page.locator('#opticsPath .step.current').count(), 1, 'peça atual destacada');
  const mirrorRow = await page.locator('#opticsPath .step.current').innerText();
  assert.match(mirrorRow, /reflete/);
  await page.locator('#opticsPath .step', { hasText: 'Laser' }).first().click();
  assert.equal(await page.evaluate(() => Formas3D.selectedSolid().name), 'Laser', 'clicar na linha seleciona a peça');
  await pick('Lente');
  assert.ok(await page.isHidden('#opticsAim'), 'lente não tem Mandar a luz para…');
  assert.match(await page.innerText('#opticsEmpty'), /Nenhuma luz chega aqui/);

  // 2. Encaixe ao arrastar: a lente fica a 8 mm do feixe e termina sobre ele, perpendicular.
  await pick('Lente');
  const before = await info('Lente');
  const from = await screenAt('Lente');
  const to = await page.evaluate(
    ([id]) => {
      const F = Formas3D,
        o = F.editor.layers[0].objects.find((o) => o.id === id),
        r = F.stage.getBoundingClientRect(),
        keep = o.y;
      const start = F.ui.screenOf(F.editor.engine.optics.elementsOf(id)[0].at);
      o.y = 8; // 8 unidades do feixe (y = 0)
      F.editor.engine.update(F.editor.cameraProjection);
      F.editor.engine.optics.invalidate();
      return new Promise((done) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const end = F.ui.screenOf(F.editor.engine.optics.elementsOf(id)[0].at);
            o.y = keep;
            F.editor.engine.update(F.editor.cameraProjection);
            done([r.left + end[0], r.top + end[1], start[0] - end[0]]);
          }),
        ),
      );
    },
    [before.id],
  );
  await frame();
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 6 });
  await page.mouse.move(to[0], to[1], { steps: 8 });
  await frame();
  assert.match(await page.innerText('#feedback'), /Encaixado no feixe/, 'aviso durante o encaixe');
  await page.mouse.up();
  await frame();
  await frame();
  const snapped = await info('Lente');
  assert.ok(Math.abs(snapped.at[1]) < 1, 'centro da lente sobre o feixe (y lab = ' + snapped.at[1] + ')');
  assert.ok(Math.abs(snapped.at[2] - 60) < 1.5, 'na altura do feixe (z = ' + snapped.at[2] + ')');
  assert.ok(Math.abs(Math.abs(snapped.normal[0]) - 1) < 0.01, 'perpendicular ao feixe: normal ' + snapped.normal);
  assert.ok(Math.abs(snapped.turn) < 0.6 || Math.abs(Math.abs(snapped.turn) - 180) < 0.6, 'giro = ' + snapped.turn);
  assert.match(await page.innerText('#opticsPath'), /refrata|transmite/, 'a lente agora recebe luz');
  await undo();
  assert.ok(Math.abs((await info('Lente')).y - before.y) < 1e-6, 'desfazer volta o arraste inteiro');
  // Alt, segurado durante o arraste, solta do feixe.
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.keyboard.down('Alt');
  await page.mouse.move(to[0], to[1], { steps: 10 });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await frame();
  const free = await info('Lente');
  assert.ok(Math.abs(free.at[1]) > 3 && Math.abs(free.turn - 37) < 0.01, 'Alt desliga o encaixe: ' + free.at);
  assert.ok(Math.abs(free.y - before.y) > 5, 'a peça saiu do lugar com Alt');
  await undo();
  assert.ok(Math.abs((await info('Lente')).y - before.y) < 1e-6, 'desfazer o arraste livre');

  // 3. Colocar no feixe
  await pick('Lente');
  await page.click('#opticsPlace');
  await frame();
  await frame();
  const placed = await info('Lente');
  assert.ok(
    Math.abs(placed.at[1]) < 1 && Math.abs(placed.at[2] - 60) < 1.5,
    'Colocar no feixe: sobre o feixe ' + placed.at,
  );
  assert.ok(Math.abs(Math.abs(placed.normal[0]) - 1) < 0.01, 'Colocar no feixe: perpendicular');
  assert.ok(placed.at[0] > -200 && placed.at[0] < 100, 'no trecho entre laser e espelho: x = ' + placed.at[0]);
  await undo();
  assert.ok(Math.abs((await info('Lente')).y - before.y) < 1e-6, 'desfazer Colocar no feixe');
  // Pelo menu de contexto também.
  const at = await screenAt('Lente');
  await page.mouse.click(at[0], at[1], { button: 'right' });
  await page.locator('#contextMenu [role=menuitem]', { hasText: 'Colocar no feixe' }).click();
  await frame();
  assert.ok(Math.abs((await info('Lente')).at[1]) < 1, 'menu de contexto: Colocar no feixe');
  await undo();

  // 4. Mandar a luz para… o anteparo
  await pick('Espelho');
  await page.click('#opticsAim');
  assert.match(await page.innerText('.hint'), /Clique na peça que deve receber a luz/);
  await page.keyboard.press('Escape');
  assert.ok(!(await page.evaluate(() => Formas3D.ui.isAiming())), 'Esc cancela a pontaria');
  await page.click('#opticsAim');
  const tela = await screenAt('Anteparo');
  await page.mouse.click(...tela);
  await frame();
  await frame();
  await frame();
  const reached = await page.evaluate(() => {
    const F = Formas3D,
      id = F.editor.layers[0].objects.find((o) => o.name === 'Anteparo').id;
    return F.editor.engine.optics.result().hits.filter((h) => h.object === id).length;
  });
  assert.ok(reached > 0, 'o feixe do espelho atinge o anteparo');
  const aimed = await page.evaluate(() => {
    const F = Formas3D,
      id = F.editor.layers[0].objects.find((o) => o.name === 'Anteparo').id,
      hit = F.editor.engine.optics.result().hits.find((h) => h.object === id),
      el = F.editor.engine.optics.elementsOf(id)[0];
    return Math.hypot(...hit.point.map((c, i) => c - el.at[i]));
  });
  assert.ok(aimed < 2, 'atinge o centro do anteparo, a ' + aimed.toFixed(2) + ' mm');
  await undo();
  assert.ok(Math.abs((await info('Espelho')).turn - 45) < 1e-6, 'desfazer a pontaria');
  // Fonte: o feixe do laser passa a apontar para o anteparo.
  await pick('Laser');
  await page.click('#opticsAim');
  await page.mouse.click(...tela);
  await frame();
  await frame();
  const laser = await info('Laser');
  assert.ok(Math.abs(laser.turn) > 1, 'o laser girou: ' + laser.turn);
  await undo();

  // 5. Rotação fina
  await pick('Lente');
  const t0 = (await info('Lente')).turn;
  for (let n = 0; n < 3; n++) await page.keyboard.press(']'); // pressionar e soltar: cada toque é um passo
  assert.ok(Math.abs((await info('Lente')).turn - (t0 + 3)) < 1e-6, ']: 1° por toque');
  await page.keyboard.press('Shift+BracketLeft');
  const t1 = (await info('Lente')).turn;
  assert.ok(Math.abs(t1 - (t0 + 2.9)) < 1e-6, 'Shift + [: 0,1° (' + t1 + ')');
  // Tecla mantida: vários passos, um só desfazer.
  await page.keyboard.down(']');
  for (let n = 0; n < 4; n++) await page.keyboard.down(']');
  await page.keyboard.up(']');
  const t2 = (await info('Lente')).turn;
  assert.ok(Math.abs(t2 - (t1 + 5)) < 1e-6, 'tecla mantida gira vários graus');
  await undo();
  assert.ok(Math.abs((await info('Lente')).turn - t1) < 1e-6, 'um desfazer desfaz a rotação contínua');
  await page.evaluate(() => Formas3D.$('rotationFields')?.closest('details')?.setAttribute('open', ''));
  await page.fill('#num-turn', '12.3');
  assert.ok(Math.abs((await info('Lente')).turn - 12.3) < 1e-9, 'campo de rotação aceita décimos');

  // 6. Leitura do feixe e dica
  await pick('Lente');
  const beam = await page.evaluate(() => {
    const F = Formas3D,
      s = F.editor.engine.optics.result().segments[0],
      r = F.stage.getBoundingClientRect(),
      m = [0, 1, 2].map((i) => s.a[i] * 0.3 + s.b[i] * 0.7),
      [x, y] = F.ui.screenOf(m);
    return [r.left + x, r.top + y];
  });
  await page.mouse.move(beam[0] - 40, beam[1] - 40);
  await page.mouse.move(...beam, { steps: 4 });
  await page.waitForFunction(() => !Formas3D.$('hoverTag').hidden);
  assert.match(await page.innerText('#hoverTag'), /\d+ nm · .*(mW|µW)/, 'etiqueta do feixe');
  await page.evaluate(() => Formas3D.select('scene'));
  assert.match(await page.innerText('.hint'), /Arraste uma peça até o feixe para encaixar/);
  await pick('Espelho');
  await frame();
  const marks = await page.evaluate(() => Formas3D.$('opticsMarks').innerHTML);
  assert.match(marks, /class="normal"/, 'normal tracejada do espelho');
  assert.match(marks, /<text[^>]*>\d/, 'valor do ângulo de incidência');
  // 7. Novidades recentes da bancada: #fixtures oculto, #toOptics, addItem no feixe a 45°, corpo do laser e #opticsDemo
  await page.click('#add');
  await frame();
  assert.ok(await page.locator('#fixtures').isHidden(), '#fixtures antigo está oculto');
  await page.click('#toOptics');
  await frame();
  assert.equal(await page.getAttribute('#cat-optica', 'aria-selected'), 'true', '#toOptics abre aba Óptica');
  await page.click('[data-item="opt-espelho"]');
  await frame();
  await frame();
  const autoMirror = await page.evaluate(() => {
    const F = Formas3D,
      o = F.selectedSolid(),
      el = F.editor.engine.optics.elementsOf(o.id)[0],
      hits = F.editor.engine.optics.lightOf(o.id)?.hits?.espelho || [];
    return {
      name: o.name,
      x: o.x,
      y: o.y,
      turn: o.turn,
      at: el?.at,
      normal: el?.normal,
      hits: hits.length,
      angle: hits[0]?.angle,
      segs: F.editor.engine.optics.result().segments.length,
    };
  });
  assert.ok(autoMirror.hits > 0, 'espelho novo entra direto no feixe: ' + JSON.stringify(autoMirror));
  assert.ok(Math.abs(autoMirror.angle - 45) < 2, 'espelho novo entra a 45°: ' + autoMirror.angle);
  // Corpo do laser absorve a luz que volta (espelho de frente para o laser).
  await page.evaluate(() => {
    const F = Formas3D;
    F.openScene({
      id: 'teste-retorno',
      name: 'Retorno',
      hint: '',
      build({ part, step }) {
        part('opt-laser', { x: -200, y: 0, name: 'Laser' });
        part('opt-espelho', { x: 100, y: 0, turn: 0, name: 'Espelho' });
        step('Retorno', { turn: 0, tilt: 60, zoom: 100 });
      },
    });
  });
  await frame();
  await frame();
  const returnEvents = await page.evaluate(() => {
    const F = Formas3D,
      p = Object.values(F.editor.engine.optics.result().paths)[0] || [];
    return p.map((s) => `${s.element}:${s.event}`);
  });
  assert.ok(
    returnEvents.includes('corpo:absorb'),
    'corpo do laser absorve luz de retorno: ' + returnEvents.join(' -> '),
  );
  // Cenas prontas → Bancada óptica abre opt-cena-reflexao.
  await page.click('#browse');
  await frame();
  await page.click('#opticsDemo');
  await frame();
  await frame();
  const demoNames = await page.evaluate(() => Formas3D.editor.layers[0].objects.map((o) => o.name));
  assert.ok(
    demoNames.includes('Laser') && demoNames.includes('Espelho') && demoNames.some((n) => n.startsWith('Anteparo')),
    'Bancada óptica abre opt-cena-reflexao: ' + demoNames.join(', '),
  );

  await page.locator('#stage').screenshot({ path: photo || '/tmp/claude-1000/s/445020652137/scratchpad/bancada.png' });
  await page.screenshot({ path: '/tmp/claude-1000/s/445020652137/scratchpad/bancada-completa.png' });
  console.log('bancada ok');
} catch (e) {
  problems.push(e.stack || String(e));
} finally {
  await browser.close();
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
