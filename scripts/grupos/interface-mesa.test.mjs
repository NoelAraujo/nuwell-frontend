/**
 * Mesa de slides, cabeçalho, Estrutura e painel Markdown num deck de 12 slides.
 * Origem: editor-ux-cabecalho-estrutura, painel-markdown-scroll, mesaHandle, mesaArraste,
 * anotacaoRemoverSlide (scripts/*-browser.test.mjs).
 */
import { abrirMesaDeSlides, aguardarAssentar, aguardarSalvo } from '../lib/aguardar.mjs';
import { criarGrupoDeInterface, assert, aguardarCondicao } from './interface-base.mjs';

const N = 12;
const coluna = (areas) => ({ base: 'coluna', colunas: [1], linhas: areas.map(() => 1), areas, rolagem: true });
const split = (n) => ({ base: 'split', colunas: [1, 1], linhas: [0.3, 0.7], areas: [[`t${n}`, `t${n}`], [`p${n}`, `p${n}`]] });
const cenarios = Object.fromEntries(
  Array.from({ length: N }, (_, k) => {
    const n = k + 1;
    return [
      `slide${n}`,
      {
        d: { categoria: `SECAO ${n}`, rodape: '', cantosRetos: false, ...(n === 2 ? { hidden: true } : {}) },
        g: n === 2 || n === 3 ? coluna([[`t${n}`], [`p${n}`]]) : split(n),
        blocos: [
          { i: `t${n}`, T: 'titulo', d: { titulo: `Slide Marcador ${n}`, subtitulo: `Subtítulo do slide ${n}` } },
          { i: `p${n}`, T: 'texto', d: { texto: [1, 2, 3, 4].map((p) => `Parágrafo ${p} do slide ${n}.`).join('\n\n') } },
        ],
      },
    ];
  }),
);
const { caso } = criarGrupoDeInterface('interface-mesa', cenarios);

/** `aberta`: a mesa começa recolhida e, aberta, flutua sobre o palco; só abre nos casos que usam as miniaturas. */
async function abrirMesa(abrir, { viewport = { width: 1440, height: 1000 }, aberta = false } = {}) {
  const page = await abrir('slide1', { viewport });
  await page.locator('#filmstrip-items .mesa-item-wrap').nth(N - 1).waitFor({ state: 'attached' });
  const erroDoArquivo = page.locator('.aviso-do-arquivo.erro');
  if (await erroDoArquivo.count()) throw new Error(`o deck de teste não abriu: ${await erroDoArquivo.innerText()}`);
  if (aberta) await abrirMesaDeSlides(page);
  return page;
}

const deck = (page) =>
  page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    return {
      active: editor.active,
      slides: editor.slides.map((s) => ({ id: s.id, layout: s.layout, blocks: s.blocks.map((b) => ({ id: b.id, type: b.type })) })),
    };
  });
const esperarSlides = (page, total, mensagem) =>
  aguardarCondicao(
    page,
    async (n) => (await import('/src/lib/state/editor.svelte.ts')).editor.slides.length === n,
    total,
    { mensagem },
  );
const esperarNaMesa = (page, total, mensagem) =>
  aguardarCondicao(page, (n) => document.querySelectorAll('#filmstrip-items .mesa-item-wrap').length === n, total, { mensagem });

caso('A2 · duplicar pelo menu de contexto não deixa a mesa em modo de seleção', async ({ abrir, semErros }) => {
  const page = await abrirMesa(abrir, { aberta: true });
  await page.locator('#filmstrip-items .mesa-thumb-button').nth(1).click({ button: 'right' });
  await page.getByRole('menuitem', { name: /Duplicar slide/ }).click();
  await esperarSlides(page, N + 1, 'o slide não foi duplicado pelo menu');
  assert.equal(await page.locator('.mesa-selection-tools').count(), 0, 'duplicar pelo menu não pode abrir a barra de seleção');
  await page.locator('#filmstrip-items .mesa-thumb-button').first().click();
  assert.equal(await page.locator('.filmstrip-slide.is-selected').count(), 0, 'o clique seguinte deve navegar, não marcar o slide');
  semErros();
});

