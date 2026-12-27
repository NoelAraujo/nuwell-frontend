// Caso de vazado-ajustes-browser, sobre o deck do grupo.
import { mkdir } from 'node:fs/promises';
import { assert, aguardarCondicao } from './grupo.mjs';
import { EVIDENCIAS, preparar } from './fundos-comum.mjs';

export async function ajustes(grupo, cenarios) {
  const { page, indice } = await preparar(grupo, cenarios, 'ajustes', {
    imagens: {
      'cena.svg':
        '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="#eee"/><circle cx="200" cy="150" r="80" fill="#168"/><path d="M400 0L800 450H400Z" fill="#f80"/></svg>',
    },
    tempoLimite: 10_000,
  });
  await page.evaluate(async (slide) => {
    const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
    estadoEstudio.abrir(slide, 'vaj');
  }, indice + 1);
  const preview = page.locator('dialog[open] .vazado');
  await preview.waitFor();
  const ferramenta = async (id) => {
    const voltar = page.locator('dialog[open] [data-options-back]');
    if (await voltar.count()) await voltar.click();
    const rapida = page.locator(`dialog[open] [data-module-tool="${id}"]`);
    // As ferramentas ficam no seletor suspenso: abre antes de escolher.
    if ((await rapida.count()) && (await rapida.isHidden()))
      await page.locator('dialog[open] .studio-picker-trigger').click();
    if (await rapida.count()) await rapida.click();
    else await page.locator(`dialog[open] [data-options-open="${id}"]`).click();
    await page.locator(`dialog[open] [data-tool="${id}"].is-expanded`).waitFor();
    // As seções recolhíveis da ferramenta: abre todas, como faria quem procura o controle.
    const fechadas = page.locator('dialog[open] .settings-disclosure:not([open]) > summary');
    while (await fechadas.count()) await fechadas.first().click();
  };
  const carregou = () =>
    page.waitForFunction(() => {
      const el = document.querySelector('dialog[open] .vazado');
      return (
        el?.querySelector('img')?.naturalWidth > 0 &&
        el.querySelector('.vazado-cena').getAttribute('aria-busy') === 'false' &&
        !el.textContent.includes('Carregando imagem')
      );
    });
  await carregou();
  await ferramenta('vazadoText');
  await page.waitForFunction(() => document.querySelector('dialog[open] .vazado-mascara text')?.getBBox().width > 0);
  await preview.evaluate(async () => {
    await document.fonts.ready;
  });
  await mkdir(EVIDENCIAS + '/vazado', { recursive: true });
  const normal = await preview.screenshot({ path: EVIDENCIAS + '/vazado/ajuste-italico-antes.png' });
  await page.getByRole('switch', { name: 'Itálico', exact: true }).click();
  assert.equal(await preview.locator('mask text').evaluate((el) => getComputedStyle(el).fontStyle), 'italic');
  await carregou();
  const italic = await preview.screenshot({ path: EVIDENCIAS + '/vazado/ajuste-italico-depois.png' });
  assert.ok(!normal.equals(italic), 'itálico altera pixels da prévia');
  await page.locator('#vazado-texto').fill('$E=mc^2$');
  await preview.locator('mask svg path').first().waitFor({ state: 'attached' });
  const formula = preview.locator('mask > svg');
  assert.notEqual(await formula.evaluate((el) => getComputedStyle(el).transform), 'none');
  await page.getByRole('switch', { name: 'Itálico', exact: true }).click();
  assert.equal(await formula.evaluate((el) => getComputedStyle(el).transform), 'none');
  await carregou();
  await ferramenta('vazadoMotion');
  await page.getByRole('switch', { name: 'Zoom lento (Ken Burns)', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('dialog[open] .vazado.usa-proxy-movimento .ken-burns'));
  const movimento = preview.locator('canvas.ken-burns');
  const antes = await movimento.evaluate((el) => getComputedStyle(el).transform);
  // Espera o efeito do Ken Burns: o transform precisa mudar, sem pausa fixa.
  await aguardarCondicao(
    page,
    (transformInicial) => {
      const el = document.querySelector('dialog[open] .ken-burns');
      return el && getComputedStyle(el).transform !== transformInicial;
    },
    antes,
    { mensagem: 'o Ken Burns não se moveu' },
  );
  const depois = await movimento.evaluate((el) => getComputedStyle(el).transform);
  assert.notEqual(antes, depois);
  assert.equal(await movimento.evaluate((el) => getComputedStyle(el).animationDuration), '12s');
  await carregou();
  await page.getByRole('switch', { name: 'Parallax', exact: true }).click();
  const quadro = await preview.boundingBox();
  await page.mouse.move(quadro.x + quadro.width * 0.9, quadro.y + quadro.height * 0.9);
  await page.waitForFunction(
    () =>
      Math.abs(
        parseFloat(
          document.querySelector('dialog[open] .vazado-parallax-fundo').style.getPropertyValue('--vazado-parallax-x'),
        ),
      ) > 3,
  );
  assert.equal(await page.locator('#main-preview .ken-burns').count(), 0, 'palco continua parado');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => !document.querySelector('dialog[open] .ken-burns'));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await ferramenta('vazadoText');
  assert.equal(await preview.locator('.ken-burns').count(), 0, 'sair da ferramenta pausa a prévia');
  assert.deepEqual(grupo.erros, []);
}
