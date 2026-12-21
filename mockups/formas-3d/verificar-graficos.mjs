// MEMÓRIA: não remover este import. Use ./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-graficos.mjs
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../../scripts/exigir-limite-memoria.mjs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const source = await readFile(new URL('exemplo-atomos.jl', import.meta.url), 'utf8');
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 0.8 });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(new URL('index.html', import.meta.url).href);
  const click = (id) => page.click('#' + id);
  await click('browse');
  await click('atomsDemo');
  await click('editPlot');
  await page.fill('#plotCode', source);
  await click('applyPlot');
  await page.waitForFunction(() => Formas3D.$('codeDialog').hidden);
  const summary = await page.evaluate(() => {
    const { series } = Formas3D.parseGraph(Formas3D.activeLayer().plot);
    return [series.length, series[1].x.length, series[4].z.length, series[2].x.length, series[2].z[49][0]];
  });
  assert.deepEqual(summary.slice(0, 4), [5, 6000, 64, 50]);
  assert.ok(Math.abs(summary[4] - 12 * Math.sinh(1)) < 1e-7);
  if (process.argv.includes('--previas')) {
    await page.waitForTimeout(450);
    await page.screenshot({ path: fileURLToPath(new URL('atomos.png', import.meta.url)) });
  }
  const sample = await page.evaluate(() => {
    const data = JSON.stringify({
      'atoms.r': [
        [1, 4],
        [2, 5],
        [3, 6],
      ],
      sensors: [[1], [1], [1]],
    });
    const plot = Formas3D.parseGraph({ source: Formas3D.laserSource, data, demo: true });
    return [plot.series[1].x, plot.series[1].z, plot.series[4].x, plot.warnings.length];
  });
  assert.deepEqual(sample, [[1, 4], [3, 6], [1], 1]);
  await click('editPlot');
  await click('loadMatrix');
  await click('applyPlot');
  assert.equal(await page.evaluate(() => Formas3D.parseGraph(Formas3D.activeLayer().plot).series[1].x[0]), -3);
  await click('editPlot');
  await click('loadPython');
  await click('applyPlot');
  assert.equal(await page.evaluate(() => Formas3D.parseGraph(Formas3D.activeLayer().plot).series[0].z.length), 64);
  await click('editPlot');
  await click('loadAtoms');
  await page.uncheck('#illustrative');
  await click('applyPlot');
  assert.match(await page.innerText('#plotError'), /atoms.r/);
  await page.evaluate(() => {
    const vol = Array.from({ length: 100 }, (_, i) => Array.from({ length: 100 }, () => Array(100).fill(i)));
    Formas3D.$('plotData').value = JSON.stringify({ 'atoms.r': [[1], [2], [3]], sensors: [[4], [5], [6]], vol });
  });
  await click('applyPlot');
  await page.waitForFunction(() => !!Formas3D.activeLayer().plot.dataKey);
  await page.evaluate(() => document.querySelectorAll('#plotList details').forEach((d) => (d.open = true)));
  await page.locator('#plotList input[type=range]').nth(1).press('ArrowLeft');
  await page.reload();
  await page.waitForFunction(() => !!Formas3D.activeLayer().plot?.dataKey);
  assert.deepEqual(
    await page.evaluate(() => [
      Formas3D.parseGraph(Formas3D.activeLayer().plot).series[0].values[80][1][0],
      Formas3D.activeLayer().plot.settings[0].slices[0],
    ]),
    [80, 98],
  );
  assert.deepEqual(errors, []);
  console.log('GLMakie, matriz, Matplotlib, cortes e persistência OK', summary);
} finally {
  await browser.close();
}
