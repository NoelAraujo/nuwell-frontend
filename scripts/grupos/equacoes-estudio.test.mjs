// Janelas da equação: estúdio do bloco e figura da fórmula no texto.
// Reúne equacaoAbrirEstudio e equacao-texto-figura. Uma página e um deck.
import { criarGrupo, assert, aguardarCondicao } from './grupo.mjs';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const grupo = criarGrupo('equacoes-estudio', {
  estudio: {
    d: { categoria: 'TESTE', rodape: '', cantosRetos: false },
    g: { base: 'coluna', colunas: [1], linhas: [1, 1], areas: [['eq-a'], ['eq-b']], rolagem: true },
    blocos: [
      { i: 'eq-a', T: 'equacao', d: { latex: 'y=1/x', legenda: 'Primeira equação', grafico: { ativo: false } } },
      {
        i: 'eq-b',
        T: 'equacao',
        d: { latex: '\\begin{aligned}y&=x^2\\\\z&=x+1\\end{aligned}', legenda: 'Segunda equação' },
      },
    ],
  },
  trabalho: {
    d: { categoria: 'EQUAÇÕES', rodape: '' },
    blocos: [{ i: 't', T: 'texto', d: { titulo: '', texto: 'Slide de trabalho' } }],
  },
  texto: {
    d: { categoria: 'Equação' },
    blocos: [{ i: 'tx', T: 'titulo', d: { titulo: 'A parábola $y = x^2$ no plano', subtitulo: '' } }],
  },
});

// Verificação de ausência: o clique direito não tem efeito, então a pausa é a janela
// em que um menu teria aparecido. Não há estado observável a esperar.
const ESPERA_SEM_MENU_MS = 800;

/** Caso com prazo próprio: coleta os erros desde a abertura e devolve as preferências ao que eram. */
function caso(titulo, timeout, altura, cenario, corpo) {
  test(titulo, { timeout }, async () => {
    const { page } = grupo;
    const erros = [];
    const anotar = (erro) => erros.push(erro.stack || erro.message);
    page.on('pageerror', anotar);
    const guardado = await page.evaluate(() => JSON.stringify(localStorage));
    try {
      await grupo.abrir(cenario, { viewport: { width: 1440, height: altura } });
      await corpo({ page, erros });
    } finally {
      page.off('pageerror', anotar);
      await page.evaluate((texto) => {
        localStorage.clear();
        for (const [chave, valor] of Object.entries(JSON.parse(texto))) localStorage.setItem(chave, valor);
      }, guardado);
    }
  });
}

/** Fecha o painel de estrutura e devolve a função que o reabre (o estado sobrevive à troca de projeto). */
async function fecharEstrutura(page) {
  const gatilho = page.locator('#slide-estrutura-trigger');
  if ((await gatilho.getAttribute('aria-pressed')) !== 'true') return async () => {};
  await gatilho.click();
  return async () => {
    for (let i = 0; i < 3 && (await page.locator('dialog[open]').count()); i++) await page.keyboard.press('Escape');
    if ((await gatilho.getAttribute('aria-pressed')) !== 'true') await gatilho.click();
  };
}

/** Espera a caixa do seletor parar; o editor tem animações contínuas. */
async function aguardarLayout(page, seletor) {
  await page.evaluate(() => {
    window.__assentarLayout = null;
  });
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const atual = `${r.x}|${r.y}|${r.width}|${r.height}|${el.scrollHeight}|${el.scrollWidth}|${el.scrollTop}`;
      const estado = (window.__assentarLayout ??= { anterior: null, estaveis: 0 });
      estado.estaveis = atual === estado.anterior ? estado.estaveis + 1 : 0;
      estado.anterior = atual;
      return estado.estaveis >= 3;
    },
    seletor,
    { polling: 'raf', timeout: 8000 },
  );
}

