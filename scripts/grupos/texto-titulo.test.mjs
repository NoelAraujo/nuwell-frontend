// MEMÓRIA: execute via `npm test -- scripts/grupos/<este arquivo>` (teto de 4 GiB).
// Casos agrupados de: titulo, caixa-encaixe-titulo, codigo-rodape. Uma página e um deck; um slide por cenário.
// Difere do original: sai o modo de edição antes de abrir o estúdio e o botão da pílula é "Unir".
import test from 'node:test';
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { criarGrupo, assert, aguardarCondicao, aguardarFontes } from './grupo.mjs';
import { abrirLimpo } from './texto-comum.mjs';

const TITULO = 'Título original';
const SUBTITULO = 'Subtítulo de teste';
const slide = { categoria: 'TESTE', rodape: '', cantosRetos: false };
const vazio = (i) => ({ d: slide, blocos: [{ i, T: 'texto', d: { texto: 'base' } }] });
// `titulo` é o primeiro: o caso reabre o arquivo inteiro e volta ao primeiro slide.
const grupo = criarGrupo('texto-titulo', {
  titulo: {
    d: slide,
    g: { base: 'bento-tower', colunas: [1], linhas: [1, 1], areas: [['title'], ['intro']] },
    blocos: [
      { i: 'title', T: 'titulo', d: { titulo: TITULO, subtitulo: SUBTITULO } },
      { i: 'intro', T: 'texto', d: { texto: 'Parágrafo de teste para o estúdio do título.' } },
    ],
  },
  caixas: vazio('basecaixas'),
  codigo: vazio('basecodigo'),
});

async function waitFor(fn, label, timeout = 8000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
      last = value;
    } catch (error) {
      last = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error(`${label} (último valor: ${String(last)})`);
}

