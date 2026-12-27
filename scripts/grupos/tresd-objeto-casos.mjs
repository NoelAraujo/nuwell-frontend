// Caso de objeto3d-estudio-browser (sem as capturas e o registro de GPU em docs/).
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { glbFixture } from '../fixtures/objeto3d.mjs';
import { assert } from './grupo.mjs';
import { aguardarCondicao, esvaziarSlide, fresco, guardarPreferencias, projetoDe } from './tresd-comum.mjs';

export function casosObjeto3d(grupo) {
  test(
    'objeto3d completo: criar, upload, rótulo, poster, histórico, reabrir e apresentar',
    { timeout: 180_000 },
    async () => {
      const page = await grupo.abrir('objeto');
      page.setDefaultTimeout(30_000);
      const erros = grupo.erros;
      const restaurar = await guardarPreferencias(page);
      try {
        const modeloCatalogo = {
          id: 'human-heart',
          nome: 'Coração de teste',
          categoria: 'anatomy',
          categoriaNome: 'Anatomia',
          resumo: 'Fixture de catálogo',
          miniatura: '',
          fonte: 'https://grab3d.com/models/human-heart/',
          autor: 'Grab3D',
          licenca: 'CC0-1.0',
          geradoComIA: false,
          termos: 'Human Heart',
          arquivos: [
            { variante: 'light', bytes: glbFixture().length, url: 'https://grab3d.com/dl/human-heart/heart.glb' },
          ],
        };
        await page.route('**/api/modelos3d/catalogo', (route) =>
          route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ modelos: [modeloCatalogo] }),
          }),
        );
        await page.route('**/api/modelos3d/arquivo**', (route) =>
          route.fulfill({ status: 200, contentType: 'model/gltf-binary', body: glbFixture() }),
        );
        await fresco(page);
        await esvaziarSlide(page, 'vazio3');
        assert.equal(
          await page.evaluate(() =>
            performance
              .getEntriesByType('resource')
              .some((r) => /\/deps\/three[._]|\/node_modules\/three\/|GLTFLoader|decoders\//.test(r.name)),
          ),
          false,
        );
        const id = await page.evaluate(async () => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return editor.addBlock('objeto3d');
        });
        const abrir = async () => {
          await page.evaluate(async (id) => {
            const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
            estadoEstudio.abrir((await import('/src/lib/state/editor.svelte.ts')).editor.slide.id, id);
          }, id);
          await page.locator('dialog[open]').waitFor();
        };
        const ferramenta = async (id) => {
          await page.locator('dialog[open] .studio-picker-trigger').click();
          await page.locator(`dialog[open] [data-options-open="${id}"]`).click();
        };
        const atual = () =>
          page.evaluate(async (id) => {
            const { editor } = await import('/src/lib/state/editor.svelte.ts');
            return JSON.parse(JSON.stringify(editor.slides.flatMap((s) => s.blocks).find((b) => b.id === id).data));
          }, id);
        await page.locator('#main-preview').getByRole('button', { name: 'Escolher modelo', exact: true }).click();
        await page.locator('dialog[open] [data-tool="object3dModel"]').waitFor();
        // Sem modelo, a galeria do catálogo ocupa a área principal (à esquerda) e o painel de controles fica ao lado.
        const galeria = await page.locator('dialog[open] .galeria3d').boundingBox(),
          painel = await page.locator('dialog[open] .settings-panel').boundingBox();
        assert.ok(
          galeria && galeria.x < painel.x && galeria.width > painel.width,
          'a galeria é a área principal, à esquerda do painel',
        );
        await page.getByLabel('Buscar modelos', { exact: true }).fill('coração');
        const usar = page.getByRole('button', { name: 'Usar modelo Coração de teste', exact: true });
        await usar.waitFor();
        await usar.scrollIntoViewIfNeeded();
        await page.setViewportSize({ width: 390, height: 844 });
        await usar.scrollIntoViewIfNeeded();
        assert.equal(await page.locator('.galeria3d').evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true);
        await page.setViewportSize({ width: 1440, height: 960 });
        await usar.click();
        await page.locator('dialog[open]').getByRole('button', { name: 'Escolher no catálogo', exact: true }).waitFor();
        assert.equal(
          await page.evaluate(
            async () =>
              (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.credito.fonte,
          ),
          modeloCatalogo.fonte,
        );

        await page.waitForFunction(() => document.querySelector('dialog[open] .objeto3d[data-pronto="true"]'));
        assert.equal((await atual()).modelo.arquivo, '', 'upload altera somente o rascunho');
        assert.equal(
          await page.evaluate(
            async () => (await import('/src/lib/blocos/objeto3d/cena.ts')).estadoObjeto3d().cenasAtivas,
          ),
          1,
          'uma cena viva no estúdio',
        );
        await ferramenta('object3dLight');
        await page
          .locator('dialog[open]')
          .locator('.settings-disclosure > summary')
          .filter({ hasText: 'Fundo' })
          .click();
        assert.equal(
          await page
            .getByRole('switch', { name: 'Sombra de contato', exact: true })
            .evaluate((el) => getComputedStyle(el).width),
          '32px',
        );
        assert.equal(await page.locator('dialog[open] .object3d-controls input[type=checkbox]').count(), 0);
        await page.getByLabel('Fundo do objeto', { exact: true }).selectOption('tema');
        await page.getByLabel('Fundo do objeto', { exact: true }).selectOption('transparente');
        await ferramenta('object3dAnimation');
        await ferramenta('object3dModel');
        // Substituição falha não apaga o arquivo anterior.
        const arquivo = await page.evaluate(
          async () =>
            (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.modelo.arquivo,
        );
        await page
          .getByLabel('Arquivo 3D', { exact: true })
          .setInputFiles({ name: 'ruim.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from('corrompido') });
        await page.getByRole('alert').filter({ hasText: 'GLB inválido' }).waitFor();
        assert.equal(
          await page.evaluate(
            async () =>
              (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.modelo.arquivo,
          ),
          arquivo,
        );
        await ferramenta('object3dCamera');
        await page.getByRole('button', { name: 'No slide', exact: true }).click();
        await page.waitForFunction(() =>
          document.querySelector('dialog[open] .objeto3d[data-live="true"][data-pronto="true"]'),
        );
        const canvas = page.locator('dialog[open] .objeto3d canvas'),
          quadroCamera = await canvas.boundingBox();
        await page.mouse.move(quadroCamera.x + quadroCamera.width / 2, quadroCamera.y + quadroCamera.height / 2);
        await page.mouse.wheel(0, -240);
        await page.waitForFunction(
          () =>
            Number(
              document
                .querySelector('dialog[open] input[role="spinbutton"][aria-label="Distância"]')
                ?.getAttribute('aria-valuenow'),
            ) < 1.99,
        );
        await canvas.focus();
        const quadroArrasto = await canvas.boundingBox();
        await page.mouse.move(
          quadroArrasto.x + quadroArrasto.width * 0.4,
          quadroArrasto.y + quadroArrasto.height * 0.4,
        );
        await page.mouse.down();
        await page.mouse.move(
          quadroArrasto.x + quadroArrasto.width * 0.6,
          quadroArrasto.y + quadroArrasto.height * 0.55,
          { steps: 8 },
        );
        await page.mouse.up();
        await page.waitForFunction(
          () =>
            Math.abs(
              Number(
                document
                  .querySelector('dialog[open] input[role="spinbutton"][aria-label="Azimute"]')
                  ?.getAttribute('aria-valuenow'),
              ) - 30,
            ) > 0.1,
          undefined,
          { timeout: 5000 },
        );
        const cameraDoGesto = await page.evaluate(
          async () => (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.camera,
        );
        assert.equal((await atual()).camera.distancia, 2, 'gestos só atualizam o rascunho até Aplicar');

        assert.equal(
          await page.locator('dialog[open] .object3d-controls .settings-slider-row').count(),
          8,
          'câmera: azimute, elevação, distância, mínima, máxima e alvo x/y/z',
        );
        await page.setViewportSize({ width: 390, height: 844 });
        assert.equal(
          await page.locator('dialog[open] .object3d-controls').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          true,
        );
        await page.setViewportSize({ width: 1440, height: 960 });
        await ferramenta('object3dLabels');
        await page.getByRole('button', { name: 'Adicionar rótulo', exact: true }).click();
        await page.getByLabel('Texto do rótulo', { exact: true }).fill('Superfície');
        await page.getByLabel('Texto do rótulo', { exact: true }).press('Tab');
        await page.getByRole('button', { name: 'Escolher ponto no modelo', exact: true }).click();
        const rect = await canvas.boundingBox();
        await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
        await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
        // Aplicar não fecha mais o estúdio (ajustes em série): fechar por Cancelar, que não desfaz o aplicado.
        await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
        await page.locator('dialog[open]').waitFor({ state: 'hidden' });
        const salvo = await atual();
        assert.deepEqual(
          salvo.camera,
          cameraDoGesto,
          'Aplicar preserva o zoom e giro do mouse em No slide sem Salvar enquadramento',
        );
        assert.match(salvo.modelo.arquivo, /^modelos\/objeto3d-/);
        assert.match(salvo.poster.imagem, /^imagens\/objeto3d-/);
        assert.equal(salvo.rotulos[0].texto, 'Superfície');
        assert.ok((await readFile(join(projetoDe(grupo).pasta, salvo.poster.imagem))).length > 1000);
        await page.evaluate(async () => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          editor.desfazer();
        });
        assert.equal((await atual()).modelo.arquivo, '');
        await page.evaluate(async () => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          editor.refazer();
        });
        assert.equal((await atual()).poster.imagem, salvo.poster.imagem);
        await abrir();
        await ferramenta('object3dModel');
        await page.getByLabel('Nome acessível', { exact: true }).fill('Descartar');
        await page.getByLabel('Nome acessível', { exact: true }).press('Tab');
        await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
        assert.equal((await atual()).modelo.nome, salvo.modelo.nome);
        await aguardarCondicao(
          page,
          async (nome) => (await fetch(`/api/projetos/${nome}`).then((r) => r.text())).includes('objeto3d-'),
          projetoDe(grupo).nome,
        );
        await fresco(page);
        assert.equal((await atual()).rotulos[0].texto, 'Superfície');
        assert.deepEqual((await atual()).camera, cameraDoGesto, 'câmera do gesto persiste após recarregar');
        await page.emulateMedia({ media: 'print' });
        assert.equal(
          await page.locator('#main-preview .object3d-poster').evaluate((el) => getComputedStyle(el).visibility),
          'visible',
        );
        await page.emulateMedia({ media: 'screen' });
        await page.evaluate(async () => {
          const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
          presentationMotion.setTransition('none');
        });
        await page.locator('#present-trigger').click();
        await page.waitForFunction(() => document.querySelector('dialog[open] .objeto3d[data-pronto="true"]'));
        const controle = page.locator('dialog[open] .objeto3d canvas');
        await controle.focus();
        await controle.press('ArrowRight');
        await controle.press('+');
        await controle.press('ArrowLeft');
        await controle.press('ArrowUp');
        await controle.press('-');
        await controle.press('Home');
        assert.equal(await page.locator('dialog[open] .objeto3d').count(), 1, 'setas não avançam slides');
        await page.setViewportSize({ width: 390, height: 844 });
        await page.setViewportSize({ width: 1440, height: 960 });
        await controle.focus();
        await controle.press('PageDown');
        await aguardarCondicao(
          page,
          async () =>
            document.querySelectorAll('dialog[open] .objeto3d[data-live="true"]').length === 0 &&
            (await import('/src/lib/blocos/objeto3d/cena.ts')).estadoObjeto3d().cenasAtivas === 0,
        );
        await page.locator('dialog[open] [data-block="texto"]').waitFor();
        await page.keyboard.press('PageUp');
        await page.waitForFunction(() =>
          document.querySelector('dialog[open] .objeto3d[data-live="true"][data-pronto="true"]'),
        );
        // Dois modelos no mesmo slide, com foco por item: só o atual tem cena,
        // mas o anterior conserva os pixels do último quadro, inclusive sem poster salvo.
        await page.keyboard.press('Escape');
        await page.locator('dialog[open]').waitFor({ state: 'hidden' });
        await page.evaluate(async (id) => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
          const { presentationNavigation } = await import('/src/lib/presentation/presentationNavigation.svelte.ts');
          presentationNavigation.scrollBeforeAdvance = false;
          const slide = JSON.parse(JSON.stringify(editor.slide));
          const primeiro = slide.blocks.find((b) => b.id === id),
            segundo = JSON.parse(JSON.stringify(primeiro));
          segundo.id = 'segundo3d';
          delete primeiro.data.poster;
          slide.blocks = [primeiro, segundo];
          slide.grid = { colunas: [1, 1], linhas: [1], areas: [[id, 'segundo3d']] };
          editor.replaceSlides([slide]);
          presentationMotion.updateAnimation('mode', 'spotlight');
        }, id);
        await page.locator('#present-trigger').click();
        await page.waitForFunction(
          (id) =>
            document.querySelector(`dialog[open] [data-block="${id}"] .objeto3d[data-live="true"][data-pronto="true"]`),
          id,
        );
        await page.locator('dialog[open]').evaluate((el) => el.focus());
        await page.keyboard.press('ArrowRight');
        await page.waitForFunction(() =>
          document.querySelector(
            'dialog[open] [data-block="segundo3d"] .objeto3d[data-live="true"][data-pronto="true"]',
          ),
        );
        const anterior = page.locator(`dialog[open] [data-block="${id}"] .objeto3d`);
        assert.equal(await anterior.getAttribute('data-live'), 'false');
        assert.equal(await anterior.getAttribute('data-pronto'), 'true');
        assert.equal(await anterior.locator('canvas').evaluate((el) => getComputedStyle(el).visibility), 'visible');
        assert.equal(
          await page.locator('dialog[open]').getByRole('button', { name: 'Carregar modelo', exact: true }).count(),
          0,
          'mudança de foco não pede novo carregamento',
        );
        assert.equal(
          await page.evaluate(
            async () => (await import('/src/lib/blocos/objeto3d/cena.ts')).estadoObjeto3d().cenasAtivas,
          ),
          1,
        );
        await page.evaluate(async () => {
          const { obterRenderizadorTikz } = await import('/src/lib/tikz/proprio/renderizador.ts');
          obterRenderizadorTikz().domElement.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
        });
        await page.getByRole('status').filter({ hasText: 'contexto gráfico' }).waitFor({ timeout: 5000 });
        assert.equal(
          await page.locator('dialog[open] .object3d-poster').evaluate((el) => getComputedStyle(el).visibility),
          'visible',
        );
        assert.deepEqual(erros, []);
      } finally {
        await page.unroute('**/api/modelos3d/catalogo');
        await page.unroute('**/api/modelos3d/arquivo**');
        await page.emulateMedia({ media: null });
        await restaurar();
      }
    },
  );
}
