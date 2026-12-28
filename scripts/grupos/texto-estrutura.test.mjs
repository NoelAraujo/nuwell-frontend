// MEMÓRIA: execute via `npm test -- scripts/grupos/<este arquivo>` (teto de 4 GiB).
// Casos agrupados de: blocos-texto-estrutura. Uma página e um deck; um slide por cenário.
import test from 'node:test';
import { criarGrupo, assert, aguardarCondicao } from './grupo.mjs';
import { abrirLimpo } from './texto-comum.mjs';

const TEXTO_LONGO = 'Parágrafo bem mais longo para conferir o encaixe e a rolagem. '.repeat(20).trim();

const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Blocos e estrutura' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Texto', rodape: '', cantosRetos: false },
    g: {
      base: 'coluna',
      colunas: [1, 1],
      linhas: [1, 1],
      areas: [
        ['txt', 'lst'],
        ['cit', 'cod'],
      ],
      rolagem: true,
    },
  },
  { i: 'txt', T: 'texto', d: { texto: 'Parágrafo inicial.' } },
  { i: 'lst', T: 'lista', d: { titulo: 'Lista inicial', itens: ['Alfa', 'Beta'] } },
  { i: 'cit', T: 'citacao', d: { texto: 'Frase inicial.', fonte: 'Fonte inicial' } },
  { i: 'cod', T: 'codigo', d: { codigo: 'let x = 1;', linguagem: 'javascript' } },
  {
    i: 's0000002',
    T: 'slide',
    d: { categoria: 'Tabela', rodape: '', cantosRetos: false },
    g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['tab']], rolagem: true },
  },
  {
    i: 'tab',
    T: 'tabela',
    d: {
      cabecalhos: ['Item', 'Q1'],
      linhas: [
        ['A', '10'],
        ['B', '20'],
      ],
    },
  },
  {
    i: 's0000003',
    T: 'slide',
    d: { categoria: 'Terceiro', rodape: '', cantosRetos: false },
    g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['t3']], rolagem: true },
  },
  { i: 't3', T: 'texto', d: { texto: 'Slide três.' } },
  {
    i: 's0000004',
    T: 'slide',
    d: { categoria: 'Quarto', rodape: '', cantosRetos: false },
    g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['t4']], rolagem: true },
  },
  { i: 't4', T: 'texto', d: { texto: 'Slide quatro.' } },
];

// O próprio deck do teste original: um cenário por slide.
const CENARIOS = {};
const NOMES = ['texto', 'tabela', 'terceiro', 'quarto'];
for (const registro of registros.slice(1)) {
  if (registro.T === 'slide')
    CENARIOS[NOMES[Object.keys(CENARIOS).length]] = { d: registro.d, g: registro.g, blocos: [] };
  else Object.values(CENARIOS).at(-1).blocos.push(registro);
}
const grupo = criarGrupo('texto-estrutura', CENARIOS);