caso('A2 · Ctrl+D não deixa a mesa em modo de seleção', async ({ abrir, semErros }) => {
  const page = await abrirMesa(abrir, { aberta: true });
  await page.keyboard.press('Control+d');
  await esperarSlides(page, N + 1, 'o Ctrl+D não duplicou o slide');
  assert.equal(await page.locator('.mesa-selection-tools').count(), 0, 'o Ctrl+D não pode deixar a mesa em modo de seleção');
  semErros();
});

caso('B1 · Novo slide nasce em branco e com o layout atual', async ({ abrir, semErros }) => {
  const page = await abrirMesa(abrir, { aberta: true });
  const antes = await deck(page);
  await page.locator('.mesa-add-slide').click();
  await esperarSlides(page, N + 1, 'o botão Novo slide não criou um slide');
  const depois = await deck(page);
  const novo = depois.slides[N];
  assert.equal(depois.active, N, 'o slide novo deve ficar ativo');
  assert.deepEqual(novo.blocks.map((b) => b.type), [], 'o slide novo deve nascer em branco');
  assert.equal(novo.layout, antes.slides[N - 1].layout, 'o slide novo deve herdar o layout do slide que serviu de base');
  semErros();
});

// O catálogo arma o tipo escolhido; o bloco nasce no clique seguinte sobre o slide.
async function inserirPeloCatalogo(page, cartao) {
  await cartao.click();
  await page.locator('.block-catalog-palette').waitFor({ state: 'hidden' });
  await page.locator('#main-preview .deck-slide').click();
}
const cartaoDoTipo = (escopo, nome) =>
  escopo.locator('.palette-card').filter({ has: escopo.page().locator('.palette-card-name', { hasText: nome }) });

caso('B2 · catálogo Inserir: todos os tipos e usados recentemente', async ({ abrir, semErros }) => {
  const page = await abrirMesa(abrir);
  const paleta = page.locator('.block-catalog-palette');
  const todos = paleta.locator('section[aria-label="Lista de blocos"]');
  const recentes = paleta.locator('section[aria-label="Blocos recentes"]');
  const abrirPaleta = async () => {
    await page.locator('#slide-inserir-trigger').click();
    await paleta.waitFor({ state: 'visible' });
  };
  const quantos = (tipo) =>
    page.evaluate(async (t) => (await import('/src/lib/state/editor.svelte.ts')).editor.slide.blocks.filter((b) => b.type === t).length, tipo);
  const esperar = (tipo, total, mensagem) =>
    aguardarCondicao(
      page,
      async ([t, n]) => (await import('/src/lib/state/editor.svelte.ts')).editor.slide.blocks.filter((b) => b.type === t).length === n,
      [tipo, total],
      { mensagem },
    );

  await abrirPaleta();
  for (const nome of [/^Texto$/, /^Título$/, /^Equação$/, /^Atividade interativa$/]) {
    assert.equal(await cartaoDoTipo(todos, nome).count(), 1, `falta ${nome} na lista completa`);
  }
  const equacoes = await quantos('equacao');
  await inserirPeloCatalogo(page, cartaoDoTipo(todos, /^Equação$/));
  await esperar('equacao', equacoes + 1, 'o cartão de equação não inseriu o bloco');
  await page.keyboard.press('Escape');

  // Um tipo fora dos recentes iniciais entra pela família e passa a aparecer em "Recentes".
  await abrirPaleta();
  await paleta.getByRole('tab', { name: 'Ciência' }).click();
  const codigos = await quantos('codigo');
  await inserirPeloCatalogo(page, cartaoDoTipo(todos, /^Código$/));
  await esperar('codigo', codigos + 1, 'o tipo Código não foi inserido pela família');
  await page.keyboard.press('Escape');

  await abrirPaleta();
  const recente = cartaoDoTipo(recentes, /^Código$/);
  assert.equal(await recente.count(), 1, 'o último tipo usado deve aparecer em "Recentes"');
  await inserirPeloCatalogo(page, recente);
  await esperar('codigo', codigos + 2, 'o atalho de recente não inseriu outro bloco');
  semErros();
});

