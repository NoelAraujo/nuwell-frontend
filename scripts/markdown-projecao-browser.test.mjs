// MEMÓRIA: não remover este import. Use npm test -- scripts/markdown-projecao-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const DECK =
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Projeção Markdown E2E' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'DEMO' },
      g: { base: 'bento', colunas: [1, 1], linhas: [1], areas: [['title', 'intro']] },
    },
    {
      i: 'title',
      T: 'titulo',
      d: { titulo: 'Título Inicial', subtitulo: 'Subtítulo' },
      aparencia: { corTexto: '#112233' },
    },
    {
      i: 'intro',
      T: 'texto',
      d: { texto: 'Parágrafo inicial do palco.' },
    },
  ]
    .map((item) => JSON.stringify(item))
    .join('\n') + '\n';

async function launchBrowser() {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true });
  } catch {
    for (const executablePath of ['/usr/bin/chromium-browser', '/usr/bin/chromium', '/usr/bin/google-chrome']) {
      try {
        return await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
      } catch {
        /* tenta próximo */
      }
    }
    throw new Error('Chrome/Chromium não encontrado para o teste de navegador.');
  }
}

test(
  'E2E: painel Markdown bidirecional (Limpo, Completo, preservação, erros e Undo/Redo)',
  { timeout: 90000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-md-e2e-'));
    const previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server;
    let browser;

    try {
      await mkdir(join(root, 'projetos', 'demo-md'), { recursive: true });
      await writeFile(join(root, 'projetos', 'demo-md', 'deck.ndjson'), DECK);

      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();

      browser = await launchBrowser();
      const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
      const errors = [];
      page.on('pageerror', (err) => errors.push(err.message));

      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo-md`, {
        waitUntil: 'networkidle',
      });
      await page.locator('#main-preview [data-block="intro"]').waitFor();

      // 1. Abre o painel Markdown ao lado do palco
      await page.locator('#markdown-panel-trigger').click();
      const textarea = page.locator('.painel-markdown .md-textarea');
      await textarea.waitFor();

      const mdInicial = await textarea.inputValue();
      assert.match(mdInicial, /# Título Inicial/);
      assert.match(mdInicial, /Parágrafo inicial do palco\./);
      assert.ok(!mdInicial.includes(':::slide'), 'Modo Limpo deve ocultar :::slide');

      // 2. Edita texto no Modo Limpo e confirma atualização imediata no palco preservando layout/aparência ocultos
      const mdEditadoLimpo = mdInicial.replace('Parágrafo inicial do palco.', 'Texto editado no Modo Limpo.');
      await textarea.fill(mdEditadoLimpo);
      await page.waitForFunction(
        () => {
          const el = document.querySelector('#main-preview [data-block="intro"]');
          return (el?.textContent ?? '').replace(/\u00AD/g, '').includes('Texto editado no Modo Limpo.');
        },
        undefined,
        { timeout: 6000 },
      );

      const ndjsonAposLimpo = await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.paraNDJSON();
      });
      assert.match(ndjsonAposLimpo, /"base":"bento"/, 'Layout bento deve ser preservado');
      assert.match(ndjsonAposLimpo, /"corTexto":"#112233"/, 'Aparência oculta deve ser preservada');

      // 3. Alteração visual no editor atualiza automaticamente o painel Markdown
      await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.updateBlockContent(1, 'intro', { texto: 'Atualizado pelo palco visual.' });
      });
      await page.waitForFunction(
        () => {
          const ta = document.querySelector('.painel-markdown .md-textarea');
          return ta && 'value' in ta && String(ta.value).includes('Atualizado pelo palco visual.');
        },
        undefined,
        { timeout: 5000 },
      );

      // 4. Alterna para Completo (NDJSON), edita corFundo diretamente no Markdown e confirma no palco
      await page.locator('.painel-markdown .md-mode-btn').nth(1).click();
      await page.waitForFunction(
        () => {
          const ta = document.querySelector('.painel-markdown .md-textarea');
          return ta && 'value' in ta && String(ta.value).includes(':::slide s0000001');
        },
        undefined,
        { timeout: 5000 },
      );

      const mdCompleto = await textarea.inputValue();
      const mdComFundo = mdCompleto.replace(':::texto #intro', ':::texto #intro\ncorFundo: #fef3c7');
      await textarea.fill(mdComFundo);
      await page.waitForFunction(
        () => {
          const el = document.querySelector('#main-preview [data-block="intro"]');
          return (
            el instanceof HTMLElement && el.style.getPropertyValue('--blk-fundo').trim().toLowerCase() === '#fef3c7'
          );
        },
        undefined,
        { timeout: 6000 },
      );

      // 5. Introduz erro de sintaxe (::: aberto), verifica preservação do palco + diagnóstico e recuperação
      await textarea.fill(`${mdComFundo}\n\n:::caixa Sem Fechar\nConteúdo quebrado`);
      await page.locator('.painel-markdown .md-status-pill.is-error').waitFor({ timeout: 5000 });
      await page.locator('.painel-markdown .md-diagnostics .md-diag-row.is-error').first().waitFor();
      const textoPalcoDuranteErro = (
        (await page.locator('#main-preview [data-block="intro"]').textContent()) ?? ''
      ).replace(/\u00AD/g, '');
      assert.match(textoPalcoDuranteErro, /Atualizado pelo palco visual\./);

      // Corrige o erro e confirma recuperação
      await textarea.fill(mdComFundo);
      await page.locator('.painel-markdown .md-status-pill.is-ok').waitFor({ timeout: 5000 });

      // 6. Testa Undo / Redo entre edições em Markdown e visuais
      await page.locator('.header-history button').first().click(); // Desfazer
      await page.waitForFunction(
        () => {
          const el = document.querySelector('#main-preview [data-block="intro"]');
          return el instanceof HTMLElement && el.style.getPropertyValue('--blk-fundo').trim() === '';
        },
        undefined,
        { timeout: 5000 },
      );

      await page.locator('.header-history button').nth(1).click(); // Refazer
      await page.waitForFunction(
        () => {
          const el = document.querySelector('#main-preview [data-block="intro"]');
          return (
            el instanceof HTMLElement && el.style.getPropertyValue('--blk-fundo').trim().toLowerCase() === '#fef3c7'
          );
        },
        undefined,
        { timeout: 5000 },
      );

      assert.deepEqual(errors, [], `Erros inesperados na página: ${errors.join('; ')}`);
    } finally {
      if (browser) await browser.close();
      if (server) await server.close();
      if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = previous;
      await rm(root, { recursive: true, force: true });
    }
  },
);
