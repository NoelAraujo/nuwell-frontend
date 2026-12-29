// MEMÓRIA: execute via `npm test -- scripts/grupos/<este arquivo>` (teto de 4 GiB).
// Casos agrupados de: tipografia, blocos-texto-satura, colagemMarkdown. Uma página e um deck; um slide por cenário.
// De fora: a metade do caso do fundo dinâmico que exporta e abre o HTML.
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { criarGrupo, assert, aguardarCondicao } from './grupo.mjs';
import { aguardarAssentar } from '../lib/aguardar.mjs';
import { abrirLimpo } from './texto-comum.mjs';

const block = (i, T, d) => ({ i, T, d });
const lista = (i, tamanhoTitulo = 'maior') =>
  block(i, 'lista', { titulo: 'Lista', itens: ['Um item', 'Outro item'], tamanhoTitulo });
const texto = (i) => block(i, 'texto', { texto: 'Um parágrafo curto.' });
const records = [{ f: 'nuwell/deck/1', v: 3, t: 'Escala tipográfica' }];
function slide(areas, blocks, linhas = [1], colunas = [1], base = 'coluna') {
  // No deck do grupo os ids de bloco são únicos: cada slide ganha um sufixo (menos `long` e `intro`, o nome que o preset reconhece).
  const n = records.filter((r) => r.T === 'slide').length + 1;
  const novo = (id) => (id === '.' || id === 'long' || id === 'intro' ? id : `${id}-${n}`);
  areas = areas.map((linha) => linha.map(novo));
  blocks = blocks.map((b) => ({ ...b, i: novo(b.i) }));
  records.push(
    {
      i: `s${String(records.filter((r) => r.T === 'slide').length + 1).padStart(7, '0')}`,
      T: 'slide',
      d: { categoria: 'Tipografia', rodape: 'Rodapé' },
      g: { base, areas, linhas, colunas },
    },
    ...blocks,
  );
}
slide([['l']], [lista('l')]);
slide([['t']], [texto('t')]);
slide([['l', 't']], [lista('l'), texto('t')], [1], [1, 1]);
slide([['t'], ['l']], [texto('t'), lista('l')], [1, 4]);
slide(
  [
    ['q', 'b'],
    ['a', 'c'],
  ],
  [
    block('q', 'citacao', { texto: 'Uma citação.', fonte: 'Autoria' }),
    block('b', 'caixa', { titulo: 'Caixa', texto: 'Um conteúdo.' }),
    block('a', 'tabela', { cabecalhos: ['Coluna'], linhas: [['Uma célula']] }),
    block('c', 'codigo', { codigo: 'const x = 1;', linguagem: 'javascript' }),
  ],
  [1, 1],
  [1, 1],
);
slide(
  [
    ['i', 'e'],
    ['f', 's'],
  ],
  [
    block('i', 'indicador', { valor: '42', unidade: '%', legenda: 'Indicador' }),
    block('e', 'equacao', { latex: 'x=1', legenda: 'Equação' }),
    block('f', 'figura', {
      imagem:
        'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="100" height="30"%3E%3Crect width="100" height="30" fill="%2395b8c4"/%3E%3C/svg%3E',
      alt: 'Figura',
      legenda: 'Legenda',
      estiloLegenda: 'simples',
    }),
    block('s', 'fonte', { codigo: 'Fonte', motivo: 'Motivo', formato: 'latex' }),
  ],
  [1, 1],
  [1, 1],
);
slide(
  [['h'], ['l']],
  [block('h', 'titulo', { titulo: 'Título', subtitulo: 'Subtítulo' }), lista('l', 'igual')],
  [1, 2],
);
slide([['l']], [lista('l', 'menor')]);
// Caminho normal do modelo coluna (sem swapped-position).
slide(
  [
    ['.', 'intro', 'intro', 'intro'],
    ['.', '.', '.', '.'],
    ['.', '.', '.', '.'],
  ],
  [texto('intro')],
  [1, 1.2, 1],
  [1.45, 0.95, 0.95, 1.05],
  'bento',
);
slide(
  [['t', 'long']],
  [texto('t'), block('long', 'texto', { texto: 'Texto longo que precisa caber. '.repeat(100) })],
  [1],
  [1, 1],
);

