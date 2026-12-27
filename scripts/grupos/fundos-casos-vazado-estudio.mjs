// Primeiro caso de vazado-estudio-browser, sobre o deck do grupo.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { assert, aguardarCondicao } from './grupo.mjs';
import { EVIDENCIAS, preparar } from './fundos-comum.mjs';

export async function estudioCompleto(grupo, cenarios) {
  const { page, projeto, indice, url } = await preparar(grupo, cenarios, 'estudio', {
    imagens: {
      'foco.svg':
        '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#000000"/></svg>',
    },
  });
  const evidence = EVIDENCIAS + '/vazado';
  await mkdir(evidence, { recursive: true });
  await page.locator('#main-preview [data-block="vest"]').waitFor();
  const abrir = async () => {
    await page.evaluate(async (slide) => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(slide, 'vest');
    }, indice + 1);
    await page.locator('dialog[open]').waitFor();
  };
  const abrirFerramenta = async (id, teclado = false) => {
    const voltar = page.locator('dialog[open] [data-options-back]');
    if (await voltar.count()) await voltar.click();
    const rapida = page.locator(`dialog[open] [data-module-tool="${id}"]`);
    // As ferramentas ficam no seletor suspenso: abre antes de escolher.
    if ((await rapida.count()) && (await rapida.isHidden()))
      await page.locator('dialog[open] .studio-picker-trigger').click();
    if (await rapida.count()) {
      if (teclado) {
        await rapida.focus();
        await rapida.press('Enter');
      } else {
        await rapida.click();
      }
    } else {
      await page.locator(`dialog[open] [data-options-open="${id}"]`).click();
    }
    await page.locator(`dialog[open] [data-tool="${id}"].is-expanded`).waitFor();
    // As seções recolhíveis da ferramenta: abre todas, como faria quem procura o controle.
    const fechadas = page.locator('dialog[open] .settings-disclosure:not([open]) > summary');
    while (await fechadas.count()) await fechadas.first().click();
  };
  const rascunho = () =>
    page.evaluate(async () => {
      const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
      return JSON.parse(JSON.stringify(sessaoEstudio.rascunho.data));
    });
  const salvo = () =>
    page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return JSON.parse(JSON.stringify(editor.slide.blocks.find((bloco) => bloco.id === 'vest').data));
    });

  await abrir();
  assert.equal(
    await page.locator('dialog[open] .vazado-tabs').count(),
    0,
    'Vazado usa a navegação comum por ferramentas',
  );
  await abrirFerramenta('vazadoEffects');
  await page.waitForFunction(() =>
    document.querySelector('dialog[open] .vazado-contraste')?.textContent?.includes(':1'),
  );
  const medidor = page.locator('dialog[open] .vazado-contraste');
  assert.match(await medidor.innerText(), /1\.00:1.*baixo/i);
  assert.equal(await medidor.getAttribute('data-estimativa'), 'false', 'usa a máscara real do texto');
  const geometria = await page.locator('dialog[open] .deck-slide').evaluate((slide) => {
    const s = slide.getBoundingClientRect();
    const b = slide.querySelector('[data-block="vest"]').getBoundingClientRect();
    return {
      proporcao: s.width / s.height,
      bordas: [
        Math.abs(s.left - b.left),
        Math.abs(s.top - b.top),
        Math.abs(s.right - b.right),
        Math.abs(s.bottom - b.bottom),
      ],
    };
  });
  assert.ok(Math.abs(geometria.proporcao - 16 / 9) < 0.02, 'prévia mantém proporção 16:9');
  assert.ok(
    geometria.bordas.every((borda) => borda < 1),
    'bloco único cobre as quatro bordas da prévia',
  );
  await page.screenshot({ path: join(evidence, 'fase07-estudio.png') });
  await abrirFerramenta('vazadoText');
  await page.setViewportSize({ width: 390, height: 844 });
  const dimensoesEstudio = await page.locator('dialog[open]').evaluate((dialog) => {
    const rect = dialog.getBoundingClientRect();
    return {
      esquerda: rect.left,
      direita: rect.right,
      largura: window.innerWidth,
      conteudo: dialog.scrollWidth,
      caixa: dialog.clientWidth,
    };
  });
  assert.ok(
    dimensoesEstudio.esquerda >= 0 && dimensoesEstudio.direita <= dimensoesEstudio.largura,
    'estúdio cabe na viewport estreita',
  );
  assert.ok(
    dimensoesEstudio.conteudo <= dimensoesEstudio.caixa,
    'estúdio não cria rolagem horizontal na viewport estreita',
  );
  await page.screenshot({ path: join(evidence, 'fase08-estudio-movel.png') });
  await page.setViewportSize({ width: 1440, height: 960 });

  const original = await salvo();
  await abrirFerramenta('vazadoText');
  await page.locator('#vazado-texto').fill('Texto com $x$');
  await page.waitForFunction(() =>
    document.querySelector('dialog[open] .vazado-status')?.textContent?.includes('Texto misturado com fórmula'),
  );
  assert.match(await page.locator('dialog[open] .vazado-status').innerText(), /Texto misturado com fórmula/);
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.locator('dialog[open]').waitFor({ state: 'hidden' });
  assert.deepEqual(await salvo(), original, 'Cancelar descarta o rascunho');

  await abrir();
  await abrirFerramenta('vazadoText', true);
  await page.locator('#vazado-texto').fill('Texto aplicado');
  await abrirFerramenta('vazadoScreen');
  await page.locator('#vazado-screen').selectOption('grade');
  await page.getByRole('button', { name: 'Redefinir esta seção', exact: true }).click();
  assert.equal((await rascunho()).tela.modo, 'automatica');
  assert.equal((await rascunho()).texto, 'Texto aplicado', 'redefinir uma seção preserva as demais');
  await abrirFerramenta('vazadoText');
  await page.locator('#vazado-texto').fill('linha um\nlinha dois\nlinha três\nlinha quatro');
  await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
  assert.equal(await page.locator('dialog[open]').isVisible(), true, 'dados inválidos impedem Aplicar');
  assert.equal((await salvo()).texto, original.texto, 'dados inválidos não alteram o deck');
  await page.locator('#vazado-texto').fill('Texto aplicado');

  await abrirFerramenta('vazadoBackground');
  const numeroFocoX = page.locator('#vazado-focus-x-number');
  await numeroFocoX.fill('0.4');
  await numeroFocoX.press('Tab');
  assert.equal((await rascunho()).fundo.foco.x, 0.4, 'campo numérico atualiza o rascunho');
  const sliderFocoY = page.locator('#vazado-focus-y');
  await sliderFocoY.focus();
  await sliderFocoY.press('ArrowRight');
  assert.ok((await rascunho()).fundo.foco.y > 0.5, 'slider atualiza o rascunho pelo teclado');
  const foco = page.locator('dialog[open] .vazado-foco');
  assert.match(
    await foco.getAttribute('aria-label'),
    /Texto aplicado/,
    'leitor de tela recebe o texto real junto ao controle de foco',
  );
  const caixa = await foco.boundingBox();
  assert.ok(caixa && caixa.width > 0 && caixa.height > 0, 'prévia oferece seleção de foco');
  await foco.click({ position: { x: caixa.width * 0.25, y: caixa.height * 0.75 } });
  let focoRascunho = (await rascunho()).fundo.foco;
  assert.ok(
    Math.abs(focoRascunho.x - 0.25) < 0.03 && Math.abs(focoRascunho.y - 0.75) < 0.03,
    'clique define o foco da imagem',
  );
  await foco.focus();
  await foco.press('ArrowRight');
  assert.ok((await rascunho()).fundo.foco.x > focoRascunho.x, 'seta ajusta o foco por teclado');

  const imagemClara = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const contexto = canvas.getContext('2d');
    if (!contexto) throw new Error('Canvas indisponível para gerar a imagem de teste');
    contexto.fillStyle = '#ffffff';
    contexto.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').slice('data:image/png;base64,'.length);
  });
  await page.locator('dialog[open] input[type="file"]').setInputFiles({
    name: 'imagem-clara.png',
    mimeType: 'image/png',
    buffer: Buffer.from(imagemClara, 'base64'),
  });
  await page.waitForFunction(() => {
    const dialog = document.querySelector('dialog[open]');
    const erro = dialog?.querySelector('[role="alert"]');
    const referencia = [...(dialog?.querySelectorAll('p.studio-control-note') ?? [])].some((nota) =>
      /^vazado-[\da-f-]+\.png$/.test(nota.textContent?.trim() ?? ''),
    );
    return Boolean(erro || referencia);
  });
  assert.equal(
    await page.locator('dialog[open] [role="alert"]').count(),
    0,
    'upload pela interface não apresenta erro',
  );
  await page.waitForFunction(() => {
    const img = document.querySelector('dialog[open] .deck-slide .vazado-imagem');
    return img?.complete && img.naturalWidth === 640;
  });
  const rascunhoComImagem = await rascunho();
  assert.notEqual(rascunhoComImagem.fundo.imagem, original.fundo.imagem, 'upload substitui a imagem do rascunho');
  await page.locator('#vazado-alt').fill('Imagem clara para teste de contraste');
  await abrirFerramenta('vazadoEffects');
  const blur = page.locator('#vazado-blur');
  await blur.focus();
  await blur.press('ArrowRight');
  assert.ok(
    (await rascunho()).efeitos.desfoque > original.efeitos.desfoque,
    'efeito responde ao teclado no controle do estúdio',
  );

  await page.getByRole('button', { name: 'Aplicar e fechar', exact: true }).click();
  await page.locator('dialog[open]').waitFor({ state: 'hidden' });
  await aguardarCondicao(
    page,
    async (projeto) => (await (await fetch(`/api/projetos/${projeto}`)).text()).includes('Texto aplicado'),
    projeto,
  );
  const aplicado = await salvo();
  assert.equal(aplicado.texto, 'Texto aplicado');
  assert.ok(aplicado.fundo.foco.x > 0.25);
  assert.ok(aplicado.fundo.foco.y > 0.7);
  await page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.desfazer());
  assert.deepEqual(await salvo(), original, 'desfazer restaura o bloco anterior');
  await page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.refazer());
  assert.deepEqual(await salvo(), aplicado, 'refazer restaura o bloco aplicado');
  assert.equal(
    await page.evaluate(async () => (await import('/src/lib/projetos/autossave.svelte.ts')).autossave.flush()),
    true,
  );
  await page.goto(url, { waitUntil: 'networkidle' }); // recarrega o projeto da vez
  await page.evaluate(async (i) => {
    (await import('/src/lib/state/editor.svelte.ts')).editor.active = i;
  }, indice);
  await page.locator('#main-preview [data-block="vest"]').waitFor();
  assert.deepEqual(await salvo(), aplicado, 'recarga reabre o texto, imagem e efeitos persistidos');
  await page.waitForFunction(() => {
    const img = document.querySelector('#main-preview [data-block="vest"] .vazado-imagem');
    return img?.complete && img.naturalWidth === 640;
  });
  assert.equal(
    await page.locator('#main-preview [data-block="vest"] .vazado-cena').getAttribute('aria-label'),
    'Texto aplicado. Imagem clara para teste de contraste',
  );
  assert.deepEqual(grupo.erros, []);
}
