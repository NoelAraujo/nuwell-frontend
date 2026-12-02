// MEMÓRIA: não remover este import. Execute via npm test -- scripts/pasta-local-pacote-agente-browser.test.mjs.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test(
  'pasta do computador recebe deck.ndjson e o pacote do agente, sem sobrescrever o que já existe',
  {
    timeout: 90000,
  },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-pasta-pacote-'));
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await browser.newPage();
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/projetos`, { waitUntil: 'networkidle' });
      const resultado = await page.evaluate(async () => {
        const { pastaLocal } = await import('/src/lib/projetos/pastaLocal.svelte.ts');
        // Pasta falsa em memória, com a mesma forma da File System Access API.
        const dir = (arquivos = new Map(), subs = new Map()) => ({
          arquivos,
          subs,
          name: 'raiz',
          async getFileHandle(nome, op) {
            if (!arquivos.has(nome)) {
              if (!op?.create) throw new DOMException('não existe', 'NotFoundError');
              arquivos.set(nome, '');
            }
            return {
              async createWritable() {
                return {
                  async write(d) {
                    arquivos.set(nome, d);
                  },
                  async close() {},
                };
              },
            };
          },
          async getDirectoryHandle(nome, op) {
            if (!subs.has(nome)) {
              if (!op?.create) throw new DOMException('não existe', 'NotFoundError');
              subs.set(nome, dir());
            }
            return subs.get(nome);
          },
        });
        const raiz = dir();
        const existente = dir(new Map([['AGENTS.md', 'EDITADO PELO USUARIO']]));
        raiz.subs.set('demo', existente);
        pastaLocal.handle = raiz;
        pastaLocal.permissaoConcedida = true;
        await pastaLocal.espelharDeck('demo', '{"f":"nuwell/deck/1"}\n');
        await pastaLocal.espelharDeck('novo', '{"f":"nuwell/deck/1"}\n');
        // Imagem local (`data:`) vira arquivo em imagens/ e o deck do disco guarda só a referência.
        const base64 = btoa(String.fromCharCode(...new Uint8Array(3000).map((_, i) => (i * 7) % 251)));
        const dataUrl = `data:image/png;base64,${base64}`;
        await pastaLocal.espelharDeck('comfoto', `{"i":"f","T":"figura","d":{"imagem":"${dataUrl}"}}\n`);
        const comfoto = raiz.subs.get('comfoto');
        const lista = (d) => Object.fromEntries([...d.arquivos].map(([k, v]) => [k, v.length]));
        return {
          demo: lista(raiz.subs.get('demo')),
          novo: lista(raiz.subs.get('novo')),
          agentsNovo: raiz.subs.get('novo').arquivos.get('AGENTS.md').slice(0, 40),
          agentsDemo: raiz.subs.get('demo').arquivos.get('AGENTS.md'),
          pyNovo: raiz.subs.get('novo').arquivos.get('nuwell.py').slice(0, 20),
          deckComFoto: comfoto.arquivos.get('deck.ndjson'),
          arquivosDeImagem: [...(comfoto.subs.get('imagens')?.arquivos.keys() ?? [])],
          tamanhoDaImagem: [...(comfoto.subs.get('imagens')?.arquivos.values() ?? [])].map((b) => b.size),
          original: dataUrl.length,
        };
      });
      for (const projeto of ['novo', 'demo']) {
        for (const arquivo of ['deck.ndjson', 'AGENTS.md', 'SKILL.md', 'nuwell.py', 'deck.schema.json']) {
          assert.ok(resultado[projeto][arquivo] > 0, `${projeto}/${arquivo} foi gravado`);
        }
      }
      assert.match(resultado.agentsNovo, /Editar esta apresentação Nuwell/);
      assert.equal(resultado.agentsDemo, 'EDITADO PELO USUARIO', 'arquivo existente não é sobrescrito');
      assert.match(resultado.pyNovo, /^#!|"""|import/);
      assert.equal(resultado.arquivosDeImagem.length, 1, 'a imagem foi gravada em imagens/');
      assert.match(resultado.arquivosDeImagem[0], /^[0-9a-f]{16}\.png$/);
      assert.equal(resultado.tamanhoDaImagem[0], 3000, 'o arquivo tem os bytes originais');
      assert.ok(!resultado.deckComFoto.includes('base64'), 'o deck do disco não carrega o base64');
      assert.ok(
        resultado.deckComFoto.includes(`imagens/${resultado.arquivosDeImagem[0]}`),
        'o deck aponta para o arquivo',
      );
    } finally {
      await browser?.close();
      await server?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
    }
  },
);
