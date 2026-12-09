// MEMÓRIA: não remover este import. Execute via npm test -- scripts/objeto3d-galeria-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

// A galeria do catálogo ocupa a área principal; busca e categorias cabem numa linha só, e as categorias abrem sob demanda.
const baseNomes = [
  ['Coração humano', 'anatomy', 'Anatomia'],
  ['Cérebro', 'anatomy', 'Anatomia'],
  ['Tubarão', 'animals', 'Animais'],
  ['Golfinho', 'animals', 'Animais'],
  ['Dinossauro', 'animals', 'Animais'],
  ['Cadeira', 'furniture', 'Móveis'],
  ['Carro', 'vehicles', 'Veículos'],
];
// 24 modelos (uma página cheia) para garantir overflow vertical e detectar recorte no topo.
const nomes = Array.from({ length: 24 }, (_, i) => {
  const [nome, categoria, categoriaNome] = baseNomes[i % baseNomes.length];
  return [i < baseNomes.length ? nome : `${nome} ${i + 1}`, categoria, categoriaNome];
});
const modelos = nomes.map(([nome, categoria, categoriaNome], i) => ({
  id: `m${i}`,
  nome,
  categoria,
  categoriaNome,
  resumo: '',
  miniatura: '',
  fonte: `https://grab3d.com/models/m${i}/`,
  autor: 'Grab3D',
  licenca: 'CC0-1.0',
  geradoComIA: false,
  termos: `${nome} ${categoriaNome}`,
  arquivos: [{ variante: 'light', bytes: 500000, url: 'https://grab3d.com/dl/m/x.glb' }],
}));

test('galeria do catálogo: filtros compactos e categorias sob demanda', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-object3d-galeria-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server;
  let browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(root, 'projetos', 'demo', 'deck.ndjson'),
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Galeria 3D' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: '3D' },
          g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['m']] },
        },
        { i: 'm', T: 'objeto3d', d: {} },
      ]
        .map((r) => JSON.stringify(r))
        .join('\n') + '\n',
    );
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.route('**/api/modelos3d/catalogo', (rota) =>
      rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ modelos }) }),
    );
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(1, 'm');
    });
    // A galeria substitui a prévia automaticamente quando o bloco 3D ainda não tem modelo.
    const cartoes = page.locator('dialog[open] .galeria3d-cartao');
    await cartoes.first().waitFor();
    assert.equal(await cartoes.count(), 24);

    // Simula a ordem do build de produção, onde o chunk compartilhado de titulo.css
    // entra no <head> depois do CSS do BlockStudioDialog.
    await page.evaluate(() => {
      for (const el of [...document.querySelectorAll('style[data-vite-dev-id*="titulo.css"], link[href*="titulo"]')]) {
        document.head.appendChild(el);
      }
    });

    // Garante que o topo da galeria (busca e categorias) fica visível e acessível dentro do .preview-canvas.
    const metricas = await page.evaluate(() => {
      const canvas = document.querySelector('dialog[open] .preview-canvas');
      const busca = document.querySelector('dialog[open] .galeria3d-busca input');
      const filtros = document.querySelector('dialog[open] .galeria3d-filtros');
      const cs = canvas ? getComputedStyle(canvas) : null;
      return {
        display: cs?.display,
        alignItems: cs?.alignItems,
        justifyContent: cs?.justifyContent,
        canvasRect: canvas?.getBoundingClientRect().toJSON(),
        buscaRect: busca?.getBoundingClientRect().toJSON(),
        filtrosRect: filtros?.getBoundingClientRect().toJSON(),
        scrollTop: canvas?.scrollTop,
      };
    });
    assert.ok(
      metricas.buscaRect.top >= metricas.canvasRect.top && metricas.buscaRect.bottom <= metricas.canvasRect.bottom,
      `input de busca deveria estar visível dentro de .preview-canvas (canvas=${metricas.canvasRect.top}..${metricas.canvasRect.bottom}, busca=${metricas.buscaRect.top}..${metricas.buscaRect.bottom}, display=${metricas.display}, alignItems=${metricas.alignItems})`,
    );

    const linha = await page.locator('dialog[open] .galeria3d-filtros').boundingBox();
    assert.ok(linha.height < 56, `busca e categorias deveriam caber numa linha (${linha.height}px)`);
    const categorias = page.locator('dialog[open] [role=group][aria-label="Categoria do catálogo"] button');
    assert.equal(await categorias.count(), 0, 'as categorias começam fechadas');

    await page.getByRole('button', { name: /Todas as categorias/ }).click();
    assert.equal(await categorias.count(), 5, 'Todas + 4 categorias');
    await page.keyboard.press('Escape');
    assert.equal(await categorias.count(), 0, 'Esc fecha só a lista');
    await page.locator('dialog[open]').waitFor();

    await page.getByRole('button', { name: /Todas as categorias/ }).click();
    await categorias.filter({ hasText: 'Animais' }).click();
    assert.equal(await categorias.count(), 0, 'escolher fecha a lista');
    assert.ok((await cartoes.count()) > 0 && (await cartoes.count()) < 24, 'só os animais');
    assert.ok(await page.getByRole('button', { name: /^Animais/ }).isVisible(), 'o botão mostra a categoria escolhida');

    await page.getByLabel('Buscar modelos', { exact: true }).fill('golfinho');
    assert.ok((await cartoes.count()) >= 1 && (await cartoes.count()) <= 4);
    await page.getByRole('button', { name: /^Animais/ }).click();
    await page.mouse.click(700, 600); // fora da lista
    assert.equal(await categorias.count(), 0, 'clicar fora fecha a lista');
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
