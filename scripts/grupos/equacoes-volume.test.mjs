// Gráfico 3D da integral dupla no estúdio (integral-volume). Separado por ser o caso mais demorado.
import { criarGrupo, assert, aguardarCondicao } from './grupo.mjs';
import test from 'node:test';

const grupo = criarGrupo('equacoes-volume', {
  volume: {
    d: { categoria: 'Teste', rodape: '' },
    blocos: [
      {
        i: 'vol',
        T: 'equacao',
        d: { latex: String.raw`\int_0^1\int_0^{1-x}(2+x+y)\,dy\,dx`, grafico: { ativo: false } },
      },
    ],
  },
});

/** Caso com prazo próprio: coleta os erros desde a abertura e devolve as preferências ao que eram. */
function caso(titulo, timeout, altura, cenario, corpo) {
  test(titulo, { timeout }, async () => {
    const { page } = grupo;
    const erros = [];
    const anotar = (erro) => erros.push(erro.stack || erro.message);
    page.on('pageerror', anotar);
    const guardado = await page.evaluate(() => JSON.stringify(localStorage));
    try {
      await grupo.abrir(cenario, { viewport: { width: 1440, height: altura } });
      await corpo({ page, erros });
    } finally {
      page.off('pageerror', anotar);
      await page.evaluate((texto) => {
        localStorage.clear();
        for (const [chave, valor] of Object.entries(JSON.parse(texto))) localStorage.setItem(chave, valor);
      }, guardado);
    }
  });
}

/** Fecha o painel de estrutura e devolve a função que o reabre (o estado sobrevive à troca de projeto). */
async function fecharEstrutura(page) {
  const gatilho = page.locator('#slide-estrutura-trigger');
  if ((await gatilho.getAttribute('aria-pressed')) !== 'true') return async () => {};
  await gatilho.click();
  return async () => {
    for (let i = 0; i < 3 && (await page.locator('dialog[open]').count()); i++) await page.keyboard.press('Escape');
    if ((await gatilho.getAttribute('aria-pressed')) !== 'true') await gatilho.click();
  };
}

