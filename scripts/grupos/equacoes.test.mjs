// Equações no palco: encaixe (composições, escala, coluna, edição, legenda) e LaTeX na lista.
// Reúne equacao-area, equacao-area-comportamento (2 dos 3 casos), equacao-edicao-escala,
// equacao-legenda e listaLatex. Uma página e um deck; cada cenário é um slide.
import { criarGrupo, assert, aguardarCondicao, aguardarFontes } from './grupo.mjs';
import test from 'node:test';
import { aguardarAssentar } from '../lib/aguardar.mjs';

const LONG = String.raw`\sum_{k=1}^{n}\frac{\sqrt{a_k^2+b_k^2}}{1+\left|\frac{x_k-y_k}{x_k+y_k}\right|} = \prod_{j=1}^{m}\left(1+\frac{1}{j^2}\right)`;
const SISTEMA = '\\begin{cases} 2x + y - z = 8 \\\\ -3x - y + 2z = -11 \\\\ -2x + y + 2z = -3 \\end{cases}';
const PRODUTO = '\\begin{bmatrix}1&2&3\\\\4&5&6\\end{bmatrix}\\cdot\\begin{bmatrix}1&0\\\\0&1\\\\1&1\\end{bmatrix}';
const LAYOUTS_DA_AREA = ['bento', 'split', 'columns', 'photo', 'center', 'stack'];

const equacao = (i, latex, legenda = '') => ({ i, T: 'equacao', d: { latex, legenda } });
const sozinha = (categoria, bloco) => ({ d: { categoria, rodape: '' }, blocos: [bloco] });

const ITENS = [
  { texto: "Derivada: $f'(x)=\\lim_{h\\to 0}\\frac{f(x+h)-f(x)}{h}$" },
  { texto: 'Inline com parênteses \\(x^2+1\\)' },
  { texto: 'Display: $$\\int_0^1 x\\,dx=\\tfrac12$$' },
  { texto: 'Texto com \\textbf{negrito}, \\emph{ênfase com $x^2$} e \\underline{sublinhado}' },
  {
    texto: 'Taylor',
    rotulo: '$\\alpha$:',
    filhos: [{ texto: '$\\begin{aligned} e^x &= 1 + x + \\tfrac{x^2}{2} \\end{aligned}$' }],
  },
];

const grupo = criarGrupo('equacoes', {
  areaSistema: sozinha('sistema', equacao('area1', SISTEMA)),
  areaProduto: sozinha('produto', equacao('area2', PRODUTO)),
  longa: sozinha('EQUAÇÕES', equacao('longa', LONG)),
  colunaTabela: {
    d: { categoria: 'EQUAÇÕES', rodape: '' },
    g: { base: 'coluna', areas: [['col-e', 'col-t']], linhas: [1], colunas: [1, 1] },
    blocos: [
      equacao('col-e', LONG),
      {
        i: 'col-t',
        T: 'tabela',
        d: {
          cabecalhos: ['Fórmula', 'Valor'],
          linhas: [
            [String.raw`$x^2+y^2=1$`, '1'],
            [String.raw`$\frac{a}{b}=c$`, '2'],
          ],
        },
      },
    ],
  },
  edicaoSistema: sozinha('sistema', equacao('ed1', SISTEMA)),
  edicaoSimples: sozinha('simples', equacao('ed2', 'x^2 + y^2 = 1')),
  nova: sozinha('a', equacao('nova', 'x^2 + y^2 = 1', 'Legenda da equação.')),
  lista: {
    d: { categoria: 'TESTE' },
    g: { base: 'coluna', colunas: [1], linhas: [3, 1], areas: [['vertical'], ['horizontal']] },
    blocos: [
      {
        i: 'vertical',
        T: 'lista',
        d: {
          titulo: 'Regras de $\\frac{d}{dx}$',
          itens: ITENS.map((item) => item.texto),
          estrutura: ITENS,
          ordenada: true,
        },
      },
      {
        i: 'horizontal',
        T: 'lista',
        d: { itens: ['$\\sin x$', '$\\cos x$', '$\\tan x$', '$\\sec x$'], ordenada: true, disposicao: 'horizontal' },
      },
    ],
  },
});

