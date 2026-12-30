// MEMÓRIA: não remover este import. Execute via npm test -- scripts/testes/material-escrita.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/guias/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { editorDeTeste } from '../lib/editor-de-teste.mjs';
import { blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { formulaAberta, lerMaterial, linkSeguro, pedacos } from '../../src/lib/material/notacao.ts';
import {
  aplicarComando,
  aplicarTroca,
  apagarPar,
  detectarComando,
  enterNoTexto,
  envolver,
  filtrarItensInserir,
  proximaLacuna,
  sugerirComandos,
  teclaDePar,
} from '../../src/lib/material/escrita.ts';

const formulas = (fonte) => lerMaterial(fonte).formulas;
const tipos = (fonte) =>
  lerMaterial(fonte)
    .tokens.map((t) => t.type)
    .filter((t) => t !== 'space');

test('fórmulas não são comidas pelo Markdown', () => {
  assert.deepEqual(formulas('**Lei:** $F_1 * a_2 * b_3$ e \\(x_1\\)'), ['$F_1 * a_2 * b_3$', '\\(x_1\\)']);
  assert.deepEqual(formulas('$$\na \\\\ b\n\n c\n$$'), ['$$\na \\\\ b\n\n c\n$$']);
  assert.deepEqual(formulas('\\begin{cases} x \\\\ y \\end{cases}'), ['$$\\begin{cases} x \\\\ y \\end{cases}$$']);
  const [p] = lerMaterial('**$x$**').tokens;
  assert.equal(p.tokens[0].type, 'strong');
  assert.deepEqual(pedacos(p.tokens[0].text, ['$x$']), [{ latex: '$x$' }]);
});

test('dinheiro e código não viram fórmula', () => {
  assert.deepEqual(formulas('custa R$50 e depois R$30, ou US$ 5'), []);
  assert.equal(lerMaterial('custa R$50').tokens[0].text, 'custa R$50');
  assert.deepEqual(formulas('use `$x$` assim'), []);
  assert.deepEqual(formulas('```\n$a$\n```'), []);
  assert.equal(lerMaterial('```\n$a$\n```').tokens[0].text, '$a$');
});

test('estrutura de LaTeX e de Markdown dá no mesmo', () => {
  assert.deepEqual(tipos('\\section{Energia}\ntexto'), tipos('# Energia\n\ntexto'));
  const lista = lerMaterial(
    '\\begin{enumerate}\n\\item um $x$\n\\item dois\n\\begin{itemize}\\item sub\\end{itemize}\n\\end{enumerate}',
  );
  const l = lista.tokens.find((t) => t.type === 'list');
  assert.equal(l.ordered, true);
  assert.equal(l.items.length, 2);
  assert.equal(l.items[1].tokens.at(-1).type, 'list');
  assert.deepEqual(tipos('| a | b |\n|---|---|\n| $x$ | 2 |'), ['table']);
});

test('link perigoso não vira link; fórmula aberta é avisada', () => {
  assert.equal(linkSeguro('javascript:alert(1)'), null);
  assert.equal(linkSeguro('https://a.b'), 'https://a.b');
  assert.equal(formulaAberta('seja $x + 1'), true);
  assert.equal(formulaAberta('seja $x + 1$'), false);
  assert.equal(formulaAberta('custa R$50 ou US$5'), false);
});

/** Digita tecla a tecla com as mesmas regras do campo. `|` é o cursor. */
function digitar(inicio, teclas) {
  let c = inicio.indexOf('|');
  let t = inicio.replace('|', '');
  for (const k of teclas) {
    const r = teclaDePar(t, c, c, k) ?? { inicio: c, fim: c, texto: k, selInicio: c + 1 };
    t = aplicarTroca(t, r);
    c = r.selInicio;
  }
  return `${t.slice(0, c)}|${t.slice(c)}`;
}

test('cifrão e chaves se fecham sozinhos, sem atrapalhar dinheiro', () => {
  assert.equal(digitar('|', '$x$ e'), '$x$ e|');
  assert.equal(digitar('|', '$$'), '$$|$$');
  assert.equal(digitar('|', '$$x$'), '$$x$$|');
  assert.equal(digitar('|', 'R$ 50'), 'R$ 50|');
  assert.equal(digitar('$|$', 'x^{2}'), '$x^{2}|$');
  assert.equal(digitar('|', 'f(x)'), 'f(x)|');
  assert.equal(aplicarTroca('$$', apagarPar('$$', 1)), '');
});

test('comandos: sugestão, cifrão automático e Tab entre lacunas', () => {
  const g = detectarComando('a \\fr', 5);
  assert.equal(g.matematica, false);
  const [frac] = sugerirComandos(g);
  assert.equal(frac.comando, 'frac');
  const t = aplicarComando(g, frac);
  assert.equal(aplicarTroca('a \\fr', t), 'a $\\frac{}{}$');
  const texto = 'a $\\frac{1}{}$';
  const lacuna = proximaLacuna(texto, 10);
  assert.equal(texto.slice(lacuna.selInicio - 1, lacuna.selInicio + 1), '{}');
  assert.equal(proximaLacuna(texto, 12).selInicio, texto.length);
  assert.equal(sugerirComandos(detectarComando('$\\D', 3))[0].comando, 'Delta');
  assert.equal(detectarComando('$a \\\\', 5), null);
  assert.equal(proximaLacuna('texto', 3), null, 'fora de fórmula o Tab é da página');
});

test('Enter continua listas, tabelas e fórmulas; no texto comum abre parágrafo', () => {
  const enter = (com) => {
    const c = com.indexOf('|');
    const t = com.replace('|', '');
    const r = enterNoTexto(t, c);
    return r && aplicarTroca(t, r);
  };
  assert.equal(enter('- um|'), '- um\n- ');
  assert.equal(enter('2. dois|'), '2. dois\n3. ');
  assert.equal(enter('$$|$$'), '$$\n\n$$');
  assert.equal(enter('$$\nx = 1|\n$$'), '$$\nx = 1\n\n$$');
  assert.equal(enter('texto com $x$|'), null);
  assert.equal(enter('R$ 50|'), null);
  assert.equal(enter('são $\\alpha_3|$ x'), 'são $\\alpha_3$ x', 'Enter não parte a fórmula');
});

test('negrito liga e desliga; menu acha sem acento', () => {
  const liga = envolver('oi', 0, 2, '**');
  assert.equal(aplicarTroca('oi', liga), '**oi**');
  assert.equal(aplicarTroca('**oi**', envolver('**oi**', 2, 4, '**')), 'oi');
  assert.equal(filtrarItensInserir('equa')[0].id, 'equacao');
  assert.ok(filtrarItensInserir('solucao').some((i) => i.id === 'solucao'));
  assert.equal(filtrarItensInserir('zzz').length, 0);
});

// --- Na tela -------------------------------------------------------------------

let editor, browser, page;
const erros = [];
before(async () => {
  editor = await editorDeTeste('nuwell-escrita-');
  const bloco = blocoNovo('texto', 'txt');
  bloco.data.texto = 'Energia $E = mc^2$';
  await writeFile(
    join(editor.pasta, 'deck.ndjson'),
    paraNDJSON({
      titulo: 'Física',
      slides: [
        {
          id: 1,
          number: '01',
          category: 'Aula',
          footer: '',
          credit: '',
          square: false,
          layout: 'coluna',
          grid: { colunas: [1], linhas: [1], areas: [['txt']] },
          blocks: [bloco],
          material: [{ id: 'm1', cat: 'explicacao', texto: 'Se **massa** é $m_1$, então **vale**.' }],
        },
      ],
    }),
  );
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(15_000);
  // Ouvinte fixo: sem ele o Playwright liga e desliga a captura do seletor a cada espera, e às vezes perde um.
  page.on('filechooser', () => {});
  page.on('pageerror', (e) => erros.push(e.stack || e.message));
  await page.goto(editor.url, { waitUntil: 'networkidle' });
  await page.locator('.header-mode-tab').nth(1).click();
  await page.locator('.material-doc-article').waitFor();
});
after(async () => {
  await browser?.close();
  await editor?.fechar();
});

const material = () =>
  page.evaluate(async () =>
    ((await import('/src/lib/state/editor.svelte.ts')).editor.slides[0].material ?? []).map((m) => ({
      cat: m.cat,
      texto: m.texto,
    })),
  );
/** O texto livre do slide é um campo só; o que o aluno lê é a emenda das notas. */
const doc = () => page.locator('[data-quick-slide]');
const linhaDoc = () => page.locator('.material-prose-row .campo-material');
const texto = async () => (await material()).map((m) => m.texto).join('\n\n');
const comecar = async (conteudo) => {
  await page.evaluate(async (t) => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    editor.escreverMaterial(1, t);
  }, conteudo);
  await page.waitForTimeout(50);
  await doc().focus();
  await page.keyboard.press('Control+End');
};

