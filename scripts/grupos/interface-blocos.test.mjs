/**
 * Interface de blocos: barra contextual, foco, aparência global, árvore traduzida, "Sobre" e os
 * componentes do pente fino. Um slide por cenário.
 * Origem: block-tools, blockToolsFoco, aparencia-blocos, i18n-tipos-bloco, sobre-versao,
 * pente-fino-componentes (scripts/*-browser.test.mjs).
 */
import { readFileSync } from 'node:fs';
import { aguardarAssentar } from '../lib/aguardar.mjs';
import { criarGrupoDeInterface, assert, aguardarCondicao, ndjson } from './interface-base.mjs';

const versao = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;

const tipos = [
  { id: 'tl', tipo: 'timeline', dados: { eventos: [] }, en: 'Timeline', pt: 'Linha do tempo', resumoEn: 'Timeline without events', resumoPt: 'Linha do tempo sem eventos' },
  { id: 'vd', tipo: 'video', dados: { url: '' }, en: 'Video', pt: 'Vídeo', resumoEn: 'Video', resumoPt: 'Vídeo' },
  { id: 'rl', tipo: 'relogio', dados: { modo: 'cronometro', duracaoSegundos: 300 }, en: 'Timer', pt: 'Cronômetro', resumoEn: 'Timer', resumoPt: 'Cronômetro' },
];
const rotulado = { categoria: 'TESTE', rodape: '', cantosRetos: false };
const empilhado = (ids) => ({ base: 'coluna', colunas: [1], linhas: ids.map(() => 1), areas: ids.map((i) => [i]), rolagem: true });

const { caso } = criarGrupoDeInterface('interface-blocos', {
  barra: {
    d: rotulado,
    g: empilhado(['title', 'intro']),
    blocos: [
      { i: 'title', T: 'titulo', d: { titulo: 'Título original', subtitulo: 'Subtítulo de teste' } },
      { i: 'intro', T: 'texto', d: { texto: 'Parágrafo de teste para a barra contextual.' } },
    ],
  },
  foco: {
    d: rotulado,
    g: empilhado(['eq-a', 'eq-b']),
    blocos: [
      { i: 'eq-a', T: 'equacao', d: { latex: 'y=1/x', legenda: 'Primeira' } },
      { i: 'eq-b', T: 'equacao', d: { latex: 'z=x+1', legenda: 'Segunda' } },
    ],
  },
  aparencia: {
    d: { categoria: 'Blocos' },
    g: { base: 'coluna', areas: [['a', 'b']], linhas: [1], colunas: [1, 1] },
    blocos: [
      { i: 'a', T: 'texto', d: { texto: 'Bloco A' } },
      { i: 'b', T: 'texto', d: { texto: 'Bloco B' } },
    ],
  },
  i18n: {
    d: { categoria: 'TESTE', rodape: '' },
    g: empilhado(tipos.map((t) => t.id)),
    blocos: tipos.map((t) => ({ i: t.id, T: t.tipo, d: t.dados })),
  },
  sobre: {
    d: { categoria: 'A' },
    g: { base: 'center', colunas: [1], linhas: [1], areas: [['sb']] },
    blocos: [{ i: 'sb', T: 'titulo', d: { titulo: 'Olá' } }],
  },
  pente: {
    d: { categoria: 'TESTE', rodape: 'rodape', cantosRetos: false },
    g: empilhado(['eq-p']),
    blocos: [{ i: 'eq-p', T: 'equacao', d: { latex: 'y=1/x', legenda: 'Equação' } }],
  },
});

