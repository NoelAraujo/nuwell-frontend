/**
 * Estúdio de atividade, grade experimental e painel Markdown bidirecional. Um slide por cenário.
 * Origem: atividade-interface, composicao-experimental, markdown-projecao (scripts/*-browser.test.mjs).
 */
import { criarGrupoDeInterface, assert, aguardarCondicao, ndjson, linhaDoBloco } from './interface-base.mjs';

const { caso } = criarGrupoDeInterface('interface-estudio', {
  atividade: {
    d: { categoria: 'Cálculo', rodape: '' },
    g: { base: 'coluna', areas: [['t'], ['e'], ['f'], ['a']], linhas: [1, 1, 1, 2], colunas: [1], rolagem: true },
    blocos: [
      { i: 't', T: 'texto', d: { texto: 'Seja $f(x)=x^2$ no intervalo $[0,1]$.' } },
      { i: 'e', T: 'equacao', d: { latex: '\\int_0^1 x^2\\,dx', legenda: 'Área sob a curva' } },
      { i: 'f', T: 'figura', d: { imagem: '', alt: 'Parábola', legenda: 'Gráfico da parábola' } },
      { i: 'a', T: 'atividade', d: { modalidade: 'quiz', pergunta: 'Qual é o valor da área?', opcoes: ['1/3', '1/2', '2/3'], indiceCorreto: 0, referencias: ['t'] } },
    ],
  },
  markdown: {
    d: { categoria: 'DEMO' },
    g: { base: 'bento', colunas: [1, 1], linhas: [1], areas: [['title', 'intro']] },
    blocos: [
      { i: 'title', T: 'titulo', d: { titulo: 'Título Inicial', subtitulo: 'Subtítulo' }, aparencia: { corTexto: '#112233' } },
      { i: 'intro', T: 'texto', d: { texto: 'Parágrafo inicial do palco.' } },
    ],
  },
  grade: { blocos: [{ i: 'gr', T: 'titulo', d: { titulo: 'Grade' } }] },
});

