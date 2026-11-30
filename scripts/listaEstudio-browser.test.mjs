// MEMÓRIA: não remover este import. Use npm test -- scripts/listaEstudio-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
// Estúdio da lista num navegador real: itens como esboço (Enter, Tab), marcadores
// e as amostras de cor (o clique nelas não fazia nada no estúdio genérico).
// Rodar: node --test scripts/listaEstudio-browser.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

async function launchBrowser() {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true });
  } catch {
    for (const executablePath of ['/usr/bin/chromium-browser', '/usr/bin/chromium', '/usr/bin/google-chrome']) {
      try {
        return await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
      } catch {
        /* tenta o próximo */
      }
    }
    throw new Error('Chrome/Chromium não encontrado para o teste de navegador.');
  }
}

const deckCom = (dados) =>
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Estúdio da lista' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'TESTE', rodape: '', cantosRetos: false },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['lista']], rolagem: true },
    },
    { i: 'lista', T: 'lista', d: dados },
  ]
    .map((item) => JSON.stringify(item))
    .join('\n') + '\n';

/** Sobe um projeto temporário com o deck, abre o estúdio da lista e entrega os atalhos. */
async function comEstudioDaLista(deck, corpo) {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-lista-estudio-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), deck);
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await launchBrowser();
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.locator('#main-preview [data-block="lista"]').waitFor();
    const rascunho = () =>
      page.evaluate(async () => {
        const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
        return JSON.parse(JSON.stringify(sessaoEstudio.rascunho));
      });
    const abrirFerramenta = async (id) => {
      const voltar = page.locator('dialog[open] [data-options-back]');
      if (await voltar.count()) await voltar.click();
      const rapida = page.locator(`dialog[open] [data-module-tool="${id}"]`);
      if (await rapida.count()) await rapida.click();
      else await page.locator(`dialog[open] [data-options-open="${id}"]`).click();
      await page.locator(`dialog[open] .studio-tool[data-tool="${id}"]`).waitFor();
    };
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(1, 'lista');
    });
    await page.locator('dialog[open]').waitFor();
    await corpo({ page, rascunho, abrirFerramenta });
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
    await rm(root, { recursive: true, force: true });
  }
}

const DECK = deckCom({
  titulo: 'Passos',
  itens: ['Esquerda', 'Direita'],
  estrutura: [{ texto: 'Esquerda', filhos: [{ texto: 'x → 1⁻' }] }, { texto: 'Direita' }],
});