/**
 * Caso com prazo próprio. Esconde o painel flutuante de estrutura quando pedido, coleta os erros
 * desde a abertura do projeto e desfaz o que sobrevive à troca de projeto.
 */
function caso(titulo, timeout, corpo, { semEstrutura = true } = {}) {
  test(titulo, { timeout }, async () => {
    const { page } = grupo;
    const erros = [];
    const anotar = (erro) => erros.push(erro.stack || erro.message);
    page.on('pageerror', anotar);
    const guardado = await page.evaluate(() => JSON.stringify(localStorage));
    let estilo;
    const abrir = async (cenario) => {
      await grupo.abrir(cenario, { viewport: { width: 1440, height: 1000 } });
      if (semEstrutura)
        estilo ??= await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
      return page;
    };
    try {
      await corpo({ abrir, erros });
    } finally {
      page.off('pageerror', anotar);
      await estilo?.evaluate((no) => no.remove());
      await page.evaluate((texto) => {
        localStorage.clear();
        for (const [chave, valor] of Object.entries(JSON.parse(texto))) localStorage.setItem(chave, valor);
      }, guardado);
    }
  });
}

/** Espera a caixa do seletor (e o conteúdo rolável) parar; o editor tem animações contínuas. */
async function assentar(page, seletor) {
  await aguardarCondicao(
    page,
    (sel) =>
      new Promise((resolve) => {
        const el = document.querySelector(sel);
        if (!el) return resolve(false);
        const medir = () => {
          const r = el.getBoundingClientRect();
          return `${r.x}|${r.y}|${r.width}|${r.height}|${el.scrollWidth}|${el.scrollHeight}|${el.scrollTop}`;
        };
        let anterior = medir();
        let estaveis = 0;
        const inicio = performance.now();
        const quadro = () => {
          const atual = medir();
          estaveis = atual === anterior ? estaveis + 1 : 0;
          anterior = atual;
          if (estaveis >= 3) return resolve(true);
          if (performance.now() - inicio > 5000) return resolve(false);
          requestAnimationFrame(quadro);
        };
        requestAnimationFrame(quadro);
      }),
    seletor,
    { mensagem: `a caixa de "${seletor}" não assentou` },
  );
}

const definirEscala = (page, escala) =>
  page.evaluate(async (valor) => {
    const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
    contentScale.set(valor);
  }, escala);

/** Medidas do bloco dentro de um slide: caixa, rolagem, zoom acumulado e fonte efetiva. */
function medirBloco(page, id, seletorDoSlide = '.main-preview .deck-slide') {
  return page
    .locator(seletorDoSlide)
    .first()
    .evaluate((slide, alvo) => {
      const bloco = slide.querySelector(`[data-block="${alvo}"]`);
      const conteudo = bloco?.querySelector('.latex-math') ?? bloco?.querySelector('math-field');
      let zoom = 1;
      for (let n = conteudo; n && n !== slide; n = n.parentElement) zoom *= Number(getComputedStyle(n).zoom) || 1;
      const latex = bloco?.querySelector('.latex-math');
      const caixa = bloco?.getBoundingClientRect();
      return {
        existe: Boolean(bloco),
        largura: caixa?.width ?? 0,
        altura: caixa?.height ?? 0,
        scrollW: bloco?.scrollWidth ?? 0,
        clientW: bloco?.clientWidth ?? 0,
        zoom,
        fonte: latex ? parseFloat(getComputedStyle(latex).fontSize) * zoom : 0,
        slideW: slide.getBoundingClientRect().width,
        legenda: !!bloco?.querySelector(':scope > p'),
      };
    }, id);
}