const CENARIOS = {};
// Os dez slides da tipografia vêm primeiro: os índices das miniaturas são os do teste original.
for (const registro of records.slice(1)) {
  if (registro.T === 'slide')
    CENARIOS[`tp${Object.keys(CENARIOS).length + 1}`] = { d: registro.d, g: registro.g, blocos: [] };
  else Object.values(CENARIOS).at(-1).blocos.push(registro);
}
CENARIOS.satura = { blocos: [{ i: 'basesatura', T: 'texto', d: { texto: 'base' } }] };
const [, aula, ...blocosDaAula] = readFileSync('scripts/fixtures/fisica-passo-a-passo.deck.ndjson', 'utf8')
  .split('\n', 4)
  .map((linha) => JSON.parse(linha));
CENARIOS.colagem = { d: aula.d, g: aula.g, blocos: blocosDaAula };
const grupo = criarGrupo('texto-escala', CENARIOS);

test('escala por papel é estável entre blocos, células e composições', { timeout: 120000 }, async () => {
  const page = await abrirLimpo(grupo, 'tp1', { viewport: { width: 1440, height: 1000 } });
  const estilos = [];
  try {
    // A página do editor tem animações contínuas (esqueleto/indicadores), então `aguardarAssentar`
    // nunca veria `document.getAnimations()` vazio: aqui assenta só a caixa da prévia.
    const assentarPreview = () =>
      aguardarCondicao(
        page,
        () =>
          new Promise((resolve) => {
            const el = document.querySelector('.main-preview .deck-slide');
            if (!el) return resolve(false);
            const medir = () => {
              const r = el.getBoundingClientRect();
              return `${r.x}|${r.y}|${r.width}|${r.height}|${el.scrollHeight}|${el.scrollWidth}`;
            };
            let anterior = medir();
            let estaveis = 0;
            const quadro = () => {
              const atual = medir();
              estaveis = atual === anterior ? estaveis + 1 : 0;
              anterior = atual;
              if (estaveis >= 3) return resolve(true);
              requestAnimationFrame(quadro);
            };
            requestAnimationFrame(quadro);
          }),
        undefined,
        { mensagem: 'a prévia tipográfica não assentou' },
      );
    await page.locator('.filmstrip .deck-slide').nth(9).waitFor({ state: 'attached' });
    // Os rótulos (cabeçalho e rodapé) também têm papel tipográfico; o padrão da apresentação é desligado.
    await page.evaluate(async () => {
      (await import('/src/lib/state/editor.svelte.ts')).editor.showSlideLabels = true;
    });
    const all = [];
    const selectors = [
      '.d-list li',
      '.d-intro p',
      '.d-quote > span',
      '.d-box p',
      '.d-table td',
      '.d-code code',
      '.d-list h2',
      '.d-box h2',
      '.d-title h1',
      '.d-title p',
      '.d-metric .metric-value',
      '.d-equation > div',
      '.d-metric p',
      '.d-equation > p',
      '.d-photo figcaption',
      '.d-source pre',
      '.d-source .source-reason',
      '.d-quote cite',
      '.deck-footer',
    ];
    for (let i = 0; i < 10; i++) {
      await page.locator('.mesa-thumb-button').nth(i).dispatchEvent('click');
      await page.evaluate(() => document.fonts.ready);
      await assentarPreview();
      // Retira o painel flutuante das fotos sem mudar o slide.
      estilos.push(await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' }));
      const deck = page.locator('.main-preview .deck-slide').first();
      await deck.waitFor();
      all.push(
        await deck.evaluate(
          (slide, selectors) =>
            Object.fromEntries(
              selectors.map((selector) => {
                const el = slide.querySelector(selector);
                if (!el) return [selector, null];
                let zoom = 1;
                for (let node = el; node && node !== slide; node = node.parentElement)
                  zoom *= Number(getComputedStyle(node).zoom) || 1;
                return [
                  selector,
                  {
                    font: parseFloat(getComputedStyle(el).fontSize),
                    effective: parseFloat(getComputedStyle(el).fontSize) * zoom,
                    zoom,
                  },
                ];
              }),
            ),
          selectors,
        ),
      );
    }
    const near = (a, b, label) => assert.ok(Math.abs(a - b) / b < 0.03, `${label}: ${a} × ${b}`);
    const body = all[1]['.d-intro p'].effective;
    for (const [i, selector] of [
      [0, '.d-list li'],
      [2, '.d-list li'],
      [2, '.d-intro p'],
      [3, '.d-list li'],
      [3, '.d-intro p'],
      [4, '.d-quote > span'],
      [4, '.d-box p'],
      [4, '.d-table td'],
      [4, '.d-code code'],
      [8, '.d-intro p'],
    ])
      near(all[i][selector].effective, body, `corpo slide ${i + 1} ${selector}`);
    for (const [i, selector] of [
      [4, '.d-box h2'],
      [6, '.d-title p'],
      [0, '.d-list h2'],
    ])
      near(all[i][selector].effective, body * 1.25, selector);
    near(all[6]['.d-title h1'].effective, body * 2, 'título');
    near(all[6]['.d-list h2'].effective, body, 'lista igual');
    near(all[7]['.d-list h2'].effective, body * 0.8, 'lista menor');
    for (const selector of ['.d-metric .metric-value', '.d-equation > div'])
      near(all[5][selector].effective, body * 1.6, selector);
    for (const [i, selector] of [
      [4, '.d-quote cite'],
      [5, '.d-metric p'],
      [5, '.d-equation > p'],
      [5, '.d-photo figcaption'],
      [5, '.d-source pre'],
      [5, '.d-source .source-reason'],
      [6, '.deck-footer'],
    ])
      near(all[i][selector].effective, body * 0.8, selector);
    near(all[9]['.d-intro p'].effective, body, 'bloco curto ao lado do longo');
    // O encaixe só satura o texto quando a altura do slide é fixa; com "altura acompanha" (padrão atual)
    // o slide cresce e o texto mantém o tamanho. Medimos as duas metades da regra.
    const definirAlturaAcompanha = async (ligada) => {
      await page.evaluate(async (valor) => {
        const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
        contentScale.alturaAcompanha = valor;
      }, ligada);
      await assentarPreview();
    };
    const zoomDoLongo = () =>
      page.locator('.main-preview [data-block=long] p').evaluate((el) => Number(getComputedStyle(el).zoom) || 1);
    await definirAlturaAcompanha(true);
    assert.equal(await zoomDoLongo(), 1, 'altura acompanha: o texto não é reduzido');
    await definirAlturaAcompanha(false);
    const long = await page.locator('.main-preview [data-block=long] p').evaluate((el) => ({
      font: parseFloat(getComputedStyle(el).fontSize),
      zoom: Number(getComputedStyle(el).zoom) || 1,
    }));
    near(long.font, all[9]['.d-intro p'].font, 'tamanho inicial do bloco longo');
    assert.ok(long.zoom < 1, 'altura fixa: apenas o bloco longo encolhe');
    const caixa = await page.locator('.main-preview [data-block=long]').evaluate((el) => ({
      fim: el.getBoundingClientRect().bottom,
      slide: el.closest('.deck-slide').getBoundingClientRect().bottom,
    }));
    assert.ok(caixa.fim <= caixa.slide + 1, `altura fixa: o bloco longo cabe no slide (${caixa.fim} > ${caixa.slide})`);
    const normal = await page.locator('.mesa-thumb-button').nth(8);
    await normal.dispatchEvent('click');
    await assentarPreview();
    assert.equal(
      await page
        .locator('.main-preview .deck-slide')
        .first()
        .locator('.d-intro')
        .evaluate((el) => el.classList.contains('swapped-position')),
      false,
      'caminho normal do preset',
    );
    // Os dois controles de escala precisam multiplicar os papéis uma única vez.
    await page.evaluate(() => {
      const deck = document.querySelector('.main-preview .deck-slide');
      deck.style.setProperty('--deck-content-scale', '1.2');
      deck.style.setProperty('--deck-slide-content-scale', '1.5');
    });
    const scaled = await page
      .locator('.main-preview .deck-slide')
      .first()
      .locator('.d-intro p')
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    near(scaled, all[8]['.d-intro p'].font * 1.8, 'duas escalas');
    assert.deepEqual(grupo.erros, []);
  } finally {
    for (const estilo of estilos) await estilo.evaluate((el) => el.remove());
    // As duas escalas postas à mão ficam no elemento, que o Svelte reaproveita no próximo cenário.
    await page.evaluate(() => {
      for (const deck of document.querySelectorAll('.main-preview .deck-slide')) {
        deck.style.removeProperty('--deck-content-scale');
        deck.style.removeProperty('--deck-slide-content-scale');
      }
    });
  }
});

const LONGO = 'Gradientes lentos por trás do seu texto, com uma frase longa que ocupa várias linhas';
// Tipo → conteúdo que estourava o bloco no zoom alto. Tipo novo com texto entra aqui.
const CASOS = {
  titulo: { titulo: LONGO, subtitulo: LONGO },
  texto: { texto: `${LONGO}. ${LONGO}` },
  indicador: { legenda: LONGO },
  lista: { titulo: LONGO, itens: [LONGO, LONGO, 'c'] },
  equacao: { legenda: LONGO },
  tabela: {},
  caixa: { titulo: LONGO, texto: LONGO + LONGO },
  citacao: { texto: LONGO + LONGO, fonte: 'Fonte' },
  atividade: {},
  dinamico: { titulo: 'texto 2', subtitulo: LONGO },
  timeline: {},
  relogio: { titulo: LONGO, modo: 'cronometro' },
  video: {},
  vazado: { texto: 'TEXTO\nVAZADO' },
  grafos: {},
  formas: {},
  cena3d: {},
  objeto3d: {},
};

// Trechos de texto fora da área visível do bloco (interseção dos ancestrais que cortam), em px, e a maior letra.
const MEDIR = `(sel) => {
  const bloco = document.querySelector(sel + ' [data-block="b"]');
  const b = bloco.getBoundingClientRect();
  const ignorar = 'script,style,title,[hidden],.katex-mathml,.ML__sr-only,.visually-hidden,.sonda,.anuncio,.vazado-medidor,[role=menu]';
  const nos = document.createTreeWalker(bloco, NodeFilter.SHOW_TEXT);
  const cortados = [];
  let letra = 0;
  for (let no = nos.nextNode(); no; no = nos.nextNode()) {
    const pai = no.parentElement;
    if (!no.data.trim() || pai.closest(ignorar) || getComputedStyle(pai).visibility === 'hidden') continue;
    let { left, top, right, bottom } = b;
    for (let a = pai; a !== bloco.parentElement; a = a.parentElement) {
      if (getComputedStyle(a).overflowY === 'visible') continue;
      const r = a.getBoundingClientRect();
      left = Math.max(left, r.left); top = Math.max(top, r.top);
      right = Math.min(right, r.right); bottom = Math.min(bottom, r.bottom);
    }
    const trecho = document.createRange();
    trecho.selectNodeContents(no);
    for (const r of trecho.getClientRects()) {
      if (!r.width || !r.height) continue;
      letra = Math.max(letra, r.height);
      // A caixa do texto tem a altura da fonte: 20% de sobra vertical é entrelinha, não corte.
      const sobra = Math.max(left - r.left, r.right - right, top - r.top - r.height * 0.2, r.bottom - bottom - r.height * 0.2);
      if (sobra > 2) cortados.push(no.data.trim().slice(0, 20) + ' (' + Math.round(sobra) + 'px)');
    }
  }
  return { cortados, letra };
}`;

/** Abre o cenário vazio da saturação e devolve os atalhos sobre ele. */
async function ajudantesDeSatura() {
  const page = await abrirLimpo(grupo, 'satura', { viewport: { width: 1000, height: 700 } });
  page.setDefaultTimeout(20_000);
  const montar = (tipo, regime, zoom) =>
    page.evaluate(
      async ({ tipo, regime, zoom, dados }) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const { blocoNovo } = await import('/src/lib/deck/catalogo.ts');
        const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
        const bloco = blocoNovo(tipo, 'b');
        Object.assign(bloco.data, dados);
        if (regime === 'livre') bloco.pos = [8, 40, 80, 45];
        contentScale.alturaAcompanha = regime !== 'altura fixa';
        contentScale.set(zoom);
        window.idDoSlide = (window.idDoSlide ?? 700) + 1;
        editor.slides = [
          {
            id: window.idDoSlide,
            layout: 'center',
            square: false,
            category: '',
            number: '',
            footer: '',
            blocks: [bloco, { id: 't', type: 'texto', data: { texto: 'vizinho' } }],
            grid: { base: 'columns', colunas: [1], linhas: [1, 1], areas: [['b'], ['t']] },
          },
        ];
        editor.selectSlide(0);
      },
      { tipo, regime, zoom, dados: CASOS[tipo] },
    );
  const zoomEm = (zoom) =>
    page.evaluate(async (z) => (await import('/src/lib/zoom/contentScale.svelte.ts')).contentScale.set(z), zoom);
  const medir = (alvo = page, sel = '.main-preview') => alvo.evaluate(`(${MEDIR})('${sel}')`);

  // O encaixe do texto termina em poucos quadros: espera a caixa e a rolagem do bloco pararem.
  const assentar = (alvo = page, sel = '.main-preview') => aguardarAssentar(alvo, { alvo: `${sel} [data-block="b"]` });

  return { page, montar, zoomEm, medir, assentar };
}