test('estúdio da lista: itens, subitens, marcadores e cores chegam ao bloco', { timeout: 90000 }, () =>
  comEstudioDaLista(DECK, async ({ page, rascunho, abrirFerramenta }) => {
    // Itens: digitar, Enter cria o próximo, Tab vira subitem — itens e estrutura juntos.
    await abrirFerramenta('items');
    await page.locator('dialog[open] [data-linha="2"]').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' também');
    await page.keyboard.press('Enter');
    await page.keyboard.type('x → 1⁺');
    await page.keyboard.press('Tab');
    let dados = (await rascunho()).data;
    assert.deepEqual(dados.itens, ['Esquerda', 'Direita também']);
    assert.deepEqual(dados.estrutura[1], { texto: 'Direita também', filhos: [{ texto: 'x → 1⁺' }] });
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.linha), '3', 'o foco segue o item criado');

    // Marcadores: números nos itens.
    await abrirFerramenta('markers');
    await page
      .locator('dialog[open] .lista-segmentos')
      .first()
      .getByRole('button', { name: /Números/ })
      .click();
    assert.equal((await rascunho()).data.ordenada, true);
    assert.equal((await page.locator('dialog[open] .preview-canvas .d-list ol').count()) > 0, true);

    // Centro: o número vai junto com o texto (marcador dentro da linha).
    await abrirFerramenta('spacing');
    await page
      .locator('dialog[open] .lista-segmentos')
      .getByRole('button', { name: /Centro/ })
      .click();
    assert.equal((await rascunho()).aparencia?.alinhamento, 'center');
    const centro = await page.evaluate(() => {
      const ol = document.querySelector('dialog[open] .preview-canvas .d-list ol');
      const li = ol.querySelector('li');
      const caixa = ol.getBoundingClientRect();
      const texto = document.createRange();
      texto.selectNodeContents(li.querySelector('span') ?? li);
      const linha = texto.getBoundingClientRect();
      return {
        posicao: getComputedStyle(ol).listStylePosition,
        folgaEsquerda: linha.left - caixa.left,
        folgaDireita: caixa.right - linha.right,
      };
    });
    assert.equal(centro.posicao, 'inside');
    assert.ok(
      centro.folgaEsquerda > centro.folgaDireita,
      `o número ocupa espaço à esquerda do texto centralizado (${JSON.stringify(centro)})`,
    );
    if (process.env.FOTO) await page.screenshot({ path: process.env.FOTO });

    // Cores: o clique na amostra pinta os itens; "Usar cor do tema" desfaz.
    await abrirFerramenta('textColors');
    const amostra = page.locator('dialog[open] [data-ak="corTexto"][data-color-value]').nth(2);
    const cor = await amostra.getAttribute('data-color-value');
    await amostra.click();
    assert.equal((await rascunho()).aparencia?.corTexto, cor);
    const pintada = await page.evaluate(
      () => getComputedStyle(document.querySelector('dialog[open] .preview-canvas .d-list li')).color,
    );
    const esperada = await page.evaluate((valor) => {
      const el = document.createElement('i');
      el.style.color = valor;
      document.body.append(el);
      const c = getComputedStyle(el).color;
      el.remove();
      return c;
    }, cor);
    assert.equal(pintada, esperada, 'a prévia mostra a cor escolhida');
    await page.locator('dialog[open] [data-ak="corTexto"][data-color-reset]').click();
    assert.equal((await rascunho()).aparencia?.corTexto, undefined);
    await page.locator('dialog[open] [data-ak="corSecundaria"][data-color-value]').nth(1).click();
    const corTitulo = (await rascunho()).aparencia?.corSecundaria;
    assert.ok(corTitulo, 'a cor do título também responde ao clique');

    // Cor do marcador (gravada em data).
    await page.locator('dialog[open] [data-k="corMarcador"][data-color-value]').nth(1).click();
    const corMarcador = (await rascunho()).data.corMarcador;
    assert.ok(corMarcador, 'cor do marcador gravada');
    assert.equal(
      (await page.evaluate(
        () => getComputedStyle(document.querySelector('dialog[open] .preview-canvas .d-list li'), '::marker').color,
      )) !== '',
      true,
    );

    // Colar várias linhas cria itens; recuo vira subitem.
    await abrirFerramenta('items');
    await page.locator('dialog[open] [data-linha="0"]').click();
    await page.keyboard.press('End');
    await page.evaluate(() => {
      const campo = document.querySelector('dialog[open] [data-linha="0"]');
      const dados = new DataTransfer();
      dados.setData('text/plain', ' (lado A)\n- Limite\n  - pela esquerda');
      campo.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dados, bubbles: true, cancelable: true }));
    });
    dados = (await rascunho()).data;
    assert.deepEqual(dados.itens.slice(0, 2), ['Esquerda (lado A)', 'Limite']);
    assert.deepEqual(dados.estrutura[0].filhos, [{ texto: 'x → 1⁻' }], 'o subitem continua do item onde estava');
    assert.deepEqual(dados.estrutura[1], { texto: 'Limite', filhos: [{ texto: 'pela esquerda' }] });

    // Termo antes do item.
    await page.locator('dialog[open] [data-linha="2"]').click();
    await page.locator('dialog[open] .lista-barra').getByRole('button', { name: 'Termo antes do item' }).click();
    await page.keyboard.type('Def.');
    assert.equal((await rascunho()).data.estrutura[1].rotulo, 'Def.');
    assert.equal(await page.locator('dialog[open] .preview-canvas .item-label').first().innerText(), 'Def.');

    // Título menor que os itens.
    await abrirFerramenta('listTitle');
    await page.locator('dialog[open] .lista-segmentos').getByRole('button', { name: 'Menor' }).click();
    const tamanhos = await page.evaluate(() => {
      const raiz = document.querySelector('dialog[open] .preview-canvas .d-list');
      return [
        parseFloat(getComputedStyle(raiz.querySelector('h2')).fontSize),
        parseFloat(getComputedStyle(raiz.querySelector(':scope > ol, :scope > ul')).fontSize),
      ];
    });
    assert.ok(tamanhos[0] < tamanhos[1], `título menor que os itens (${tamanhos})`);
    if (process.env.FOTO_DIR) await page.screenshot({ path: `${process.env.FOTO_DIR}/titulo.png` });

    // Numeração "a)" começando em 3.
    await abrirFerramenta('markers');
    await page.locator('dialog[open] .lista-numeros').getByRole('button', { name: 'a)' }).click();
    await page.locator('dialog[open] #lista-inicio').fill('3');
    const ol = await page.evaluate(() => {
      const lista = document.querySelector('dialog[open] .preview-canvas .d-list > ol');
      return { start: lista.getAttribute('start'), tipo: getComputedStyle(lista).listStyleType };
    });
    assert.deepEqual(ol, { start: '3', tipo: 'nuwell-lista-alfa-paren' });
    if (process.env.FOTO_DIR) await page.screenshot({ path: `${process.env.FOTO_DIR}/numeros.png` });
    await abrirFerramenta('items');
    assert.equal(
      await page.locator('dialog[open] .lista-marcador').first().innerText(),
      'c)',
      'o editor mostra o mesmo número do slide',
    );
    assert.equal(
      await page.locator('dialog[open] .lista-marcador').nth(4).innerText(),
      'd)',
      'o item com termo não conta',
    );
    const numeroNoSlide = await page.evaluate(() => {
      const itens = [...document.querySelectorAll('dialog[open] .preview-canvas .d-list > ol > li')];
      return itens.map((li) => getComputedStyle(li, '::marker').content);
    });
    assert.equal(numeroNoSlide.length, 3);
    if (process.env.FOTO_DIR) await page.screenshot({ path: `${process.env.FOTO_DIR}/itens-termo.png` });
    await abrirFerramenta('markers');

    // Sem marcador libera "à direita"; voltar a um marcador solta a direita.
    await page
      .locator('dialog[open] .lista-segmentos')
      .first()
      .getByRole('button', { name: /Pontos/ })
      .click();
    await page
      .locator('dialog[open] .lista-simbolos')
      .getByRole('button', { name: /Nenhum/ })
      .click();
    await abrirFerramenta('spacing');
    await page.locator('dialog[open] .lista-segmentos').getByRole('button', { name: /Duas/ }).click();
    await page
      .locator('dialog[open] .lista-segmentos')
      .getByRole('button', { name: /Direita/ })
      .click();
    assert.equal((await rascunho()).aparencia.alinhamento, 'right');
    assert.equal(
      await page.evaluate(
        () => getComputedStyle(document.querySelector('dialog[open] .preview-canvas .d-list > ul')).columnCount,
      ),
      '2',
    );
    if (process.env.FOTO_DIR) await page.screenshot({ path: `${process.env.FOTO_DIR}/direita-colunas.png` });
    await abrirFerramenta('markers');
    await page.locator('dialog[open] .lista-simbolos').getByRole('button', { name: /Seta/ }).click();
    assert.equal((await rascunho()).aparencia?.alinhamento, undefined, 'com marcador a direita volta para a esquerda');
    assert.equal((await rascunho()).data.marcador, 'seta');

    await page.locator('dialog[open] .studio-footer button.primary').click();
    await page
      .locator('dialog[open]')
      .waitFor({ state: 'detached' })
      .catch(() => {});
    const salvo = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return JSON.parse(JSON.stringify(editor.slides[0].blocks.find((bloco) => bloco.id === 'lista')));
    });
    assert.equal(salvo.aparencia.corSecundaria, corTitulo);
    assert.equal(salvo.data.ordenada, undefined, 'voltou para pontos no meio do teste');
    assert.equal(salvo.data.marcador, 'seta');
    assert.equal(salvo.data.estiloNumero, 'a)');
    assert.equal(salvo.data.inicio, 3);
    assert.equal(salvo.data.tamanhoTitulo, 'menor');
    assert.equal(salvo.data.colunas, 2);
    assert.equal(salvo.data.corMarcador, corMarcador);
    const erros = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const { abrir } = await import('/src/lib/deck/ndjson.ts');
      const r = abrir(editor.paraNDJSON());
      return r.ok ? [] : [r.erro];
    });
    assert.deepEqual(erros, [], 'o arquivo salvo passa na validação');
  }),
);