// Uma equação sozinha, trocando de composição COM as áreas vazias mantidas: ela deve ficar legível
// (antes caía na vaga pequena do preset e era reduzida a 22–26px de fonte, de 48px).
caso('a equação sozinha continua legível ao trocar de composição com as áreas mantidas', 120_000, async ({ abrir }) => {
  for (const [nome, cenario, id] of [
    ['sistema', 'areaSistema', 'area1'],
    ['produto', 'areaProduto', 'area2'],
  ]) {
    const page = await abrir(cenario);
    for (const layout of LAYOUTS_DA_AREA) {
      await page.evaluate(async (l) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.setKeepSlots(true);
        editor.applyLayout(l);
      }, layout);
      await aguardarFontes(page);
      await aguardarCondicao(
        page,
        (esperado) => document.querySelector('.main-preview .deck-slide')?.dataset.layout === esperado,
        layout,
        { mensagem: `o layout ${layout} não foi aplicado` },
      );
      await assentar(page, `.main-preview [data-block="${id}"]`);
      const r = await medirBloco(page, id);
      // 48px é o tamanho cheio; antes da correção os blocos pequenos caíam para 22–26px.
      assert.ok(
        r.zoom >= 0.6,
        `${nome} em ${layout}: o bloco tem ${Math.round(r.largura)}×${Math.round(r.altura)}px e a equação foi reduzida a ${(r.zoom * 100).toFixed(0)}% (${r.fonte.toFixed(1)}px)`,
      );
    }
  }
});

caso(
  'equação longa encaixa de 100% a 350% e tem o mesmo tamanho no palco e na apresentação',
  180_000,
  async ({ abrir, erros }) => {
    const page = await abrir('longa');
    await aguardarFontes(page);
    for (const escala of [1, 2, 3.5]) {
      await definirEscala(page, escala);
      await assentar(page, '#main-preview [data-block="longa"]');
      const r = await medirBloco(page, 'longa');
      assert.ok(r.existe, `escala ${escala}: a equação precisa estar no palco`);
      assert.ok(
        r.scrollW <= r.clientW + 1,
        `escala ${escala}: a equação longa transborda o bloco (${r.scrollW} > ${r.clientW})`,
      );
      assert.ok(r.zoom >= 0.35, `escala ${escala}: a equação longa foi reduzida a ${(r.zoom * 100).toFixed(0)}%`);
    }

    // Abre a apresentação no mesmo slide e mesma escala e compara o tamanho normalizado pela largura do slide.
    await definirEscala(page, 3.5);
    await page.locator('#present-trigger').click();
    const apres = page.locator('#presentation-dialog');
    await page.locator('#presentation-dialog[open]').waitFor({ state: 'visible' });
    await apres.locator('.latex-math').first().waitFor({ state: 'visible' });
    await aguardarFontes(page);
    await assentar(page, '#presentation-dialog .present-rendered-slide');
    const a = await medirBloco(page, 'longa', '#presentation-dialog .present-rendered-slide');
    const palco = await medirBloco(page, 'longa');
    assert.ok(a.fonte > 0, 'a equação aparece na apresentação');
    assert.ok(a.scrollW <= a.clientW + 1, `a equação transborda na apresentação (${a.scrollW} > ${a.clientW})`);
    const normalizadoPalco = palco.fonte / palco.slideW;
    const normalizadoApres = a.fonte / a.slideW;
    assert.ok(
      Math.abs(normalizadoPalco - normalizadoApres) / normalizadoPalco < 0.08,
      `tamanho relativo diferente: palco ${(normalizadoPalco * 100).toFixed(2)}% do slide (${palco.fonte.toFixed(1)}px em ${palco.slideW.toFixed(0)}px), apresentação ${(normalizadoApres * 100).toFixed(2)}% (${a.fonte.toFixed(1)}px em ${a.slideW.toFixed(0)}px)`,
    );
    assert.deepEqual(erros, []);
  },
);

