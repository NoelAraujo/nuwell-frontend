// MEMÓRIA: execute via `npm test -- scripts/grupos/<este arquivo>` (teto de 4 GiB).
// Casos agrupados de: listaSolucoes, tabela-interface, tabelaSelecao, cores-texto. Uma página e um deck; um slide por cenário.
import test from 'node:test';
import { criarGrupo, assert, aguardarCondicao } from './grupo.mjs';
import { abrirLimpo, slideAtivo } from './texto-comum.mjs';

// `aguardarAssentar` não serve nesta página: a animação de entrada da estrutura
// (`fill: both`) e os esqueletos das miniaturas ficam em document.getAnimations()
// para sempre, então ele nunca veria zero animações. Aqui esperamos só a caixa
// do alvo, quadro a quadro, sem depender de animações de outros elementos.
async function aguardarLayout(page, seletor, timeout = 8000) {
  // Zera a medição anterior: chamadas seguidas com o mesmo seletor precisam
  // esperar quadros novos, não reaproveitar a estabilidade da chamada passada.
  await page.evaluate(() => {
    window.__assentarLayout = null;
  });
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const atual = `${r.x}|${r.y}|${r.width}|${r.height}|${el.scrollHeight}|${el.scrollWidth}|${el.scrollTop}`;
      const estado = (window.__assentarLayout ??= { sel, anterior: null, estaveis: 0 });
      if (estado.sel !== sel) Object.assign(estado, { sel, anterior: null, estaveis: 0 });
      estado.estaveis = atual === estado.anterior ? estado.estaveis + 1 : 0;
      estado.anterior = atual;
      return estado.estaveis >= 3;
    },
    seletor,
    { polling: 'raf', timeout },
  );
}

async function aguardarFragmentos(page, timeout = 8000) {
  await aguardarCondicao(
    page,
    () =>
      [...document.querySelectorAll('#presentation-dialog [data-fragment]')].every((el) => {
        const opacidade = Number(getComputedStyle(el).opacity);
        return opacidade === 0 || opacidade === 1;
      }),
    undefined,
    { timeout, mensagem: 'as transições dos fragmentos não terminaram' },
  );
}

const ESTRUTURA = [
  { texto: 'Calcule $2\\cdot(3+4)$', solucao: '$14$' },
  { texto: 'Resolva $x^2-5x+6=0$', solucao: '$x=2$ ou $x=3$' },
  { texto: 'Pense: por que $0! = 1$?' },
];
const lista = (id, titulo, extra = {}) => ({
  i: id,
  T: 'lista',
  d: { titulo, itens: ESTRUTURA.map((item) => item.texto), estrutura: ESTRUTURA, ordenada: true, ...extra },
});
const slide = (id, bloco, d = {}) => ({
  i: id,
  T: 'slide',
  d: { categoria: 'Exercícios', ...d },
  g: { base: 'coluna', colunas: [1], linhas: [1], areas: [[bloco]] },
});
const exercicios = (i, titulo, extra, d = {}) => ({
  d: { categoria: 'Exercícios', ...d },
  g: { base: 'coluna', colunas: [1], linhas: [1], areas: [[i]] },
  blocos: [lista(i, titulo, extra)],
});
const tabela = (i, d, slide, rolagem) => ({
  d: slide,
  g: { base: 'coluna', colunas: [1], linhas: [1], areas: [[i]], ...(rolagem && { rolagem }) },
  blocos: [{ i, T: 'tabela', d }],
});
// Os quatro primeiros ficam juntos e nesta ordem: a apresentação percorre um depois do outro.
const CENARIOS = {
  cada: exercicios('cada', 'Cada'),
  fim: exercicios('fim', 'Fim', { solucoes: 'fim' }),
  ocultas: exercicios('ocultas', 'Ocultas', { solucoes: 'ocultas' }),
  manual: exercicios('manual', 'Manual', {}, { fragmentacaoAutomatica: false }),
  alinhamento: exercicios('alinhamento', 'Curta e longa', {
    estrutura: [
      { texto: 'Primeiro item', solucao: 'resposta' },
      { texto: 'Felino peludo', solucao: 'resposta resposta resposta automaticamente automaticamente automaticamente' },
    ],
  }),
  estudio: tabela(
    't1',
    {
      cabecalhos: ['Região', 'Q1', 'Q2'],
      linhas: [
        ['Norte', '124', '180'],
        ['Sul', '143', '210'],
        ['Leste', '82', '95'],
      ],
    },
    { categoria: 'Dados', rodape: '' },
  ),
  selecao: tabela(
    'tabsel',
    {
      cabecalhos: ['Região', 'Q1'],
      linhas: [
        ['Região', 'Q1'],
        ['Norte', '1'],
        ['Sul', '2'],
        ['Leste', '3'],
      ],
    },
    { categoria: 'TESTE', rodape: '', cantosRetos: false },
    true,
  ),
  cores: {
    d: { categoria: 'TESTE', rodape: '', cantosRetos: false },
    g: { base: 'bento-tower', colunas: [1], linhas: [1, 1], areas: [['title'], ['intro']] },
    blocos: [
      { i: 'title', T: 'titulo', d: { titulo: 'Slide com cores', subtitulo: '' } },
      {
        i: 'intro',
        T: 'texto',
        d: {
          texto: 'Palavra importante e trecho normal com \\textcolor{#2563eb}{azul} e \\colorbox{#fde04788}{marcador}.',
        },
      },
    ],
  },
};
const grupo = criarGrupo('texto-tabelas', CENARIOS);
const indice = (nome) => Object.keys(CENARIOS).indexOf(nome);