test(
  'lista horizontal: só liga quando cabe, separa os itens e volta à vertical quando deixa de caber',
  { timeout: 90000 },
  () =>
    comEstudioDaLista(
      deckCom({ titulo: 'Funções', itens: ['Seno', 'Cosseno', 'Tangente'] }),
      async ({ page, rascunho, abrirFerramenta }) => {
        await abrirFerramenta('spacing');
        const botao = page
          .locator('dialog[open] .lista-segmentos')
          .first()
          .getByRole('button', { name: /Horizontal/ });
        assert.equal(await botao.isEnabled(), true, 'três itens curtos cabem lado a lado');
        await botao.click();
        assert.equal((await rascunho()).data.disposicao, 'horizontal');
        const lado = await page.evaluate(() => {
          const itens = [...document.querySelectorAll('dialog[open] .preview-canvas .d-list > ul > li')];
          const topos = itens.map((li) => Math.round(li.getBoundingClientRect().top));
          return {
            mesmaLinha: new Set(topos).size === 1,
            separador: getComputedStyle(itens[0], '::after').content,
            ultimo: getComputedStyle(itens.at(-1), '::after').content,
            ponto: getComputedStyle(itens[0].parentElement).listStyleType,
          };
        });
        assert.deepEqual(lado, { mesmaLinha: true, separador: '"|"', ultimo: 'none', ponto: 'none' });

        await page.locator('dialog[open] .lista-simbolos').getByRole('button', { name: /Ponto/ }).click();
        assert.equal((await rascunho()).data.separador, 'ponto');
        await page
          .locator('dialog[open] .lista-segmentos')
          .last()
          .getByRole('button', { name: /Direita/ })
          .click();
        assert.equal((await rascunho()).aparencia.alinhamento, 'right', 'lado a lado a direita é permitida');

        // Números continuam possíveis.
        await abrirFerramenta('markers');
        await page
          .locator('dialog[open] .lista-segmentos')
          .first()
          .getByRole('button', { name: /Números/ })
          .click();
        assert.equal(await page.locator('dialog[open] .lista-simbolos').count(), 0);
        const numero = await page.evaluate(() => {
          const li = document.querySelector('dialog[open] .preview-canvas .d-list > ol > li');
          return {
            display: getComputedStyle(li).display,
            tipo: getComputedStyle(li.parentElement).listStyleType,
            posicao: getComputedStyle(li.parentElement).listStylePosition,
          };
        });
        assert.deepEqual(
          numero,
          { display: 'list-item', tipo: 'decimal', posicao: 'inside' },
          'o número fica na linha, antes do item',
        );
        if (process.env.FOTO_DIR) await page.screenshot({ path: `${process.env.FOTO_DIR}/horizontal.png` });

        // Um item longo demais: o slide volta à vertical e o estúdio diz por quê.
        await abrirFerramenta('items');
        await page.locator('dialog[open] [data-linha="1"]').fill('Cosseno hiperbólico inverso');
        assert.equal(await page.locator('dialog[open] .preview-canvas .d-list.lista-horizontal').count(), 0);
        assert.match(await page.locator('dialog[open] .lista-aviso').innerText(), /item 2 tem 27 caracteres/);
        assert.equal((await rascunho()).data.disposicao, 'horizontal', 'a escolha fica guardada');
        if (process.env.FOTO_DIR) await page.screenshot({ path: `${process.env.FOTO_DIR}/horizontal-voltou.png` });
        await page.locator('dialog[open] [data-linha="1"]').fill('Cosseno');
        assert.equal(
          await page.locator('dialog[open] .preview-canvas .d-list.lista-horizontal').count(),
          1,
          'cabendo de novo, volta para a horizontal',
        );

        // Lista que não cabe: o botão fica desligado com o motivo.
        await page.locator('dialog[open] [data-linha="0"]').fill('Uma função trigonométrica');
        await abrirFerramenta('spacing');
        await page
          .locator('dialog[open] .lista-segmentos')
          .first()
          .getByRole('button', { name: /Vertical/ })
          .click();
        assert.equal(
          await page
            .locator('dialog[open] .lista-segmentos')
            .first()
            .getByRole('button', { name: /Horizontal/ })
            .isDisabled(),
          true,
        );
      },
    ),
);