async function abrirEstudio(page, blockId) {
  await page.evaluate(async (b) => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
    estadoEstudio.abrir(editor.slide.id, b);
  }, blockId);
  const dialog = page.locator('dialog.generic-studio[open]');
  await dialog.waitFor();
  return dialog;
}
async function ferramenta(page, dialog, id) {
  await page.evaluate(async (id) => {
    const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
    estadoEstudio.modo = 'todas';
    estadoEstudio.ferramentaAtiva = id;
  }, id);
  await dialog.locator(`[data-tool="${id}"] [data-tool-slot]`).waitFor();
}
/** O gabarito do palco fica oculto até o professor tocar no olho do bloco. */
async function mostrarGabarito(bloco) {
  const botao = bloco.getByRole('button', { name: /^(Mostrar|Ocultar) gabarito$/ });
  if ((await botao.getAttribute('aria-pressed')) !== 'true') {
    assert.equal(await bloco.locator('.atividade-opcao.is-correta').count(), 0, 'o gabarito começa oculto');
    await botao.click();
  }
  await bloco.locator('.atividade-opcao.is-correta').waitFor();
}
const rascunho = (page) =>
  page.evaluate(async () =>
    JSON.parse(JSON.stringify((await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data)),
  );

caso('atividade: estúdio vincula blocos, ordena, cria apoio, troca modalidade e aplica aparência', async ({ abrir, semErros }) => {
  const page = await abrir('atividade');
  page.setDefaultTimeout(30_000);
  // Palco: pergunta, três alternativas, selo do tipo e do vínculo; sem botões ao vivo na miniatura.
  const bloco = page.locator('#main-preview [data-block="a"]');
  await bloco.locator('.atividade').waitFor();
  assert.match(await bloco.locator('.atividade-pergunta').innerText(), /Qual é o valor da área\?/);
  assert.equal(await bloco.locator('.atividade-opcao').count(), 3);
  assert.equal(await bloco.locator('.atividade-selo').count(), 0, 'sem badge redundante de modalidade');
  assert.equal(await bloco.locator('.atividade').getAttribute('data-modalidade'), 'quiz');
  assert.match(await bloco.locator('.atividade-vinculo').innerText(), /1 bloco no enunciado/);
  await mostrarGabarito(bloco);
  assert.equal(await bloco.locator('.atividade-opcao.is-correta').count(), 1, 'o professor vê a correta no editor');
  assert.equal(await page.locator('.filmstrip .atividade-botao').count(), 0, 'miniaturas não têm botões');

  const dialog = await abrirEstudio(page, 'a');
  await ferramenta(page, dialog, 'activityContent');
  // O estúdio é uma janela: arrasta, redimensiona e lembra o lugar.
  const caixa = () => dialog.boundingBox();
  const arrastar = async (alvo, dx, dy) => {
    const b = await alvo.boundingBox();
    const x = b.x + b.width / 2,
      y = b.y + b.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
    await page.mouse.up();
  };
  assert.deepEqual(
    await dialog.locator('.studio-resize').evaluateAll((nos) => nos.map((no) => [...no.classList].find((c) => c.startsWith('borda-'))).sort()),
    ['borda-e', 'borda-s', 'borda-se', 'borda-sw', 'borda-w'],
  );
  const inicial = await caixa();
  await arrastar(dialog.locator('.studio-resize.borda-e'), -80, 0);
  const emE = await caixa();
  assert.ok(emE.width < inicial.width - 40, `borda direita encolhe (${inicial.width} → ${emE.width})`);
  await arrastar(dialog.locator('.studio-resize.borda-w'), 60, 0);
  const emW = await caixa();
  assert.ok(emW.width < emE.width - 30 && emW.x > emE.x + 30, `borda esquerda encolhe pela esquerda (${JSON.stringify(emE)} → ${JSON.stringify(emW)})`);
  await arrastar(dialog.locator('.studio-resize.borda-s'), 0, -60);
  const emS = await caixa();
  assert.ok(emS.height < emW.height - 30, `base encolhe (${emW.height} → ${emS.height})`);
  await arrastar(dialog.locator('.studio-header .identity h2'), -120, 40);
  const movido = await caixa();
  assert.ok(
    movido.x < emS.x - 60 && movido.y > emS.y + 20 && Math.abs(movido.width - emS.width) < 1,
    `o cabeçalho move sem mudar o tamanho (${JSON.stringify(emS)} → ${JSON.stringify(movido)})`,
  );
  assert.ok(await dialog.getByRole('button', { name: 'Aplicar', exact: true }).isVisible(), 'o rodapé segue visível com a janela menor');
  assert.ok(await dialog.locator('.studio-resize.borda-s').evaluate((no) => no.getBoundingClientRect().height <= 10), 'a alça da base é fina e não cobre o rodapé');
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  const reaberto = await (await abrirEstudio(page, 'a')).boundingBox();
  assert.ok(Math.abs(reaberto.x - movido.x) < 2 && Math.abs(reaberto.width - movido.width) < 2, `reabre no mesmo lugar e tamanho (${JSON.stringify(movido)} → ${JSON.stringify(reaberto)})`);
  await page.evaluate(() => localStorage.removeItem('nuwell:block-studio-bounds'));
  await ferramenta(page, dialog, 'activityContent');

  // "Tela do aluno" (celular com as telas reais de /join) ao lado de "No slide".
  const chaveVista = dialog.locator('[data-host-view="block"]');
  assert.equal((await chaveVista.innerText()).trim(), 'Tela do aluno');
  assert.equal((await dialog.locator('[data-host-view="slide"]').innerText()).trim(), 'No slide');
  await chaveVista.click();
  const celular = dialog.locator('[data-previa-aluno]');
  await celular.waitFor();
  await celular.locator('.enunciado').getByText('Qual é o valor da área?').waitFor({ timeout: 10000 });
  assert.match(await celular.locator('.enunciado').innerText(), /Seja/, 'o bloco de texto vinculado aparece no enunciado do aluno');
  assert.equal(await celular.locator('.escolha-botao').count(), 3);
  assert.equal(await celular.locator('.escolha-botao.is-correta').count(), 0, 'o aluno não vê a correta antes de encerrar');
  await celular.locator('[data-opcao="b"]').click();
  await celular.locator('[data-enviar]').click();
  assert.equal(await celular.locator('[data-opcao="b"]').getAttribute('aria-checked'), 'true');
  await celular.locator('[data-previa-encerrar]').click();
  await celular.locator('.escolha-botao.is-correta').waitFor();
  assert.equal(await celular.locator('.escolha-botao.is-correta .escolha-letra').innerText(), 'A');
  await celular.locator('[data-previa-encerrar]').click();
  await dialog.locator('[data-host-view="slide"]').click();
  assert.equal(await dialog.locator('[data-previa-aluno]').count(), 0, 'No slide mostra o slide, não o celular');
  await chaveVista.click();
  await dialog.locator('[data-previa-aluno]').waitFor();
  // A lista de vínculos agora fica recolhida: abre o disclosure antes de marcar.
  await dialog.getByText('Blocos no enunciado', { exact: true }).click();
  await dialog.locator('input[data-ref="t"]').waitFor();
  assert.equal(await dialog.locator('.atv-refs li').count(), 3, 'três outros blocos do slide');
  assert.equal(await dialog.locator('input[data-ref="t"]').isChecked(), true);

  await dialog.locator('#atv-pergunta').fill('Qual é o valor da área sob a curva?');
  await dialog.locator('[data-previa-aluno] .enunciado').getByText('sob a curva').waitFor({ timeout: 10000 });
  // Vincula equação e figura; reordena: equação sobe acima do texto.
  await dialog.locator('input[data-ref="e"]').check();
  await dialog.locator('input[data-ref="f"]').check();
  assert.deepEqual((await rascunho(page)).referencias, ['t', 'e', 'f']);
  await dialog.locator('.atv-refs li').filter({ has: page.locator('input[data-ref="e"]') }).getByRole('button', { name: /Subir/ }).click();
  assert.deepEqual((await rascunho(page)).referencias, ['e', 't', 'f']);
  assert.equal(await dialog.locator('.atv-refs li').first().locator('input[data-ref="e"]').count(), 1, 'a lista mostra os vinculados na ordem');

  // Cria bloco de apoio já vinculado; fica "novo" e só entra no slide ao aplicar.
  await dialog.locator('[data-criar="texto"]').click();
  assert.equal(await dialog.locator('.atv-refs li em').count(), 1);
  assert.equal((await rascunho(page)).referencias.length, 4);

  // Importa Markdown: a equação dentro do :::quiz vira bloco novo vinculado.
  await dialog.locator('[data-toggle-importar-md]').click();
  await dialog
    .locator('[data-input-importar-md]')
    .fill([':::quiz', '$$\\sum_{k=1}^n k = \\frac{n(n+1)}{2}$$', 'Qual é o valor da área sob a curva?', '- [x] 1/3', '- [ ] 1/2', '- [ ] 2/3', ':::'].join('\n'));
  await dialog.locator('[data-confirmar-importar-md]').click();
  assert.equal((await rascunho(page)).referencias.length, 5);

  // Alternativas: adiciona, marca a correta.
  await ferramenta(page, dialog, 'activityOptions');
  await dialog.locator('[data-adicionar-opcao]').click();
  await dialog.locator('input[data-correta="3"]').check();
  const opcao = dialog.locator('input[data-opcao="3"]');
  await opcao.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('3/4');
  assert.equal(await opcao.evaluate((el) => document.activeElement === el), true, 'o campo não perde o foco ao digitar');

  await ferramenta(page, dialog, 'activityAppearance');
  await dialog.getByText('Cores e espaçamento', { exact: true }).click();
  await dialog.locator('.studio-color-field').first().locator('.studio-swatch').nth(1).click();
  await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();

  const salvo = await linhaDoBloco(page, 'a');
  assert.deepEqual(salvo.d.referencias.slice(0, 3), ['e', 't', 'f']);
  assert.equal(salvo.d.referencias.length, 5);
  assert.deepEqual(salvo.d.opcoes, ['1/3', '1/2', '2/3', '3/4']);
  assert.equal(salvo.d.indiceCorreto, 3);
  assert.ok(salvo.aparencia?.corFundo, 'cor de fundo gravada');
  const apoio = await linhaDoBloco(page, salvo.d.referencias[3]);
  assert.equal(apoio.T, 'texto', 'o bloco de apoio entrou no slide');
  const eqImportada = await linhaDoBloco(page, salvo.d.referencias[4]);
  assert.equal(eqImportada.T, 'equacao', 'a equação extraída do Markdown entrou como bloco próprio no slide');
  const estilo = await bloco.evaluate((el) => getComputedStyle(el).backgroundColor);
  assert.notEqual(estilo, 'rgba(0, 0, 0, 0)', 'a aparência chegou ao palco');
  await mostrarGabarito(bloco);
  assert.equal(await bloco.locator('.atividade-opcao.is-correta .atividade-letra').innerText(), 'D');

  // Votação: some a correta; Resposta aberta: somem as alternativas e chegam os controles de foto.
  const dialog2 = await abrirEstudio(page, 'a');
  await ferramenta(page, dialog2, 'activityContent');
  await dialog2.locator('#atv-modalidade').selectOption('votacao');
  let atual = await rascunho(page);
  assert.equal(atual.modalidade, 'votacao');
  assert.equal(atual.indiceCorreto, undefined);
  await dialog2.locator('#atv-modalidade').selectOption('resposta-aberta');
  atual = await rascunho(page);
  assert.equal(atual.opcoes, undefined);
  await ferramenta(page, dialog2, 'activityOptions');
  await dialog2.locator('[data-k="permiteImagem"]').click();
  await dialog2.getByRole('button', { name: 'Aplicar', exact: true }).click();
  const aberta = await linhaDoBloco(page, 'a');
  assert.equal(aberta.d.modalidade, 'resposta-aberta');
  assert.equal(aberta.d.permiteImagem, true);
  assert.equal(aberta.d.permiteTexto, undefined, 'padrão omitido');
  assert.equal(await bloco.locator('.atividade-opcao').count(), 0);
  semErros();
});

caso('E2E: painel Markdown bidirecional (Limpo, Completo, preservação, erros e Undo/Redo)', async ({ abrir, semErros }) => {
  const pagina = await abrir('markdown');
  const palco = (texto) =>
    aguardarCondicao(
      pagina,
      (t) => (document.querySelector('#main-preview [data-block="intro"]')?.textContent ?? '').replace(/\u00AD/g, '').includes(t),
      texto,
      { mensagem: `o palco não mostrou "${texto}"` },
    );
  const painel = (texto) =>
    aguardarCondicao(pagina, (t) => document.querySelector('.painel-markdown .md-textarea')?.value.includes(t), texto, {
      mensagem: `o painel não mostrou "${texto}"`,
    });
  const fundo = (cor) =>
    aguardarCondicao(
      pagina,
      (c) => {
        const el = document.querySelector('#main-preview [data-block="intro"]');
        return el instanceof HTMLElement && el.style.getPropertyValue('--blk-fundo').trim().toLowerCase() === c;
      },
      cor,
      { mensagem: `--blk-fundo não ficou "${cor}"` },
    );
  const slideNoDeck = () =>
    pagina.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const { idDeSlide } = await import('/src/lib/deck/ndjson.ts');
      return { id: editor.slide.id, texto: idDeSlide(editor.slide.id) };
    });
  const { id, texto: idSlide } = await slideNoDeck();

  await pagina.locator('#markdown-panel-trigger').click();
  const textarea = pagina.locator('.painel-markdown .md-textarea');
  await textarea.waitFor();
  const mdInicial = await textarea.inputValue();
  assert.match(mdInicial, /# Título Inicial/);
  assert.match(mdInicial, /Parágrafo inicial do palco\./);
  assert.ok(!mdInicial.includes(':::slide'), 'Modo Limpo deve ocultar :::slide');

  await textarea.fill(mdInicial.replace('Parágrafo inicial do palco.', 'Texto editado no Modo Limpo.'));
  await palco('Texto editado no Modo Limpo.');
  const aposLimpo = await ndjson(pagina);
  assert.match(aposLimpo, /"base":"bento"/, 'Layout bento deve ser preservado');
  assert.match(aposLimpo, /"corTexto":"#112233"/, 'Aparência oculta deve ser preservada');

  await pagina.evaluate(async (id) => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    editor.updateBlockContent(id, 'intro', { texto: 'Atualizado pelo palco visual.' });
  }, id);
  await painel('Atualizado pelo palco visual.');

  await pagina.locator('.painel-markdown .md-mode-btn').nth(1).click();
  await painel(`:::slide ${idSlide}`);
  const mdCompleto = await textarea.inputValue();
  const mdComFundo = mdCompleto.replace(':::texto #intro', ':::texto #intro\ncorFundo: #fef3c7');
  await textarea.fill(mdComFundo);
  await fundo('#fef3c7');

  // Erro de sintaxe (::: aberto): palco preservado, diagnóstico e recuperação.
  await textarea.fill(`${mdComFundo}\n\n:::caixa Sem Fechar\nConteúdo quebrado`);
  await pagina.locator('.painel-markdown .md-status-pill.is-error').waitFor({ timeout: 5000 });
  await pagina.locator('.painel-markdown .md-diagnostics .md-diag-row.is-error').first().waitFor();
  const duranteErro = ((await pagina.locator('#main-preview [data-block="intro"]').textContent()) ?? '').replace(/\u00AD/g, '');
  assert.match(duranteErro, /Atualizado pelo palco visual\./);
  await textarea.fill(mdComFundo);
  await pagina.locator('.painel-markdown .md-status-pill.is-ok').waitFor({ timeout: 5000 });

  await pagina.locator('.header-history button').first().click(); // Desfazer
  await fundo('');
  await pagina.locator('.header-history button').nth(1).click(); // Refazer
  await fundo('#fef3c7');
  semErros();
});

