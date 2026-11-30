// MEMÓRIA: não remover este import. Use npm test -- scripts/pente-fino-componentes-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
// Suspeitas do pente fino que só aparecem no navegador: monta o componente dentro do app real.
// Rodar: node --test scripts/pente-fino-componentes-browser.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

// Prova de AUSÊNCIA: nesse prazo o documento remoto não pode apagar o rascunho em edição.
const PRAZO_CONFIRMAR_RASCUNHO_PRESERVADO_MS = 200;

async function comPagina(fn) {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-pente-fino-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(root, 'projetos', 'demo', 'deck.ndjson'),
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Pente fino' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'TESTE', rodape: 'rodape', cantosRetos: false },
          g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['eq-a']], rolagem: true },
        },
        { i: 'eq-a', T: 'equacao', d: { latex: 'y=1/x', legenda: 'Equação' } },
      ]
        .map(JSON.stringify)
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
    await fn(page, errors);
  } finally {
    await browser?.close();
    await server?.close();
    await rm(root, { recursive: true, force: true });
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
  }
}

async function montar(page, caminho, propsFn) {
  return page.evaluate(
    async ({ caminho, propsFn }) => {
      const url = performance
        .getEntriesByType('resource')
        .map((r) => r.name)
        .find((n) => /\.vite\/deps\/svelte\.js/.test(n));
      const svelte = await import(url);
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const { default: Componente } = await import(/* @vite-ignore */ caminho);
      const alvo = document.createElement('div');
      document.body.append(alvo);
      const props = new Function('editor', `return (${propsFn})`)(editor);
      window.__api = svelte.mount(Componente, { target: alvo, props });
    },
    { caminho, propsFn },
  );
}

test(
  'SlideSettingsDialog: o slide recriado (documento remoto) não apaga o que o usuário está digitando',
  { timeout: 90000 },
  async () => {
    await comPagina(async (page, errors) => {
      await montar(
        page,
        '/src/lib/components/SlideSettingsDialog.svelte',
        '({ get slide() { return editor.slide; }, measurement: null, onapply() {} })',
      );
      await page.evaluate(() => window.__api.open());
      await page
        .getByRole('button', { name: /Rótulos|Labels/i })
        .first()
        .click();
      const footer = page.locator('#slide-label-footer');
      await footer.waitFor();
      await footer.focus();
      await footer.fill('rascunho do professor');
      // Outro objeto-slide (o que aplicarDocumentoRemoto produz quando algo do slide mudou).
      await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const copia = JSON.parse(JSON.stringify(editor.slides[0]));
        copia.notes = 'mudou só uma nota';
        editor.slides = [copia, ...editor.slides.slice(1)];
      });
      await page.waitForTimeout(PRAZO_CONFIRMAR_RASCUNHO_PRESERVADO_MS);
      assert.equal(await footer.inputValue(), 'rascunho do professor');
      assert.deepEqual(errors, []);
    });
  },
);

test('DeckMetadataDialog: open() com o diálogo aberto não lança nem apaga o rascunho', { timeout: 90000 }, async () => {
  await comPagina(async (page, errors) => {
    await montar(page, '/src/lib/components/DeckMetadataDialog.svelte', '({})');
    await page.evaluate(() => window.__api.open());
    const titulo = page.locator('#deck-metadata-title');
    await titulo.waitFor();
    await titulo.fill('Título em edição');
    const erro = await page.evaluate(async () => {
      try {
        await window.__api.open();
        return null;
      } catch (e) {
        return String(e);
      }
    });
    assert.equal(erro, null);
    assert.equal(await titulo.inputValue(), 'Título em edição');
    assert.deepEqual(errors, []);
  });
});

test('ColorControl: cor #abc / rgba() aparece no <input type=color>, não #000000', { timeout: 90000 }, async () => {
  await comPagina(async (page) => {
    for (const [entrada, esperado] of [
      ['#f00', '#ff0000'],
      ['rgba(0, 128, 255, 0.5)', '#0080ff'],
      ['#11223380', '#112233'],
    ]) {
      await montar(
        page,
        '/src/lib/components/ColorControl.svelte',
        `({ label: 'Cor', value: ${JSON.stringify(entrada)}, oninput() {} })`,
      );
      const valor = await page.locator('input[type="color"][data-color-control-input]').last().inputValue();
      assert.equal(valor, esperado, `entrada ${entrada}`);
    }
  });
});

test(
  'MathEquationEditor: mudança externa de value durante a edição aparece depois do blur',
  { timeout: 90000 },
  async () => {
    await comPagina(async (page, errors) => {
      await page.evaluate(async () => {
        (await import('/src/lib/state/editor.svelte.ts')).editor.title = 'a+b';
      });
      await montar(
        page,
        '/src/lib/components/MathEquationEditor.svelte',
        "({ label: 'Equação', get value() { return editor.title; } })",
      );
      const campo = page.locator('math-field').last();
      await campo.waitFor();
      await campo.focus();
      // Alteração externa (desfazer, documento remoto) com o foco no campo.
      await page.evaluate(async () => {
        (await import('/src/lib/state/editor.svelte.ts')).editor.title = 'x^2';
      });
      // Dois quadros garantem que o $effect já viu o novo `value` enquanto o campo estava em edição.
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await page.locator('body').click({ position: { x: 2, y: 2 } });
      await page.evaluate(() => document.activeElement?.blur?.());
      await aguardarCondicao(page, () => document.querySelector('math-field')?.value === 'x^2', undefined, {
        mensagem: 'o valor externo não apareceu depois do blur',
      });
      assert.equal(await campo.evaluate((el) => el.value), 'x^2');
      assert.deepEqual(errors, []);
    });
  },
);
