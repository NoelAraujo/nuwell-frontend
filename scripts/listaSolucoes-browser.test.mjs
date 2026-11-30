// MEMÓRIA: não remover este import. Use npm test -- scripts/listaSolucoes-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
// Lista de exercícios com solução, num navegador real: a caixa fica ao lado do
// enunciado, e na apresentação cada solução é um passo próprio — logo depois do item
// (padrão), todas no fim, nunca (`ocultas`) ou só elas quando o slide não revela
// sozinho (`fragmentacaoAutomatica: false`).
// Rodar: node --test scripts/listaSolucoes-browser.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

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
const DECK =
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Exercícios' },
    slide('s0000001', 'cada'),
    lista('cada', 'Cada'),
    slide('s0000002', 'fim'),
    lista('fim', 'Fim', { solucoes: 'fim' }),
    slide('s0000003', 'ocultas'),
    lista('ocultas', 'Ocultas', { solucoes: 'ocultas' }),
    slide('s0000004', 'manual', { fragmentacaoAutomatica: false }),
    lista('manual', 'Manual'),
    slide('s0000005', 'alinhamento'),
    lista('alinhamento', 'Curta e longa', {
      estrutura: [
        { texto: 'Primeiro item', solucao: 'resposta' },
        {
          texto: 'Felino peludo',
          solucao: 'resposta resposta resposta automaticamente automaticamente automaticamente',
        },
      ],
    }),
  ]
    .map((linha) => JSON.stringify(linha))
    .join('\n') + '\n';

test('soluções da lista: caixa ao lado e um passo por solução', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-lista-solucoes-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), DECK);
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const erros = [];
    page.on('pageerror', (erro) => erros.push(erro.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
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
    await page.locator('.mesa-thumb-button').nth(4).click();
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

    await page.locator('.mesa-thumb-button').nth(0).click();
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
    assert.deepEqual(erros, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
    await rm(root, { recursive: true, force: true });
  }
});