test('tela: a fórmula fica dentro do texto, parada ou editando', { timeout: 60000 }, async () => {
  await linhaDoc().locator('.campo-material-pronto .latex-math').waitFor();
  assert.equal(await linhaDoc().locator('.campo-material-pronto strong').first().textContent(), 'massa');
  await page.locator('[data-sync-block="txt"] .campo-material-pronto .latex-math').waitFor();
  await linhaDoc().locator('.campo-material-pronto strong').first().click();
  await page.keyboard.type('X');
  assert.match(await texto(), /^Se \*\*m?a?s?s?a?X/, 'o cursor cai na palavra clicada');
  await page.keyboard.press('Backspace');
  assert.equal(await texto(), 'Se **massa** é $m_1$, então **vale**.');
  assert.equal(await doc().locator('.campo-formula .latex-math').count(), 1);
  assert.equal(await linhaDoc().locator('.campo-material-pronto').count(), 0, 'sem prévia separada');
});

test('tela: clicar na fórmula abre o MathLive junto dela e a troca fica no texto', { timeout: 60000 }, async () => {
  await doc().locator('.campo-formula').click();
  await page.waitForFunction(() => document.activeElement?.tagName === 'MATH-FIELD');
  const distancia = await page.evaluate(
    () =>
      document.querySelector('.material-math-editor').getBoundingClientRect().top -
      document.querySelector('[data-quick-slide] .campo-formula').getBoundingClientRect().bottom,
  );
  assert.ok(distancia >= 0 && distancia < 24, `painel a ${distancia}px da fórmula`);
  await page.keyboard.press('Control+a');
  await page.keyboard.type('y=7');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.matches('[data-quick-slide]'));
  await page.keyboard.type('!');
  assert.equal(await texto(), 'Se **massa** é $y=7$!, então **vale**.');
});

