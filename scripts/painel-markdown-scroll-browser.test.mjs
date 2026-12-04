// MEMÓRIA: não remover este import. Use npm test -- scripts/painel-markdown-scroll-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

function montarDeckComSlides(total) {
  const linhas = [{ f: 'nuwell/deck/1', v: 3, t: 'Scroll do Markdown' }];
  for (let i = 1; i <= total; i += 1) {
    const id = `s${String(i).padStart(7, '0')}`;
    linhas.push({
      i: id,
      T: 'slide',
      d: { categoria: `SECAO ${i}`, rodape: '', cantosRetos: false },
      g: { base: 'bento-tower', colunas: [1], linhas: [1, 1], areas: [['title'], ['intro']] },
    });
    linhas.push({
      i: 'title',
      T: 'titulo',
      d: { titulo: `Slide Marcador ${i}`, subtitulo: `Subtítulo do slide ${i}` },
    });
    linhas.push({
      i: 'intro',
      T: 'texto',
      d: {
        texto: [
          `Parágrafo 1 do slide ${i}.`,
          `Parágrafo 2 do slide ${i}.`,
          `Parágrafo 3 do slide ${i}.`,
          `Parágrafo 4 do slide ${i}.`,
        ].join('\n\n'),
      },
    });
  }
  return linhas.map((item) => JSON.stringify(item)).join('\n') + '\n';
}

async function launchBrowser() {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true });
  } catch {
    for (const executablePath of ['/usr/bin/chromium-browser', '/usr/bin/chromium', '/usr/bin/google-chrome']) {
      try {
        return await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
      } catch {
        /* tenta o próximo */
      }
    }
    throw new Error('Chrome/Chromium não encontrado para o teste de navegador.');
  }
}

async function esperar(fn, label, timeout = 8000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
      last = value;
    } catch (error) {
      last = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error(`${label} (último valor: ${String(last)})`);
}

async function medirPosicaoSlideNoMarkdown(page, numeroSlide) {
  return page.evaluate((num) => {
    const ta = document.querySelector('.md-textarea');
    if (!(ta instanceof HTMLTextAreaElement)) return null;
    const texto = ta.value;
    const alvo = `Slide Marcador ${num}`;
    const idx = texto.indexOf(alvo);
    if (idx < 0) return null;
    const linha = texto.slice(0, idx).split('\n').length;
    const alturaLinha = parseFloat(getComputedStyle(ta).lineHeight) || 20;
    const linhaTopo = (linha - 1) * alturaLinha;
    const visivel = linhaTopo >= ta.scrollTop && linhaTopo <= ta.scrollTop + ta.clientHeight;
    return {
      scrollTop: ta.scrollTop,
      scrollHeight: ta.scrollHeight,
      clientHeight: ta.clientHeight,
      linha,
      linhaTopo,
      visivel,
    };
  }, numeroSlide);
}

test(
  'painel Markdown rola para o slide atual ao abrir e ao trocar de slide no filmstrip',
  { timeout: 120000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-md-scroll-'));
    const previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server;
    let browser;
    try {
      await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
      await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), montarDeckComSlides(12));
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, strictPort: false, host: '127.0.0.1' },
      });
      await server.listen();
      const { port } = server.httpServer.address();
      const url = `http://127.0.0.1:${port}/?projeto=demo`;

      browser = await launchBrowser();
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      await page.goto(url, { waitUntil: 'networkidle' });

      // Aguarda o filmstrip com 12 slides carregar
      await esperar(async () => (await page.locator('.mesa-thumb-button').count()) === 12, '12 slides no filmstrip');

      // Seleciona o slide 10 antes de abrir o painel Markdown
      await page.locator('.mesa-thumb-button').nth(9).click();
      await esperar(
        async () => page.locator('.mesa-thumb-button').nth(9).getAttribute('aria-current'),
        'slide 10 selecionado',
      );

      // Abre o painel Markdown
      await page.locator('#markdown-panel-trigger').click();
      await page.locator('.md-textarea').waitFor({ state: 'visible' });

      // Deve rolar automaticamente até o slide 10
      const medicaoSlide10 = await esperar(async () => {
        const m = await medirPosicaoSlideNoMarkdown(page, 10);
        return m && m.scrollTop > 0 && m.visivel ? m : null;
      }, 'Markdown rolado para o slide 10 ao abrir');
      assert.ok(
        medicaoSlide10.scrollTop > 200,
        `esperava scrollTop > 200 para slide 10, veio ${medicaoSlide10.scrollTop}`,
      );
      assert.equal(medicaoSlide10.visivel, true);

      // Fecha o painel Markdown, vai para o slide 12 e abre novamente
      await page.locator('#markdown-panel-trigger').click();
      await page.locator('.md-textarea').waitFor({ state: 'detached' });

      await page.locator('.mesa-thumb-button').nth(11).click();
      await page.locator('#markdown-panel-trigger').click();
      await page.locator('.md-textarea').waitFor({ state: 'visible' });

      const medicaoSlide12 = await esperar(async () => {
        const m = await medirPosicaoSlideNoMarkdown(page, 12);
        return m && m.scrollTop > medicaoSlide10.scrollTop && m.visivel ? m : null;
      }, 'Markdown rolado para o slide 12 ao reabrir');
      assert.ok(
        medicaoSlide12.scrollTop > medicaoSlide10.scrollTop,
        `esperava scrollTop do slide 12 (${medicaoSlide12.scrollTop}) > slide 10 (${medicaoSlide10.scrollTop})`,
      );

      // Com o painel Markdown aberto, clicar no slide 2 no filmstrip rola de volta para o slide 2
      await page.locator('.mesa-thumb-button').nth(1).click();
      const medicaoSlide2 = await esperar(async () => {
        const m = await medirPosicaoSlideNoMarkdown(page, 2);
        return m && m.scrollTop < medicaoSlide10.scrollTop && m.visivel ? m : null;
      }, 'Markdown rolado para o slide 2 ao clicar no filmstrip');
      assert.ok(
        medicaoSlide2.scrollTop < medicaoSlide10.scrollTop,
        `esperava scrollTop do slide 2 (${medicaoSlide2.scrollTop}) < slide 10 (${medicaoSlide10.scrollTop})`,
      );
    } finally {
      if (browser) await browser.close();
      if (server) await server.close();
      if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = previous;
    }
  },
);
