// MEMÓRIA: não remover este import. Use npm test -- scripts/figuraLegenda-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, copyFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const FOTO = '/api/projetos/demo/imagens/foto.webp';
const slide = (i, areas) => ({
  i,
  T: 'slide',
  d: { categoria: 'TESTE', rodape: '', cantosRetos: false },
  g: { base: 'coluna', colunas: areas[0].map(() => 1), linhas: [1], areas, rolagem: false },
});
const fig = (i, d) => ({ i, T: 'figura', d: { tipo: 'imagem', imagem: FOTO, alt: 'Foto', ...d } });

// Legenda da figura em três estilos (sobreposta, acadêmica, simples), "FIGURA N" contado
// no deck, campo Fonte, troca de estilo pelo estúdio e o quadro "Substituir imagem" do
// bloco novo, que o estúdio não transforma em PNG quando só a legenda muda.
test('figura: estilos de legenda, numeração, fonte e quadro de substituir imagem', { timeout: 150000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-figura-legenda-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    const pasta = join(root, 'projetos', 'demo');
    await mkdir(join(pasta, 'imagens'), { recursive: true });
    await copyFile(new URL('../src/assets/img/terra-nasa.webp', import.meta.url), join(pasta, 'imagens', 'foto.webp'));
    await writeFile(
      join(pasta, 'deck.ndjson'),
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Legendas' },
        slide('s0000001', [['a', 'b']]),
        fig('a', { legenda: 'Primeira figura.', estiloLegenda: 'academica', fonte: 'IBGE, 2024' }),
        fig('b', { legenda: 'Segunda figura.' }),
        slide('s0000002', [['c']]),
        fig('c', { legenda: 'Terceira figura.', estiloLegenda: 'academica' }),
      ]
        .map((l) => JSON.stringify(l))
        .join('\n') + '\n',
    );
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    if ((await page.locator('#slide-estrutura-trigger').getAttribute('aria-pressed')) === 'true')
      await page.locator('#slide-estrutura-trigger').click();
    const palco = (id) => page.locator(`#main-preview [data-block="${id}"]`);
    await palco('a').locator('img').waitFor();
    const dados = (id) =>
      page.evaluate(async (id) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        for (const s of editor.slides) {
          const b = s.blocks.find((b) => b.id === id);
          if (b) return JSON.parse(JSON.stringify(b.data));
        }
        return null;
      }, id);
    const rotuloNaMesa = (n, id) =>
      page
        .locator('#filmstrip-items .mesa-item-wrap')
        .nth(n)
        .locator(`[data-block="${id}"] [data-legenda-rotulo]`)
        .textContent();

    // 1. Acadêmica: rótulo visível, linha, texto e fonte; sobreposta sem rótulo.
    const a = palco('a');
    assert.equal(await a.getAttribute('data-legenda'), 'academica');
    assert.equal(await a.locator('[data-legenda-rotulo]').isVisible(), true);
    assert.equal((await a.locator('[data-legenda-rotulo]').innerText()).trim(), 'FIGURA 1', 'rótulo em caixa alta');
    assert.match(await a.locator('[data-legenda-fonte]').innerText(), /Fonte:\s*IBGE, 2024/);
    const estiloA = await a.locator('figcaption').evaluate((el) => ({
      position: getComputedStyle(el).position,
      borda: getComputedStyle(el.querySelector('[data-legenda-rotulo]')).borderBottomStyle,
    }));
    assert.deepEqual(estiloA, { position: 'static', borda: 'solid' });
    assert.equal(await palco('b').getAttribute('data-legenda'), 'sobreposta');
    assert.equal(await palco('b').locator('[data-legenda-rotulo]').isVisible(), false);
    assert.equal(
      await palco('b')
        .locator('figcaption')
        .evaluate((el) => getComputedStyle(el).position),
      'absolute',
    );

    // 2. A imagem cabe acima da legenda acadêmica, sem sobrepor.
    const caixas = await a.evaluate((el) => {
      const img = el.querySelector('img').getBoundingClientRect(),
        cap = el.querySelector('figcaption').getBoundingClientRect(),
        fig = el.getBoundingClientRect();
      return { imgBottom: img.bottom, capTop: cap.top, capBottom: cap.bottom, figBottom: fig.bottom };
    });
    assert.ok(
      caixas.imgBottom <= caixas.capTop + 1,
      `imagem (${caixas.imgBottom}) acima da legenda (${caixas.capTop})`,
    );
    assert.ok(caixas.capBottom <= caixas.figBottom + 1, 'legenda dentro da figura');

    // 3. Numeração no deck: só acadêmicas contam (c, no slide 2, é a FIGURA 2).
    assert.equal((await rotuloNaMesa(1, 'c')).replace(/\s+/g, ' ').trim(), 'Figura 2');

    // 4. Estúdio: b passa a acadêmica com fonte; c vira FIGURA 3.
    await palco('b').click({ position: { x: 40, y: 30 } });
    await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
    const aplicar = page.locator('[data-figure-apply]');
    await aplicar.waitFor({ state: 'visible', timeout: 30000 });
    await page.locator('[data-figure-picker-trigger]').click();
    await page.locator('[data-figure-search]').fill('legenda');
    await page
      .locator('.block-studio-side')
      .getByText('Legenda e descrição', { exact: true })
      .filter({ visible: true })
      .first()
      .click();
    await page.locator('[data-figure-caption-style]').selectOption('academica');
    await page.locator('[data-figure-source]').fill('Acervo próprio');
    // O 300 ms cobria a recomposição assíncrona da prévia: espera a legenda nova aparecer no estúdio.
    await page.waitForFunction(() => {
      const preview = document.querySelector('dialog[open] [data-figure-caption-preview]');
      return (
        preview &&
        !preview.hidden &&
        preview.dataset.legenda === 'academica' &&
        preview.textContent.includes('Acervo próprio')
      );
    });
    await aplicar.click();
    await aplicar.waitFor({ state: 'hidden', timeout: 30000 });
    const b = await dados('b');
    assert.equal(b.estiloLegenda, 'academica');
    assert.equal(b.fonte, 'Acervo próprio');
    assert.equal(b.legenda, 'Segunda figura.');
    assert.equal(
      (await palco('b').locator('[data-legenda-rotulo]').textContent()).replace(/\s+/g, ' ').trim(),
      'Figura 2',
    );
    assert.equal((await rotuloNaMesa(1, 'c')).replace(/\s+/g, ' ').trim(), 'Figura 3');

    // 5. Bloco novo: quadro de wireframe, sem foto de exemplo.
    const novo = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.active = 0;
      return editor.addBlock('figura');
    });
    assert.equal((await dados(novo)).imagem, '');
    const quadro = palco(novo).locator('.figure-media--vazia');
    await quadro.waitFor();
    assert.match(await quadro.innerText(), /Substituir imagem/);
    assert.equal(await palco(novo).locator('img').count(), 0);
    assert.equal(
      await quadro
        .locator('[data-figure-placeholder] rect')
        .evaluate((el) => getComputedStyle(el).strokeDasharray !== 'none'),
      true,
      'borda tracejada',
    );

    // 6. Estúdio no bloco vazio: mudar só a legenda não grava o quadro como imagem.
    const antes = await readdir(join(pasta, 'imagens'));
    await palco(novo).click({ position: { x: 30, y: 20 } });
    await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
    await aplicar.waitFor({ state: 'visible', timeout: 30000 });
    await page.locator('[data-figure-picker-trigger]').click();
    await page.locator('[data-figure-search]').fill('legenda');
    await page
      .locator('.block-studio-side')
      .getByText('Legenda e descrição', { exact: true })
      .filter({ visible: true })
      .first()
      .click();
    await page.locator('[data-figure-caption-style]').selectOption('simples');
    await page.locator('[data-figure-caption]').fill('Mapa do bairro');
    await page.waitForFunction(() => {
      const preview = document.querySelector('dialog[open] [data-figure-caption-preview]');
      return (
        preview &&
        !preview.hidden &&
        preview.dataset.legenda === 'simples' &&
        preview.textContent.includes('Mapa do bairro')
      );
    });
    await aplicar.click();
    await aplicar.waitFor({ state: 'hidden', timeout: 30000 });
    const vazio = await dados(novo);
    assert.equal(vazio.imagem, '', 'continua sem imagem');
    assert.equal(vazio.legenda, 'Mapa do bairro');
    assert.equal(vazio.estiloLegenda, 'simples');
    assert.equal(vazio.edicaoFigura, undefined);
    assert.deepEqual(await readdir(join(pasta, 'imagens')), antes, 'nenhum PNG gravado');
    assert.equal(
      await palco(novo)
        .locator('figcaption')
        .evaluate((el) => getComputedStyle(el).position),
      'static',
    );

    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    await rm(root, { recursive: true, force: true });
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
  }
});
