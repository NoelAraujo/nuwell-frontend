// Casos de dinamico-edicao-inline-browser e dinamico-experiencia-browser, sobre o deck do grupo.
import { mkdir, readFile } from 'node:fs/promises';
import { assert } from './grupo.mjs';
import { EVIDENCIAS, preparar } from './fundos-comum.mjs';
import { ESTILOS_CIENTIFICOS } from '../../src/lib/blocos/dinamico/cientifico/estilos.ts';

export async function edicaoInline(grupo, cenarios) {
  const { page } = await preparar(grupo, cenarios, 'edicao', { viewport: { width: 1440, height: 1000 } });
  const bloco = page.locator('.main-preview [data-block=dedit]').first();
  await bloco.waitFor();
  const estilo = await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
  await bloco.dblclick({ position: { x: 200, y: 200 } });

  const titulo = page.locator('.main-preview [data-inline-field=titulo]');
  const subtitulo = page.locator('.main-preview [data-inline-field=subtitulo]');
  await titulo.waitFor({ timeout: 5000 });
  await subtitulo.waitFor({ timeout: 5000 });
  await titulo.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Título novo');
  await subtitulo.click();
  await page.keyboard.type('Com subtítulo');
  await page.locator('#slide-edit-trigger').click();

  await page.locator('.main-preview h1').filter({ hasText: 'Título novo' }).waitFor();
  const fim = Date.now() + 10000;
  let salvo = '';
  while (Date.now() < fim) {
    salvo = await readFile(grupo.arquivo, 'utf8');
    if (salvo.includes('Título novo') && salvo.includes('Com subtítulo')) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  assert.ok(
    salvo.includes('Título novo') && salvo.includes('Com subtítulo'),
    `o deck deveria guardar os dois textos:\n${salvo}`,
  );
  await estilo.evaluate((el) => el.remove());
}

export async function experiencia(grupo, cenarios) {
  const { page, indice } = await preparar(grupo, cenarios, 'experiencia', {
    viewport: { width: 1440, height: 1000 },
    tempoLimite: 10_000,
  });
  const editor = page.locator('.main-preview .fundo-dinamico').first();
  await editor.locator('h1 .latex-math [aria-hidden=true]').waitFor();
  await editor.locator('p .latex-math [aria-hidden=true]').waitFor();
  assert.equal(await editor.locator('[data-movendo]').count(), 0);
  await page.evaluate(async (slide) => {
    const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
    estadoEstudio.abrir(slide, 'dexp');
  }, indice + 1);
  const dialog = page.locator('dialog.block-studio-reference[open]');
  await dialog.waitFor();
  const abrir = async (tool) => {
    const back = dialog.locator('[data-options-back]');
    if (await back.count()) await back.click();
    const item = dialog.locator(`[data-module-tool="${tool}"], [data-options-open="${tool}"]`);
    if (!(await item.isVisible())) await dialog.locator('.studio-picker-trigger').click();
    await item.click();
  };
  await abrir('dynamicStyle');
  assert.equal(await dialog.getByRole('tab').count(), 0, 'sem navegação interna duplicada');
  assert.equal(await dialog.locator('.shared-color-control').count(), 5, 'mesmo seletor de cores dos demais blocos');
  assert.equal(
    await dialog.locator('#dinamico-style option').count(),
    3 + ESTILOS_CIENTIFICOS.length,
    'gradientes e todos os estilos temáticos',
  );
  await dialog.locator('#dinamico-style').selectOption('partitura');
  await dialog.locator('canvas[data-cena="partitura"][data-pronto]').waitFor();
  await abrir('dynamicMotion');
  assert.equal(
    await dialog.locator('#dinamico-softness, #dinamico-grain').count(),
    0,
    'temas nítidos não oferecem controles de borrão',
  );
  await abrir('dynamicStyle');
  await dialog.locator('summary', { hasText: 'Paleta' }).click();
  await dialog.getByRole('button', { name: 'Papel', exact: true }).click();
  await dialog.locator('#dinamico-style').selectOption('aurora');
  await abrir('dynamicText');
  await dialog.locator('#dinamico-title').fill('Título $x^2+y^2$');
  await dialog.locator('#dinamico-subtitle').fill('Integral $\\int_0^1 x\\,dx$');
  await dialog.locator('.latex-math[data-latex="x^2+y^2"] [aria-hidden=true]').waitFor();
  await dialog.locator('summary', { hasText: 'Cor e contraste' }).click();
  const toggle = dialog.getByRole('switch', { name: 'Automática pelo pior contraste' });
  assert.deepEqual(
    await toggle.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const knob = el.querySelector('span').getBoundingClientRect();
      return [r.width, r.height, knob.width];
    }),
    [32, 20, 14],
  );
  await toggle.click();
  assert.equal(await dialog.locator('.shared-color-control').count(), 1);
  await dialog.getByRole('switch', { name: 'Automática pelo pior contraste' }).click();
  await abrir('dynamicMotion');
  const live = dialog.locator('.fundo-dinamico[data-movendo]').first();
  await live.waitFor();
  const movimento = await live
    .locator('.dinamico-mancha')
    .first()
    .evaluate((el) => {
      const animation = el.getAnimations()[0];
      animation.pause();
      const duration = Number(animation.effect.getTiming().duration);
      animation.currentTime = 0;
      const before = getComputedStyle(el).translate;
      animation.currentTime = duration;
      const after = getComputedStyle(el).translate;
      animation.play();
      return { duration, before, after };
    });
  assert.ok(movimento.duration < 8000, 'velocidade máxima com ciclo perceptível');
  assert.ok(Math.abs(parseFloat(movimento.after) - parseFloat(movimento.before)) >= 40, 'percurso amplo');
  assert.equal(await live.getByRole('button', { name: /Pausar|Retomar/ }).count(), 0, 'sem botão de pausa na prévia');
  // Animação é configuração do bloco: desligada, o fundo para; ligada de novo, volta a se mover.
  const interruptorAnimacao = dialog.getByRole('switch', { name: 'Animação' });
  await interruptorAnimacao.click();
  await page.waitForFunction(() => !document.querySelector('dialog.block-studio-reference[open] [data-movendo]'));
  await interruptorAnimacao.click();
  await dialog.locator('.fundo-dinamico[data-movendo]').first().waitFor();
  await abrir('dynamicText');
  await mkdir(EVIDENCIAS, { recursive: true });
  await dialog.screenshot({ path: EVIDENCIAS + '/estudio-dinamico-texto-latex.png' });
  await page.setViewportSize({ width: 1000, height: 800 });
  assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), 'janela sem overflow horizontal');
  await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
  // Aplicar não fecha mais o estúdio (ajustes em série): fechar por Cancelar, que não desfaz o aplicado.
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await editor.locator('h1 .latex-math[data-latex="x^2+y^2"]').waitFor();
  const saved = await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    return editor.paraNDJSON();
  });
  assert.ok(saved.includes('Título $x^2+y^2$'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(async (slide) => {
    const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
    estadoEstudio.abrir(slide, 'dexp');
  }, indice + 1);
  await dialog.waitFor();
  assert.equal(await dialog.locator('[data-movendo]').count(), 0);
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  assert.deepEqual(grupo.erros, []);
}