caso('barra contextual: ações, editar, duplicar, excluir, trocar tipo, foco e posicionamento', async ({ abrir, semErros }) => {
  const page = await abrir('barra');
  // Só os blocos do slide do cenário: o deck do grupo tem outros slides.
  const deck = async () => {
    const texto = await ndjson(page);
    const linhas = texto.trim().split('\n').map((l) => JSON.parse(l));
    const inicio = linhas.findIndex((l) => l.i === 's0000001');
    const fim = linhas.findIndex((l, n) => n > inicio && l.T === 'slide');
    const slide = linhas[inicio];
    const blocks = linhas.slice(inicio + 1, fim < 0 ? undefined : fim).filter((l) => l.i);
    return { texto, slide, blocks, ids: blocks.map((b) => b.i), areas: slide.g.areas.flat().filter((n) => n !== '.') };
  };
  const esperarTexto = (texto, mensagem) =>
    aguardarCondicao(
      page,
      async (t) => (await import('/src/lib/state/editor.svelte.ts')).editor.paraNDJSON() === t,
      texto,
      { mensagem },
    );
  const esperarIds = async (ids, mensagem) => {
    const fim = Date.now() + 6000;
    for (;;) {
      const estado = await deck();
      if (estado.ids.join() === ids.join()) return estado;
      assert.ok(Date.now() < fim, `${mensagem}: ${estado.ids}`);
      await aguardarAssentar(page);
    }
  };
  const toolbar = page.locator('.block-quick-pill');
  const abrirBarra = async (id = 'title') => {
    // Clique sem hit-testing: a Estrutura e o botão de inserir podem cobrir o bloco em telas estreitas.
    await page.locator(`#main-preview [data-block="${id}"]`).dispatchEvent('click');
    await toolbar.waitFor({ state: 'visible' });
  };
  const rectDentroDaViewport = async () => {
    const rect = await toolbar.boundingBox();
    const viewport = page.viewportSize();
    assert.ok(rect, 'a barra precisa ter caixa');
    assert.ok(rect.x >= 0, `left ${rect.x} < 0`);
    assert.ok(rect.x + rect.width <= viewport.width + 0.5, `right ${rect.x + rect.width} > ${viewport.width}`);
    assert.ok(rect.y >= 0, `top ${rect.y} < 0`);
    assert.ok(rect.y + rect.height <= viewport.height + 0.5, `bottom ${rect.y + rect.height} > ${viewport.height}`);
  };
  const antes = await deck();

  // 1. Ações da pílula.
  await abrirBarra('title');
  const labels = await toolbar
    .locator('button')
    .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? e.textContent.trim()));
  assert.deepEqual(labels, ['Título', 'Cor', 'Dividir verticalmente', 'Dividir horizontalmente', 'Fixar livre', 'Configurar bloco', 'Duplicar bloco', 'Excluir bloco']);
  assert.equal(await toolbar.locator('select').count(), 0, 'a barra de título não pode ter seletor');

  // 2. A estrutura organiza os blocos; a barra contextual edita no próprio slide.
  assert.equal(
    await page.locator('.estrutura button[aria-label^="Editar conteúdo"], .estrutura button[aria-label^="Edit content"]').count(),
    0,
  );
  await page.keyboard.press('Enter');
  const campoTitulo = page.locator('#main-preview [data-block="title"] [data-inline-field="titulo"]');
  await campoTitulo.waitFor({ state: 'visible' });
  assert.equal(await campoTitulo.getAttribute('contenteditable'), 'plaintext-only');
  assert.equal(await campoTitulo.innerText(), 'Título original');
  assert.equal(await page.locator('dialog[open]').count(), 0, 'editar no palco não abre modal de conteúdo');
  await toolbar.getByRole('button', { name: 'Concluir', exact: true }).click();
  assert.equal(await ndjson(page), antes.texto, 'entrar e sair da edição não altera o NDJSON');

  // 3. Duplicar cria um bloco novo, reancora a barra e o desfazer restaura.
  await abrirBarra('title');
  await toolbar.getByRole('button', { name: 'Duplicar bloco', exact: true }).click();
  const duplicado = await esperarIds(['title', 'title-2', 'intro'], 'duplicar cria title-2');
  assert.deepEqual(duplicado.ids, ['title', 'title-2', 'intro']);
  await toolbar.waitFor({ state: 'visible' });
  await aguardarAssentar(page, { alvo: '.block-quick-pill' });
  const caixaBarra = await toolbar.boundingBox();
  const caixaDuplicado = await page.locator('#main-preview [data-block="title-2"]').boundingBox();
  assert.ok(caixaBarra && caixaDuplicado, 'barra e cópia precisam estar no DOM');
  const acima = Math.abs(caixaBarra.y + caixaBarra.height - caixaDuplicado.y) <= 24;
  const abaixo = Math.abs(caixaBarra.y - (caixaDuplicado.y + caixaDuplicado.height)) <= 24;
  const alinhada = (cx) => cx.x < caixaDuplicado.x + caixaDuplicado.width && cx.x + cx.width > caixaDuplicado.x;
  assert.ok((acima || abaixo) && alinhada(caixaBarra), 'a barra deve reancorar no bloco duplicado');
  await page.keyboard.press('Control+z');
  await esperarTexto(antes.texto, 'desfazer a duplicação');

  // 4. Excluir com a Estrutura aberta remove do NDJSON e da grade; desfazer restaura.
  await page.locator('#slide-estrutura-trigger').click();
  await abrirBarra('title');
  await toolbar.getByRole('button', { name: 'Excluir bloco', exact: true }).click();
  const removido = await esperarIds(['intro'], 'excluir o título');
  assert.ok(!removido.ids.includes('title'));
  assert.equal(await page.locator('#main-preview [data-block="title"]').count(), 0);
  assert.equal(await page.locator('#main-preview .deck-content > [data-block]:not([hidden])').count(), 1);
  await page.keyboard.press('Control+z');
  await esperarTexto(antes.texto, 'desfazer a exclusão');
  assert.equal(await page.locator('#main-preview [data-block="title"]').count(), 1);

  // 5. O botão de tipo abre o catálogo ancorado; Esc fecha.
  await abrirBarra('title');
  await toolbar.getByRole('button', { name: 'Título', exact: true }).click();
  const paleta = page.locator('.block-catalog-palette');
  await paleta.waitFor({ state: 'visible' });
  const caixaPaleta = await paleta.boundingBox();
  assert.ok(caixaPaleta && caixaPaleta.width > 0 && caixaPaleta.height > 0);
  await page.keyboard.press('Escape');
  await paleta.waitFor({ state: 'hidden' });

  // 6. Cancelar restaura o conteúdo do bloco antes de entrar na edição.
  await abrirBarra('title');
  await page.keyboard.press('Enter');
  await campoTitulo.fill('Rascunho para descartar');
  await toolbar.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await esperarTexto(antes.texto, 'cancelar restaura o texto original');

  // 7. Clique fora fecha (o "Esc fecha e devolve o foco" tem caso próprio, logo abaixo).
  // Os rótulos nascem desligados: liga para haver um cabeçalho, o alvo do "clique fora".
  await page.evaluate(async () => {
    (await import('/src/lib/state/editor.svelte.ts')).editor.showSlideLabels = true;
  });
  await abrirBarra('title');
  await page.locator('#main-preview .deck-header').click();
  await toolbar.waitFor({ state: 'hidden' });
  await page.evaluate(async () => {
    (await import('/src/lib/state/editor.svelte.ts')).editor.showSlideLabels = false;
  });

  // 8. Viewport estreito/alto, zoom do palco e janela baixa: barra inteira visível.
  await page.setViewportSize({ width: 480, height: 900 });
  await aguardarAssentar(page);
  await abrirBarra('title');
  await aguardarAssentar(page, { alvo: '.block-quick-pill' }); // a barra ainda se posiciona ao surgir
  await rectDentroDaViewport();
  const slider = page.locator('.content-scale-slider').first();
  if (await slider.isVisible().catch(() => false)) {
    await slider.fill('160');
    await aguardarAssentar(page, { alvo: '.block-quick-pill' });
    await rectDentroDaViewport();
  }
  await page.locator('.composition-stage').evaluate((e) => {
    e.scrollTop = 60;
  });
  await aguardarAssentar(page, { alvo: '.block-quick-pill' });
  await rectDentroDaViewport();
  await page.setViewportSize({ width: 1200, height: 520 });
  await aguardarAssentar(page, { alvo: '.block-quick-pill' });
  await rectDentroDaViewport();
  semErros();
});