caso('equação dentro de coluna e de célula de tabela não transborda', 90_000, async ({ abrir, erros }) => {
  const page = await abrir('colunaTabela');
  await aguardarFontes(page);
  await assentar(page, '#main-preview [data-block="col-e"]');
  const r = await medirBloco(page, 'col-e');
  assert.ok(r.existe, 'a equação aparece na coluna');
  assert.ok(r.scrollW <= r.clientW + 1, `a equação transborda a coluna (${r.scrollW} > ${r.clientW})`);
  assert.ok(r.zoom >= 0.3, `a equação na coluna foi reduzida a ${(r.zoom * 100).toFixed(0)}%`);
  const tabela = await page.locator('#main-preview [data-block="col-t"]').evaluate((bloco) => ({
    math: bloco.querySelectorAll('.latex-math').length,
    scrollW: bloco.scrollWidth,
    clientW: bloco.clientWidth,
  }));
  assert.ok(tabela.math >= 2, `as fórmulas LaTeX das células devem ser desenhadas (achei ${tabela.math})`);
  assert.ok(tabela.scrollW <= tabela.clientW + 1, `a tabela transborda (${tabela.scrollW} > ${tabela.clientW})`);
  assert.deepEqual(erros, []);
});

// Editar o texto de uma equação não pode encolher o campo: os botões internos do MathLive transbordavam o
// bloco, o `limitarConteudo` lia isso como "não cabe" e reduzia o campo a ~20% em QUALQUER escala.
caso('o campo de edição da equação não é reduzido pelo encaixe do bloco', 120_000, async ({ abrir }) => {
  for (const [nome, cenario, id] of [
    ['sistema', 'edicaoSistema', 'ed1'],
    ['simples', 'edicaoSimples', 'ed2'],
  ]) {
    const page = await abrir(cenario);
    const bloco = `.main-preview [data-block="${id}"]`;
    for (const escala of [1, 3.5]) {
      await definirEscala(page, escala);
      await aguardarAssentar(page, { alvo: bloco });
      // A barra do bloco não tem mais botão de edição: o duplo clique edita no próprio bloco. Com o motor de
      // equações carregado, o 1º clique de um duplo clique real abre o menu da fórmula, que engole o 2º (ver o
      // caso `todo` abaixo): aqui só o evento `dblclick` é enviado, porque este caso mede o tamanho do campo.
      await page.locator(bloco).first().dispatchEvent('dblclick');
      const campo = page.locator(`${bloco} math-field`).first();
      await campo.waitFor({ state: 'visible' });
      await aguardarFontes(page);
      await aguardarAssentar(page, { alvo: bloco });
      const r = await medirBloco(page, id);
      assert.ok(
        r.scrollW <= r.clientW + 1,
        `${nome} · escala ${escala}: o bloco não pode ter transbordo horizontal (${r.scrollW} > ${r.clientW})`,
      );
      assert.ok(
        r.zoom >= (escala === 1 ? 0.9 : 0.4),
        `${nome} · escala ${escala}: o campo foi reduzido a ${(r.zoom * 100).toFixed(0)}% do tamanho`,
      );
      // Sai da edição pelo botão da barra: no campo de equação o Escape é do MathLive.
      await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await campo.waitFor({ state: 'hidden' });
    }
  }
});

test(
  'duplo clique sobre a fórmula entra em edição',
  { timeout: 60_000 },
  async () => {
    const page = await grupo.abrir('edicaoSistema');
    const formula = page.locator('.main-preview [data-block="ed1"] [data-equacao-latex]').first();
    await formula.hover();
    await page.locator('.main-preview [data-equacao-acao]').first().waitFor();
    await formula.dblclick();
    await page.locator('.main-preview [data-block="ed1"] math-field').waitFor({ state: 'visible', timeout: 3000 });
  },
);

