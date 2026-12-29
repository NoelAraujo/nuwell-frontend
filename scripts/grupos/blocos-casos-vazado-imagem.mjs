// Caso do grupo blocos (veio de scripts/vazado-imagem-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/vazado-imagem-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { zipSync, unzipSync } from 'fflate';
import { abrirPastaDeProjetos } from '../../vite/projetos.ts';
import { parsear } from '../../src/lib/deck/ndjson.ts';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

test('imagem real: decode, upload, leitura cover/foco, cópia, renomeação e pacote', { timeout: 60000 }, async () => {
  const root = await raizDaSessao();
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos/demo/imagens'), { recursive: true });
    const texto =
      [
        { f: 'nuwell/deck/1', v: 3, t: 'Teste vazado' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'TESTE' },
          g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['.']] },
        },
      ]
        .map((x) => JSON.stringify(x))
        .join('\n') + '\n';
    await writeFile(join(root, 'projetos/demo/deck.ndjson'), texto);
    const html = '<!doctype html><html><head><meta charset="utf-8"></head><body>Teste de imagem local</body></html>';
    server = await subirEditor({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { host: '127.0.0.1', port: 0, hmr: false },
      plugins: [
        {
          name: 'vazado-imagem-fixture',
          configureServer(vite) {
            vite.middlewares.use('/vazado-imagem.html', (_req, res) => {
              res.setHeader('Content-Type', 'text/html');
              res.end(html);
            });
          },
        },
      ],
    });
    await server.listen();
    browser = await abrirNavegador({ channel: 'chrome', headless: true });
    const page = await browser.newPage();
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    const externas = [];
    page.on('request', (req) => {
      if (!req.url().startsWith('http://127.0.0.1:') && !req.url().startsWith('blob:')) externas.push(req.url());
    });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/vazado-imagem.html?projeto=demo`);
    const resultado = await page.evaluate(async () => {
      const { criarDadosVazado } = await import('/src/lib/blocos/vazado/modelo.ts');
      const { prepararImagemVazado } = await import('/src/lib/blocos/vazado/assets.ts');
      const { persistirImagemVazado } = await import('/src/lib/blocos/vazado/arquivos.ts');
      const { copiarImagensVazadoNoDeck } = await import('/src/lib/blocos/vazado/copia.ts');
      const { amostrarImagemVazado } = await import('/src/lib/blocos/vazado/amostragem.ts');
      const { medirContrastePixels } = await import('/src/lib/blocos/vazado/contraste.ts');
      const { paraNDJSON } = await import('/src/lib/deck/ndjson.ts');
      // PNG real de duas metades; foco esquerdo/direito deve mudar a luminância.
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 128, 64);
      ctx.fillStyle = '#000000';
      ctx.fillRect(128, 0, 128, 64);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      const asset = await prepararImagemVazado(blob);
      const dados = criarDadosVazado();
      const antes = JSON.stringify(dados);
      const salvo = await persistirImagemVazado('demo', dados, asset, { espelhar: async () => {} });
      const esquerda = await amostrarImagemVazado(salvo.dados.fundo.imagem, 'demo', {
        proporcao: 1,
        foco: { x: 0, y: 0.5 },
      });
      const direita = await amostrarImagemVazado(salvo.dados.fundo.imagem, 'demo', {
        proporcao: 1,
        foco: { x: 1, y: 0.5 },
      });
      const claro = medirContrastePixels(esquerda.pixels, salvo.dados.veu),
        escuro = medirContrastePixels(direita.pixels, salvo.dados.veu);
      let recusouCorrompido = false;
      try {
        await prepararImagemVazado(
          new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' }),
        );
      } catch {
        recusouCorrompido = true;
      }
      // Exercita fallback de SVG (Image) com decode real.
      const bitmapOriginal = window.createImageBitmap;
      let svg;
      try {
        window.createImageBitmap = async () => {
          throw new Error('forçar fallback SVG');
        };
        svg = await prepararImagemVazado(
          new Blob([
            '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><rect width="60" height="40" fill="red"/></svg>',
          ]),
        );
      } finally {
        window.createImageBitmap = bitmapOriginal;
      }
      const deck = {
        titulo: 'Vazado',
        slides: [
          {
            id: 1,
            layout: 'coluna',
            category: 'TESTE',
            number: '01',
            square: false,
            footer: '',
            grid: { colunas: [1], linhas: [1], areas: [['abertura']] },
            blocks: [{ id: 'abertura', type: 'vazado', data: salvo.dados }],
          },
        ],
      };
      const copia = await copiarImagensVazadoNoDeck(deck, 'demo', 'copia', { espelhar: async () => {} });
      // Usa a forma explícita da API para verificar reescrita ao renomear.
      const d = copia.slides[0].blocks[0].data;
      d.fundo.imagem = d.fundo.imagem.replace('imagens/', '/api/projetos/copia/imagens/');
      const resposta = await fetch('/api/projetos/copia', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ texto: paraNDJSON(copia), revisao: null }),
      });
      if (!resposta.ok) throw new Error('Falha ao gravar deck temporário');
      return {
        arquivo: salvo.arquivo,
        arquivoCopia: d.fundo.imagem.split('/').at(-1),
        claro,
        escuro,
        largura: esquerda.largura,
        altura: esquerda.altura,
        svg: [svg.largura, svg.altura],
        recusouCorrompido,
        originalIntacto: antes === JSON.stringify(dados),
      };
    });
    assert.equal(resultado.originalIntacto, true);
    assert.equal(resultado.recusouCorrompido, true);
    assert.deepEqual(resultado.svg, [60, 40]);
    assert.deepEqual([resultado.largura, resultado.altura], [128, 128]);
    assert.ok(resultado.claro.razao > 7);
    assert.equal(resultado.escuro.razao, 1);
    assert.equal(resultado.claro.estimativa, true);
    assert.deepEqual(externas, []);
    assert.deepEqual(erros, []);
    const original = await readFile(join(root, 'projetos/demo/imagens', resultado.arquivo));
    assert.ok(original.equals(await readFile(join(root, 'projetos/copia/imagens', resultado.arquivoCopia))));
    const api = abrirPastaDeProjetos(root);
    const renomeado = await api.renomear('copia', 'renomeado');
    assert.equal(renomeado.status, 200);
    assert.ok(renomeado.texto.includes('/api/projetos/renomeado/imagens/'));
    assert.equal(parsear(renomeado.texto).ok, true);
    const pacote = zipSync({
      'deck.ndjson': await readFile(join(root, 'projetos/renomeado/deck.ndjson')),
      [`imagens/${resultado.arquivoCopia}`]: await readFile(
        join(root, 'projetos/renomeado/imagens', resultado.arquivoCopia),
      ),
    });
    const extraido = unzipSync(pacote);
    assert.ok(Buffer.from(extraido[`imagens/${resultado.arquivoCopia}`]).equals(original));
    assert.equal(parsear(new TextDecoder().decode(extraido['deck.ndjson'])).ok, true);
    // Restaura o diretório temporário com o mesmo nome e consulta o asset pela API.
    // Não há exportador de projeto na interface; aqui se verifica o pacote do diretório.
    await rm(join(root, 'projetos/renomeado'), { recursive: true });
    await mkdir(join(root, 'projetos/renomeado/imagens'), { recursive: true });
    await writeFile(join(root, 'projetos/renomeado/deck.ndjson'), extraido['deck.ndjson']);
    await writeFile(
      join(root, 'projetos/renomeado/imagens', resultado.arquivoCopia),
      extraido[`imagens/${resultado.arquivoCopia}`],
    );
    const bytesRestaurados = await page.evaluate(async (arquivo) => {
      const r = await fetch(`/api/projetos/renomeado/imagens/${arquivo}`);
      if (!r.ok) throw new Error('Asset restaurado indisponível');
      return Array.from(new Uint8Array(await r.arrayBuffer()));
    }, resultado.arquivoCopia);
    assert.ok(Buffer.from(bytesRestaurados).equals(original));
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
