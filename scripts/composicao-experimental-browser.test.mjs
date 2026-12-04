// MEMÓRIA: não remover este import. Execute via npm test -- scripts/composicao-experimental-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';

test(
  'a grade experimental é aplicada no palco e conserva os conteúdos unificados ao salvar',
  { timeout: 90_000 },
  async () => {
    const raiz = await mkdtemp(join(tmpdir(), 'nuwell-composicao-'));
    const raizAnterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = raiz;
    let servidor;
    let navegador;
    try {
      const projeto = join(raiz, 'projetos', 'demo');
      await mkdir(projeto, { recursive: true });
      await copyFile('examples/tour-nuwell/deck.ndjson', join(projeto, 'deck.ndjson'));
      servidor = await createServer({
        logLevel: 'error',
        cacheDir: join(raiz, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await servidor.listen();
      navegador = await chromium.launch({ channel: 'chrome', headless: true });
      const pagina = await navegador.newPage({ viewport: { width: 1440, height: 960 } });
      const erros = [];
      pagina.on('pageerror', (erro) => erros.push(erro.message));
      await pagina.goto(`http://127.0.0.1:${servidor.httpServer.address().port}/?projeto=demo`);
      await pagina.locator('.main-preview .deck-slide').waitFor();
      await pagina
        .locator('button[title*="Shift: em branco"]')
        .last()
        .click({ modifiers: ['Shift'] });
      const palco = pagina.locator('.main-preview .deck-content');
      await pagina.waitForFunction(() => !document.querySelector('.main-preview [data-block]'));
      await pagina.locator('#slide-settings-trigger').click();
      const painel = pagina.locator('dialog[data-janela="slide-settings"]');
      const geometria = (raiz) =>
        raiz.evaluate(async (elemento) => {
          await Promise.all(elemento.getAnimations().map((animacao) => animacao.finished));
          return elemento.getBoundingClientRect().toJSON();
        });
      const janelaAntes = await geometria(painel);
      const palcoAntes = await geometria(palco);
      await painel.getByRole('button', { name: 'Experimental', exact: true }).click();
      assert.deepEqual(await geometria(painel), janelaAntes);
      assert.deepEqual(await geometria(palco), palcoAntes);
      const grade = painel.getByRole('button', { name: '2 linhas por 2 colunas', exact: true });
      const editarGrade = painel.getByRole('button', { name: 'Editar', exact: true });
      const salvarGrade = painel.getByRole('button', { name: 'Salvar', exact: true });
      const cancelarGrade = painel.getByRole('button', { name: 'Cancelar', exact: true });
      const previaGrade = painel.getByRole('img', { name: 'Prévia da grade' });
      assert.equal(await grade.count(), 0);
      await previaGrade.waitFor();
      await editarGrade.click();
      assert.equal(await painel.locator('[data-celula]').count(), 25);
      assert.equal(await salvarGrade.isEnabled(), false);
      await grade.hover();
      await painel.getByRole('img', { name: 'Prévia da grade' }).waitFor();
      await palco.locator('.deck-vaga-previa').last().waitFor();
      assert.equal(await palco.locator('.deck-vaga-previa').count(), 4);
      const antesDeAplicar = await pagina.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slide.grid.colunas.length;
      });
      assert.equal(antesDeAplicar, 1);
      await grade.click();
      await painel.getByRole('button', { name: '3 linhas por 3 colunas', exact: true }).hover();
      assert.equal(await palco.locator('.deck-vaga-previa').count(), 4);
      assert.equal(await palco.locator('button[data-vaga]').count(), 0);
      await cancelarGrade.click();
      assert.equal(await grade.count(), 0);
      assert.equal(await palco.locator('.deck-vaga-previa').count(), 0);
      assert.equal(await palco.locator('button[data-vaga]').count(), 0);
      await editarGrade.click();
      await grade.click();
      await salvarGrade.click();
      await palco.locator('button[data-vaga]').last().waitFor();
      assert.equal(await grade.count(), 0);
      assert.equal(await palco.locator('button[data-vaga]').count(), 4);

      await pagina.keyboard.press('Escape');
      await painel.waitFor({ state: 'hidden' });
      await palco.locator('button[data-vaga="0"]').click();
      await pagina.locator('.estrutura-paleta').locator('[data-atalho="texto"]').click();
      await palco.locator('[data-block-type="texto"]').waitFor();
      const ids = await pagina.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return [editor.slide.blocks[0].id, editor.addBlock('lista'), editor.addBlock('citacao')];
      });
      await pagina.locator('#slide-settings-trigger').click();
      await painel.getByRole('button', { name: 'Unificar e separar' }).click();
      const selecao = painel.locator('.mapa').getByRole('button');
      await selecao.nth(1).click();
      await selecao.nth(2).click();
      assert.equal(await painel.getByRole('button', { name: 'Unificar blocos' }).isEnabled(), false);
      await selecao.nth(1).click();
      await selecao.nth(0).click();
      assert.equal(await painel.getByRole('button', { name: 'Unificar blocos' }).isEnabled(), true);
      await painel.getByRole('button', { name: 'Unificar blocos' }).click();
      await palco.locator('.deck-area-unificada').waitFor();
      assert.equal(await palco.locator('.deck-area-unificada [data-block]').count(), 2);

      const salvo = await pagina.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const { abrir } = await import('/src/lib/deck/ndjson.ts');
        const resultado = abrir(editor.paraNDJSON());
        if (!resultado.ok) throw Error(resultado.erro);
        return resultado.deck.slides.find((item) => item.id === editor.slide.id).grid;
      });
      assert.deepEqual(salvo.unificacoes, [[ids[0], ids[2]]]);
      await painel.getByRole('button', { name: 'Desfazer', exact: true }).click();
      await palco.locator('.deck-area-unificada').waitFor({ state: 'detached' });
      await selecao.nth(0).click();
      await selecao.nth(2).click();
      await painel.getByRole('button', { name: 'Unificar blocos' }).click();
      await palco.locator('.deck-area-unificada').waitFor();
      await painel.getByRole('button', { name: 'Passe e clique' }).click();
      await editarGrade.click();
      await painel.getByRole('button', { name: '1 linha por 2 colunas', exact: true }).click();
      await salvarGrade.click();
      await palco.locator('.deck-area-unificada').waitFor();
      assert.equal(await palco.locator('.deck-area-unificada [data-block]').count(), 2);
      await painel.getByRole('button', { name: 'Unificar e separar' }).click();
      await selecao.first().click();
      await painel.getByRole('button', { name: 'Separar blocos' }).click();
      await palco.locator('.deck-area-unificada').waitFor({ state: 'detached' });
      assert.equal(await palco.locator('[data-block]').count(), 3);

      await painel.getByRole('button', { name: 'Desenhar áreas' }).click();
      const celula = (l, c) => painel.getByRole('button', { name: `Linha ${l}, coluna ${c}`, exact: true });
      await celula(1, 1).focus();
      await pagina.keyboard.press('Enter');
      await celula(1, 2).focus();
      await pagina.keyboard.press('Enter');
      await celula(2, 1).focus();
      await pagina.keyboard.press('Enter');
      await pagina.keyboard.press('Enter');
      const de = await celula(3, 1).boundingBox();
      const ate = await celula(3, 2).boundingBox();
      await pagina.mouse.move(de.x + de.width / 2, de.y + de.height / 2);
      await pagina.mouse.down();
      await pagina.mouse.move(ate.x + ate.width / 2, ate.y + ate.height / 2, { steps: 5 });
      await pagina.mouse.up();
      await painel.getByRole('button', { name: 'Aplicar áreas' }).click();
      await painel.getByText('Áreas aplicadas.', { exact: true }).waitFor();
      await painel.getByRole('button', { name: 'Passe e clique' }).click();
      const colunasAntes = await palco.evaluate((elemento) => elemento.style.gridTemplateColumns);
      await editarGrade.click();
      await painel.getByRole('button', { name: 'Alargar à esquerda' }).hover();
      await pagina.waitForFunction(
        (anterior) => document.querySelector('.main-preview .deck-content').style.gridTemplateColumns !== anterior,
        colunasAntes,
      );
      await painel.getByRole('button', { name: 'Alargar à esquerda' }).click();
      await salvarGrade.click();
      await pagina.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const { idDeSlide } = await import('/src/lib/deck/ndjson.ts');
        const titulo = editor.addBlock('titulo');
        const resultado = editor.aplicarOperacoes([
          {
            op: 'grid',
            s: idDeSlide(editor.slide.id),
            g: {
              colunas: [1, 1],
              vagas: [],
              linhas: [1, 1, 1],
              areas: [
                [titulo, titulo],
                [editor.slide.blocks[0].id, editor.slide.blocks[1].id],
                [editor.slide.blocks[2].id, '.'],
              ],
            },
          },
        ]);
        if (!resultado.ok) throw Error(resultado.erro);
      });
      await painel.getByRole('button', { name: 'Restaurar altura do título' }).click();
      assert.equal(await palco.evaluate((elemento) => elemento.style.gridTemplateRows.includes('0.25fr')), true);
      const camada = pagina.locator('.main-preview .deck-divisorias');
      const divisorias = camada.getByRole('separator');
      const medirRolagem = () =>
        palco.evaluate((el) => [el.clientWidth, el.scrollWidth, el.clientHeight, el.scrollHeight]);
      const rolagemAntesDoAjuste = await medirRolagem();
      assert.equal(await divisorias.count(), 0);
      await painel.getByRole('button', { name: 'Ajustar divisórias' }).click();
      await painel.waitFor({ state: 'hidden' });
      const linha = camada.locator('[role="separator"][aria-orientation="horizontal"]').first();
      await linha.waitFor();
      assert.equal(await palco.getAttribute('data-ajustando-divisorias'), 'true');
      assert.equal(await palco.locator('[data-block]:not([inert])').count(), 0);
      assert.equal(await linha.evaluate((elemento) => elemento.getBoundingClientRect().height), 16);
      assert.deepEqual(await medirRolagem(), rolagemAntesDoAjuste);
      const centroDaLinha = await linha.evaluate((elemento) => {
        const caixa = elemento.getBoundingClientRect();
        return caixa.top + caixa.height / 2;
      });
      const centroDoVao = await palco.evaluate((elemento) => {
        const css = getComputedStyle(elemento);
        return (
          elemento.getBoundingClientRect().top +
          parseFloat(css.paddingTop) +
          parseFloat(css.gridTemplateRows) +
          parseFloat(css.rowGap) / 2 -
          elemento.scrollTop
        );
      });
      assert.ok(Math.abs(centroDaLinha - centroDoVao) < 1);
      const alcas = await camada.locator('.deck-divisoria-alca').evaluateAll((elementos) =>
        elementos.map((elemento) => {
          const caixa = elemento.getBoundingClientRect();
          return (
            document.elementFromPoint(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2) === elemento.parentElement
          );
        }),
      );
      assert.equal(alcas.length, 6);
      assert.ok(alcas.every(Boolean));
      const pesos = () => palco.evaluate((elemento) => elemento.style.gridTemplateRows);
      const antesDoArrasto = await pesos();
      const alca = await linha.boundingBox();
      await pagina.mouse.move(alca.x + 10, alca.y + alca.height / 2);
      await pagina.mouse.down();
      await pagina.mouse.move(alca.x + 10, alca.y + alca.height / 2 + 20, { steps: 5 });
      await pagina.mouse.up();
      assert.notEqual(await pesos(), antesDoArrasto);
      await linha.dblclick({ position: { x: 10, y: 8 } });
      const pesosIguais = await pagina.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slide.grid.linhas[0] === editor.slide.grid.linhas[1];
      });
      assert.equal(pesosIguais, true);
      await pagina.getByRole('button', { name: 'Concluir ajuste' }).click();
      assert.equal(await palco.getAttribute('data-ajustando-divisorias'), null);
      assert.equal(await divisorias.count(), 0);
      assert.equal(await palco.locator('[data-block][inert]').count(), 0);
      await pagina.locator('#slide-settings-trigger').click();
      assert.equal(await grade.count(), 0);
      const fracoes = (valor) => valor.match(/[\d.]+fr/g);
      assert.deepEqual(
        fracoes(await previaGrade.evaluate((elemento) => elemento.style.gridTemplateRows)),
        fracoes(await pesos()),
      );
      await pagina.keyboard.press('Escape');
      await painel.waitFor({ state: 'hidden' });
      await pagina
        .locator('button[title*="Shift: em branco"]')
        .last()
        .click({ modifiers: ['Shift'] });
      await pagina.waitForFunction(() => !document.querySelector('.main-preview [data-block]'));
      await pagina.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.addBlock('vazado');
      });
      await pagina.locator('.main-preview .deck-slide[data-sangria]').waitFor();
      await pagina.locator('#slide-settings-trigger').click();
      await painel.getByRole('button', { name: 'Encaixar bloco na grade' }).click();
      await pagina.locator('.main-preview .deck-slide[data-sangria]').waitFor({ state: 'detached' });
      await editarGrade.click();
      await grade.click();
      await salvarGrade.click();
      assert.equal(await palco.locator('[data-vaga]').count(), 3);
      assert.deepEqual(erros, []);
    } finally {
      await navegador?.close();
      await servidor?.close();
      if (raizAnterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = raizAnterior;
      await rm(raiz, { recursive: true, force: true });
    }
  },
);