test('soluções da lista: caixa ao lado e um passo por solução', { timeout: 120000 }, async () => {
  const page = await abrirLimpo(grupo, 'cada', { viewport: { width: 1440, height: 1000 } });
  try {
    await page.locator('#main-preview [data-block="cada"] .item-solucao').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await aguardarLayout(page, '#main-preview [data-block="cada"]');

    // No editor a resposta aparece (é conteúdo do professor), à direita do enunciado, na mesma linha.
    const editor = await page.evaluate(() => {
      const lista = document.querySelector('#main-preview [data-block="cada"]');
      return {
        classe: lista.classList.contains('lista-tem-solucoes'),
        caixas: [...lista.querySelectorAll('.item-com-solucao')].map((linha) => {
          const enunciado = linha.querySelector('.item-enunciado').getBoundingClientRect();
          const caixa = linha.querySelector('.item-solucao');
          const r = caixa.getBoundingClientRect();
          return {
            aoLado: r.left >= enunciado.right,
            mesmaLinha: Math.abs((r.top + r.bottom) / 2 - (enunciado.top + enunciado.bottom) / 2) < enunciado.height,
            borda: getComputedStyle(caixa).borderTopStyle,
            formula: caixa.querySelectorAll('.latex-math > [aria-hidden]').length,
          };
        }),
      };
    });
    assert.equal(editor.classe, true);
    assert.deepEqual(editor.caixas, [
      { aoLado: true, mesmaLinha: true, borda: 'solid', formula: 1 },
      { aoLado: true, mesmaLinha: true, borda: 'solid', formula: 2 },
    ]);

    // Curta e longa começam junto do texto, sem espaço elástico antes da caixa.
    await page.locator('.mesa-thumb-button').nth(indice('alinhamento')).dispatchEvent('click');
    await page.locator('#main-preview [data-block="alinhamento"]').waitFor();
    await aguardarLayout(page, '#main-preview [data-block="alinhamento"]');
    await page.waitForFunction(() =>
      document
        .querySelector('#main-preview [data-block="alinhamento"] [data-solucao="1"]')
        ?.textContent.includes('\u00ad'),
    );
    const textoDaResposta = await page
      .locator('#main-preview [data-block="alinhamento"] [data-solucao="1"]')
      .textContent();
    assert.equal(
      textoDaResposta.replaceAll('\u00ad', ''),
      'resposta resposta resposta automaticamente automaticamente automaticamente',
      'hifenização só adiciona pontos de quebra, sem mudar a resposta',
    );
    // O fim de duas letras precisa ser permitido: res-pos-ta, não só res-posta.
    // Usa a fonte real da resposta e uma largura onde “respos-” cabe, mas a
    // palavra inteira não. O navegador deve aproveitar a sílaba extra com zoom.
    const quebras = await page.locator('#main-preview [data-block="alinhamento"] [data-solucao="1"]').evaluate((el) => {
      const palavra = el.textContent.split(' ')[0];
      if (palavra !== 'res\u00adpos\u00adta') return { palavra, medidas: [] };
      const fonte = getComputedStyle(el).font;
      const contexto = document.createElement('canvas').getContext('2d');
      contexto.font = fonte;
      const largura = contexto.measureText('respos-').width + 0.5;
      const medidas = [0.5, 1, 1.5].map((zoom) => {
        const prova = document.createElement('span');
        prova.textContent = palavra;
        Object.assign(prova.style, {
          position: 'fixed',
          top: '0',
          left: '0',
          display: 'block',
          font: fonte,
          width: `${largura}px`,
          zoom: String(zoom),
          hyphens: 'manual',
        });
        document.body.append(prova);
        const letra = (indice) => {
          const range = document.createRange();
          range.setStart(prova.firstChild, indice);
          range.setEnd(prova.firstChild, indice + 1);
          return [...range.getClientRects()].sort((a, b) => b.width - a.width)[0].top;
        };
        const medida = { zoom, inicio: letra(0), fimRespos: letra(6), fimTa: letra(9) };
        prova.remove();
        return medida;
      });
      return { palavra, medidas };
    });
    assert.equal(quebras.palavra, 'res\u00adpos\u00adta', 'o português permite deixar duas letras depois do hífen');
    for (const medida of quebras.medidas) {
      assert.ok(Math.abs(medida.inicio - medida.fimRespos) < 1, `respos- cabe inteiro com zoom ${medida.zoom}`);
      assert.ok(medida.fimTa > medida.fimRespos + 1, `ta passa para a próxima linha com zoom ${medida.zoom}`);
    }
    // A moldura curta acompanha o centro visual das maiúsculas do enunciado.
    // A linha-base da resposta continua alinhada à do texto ao lado.
    const centro = await page
      .locator('#main-preview [data-block="alinhamento"] .item-com-solucao')
      .first()
      .evaluate((linha) => {
        const enunciado = linha.querySelector('.item-enunciado'),
          resposta = linha.querySelector('.item-solucao');
        const medir = (el, altura = '0') => {
          const probe = document.createElement('span');
          Object.assign(probe.style, {
            display: 'inline-block',
            width: '0',
            height: altura,
            verticalAlign: 'baseline',
          });
          el.append(probe);
          const rect = probe.getBoundingClientRect();
          probe.remove();
          return rect;
        };
        const baseTexto = medir(enunciado).top,
          baseResposta = medir(resposta).top;
        const cap = medir(enunciado, '1cap').height;
        const caixa = resposta.getBoundingClientRect();
        return { visual: baseTexto - cap / 2, caixa: caixa.top + caixa.height / 2, baseTexto, baseResposta };
      });
    assert.ok(Math.abs(centro.visual - centro.caixa) < 1, `moldura centrada nas letras: ${JSON.stringify(centro)}`);
    assert.ok(
      Math.abs(centro.baseTexto - centro.baseResposta) < 1,
      'linhas-base do enunciado e da resposta continuam juntas',
    );
    const distancias = await page
      .locator('#main-preview [data-block="alinhamento"] .item-com-solucao')
      .evaluateAll((linhas) =>
        linhas.map((linha) => {
          const enunciado = linha.querySelector('.item-enunciado');
          const range = document.createRange();
          range.selectNodeContents(enunciado);
          const fimDoTexto = Math.max(...[...range.getClientRects()].map((r) => r.right));
          const resposta = linha.querySelector('.item-solucao').getBoundingClientRect();
          return { espaco: resposta.left - fimDoTexto, altura: range.getBoundingClientRect().height };
        }),
      );
    for (const { espaco, altura } of distancias)
      assert.ok(
        espaco >= 0 && espaco < altura * 2,
        `resposta próxima ao enunciado: ${JSON.stringify({ espaco, altura })}`,
      );
    if (process.env.FOTO_DIR) {
      const semPainel = await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
      await page
        .locator('#main-preview .deck-slide')
        .screenshot({ path: `${process.env.FOTO_DIR}/solucoes-editor.png` });
      await semPainel.evaluate((el) => el.remove());
    }

    await page.locator('.mesa-thumb-button').nth(indice('cada')).dispatchEvent('click');
    await page.locator('#main-preview [data-block="cada"]').waitFor();
    await aguardarLayout(page, '#main-preview [data-block="cada"]');

    // Apresentação: avança clique a clique e anota o que fica "atual" em cada passo.
    await page.locator('#present-trigger').click();
    const dialogo = page.locator('#presentation-dialog');
    await dialogo.locator('.deck-slide').first().waitFor();
    await aguardarLayout(page, '#presentation-dialog');
    await aguardarFragmentos(page);
    const passos = [];
    let opacidadeAntes = null;
    for (let i = 0; i < 40; i++) {
      const passo = await page.evaluate(() => {
        const dialogo = document.querySelector('#presentation-dialog');
        const lista = [...dialogo.querySelectorAll('.d-list')].find((el) => el.getBoundingClientRect().width > 0);
        if (!lista) return null;
        const titulo = lista.querySelector('h2')?.textContent.replaceAll('\u00ad', '').trim();
        const atual = lista.matches('[data-fragment-state="current"]')
          ? lista
          : lista.querySelector('[data-fragment-state="current"]');
        const nome = !atual
          ? '—'
          : atual === lista
            ? 'lista'
            : atual.matches('h2')
              ? 'título'
              : atual.dataset.solucao !== undefined
                ? `sol${atual.dataset.solucao}`
                : `item${[...lista.querySelectorAll(':scope > ol > li')].findIndex((li) => li === atual || li.contains(atual))}`;
        const sol0 = lista.querySelector('[data-solucao="0"]');
        return {
          titulo,
          nome,
          caixas: lista.querySelectorAll('.item-solucao').length,
          passosDaLista: lista.querySelectorAll('[data-fragment-index]').length,
          sol0: sol0
            ? { estado: sol0.dataset.fragmentState ?? null, opacidade: Number(getComputedStyle(sol0).opacity) }
            : null,
        };
      });
      if (passo) passos.push(passo);
      if (passo?.titulo === 'Cada' && passo.nome === 'item0') opacidadeAntes = passo.sol0.opacidade;
      if (passo?.titulo === 'Manual' && passo.nome === 'sol1') break;
      await page.keyboard.press('ArrowRight');
      await aguardarLayout(page, '#presentation-dialog');
      await aguardarFragmentos(page);
    }
    const sequencia = (titulo) => [
      ...new Set(passos.filter((passo) => passo.titulo === titulo).map((passo) => passo.nome)),
    ];
    assert.deepEqual(sequencia('Cada'), ['título', 'item0', 'sol0', 'item1', 'sol1', 'item2']);
    assert.deepEqual(sequencia('Fim'), ['título', 'item0', 'item1', 'item2', 'sol0', 'sol1']);
    assert.equal(opacidadeAntes, 0, 'a solução não aparece junto com o enunciado');
    const ocultas = passos.find((passo) => passo.titulo === 'Ocultas');
    assert.equal(ocultas.caixas, 0, 'lista com soluções escondidas não desenha caixa');
    // Sem revelação automática a lista aparece inteira; só as soluções esperam o clique.
    const manual = passos.filter((passo) => passo.titulo === 'Manual');
    assert.equal(manual[0].passosDaLista, 2, 'só as soluções têm passo dentro da lista');
    assert.deepEqual(sequencia('Manual'), ['lista', 'sol0', 'sol1']);
    assert.equal(manual[0].sol0.opacidade, 0, 'a primeira solução não aparece na chegada ao slide');
    if (process.env.FOTO_DIR)
      await dialogo
        .locator('.deck-slide')
        .first()
        .screenshot({ path: `${process.env.FOTO_DIR}/solucoes.png` });
    assert.deepEqual(grupo.erros, []);
  } finally {
    // A apresentação em tela cheia não pode vazar para o próximo caso.
    if (await page.locator('#presentation-dialog[open]').count()) {
      await page.keyboard.press('Escape');
      await page.locator('#presentation-dialog').waitFor({ state: 'hidden' });
    }
  }
});

