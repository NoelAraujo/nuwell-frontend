// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.equacao-familias-${process.pid}`;
let server;
let browser;

const cases = [
  { id: 'explicit_2d', latex: 'y=x^2', kind: 'plot', render: 'plot' },
  { id: 'polar', latex: 'r=1+\\cos(\\theta)', kind: 'plot', render: 'plot' },
  { id: 'surface_3d', latex: 'z=x^2+y^2', kind: 'plot', render: 'plot', screenshot: 'surface' },
  { id: 'surface_3d_pm', latex: 'z=\\pm\\sqrt{x^2+y^2}', kind: 'plot', render: 'plot' },
  { id: 'contour_map', latex: 'z=x^2+y^2', kind: 'plot', render: 'plot' },
  { id: 'parametric_2d', latex: 'x=\\cos(t), y=\\sin(t)', kind: 'plot', render: 'plot' },
  { id: 'parametric_3d', latex: 'x=\\cos(t), y=\\sin(t), z=t', kind: 'plot', render: 'plot' },
  { id: 'parametric_surface_3d', latex: 'r(u,v)=(u,v,u^2+v^2)', kind: 'plot', render: 'plot' },
  { id: 'linear_constraint', latex: 'x+y\\leq 4', kind: 'plot', render: 'plot' },
  { id: 'vector_field_2d', latex: 'F(x,y)=(-y,x)', kind: 'plot', render: 'canvas', screenshot: 'field' },
  { id: 'vector_field_3d', latex: 'F(x,y,z)=(y,-x,z)', kind: 'plot', render: 'plot' },
  { id: 'ode_1st', latex: "y'=y", kind: 'plot', render: 'canvas', screenshot: 'ode' },
  { id: 'ode_2nd', latex: "y''+y=0", kind: 'plot', render: 'canvas' },
  { id: 'pde_heat', latex: 'u_t=u_{xx}', kind: 'plot', render: 'plot' },
  { id: 'definite_integral', latex: '\\int_0^1 x^2\\,dx', kind: 'plot', render: 'plot' },
  { id: 'indefinite_integral', latex: '\\int x^2\\,dx', kind: 'plot', render: 'plot' },
  {
    id: 'feasible_region',
    latex: '\\max Z = 3x + 2y\\\\x + y \\leq 4\\\\x \\leq 2\\\\y \\leq 3\\\\x,y \\geq 0',
    kind: 'plot',
    render: 'plot',
  },
  { id: 'limit', latex: '\\lim_{x\\to0} \\frac{\\sin x}{x}', kind: 'tool', render: 'tool' },
  { id: 'determinant', latex: '\\begin{vmatrix}1&2\\\\3&4\\end{vmatrix}', kind: 'tool', render: 'tool' },
  {
    id: 'matrix_product',
    latex: '\\begin{bmatrix}1&2\\end{bmatrix}\\cdot\\begin{bmatrix}3\\\\4\\end{bmatrix}',
    kind: 'tool',
    render: 'tool',
  },
  { id: 'gaussian', latex: '\\begin{cases}x+y=2\\\\x-y=0\\end{cases}', kind: 'tool', render: 'tool' },
  { id: 'root_finding', latex: 'x^2-2=0', kind: 'tool', render: 'tool' },
  { id: 'summation', latex: '\\sum_{k=1}^{4} k^2', kind: 'tool', render: 'tool' },
  {
    id: 'simplex',
    latex: '\\max Z = 3x + 2y\\\\x + y \\leq 4\\\\x \\leq 2\\\\y \\leq 3\\\\x,y \\geq 0',
    kind: 'tool',
    render: 'tool',
  },
];

