// MEMÓRIA: não remover este import. Execute via npm test -- scripts/colaboracao-browser.test.mjs;
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import {
  PARAGRAFO,
  campo,
  criarSala,
  cursor,
  deckPadrao,
  editar,
  entrarNaSala,
  espera,
  ler,
  montarAmbiente,
  sairDaEdicao,
} from '../lib/colaboracao-sala.mjs';

// Edição em grupo no editor real: duas pessoas, sala no backend da branch.
let ambiente;
before(async () => (ambiente = await montarAmbiente()));
after(() => ambiente?.fechar());

let projetos = 0;
async function dupla(texto = PARAGRAFO) {
  const nome = `sala${++projetos}`;
  await ambiente.projeto(nome, deckPadrao(texto));
  await ambiente.projeto(`${nome}-b`, deckPadrao('outra apresentação'));
  const a = await ambiente.pessoa(nome);
  const codigo = await criarSala(a);
  const b = await ambiente.pessoa(`${nome}-b`);
  await entrarNaSala(b, codigo);
  const abas = [a, b];
  for (const page of abas) await editar(page);
  const iguais = async (nomeDoCampo = 'texto') => {
    await espera(900);
    const lerAbas = () => Promise.all(abas.map((p) => ler(p, nomeDoCampo)));
    let [x, y] = await lerAbas();
    // Com a máquina carregada a sala demora mais: espera convergir, com prazo.
    for (const prazo = Date.now() + 8000; !isDeepStrictEqual(x, y) && Date.now() < prazo; [x, y] = await lerAbas())
      await espera(200);
    assert.deepEqual(x, y, 'as telas divergiram');
    assert.deepEqual([a.erros, b.erros], [[], []]);
    return x;
  };
  const fechar = () => Promise.all(abas.map((p) => p.context().close()));
  return { abas, iguais, fechar, nome };
}

test('mesmo parágrafo dos dois lados: nada se perde e o cursor não pula', { timeout: 120000 }, async () => {
  const {
    abas: [a, b],
    iguais,
    fechar,
  } = await dupla();
  await cursor(a, 0);
  await cursor(b, PARAGRAFO.length);
  await Promise.all([
    a.keyboard.type('Na prática, ', { delay: 40 }),
    b.keyboard.type(' Ação e reação.', { delay: 33 }),
  ]);
  assert.equal((await iguais()).texto, `Na prática, ${PARAGRAFO} Ação e reação.`);
  await cursor(a, 0);
  await cursor(b, `Na prática, ${PARAGRAFO}`.indexOf('sinal'));
  await Promise.all([a.keyboard.type('Sim. ', { delay: 120 }), b.keyboard.type('muito fraco ', { delay: 90 })]);
  const { texto } = await iguais();
  assert.ok(texto.startsWith('Sim. Na') && texto.includes('um muito fraco sinal'), texto);
  await fechar();
});

test('título e subtítulo também são compartilhados', { timeout: 120000 }, async () => {
  const {
    abas: [a, b],
    iguais,
    fechar,
  } = await dupla();
  await cursor(a, 0, 0, 'titulo');
  await cursor(b, 6, 6, 'titulo');
  await Promise.all([a.keyboard.type('Os ', { delay: 60 }), b.keyboard.type(' elétricos', { delay: 40 })]);
  assert.equal((await iguais('titulo')).texto, 'Os Sinais elétricos');
  await cursor(b, 8, 8, 'subtitulo');
  await b.keyboard.type(' humano');
  assert.equal((await iguais('subtitulo')).texto, 'Do corpo humano');
  await fechar();
});

test('composição (IME) com edições chegando no meio', { timeout: 120000 }, async () => {
  const {
    abas: [a, b],
    iguais,
    fechar,
  } = await dupla();
  const cdp = await a.context().newCDPSession(a);
  await cursor(a, PARAGRAFO.length);
  await cursor(b, 0);
  for (const parcial of ['n', 'に', 'にほ', 'にほん']) {
    await cdp.send('Input.imeSetComposition', {
      text: parcial,
      selectionStart: parcial.length,
      selectionEnd: parcial.length,
    });
    await b.keyboard.type('xy');
    await new Promise((r) => setTimeout(r, 150));
  }
  assert.ok(!(await ler(a)).texto.startsWith('xy'), 'o remoto deveria esperar a composição');
  await cdp.send('Input.insertText', { text: '日本' });
  await new Promise((r) => setTimeout(r, 100));
  await a.keyboard.type(' é');
  assert.equal((await iguais()).texto, `${'xy'.repeat(4)}${PARAGRAFO}日本 é`);
  await fechar();
});