caso(
  'integral dupla aparece no estúdio e os controles alteram o gráfico',
  90_000,
  960,
  'volume',
  async ({ page, erros }) => {
    const reabrirEstrutura = await fecharEstrutura(page);
    try {
      const bloco = '#main-preview [data-block="vol"]';
      const abrirEstudio = async () => {
        await page.locator(bloco).click({ position: { x: 40, y: 30 } });
        await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
      };
      await abrirEstudio();
      const dialog = page.locator('dialog.block-studio-reference[open]');
      await dialog.waitFor();
      await page.evaluate(async () => {
        const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
        const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
        sessaoEstudio.atualizarDados({ grafico: { ativo: true } });
        estadoEstudio.ferramentaAtiva = 'plot';
      });
      await dialog.getByRole('switch', { name: 'Prismas de Riemann' }).waitFor({ timeout: 30000 });
      await dialog.locator('.js-plotly-plot').first().waitFor({ timeout: 30000 });
      const girar = (x, y, z) =>
        dialog
          .locator('.js-plotly-plot')
          .first()
          .evaluate(
            async (plot, eye) => {
              await window.Plotly.relayout(plot, {
                'scene.camera': { eye, center: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 0, z: 1 } },
              });
            },
            { x, y, z },
          );
      await girar(0.7, 1.3, 2.1);
      const proporcao = dialog.getByRole('switch', { name: 'Manter proporção 1:1:1 dos eixos' });
      await proporcao.waitFor();
      assert.equal(await proporcao.getAttribute('aria-checked'), 'true');
      await proporcao.click();
      await page.waitForFunction(
        () =>
          Array.from(document.querySelectorAll('dialog[open] .js-plotly-plot')).some(
            (p) =>
              p.layout?.scene?.aspectmode === 'cube' &&
              Math.abs(p.layout.scene.camera.eye.x - 0.7) < 0.001 &&
              Math.abs(p.layout.scene.camera.eye.z - 2.1) < 0.001,
          ),
        null,
        { timeout: 30000 },
      );
      await proporcao.click();
      await page.waitForFunction(
        () =>
          Array.from(document.querySelectorAll('dialog[open] .js-plotly-plot')).some(
            (p) => p.layout?.scene?.aspectmode === 'data',
          ),
        null,
        { timeout: 30000 },
      );
      const slider = dialog.getByRole('slider', { name: 'Quanto exibir' });
      await slider.scrollIntoViewIfNeeded();
      await slider.evaluate((el) => {
        window.__sliderOriginal = el;
      });
      const rect = await slider.boundingBox();
      assert.ok(rect);
      await page.mouse.move(rect.x + rect.width * 0.4, rect.y + rect.height / 2);
      await page.mouse.down();
      // Prova que o redesenho com o botão preso NÃO remonta o slider: não há evento a esperar.
      await page.waitForTimeout(1500);
      assert.ok(
        await slider.evaluate((el) => el === window.__sliderOriginal),
        'o slider deve continuar montado após a alteração',
      );
      await page.mouse.move(rect.x + rect.width * 0.85, rect.y + rect.height / 2, { steps: 8 });
      await page.mouse.up();
      assert.ok(Number(await slider.inputValue()) >= 80, 'o arraste deve continuar após a atualização do gráfico');
      const antesTeclado = Number(await slider.inputValue());
      await slider.press('ArrowLeft');
      assert.equal(Number(await slider.inputValue()), antesTeclado - 5, 'teclado continua funcionando');
      const toggle = dialog.getByRole('switch', { name: 'Prismas de Riemann' });
      await toggle.click();
      await aguardarCondicao(page, async () => {
        const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
        return sessaoEstudio.rascunho?.data?.grafico?.opcoes?.volumeRiemann === true;
      });
      await page.waitForFunction(
        () =>
          Array.from(document.querySelectorAll('dialog[open] .js-plotly-plot')).some((p) =>
            p.data?.some((t) => t.type === 'mesh3d' && t.flatshading),
          ),
        null,
        { timeout: 30000 },
      );
      const aplicarEFechar = async () => {
        await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
        await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
      };
      await aplicarEFechar();
      await page.waitForFunction(
        () => {
          const plot = document.querySelector('#main-preview [data-block="vol"] .js-plotly-plot');
          return (
            plot?.layout?.scene?.camera &&
            Math.abs(plot.layout.scene.camera.eye.x - 0.7) < 0.001 &&
            Math.abs(plot.layout.scene.camera.eye.z - 2.1) < 0.001
          );
        },
        null,
        { timeout: 10000 },
      );
      await page.locator(`${bloco} .js-plotly-plot`).evaluate(async (plot) => {
        await window.Plotly.relayout(plot, { 'scene.camera.eye': { x: 2.2, y: 0.8, z: 1.1 } });
      });
      await abrirEstudio();
      await page.waitForFunction(
        () =>
          Array.from(document.querySelectorAll('dialog[open] .js-plotly-plot')).some(
            (p) => Math.abs((p.layout?.scene?.camera?.eye?.x ?? 0) - 2.2) < 0.001,
          ),
        null,
        { timeout: 30000 },
      );
      await girar(1.2, 0.6, 1.8);
      await aplicarEFechar();
      await page.waitForFunction(
        () =>
          Math.abs(
            (document.querySelector('#main-preview [data-block="vol"] .js-plotly-plot')?.layout?.scene?.camera?.eye
              ?.x ?? 0) - 1.2,
          ) < 0.001,
        null,
        { timeout: 30000 },
      );
      await abrirEstudio();
      await dialog.locator('#eq-camera-view').waitFor();
      await dialog.locator('#eq-camera-view').selectOption('top');
      await page.waitForFunction(
        () =>
          Array.from(document.querySelectorAll('dialog[open] .js-plotly-plot')).some(
            (p) => p.layout?.scene?.camera?.eye?.z === 2.5 && p.layout.scene.camera.eye.x === 0,
          ),
        null,
        { timeout: 30000 },
      );
      await aplicarEFechar();
      await page.waitForFunction(
        () => {
          const camera = document.querySelector('#main-preview [data-block="vol"] .js-plotly-plot')?.layout?.scene
            ?.camera;
          return camera?.eye?.z === 2.5 && camera.eye.x === 0;
        },
        null,
        { timeout: 30000 },
      );
      assert.deepEqual(erros, []);
    } finally {
      await reabrirEstrutura();
    }
  },
);
