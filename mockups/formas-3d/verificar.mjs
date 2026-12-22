// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../../scripts/exigir-limite-memoria.mjs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 }, deviceScaleFactor: 0.75 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text().slice(0, 250));
  });
  page.setDefaultTimeout(6000);
  await page.goto(new URL('index.html', import.meta.url).href);
  const click = (id) => page.click('#' + id);
  const scene = async (id) => {
    await click('browse');
    await click(id);
  };
  const add = async (category, item) => {
    await click('add');
    await click('cat-' + category);
    await page.click(item);
  };
  const reveal = (selector) =>
    page
      .locator(selector)
      .first()
      .evaluate((el) => {
        for (let d = el.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
      });
  const shot = async (name) => {
    if (!process.argv.includes('--previas')) return;
    await page.waitForTimeout(450);
    await page.screenshot({ path: fileURLToPath(new URL(name + '.png', import.meta.url)) });
  };
  const studio = page.locator('#studio');
  assert.ok(await studio.isVisible());
  const original = await studio.boundingBox();
  await click('expandStudio');
  assert.equal((await studio.boundingBox()).width, 1440);
  await click('expandStudio');
  assert.equal((await studio.boundingBox()).width, original.width);
  // Esc fecha só o que está por cima; nunca a janela.
  await click('add');
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#addMenu').isHidden());
  for (const [opener, sheet] of [
    ['helpMouse', 'mouseKeys'],
    ['browse', 'gallery'],
  ]) {
    await click(opener);
    const inner = await page.locator('#' + sheet).boundingBox(),
      outer = await studio.boundingBox();
    assert.ok(inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width + 1);
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#' + sheet).isHidden());
  }
  for (let i = 0; i < 4; i++) await page.keyboard.press('Escape');
  assert.ok(await studio.isVisible());
  // A janela se move pelo cabeçalho.
  const bar = await page.locator('#save').boundingBox();
  await page.mouse.move(bar.x - 20, bar.y + 5);
  await page.mouse.down();
  await page.mouse.move(bar.x - 40, bar.y + 15, { steps: 3 });
  await page.mouse.up();
  assert.equal((await studio.boundingBox()).x, original.x - 20);
  // Clicar seleciona; arrastar gira sem trocar a seleção.
  const at = (i, x, y) =>
    page.evaluate(
      ([i, x, y]) => {
        const [a, b] = Formas3D.editor.engine.project(i, x, y),
          rect = Formas3D.stage.getBoundingClientRect();
        return [rect.left + a, rect.top + b];
      },
      [i, x, y],
    );
  const picked = () => page.evaluate(() => Formas3D.selection());
  await page.mouse.click(...(await at(2, 150, 150)));
  assert.deepEqual(await picked(), { kind: 'layer', layer: 2, id: null });
  assert.equal(await page.inputValue('#selName'), 'Rocha');
  const from = await at(0, 0, 0);
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0] + 60, from[1], { steps: 4 });
  await page.mouse.up();
  assert.equal((await picked()).layer, 2);
  await click('undo');
  const corner = await page.locator('#viewport').boundingBox();
  await page.mouse.click(corner.x + 12, corner.y + corner.height / 2);
  assert.equal((await picked()).kind, 'scene');
  await scene('physics');
  await click('doneStudio');
  await click('openStudio');
  await shot('fisica');
  await page.locator('.strip button').nth(1).click();
  await page.waitForFunction(() => Math.abs(Formas3D.player(Formas3D.activeLayer().motion).time - 20 / 9.8) < 0.00001);
  const apex = await page.evaluate(() => {
    const m = Formas3D.activeLayer().motion;
    const { p, v, acc } = Formas3D.sampleAt(m, Formas3D.player(m).time);
    return [p.z, v.z, acc.z];
  });
  assert.ok(Math.abs(apex[0] - 200 / 9.8) < 0.001 && Math.abs(apex[1]) < 0.001 && Math.abs(apex[2] + 9.8) < 0.001);
  await click('run');
  await page.waitForFunction(() => Formas3D.player(Formas3D.activeLayer().motion).time > 2.3);
  await click('run');
  await click('cue');
  await add('motion', '[data-load=tikz]');
  await click('analyze');
  assert.equal(await page.locator('#pathIndex option').count(), 4);
  await click('applyMotion');
  await page.waitForFunction(() => Formas3D.activeLayer().motion.method === 'tikz');
  await shot('tikz');
  await reveal('#xyz');
  await page.fill('#xyz', '0,0,0\n2,1,4\n4,3,0');
  await click('applyMotion');
  assert.equal(await page.evaluate(() => Formas3D.activeLayer().motion.samples[1][3]), 4);
  await page.selectOption('#method', 'csv');
  await click('applyMotion');
  assert.equal(await page.evaluate(() => Formas3D.sampleAt(Formas3D.activeLayer().motion, 1.5).p.z), 3.5);
  await scene('blank');
  await page.click('[data-tool=circle]');
  await click('sheet');
  await reveal('#organicwarp');
  await page.locator('#organicwarp').press('ArrowRight');
  await page.locator('#organicsoft').press('ArrowRight');
  await page.click('[data-tool=pen]');
  const box = await page.locator('#sheet').boundingBox();
  await page.mouse.move(box.x + 50, box.y + 50);
  await page.mouse.down();
  await page.mouse.move(box.x + 180, box.y + 130, { steps: 9 });
  await page.mouse.up();
  await add('motion', '#addMotion');
  await reveal('#method');
  await page.selectOption('#method', 'pen');
  await click('applyMotion');
  assert.equal(await page.evaluate(() => Formas3D.activeLayer().motion.method), 'pen');
  await page.locator('#layers .layer[data-layer]').first().click();
  await reveal('#plane');
  await page.selectOption('#plane', 'XZ');
  assert.equal(await page.evaluate(() => Formas3D.activeLayer().pitch), 90);
  await scene('helix');
  await shot('helice');
  await scene('cloud');
  await shot('nuvem');
  await reveal('#surface button');
  await page.click('#surface button:last-child');
  await page.locator('.timeline .actions button').first().click();
  await page.evaluate(() => {
    Formas3D.selectedSolid().warp = 35;
    Formas3D.selectedSolid().soft = 3;
    Formas3D.renderEditor();
  });
  await page.click('#surface button:last-child');
  await page.locator('.strip button').first().click();
  await page.waitForFunction(() => Formas3D.selectedSolid().warp === 90);
  await scene('demo');
  await shot('studio');
  const [x, y] = await page.evaluate(() => {
    const b = Formas3D.stage.getBoundingClientRect();
    const p = Formas3D.editor.engine.project(0, -88, 0);
    for (let offset = 30; offset < 90; offset += 5) {
      const pt = { clientX: b.left + p[0], clientY: b.top + p[1] - offset };
      if (Formas3D.editor.engine.hit(pt)?.o?.kind === 0) return [pt.clientX, pt.clientY];
    }
    throw Error('Cubo fora do campo de seleção');
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 26, y, { steps: 4 });
  await page.mouse.up();
  assert.notEqual(await page.evaluate(() => Formas3D.selectedSolid().x), -88);
  await click('undo');
  await page.locator('.node.solid').first().dragTo(page.locator('#layers .layer[data-layer]').last());
  assert.equal(await page.evaluate(() => Formas3D.editor.layerIndex), 2);
  await click('undo');
  assert.equal(await page.evaluate(() => Formas3D.editor.layerIndex), 0);
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: 36 }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
  };
  const text = JSON.stringify(json);
  const data = Buffer.from(text.padEnd(Math.ceil(text.length / 4) * 4));
  const glb = Buffer.concat([
    Buffer.from(new Uint32Array([0x46546c67, 2, 64 + data.length, data.length, 0x4e4f534a]).buffer),
    data,
    Buffer.from(new Uint32Array([36, 0x004e4942]).buffer),
    Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer),
  ]);
  await page.setInputFiles('#glb', { name: 'teste.glb', mimeType: 'model/gltf-binary', buffer: glb });
  await page.waitForFunction(
    () =>
      Formas3D.selectedSolid()?.model &&
      Formas3D.editor.engine.solids.get(Formas3D.editor.solidId).children[0].children.length > 0,
  );
  await reveal('#part');
  await page.selectOption('#part', '0');
  await page.locator('#part-x').press('ArrowRight');
  assert.equal(await page.evaluate(() => Formas3D.selectedSolid().parts[0].x), 1);
  await click('partVisible');
  assert.equal(
    await page.evaluate(
      () => Formas3D.editor.engine.solids.get(Formas3D.editor.solidId).userData.parts[0].mesh.visible,
    ),
    false,
  );
  await click('partReset');
  await scene('opticsDemo');
  await shot('optica');
  assert.equal(await page.locator('#pins button').count(), 1);
  const point = async (x, y) =>
    page.evaluate(
      ([x, y]) => {
        const [a, b] = Formas3D.editor.engine.project(0, x, y),
          rect = Formas3D.stage.getBoundingClientRect();
        return [rect.left + a, rect.top + b];
      },
      [x, y],
    );
  await add('marks', '#pinTool');
  await page.mouse.click(...(await point(-100, 60)));
  await page.locator('#marks input[type=text]').last().fill('Referência');
  await page.keyboard.press('Tab');
  assert.equal(
    await page.evaluate(
      () => Formas3D.activeLayer().marks.at(-1).anchors[0].object === Formas3D.activeLayer().objects[0].id,
    ),
    true,
  );
  await add('marks', '#laserTool');
  await page.mouse.click(...(await point(-80, 10)));
  await page.mouse.click(...(await point(40, 10)));
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => Formas3D.activeLayer().marks.at(-1).anchors.length), 2);
  // O pin da cena é do espelho: apoiar o espelho em outro ponto leva o pin junto.
  await page.locator('.node.solid', { hasText: 'Espelho' }).click();
  const before = await page.locator('#pins button').first().boundingBox();
  await reveal('#support');
  await click('support');
  await page.mouse.click(...(await point(-80, -90)));
  await page.waitForTimeout(150);
  const after = await page.locator('#pins button').first().boundingBox();
  assert.ok(Math.hypot(before.x - after.x, before.y - after.y) > 10);
  await page.reload();
  await page.waitForFunction(() => Formas3D.activeLayer().marks.length === 3);
  assert.equal(await page.evaluate(() => Formas3D.activeLayer().marks.at(-1).anchors.length), 2);
  assert.equal(await page.locator('#pins button').last().textContent(), 'Referência');
  await scene('falls');
  await shot('cachoeira');
  await click('reverse');
  assert.match(await page.innerText('#direction'), /Lago → Nascente/);
  await page.reload();
  await page.locator('#layers .node.flow').first().click();
  assert.match(await page.innerText('#direction'), /Lago → Nascente/);
  await scene('example');
  await shot('previa');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
  for (const id of ['doneStudio', 'add', 'selDelete']) {
    const box = await page.locator('#' + id).boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 390, id + ' cortado na tela estreita');
  }
  assert.deepEqual(errors, []);
  console.log('Verificação concluída. Ápice (z, vz, az)', apex);
} finally {
  await browser.close();
}