test('Enter, apagar seleção, apagar tudo e colar texto simples', { timeout: 120000 }, async () => {
  const {
    abas: [a, b],
    iguais,
    fechar,
  } = await dupla('um dois');
  await cursor(a, 7);
  await cursor(b, 0);
  await a.keyboard.press('Enter');
  await a.keyboard.press('Enter');
  await a.keyboard.type('três');
  await b.keyboard.type('zero ');
  assert.equal((await iguais()).texto, 'zero um dois\n\ntrês');
  await a.keyboard.press('Enter');
  for (let i = 0; i < 6; i++) await a.keyboard.press('Backspace');
  assert.equal((await iguais()).texto, 'zero um dois\n');
  await cursor(a, 0, 5);
  await a.keyboard.press('Delete');
  assert.equal((await iguais()).texto, 'um dois\n');
  await cursor(a, 0, 2);
  await a.locator(campo('texto')).evaluate((el) => {
    const dados = new DataTransfer();
    dados.setData('text/plain', 'colado\r\nem <b>duas</b>');
    dados.setData('text/html', '<b>não usar</b>');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dados, bubbles: true, cancelable: true }));
  });
  assert.equal((await iguais()).texto, 'colado\nem <b>duas</b> dois\n');
  await cursor(a, 0, 'colado\nem <b>duas</b> dois\n'.length - 1);
  await a.keyboard.press('Control+a');
  await a.keyboard.press('Backspace');
  assert.equal((await iguais()).texto, '');
  await a.keyboard.type('de novo');
  assert.equal((await iguais()).texto, 'de novo');
  await fechar();
});

async function pintarPelaBarra(page, cursor, de, ate, indiceDaCor) {
  await cursor(page, de, ate);
  const barra = page.locator('[data-inline-color-bar]');
  await barra.waitFor();
  const amostra = barra.locator('button:not(.inline-color-tab):not(.inline-color-clear)').nth(indiceDaCor);
  await amostra.click();
}

test('cores pela barra, faixas sobrepostas ao mesmo tempo, e limpar', { timeout: 120000 }, async () => {
  const {
    abas: [a, b],
    iguais,
    fechar,
  } = await dupla('alfa beta gama delta');
  await Promise.all([pintarPelaBarra(a, cursor, 0, 9, 1), pintarPelaBarra(b, cursor, 5, 14, 3)]);
  let estado = await iguais();
  console.log('  sobrepostas:', estado.cores);
  assert.equal(estado.texto, 'alfa beta gama delta');
  assert.ok(estado.cores.length >= 2, 'as duas faixas deveriam sobreviver');
  assert.ok(
    estado.cores.some((c) => c.includes(':alfa')) && estado.cores.some((c) => c.endsWith('gama')),
    String(estado.cores),
  );
  // Digitar antes não desloca a cor das letras.
  const previa = a.locator('.main-preview');
  const pontoExposto = await previa.evaluate((elemento) => {
    const caixa = elemento.getBoundingClientRect();
    for (const fracao of [0.95, 0.85, 0.75, 0.65, 0.55]) {
      const x = caixa.left + caixa.width * fracao;
      const y = caixa.top + caixa.height * fracao;
      const alvo = document.elementFromPoint(x, y);
      if (alvo && elemento.contains(alvo)) return { x: x - caixa.left, y: y - caixa.top };
    }
    return null;
  });
  assert.ok(pontoExposto, 'o palco precisa ter uma área visível fora do painel flutuante');
  // O painel de estrutura flutua sobre o palco. Clique em uma área exposta
  // para fechar a barra de cores sem depender da posição inicial do painel.
  await previa.click({ position: pontoExposto });
  await cursor(b, 0);
  await b.keyboard.type('Aqui: ');
  estado = await iguais();
  assert.ok(
    estado.cores.some((c) => c.includes(':alfa')),
    String(estado.cores),
  );
  // Limpar tira a cor só do trecho.
  await cursor(a, 0, estado.texto.length);
  await a.locator('[data-inline-color-bar] .inline-color-clear').click();
  assert.deepEqual((await iguais()).cores, []);
  await fechar();
});