caso('B9 · duplicar em 1 clique', async ({ abrir, semErros }) => {
  const page = await abrirMesa(abrir);
  const antes = await deck(page);
  const botao = page.locator('.mesa-bar').getByRole('button', { name: /Duplicar slide/ });
  assert.equal(await botao.count(), 1, 'o rodapé da mesa precisa do botão Duplicar slide');
  await botao.click();
  await esperarSlides(page, N + 1, 'o botão de duplicar não criou o slide');
  assert.equal((await deck(page)).active, antes.active + 1, 'a cópia deve ficar logo depois do slide ativo');
  semErros();
});

caso('B9 · filtro e limpeza em 1 clique', async ({ abrir, semErros }) => {
  const page = await abrirMesa(abrir, { aberta: true });
  await page.locator('#mesa-tools-panel').getByRole('button', { name: 'Ocultos', exact: true }).click();
  await esperarNaMesa(page, 1, 'o filtro Ocultos não reduziu a mesa a 1 slide');
  assert.match(await page.locator('.mesa-search-status').innerText(), /^1\s+resultados/, 'a mesa diz quantos slides o filtro achou');
  await page.locator('#mesa-tools-panel').getByRole('button', { name: 'Limpar', exact: true }).click();
  await esperarNaMesa(page, N, 'o botão Limpar não devolveu todos os slides');
  semErros();
});

caso('B9 · Estrutura não fecha ao clicar na mesa', async ({ abrir, semErros }) => {
  const page = await abrirMesa(abrir);
  const estrutura = page.locator('.estrutura-flutuante');
  if (!(await estrutura.isVisible())) {
    await page.locator('#slide-estrutura-trigger').click();
    await estrutura.waitFor({ state: 'visible' });
  }
  await page.locator('.mesa-bar').getByRole('button', { name: /Novo slide/ }).click();
  await esperarNaMesa(page, N + 1, 'o Novo slide do rodapé não criou o slide');
  assert.equal(await estrutura.isVisible(), true, 'usar o rodapé da mesa não pode fechar a Estrutura');
  semErros();
});

async function fecharEstrutura(page) {
  const fechar = page.getByRole('button', { name: 'Fechar a estrutura' });
  if (await fechar.isVisible()) {
    await fechar.click();
    await page.locator('.estrutura-flutuante').waitFor({ state: 'hidden' });
  }
}

async function selecionarBloco(page, id) {
  // Com a Estrutura aberta o clique no palco leva o foco para a árvore e o atalho é ignorado.
  await fecharEstrutura(page);
  await page.locator(`#main-preview [data-block="${id}"]`).dispatchEvent('click');
  await aguardarCondicao(
    page,
    async (bloco) => (await import('/src/lib/state/editor.svelte.ts')).editor.selectedBlock?.blockId === bloco,
    id,
    { mensagem: `o bloco ${id} não ficou selecionado` },
  );
}

caso('B11 · Delete com bloco selecionado age no bloco, não no slide', async ({ abrir, semErros }) => {
  const page = await abrirMesa(abrir);
  await selecionarBloco(page, 'p1');
  const antes = await deck(page);
  await page.keyboard.press('Delete');
  await aguardarCondicao(
    page,
    async () => !(await import('/src/lib/state/editor.svelte.ts')).editor.slides[0].blocks.some((b) => b.id === 'p1'),
    undefined,
    { mensagem: 'o Delete não apagou o bloco selecionado' },
  );
  assert.equal((await deck(page)).slides.length, antes.slides.length, 'o Delete com bloco selecionado não pode apagar o slide');
  semErros();
});

caso('B11 · Ctrl+D com bloco selecionado age no bloco, não no slide', async ({ abrir, semErros }) => {
  const page = await abrirMesa(abrir);
  await selecionarBloco(page, 'p1');
  const antes = await deck(page);
  await page.keyboard.press('Control+d');
  await aguardarCondicao(
    page,
    async (total) => (await import('/src/lib/state/editor.svelte.ts')).editor.slides[0].blocks.length === total + 1,
    antes.slides[0].blocks.length,
    { mensagem: 'o Ctrl+D não duplicou o bloco selecionado' },
  );
  assert.equal((await deck(page)).slides.length, antes.slides.length, 'o Ctrl+D com bloco selecionado não pode duplicar o slide');
  semErros();
});

