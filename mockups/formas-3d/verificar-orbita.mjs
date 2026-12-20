// MEMÓRIA: não remover este import. Execute com ./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-orbita.mjs
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../../scripts/exigir-limite-memoria.mjs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const p = await browser.newPage({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(new URL('index.html', import.meta.url).href);
  await p.click('#browse');
  await p.click('#atomsDemo');
  const box = await p.locator('#viewport').boundingBox();
  async function drag(dx, dy, button) {
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.mouse.down({ button });
    await p.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 3 });
    await p.mouse.up({ button });
  }
  for (let i = 0; i < 3; i++)
    for (const [dx, dy] of [
      [70, 0],
      [-70, 0],
      [0, 70],
      [0, -70],
    ]) {
      await p.locator('nav button').nth(i).click();
      const before = await p.evaluate(() =>
        Formas3D.vec(0, 0, 1).applyQuaternion(Formas3D.orientation(Formas3D.editor.view).invert()).toArray(),
      );
      await drag(dx, dy, i === 2 ? 'right' : 'left');
      const [x, y] = await p.evaluate(
        (pt) =>
          Formas3D.vec(...pt)
            .applyQuaternion(Formas3D.orientation(Formas3D.editor.view))
            .toArray(),
        before,
      );
      assert.ok(x * dx - y * dy > 10 && Math.abs(x * dy + y * dx) < 0.001);
    }
  await drag(150, 64, 'left');
  const q = await p.evaluate(() => Formas3D.orientation(Formas3D.editor.view).toArray());
  await p.reload();
  const restored = await p.evaluate(() => Formas3D.orientation(Formas3D.editor.view).toArray());
  assert.deepEqual(restored, q);
  await drag(634, 0, 'left');
  await p.click('#undo');
  assert.deepEqual(await p.evaluate(() => Formas3D.orientation(Formas3D.editor.view).toArray()), q);
  await p.click('#browse');
  await p.click('#demo');
  const center = () => p.evaluate(() => Formas3D.editor.engine.project(1, 0, 0));
  const old = await center();
  await p.keyboard.down('Shift');
  await drag(60, -32, 'left');
  const moved = await center();
  assert.ok(Math.abs(moved[0] - old[0] - 60) < 0.01 && Math.abs(moved[1] - old[1] + 32) < 0.01);
  await p.mouse.wheel(0, 100);
  await p.keyboard.up('Shift');
  await p.waitForFunction(() => Formas3D.editor.view[3] !== 100);
  assert.equal(await p.evaluate(() => Formas3D.editor.view[3]), 98.4);
  await p.mouse.dblclick(box.x + 200, box.y + 240, { button: 'middle' });
  assert.deepEqual(await center(), old);
  assert.equal(await p.evaluate(() => Formas3D.editor.view[3]), 98.4);
  const ball = await p.evaluate(() => {
    const rect = Formas3D.stage.getBoundingClientRect();
    const [x, y] = Formas3D.editor.engine.project(0, 88, 0);
    for (let offset = 22; offset < 90; offset += 5) {
      const pt = { clientX: rect.left + x, clientY: rect.top + y - offset };
      if (Formas3D.editor.engine.hit(pt)?.o?.kind === 1) return [pt.clientX, pt.clientY];
    }
  });
  assert.ok(ball);
  await p.keyboard.down('Shift');
  await p.mouse.click(...ball);
  await p.keyboard.up('Shift');
  assert.equal(await p.evaluate(() => Formas3D.chosenSolids().length), 2);
  await p.keyboard.down('Control');
  await drag(45, -30, 'left');
  await p.mouse.wheel(0, -100);
  await p.keyboard.up('Control');
  await p.waitForFunction(() => Formas3D.chosenSolids().every((s) => s.o.size3 > 80));
  assert.ok(await p.evaluate(() => Formas3D.chosenSolids().every((s) => s.o.bank || s.o.lean)));
  assert.equal(await p.evaluate(() => Formas3D.editor.view[3]), 98.4);
  assert.equal(await p.evaluate(() => Formas3D.editor.layers[1].objects[0].size3), 80);
  await p
    .locator('#tree button')
    .first()
    .click({ modifiers: ['Shift'] });
  assert.equal(await p.evaluate(() => Formas3D.chosenSolids().length), 1);
  await p.click('#helpMouse');
  await p.click('#closeKeys');
  assert.deepEqual(errors, []);
  console.log('12 movimentos, 6 atalhos, recarga e desfazer OK');
} finally {
  await browser.close();
}