test('tela: escrever fórmula só pelo teclado', { timeout: 60000 }, async () => {
  await comecar('');
  await page.keyboard.type('Logo $x=4$ e \\fra', { delay: 15 });
  await page.locator('.campo-material-sugestoes').waitFor();
  await page.keyboard.press('Enter');
  await page.keyboard.type('a+1');
  await page.keyboard.press('Tab');
  await page.keyboard.type('b');
  await page.keyboard.press('Tab');
  await page.keyboard.type(' fim');
  const pronto = 'Logo $x=4$ e $\\frac{a+1}{b}$ fim';
  assert.equal(await texto(), pronto);
  assert.equal(await doc().locator('.campo-formula').count(), 2);
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
  assert.match(await doc().locator('.latex-aberto').textContent(), /frac/, 'a seta entra na fórmula');
  await page.keyboard.press('Control+z');
  assert.notEqual(await texto(), pronto);
});

test('tela: acento por composição e colar', { timeout: 60000 }, async () => {
  await comecar('');
  await page.keyboard.type('ent');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.imeSetComposition', { text: '~', selectionStart: 1, selectionEnd: 1 });
  await cdp.send('Input.insertText', { text: 'ã' });
  await page.keyboard.type('o $k$');
  assert.equal(await texto(), 'então $k$');
  await page.keyboard.insertText(' vale\n\n- um');
  assert.equal(await texto(), 'então $k$ vale\n\n- um');
});

test('tela: menu "/" filtra e insere sem mouse', { timeout: 60000 }, async () => {
  await comecar('');
  await page.keyboard.type('/sist');
  await page.locator('.material-slash-item').first().waitFor();
  assert.equal(await page.locator('.material-slash-item').count(), 1);
  await page.keyboard.press('Enter');
  await page.keyboard.type('x + y = 1');
  assert.match(await texto(), /^\$\$\n\\begin\{cases\}\nx \+ y = 1 \\\\\n/);
  assert.deepEqual(erros, []);
});

