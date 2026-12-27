// Segundo caso de vazado-estudio-browser (inserir do zero), sobre o deck do grupo.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { assert } from './grupo.mjs';
import { EVIDENCIAS, preparar } from './fundos-comum.mjs';

export async function criarDoZero(grupo, cenarios) {
  const { page, url } = await preparar(grupo, cenarios, 'estudio');
  const indice = Object.keys(cenarios).indexOf('vazio');
  await page.evaluate(async (i) => {
    (await import('/src/lib/state/editor.svelte.ts')).editor.active = i;
  }, indice);
  await page.locator('#main-preview [data-block]').waitFor({ state: 'detached' });
  const abrirFerramenta = async (id) => {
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

  await page.locator('#slide-inserir-trigger').click();
  // O catálogo arma o tipo; o bloco nasce no clique sobre o slide.
  const catalogo = page.getByRole('dialog', { name: 'Catálogo de blocos' });
  await catalogo.getByRole('tab', { name: 'Mídia', exact: true }).click();
  await catalogo.getByRole('button', { name: /^Texto vazado/ }).click();
  await page.locator('#main-preview .deck-content').click();
  await page.locator('#main-preview .vazado').waitFor();
  const id = await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const bloco = editor.slide.blocks.find((item) => item.type === 'vazado');
    if (!bloco) throw new Error('A inserção não criou o bloco vazado');
    return bloco.id;
  });
  const bloco = page.locator(`#main-preview [data-block="${id}"]`);
  const salvo = () =>
    page.evaluate(async (blockId) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return JSON.parse(JSON.stringify(editor.slide.blocks.find((item) => item.id === blockId)?.data));
    }, id);

  await bloco.dispatchEvent('click');
  await page.locator('.block-quick-pill').getByRole('button', { name: 'Configurar bloco', exact: true }).click();
  await page.locator('dialog[open]').waitFor();
  await abrirFerramenta('vazadoText');
  await page.locator('#vazado-texto').fill('Texto criado do zero');

  const imagem = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 180;
    const contexto = canvas.getContext('2d');
    if (!contexto) throw new Error('Canvas indisponível para gerar a imagem de teste');
    contexto.fillStyle = '#43859a';
    contexto.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').slice('data:image/png;base64,'.length);
  });
  await abrirFerramenta('vazadoBackground');
  await page.locator('#vazado-tipo-fundo').selectOption('imagem');
  await page.locator('dialog[open] input[type="file"]').setInputFiles({
    name: 'imagem-criada.png',
    mimeType: 'image/png',
    buffer: Buffer.from(imagem, 'base64'),
  });
  await page.waitForFunction(() => {
    const img = document.querySelector('dialog[open] .deck-slide .vazado-imagem');
    return img?.complete && img.naturalWidth === 320;
  });
  await page.locator('#vazado-alt').fill('Imagem escolhida no estúdio');
  await abrirFerramenta('vazadoEffects');
  const blur = page.locator('#vazado-blur');
  await blur.focus();
  await blur.press('ArrowRight');

  await page.getByRole('button', { name: 'Aplicar e fechar', exact: true }).click();
  await page.locator('dialog[open]').waitFor({ state: 'hidden' });
  assert.equal(
    await page.evaluate(async () => (await import('/src/lib/projetos/autossave.svelte.ts')).autossave.flush()),
    true,
  );
  const aplicado = await salvo();
  assert.equal(aplicado.texto, 'Texto criado do zero');
  assert.equal(aplicado.fundo.alt, 'Imagem escolhida no estúdio');
  assert.match(aplicado.fundo.imagem, /^imagens\/vazado-.*\.png$/);
  assert.ok(aplicado.efeitos.desfoque > 0);

  const evidence = EVIDENCIAS + '/vazado';
  await mkdir(evidence, { recursive: true });
  await page.locator('#main-preview .deck-slide').screenshot({ path: join(evidence, 'fase08-criacao-editor.png') });
  await page.goto(url, { waitUntil: 'networkidle' }); // recarrega o projeto da vez
  await page.evaluate(async (i) => {
    (await import('/src/lib/state/editor.svelte.ts')).editor.active = i;
  }, indice);
  await bloco.waitFor();
  assert.deepEqual(await salvo(), aplicado, 'o bloco inserido do zero reabre com seus dados persistidos');
  await page.waitForFunction((blockId) => {
    const img = document.querySelector(`#main-preview [data-block="${blockId}"] .vazado-imagem`);
    return img?.complete && img.naturalWidth === 320;
  }, id);

  await page.locator('#present-trigger').click();
  const apresentacao = page.locator('#presentation-dialog .present-flow-live .deck-slide').first();
  await apresentacao.locator(`[data-block="${id}"] .vazado-imagem`).waitFor();
  await page.waitForFunction((blockId) => {
    const img = document.querySelector(
      `#presentation-dialog .present-flow-live [data-block="${blockId}"] .vazado-imagem`,
    );
    return img?.complete && img.naturalWidth === 320;
  }, id);
  await apresentacao.screenshot({ path: join(evidence, 'fase08-criacao-apresentacao.png') });
  assert.equal(
    await apresentacao.locator(`[data-block="${id}"] .vazado-cena`).getAttribute('aria-label'),
    'Texto criado do zero. Imagem escolhida no estúdio',
  );
  assert.deepEqual(grupo.erros, []);
}