test('estúdio da lista: solução de cada item e quando ela aparece', { timeout: 90000 }, () =>
  comEstudioDaLista(
    deckCom({ titulo: 'Exercícios', itens: ['Calcule 2+2', 'Calcule 3·3'], ordenada: true }),
    async ({ page, rascunho, abrirFerramenta }) => {
      await abrirFerramenta('items');
      assert.equal(
        await page.locator('dialog[open] .lista-estudio').getByText('Mostrar soluções').count(),
        0,
        'sem solução não há o que mostrar',
      );

      // Botão "Solução" no item selecionado: abre o campo ao lado do enunciado, com foco.
      await page.locator('dialog[open] [data-linha="0"]').click();
      await page
        .locator('dialog[open] .lista-barra')
        .getByRole('button', { name: /Solução do item/ })
        .click();
      assert.equal(await page.evaluate(() => document.activeElement?.dataset.linhaSolucao), '0');
      await page.keyboard.type('$4$');
      let dados = (await rascunho()).data;
      assert.deepEqual(
        dados.estrutura,
        [{ texto: 'Calcule 2+2', solucao: '$4$' }, { texto: 'Calcule 3·3' }],
        'a solução obriga a estrutura',
      );
      assert.deepEqual(dados.itens, ['Calcule 2+2', 'Calcule 3·3']);
      await page.locator('dialog[open] .preview-canvas .item-solucao .latex-math [aria-hidden]').waitFor();

      // Quando aparecem: padrão apaga a chave; as outras gravam.
      await page.locator('dialog[open] .lista-segmentos').getByRole('button', { name: 'Todas no fim' }).click();
      assert.equal((await rascunho()).data.solucoes, 'fim');
      await page.locator('dialog[open] .lista-segmentos').getByRole('button', { name: 'Escondidas' }).click();
      assert.equal((await rascunho()).data.solucoes, 'ocultas');
      assert.equal(
        await page.locator('dialog[open] .preview-canvas .item-solucao').count(),
        0,
        'escondidas não aparecem no slide',
      );
      await page.locator('dialog[open] .lista-segmentos').getByRole('button', { name: 'Depois de cada' }).click();
      assert.equal('solucoes' in (await rascunho()).data, false);
      if (process.env.FOTO_DIR) await page.screenshot({ path: `${process.env.FOTO_DIR}/estudio-solucao.png` });

      // Apagar o texto e Backspace no campo vazio desliga a solução.
      await page.locator('dialog[open] [data-linha-solucao="0"]').fill('');
      await page.locator('dialog[open] [data-linha-solucao="0"]').press('Backspace');
      dados = (await rascunho()).data;
      assert.deepEqual(dados.estrutura, [{ texto: 'Calcule 2+2' }, { texto: 'Calcule 3·3' }]);
      assert.equal(await page.locator('dialog[open] [data-linha-solucao]').count(), 0);
    },
  ),
);

