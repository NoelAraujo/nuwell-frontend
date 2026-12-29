// Caso do grupo exportacao (veio de scripts/cena3d-exportacao-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-exportacao-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

// O systemd-run não repassa variáveis de ambiente: as capturas ficam sempre nesta pasta, para quem quiser olhá-las.
const SAIDA = join(tmpdir(), 'nuwell-cena3d-capturas');

/** Primeira cena de cada uma de duas disciplinas; a terceira disciplina (óptica) não pode ir no arquivo. */
const CENAS = ['fis-cena-pendulo', 'qui-cena-'];
const NAO_USADA = 'optica';

test('HTML exportado abre as cenas 3D por file://, segue as etapas e só leva as disciplinas usadas', async () => {
  const raiz = await raizDaSessao();
  process.env.NUWELL_PROJECT_ROOT = raiz;
  const vite = await subirEditor({
    logLevel: 'error',
    cacheDir: join(raiz, '.vite'),
    server: { port: 0, hmr: false },
  });
  let browser;
  try {
    await mkdir(SAIDA, { recursive: true });
    await vite.listen();
    browser = await abrirNavegador({
      channel: 'chrome',
      args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl'],
    });
    const contexto = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 720 } });
    const editor = await contexto.newPage();
    await editor.goto(`http://127.0.0.1:${vite.httpServer.address().port}/?tela=editor`);
    editor.setDefaultTimeout(30_000);
    editor.on('console', (m) => {
      if (m.type() === 'error') console.log('[editor]', m.text());
    });
    editor.on('pageerror', (e) => console.log('[editor]', e.message));
    await editor.locator('#main-preview').waitFor();
    const ids = await editor.evaluate(async (prefixos) => {
      const { CENAS } = await import('/src/lib/cenas3d/indice.ts');
      const { criarDadosCena3d } = await import('/src/lib/blocos/cena3d/modelo.ts');
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
      presentationMotion.animation.mode = 'fragments';
      const escolhidas = prefixos.map((p) => CENAS.find((c) => c.id.startsWith(p)).id);
      editor.slides = escolhidas.map((cena, i) => ({
        id: i + 1,
        layout: 'columns',
        number: '',
        category: '',
        footer: '',
        square: false,
        blocks: [{ id: 'cena', type: 'cena3d', data: criarDadosCena3d(cena) }],
        grid: { base: 'columns', colunas: [1], linhas: [1], areas: [['cena']] },
      }));
      editor.selectSlide(0);
      return escolhidas;
    }, CENAS);

    await editor.locator('#file-menu-trigger').click();
    await editor.getByRole('menuitem', { name: /Gerar HTML/ }).click();
    const download = editor.waitForEvent('download', { timeout: 90_000 });
    await editor.locator('.html-export-dialog button[type=submit]').click();
    const destino = join(raiz, 'cenas.html');
    await (await download).saveAs(destino);
    const html = await readFile(destino, 'utf8');
    console.log(`HTML exportado: ${((await stat(destino)).size / 1024).toFixed(0)} KB`);

    const arquivos = [...html.matchAll(/data-nw-esm="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(arquivos.includes('motor.js'));
    for (const d of ['fisica', 'quimica']) assert.ok(arquivos.includes(`${d}.js`), `falta ${d}.js`);
    assert.ok(!arquivos.includes(`${NAO_USADA}.js`), 'disciplina não usada no arquivo');
    assert.ok(!html.includes('opt-cena-'), 'cena de óptica no arquivo');

    const pagina = await contexto.newPage();
    const erros = [];
    const pedidos = [];
    pagina.on('pageerror', (e) => erros.push(e.message));
    pagina.on('console', (m) => {
      if (['error', 'warning'].includes(m.type())) erros.push(m.text());
    });
    await pagina.route(/^https?:/, (rota) => {
      pedidos.push(rota.request().url());
      return rota.abort();
    });
    await pagina.goto(pathToFileURL(destino).href);
    pagina.setDefaultTimeout(30_000);
    const diagnostico = async () => {
      console.log('[pagina]', erros, pedidos);
      await pagina.screenshot({ path: join(SAIDA, 'falha.png') });
    };

    try {
      for (const [i, cena] of ids.entries()) {
        const bloco = pagina.locator('.is-active [data-nw-cena3d]');
        await pagina.locator('.is-active [data-nw-cena3d][data-pronto=true]').waitFor();
        assert.equal(await pagina.locator('[data-nw-cena3d][data-pronto=true]').count(), 1, 'WebGL só no slide ativo');
        const etapas = Number(await bloco.getAttribute('data-nw-etapas'));
        assert.ok(etapas > 1, `${cena} precisa de etapas`);
        const cartao = bloco.locator('[data-nw-cartao]');
        let anterior = '';
        for (let e = 0; e < etapas; e++) {
          // O cartão acompanha a etapa: o texto muda a cada avanço.
          await pagina.waitForFunction(
            ([n, antes]) => {
              const host = document.querySelector('.is-active [data-nw-cena3d]');
              return (
                (n === 0 || host.dataset.nwEtapa === String(n)) &&
                host.querySelector('[data-nw-cartao]').textContent !== antes
              );
            },
            [e, anterior],
          );
          anterior = await cartao.textContent();
          assert.ok(anterior.trim(), 'cartão vazio');
          assert.ok(await cartao.isVisible(), 'cartão escondido');
          await pagina.waitForTimeout(1500);
          await pagina.screenshot({ path: join(SAIDA, `${i}-${cena}-etapa${e}.png`) });
          if (e < etapas - 1) await pagina.keyboard.press('ArrowRight');
        }
        if (i < ids.length - 1) {
          await pagina.keyboard.press('ArrowRight');
          await pagina.locator('.is-active [data-nw-cena3d][data-pronto=true]').waitFor();
          await pagina.waitForFunction(
            () => document.querySelectorAll('[data-nw-cena3d][data-pronto=true]').length === 1,
          );
        }
      }
    } catch (erro) {
      await diagnostico();
      throw erro;
    }
    assert.deepEqual(pedidos, []);
    assert.deepEqual(erros, []);
  } finally {
    await browser?.close();
    await vite.close();
    await rm(raiz, { recursive: true, force: true });
  }
});
