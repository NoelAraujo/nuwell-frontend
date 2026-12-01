// MEMÓRIA: não remover este import. Execute via npm test -- scripts/atividade-interface-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Atividade' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Cálculo', rodape: '' },
    g: { base: 'coluna', areas: [['t'], ['e'], ['f'], ['a']], linhas: [1, 1, 1, 2], colunas: [1], rolagem: true },
  },
  { i: 't', T: 'texto', d: { texto: 'Seja $f(x)=x^2$ no intervalo $[0,1]$.' } },
  { i: 'e', T: 'equacao', d: { latex: '\\int_0^1 x^2\\,dx', legenda: 'Área sob a curva' } },
  { i: 'f', T: 'figura', d: { imagem: '', alt: 'Parábola', legenda: 'Gráfico da parábola' } },
  {
    i: 'a',
    T: 'atividade',
    d: {
      modalidade: 'quiz',
      pergunta: 'Qual é o valor da área?',
      opcoes: ['1/3', '1/2', '2/3'],
      indiceCorreto: 0,
      referencias: ['t'],
    },
  },
];

async function abrirEstudio(page, slideId, blockId) {
  await page.evaluate(
    async ([s, b]) => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(s, b);
    },
    [slideId, blockId],
  );
  const dialog = page.locator('dialog.generic-studio[open]');
  await dialog.waitFor();
  return dialog;
}
async function ferramenta(page, dialog, id) {
  await page.evaluate(async (id) => {
    const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
    estadoEstudio.modo = 'todas';
    estadoEstudio.ferramentaAtiva = id;
  }, id);
  await dialog.locator(`[data-tool="${id}"] [data-tool-slot]`).waitFor();
}
const linhaDoBloco = (page, id) =>
  page.evaluate(async (id) => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const linha = editor
      .paraNDJSON()
      .split('\n')
      .find((texto) => texto && JSON.parse(texto).i === id);
    return linha ? JSON.parse(linha) : null;
  }, id);