function escapedScriptValue(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

try {
  const links = (await readFile(`${root}index.html`, 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  const fixtureCases = escapedScriptValue(cases);
  await writeFile(
    `${root}${fixture}.svelte`,
    `<script lang="ts">
import BlockStudioDialog from '/src/lib/block-studio/BlockStudioDialog.svelte';
import ResolucaoHost from '/src/lib/block-studio/equacao/ResolucaoHost.svelte';
import { sessaoEstudio } from '/src/lib/block-studio/sessao.svelte';
import { estadoEstudio } from '/src/lib/state/editorStudio.svelte';
import { editor } from '/src/lib/state/editor.svelte';
const initial = { id: 'eq', type: 'equacao', data: { latex: 'y=x^2', legenda: '', grafico: { xMin: -10, xMax: 10, familia: 'auto' } } };
const sourceSlide = editor.slides[0];
editor.slides = [{ ...sourceSlide, id: 1, blocks: [initial], grid: { colunas: [1], linhas: [1], areas: [['eq']] } }];
editor.active = 0;
editor.title = 'Teste famílias da equação';
if (!estadoEstudio.abrir(1, 'eq')) throw new Error('Não foi possível abrir a sessão de fixture.');
estadoEstudio.ferramentaAtiva = 'plot';
window.eqSession = sessaoEstudio;
window.eqEditor = editor;
window.eqStudio = estadoEstudio;
window.eqCases = ${fixtureCases};
</script>
<BlockStudioDialog />
<ResolucaoHost />`,
  );
  await writeFile(
    `${root}${fixture}.html`,
    `<!doctype html><html><head>${links}</head><body><script type="module">import {mount} from 'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.body});</script></body></html>`,
  );

  server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
    args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1240, height: 900 }, acceptDownloads: true });
  page.setDefaultTimeout(25000);
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.route('**/api/projetos/**', async (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.locator('.block-studio-reference[open]').waitFor();

  const runCase = async (item) => {
    if (item.kind === 'tool') {
      await page.evaluate((latex) => {
        window.eqSession.atualizarDados({ latex, grafico: { ativo: false } });
        window.eqStudio.ferramentaAtiva = 'latex';
      }, item.latex);
      await page.locator(`[data-math-tool="${item.id}"]`).click();
      // O produto matricial e o sistema linear têm tela própria (matrizes + passos); as demais ferramentas, o passo genérico.
      const telaDaFerramenta =
        { matrix_product: '[data-produto-matricial] .pm-formula', gaussian: '[data-sistema-linear] .sl-metodos' }[
          item.id
        ] ?? '.eq-math-step';
      await page.locator(`.eq-math-dialog[open] ${telaDaFerramenta}`).waitFor();
      const output = await page.locator('.eq-math-dialog').innerText();
      assert.ok(output.length > 10);
      await page.getByRole('button', { name: 'Fechar ferramenta matemática', exact: true }).click();
      return { kind: 'tool', output };
    }
    await page.evaluate(
      ({ latex, family, tool }) => {
        window.eqStudio.ferramentaAtiva = tool;
        window.eqSession.atualizarDados({ latex, grafico: { ativo: true, familia: family, xMin: -6, xMax: 6 } });
      },
      { latex: item.latex, family: item.id, tool: item.mode ?? (item.kind === 'tool' ? 'matrix' : 'plot') },
    );
    await page.locator('button[data-action="eq-plot"]').click();
    await page.waitForFunction(() => {
      const loading = document.querySelector('.eq-plot-wrap [role="status"]')?.textContent?.includes('Gerando gráfico');
      return !loading;
    });
    const validation = await page.locator('.eq-validation.is-invalid').allInnerTexts();
    assert.deepEqual(validation, [], `${item.id}: ferramenta/renderer reportou validação`);
    if (item.render === 'tool') {
      await page.locator('.eq-tool-result').waitFor();
      const output = await page.locator('.eq-tool-result').innerText();
      assert.ok(output.length > 10, `${item.id}: cálculo deve renderizar passos/título`);
      return { kind: 'tool', output };
    }
    if (item.render === 'canvas') {
      try {
        await page.waitForFunction(
          () => {
            const host = document.querySelector('.eq-plot .equation-field-host');
            const canvas = host?.querySelector('canvas');
            const rect = canvas?.getBoundingClientRect();
            return Boolean(
              canvas && canvas.width > 10 && canvas.height > 10 && rect && rect.width > 50 && rect.height > 50,
            );
          },
          null,
          { timeout: 9000 },
        );
      } catch (error) {
        const diag = await page.evaluate(() => ({
          busy: document.querySelector('.eq-plot')?.getAttribute('aria-busy'),
          validation: document.querySelector('.eq-validation')?.textContent,
          host: document.querySelector('.eq-plot .equation-field-host')?.getBoundingClientRect().toJSON(),
          canvases: [...document.querySelectorAll('.eq-plot canvas')].map((canvas) => ({
            width: canvas.width,
            height: canvas.height,
            rect: canvas.getBoundingClientRect().toJSON(),
          })),
        }));
        throw new Error(
          `${item.id}: canvas render diagnostic ${JSON.stringify({ diag, pageErrors })}: ${error.message}`,
          { cause: error },
        );
      }
      await page.evaluate(() => {
        window.canvasBeforeTitle = document.querySelector('.equation-field-host canvas');
      });
      await page.getByRole('textbox', { name: 'Título do gráfico', exact: true }).fill('Campo $x^2$');
      await page.waitForFunction(() => document.querySelector('.eq-plot .equation-plot-title-math .katex'));
      assert.doesNotMatch(
        await page.locator('.eq-config').innerText(),
        /Os campos enquadram o eixo exibido/,
        'removed axis helper stays removed for canvas families',
      );
      assert.equal(
        await page.evaluate(() => window.canvasBeforeTitle === document.querySelector('.equation-field-host canvas')),
        true,
        `${item.id}: title edit retains the live engine`,
      );
      const svgPromise = page.waitForEvent('download');
      await page.locator('[data-action="eq-export-svg"]').click();
      const svgDownload = await svgPromise;
      let svg = '';
      for await (const chunk of await svgDownload.createReadStream()) svg += chunk.toString();
      assert.match(svg, /<g aria-label="Campo \$x\^2\$">/, `${item.id}: exported title is preserved`);
      assert.match(svg, /<path\b/, `${item.id}: exported math title has vector paths`);
      assert.match(svg, /<image\b/, `${item.id}: exported SVG includes the canvas`);
      const pngPromise = page.waitForEvent('download');
      await page.locator('[data-action="eq-export-png"]').click();
      const pngDownload = await pngPromise;
      const chunks = [];
      for await (const chunk of await pngDownload.createReadStream()) chunks.push(chunk);
      const png = Buffer.concat(chunks);
      assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      assert.equal(png.readUInt32BE(16), 640, `${item.id}: PNG exports the full logical frame`);
      assert.equal(png.readUInt32BE(20), 400);
      const titleInk = await page.evaluate(async (encoded) => {
        const image = new Image();
        image.src = `data:image/png;base64,${encoded}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        const pixels = context.getImageData(0, 0, image.width, 36).data;
        let ink = 0;
        for (let i = 0; i < pixels.length; i += 4) if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) < 180) ink++;
        return ink;
      }, png.toString('base64'));
      assert.ok(titleInk > 20, `${item.id}: PNG title must be visible above the background`);
      return {
        kind: 'canvas',
        dimensions: await page
          .locator('.eq-plot .equation-field-host canvas')
          .first()
          .evaluate((el) => ({ width: el.width, height: el.height })),
      };
    }
    await page.waitForFunction(() => {
      const plot = document.querySelector('.eq-plot .js-plotly-plot');
      return Boolean(plot?.data?.length && plot.querySelector('svg.main-svg'));
    });
    const plot = page.locator('.eq-plot .js-plotly-plot');
    return { kind: 'plot', traces: await plot.evaluate((el) => el.data?.map((trace) => trace.type) ?? []) };
  };

  const results = {};
  const failures = [];
  for (const item of cases) {
    try {
      const result = await runCase(item);
      results[item.id] = result;
      assert.equal(await page.locator('.eq-validation.is-invalid').count(), 0, `${item.id}: no validation error`);
      if (item.screenshot) {
        await page.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        await page.screenshot({ path: `/tmp/equacao-familia-${item.screenshot}.png`, fullPage: true });
      }
      console.log(`PASS ${item.id}: ${result.kind}${result.traces ? ` (${result.traces.join(',')})` : ''}`);
    } catch (error) {
      let direct = null;
      if (['vector_field_3d', 'pde_heat', 'feasible_region'].includes(item.id)) {
        direct = await page
          .evaluate(
            async ({ latex, id }) => {
              const api = await import('/src/lib/block-studio/equacao/graficos/index.ts');
              const analysis = await api.analisarExpressao(latex);
              const candidate = analysis.candidates.find((entry) => entry.id === id);
              if (!candidate) return { analysis, candidate: null };
              const host = document.createElement('div');
              host.style.cssText =
                'position:fixed;left:8px;top:8px;width:640px;height:400px;z-index:2147483647;background:white';
              document.body.append(host);
              let plotlyCapture = null;
              if (!window.Plotly?.newPlot) {
                const script = document.createElement('script');
                script.src = '/src/lib/block-studio/equacao/graficos/plotly.min.js';
                document.head.append(script);
                await new Promise((resolve, reject) => {
                  script.onload = resolve;
                  script.onerror = reject;
                });
              }
              const originalNewPlot = window.Plotly.newPlot;
              window.Plotly.newPlot = function (...args) {
                plotlyCapture = {
                  invocation: new Error('Plotly.newPlot invocation').stack,
                  data: (() => {
                    try {
                      return args[1].map((trace) => ({
                        type: trace.type,
                        keys: Object.keys(trace),
                        lengths: Object.fromEntries(
                          ['x', 'y', 'z', 'u', 'v', 'w'].map((key) => [
                            key,
                            Array.isArray(trace[key]) ? trace[key].length : null,
                          ]),
                        ),
                        sample: Object.fromEntries(
                          ['x', 'y', 'z', 'u', 'v', 'w'].map((key) => [
                            key,
                            Array.isArray(trace[key])
                              ? Array.isArray(trace[key][0])
                                ? trace[key][0].slice(0, 3)
                                : trace[key].slice(0, 3)
                              : null,
                          ]),
                        ),
                      }));
                    } catch (error) {
                      return String(error);
                    }
                  })(),
                  layout: (() => {
                    try {
                      return JSON.parse(JSON.stringify(args[2]));
                    } catch (error) {
                      return String(error);
                    }
                  })(),
                  config: args[3],
                };
                return originalNewPlot.apply(this, args);
              };
              try {
                const handle = await api.renderizarCandidato(host, {
                  candidate: candidate.plotCandidate,
                  settings: {},
                });
                handle.dispose();
                return { candidate, rendered: true, markup: host.innerHTML.slice(0, 500), plotlyCapture };
              } catch (error) {
                return {
                  candidate,
                  rendered: false,
                  error: {
                    string: String(error),
                    name: error?.name,
                    message: error?.message,
                    stack: error?.stack,
                    ownProperties: Object.getOwnPropertyNames(error ?? {}),
                  },
                  markup: host.innerHTML.slice(0, 1000),
                  plotlyCapture,
                };
              } finally {
                window.Plotly.newPlot = originalNewPlot;
                host.remove();
              }
            },
            { latex: item.latex, id: item.id },
          )
          .catch((diagnosticError) => ({ diagnosticError: diagnosticError.message }));
      }
      failures.push({ id: item.id, message: error.message, direct });
      console.error(`FAIL ${item.id}: ${error.message}${direct ? `\nDIRECT ${JSON.stringify(direct)}` : ''}`);
    }
  }

  assert.equal(Object.keys(results).length, cases.length, `famílias que passaram: ${JSON.stringify(failures)}`);
  assert.deepEqual(pageErrors, [], `sem exceções uncaught: ${pageErrors.join(' | ')}`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(
    ({ latex, family }) => {
      window.eqStudio.ferramentaAtiva = 'plot';
      window.eqSession.atualizarDados({ latex, grafico: { ativo: true, familia: family, xMin: -6, xMax: 6 } });
    },
    { latex: 'y=x^2', family: 'explicit_2d' },
  );
  await page.locator('button[data-action="eq-plot"]').click();
  await page.waitForFunction(() => {
    const plot = document.querySelector('.eq-plot .js-plotly-plot');
    const svg = plot?.querySelector('svg.main-svg');
    return Boolean(
      plot?.data?.length && svg && svg.getBoundingClientRect().width <= plot.getBoundingClientRect().width + 1,
    );
  });
  await page.screenshot({ path: '/tmp/equacao-familias-mobile.png', fullPage: true });
  assert.deepEqual(pageErrors, [], `sem exceções uncaught após viewport mobile: ${pageErrors.join(' | ')}`);
  console.log('PASS: 25 famílias (incluindo feasible_region), modos Plotly/canvas/ferramentas e resize mobile');
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(`${root}${fixture}${ext}`).catch(() => {})));
}