// Separado da barra contextual para a falha do Esc não esconder o restante.
caso('barra contextual: Esc fecha a barra e devolve o foco ao bloco', async ({ abrir, semErros }) => {
  const page = await abrir('barra');
  const estrutura = page.locator('#slide-estrutura-trigger');
  if ((await estrutura.getAttribute('aria-pressed')) === 'true') await estrutura.click();
  const toolbar = page.locator('.block-quick-pill');
  await page.locator('#main-preview [data-block="title"]').dispatchEvent('click');
  await toolbar.waitFor({ state: 'visible' });
  // O clique sintético não move o foco (um clique real moveria): leva o foco à barra antes do Esc.
  await toolbar.locator('button').first().focus();
  await page.keyboard.press('Escape');
  await toolbar.waitFor({ state: 'hidden', timeout: 3000 });
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.block), 'title');
  semErros();
});

caso('barra do bloco: Esc no menu "Unir equações" devolve o foco ao botão', async ({ abrir, semErros }) => {
  const page = await abrir('foco');
  if ((await page.locator('#slide-estrutura-trigger').getAttribute('aria-pressed')) === 'true')
    await page.locator('#slide-estrutura-trigger').click();
  await page.locator('#main-preview [data-block="eq-a"]').click({ position: { x: 40, y: 30 } });
  await page.locator('.block-quick-pill').getByRole('button', { name: 'Unir', exact: true }).click();
  await page.locator('.block-tools-menu[role="menu"]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.block-tools-menu[role="menu"]').waitFor({ state: 'detached' });
  await assert.doesNotReject(
    () =>
      page.waitForFunction(() => document.activeElement?.getAttribute('title') === 'Unir equações', null, {
        timeout: 3000,
      }),
    'o foco deveria voltar ao botão "Unir equações"',
  );
  semErros();
});