// A legenda padrão é `position:absolute; bottom:1cqw` (caixa de PADDING): medida contra a caixa de conteúdo,
// estava "sempre fora" e o encaixe levava a equação a ~2% em 21 de 24 composições.
caso('uma equação nova, com a legenda padrão, continua visível em toda composição', 180_000, async ({ abrir }) => {
  const page = await abrir('nova');
  const layouts = await page.evaluate(async () => {
    const { LAYOUTS } = await import('/src/lib/data/layouts.ts');
    return LAYOUTS.map((l) => l.key).filter((k) => k !== 'coluna');
  });
  assert.ok(layouts.length >= 20, 'o catálogo tem as composições esperadas');
  for (const layout of layouts) {
    const idNovo = await page.evaluate(async (l) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.setKeepSlots(true);
      editor.applyLayout(l);
      return editor.addBlock('equacao'); // o bloco novo, com a legenda padrão
    }, layout);
    assert.equal(typeof idNovo, 'string', `${layout}: o bloco novo foi criado`);
    const formula = `#main-preview [data-block="${idNovo}"] .latex-math`;
    await page.locator(formula).waitFor();
    await assentar(page, formula);
    const r = await medirBloco(page, idNovo);
    assert.ok(r.legenda, `${layout}: o bloco novo tem a legenda padrão`);
    assert.ok(
      r.zoom >= 0.5,
      `${layout}: a equação nova foi reduzida a ${(r.zoom * 100).toFixed(1)}% (${r.fonte.toFixed(1)}px) num bloco de ${Math.round(r.largura)}×${Math.round(r.altura)}`,
    );
    await page.evaluate(async (id) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.removeBlock(id);
    }, idNovo);
  }
});

// As fontes da matemática chegam depois da primeira medida: o bloco já ficou encolhido a ~8% para sempre.
caso(
  'LaTeX nos itens da lista: fórmulas convertidas e bloco no tamanho certo',
  90_000,
  async ({ abrir, erros }) => {
    const page = await abrir('lista');
    await page.locator('#main-preview [data-block="vertical"] .latex-math [aria-hidden]').first().waitFor();
    await aguardarFontes(page);
    await assentar(page, '#main-preview .deck-slide');
    const listas = await page.evaluate(() =>
      Object.fromEntries(
        [...document.querySelectorAll('#main-preview .d-list')].map((lista) => [
          lista.dataset.block,
          {
            formulas: lista.querySelectorAll('.latex-math').length,
            convertidas: lista.querySelectorAll('.latex-math > [aria-hidden]').length,
            negrito: [...lista.querySelectorAll('strong')].map((el) => el.textContent.replaceAll('\u00ad', '')),
            italico: lista.querySelectorAll('em .latex-math').length,
            sublinhado: [...lista.querySelectorAll('u')].map((el) => el.textContent.replaceAll('\u00ad', '')),
            comandoCru: /\\(textbf|emph|underline)/.test(lista.innerText),
            zoom: Math.min(...[...lista.children].map((filho) => Number(filho.style.zoom || 1))),
            topos: [...lista.querySelectorAll(':scope > ol > li')].map((li) =>
              Math.round(li.getBoundingClientRect().top),
            ),
          },
        ]),
      ),
    );
    // título (1) + derivada, parênteses, display, fórmula no itálico, termo e aligned (6)
    assert.equal(listas.vertical.formulas, 7);
    assert.equal(listas.vertical.convertidas, 7, 'nenhuma fórmula ficou como LaTeX cru');
    assert.deepEqual(listas.vertical.negrito, ['negrito']);
    assert.equal(listas.vertical.italico, 1, 'fórmula dentro do itálico');
    assert.deepEqual(listas.vertical.sublinhado, ['sublinhado']);
    assert.equal(listas.vertical.comandoCru, false, 'nenhum comando de formatação aparece cru');
    assert.ok(
      listas.vertical.zoom > 0.4,
      `o encaixe não pode encolher a lista a quase nada (zoom ${listas.vertical.zoom})`,
    );
    assert.equal(listas.horizontal.convertidas, 4);
    assert.equal(new Set(listas.horizontal.topos).size, 1, 'as quatro fórmulas lado a lado');
    assert.deepEqual(erros, []);
  },
  { semEstrutura: false },
);