test('título integrado: seleção, rich NDJSON, cancelar e histórico', { timeout: 120000 }, async () => {
  const page = await abrirLimpo(grupo, 'titulo');
  await page.locator('#main-preview [data-block="title"]').waitFor();
  const state = () =>
    page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.paraNDJSON();
    });
  const open = async () => {
    await page.locator('#main-preview [data-block="title"]').click();
    const toolbar = page.locator('.block-quick-pill');
    await toolbar.waitFor({ state: 'visible' });
    await toolbar.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
    await page.locator('.titulo-editor [data-text="title"]').waitFor();
  };
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    editor.slide.blocks.find((b) => b.id === 'title').data.subtitulo = '';
  });
  // Clique simples seleciona; duplo clique edita. O lápis conclui sem perder o subtítulo.
  await page.locator('#main-preview [data-block="title"]').click();
  assert.equal(
    await page.locator('#main-preview [data-inline-field="subtitulo"]').count(),
    0,
    'clique simples não entra em edição',
  );
  await page.locator('#main-preview [data-block="title"]').dblclick();
  const inlineSubtitle = page.locator('#main-preview [data-inline-field="subtitulo"]');
  await inlineSubtitle.fill('Subtítulo digitado no palco');
  await page.locator('.slide-edit-trigger').click();
  await waitFor(
    async () => (await state()).includes('Subtítulo digitado no palco'),
    'salvar subtítulo ao concluir pelo lápis',
  );
  assert.equal(
    (await page.locator('#main-preview [data-block="title"] > p').innerText()).replaceAll('\u00AD', ''),
    'Subtítulo digitado no palco',
  );
  assert.equal(await page.locator('#main-preview [data-block="title"] > p').isVisible(), true);
  await page.keyboard.press('Control+z');
  await page.evaluate(async (value) => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    editor.slide.blocks.find((b) => b.id === 'title').data.subtitulo = value;
  }, SUBTITULO);
  const originalBlocks = await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const original = JSON.parse(JSON.stringify(editor.slide.blocks));
    editor.slide.blocks[1] = { id: 'intro', type: 'equacao', data: { latex: 'y=x', legenda: '' } };
    return original;
  });
  for (const caption of ['Legenda sem duplicação', 'Legenda atualizada']) {
    await page.keyboard.press('Escape'); // fecha o menu "Figuras desta equação" (popover manual) aberto pela iteração anterior
    await page.locator('#main-preview [data-block="intro"]').dblclick({ position: { x: 40, y: 40 } }); // longe das alças de redimensionar dos cantos
    await page.locator('#main-preview [data-inline-field="legenda"]').fill(caption);
    await page.locator('.slide-edit-trigger').click();
    assert.equal(
      (await page.locator('#main-preview [data-block="intro"] > p').innerText()).replace(/\u00ad/g, ''),
      caption,
    );
    const savedCaption = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.slide.blocks.find((block) => block.id === 'intro').data.legenda;
    });
    assert.equal(savedCaption, caption, 'legenda é salva uma única vez, sem repetir o texto');
  }
  await page.evaluate(async (blocks) => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    editor.slide.blocks = blocks;
  }, originalBlocks);
  const studio = page.locator('dialog[data-janela="block-title-studio"]');
  const field = studio.locator('[data-text="title"]');
  const select = async (start, end) => {
    await field.evaluate(
      (el, { start, end }) => {
        el.focus();
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const nodes = [];
        let offset = 0,
          node;
        while ((node = walker.nextNode())) {
          nodes.push({ node, start: offset, end: offset + node.length });
          offset += node.length;
        }
        const a = nodes.find((n) => n.end >= start),
          b = nodes.find((n) => n.end >= end);
        const range = document.createRange();
        range.setStart(a.node, start - a.start);
        range.setEnd(b.node, end - b.start);
        const s = window.getSelection();
        s.removeAllRanges();
        s.addRange(range);
        document.dispatchEvent(new Event('selectionchange'));
      },
      { start, end },
    );
    await studio.locator('.selection-bar').waitFor({ state: 'visible' });
  };
  // O laço das legendas termina com o modo de edição ligado (clicar no título edita no palco, sem pílula).
  while (await page.locator('#slide-edit-trigger[aria-pressed=true]').count())
    await page.locator('#slide-edit-trigger').click();
  const original = await state();
  await open();
  await field.fill('Teste editado 😀');
  await select(0, 5);
  await studio.locator('.selection-bar [data-mark="bold"]').click();
  await studio.locator('.selection-bar [data-mark="superscript"]').click();
  await select(6, 13);
  await studio.locator('[data-selection-highlight]').evaluate((el) => {
    el.value = '#ffff00';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await studio.locator('[data-action="cancel"]').click();
  await studio.waitFor({ state: 'hidden' });
  assert.equal(await state(), original);
  await open();
  await field.fill('Teste editado 😀');
  await select(0, 5);
  await studio.locator('.selection-bar [data-mark="bold"]').click();
  await studio.locator('.selection-bar [data-mark="superscript"]').click();
  await studio.locator('[data-selection-color]').evaluate((el) => {
    el.value = '#ff0000';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await select(6, 13);
  await studio.locator('[data-selection-highlight]').evaluate((el) => {
    el.value = '#ffff00';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await studio.locator('button[data-view="slide"]').click();
  await studio.locator('.real-slide-preview .deck-slide').waitFor({ state: 'visible' });
  await studio.locator('button[data-view="block"]').click();
  await studio.locator('[data-action="apply"]').click();
  await studio.waitFor({ state: 'hidden' });
  const saved = await state(),
    record = saved
      .trim()
      .split('\n')
      .map(JSON.parse)
      .find((r) => r.i === 'title');
  assert.ok(Array.isArray(record.d.titulo));
  assert.equal(record.d.titulo[0].a.bold, true);
  assert.equal(record.d.titulo[0].a.script, 'super');
  assert.equal(record.d.titulo[0].a.color, '#ff0000');
  assert.ok(record.d.titulo.some((r) => r?.a?.highlight === '#ffff00'));
  assert.equal(record.d.formatacao, undefined);
  const styled = page.locator('#main-preview [data-block="title"] .titulo-texto>span').first();
  assert.equal(await styled.evaluate((el) => getComputedStyle(el).color), 'rgb(255, 0, 0)');
  assert.equal(await styled.evaluate((el) => getComputedStyle(el).verticalAlign), 'super');
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    editor.desfazer();
  });
  assert.equal(await state(), original);
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    editor.refazer();
  });
  assert.equal(await state(), saved);
  // Source edits feed the visual renderer through the production reader.
  const updated = saved.trim().split('\n').map(JSON.parse);
  updated.find((r) => r.i === 'title').d.titulo[0].a.color = '#0000ff';
  const edited = updated.map(JSON.stringify).join('\n') + '\n';
  await page.evaluate(async (text) => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const r = editor.abrirNDJSON(text);
    if (!r.ok) throw Error(r.erro);
  }, edited);
  assert.equal(await styled.evaluate((el) => getComputedStyle(el).color), 'rgb(0, 0, 255)');
  await waitFor(async () => {
    const file = await readFile(grupo.arquivo, 'utf8');
    return file.includes('#0000ff');
  }, 'arquivo salvo');
  await grupo.recarregar();
  await page.locator('#main-preview [data-block="title"] .titulo-texto>span').first().waitFor();
  assert.match(await state(), /#0000ff/, 'a cor sobrevive à recarga');
  await open();
  await studio.getByRole('button', { name: 'Todas as opções', exact: true }).click();
  assert.equal(await studio.locator('details[open]').count(), 0);
  await studio.locator('summary').filter({ hasText: 'Disposição' }).click();
  await page.setViewportSize({ width: 700, height: 900 });
  await studio.locator('[data-action="cancel"]').click();
  await studio.waitFor({ state: 'hidden' });
  // Duas equações vizinhas se tornam um aligned, em um gesto desfazível.
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    editor.slides = [
      {
        ...editor.slide,
        blocks: [
          { id: 'eq-a', type: 'equacao', data: { latex: 'y=1/t', legenda: 'Primeira' } },
          { id: 'eq-b', type: 'equacao', data: { latex: 'z=t^2', legenda: 'Segunda' } },
        ],
        grid: { colunas: [1], linhas: [1, 1], areas: [['eq-a'], ['eq-b']], rolagem: true },
      },
    ];
    editor.active = 0;
  });
  await page.locator('#main-preview [data-block="eq-a"]').click({ position: { x: 20, y: 10 } });
  await page.locator('.block-quick-pill').getByRole('button', { name: 'Unir', exact: true }).click();
  await page.getByRole('menuitem', { name: 'z=t^2', exact: true }).click();
  await waitFor(async () => {
    const text = await state();
    return text.includes('aligned') && !text.includes('"i":"eq-b"');
  }, 'unir equações no NDJSON');
  assert.equal(await page.locator('#main-preview [data-block="eq-b"]').count(), 0);
  await page.keyboard.press('Control+z');
  await waitFor(
    async () => (await page.locator('#main-preview [data-block="eq-b"]').count()) === 1,
    'desfazer restaura a segunda equação',
  );
  assert.deepEqual(grupo.erros, []);
});