caso('cantos retos por padrão e controles globais de curvatura e espaçamento', async ({ abrir }) => {
  const page = await abrir('aparencia', { viewport: { width: 1440, height: 1000 } });
  const blocoA = page.locator('.main-preview .deck-content > section').first();
  await blocoA.waitFor();
  const estilo = () =>
    blocoA.evaluate((no) => ({
      raio: parseFloat(getComputedStyle(no).borderTopLeftRadius),
      gap: parseFloat(getComputedStyle(no.parentElement).columnGap),
    }));
  const folga = () =>
    blocoA.evaluate((no) => no.getBoundingClientRect().left - no.closest('.deck-slide').getBoundingClientRect().left);
  const margemInicial = await folga();
  // O bloco ocupa só a altura do conteúdo, então a margem vertical observável é a de cima.
  const topo = () =>
    blocoA.evaluate((no) => no.getBoundingClientRect().top - no.closest('.deck-slide').getBoundingClientRect().top);
  const topoInicial = await topo();
  const inicial = await estilo();
  assert.equal(inicial.raio, 0, 'sem curvatura por padrão');
  assert.ok(inicial.gap > 0, 'espaço padrão entre blocos');

  await page.getByRole('button', { name: /Configurações/ }).first().click();
  const dialog = page.locator('dialog[data-janela][open]').first();
  await dialog.locator('[data-global-section=blocks]').click();
  await dialog.locator('#global-block-radius').fill('2');
  await dialog.locator('#global-block-spacing').fill('0');
  await dialog.locator('#global-slide-margin').fill('1');
  await aguardarCondicao(
    page,
    () => {
      const bloco = document.querySelector('.main-preview .deck-content > section');
      if (!bloco) return false;
      const estilo = getComputedStyle(bloco);
      return parseFloat(estilo.borderTopLeftRadius) > 5 && parseFloat(getComputedStyle(bloco.parentElement).columnGap) === 0;
    },
    undefined,
    { mensagem: 'as configurações globais de curvatura/espaçamento não foram aplicadas' },
  );
  const depois = await estilo();
  assert.ok(depois.raio > 5, `a curvatura deveria aparecer (${depois.raio}px)`);
  assert.equal(depois.gap, 0, 'espaço removido');
  const margemDepois = await folga();
  assert.ok(margemDepois < margemInicial / 2, `a margem lateral deveria diminuir (${margemInicial} → ${margemDepois})`);
  const topoDepois = await topo();
  assert.ok(topoDepois < topoInicial - 8, `a margem superior também deveria diminuir (${topoInicial} → ${topoDepois})`);
  // Em proporções que não são 16:9 também não sobra faixa em branco embaixo.
  for (const [largura, altura] of [
    [1545, 960],
    [1024, 768],
    [1080, 1080],
  ]) {
    await page.evaluate(
      async ([w, h]) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.slideWidthPx = w;
        editor.slideHeightPx = h;
        editor.margemSlide = 0;
      },
      [largura, altura],
    );
    await aguardarCondicao(
      page,
      ([w, h]) => {
        const slide = document.querySelector('.main-preview .deck-content > section')?.closest('.deck-slide');
        if (!slide) return false;
        const r = slide.getBoundingClientRect();
        return Math.abs(r.width / r.height - w / h) < 0.02;
      },
      [largura, altura],
      { mensagem: `o slide não assumiu a proporção ${largura}x${altura}` },
    );
    const proporcao = await blocoA.evaluate((no) => {
      const r = no.closest('.deck-slide').getBoundingClientRect();
      return r.width / r.height;
    });
    assert.ok(Math.abs(proporcao - largura / altura) < 0.02, `o slide perdeu a proporção em ${largura}x${altura}: ${proporcao.toFixed(3)}`);
  }
  await page.evaluate(async () => {
    (await import('/src/lib/state/editor.svelte.ts')).editor.margemSlide = 1;
  });
  assert.match((await ndjson(page)).split('\n')[0], /"ap":\{"raio":2,"espaco":0,"margem":1\}/);
});

