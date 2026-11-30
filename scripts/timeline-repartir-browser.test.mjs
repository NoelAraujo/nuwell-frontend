// MEMÓRIA: não remover este import. Execute via npm test -- scripts/timeline-repartir-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const eventosIniciais = [
  { quando: '1957', titulo: 'Sputnik 1', texto: 'Primeiro satélite.' },
  { quando: '1961', titulo: 'Vostok 1', texto: 'Primeiro voo humano.' },
  { quando: '1969', titulo: 'Apollo 11', texto: 'Pouso na Lua.' },
  { quando: '1971', titulo: 'Salyut 1', texto: 'Primeira estação.' },
  { quando: '2001', titulo: 'ISS', texto: 'Estação internacional.' },
];

test(
  'timeline: repartir em slides, quebras manuais, redistribuir, reunir de volta e undo/redo',
  { timeout: 120000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-timeline-repartir-'));
    const previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      const projeto = join(root, 'projetos/demo');
      await mkdir(projeto, { recursive: true });
      const arquivo = join(projeto, 'deck.ndjson');
      const inicial =
        [
          { f: 'nuwell/deck/1', v: 3, t: 'Timeline repartir temporário' },
          {
            i: 's0000001',
            T: 'slide',
            d: { categoria: 'HISTÓRIA', rodape: 'Rodapé teste' },
            g: { base: 'grid-four', colunas: [1], linhas: [1], areas: [['linha']] },
          },
          { i: 'linha', T: 'timeline', d: { eventos: eventosIniciais } },
        ]
          .map((x) => JSON.stringify(x))
          .join('\n') + '\n';
      await writeFile(arquivo, inicial);

      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on('pageerror', (erro) => errors.push(erro.message));

      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      await page.locator('#main-preview [data-block="linha"] .timeline').waitFor();

      const abrir = async (slideId = 1, id = 'linha') => {
        await page.evaluate(
          async ([sid, bid]) => {
            const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
            if (!estadoEstudio.abrir(sid, bid)) throw Error('Não abriu o estúdio da linha do tempo.');
          },
          [slideId, id],
        );
        const dialog = page.locator('dialog.block-studio-reference[open]');
        await dialog.waitFor();
        if (!(await dialog.locator('[data-timeline-estudio]').count())) {
          await dialog.locator('[data-host-mode="quick"]').click();
          await dialog.locator('[data-module-tool="timelineEvents"]').click();
        }
        await dialog.locator('.timeline').waitFor();
        return dialog;
      };

      const tab = async (dialog, ferramenta) => {
        const atual = dialog.locator('.studio-options-detail > .tool');
        if ((await atual.getAttribute('data-tool')) !== ferramenta) {
          await dialog.locator('[data-options-back]').click();
          await dialog.locator(`[data-options-open="${ferramenta}"]`).click();
        }
      };

      const lerSlides = () =>
        page.evaluate(async () => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return JSON.parse(JSON.stringify(editor.slides));
        });

      // 1. Repartir em 3 slides com quebra manual antes do índice 2 (1969)
      let dialog = await abrir(1, 'linha');
      await tab(dialog, 'timelineLayout');
      await dialog.locator('[data-timeline-repartir-abrir]').click();
      await dialog.locator('[data-timeline-qtd-slides]').fill('3');
      await dialog.locator('.timeline-quebras-detalhes summary').click();
      await dialog.locator('[data-timeline-quebra="2"]').check();

      const itensPrevia = dialog.locator('[data-timeline-previa-slides] li');
      assert.equal(await itensPrevia.count(), 3);
      await dialog.locator('[data-timeline-aplicar-repartir]').click();
      await dialog.waitFor({ state: 'hidden' });

      let slides = await lerSlides();
      assert.equal(slides.length, 3);
      const linhaId = slides[0].blocks[0].data.linha;
      assert.ok(linhaId);
      assert.equal(slides[1].blocks[0].data.linha, linhaId);
      assert.equal(slides[2].blocks[0].data.linha, linhaId);
      assert.equal(slides[1].category, 'HISTÓRIA');
      assert.equal(slides[1].footer, 'Rodapé teste');
      assert.equal('quebras' in slides[0].blocks[0].data, false);
      assert.deepEqual(
        slides.flatMap((s) => s.blocks[0].data.eventos),
        eventosIniciais,
      );

      // 2. Desfazer/refazer em um único passo
      assert.equal(
        await page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.desfazer()),
        true,
      );
      slides = await lerSlides();
      assert.equal(slides.length, 1);
      assert.equal(slides[0].blocks[0].data.linha, undefined);

      assert.equal(
        await page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.refazer()),
        true,
      );
      slides = await lerSlides();
      assert.equal(slides.length, 3);

      // 3. Adicionar evento em uma linha já repartida -> aviso de redistribuição e "Repartir de novo"
      dialog = await abrir(slides[0].id, 'linha');
      await tab(dialog, 'timelineEvents');
      await dialog.locator('[data-timeline-add]').click();
      const novoIndice = slides[0].blocks[0].data.eventos.length;
      await dialog.locator(`#timeline-quando-${novoIndice}`).fill('2024');
      await dialog.locator(`#timeline-titulo-${novoIndice}`).fill('Artemis');
      await dialog.locator('[data-timeline-redistribuir-aviso]').waitFor();
      await dialog.locator('[data-timeline-abrir-repartir]').click();
      await dialog.locator('[data-timeline-planejador]').waitFor();
      assert.equal(await dialog.locator('[data-timeline-previa-slides] li').count(), 3);
      await dialog.locator('[data-timeline-aplicar-repartir]').click();
      await dialog.waitFor({ state: 'hidden' });

      slides = await lerSlides();
      assert.equal(slides.length, 3);
      assert.equal(slides.flatMap((s) => s.blocks[0].data.eventos).length, 6);
      assert.ok(
        slides.flatMap((s) => s.blocks[0].data.eventos).some((ev) => ev.quando === '2024' && ev.titulo === 'Artemis'),
      );

      // 4. Reunir de volta a partir do 2º slide em uma transação única
      dialog = await abrir(slides[1].id, 'linha');
      await tab(dialog, 'timelineLayout');
      await dialog.locator('[data-timeline-reunir-abrir]').click();
      await dialog.locator('[data-timeline-previa-reunir]').waitFor();
      await dialog.locator('[data-timeline-aplicar-reunir]').click();
      await dialog.waitFor({ state: 'hidden' });

      slides = await lerSlides();
      assert.equal(slides.length, 1);
      assert.equal(slides[0].blocks[0].data.linha, undefined);
      assert.equal(slides[0].blocks[0].data.eventos.length, 6);

      assert.equal(
        await page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.desfazer()),
        true,
      );
      assert.equal((await lerSlides()).length, 3);

      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      await server?.close();
      if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = previous;
      await rm(root, { recursive: true, force: true });
    }
  },
);
