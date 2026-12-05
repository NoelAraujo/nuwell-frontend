// MEMÓRIA: não remover este import. Use npm test -- scripts/cores-texto-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const DECK =
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Cores no texto' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'TESTE', rodape: '', cantosRetos: false },
      g: { base: 'bento-tower', colunas: [1], linhas: [1, 1], areas: [['title'], ['intro']] },
    },
    { i: 'title', T: 'titulo', d: { titulo: 'Slide com cores', subtitulo: '' } },
    {
      i: 'intro',
      T: 'texto',
      d: {
        texto: 'Palavra importante e trecho normal com \\textcolor{#2563eb}{azul} e \\colorbox{#fde04788}{marcador}.',
      },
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
        /* tenta o próximo */
      }
    }
    throw new Error('Chrome/Chromium não encontrado para o teste de navegador.');
  }
}

test('cores em trechos de texto (palco + Markdown) e cor do bloco inteiro', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-cores-texto-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server;
  let browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), DECK);
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, strictPort: false, host: '127.0.0.1' },
    });
    await server.listen();
    const { port } = server.httpServer.address();

    browser = await launchBrowser();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`http://127.0.0.1:${port}/?projeto=demo`, { waitUntil: 'networkidle' });

    const intro = page.locator('#main-preview [data-block="intro"]');
    await intro.waitFor({ state: 'visible' });

    // 1. Renderização inicial de \textcolor e \colorbox
    const spanAzul = intro.locator('.inline-color', { hasText: 'azul' });
    await spanAzul.waitFor({ state: 'visible' });
    const corAzul = await spanAzul.evaluate((el) => getComputedStyle(el).color);
    assert.equal(corAzul, 'rgb(37, 99, 235)');

    const markAmarelo = intro.locator('.inline-mark', { hasText: 'marcador' });
    await markAmarelo.waitFor({ state: 'visible' });
    const markMetrics = await markAmarelo.evaluate((el) => {
      const st = getComputedStyle(el);
      return {
        bg: st.backgroundColor,
        paddingLeft: st.paddingLeft,
        paddingRight: st.paddingRight,
        text: el.textContent,
      };
    });
    assert.ok(
      markMetrics.bg.startsWith('rgba(253, 224, 71,') || markMetrics.bg === 'rgb(253, 224, 71)',
      markMetrics.bg,
    );
    assert.equal(markMetrics.paddingLeft, '0px');
    assert.equal(markMetrics.paddingRight, '0px');
    assert.equal(markMetrics.text.replace(/\u00ad/g, ''), 'marcador');

    // Ao mudar para tema escuro, o marca-texto adapta automaticamente para manter contraste com texto claro
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    const bgEscuro = await markAmarelo.evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.notEqual(bgEscuro, markMetrics.bg, 'marca-texto deve adaptar a cor ao entrar no tema escuro');
    await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));

    // 2. Edição inline no palco: WYSIWYG (não mostra \textcolor nem \colorbox no slide)
    await intro.dblclick();
    const campo = intro.locator('[data-inline-field="texto"]');
    await campo.waitFor({ state: 'visible' });
    const textoVisivelNoSlide = await campo.textContent();
    assert.ok(
      !textoVisivelNoSlide?.includes('\\textcolor'),
      `não deveria mostrar \\textcolor no slide: ${textoVisivelNoSlide}`,
    );
    assert.ok(
      !textoVisivelNoSlide?.includes('\\colorbox'),
      `não deveria mostrar \\colorbox no slide: ${textoVisivelNoSlide}`,
    );

    await campo.evaluate((el) => {
      el.focus();
      const node = el.firstChild;
      const texto = node?.nodeValue ?? '';
      const i = texto.indexOf('importante');
      const range = document.createRange();
      range.setStart(node, i);
      range.setEnd(node, i + 'importante'.length);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
    });

    const bar = page.locator('[data-inline-color-bar]');
    await bar.waitFor({ state: 'visible' });
    await bar.locator('[data-color-control-value]').first().click();

    // Limpa o destaque azul de seleção imediatamente para o usuário ver a cor real, mantendo a barra aberta
    const selecaoLimpa = await page.evaluate(() => {
      const s = window.getSelection();
      return !s || s.rangeCount === 0 || s.isCollapsed;
    });
    assert.equal(selecaoLimpa, true, 'seleção visual deve limpar para revelar a cor aplicada');
    await bar.waitFor({ state: 'visible' });

    // Pode testar outra cor imediatamente no mesmo trecho sem re-selecionar
    await bar.locator('[data-color-control-value]').nth(1).click();

    // No slide, continua sem mostrar \textcolor e já aparece estilizado visualmente
    const textoAposCor = await campo.textContent();
    assert.ok(!textoAposCor?.includes('\\textcolor'), `não deveria expor \\textcolor no slide: ${textoAposCor}`);
    await campo.locator('[data-inline-color]', { hasText: 'importante' }).waitFor({ state: 'visible' });

    // Sai da edição inline para salvar e renderizar o MathText
    await page.locator('.block-tools-toolbar').getByRole('button', { name: 'Concluir edição', exact: true }).click();
    const spanImportante = intro.locator('.inline-color', { hasText: 'importante' });
    await spanImportante.waitFor({ state: 'visible' });

    // 3. Cor do bloco inteiro via BlockTools (ColorControl nativo)
    await intro.click();
    const btnCor = page.locator('.block-tools-toolbar').getByRole('button', { name: 'Cor', exact: true });
    await btnCor.waitFor({ state: 'visible' });
    await btnCor.click();
    await page
      .locator('.block-tools-color-popover [aria-label="Cor do texto do bloco"] [data-color-control-value]')
      .first()
      .click();
    const temCorBloco = await intro.evaluate((el) => el.classList.contains('blk-has-cor'));
    assert.equal(temCorBloco, true);

    // 4. Painel Markdown: mostra \textcolor salvo e aplica marca-texto em "normal"
    await page.locator('#markdown-panel-trigger').click();
    const ta = page.locator('.md-textarea');
    await ta.waitFor({ state: 'visible' });
    const valorMd = await ta.inputValue();
    assert.ok(
      valorMd.includes('\\textcolor{') && valorMd.includes('{importante}'),
      `esperava \\textcolor no Markdown: ${valorMd}`,
    );
    await ta.evaluate((el) => {
      const idx = el.value.indexOf('normal');
      el.focus();
      el.setSelectionRange(idx, idx + 'normal'.length);
    });
    await page.locator('.md-color-trigger').click();
    await page.locator('.md-color-popover [aria-label="Marca-texto"] [data-color-control-value]').first().click();
    const markNormal = intro.locator('.inline-mark', { hasText: 'normal' });
    await markNormal.waitFor({ state: 'visible', timeout: 5000 });

    // 5. Mudar a cor de destaque global atualiza automaticamente o texto e o marca-texto vinculados
    const corTextoAntes = await spanImportante.evaluate((el) => getComputedStyle(el).color);
    const bgMarcaAntes = await markNormal.evaluate((el) => getComputedStyle(el).backgroundColor);
    await page.evaluate(async () => {
      const { accent } = await import('/src/lib/state/accent.svelte.ts');
      accent.set('red');
    });
    await page.waitForTimeout(80);
    const corTextoDepois = await spanImportante.evaluate((el) => getComputedStyle(el).color);
    const bgMarcaDepois = await markNormal.evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.notEqual(corTextoDepois, corTextoAntes, 'cor do texto vinculada ao destaque deve atualizar');
    assert.notEqual(bgMarcaDepois, bgMarcaAntes, 'cor do marca-texto vinculada ao destaque deve atualizar');

    // 6. Alinhamento vertical no bloco de texto (Topo -> justify-content: flex-start)
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.setBlockAppearance(editor.slide.id, 'intro', { alinhamentoVertical: 'top' });
    });
    const valignTop = await intro.evaluate((el) => ({
      hasClass: el.classList.contains('blk-valign-top'),
      justifyContent: getComputedStyle(el).justifyContent,
      flexDirection: getComputedStyle(el).flexDirection,
    }));
    assert.equal(valignTop.hasClass, true);
    assert.equal(valignTop.flexDirection, 'column');
    assert.equal(valignTop.justifyContent, 'flex-start');
  } finally {
    if (browser) await browser.close();
    if (server) await server.close();
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
  }
});