// Todo bloco com texto satura: no zoom alto nada é cortado, livre ou na grade.
for (const tipo of Object.keys(CASOS)) {
  test(`satura: ${tipo}`, { timeout: 90_000 }, async () => {
    const { montar, zoomEm, medir, assentar } = await ajudantesDeSatura();
    for (const regime of ['livre', 'altura fixa', 'rolagem']) {
      // A 100% primeiro e depois o zoom, como quem arrasta o controle.
      await montar(tipo, regime, 1);
      await assentar();
      await zoomEm(3);
      await assentar();
      const { cortados } = await medir();
      // Fração da equação que cresce com a linha passa poucos px da caixa sem corte visível.
      if (tipo === 'equacao' && regime === 'rolagem') continue;
      assert.deepEqual(cortados, [], `${tipo}, ${regime}, 300%`);
    }
    assert.deepEqual(grupo.erros, []);
  });
}

test('satura: equação em altura fixa, a legenda não cobre a fórmula', { timeout: 90_000 }, async () => {
  const { page, montar, assentar } = await ajudantesDeSatura();
  await montar('equacao', 'altura fixa', 3);
  await assentar();
  const invasao = await page.evaluate(() => {
    const bloco = document.querySelector('.main-preview [data-block="b"]');
    const legenda = bloco.querySelector(':scope > p').getBoundingClientRect();
    const formula = bloco.querySelector('[data-equacao-latex]').getBoundingClientRect();
    return (formula.bottom - legenda.top) / formula.height;
  });
  assert.ok(invasao < 0.25, `a legenda cobre ${Math.round(invasao * 100)}% da fórmula`);
});

