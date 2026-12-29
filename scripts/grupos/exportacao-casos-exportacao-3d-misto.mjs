// Caso do grupo exportacao (veio de scripts/exportacao-3d-misto-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/exportacao-3d-misto-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

/** Trecho que existe uma vez em cada cópia do Three.js. */
const MARCA_DO_THREE = 'WebGLRenderer: Context Lost.';
const MARCA_DO_COMPILADOR_TIKZ = 'unsupported-path-operator';

/** Objeto 3D; cena pronta com uma peça alterada; a mesma cena sem alteração; cena com desenho em TikZ. */
function montarDeck(page) {
  return page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const { autossave } = await import('/src/lib/projetos/autossave.svelte.ts');
    const { criarDadosObjeto3d } = await import('/src/lib/blocos/objeto3d/modelo.ts');
    const { criarDadosCena3d } = await import('/src/lib/blocos/cena3d/modelo.ts');
    const { carregarDisciplinas } = await import('/src/lib/cenas3d/carregar.js');
    const { montagemDeCena } = await import('/src/lib/cenas3d/montagem.ts');
    const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
    presentationMotion.setTransition('none');
    presentationMotion.updateAnimation('mode', 'static');
    autossave.nome = 'demo';
    const objeto = criarDadosObjeto3d();
    objeto.modelo.arquivo = 'modelos/draco.glb';
    const [fisica] = await carregarDisciplinas(['fisica']);
    const montagem = montagemDeCena(fisica.scenes.find((c) => c.id === 'fis-cena-pendulo'));
    montagem.pecas = montagem.pecas.slice(0, 1).map((p) => ({ ...p, x: 90 }));
    const ids = new Set(montagem.pecas.map((p) => p.id));
    montagem.marcas = montagem.marcas.filter((m) => m.ancoras.every((a) => ids.has(a.peca)));
    for (const etapa of montagem.etapas) {
      etapa.params = Object.fromEntries(Object.entries(etapa.params ?? {}).filter(([id]) => ids.has(id)));
      delete etapa.foco;
    }
    const cena = criarDadosCena3d('fis-cena-pendulo');
    editor.slides = [
      { type: 'objeto3d', data: objeto },
      { type: 'cena3d', data: { ...cena, montagem } },
      { type: 'cena3d', data: cena },
      { type: 'cena3d', data: criarDadosCena3d('mat-cena-curva-tikz') },
    ].map((bloco, i) => ({
      id: i + 1,
      layout: 'columns',
      number: '',
      category: '',
      footer: '',
      square: false,
      blocks: [{ id: 'bloco', ...bloco }],
      grid: { base: 'columns', colunas: [1], linhas: [1], areas: [['bloco']] },
    }));
    editor.selectSlide(0);
  });
}

