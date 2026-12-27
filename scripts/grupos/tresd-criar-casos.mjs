// Caso de cena3d-criar-browser (sem as capturas de tela).
import test from 'node:test';
import { assert } from './grupo.mjs';
import { aguardarCondicao, esvaziarSlide } from './tresd-comum.mjs';

export function casoCriarCena3d(grupo) {
  test(
    'cena 3D do zero: formas, gestos, anotação, fluxo, etapa, desfazer e aplicar',
    { timeout: 240_000 },
    async () => {
      const page = await grupo.abrir('cenaCriar');
      page.setDefaultTimeout(20_000);
      const erros = grupo.erros;
      await esvaziarSlide(page, 'vazio2');
      const id = await page.evaluate(async () =>
        (await import('/src/lib/state/editor.svelte.ts')).editor.addBlock('cena3d'),
      );
      await page.evaluate(async (id) => {
        (await import('/src/lib/state/editorStudio.svelte.ts')).estadoEstudio.abrir(
          (await import('/src/lib/state/editor.svelte.ts')).editor.slide.id,
          id,
        );
      }, id);
      const estudio = page.locator('dialog[open]');
      await estudio.waitFor();
      const rascunho = () =>
        page.evaluate(async () =>
          JSON.parse(
            JSON.stringify((await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data),
          ),
        );
      const montagem = async () => (await rascunho()).montagem;
      const tema = (valor) =>
        page.evaluate(async (v) => (await import('/src/lib/state/tema.svelte.ts')).tema.set(v), valor);
      const canvas = estudio.locator('.cena3d-canvas');
      const arvore = estudio.locator('.cena3d-na-cena');
      const adicionarNoTopo = arvore.locator('header').getByRole('button', { name: 'Adicionar' });

      // Um bloco recém-inserido abre a folha de cenas: o primeiro cartão é "Em branco".
      const folha = estudio.getByRole('dialog', { name: 'Cenas' });
      await folha.waitFor();
      await folha.getByRole('button', { name: /Em branco/ }).click();
      await folha.waitFor({ state: 'detached' });
      let dados = await rascunho();
      assert.equal(dados.cena, '', 'a cena em branco não aponta para o catálogo');
      assert.deepEqual([dados.montagem.pecas.length, dados.montagem.etapas.length], [0, 1]);
      await estudio.getByText('Adicione uma forma para começar').waitFor();

      // Duas formas.
      const adicionar = async (nome) => {
        await adicionarNoTopo.click();
        await page.getByRole('button', { name: nome }).first().click();
        if (await page.locator('.c3a-menu:popover-open').count()) await page.keyboard.press('Escape');
      };
      await adicionar(/Cubo e bloco/);
      await adicionar(/Esfera/);
      const pecas = async () => (await montagem()).pecas;
      assert.equal((await pecas()).length, 2, 'duas formas na cena');

      await estudio.locator('.cena3d-convite').waitFor({ state: 'detached' });

      // Mover com o mouse: escolher uma peça e arrastá-la.
      const nomeDe = async (n) =>
        (await arvore.getByRole('list', { name: 'Peças' }).locator('.cena3d-linha-nome').nth(n).innerText()).trim();
      const pontoDa = async (n) => {
        const nome = await nomeDe(n);
        const c = await canvas.boundingBox();
        for (let fy = 0.65; fy > 0.2; fy -= 0.03)
          for (let fx = 0.32; fx < 0.9; fx += 0.03) {
            await page.mouse.click(c.x + c.width * fx, c.y + c.height * fy);
            if (await arvore.getByRole('button', { name: nome, exact: true, pressed: true }).count()) {
              const x = c.x + c.width * fx,
                y = c.y + c.height * fy;
              await page.mouse.click(x + 5, y - 5);
              if (await arvore.getByRole('button', { name: nome, exact: true, pressed: true }).count())
                return [x + 5, y - 5];
            }
          }
        throw new Error(`nenhum ponto do palco escolhe "${nome}"`);
      };
      await page.waitForTimeout(550);
      const [x0, y0] = await pontoDa(0);
      const antes = (await pecas())[0];
      await page.mouse.move(x0, y0);
      await page.mouse.down();
      await page.mouse.move(x0 + 70, y0 + 10, { steps: 8 });
      await page.mouse.up();
      const movida = (await pecas())[0];
      assert.ok(movida.x !== antes.x || movida.y !== antes.y, 'o arraste moveu a peça');
      assert.ok(Number.isInteger(movida.x) && Number.isInteger(movida.y), 'a posição é arredondada');

      // Girar (Ctrl + arrastar) e redimensionar (Ctrl + roda).
      const [x1, y1] = await pontoDa(0);
      await page.keyboard.down('Control');
      await page.mouse.move(x1, y1);
      await page.mouse.down();
      await page.mouse.move(x1 + 60, y1, { steps: 8 });
      await page.mouse.up();
      const girada = (await pecas())[0];
      assert.notEqual(girada.giro ?? 0, movida.giro ?? 0, 'Ctrl + arrastar girou a peça');
      await page.mouse.move(x1, y1);
      await page.mouse.wheel(0, -240);
      await page.keyboard.up('Control');
      await aguardarCondicao(
        page,
        async (antes) => {
          const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
          return (sessaoEstudio.rascunho.data.montagem.pecas[0].tamanho ?? 80) !== antes;
        },
        girada.tamanho ?? 80,
        { mensagem: 'Ctrl + roda mudou o tamanho' },
      );
      const maior = (await pecas())[0];
      assert.notEqual(maior.tamanho ?? 80, girada.tamanho ?? 80, 'Ctrl + roda mudou o tamanho');

      // Anotar: o clique na peça cria a anotação, escolhe e põe o cursor no texto.
      const [x2, y2] = await pontoDa(1);
      await adicionarNoTopo.click();
      await page.getByRole('tab', { name: 'Marcações' }).click();
      await page
        .getByRole('button', { name: /Anotação/ })
        .first()
        .click();
      await estudio.getByText('Clique no ponto que quer anotar').waitFor();
      await page.mouse.click(x2, y2);
      await estudio.getByText('Clique no ponto que quer anotar').waitFor({ state: 'detached' });
      assert.equal((await montagem()).marcas[0]?.tipo, 'pin', 'a anotação foi criada');
      const emCampo = () =>
        page.evaluate(() => {
          const ativo = document.activeElement;
          return !!ativo?.closest('.settings-panel') && /INPUT|TEXTAREA/.test(ativo.tagName);
        });
      assert.ok(await emCampo(), 'o texto da anotação recebeu o foco');
      await page.keyboard.type('Aqui!');
      await page.keyboard.press('Tab');
      assert.match((await montagem()).marcas[0].texto, /Aqui!/);

      // Localizar antes de começar a marcar, pois cada clique vira uma âncora.
      const primeira = await pontoDa(0);
      const segunda = await pontoDa(1);
      await adicionarNoTopo.click();
      await page.getByRole('tab', { name: 'Marcações' }).click();
      await page
        .getByRole('button', { name: /Fluxo entre peças/ })
        .first()
        .click();
      await estudio.getByText('Clique na peça de onde o fluxo sai').waitFor();
      await page.mouse.click(...primeira);
      await estudio.getByText('Clique na peça para onde o fluxo vai').waitFor();
      await page.mouse.click(...segunda);
      const fluxo = (await montagem()).marcas.find((m) => m.tipo === 'fluxo');
      assert.ok(fluxo, 'o fluxo foi criado');
      assert.notEqual(fluxo.ancoras[0].peca, fluxo.ancoras[1].peca, 'o fluxo liga duas peças');
      await arvore.getByText(/Fluxo .* → /).waitFor();

      // Etapa nova pela faixa.
      await estudio.getByRole('button', { name: 'Etapa', exact: true }).click();
      assert.equal((await montagem()).etapas.length, 2);
      await estudio.getByRole('button', { name: 'Mostrar a etapa 2' }).waitFor();
      await tema('dark');
      await tema('light');

      // Desfazer tudo pelo teclado (e o deck continua intacto), refazer tudo.
      const completo = await rascunho();
      const desfazer = estudio.getByRole('button', { name: 'Desfazer', exact: true });
      const refazer = estudio.getByRole('button', { name: 'Refazer', exact: true });
      await canvas.focus();
      await page.keyboard.press('Escape');
      for (let i = 0; i < 80 && (await desfazer.isEnabled()); i++) await page.keyboard.press('Control+z');
      assert.ok(await estudio.isVisible(), 'o estúdio continua aberto');
      const inicial = await rascunho();
      assert.equal(inicial.montagem, undefined, 'tudo desfeito, até a troca para a cena em branco');
      const blocoNoDeck = await page.evaluate(
        async (id) => (await import('/src/lib/state/editor.svelte.ts')).editor.slide.blocks.some((b) => b.id === id),
        id,
      );
      assert.ok(blocoNoDeck, 'Ctrl+Z do estúdio não desfez o deck');
      for (let i = 0; i < 80 && (await refazer.isEnabled()); i++) await page.keyboard.press('Control+Shift+z');
      assert.deepEqual(await rascunho(), completo, 'refazer tudo devolve a cena');

      // Aplicar e conferir o que foi salvo.
      await estudio.getByRole('button', { name: 'Aplicar e fechar' }).click();
      await estudio.waitFor({ state: 'detached' });
      const salvo = await page.evaluate(async (id) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const { validarDadosCena3d } = await import('/src/lib/blocos/cena3d/modelo.ts');
        const data = JSON.parse(JSON.stringify(editor.slide.blocks.find((b) => b.id === id).data));
        return { data, erro: validarDadosCena3d(data) };
      }, id);
      assert.equal(salvo.erro, null, 'o bloco salvo passa na validação');
      assert.equal(salvo.data.cena, '');
      assert.equal(salvo.data.montagem.pecas.length, 2);
      assert.deepEqual(salvo.data.montagem.marcas.map((m) => m.tipo).sort(), ['fluxo', 'pin']);
      assert.equal(salvo.data.montagem.etapas.length, 2);
      assert.deepEqual(erros, []);
    },
  );
}