async function abrirEstudio(page, slideId, blockId) {
  await page.evaluate(
    async ([s, b]) => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(s, b);
    },
    [slideId, blockId],
  );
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

test(
  'tabela: estúdio ativa heatmap, gráfico multi-série no slide e insere bloco figura ao lado',
  { timeout: 180000 },
  async () => {
    const page = await abrirLimpo(grupo, 'estudio');
    const slide = await slideAtivo(page);
    const bloco = page.locator('#main-preview [data-block="t1"]');
    await bloco.locator('.tbl-slide-table').waitFor();
    assert.equal(await bloco.locator('tbody tr').count(), 3);

    const dialog = await abrirEstudio(page, slide, 't1');

    // 1. Ativa Mapa de Calor e legenda
    await ferramenta(page, dialog, 'heatmap');
    await dialog.getByRole('switch', { name: 'Ativar mapa de calor' }).click();
    await dialog.getByRole('switch', { name: 'Mostrar legenda da escala' }).click();
    await dialog.locator('.tbl-heat-title').waitFor();

    // 2. Ativa Gráfico no bloco (modo Tabela + Gráfico) e prepara bloco figura ao lado
    await ferramenta(page, dialog, 'chart');
    await dialog.getByRole('switch', { name: 'Exibir gráfico no bloco' }).click();
    await dialog.locator('.tbl-chart svg').waitFor();
    await dialog.getByRole('button', { name: 'Inserir gráfico como bloco ao lado' }).click();
    await dialog.getByText(/Gráfico preparado para entrar ao lado/).waitFor();

    // 3. Aplica alterações e verifica renderização no slide real
    await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });

    // No slide: modo dividido (tabela + gráfico), células com heatmap e novo bloco figura
    await bloco.locator('.tbl-slide-split').waitFor();
    await bloco.locator('.tbl-slide-chart-svg svg').waitFor();
    assert.ok((await bloco.locator('td.tbl-cell-heat').count()) >= 6, 'células numéricas devem ter heatmap');
    await bloco.locator('.tbl-slide-heat-legend').waitFor();

    const figuraDerivada = page.locator('#main-preview [data-block="t1-grafico"]');
    await figuraDerivada.waitFor();
    const imgSrc = await figuraDerivada.locator('img').getAttribute('src');
    assert.ok(imgSrc && imgSrc.startsWith('data:image/svg+xml;base64,'));

    // 4. Clicar no nome da coluna no slide ordena crescente e depois decrescente
    await bloco.locator('th .tbl-slide-sort-btn', { hasText: 'Q1' }).click();
    assert.equal(await bloco.locator('tbody tr').first().locator('td').first().innerText(), 'Leste');
    await bloco.locator('th .tbl-slide-sort-btn', { hasText: 'Q1' }).click();
    assert.equal(await bloco.locator('tbody tr').first().locator('td').first().innerText(), 'Sul');

    // 5. Modo Somente gráfico oculta controles de heatmap; desabilitar gráfico restaura a tabela
    const dialog2 = await abrirEstudio(page, slide, 't1');
    await ferramenta(page, dialog2, 'chart');
    await dialog2.locator('select').first().selectOption('grafico');
    await ferramenta(page, dialog2, 'heatmap');
    await dialog2.getByRole('button', { name: 'Mostrar tabela + gráfico' }).waitFor();
    assert.equal(await dialog2.getByRole('switch', { name: 'Ativar mapa de calor' }).count(), 0);
    await ferramenta(page, dialog2, 'chart');
    await dialog2.getByRole('switch', { name: 'Exibir gráfico no bloco' }).click();
    await dialog2.locator('.tbl-table').waitFor();
    await dialog2.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await dialog2.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await dialog2.waitFor({ state: 'detached' });
    await bloco.locator('.tbl-slide-table').waitFor();
    assert.equal(await bloco.locator('.tbl-slide-chart').count(), 0);

    assert.deepEqual(grupo.erros, [], 'não deve haver erros de página');
  },
);

