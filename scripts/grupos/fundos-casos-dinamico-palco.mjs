// Casos de scripts/dinamico-browser.test.mjs, sobre o deck do grupo.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { assert } from './grupo.mjs';
import { EVIDENCIAS, preparar } from './fundos-comum.mjs';

// A prova de pose determinística compara duas capturas separadas no tempo: a pausa
// não espera um efeito do app, apenas deixa quadros passarem entre as capturas.
const INTERVALO_ENTRE_CAPTURAS_MS = 120;

export async function poseSangriaEApresentacao(grupo, cenarios) {
  const { page, url } = await preparar(grupo, cenarios, 'malha', { viewport: { width: 1440, height: 1000 } });
  const estrutura = page.locator('#slide-estrutura-trigger');
  const estruturaAntes = await estrutura.getAttribute('aria-pressed');
  await page.locator('.mesa-thumb-button').nth(2).waitFor({ state: 'attached' });
  if ((await page.locator('#slide-estrutura-trigger').getAttribute('aria-pressed')) === 'true')
    await page.locator('#slide-estrutura-trigger').click();
  const dir = EVIDENCIAS + '/dinamico';
  await mkdir(dir, { recursive: true });
  const stage = page.locator('.main-preview .deck-slide').first();
  const original = await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    return editor.paraNDJSON();
  });
  const esperarPose = async () => {
    await page.waitForFunction(() => !document.querySelector('.main-preview [data-skeleton]'));
    await stage.evaluate(async (el) => {
      await document.fonts.ready;
      await Promise.all(
        el
          .getAnimations({ subtree: true })
          .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => {})),
      );
    });
    await stage.screenshot();
  };
  await esperarPose();
  await page.waitForFunction(() => document.querySelectorAll('.main-preview [data-movendo]').length === 1);
  assert.equal(await page.locator('[data-movendo]').count(), 1, 'só o palco anima; miniaturas paradas');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => document.querySelectorAll('[data-movendo]').length === 0);
  const primeira = await stage.screenshot({ path: join(dir, 'dinamico-malha.png') });
  await page.waitForTimeout(INTERVALO_ENTRE_CAPTURAS_MS);
  assert.ok(primeira.equals(await stage.screenshot()), 'pose determinística entre quadros');
  await page.goto(url, { waitUntil: 'networkidle' }); // recarrega o projeto da vez
  await stage.locator('.fundo-dinamico').waitFor();
  await esperarPose();
  assert.ok(primeira.equals(await stage.screenshot()), 'pose determinística após recarregar');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    editor.slide.blocks[0].data.tela = { modo: 'grade' };
  });
  await page.waitForFunction(() => !document.querySelector('.main-preview .deck-slide[data-sangria]'));
  assert.ok(
    await stage.evaluate(
      (el) => el.querySelector('[data-block]').getBoundingClientRect().width < el.getBoundingClientRect().width,
    ),
    'opção de grade mantém margens',
  );
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    delete editor.slide.blocks[0].data.tela;
  });
  await page.waitForFunction(() => document.querySelector('.main-preview .deck-slide[data-sangria]'));
  const dimensoes = await stage.evaluate((el) => {
    const a = el.getBoundingClientRect(),
      b = el.querySelector('[data-block]').getBoundingClientRect();
    return [a.left - b.left, a.top - b.top, a.width - b.width, a.height - b.height];
  });
  assert.ok(dimensoes.every((v) => Math.abs(v) < 1));
  const font = () => stage.locator('h1').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const antes = await font();
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
    contentScale.set(1.2);
    editor.slide.contentScale = 1.3;
  });
  await page.waitForFunction((antes) => {
    const el = document.querySelector('.main-preview .deck-slide h1');
    return el !== null && Math.abs(parseFloat(getComputedStyle(el).fontSize) / antes - 1.56) < 0.02;
  }, antes);
  assert.ok(Math.abs((await font()) / antes - 1.56) < 0.02);
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
    contentScale.reset();
    delete editor.slide.contentScale;
  });
  for (let i = 1; i < 3; i++) {
    // malha, aurora e cônico são os três primeiros slides
    await page.locator('.mesa-thumb-button').nth(i).dispatchEvent('click');
    await page.locator(`.main-preview .fundo-dinamico[data-estilo="${['malha', 'aurora', 'conico'][i]}"]`).waitFor();
    await stage.screenshot({ path: join(dir, `dinamico-${['malha', 'aurora', 'conico'][i]}.png`) });
  }
  await page.locator('.mesa-thumb-button').first().dispatchEvent('click');
  await page.locator('#present-trigger').click();
  const dialog = page.locator('#presentation-dialog');
  await dialog.waitFor({ state: 'visible' });
  const live = dialog.locator('.present-flow-live .fundo-dinamico').first();
  await page.waitForFunction(() => document.querySelector('#presentation-dialog .present-flow-live [data-movendo]'));
  await page
    .waitForFunction(() => document.querySelectorAll('[data-movendo]').length === 1, null, { timeout: 5000 })
    .catch(() => {});
  assert.equal(await page.locator('[data-movendo]').count(), 1, 'só uma instância anima');
  await dialog.screenshot({ path: join(dir, 'dinamico-apresentacao.png') });
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => !document.querySelector('#presentation-dialog [data-movendo]'));
  await page.evaluate(() => {
    delete document.visibilityState;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => document.querySelector('#presentation-dialog [data-movendo]'));
  await live.evaluate((el) => (el.style.transform = 'translateX(-200vw)'));
  await page.waitForFunction(() => !document.querySelector('#presentation-dialog [data-movendo]'));
  await live.evaluate((el) => el.style.removeProperty('transform'));
  await page.waitForFunction(() => document.querySelector('#presentation-dialog [data-movendo]'));
  await page.emulateMedia({ media: 'print' });
  assert.equal(
    await live
      .locator('.dinamico-mancha')
      .first()
      .evaluate((el) => getComputedStyle(el).animationName),
    'none',
  );
  await page.emulateMedia({ media: 'screen' });
  assert.equal(
    await live.getByRole('button', { name: /Pausar|Retomar/ }).count(),
    0,
    'o player não tem botão de pausa',
  );
  await page.mouse.click(5, 5);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(
    () =>
      document.querySelector('#presentation-dialog .present-flow-live .fundo-dinamico')?.dataset.estilo === 'aurora' &&
      document.querySelectorAll('[data-movendo]').length === 1,
  );
  assert.equal(await page.locator('[data-movendo]').count(), 1);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => !document.fullscreenElement);
  await page.waitForFunction(() => document.querySelectorAll('#presentation-dialog [data-movendo]').length === 0);
  assert.equal(
    await page.locator('#presentation-dialog [data-movendo]').count(),
    0,
    'fechar player interrompe movimento do player',
  );
  await page.waitForFunction(() => document.querySelectorAll('.main-preview [data-movendo]').length === 1);
  assert.equal(
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.paraNDJSON();
    }),
    original,
    'animação não altera deck',
  );
  // Pose de impressão e movimento reduzido não dependem do player.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('#present-trigger').click();
  await dialog.waitFor({ state: 'visible' });
  await page.waitForFunction(() => document.querySelector('#presentation-dialog .present-flow-live .fundo-dinamico'));
  assert.equal(await page.locator('[data-movendo]').count(), 0);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => !document.fullscreenElement);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // A medição usa viewport exato, sem a janela fullscreen nativa trocar sua resolução.
  await page.evaluate(() => {
    document.documentElement.requestFullscreen = async () => {};
  });
  for (const estilo of ['malha', 'aurora', 'conico'])
    for (const [width, height] of [
      [1920, 1080],
      [3840, 2160],
    ]) {
      await page.evaluate(async (estilo) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.slide.blocks[0].data.estilo = estilo;
      }, estilo);
      await page.setViewportSize({ width, height });
      await page.locator('#present-trigger').click();
      await dialog.waitFor({ state: 'visible' });
      await page.waitForFunction(
        (estilo) =>
          document.querySelector('#presentation-dialog .present-flow-live .fundo-dinamico')?.dataset.estilo ===
            estilo && document.querySelectorAll('[data-movendo]').length === 1,
        estilo,
      );
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      await page.waitForFunction(() => !document.fullscreenElement);
      await page.waitForFunction(() => !document.querySelector('#presentation-dialog [data-movendo]'));
    }
  assert.deepEqual(grupo.erros, []);
  if ((await estrutura.getAttribute('aria-pressed')) !== estruturaAntes) await estrutura.click();
}
