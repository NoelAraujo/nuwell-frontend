// MEMÓRIA: não remover este import. Use npm test -- scripts/i18n-tipos-bloco-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
// A6: em inglês a árvore da Estrutura mostrava o nome português do bloco (o
// `noDoSlide` usava NOME_DO_TIPO fixo) e o menu caía na chave crua para os tipos
// sem `structure.type.*`. O teste abre o editor real em en-US e confere os três
// tipos que faltavam na árvore; depois troca para pt-BR e confere os mesmos nomes.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

const casos = [
  {
    id: 't',
    tipo: 'timeline',
    dados: { eventos: [] },
    en: 'Timeline',
    pt: 'Linha do tempo',
    resumoEn: 'Timeline without events',
    resumoPt: 'Linha do tempo sem eventos',
  },
  { id: 'v', tipo: 'video', dados: { url: '' }, en: 'Video', pt: 'Vídeo', resumoEn: 'Video', resumoPt: 'Vídeo' },
  {
    id: 'r',
    tipo: 'relogio',
    dados: { modo: 'cronometro', duracaoSegundos: 300 },
    en: 'Timer',
    pt: 'Cronômetro',
    resumoEn: 'Timer',
    resumoPt: 'Cronômetro',
  },
];

const deck =
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Cobertura i18n' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'TESTE', rodape: '' },
      g: {
        base: 'coluna',
        areas: casos.map((caso) => [caso.id]),
        linhas: casos.map(() => 1),
        colunas: [1],
        rolagem: true,
      },
    },
    ...casos.map((caso) => ({ i: caso.id, T: caso.tipo, d: caso.dados })),
  ]
    .map((registro) => JSON.stringify(registro))
    .join('\n') + '\n';

/** Espera a árvore desenhar nomes e resumos esperados e devolve os nomes na tela. */
async function aguardarNomes(page, esperados, resumos) {
  const pares = Object.entries(esperados);
  await aguardarCondicao(
    page,
    ({ alvos, resumos }) => {
      const painel = document.querySelector('aside.estrutura');
      if (!painel || painel.hidden) return false;
      return alvos.every(([id, nome]) => {
        const linha = painel.querySelector(`[data-bloco="${id}"] .rot`);
        return (
          linha?.querySelector('b')?.textContent?.trim() === nome &&
          linha?.querySelector('span')?.textContent?.trim() === resumos[id]
        );
      });
    },
    { alvos: pares, resumos },
    { mensagem: `a árvore da Estrutura não mostrou ${JSON.stringify(esperados)}` },
  );
  return page.evaluate((alvos) => {
    const painel = document.querySelector('aside.estrutura');
    return Object.fromEntries(
      alvos.map(([id]) => [id, painel.querySelector(`[data-bloco="${id}"] .rot b`)?.textContent?.trim()]),
    );
  }, pares);
}

test('árvore da Estrutura traduz timeline, vídeo e cronômetro em pt e en', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-i18n-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let servidor;
  let browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), deck);
    servidor = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await servidor.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
    await page.addInitScript(() => localStorage.setItem('nuwellLang', 'en-US'));
    await page.goto(`http://127.0.0.1:${servidor.httpServer.address().port}/?projeto=demo`, {
      waitUntil: 'networkidle',
    });
    await page.locator('.filmstrip .deck-slide').first().waitFor();
    // A Estrutura abre por padrão; se a preferência estiver fechada, o botão do palco abre.
    if (await page.locator('aside.estrutura').isHidden()) {
      await page.locator('#slide-estrutura-trigger').click();
    }
    await page.locator('aside.estrutura').waitFor({ state: 'visible' });

    const nomesEn = Object.fromEntries(casos.map((caso) => [caso.id, caso.en]));
    const resumosEn = Object.fromEntries(casos.map((caso) => [caso.id, caso.resumoEn]));
    const ingles = await aguardarNomes(page, nomesEn, resumosEn);
    for (const caso of casos) assert.equal(ingles[caso.id], caso.en, `en-US: nome de ${caso.tipo}`);
    const textoPainel = await page.locator('aside.estrutura').innerText();
    assert.ok(!textoPainel.includes('structure.type.'), 'en-US: chave crua na árvore');
    assert.ok(!textoPainel.includes('Linha do tempo'), 'en-US: nome ou resumo português na árvore');

    await page.evaluate(async () => {
      const { idioma } = await import('/src/lib/state/idioma.svelte.ts');
      idioma.definir('pt-BR');
    });
    const nomesPt = Object.fromEntries(casos.map((caso) => [caso.id, caso.pt]));
    const resumosPt = Object.fromEntries(casos.map((caso) => [caso.id, caso.resumoPt]));
    const portugues = await aguardarNomes(page, nomesPt, resumosPt);
    for (const caso of casos) assert.equal(portugues[caso.id], caso.pt, `pt-BR: nome de ${caso.tipo}`);
    assert.ok(!(await page.locator('aside.estrutura').innerText()).includes('structure.type.'), 'pt-BR: chave crua');
  } finally {
    await browser?.close();
    await servidor?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