test('estúdio de tabela: prévia e painel compartilham a linha selecionada', { timeout: 90000 }, async () => {
  const page = await abrirLimpo(grupo, 'selecao');
  // O painel Estrutura é preferência que sobrevive à troca de projeto: devolvido no fim.
  const estrutura = page.locator('#slide-estrutura-trigger');
  const estavaAberta = (await estrutura.getAttribute('aria-pressed')) === 'true';
  if (estavaAberta) await estrutura.click();
  try {
    await page.locator('#main-preview [data-block="tabsel"]').click({ position: { x: 40, y: 20 } });
    await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
    const dialog = page.locator('dialog.block-studio-reference[open]');
    await dialog.waitFor({ state: 'visible' });
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.ferramentaAtiva = 'structure';
    });
    const linhaNoPainel = dialog.locator('.studio-options-detail select').first();
    await linhaNoPainel.waitFor();

    // prévia → painel
    await dialog.locator('[data-cell-input="3,1"]').click();
    await assert.doesNotReject(
      () =>
        page.waitForFunction(
          () => document.querySelector('dialog[open] .studio-options-detail select')?.value === '3',
          null,
          { timeout: 3000 },
        ),
      'clicar na linha 3 da prévia deveria marcar "Linha ativa" = 3 no painel',
    );

    // painel → prévia
    await linhaNoPainel.selectOption('2');
    await assert.doesNotReject(
      () =>
        page.waitForFunction(
          () => document.querySelector('dialog[open] tr[data-row="2"]')?.classList.contains('is-row-selected'),
          null,
          { timeout: 3000 },
        ),
      'escolher a linha 2 no painel deveria selecioná-la na prévia',
    );

    // a ação age sobre a linha clicada na prévia
    await dialog.locator('[data-cell-input="1,1"]').click();
    await dialog.getByRole('button', { name: 'Remover linha', exact: true }).click();
    const restantes = await page.evaluate(async () => {
      const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
      return sessaoEstudio.rascunho.data.linhas.map((l) => l[0]);
    });
    assert.deepEqual(restantes, ['Região', 'Sul', 'Leste']);
    assert.deepEqual(grupo.erros, []);
  } finally {
    await page.evaluate(async () => (await import('/src/lib/state/editorStudio.svelte.ts')).estadoEstudio.fechar());
    if (estavaAberta && (await estrutura.getAttribute('aria-pressed')) !== 'true') await estrutura.click();
  }
});