caso('menu Inserir bloco rola em tela menor e permite acessar Fundo dinâmico', async ({ abrir, semErros }) => {
  const page = await abrirMesa(abrir);
  await page.setViewportSize({ width: 1024, height: 580 });
  // Nesta largura a janela Estrutura, aberta por padrão, fica sobre o botão Inserir.
  await fecharEstrutura(page);
  await page.locator('#slide-inserir-trigger').click();
  const paleta = page.locator('.block-catalog-palette');
  await paleta.waitFor({ state: 'visible' });
  const botaoDinamico = paleta.locator('section[aria-label="Lista de blocos"] .palette-card', { hasText: 'Fundo dinâmico' });
  await botaoDinamico.waitFor({ state: 'visible' });
  const m = await paleta.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const corpo = el.querySelector('.palette-body');
    return { top: rect.top, bottom: rect.bottom, viewportHeight: window.innerHeight, scrollHeight: corpo.scrollHeight, clientHeight: corpo.clientHeight, overflowY: getComputedStyle(corpo).overflowY };
  });
  assert.ok(m.top >= 0, `paleta não deve vazar pelo topo (${m.top})`);
  assert.ok(m.bottom <= m.viewportHeight + 1, `paleta deve caber na viewport (${m.bottom} <= ${m.viewportHeight})`);
  assert.equal(m.overflowY, 'auto', 'paleta deve ter rolagem vertical');
  assert.ok(m.scrollHeight > m.clientHeight, `em tela menor a paleta deve rolar (${m.scrollHeight} > ${m.clientHeight})`);
  await botaoDinamico.scrollIntoViewIfNeeded();
  await inserirPeloCatalogo(page, botaoDinamico);
  await aguardarCondicao(
    page,
    async () => (await import('/src/lib/state/editor.svelte.ts')).editor.slides[0].blocks.some((b) => b.type === 'dinamico'),
    undefined,
    { mensagem: 'Fundo dinâmico não foi inserido pelo menu em tela menor' },
  );
  semErros();
});

caso('painel Markdown rola para o slide atual ao abrir e ao trocar de slide no filmstrip', async ({ abrir }) => {
  const page = await abrirMesa(abrir, { viewport: { width: 1280, height: 720 }, aberta: true });
  const miniaturas = page.locator('.mesa-thumb-button');
  await aguardarCondicao(page, (n) => document.querySelectorAll('.mesa-thumb-button').length === n, N, { mensagem: '12 slides no filmstrip' });
  const rolado = async (numero, condicao, mensagem) =>
    aguardarCondicao(
      page,
      ([num, { minimo, maximo }]) => {
        const ta = document.querySelector('.md-textarea');
        if (!ta) return null;
        const idx = ta.value.search(new RegExp(`Slide Marcador ${num}(?!\\d)`));
        if (idx < 0) return null;
        const linha = ta.value.slice(0, idx).split('\n').length;
        const linhaTopo = (linha - 1) * (parseFloat(getComputedStyle(ta).lineHeight) || 20);
        const visivel = linhaTopo >= ta.scrollTop && linhaTopo <= ta.scrollTop + ta.clientHeight;
        return visivel && ta.scrollTop > minimo && (maximo === null || ta.scrollTop < maximo)
          ? { scrollTop: ta.scrollTop, visivel }
          : null;
      },
      [numero, { minimo: 0, maximo: null, ...condicao }],
      { mensagem },
    );

  await miniaturas.nth(9).click();
  await aguardarCondicao(page, () => document.querySelectorAll('.mesa-thumb-button')[9].getAttribute('aria-current'), undefined, { mensagem: 'slide 10 selecionado' });
  await page.locator('#markdown-panel-trigger').click();
  await page.locator('.md-textarea').waitFor({ state: 'visible' });
  const s10 = await rolado(10, {}, 'Markdown rolado para o slide 10 ao abrir');
  assert.ok(s10.scrollTop > 200, `esperava scrollTop > 200 para slide 10, veio ${s10.scrollTop}`);
  assert.equal(s10.visivel, true);

  await page.locator('#markdown-panel-trigger').click();
  await page.locator('.md-textarea').waitFor({ state: 'detached' });
  await miniaturas.nth(11).click();
  await page.locator('#markdown-panel-trigger').click();
  await page.locator('.md-textarea').waitFor({ state: 'visible' });
  const s12 = await rolado(12, { minimo: s10.scrollTop }, 'Markdown rolado para o slide 12 ao reabrir');
  assert.ok(s12.scrollTop > s10.scrollTop, `slide 12 (${s12.scrollTop}) > slide 10 (${s10.scrollTop})`);

  await miniaturas.nth(1).click();
  const s2 = await rolado(2, { minimo: -1, maximo: s10.scrollTop }, 'Markdown rolado para o slide 2 ao clicar no filmstrip');
  assert.ok(s2.scrollTop < s10.scrollTop, `slide 2 (${s2.scrollTop}) < slide 10 (${s10.scrollTop})`);
});

