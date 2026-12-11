// MEMÓRIA: não remover este import. Execute via npm test -- scripts/pdf-download-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const executar = promisify(execFile);

/** Três slides (foto, código longo e um oculto) num slide de 1280×800. Devolve quantos são visíveis. */
function montarSlides(page) {
  return page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    editor.slideWidthPx = 1280;
    editor.slideHeightPx = 800;
    const foto = (await import('/src/assets/img/terra-nasa.webp?url')).default;
    const slide = (id, block, hidden = false) => ({
      id,
      layout: 'center',
      square: false,
      category: '',
      number: '',
      footer: '',
      hidden,
      blocks: [block],
      grid: { base: 'coluna', colunas: [1], linhas: [1], areas: [[block.id]] },
    });
    editor.slides = [
      slide(101, {
        id: 'foto',
        type: 'figura',
        data: { tipo: 'imagem', imagem: foto, alt: 'Vista urbana', legenda: 'Legenda da imagem' },
      }),
      slide(102, {
        id: 'codigo',
        type: 'codigo',
        data: {
          linguagem: 'javascript',
          titulo: 'Exemplo de código',
          numeracao: true,
          quebraDeLinha: true,
          codigo: `const texto = "${'texto '.repeat(42)}FINAL_DA_LINHA";`,
        },
      }),
      slide(103, { id: 'oculto', type: 'texto', data: { texto: 'SLIDE_OCULTO' } }, true),
    ];
    return editor.slides.filter((slide) => !slide.hidden).length;
  });
}

