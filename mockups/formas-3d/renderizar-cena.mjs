// MEMÓRIA: não remover este import. Chamado por formas3d.mjs renderizar, sempre via scripts/teste-memoria-limitada.sh.
// systemd-run limita Node + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../../scripts/exigir-limite-memoria.mjs';
import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [file, ...rest] = process.argv.slice(2);
const opts = {};
for (let i = 0; i < rest.length; i += 2) opts[rest[i].slice(2)] = rest[i + 1];
const number = (v, fallback) => Number(String(v ?? '').replace(',', '.')) || fallback;
const here = fileURLToPath(new URL('.', import.meta.url));
const out = resolve(opts.saida && opts.saida !== 'true' ? opts.saida : 'saida-formas3d');
const width = number(opts.largura, 1280),
  height = number(opts.altura, 720),
  fps = number(opts.fps, 30),
  hold = number(opts.segundos, 2.5);
const video = opts.video && opts.video !== 'false';
mkdirSync(out, { recursive: true });
const name = basename(file).replace(/\.json$/, '');
const url = `${pathToFileURL(resolve(here, 'index.html')).href}?apresentar&cena=${encodeURI(relative(here, file).replace(/\.json$/, ''))}`;

const browser = await chromium.launch({ channel: 'chrome' });
const frames = video ? mkdtempSync(join(tmpdir(), 'formas3d-')) : null;
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Relógio controlado: cada quadro avança exatamente 1/fps, mesmo que a captura seja lenta.
  await page.addInitScript(() => {
    let now = 0,
      next = 0;
    const queue = new Map();
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => (queue.set(++next, fn), next);
    window.cancelAnimationFrame = (id) => queue.delete(id);
    window.formas3dQuadro = (ms) => {
      now += ms;
      const list = [...queue.values()];
      queue.clear();
      for (const fn of list) fn(now);
    };
  });
  await page.goto(url);
  await page.waitForFunction(() => window.formas3dCena && document.querySelector('#studio[open]'));
  const tick = () => page.evaluate((ms) => window.formas3dQuadro(ms), 1000 / fps);
  for (let i = 0; i < 20; i++) await tick();
  await page.waitForTimeout(300);
  const count = await page.locator('.strip button').count();
  const only = opts.etapa ? [number(opts.etapa, 1) - 1] : [...Array(count).keys()];
  if (only.some((i) => !(i >= 0 && i < count))) throw Error(`A cena tem ${count} etapas`);
  let n = 0;
  for (const i of only) {
    await page.evaluate((i) => document.querySelectorAll('.strip button')[i].click(), i);
    // ~1 s de transição entre etapas e depois o tempo pedido parado na etapa, com as peças animando.
    const total = Math.round((video ? 1.1 + hold : 1.3) * fps);
    for (let f = 0; f < total; f++) {
      await tick();
      if (video) await page.screenshot({ path: join(frames, String(n++).padStart(6, '0') + '.png') });
    }
    const shot = `${out}/${name}-${String(i + 1).padStart(2, '0')}.png`;
    await page.screenshot({ path: shot });
    console.log('Imagem ' + shot);
  }
  if (video) {
    const target = `${out}/${name}.mp4`;
    const run = spawnSync(
      'ffmpeg',
      [
        '-y',
        '-loglevel',
        'error',
        '-framerate',
        String(fps),
        '-i',
        join(frames, '%06d.png'),
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-crf',
        '20',
        target,
      ],
      { stdio: 'inherit' },
    );
    if (run.error || run.status) {
      // Sem ffmpeg, os quadros ficam disponíveis para montar o vídeo depois.
      const keep = `${out}/${name}-quadros`;
      spawnSync('cp', ['-r', frames, keep]);
      writeFileSync(`${keep}/LEIA.txt`, `ffmpeg -framerate ${fps} -i %06d.png -pix_fmt yuv420p ${name}.mp4\n`);
      console.error('ffmpeg indisponível. Quadros em ' + keep);
    } else console.log(`Vídeo ${target} (${n} quadros, ${(n / fps).toFixed(1)} s)`);
  }
  if (errors.length) {
    console.error('Erros na página:\n' + errors.join('\n'));
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  if (frames) rmSync(frames, { recursive: true, force: true });
}