function ajudantes(page) {
  const deck = () =>
    page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return {
        active: editor.active,
        passos: editor.passos,
        passosRefazer: editor.passosRefazer,
        slides: editor.slides.map((slide) => ({
          id: slide.id,
          categoria: slide.category,
          footer: slide.footer,
          colunas: slide.grid?.colunas?.length ?? 0,
          blocks: slide.blocks.map((block) => ({
            id: block.id,
            type: block.type,
            data: JSON.parse(JSON.stringify(block.data)),
          })),
        })),
      };
    });
  const esperarSlides = (quantos) =>
    aguardarCondicao(
      page,
      async (total) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slides.length === total;
      },
      quantos,
      { mensagem: `o deck deveria ter ${quantos} slides` },
    );
  const rolagem = () =>
    page.evaluate(() => ({
      janela: window.scrollY,
      palco: document.querySelector('.composition-stage')?.scrollTop ?? 0,
      previa: document.querySelector('#main-preview')?.scrollTop ?? 0,
    }));
  const barra = page.locator('.block-quick-pill');
  const fecharDialogos = async () => {
    const abertos = page.locator('dialog[open]');
    if (!(await abertos.count())) return;
    await page.keyboard.press('Escape');
    await abertos
      .first()
      .waitFor({ state: 'hidden', timeout: 5000 })
      .catch(async () => {
        await abertos.first().evaluate((dialog) => dialog.close());
      });
  };
  const abrirBarra = async (id) => {
    await fecharDialogos();
    const bloco = page.locator(`#main-preview [data-block="${id}"]`);
    // Como no clique de verdade: o foco vai junto, senão o Enter cai no bloco focado antes.
    await bloco.focus();
    await bloco.dispatchEvent('click');
    await barra.waitFor({ state: 'visible' });
  };
  const acaoDaBarra = (nome) => barra.getByRole('button', { name: nome, exact: true }).dispatchEvent('click');
  const abrirEstudio = async (id, ferramenta) => {
    await abrirBarra(id);
    await acaoDaBarra('Configurar bloco');
    const dialog = page.locator('dialog.block-studio-reference[open]');
    await dialog.waitFor({ state: 'visible' });
    await page.evaluate(async (idFerramenta) => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.modo = 'todas';
      estadoEstudio.ferramentaAtiva = idFerramenta;
    }, ferramenta);
    await dialog.locator(`[data-tool="${ferramenta}"] [data-tool-slot]`).waitFor();
    return dialog;
  };
  const aplicar = async (dialog) => {
    await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
  };
  const esperarCampo = (id, campo, valor) =>
    aguardarCondicao(
      page,
      async ([idBloco, nomeCampo, esperado]) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const alvo = editor.slides.flatMap((slide) => slide.blocks).find((b) => b.id === idBloco);
        return alvo && JSON.stringify(alvo.data[nomeCampo]) === JSON.stringify(esperado);
      },
      [id, campo, valor],
      { mensagem: `o bloco ${id} não chegou a ${campo}=${valor}` },
    );

  return {
    deck,
    esperarSlides,
    rolagem,
    barra,
    fecharDialogos,
    abrirBarra,
    acaoDaBarra,
    abrirEstudio,
    aplicar,
    esperarCampo,
  };
}

test('texto inline: edita, desfaz e refaz sem mexer na rolagem do deck', { timeout: 90_000 }, async () => {
  const page = await abrirLimpo(grupo, 'texto');
  const {
    deck,
    esperarSlides,
    rolagem,
    barra,
    fecharDialogos,
    abrirBarra,
    acaoDaBarra,
    abrirEstudio,
    aplicar,
    esperarCampo,
  } = ajudantes(page);
  await abrirBarra('txt');
  const antes = await rolagem();
  await page.keyboard.press('Enter');
  const campo = page.locator('#main-preview [data-block="txt"] [data-inline-field="texto"]');
  await campo.waitFor({ state: 'visible' });
  await campo.fill(TEXTO_LONGO);
  await acaoDaBarra('Concluir');
  await esperarCampo('txt', 'texto', TEXTO_LONGO);
  assert.deepEqual(await rolagem(), antes, 'editar o texto não pode rolar o deck sozinho');

  await page.keyboard.press('Control+z');
  await esperarCampo('txt', 'texto', 'Parágrafo inicial.');
  assert.deepEqual(await rolagem(), antes, 'desfazer a edição não pode rolar o deck sozinho');
  await page.keyboard.press('Control+y');
  await esperarCampo('txt', 'texto', TEXTO_LONGO);
  assert.deepEqual(await rolagem(), antes, 'refazer a edição não pode rolar o deck sozinho');
  assert.deepEqual(grupo.erros, [], 'não deve haver erro de página não tratado');
});

