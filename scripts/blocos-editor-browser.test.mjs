// MEMÓRIA: não remover este import. Use npm test -- scripts/blocos-editor-browser.test.mjs.
import './exigir-limite-memoria.mjs';
// Testes de blocos que dividem UMA página: cada caso grava o seu deck e o editor troca de
// projeto sem recarregar. `abrir` desfaz o que o caso anterior deixou (estúdio, edição, zoom).
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { abrirMesa } from './grupos/grupo.mjs';
import { VISUAIS_CAIXA } from '../src/lib/blocos/caixa/visual.ts';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { aguardarCondicao, aguardarFontes } from './aguardar.mjs';
import { editorDeTeste } from './editor-de-teste.mjs';

let editor, browser, page;
let numero = 0;
const errosDaPagina = [];

before(async () => {
  editor = await editorDeTeste('nuwell-blocos-');
  await writeFile(join(editor.pasta, 'deck.ndjson'), '{"f":"nuwell/deck/1","v":3,"t":"Base"}\n');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage();
  page.on('pageerror', (e) => errosDaPagina.push(e.stack || e.message));
  await page.goto(editor.url, { waitUntil: 'networkidle' });
});
after(async () => {
  await browser?.close();
  await editor?.fechar();
});

/** Grava o deck num projeto novo, abre-o na mesma página e devolve o caminho do arquivo. */
async function abrir(deck, viewport) {
  const nome = `${editor.projeto}-${++numero}`;
  const pasta = join(editor.pasta, '..', nome);
  await mkdir(pasta, { recursive: true });
  const arquivo = join(pasta, 'deck.ndjson');
  await writeFile(arquivo, deck);
  errosDaPagina.length = 0;
  page.setDefaultTimeout(10_000);
  await page.setViewportSize(viewport);
  await page.keyboard.press('Escape');
  // Passa antes pelo projeto vazio: um bloco de mesmo id herdaria o estado do caso anterior
  // (edição no palco, por exemplo).
  const abriu = await page.evaluate(
    async ([base, nome]) => {
      (await import('/src/lib/state/editorStudio.svelte.ts')).estadoEstudio.fechar();
      (await import('/src/lib/zoom/contentScale.svelte.ts')).contentScale.set(1);
      const { autossave } = await import('/src/lib/projetos/autossave.svelte.ts');
      await autossave.abrirProjetoExistente(base);
      return autossave.abrirProjetoExistente(nome);
    },
    [editor.projeto, nome],
  );
  assert.ok(abriu, `o projeto ${nome} não abriu`);
  // O modo de edição do slide é do editor, não do projeto: continua ligado após a troca.
  const editando = page.locator('#slide-edit-trigger[aria-pressed=true]');
  // São dois estados (o bloco em edição e o modo, que é gravado): um clique desliga cada um.
  while (await editando.count()) await editando.click();
  return arquivo;
}

test('Tab no código do palco recua com espaços e não tira o foco', { timeout: 120000 }, async () => {
  const registros = [
    { f: 'nuwell/deck/1', v: 3, t: 'Tab no código' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'Código', rodape: '' },
      g: { base: 'coluna', areas: [['c']], linhas: [1], colunas: [1] },
    },
    { i: 'c', T: 'codigo', d: { codigo: 'def f():\nreturn 1', linguagem: 'python', numeracao: true } },
  ];
  await abrir(registros.map((r) => JSON.stringify(r)).join('\n') + '\n', { width: 1440, height: 1000 });
  await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
  const bloco = page.locator('.main-preview [data-block=c]').first();
  await bloco.waitFor();
  await bloco.dblclick();
  const campo = page.locator('.main-preview [data-inline-field=codigo]');
  await campo.waitFor({ timeout: 5000 });
  const texto = () => campo.evaluate((el) => el.textContent);

  // Fim da primeira linha → Enter não importa: vai ao começo da segunda e aperta Tab.
  await campo.click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Home');
  await page.keyboard.press('Tab');
  assert.equal(await texto(), 'def f():\n    return 1');
  assert.equal(await campo.evaluate((el) => el === document.activeElement), true, 'o foco continua no código');

  await page.keyboard.press('Shift+Tab');
  assert.equal(await texto(), 'def f():\nreturn 1');

  // Seleção de duas linhas recua as duas.
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Tab');
  assert.equal(await texto(), '    def f():\n    return 1');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await texto(), 'def f():\nreturn 1');
});

