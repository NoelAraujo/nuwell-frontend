// Casos de burnContextLost e burnMaskCache: só precisam do editor no ar.
import { assert } from './grupo.mjs';
import { preparar } from './fundos-comum.mjs';

export async function contextoPerdido(grupo, cenarios) {
  const { page } = await preparar(grupo, cenarios, 'malha');
  const r = await page.evaluate(async () => {
    const { acquireStage } = await import('/src/lib/slides/engine/burn/stage.ts');
    const layer = document.createElement('div');
    document.body.append(layer);
    const first = acquireStage(layer);
    if (!first) return { noWebgl: true };
    const lose = first.gl.getExtension('WEBGL_lose_context');
    lose.loseContext();
    await new Promise((r) => setTimeout(r, 200));
    const second = acquireStage(layer);
    layer.remove();
    return { noWebgl: false, lostAfterLoss: second ? second.gl.isContextLost() : null };
  });
  // O original roda com SwiftShader e só avisa sem WebGL; aqui a falta de WebGL reprova.
  assert.equal(r.noWebgl, false, 'sem WebGL neste Chrome');
  assert.equal(r.lostAfterLoss, false, 'acquireStage continua devolvendo o contexto perdido');
}

export async function cacheDeMascaras(grupo, cenarios) {
  const { page } = await preparar(grupo, cenarios, 'malha');
  const r = await page.evaluate(async () => {
    const { variantsFor } = await import('/src/lib/slides/engine/burn/mask.ts');
    const first = variantsFor(300, 200)[0];
    if (!first) return { noCanvas: true };
    for (let i = 1; i <= 20; i++) variantsFor(300 + i, 200);
    return { noCanvas: false, retained: variantsFor(300, 200)[0] === first };
  });
  assert.equal(r.noCanvas, false);
  assert.equal(r.retained, false, 'o tamanho mais antigo continua em cache depois de 20 outros tamanhos');
}
