// MEMÓRIA: não remover este import. Use ./scripts/teste-memoria-limitada.sh node mockups/formas-3d/verificar-catalogo.mjs
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
//
// Uso: verificar-catalogo.mjs [disciplina ...] [--fotos PASTA] [--so ID,ID] [--cenas] [--gpu] [--paginas N]
// --cenas pula as peças; --gpu usa a placa de vídeo (3× mais rápido); --paginas divide o trabalho (padrão 3).
// Com disciplinas, as demais são trocadas por módulos vazios: um erro em outra não atrapalha.
import '../../scripts/exigir-limite-memoria.mjs';
import { empacotarEditor } from './empacotar.mjs';
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : null);
const photos = option('--fotos'),
  only = option('--so')?.split(','),
  pages = Number(option('--paginas') ?? 3),
  flag = (name) => args.includes(name) && !!args.splice(args.indexOf(name), 1),
  scenesOnly = flag('--cenas'),
  gpu = flag('--gpu'),
  chosen = args;
const catalogo = fileURLToPath(new URL('../../src/lib/cenas3d/catalog/', import.meta.url));
const all = [...readFileSync(catalogo + 'index.js', 'utf8').matchAll(/^import (\w+) from '\.\/\1\.js'/gm)].map((m) => m[1]);
for (const name of chosen) if (!all.includes(name)) throw Error('Disciplina desconhecida: ' + name);
const stubs = {
  name: 'stubs',
  setup(b) {
    b.onLoad({ filter: /cenas3d\/catalog\/\w+\.js$/ }, ({ path }) => {
      const id = path.match(/(\w+)\.js$/)[1];
      if (!chosen.length || !all.includes(id) || chosen.includes(id)) return null;
      return { contents: `export default { id: '${id}', name: '${id}', icon: '', groups: [], scenes: [] };` };
    });
  },
};
const { outputFiles } = await empacotarEditor({ write: false, plugins: [stubs] });
const problems = [];
const browser = await chromium.launch({
  channel: 'chrome',
  args: gpu ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl'] : [],
});
/** Uma aba com armazenamento próprio: as cenas salvas de uma não aparecem na outra. */
async function openTab() {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  page.setDefaultTimeout(8000);
  const tab = { page, stage: page.locator('#stage'), where: 'início' };
  page.on('pageerror', (e) => problems.push(`${tab.where}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`${tab.where}: ${m.text().slice(0, 200)}`));
  await page.route('**/dist/editor.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: outputFiles[0].text }),
  );
  await page.goto(new URL('index.html', import.meta.url).href);
  return tab;
}
async function checkPart(tab, id) {
  const { page } = tab;
  tab.where = id;
  const found = await page.evaluate(async (id) => {
    const F = Formas3D,
      { T } = { T: window.lib3.THREE },
      def = F.items.get(id),
      out = [];
    const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    for (const key of ['name', 'icon', 'build']) if (!def[key]) out.push('falta ' + key);
    for (const p of def.params || []) {
      if (!p.key || !p.label || p.value === undefined) out.push('parâmetro incompleto: ' + p.key);
      if (p.options && !p.options.some(([v]) => v === p.value)) out.push('valor padrão fora das opções: ' + p.key);
      if (p.options?.some(([v]) => typeof v !== 'string')) out.push('opções devem ser texto: ' + p.key);
      if (p.min != null && !(p.value >= p.min && p.value <= p.max)) out.push('valor padrão fora da faixa: ' + p.key);
    }
    F.openScene({
      id: 'teste',
      name: 'Teste',
      build({ part, step }) {
        part(id, {});
        step('Teste', { turn: -28, tilt: 66, zoom: 120 });
      },
    });
    const o = F.editor.layers[0].objects[0],
      holder = () => F.editor.engine.solids.get(o.id);
    const inspect = (tag) => {
      const rotor = holder().children[0];
      let triangles = 0,
        meshes = 0;
      rotor.traverse((n) => {
        if (!n.geometry) return;
        meshes++;
        const g = n.geometry,
          a = g.attributes.position.array;
        for (let i = 0; i < a.length; i++)
          if (!Number.isFinite(a[i])) {
            out.push(tag + ': geometria com valor inválido');
            break;
          }
        triangles += ((g.index?.count ?? a.length / 3) / 3) * (n.isInstancedMesh ? n.count : 1);
      });
      // Coordenadas da peça, sem a escala do objeto.
      rotor.updateMatrixWorld(true);
      const inverse = rotor.matrixWorld.clone().invert(),
        bounds = new T.Box3();
      rotor.traverse((n) => {
        if (!n.geometry || n.isSprite) return;
        n.geometry.computeBoundingBox();
        if (n.isInstancedMesh) n.computeBoundingBox();
        const b = (n.isInstancedMesh ? n.boundingBox : n.geometry.boundingBox).clone();
        bounds.union(b.applyMatrix4(inverse.clone().multiply(n.matrixWorld)));
      });
      // A caixa girada cresce além da malha. A base usa os vértices de verdade.
      let lowest = Infinity;
      const v = new T.Vector3();
      rotor.traverse((n) => {
        if (!n.geometry || n.isSprite || n.isInstancedMesh) return;
        const to = inverse.clone().multiply(n.matrixWorld),
          a = n.geometry.attributes.position;
        for (let i = 0; i < a.count; i++) lowest = Math.min(lowest, v.fromBufferAttribute(a, i).applyMatrix4(to).z);
      });
      const size = bounds.getSize(new T.Vector3()).multiplyScalar(80).toArray(),
        low = (Number.isFinite(lowest) ? lowest : bounds.min.z) * 80;
      if (![...size, low].every(Number.isFinite)) out.push(tag + ': tamanho inválido');
      if (Math.max(...size) > 420) out.push(tag + ': grande demais, ' + size.map(Math.round));
      if (Math.max(...size) < 25) out.push(tag + ': pequena demais, ' + size.map(Math.round));
      if (low < -12) out.push(tag + ': passa abaixo da base, z = ' + Math.round(low));
      if (triangles > 120000) out.push(tag + ': malha pesada, ' + Math.round(triangles) + ' triângulos');
      if (meshes > 400) out.push(tag + ': ' + meshes + ' malhas');
      const values = F.valuesOf(o);
      const text = JSON.stringify([
        def.readings?.(values) || [],
        typeof def.model === 'function' ? def.model(values) : def.model || '',
      ]);
      if (/NaN|undefined|Infinity|null|\[object/.test(text)) out.push(tag + ': resultado inválido ' + text);
      return { size: size.map(Math.round), triangles: Math.round(triangles), meshes };
    };
    const start = performance.now();
    F.editor.engine.refreshItem(o.id);
    const ms = performance.now() - start;
    if (ms > 120) out.push('montagem lenta: ' + Math.round(ms) + ' ms');
    const info = inspect('padrão');
    const base = F.valuesOf(o);
    const cases = (def.params || []).flatMap((p) =>
      (p.options
        ? p.options.map(([v]) => v)
        : p.min != null
          ? [p.min, p.max]
          : [typeof p.value === 'boolean' ? !p.value : '']
      ).map((v) => [p.key, v]),
    );
    for (const [key, value] of cases) {
      o.params = { ...base, [key]: value };
      try {
        F.editor.engine.refreshItem(o.id);
        holder().userData.item.tick(performance.now() / 1000);
        await frame();
        inspect(key + '=' + value);
      } catch (e) {
        out.push(`${key}=${value}: ${e.message}`);
      }
    }
    o.params = base;
    F.editor.engine.refreshItem(o.id);
    F.renderEditor();
    return { out, info, ms: Math.round(ms), animated: holder().userData.item.animated() };
  }, id);
  problems.push(...found.out.map((text) => `${id}: ${text}`));
  const { info } = found;
  console.log(
    `${id}  ${info.size.join('×')}  ${info.triangles} tri  ${info.meshes} malhas  ${found.ms} ms${found.animated ? '  animada' : ''}`,
  );
  if (photos) {
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${photos}/${id}.png` });
  }
}
async function checkScene(tab, id) {
  const { page, stage } = tab;
  tab.where = id;
  await page.click('#browse');
  await page.click(`[data-scene="${id}"]`);
  const count = await page.locator('.strip button').count();
  for (let i = 0; i < count; i++) {
    await page.locator('.strip button').nth(i).click();
    await page.waitForTimeout(photos ? 1500 : 1150);
    if (photos) await stage.screenshot({ path: `${photos}/${id}-${i + 1}.png` });
  }
  // Recarregar restaura a cena salva.
  const saved = () => page.evaluate(() => JSON.stringify(Formas3D.editor.layers.map((l) => [l.objects, l.marks])));
  await page.locator('.strip button').first().click();
  // Espera a transição terminar (inclusive parâmetros discretos que trocam no meio/fim).
  await page.waitForTimeout(1150);
  let before = await saved();
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(300);
    const now = await saved();
    if (now === before) break;
    before = now;
  }
  await page.reload();
  const after = await saved();
  if (after !== before) {
    const at = [...before].findIndex((c, i) => c !== after[i]);
    problems.push(
      id + ': a cena muda ao recarregar: ' + before.slice(at - 60, at + 40) + ' → ' + after.slice(at - 60, at + 40),
    );
  }
  console.log(`${id}  ${count} etapas`);
}
try {
  const first = await openTab();
  const subjects = await first.page.evaluate(() =>
    Formas3D.subjects.map((s) => ({
      id: s.id,
      parts: s.groups.flatMap((g) => g.parts.map((p) => p.id)),
      scenes: s.scenes.map((c) => c.id),
    })),
  );
  const ids = subjects.flatMap((s) => [...s.parts, ...s.scenes]);
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) problems.push('Id repetido: ' + id);
  const jobs = [
    ...(scenesOnly ? [] : subjects.flatMap((s) => s.parts).map((id) => [checkPart, id])),
    ...subjects.flatMap((s) => s.scenes).map((id) => [checkScene, id]),
  ].filter(([, id]) => !only || only.includes(id));
  if (!jobs.length) throw Error('Nada a verificar.');
  const work = async (tab) => {
    for (let job; (job = jobs.shift()); ) await job[0](tab, job[1]);
  };
  const extra = Math.min(pages, jobs.length) - 1;
  await Promise.all([work(first), ...Array.from({ length: extra }, async () => work(await openTab()))]);
} finally {
  await browser.close();
}
if (problems.length) {
  console.log('\nPROBLEMAS\n' + [...new Set(problems)].join('\n'));
  process.exitCode = 1;
} else console.log('Catálogo OK');