caso('árvore da Estrutura traduz timeline, vídeo e cronômetro em pt e en', async ({ abrir }) => {
  const page = await abrir('i18n', { viewport: { width: 1440, height: 1000 } });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const definirIdioma = (lang) =>
    page.evaluate(async (lang) => (await import('/src/lib/state/idioma.svelte.ts')).idioma.definir(lang), lang);
  await definirIdioma('en-US');
  await page.locator('.filmstrip .deck-slide').first().waitFor({ state: 'attached' });
  if (await page.locator('aside.estrutura').isHidden()) await page.locator('#slide-estrutura-trigger').click();
  await page.locator('aside.estrutura').waitFor({ state: 'visible' });

  const aguardarNomes = async (lingua) => {
    const alvos = tipos.map((t) => [t.id, t[lingua], t[lingua === 'en' ? 'resumoEn' : 'resumoPt']]);
    await aguardarCondicao(
      page,
      (alvos) => {
        const painel = document.querySelector('aside.estrutura');
        if (!painel || painel.hidden) return false;
        return alvos.every(([id, nome, resumo]) => {
          const linha = painel.querySelector(`[data-bloco="${id}"] .rot`);
          return linha?.querySelector('b')?.textContent?.trim() === nome && linha?.querySelector('span')?.textContent?.trim() === resumo;
        });
      },
      alvos,
      { mensagem: `a árvore da Estrutura não mostrou ${JSON.stringify(alvos)}` },
    );
    return page.evaluate((alvos) => {
      const painel = document.querySelector('aside.estrutura');
      return Object.fromEntries(alvos.map(([id]) => [id, painel.querySelector(`[data-bloco="${id}"] .rot b`)?.textContent?.trim()]));
    }, alvos);
  };

  const ingles = await aguardarNomes('en');
  for (const t of tipos) assert.equal(ingles[t.id], t.en, `en-US: nome de ${t.tipo}`);
  const textoPainel = await page.locator('aside.estrutura').innerText();
  assert.ok(!textoPainel.includes('structure.type.'), 'en-US: chave crua na árvore');
  assert.ok(!textoPainel.includes('Linha do tempo'), 'en-US: nome ou resumo português na árvore');

  await definirIdioma('pt-BR');
  const portugues = await aguardarNomes('pt');
  for (const t of tipos) assert.equal(portugues[t.id], t.pt, `pt-BR: nome de ${t.tipo}`);
  assert.ok(!(await page.locator('aside.estrutura').innerText()).includes('structure.type.'), 'pt-BR: chave crua');
});

caso('Configurações → Avançado (Sobre) mostra a versão do package.json e leva ao changelog', async ({ abrir, semErros }) => {
  const page = await abrir('sobre', { viewport: { width: 1440, height: 900 } });
  await page.locator('#main-preview h1').waitFor();
  await page.locator('.settings-button').click();
  await page.locator('[data-global-section="advanced"]').click();
  assert.equal((await page.locator('[data-about-version]').innerText()).trim(), versao);
  assert.match(await page.locator('#global-about-changelog').getAttribute('href'), /CHANGELOG\.md$/);
  semErros();
});

