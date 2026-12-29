// Caso do grupo blocos (veio de scripts/vazado-imagem-modo-navegador-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/vazado-imagem-modo-navegador-browser.test.mjs.
// Site publicado: não há /api/projetos; a imagem do vazado vem do banco do navegador.
import '../exigir-limite-memoria.mjs';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

test(
  'vazado, timeline e dispositivo mostram imagens/x lida do banco do navegador (sem rota /api)',
  { timeout: 90000 },
  async () => {
    const root = await raizDaSessao();
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      await mkdir(join(root, 'projetos'), { recursive: true });
      server = await subirEditor({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { host: '127.0.0.1', port: 0, hmr: false },
        plugins: [
          {
            name: 'fixture',
            configureServer(vite) {
              vite.middlewares.use('/vazado-nav.html', async (_req, res) => {
                res.setHeader('Content-Type', 'text/html');
                res.end(
                  await vite.transformIndexHtml(
                    '/vazado-nav.html',
                    `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="host" style="width:1280px;height:720px"></div>
<script type="module">
import { mount } from 'svelte';
import Timeline from '/src/lib/blocos/timeline/Timeline.svelte';
import Dispositivo from '/src/lib/blocos/dispositivo/Dispositivo.svelte';
import { criarDadosTimeline } from '/src/lib/blocos/timeline/modelo.ts';
import { criarDadosDispositivo } from '/src/lib/blocos/dispositivo/modelo.ts';
import Vazado from '/src/lib/blocos/vazado/Vazado.svelte';
import { criarDadosVazado } from '/src/lib/blocos/vazado/modelo.ts';
import { modoArmazenamento } from '/src/lib/projetos/modoArmazenamento.svelte.ts';
import { bancoNavegador } from '/src/lib/projetos/bancoNavegador.ts';
window.montar = async (tipo) => {
  modoArmazenamento.definirModo('navegador');
  const c = document.createElement('canvas');
  c.width = 64; c.height = 36;
  c.getContext('2d').fillRect(0, 0, 64, 36);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
  await bancoNavegador.gravarImagem('demo', 'cavaleiro-mu.png', blob);
  const target = document.querySelector('#host');
  target.replaceChildren();
  const ref = 'imagens/cavaleiro-mu.png';
  if (tipo === 'vazado') {
    const dados = criarDadosVazado();
    dados.fundo.tipo = 'imagem';
    dados.fundo.imagem = ref;
    dados.texto = 'MU';
    mount(Vazado, { target, props: { dados, projeto: 'demo' } });
  } else if (tipo === 'timeline') {
    const dados = criarDadosTimeline();
    dados.eventos[0] = { ...dados.eventos[0], imagem: ref };
    mount(Timeline, { target, props: { dados, projeto: 'demo' } });
  } else {
    const dados = criarDadosDispositivo();
    dados.poster = { imagem: ref, proporcao: 1280 / 720 };
    mount(Dispositivo, { target, props: { dados, projeto: 'demo', estatico: true } });
  }
};
window.pronto = true;
</script></body></html>`,
                  ),
                );
              });
            },
          },
        ],
      });
      await server.listen();
      browser = await abrirNavegador({ channel: 'chrome', headless: true });
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/vazado-nav.html`);
      await page.waitForFunction(() => window.pronto === true);
      for (const [tipo, seletor] of [
        ['vazado', 'img.vazado-imagem'],
        ['timeline', '.detalhe img'],
        ['dispositivo', 'img.device-poster'],
      ]) {
        const r = await page.evaluate(
          async ([tipo, seletor]) => {
            await window.montar(tipo);
            for (let i = 0; i < 50; i++) {
              const img = document.querySelector(seletor);
              if (img?.complete && img.naturalWidth > 0) return { ok: true, src: img.src.slice(0, 5) };
              await new Promise((ok) => setTimeout(ok, 100));
            }
            return { ok: false, html: document.querySelector('#host').innerHTML.slice(0, 300) };
          },
          [tipo, seletor],
        );
        assert.equal(r.ok, true, tipo + ' ' + JSON.stringify(r));
        assert.equal(r.src, 'blob:', tipo);
      }
    } finally {
      await browser?.close();
      await server?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
      await rm(root, { recursive: true, force: true });
    }
  },
);
