// MEMÓRIA: não remover este import. Use npm test -- scripts/atividades-preferencias-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

// Duração e máximo de alunos da última atividade ficam no localStorage: a próxima
// atividade já abre com a escolha anterior, sem gravar o campo no deck.
const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Preferências de atividade' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Teste', rodape: '' },
    g: {
      base: 'coluna',
      areas: [['qa'], ['qb'], ['ca'], ['cb']],
      linhas: [1, 1, 1, 1],
      colunas: [1],
      rolagem: true,
    },
  },
  {
    i: 'qa',
    T: 'atividade',
    d: { modalidade: 'quiz', pergunta: 'A?', opcoes: ['Um', 'Dois'], indiceCorreto: 0 },
  },
  {
    i: 'qb',
    T: 'atividade',
    d: { modalidade: 'quiz', pergunta: 'B?', opcoes: ['Um', 'Dois'], indiceCorreto: 1 },
  },
  { i: 'ca', T: 'codigo', d: { codigo: 'console.log(1);', linguagem: 'javascript' } },
  { i: 'cb', T: 'codigo', d: { codigo: 'console.log(2);', linguagem: 'javascript' } },
];

async function abrirFerramenta(page, slideId, blockId, ferramenta) {
  await page.evaluate(
    async ([s, b]) => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(s, b);
    },
    [slideId, blockId],
  );
  const dialog = page.locator('dialog.generic-studio[open]');
  await dialog.waitFor();
  await page.evaluate(async (id) => {
    const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
    estadoEstudio.modo = 'todas';
    estadoEstudio.ferramentaAtiva = id;
  }, ferramenta);
  await dialog.locator(`[data-tool="${ferramenta}"] [data-tool-slot]`).waitFor();
  return dialog;
}

async function fechar(page) {
  await page.evaluate(async () => {
    const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
    estadoEstudio.fechar();
  });
  await page.locator('dialog.generic-studio[open]').waitFor({ state: 'hidden' });
}

async function moverSlider(page, seletor, valor) {
  const slider = page.locator(seletor);
  await slider.evaluate((el, v) => {
    el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, valor);
  await page.waitForFunction(([s, v]) => Number(document.querySelector(s)?.value) === v, [seletor, valor]);
}

async function linhaDoBloco(page, id) {
  return page.evaluate(async (blockId) => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const linha = editor
      .paraNDJSON()
      .split('\n')
      .find((texto) => texto && JSON.parse(texto).i === blockId);
    return linha ? JSON.parse(linha) : null;
  }, id);
}

test(
  'estúdio lembra duração e máximo de alunos da última atividade, sem gravar no deck',
  { timeout: 120000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-atividades-preferencias-'));
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server;
    let browser;
    try {
      await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
      await writeFile(
        join(root, 'projetos', 'demo', 'deck.ndjson'),
        registros.map((r) => JSON.stringify(r)).join('\n') + '\n',
      );
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      const erros = [];
      page.on('pageerror', (erro) => erros.push(erro.stack || erro.message));
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      await page.locator('.filmstrip .deck-slide').first().waitFor();

      // Quiz: muda a duração e o limite; os valores ficam na preferência local.
      await abrirFerramenta(page, 1, 'qa', 'activityLive');
      await moverSlider(page, '#atv-duracao', 180);
      await moverSlider(page, '#atv-alunos', 60);
      await fechar(page);
      const preferencia = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('nuwell:atividade:ultimos-valores') ?? 'null'),
      );
      assert.equal(preferencia?.durationSeconds, 180, 'a duração escolhida fica no localStorage');
      assert.equal(preferencia?.maxStudents, 60, 'o máximo de alunos escolhido fica no localStorage');

      // Outro bloco de quiz abre já com a última escolha e sem gravar nada no deck.
      await abrirFerramenta(page, 1, 'qb', 'activityLive');
      assert.equal(await page.locator('#atv-duracao').inputValue(), '180', 'a próxima atividade lembra 3 min');
      assert.equal(await page.locator('#atv-alunos').inputValue(), '60', 'a próxima atividade lembra 60 alunos');
      assert.match(
        await page.locator('[data-tool="activityLive"] [data-tool-slot]').innerText(),
        /Última escolha/,
        'o estúdio explica que o valor veio da última escolha',
      );
      await fechar(page);
      const linhaB = await linhaDoBloco(page, 'qb');
      assert.equal(linhaB.d.durationSeconds, undefined, 'abrir o estúdio não grava a duração no deck');
      assert.equal(linhaB.d.maxStudents, undefined, 'abrir o estúdio não grava o máximo de alunos no deck');

      // Recarregar o editor mantém a preferência.
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('.filmstrip .deck-slide').first().waitFor();
      await abrirFerramenta(page, 1, 'qb', 'activityLive');
      assert.equal(await page.locator('#atv-duracao').inputValue(), '180', 'a preferência sobrevive à recarga');
      assert.equal(await page.locator('#atv-alunos').inputValue(), '60');
      await fechar(page);

      // Bloco de código segue a mesma regra, no seu próprio estúdio.
      await abrirFerramenta(page, 1, 'ca', 'activities');
      await moverSlider(page, '#codigo-duration-slider', 240);
      await moverSlider(page, '#codigo-max-students-slider', 30);
      await fechar(page);
      await abrirFerramenta(page, 1, 'cb', 'activities');
      assert.equal(
        await page.locator('#codigo-duration-slider').inputValue(),
        '240',
        'a próxima atividade de código lembra 4 min',
      );
      assert.equal(
        await page.locator('#codigo-max-students-slider').inputValue(),
        '30',
        'a próxima atividade de código lembra 30 alunos',
      );
      await fechar(page);
      const linhaD = await linhaDoBloco(page, 'cb');
      assert.equal(linhaD.d.atividades, undefined, 'abrir o estúdio de código não grava a configuração no deck');
      assert.deepEqual(erros, [], `erros de página: ${erros.join('\n')}`);
    } finally {
      await browser?.close();
      await server?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
      await rm(root, { recursive: true, force: true });
    }
  },
);