test('citação e código: campos inline editáveis e desfazer restaura', { timeout: 90_000 }, async () => {
  const page = await abrirLimpo(grupo, 'texto');
  const {
    deck,
    esperarSlides,
    rolagem,
    barra,
    fecharDialogos,
    abrirBarra,
    acaoDaBarra,
    abrirEstudio,
    aplicar,
    esperarCampo,
  } = ajudantes(page);
  await fecharDialogos();
  await abrirBarra('cit');
  await page.keyboard.press('Enter');
  const citacao = page.locator('#main-preview [data-block="cit"] [data-inline-field="texto"]');
  await citacao.waitFor({ state: 'visible' });
  await citacao.fill('Frase modificada.');
  await acaoDaBarra('Concluir');
  await esperarCampo('cit', 'texto', 'Frase modificada.');

  await abrirBarra('cod');
  await page.keyboard.press('Enter');
  const codigo = page.locator('#main-preview [data-block="cod"] [data-inline-field="codigo"]');
  await codigo.waitFor({ state: 'visible' });
  await codigo.fill('const soma = (a, b) => a + b;');
  await acaoDaBarra('Concluir');
  await esperarCampo('cod', 'codigo', 'const soma = (a, b) => a + b;');
  assert.ok(
    (await page.locator('#main-preview [data-block="cod"]').innerText()).includes('const soma = (a, b) => a + b;'),
    'o código editado aparece literal no slide',
  );

  await page.keyboard.press('Control+z');
  await esperarCampo('cod', 'codigo', 'let x = 1;');
  await page.keyboard.press('Control+z');
  await esperarCampo('cit', 'texto', 'Frase inicial.');
  assert.deepEqual(grupo.erros, [], 'não deve haver erro de página não tratado');
});

test('lista: adicionar, remover item no estúdio e aplicar', { timeout: 90_000 }, async () => {
  const page = await abrirLimpo(grupo, 'texto');
  const {
    deck,
    esperarSlides,
    rolagem,
    barra,
    fecharDialogos,
    abrirBarra,
    acaoDaBarra,
    abrirEstudio,
    aplicar,
    esperarCampo,
  } = ajudantes(page);
  await fecharDialogos();
  const dialog = await abrirEstudio('lst', 'items');
  assert.equal(await dialog.locator('.lista-linha').count(), 2);
  await dialog.locator('.lista-adicionar').click();
  await dialog.locator('.lista-linha').nth(2).waitFor();
  await dialog.locator('[data-linha="2"]').fill('Gama');
  await dialog.locator('.lista-remover').first().click();
  await aguardarCondicao(page, () => document.querySelectorAll('dialog[open] .lista-linha').length === 2, undefined, {
    mensagem: 'remover o primeiro item da lista',
  });
  await aplicar(dialog);

  const itensNaTela = () => page.locator('#main-preview [data-block="lst"] li').allInnerTexts();
  await aguardarCondicao(
    page,
    async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const lista = editor.slides.flatMap((slide) => slide.blocks).find((b) => b.id === 'lst');
      const itens = lista?.data.estrutura?.map((item) => item.texto) ?? lista?.data.itens ?? [];
      return itens.length === 2 && itens[0] === 'Beta' && itens[1] === 'Gama';
    },
    undefined,
    { mensagem: 'a lista aplicada deveria ser [Beta, Gama]' },
  );
  assert.deepEqual(await itensNaTela(), ['Beta', 'Gama']);

  await page.keyboard.press('Control+z');
  await aguardarCondicao(
    page,
    async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const lista = editor.slides.flatMap((slide) => slide.blocks).find((b) => b.id === 'lst');
      const itens = lista?.data.estrutura?.map((item) => item.texto) ?? lista?.data.itens ?? [];
      return itens.length === 2 && itens[0] === 'Alfa' && itens[1] === 'Beta';
    },
    undefined,
    { mensagem: 'desfazer deveria restaurar a lista original' },
  );
  assert.deepEqual(grupo.erros, [], 'não deve haver erro de página não tratado');
});