// Por caixa: o título cabe inteiro (sem reticências) e o tamanho real da letra do corpo.
const MEDIR = `(sel) => [...document.querySelectorAll(sel + ' .d-box')].map((caixa) => {
  const h2 = caixa.querySelector('h2');
  const corpo = caixa.querySelector('.caixa-corpo');
  const letra = (el) => parseFloat(getComputedStyle(el).fontSize) * Number(getComputedStyle(el).zoom || 1);
  const recortados = [h2, ...h2.querySelectorAll('*')].filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible');
  return { titulo: h2.textContent.trim(), cortado: recortados.length > 0, letraTitulo: letra(h2), letraCorpo: letra(corpo) };
})`;

function conferir(caixas, onde) {
  assert.equal(caixas.length, 3, `${onde}: três caixas`);
  for (const caixa of caixas) assert.equal(caixa.cortado, false, `${onde}: título "${caixa.titulo}" cortado`);
  const corpos = caixas.map((c) => c.letraCorpo);
  assert.ok(
    Math.max(...corpos) - Math.min(...corpos) < 1,
    `${onde}: corpo com tamanhos diferentes ${corpos.join(', ')}`,
  );
  // O título longo encolhe sozinho; o corpo não acompanha a saturação do título.
  assert.ok(caixas[2].letraTitulo < caixas[0].letraTitulo, `${onde}: título longo deveria saturar antes`);
}

/** Espera as medidas das caixas pararem de mudar (o encaixe do título assenta em alguns quadros). */
const caixasEstaveis = (page) =>
  aguardarCondicao(
    page,
    (medir) =>
      new Promise((resolve) => {
        let anterior = '';
        let iguais = 0;
        let quadros = 0;
        const passo = () => {
          const atual = JSON.stringify(eval(medir)('.main-preview'));
          iguais = atual !== '[]' && atual === anterior ? iguais + 1 : 0;
          anterior = atual;
          if (iguais >= 15 || ++quadros > 300) return resolve(iguais >= 15);
          requestAnimationFrame(passo);
        };
        document.fonts.ready.then(() => requestAnimationFrame(passo));
      }),
    MEDIR,
    { mensagem: 'as caixas não assentaram' },
  );

