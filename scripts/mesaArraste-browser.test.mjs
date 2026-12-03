// MEMÓRIA: não remover este import. Use npm test -- scripts/mesaArraste-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

// Arrastar slides na mesa: depois de CADA arraste, a ordem que a mesa mostra é a
// do deck e é a que o usuário pediu. O caso que quebrava: mover o último slide
// tirava o nó da lista do {#each} e, dali em diante, a mesa mostrava outra ordem.
test('mesa de slides: arrastar reordena o deck e a mesa mostra a mesma ordem', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-mesa-arraste-'));
  const previous = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    const N = 5;
    const linhas = [{ f: 'nuwell/deck/1', v: 3, t: 'Arraste' }];
    for (let i = 1; i <= N; i++) {
      linhas.push({
        i: `s000000${i}`,
        T: 'slide',
        d: { categoria: `S${i}`, rodape: '', cantosRetos: false },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [[`t${i}`]], rolagem: true },
      });
      linhas.push({ i: `t${i}`, T: 'titulo', d: { titulo: `Slide ${i}`, subtitulo: '' } });
    }
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(root, 'projetos', 'demo', 'deck.ndjson'),
      linhas.map((l) => JSON.stringify(l)).join('\n') + '\n',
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
    await page
      .locator('#filmstrip-items .mesa-item-wrap')
      .nth(N - 1)
      .waitFor();

    const naMesa = () =>
      page.$$eval('#filmstrip-items .mesa-item-wrap', (els) => els.map((e) => Number(e.dataset.slideId)));
    const noDeck = () =>
      page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.slides.map((s) => s.id));
    // Avança dois quadros entre os movimentos do gesto para o Sortable processar cada um sem tempo fixo.
    const avancarQuadros = () =>
      page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    // A mesa só está pronta quando mostra a mesma ordem do deck e não há arraste em curso.
    const mesaAcompanhaDeck = async () => {
      await aguardarCondicao(
        page,
        async () => {
          const ids = [...document.querySelectorAll('#filmstrip-items .mesa-item-wrap')].map((el) =>
            Number(el.dataset.slideId),
          );
          const deck = (await import('/src/lib/state/editor.svelte.ts')).editor.slides.map((s) => s.id);
          return (
            !document.querySelector('.filmstrip-dragging') &&
            ids.length === deck.length &&
            ids.every((id, index) => id === deck[index])
          );
        },
        undefined,
        { mensagem: 'a mesa não acompanhou a ordem do deck' },
      );
      // Espera as transições finitas da mesa (o Sortable anima a reordenação) sem
      // depender de um tempo fixo; animações infinitas de skeleton são ignoradas.
      await avancarQuadros();
      await page.evaluate(async () => {
        const lista = document.querySelector('#filmstrip-items');
        const animacoes = lista.getAnimations({ subtree: true }).filter((animacao) => {
          const timing = animacao.effect?.getComputedTiming?.();
          return timing && Number.isFinite(timing.endTime);
        });
        await Promise.all(animacoes.map((animacao) => animacao.finished.catch(() => {})));
      });
    };
    await mesaAcompanhaDeck();
    async function arrastar(de, para) {
      const itens = page.locator('#filmstrip-items .mesa-item-wrap .mesa-thumb-button');
      const origemId = Number(await itens.nth(de).getAttribute('data-slide-id'));
      const a = await itens.nth(de).boundingBox(),
        b = await itens.nth(para).boundingBox();
      const ax = a.x + a.width / 2,
        ay = a.y + a.height / 2,
        bx = b.x + b.width * (para > de ? 0.75 : 0.25),
        by = b.y + b.height / 2;
      await page.mouse.move(ax, ay);
      await page.mouse.down();
      await page.mouse.move(bx, by, { steps: 10 });
      // O efeito do gesto é o Sortable colocar o item arrastado no índice alvo; só então solta.
      const indiceArrastado = () =>
        page.evaluate((id) => {
          const itensNaMesa = [...document.querySelectorAll('#filmstrip-items .mesa-item-wrap')];
          return itensNaMesa.findIndex((item) => Number(item.dataset.slideId) === id);
        }, origemId);
      for (let k = 0; k < 12 && (await indiceArrastado()) !== para; k++) {
        await page.mouse.move(bx + (k % 2 ? 1 : -1), by);
        await avancarQuadros();
      }
      await page.mouse.up();
      await mesaAcompanhaDeck();
    }

    let esperado = await noDeck();
    // último → penúltimo (o caso que quebrava), depois movimentos que dependem da mesa certa
    for (const [de, para] of [
      [4, 3],
      [0, 4],
      [4, 0],
      [1, 3],
      [3, 1],
      [2, 4],
      [4, 2],
    ]) {
      const [m] = esperado.splice(de, 1);
      esperado.splice(para, 0, m);
      await arrastar(de, para);
      assert.deepEqual(await noDeck(), esperado, `deck depois de arrastar ${de}→${para}`);
      assert.deepEqual(await naMesa(), esperado, `mesa depois de arrastar ${de}→${para}`);
    }
    const dadosSoltos = await page.evaluateHandle(() => {
      const dados = new DataTransfer();
      dados.items.add(
        new File(
          [
            `<div class="reveal"><div class="slides"><section>
        <section><h2>Gráfico Reveal</h2><svg viewBox="0 0 100 50"><rect width="100" height="50"/></svg></section>
        <section><h2>Discussão Reveal</h2><div>Texto do subslide.</div></section>
      </section></div></div>`,
          ],
          'aula.html',
          { type: 'text/html' },
        ),
      );
      return dados;
    });
    await page.locator('#filmstrip-items .filmstrip-slide').first().dispatchEvent('drop', {
      dataTransfer: dadosSoltos,
    });
    await aguardarCondicao(page, async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.slides.length === 7;
    });
    const importados = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return JSON.parse(JSON.stringify(editor.slides.slice(1, 3)));
    });
    assert.equal(importados[0].blocks[0].data.titulo, 'Gráfico Reveal');
    assert.match(importados[0].blocks[1].data.imagem, /\.svg$|^data:image\/svg\+xml/);
    assert.equal(importados[1].subslide, true);
    assert.equal(importados[1].blocks[1].data.texto, 'Texto do subslide.');
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    await rm(root, { recursive: true, force: true });
    if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = previous;
  }
});
