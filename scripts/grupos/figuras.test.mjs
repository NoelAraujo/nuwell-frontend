// Figuras: legenda e numeração e upload pelo estúdio.
// Agrupa figuraLegenda e figuraEstudioUpload (-browser.test.mjs).
// Ver também figuras-foto, figuras-editor e figuras-equacao.test.mjs.
import { copyFile, mkdir, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { criarGrupo, assert, abrirMesa, fecharMesa } from './grupo.mjs';
import { comCenario, fecharEstrutura } from './figuras-comum.mjs';

// PNG 2×2 vermelho.
const PNG_2X2 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4z8DAwMDAwMAAAP8BAfuw1wQAAAAASUVORK5CYII=',
  'base64',
);
const figSlide = { categoria: 'TESTE', rodape: '', cantosRetos: false };
const fig = (i, d) => ({ i, T: 'figura', d: { tipo: 'imagem', imagem: '', alt: 'Foto', ...d } });
const grade = (areas, extra = {}) => ({
  base: 'coluna',
  colunas: areas[0].map(() => 1),
  linhas: areas.map(() => 1),
  areas,
  ...extra,
});

// Os dois slides de legenda vêm primeiro: a numeração "FIGURA N" conta o deck inteiro.
const grupo = criarGrupo('figuras', {
  legenda: {
    d: figSlide,
    g: grade([['a', 'b']], { rolagem: false }),
    blocos: [
      fig('a', { legenda: 'Primeira figura.', estiloLegenda: 'academica', fonte: 'IBGE, 2024' }),
      fig('b', { legenda: 'Segunda figura.' }),
    ],
  },
  legenda2: {
    d: figSlide,
    g: grade([['c']], { rolagem: false }),
    blocos: [fig('c', { legenda: 'Terceira figura.', estiloLegenda: 'academica' })],
  },
  upload: {
    d: figSlide,
    g: grade([['fig']], { rolagem: true }),
    blocos: [fig('fig', { alt: '', legenda: '' })],
  },
});

const pastaDoProjeto = () => dirname(grupo.arquivo);
const nomeDoProjeto = () => basename(pastaDoProjeto());
const abrirCenario = comCenario(grupo);

/** Grava um arquivo em imagens/ da cópia aberta e aponta os blocos para ele. */
async function porImagem(page, arquivo, conteudo, ids) {
  const pasta = join(pastaDoProjeto(), 'imagens');
  await mkdir(pasta, { recursive: true });
  if (Buffer.isBuffer(conteudo)) await writeFile(join(pasta, arquivo), conteudo);
  else await copyFile(conteudo, join(pasta, arquivo));
  await page.evaluate(
    async ([url, ids]) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      for (const s of editor.slides)
        for (const b of s.blocks)
          if (ids.includes(b.id)) editor.updateBlockContent(s.id, b.id, { ...b.data, imagem: url });
    },
    [`/api/projetos/${nomeDoProjeto()}/imagens/${arquivo}`, ids],
  );
}

const abrirFerramentaDaFigura = async (page, busca, rotulo) => {
  await page.locator('[data-figure-picker-trigger]').click();
  await page.locator('[data-figure-search]').fill(busca);
  await page.locator('.block-studio-side').getByText(rotulo, { exact: true }).filter({ visible: true }).first().click();
};

