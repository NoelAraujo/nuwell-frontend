// MEMÓRIA: não remover este import. Execute via npm test -- scripts/vazado-estudio-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { criarDadosVazado } from '../src/lib/blocos/vazado/modelo.ts';
import { aguardarCondicao } from './aguardar.mjs';

test('texto vazado: ferramentas, contraste, upload, persistência e histórico', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-vazado-estudio-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  const evidence = 'docs/evidencias/vazado';
  let server, browser;
  try {
    await mkdir(evidence, { recursive: true });
    await mkdir(join(root, 'projetos/demo/imagens'), { recursive: true });
    const dados = criarDadosVazado();
    dados.fundo.tipo = 'imagem';
    dados.fundo.imagem = 'imagens/foco.svg';
    dados.fundo.alt = 'Imagem escura para teste de contraste';
    await writeFile(
      join(root, 'projetos/demo/imagens/foco.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#000000"/></svg>',
    );
    const deck =
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Estúdio vazado' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'TESTE', rodape: '' },
          g: { base: 'grid-four', colunas: [1], linhas: [1], areas: [['vazado']] },
        },
        { i: 'vazado', T: 'vazado', d: dados },
      ]
        .map((linha) => JSON.stringify(linha))
        .join('\n') + '\n';
    await writeFile(join(root, 'projetos/demo/deck.ndjson'), deck);

    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const erros = [];
    page.on('pageerror', (erro) => erros.push(erro.message));
    const base = `http://127.0.0.1:${server.httpServer.address().port}`;
    await page.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.locator('#main-preview [data-block="vazado"]').waitFor();
    const abrir = async () => {
      await page.evaluate(async () => {
        const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
        estadoEstudio.abrir(1, 'vazado');
      });
      await page.locator('dialog[open]').waitFor();
    };
    const abrirFerramenta = async (id, teclado = false) => {
      const voltar = page.locator('dialog[open] [data-options-back]');
      if (await voltar.count()) await voltar.click();
      const rapida = page.locator(`dialog[open] [data-module-tool="${id}"]`);
      if (await rapida.count()) {
        if (teclado) {
          await rapida.focus();
          await rapida.press('Enter');
        } else {
          await rapida.click();
        }
      } else {
        await page.locator(`dialog[open] [data-options-open="${id}"]`).click();
      }
      await page.locator(`dialog[open] [data-tool="${id}"].is-expanded`).waitFor();
    };
    const rascunho = () =>
      page.evaluate(async () => {
        const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
        return JSON.parse(JSON.stringify(sessaoEstudio.rascunho.data));
      });
    const salvo = () =>
      page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return JSON.parse(JSON.stringify(editor.slides[0].blocks.find((bloco) => bloco.id === 'vazado').data));
      });

    await abrir();
    assert.equal(
      await page.locator('dialog[open] .vazado-tabs').count(),
      0,
      'Vazado usa a navegação comum por ferramentas',
    );
    await abrirFerramenta('vazadoEffects');
    await page.waitForFunction(() =>
      document.querySelector('dialog[open] .vazado-contraste')?.textContent?.includes(':1'),
    );
    const medidor = page.locator('dialog[open] .vazado-contraste');
    assert.match(await medidor.innerText(), /1\.00:1.*baixo/i);
    assert.equal(await medidor.getAttribute('data-estimativa'), 'false', 'usa a máscara real do texto');
    const geometria = await page.locator('dialog[open] .deck-slide').evaluate((slide) => {
      const s = slide.getBoundingClientRect();
      const b = slide.querySelector('[data-block="vazado"]').getBoundingClientRect();
      return {
        proporcao: s.width / s.height,
        bordas: [
          Math.abs(s.left - b.left),
          Math.abs(s.top - b.top),
          Math.abs(s.right - b.right),
          Math.abs(s.bottom - b.bottom),
        ],
      };
    });
    assert.ok(Math.abs(geometria.proporcao - 16 / 9) < 0.02, 'prévia mantém proporção 16:9');
    assert.ok(
      geometria.bordas.every((borda) => borda < 1),
      'bloco único cobre as quatro bordas da prévia',
    );
    await page.screenshot({ path: join(evidence, 'fase07-estudio.png') });
    await abrirFerramenta('vazadoText');
    await page.setViewportSize({ width: 390, height: 844 });
    const dimensoesEstudio = await page.locator('dialog[open]').evaluate((dialog) => {
      const rect = dialog.getBoundingClientRect();
      return {
        esquerda: rect.left,
        direita: rect.right,
        largura: window.innerWidth,
        conteudo: dialog.scrollWidth,
        caixa: dialog.clientWidth,
      };
    });
    assert.ok(
      dimensoesEstudio.esquerda >= 0 && dimensoesEstudio.direita <= dimensoesEstudio.largura,
      'estúdio cabe na viewport estreita',
    );
    assert.ok(
      dimensoesEstudio.conteudo <= dimensoesEstudio.caixa,
      'estúdio não cria rolagem horizontal na viewport estreita',
    );
    await page.screenshot({ path: join(evidence, 'fase08-estudio-movel.png') });
    await page.setViewportSize({ width: 1440, height: 960 });

    const original = await salvo();
    await abrirFerramenta('vazadoText');
    await page.locator('#vazado-texto').fill('Texto com $x$');
    await page.waitForFunction(() =>
      document.querySelector('dialog[open] .vazado-status')?.textContent?.includes('Texto misturado com fórmula'),
    );
    assert.match(await page.locator('dialog[open] .vazado-status').innerText(), /Texto misturado com fórmula/);
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.locator('dialog[open]').waitFor({ state: 'hidden' });
    assert.deepEqual(await salvo(), original, 'Cancelar descarta o rascunho');

    await abrir();
    await abrirFerramenta('vazadoText', true);
    await page.locator('#vazado-texto').fill('Texto aplicado');
    await abrirFerramenta('vazadoScreen');
    await page.locator('#vazado-screen').selectOption('grade');
    await page.getByRole('button', { name: 'Redefinir esta seção', exact: true }).click();
    assert.equal((await rascunho()).tela.modo, 'automatica');
    assert.equal((await rascunho()).texto, 'Texto aplicado', 'redefinir uma seção preserva as demais');
    await abrirFerramenta('vazadoText');
    await page.locator('#vazado-texto').fill('linha um\nlinha dois\nlinha três\nlinha quatro');
    await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
    assert.equal(await page.locator('dialog[open]').isVisible(), true, 'dados inválidos impedem Aplicar');
    assert.equal((await salvo()).texto, original.texto, 'dados inválidos não alteram o deck');
    await page.locator('#vazado-texto').fill('Texto aplicado');

    await abrirFerramenta('vazadoBackground');
    const numeroFocoX = page.locator('#vazado-focus-x-number');
    await numeroFocoX.fill('0.4');
    await numeroFocoX.press('Tab');
    assert.equal((await rascunho()).fundo.foco.x, 0.4, 'campo numérico atualiza o rascunho');
    const sliderFocoY = page.locator('#vazado-focus-y');
    await sliderFocoY.focus();
    await sliderFocoY.press('ArrowRight');
    assert.ok((await rascunho()).fundo.foco.y > 0.5, 'slider atualiza o rascunho pelo teclado');
    const foco = page.locator('dialog[open] .vazado-foco');
    assert.match(
      await foco.getAttribute('aria-label'),
      /Texto aplicado/,
      'leitor de tela recebe o texto real junto ao controle de foco',
    );
    const caixa = await foco.boundingBox();
    assert.ok(caixa && caixa.width > 0 && caixa.height > 0, 'prévia oferece seleção de foco');
    await foco.click({ position: { x: caixa.width * 0.25, y: caixa.height * 0.75 } });
    let focoRascunho = (await rascunho()).fundo.foco;
    assert.ok(
      Math.abs(focoRascunho.x - 0.25) < 0.03 && Math.abs(focoRascunho.y - 0.75) < 0.03,
      'clique define o foco da imagem',
    );
    await foco.focus();
    await foco.press('ArrowRight');
    assert.ok((await rascunho()).fundo.foco.x > focoRascunho.x, 'seta ajusta o foco por teclado');

    const imagemClara = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 360;
      const contexto = canvas.getContext('2d');
      if (!contexto) throw new Error('Canvas indisponível para gerar a imagem de teste');
      contexto.fillStyle = '#ffffff';
      contexto.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png').slice('data:image/png;base64,'.length);
    });
    await page.locator('dialog[open] input[type="file"]').setInputFiles({
      name: 'imagem-clara.png',
      mimeType: 'image/png',
      buffer: Buffer.from(imagemClara, 'base64'),
    });
    await page.waitForFunction(() => {
      const dialog = document.querySelector('dialog[open]');
      const erro = dialog?.querySelector('[role="alert"]');
      const referencia = [...(dialog?.querySelectorAll('p.studio-control-note') ?? [])].some((nota) =>
        /^vazado-[\da-f-]+\.png$/.test(nota.textContent?.trim() ?? ''),
      );
      return Boolean(erro || referencia);
    });
    assert.equal(
      await page.locator('dialog[open] [role="alert"]').count(),
      0,
      'upload pela interface não apresenta erro',
    );
    await page.waitForFunction(() => {
      const img = document.querySelector('dialog[open] .deck-slide .vazado-imagem');
      return img?.complete && img.naturalWidth === 640;
    });
    const rascunhoComImagem = await rascunho();
    assert.notEqual(rascunhoComImagem.fundo.imagem, original.fundo.imagem, 'upload substitui a imagem do rascunho');
    await page.locator('#vazado-alt').fill('Imagem clara para teste de contraste');
    await abrirFerramenta('vazadoEffects');
    const blur = page.locator('#vazado-blur');
    await blur.focus();
    await blur.press('ArrowRight');
    assert.ok(
      (await rascunho()).efeitos.desfoque > original.efeitos.desfoque,
      'efeito responde ao teclado no controle do estúdio',
    );

    await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await page.locator('dialog[open]').waitFor({ state: 'hidden' });
    await aguardarCondicao(page, async () =>
      (await (await fetch('/api/projetos/demo')).text()).includes('Texto aplicado'),
    );
    const aplicado = await salvo();
    assert.equal(aplicado.texto, 'Texto aplicado');
    assert.ok(aplicado.fundo.foco.x > 0.25);
    assert.ok(aplicado.fundo.foco.y > 0.7);
    await page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.desfazer());
    assert.deepEqual(await salvo(), original, 'desfazer restaura o bloco anterior');
    await page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.refazer());
    assert.deepEqual(await salvo(), aplicado, 'refazer restaura o bloco aplicado');
    assert.equal(
      await page.evaluate(async () => (await import('/src/lib/projetos/autossave.svelte.ts')).autossave.flush()),
      true,
    );
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#main-preview [data-block="vazado"]').waitFor();
    assert.deepEqual(await salvo(), aplicado, 'recarga reabre o texto, imagem e efeitos persistidos');
    await page.waitForFunction(() => {
      const img = document.querySelector('#main-preview [data-block="vazado"] .vazado-imagem');
      return img?.complete && img.naturalWidth === 640;
    });
    assert.equal(
      await page.locator('#main-preview [data-block="vazado"] .vazado-cena').getAttribute('aria-label'),
      'Texto aplicado. Imagem clara para teste de contraste',
    );
    assert.deepEqual(erros, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});

