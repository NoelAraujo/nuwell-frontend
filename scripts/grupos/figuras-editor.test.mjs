// Figuras no editor: inserir pelo submenu, conveniências dos estúdios e painel Markdown com imagem local.
// Agrupa inserir-figura, estudios-conveniencia e markdown-imagens-locais (-browser.test.mjs).
import { randomBytes } from 'node:crypto';
import { createServer as criarHttp } from 'node:http';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { criarGrupo, assert, aguardarCondicao } from './grupo.mjs';
import { comCenario } from './figuras-comum.mjs';

// GIF 1×1 e PNG 1×1 válidos.
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const IMAGEM_LOCAL = `data:image/png;base64,${randomBytes(300_000).toString('base64')}`;

const figSlide = { categoria: 'TESTE', rodape: '', cantosRetos: false };
const grade = (areas, extra = {}) => ({
  base: 'coluna',
  colunas: areas[0].map(() => 1),
  linhas: areas.map(() => 1),
  areas,
  ...extra,
});

const grupo = criarGrupo('figuras-editor', {
  inserir: {
    d: figSlide,
    g: grade([['titulo'], ['primeiro']], { rolagem: true }),
    blocos: [
      { i: 'titulo', T: 'titulo', d: { titulo: 'Teste inserir figura', subtitulo: '' } },
      { i: 'primeiro', T: 'texto', d: { texto: 'Primeiro bloco' } },
    ],
  },
  estudios: {
    d: { categoria: 'TESTE', rodape: '' },
    g: grade([['eq'], ['t1'], ['at1'], ['fig1']], { rolagem: true }),
    blocos: [
      {
        i: 'eq',
        T: 'equacao',
        d: { latex: 'y=x^2', legenda: 'Parábola', grafico: { ativo: true, xMin: -2, xMax: 2 } },
      },
      {
        i: 't1',
        T: 'tabela',
        d: {
          cabecalhos: ['Região', 'Q1'],
          linhas: [
            ['Norte', '124'],
            ['Sul', '143'],
            ['Leste', '82'],
          ],
        },
      },
      {
        i: 'at1',
        T: 'atividade',
        d: {
          modalidade: 'quiz',
          pergunta: 'Qual é a derivada de $x^2$?',
          opcoes: ['2x', 'x', 'x^3'],
          indiceCorreto: 0,
        },
      },
      { i: 'fig1', T: 'figura', d: { tipo: 'imagem', imagem: '', alt: 'Gráfico pendente', legenda: '' } },
    ],
  },
  markdown: {
    d: { categoria: 'T' },
    g: { base: 'bento', colunas: [1, 1], linhas: [1], areas: [['mdfoto', 'mdtexto']] },
    blocos: [
      { i: 'mdfoto', T: 'figura', d: { imagem: IMAGEM_LOCAL, alt: 'foto da aula' } },
      { i: 'mdtexto', T: 'texto', d: { texto: 'Legenda' } },
    ],
  },
});

const abrirCenario = comCenario(grupo);

