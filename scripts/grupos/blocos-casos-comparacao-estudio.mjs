// Caso do grupo blocos (veio de scripts/comparacao-estudio-browser.test.mjs).
// MEMÓRIA: não remover este import. Use npm test -- scripts/comparacao-estudio-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { criarDadosComparacao } from '../../src/lib/blocos/comparacao/modelo.ts';
import { paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

const espera = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function launchBrowser() {
  try {
    return await abrirNavegador({ channel: 'chrome', headless: true });
  } catch {
    for (const executablePath of ['/usr/bin/chromium-browser', '/usr/bin/chromium', '/usr/bin/google-chrome']) {
      try {
        return await abrirNavegador({ executablePath, headless: true, args: ['--no-sandbox'] });
      } catch {
        /* tenta o próximo */
      }
    }
    throw new Error('Chrome/Chromium não encontrado para o teste do estúdio de comparação.');
  }
}

function deckInicial() {
  const data = criarDadosComparacao();
  return paraNDJSON({
    titulo: 'Comparação temporária',
    slides: [
      {
        id: 1,
        layout: 'coluna',
        category: 'BIOLOGIA',
        number: '01',
        footer: '',
        square: false,
        blocks: [{ id: 'comparacao', type: 'comparacao', data }],
        grid: { colunas: [1], linhas: [1], areas: [['comparacao']] },
      },
    ],
  });
}

async function aguardarDeck(caminho, predicate, timeout = 12000) {
  const inicio = Date.now();
  let ultimo = '';
  while (Date.now() - inicio < timeout) {
    try {
      ultimo = await readFile(caminho, 'utf8');
      if (predicate(ultimo)) return ultimo;
    } catch {
      /* o autosave ainda pode estar gravando */
    }
    await espera(150);
  }
  throw new Error(`O deck temporário não chegou ao estado esperado. Último texto: ${ultimo.slice(0, 500)}`);
}

test('estúdio de comparação: cancelar, aplicar, anotar, restaurar e undo/redo', { timeout: 90000 }, async () => {
  const root = await raizDaSessao();
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server;
  let browser;
  try {
    const project = join(root, 'projetos', 'demo');
    await mkdir(project, { recursive: true });
    const arquivoDeck = join(project, 'deck.ndjson');
    const inicial = deckInicial();
    await writeFile(arquivoDeck, inicial);
    server = await subirEditor({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await launchBrowser();
    const page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    page.setDefaultTimeout(7000);
    const errosPagina = [];
    page.on('pageerror', (error) => errosPagina.push(error.message));
    const url = `http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`;
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.locator('#main-preview [data-block="comparacao"] .comparacao').waitFor();

    const abrirEstudio = async () => {
      await page.evaluate(async () => {
        const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
        if (!estadoEstudio.abrir(1, 'comparacao')) throw new Error('Não abriu o bloco de comparação.');
      });
      const dialog = page.locator('dialog.block-studio-reference[open]');
      await dialog.waitFor({ state: 'visible' });
      return dialog;
    };
    const abrirFerramenta = async (dialog, id) => {
      await dialog.locator('.studio-picker-trigger').click();
      await dialog.locator(`[data-options-open="${id}"]`).click();
      await dialog.locator(`[data-tool="${id}"].is-expanded`).waitFor();
    };
    const png = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 360;
      canvas.height = 240;
      const context = canvas.getContext('2d');
      context.fillStyle = '#bf5734';
      context.fillRect(0, 0, 180, 240);
      context.fillStyle = '#287e83';
      context.fillRect(180, 0, 180, 240);
      context.beginPath();
      context.arc(180, 120, 56, 0, Math.PI * 2);
      context.fillStyle = '#f3d48b';
      context.fill();
      return canvas.toDataURL('image/png').split(',')[1];
    });
    const prepararDuasImagens = async (dialog) => {
      await abrirFerramenta(dialog, 'comparisonImages');
      await dialog
        .getByLabel('Imagem inicial', { exact: true })
        .setInputFiles({ name: 'exterior.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
      await dialog
        .getByText(/Nova imagem preparada/)
        .first()
        .waitFor();
      await dialog
        .getByLabel('Imagem revelada', { exact: true })
        .setInputFiles({ name: 'interior.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
      await dialog
        .getByText(/Nova imagem preparada/)
        .nth(1)
        .waitFor();
      await dialog.locator('.comparacao-camada[data-camada="inicial"] img[src^="blob:"]').waitFor();
      await dialog.locator('.comparacao-camada[data-camada="revelada"] img[src^="blob:"]').waitFor();
    };
    const adicionarNota = async (dialog, camada, texto) => {
      await dialog.getByLabel('Camada em edição', { exact: true }).selectOption(camada);
      await abrirFerramenta(dialog, 'comparisonNotes');
      await dialog.getByRole('button', { name: 'Adicionar anotação na imagem', exact: true }).click();
      const alvo = dialog.getByRole('button', { name: 'Clique na imagem para adicionar anotação', exact: true });
      await alvo.waitFor();
      await alvo.click({ position: { x: 220, y: 140 } });
      const campo = dialog.getByLabel('Texto da anotação', { exact: true });
      await campo.waitFor();
      await campo.fill(texto);
    };

    // Primeira tentativa: ambas as imagens e uma anotação existem só no rascunho.
    let dialog = await abrirEstudio();
    await prepararDuasImagens(dialog);
    await dialog.locator('.settings-disclosure > summary').filter({ hasText: 'Descrição e crédito' }).click();
    await dialog.getByLabel('Nome da camada', { exact: true }).fill('Fachada · rascunho');
    await adicionarNota(dialog, 'inicial', 'Nota descartada');
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await readFile(arquivoDeck, 'utf8'), inicial, 'Cancelar não grava alterações no deck');
    await assert.rejects(readdir(join(project, 'imagens')), { code: 'ENOENT' }, 'Cancelar não cria assets');

    // Segunda tentativa: imagens em blob, nomes e anotações nas duas camadas.
    dialog = await abrirEstudio();
    await prepararDuasImagens(dialog);
    await dialog.getByLabel('Camada em edição', { exact: true }).selectOption('inicial');
    await dialog.locator('.settings-disclosure > summary').filter({ hasText: 'Descrição e crédito' }).click();
    await dialog.getByLabel('Nome da camada', { exact: true }).fill('Fachada exterior');
    await dialog.getByLabel('Descrição da imagem', { exact: true }).fill('Vista externa da casa');
    await adicionarNota(dialog, 'inicial', 'Porta principal');
    await adicionarNota(dialog, 'revelada', 'Cômodo interno');
    if (process.env.FOTOS) {
      await mkdir(process.env.FOTOS, { recursive: true });
      await dialog.screenshot({ path: join(process.env.FOTOS, 'estudio-anotacoes.png') });
      await page.setViewportSize({ width: 500, height: 900 });
      await espera(120);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await dialog.screenshot({ path: join(process.env.FOTOS, 'estudio-mobile.png') });
      await page.setViewportSize({ width: 1440, height: 1000 });
    }

    await abrirFerramenta(dialog, 'comparisonImages');
    assert.equal(
      await dialog.getByLabel('Anotações ao trocar Fachada exterior', { exact: true }).count(),
      0,
      'anotações recém-criadas na imagem nova não pedem decisão de troca',
    );
    const previas = await page.evaluate(async () => {
      const { uiComparacao } = await import('/src/lib/block-studio/comparacao/ui.svelte.ts');
      return uiComparacao.previas;
    });
    assert.match(previas.inicial, /^blob:/);
    assert.match(previas.revelada, /^blob:/);
    await assert.rejects(
      readdir(join(project, 'imagens')),
      { code: 'ENOENT' },
      'assets ainda não foram enviados antes de Aplicar',
    );
    if (process.env.FOTOS) {
      const { mkdir: mk } = await import('node:fs/promises');
      await mk(process.env.FOTOS, { recursive: true });
      await dialog.screenshot({ path: join(process.env.FOTOS, 'estudio-comparacao.png'), fullPage: true });
    }
    await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
    try {
      await dialog.waitFor({ state: 'detached', timeout: 12000 });
    } catch {
      throw new Error(
        `Aplicar não fechou o estúdio: ${(await dialog.locator('[role="alert"],.block-studio-state').allTextContents()).join(' | ')}`,
      );
    }

    const depois = await aguardarDeck(
      arquivoDeck,
      (texto) =>
        texto.includes('Fachada exterior') && texto.includes('Porta principal') && texto.includes('Cômodo interno'),
    );
    const lido = JSON.parse(depois.split('\n').find((linha) => JSON.parse(linha).T === 'comparacao'));
    assert.match(lido.d.inicial.imagem, /^imagens\/comparacao-inicial-[a-f0-9-]+\.png$/);
    assert.match(lido.d.revelada.imagem, /^imagens\/comparacao-revelada-[a-f0-9-]+\.png$/);
    assert.deepEqual(
      lido.d.anotacoes.map((nota) => [nota.camada, nota.texto]),
      [
        ['inicial', 'Porta principal'],
        ['revelada', 'Cômodo interno'],
      ],
    );
    const assets = await readdir(join(project, 'imagens'));
    assert.equal(assets.length, 2);

    // As operações do editor permanecem em uma única entrada de histórico.
    const undo = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const ok = editor.desfazer();
      return { ok, dados: editor.slide.blocks.find((block) => block.id === 'comparacao').data };
    });
    assert.equal(undo.ok, true);
    assert.equal(undo.dados.inicial.imagem, '');
    assert.equal(undo.dados.anotacoes.length, 0);
    const redo = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const ok = editor.refazer();
      return { ok, dados: editor.slide.blocks.find((block) => block.id === 'comparacao').data };
    });
    assert.equal(redo.ok, true);
    assert.deepEqual(
      redo.dados.anotacoes.map((nota) => nota.texto),
      ['Porta principal', 'Cômodo interno'],
    );
    await aguardarDeck(arquivoDeck, (texto) => texto.includes('Porta principal') && texto.includes('Cômodo interno'));

    // Reabrir do disco: referências e anotações continuam disponíveis; restaurar e resetar framing não gravam.
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#main-preview .comparacao-camada[data-estado="pronta"]').nth(1).waitFor();
    await page.locator('#main-preview .comparacao').getByText('Fachada exterior', { exact: true }).waitFor();
    // As anotações pertencem a camadas opostas: a de "Porta principal" só é montada quando a revelação
    // expõe a sua metade. Provamos a restauração do disco no modelo do deck, sem mexer na posição nem gravar.
    const anotacoesRestauradas = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.slide.blocks.find((block) => block.id === 'comparacao').data.anotacoes.map((nota) => nota.texto);
    });
    assert.deepEqual(anotacoesRestauradas, ['Porta principal', 'Cômodo interno']);
    dialog = await abrirEstudio();
    const dadosAntes = await page.evaluate(async () => {
      const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
      return JSON.parse(JSON.stringify(sessaoEstudio.rascunho.data));
    });
    await abrirFerramenta(dialog, 'comparisonImages');
    await dialog
      .getByLabel('Imagem inicial', { exact: true })
      .setInputFiles({ name: 'exterior-novo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await dialog.getByText(/Nova imagem preparada/).waitFor();
    await dialog.getByLabel('Anotações ao trocar Fachada exterior', { exact: true }).selectOption('preservar');
    await dialog.locator('.settings-disclosure > summary').filter({ hasText: 'Descrição e crédito' }).click();
    await dialog.getByLabel('Descrição da imagem', { exact: true }).fill('Edição temporária');
    await dialog.getByRole('button', { name: 'Restaurar', exact: true }).click();
    const dadosRestaurados = await page.evaluate(async () => {
      const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
      return JSON.parse(JSON.stringify(sessaoEstudio.rascunho.data));
    });
    assert.deepEqual(dadosRestaurados, dadosAntes);
    await abrirFerramenta(dialog, 'comparisonAlign');
    const toolState = await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      return { ativo: estadoEstudio.ferramentaAtiva, modo: estadoEstudio.modo };
    });
    const painel = dialog.locator('.studio-options-detail section.tool.is-expanded');
    const painelState = await painel.getAttribute('data-tool');
    const controlesTexto = await dialog.locator('.comparison-controls').innerText();
    assert.equal(painelState, 'comparisonAlign', `painel inesperado (${JSON.stringify(toolState)}): ${controlesTexto}`);
    assert.match(
      controlesTexto,
      /Encaixe/,
      `tool Align selecionada, mas controles não são de enquadramento: ${controlesTexto}`,
    );
    const encaixe = dialog.locator('[data-tool="comparisonAlign"] select').nth(1);
    assert.ok(
      (await dialog.locator('[data-tool="comparisonAlign"] select').count()) >= 2,
      `controle de enquadramento ausente (${JSON.stringify(toolState)}): ${(await dialog.locator('.studio-options-detail').innerText()).slice(0, 300)}`,
    );
    await encaixe.selectOption('cobrir');
    await dialog.getByRole('button', { name: 'Redefinir enquadramento desta camada', exact: true }).click();
    const transformacao = await page.evaluate(async () => {
      const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
      return JSON.parse(JSON.stringify(sessaoEstudio.rascunho.data.inicial.transformacao));
    });
    assert.deepEqual(transformacao, { encaixe: 'conter', ampliacao: 1, deslocamento: { x: 0, y: 0 } });
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    // Entrada real pelo botão Inserir: catálogo → Comparação → clique no slide.
    await page.locator('#slide-inserir-trigger').click();
    await page
      .locator('.block-catalog-palette .palette-card')
      .filter({ has: page.locator('.palette-card-name', { hasText: /^Comparação$/ }) })
      .first()
      .click();
    await page.locator('.block-catalog-palette').waitFor({ state: 'detached' });
    // Clica à direita do meio: a janela Estrutura, aberta por padrão, cobre a borda esquerda do slide.
    const alvo = await page.locator('#main-preview .deck-slide').boundingBox();
    await page.locator('#main-preview .deck-slide').click({ position: { x: alvo.width * 0.6, y: 200 } });
    await page.locator('#main-preview [data-block-type="comparacao"]').nth(1).waitFor();
    const inserted = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.slide.blocks
        .filter((b) => b.type === 'comparacao')
        .map((b) => ({ id: b.id, imagem: b.data.inicial.imagem }));
    });
    assert.equal(inserted.length, 2);
    assert.equal(inserted[1].imagem, '');
    assert.deepEqual(errosPagina, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
    await rm(root, { recursive: true, force: true });
  }
});
