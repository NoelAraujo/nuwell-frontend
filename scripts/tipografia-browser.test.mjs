// MEMÓRIA: não remover este import. Use npm test -- scripts/tipografia-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

const block = (i, T, d) => ({ i, T, d });
const lista = (i, tamanhoTitulo = 'maior') =>
  block(i, 'lista', { titulo: 'Lista', itens: ['Um item', 'Outro item'], tamanhoTitulo });
const texto = (i) => block(i, 'texto', { texto: 'Um parágrafo curto.' });
const records = [{ f: 'nuwell/deck/1', v: 3, t: 'Escala tipográfica' }];
function slide(areas, blocks, linhas = [1], colunas = [1], base = 'coluna') {
  records.push(
    {
      i: `s${String(records.filter((r) => r.T === 'slide').length + 1).padStart(7, '0')}`,
      T: 'slide',
      d: { categoria: 'Tipografia', rodape: 'Rodapé' },
      g: { base, areas, linhas, colunas },
    },
    ...blocks,
  );
}
slide([['l']], [lista('l')]);
slide([['t']], [texto('t')]);
slide([['l', 't']], [lista('l'), texto('t')], [1], [1, 1]);
slide([['t'], ['l']], [texto('t'), lista('l')], [1, 4]);
slide(
  [
    ['q', 'b'],
    ['a', 'c'],
  ],
  [
    block('q', 'citacao', { texto: 'Uma citação.', fonte: 'Autoria' }),
    block('b', 'caixa', { titulo: 'Caixa', texto: 'Um conteúdo.' }),
    block('a', 'tabela', { cabecalhos: ['Coluna'], linhas: [['Uma célula']] }),
    block('c', 'codigo', { codigo: 'const x = 1;', linguagem: 'javascript' }),
  ],
  [1, 1],
  [1, 1],
);
slide(
  [
    ['i', 'e'],
    ['f', 's'],
  ],
  [
    block('i', 'indicador', { valor: '42', unidade: '%', legenda: 'Indicador' }),
    block('e', 'equacao', { latex: 'x=1', legenda: 'Equação' }),
    block('f', 'figura', {
      imagem:
        'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="100" height="30"%3E%3Crect width="100" height="30" fill="%2395b8c4"/%3E%3C/svg%3E',
      alt: 'Figura',
      legenda: 'Legenda',
      estiloLegenda: 'simples',
    }),
    block('s', 'fonte', { codigo: 'Fonte', motivo: 'Motivo', formato: 'latex' }),
  ],
  [1, 1],
  [1, 1],
);
slide(
  [['h'], ['l']],
  [block('h', 'titulo', { titulo: 'Título', subtitulo: 'Subtítulo' }), lista('l', 'igual')],
  [1, 2],
);
slide([['l']], [lista('l', 'menor')]);
// Caminho normal do modelo coluna (sem swapped-position).
slide(
  [
    ['.', 'intro', 'intro', 'intro'],
    ['.', '.', '.', '.'],
    ['.', '.', '.', '.'],
  ],
  [texto('intro')],
  [1, 1.2, 1],
  [1.45, 0.95, 0.95, 1.05],
  'bento',
);
slide(
  [['t', 'long']],
  [texto('t'), block('long', 'texto', { texto: 'Texto longo que precisa caber. '.repeat(100) })],
  [1],
  [1, 1],
);