// O submenu "Figura" do menu "+ Bloco" da Estrutura: do computador, de um endereço (URL) e TikZ.
grupo.caso('submenu da Figura insere do computador, de um endereço e TikZ colado', async () => {
  // O "site externo": serve um GIF sem extensão no caminho e uma página que não é imagem.
  const externo = criarHttp((req, res) => {
    if (req.url === '/animacao') {
      res.setHeader('content-type', 'application/octet-stream');
      return res.end(GIF);
    }
    res.setHeader('content-type', 'text/html');
    res.end('<html>não é imagem</html>');
  });
  await new Promise((ok) => externo.listen(0, '127.0.0.1', ok));
  const portaExterna = externo.address().port;
  try {
    await grupo.page.emulateMedia({ reducedMotion: 'reduce' });
    await abrirCenario('inserir', {}, async (page, erros) => {
      page.setDefaultTimeout(20000);
      const base = new URL(page.url()).origin;
      const arquivoLocal = join(dirname(grupo.arquivo), 'foto-do-pc.png');
      await writeFile(arquivoLocal, PNG_1X1);
      await page.locator('#slide-inserir-trigger').waitFor();
      await page.waitForFunction(() => !document.querySelector('#main-preview [data-skeleton]'));

      // As origens da figura moram no menu "+ Bloco" da árvore da Estrutura (o botão Inserir abre o catálogo).
      const estrutura = page.locator('#slide-estrutura-trigger');
      const estruturaEstava = await estrutura.getAttribute('aria-pressed');
      if (estruturaEstava !== 'true') await estrutura.click();
      const slideAtual = await page.evaluate(
        async () => (await import('/src/lib/state/editor.svelte.ts')).editor.slide.id,
      );
      const abrirSubmenu = async () => {
        await page.locator(`.estrutura-slide[data-slide="${slideAtual}"] button.estrutura-add`).click();
        const menu = page.locator('.estrutura-menu');
        await menu.waitFor();
        await menu
          .locator('button.tem-submenu')
          .filter({ hasText: /^\s*Figura/ })
          .click();
        const submenu = menu.locator('.estrutura-submenu');
        await submenu.waitFor();
        return { menu, submenu };
      };
      const figuras = () =>
        page.evaluate(async () => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return editor.slide.blocks
            .filter((bloco) => bloco.type === 'figura')
            .map((bloco) => ({ id: bloco.id, ...bloco.data }));
        });
      // O que o projeto serve de volta: prova que o arquivo foi gravado, byte a byte.
      const gravado = async (caminho) => Buffer.from(await (await page.request.get(base + caminho)).body());

      // Clicar em "Figura" abre as quatro origens (computador, endereço, TikZ e Mermaid) e NÃO cria bloco.
      let menu;
      let { submenu } = await abrirSubmenu();
      assert.equal(await submenu.getByRole('menuitem').count(), 4, 'quatro origens');
      assert.equal(
        await page.locator('#main-preview [data-block^="figura"]').count(),
        0,
        'abrir o submenu não cria figura',
      );
      const antes = (await figuras()).length;
      const novas = async () => (await figuras()).slice(antes);

      // 1) Do computador.
      const seletor = page.waitForEvent('filechooser');
      await submenu.getByRole('menuitem', { name: /Do computador/ }).click();
      await (await seletor).setFiles(arquivoLocal);
      await page.waitForFunction(
        () => document.querySelectorAll('#main-preview [data-block^="figura"] img').length === 1,
      );
      let lista = await novas();
      assert.equal(lista.length, 1);
      assert.match(
        lista[0].imagem,
        /^\/api\/projetos\/[a-z0-9-]+\/imagens\/fig-[a-z0-9]+\.png$/,
        'referência persistente no projeto',
      );
      assert.deepEqual(await gravado(lista[0].imagem), PNG_1X1, 'arquivo gravado no projeto');

      // 2) De um endereço: primeiro um que não é imagem (erro no próprio campo), depois o GIF.
      ({ menu, submenu } = await abrirSubmenu());
      await submenu.getByRole('menuitem', { name: /endereço/ }).click();
      const campo = submenu.locator('input[type=url]');
      await campo.fill(`http://127.0.0.1:${portaExterna}/pagina`);
      await campo.press('Enter');
      await submenu.getByRole('alert').waitFor();
      assert.match(await submenu.getByRole('alert').innerText(), /não aponta para uma imagem/);
      assert.equal((await novas()).length, 1, 'endereço inválido não cria figura');
      await campo.fill(`http://127.0.0.1:${portaExterna}/animacao`);
      await submenu.getByRole('button', { name: 'Baixar' }).click();
      await page.waitForFunction(
        () => document.querySelectorAll('#main-preview [data-block^="figura"] img').length === 2,
      );
      lista = await novas();
      const gif = lista.find((item) => item.imagem.endsWith('.gif'));
      assert.ok(gif, 'o formato sai dos bytes: o GIF vira .gif mesmo sem extensão no endereço');
      assert.deepEqual(await gravado(gif.imagem), GIF, 'GIF gravado sem reencodar (continua animado)');
      assert.equal(await menu.count(), 0, 'o menu fecha depois de inserir');

      // 3) TikZ: abre um campo para colar o código; nada nasce antes de inserir.
      ({ submenu } = await abrirSubmenu());
      await submenu.getByRole('menuitem', { name: /TikZ/ }).click();
      const codigo = submenu.locator('textarea');
      await codigo.waitFor();
      assert.equal((await novas()).length, 2, 'abrir o campo não cria figura');
      assert.ok(await submenu.getByRole('button', { name: 'Inserir figura' }).isDisabled(), 'sem código não insere');
      // Documento inteiro colado: fica só o tikzpicture, e as bibliotecas vão para o bloco.
      await codigo.fill(
        '\\documentclass{standalone}\n\\usepackage{tikz}\n\\usetikzlibrary{calc, arrows.meta}\n\\begin{document}\n\\begin{tikzpicture}\n\\draw (0,0) -- (2,1);\n\\end{tikzpicture}\n\\end{document}',
      );
      await submenu.getByRole('button', { name: 'Inserir figura' }).click();
      await aguardarCondicao(page, async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slide.blocks.some((bloco) => bloco.type === 'figura' && bloco.data.tikz);
      });
      lista = await novas();
      assert.equal(lista.length, 3);
      const desenho = lista.find((item) => item.tikz);
      assert.equal(desenho.tikz, '\\begin{tikzpicture}\n\\draw (0,0) -- (2,1);\n\\end{tikzpicture}');
      assert.deepEqual(desenho.tikzBibliotecas, ['calc', 'arrows.meta']);
      assert.equal(await page.locator('.estrutura-menu').count(), 0, 'o menu fecha depois de inserir');

      assert.deepEqual(erros, [], 'navegador sem erros');
      if (estruturaEstava !== 'true') await estrutura.click();
    });
  } finally {
    await grupo.page.emulateMedia({ reducedMotion: null });
    await new Promise((ok) => externo.close(ok));
  }
});