caso('Configurar bloco abre e reabre o estúdio de cada equação', 90_000, 960, 'estudio', async ({ page, erros }) => {
  const reabrirEstrutura = await fecharEstrutura(page);
  try {
    // Reproduz transformar a equação em gráfico e aplicar antes de tentar reabrir.
    await page.locator('#main-preview [data-block="eq-a"]').click({ position: { x: 40, y: 30 } });
    await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
    const initialDialog = page.locator('dialog.block-studio-reference[open]');
    await initialDialog.waitFor({ state: 'visible' });
    await page.evaluate(async () => {
      const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      sessaoEstudio.atualizarDados({ grafico: { ativo: true } });
      estadoEstudio.ferramentaAtiva = 'plot';
    });
    await initialDialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await initialDialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await initialDialog.waitFor({ state: 'detached' });
    await page.locator('#main-preview [data-block="eq-a"] .js-plotly-plot').waitFor();
    for (let i = 0; i < 6; i++) {
      const id = i % 2 ? 'eq-b' : 'eq-a';
      await page.locator(`#main-preview [data-block="${id}"]`).click({ position: { x: 40, y: 30 } });
      await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
      const dialog = page.locator('dialog.block-studio-reference[open]');
      await dialog.waitFor({ state: 'visible', timeout: 5000 });
      assert.equal(
        await page.evaluate(async () => {
          const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
          return sessaoEstudio.endereco.blockId;
        }),
        id,
      );
      if (i === 0) {
        // Prova que o menu NÃO muda depois da carga assíncrona: não há evento a esperar.
        await page.waitForTimeout(1200);
        assert.equal(
          await dialog.locator('[data-tool]').getAttribute('data-tool'),
          'plot',
          'reabrir mantém o menu de gráficos',
        );
        assert.equal(
          await page.evaluate(
            async () =>
              (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.grafico.ativo,
          ),
          true,
          'reabrir mantém o gráfico ativo',
        );

        // Uma nova abertura pode chegar antes do evento close nativo da janela anterior.
        await page.evaluate(async () => {
          const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
          const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
          const address = { ...sessaoEstudio.endereco };
          document.querySelector('dialog.block-studio-reference').close();
          estadoEstudio.abrir(address.slideId, address.blockId);
        });
        await dialog.waitFor({ state: 'visible', timeout: 5000 });
      }
      if (i % 3 === 0) await page.keyboard.press('Escape');
      else await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
    }
    assert.deepEqual(erros, []);
  } finally {
    await reabrirEstrutura();
  }
});

// Fórmula no meio de um texto: o clique ESQUERDO abre o menu e a figura vai para a janela redimensionável.
caso(
  'clique esquerdo numa fórmula do texto abre o menu e a figura numa janela redimensionável',
  150_000,
  1000,
  'texto',
  async ({ page }) => {
    const formula = page.locator('.main-preview [data-equacao-latex]').first();
    await formula.waitFor();

    // Botão direito não abre nada.
    await formula.click({ button: 'right' });
    await page.waitForTimeout(ESPERA_SEM_MENU_MS);
    assert.equal(await page.locator('.eq-menu-texto').count(), 0, 'o botão direito não deve abrir o menu');
    await page.keyboard.press('Escape');

    await formula.hover();
    await page.locator('.main-preview [data-equacao-latex][data-equacao-acao]').first().waitFor({ timeout: 60000 });
    const sublinhado = () =>
      page.evaluate(() => {
        const r = getComputedStyle(document.querySelector('[data-equacao-acao] > .latex-math'), '::after');
        return {
          esq: r.left,
          dir: r.right,
          w: parseFloat(getComputedStyle(document.querySelector('[data-equacao-acao] > .latex-math')).width),
        };
      });
    await aguardarCondicao(page, () => {
      const el = document.querySelector('[data-equacao-acao] > .latex-math');
      return Boolean(el) && parseFloat(getComputedStyle(el, '::after').left) === 0;
    });
    const aberto = await sublinhado();
    assert.equal(parseFloat(aberto.esq), 0, 'o sublinhado deveria abrir até a borda esquerda no hover');
    await page.mouse.move(5, 500);
    await aguardarCondicao(page, () => {
      const el = document.querySelector('[data-equacao-acao] > .latex-math');
      return Boolean(el) && parseFloat(getComputedStyle(el, '::after').left) > 1;
    });
    const fechado = await sublinhado();
    assert.ok(parseFloat(fechado.esq) > 1, 'o sublinhado deveria recolher sem o mouse');
    await formula.click();
    const item = page.locator('.eq-menu-texto button').first();
    await item.waitFor();
    assert.match(await item.innerText(), /Ver figura/);
    await item.click();

    const janela = page.locator('dialog.eq-figura-dialog[open]');
    await janela.waitFor();
    const canvas = janela.locator('.equation-visualization-canvas');
    await canvas.locator('svg, canvas, .js-plotly-plot').first().waitFor({ timeout: 60000 });
    const antes = await janela.boundingBox();
    const tela = await janela.locator('.eq-figura-tela').boundingBox();

    // Arrasta o canto inferior direito: a janela cresce e a figura acompanha.
    const canto = await janela.locator('.borda-se').boundingBox();
    await page.mouse.move(canto.x + canto.width / 2, canto.y + canto.height / 2);
    await page.mouse.down();
    await page.mouse.move(canto.x + 220, canto.y + 160, { steps: 6 });
    await page.mouse.up();
    await aguardarLayout(page, 'dialog.eq-figura-dialog[open] .main-svg');
    const depois = await janela.boundingBox();
    const telaDepois = await janela.locator('.eq-figura-tela').boundingBox();
    assert.ok(depois.width > antes.width + 100, `a janela deveria crescer (${antes.width} → ${depois.width})`);
    assert.ok(telaDepois.width > tela.width + 100, 'a área da figura deveria acompanhar a janela');
    const plot = await janela.locator('.main-svg').first().boundingBox();
    assert.ok(plot.width > 400, `o gráfico deveria ocupar a janela (largura ${plot.width})`);

    // Cabeçalho: engrenagem abre o painel de configurações; o zoom aumenta o texto da figura.
    assert.equal(await janela.locator('.eq-figura-painel').count(), 0, 'o painel começa fechado');
    await janela.getByRole('button', { name: 'Configurações da figura', exact: true }).first().click();
    const painel = janela.locator('.eq-figura-painel');
    await painel.waitFor();
    assert.ok(
      (await painel.locator('input, select, button[role=switch]').count()) > 2,
      'o painel deveria ter os campos do esquema',
    );
    const fonteAntes = await janela
      .locator('.main-svg .xtick text')
      .first()
      .evaluate((no) => parseFloat(getComputedStyle(no).fontSize));
    await janela.getByRole('button', { name: 'Aumentar texto' }).click();
    await janela.getByRole('button', { name: 'Aumentar texto' }).click();
    await page.waitForFunction(() => document.querySelector('.pm-zoom-valor')?.textContent.trim() === '120%');
    await page.waitForFunction((antes) => {
      const el = document.querySelector('dialog.eq-figura-dialog[open] .main-svg .xtick text');
      return Boolean(el) && parseFloat(getComputedStyle(el).fontSize) > antes;
    }, fonteAntes);
    assert.equal(await janela.locator('.pm-zoom-valor').innerText(), '120%');
    const fonteDepois = await janela
      .locator('.main-svg .xtick text')
      .first()
      .evaluate((no) => parseFloat(getComputedStyle(no).fontSize));
    assert.ok(fonteDepois > fonteAntes, `o zoom deveria aumentar o texto (${fonteAntes} → ${fonteDepois})`);
    const seletor = painel.locator('select.settings-choice').first();
    if (await seletor.count()) {
      const estilo = await seletor.evaluate((no) => {
        const c = getComputedStyle(no);
        return { aparencia: c.appearance, borda: c.borderTopWidth, alt: parseFloat(c.minHeight) };
      });
      assert.equal(estilo.aparencia, 'none', 'o dropdown deveria usar o estilo próprio, não o do navegador');
      assert.ok(estilo.alt >= 36, 'o dropdown deveria ter a altura do padrão dos controles');
    }
    // Rolagem do painel: mudar uma opção redesenha a figura, mas não leva a lista de volta ao topo.
    await painel.evaluate((no) => {
      no.scrollTop = no.scrollHeight;
    });
    const rolagemAntes = await painel.evaluate((no) => no.scrollTop);
    assert.ok(rolagemAntes > 100, 'o painel deveria ter rolado');
    const ultimoSeletor = painel.locator('select.settings-choice').last();
    await page.evaluate(() => {
      window.__svgAntesDaOpcao = document.querySelector('dialog.eq-figura-dialog[open] .main-svg');
    });
    await ultimoSeletor.selectOption({ index: 1 });
    // A opção recria a figura; só depois disso a rolagem do painel pode ser conferida.
    await page.waitForFunction(() => {
      const atual = document.querySelector('dialog.eq-figura-dialog[open] .main-svg');
      return Boolean(atual) && atual !== window.__svgAntesDaOpcao;
    });
    await aguardarLayout(page, 'dialog.eq-figura-dialog[open] .eq-figura-painel');
    const rolagemDepois = await painel.evaluate((no) => no.scrollTop);
    assert.ok(
      Math.abs(rolagemDepois - rolagemAntes) < 40,
      `a rolagem do painel deveria ficar (${rolagemAntes} → ${rolagemDepois})`,
    );
    await painel.evaluate((no) => {
      no.scrollTop = 0;
    });
    // Exportação: o PNG sai no tamanho da área da figura (não nos 640×400 da tela interna).
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      painel.getByRole('button', { name: 'Baixar PNG' }).click(),
    ]);
    const png = await readFile(await download.path());
    const larguraPng = png.readUInt32BE(16),
      alturaPng = png.readUInt32BE(20);
    const areaFigura = await janela.locator('.eq-figura-tela').boundingBox();
    assert.ok(
      Math.abs(larguraPng - areaFigura.width) <= 2 && Math.abs(alturaPng - areaFigura.height) <= 2,
      `o PNG deveria ter o tamanho da área da figura (${areaFigura.width}x${areaFigura.height}), veio ${larguraPng}x${alturaPng}`,
    );
    const interruptor = painel.locator('button[role=switch]').first();
    const marcado = await interruptor.getAttribute('aria-checked');
    await interruptor.click();
    await aguardarCondicao(
      page,
      (valor) => {
        const el = document.querySelector('dialog.eq-figura-dialog[open] button[role=switch]');
        return Boolean(el) && el.getAttribute('aria-checked') !== valor;
      },
      marcado,
      { mensagem: 'a opção não mudou depois do clique' },
    );
    assert.notEqual(await interruptor.getAttribute('aria-checked'), marcado, 'a opção deveria mudar');
    await janela.locator('.main-svg').first().waitFor();

    await page.keyboard.press('Escape');
    await janela
      .waitFor({ state: 'detached', timeout: 5000 })
      .catch(async () => assert.equal(await page.locator('dialog.eq-figura-dialog[open]').count(), 0));
  },
);