test('fórmulas e cores já gravadas no deck sobrevivem, e o deck recebe o resultado', { timeout: 120000 }, async () => {
  const fonte = 'Energia $E = m c^2$ e \\textbf{massa} \\textcolor{#dc2626}{em repouso}.';
  const visivel = 'Energia $E = m c^2$ e \\textbf{massa} em repouso.';
  const {
    abas: [a, b],
    iguais,
    fechar,
  } = await dupla(fonte);
  assert.deepEqual(await iguais(), { texto: visivel, cores: ['#dc2626:em repouso'] });
  await cursor(a, 0);
  await a.keyboard.type('A ');
  await cursor(b, visivel.length + 2);
  await b.keyboard.type(' Fim.');
  await iguais();
  for (const page of [a, b]) {
    await sairDaEdicao(page);
    await page.locator('.main-preview [data-colab]').first().waitFor({ state: 'detached' });
    const bloco = page.locator('.main-preview .deck-content > section').nth(1);
    await bloco.locator('.latex-math[data-latex="E = m c^2"]').waitFor();
    assert.match((await bloco.innerText()).replaceAll('\u00ad', ''), /^A Energia[\s\S]*massa[\s\S]*em repouso\. Fim\./);
    assert.ok(!(await bloco.innerText()).includes('\\textcolor'));
  }
  await fechar();
});

test('desfazer reverte só o que a própria pessoa fez', { timeout: 120000 }, async () => {
  const {
    abas: [a, b],
    iguais,
    fechar,
  } = await dupla('base');
  await cursor(a, 0);
  await a.keyboard.type('minha ');
  await iguais();
  await cursor(b, 10);
  await b.keyboard.type(' dele');
  await iguais();
  await a.keyboard.press('Control+z');
  assert.equal((await iguais()).texto, 'base dele');
  await a.keyboard.press('Control+Shift+z');
  assert.equal((await iguais()).texto, 'minha base dele');
  await fechar();
});

test('estresse: teclas aleatórias dos dois lados', { timeout: 280000 }, async () => {
  for (let rodada = 0; rodada < 2; rodada++) {
    const { abas, iguais, fechar } = await dupla();
    await Promise.all(
      abas.map(async (page, i) => {
        await cursor(page, 5 + i * 3);
        for (let n = 0; n < 80; n++) {
          const s = Math.random();
          if (s < 0.55) await page.keyboard.type('abç é'[n % 5]);
          else if (s < 0.7) await page.keyboard.press('Backspace');
          else if (s < 0.75) await page.keyboard.press('Delete');
          else if (s < 0.8) await page.keyboard.press('Enter');
          else if (s < 0.9) await page.keyboard.press(s < 0.85 ? 'ArrowLeft' : 'ArrowRight');
          else if (s < 0.93) await page.keyboard.press('Shift+ArrowLeft');
          else await new Promise((r) => setTimeout(r, 60));
        }
      }),
    );
    await iguais();
    await fechar();
  }
});

test('lista: itens diferentes ao mesmo tempo, e o cursor do colega aparece', { timeout: 120000 }, async () => {
  const {
    abas: [a, b],
    iguais,
    fechar,
  } = await dupla();
  await cursor(a, 5, 5, 'itens.0');
  await cursor(b, 7, 7, 'itens.1');
  await Promise.all([a.keyboard.type(' o sinal', { delay: 40 }), b.keyboard.type(' o ruído', { delay: 40 })]);
  assert.equal((await iguais('itens.0')).texto, 'medir o sinal');
  assert.equal((await iguais('itens.1')).texto, 'filtrar o ruído');
  await a.locator('.cursor-colega[data-cursor-de="Bia"]').waitFor();
  // Quem está onde: contorno do bloco, bolinha no painel de slides e a seleção de texto.
  await a.locator('[data-moldura-bloco="l"]').waitFor();
  await a.locator('.ponto-colega[data-ponto-de="Bia"]').waitFor();
  for (let i = 0; i < 3; i++) await b.keyboard.press('Shift+ArrowLeft');
  await a.locator('.selecao-colega').first().waitFor();
  await fechar();
});