test('cores em trechos de texto (palco + Markdown) e cor do bloco inteiro', { timeout: 120000 }, async () => {
  const page = await abrirLimpo(grupo, 'cores', { viewport: { width: 1440, height: 900 } });
  try {
    const intro = page.locator('#main-preview [data-block="intro"]');
    await intro.waitFor({ state: 'visible' });

    // 1. Renderização inicial de \textcolor e \colorbox
    const spanAzul = intro.locator('.inline-color', { hasText: 'azul' });
    await spanAzul.waitFor({ state: 'visible' });
    const corAzul = await spanAzul.evaluate((el) => getComputedStyle(el).color);
    assert.equal(corAzul, 'rgb(37, 99, 235)');

    const markAmarelo = intro.locator('.inline-mark', { hasText: 'marcador' });
    await markAmarelo.waitFor({ state: 'visible' });
    const markMetrics = await markAmarelo.evaluate((el) => {
      const st = getComputedStyle(el);
      return {
        bg: st.backgroundColor,
        paddingLeft: st.paddingLeft,
        paddingRight: st.paddingRight,
        text: el.textContent,
      };
    });
    assert.ok(
      markMetrics.bg.startsWith('rgba(253, 224, 71,') || markMetrics.bg === 'rgb(253, 224, 71)',
      markMetrics.bg,
    );
    assert.equal(markMetrics.paddingLeft, '0px');
    assert.equal(markMetrics.paddingRight, '0px');
    assert.equal(markMetrics.text.replace(/\u00ad/g, ''), 'marcador');

    // Ao mudar para tema escuro, o marca-texto adapta automaticamente para manter contraste com texto claro
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    const bgEscuro = await markAmarelo.evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.notEqual(bgEscuro, markMetrics.bg, 'marca-texto deve adaptar a cor ao entrar no tema escuro');
    await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));

    // 2. Edição inline no palco: WYSIWYG (não mostra \textcolor nem \colorbox no slide)
    await intro.dblclick();
    const campo = intro.locator('[data-inline-field="texto"]');
    await campo.waitFor({ state: 'visible' });
    const textoVisivelNoSlide = await campo.textContent();
    assert.ok(
      !textoVisivelNoSlide?.includes('\\textcolor'),
      `não deveria mostrar \\textcolor no slide: ${textoVisivelNoSlide}`,
    );
    assert.ok(
      !textoVisivelNoSlide?.includes('\\colorbox'),
      `não deveria mostrar \\colorbox no slide: ${textoVisivelNoSlide}`,
    );

    await campo.evaluate((el) => {
      el.focus();
      const node = el.firstChild;
      const texto = node?.nodeValue ?? '';
      const i = texto.indexOf('importante');
      const range = document.createRange();
      range.setStart(node, i);
      range.setEnd(node, i + 'importante'.length);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
    });

    const bar = page.locator('[data-inline-color-bar]');
    await bar.waitFor({ state: 'visible' });
    await bar.locator('[data-color-control-value]').first().click();

    // Limpa o destaque azul de seleção imediatamente para o usuário ver a cor real, mantendo a barra aberta
    const selecaoLimpa = await page.evaluate(() => {
      const s = window.getSelection();
      return !s || s.rangeCount === 0 || s.isCollapsed;
    });
    assert.equal(selecaoLimpa, true, 'seleção visual deve limpar para revelar a cor aplicada');
    await bar.waitFor({ state: 'visible' });

    // Pode testar outra cor imediatamente no mesmo trecho sem re-selecionar
    await bar.locator('[data-color-control-value]').nth(1).click();

    // No slide, continua sem mostrar \textcolor e já aparece estilizado visualmente
    const textoAposCor = await campo.textContent();
    assert.ok(!textoAposCor?.includes('\\textcolor'), `não deveria expor \\textcolor no slide: ${textoAposCor}`);
    await campo.locator('[data-inline-color]', { hasText: 'importante' }).waitFor({ state: 'visible' });

    // Sai da edição inline para salvar e renderizar o MathText
    await page.locator('.block-quick-pill').getByRole('button', { name: 'Concluir', exact: true }).click();
    const spanImportante = intro.locator('.inline-color', { hasText: 'importante' });
    await spanImportante.waitFor({ state: 'visible' });

    // 3. Cor do bloco inteiro via pílula do bloco (ColorControl nativo)
    await intro.click();
    const btnCor = page.locator('.block-quick-pill').getByRole('button', { name: 'Cor', exact: true });
    await btnCor.waitFor({ state: 'visible' });
    await btnCor.click();
    await page
      .locator('.block-tools-color-popover [aria-label="Cor do texto do bloco"] [data-color-control-value]')
      .first()
      .click();
    const temCorBloco = await intro.evaluate((el) => el.classList.contains('blk-has-cor'));
    assert.equal(temCorBloco, true);

    // 4. Painel Markdown: mostra \textcolor salvo e aplica marca-texto em "normal"
    await page.locator('#markdown-panel-trigger').click();
    const ta = page.locator('.md-textarea');
    await ta.waitFor({ state: 'visible' });
    const valorMd = await ta.inputValue();
    assert.ok(
      valorMd.includes('\\textcolor{') && valorMd.includes('{importante}'),
      `esperava \\textcolor no Markdown: ${valorMd}`,
    );
    await ta.evaluate((el) => {
      const idx = el.value.indexOf('normal');
      el.focus();
      el.setSelectionRange(idx, idx + 'normal'.length);
    });
    await page.locator('.md-color-trigger').click();
    await page.locator('.md-color-popover [aria-label="Marca-texto"] [data-color-control-value]').first().click();
    const markNormal = intro.locator('.inline-mark', { hasText: 'normal' });
    await markNormal.waitFor({ state: 'visible', timeout: 5000 });

    // 5. Mudar a cor de destaque global atualiza automaticamente o texto e o marca-texto vinculados
    const corTextoAntes = await spanImportante.evaluate((el) => getComputedStyle(el).color);
    const bgMarcaAntes = await markNormal.evaluate((el) => getComputedStyle(el).backgroundColor);
    await page.evaluate(async () => {
      const { accent } = await import('/src/lib/state/accent.svelte.ts');
      accent.set('red');
    });
    await aguardarCondicao(
      page,
      ([texto, fundo]) => {
        const intro = document.querySelector('#main-preview [data-block="intro"]');
        const trecho = (classe, t) =>
          [...intro.querySelectorAll(classe)].find((el) => el.textContent.replaceAll('\u00ad', '').includes(t));
        return (
          getComputedStyle(trecho('.inline-color', 'importante')).color !== texto &&
          getComputedStyle(trecho('.inline-mark', 'normal')).backgroundColor !== fundo
        );
      },
      [corTextoAntes, bgMarcaAntes],
      { mensagem: 'as cores vinculadas não acompanharam o destaque' },
    );
    const corTextoDepois = await spanImportante.evaluate((el) => getComputedStyle(el).color);
    const bgMarcaDepois = await markNormal.evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.notEqual(corTextoDepois, corTextoAntes, 'cor do texto vinculada ao destaque deve atualizar');
    assert.notEqual(bgMarcaDepois, bgMarcaAntes, 'cor do marca-texto vinculada ao destaque deve atualizar');

    // 6. Alinhamento vertical no bloco de texto (Topo -> justify-content: flex-start)
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.setBlockAppearance(editor.slide.id, 'intro', { alinhamentoVertical: 'top' });
    });
    const valignTop = await intro.evaluate((el) => ({
      hasClass: el.classList.contains('blk-valign-top'),
      justifyContent: getComputedStyle(el).justifyContent,
      flexDirection: getComputedStyle(el).flexDirection,
    }));
    assert.equal(valignTop.hasClass, true);
    assert.equal(valignTop.flexDirection, 'column');
    assert.equal(valignTop.justifyContent, 'flex-start');
    assert.deepEqual(grupo.erros, []);
  } finally {
    await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
    if (await page.locator('.md-textarea').isVisible()) await page.locator('#markdown-panel-trigger').click();
  }
});
