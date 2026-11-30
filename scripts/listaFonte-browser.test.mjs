// MEMÓRIA: não remover este import. Use npm test -- scripts/listaFonte-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
// Letra da lista coerente com a do texto: na mesma célula (ou em células iguais),
// itens de lista e parágrafos têm o mesmo tamanho. Antes a lista usava uma proporção
// própria da célula (6,5% da largura) e saía 15–30% maior que o texto ao lado.
// Rodar: node --test scripts/listaFonte-browser.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao, aguardarFontes } from './aguardar.mjs';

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

test('lista e texto: a mesma letra na mesma célula', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-lista-fonte-'));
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
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.locator('.filmstrip .deck-slide').nth(2).waitFor();
    await aguardarFontes(page);
    // Espera as fontes e o zoom da tira estabilizarem em medições sucessivas (a tira
    // tem animação infinita de skeleton, então `aguardarAssentar` não se aplica).
    await aguardarCondicao(
      page,
      () => {
        const medida = [...document.querySelectorAll('.filmstrip .deck-slide')]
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
      [...document.querySelectorAll('.filmstrip .deck-slide')].map((slide) => {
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
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
    await rm(root, { recursive: true, force: true });
  }
});