// Legenda da figura em três estilos (sobreposta, acadêmica, simples), "FIGURA N" contado
// no deck, campo Fonte, troca de estilo pelo estúdio e o quadro "Substituir imagem".
grupo.caso('figura: estilos de legenda, numeração, fonte e quadro de substituir imagem', () =>
  abrirCenario('legenda', {}, async (page, errors) => {
    await abrirMesa(page);
    await porImagem(page, 'foto.webp', new URL('../../src/assets/img/terra-nasa.webp', import.meta.url), [
      'a',
      'b',
      'c',
    ]);
    const pasta = pastaDoProjeto();
    const religar = await fecharEstrutura(page);
    try {
      const palco = (id) => page.locator(`#main-preview [data-block="${id}"]`);
      await palco('a').locator('img').waitFor();
      const dados = (id) =>
        page.evaluate(async (id) => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          for (const s of editor.slides) {
            const b = s.blocks.find((b) => b.id === id);
            if (b) return JSON.parse(JSON.stringify(b.data));
          }
          return null;
        }, id);
      const rotuloNaMesa = (n, id) =>
        page
          .locator('#filmstrip-items .mesa-item-wrap')
          .nth(n)
          .locator(`[data-block="${id}"] [data-legenda-rotulo]`)
          .textContent();

      // 1. Acadêmica: rótulo visível, linha, texto e fonte; sobreposta sem rótulo.
      const a = palco('a');
      assert.equal(await a.getAttribute('data-legenda'), 'academica');
      assert.equal(await a.locator('[data-legenda-rotulo]').isVisible(), true);
      assert.equal((await a.locator('[data-legenda-rotulo]').innerText()).trim(), 'FIGURA 1', 'rótulo em caixa alta');
      assert.match(await a.locator('[data-legenda-fonte]').innerText(), /Fonte:\s*IBGE, 2024/);
      const estiloA = await a.locator('figcaption').evaluate((el) => ({
        position: getComputedStyle(el).position,
        borda: getComputedStyle(el.querySelector('[data-legenda-rotulo]')).borderBottomStyle,
      }));
      assert.deepEqual(estiloA, { position: 'static', borda: 'solid' });
      assert.equal(await palco('b').getAttribute('data-legenda'), 'sobreposta');
      assert.equal(await palco('b').locator('[data-legenda-rotulo]').isVisible(), false);
      assert.equal(
        await palco('b')
          .locator('figcaption')
          .evaluate((el) => getComputedStyle(el).position),
        'absolute',
      );

      // 2. A imagem cabe acima da legenda acadêmica, sem sobrepor.
      const caixas = await a.evaluate((el) => {
        const img = el.querySelector('img').getBoundingClientRect(),
          cap = el.querySelector('figcaption').getBoundingClientRect(),
          fig = el.getBoundingClientRect();
        return { imgBottom: img.bottom, capTop: cap.top, capBottom: cap.bottom, figBottom: fig.bottom };
      });
      assert.ok(
        caixas.imgBottom <= caixas.capTop + 1,
        `imagem (${caixas.imgBottom}) acima da legenda (${caixas.capTop})`,
      );
      assert.ok(caixas.capBottom <= caixas.figBottom + 1, 'legenda dentro da figura');

      // 3. Numeração no deck: só acadêmicas contam (c, no slide 2, é a FIGURA 2).
      assert.equal((await rotuloNaMesa(1, 'c')).replace(/\s+/g, ' ').trim(), 'Figura 2');
      await fecharMesa(page);

      // 4. Estúdio: b passa a acadêmica com fonte; c vira FIGURA 3.
      await palco('b').click({ position: { x: 40, y: 30 } });
      await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
      const aplicar = page.locator('[data-figure-apply]');
      await aplicar.waitFor({ state: 'visible', timeout: 30000 });
      await abrirFerramentaDaFigura(page, 'legenda', 'Legenda e descrição');
      await page.locator('[data-figure-caption-style]').selectOption('academica');
      await page.locator('[data-figure-source]').fill('Acervo próprio');
      await page.waitForFunction(() => {
        const preview = document.querySelector('dialog[open] [data-figure-caption-preview]');
        return (
          preview &&
          !preview.hidden &&
          preview.dataset.legenda === 'academica' &&
          preview.textContent.includes('Acervo próprio')
        );
      });
      await aplicar.click();
      await aplicar.waitFor({ state: 'hidden', timeout: 30000 });
      const b = await dados('b');
      assert.equal(b.estiloLegenda, 'academica');
      assert.equal(b.fonte, 'Acervo próprio');
      assert.equal(b.legenda, 'Segunda figura.');
      assert.equal(
        (await palco('b').locator('[data-legenda-rotulo]').textContent()).replace(/\s+/g, ' ').trim(),
        'Figura 2',
      );
      await abrirMesa(page);
      assert.equal((await rotuloNaMesa(1, 'c')).replace(/\s+/g, ' ').trim(), 'Figura 3');
      await fecharMesa(page);

      // 5. Bloco novo: quadro de wireframe, sem foto de exemplo.
      const novo = await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.active = 0;
        return editor.addBlock('figura');
      });
      assert.equal((await dados(novo)).imagem, '');
      const quadro = palco(novo).locator('.figure-media--vazia');
      await quadro.waitFor();
      assert.match(await quadro.innerText(), /Substituir imagem/);
      assert.equal(await palco(novo).locator('img').count(), 0);
      assert.equal(
        await quadro
          .locator('[data-figure-placeholder] rect')
          .evaluate((el) => getComputedStyle(el).strokeDasharray !== 'none'),
        true,
        'borda tracejada',
      );

      // 6. Estúdio no bloco vazio: mudar só a legenda não grava o quadro como imagem.
      const antes = await readdir(join(pasta, 'imagens'));
      await palco(novo).click({ position: { x: 30, y: 20 } });
      await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
      await aplicar.waitFor({ state: 'visible', timeout: 30000 });
      await abrirFerramentaDaFigura(page, 'legenda', 'Legenda e descrição');
      await page.locator('[data-figure-caption-style]').selectOption('simples');
      await page.locator('[data-figure-caption]').fill('Mapa do bairro');
      await page.waitForFunction(() => {
        const preview = document.querySelector('dialog[open] [data-figure-caption-preview]');
        return (
          preview &&
          !preview.hidden &&
          preview.dataset.legenda === 'simples' &&
          preview.textContent.includes('Mapa do bairro')
        );
      });
      await aplicar.click();
      await aplicar.waitFor({ state: 'hidden', timeout: 30000 });
      const vazio = await dados(novo);
      assert.equal(vazio.imagem, '', 'continua sem imagem');
      assert.equal(vazio.legenda, 'Mapa do bairro');
      assert.equal(vazio.estiloLegenda, 'simples');
      assert.equal(vazio.edicaoFigura, undefined);
      assert.deepEqual(await readdir(join(pasta, 'imagens')), antes, 'nenhum PNG gravado');
      assert.equal(
        await palco(novo)
          .locator('figcaption')
          .evaluate((el) => getComputedStyle(el).position),
        'static',
      );
      assert.deepEqual(errors, []);
    } finally {
      await religar();
    }
  }),
);