test('tabela: adicionar e remover linha/coluna no estúdio e aplicar', { timeout: 90_000 }, async () => {
  const page = await abrirLimpo(grupo, 'texto');
  const {
    deck,
    esperarSlides,
    rolagem,
    barra,
    fecharDialogos,
    abrirBarra,
    acaoDaBarra,
    abrirEstudio,
    aplicar,
    esperarCampo,
  } = ajudantes(page);
  await fecharDialogos();
  await page.locator('.mesa-thumb-button').nth(1).dispatchEvent('click');
  await page.locator('#main-preview [data-block="tab"]').waitFor();
  const dialog = await abrirEstudio('tab', 'editTable');
  const linhas = () => dialog.locator('tbody tr').count();
  const colunas = () => dialog.locator('.tbl-sheet-col-trigger').count();
  assert.equal(await linhas(), 2);
  assert.equal(await colunas(), 2);

  await dialog.locator('.tbl-quick-add-row').click();
  await aguardarCondicao(page, () => document.querySelectorAll('dialog[open] tbody tr').length === 3);
  await dialog.locator('.tbl-sheet-row-trigger').first().click();
  await dialog.getByRole('menuitem', { name: 'Excluir linha' }).click();
  await aguardarCondicao(page, () => document.querySelectorAll('dialog[open] tbody tr').length === 2);
  await dialog.locator('.tbl-quick-add-row').click();
  await aguardarCondicao(page, () => document.querySelectorAll('dialog[open] tbody tr').length === 3);

  await dialog.getByRole('button', { name: 'Adicionar coluna', exact: true }).click();
  await aguardarCondicao(page, () => document.querySelectorAll('dialog[open] .tbl-sheet-col-trigger').length === 3);
  await dialog.locator('.tbl-sheet-col-trigger').last().click();
  await dialog.getByRole('menuitem', { name: 'Excluir coluna' }).click();
  await aguardarCondicao(page, () => document.querySelectorAll('dialog[open] .tbl-sheet-col-trigger').length === 2);
  await dialog.getByRole('button', { name: 'Adicionar coluna', exact: true }).click();
  await aguardarCondicao(page, () => document.querySelectorAll('dialog[open] .tbl-sheet-col-trigger').length === 3);

  await aplicar(dialog);
  const tabela = page.locator('#main-preview [data-block="tab"]');
  await aguardarCondicao(
    page,
    () =>
      document.querySelectorAll('#main-preview [data-block="tab"] tbody tr').length === 3 &&
      document.querySelectorAll('#main-preview [data-block="tab"] thead th').length === 3,
    undefined,
    { mensagem: 'a tabela aplicada deveria ter 3 linhas e 3 cabeçalhos' },
  );
  assert.equal(await tabela.locator('tbody tr').count(), 3);
  assert.equal(await tabela.locator('thead th').count(), 3);

  await page.keyboard.press('Control+z');
  await aguardarCondicao(
    page,
    () =>
      document.querySelectorAll('#main-preview [data-block="tab"] tbody tr').length === 2 &&
      document.querySelectorAll('#main-preview [data-block="tab"] thead th').length === 2,
    undefined,
    { mensagem: 'desfazer deveria restaurar a tabela 2x2' },
  );
  assert.deepEqual(grupo.erros, [], 'não deve haver erro de página não tratado');
});

test('slides: criar, duplicar, mover, excluir e desfazer tudo pelo teclado', { timeout: 90_000 }, async () => {
  const page = await abrirLimpo(grupo, 'tabela');
  const {
    deck,
    esperarSlides,
    rolagem,
    barra,
    fecharDialogos,
    abrirBarra,
    acaoDaBarra,
    abrirEstudio,
    aplicar,
    esperarCampo,
  } = ajudantes(page);
  await fecharDialogos();
  const inicial = await deck();
  assert.equal(inicial.slides.length, 4);
  await page.locator('button[aria-label="Novo slide com título e texto depois do atual"]').click();
  await esperarSlides(5);
  await page.keyboard.press('Control+d');
  await esperarSlides(6);
  const antesDeMover = (await deck()).slides.map((slide) => slide.id);
  await page.keyboard.press('Alt+ArrowLeft');
  await aguardarCondicao(
    page,
    async (ordem) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return JSON.stringify(editor.slides.map((slide) => slide.id)) !== JSON.stringify(ordem);
    },
    antesDeMover,
    { mensagem: 'Alt+← deveria mover o slide ativo' },
  );
  const depoisDeMover = (await deck()).slides.map((slide) => slide.id);
  assert.equal(depoisDeMover.length, 6);
  await page.keyboard.press('Delete');
  await esperarSlides(5);
  const depoisDeExcluir = (await deck()).slides.map((slide) => slide.id);

  for (const total of [6, 6, 5, 4]) {
    await page.keyboard.press('Control+z');
    await esperarSlides(total);
  }
  assert.deepEqual(
    (await deck()).slides.map((slide) => slide.id),
    inicial.slides.map((slide) => slide.id),
  );
  for (const total of [5, 6, 6, 5]) {
    await page.keyboard.press('Control+y');
    await esperarSlides(total);
  }
  assert.deepEqual(
    (await deck()).slides.map((slide) => slide.id),
    depoisDeExcluir,
  );
  assert.deepEqual(grupo.erros, [], 'não deve haver erro de página não tratado');
});

