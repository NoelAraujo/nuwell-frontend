// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-proprio-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const server = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { host: '127.0.0.1', port: 0, strictPort: false },
  appType: 'spa',
  logLevel: 'error',
});
let browser;

try {
  await server.listen();
  const address = server.httpServer.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage();
  const requests = [];
  const errors = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto(`${origin}/scripts/tikz-proprio-fixture.html`);
  await page.locator('#status').waitFor();
  const runtimeRequested = () => requests.some((path) => /tikz-core|worker\.ts|worker\.js|tikzjax/i.test(path));
  assert.equal(runtimeRequested(), false, 'a fixture vazia não deve carregar runtimes TikZ');

  await page.evaluate(() => window.importarCoordenadorTikz());
  assert.equal(runtimeRequested(), false, 'importar o coordenador não deve carregar o núcleo, worker nem TikZJax');

  const plano = await page.evaluate(() => window.compilarFiguraTikz('\\draw (0,0)--(1,1);'));
  assert.equal(plano.motor, 'proprio');
  assert.ok(plano.figura.elementos.length > 0);
  assert.equal(plano.avisos.length, 0);
  assert.ok(requests.some((path) => /tikz-core\.js$/.test(path)));
  assert.ok(requests.some((path) => /worker\.(?:ts|js)$/.test(path)));
  assert.equal(
    requests.some((path) => /tikzjax/i.test(path)),
    false,
  );

  const espacial = await page.evaluate(() => window.compilarFiguraTikz('\\draw (0,0,0)--(1,0,1);'));
  assert.equal(espacial.motor, 'proprio');
  assert.equal(espacial.figura.dimensao, 3);
  assert.ok(espacial.figura.elementos.length > 0);

  const fallback = await page.evaluate(() =>
    window.compilarFiguraTikz(
      '\\usetikzlibrary{patterns}\\begin{tikzpicture}\\fill[pattern=north east lines] (0,0) rectangle (1,1);\\end{tikzpicture}',
      { opcoesLatex: 'width=0.7\\linewidth' },
    ),
  );
  assert.equal(fallback.motor, 'tex');
  assert.match(fallback.svg, /<svg\b/);
  assert.deepEqual(fallback.fonte.libraries, ['patterns']);
  assert.equal(fallback.fonte.opcoesLatex, 'width=0.7\\linewidth');
  assert.ok(requests.some((path) => /tikzjax\.min\.js$/.test(path)));

  const translucido = await page.evaluate(() =>
    window.compilarFiguraTikz(String.raw`\fill[red,opacity=0.3] (0,0) circle (2pt);`),
  );
  assert.equal(translucido.motor, 'tex', 'ponto translúcido sem representação no modelo usa TeX');
  assert.equal(translucido.motivo.codigo, 'avisos');
  const forcarTranslucido = await page.evaluate(async () => {
    try {
      await window.compilarFiguraTikz(String.raw`\fill[red,opacity=0.3] (0,0) circle (2pt);`, { motor: 'proprio' });
      return null;
    } catch (erro) {
      return erro.motivo?.codigo;
    }
  });
  assert.equal(forcarTranslucido, 'avisos', 'próprio explícito não oculta a perda de transparência');

  const timeoutReal = await page.evaluate(() => window.testarTimeoutWorkerReal());
  assert.ok(timeoutReal.ms < 2_000, `o worker levou ${timeoutReal.ms}ms para terminar`);
  assert.ok(timeoutReal.batidas > 2, `a página registrou apenas ${timeoutReal.batidas} batidas de heartbeat`);
  assert.match(timeoutReal.mensagem, /excedeu|limite|elementos|recursos|máximo/i);
  const aposTimeout = await page.evaluate(() => window.compilarFiguraTikz('\\draw (0,0)--(2,2);'));
  assert.equal(aposTimeout.motor, 'proprio', 'uma figura normal deve compilar depois do timeout real');
  assert.ok(aposTimeout.figura.elementos.length > 0);

  const timeout = await page.evaluate(() => window.testarTimeoutWorker());
  assert.equal(timeout.encerrado, true, 'timeout deve terminar o worker pendente');
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}

test('compilação própria lazy, figura 3D, fallback TeX e interrupção de worker no Chrome', () => {
  assert.ok(true);
});