test(
  'atividade: estúdio vincula texto/equação/figura, ordena, cria apoio, troca modalidade e aplica aparência',
  { timeout: 180000 },
  async () => {
    const raiz = await mkdtemp(join(tmpdir(), 'nuwell-atividade-interface-'));
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = raiz;
    let servidor, navegador;
    try {
      await mkdir(join(raiz, 'projetos', 'demo'), { recursive: true });
      await writeFile(
        join(raiz, 'projetos', 'demo', 'deck.ndjson'),
        registros.map((r) => JSON.stringify(r)).join('\n') + '\n',
      );
      servidor = await createServer({ logLevel: 'error', server: { hmr: false, port: 0, host: '127.0.0.1' } });
      await servidor.listen();
      navegador = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await navegador.newPage({ viewport: { width: 1440, height: 960 } });
      const erros = [];
      page.on('pageerror', (erro) => erros.push(erro.stack || erro.message));
      await page.goto(`http://127.0.0.1:${servidor.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });

      // Palco: pergunta, três alternativas, selo do tipo e do vínculo; sem botões ao vivo na miniatura.
      const bloco = page.locator('#main-preview [data-block="a"]');
      await bloco.locator('.atividade').waitFor();
      assert.match(await bloco.locator('.atividade-pergunta').innerText(), /Qual é o valor da área\?/);
      assert.equal(await bloco.locator('.atividade-opcao').count(), 3);
      assert.equal(await bloco.locator('.atividade-selo').count(), 0, 'sem badge redundante de modalidade');
      assert.equal(await bloco.locator('.atividade').getAttribute('data-modalidade'), 'quiz');
      assert.match(await bloco.locator('.atividade-vinculo').innerText(), /1 bloco no enunciado/);
      assert.equal(await bloco.locator('.atividade-opcao.is-correta').count(), 1, 'o professor vê a correta no editor');
      assert.equal(await page.locator('.filmstrip .atividade-botao').count(), 0, 'miniaturas não têm botões');

      const dialog = await abrirEstudio(page, 1, 'a');
      await ferramenta(page, dialog, 'activityContent');
      // O estúdio é uma janela: arrasta pelo cabeçalho, redimensiona pelas laterais e pela base, e lembra o lugar.
      const caixa = () => dialog.boundingBox();
      const arrastar = async (alvo, dx, dy) => {
        const b = await alvo.boundingBox();
        const x = b.x + b.width / 2,
          y = b.y + b.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx, y + dy, { steps: 6 });
        await page.mouse.up();
      };
      assert.deepEqual(
        await dialog
          .locator('.studio-resize')
          .evaluateAll((nos) => nos.map((no) => [...no.classList].find((c) => c.startsWith('borda-'))).sort()),
        ['borda-e', 'borda-s', 'borda-se', 'borda-sw', 'borda-w'],
      );
      const inicial = await caixa();
      await arrastar(dialog.locator('.studio-resize.borda-e'), -80, 0);
      const emE = await caixa();
      assert.ok(emE.width < inicial.width - 40, `borda direita encolhe (${inicial.width} → ${emE.width})`);
      await arrastar(dialog.locator('.studio-resize.borda-w'), 60, 0);
      const emW = await caixa();
      assert.ok(
        emW.width < emE.width - 30 && emW.x > emE.x + 30,
        `borda esquerda encolhe pela esquerda (${JSON.stringify(emE)} → ${JSON.stringify(emW)})`,
      );
      await arrastar(dialog.locator('.studio-resize.borda-s'), 0, -60);
      const emS = await caixa();
      assert.ok(emS.height < emW.height - 30, `base encolhe (${emW.height} → ${emS.height})`);
      await arrastar(dialog.locator('.studio-header .identity h2'), -120, 40);
      const movido = await caixa();
      assert.ok(
        movido.x < emS.x - 60 && movido.y > emS.y + 20 && Math.abs(movido.width - emS.width) < 1,
        `o cabeçalho move sem mudar o tamanho (${JSON.stringify(emS)} → ${JSON.stringify(movido)})`,
      );
      assert.ok(
        await dialog.getByRole('button', { name: 'Aplicar', exact: true }).isVisible(),
        'o rodapé segue visível com a janela menor',
      );
      assert.ok(
        await dialog.locator('.studio-resize.borda-s').evaluate((no) => no.getBoundingClientRect().height <= 10),
        'a alça da base é fina e não cobre o rodapé',
      );
      // Lembra o lugar: fecha e reabre.
      await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
      const dialogReaberto = await abrirEstudio(page, 1, 'a');
      const reaberto = await dialogReaberto.boundingBox();
      assert.ok(
        Math.abs(reaberto.x - movido.x) < 2 && Math.abs(reaberto.width - movido.width) < 2,
        `reabre no mesmo lugar e tamanho (${JSON.stringify(movido)} → ${JSON.stringify(reaberto)})`,
      );
      await page.evaluate(() => localStorage.removeItem('nuwell:block-studio-bounds'));
      await ferramenta(page, dialog, 'activityContent');

      // Visualização "Tela do aluno" (celular com as telas reais de /join) ao lado de "No slide".
      const chaveVista = dialog.locator('[data-host-view="block"]');
      assert.equal((await chaveVista.innerText()).trim(), 'Tela do aluno');
      assert.equal((await dialog.locator('[data-host-view="slide"]').innerText()).trim(), 'No slide');
      await chaveVista.click();
      const celular = dialog.locator('[data-previa-aluno]');
      await celular.waitFor();
      await celular.locator('.enunciado').getByText('Qual é o valor da área?').waitFor({ timeout: 10000 });
      assert.match(
        await celular.locator('.enunciado').innerText(),
        /Seja/,
        'o bloco de texto vinculado aparece no enunciado do aluno',
      );
      assert.equal(await celular.locator('.escolha-botao').count(), 3);
      assert.equal(
        await celular.locator('.escolha-botao.is-correta').count(),
        0,
        'o aluno não vê a correta antes de encerrar',
      );
      await celular.locator('[data-opcao="b"]').click();
      await celular.locator('[data-enviar]').click();
      assert.equal(await celular.locator('[data-opcao="b"]').getAttribute('aria-checked'), 'true');
      await celular.locator('[data-previa-encerrar]').click();
      await celular.locator('.escolha-botao.is-correta').waitFor();
      assert.equal(await celular.locator('.escolha-botao.is-correta .escolha-letra').innerText(), 'A');
      await celular.locator('[data-previa-encerrar]').click();
      await dialog.locator('[data-host-view="slide"]').click();
      assert.equal(await dialog.locator('[data-previa-aluno]').count(), 0, 'No slide mostra o slide, não o celular');
      await chaveVista.click();
      await dialog.locator('[data-previa-aluno]').waitFor();
      const refs = dialog.locator('.atv-refs li');
      assert.equal(await refs.count(), 3, 'três outros blocos do slide');
      assert.equal(await dialog.locator('input[data-ref="t"]').isChecked(), true);

      await dialog.locator('#atv-pergunta').fill('Qual é o valor da área sob a curva?');
      await dialog.locator('[data-previa-aluno] .enunciado').getByText('sob a curva').waitFor({ timeout: 10000 });
      // Vincula equação e figura; reordena: equação sobe acima do texto.
      await dialog.locator('input[data-ref="e"]').check();
      await dialog.locator('input[data-ref="f"]').check();
      assert.deepEqual(
        await page.evaluate(
          async () => (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.referencias,
        ),
        ['t', 'e', 'f'],
      );
      await dialog
        .locator('.atv-refs li')
        .filter({ has: page.locator('input[data-ref="e"]') })
        .getByRole('button', { name: /Subir/ })
        .click();
      assert.deepEqual(
        await page.evaluate(
          async () => (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.referencias,
        ),
        ['e', 't', 'f'],
      );
      assert.equal(
        await dialog.locator('.atv-refs li').first().locator('input[data-ref="e"]').count(),
        1,
        'a lista mostra os vinculados na ordem',
      );

      // Cria bloco de apoio já vinculado; fica "novo" e só entra no slide ao aplicar.
      await dialog.locator('[data-criar="texto"]').click();
      assert.equal(await dialog.locator('.atv-refs li em').count(), 1);
      assert.equal(
        (
          await page.evaluate(
            async () =>
              (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.referencias,
          )
        ).length,
        4,
      );

      // Importa Markdown no estúdio: decompõe equação dentro do :::quiz em bloco novo vinculado + atualiza pergunta/opções.
      await dialog.locator('[data-toggle-importar-md]').click();
      await dialog
        .locator('[data-input-importar-md]')
        .fill(
          [
            ':::quiz',
            '$$\\sum_{k=1}^n k = \\frac{n(n+1)}{2}$$',
            'Qual é o valor da área sob a curva?',
            '- [x] 1/3',
            '- [ ] 1/2',
            '- [ ] 2/3',
            ':::',
          ].join('\n'),
        );
      await dialog.locator('[data-confirmar-importar-md]').click();
      assert.equal(
        (
          await page.evaluate(
            async () =>
              (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.referencias,
          )
        ).length,
        5,
      );

      // Alternativas: adiciona, marca a correta, não deixa passar de 10 nem ficar abaixo de 2.
      await ferramenta(page, dialog, 'activityOptions');
      await dialog.locator('[data-adicionar-opcao]').click();
      await dialog.locator('input[data-correta="3"]').check();
      const opcao = dialog.locator('input[data-opcao="3"]');
      await opcao.click();
      await page.keyboard.press('Control+a');
      await page.keyboard.type('3/4');
      assert.equal(
        await opcao.evaluate((el) => document.activeElement === el),
        true,
        'o campo não perde o foco ao digitar',
      );

      // Aparência: cor de fundo por amostra.
      await ferramenta(page, dialog, 'activityAppearance');
      await dialog.locator('.studio-color-field').first().locator('.studio-swatch').nth(1).click();

      await dialog.getByRole('button', { name: 'Aplicar', exact: true }).click();

      const salvo = await linhaDoBloco(page, 'a');
      assert.deepEqual(salvo.d.referencias.slice(0, 3), ['e', 't', 'f']);
      assert.equal(salvo.d.referencias.length, 5);
      assert.deepEqual(salvo.d.opcoes, ['1/3', '1/2', '2/3', '3/4']);
      assert.equal(salvo.d.indiceCorreto, 3);
      assert.ok(salvo.aparencia?.corFundo, 'cor de fundo gravada');
      const novoId = salvo.d.referencias[3];
      const apoio = await linhaDoBloco(page, novoId);
      assert.equal(apoio.T, 'texto', 'o bloco de apoio entrou no slide');
      const eqImportada = await linhaDoBloco(page, salvo.d.referencias[4]);
      assert.equal(eqImportada.T, 'equacao', 'a equação extraída do Markdown entrou como bloco próprio no slide');
      const estilo = await page
        .locator('#main-preview [data-block="a"]')
        .evaluate((el) => getComputedStyle(el).backgroundColor);
      assert.notEqual(estilo, 'rgba(0, 0, 0, 0)', 'a aparência chegou ao palco');
      assert.equal(
        await page.locator('#main-preview [data-block="a"] .atividade-opcao.is-correta .atividade-letra').innerText(),
        'D',
      );

      // Troca para Votação: some a correta; para Resposta aberta: somem as alternativas e chegam os controles de foto.
      const dialog2 = await abrirEstudio(page, 1, 'a');
      await ferramenta(page, dialog2, 'activityContent');
      await dialog2.getByRole('button', { name: 'Votação', exact: true }).click();
      let rascunho = await page.evaluate(
        async () => (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data,
      );
      assert.equal(rascunho.modalidade, 'votacao');
      assert.equal(rascunho.indiceCorreto, undefined);
      await dialog2.getByRole('button', { name: 'Resposta aberta', exact: true }).click();
      rascunho = await page.evaluate(
        async () => (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data,
      );
      assert.equal(rascunho.opcoes, undefined);
      await ferramenta(page, dialog2, 'activityOptions');
      await dialog2.locator('[data-k="permiteImagem"]').click();
      await dialog2.getByRole('button', { name: 'Aplicar', exact: true }).click();
      const aberta = await linhaDoBloco(page, 'a');
      assert.equal(aberta.d.modalidade, 'resposta-aberta');
      assert.equal(aberta.d.permiteImagem, true);
      assert.equal(aberta.d.permiteTexto, undefined, 'padrão omitido');
      assert.equal(await page.locator('#main-preview [data-block="a"] .atividade-opcao').count(), 0);

      assert.deepEqual(erros, []);
    } finally {
      await navegador?.close();
      await servidor?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
      await rm(raiz, { recursive: true, force: true });
    }
  },
);