const vagas = (page) =>
  page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.slide.grid.vagas?.length ?? 0);

caso('a grade experimental é aplicada no palco e conserva os conteúdos unificados ao salvar', async ({ abrir, semErros }) => {
  const pagina = await abrir('grade');
  pagina.setDefaultTimeout(30_000);
  await pagina.locator('button[title*="Shift: em branco"]').last().click({ modifiers: ['Shift'] });
  const palco = pagina.locator('.main-preview .deck-content');
  await pagina.waitForFunction(() => !document.querySelector('.main-preview [data-block]'));
  await pagina.locator('#slide-settings-trigger').click();
  const painel = pagina.locator('dialog[data-janela="slide-settings"]');
  const geometria = (alvo) =>
    alvo.evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((a) => a.finished));
      return el.getBoundingClientRect().toJSON();
    });
  const janelaAntes = await geometria(painel);
  const palcoAntes = await geometria(palco);
  await painel.getByRole('button', { name: 'Experimental', exact: true }).click();
  assert.deepEqual(await geometria(painel), janelaAntes);
  assert.deepEqual(await geometria(palco), palcoAntes);
  const grade = painel.getByRole('button', { name: '2 linhas por 2 colunas', exact: true });
  const editarGrade = painel.getByRole('button', { name: 'Editar', exact: true });
  const salvarGrade = painel.getByRole('button', { name: 'Salvar', exact: true });
  const cancelarGrade = painel.getByRole('button', { name: 'Cancelar', exact: true });
  const previaGrade = painel.getByRole('img', { name: 'Prévia da grade' });
  assert.equal(await grade.count(), 0);
  await previaGrade.waitFor();
  await editarGrade.click();
  assert.equal(await painel.locator('[data-celula]').count(), 25);
  assert.equal(await salvarGrade.isEnabled(), false);
  await grade.hover();
  await previaGrade.waitFor();
  await palco.locator('.deck-vaga-previa').last().waitFor();
  assert.equal(await palco.locator('.deck-vaga-previa').count(), 4);
  assert.equal(
    await pagina.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.slide.grid.colunas.length),
    1,
  );
  await grade.click();
  await painel.getByRole('button', { name: '3 linhas por 3 colunas', exact: true }).hover();
  assert.equal(await palco.locator('.deck-vaga-previa').count(), 4);
  assert.equal(await palco.locator('button[data-vaga]').count(), 0);
  await cancelarGrade.click();
  assert.equal(await grade.count(), 0);
  assert.equal(await palco.locator('.deck-vaga-previa').count(), 0);
  assert.equal(await palco.locator('button[data-vaga]').count(), 0);
  await editarGrade.click();
  await grade.click();
  await salvarGrade.click();
  assert.equal(await grade.count(), 0);
  // Na interface atual a área vazia não é botão e o menu Inserir cria um bloco LIVRE (fora da grade).
  // Confere as 4 vagas no slide e põe o primeiro bloco na grade pela API do editor.
  assert.equal(await vagas(pagina), 4);
  await pagina.keyboard.press('Escape');
  await painel.waitFor({ state: 'hidden' });
  await pagina.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.addBlock('texto'));
  await palco.locator('[data-block-type="texto"]').waitFor();
  const ids = await pagina.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    return [editor.slide.blocks[0].id, editor.addBlock('lista'), editor.addBlock('citacao')];
  });
  await pagina.locator('#slide-settings-trigger').click();
  await painel.getByRole('button', { name: 'Unificar e separar' }).click();
  const selecao = painel.locator('.mapa').getByRole('button');
  const unificar = painel.getByRole('button', { name: 'Unificar blocos' });
  await selecao.nth(1).click();
  await selecao.nth(2).click();
  assert.equal(await unificar.isEnabled(), false);
  await selecao.nth(1).click();
  await selecao.nth(0).click();
  assert.equal(await unificar.isEnabled(), true);
  await unificar.click();
  await palco.locator('.deck-area-unificada').waitFor();
  assert.equal(await palco.locator('.deck-area-unificada [data-block]').count(), 2);

  const salvo = await pagina.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const { abrir } = await import('/src/lib/deck/ndjson.ts');
    const resultado = abrir(editor.paraNDJSON());
    if (!resultado.ok) throw Error(resultado.erro);
    return resultado.deck.slides.find((item) => item.id === editor.slide.id).grid;
  });
  assert.deepEqual(salvo.unificacoes, [[ids[0], ids[2]]]);
  await painel.getByRole('button', { name: 'Desfazer', exact: true }).click();
  await palco.locator('.deck-area-unificada').waitFor({ state: 'detached' });
  await selecao.nth(0).click();
  await selecao.nth(2).click();
  await unificar.click();
  await palco.locator('.deck-area-unificada').waitFor();
  await painel.getByRole('button', { name: 'Passe e clique' }).click();
  await editarGrade.click();
  await painel.getByRole('button', { name: '1 linha por 2 colunas', exact: true }).click();
  await salvarGrade.click();
  await palco.locator('.deck-area-unificada').waitFor();
  assert.equal(await palco.locator('.deck-area-unificada [data-block]').count(), 2);
  await painel.getByRole('button', { name: 'Unificar e separar' }).click();
  await selecao.first().click();
  await painel.getByRole('button', { name: 'Separar blocos' }).click();
  await palco.locator('.deck-area-unificada').waitFor({ state: 'detached' });
  assert.equal(await palco.locator('[data-block]').count(), 3);

  await painel.getByRole('button', { name: 'Desenhar áreas' }).click();
  const celula = (l, c) => painel.getByRole('button', { name: `Linha ${l}, coluna ${c}`, exact: true });
  await celula(1, 1).focus();
  await pagina.keyboard.press('Enter');
  await celula(1, 2).focus();
  await pagina.keyboard.press('Enter');
  await celula(2, 1).focus();
  await pagina.keyboard.press('Enter');
  await pagina.keyboard.press('Enter');
  const de = await celula(3, 1).boundingBox();
  const ate = await celula(3, 2).boundingBox();
  await pagina.mouse.move(de.x + de.width / 2, de.y + de.height / 2);
  await pagina.mouse.down();
  await pagina.mouse.move(ate.x + ate.width / 2, ate.y + ate.height / 2, { steps: 5 });
  await pagina.mouse.up();
  await painel.getByRole('button', { name: 'Aplicar áreas' }).click();
  await painel.getByText('Áreas aplicadas.', { exact: true }).waitFor();
  await painel.getByRole('button', { name: 'Passe e clique' }).click();
  const colunasAntes = await palco.evaluate((el) => el.style.gridTemplateColumns);
  await editarGrade.click();
  await painel.getByRole('button', { name: 'Alargar à esquerda' }).hover();
  await pagina.waitForFunction(
    (anterior) => document.querySelector('.main-preview .deck-content').style.gridTemplateColumns !== anterior,
    colunasAntes,
  );
  await painel.getByRole('button', { name: 'Alargar à esquerda' }).click();
  await salvarGrade.click();
  await pagina.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const { idDeSlide } = await import('/src/lib/deck/ndjson.ts');
    const titulo = editor.addBlock('titulo');
    const resultado = editor.aplicarOperacoes([
      {
        op: 'grid',
        s: idDeSlide(editor.slide.id),
        g: {
          colunas: [1, 1],
          vagas: [],
          linhas: [1, 1, 1],
          areas: [
            [titulo, titulo],
            [editor.slide.blocks[0].id, editor.slide.blocks[1].id],
            [editor.slide.blocks[2].id, '.'],
          ],
        },
      },
    ]);
    if (!resultado.ok) throw Error(resultado.erro);
  });
  await painel.getByRole('button', { name: 'Restaurar altura do título' }).click();
  assert.equal(await palco.evaluate((el) => el.style.gridTemplateRows.includes('0.25fr')), true);
  const camada = pagina.locator('.main-preview .deck-divisorias');
  const divisorias = camada.getByRole('separator');
  const medirRolagem = () => palco.evaluate((el) => [el.clientWidth, el.scrollWidth, el.clientHeight, el.scrollHeight]);
  const rolagemAntes = await medirRolagem();
  assert.equal(await divisorias.count(), 0);
  await painel.getByRole('button', { name: 'Ajustar divisórias' }).click();
  await painel.waitFor({ state: 'hidden' });
  // A janela Estrutura, aberta por padrão, cobre as alças do lado esquerdo.
  const fecharEstrutura = pagina.getByRole('button', { name: 'Fechar a estrutura' });
  if (await fecharEstrutura.isVisible()) await fecharEstrutura.click();
  const linha = camada.locator('[role="separator"][aria-orientation="horizontal"]').first();
  await linha.waitFor();
  assert.equal(await palco.getAttribute('data-ajustando-divisorias'), 'true');
  assert.equal(await palco.locator('[data-block]:not([inert])').count(), 0);
  assert.equal(await linha.evaluate((el) => el.getBoundingClientRect().height), 16);
  assert.deepEqual(await medirRolagem(), rolagemAntes);
  const centroDaLinha = await linha.evaluate((el) => {
    const c = el.getBoundingClientRect();
    return c.top + c.height / 2;
  });
  const centroDoVao = await palco.evaluate((el) => {
    const css = getComputedStyle(el);
    return el.getBoundingClientRect().top + parseFloat(css.paddingTop) + parseFloat(css.gridTemplateRows) + parseFloat(css.rowGap) / 2 - el.scrollTop;
  });
  assert.ok(Math.abs(centroDaLinha - centroDoVao) < 1);
  const alcas = await camada.locator('.deck-divisoria-alca').evaluateAll((els) =>
    els.map((el) => {
      const c = el.getBoundingClientRect();
      const topo = document.elementFromPoint(c.x + c.width / 2, c.y + c.height / 2);
      return topo === el.parentElement ? '' : `coberta por ${topo?.closest('[class]')?.className ?? 'nada (fora da tela)'}`;
    }),
  );
  assert.equal(alcas.length, 6);
  assert.deepEqual(alcas.filter(Boolean), [], 'toda alça precisa receber o ponteiro');
  const pesos = () => palco.evaluate((el) => el.style.gridTemplateRows);
  const antesDoArrasto = await pesos();
  const alca = await linha.boundingBox();
  await pagina.mouse.move(alca.x + 10, alca.y + alca.height / 2);
  await pagina.mouse.down();
  await pagina.mouse.move(alca.x + 10, alca.y + alca.height / 2 + 20, { steps: 5 });
  await pagina.mouse.up();
  assert.notEqual(await pesos(), antesDoArrasto);
  await linha.dblclick({ position: { x: 10, y: 8 } });
  assert.equal(
    await pagina.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.slide.grid.linhas[0] === editor.slide.grid.linhas[1];
    }),
    true,
  );
  await pagina.getByRole('button', { name: 'Concluir ajuste' }).click();
  assert.equal(await palco.getAttribute('data-ajustando-divisorias'), null);
  assert.equal(await divisorias.count(), 0);
  assert.equal(await palco.locator('[data-block][inert]').count(), 0);
  await pagina.locator('#slide-settings-trigger').click();
  assert.equal(await grade.count(), 0);
  const fracoes = (valor) => valor.match(/[\d.]+fr/g);
  assert.deepEqual(fracoes(await previaGrade.evaluate((el) => el.style.gridTemplateRows)), fracoes(await pesos()));
  await pagina.keyboard.press('Escape');
  await painel.waitFor({ state: 'hidden' });
  await pagina.locator('button[title*="Shift: em branco"]').last().click({ modifiers: ['Shift'] });
  await pagina.waitForFunction(() => !document.querySelector('.main-preview [data-block]'));
  await pagina.evaluate(async () => {
    (await import('/src/lib/state/editor.svelte.ts')).editor.addBlock('vazado');
  });
  await pagina.locator('.main-preview .deck-slide[data-sangria]').waitFor();
  await pagina.locator('#slide-settings-trigger').click();
  await painel.getByRole('button', { name: 'Encaixar bloco na grade' }).click();
  await pagina.locator('.main-preview .deck-slide[data-sangria]').waitFor({ state: 'detached' });
  await editarGrade.click();
  await grade.click();
  await salvarGrade.click();
  assert.equal(await vagas(pagina), 3);
  semErros();
});