test('escala por papel é estável entre blocos, células e composições', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-tipografia-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(root, 'projetos', 'demo', 'deck.ndjson'),
      records.map((r) => JSON.stringify(r)).join('\n') + '\n',
    );
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    // A página do editor tem animações contínuas (esqueleto/indicadores), então `aguardarAssentar`
    // nunca veria `document.getAnimations()` vazio: aqui assenta só a caixa da prévia.
    const assentarPreview = () =>
      aguardarCondicao(
        page,
        () =>
          new Promise((resolve) => {
            const el = document.querySelector('.main-preview .deck-slide');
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
        { mensagem: 'a prévia tipográfica não assentou' },
      );
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.locator('.filmstrip .deck-slide').nth(9).waitFor();
    const all = [];
    const selectors = [
      '.d-list li',
      '.d-intro p',
      '.d-quote > span',
      '.d-box p',
      '.d-table td',
      '.d-code code',
      '.d-list h2',
      '.d-box h2',
      '.d-title h1',
      '.d-title p',
      '.d-metric .metric-value',
      '.d-equation > div',
      '.d-metric p',
      '.d-equation > p',
      '.d-photo figcaption',
      '.d-source pre',
      '.d-source .source-reason',
      '.d-quote cite',
      '.deck-footer',
    ];
    for (let i = 0; i < 10; i++) {
      await page.locator('.mesa-thumb-button').nth(i).click();
      await page.evaluate(() => document.fonts.ready);
      await assentarPreview();
      // Retira o painel flutuante das fotos sem mudar o slide.
      await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
      const deck = page.locator('.main-preview .deck-slide').first();
      await deck.waitFor();
      all.push(
        await deck.evaluate(
          (slide, selectors) =>
            Object.fromEntries(
              selectors.map((selector) => {
                const el = slide.querySelector(selector);
                if (!el) return [selector, null];
                let zoom = 1;
                for (let node = el; node && node !== slide; node = node.parentElement)
                  zoom *= Number(getComputedStyle(node).zoom) || 1;
                return [
                  selector,
                  {
                    font: parseFloat(getComputedStyle(el).fontSize),
                    effective: parseFloat(getComputedStyle(el).fontSize) * zoom,
                    zoom,
                  },
                ];
              }),
            ),
          selectors,
        ),
      );
      if (process.env.TIPOGRAFIA_FOTOS && [2, 3, 4, 5, 6].includes(i)) {
        await mkdir(process.env.TIPOGRAFIA_FOTOS, { recursive: true });
        await deck.screenshot({ path: join(process.env.TIPOGRAFIA_FOTOS, `slide-${i + 1}.png`) });
      }
    }
    if (process.env.TIPOGRAFIA_ANTES) return;
    const near = (a, b, label) => assert.ok(Math.abs(a - b) / b < 0.03, `${label}: ${a} × ${b}`);
    const body = all[1]['.d-intro p'].effective;
    for (const [i, selector] of [
      [0, '.d-list li'],
      [2, '.d-list li'],
      [2, '.d-intro p'],
      [3, '.d-list li'],
      [3, '.d-intro p'],
      [4, '.d-quote > span'],
      [4, '.d-box p'],
      [4, '.d-table td'],
      [4, '.d-code code'],
      [8, '.d-intro p'],
    ])
      near(all[i][selector].effective, body, `corpo slide ${i + 1} ${selector}`);
    for (const [i, selector] of [
      [4, '.d-box h2'],
      [6, '.d-title p'],
      [0, '.d-list h2'],
    ])
      near(all[i][selector].effective, body * 1.25, selector);
    near(all[6]['.d-title h1'].effective, body * 2, 'título');
    near(all[6]['.d-list h2'].effective, body, 'lista igual');
    near(all[7]['.d-list h2'].effective, body * 0.8, 'lista menor');
    for (const selector of ['.d-metric .metric-value', '.d-equation > div'])
      near(all[5][selector].effective, body * 1.6, selector);
    for (const [i, selector] of [
      [4, '.d-quote cite'],
      [5, '.d-metric p'],
      [5, '.d-equation > p'],
      [5, '.d-photo figcaption'],
      [5, '.d-source pre'],
      [5, '.d-source .source-reason'],
      [6, '.deck-footer'],
    ])
      near(all[i][selector].effective, body * 0.8, selector);
    near(all[9]['.d-intro p'].effective, body, 'bloco curto ao lado do longo');
    // O encaixe só satura o texto quando a altura do slide é fixa; com "altura acompanha" (padrão atual)
    // o slide cresce e o texto mantém o tamanho. Medimos as duas metades da regra.
    const definirAlturaAcompanha = async (ligada) => {
      await page.evaluate(async (valor) => {
        const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
        contentScale.alturaAcompanha = valor;
      }, ligada);
      await assentarPreview();
    };
    const zoomDoLongo = () =>
      page.locator('.main-preview [data-block=long] p').evaluate((el) => Number(getComputedStyle(el).zoom) || 1);
    await definirAlturaAcompanha(true);
    assert.equal(await zoomDoLongo(), 1, 'altura acompanha: o texto não é reduzido');
    await definirAlturaAcompanha(false);
    const long = await page.locator('.main-preview [data-block=long] p').evaluate((el) => ({
      font: parseFloat(getComputedStyle(el).fontSize),
      zoom: Number(getComputedStyle(el).zoom) || 1,
    }));
    near(long.font, all[9]['.d-intro p'].font, 'tamanho inicial do bloco longo');
    assert.ok(long.zoom < 1, 'altura fixa: apenas o bloco longo encolhe');
    const caixa = await page.locator('.main-preview [data-block=long]').evaluate((el) => ({
      fim: el.getBoundingClientRect().bottom,
      slide: el.closest('.deck-slide').getBoundingClientRect().bottom,
    }));
    assert.ok(caixa.fim <= caixa.slide + 1, `altura fixa: o bloco longo cabe no slide (${caixa.fim} > ${caixa.slide})`);
    const normal = await page.locator('.mesa-thumb-button').nth(8);
    await normal.click();
    await assentarPreview();
    assert.equal(
      await page
        .locator('.main-preview .deck-slide')
        .first()
        .locator('.d-intro')
        .evaluate((el) => el.classList.contains('swapped-position')),
      false,
      'caminho normal do preset',
    );
    // Os dois controles de escala precisam multiplicar os papéis uma única vez.
    await page.evaluate(() => {
      const deck = document.querySelector('.main-preview .deck-slide');
      deck.style.setProperty('--deck-content-scale', '1.2');
      deck.style.setProperty('--deck-slide-content-scale', '1.5');
    });
    const scaled = await page
      .locator('.main-preview .deck-slide')
      .first()
      .locator('.d-intro p')
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    near(scaled, all[8]['.d-intro p'].font * 1.8, 'duas escalas');
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
    await rm(root, { recursive: true, force: true });
  }
});
