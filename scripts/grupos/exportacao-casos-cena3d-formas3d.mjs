// Caso do grupo exportacao (veio de scripts/cena3d-formas3d-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-formas3d-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

const SAIDA = join(tmpdir(), 'nuwell-formas3d-capturas');
const CENA = 'elx-cena-rc';
const raizDoRepo = (arquivo) => new URL(`../../${arquivo}`, import.meta.url);

test('o editor do mockup edita o bloco de cena 3D do site', { timeout: 280_000 }, async () => {
  const raiz = await raizDaSessao();
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = raiz;
  const pasta = join(raiz, 'projetos', 'formas');
  const deck = join(pasta, 'deck.ndjson');
  let vite;
  let browser;
  try {
    await mkdir(pasta, { recursive: true });
    await mkdir(SAIDA, { recursive: true });
    vite = await subirEditor({
      logLevel: 'error',
      cacheDir: join(raiz, '.vite'),
      server: { port: 0, hmr: false, host: '127.0.0.1' },
    });
    await vite.listen();
    const base = `http://127.0.0.1:${vite.httpServer.address().port}`;

    // O projeto começa vazio (cabeçalho do codec) e recebe o deck pelo nuwell.py.
    const { ESQUEMA_REGISTROS } = await vite.ssrLoadModule('/src/lib/deck/esquema.ts');
    const { paraNDJSON } = await vite.ssrLoadModule('/src/lib/deck/ndjson.ts');
    await copyFile(raizDoRepo('vite/templates/nuwell.py'), join(pasta, 'nuwell.py'));
    await writeFile(join(pasta, 'deck.schema.json'), JSON.stringify(ESQUEMA_REGISTROS));
    const nuwell = async (...args) => {
      const { stdout } = await promisify(execFile)('python3', [join(pasta, 'nuwell.py'), ...args], {
        cwd: pasta,
        env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', NUWELL_URL: '' },
      });
      return JSON.parse(stdout);
    };
    const vazio = paraNDJSON({ titulo: 'Formas 3D', slides: [] });
    await writeFile(deck, vazio);
    const { registro } = await nuwell('cena3d', '--cena', CENA, '--bloco', 'cena');
    const novo = join(pasta, 'novo.ndjson');
    // A linha do slide vem do codec; o bloco é o que o nuwell.py gerou.
    const { blocoNovo } = await vite.ssrLoadModule('/src/lib/deck/catalogo.ts');
    const grid = { base: 'coluna', colunas: [1], linhas: [1], areas: [['cena']] };
    const modelo = { id: 1, blocks: [blocoNovo('cena3d', 'cena')], grid };
    const [cabecalho, slide] = paraNDJSON({ titulo: 'Formas 3D', slides: [modelo] }).split('\n');
    await writeFile(novo, [cabecalho, slide, JSON.stringify(registro)].join('\n') + '\n');
    const { revisao } = await nuwell('listar');
    await nuwell('aplicar', '--arquivo', novo, '--base', revisao);
    const bloco = async () =>
      (await readFile(deck, 'utf8'))
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l))
        .find((r) => r.T === 'cena3d');
    const original = await readFile(deck, 'utf8');

    browser = await abrirNavegador({
      channel: 'chrome',
      args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl'],
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(30_000);
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
    await page.goto(`${base}/?projeto=formas`, { waitUntil: 'networkidle' });
    await page.locator('#main-preview').waitFor();

    const editor = page.frameLocator('.formas3d-janela iframe');
    const concluir = editor.locator('#doneStudio');
    const opcoes = page.getByRole('button', { name: 'Opções do slide' });
    const quadro = () => page.frames().find((f) => f.url().includes('/formas3d/'));
    const abrir = async () => {
      await page.evaluate(async () => {
        const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        estadoEstudio.abrir(editor.slides[0].id, 'cena');
      });
      await opcoes.waitFor();
    };

    // Abrir carrega a cena do bloco; concluir sem editar não grava nada.
    await abrir();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(SAIDA, '1-editor.png') });
    const aberta = await quadro().evaluate(() => ({
      pecas: Formas3D.activeLayer().objects.map((o) => o.fixture),
      titulo: document.getElementById('title').textContent,
    }));
    assert.ok(aberta.pecas.length > 2 && aberta.pecas.every((p) => p.startsWith('elx-')), aberta.pecas.join());
    await concluir.click();
    await page.locator('.formas3d-janela').waitFor({ state: 'detached' });
    await page.waitForTimeout(1500);
    assert.equal(await readFile(deck, 'utf8'), original, 'concluir sem editar reescreveu o deck');

    // Mover uma peça pelo teclado do próprio editor e concluir grava a montagem.
    await abrir();
    await editor.locator('#layers .node.solid').nth(2).click();
    const x = () => quadro().evaluate(() => Formas3D.selectedSolid()?.x);
    const antes = await x();
    assert.equal(typeof antes, 'number', 'a árvore não selecionou a peça');
    // Na árvore as setas navegam; fora dela movem a peça.
    await quadro().evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    assert.notEqual(await x(), antes);
    await concluir.click();
    await page.locator('.formas3d-janela').waitFor({ state: 'detached' });
    await page.waitForFunction(() => true);
    await esperar(async () => !!(await bloco()).d.montagem, 'o autosave não gravou a montagem');
    const gravado = (await bloco()).d;
    assert.equal(gravado.montagem.pecas.length, aberta.pecas.length);
    assert.ok((await nuwell('conferir')).ok, 'nuwell.py recusou o deck gravado pelo editor');

    // Slide e apresentação mostram a cena, com a simulação elétrica.
    await page.locator('#main-preview .cena3d[data-pronto="true"]').waitFor();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: join(SAIDA, '2-slide.png') });
    await page
      .getByRole('button', { name: /^Apresentar/ })
      .first()
      .click();
    const palco = page.locator('#presentation-dialog .cena3d[data-pronto="true"]').first();
    await palco.waitFor();
    const quadro1 = await palco.locator('canvas').screenshot();
    await page.waitForTimeout(700);
    const quadro2 = await palco.locator('canvas').screenshot({ path: join(SAIDA, '3-apresentacao.png') });
    assert.ok(!quadro1.equals(quadro2), 'a simulação está parada na apresentação');
    await page.keyboard.press('Escape');
    await palco.waitFor({ state: 'hidden' });

    // Desfazer do site volta à cena pronta.
    await page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.desfazer());
    await esperar(async () => !(await bloco()).d.montagem, 'desfazer não voltou à cena pronta');
    assert.equal((await bloco()).d.cena, CENA);

    // O que o motor não desenha vai inteiro no bloco, e o slide o mostra com o próprio mockup.
    await abrir();
    await quadro().evaluate(() => {
      const { activeLayer, renderEditor } = Formas3D;
      const [peca] = activeLayer().objects;
      activeLayer().objects.push({ ...peca, id: crypto.randomUUID(), fixture: undefined, params: undefined, kind: 0 });
      renderEditor();
    });
    await concluir.click();
    await page.locator('.formas3d-janela').waitFor({ state: 'detached' });
    await esperar(async () => !!(await bloco()).d.estudio, 'a cena completa não foi gravada');
    assert.ok((await nuwell('conferir')).ok, 'nuwell.py recusou o bloco com estudio');
    await page.frameLocator('#main-preview .cena3d iframe').locator('#viewport').waitFor();
    await page.screenshot({ path: join(SAIDA, '4-palco.png') });
    await abrir();
    await opcoes.click();
    const estudio = page.locator('dialog.generic-studio');
    await estudio.getByLabel('Título').fill('Meu circuito');
    await estudio.getByLabel('Título').dispatchEvent('change');
    await page.screenshot({ path: join(SAIDA, '5-opcoes.png') });
    await estudio.getByRole('button', { name: 'Aplicar e fechar' }).click();
    await estudio.waitFor({ state: 'detached' });
    await esperar(async () => (await bloco()).d.titulo === 'Meu circuito', 'a opção de slide não foi gravada');
    assert.deepEqual(erros, []);

    // O mockup continua funcionando sozinho por file://, com o próprio armazenamento.
    const solto = await browser.newPage();
    const errosSolto = [];
    solto.on('pageerror', (e) => errosSolto.push(e.message));
    await solto.goto(pathToFileURL(raizDoRepo('mockups/formas-3d/index.html').pathname).href);
    // Sozinho, o estúdio já abre pronto e não há "Concluir".
    await solto.locator('#studio[open]').waitFor();
    assert.equal(await solto.locator('#doneStudio').count(), 0);
    await solto.locator('#save', { hasText: 'Salvo neste navegador' }).waitFor();
    assert.deepEqual(errosSolto, []);
  } finally {
    await browser?.close();
    await vite?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(raiz, { recursive: true, force: true });
  }
});

async function esperar(condicao, mensagem) {
  for (let i = 0; i < 60; i++) {
    if (await condicao()) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.fail(mensagem);
}