test('tela: Backspace e Delete juntam linhas quebradas', { timeout: 60000 }, async () => {
  const inteiro = 'precisamos $\\alpha_3$ maneiras';
  await comecar(inteiro);
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  assert.notEqual(await texto(), inteiro);
  await page.keyboard.press('Backspace');
  assert.equal(await texto(), inteiro);
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Delete');
  assert.equal(await texto(), inteiro);
  // Fórmula já partida em duas linhas, como no relato.
  await comecar('são $\\alpha_3\n$ maneiras');
  await page.keyboard.press('Home');
  await page.keyboard.press('Backspace');
  assert.equal(await texto(), 'são $\\alpha_3$ maneiras');
  assert.deepEqual(erros, []);
});

test('tela: figura com legenda e nome, citada no texto', { timeout: 60000 }, async () => {
  const png = await page.locator('.material-wrap').screenshot();
  const abrirMenu = async (filtro) => {
    await doc().focus();
    await page.keyboard.press('Control+End');
    if (await texto()) await page.keyboard.press('Enter');
    await page.keyboard.type(filtro);
    await page.locator('.material-slash-menu').waitFor();
  };
  const inserir = async (arquivo) => {
    await abrirMenu('/figura');
    const [seletor] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 5000 }),
      page.keyboard.press('Enter'),
    ]);
    await seletor.setFiles({ name: arquivo, mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => document.activeElement?.closest('.campo-material-figura'));
  };
  await comecar('');
  await inserir('Plano inclinado.png');
  await page.waitForFunction(() => document.querySelector('[data-quick-slide] .figura-material img')?.naturalWidth > 0);
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
  const vaos = await page.evaluate(() => {
    const caixa = (s) =>
      document.querySelector(`[data-quick-slide] ${s}, .campo-material ${s}`).getBoundingClientRect();
    const legenda = caixa('.figura-material-legenda');
    return [legenda.top - caixa('.figura-material img').bottom, caixa('.campo-material-figura').top - legenda.bottom];
  });
  assert.ok(
    vaos.every((v) => v >= 0 && v < 16),
    `legenda e painel juntos da imagem: ${vaos}`,
  );
  await page.keyboard.type('Bloco no plano, $\\theta$');
  if (process.env.CAPTURA) await page.screenshot({ path: `${process.env.CAPTURA}/figura-painel.png` });
  await page.keyboard.press('Enter');
  assert.match(
    await texto(),
    /!\[Bloco no plano, \$\\theta\$\]\(imagens\/plano-inclinado-\w+\.png\)\{#fig:plano-inclinado\}/,
  );
  await inserir('Forças.png');
  await page.keyboard.type('Forças');
  await page.keyboard.press('Enter');

  await page.keyboard.press('Enter');
  await page.keyboard.type('Veja @for', { delay: 10 });
  await page.locator('.campo-material-sugestoes').waitFor();
  await page.keyboard.press('Enter');
  await page.keyboard.type('e \\ref{fig:plano-inclinado}', { delay: 5 });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const citacoes = page.locator('.material-prose-row .ref-figura');
  await citacoes.nth(1).waitFor();
  assert.deepEqual(await citacoes.allTextContents(), ['Figura 2', 'Figura 1']);

  // Mudar o nome leva as citações junto; nome repetido não é aceito.
  await page.locator('.campo-material-pronto .figura-material').first().click();
  const nome = page.locator('[data-nome-figura]');
  await nome.fill('forcas');
  await page.locator('.campo-material-figura [role="alert"]').waitFor();
  await nome.fill('Rampa lisa');
  await page.locator('.campo-material-figura').getByRole('button', { name: 'Concluir' }).click();
  assert.match(await texto(), /@fig:forcas e .*fig:rampa-lisa/);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  assert.deepEqual(await citacoes.allTextContents(), ['Figura 2', 'Figura 1']);
  assert.equal(
    await page
      .locator('.figura-material img')
      .first()
      .evaluate((i) => i.naturalWidth > 0),
    true,
  );
  if (process.env.CAPTURA) await page.screenshot({ path: `${process.env.CAPTURA}/figura-pronta.png` });

  // Escrever embaixo de uma figura no fim, com o mouse, e excluir a figura.
  const linhas = (await texto()).split(/\n+/);
  const semFigura = linhas.filter((l) => !l.startsWith('![')).join('\n\n');
  const linhaFigura = linhas.find((l) => l.startsWith('!['));
  await comecar(linhaFigura);
  await page.locator('.material-doc-title').click();
  await linhaDoc().locator('.campo-material-pronto .figura-material').waitFor();
  await page.waitForTimeout(250);
  await linhaDoc().evaluate((el) => el.scrollIntoView({ block: 'end' }));
  const area = await linhaDoc().locator('.campo-material-pronto').boundingBox();
  const acertou = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.closest('.campo-material-pronto') !== null,
    [area.x + 200, area.y + area.height - 12],
  );
  assert.ok(acertou, 'o vazio embaixo da figura pertence ao texto');
  await page.mouse.click(area.x + 200, area.y + area.height - 12);
  await page.keyboard.type('embaixo');
  assert.equal(await texto(), `${linhaFigura}\n\nembaixo`);
  await doc().locator('.figura-material').click();
  await page.locator('.campo-material-excluir').click();
  assert.equal(await texto(), 'embaixo');
  await page.keyboard.press('Control+z');
  assert.equal(await texto(), `${linhaFigura}\n\nembaixo`, 'desfazer traz a figura de volta');
  await comecar(linhaFigura);
  await page.keyboard.press('Backspace');
  assert.equal(await texto(), '');
  await comecar(semFigura);

  for (const largura of [1280, 480]) {
    await page.setViewportSize({ width: largura, height: 800 });
    await abrirMenu('/');
    const caixa = await page.locator('.material-slash-menu').boundingBox();
    assert.ok(caixa.x >= 0 && caixa.x + caixa.width <= largura && caixa.y + caixa.height <= 801, JSON.stringify(caixa));
    if (process.env.CAPTURA) await page.screenshot({ path: `${process.env.CAPTURA}/menu-${largura}.png` });
    const topo = await page.locator('.material-doc-scroll').boundingBox();
    assert.ok(caixa.y >= topo.y, `topo do menu cortado: ${caixa.y} < ${topo.y}`);
    const alinhado = await page.evaluate(() => {
      const itens = [...document.querySelectorAll('.material-slash-item')];
      const caixas = itens.map((el) => el.getBoundingClientRect());
      return {
        alturas: new Set(caixas.map((c) => Math.round(c.height))).size,
        colunas: new Set(caixas.map((c) => Math.round(c.left))).size,
        cortados: itens.filter((el) => {
          const nome = el.querySelector('.material-slash-nome');
          return nome.scrollWidth > nome.clientWidth;
        }).length,
      };
    });
    assert.deepEqual(alinhado, { alturas: 1, colunas: 1, cortados: 0 });
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.locator('.material-slash-item.is-ativo').count(), 1);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Backspace');
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  assert.deepEqual(erros, []);
});