caso('duplo clique no handler da mesa segue a regra dos 50%', async ({ abrir }) => {
  const page = await abrirMesa(abrir, { aberta: true });
  await page.locator('.mesa-resize').waitFor();
  const estado = () =>
    page.evaluate(() => {
      const mesa = document.querySelector('.mesa-slides'),
        h = document.querySelector('.mesa-resize');
      return {
        colapsada: mesa.classList.contains('is-collapsed'),
        altura: Math.round(document.querySelector('#mesa-body').getBoundingClientRect().height),
        minimo: 280,
        chevron: h.dataset.acao,
        max: Number(h.getAttribute('aria-valuemax')),
        valor: Number(h.getAttribute('aria-valuenow')),
      };
    });
  const arrastarPara = async (alvo) => {
    const b = await page.locator('.mesa-resize').boundingBox();
    const x = b.x + b.width / 2,
      y = b.y + b.height / 2;
    const atual = (await estado()).valor;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - (alvo - atual), { steps: 6 });
    await page.mouse.up();
    await aguardarAssentar(page, { alvo: '#mesa-body' });
  };
  const duplo = async () => {
    await page.locator('.mesa-resize').dblclick({ position: { x: 20, y: 6 } });
    await aguardarAssentar(page, { alvo: '#mesa-body' });
  };
  const max = (await estado()).max;
  await arrastarPara(200);
  let e = await estado();
  assert.ok(Math.abs(e.altura - e.minimo) <= 2, `o arrasto para baixo para na altura mínima (altura ${e.altura})`);
  assert.equal(e.chevron, 'recolher', 'abaixo de 50%: a seta aponta para baixo (recolher)');
  await duplo();
  e = await estado();
  assert.ok(e.colapsada, 'abaixo de 50%: duplo clique recolhe');
  assert.equal(e.chevron, 'expandir', 'recolhida: a seta aponta para cima (expandir)');
  await page.locator('#mesa-body').waitFor({ state: 'hidden' });
  // Recolhida, a alça some junto com a mesa: quem reabre é o botão do dock.
  await abrirMesaDeSlides(page);
  await arrastarPara(Math.round(max * 0.7));
  e = await estado();
  assert.equal(e.chevron, 'expandir', 'a partir de 50%: a seta aponta para cima (expandir)');
  await duplo();
  e = await estado();
  assert.ok(!e.colapsada && e.valor >= max - 1, 'a partir de 50%: duplo clique expande a 100%');
  assert.equal(e.chevron, 'recolher', '100%: a seta aponta para baixo (recolher)');
  await duplo();
  assert.ok((await estado()).colapsada, 'em 100%: duplo clique recolhe');
});

