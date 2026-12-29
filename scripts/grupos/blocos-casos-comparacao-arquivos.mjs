// Caso do grupo blocos (veio de scripts/comparacao-arquivos-browser.test.mjs).
// MEMÓRIA: não remover este import. Use npm test -- scripts/comparacao-arquivos-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { criarDadosComparacao } from '../../src/lib/blocos/comparacao/modelo.ts';
import { paraNDJSON, abrir } from '../../src/lib/deck/ndjson.ts';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

test(
  'comparação: raster real, API, falha/retry, cancelamento e reabertura em projeto temporário',
  { timeout: 90000 },
  async () => {
    const root = await raizDaSessao();
    const previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      await mkdir(join(root, 'projetos', 'demo', 'imagens'), { recursive: true });
      const data = criarDadosComparacao();
      data.inicial.imagem = 'imagens/anterior.png';
      data.anotacoes = [
        { id: 'escamas', camada: 'inicial', texto: 'Escamas', ponto: { x: 0.4, y: 0.6 }, caixa: { x: 0.3, y: 0.8 } },
      ];
      const deck = {
        titulo: 'Comparação',
        slides: [
          {
            id: 1,
            layout: 'coluna',
            square: false,
            category: 'BIOLOGIA',
            number: '01',
            footer: '',
            blocks: [{ id: 'comparacao', type: 'comparacao', data }],
            grid: { colunas: [1], linhas: [1], areas: [['comparacao']] },
          },
        ],
      };
      const text = paraNDJSON(deck);
      await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), text);
      await writeFile(join(root, 'projetos', 'demo', 'imagens', 'anterior.png'), 'original preservado');
      server = await subirEditor({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        plugins: [
          {
            name: 'comparacao-fixture',
            configureServer(vite) {
              vite.middlewares.use('/__comparacao_arquivos__', (_req, res) => {
                res.setHeader('content-type', 'text/html');
                res.end(
                  '<!doctype html><html lang="pt-BR"><title>Teste de arquivos de comparação</title><body>Teste temporário</body></html>',
                );
              });
            },
          },
        ],
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      const base = `http://127.0.0.1:${server.httpServer.address().port}`;
      browser = await abrirNavegador({ channel: 'chrome', headless: true });
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`${base}/__comparacao_arquivos__?projeto=demo`);
      const prepared = await page.evaluate(async (data) => {
        const api = await import('/src/lib/blocos/comparacao/arquivos.ts');
        const canvas = document.createElement('canvas');
        canvas.width = 120;
        canvas.height = 60;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#549b8b';
        ctx.fillRect(0, 0, 120, 60);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        const imagem = await api.prepararImagemComparacao(blob);
        for (const mime of ['image/jpeg', 'image/webp']) {
          const encoded = await new Promise((resolve) => canvas.toBlob(resolve, mime));
          const prepared = await api.prepararImagemComparacao(encoded);
          if (prepared.tipo !== mime) throw Error('Tipo real divergente');
        }
        window.fixture = { api, imagem, data };
        const messages = [];
        for (const file of [
          new Blob(['<svg/>'], { type: 'image/svg+xml' }),
          new Blob([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)], { type: 'image/png' }),
        ]) {
          try {
            await api.prepararImagemComparacao(file);
            throw Error('Arquivo inválido aceito');
          } catch (e) {
            messages.push(e.message);
          }
        }
        canvas.width = 8193;
        canvas.height = 1;
        const wide = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        try {
          await api.prepararImagemComparacao(wide);
          throw Error('Dimensão inválida aceita');
        } catch (e) {
          messages.push(e.message);
        }
        return { largura: imagem.largura, altura: imagem.altura, messages };
      }, data);
      assert.deepEqual([prepared.largura, prepared.altura], [120, 60]);
      assert.match(prepared.messages[0], /raster/);
      assert.match(prepared.messages[1], /decodificar/);
      assert.match(prepared.messages[2], /8192 pixels/);
      assert.deepEqual(
        await readdir(join(root, 'projetos', 'demo', 'imagens')),
        ['anterior.png'],
        'preparar/cancelar ainda não grava',
      );
      // A segunda transferência falha, sem alterar o modelo nem o arquivo antigo.
      let uploads = 0;
      await page.route('**/api/projetos/demo/imagens/*', async (route) => {
        if (route.request().method() === 'PUT' && ++uploads === 2) {
          await route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({ erro: 'Falha simulada' }),
          });
          return;
        }
        await route.continue();
      });
      const failure = await page.evaluate(async () => {
        const f = window.fixture;
        try {
          await f.api.persistirTrocasComparacao('demo', f.data, [
            { lado: 'inicial', imagem: f.imagem, anotacoes: 'preservar' },
            { lado: 'revelada', imagem: f.imagem },
          ]);
          return null;
        } catch (e) {
          return { message: e.message, arquivos: e.arquivosGravados, data: f.data };
        }
      });
      assert.match(failure.message, /referências anteriores/);
      assert.equal(failure.arquivos.length, 1);
      assert.deepEqual(failure.data, data);
      assert.equal(
        await readFile(join(root, 'projetos', 'demo', 'imagens', 'anterior.png'), 'utf8'),
        'original preservado',
      );
      assert.equal(await readFile(join(root, 'projetos', 'demo', 'deck.ndjson'), 'utf8'), text);
      await page.unroute('**/api/projetos/demo/imagens/*');
      const result = await page.evaluate(async () => {
        const f = window.fixture;
        return f.api.persistirTrocasComparacao('demo', f.data, [
          { lado: 'inicial', imagem: f.imagem, anotacoes: 'remover' },
          { lado: 'revelada', imagem: f.imagem },
        ]);
      });
      assert.equal(result.arquivos.length, 2);
      assert.deepEqual(result.dados.anotacoes, []);
      for (const lado of ['inicial', 'revelada']) {
        const response = await fetch(`${base}/api/projetos/demo/${result.dados[lado].imagem}`);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('content-type'), 'image/png');
        assert.ok((await response.arrayBuffer()).byteLength > 8);
      }
      deck.slides[0].blocks[0].data = result.dados;
      const current = await (await fetch(`${base}/api/projetos/demo`)).json();
      const saved = await fetch(`${base}/api/projetos/demo`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ texto: paraNDJSON(deck), revisao: current.revisao }),
      });
      assert.equal(saved.status, 200);
      const reopened = abrir(await readFile(join(root, 'projetos', 'demo', 'deck.ndjson'), 'utf8'));
      assert.equal(reopened.ok, true, reopened.erro);
      assert.deepEqual(reopened.deck.slides[0].blocks[0].data, result.dados);
      // O helper legado de salvar cópia também precisa transferir referências relativas.
      const copied = await page.evaluate(
        async (input) => window.fixture.api.copiarImagensComparacaoNoDeck(input, 'demo', 'copiada'),
        deck,
      );
      for (const side of ['inicial', 'revelada']) {
        assert.notEqual(copied.slides[0].blocks[0].data[side].imagem, deck.slides[0].blocks[0].data[side].imagem);
        const response = await fetch(`${base}/api/projetos/copiada/${copied.slides[0].blocks[0].data[side].imagem}`);
        assert.equal(response.status, 200);
      }
      // O teto exato de 20 MiB também é aceito pelo endpoint real.
      const exact = await page.evaluate(async () => {
        const f = window.fixture;
        const limit = f.api.LIMITES_IMAGEM_COMPARACAO.bytes;
        const blob = new Blob([f.imagem.blob, new Uint8Array(limit - f.imagem.blob.size)], { type: 'image/png' });
        const prepared = await f.api.prepararImagemComparacao(blob);
        return f.api.persistirTrocasComparacao('demo', f.data, [
          { lado: 'inicial', imagem: prepared, anotacoes: 'preservar' },
        ]);
      });
      assert.equal(
        (await readFile(join(root, 'projetos', 'demo', 'imagens', exact.arquivos[0]))).byteLength,
        20 * 1024 * 1024,
      );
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