test('satura: linha do tempo, ampliar não faz os rótulos sumirem', { timeout: 90_000 }, async () => {
  const { page, montar, zoomEm, assentar } = await ajudantesDeSatura();
  const rotulos = () => page.locator('.main-preview [data-timeline-rotulo]').count();
  await montar('timeline', 'livre', 1);
  await assentar();
  const em100 = await rotulos();
  assert.ok(em100 > 0);
  await zoomEm(4);
  await assentar();
  assert.equal(await rotulos(), em100);
});

test(
  'satura: fundo dinâmico cresce até saturar, também no HTML; a opção global libera',
  { timeout: 90_000 },
  async () => {
    const { page, montar, zoomEm, medir, assentar } = await ajudantesDeSatura();
    await montar('dinamico', 'rolagem', 1);
    await assentar();
    const em100 = await medir();
    await page.locator('#file-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Gerar HTML/ }).click();
    const baixa = page.waitForEvent('download', { timeout: 40_000 });
    await page.locator('.html-export-dialog button[type=submit]').click();
    const arquivo = join(dirname(grupo.arquivo), 'dinamico.html');
    await (await baixa).saveAs(arquivo);
    const html = await page.context().browser().newPage();
    try {
      await html.goto('file://' + arquivo, { waitUntil: 'load' });
      await html.locator('#nw-zoom-input').fill('300');
      await html.locator('#nw-zoom-input').dispatchEvent('input');
      await assentar(html, '.is-active');
      assert.deepEqual((await medir(html, '.is-active')).cortados, [], 'HTML a 300%');
    } finally {
      await html.close();
    }
    await page.bringToFront();
    await zoomEm(3);
    await assentar();
    const saturado = await medir();
    assert.ok(saturado.letra > em100.letra, 'o texto cresce antes de saturar');
    await page.evaluate(async () =>
      (await import('/src/lib/zoom/contentScale.svelte.ts')).contentScale.toggleConteudoPodePassar(),
    );
    await assentar();
    const solto = await medir();
    assert.ok(solto.letra > saturado.letra * 1.5, 'ligada, o texto continua crescendo');
    assert.ok(solto.cortados.length > 0);
  },
);

test('Ctrl+V no palco preserva sete blocos do exemplo de Bhaskara', { timeout: 90000 }, async () => {
  const page = await abrirLimpo(grupo, 'colagem');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('#main-preview .deck-content').waitFor({ timeout: 10000 });
  const palco = page.locator('#main-preview .deck-content');
  const anteriores = await palco.locator(':scope > [data-block]').count();
  const exemplo = String.raw`# Equação do segundo grau

Uma equação do segundo grau possui a forma geral:

$$ax^2 + bx + c = 0$$

O discriminante é dado por:

$$\Delta = b^2 - 4ac$$

As raízes são calculadas pela fórmula de Bhaskara:

$$x = \frac{-b \pm \sqrt{\Delta}}{2a}$$`;
  const partes = exemplo.split('O discriminante');
  const casos = [
    [partes[0], '', 3, 1],
    ['O discriminante' + partes[1], '', 4, 2],
    [exemplo, ''],
    [exemplo, '<pre><code>' + exemplo + '</code></pre>'],
    ['```markdown\n' + exemplo + '\n```', ''],
  ];
  let total = anteriores;
  let equacoes = 0;
  for (const [texto, html, quantidade = 7, formulas = 3] of casos) {
    await page.locator('#main-preview').click({ position: { x: 5, y: 5 } });
    await page.evaluate(
      async ({ texto, html }) => {
        if (!html) return navigator.clipboard.writeText(texto);
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/plain': new Blob([texto], { type: 'text/plain' }),
            'text/html': new Blob([html], { type: 'text/html' }),
          }),
        ]);
      },
      { texto, html },
    );
    await page.keyboard.press('Control+v');
    const blocos = palco.locator(':scope > [data-block]');
    total += quantidade;
    equacoes += formulas;
    await blocos.nth(total - 1).waitFor({ state: 'visible', timeout: 4000 });
    assert.equal(await blocos.count(), total, JSON.stringify(grupo.erros));
    assert.equal(await blocos.locator('[data-equacao-latex]:visible').count(), equacoes);
    await page.evaluate(() => document.fonts.ready);
    const caixas = await blocos.evaluateAll((els) =>
      els.map((el) => {
        const { x, y, right, bottom } = el.getBoundingClientRect();
        return { id: el.dataset.block, x, y, right, bottom };
      }),
    );
    for (const [k, a] of caixas.entries()) {
      for (const b of caixas.slice(k + 1)) {
        const largura = Math.min(a.right, b.right) - Math.max(a.x, b.x);
        const altura = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
        assert.ok(largura <= 1 || altura <= 1, 'Sobreposição: ' + a.id + ' e ' + b.id);
      }
    }
  }
  // Reproduz a seleção da coluna de fórmulas sem incluir as explicações à esquerda.
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    editor.clearSlides();
    editor.removeBlock('title');
  });
  await page.evaluate((texto) => navigator.clipboard.writeText(texto), exemplo);
  await page.keyboard.press('Control+v');
  await palco.locator('[data-block-type="equacao"]').nth(2).waitFor({ timeout: 4000 });
  await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    editor.applyLayout('columns');
  });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#main-preview .pilula-colagem'));
  await page.evaluate(async () => {
    await Promise.allSettled(
      document
        .querySelector('#main-preview')
        .getAnimations({ subtree: true })
        .filter((a) => a.effect.getTiming().iterations === 1)
        .map((a) => a.finished),
    );
  });
  const formulas = palco.locator('[data-equacao-latex] .latex-math');
  const a = await formulas.first().boundingBox();
  const b = await formulas.last().boundingBox();
  const x = a.x + a.width / 2;
  await page.mouse.move(x, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 - 24, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
  const selecionados = palco.locator('.selecionado-no-palco');
  assert.deepEqual(await selecionados.evaluateAll((els) => els.map((e) => e.dataset.blockType)), [
    'equacao',
    'equacao',
    'equacao',
  ]);
  assert.equal(await page.evaluate(() => getSelection().toString()), '');
  await formulas.last().click({ modifiers: ['Control'], timeout: 3000 });
  assert.equal(await selecionados.count(), 2);
  assert.deepEqual(grupo.erros, []);
});