test('texto vazado: inserir do zero, configurar, salvar, reabrir e apresentar', { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-vazado-criacao-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos/demo'), { recursive: true });
    const deck =
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Criado do zero' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'ABERTURA' },
          g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['.']] },
        },
      ]
        .map((linha) => JSON.stringify(linha))
        .join('\n') + '\n';
    await writeFile(join(root, 'projetos/demo/deck.ndjson'), deck);

    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const erros = [];
    page.on('pageerror', (erro) => erros.push(erro.message));
    const base = `http://127.0.0.1:${server.httpServer.address().port}`;
    await page.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
    const abrirFerramenta = async (id) => {
      const voltar = page.locator('dialog[open] [data-options-back]');
      if (await voltar.count()) await voltar.click();
      const rapida = page.locator(`dialog[open] [data-module-tool="${id}"]`);
      if (await rapida.count()) await rapida.click();
      else await page.locator(`dialog[open] [data-options-open="${id}"]`).click();
      await page.locator(`dialog[open] [data-tool="${id}"].is-expanded`).waitFor();
    };

    await page.locator('#slide-inserir-trigger').click();
    const paleta = page.locator('.estrutura-paleta');
    await paleta.getByRole('menuitem', { name: /^Mídia e efeitos/ }).click();
    await paleta.getByRole('menuitem', { name: /^Texto vazado/ }).click();
    await page.locator('#main-preview .vazado').waitFor();
    const id = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const bloco = editor.slide.blocks.find((item) => item.type === 'vazado');
      if (!bloco) throw new Error('A inserção não criou o bloco vazado');
      return bloco.id;
    });
    const bloco = page.locator(`#main-preview [data-block="${id}"]`);
    const salvo = () =>
      page.evaluate(async (blockId) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return JSON.parse(JSON.stringify(editor.slides[0].blocks.find((item) => item.id === blockId)?.data));
      }, id);

    await bloco.dispatchEvent('click');
    await page.locator('.block-tools-toolbar').getByRole('button', { name: 'Configurar bloco', exact: true }).click();
    await page.locator('dialog[open]').waitFor();
    await abrirFerramenta('vazadoText');
    await page.locator('#vazado-texto').fill('Texto criado do zero');

    const imagem = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 180;
      const contexto = canvas.getContext('2d');
      if (!contexto) throw new Error('Canvas indisponível para gerar a imagem de teste');
      contexto.fillStyle = '#43859a';
      contexto.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png').slice('data:image/png;base64,'.length);
    });
    await abrirFerramenta('vazadoBackground');
    await page.locator('#vazado-tipo-fundo').selectOption('imagem');
    await page.locator('dialog[open] input[type="file"]').setInputFiles({
      name: 'imagem-criada.png',
      mimeType: 'image/png',
      buffer: Buffer.from(imagem, 'base64'),
    });
    await page.waitForFunction(() => {
      const img = document.querySelector('dialog[open] .deck-slide .vazado-imagem');
      return img?.complete && img.naturalWidth === 320;
    });
    await page.locator('#vazado-alt').fill('Imagem escolhida no estúdio');
    await abrirFerramenta('vazadoEffects');
    const blur = page.locator('#vazado-blur');
    await blur.focus();
    await blur.press('ArrowRight');

    await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await page.locator('dialog[open]').waitFor({ state: 'hidden' });
    assert.equal(
      await page.evaluate(async () => (await import('/src/lib/projetos/autossave.svelte.ts')).autossave.flush()),
      true,
    );
    const aplicado = await salvo();
    assert.equal(aplicado.texto, 'Texto criado do zero');
    assert.equal(aplicado.fundo.alt, 'Imagem escolhida no estúdio');
    assert.match(aplicado.fundo.imagem, /^imagens\/vazado-.*\.png$/);
    assert.ok(aplicado.efeitos.desfoque > 0);

    const evidence = 'docs/evidencias/vazado';
    await mkdir(evidence, { recursive: true });
    await page.locator('#main-preview .deck-slide').screenshot({ path: join(evidence, 'fase08-criacao-editor.png') });
    await page.reload({ waitUntil: 'networkidle' });
    await bloco.waitFor();
    assert.deepEqual(await salvo(), aplicado, 'o bloco inserido do zero reabre com seus dados persistidos');
    await page.waitForFunction((blockId) => {
      const img = document.querySelector(`#main-preview [data-block="${blockId}"] .vazado-imagem`);
      return img?.complete && img.naturalWidth === 320;
    }, id);

    await page.locator('#present-trigger').click();
    const apresentacao = page.locator('#presentation-dialog .present-flow-live .deck-slide').first();
    await apresentacao.locator(`[data-block="${id}"] .vazado-imagem`).waitFor();
    await page.waitForFunction((blockId) => {
      const img = document.querySelector(
        `#presentation-dialog .present-flow-live [data-block="${blockId}"] .vazado-imagem`,
      );
      return img?.complete && img.naturalWidth === 320;
    }, id);
    await apresentacao.screenshot({ path: join(evidence, 'fase08-criacao-apresentacao.png') });
    assert.equal(
      await apresentacao.locator(`[data-block="${id}"] .vazado-cena`).getAttribute('aria-label'),
      'Texto criado do zero. Imagem escolhida no estúdio',
    );
    assert.deepEqual(erros, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