test(
  'lista: cores sugeridas acompanham destaque; cor manual permanece fixa após salvar e reabrir',
  { timeout: 120000 },
  () =>
    comEstudioDaLista(
      deckCom({ titulo: 'Título', itens: ['Primeiro', 'Segundo'], ordenada: true }),
      async ({ page, rascunho, abrirFerramenta }) => {
        await abrirFerramenta('textColors');
        await page.locator('dialog[open] [data-ak="corTexto"][data-color-value]').nth(2).click();
        await page.locator('dialog[open] [data-ak="corSecundaria"][data-color-value]').nth(1).click();
        await page.locator('dialog[open] [data-k="corMarcador"][data-color-value]').nth(2).click();
        const draft = await rascunho();
        assert.equal(draft.aparencia.corTexto, 'var(--harmonia-text-2)');
        assert.equal(draft.aparencia.corSecundaria, 'var(--harmonia-text-1)');
        assert.equal(draft.data.corMarcador, 'var(--harmonia-annotation-2)');
        const colors = () =>
          page.evaluate(() => {
            const root = document.querySelector('dialog[open] .preview-canvas .d-list');
            return [
              getComputedStyle(root.querySelector('li')).color,
              getComputedStyle(root.querySelector('h2')).color,
              getComputedStyle(root.querySelector('li'), '::marker').color,
            ];
          });
        const oldColors = await colors();
        await page.evaluate(async () => {
          const { accent } = await import('/src/lib/state/accent.svelte.ts');
          accent.set('red');
        });
        await aguardarCondicao(
          page,
          (anteriores) => {
            const root = document.querySelector('dialog[open] .preview-canvas .d-list');
            if (!root) return false;
            const atuais = [
              getComputedStyle(root.querySelector('li')).color,
              getComputedStyle(root.querySelector('h2')).color,
              getComputedStyle(root.querySelector('li'), '::marker').color,
            ];
            return atuais.every((cor, i) => cor !== anteriores[i]);
          },
          oldColors,
          { mensagem: 'as cores da prévia não acompanharam o novo destaque' },
        );
        const newColors = await colors();
        for (let i = 0; i < 3; i++) assert.notEqual(newColors[i], oldColors[i], `papel ${i} acompanha destaque`);
        assert.deepEqual(await rascunho(), draft, 'mudar destaque não reescreve o rascunho');
        const expectedHex = await page.evaluate(async () => {
          const { palette } = await import('/src/lib/block-studio/cores.ts');
          return palette('text')[2].color;
        });
        assert.equal(
          await page.locator('dialog[open] [data-ak=corTexto][data-studio-color-input]').inputValue(),
          expectedHex,
          'seletor mostra a cor atual do vínculo',
        );
        await page.locator('dialog[open] [data-ak="corTexto"][data-studio-color-input]').fill('#123456');
        assert.equal((await rascunho()).aparencia.corTexto, '#123456');
        const wire = await page.evaluate(async () => {
          const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          const result = sessaoEstudio.aplicar();
          if (!result.ok) throw Error(result.erro);
          return editor.paraNDJSON();
        });
        const parsed = await page.evaluate(async (wire) => {
          const { abrir } = await import('/src/lib/deck/ndjson.ts');
          return abrir(wire);
        }, wire);
        assert.equal(parsed.ok, true, parsed.erro);
        await page.evaluate(async (wire) => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
          const { accent } = await import('/src/lib/state/accent.svelte.ts');
          editor.abrirNDJSON(wire);
          sessaoEstudio.abrir(1, 'lista');
          accent.set('purple');
        }, wire);
        await aguardarCondicao(
          page,
          (anteriores) => {
            const root = document.querySelector('dialog[open] .preview-canvas .d-list');
            if (!root) return false;
            const atuais = [
              getComputedStyle(root.querySelector('li')).color,
              getComputedStyle(root.querySelector('h2')).color,
              getComputedStyle(root.querySelector('li'), '::marker').color,
            ];
            return atuais[0] === 'rgb(18, 52, 86)' && atuais[1] !== anteriores[1] && atuais[2] !== anteriores[2];
          },
          newColors,
          { mensagem: 'as cores não se recompuseram depois de reabrir o estúdio' },
        );
        assert.equal((await rascunho()).aparencia.corTexto, '#123456');
        assert.equal((await colors())[0], 'rgb(18, 52, 86)', 'cor manual não acompanha destaque');
        assert.notEqual((await colors())[1], newColors[1], 'título preserva vínculo depois de reabrir');
        assert.notEqual((await colors())[2], newColors[2], 'marcador preserva vínculo depois de reabrir');
      },
    ),
);