// Pente fino: monta o componente dentro do app real. A recarga após o caso desmonta tudo.
const montar = (page, caminho, propsFn) =>
  page.evaluate(
    async ({ caminho, propsFn }) => {
      const url = performance
        .getEntriesByType('resource')
        .map((r) => r.name)
        .find((n) => /\.vite\/deps\/svelte\.js/.test(n));
      const svelte = await import(url);
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const { default: Componente } = await import(/* @vite-ignore */ caminho);
      const alvo = document.createElement('div');
      document.body.append(alvo);
      const props = new Function('editor', `return (${propsFn})`)(editor);
      window.__api = svelte.mount(Componente, { target: alvo, props });
    },
    { caminho, propsFn },
  );

caso('SlideSettingsDialog: o slide recriado (documento remoto) não apaga o que o usuário está digitando', async ({ abrir, semErros }) => {
  const page = await abrir('pente');
  await montar(page, '/src/lib/components/SlideSettingsDialog.svelte', '({ get slide() { return editor.slide; }, measurement: null, onapply() {} })');
  await page.evaluate(() => window.__api.open());
  await page.getByRole('button', { name: /Rótulos|Labels/i }).first().click();
  const footer = page.locator('#slide-label-footer');
  await footer.waitFor();
  await footer.focus();
  await footer.fill('rascunho do professor');
  // Outro objeto-slide (o que aplicarDocumentoRemoto produz quando algo do slide mudou).
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const n = editor.active;
    const copia = JSON.parse(JSON.stringify(editor.slides[n]));
    copia.notes = 'mudou só uma nota';
    editor.slides = editor.slides.map((s, i) => (i === n ? copia : s));
  });
  // Prova de AUSÊNCIA: nesse prazo o documento remoto não pode apagar o rascunho.
  await page.waitForTimeout(200);
  assert.equal(await footer.inputValue(), 'rascunho do professor');
  semErros();
});

caso('DeckMetadataDialog: open() com o diálogo aberto não lança nem apaga o rascunho', async ({ abrir, semErros }) => {
  const page = await abrir('pente');
  await montar(page, '/src/lib/components/DeckMetadataDialog.svelte', '({})');
  await page.evaluate(() => window.__api.open());
  const titulo = page.locator('#deck-metadata-title').last();
  await titulo.waitFor();
  await titulo.fill('Título em edição');
  const erro = await page.evaluate(async () => {
    try {
      await window.__api.open();
      return null;
    } catch (e) {
      return String(e);
    }
  });
  assert.equal(erro, null);
  assert.equal(await titulo.inputValue(), 'Título em edição');
  semErros();
});

caso('ColorControl: cor #abc / rgba() aparece no <input type=color>, não #000000', async ({ abrir }) => {
  const page = await abrir('pente');
  for (const [entrada, esperado] of [
    ['#f00', '#ff0000'],
    ['rgba(0, 128, 255, 0.5)', '#0080ff'],
    ['#11223380', '#112233'],
  ]) {
    await montar(page, '/src/lib/components/ColorControl.svelte', `({ label: 'Cor', value: ${JSON.stringify(entrada)}, oninput() {} })`);
    const valor = await page.locator('input[type="color"][data-color-control-input]').last().inputValue();
    assert.equal(valor, esperado, `entrada ${entrada}`);
  }
});

caso('MathEquationEditor: mudança externa de value durante a edição aparece depois do blur', async ({ abrir, semErros }) => {
  const page = await abrir('pente');
  const definirTitulo = (t) =>
    page.evaluate(async (t) => {
      (await import('/src/lib/state/editor.svelte.ts')).editor.title = t;
    }, t);
  await definirTitulo('a+b');
  await montar(page, '/src/lib/components/MathEquationEditor.svelte', "({ label: 'Equação', get value() { return editor.title; } })");
  const campo = page.locator('math-field').last();
  await campo.waitFor();
  await campo.focus();
  // Alteração externa (desfazer, documento remoto) com o foco no campo.
  await definirTitulo('x^2');
  // Dois quadros garantem que o $effect já viu o novo `value` enquanto o campo estava em edição.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.locator('body').click({ position: { x: 2, y: 2 } });
  await page.evaluate(() => document.activeElement?.blur?.());
  await aguardarCondicao(page, () => [...document.querySelectorAll('math-field')].at(-1)?.value === 'x^2', undefined, {
    mensagem: 'o valor externo não apareceu depois do blur',
  });
  assert.equal(await campo.evaluate((el) => el.value), 'x^2');
  semErros();
});