caso(
  'na apresentação em tela cheia o menu recebe cliques e a figura abre por cima',
  150_000,
  1000,
  'texto',
  async ({ page }) => {
    await page.locator('#present-trigger').click();
    const pres = page.locator('#presentation-dialog');
    await pres.waitFor({ state: 'visible' });
    const formula = pres.locator('[data-equacao-latex]').first();
    await formula.waitFor();
    await aguardarLayout(page, '#presentation-dialog .deck-slide');
    await formula.hover();
    await page
      .locator('#presentation-dialog [data-equacao-latex][data-equacao-acao]')
      .first()
      .waitFor({ timeout: 60000 });
    await formula.click();
    const menu = page.locator('.eq-menu-texto');
    await menu.waitFor();
    const item = menu.locator('button').first();
    // Com a apresentação (modal) aberta, o menu fora dela ficava inerte: o clique passava direto para o slide.
    const noTopo = await item.evaluate((botao) => {
      const r = botao.getBoundingClientRect();
      const alvo = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return botao === alvo || botao.contains(alvo);
    });
    assert.ok(noTopo, 'o item do menu deveria receber o clique na tela cheia');
    await item.click();
    const janela = page.locator('dialog.eq-figura-dialog[open]');
    await janela.waitFor();
    await janela.locator('.main-svg').first().waitFor({ timeout: 60000 });
    await janela
      .getByRole('button', { name: /fechar/i })
      .first()
      .click();
    await janela.waitFor({ state: 'hidden' });
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.slide.blocks = [
        {
          id: 'tx',
          type: 'equacao',
          data: { latex: String.raw`\begin{vmatrix}1&2\\3&4\end{vmatrix}`, legenda: '' },
        },
      ];
    });
    assert.equal(await pres.getByRole('button', { name: 'Resolver equação passo a passo (M)' }).count(), 0);
    await pres.locator('[data-block-type="equacao"] [data-equacao-latex]').click();
    await menu.getByRole('menuitem', { name: /resolver/i }).click();
    await page.locator('dialog.eq-math-dialog[open]').waitFor();
    assert.equal(await page.locator('dialog.eq-math-dialog[open]').count(), 1);
    assert.equal(await pres.isVisible(), true);
  },
);

