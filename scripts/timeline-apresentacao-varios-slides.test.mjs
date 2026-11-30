// MEMÓRIA: não remover este import. Execute via npm test -- scripts/timeline-apresentacao-varios-slides.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test(
  'timeline: apresentação entre slides ligados, deslizar H/V, corte, reduced-motion, toque e clique em marco',
  { timeout: 120000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-timeline-pres-varios-'));
    const previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      const projeto = join(root, 'projetos/demo');
      await mkdir(projeto, { recursive: true });
      const arquivo = join(projeto, 'deck.ndjson');
      const inicial =
        [
          { f: 'nuwell/deck/1', v: 3, t: 'Timeline vários slides apresentação' },
          {
            i: 's0000001',
            T: 'slide',
            d: { categoria: 'PARTE 1' },
            g: { base: 'grid-four', colunas: [1], linhas: [1], areas: [['t1']] },
          },
          {
            i: 't1',
            T: 'timeline',
            d: {
              linha: 'historia',
              orientacao: 'horizontal',
              destaque: 1,
              eventos: [
                { quando: '1957', titulo: 'E1' },
                { quando: '1961', titulo: 'E2' },
              ],
            },
          },
          {
            i: 's0000002',
            T: 'slide',
            d: { categoria: 'PARTE 2' },
            g: { base: 'grid-four', colunas: [1], linhas: [1], areas: [['t2']] },
          },
          {
            i: 't2',
            T: 'timeline',
            d: {
              linha: 'historia',
              orientacao: 'horizontal',
              destaque: 0,
              eventos: [
                { quando: '1969', titulo: 'E3' },
                { quando: '1971', titulo: 'E4' },
              ],
            },
          },
          {
            i: 's0000003',
            T: 'slide',
            d: { categoria: 'FIM' },
            g: { base: 'grid-four', colunas: [1], linhas: [1], areas: [['fim']] },
          },
          { i: 'fim', T: 'titulo', d: { titulo: 'Fim' } },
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

      // 1. Fluxo normal (sem reduced-motion): Deslizar horizontal + ida/volta contínua + clique em marco + toque
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on('pageerror', (erro) => errors.push(erro.message));

      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      await page.locator('#main-preview .timeline').waitFor();

      // Verifica opção "Deslizar" / "Corte" no estúdio e propagação por toda a linha
      await page.evaluate(async () => {
        const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
        estadoEstudio.abrir(1, 't1');
      });
      const dialog = page.locator('dialog.block-studio-reference[open]');
      await dialog.waitFor();
      await dialog.locator('[data-host-mode="quick"]').click();
      await dialog.locator('[data-module-tool="timelinePresentation"]').click();
      await dialog.locator('#timeline-transicao').selectOption('corte');
      await dialog.locator('#timeline-transicao').selectOption('deslizar');
      await dialog.locator('[data-options-back]').click();
      await dialog.locator('[data-options-open="timelineLayout"]').click();
      await dialog.getByRole('button', { name: 'Vertical', exact: true }).click();
      await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });

      const orientacoes = await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return [editor.slides[0].blocks[0].data.orientacao, editor.slides[1].blocks[0].data.orientacao];
      });
      assert.deepEqual(orientacoes, ['vertical', 'vertical']);
      await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.desfazer();
      });

      // Inicia apresentação no slide 1
      await page.evaluate(async () => {
        const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
        presentationMotion.setTransition('fade');
      });
      await page.locator('#present-trigger').click();
      const player = page.locator('#presentation-dialog[open]');
      const live = player.locator('.present-flow-live');
      const aguardarTransicao = () =>
        page.waitForFunction(
          () => !document.querySelector('#presentation-dialog .present-flow-leaving')?.children.length,
        );
      await live.locator('.timeline .evento.atual[aria-label^="1957"]').waitFor();

      // Avança no slide 1 (1957 -> 1961)
      await page.keyboard.press('ArrowRight');
      await live.locator('.timeline .evento.atual[aria-label^="1961"]').waitFor();

      // Próximo ArrowRight vai para o slide 2 (1969) com transição contínua
      await page.keyboard.press('ArrowRight');
      await live.locator('.timeline .evento.atual[aria-label^="1969"]').waitFor();
      await aguardarTransicao();

      // Clique num marco seleciona apenas o evento sem trocar de slide
      await live.locator('[data-timeline-evento="1"]').click();
      await live.locator('.timeline .evento.atual[aria-label^="1971"]').waitFor();
      assert.equal(await player.locator('.present-slide-counter').textContent(), '2 / 3');

      // Voltar para o slide 1 (foco no player) restaura o último evento do slide 1 (1961), e não o destaque inicial
      await player.focus();
      await page.keyboard.press('ArrowLeft');
      await live.locator('.timeline .evento.atual[aria-label^="1961"]').waitFor();
      await aguardarTransicao();
      await page.keyboard.press('ArrowLeft');
      await live.locator('.timeline .evento.atual[aria-label^="1957"]').waitFor();

      // Voltar a avançar para o slide 2 (já visitado) continua no primeiro evento do slide 2 (1969)
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await live.locator('.timeline .evento.atual[aria-label^="1969"]').waitFor();
      await aguardarTransicao();

      // Avança para o slide 3 (fora da linha)
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await live.getByText('Fim', { exact: true }).waitFor();
      await aguardarTransicao();

      // Gesto de toque (swipe para direita) volta ao slide 2
      await page.evaluate(() => {
        const vp = document.querySelector('#presentation-dialog .present-transition-viewport');
        const touchStart = new Touch({ identifier: 1, target: vp, clientX: 200, clientY: 300 });
        const touchEnd = new Touch({ identifier: 1, target: vp, clientX: 500, clientY: 300 });
        vp.dispatchEvent(
          new TouchEvent('touchstart', { touches: [touchStart], changedTouches: [touchStart], bubbles: true }),
        );
        vp.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [touchEnd], bubbles: true }));
      });
      await live.locator('.timeline .evento.atual[aria-label^="1969"]').waitFor();
      assert.equal(await player.locator('.present-slide-counter').textContent(), '2 / 3');
      await aguardarTransicao();

      // Fecha apresentação e verifica transição pura (vertical + corte + reduced-motion)
      await player.evaluate((el) => el.close());
      await player.waitFor({ state: 'hidden' });

      const modos = await page.evaluate(async () => {
        const { transicaoEntreSlidesTimeline } = await import('/src/lib/blocos/timeline/ligacao.ts');
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const h = transicaoEntreSlidesTimeline(editor.slides, 1, 2);
        const fora = transicaoEntreSlidesTimeline(editor.slides, 2, 3);
        editor.slides[0].blocks[0].data.orientacao = 'vertical';
        const v = transicaoEntreSlidesTimeline(editor.slides, 1, 2);
        editor.slides[0].blocks[0].data.transicao = 'corte';
        const c = transicaoEntreSlidesTimeline(editor.slides, 1, 2);
        return { h, fora, v, c };
      });
      assert.deepEqual(modos.h, { mesmaLinha: true, preset: 'slide-x' });
      assert.equal(modos.fora, null);
      assert.deepEqual(modos.v, { mesmaLinha: true, preset: 'slide-y' });
      assert.deepEqual(modos.c, { mesmaLinha: true, preset: 'none' });
      assert.deepEqual(errors, []);
      await context.close();

      // 2. Com prefers-reduced-motion: reduce, transição da linha vira corte imediato
      const reducedContext = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        reducedMotion: 'reduce',
      });
      const reducedPage = await reducedContext.newPage();
      reducedPage.setDefaultTimeout(8000);
      await reducedPage.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      await reducedPage.locator('#present-trigger').click();
      const rPlayer = reducedPage.locator('#presentation-dialog[open]');
      const rLive = rPlayer.locator('.present-flow-live');
      await rLive.locator('.timeline .evento.atual[aria-label^="1957"]').waitFor();
      await reducedPage.keyboard.press('ArrowRight');
      await reducedPage.keyboard.press('ArrowRight');
      await rLive.locator('.timeline .evento.atual[aria-label^="1969"]').waitFor();
      await reducedContext.close();

      // 3. Transição global cube + slides ligados da linha do tempo (sem tela vazia após deslizar)
      const cubeContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const cubePage = await cubeContext.newPage();
      cubePage.setDefaultTimeout(8000);
      await cubePage.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      await cubePage.evaluate(async () => {
        const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
        presentationMotion.setTransition('cube');
      });
      await cubePage.locator('#present-trigger').click();
      const cPlayer = cubePage.locator('#presentation-dialog[open]');
      const faceAtiva = cPlayer.locator('.present-swiper-deck .swiper-slide-active');
      await faceAtiva.locator('.timeline .evento.atual[aria-label^="1957"]').waitFor();
      await cubePage.keyboard.press('ArrowRight');
      await faceAtiva.locator('.timeline .evento.atual[aria-label^="1961"]').waitFor();
      // Slide 1 -> Slide 2 (deslize contínuo da linha) e religação do Swiper no fim
      await cubePage.keyboard.press('ArrowRight');
      await faceAtiva.locator('.timeline .evento.atual[aria-label^="1969"]').waitFor();
      const box2 = await faceAtiva.locator('.deck-slide').boundingBox();
      assert.ok(
        box2 && box2.x >= 0 && box2.x + box2.width <= 1281 && box2.width > 800,
        `slide 2 fora da tela após deslize com cube: ${JSON.stringify(box2)}`,
      );
      // Slide 2 -> Slide 3 (transição cube 3D)
      await cubePage.keyboard.press('ArrowRight');
      await cubePage.keyboard.press('ArrowRight');
      await faceAtiva.getByText('Fim', { exact: true }).waitFor();
      await cubePage.waitForFunction(
        () =>
          !document.querySelector('#presentation-dialog .present-transition-viewport')?.hasAttribute('data-flow-body'),
      );
      const box3 = await faceAtiva.locator('.deck-slide').boundingBox();
      assert.ok(
        box3 && box3.x >= 0 && box3.x + box3.width <= 1281 && box3.width > 800,
        `slide 3 fora da tela após cube: ${JSON.stringify(box3)}`,
      );
      await cubeContext.close();
    } finally {
      await browser?.close();
      await server?.close();
      if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = previous;
      await rm(root, { recursive: true, force: true });
    }
  },
);
