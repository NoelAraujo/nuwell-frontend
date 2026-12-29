// Caso do grupo estatico (veio de scripts/importacao-corpus-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/importacao-corpus-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador } from '../lib/sessao-de-teste.mjs';
import { distEstatico, servidorEstatico, MIME } from '../ferramentas/site-estatico.mjs';

// Importação multi-formato no build estático (IndexedDB): confere número de
// slides, títulos, imagens renderizadas, equações, tabelas, nome com acento,
// arquivos vazios/corrompidos/enormes e ausência de erro no console.

const RAIZ = fileURLToPath(new URL('../..', import.meta.url));
const CORPUS = join(RAIZ, 'test-fixtures/corpus-importacao');
const MINIMA = join(RAIZ, 'test-fixtures/importacao-minima');

function arquivo(pasta, nome) {
  const caminho = join(pasta, nome);
  return {
    name: nome,
    mimeType: MIME[extname(nome).toLowerCase()] ?? 'application/octet-stream',
    buffer: readFileSync(caminho),
  };
}

async function abrirImportacao(page) {
  await page
    .getByRole('button', { name: /Importar apresentação|Import presentation/ })
    .first()
    .click();
  const dialog = page.locator('dialog[open]');
  await dialog.waitFor({ state: 'visible' });
  return dialog;
}

async function importar(page, dialog, arquivos) {
  await dialog.locator('input[type="file"]').setInputFiles(arquivos);
  await dialog.locator('button[type="submit"]').click();
  try {
    await page.waitForURL((url) => url.searchParams.has('projeto'), { timeout: 60000 });
  } catch (erro) {
    const mensagem = await dialog
      .locator('[role="alert"]')
      .innerText()
      .catch(() => '<sem alerta>');
    throw new Error(`Importação não abriu o editor. Diálogo: ${mensagem}\n${erro.message}`, { cause: erro });
  }
  await page.locator('.filmstrip-slide').first().waitFor({ state: 'attached', timeout: 30000 });
}

async function importarComFalha(page, dialog, arquivos) {
  await dialog.locator('input[type="file"]').setInputFiles(arquivos);
  const alerta = dialog.locator('[role="alert"]');
  // Arquivo recusado já na escolha (tamanho/formato) mostra o aviso e desabilita Importar;
  // o que só falha ao converter (corrompido, vazio) mostra o aviso depois de enviar.
  const avisoNaEscolha = await alerta
    .waitFor({ state: 'visible', timeout: 1500 })
    .then(() => true)
    .catch(() => false);
  if (!avisoNaEscolha) await dialog.locator('button[type="submit"]').click();
  await alerta.waitFor({ state: 'visible', timeout: 30000 });
  const texto = await alerta.innerText();
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  return texto;
}

async function abrirProjetos(page, origem) {
  await page.goto(`${origem}/?tela=projetos`, { waitUntil: 'domcontentloaded' });
  await page
    .getByRole('button', { name: /Importar apresentação|Import presentation/ })
    .first()
    .waitFor({ timeout: 30000 });
}

const contar = (page, seletor) => page.locator(seletor).count();

async function abrirSlide(page, indice) {
  await page.locator('.mesa-thumb-button').nth(indice).dispatchEvent('click');
  await page.locator(`.filmstrip-slide.is-current[data-index="${indice}"]`).waitFor({ state: 'attached' });
  await page.evaluate(() => new Promise((resolver) => requestAnimationFrame(() => requestAnimationFrame(resolver))));
}

/** Percorre os slides na miniatura e coleta texto, imagens, tabelas e equações de cada um. */
async function coletarSlides(page) {
  const total = await contar(page, '.filmstrip-slide');
  const slides = [];
  for (let i = 0; i < total; i += 1) {
    await abrirSlide(page, i);
    slides.push(
      await page.locator('#main-preview').evaluate((preview) => ({
        // O palco aplica hifenização com hífens suaves (U+00AD) no texto; o teste compara o conteúdo.
        texto: preview.innerText.replace(/\u00ad/g, ''),
        figuras: [...preview.querySelectorAll('[data-block-type="figura"] img')].map((img) => ({
          src: img.getAttribute('src') ?? '',
          completa: img.complete,
          largura: img.naturalWidth,
        })),
        tabelas: preview.querySelectorAll('[data-block-type="tabela"] table').length,
        equacoes: preview.querySelectorAll('[data-block-type="equacao"]').length,
      })),
    );
  }
  return slides;
}