caso(
  'inserir equação, editar LaTeX inválido sem quebrar, desfazer/refazer e persistir',
  90_000,
  1000,
  'trabalho',
  async ({ page, erros }) => {
    const estilo = await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
    try {
      // Inserção pelo card "Inserir" do palco.
      await page.locator('#slide-inserir-trigger').click();
      // O catálogo arma o tipo; o bloco nasce no clique sobre uma área vazia do slide.
      const catalogo = page.getByRole('dialog', { name: 'Catálogo de blocos' });
      await catalogo.getByRole('tab', { name: 'Ciência', exact: true }).click();
      await catalogo.getByRole('button', { name: /^Equação/ }).click();
      const conteudo = page.locator('#main-preview .deck-content');
      const caixaConteudo = await conteudo.boundingBox();
      await conteudo.click({ position: { x: caixaConteudo.width * 0.5, y: caixaConteudo.height * 0.75 } });
      await aguardarCondicao(
        page,
        async () => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return editor.slide.blocks.some((bloco) => bloco.type === 'equacao');
        },
        undefined,
        { mensagem: 'a equação não foi inserida pelo card do palco' },
      );
      const id = await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slide.blocks.find((bloco) => bloco.type === 'equacao').id;
      });
      await page.locator(`#main-preview [data-block="${id}"]`).waitFor();
      await page.locator(`#main-preview [data-block="${id}"]`).click({ position: { x: 30, y: 20 } });
      await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
      const dialogo = page.locator('dialog.block-studio-reference[open]');
      await dialogo.waitFor({ state: 'visible' });
      // O estúdio abre em "Ferramentas rápidas"; sem pinos, é preciso mostrar todas.
      if (await dialogo.locator('[data-host-mode="all"]').count())
        await dialogo.locator('[data-host-mode="all"]').click();
      // Na janela agrupada a aba já abre escolhida; só clica se o campo ainda não apareceu.
      if (!(await page.locator('#eq-latex-source').isVisible()))
        await dialogo.locator('[data-options-open="latex"]').click();
      const fonte = page.locator('#eq-latex-source');
      await fonte.waitFor({ state: 'visible' });

      // LaTeX inválido não pode quebrar o estúdio: o campo continua editável, sem erro de página.
      await fonte.fill(String.raw`\frac{1}{`);
      await aguardarCondicao(page, () => Boolean(document.querySelector('#eq-latex-source')), undefined, {
        mensagem: 'o campo de LaTeX sumiu com a expressão inválida',
      });
      assert.deepEqual(erros, [], 'LaTeX inválido não pode gerar erro de página');
      await fonte.fill(String.raw`x^2+y^2=1`);
      await dialogo.getByRole('button', { name: 'Aplicar', exact: true }).click();
      await dialogo.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialogo.waitFor({ state: 'detached' });
      const salvo = await page.evaluate(async (idBloco) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slide.blocks.find((bloco) => bloco.id === idBloco)?.data;
      }, id);
      assert.equal(salvo.latex, 'x^2+y^2=1');

      // Desfazer/refazer depois de sair do campo (o atalho global do editor).
      await page.locator('.main-preview').click({ position: { x: 5, y: 5 } });
      await page.keyboard.press('Control+z');
      await aguardarCondicao(
        page,
        async (idBloco) => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return editor.slide.blocks.find((bloco) => bloco.id === idBloco)?.data.latex !== 'x^2+y^2=1';
        },
        id,
        { mensagem: 'Ctrl+Z não desfez a edição da equação' },
      );
      await page.keyboard.press('Control+y');
      await aguardarCondicao(
        page,
        async (idBloco) => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return editor.slide.blocks.find((bloco) => bloco.id === idBloco)?.data.latex === 'x^2+y^2=1';
        },
        id,
        { mensagem: 'Ctrl+Y não refez a edição da equação' },
      );

      // Persistência depois de recarregar: espera o autosave gravar o deck em disco.
      const caminhoDeck = grupo.arquivo;
      const limite = Date.now() + 10000;
      let gravado = '';
      while (Date.now() < limite) {
        gravado = await readFile(caminhoDeck, 'utf8');
        if (gravado.includes('x^2+y^2=1')) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      assert.ok(gravado.includes('x^2+y^2=1'), 'o autosave não gravou a equação editada no deck');
      await grupo.recarregar();
      await page.locator('.filmstrip .deck-slide').first().waitFor({ state: 'attached' });
      const latex = await page.evaluate(async (idBloco) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slides.flatMap((slide) => slide.blocks).find((bloco) => bloco.id === idBloco)?.data.latex;
      }, id);
      assert.equal(latex, 'x^2+y^2=1', 'a equação editada deve sobreviver ao recarregamento');
      assert.deepEqual(erros, []);
    } finally {
      await estilo.evaluate((no) => no.remove()).catch(() => {});
    }
  },
);