test('caixas: título satura para caber, corpo igual nas três (editor)', { timeout: 60000 }, async () => {
  const page = await abrirLimpo(grupo, 'caixas', { viewport: { width: 1440, height: 900 } });
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    (await import('/src/lib/zoom/contentScale.svelte.ts')).contentScale.set(2.7);
    const caixa = (id, titulo) => ({ id, type: 'caixa', data: { titulo, texto: 'Texto curto da caixa.' } });
    editor.slides = [
      {
        id: 301,
        layout: 'center',
        square: false,
        category: '',
        number: '',
        footer: '',
        blocks: [caixa('a', 'Modelo Digital'), caixa('b', 'Sombra Digital'), caixa('c', 'Gêmeo Perfeito Integrado')],
        grid: { base: 'stack', colunas: [1, 1, 1], linhas: [1], areas: [['a', 'b', 'c']] },
      },
    ];
    editor.selectSlide(0);
  });
  await caixasEstaveis(page);
  conferir(await page.evaluate(`(${MEDIR})('.main-preview')`), 'editor');
  assert.deepEqual(grupo.erros, []);
});

test('caixas: o HTML exportado mantém o encaixe ao mudar o zoom', { timeout: 90_000 }, async () => {
  const page = await abrirLimpo(grupo, 'caixas');
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    (await import('/src/lib/zoom/contentScale.svelte.ts')).contentScale.set(2.7);
    const caixa = (id, titulo) => ({ id, type: 'caixa', data: { titulo, texto: 'Texto curto da caixa.' } });
    editor.slides = [
      {
        id: 301,
        layout: 'center',
        square: false,
        category: '',
        number: '',
        footer: '',
        blocks: [caixa('a', 'Modelo Digital'), caixa('b', 'Sombra Digital'), caixa('c', 'Gêmeo Perfeito Integrado')],
        grid: { base: 'stack', colunas: [1, 1, 1], linhas: [1], areas: [['a', 'b', 'c']] },
      },
    ];
    editor.selectSlide(0);
  });
  await page.waitForTimeout(1500);
  conferir(await page.evaluate(`(${MEDIR})('.main-preview')`), 'editor');

  await page.locator('#file-menu-trigger').click();
  await page.getByRole('menuitem', { name: /Gerar HTML/ }).click();
  const baixa = page.waitForEvent('download', { timeout: 40_000 });
  await page.locator('.html-export-dialog button[type=submit]').click();
  const arquivo = join(dirname(grupo.arquivo), 'caixa.html');
  await (await baixa).saveAs(arquivo);

  const html = await page.context().browser().newPage();
  await html.goto('file://' + arquivo, { waitUntil: 'load' });
  await html.waitForTimeout(600);
  await html.evaluate(() =>
    document.querySelectorAll('[data-fragment-index]').forEach((e) => e.setAttribute('data-fragment-state', 'past')),
  );
  conferir(await html.evaluate(`(${MEDIR})('.is-active')`), 'HTML a 270%');

  // O player reencaixa os blocos quando o zoom muda, para cima e para baixo.
  for (const zoom of ['400', '120']) {
    await html.locator('#nw-zoom-input').fill(zoom);
    await html.locator('#nw-zoom-input').dispatchEvent('input');
    await html.waitForTimeout(400);
    conferir(await html.evaluate(`(${MEDIR})('.is-active')`), `HTML a ${zoom}%`);
  }
  await html.close();
});

const TAMANHOS = [
  { largura: 1280, altura: 720 },
  { largura: 1440, altura: 900 },
  { largura: 1920, altura: 1080 },
];
const SLIDE_CODIGO = 7;
const TOLERANCIA = 1.5;