test('bloco de código: carregar arquivo pelo botão e arrastando', { timeout: 120000 }, async () => {
  const registros = [
    { f: 'nuwell/deck/1', v: 3, t: 'Código' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'Código', rodape: '' },
      g: { base: 'coluna', areas: [['c']], linhas: [1], colunas: [1], rolagem: true },
    },
    { i: 'c', T: 'codigo', d: { codigo: 'x = 0\n', linguagem: 'javascript' } },
  ];
  await abrir(registros.map((r) => JSON.stringify(r)).join('\n') + '\n', { width: 1440, height: 960 });
  const erros = errosDaPagina;
  await page.locator('#main-preview [data-block="c"] .deck-code-frame').waitFor();
  await page.evaluate(async () => {
    const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
    estadoEstudio.abrir(1, 'c');
    estadoEstudio.modo = 'todas';
    estadoEstudio.ferramentaAtiva = 'editCode';
  });
  const dialog = page.locator('dialog.generic-studio[open]');
  const campo = dialog.locator('textarea[data-k="codigo"]');
  await campo.waitFor();

  // Botão: o arquivo vira o código, a linguagem vem da extensão e o título do nome.
  await dialog.locator('[data-entrada-arquivo-codigo]').setInputFiles({
    name: 'busca.py',
    mimeType: 'text/x-python',
    buffer: Buffer.from('def f():\r\n\treturn "ação"\r\n'),
  });
  await page.waitForFunction(() => document.querySelector('textarea[data-k="codigo"]').value.includes('ação'));
  assert.equal(await campo.inputValue(), 'def f():\n\treturn "ação"\n');
  assert.equal(await dialog.locator('input[data-k="titulo"]').inputValue(), 'busca.py');
  await page.evaluate(async () => {
    const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
    estadoEstudio.ferramentaAtiva = 'language';
  });
  await dialog.locator('select[data-k="linguagem"]').waitFor();
  assert.equal(await dialog.locator('select[data-k="linguagem"]').inputValue(), 'python');
  await page.evaluate(async () => {
    const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
    estadoEstudio.ferramentaAtiva = 'editCode';
  });
  await campo.waitFor();

  // Arrastar: solta um .js sobre o campo; título já preenchido é preservado.
  await campo.evaluate((el) => {
    const dt = new DataTransfer();
    dt.items.add(new File(['console.log(1);\n'], 'ola.js', { type: 'text/javascript' }));
    el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
    el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await page.waitForFunction(() => document.querySelector('textarea[data-k="codigo"]').value === 'console.log(1);\n');
  assert.equal(await dialog.locator('input[data-k="titulo"]').inputValue(), 'busca.py');

  // Binário é recusado e o código não muda.
  await dialog
    .locator('[data-entrada-arquivo-codigo]')
    .setInputFiles({ name: 'x.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([65, 0, 66]) });
  await page.waitForTimeout(500);
  assert.equal(await campo.inputValue(), 'console.log(1);\n');
  assert.deepEqual(erros, []);
});

test('o fundo dinâmico aceita editar título e subtítulo no palco', { timeout: 120000 }, async () => {
  const records = [
    { f: 'nuwell/deck/1', v: 3, t: 'Fundo dinâmico editável' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'Fundo' },
      g: { base: 'coluna', areas: [['d']], linhas: [1], colunas: [1] },
    },
    { i: 'd', T: 'dinamico', d: { titulo: 'Título antigo', subtitulo: '' } },
  ];
  const arquivo = await abrir(records.map((r) => JSON.stringify(r)).join('\n') + '\n', { width: 1440, height: 1000 });
  const deck = arquivo;
  const bloco = page.locator('.main-preview [data-block=d]').first();
  await bloco.waitFor();
  await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
  await bloco.dblclick({ position: { x: 200, y: 200 } });

  const titulo = page.locator('.main-preview [data-inline-field=titulo]');
  const subtitulo = page.locator('.main-preview [data-inline-field=subtitulo]');
  await titulo.waitFor({ timeout: 5000 });
  await subtitulo.waitFor({ timeout: 5000 });
  await titulo.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Título novo');
  await subtitulo.click();
  await page.keyboard.type('Com subtítulo');
  await page.locator('#slide-edit-trigger').click();

  await page.locator('.main-preview h1').filter({ hasText: 'Título novo' }).waitFor();
  const fim = Date.now() + 10000;
  let salvo = '';
  while (Date.now() < fim) {
    salvo = await readFile(deck, 'utf8');
    if (salvo.includes('Título novo') && salvo.includes('Com subtítulo')) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  assert.ok(
    salvo.includes('Título novo') && salvo.includes('Com subtítulo'),
    `o deck deveria guardar os dois textos:\n${salvo}`,
  );
});

test('lista e texto: a mesma letra na mesma célula', { timeout: 120000 }, async () => {
  const lista = (id) => ({ i: id, T: 'lista', d: { itens: ['Primeiro item', 'Segundo item'] } });
  const texto = (id) => ({ i: id, T: 'texto', d: { texto: 'Um parágrafo curto.' } });
  const slide = (n, g) => ({ i: `s000000${n}`, T: 'slide', d: { categoria: `C${n}` }, g: { base: 'coluna', ...g } });
  const DECK =
    [
      { f: 'nuwell/deck/1', v: 3, t: 'Letra da lista' },
      slide(1, { colunas: [1], linhas: [1], areas: [['l1']] }),
      lista('l1'),
      slide(2, { colunas: [1], linhas: [1], areas: [['t2']] }),
      texto('t2'),
      slide(3, { colunas: [1, 1], linhas: [1], areas: [['l3', 't3']] }),
      lista('l3'),
      texto('t3'),
    ]
      .map((linha) => JSON.stringify(linha))
      .join('\n') + '\n';
  await abrir(DECK, { width: 1440, height: 1000 });
  await abrirMesa(page);
  await page.locator('.filmstrip .deck-slide.slide-surface').nth(2).waitFor({ state: 'attached' });
  await aguardarFontes(page);
  // Espera as fontes e o zoom da tira estabilizarem em medições sucessivas (a tira
  // tem animação infinita de skeleton, então `aguardarAssentar` não se aplica).
  await aguardarCondicao(
    page,
    () => {
      const medida = [...document.querySelectorAll('.filmstrip .deck-slide.slide-surface')]
        .map((slide) => {
          const lista = slide.querySelector('.d-list li');
          const texto = slide.querySelector('[data-block-type="texto"] p');
          const tamanho = (el) => (el ? parseFloat(getComputedStyle(el).fontSize) : 0);
          return `${tamanho(lista)}|${tamanho(texto)}|${slide.style.zoom}|${slide.getBoundingClientRect().width}`;
        })
        .join('//');
      const anterior = window.__medidaFonteAnterior;
      window.__medidaFonteAnterior = medida;
      window.__medidaFonteEstavel = anterior === medida ? (window.__medidaFonteEstavel ?? 0) + 1 : 0;
      return window.__medidaFonteEstavel >= 2;
    },
    undefined,
    { mensagem: 'as fontes e o layout da tira não estabilizaram' },
  );
  // Tamanho efetivo (fonte × zoom do encaixe), por slide da tira.
  const medidas = await page.evaluate(() =>
    [...document.querySelectorAll('.filmstrip .deck-slide.slide-surface')].map((slide) => {
      const medir = (seletor) => {
        const el = slide.querySelector(seletor);
        if (!el) return null;
        const zoom = Number(el.closest('section > *')?.style.zoom || 1);
        return parseFloat(getComputedStyle(el).fontSize) * zoom;
      };
      return { lista: medir('.d-list li'), texto: medir('[data-block-type="texto"] p') };
    }),
  );
  const perto = (a, b) => Math.abs(a - b) / b < 0.03;
  assert.ok(
    perto(medidas[0].lista, medidas[1].texto),
    `lista sozinha ${medidas[0].lista} × texto sozinho ${medidas[1].texto}`,
  );
  assert.ok(
    perto(medidas[2].lista, medidas[2].texto),
    `lado a lado: lista ${medidas[2].lista} × texto ${medidas[2].texto}`,
  );
});

test(
  'caixa: moldura por padrão, sublinhado e sombra dura, e escolha do visual no estúdio',
  { timeout: 120000 },
  async () => {
    const records = [
      { f: 'nuwell/deck/1', v: 3, t: 'Caixas' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'Caixas' },
        g: { base: 'coluna', areas: [['a', 'b', 'c']], linhas: [1], colunas: [1, 1, 1] },
      },
      { i: 'a', T: 'caixa', d: { titulo: 'Definição', texto: 'Texto da definição.' } },
      { i: 'b', T: 'caixa', d: { titulo: 'Atenção', texto: 'Cuidado.', estilo: 'alerta', visual: 'sublinhado' } },
      { i: 'c', T: 'caixa', d: { titulo: 'Exemplo', texto: 'Um exemplo.', estilo: 'exemplo', visual: 'sombra' } },
    ];
    await abrir(records.map((r) => JSON.stringify(r)).join('\n') + '\n', { width: 1440, height: 1000 });
    const caixa = (id) => page.locator(`.main-preview [data-block=${id}]`);
    await caixa('a').waitFor();
    const estilo = async (id, seletor, pseudo) =>
      caixa(id)
        .locator(seletor)
        .first()
        .evaluate((no, p) => {
          const c = getComputedStyle(no, p || null);
          return {
            borda: c.borderTopWidth + ' ' + c.borderTopStyle,
            baixo: c.borderBottomWidth,
            sombra: c.boxShadow,
            posicao: c.position,
            display: c.display,
          };
        }, pseudo);

    assert.equal(await caixa('a').getAttribute('data-box-visual'), 'moldura', 'padrão: moldura');
    const moldura = await estilo('a', '.caixa-corpo');
    assert.notEqual(moldura.borda, '0px none', 'a moldura desenha o filete');
    assert.equal((await estilo('a', 'h2')).posicao, 'relative', 'o título fica sobre o filete');
    const sublinhado = await estilo('b', 'h2');
    assert.notEqual(sublinhado.baixo, '0px', 'o título tem o traço embaixo');
    assert.equal((await estilo('b', 'xpath=.')).borda, '0px none', 'sublinhado não tem caixa');
    assert.notEqual((await estilo('c', 'xpath=.')).sombra, 'none', 'a sombra dura aparece');

    // Moldura em qualquer zoom: o título fica sobre o filete e o texto abaixo dele (o filete recebe o mesmo zoom do encaixe).
    for (const zoom of [1, 2.5, 5]) {
      await page.evaluate(async (z) => {
        // Zera a amostra anterior para não confundir a estabilidade de um zoom com a do seguinte.
        window.__caixaAnterior = undefined;
        window.__caixaEstavel = 0;
        (await import('/src/lib/zoom/contentScale.svelte.ts')).contentScale.set(z);
      }, zoom);
      // O zoom redimensiona o bloco: espera a geometria medida estabilizar (a caixa
      // tem animações decorativas, então `aguardarAssentar` não se aplica).
      await aguardarCondicao(page, () => {
        const no = document.querySelector('#main-preview [data-block="a"]');
        if (!no) return false;
        const h2 = no.querySelector('h2').getBoundingClientRect();
        const corpo = no.querySelector('.caixa-corpo').getBoundingClientRect();
        const p = no.querySelector('.caixa-corpo p').getBoundingClientRect();
        const medida = `${h2.top}|${h2.bottom}|${corpo.top}|${p.top}|${no.style.zoom}`;
        const anterior = window.__caixaAnterior;
        window.__caixaAnterior = medida;
        window.__caixaEstavel = anterior === medida ? (window.__caixaEstavel ?? 0) + 1 : 0;
        return window.__caixaEstavel >= 2;
      });
      const g = await caixa('a').evaluate((no) => {
        const h2 = no.querySelector('h2').getBoundingClientRect(),
          corpo = no.querySelector('.caixa-corpo').getBoundingClientRect(),
          p = no.querySelector('.caixa-corpo p').getBoundingClientRect();
        return {
          meioTitulo: (h2.top + h2.bottom) / 2,
          filete: corpo.top,
          tituloBase: h2.bottom,
          textoTopo: p.top,
          h2h: h2.height,
        };
      });
      assert.ok(
        Math.abs(g.meioTitulo - g.filete) <= Math.max(2, g.h2h * 0.12),
        `zoom ${zoom}: o título deveria ficar sobre o filete (${g.meioTitulo} × ${g.filete})`,
      );
      for (const id of ['a', 'b', 'c']) {
        const fatores = await caixa(id).evaluate((no) =>
          [...no.children].map((filho) => Number(filho.style.zoom) || 1),
        );
        assert.ok(
          fatores.every((f) => f > 0.05),
          `zoom ${zoom}: o conteúdo da caixa ${id} não pode encolher até sumir (${fatores})`,
        );
      }
      assert.ok(
        g.textoTopo >= g.tituloBase - 1,
        `zoom ${zoom}: o texto não pode invadir o título (${g.textoTopo} < ${g.tituloBase})`,
      );
    }
    await page.evaluate(async () => {
      (await import('/src/lib/zoom/contentScale.svelte.ts')).contentScale.set(1);
    });

    // Estúdio: escolher outro visual grava `visual` no arquivo.
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(1, 'a');
    });
    const dialog = page.locator('dialog.block-studio-reference[open]');
    await dialog.waitFor();
    await dialog.locator('.studio-picker-trigger').click();
    await dialog.locator('[data-module-tool="boxStyle"], [data-options-open="boxStyle"]').click();
    const escolhas = dialog.locator('button[data-choice=visual]');
    assert.deepEqual((await escolhas.evaluateAll((botoes) => botoes.map((b) => b.dataset.v))).sort(), [...VISUAIS_CAIXA].sort());
    assert.equal(
      await dialog.locator('button[data-choice=visual][aria-pressed=true]').getAttribute('data-v'),
      'moldura',
    );
    await dialog.locator('button[data-choice=visual][data-v=sombra]').click();
    await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
    // Aplicar não fecha mais o estúdio (ajustes em série): fechar por Cancelar, que não desfaz o aplicado.
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await caixa('a').getAttribute('data-box-visual'), 'sombra');
    const ndjson = await page.evaluate(async () =>
      (await import('/src/lib/state/editor.svelte.ts')).editor.paraNDJSON(),
    );
    assert.match(ndjson, /"T":"caixa","d":\{[^}]*"visual":"sombra"/);
  },
);