test('HTML com Objeto 3D e Cena 3D: um só Three.js, imagem da cena alterada e câmera pelo teclado', async () => {
  const raiz = await raizDaSessao();
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = raiz;
  let vite, browser;
  try {
    await mkdir(join(raiz, 'projetos/demo/modelos'), { recursive: true });
    await writeFile(
      join(raiz, 'projetos/demo/modelos/draco.glb'),
      await readFile('scripts/fixtures/objeto3d/draco.glb'),
    );
    vite = await subirEditor({ logLevel: 'error', cacheDir: join(raiz, '.vite'), server: { port: 0, hmr: false } });
    await vite.listen();
    browser = await abrirNavegador({
      channel: 'chrome',
      args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl'],
    });
    const contexto = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 720 } });
    const editor = await contexto.newPage();
    editor.setDefaultTimeout(30_000);
    await editor.goto(`http://127.0.0.1:${vite.httpServer.address().port}/?tela=editor`);
    await editor.locator('#main-preview').waitFor();
    await montarDeck(editor);
    await editor.locator('#file-menu-trigger').click();
    await editor.getByRole('menuitem', { name: /Gerar HTML/ }).click();
    const download = editor.waitForEvent('download', { timeout: 60_000 });
    await editor.locator('.html-export-dialog button[type=submit]').click();
    const destino = join(raiz, 'misto.html');
    await (await download).saveAs(destino);
    const html = await readFile(destino, 'utf8');
    assert.equal(html.split(MARCA_DO_THREE).length - 1, 1, 'o Three.js entra uma vez no arquivo');
    assert.ok(!html.includes(MARCA_DO_COMPILADOR_TIKZ), 'o TikZ vai lido, sem o compilador');

    const abrir = async (preparar) => {
      const pagina = await contexto.newPage();
      const avisos = [];
      pagina.setDefaultTimeout(20_000);
      pagina.on('pageerror', (e) => avisos.push(e.message));
      pagina.on('console', (m) => ['error', 'warning'].includes(m.type()) && avisos.push(m.text()));
      await pagina.route(/^https?:/, (rota) => rota.abort());
      await preparar?.(pagina);
      await pagina.goto(pathToFileURL(destino).href);
      return { pagina, avisos };
    };

    const { pagina, avisos } = await abrir();
    await pagina.locator('.is-active [data-nw-modelo][data-pronto=true]').waitFor();
    await pagina.locator('#nw-next-btn').click();
    const cena = pagina.locator('.is-active [data-nw-cena3d][data-pronto=true]');
    await cena.waitFor();

    // Teclado: quem chega pelo Tab gira a cena; quem só clicou nela continua trocando de slide com as setas.
    const canvas = cena.locator('canvas');
    const slideAtual = () => pagina.locator('.nw-slide-wrap.is-active').getAttribute('data-nw-slide');
    for (let i = 0; i < 30 && !(await canvas.evaluate((el) => el === document.activeElement)); i++)
      await pagina.keyboard.press('Tab');
    assert.ok(await canvas.evaluate((el) => el === document.activeElement), 'Tab chega à cena');
    assert.match(await canvas.getAttribute('aria-label'), /setas giram/);
    const parada = await canvas.screenshot();
    for (let i = 0; i < 6; i++) await pagina.keyboard.press('ArrowRight');
    await pagina.waitForTimeout(200);
    assert.equal(await slideAtual(), '1', 'com o foco na cena, a seta não troca de slide');
    assert.ok(!parada.equals(await canvas.screenshot()), 'a seta girou a cena');
    await canvas.click();
    await pagina.keyboard.press('ArrowRight');
    await pagina.waitForFunction(() => document.querySelector('.is-active')?.dataset.nwSlide === '2');
    await cena.waitFor();

    await canvas.evaluate((el) => el.blur());
    for (let i = 0; i < 6 && (await slideAtual()) !== '3'; i++) await pagina.locator('#nw-next-btn').click();
    await cena.waitFor();
    const [[, leitura], ...outras] = JSON.parse(await cena.getAttribute('data-nw-tikz'));
    assert.equal(outras.length, 0);
    assert.equal(leitura.desenho.curvas.length, 1);
    const pista = await canvas.screenshot();
    const azuis = await pagina.evaluate(async (png) => {
      const imagem = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      const ctx = new OffscreenCanvas(imagem.width, imagem.height).getContext('2d');
      ctx.drawImage(imagem, 0, 0);
      const { data } = ctx.getImageData(0, 0, imagem.width, imagem.height);
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i + 2] > 190 && data[i] < 120) n++;
      return n;
    }, pista.toString('base64'));
    assert.ok(azuis > 500, `a curva do TikZ aparece no HTML (${azuis} pixels azuis)`);
    assert.deepEqual(avisos, []);
    await pagina.close();

    // Sem WebGL: cada cena mostra a própria imagem, e a alterada não usa a da cena original.
    const { pagina: semWebgl } = await abrir((p) =>
      p.addInitScript(() => {
        HTMLCanvasElement.prototype.getContext = () => null;
      }),
    );
    const imagens = await semWebgl.evaluate(async () => {
      const lidas = [];
      for (const img of document.querySelectorAll('[data-nw-cena3d] [data-nw-poster]')) {
        await img.decode();
        lidas.push({ src: img.src, largura: img.naturalWidth });
      }
      return lidas;
    });
    assert.equal(imagens.length, 3, 'as três cenas têm imagem');
    for (const { src, largura } of imagens) {
      assert.match(src, /^data:image\//);
      assert.ok(largura >= 400, `imagem com ${largura} px`);
    }
    assert.ok(imagens[0].src !== imagens[1].src, 'a cena alterada tem imagem própria');
    await semWebgl.locator('#nw-next-btn').click();
    await semWebgl.locator('.is-active [data-nw-cena3d] [data-nw-falha]').waitFor();
    assert.ok(await semWebgl.locator('.is-active [data-nw-poster]').isVisible(), 'a imagem fica no lugar do 3D');
  } finally {
    await browser?.close();
    await vite?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(raiz, { recursive: true, force: true });
  }
});