// O botão Inserir do palco: catálogo → Figura → clique no slide cria a figura vazia, pronta para receber a imagem.
grupo.caso('Inserir → catálogo → Figura cria a figura vazia com "Substituir imagem"', () =>
  abrirCenario('inserir', {}, async (page, erros) => {
    const figuras = () =>
      page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slide.blocks.filter((b) => b.type === 'figura').map((b) => ({ id: b.id, ...b.data }));
      });
    await page.locator('#slide-inserir-trigger').click();
    const catalogo = page.locator('.block-catalog-palette');
    const cartoes = catalogo.locator('.palette-grid .palette-card');
    await cartoes.first().waitFor();
    const medir = () => cartoes.evaluateAll((itens) => itens.map((item) => item.offsetHeight));
    const alturasCatalogo = await medir();
    assert.ok(alturasCatalogo.length > 3);
    assert.equal(new Set(alturasCatalogo).size, 1, 'todos os cartões do catálogo devem ter a mesma altura');
    await catalogo.getByRole('tab', { name: 'Texto' }).click();
    assert.deepEqual([...new Set(await medir())], [alturasCatalogo[0]]);
    await catalogo.getByLabel('Buscar bloco').fill('Figura');
    assert.deepEqual([...new Set(await medir())], [alturasCatalogo[0]]);
    await catalogo.getByRole('tab', { name: 'Todos' }).click();
    await catalogo
      .locator('.palette-card')
      .filter({ has: page.locator('.palette-card-name', { hasText: /^Figura$/ }) })
      .first()
      .click();
    // Figura abre a segunda etapa: imagem, URL, TikZ ou Mermaid.
    const alturas = await catalogo.locator('.origem-figura .palette-card').evaluateAll((opcoes) =>
      opcoes.map((opcao) => opcao.offsetHeight),
    );
    assert.equal(alturas.length, 4);
    assert.equal(new Set(alturas).size, 1, 'Imagem, URL, TikZ e Mermaid devem ter a mesma altura');
    const descricoes = await catalogo
      .locator('.origem-figura .palette-card .palette-card-desc')
      .evaluateAll((itens) => itens.map((item) => item.textContent?.trim() ?? ''));
    assert.equal(descricoes.length, 4, 'Imagem, URL, TikZ e Mermaid devem ter descrição');
    assert.ok(descricoes.every((texto) => texto.length > 0));
    await catalogo.getByRole('button', { name: /^Imagem\b/ }).click();
    await catalogo.waitFor({ state: 'detached' });
    assert.equal((await figuras()).length, 0, 'escolher no catálogo ainda não cria o bloco');
    await page.locator('#main-preview .deck-slide').click({ position: { x: 200, y: 200 } });
    await aguardarCondicao(page, async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.slide.blocks.some((b) => b.type === 'figura');
    });
    const [nova, ...outras] = await figuras();
    assert.equal(outras.length, 0);
    assert.equal(nova.imagem, '');
    const quadro = page.locator(`#main-preview [data-block="${nova.id}"] .figure-media--vazia`);
    await quadro.waitFor();
    assert.match(await quadro.innerText(), /Substituir imagem/);

    // Atividade interativa, Cronômetro e Dispositivo também abrem subtelas com cartões uniformes e criam o subtipo escolhido.
    const verificarSubtela = async (nomeCard, qtdEsperada, nomeSubopcao, tipoEsperado, campo, valorEsperado) => {
      await page.locator('#slide-inserir-trigger').click();
      await catalogo.locator('.palette-grid .palette-card').first().waitFor();
      await catalogo
        .locator('.palette-card')
        .filter({ has: page.locator('.palette-card-name', { hasText: nomeCard }) })
        .first()
        .click();
      const opcoes = catalogo.locator('.origem-figura .palette-card');
      await opcoes.first().waitFor();
      const hs = await opcoes.evaluateAll((els) => els.map((el) => el.offsetHeight));
      assert.equal(hs.length, qtdEsperada, `${nomeCard} deve exibir ${qtdEsperada} subopções`);
      assert.equal(new Set(hs).size, 1, `todas as subopções de ${nomeCard} devem ter a mesma altura`);
      await catalogo.getByRole('button', { name: nomeSubopcao }).click();
      await catalogo.waitFor({ state: 'detached' });
      await page.locator('#main-preview .deck-slide').click({ position: { x: 320, y: 260 } });
      await aguardarCondicao(
        page,
        async ([t, c, v]) => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return editor.slide.blocks.some((b) => b.type === t && b.data[c] === v);
        },
        [tipoEsperado, campo, valorEsperado],
      );
    };
    await verificarSubtela(/^Atividade interativa$/, 4, /^Votação\b/, 'atividade', 'modalidade', 'votacao');
    await verificarSubtela(/^Cronômetro$/, 2, /^Relógio ao vivo\b/, 'relogio', 'modo', 'relogio');
    await verificarSubtela(/^Dispositivo$/, 4, /^Notebook\b/, 'dispositivo', 'aparelho', 'notebook');
    assert.deepEqual(erros, []);
  }),
);