// O estúdio de figura troca a imagem e, ao aplicar, GRAVA os arquivos no projeto.
grupo.caso('estúdio de figura: substituir imagem e aplicar grava o arquivo no projeto', () =>
  abrirCenario('upload', {}, async (page, errors) => {
    await porImagem(page, 'original.png', PNG_2X2, ['fig']);
    const pasta = pastaDoProjeto();
    const projeto = nomeDoProjeto();
    const arquivoNovo = join(pasta, 'nova.png');
    await writeFile(arquivoNovo, PNG_2X2);
    const religar = await fecharEstrutura(page);
    try {
      await page.locator('#main-preview [data-block="fig"]').click({ position: { x: 40, y: 30 } });
      await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
      const aplicar = page.locator('[data-figure-apply]');
      await aplicar.waitFor({ state: 'visible', timeout: 20000 });
      // ferramenta "Substituir imagem", pela busca do seletor popover
      await abrirFerramentaDaFigura(page, 'substituir', 'Substituir imagem');
      await page.locator('[data-figure-file]').setInputFiles(arquivoNovo);
      // O upload é assíncrono: o desfazer só é habilitado quando o rasterizado terminou e `busy` caiu.
      await page.waitForFunction(() => {
        const desfazer = document.querySelector('dialog[open] [data-figure-undo]');
        return desfazer && !desfazer.disabled;
      });
      await aplicar.click();
      await aplicar.waitFor({ state: 'hidden', timeout: 20000 });

      const imagem = await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slide.blocks.find((b) => b.id === 'fig').data.imagem;
      });
      assert.match(
        imagem,
        new RegExp(`^/api/projetos/${projeto}/imagens/[^/…]+\\.png$`),
        'o bloco aponta para um asset do projeto',
      );
      const nome = decodeURIComponent(imagem.split('/').pop());
      assert.ok((await readdir(join(pasta, 'imagens'))).includes(nome), `${nome} foi gravado em imagens/ do projeto`);
      assert.deepEqual(errors, []);
    } finally {
      await religar();
    }
  }),
);
