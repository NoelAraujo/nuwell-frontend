// MEMÓRIA: não remover este import. Use npm test -- scripts/listaLatex-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
// LaTeX nos itens da lista, num navegador real: $…$, \(…\), $$…$$, aligned, \textbf/\emph/\underline, termo e
// título com fórmula, lista horizontal numerada com fórmulas. Também guarda a
// correção do encaixe (`limitarConteudo`): as fontes da matemática chegam depois da
// primeira medida e o bloco ficava encolhido a ~8% para sempre.
// Rodar: node --test scripts/listaLatex-browser.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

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
const DECK =
  [
    { f: 'nuwell/deck/1', v: 3, t: 'LaTeX na lista' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'TESTE' },
      g: { base: 'coluna', colunas: [1], linhas: [3, 1], areas: [['vertical'], ['horizontal']] },
    },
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
  ]
    .map((linha) => JSON.stringify(linha))
    .join('\n') + '\n';

test('LaTeX nos itens da lista: fórmulas convertidas e bloco no tamanho certo', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-lista-latex-'));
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
    // O editor tem animações contínuas (esqueleto/indicadores), então `aguardarAssentar` nunca
    // veria `document.getAnimations()` vazio: aqui assenta só a caixa da prévia.
    const assentarPreview = () =>
      aguardarCondicao(
        page,
        () =>
          new Promise((resolve) => {
            const el = document.querySelector('#main-preview .deck-slide');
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
        { mensagem: 'a prévia de listas LaTeX não assentou' },
      );
    const erros = [];
    page.on('pageerror', (erro) => erros.push(erro.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.locator('#main-preview [data-block="vertical"] .latex-math [aria-hidden]').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await assentarPreview();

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
    if (process.env.FOTO_DIR)
      await page
        .locator('#main-preview .deck-slide')
        .first()
        .screenshot({ path: `${process.env.FOTO_DIR}/latex-slide.png` });
    assert.deepEqual(erros, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
    await rm(root, { recursive: true, force: true });
  }
});
