// MEMÓRIA: não remover este import. Use ./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-selecao.mjs
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../../scripts/exigir-limite-memoria.mjs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(new URL('index.html', import.meta.url).href);
  const picked = () => page.evaluate(() => Formas3D.selection());
  const name = () => page.inputValue('#selName');
  const count = () => page.evaluate(() => Formas3D.activeLayer().objects.length);
  // Ponto da tela em que o item da frente é o objeto pedido.
  const over = (index) =>
    page.evaluate((index) => {
      const { engine, layers } = Formas3D.editor,
        o = layers[0].objects[index],
        r = Formas3D.stage.getBoundingClientRect();
      const [x, y] = engine.project(0, o.x, o.y);
      for (let up = 0; up < 110; up += 4)
        for (const side of [0, -12, 12, -24, 24]) {
          const p = { clientX: r.left + x + side, clientY: r.top + y - up };
          if (engine.targets(p)[0]?.id === o.id) return [p.clientX, p.clientY];
        }
      throw Error('Objeto fora de alcance: ' + o.name);
    }, index);
  await page.click('#browse');
  await page.click('#opticsDemo');

  // Passar o mouse mostra o nome; clicar seleciona na cena, na lista e nas propriedades.
  const lens = await over(2);
  await page.mouse.move(...lens);
  await page.waitForFunction(() => !Formas3D.$('hoverTag').hidden);
  assert.equal(await page.innerText('#hoverTag'), 'Laser');
  await page.mouse.click(...lens);
  assert.equal((await picked()).kind, 'solid');
  assert.equal(await name(), 'Laser');
  assert.match(await page.innerText('#layers [aria-current=true]'), /Laser/);

  // Botão direito alcança o que está atrás.
  await page.mouse.click(...lens, { button: 'right' });
  await page
    .locator('#contextMenu [role^=menuitem]', { hasText: /^Mesa óptica$/ })
    .first()
    .click();
  assert.equal(await name(), 'Mesa óptica');

  // Um painel por vez, e cada item da lista abre o seu.
  for (const [label, kind] of [
    [/Espelho: giro/, 'mark'],
    [/Espelho(?!:)/, 'solid'],
  ]) {
    await page.locator('#layers .node').filter({ hasText: label }).first().click();
    assert.equal((await picked()).kind, kind);
    assert.equal(await page.locator('aside > section:visible').count(), 1);
  }

  // Duplicar e excluir pelo teclado, com desfazer.
  await page.mouse.click(...lens);
  const total = await count();
  await page.keyboard.press('Control+d');
  assert.equal(await count(), total + 1);
  await page.keyboard.press('Delete');
  assert.equal(await count(), total);
  await page.keyboard.press('Control+z');
  assert.equal(await count(), total + 1);
  await page.keyboard.press('Control+z');
  assert.equal(await count(), total);

  // Delete dentro de um campo apaga texto, não o objeto.
  await page.mouse.click(...lens);
  await page.click('#selName');
  await page.keyboard.press('Delete');
  assert.equal(await count(), total);
  await page.keyboard.press('Escape');

  // Bloqueio: arrastar, setas, girar, redimensionar e excluir não afetam o objeto.
  await page.mouse.click(...lens);
  const solid = () => page.evaluate(() => JSON.stringify(Formas3D.selectedSolid()));
  await page.click('#selLock');
  const still = await solid();
  const view = () => page.evaluate(() => Formas3D.editor.view.join());
  const before = await view();
  await page.mouse.move(...lens);
  await page.mouse.down();
  await page.mouse.move(lens[0] + 50, lens[1] + 20, { steps: 4 });
  await page.mouse.up();
  assert.equal(await solid(), still);
  assert.notEqual(await view(), before, 'arrastar sobre o bloqueado gira a vista');
  await page.keyboard.press('Control+z');
  for (const keys of ['ArrowUp', 'PageUp', 'Delete']) await page.keyboard.press(keys);
  assert.equal(await solid(), still);
  assert.ok(await page.locator('#num-size3').isDisabled());
  await page.keyboard.down('Control');
  await page.mouse.move(...lens);
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  assert.equal(await solid(), still);
  assert.ok(
    await page.evaluate(
      () => [...Formas3D.$('bodyChoice').options].find((o) => o.value === Formas3D.selectedSolid().id).disabled,
    ),
    'objeto bloqueado não vira corpo de trajetória',
  );
  await page.click('#unlock');
  assert.equal(await page.evaluate(() => !!Formas3D.selectedSolid().locked), false);

  // As setas movem na direção vista na tela e viram um passo só do Desfazer.
  const spot = () => page.evaluate(() => Formas3D.editor.engine.centerOf(Formas3D.editor.solidId));
  const start = await spot();
  await page.keyboard.down('Shift');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.up('Shift');
  assert.ok((await spot())[0] > start[0] + 3);
  await page.keyboard.press('Control+z');
  assert.ok(Math.abs((await spot())[0] - start[0]) < 0.01);

  // Ocultar, copiar e colar, selecionar tudo e alinhar.
  await page.mouse.click(...lens);
  await page.keyboard.press('h');
  assert.notEqual(
    await page.evaluate(([x, y]) => Formas3D.editor.engine.targets({ clientX: x, clientY: y })[0]?.id, lens),
    JSON.parse(still).id,
  );
  await page.keyboard.press('h');
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  assert.equal(await count(), total + 1);
  await page.keyboard.press('Control+a');
  const group = await page.evaluate(() => Formas3D.chosenSolids().map(({ o }) => o.name));
  const locked = await page.evaluate(() => Formas3D.activeLayer().objects.filter((o) => o.locked).length);
  assert.equal(group.length, total + 1 - locked, 'as mesas bloqueadas ficam de fora');
  assert.ok(!group.includes('Mesa óptica'));
  const heights = () => page.evaluate(() => new Set(Formas3D.chosenSolids().map(({ o }) => o.y)).size);
  assert.ok((await heights()) > 1);
  await page.click('[data-align=y]');
  assert.equal(await heights(), 1);
  await page.click('[data-distribute=x]');
  const gaps = await page.evaluate(() => {
    const xs = Formas3D.chosenSolids()
      .map(({ o }) => o.x)
      .sort((a, b) => a - b);
    return xs.slice(1).map((x, i) => x - xs[i]);
  });
  assert.ok(Math.max(...gaps) - Math.min(...gaps) < 0.01);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
  assert.equal(await count(), total);

  // Grade, camada bloqueada e nome da etapa, que permanecem após recarregar.
  await page.mouse.click(...lens);
  await page.evaluate(() => (Formas3D.$('snap').closest('details').open = true));
  await page.check('#snap');
  await page.locator('#snap').blur();
  await page.keyboard.press('ArrowRight');
  assert.ok(
    await page.evaluate(() => {
      const { x, y } = Formas3D.selectedSolid();
      return x % 25 === 0 || y % 25 === 0;
    }),
  );
  await page.uncheck('#snap');
  await page.locator('#snap').blur();
  await page.keyboard.press('Control+z');
  await page.locator('#layers .node.layer').first().hover();
  await page.locator('#layers .layer .lock').first().click();
  await page.mouse.click(...lens);
  assert.match(await page.innerText('#lockText'), /Camada/);
  await page.locator('.strip button').nth(2).dblclick();
  await page.locator('.strip input').fill('Final');
  await page.keyboard.press('Enter');
  await page.reload();
  assert.match(await page.locator('.strip button').nth(2).innerText(), /Final/);
  assert.ok(await page.evaluate(() => Formas3D.activeLayer().locked));
  await page.locator('#layers .layer .lock').first().click();
  await page.locator('.strip button').first().click();
  await page.waitForTimeout(1200);

  // Esc cancela a marcação e depois a seleção, sem fechar a janela.
  await page.mouse.click(...lens);
  const marks = await page.evaluate(() => Formas3D.activeLayer().marks.length);
  await page.click('#add');
  await page.click('#cat-marks');
  await page.click('#laserTool');
  await page.mouse.click(...lens);
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#modeBar').isHidden());
  assert.equal(await page.evaluate(() => Formas3D.activeLayer().marks.length), marks);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
  assert.equal((await picked()).kind, 'scene');
  assert.ok(await page.locator('#studio').isVisible());

  // Catálogo: busca sem acento, parâmetros com resultado, desfazer, etapas e recarga.
  await page.click('#add');
  await page.locator('#addSearch').fill('pendulo');
  await page.locator('#addFound button', { hasText: 'Pêndulo simples' }).click();
  assert.equal(await name(), 'Pêndulo simples');
  const reading = () => page.locator('#itemReadings dd').first().innerText();
  assert.equal(await reading(), '2,02 s');
  await page.locator('#param-L-number').fill('0.5');
  await page.locator('#param-L-number').press('Enter');
  assert.equal(await reading(), '1,43 s');
  await page.click('#undo');
  assert.equal(await reading(), '2,02 s');
  await page.click('#redo');
  await page.click('#itemCue');
  await page.click('footer .actions button:has-text("Etapa")');
  const steps = await page.locator('.strip button').count();
  // A etapa nova entra logo depois da atual e fica ativa.
  const created = await page
    .locator('.strip button')
    .evaluateAll((list) => list.findIndex((b) => b.classList.contains('active')));
  await page.locator('#param-L-number').fill('2');
  await page.locator('#param-L-number').press('Enter');
  await page.locator('.strip button').first().click();
  await page.waitForTimeout(1200);
  await page.locator('#layers .node.solid', { hasText: 'Pêndulo' }).last().click();
  assert.equal(await reading(), '1,43 s', 'a etapa aplica os valores gravados');
  await page.locator('.strip button').nth(created).click();
  await page.waitForTimeout(1200);
  assert.equal(await reading(), '2,86 s', 'a etapa nova acompanha o ajuste');
  await page.uncheck('#itemRun');
  await page.reload();
  await page.locator('#layers .node.solid', { hasText: 'Pêndulo' }).last().click();
  assert.equal(await page.isChecked('#itemRun'), false);
  assert.equal(await page.locator('.strip button').count(), steps);
  await page.click('#browse');
  await page.locator('#subjects button', { hasText: 'Física' }).last().click();
  assert.equal(await page.locator('#cards > section:visible').count(), 1);
  await page.click('#closeGallery');

  // O menu cabe na janela mesmo no menor tamanho, e nada é desenhado com ela fechada.
  await page.setViewportSize({ width: 800, height: 560 });
  await page.click('#add');
  const menu = await page.locator('#addMenu').boundingBox(),
    studio = await page.locator('#studio').boundingBox();
  assert.ok(menu.x >= studio.x && menu.x + menu.width <= studio.x + studio.width);
  assert.ok(menu.y >= studio.y && menu.y + menu.height <= studio.y + studio.height);
  await page.keyboard.press('Escape');
  // Abre uma cena animada de Física para conferir que o laço pausa ao fechar a janela.
  await page.click('#browse');
  await page.locator('#cards section:visible [data-scene]').first().click();
  const frames = () =>
    page.evaluate(async () => {
      let n = 0;
      const real = window.requestAnimationFrame;
      window.requestAnimationFrame = (fn) => (n++, real(fn));
      await new Promise((done) => setTimeout(done, 300));
      window.requestAnimationFrame = real;
      return n;
    });
  assert.ok((await frames()) > 3);
  await page.click('#doneStudio');
  await page.waitForTimeout(100);
  assert.equal(await frames(), 0);
  await page.click('#openStudio');
  assert.ok((await frames()) > 3);
  assert.deepEqual(errors, []);
  console.log('Seleção, menu de contexto, teclado, Esc e janela OK');
} finally {
  await browser.close();
}
