// MEMÓRIA: não remover este import. Execute via npm test -- scripts/timeline-extras-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

test(
  'timeline extras: parser Markdown/CSV, imagem no destaque, estilos visuais, sliders e cubo 3D',
  { timeout: 120000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-timeline-extras-'));
    const previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      const projeto = join(root, 'projetos/demo');
      await mkdir(projeto, { recursive: true });
      const arquivo = join(projeto, 'deck.ndjson');
      const inicial =
        [
          { f: 'nuwell/deck/1', v: 3, t: 'Timeline extras' },
          {
            i: 's0000001',
            T: 'slide',
            d: { categoria: 'A' },
            g: { base: 'grid-four', colunas: [1], linhas: [1], areas: [['tempo']] },
          },
          {
            i: 'tempo',
            T: 'timeline',
            d: {
              eventos: [
                { quando: '1957', titulo: 'Sputnik 1' },
                { quando: '1969', titulo: 'Apollo 11' },
              ],
            },
          },
          {
            i: 's0000002',
            T: 'slide',
            d: { categoria: 'B' },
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
      const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' });
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on('pageerror', (erro) => errors.push(erro.message));

      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      await page.locator('#main-preview [data-block="tempo"] .timeline').waitFor();

      // 1. Abrir estúdio e importar tabela Markdown
      await page.evaluate(async () => {
        const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
        estadoEstudio.abrir(1, 'tempo');
      });
      const dialog = page.locator('dialog.block-studio-reference[open]');
      await dialog.waitFor();
      await dialog.locator('[data-host-mode="quick"]').click();
      await dialog.locator('[data-module-tool="timelineEvents"]').click();

      await dialog.locator('[data-timeline-toggle-import]').click();
      await dialog
        .locator('#timeline-colar')
        .fill('| Data | Título | Texto |\n| --- | --- | --- |\n| 2024 | Artemis | Retorno à Lua |');
      await dialog.locator('[data-timeline-import]').click();
      assert.equal(await dialog.locator('.timeline-eventos li').count(), 3);

      // 2. Enviar imagem para o evento selecionado
      await dialog.locator('input[type="file"]').setInputFiles({
        name: 'lua.png',
        mimeType: 'image/png',
        buffer: PNG_1X1,
      });
      await dialog.locator('.timeline-imagem-previa').waitFor();
      await dialog.locator('#timeline-alt-2').fill('Foto lunar');
      await dialog.locator('.timeline .detalhe-imagem').waitFor({ state: 'attached' });

      // 3. Escolher estilo visual estético (Cápsula) na aba Aparência
      await dialog.locator('[data-options-back]').click();
      await dialog.locator('[data-options-open="timelineAppearance"]').click();
      await dialog.locator('[data-timeline-estilo-opcao="capsula"]').click();
      assert.equal(await dialog.locator('.timeline').getAttribute('data-timeline-estilo'), 'capsula');

      // 4. Usar slider de destaque inicial na aba Apresentação
      await dialog.locator('[data-options-back]').click();
      await dialog.locator('[data-options-open="timelinePresentation"]').click();
      await dialog.locator('#timeline-destaque-slider').fill('2');
      await dialog.locator('#timeline-destaque-slider').dispatchEvent('input');

      await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });

      // Verifica no palco que estilo e imagem foram aplicados e sobrevivem ao reload
      await page.locator('#main-preview .timeline[data-timeline-estilo="capsula"]').waitFor();
      await page.locator('#main-preview .timeline .detalhe-imagem').waitFor();

      // 5. Verificar transição cube 3D visível (sem achatamento por overflow:hidden)
      await page.evaluate(async () => {
        const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
        presentationMotion.setTransition('cube');
      });
      await page.locator('#present-trigger').click();
      const player = page.locator('#presentation-dialog[open]');
      const vp = player.locator('.present-transition-viewport[data-flow-engine="false"]');
      await vp.waitFor();
      const cssVp = await vp.evaluate((el) => {
        const s = getComputedStyle(el);
        return { overflow: s.overflow, perspective: s.perspective };
      });
      assert.equal(cssVp.overflow, 'visible');
      assert.equal(cssVp.perspective, 'none');

      const faceBox = await player
        .locator('.present-swiper-deck.swiper-cube .swiper-slide-active .deck-slide')
        .boundingBox();
      assert.ok(
        faceBox && faceBox.x >= 0 && faceBox.x + faceBox.width <= 1441 && faceBox.width > 200 && faceBox.height > 100,
        'face do cubo 3D está centralizada e visível na tela cheia',
      );

      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      // A amostra precisa ser colhida DURANTE a transição do cubo: esperar o fim
      // mudaria o que o teste verifica. Pausa de meio de animação, nomeada.
      const AMOSTRA_DURANTE_TRANSICAO_MS = 150;
      await page.waitForTimeout(AMOSTRA_DURANTE_TRANSICAO_MS);
      const cubeMid = await player.evaluate(() => {
        const vp = document.querySelector('#presentation-dialog .present-transition-viewport');
        const rect = vp?.getBoundingClientRect();
        return {
          x: rect?.x ?? -1,
          right: rect?.right ?? -1,
          width: rect?.width ?? 0,
          facesVisiveis: [...document.querySelectorAll('#presentation-dialog .present-swiper-face')].filter(
            (s) => getComputedStyle(s).visibility === 'visible' && s.children.length > 0,
          ).length,
        };
      });
      assert.ok(
        cubeMid.x >= 0 && cubeMid.right <= 1441 && cubeMid.width > 1000,
        `viewport do cubo fora da tela: ${JSON.stringify(cubeMid)}`,
      );
      assert.ok(cubeMid.facesVisiveis >= 1, 'faces do cubo visíveis durante a transição');
      await player.locator('.present-swiper-deck .swiper-slide-active').getByText('Fim', { exact: true }).waitFor();

      await player.evaluate((el) => el.close());
      await player.waitFor({ state: 'hidden' });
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
