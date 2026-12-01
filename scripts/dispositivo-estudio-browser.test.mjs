// MEMÓRIA: não remover. npm test -- scripts/dispositivo-estudio-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome a 4 GiB totais; docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarAssentar, aguardarCondicao } from './aguardar.mjs';

test(
  'dispositivo: estúdio, upload, Apply/poster, Cancelar, desfazer/refazer e reabrir',
  { timeout: 120000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-device-studio-'));
    const previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
      const deck =
        [
          { f: 'nuwell/deck/1', v: 3, t: 'Dispositivo' },
          {
            i: 's0000001',
            T: 'slide',
            d: { categoria: 'TESTE', rodape: '' },
            g: { base: 'grid-four', colunas: [1], linhas: [1], areas: [['device']] },
          },
          { i: 'device', T: 'dispositivo', d: {} },
        ]
          .map((v) => JSON.stringify(v))
          .join('\n') + '\n';
      await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), deck);
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
      const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const base = `http://127.0.0.1:${server.httpServer.address().port}`;
      await page.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
      await page.locator('#main-preview [data-block="device"]').waitFor();
      const abrir = async () => {
        await page.evaluate(async () => {
          const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
          estadoEstudio.abrir(1, 'device');
        });
        await page.locator('dialog[open]').waitFor();
        await page.waitForFunction(() => document.querySelector('dialog[open] .dispositivo[data-pronto="true"]'));
      };
      const ferramenta = async (id) => {
        const back = page.locator('dialog[open] [data-options-back]');
        if (await back.count()) await back.click();
        const quick = page.locator(`dialog[open] [data-module-tool="${id}"]`);
        if (await quick.count()) await quick.click();
        else await page.locator(`dialog[open] [data-options-open="${id}"]`).click();
      };
      const atual = () =>
        page.evaluate(async () => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return JSON.parse(JSON.stringify(editor.slides[0].blocks.find((b) => b.id === 'device').data));
        });
      await abrir();
      await ferramenta('deviceType');
      await page.locator('#device-type').selectOption('conjunto');
      await page.waitForFunction(() => document.querySelector('dialog[open] .dispositivo[data-live="true"]'));
      await ferramenta('deviceScreens');
      const svg = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="500" fill="#1676c8"/><text x="80" y="260" fill="white" font-size="70">Tela de aula</text></svg>',
      );
      const [seletor] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.getByRole('button', { name: 'Escolher imagem', exact: true }).first().click(),
      ]);
      await seletor.setFiles({ name: 'tela.svg', mimeType: 'image/svg+xml', buffer: svg });
      await aguardarCondicao(page, async () => {
        const { uiDispositivo } = await import('/src/lib/block-studio/dispositivo/ui.svelte.ts');
        return !uiDispositivo.ocupado;
      });
      await aguardarCondicao(page, async () =>
        Boolean(
          (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.telas.principal.imagem,
        ),
      );
      const antesFalha = await page
        .locator('dialog[open] .device-controls p')
        .filter({ hasText: /^dispositivo-tela-/ })
        .first()
        .innerText();
      await page.route('**/api/projetos/demo/imagens/*', (route) =>
        route.request().method() === 'PUT'
          ? route.fulfill({
              status: 500,
              contentType: 'application/json',
              body: JSON.stringify({ erro: 'Falha simulada de upload' }),
            })
          : route.continue(),
      );
      await page
        .locator('#device-file-principal')
        .setInputFiles({ name: 'troca.svg', mimeType: 'image/svg+xml', buffer: svg });
      await page.getByRole('alert').filter({ hasText: 'Falha simulada' }).waitFor();
      assert.ok(
        (
          await page.evaluate(
            async () =>
              (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.telas.principal
                .imagem,
          )
        ).endsWith(antesFalha),
        'upload falho preserva imagem anterior',
      );
      await page.unroute('**/api/projetos/demo/imagens/*');
      await page.locator('#device-alt-principal').fill('Captura da aula');
      await page
        .locator('#device-file-secundaria')
        .setInputFiles({ name: 'celular.svg', mimeType: 'image/svg+xml', buffer: svg });
      await aguardarCondicao(page, async () => {
        const { uiDispositivo } = await import('/src/lib/block-studio/dispositivo/ui.svelte.ts');
        return !uiDispositivo.ocupado;
      });
      await aguardarCondicao(page, async () =>
        Boolean(
          (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.telas.secundaria.imagem,
        ),
      );
      await ferramenta('deviceAngle');
      const aberturaTeste = await page.evaluate(async () => {
        const host = document.querySelector('dialog[open] .dispositivo'),
          canvas = host.querySelector('canvas');
        const antes = canvas.toDataURL();
        let interrupcoes = 0;
        const observer = new MutationObserver(() => {
          if (host.dataset.live !== 'true' || getComputedStyle(canvas).visibility !== 'visible') interrupcoes++;
        });
        observer.observe(host, { attributes: true, subtree: true });
        for (const valor of [60, 90, 130]) {
          const input = document.querySelector('#device-abertura');
          input.value = String(valor);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        }
        observer.disconnect();
        return { interrupcoes, mudou: antes !== canvas.toDataURL() };
      });
      assert.equal(aberturaTeste.interrupcoes, 0, 'abertura não suspende a cena nem revela poster antigo');
      assert.equal(aberturaTeste.mudou, true, 'tampa realmente articula');
      await ferramenta('deviceSize');
      await page.locator('#device-size-number').fill('200');
      await page.locator('#device-size-number').press('Tab');
      await page.locator('#device-offset-x-number').fill('20');
      await page.locator('#device-offset-x-number').press('Tab');
      assert.equal((await atual()).aparelho, 'celular', 'rascunho não altera deck');
      await mkdir('docs/evidencias/dispositivo', { recursive: true });
      await page.locator('dialog[open]').screenshot({ path: 'docs/evidencias/dispositivo/estudio.png' });
      await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
      // Aplicar não fecha mais o estúdio (ajustes em série): fechar por Cancelar, que não desfaz o aplicado.
      await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await page.locator('dialog[open]').waitFor({ state: 'hidden' });
      const salvo = await atual();
      assert.equal(salvo.aparelho, 'conjunto');
      assert.equal(salvo.tamanho, 200);
      assert.equal(salvo.deslocamento.x, 0.2);
      assert.ok(salvo.telas.principal.imagem.startsWith('imagens/'));
      assert.ok(salvo.telas.secundaria.imagem.startsWith('imagens/'));
      assert.ok(salvo.poster.imagem.startsWith('imagens/'));
      assert.ok(salvo.poster.proporcao > 0);
      const png = await readFile(join(root, 'projetos', 'demo', salvo.poster.imagem));
      assert.ok(png.length > 1000);
      await page.waitForFunction(
        () => {
          const host = document.querySelector('#main-preview .dispositivo');
          const canvas = host?.querySelector('canvas'),
            imagem = host?.querySelector('.device-poster');
          const fonte = canvas && getComputedStyle(canvas).visibility === 'visible' ? canvas : imagem;
          if (
            !fonte ||
            getComputedStyle(fonte).visibility !== 'visible' ||
            (fonte instanceof HTMLImageElement && (!fonte.complete || !fonte.naturalWidth))
          )
            return false;
          const cv = document.createElement('canvas');
          cv.width = 160;
          cv.height = 100;
          const ctx = cv.getContext('2d');
          ctx.drawImage(fonte, 0, 0, 160, 100);
          const pixels = ctx.getImageData(0, 0, 160, 100).data;
          let azuis = 0;
          for (let i = 0; i < pixels.length; i += 4)
            if (pixels[i + 2] > 130 && pixels[i + 2] > pixels[i] * 1.5 && pixels[i + 1] > 50) azuis++;
          return azuis > 100;
        },
        undefined,
        { timeout: 10000 },
      ); // O palco deve mostrar a tela azul aplicada, sem precisar abrir tela cheia.

      await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.desfazer();
      });
      assert.equal((await atual()).aparelho, 'celular');
      await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.refazer();
      });
      assert.equal((await atual()).poster.imagem, salvo.poster.imagem);
      await abrir();
      await ferramenta('deviceAppearance');
      await page.locator('#device-color').selectOption('azul');
      await page.getByRole('button', { name: 'Redefinir esta seção', exact: true }).click();
      assert.equal(await page.locator('#device-color').inputValue(), 'titanio');
      await page.locator('#device-color').selectOption('azul');
      await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
      assert.equal((await atual()).cor, 'titanio');
      // Trocar a sessão enquanto a captura aguarda não pode salvar o poster antigo.
      await abrir();
      await page.evaluate(async () => {
        const { uiDispositivo } = await import('/src/lib/block-studio/dispositivo/ui.svelte.ts');
        const original = uiDispositivo.capturar;
        uiDispositivo.capturar = async (...args) => {
          await new Promise((resolve) => (window.liberarCaptura = resolve));
          return original(...args);
        };
      });
      await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
      await page.waitForFunction(() => Boolean(window.liberarCaptura));
      let putsTardios = 0;
      const observar = (req) => {
        if (req.method() === 'PUT' && req.url().includes('/imagens/')) putsTardios++;
      };
      page.on('request', observar);
      await page.evaluate(async () => {
        const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
        estadoEstudio.abrir(1, 'device');
        window.liberarCaptura();
      });
      await aguardarCondicao(
        page,
        async () => !(await import('/src/lib/block-studio/dispositivo/ui.svelte.ts')).uiDispositivo.ocupado,
      );
      assert.equal(putsTardios, 0, 'captura de sessão antiga não faz upload');
      page.off('request', observar);
      assert.equal((await atual()).poster.imagem, salvo.poster.imagem);
      await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
      // O autosave é debounced; esperar o conteúdo real em disco antes de recarregar.
      await aguardarCondicao(page, async () => {
        const r = await fetch('/api/projetos/demo');
        return (await r.text()).includes('dispositivo-poster');
      });
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('#main-preview .device-poster').waitFor();
      assert.equal((await atual()).poster.imagem, salvo.poster.imagem);
      await page.emulateMedia({ media: 'print' });
      assert.equal(
        await page.locator('#main-preview .device-poster').evaluate((el) => getComputedStyle(el).visibility),
        'visible',
      );
      await page.emulateMedia({ media: 'screen' });
      for (const layout of ['lado-a-lado', 'faixa-fina', 'celula-estreita', 'tela-cheia']) {
        await page.evaluate(async (layout) => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          const slide = JSON.parse(JSON.stringify(editor.slides[0]));
          slide.blocks = slide.blocks.filter((b) => b.id === 'device');
          slide.contentScale = 1.3;
          if (layout === 'tela-cheia') {
            slide.blocks[0].data.sangria = true;
            slide.grid = { base: 'grid-four', colunas: [1], linhas: [1], areas: [['device']] };
          } else {
            slide.blocks[0].data.sangria = false;
            slide.blocks.push({ id: 'vizinho', type: 'texto', data: { texto: 'Aula e dispositivo' } });
            slide.grid =
              layout === 'faixa-fina'
                ? { base: 'grid-four', colunas: [1], linhas: [0.2, 0.8], areas: [['device'], ['vizinho']] }
                : {
                    base: 'grid-four',
                    colunas: layout === 'celula-estreita' ? [0.25, 0.75] : [1, 1],
                    linhas: [1],
                    areas: [['device', 'vizinho']],
                  };
          }
          editor.replaceSlides([slide]);
          const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
          contentScale.value = 1.2;
        }, layout);
        await aguardarAssentar(page, { alvo: '#main-preview .dispositivo' });
        const medidas = await page.locator('#main-preview .dispositivo').evaluate((el) => {
          const r = el.getBoundingClientRect(),
            c = el.querySelector('canvas').getBoundingClientRect();
          return { w: r.width, h: r.height, cw: c.width, ch: c.height };
        });
        assert.ok(
          medidas.w > 0 && medidas.h > 0 && medidas.cw <= medidas.w + 1 && medidas.ch <= medidas.h + 1,
          layout + ' respeita limites',
        );
        await page.locator('#main-preview').screenshot({ path: `docs/evidencias/dispositivo/layout-${layout}.png` });
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await aguardarAssentar(page);
      await page.screenshot({ path: 'docs/evidencias/dispositivo/editor-movel.png' });
      await page.setViewportSize({ width: 1440, height: 960 });
      await page.locator('#present-trigger').click();
      await page.waitForFunction(() => document.querySelector('dialog[open] .dispositivo[data-live="true"]'));
      assert.equal(
        await page.evaluate(async () => {
          const { prepararPostersClonados } = await import('/src/lib/blocos/dispositivo/poster.ts');
          const origem = document.querySelector('dialog[open] .deck-slide');
          const copia = origem.cloneNode(true);
          prepararPostersClonados(origem, copia);
          return (
            copia.querySelectorAll('.dispositivo canvas').length === 0 &&
            copia.querySelector('.device-poster').style.visibility === 'visible'
          );
        }),
        true,
        'transições clonadas usam poster em vez de canvas vazio',
      );
      const device = page.locator('dialog[open] .dispositivo canvas');
      await device.focus();
      await device.press('ArrowRight');
      await device.press('Home');
      await page.locator('dialog[open]').screenshot({ path: 'docs/evidencias/dispositivo/apresentacao.png' });
      assert.equal(await page.locator('dialog[open] .dispositivo').count(), 1, 'setas mantêm slide de dispositivo');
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