test('tela: digitar no bloco do slide é um passo só de desfazer', { timeout: 60000 }, async () => {
  const passos = () => page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.passos);
  await page.locator('[data-sync-block="txt"] [data-campo-material]').focus();
  const antes = await passos();
  await page.keyboard.press('End');
  await page.keyboard.type(' sempre');
  assert.equal(await passos(), antes + 1);
});

test('tela: botões A- e A+ aumentam, diminuem, restauram e salvam o tamanho da fonte no material', { timeout: 60000 }, async () => {
  const menos = page.locator('[data-material-fonte="menos"]');
  const mais = page.locator('[data-material-fonte="mais"]');
  const reset = page.locator('[data-material-fonte="reset"]');
  const tamanhoCorpo = () =>
    page.locator('.material-prose-input').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

  assert.equal((await reset.textContent()).trim(), '100%');
  assert.equal(await reset.isDisabled(), true);
  const base = await tamanhoCorpo();

  await mais.click();
  await mais.click();
  await mais.click();
  assert.equal((await reset.textContent()).trim(), '130%');
  assert.equal(await reset.isDisabled(), false);
  const maior = await tamanhoCorpo();
  assert.ok(maior > base * 1.25, `esperava fonte > ${base * 1.25}, veio ${maior}`);
  assert.equal(await page.evaluate(() => localStorage.getItem('nuwell:material:escala-texto')), '130');

  await menos.click();
  assert.equal((await reset.textContent()).trim(), '120%');
  const medio = await tamanhoCorpo();
  assert.ok(medio < maior && medio > base, `esperava ${base} < ${medio} < ${maior}`);

  await reset.click();
  assert.equal((await reset.textContent()).trim(), '100%');
  assert.equal(await reset.isDisabled(), true);
  assert.ok(Math.abs((await tamanhoCorpo()) - base) < 0.5);
});
