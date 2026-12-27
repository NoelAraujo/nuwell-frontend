// Figuras de equação: as 13 famílias do legado. Giro 3D e entrada inválida: figuras-3d.test.mjs.
// Agrupa figuras-familias-browser.test.mjs.
import { chromium } from 'playwright';
import { criarGrupo, assert } from './grupo.mjs';

// grupo.mjs não aceita argumentos do Chrome; o WebGL por software dos originais entra por aqui.
const lancar = chromium.launch.bind(chromium);
chromium.launch = (opcoes) => lancar({ ...opcoes, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });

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

const grupo = criarGrupo('figuras-equacao', {
  ...Object.fromEntries(
    FAMILIAS.map((f, n) => [
      f.id,
      {
        d: { categoria: f.id },
        blocos: [
          {
            i: `eq${n}`,
            T: 'equacao',
            d: {
              latex: f.latex,
              legenda: `Figura ${f.id}`,
              grafico: { ativo: true, familia: f.id, xMin: -6, xMax: 6 },
            },
          },
        ],
      },
    ]),
  ),
});

// As famílias só LEEM o deck: ele é aberto uma vez e cada caso apenas troca de slide. Reabrir a cada caso
// recarregava as 15 miniaturas com gráfico (5–13 s por caso). Os erros valem para a sequência inteira.
const erros = [];
let aberto = false;

for (const [n, familia] of FAMILIAS.entries()) {
  grupo.caso(`família ${familia.id} renderiza no editor real`, async ({ abrir, page }) => {
    if (!aberto) {
      page.on('console', (m) => m.type() === 'error' && erros.push(`console: ${m.text()} ${m.location().url}`));
      page.on('pageerror', (e) => erros.push(`pageerror: ${e.message}`));
      await abrir(familia.id, { viewport: { width: 1280, height: 900 } });
      aberto = true;
    } else {
      await page.evaluate(async (n) => {
        (await import('/src/lib/state/editor.svelte.ts')).editor.active = n;
      }, n);
    }
    {
      const id = `eq${n}`;
      const bloco = page.locator(`.main-preview [data-block="${id}"]`);
      await bloco.waitFor({ timeout: 30000 });
      await bloco.locator('.equation-visualization-canvas').waitFor({ timeout: 30000 });

      if (familia.render === 'canvas') {
        const resultado = await page.waitForFunction(
          (id) => {
            const host = document.querySelector(`.main-preview [data-block="${id}"] .equation-visualization-canvas`);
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
            return false;
          },
          id,
          { timeout: 30000 },
        );
        const { ink } = await resultado.jsonValue();
        assert.ok(ink > 100, `${familia.id}: canvas sem conteúdo (${ink} pixels diferentes do fundo)`);
      } else {
        const resultado = await page.waitForFunction(
          (id) => {
            const host = document.querySelector(`.main-preview [data-block="${id}"] .equation-visualization-canvas`);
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
          id,
          { timeout: 30000 },
        );
        const { dados, svgNodes, canvases } = await resultado.jsonValue();
        assert.ok(dados > 0, `${familia.id}: Plotly sem traces`);
        assert.ok(svgNodes + canvases > 5, `${familia.id}: SVG/canvas vazio (${svgNodes} nós SVG, ${canvases} canvas)`);
      }

      const estado = await bloco.evaluate((elemento) => ({
        erro: elemento.querySelector('.equation-visualization-error')?.textContent ?? null,
        ocupado: elemento.querySelector('.eq-plot')?.getAttribute('aria-busy'),
      }));
      assert.equal(estado.erro, null, `${familia.id}: erro de renderização na tela`);
      assert.equal(estado.ocupado, 'false', `${familia.id}: figura ainda ocupada depois de renderizar`);
      assert.deepEqual(erros, [], `${familia.id}: erros no console`);
    }
  });
}
