// MEMÓRIA: não remover este import. Execute via npm test -- scripts/codigo-tab-browser.test.mjs;
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Tab no código' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Código', rodape: '' },
    g: { base: 'coluna', areas: [['c']], linhas: [1], colunas: [1] },
  },
  { i: 'c', T: 'codigo', d: { codigo: 'def f():\nreturn 1', linguagem: 'python', numeracao: true } },
];

test('Tab no código do palco recua com espaços e não tira o foco', { timeout: 120000 }, async () => {
  const raiz = await mkdtemp(join(tmpdir(), 'nuwell-tab-codigo-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = raiz;
  let servidor;
  let navegador;
  try {
    await mkdir(join(raiz, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(raiz, 'projetos', 'demo', 'deck.ndjson'),
      registros.map((r) => JSON.stringify(r)).join('\n') + '\n',
    );
    servidor = await createServer({
      logLevel: 'error',
      cacheDir: join(raiz, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await servidor.listen();
    navegador = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await navegador.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.goto(`http://127.0.0.1:${servidor.httpServer.address().port}/?projeto=demo`, {
      waitUntil: 'networkidle',
    });
    await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
    const bloco = page.locator('.main-preview [data-block=c]').first();
    await bloco.waitFor();
    await bloco.dblclick();
    const campo = page.locator('.main-preview [data-inline-field=codigo]');
    await campo.waitFor({ timeout: 5000 });
    const texto = () => campo.evaluate((el) => el.textContent);

    // Fim da primeira linha → Enter não importa: vai ao começo da segunda e aperta Tab.
    await campo.click();
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Home');
    await page.keyboard.press('Tab');
    assert.equal(await texto(), 'def f():\n    return 1');
    assert.equal(await campo.evaluate((el) => el === document.activeElement), true, 'o foco continua no código');

    await page.keyboard.press('Shift+Tab');
    assert.equal(await texto(), 'def f():\nreturn 1');

    // Seleção de duas linhas recua as duas.
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Tab');
    assert.equal(await texto(), '    def f():\n    return 1');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await texto(), 'def f():\nreturn 1');
  } finally {
    await navegador?.close();
    await servidor?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(raiz, { recursive: true, force: true });
  }
});
