// MEMÓRIA: não remover este import. Execute via npm test -- scripts/figuras-familias-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { realpathSync } from 'node:fs';
import { createServer } from 'vite';
import { chromium } from 'playwright';

// As 13 famílias do baseline E2E do legado (HANDOFF, 2026-09-17):
// 2D explícita/polar, superfícies 3D (explícita, ± e paramétrica), contorno,
// paramétricas 2D/3D, campos vetoriais 2D/3D, EDO de 1ª/2ª ordem e calor PDE.
// Ficam fora do recorte as três famílias visuais que o registro também conhece
// (integrais definida/indefinida e restrição linear); a classificação delas está
// em scripts/equacaoMotorParidade.test.mjs. Ver docs/PARIDADE-FIGURAS.md.
const FAMILIAS = [
  { id: 'explicit_2d', latex: 'y=x^2', render: 'plot' },
  { id: 'polar', latex: 'r=1+\\cos(\\theta)', render: 'plot' },
  { id: 'surface_3d', latex: 'z=x^2+y^2', render: 'plot' },
  { id: 'surface_3d_pm', latex: 'z=\\pm\\sqrt{x^2+y^2}', render: 'plot' },
  { id: 'contour_map', latex: 'z=x^2+y^2', render: 'plot' },
  { id: 'parametric_2d', latex: 'x=\\cos(t), y=\\sin(t)', render: 'plot' },
  { id: 'parametric_3d', latex: 'x=\\cos(t), y=\\sin(t), z=t', render: 'plot' },
  { id: 'parametric_surface_3d', latex: 'r(u,v)=(u,v,u^2+v^2)', render: 'plot' },
  { id: 'vector_field_2d', latex: 'F(x,y)=(-y,x)', render: 'canvas' },
  { id: 'vector_field_3d', latex: 'F(x,y,z)=(y,-x,z)', render: 'plot' },
  { id: 'ode_1st', latex: "y'=y", render: 'canvas' },
  { id: 'ode_2nd', latex: "y''+y=0", render: 'canvas' },
  { id: 'pde_heat', latex: 'u_t=u_{xx}', render: 'plot' },
];

const RAIZ = process.cwd();
const URL_DO_EDITOR = (porta) => `http://127.0.0.1:${porta}/?projeto=demo`;

function registrosDaFamilia(familia) {
  return [
    { f: 'nuwell/deck/1', v: 3, t: 'Famílias de figuras' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: familia.id },
      g: { base: 'coluna', areas: [['eq']], linhas: [1], colunas: [1] },
    },
    {
      i: 'eq',
      T: 'equacao',
      d: {
        latex: familia.latex,
        legenda: `Figura ${familia.id}`,
        grafico: { ativo: true, familia: familia.id, xMin: -6, xMax: 6 },
      },
    },
  ];
}

test('as 13 famílias de figuras do legado renderizam no editor real', { timeout: 240000 }, async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-figuras-familias-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server;
  let browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    const deck = join(root, 'projetos', 'demo', 'deck.ndjson');
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: {
        hmr: false,
        port: 0,
        host: '127.0.0.1',
        fs: { allow: [RAIZ, realpathSync(join(RAIZ, 'node_modules'))] },
      },
    });
    await server.listen();
    const porta = server.httpServer.address().port;
    browser = await chromium.launch({
      channel: 'chrome',
      headless: true,
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    });

    for (const familia of FAMILIAS) {
      await t.test(familia.id, { timeout: 30000 }, async () => {
        await writeFile(
          deck,
          registrosDaFamilia(familia)
            .map((item) => JSON.stringify(item))
            .join('\n') + '\n',
        );
        const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        const erros = [];
        page.on('console', (mensagem) => {
          if (mensagem.type() === 'error') erros.push(`console: ${mensagem.text()}`);
        });
        page.on('pageerror', (erro) => erros.push(`pageerror: ${erro.message}`));
        try {
          await page.goto(URL_DO_EDITOR(porta), { waitUntil: 'domcontentloaded' });
          const bloco = page.locator('.main-preview [data-block="eq"]');
          await bloco.waitFor({ timeout: 30000 });
          await bloco.locator('.equation-visualization-canvas').waitFor({ timeout: 30000 });

          if (familia.render === 'canvas') {
            const resultado = await page.waitForFunction(
              () => {
                const host = document.querySelector('.main-preview [data-block="eq"] .equation-visualization-canvas');
                const canvas = host?.querySelector('canvas');
                if (!canvas || canvas.width <= 10 || canvas.height <= 10) return false;
                const ctx = canvas.getContext('2d');
                if (!ctx) return false;
                const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const r0 = data[0];
                const g0 = data[1];
                const b0 = data[2];
                const a0 = data[3];
                let ink = 0;
                for (let i = 0; i < data.length; i += 4) {
                  if (
                    Math.abs(data[i] - r0) +
                      Math.abs(data[i + 1] - g0) +
                      Math.abs(data[i + 2] - b0) +
                      Math.abs(data[i + 3] - a0) >
                    24
                  ) {
                    ink += 1;
                    if (ink > 100) return { ink, largura: canvas.width, altura: canvas.height };
                  }
                }
                return ink > 100 ? { ink, largura: canvas.width, altura: canvas.height } : false;
              },
              null,
              { timeout: 30000 },
            );
            const { ink } = await resultado.jsonValue();
            assert.ok(ink > 100, `${familia.id}: canvas sem conteúdo (${ink} pixels diferentes do fundo)`);
          } else {
            const resultado = await page.waitForFunction(
              () => {
                const host = document.querySelector('.main-preview [data-block="eq"] .equation-visualization-canvas');
                const gd = host?.classList.contains('js-plotly-plot') ? host : host?.querySelector('.js-plotly-plot');
                if (!gd || !Array.isArray(gd.data) || gd.data.length === 0) return false;
                const svgNodes = gd.querySelectorAll(
                  'svg.main-svg path, svg.main-svg rect, svg.main-svg circle, svg.main-svg text, svg.main-svg image',
                ).length;
                const canvases = [...gd.querySelectorAll('canvas')].filter(
                  (canvas) => canvas.width > 10 && canvas.height > 10,
                ).length;
                if (svgNodes + canvases <= 5) return false;
                return { dados: gd.data.length, svgNodes, canvases };
              },
              null,
              { timeout: 30000 },
            );
            const { dados, svgNodes, canvases } = await resultado.jsonValue();
            assert.ok(dados > 0, `${familia.id}: Plotly sem traces`);
            assert.ok(
              svgNodes + canvases > 5,
              `${familia.id}: SVG/canvas vazio (${svgNodes} nós SVG, ${canvases} canvas)`,
            );
          }

          const estado = await bloco.evaluate((elemento) => ({
            erro: elemento.querySelector('.equation-visualization-error')?.textContent ?? null,
            ocupado: elemento.querySelector('.eq-plot')?.getAttribute('aria-busy'),
          }));
          assert.equal(estado.erro, null, `${familia.id}: erro de renderização na tela`);
          assert.equal(estado.ocupado, 'false', `${familia.id}: figura ainda ocupada depois de renderizar`);
          assert.deepEqual(erros, [], `${familia.id}: erros no console`);
        } finally {
          await page.close();
        }
      });
    }
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