caso('mesa de slides: arrastar reordena o deck e a mesa mostra a mesma ordem; soltar Reveal importa', async ({ abrir, semErros }) => {
  const page = await abrirMesa(abrir, { viewport: { width: 1440, height: 960 }, aberta: true });
  const naMesa = () => page.$$eval('#filmstrip-items .mesa-item-wrap', (els) => els.map((e) => Number(e.dataset.slideId)));
  const noDeck = () => page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.slides.map((s) => s.id));
  const avancarQuadros = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const mesaAcompanhaDeck = async () => {
    await aguardarCondicao(
      page,
      async () => {
        const ids = [...document.querySelectorAll('#filmstrip-items .mesa-item-wrap')].map((el) => Number(el.dataset.slideId));
        const deck = (await import('/src/lib/state/editor.svelte.ts')).editor.slides.map((s) => s.id);
        return !document.querySelector('.filmstrip-dragging') && ids.length === deck.length && ids.every((id, i) => id === deck[i]);
      },
      undefined,
      { mensagem: 'a mesa não acompanhou a ordem do deck' },
    );
    // Espera as transições finitas do Sortable; animações infinitas de skeleton são ignoradas.
    await avancarQuadros();
    await page.evaluate(async () => {
      const animacoes = document
        .querySelector('#filmstrip-items')
        .getAnimations({ subtree: true })
        .filter((a) => Number.isFinite(a.effect?.getComputedTiming?.()?.endTime));
      await Promise.all(animacoes.map((a) => a.finished.catch(() => {})));
    });
  };
  await mesaAcompanhaDeck();
  async function arrastar(de, para) {
    const itens = page.locator('#filmstrip-items .mesa-item-wrap .mesa-thumb-button');
    const origemId = Number(await itens.nth(de).getAttribute('data-slide-id'));
    const a = await itens.nth(de).boundingBox(),
      b = await itens.nth(para).boundingBox();
    const ax = a.x + a.width / 2,
      ay = a.y + a.height / 2,
      bx = b.x + b.width * (para > de ? 0.75 : 0.25),
      by = b.y + b.height / 2;
    await page.mouse.move(ax, ay);
    await page.mouse.down();
    await page.mouse.move(bx, by, { steps: 10 });
    const indiceArrastado = async () => (await naMesa()).indexOf(origemId);
    for (let k = 0; k < 12 && (await indiceArrastado()) !== para; k++) {
      await page.mouse.move(bx + (k % 2 ? 1 : -1), by);
      await avancarQuadros();
    }
    await page.mouse.up();
    await mesaAcompanhaDeck();
  }

  const esperado = await noDeck();
  // Os índices 4 do original (último de 5 slides) viram o último da mesa: é o caso que quebrava.
  // O segundo bloco repete os gestos entre os 5 primeiros, como no original.
  const U = N - 1;
  for (const [de, para] of [[U, U - 1], [4, 3], [0, 4], [4, 0], [1, 3], [3, 1], [2, 4], [4, 2]]) {
    if (de === U) await page.locator('#filmstrip-items .mesa-item-wrap').nth(U).scrollIntoViewIfNeeded();
    else await page.locator('#filmstrip-items .mesa-item-wrap').first().scrollIntoViewIfNeeded();
    const [m] = esperado.splice(de, 1);
    esperado.splice(para, 0, m);
    await arrastar(de, para);
    assert.deepEqual(await noDeck(), esperado, `deck depois de arrastar ${de}→${para}`);
    assert.deepEqual(await naMesa(), esperado, `mesa depois de arrastar ${de}→${para}`);
  }
  const dadosSoltos = await page.evaluateHandle(() => {
    const dados = new DataTransfer();
    dados.items.add(
      new File(
        [
          `<div class="reveal"><div class="slides"><section>
        <section><h2>Gráfico Reveal</h2><svg viewBox="0 0 100 50"><rect width="100" height="50"/></svg></section>
        <section><h2>Discussão Reveal</h2><div>Texto do subslide.</div></section>
      </section></div></div>`,
        ],
        'aula.html',
        { type: 'text/html' },
      ),
    );
    return dados;
  });
  await page.locator('#filmstrip-items .filmstrip-slide').first().dispatchEvent('drop', { dataTransfer: dadosSoltos });
  await esperarSlides(page, N + 2, 'o Reveal solto não virou dois slides');
  const importados = await page.evaluate(async () =>
    JSON.parse(JSON.stringify((await import('/src/lib/state/editor.svelte.ts')).editor.slides.slice(1, 3))),
  );
  assert.equal(importados[0].blocks[0].data.titulo, 'Gráfico Reveal');
  assert.match(importados[0].blocks[1].data.imagem, /\.svg$|^data:image\/svg\+xml/);
  assert.equal(importados[1].subslide, true);
  assert.equal(importados[1].blocks[1].data.texto, 'Texto do subslide.');
  semErros();
});