grupo.caso('estúdios: prévia de gráfico, Aplicar sem fechar, editar pergunta, substituir imagem e ordenar tabela', () =>
  abrirCenario('estudios', { viewport: { width: 1440, height: 1000 } }, async (page, erros) => {
    const abrirEstudio = (blockId) =>
      page.evaluate(async (b) => {
        const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        estadoEstudio.abrir(editor.slide.id, b);
      }, blockId);
    const dadosDoBloco = (blockId) =>
      page.evaluate(async (id) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slide.blocks.find((bloco) => bloco.id === id)?.data;
      }, blockId);
    await page.locator('.filmstrip .deck-slide').first().waitFor({ state: 'attached' });
    const estilo = await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
    try {
      // A3: o estúdio de equação mostra o gráfico ativo, com o Aplicar liberado.
      await abrirEstudio('eq');
      const dialogoEq = page.locator('dialog.generic-studio[open]');
      await dialogoEq.waitFor();
      await dialogoEq.locator('.eq-plot .equation-visualization-canvas').waitFor({ state: 'attached', timeout: 30000 });
      const pronto = await aguardarCondicao(
        page,
        async () => {
          const { uiEquacao } = await import('/src/lib/block-studio/equacao/ui.svelte.ts');
          return uiEquacao.pronto;
        },
        undefined,
        { timeout: 30000, mensagem: 'o gráfico da equação não terminou na prévia do estúdio' },
      );
      assert.equal(pronto, true);
      assert.equal(await dialogoEq.getByRole('button', { name: 'Aplicar', exact: true }).isEnabled(), true);
      await dialogoEq.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialogoEq.waitFor({ state: 'detached' });

      // B6: Aplicar mantém a janela aberta, confirma e aceita um segundo Aplicar; Cancelar fecha.
      await abrirEstudio('t1');
      const dialogoTabela = page.locator('dialog.generic-studio[open]');
      await dialogoTabela.waitFor();
      const atualizar = (rotulo) =>
        page.evaluate(async (rotulo) => {
          const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
          sessaoEstudio.atualizarDados({ cabecalhos: ['Região', rotulo] });
        }, rotulo);
      await atualizar('Q1 (a)');
      await dialogoTabela.getByRole('button', { name: 'Aplicar', exact: true }).click();
      await dialogoTabela.waitFor({ state: 'visible' });
      await dialogoTabela.getByText(/Alterações aplicadas/).waitFor();
      await atualizar('Q1 (b)');
      await dialogoTabela.getByRole('button', { name: 'Aplicar', exact: true }).click();
      await dialogoTabela.getByText(/Alterações aplicadas/).waitFor();
      assert.equal((await dadosDoBloco('t1')).cabecalhos[1], 'Q1 (b)', 'o segundo Aplicar precisa gravar');
      await dialogoTabela.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialogoTabela.waitFor({ state: 'detached' });
      assert.equal(
        (await dadosDoBloco('t1')).cabecalhos[1],
        'Q1 (b)',
        'Cancelar depois de Aplicar não desfaz o que foi gravado',
      );

      // "Aplicar e fechar" grava e fecha na mesma ação.
      await abrirEstudio('t1');
      const dialogoFechar = page.locator('dialog.generic-studio[open]');
      await dialogoFechar.waitFor();
      await atualizar('Q1 (c)');
      await dialogoFechar.getByRole('button', { name: 'Aplicar e fechar', exact: true }).click();
      await dialogoFechar.waitFor({ state: 'detached' });
      assert.equal((await dadosDoBloco('t1')).cabecalhos[1], 'Q1 (c)', 'Aplicar e fechar grava');

      // B12a: o duplo clique na atividade abre o estúdio já no conteúdo dela.
      const blocoAtividade = page.locator('#main-preview [data-block="at1"]');
      await blocoAtividade.dblclick({ position: { x: 20, y: 20 } });
      const dialogoAtividade = page.locator('dialog.generic-studio[open]');
      await dialogoAtividade.waitFor();
      await dialogoAtividade.locator('[data-tool="activityContent"]').waitFor();
      assert.match(await dialogoAtividade.locator('[data-tool="activityContent"]').innerText(), /Enunciado|Conteúdo/i);
      await dialogoAtividade.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialogoAtividade.waitFor({ state: 'detached' });

      // B12b: o selo "Substituir imagem" abre o estúdio de figura já no modo de troca.
      const selo = page.locator('.main-preview [data-block="fig1"] .figure-placeholder-badge');
      await selo.waitFor();
      assert.equal(await selo.evaluate((el) => el.tagName), 'BUTTON', 'o selo precisa ser uma ação de verdade');
      await selo.click();
      const dialogoFigura = page.locator('dialog.block-studio--figure[open]');
      try {
        await dialogoFigura.waitFor({ timeout: 30000 });
      } catch (erro) {
        throw new Error(`${erro.message}\npageerrors: ${JSON.stringify(erros)}`, { cause: erro });
      }
      await dialogoFigura.locator('[data-figure-file]').waitFor({ state: 'visible', timeout: 30000 });
      await dialogoFigura.locator('[data-figure-close]').last().click();
      await dialogoFigura.waitFor({ state: 'detached' });

      // B12c: "Aplicar esta ordem aos dados" no cabeçalho persiste a ordem no deck.
      await abrirEstudio('t1');
      const dialogoOrdenar = page.locator('dialog.generic-studio[open]');
      await dialogoOrdenar.waitFor();
      await dialogoOrdenar.locator('.tbl-sheet-col-head').nth(1).locator('button').click();
      await dialogoOrdenar.getByRole('menuitem', { name: 'Aplicar esta ordem aos dados' }).click();
      await dialogoOrdenar.getByRole('button', { name: 'Aplicar', exact: true }).click();
      await dialogoOrdenar.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialogoOrdenar.waitFor({ state: 'detached' });
      const linhas = (await dadosDoBloco('t1')).linhas.map((linha) => linha[0]);
      assert.deepEqual(linhas, ['Leste', 'Norte', 'Sul'], 'a ordem aplicada pelo cabeçalho precisa chegar ao deck');

      assert.deepEqual(erros, [], 'não deve haver erros de página');
    } finally {
      await estilo.evaluate((no) => no.remove());
    }
  }),
);