/** Espera o layout do slide parar de mudar por cinco quadros (as animações de esqueleto não alteram a caixa). */
const estabilizar = (page, seletor) =>
  page.evaluate(
    (alvo) =>
      new Promise((resolve) => {
        let anterior = '';
        let iguais = 0;
        let quadros = 0;
        const medir = () => {
          const el = document.querySelector(alvo);
          const bloco = el?.querySelector('[data-block="cod-periodos"]');
          return `${el?.getBoundingClientRect().height}|${bloco?.getBoundingClientRect().top}|${bloco?.getBoundingClientRect().height}`;
        };
        const passo = () => {
          const atual = medir();
          iguais = atual !== 'undefined|undefined|undefined' && atual === anterior ? iguais + 1 : 0;
          anterior = atual;
          quadros += 1;
          if (iguais >= 5 || quadros > 180) return resolve(iguais >= 5);
          requestAnimationFrame(passo);
        };
        requestAnimationFrame(passo);
      }),
    seletor,
  );

test('bloco de código não invade o rodapé no editor e na apresentação', { timeout: 120000 }, async () => {
  const page = await abrirLimpo(grupo, 'codigo', { viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(20000);
  // O Tour do Nuwell vai inteiro para um projeto irmão (o cabeçalho dele muda a proporção do slide).
  const origem = 'examples/tour-nuwell';
  const pasta = `${dirname(grupo.arquivo)}-tour`;
  await mkdir(join(pasta, 'imagens'), { recursive: true });
  for (const nome of await readdir(join(origem, 'imagens')))
    await writeFile(join(pasta, 'imagens', nome), await readFile(join(origem, 'imagens', nome)));
  await writeFile(join(pasta, 'deck.ndjson'), await readFile(join(origem, 'deck.ndjson')));
  assert.ok(
    await page.evaluate(
      async (nome) => (await import('/src/lib/projetos/autossave.svelte.ts')).autossave.abrirProjetoExistente(nome),
      basename(pasta),
    ),
    'o tour não abriu',
  );
  await page.locator('.mesa-thumb-button').nth(SLIDE_CODIGO).waitFor({ state: 'attached' });
  try {
    // Rótulos (cabeçalho e rodapé) vêm ocultos por padrão: liga para haver rodapé a invadir.
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.showSlideLabels = true;
    });

    const medir = (raiz) =>
      page.evaluate((seletor) => {
        const slide = document.querySelector(seletor);
        if (!slide) return null;
        const bloco = slide.querySelector('[data-block="cod-periodos"]');
        const rodape = slide.querySelector('.deck-footer');
        const conteudo = slide.querySelector('.deck-content');
        const pre = slide.querySelector('.deck-code-renderer');
        const linhas = [...slide.querySelectorAll('.deck-code-line')];
        const ret = (el) => (el ? el.getBoundingClientRect() : null);
        const br = ret(bloco);
        const rr = ret(rodape);
        const cr = ret(conteudo);
        const pr = ret(pre);
        const ultima = linhas.length ? ret(linhas[linhas.length - 1]) : null;
        return {
          slide: ret(slide),
          bloco: br && { top: br.top, bottom: br.bottom, height: br.height },
          rodape: rr && { top: rr.top, bottom: rr.bottom },
          conteudo: cr && {
            top: cr.top,
            bottom: cr.bottom,
            clientH: conteudo.clientHeight,
            scrollH: conteudo.scrollHeight,
            rolagem: conteudo.hasAttribute('data-rolagem'),
          },
          pre: pr && { top: pr.top, bottom: pr.bottom, clientH: pre.clientHeight, scrollH: pre.scrollHeight },
          linhas: linhas.length,
          ultimaLinha: ultima && { top: ultima.top, bottom: ultima.bottom },
        };
      }, raiz);

    /** Rola o código até o fim e devolve onde a última linha ficou. */
    const rolarCodigoAteOFim = (raiz) =>
      page.evaluate((seletor) => {
        const slide = document.querySelector(seletor);
        const pre = slide.querySelector('.deck-code-renderer');
        pre.scrollTop = pre.scrollHeight;
        const linhas = [...slide.querySelectorAll('.deck-code-line')];
        const ultima = linhas[linhas.length - 1].getBoundingClientRect();
        const bloco = slide.querySelector('[data-block="cod-periodos"]').getBoundingClientRect();
        return { ultimaFim: ultima.bottom, blocoFim: bloco.bottom, scrollTop: pre.scrollTop };
      }, raiz);

    const verificar = async (rotulo, m, seletor) => {
      assert.ok(m, `${rotulo}: slide de código não encontrado`);
      assert.ok(m.rodape, `${rotulo}: rodapé não encontrado`);
      assert.ok(m.ultimaLinha, `${rotulo}: nenhuma linha de código renderizada`);
      assert.ok(
        m.bloco.bottom <= m.rodape.top + TOLERANCIA,
        `${rotulo}: o bloco de código termina em ${m.bloco.bottom.toFixed(1)} e invade o rodapé que começa em ${m.rodape.top.toFixed(1)} (${JSON.stringify(m)})`,
      );
      if (m.ultimaLinha.bottom > m.bloco.bottom + TOLERANCIA) {
        assert.ok(
          m.pre && m.pre.scrollH > m.pre.clientH + 1,
          `${rotulo}: a última linha ficou fora do bloco sem rolagem interna (${JSON.stringify(m)})`,
        );
        const fim = await rolarCodigoAteOFim(seletor);
        assert.ok(
          fim.ultimaFim <= fim.blocoFim + TOLERANCIA,
          `${rotulo}: rolando o código até o fim a última linha termina em ${fim.ultimaFim.toFixed(1)}, além do bloco (${fim.blocoFim.toFixed(1)})`,
        );
      }
    };

    const selecionar = async () => {
      await page.locator('.mesa-thumb-button').nth(SLIDE_CODIGO).dispatchEvent('click');
      await aguardarCondicao(
        page,
        async (i) => (await import('/src/lib/state/editor.svelte.ts')).editor.active === i,
        SLIDE_CODIGO,
        { mensagem: 'o palco não selecionou o slide do código' },
      );
      await aguardarFontes(page);
      await aguardarCondicao(page, () => !document.querySelector('#main-preview [data-skeleton]'), undefined, {
        mensagem: 'o palco continuou no esqueleto de carregamento',
      });
      await aguardarCondicao(
        page,
        () =>
          !document.querySelector('.composition-stage.is-transferindo-slide') &&
          !document.querySelector('#main-preview .is-entering, #main-preview .is-leaving'),
        undefined,
        { mensagem: 'a transição de entrada do slide não terminou' },
      );
      await estabilizar(page, '.main-preview .deck-slide');
    };

    for (const { largura, altura } of TAMANHOS) {
      await page.setViewportSize({ width: largura, height: altura });
      await selecionar();
      const editor = await medir('.main-preview .deck-slide');
      await verificar(`editor ${largura}x${altura}`, editor, '.main-preview .deck-slide');

      // A escala de conteúdo aumenta a altura do código: o limite ao rodapé tem de acompanhar.
      if (largura === 1440) {
        await page.evaluate(async () => {
          const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
          contentScale.set(2);
        });
        await estabilizar(page, '.main-preview .deck-slide');
        await verificar(
          'editor 1440x900 · escala 200%',
          await medir('.main-preview .deck-slide'),
          '.main-preview .deck-slide',
        );
        await page.evaluate(async () => {
          const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
          contentScale.set(1);
        });
        await estabilizar(page, '.main-preview .deck-slide');
      }

      await page.locator('#present-trigger').click();
      await page.locator('#presentation-dialog[open]').waitFor();
      await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
      await page.locator('#presentation-dialog .present-rendered-slide').waitFor();
      await aguardarFontes(page);
      await aguardarCondicao(page, () => !document.querySelector('#presentation-dialog [data-skeleton]'), undefined, {
        mensagem: 'a apresentação continuou no esqueleto de carregamento',
      });
      await estabilizar(page, '#presentation-dialog .present-rendered-slide');
      const apresentacao = await medir('#presentation-dialog .present-rendered-slide');
      await verificar(
        `apresentação ${largura}x${altura}`,
        apresentacao,
        '#presentation-dialog .present-rendered-slide',
      );

      await page.keyboard.press('Escape');
      await page.locator('#presentation-dialog').waitFor({ state: 'hidden' });
      await page.waitForFunction(() => !document.fullscreenElement);
    }

    assert.deepEqual(grupo.erros, [], `erros de página: ${grupo.erros.join(' | ')}`);
  } finally {
    if (await page.locator('#presentation-dialog[open]').count()) {
      await page.keyboard.press('Escape');
      await page.locator('#presentation-dialog').waitFor({ state: 'hidden' });
    }
  }
});