caso('anotação pendente entra no desfazer da remoção do slide', async ({ abrir, semErros }) => {
  const page = await abrirMesa(abrir, { viewport: { width: 1440, height: 960 } });
  await aguardarCondicao(
    page,
    async () => (await import('/src/lib/projetos/autossave.svelte.ts')).autossave.pronto,
    undefined,
    { mensagem: 'o editor não terminou de carregar a fixture' },
  );
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const { slideNotes } = await import('/src/lib/state/slideNotes.svelte.ts');
    editor.active = 1;
    slideNotes.open();
  });
  const campo = page.locator('#slide-notes-textarea');
  await campo.waitFor();
  await campo.pressSequentially('lembrete importante');
  // Remove na hora (< 500 ms de debounce), pelo mesmo caminho dos atalhos/menu.
  const antes = await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const id = editor.slides[1].id;
    editor.removeSlides([id]);
    return { id, n: editor.slides.length };
  });
  assert.equal(antes.n, N - 1);
  await aguardarSalvo(page);
  const depois = await page.evaluate(async (id) => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    editor.desfazer();
    return { n: editor.slides.length, notes: editor.slides.find((x) => x.id === id)?.notes };
  }, antes.id);
  assert.equal(depois.n, N);
  assert.equal(depois.notes, 'lembrete importante');
  semErros();
});

caso('dock: quadriculado do palco por baixo, mesa acima da Estrutura e número do slide editável', async ({ abrir, semErros }) => {
  const page = await abrirMesa(abrir);
  const fundo = await page.evaluate(() => {
    const barra = document.querySelector('.mesa-bar').getBoundingClientRect();
    // Ao lado do dock, na mesma altura: o primeiro elemento pintado tem de ser o do quadriculado.
    let el = document.elementFromPoint(barra.left - 20, barra.top + barra.height / 2);
    while (el && getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(el).backgroundImage === 'none') el = el.parentElement;
    const area = el.getBoundingClientRect();
    return { imagem: getComputedStyle(el).backgroundImage, cobreOPalco: area.top <= document.querySelector('.composition-stage').getBoundingClientRect().top, base: area.bottom - innerHeight };
  });
  assert.match(fundo.imagem, /linear-gradient/, 'o quadriculado precisa continuar atrás do dock');
  assert.ok(fundo.cobreOPalco && Math.abs(fundo.base) <= 1, 'palco e dock dividem um fundo só, até a base da tela');

  const estrutura = page.locator('.estrutura-flutuante');
  if (!(await estrutura.isVisible())) await page.locator('#slide-estrutura-trigger').click();
  await estrutura.waitFor({ state: 'visible' });
  await page.locator('#file-menu-trigger').click();
  await page.locator('#export-pdf-trigger').hover({ timeout: 3000 }); // o menu Arquivo passa à frente da Estrutura
  await page.keyboard.press('Escape');
  await abrirMesaDeSlides(page);
  const busca = page.locator('.mesa-search input');
  await busca.click({ timeout: 3000 });
  await page.keyboard.press('Escape');
  await page.locator('#mesa-body').waitFor({ state: 'hidden' });

  const numero = page.locator('.mesa-page-number input');
  await numero.fill('7');
  await numero.press('Enter');
  await aguardarCondicao(page, async () => (await import('/src/lib/state/editor.svelte.ts')).editor.active === 6, undefined, { mensagem: 'o número do dock não levou ao slide 7' });
  await numero.fill('99');
  await numero.press('Enter');
  await aguardarCondicao(page, (n) => document.querySelector('.mesa-page-number input').value === String(n) || document.querySelector('.mesa-page-number input').value === '7', N, { mensagem: 'número fora do deck não foi corrigido' });
  semErros();
});