test('sequência longa: 45 gestos, 40 desfazer e 40 refazer pelo Ctrl+Z/Y', { timeout: 90_000 }, async () => {
  const page = await abrirLimpo(grupo, 'texto');
  const {
    deck,
    esperarSlides,
    rolagem,
    barra,
    fecharDialogos,
    abrirBarra,
    acaoDaBarra,
    abrirEstudio,
    aplicar,
    esperarCampo,
  } = ajudantes(page);
  await fecharDialogos();
  const antes = await deck();
  const slideId = antes.slides[0].id;
  await page.evaluate(
    async ([id, quantidade]) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      for (let i = 1; i <= quantidade; i += 1) editor.setSlideLabel(id, 'footer', `rodapé ${i}`);
    },
    [slideId, 45],
  );
  await aguardarCondicao(
    page,
    async (id) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.slides.find((slide) => slide.id === id)?.footer === 'rodapé 45';
    },
    slideId,
    { mensagem: 'os 45 gestos deveriam deixar o rodapé 45' },
  );
  const rolagemAntes = await rolagem();
  assert.equal((await deck()).passos, 40, 'o histórico para em 40 gestos');

  for (let i = 0; i < 40; i += 1) await page.keyboard.press('Control+z');
  const depoisDeDesfazer = await deck();
  assert.ok(
    depoisDeDesfazer.slides.flatMap((slide) => slide.blocks).some((b) => b.id === 'txt'),
    'os blocos continuam no deck',
  );
  assert.equal(
    depoisDeDesfazer.slides.find((slide) => slide.id === slideId)?.footer,
    'rodapé 5',
    'desfazer 40 de 45 volta ao estado do 5º gesto',
  );
  assert.equal(depoisDeDesfazer.passos, 0);
  assert.equal(depoisDeDesfazer.passosRefazer, 40);

  for (let i = 0; i < 40; i += 1) await page.keyboard.press('Control+y');
  const depoisDeRefazer = await deck();
  assert.equal(
    depoisDeRefazer.slides.find((slide) => slide.id === slideId)?.footer,
    'rodapé 45',
    'refazer 40 volta ao último gesto',
  );
  assert.equal(depoisDeRefazer.passos, 40);
  assert.deepEqual(await rolagem(), rolagemAntes, 'desfazer/refazer em série não pode rolar o deck');

  // Depois de refazer 40, a pilha de histórico tem x5..x44: mais 3 desfazer e 1 refazer caem em x43.
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+y');
  assert.equal((await deck()).slides.find((slide) => slide.id === slideId)?.footer, 'rodapé 43');
  assert.deepEqual(grupo.erros, [], 'não deve haver erro de página não tratado');
});

test('layout em colunas: o slide mantém as quatro áreas e os blocos', { timeout: 90_000 }, async () => {
  const page = await abrirLimpo(grupo, 'texto');
  const {
    deck,
    esperarSlides,
    rolagem,
    barra,
    fecharDialogos,
    abrirBarra,
    acaoDaBarra,
    abrirEstudio,
    aplicar,
    esperarCampo,
  } = ajudantes(page);
  await fecharDialogos();
  await page.locator('.mesa-thumb-button').nth(0).dispatchEvent('click');
  await page.locator('#main-preview [data-block="txt"]').waitFor();
  const estado = await deck();
  const primeiro = estado.slides[0];
  assert.equal(primeiro.colunas, 2, 'o fixture nasce em duas colunas');
  assert.deepEqual(
    primeiro.blocks.map((b) => b.type),
    ['texto', 'lista', 'citacao', 'codigo'],
  );
  assert.equal(await page.locator('#main-preview .deck-content > [data-block]').count(), 4);
  assert.deepEqual(grupo.erros, [], 'não deve haver erro de página não tratado');
});
