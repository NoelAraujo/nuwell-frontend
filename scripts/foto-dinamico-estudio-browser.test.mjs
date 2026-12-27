// MEMÓRIA: não remover este import. Use npm test -- scripts/foto-dinamico-estudio-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
const records = [
  { f: 'nuwell/deck/1', v: 3, t: 'Estúdios de fotografia e fundo' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Foto' },
    g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['foto']] },
  },
  {
    i: 'foto',
    T: 'figura',
    d: {
      imagem: '/api/projetos/demo/imagens/foto.webp',
      alt: 'Cidade vista do alto',
      legenda: 'A cidade e suas conexões',
    },
  },
];
test(
  'foto e dinâmico: configurar, cancelar, aplicar, reabrir, restaurar e histórico',
  { timeout: 150000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-foto-estudio-')),
      prev = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      await mkdir(join(root, 'projetos/demo/imagens'), { recursive: true });
      await copyFile('src/assets/img/terra-nasa.webp', join(root, 'projetos/demo/imagens/foto.webp'));
      await writeFile(join(root, 'projetos/demo/deck.ndjson'), records.map((x) => JSON.stringify(x)).join('\n') + '\n');
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      page.setDefaultTimeout(12000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const url = `http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`;
      await page.goto(url, { waitUntil: 'networkidle' });
      await page.locator('.main-preview img').waitFor();
      const abrir = async (id) => {
        await page.evaluate(async (id) => {
          const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
          if (!estadoEstudio.abrir(1, id)) throw Error('abrir estúdio');
        }, id);
      };
      const dados = () =>
        page.evaluate(async () => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return JSON.parse(JSON.stringify(editor.slide.blocks));
        });
      await abrir('foto');
      let fig = page.locator('dialog.block-studio--figure[open]');
      await fig.waitFor({ state: 'visible' });
      await fig.locator('[data-figure-picker-trigger]').click();
      await fig.locator('[data-figure-tool="caption"]').click();
      await fig.locator('[data-figure-model="posicaoLegenda"]').selectOption('superior-direita');
      await fig.locator('[data-figure-model="fundoLegenda"]').selectOption('vidro');
      await fig.locator('[data-figure-contrast]').waitFor();
      await fig.locator('[data-figure-toggle="sangria"]').check();
      await fig.locator('[data-figure-focus="x"]').fill('30');
      await fig.locator('[data-figure-focus="x"]').dispatchEvent('input');
      await fig.locator('[data-figure-focus="y"]').fill('65');
      await fig.locator('[data-figure-focus="y"]').dispatchEvent('input');
      await fig.locator('[data-figure-toggle="rotuloLegenda"]').check();
      await fig.screenshot({ path: 'docs/evidencias/foto-legenda-e-dinamico/estudio-figura.png' });
      await fig.locator('[data-figure-close]').last().click();
      await fig.waitFor({ state: 'hidden' });
      assert.equal((await dados())[0].data.sangria, undefined, 'cancelar mantém original');
      await abrir('foto');
      fig = page.locator('dialog.block-studio--figure[open]');
      await fig.waitFor({ state: 'visible' });
      await fig.locator('[data-figure-picker-trigger]').click();
      await fig.locator('[data-figure-tool="caption"]').click();
      await fig.locator('[data-figure-model="posicaoLegenda"]').selectOption('inferior-esquerda');
      await fig.locator('[data-figure-model="fundoLegenda"]').selectOption('vidro');
      await fig.locator('[data-figure-toggle="contrasteAutomaticoLegenda"]').uncheck();
      const veil = fig.locator('[data-figure-value="captionVeil"]');
      await veil.fill('0');
      await veil.dispatchEvent('input');
      await fig.locator('[data-figure-toggle="sangria"]').check();
      await fig.locator('[data-figure-apply]').click();
      await fig.waitFor({ state: 'hidden', timeout: 30000 });
      const saved = (await dados())[0].data;
      assert.equal(saved.sangria, true);
      assert.equal(saved.fundoLegenda, 'vidro');
      assert.equal(saved.veuLegenda, 0, 'véu manual zero persiste');
      assert.equal(saved.posicaoLegenda, 'inferior-esquerda');
      // Inserir pelo modelo do editor usa a mesma fábrica do menu.
      const dynamicId = await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.addBlock('dinamico');
      });
      assert.ok((await dados()).some((b) => b.id === dynamicId && b.data.titulo));
      await abrir(dynamicId);
      let dialog = page.locator('dialog.block-studio-reference[open]');
      await dialog.waitFor({ state: 'visible' });
      await dialog.locator('.studio-picker-trigger').click();
      await dialog.locator('[data-module-tool="dynamicStyle"], [data-options-open="dynamicStyle"]').click();
      await dialog.locator('#dinamico-style').selectOption('conico');
      await dialog.locator('summary', { hasText: 'Paleta' }).click();
      await dialog.getByRole('button', { name: 'Papel', exact: true }).click();
      await dialog.locator('.studio-picker-trigger').click();
      await dialog.locator('[data-module-tool="dynamicText"], [data-options-open="dynamicText"]').click();
      await dialog.locator('#dinamico-title').fill('Um novo começo');
      await dialog.locator('#dinamico-subtitle').fill('Fundo criado sem arquivos de imagem');
      await dialog.locator('.studio-picker-trigger').click();
      await dialog.locator('[data-module-tool="dynamicMotion"], [data-options-open="dynamicMotion"]').click();
      await dialog.locator('#dinamico-speed').fill('1.7');
      await dialog.locator('#dinamico-speed').dispatchEvent('input');
      await dialog.locator('.studio-picker-trigger').click();
      await dialog.locator('[data-module-tool="dynamicScreen"], [data-options-open="dynamicScreen"]').click();
      await dialog.locator('#dinamico-screen').selectOption('grade');
      await dialog.screenshot({ path: 'docs/evidencias/foto-legenda-e-dinamico/estudio-dinamico.png' });
      await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
      // Aplicar não fecha mais o estúdio (ajustes em série): fechar por Cancelar, que não desfaz o aplicado.
      await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      const chosen = (await dados()).find((b) => b.id === dynamicId).data;
      assert.equal(chosen.titulo, 'Um novo começo');
      assert.equal(chosen.estilo, 'conico');
      assert.equal(chosen.velocidade, 1.7);
      assert.equal(chosen.tela.modo, 'grade');
      await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.desfazer();
      });
      assert.notEqual((await dados()).find((b) => b.id === dynamicId).data.titulo, chosen.titulo);
      await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.refazer();
      });
      assert.deepEqual((await dados()).find((b) => b.id === dynamicId).data, chosen);
      await abrir(dynamicId);
      dialog = page.locator('dialog.block-studio-reference[open]');
      await dialog.waitFor({ state: 'visible' });
      await dialog.locator('.studio-picker-trigger').click();
      await dialog.locator('[data-module-tool="dynamicText"], [data-options-open="dynamicText"]').click();
      await dialog.locator('#dinamico-title').fill('Não salvar');
      await dialog.getByRole('button', { name: 'Restaurar', exact: true }).click();
      assert.equal(await dialog.locator('#dinamico-title').inputValue(), chosen.titulo);
      await dialog.locator('#dinamico-title').fill('Cancelar esta edição');
      await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      assert.deepEqual((await dados()).find((b) => b.id === dynamicId).data, chosen);
      // Salvar/reabrir o texto do deck usa o codec real, sem gravar estado de animação.
      await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const text = editor.paraNDJSON();
        const r = editor.abrirNDJSON(text);
        if (r?.ok === false) throw Error(r.erro);
      });
      assert.deepEqual((await dados()).find((b) => b.id === dynamicId).data, chosen);
      const copia = await page.evaluate(async (id) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.duplicateBlock(id);
      }, dynamicId);
      assert.ok(copia && copia !== dynamicId);
      assert.deepEqual((await dados()).find((b) => b.id === copia).data, chosen);
      await page.evaluate(async (id) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.removeBlock(id);
      }, copia);
      // Espera a gravação em disco (o autosave tem atraso de 800 ms). `waitForFunction` com função
      // assíncrona avalia UMA vez e ignora o valor retornado; por isso o laço de repetição é explícito.
      const gravado = await page.evaluate(async () => {
        for (let tentativa = 0; tentativa < 40; tentativa += 1) {
          const r = await fetch('/api/projetos/demo').then((resposta) => resposta.json());
          if (r.texto?.includes('Um novo começo')) return true;
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
        return false;
      });
      assert.equal(gravado, true, 'o deck com o bloco dinâmico foi gravado em disco');
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('.main-preview .d-dynamic').waitFor();
      assert.deepEqual((await dados()).find((b) => b.id === dynamicId).data, chosen);
      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      await server?.close();
      if (prev === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = prev;
      await rm(root, { recursive: true, force: true });
    }
  },
);
