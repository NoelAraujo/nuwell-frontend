// MEMÓRIA: não remover este import. Use npm test -- scripts/aparencia-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const DECK =
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Fase 1 — aparência por bloco' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'TESTE', rodape: '', cantosRetos: false },
      g: { base: 'coluna', colunas: [1], linhas: [1, 1], areas: [['title'], ['intro']], rolagem: true },
    },
    { i: 'title', T: 'titulo', d: { titulo: 'Título original', subtitulo: 'Subtítulo de teste' } },
    { i: 'intro', T: 'texto', d: { texto: 'Parágrafo de teste para a aparência.' } },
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

async function waitFor(fn, label, timeout = 8000) {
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

// A aparência do bloco se ajusta pelo estúdio ("Configurar bloco"): cores e alinhamento
// vão para `aparencia` no nível do bloco (nunca dentro de `d`), o palco desenha, o desfazer
// tira e o refazer devolve, o autossave grava, o F5 mantém e a cópia herda.
test('aparência por bloco: o estúdio aplica, renderiza, desfaz, persiste e duplica', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-aparencia-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    const deckPath = join(root, 'projetos', 'demo', 'deck.ndjson');
    await writeFile(deckPath, DECK);
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await launchBrowser();
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const abrirPagina = async () => {
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      await page.locator('#main-preview [data-block="intro"]').waitFor();
      if ((await page.locator('#slide-estrutura-trigger').getAttribute('aria-pressed')) === 'true')
        await page.locator('#slide-estrutura-trigger').click();
    };
    await abrirPagina();

    const deck = async () => {
      const texto = await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.paraNDJSON();
      });
      const blocks = texto
        .trim()
        .split('\n')
        .map((linha) => JSON.parse(linha))
        .filter((linha) => linha.i && linha.T !== 'slide');
      return { blocks, ids: blocks.map((bloco) => bloco.i) };
    };
    const bloco = async (id) => (await deck()).blocks.find((item) => item.i === id);
    const disco = () => readFile(deckPath, 'utf8').catch(() => '');
    const esperarDisco = (predicado) =>
      waitFor(async () => {
        const texto = await disco();
        return predicado(texto) ? texto : null;
      }, 'autosave gravar no deck.ndjson');
    const estilo = (id) =>
      page.locator(`#main-preview [data-block="${id}"]`).evaluate((elemento) => {
        const computado = getComputedStyle(elemento);
        const style = elemento.style;
        return {
          temAtributo: elemento.hasAttribute('data-aparencia'),
          cor: style.getPropertyValue('--blk-cor').trim(),
          fundo: style.getPropertyValue('--blk-fundo').trim(),
          align: style.getPropertyValue('--blk-align').trim(),
          color: computado.color,
          background: computado.backgroundColor,
          textAlign: computado.textAlign,
        };
      });
    const selecionar = async (id) => {
      await page.locator(`#main-preview [data-block="${id}"]`).click({ position: { x: 40, y: 12 } });
      await page.locator('.block-tools-toolbar').waitFor({ state: 'visible' });
    };
    const ferramenta = (id) =>
      page.evaluate(async (id) => {
        const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
        estadoEstudio.ferramentaAtiva = id;
      }, id);

    const antes = await estilo('intro');
    assert.equal(antes.temAtributo, false);

    // 1. Cor do texto, fundo e alinhamento no estúdio, aplicados de uma vez.
    await selecionar('intro');
    await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
    const dialog = page.locator('dialog.block-studio-reference[open]');
    await dialog.waitFor({ state: 'visible' });
    await ferramenta('textColors');
    for (const [chave, valor] of [
      ['corTexto', '#ff0000'],
      ['corFundo', '#00ff00'],
    ]) {
      const campo = dialog.locator(`input[type="color"][data-ak="${chave}"]`).first();
      await campo.waitFor({ state: 'attached' });
      await campo.evaluate((elemento, cor) => {
        elemento.value = cor;
        elemento.dispatchEvent(new Event('input', { bubbles: true }));
      }, valor);
    }
    await ferramenta('spacing');
    await dialog.locator('[data-choice="alinhamento"][data-v="center"]').click();
    await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
    // Aplicar não fecha mais o estúdio (ajustes em série): fechar por Cancelar, que não desfaz o aplicado.
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });

    const esperado = { corTexto: '#ff0000', corFundo: '#00ff00', alinhamento: 'center' };

    // 2. NDJSON: aparencia no nível do bloco, nunca dentro de d.
    const comAparencia = await waitFor(async () => {
      const alvo = await bloco('intro');
      return alvo?.aparencia?.alinhamento ? alvo : null;
    }, 'aparencia no bloco');
    assert.deepEqual(comAparencia.aparencia, esperado);
    assert.equal(Object.hasOwn(comAparencia.d, 'aparencia'), false, 'aparencia não pode ficar dentro de d');
    assert.equal(comAparencia.d.texto, 'Parágrafo de teste para a aparência.');

    // 2b. DOM: data-aparencia, variáveis CSS e estilo computado.
    const aplicado = await estilo('intro');
    assert.equal(aplicado.temAtributo, true);
    assert.equal(aplicado.cor, '#ff0000');
    assert.equal(aplicado.fundo, '#00ff00');
    assert.equal(aplicado.align, 'center');
    assert.equal(aplicado.color, 'rgb(255, 0, 0)');
    assert.equal(aplicado.background, 'rgb(0, 255, 0)');
    assert.equal(aplicado.textAlign, 'center');

    // 3. Desfazer tira a aparência do NDJSON e do DOM; refazer devolve.
    await page.locator('body').press('Control+z');
    await waitFor(async () => !(await bloco('intro'))?.aparencia, 'desfazer remove aparencia');
    assert.equal((await estilo('intro')).temAtributo, false);
    await page.locator('body').press('Control+Shift+z');
    await waitFor(async () => (await bloco('intro'))?.aparencia?.alinhamento === 'center', 'refazer devolve aparencia');

    // 4. Autossave grava e o F5 mantém, sem perder o conteúdo.
    const salvo = await esperarDisco(
      (texto) => texto.includes('"corTexto":"#ff0000"') && texto.includes('"alinhamento":"center"'),
    );
    assert.ok(salvo.includes('"Parágrafo de teste para a aparência."'));
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#main-preview [data-block="intro"]').waitFor();
    assert.deepEqual((await bloco('intro')).aparencia, esperado);
    const depoisDoF5 = await estilo('intro');
    assert.equal(depoisDoF5.temAtributo, true);
    assert.equal(depoisDoF5.cor, '#ff0000');
    assert.equal(depoisDoF5.align, 'center');

    // 5. Duplicar herda a aparência (e o DOM da cópia também a desenha).
    if ((await page.locator('#slide-estrutura-trigger').getAttribute('aria-pressed')) === 'true')
      await page.locator('#slide-estrutura-trigger').click();
    await selecionar('intro');
    await page.locator('.block-tools-toolbar').getByRole('button', { name: 'Duplicar', exact: true }).click();
    const copia = await waitFor(async () => await bloco('intro-2'), 'cópia intro-2');
    assert.deepEqual(copia.aparencia, esperado);
    const estiloCopia = await estilo('intro-2');
    assert.equal(estiloCopia.temAtributo, true);
    assert.equal(estiloCopia.cor, '#ff0000');
    assert.equal(estiloCopia.fundo, '#00ff00');

    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
    await rm(root, { recursive: true, force: true });
  }
});