// Regressão do travamento do painel Markdown: imagens locais são `data:` no deck e o painel
// agora exibe uma referência curta. No grupo, o painel mostra o deck inteiro (mais texto que no original).
grupo.caso('painel Markdown não despeja imagens locais no texto e preserva a imagem ao editar', () =>
  abrirCenario('markdown', {}, async (page, erros) => {
    await page.locator('#main-preview [data-block="mdfoto"]').waitFor();
    await page.locator('#markdown-panel-trigger').click();
    const textarea = page.locator('.painel-markdown .md-textarea');
    await textarea.waitFor();
    const modos = page.locator('.painel-markdown .md-mode-btn');
    const modoAntes = await modos.evaluateAll((els) =>
      els.findIndex((el) => el.matches('[aria-pressed=true], [aria-selected=true], .active, .is-active')),
    );
    try {
      for (const modo of [0, 1]) {
        await modos.nth(modo).click();
        await page.waitForFunction(() =>
          document.querySelector('.painel-markdown .md-textarea')?.value.includes('nuwell-local:'),
        );
        const texto = await textarea.inputValue();
        assert.ok(
          texto.length < 5000,
          `modo ${modo}: o painel mostra referência curta, não ${texto.length} caracteres`,
        );
        assert.ok(!texto.includes('base64,'), `modo ${modo}: sem base64 no texto do painel`);
      }

      // Editar o texto pelo painel aplica a edição e mantém a imagem inteira no deck.
      await textarea.click();
      await page.keyboard.press('Control+End');
      await page.keyboard.type('\n\n');
      await page.waitForFunction(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.paraNDJSON().includes('"mdfoto"');
      });
      // A aplicação é adiada (debounce): espera o painel voltar a "sincronizado".
      await page.locator('.painel-markdown .md-status-pill.is-applying').waitFor({ state: 'detached' });
      await page.locator('.painel-markdown .md-status-pill.is-ok').waitFor();
      const estado = await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const figura = editor.slide.blocks.find((b) => b.id === 'mdfoto');
        return { imagem: figura.data.imagem.length, alt: figura.data.alt };
      });
      assert.equal(estado.imagem, IMAGEM_LOCAL.length, 'a imagem local continua inteira no deck');
      assert.equal(estado.alt, 'foto da aula');
      assert.deepEqual(erros, []);
    } finally {
      if (modoAntes >= 0) await modos.nth(modoAntes).click();
      await page.locator('#markdown-panel-trigger').click();
    }
  }),
);