test(
  'importa os formatos do corpus no navegador com títulos, imagens, equações e tabelas',
  { timeout: 280000 },
  async () => {
    const temporario = await mkdtemp(join(tmpdir(), 'nuwell-importacao-corpus-'));
    const dist = await distEstatico();
    const requisicoesApiProjetos = [];
    const erros = [];
    let servidor;
    let navegador;
    try {
      servidor = servidorEstatico(dist, requisicoesApiProjetos);
      await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
      const origem = `http://127.0.0.1:${servidor.address().port}`;

      navegador = await abrirNavegador({ channel: 'chrome', headless: true });
      const context = await navegador.newContext({ viewport: { width: 1440, height: 960 } });
      const page = await context.newPage();
      page.on('pageerror', (erro) => erros.push(`[página] ${erro.message}`));
      page.on('console', (mensagem) => {
        if (mensagem.type() === 'error') erros.push(`[console] ${mensagem.text()}`);
      });

      // Beamer com figuras locais + .bib: 6 frames, duas imagens renderizadas.
      await abrirProjetos(page, origem);
      const pastaBeamer = join(CORPUS, 'figuras-legenda-beamer');
      let dialog = await abrirImportacao(page);
      await importar(page, dialog, [
        arquivo(pastaBeamer, 'exemplo-figuras-citacoes.tex'),
        arquivo(pastaBeamer, 'referencias.bib'),
        arquivo(pastaBeamer, 'terra.jpg'),
        arquivo(pastaBeamer, 'lua.jpg'),
      ]);
      let slides = await coletarSlides(page);
      assert.ok(slides.length >= 6, `Beamer precisa dos 6 frames, veio ${slides.length}`);
      assert.match(
        slides.map((slide) => slide.texto).join('\n'),
        /Figuras, Referências e Citações/,
        'o título do Beamer precisa aparecer',
      );
      const beamerImgs = slides.flatMap((slide) => slide.figuras);
      assert.ok(beamerImgs.length >= 2, `esperava 2 imagens do Beamer, veio ${beamerImgs.length}`);
      for (const img of beamerImgs) {
        assert.match(img.src, /^data:image\//, 'imagem do Beamer precisa estar embutida, não vazia');
        assert.deepEqual([img.completa, img.largura > 0], [true, true], `imagem não carregou: ${JSON.stringify(img)}`);
      }

      // Markdown com figuras e legenda: imagens locais embutidas.
      await abrirProjetos(page, origem);
      const pastaMarkdown = join(CORPUS, 'figuras-legenda-markdown');
      dialog = await abrirImportacao(page);
      await importar(page, dialog, [
        arquivo(pastaMarkdown, 'exemplo-figuras-legenda.md'),
        arquivo(pastaMarkdown, 'terra.webp'),
        arquivo(pastaMarkdown, 'lua.jpg'),
      ]);
      slides = await coletarSlides(page);
      assert.ok(slides.length >= 4, `Markdown precisa dos slides separados por ---, veio ${slides.length}`);
      assert.match(
        slides.map((slide) => slide.texto).join('\n'),
        /Figuras com legenda/,
        'o título do Markdown precisa aparecer',
      );
      const mdImgs = slides.flatMap((slide) => slide.figuras);
      assert.ok(mdImgs.length >= 3, `esperava as 3 imagens do Markdown, veio ${mdImgs.length}`);
      for (const img of mdImgs) {
        assert.match(img.src, /^data:image\//, 'imagem do Markdown precisa estar embutida');
        assert.ok(img.largura > 0, `imagem do Markdown não carregou: ${JSON.stringify(img)}`);
      }

      // Reveal com <figure>/<figcaption>: as imagens locais precisam carregar.
      await abrirProjetos(page, origem);
      const pastaReveal = join(CORPUS, 'figuras-legenda-reveal');
      dialog = await abrirImportacao(page);
      await importar(page, dialog, [
        arquivo(pastaReveal, 'apresentacao-reveal-figcaption.html'),
        arquivo(pastaReveal, 'terra.webp'),
        arquivo(pastaReveal, 'lua.jpg'),
      ]);
      slides = await coletarSlides(page);
      assert.ok(slides.length >= 3, `reveal precisa de 3 slides, veio ${slides.length}`);
      const revealImgs = slides.flatMap((slide) => slide.figuras);
      assert.ok(revealImgs.length >= 2, `esperava 2 imagens do reveal, veio ${revealImgs.length}`);
      for (const img of revealImgs) {
        assert.match(img.src, /^data:image\//, 'imagem do reveal precisa estar embutida');
        assert.ok(img.largura > 0, `imagem do reveal não carregou: ${JSON.stringify(img)}`);
      }

      // Beamer com equações: 16 frames e pelo menos uma equação preservada.
      await abrirProjetos(page, origem);
      dialog = await abrirImportacao(page);
      await importar(page, dialog, [arquivo(join(CORPUS, 'fisica-passo-a-passo'), 'exercicios-fisica.tex')]);
      slides = await coletarSlides(page);
      assert.ok(slides.length >= 16, `Beamer de física precisa dos 16 frames, veio ${slides.length}`);
      assert.ok(
        slides.reduce((total, slide) => total + slide.equacoes, 0) >= 1,
        'as equações do Beamer precisam virar blocos de equação',
      );

      // Tabelas em Markdown e em LaTeX.
      await abrirProjetos(page, origem);
      dialog = await abrirImportacao(page);
      await importar(page, dialog, [
        arquivo(join(CORPUS, 'tabelas'), 'tabelas-markdown.md'),
        arquivo(join(CORPUS, 'tabelas'), 'planetas.csv'),
        arquivo(join(CORPUS, 'tabelas'), 'gravidade-planetas.csv'),
      ]);
      slides = await coletarSlides(page);
      assert.ok(slides.reduce((total, slide) => total + slide.tabelas, 0) >= 1, 'tabela Markdown ausente');

      await abrirProjetos(page, origem);
      dialog = await abrirImportacao(page);
      await importar(page, dialog, [arquivo(join(CORPUS, 'tabelas'), 'tabelas.tex')]);
      slides = await coletarSlides(page);
      assert.ok(slides.reduce((total, slide) => total + slide.tabelas, 0) >= 1, 'tabela LaTeX ausente');
      assert.ok(slides.length >= 11, `Beamer de tabelas precisa dos 11 frames, veio ${slides.length}`);

      // Formatos mínimos: PPTX, ODP, IPYNB e reveal.html abrem com o texto.
      for (const [nome, slides] of [
        ['astronomia.pptx', 1],
        ['astronomia.odp', 1],
        ['astronomia.ipynb', 2],
        ['astronomia.reveal.html', 2],
      ]) {
        await abrirProjetos(page, origem);
        dialog = await abrirImportacao(page);
        await importar(page, dialog, [arquivo(MINIMA, nome)]);
        const importados = await coletarSlides(page);
        assert.ok(
          importados.length >= slides,
          `${nome}: esperava ao menos ${slides} slide(s), veio ${importados.length}`,
        );
        assert.match(importados.map((slide) => slide.texto).join('\n'), /O Sistema Solar/, `${nome}: texto ausente`);
      }

      // Nome com acento e espaço.
      await abrirProjetos(page, origem);
      dialog = await abrirImportacao(page);
      const mdAcento = readFileSync(join(pastaMarkdown, 'exemplo-figuras-legenda.md'));
      await importar(page, dialog, [
        {
          name: 'Aula de Física — Óptica (1).md',
          mimeType: 'text/markdown',
          buffer: mdAcento,
        },
        arquivo(pastaMarkdown, 'terra.webp'),
        arquivo(pastaMarkdown, 'lua.jpg'),
      ]);
      slides = await coletarSlides(page);
      assert.match(slides.map((slide) => slide.texto).join('\n'), /Figuras com legenda/, 'nome acentuado falhou');

      // Corrompido, vazio e acima do limite: mensagem clara, sem travar.
      await abrirProjetos(page, origem);
      dialog = await abrirImportacao(page);
      const msgCorrompido = await importarComFalha(page, dialog, [
        {
          name: 'quebrado.pptx',
          mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          buffer: Buffer.from('isto não é um zip'),
        },
      ]);
      assert.match(
        msgCorrompido,
        /ZIP|corromp|inválid|apresentação/i,
        `mensagem fraca para PPTX corrompido: ${msgCorrompido}`,
      );

      await abrirProjetos(page, origem);
      dialog = await abrirImportacao(page);
      const msgVazio = await importarComFalha(page, dialog, [
        { name: 'vazio.md', mimeType: 'text/markdown', buffer: Buffer.alloc(0) },
      ]);
      assert.match(msgVazio, /vazi|slide|apresentação/i, `mensagem fraca para Markdown vazio: ${msgVazio}`);

      await abrirProjetos(page, origem);
      dialog = await abrirImportacao(page);
      const enorme = join(temporario, 'enorme.md');
      await writeFile(enorme, '');
      await truncate(enorme, 240 * 1024 * 1024 + 1);
      const msgEnorme = await importarComFalha(page, dialog, enorme);
      assert.match(
        msgEnorme,
        /240\.0 MB.*limite|limite.*240\.0 MB/i,
        `mensagem fraca para arquivo enorme: ${msgEnorme}`,
      );

      assert.deepEqual(requisicoesApiProjetos, [], 'o modo navegador não pode chamar /api/projetos*');
      assert.deepEqual(erros, [], 'sem erro de página/console');
    } finally {
      await navegador?.close().catch(() => {});
      if (servidor) await new Promise((resolver) => servidor.close(resolver)).catch(() => {});
      await rm(temporario, { recursive: true, force: true });
    }
  },
);