test('Gerar PDF baixa o mesmo conteúdo que a impressão Chromium', { timeout: 100_000 }, async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'nuwell-pdf-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = pasta;
  let vite;
  let browser;
  try {
    vite = await createServer({ logLevel: 'error', cacheDir: join(pasta, '.vite'), server: { port: 0, hmr: false } });
    await vite.listen();
    browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
      window.print = () => {
        throw new Error('O diálogo de impressão foi chamado');
      };
    });
    await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/?tela=editor`);
    await page.locator('#main-preview').waitFor();
    const total = await montarSlides(page);
    assert.ok(total > 1);
    const antigo = join(pasta, 'impressao.pdf');
    const novo = join(pasta, 'download.pdf');
    let referencia;
    await page.route('**/api/pdf', async (route) => {
      if (route.request().postData() === '{}') return route.continue();
      referencia = (async () => {
        const style = await page.addStyleTag({ content: '@page { size: 338.67mm 211.67mm; margin: 0; }' });
        try {
          await page.pdf({ path: antigo, preferCSSPageSize: true, printBackground: true });
        } finally {
          await style.evaluate((node) => node.remove());
          await route.continue();
        }
      })();
    });
    await page.locator('#file-menu-trigger').click();
    const downloadPendente = page.waitForEvent('download');
    await page.locator('#export-pdf-trigger').click();
    const download = await downloadPendente;
    await referencia;
    assert.match(download.suggestedFilename(), /\.pdf$/);
    await download.saveAs(novo);
    const { stdout: info } = await executar('pdfinfo', [novo]);
    assert.match(info, new RegExp(`Pages:\\s+${total}\\b`));
    assert.match(info, /Page size:\s+9[56]\d(?:\.\d+)? x 60\d(?:\.\d+)? pts/);
    const texto = async (arquivo) => (await executar('pdftotext', ['-layout', arquivo, '-'])).stdout;
    const textoNovo = await texto(novo);
    assert.equal(textoNovo, await texto(antigo));
    assert.match(textoNovo, /Exemplo de código/);
    const { stdout: imagens } = await executar('pdfimages', ['-list', novo]);
    assert.match(imagens, /^\s*1\s+0\s+image\s/m);
    assert.match(textoNovo, /FINAL_DA_LINHA/, 'a linha longa não é cortada');
    assert.doesNotMatch(textoNovo, /SLIDE_OCULTO/);
    await executar('pdftoppm', ['-r', '96', '-png', antigo, join(pasta, 'antes')]);
    await executar('pdftoppm', ['-r', '96', '-png', novo, join(pasta, 'depois')]);
    for (let numero = 1; numero <= total; numero++) {
      const antes = await readFile(join(pasta, `antes-${numero}.png`));
      const depois = await readFile(join(pasta, `depois-${numero}.png`));
      assert.ok(antes.equals(depois), `renderização da página ${numero} difere da impressão`);
    }
  } finally {
    await browser?.close();
    await vite?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(pasta, { recursive: true, force: true });
  }
});

/**
 * Tons de cinza de cada página (PGM binário do pdftoppm, sem decodificar PNG), em média por blocos
 * de 6×6 px: a suavização das letras (texto vetorial × texto em imagem) se cancela; um bloco fora do
 * lugar não.
 */
async function paginasCinza(arquivo, prefixo) {
  const BLOCO = 6;
  await executar('pdftoppm', ['-r', '48', '-gray', arquivo, prefixo]);
  const { stdout } = await executar('sh', ['-c', `ls ${prefixo}-*.pgm`]);
  const paginas = [];
  for (const nome of stdout.trim().split('\n').sort()) {
    const dados = await readFile(nome);
    const cabecalho = dados.toString('latin1', 0, 64).match(/^P5\s+(\d+)\s+(\d+)\s+255\s/);
    const [largura, altura] = [+cabecalho[1], +cabecalho[2]];
    const pixels = dados.subarray(cabecalho[0].length);
    const [l, a] = [Math.floor(largura / BLOCO), Math.floor(altura / BLOCO)];
    const medias = new Float64Array(l * a);
    for (let y = 0; y < a * BLOCO; y++) {
      for (let x = 0; x < l * BLOCO; x++)
        medias[Math.floor(y / BLOCO) * l + Math.floor(x / BLOCO)] += pixels[y * largura + x];
    }
    for (let i = 0; i < medias.length; i++) medias[i] /= BLOCO * BLOCO;
    paginas.push({ largura: l, altura: a, pixels: medias });
  }
  return paginas;
}

test(
  'Sem servidor de PDF, o navegador desenha os slides e o arquivo baixa sem abrir a impressão',
  { timeout: 100_000 },
  async () => {
    const pasta = await mkdtemp(join(tmpdir(), 'nuwell-pdf-nav-'));
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = pasta;
    let vite;
    let browser;
    try {
      vite = await createServer({ logLevel: 'error', cacheDir: join(pasta, '.vite'), server: { port: 0, hmr: false } });
      await vite.listen();
      browser = await chromium.launch({ channel: 'chrome' });
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.addInitScript(() => {
        window.print = () => {
          throw new Error('O diálogo de impressão foi chamado');
        };
      });
      await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/?tela=editor`);
      await page.locator('#main-preview').waitFor();
      const total = await montarSlides(page);
      const impressao = join(pasta, 'impressao.pdf');
      const baixado = join(pasta, 'navegador.pdf');
      let referencia;
      let enviosDoDeck = 0;
      // Como no site publicado: `/api/pdf` não existe (405). Na pergunta, as páginas já estão
      // montadas: é a hora de tirar a impressão do Chromium para comparar.
      await page.route('**/api/pdf', async (route) => {
        if (route.request().postData() !== '{}') enviosDoDeck++;
        referencia ??= (async () => {
          const style = await page.addStyleTag({ content: '@page { size: 338.67mm 211.67mm; margin: 0; }' });
          try {
            await page.pdf({ path: impressao, preferCSSPageSize: true, printBackground: true });
          } finally {
            await style.evaluate((node) => node.remove());
          }
        })();
        await referencia;
        await route.fulfill({ status: 405 });
      });
      await page.locator('#file-menu-trigger').click();
      const downloadPendente = page.waitForEvent('download');
      await page.locator('#export-pdf-trigger').click();
      await page
        .getByRole('status')
        .filter({ hasText: /Gerando PDF|Preparando/ })
        .first()
        .waitFor();
      const download = await downloadPendente;
      assert.match(download.suggestedFilename(), /\.pdf$/);
      await download.saveAs(baixado);
      assert.equal(enviosDoDeck, 0, 'sem servidor, o deck não é enviado');

      const { stdout: info } = await executar('pdfinfo', [baixado]);
      assert.match(info, new RegExp(`Pages:\\s+${total}\\b`));
      assert.match(info, /Page size:\s+960 x 600 pts/);
      const { stdout: imagens } = await executar('pdfimages', ['-list', baixado]);
      assert.equal((imagens.match(/\bjpeg\b/g) ?? []).length, total, 'uma imagem por página');

      // Cada página parecida com a impressão. Medido: 1,8 (código) e 3,3 (foto); o mesmo texto 2 px
      // abaixo já passa de 3,6.
      const antes = await paginasCinza(impressao, join(pasta, 'antes'));
      const depois = await paginasCinza(baixado, join(pasta, 'depois'));
      assert.equal(depois.length, antes.length);
      for (const [i, pagina] of depois.entries()) {
        const base = antes[i];
        assert.equal(`${pagina.largura}x${pagina.altura}`, `${base.largura}x${base.altura}`);
        let soma = 0;
        for (let p = 0; p < base.pixels.length; p++) soma += Math.abs(base.pixels[p] - pagina.pixels[p]);
        const media = soma / base.pixels.length;
        assert.ok(media < 4, `página ${i + 1} difere da impressão (diferença média ${media.toFixed(2)})`);
      }
      assert.equal(
        await page
          .getByRole('status')
          .filter({ hasText: /Gerando PDF/ })
          .count(),
        0,
        'o aviso some no fim',
      );
    } finally {
      await browser?.close();
      await vite?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
      await rm(pasta, { recursive: true, force: true });
    }
  },
);
