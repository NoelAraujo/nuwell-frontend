// MEMÓRIA: não remover este import. Execute via npm test -- scripts/mermaid-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('../', import.meta.url).pathname;
// Verificação de ausência: a página sem bloco Mermaid não pode buscar a biblioteca.
// A pausa é a janela em que uma carga sob demanda atrasada apareceria.
const ESPERA_CARGA_OCIOSA_MS = 700;
const base = `.mermaid-browser-${process.pid}`;
const fixtureComMermaid = `${base}-com`;
const fixtureSemMermaid = `${base}-sem`;
let server;
let browser;

const links = await (async () => {
  const { readFile } = await import('node:fs/promises');
  return (await readFile(`${root}index.html`, 'utf8')).match(/<link[^>]+>/g).join('\n');
})();

const slide = (id, blocks) => ({
  id,
  layout: 'coluna',
  square: false,
  category: `Mermaid ${id}`,
  number: String(id).padStart(2, '0'),
  footer: '',
  blocks,
  grid: { colunas: [1], linhas: blocks.map(() => 1), areas: blocks.map((bloco) => [bloco.id]), rolagem: true },
});

const blocos = [
  {
    id: 'fluxo',
    type: 'figura',
    data: {
      tipo: 'imagem',
      imagem: '',
      alt: 'Fluxograma',
      legenda: '',
      mermaid: 'flowchart TD\n  A[Início] --> B[Fim]',
    },
  },
  {
    id: 'sequencia',
    type: 'figura',
    data: {
      tipo: 'imagem',
      imagem: '',
      alt: 'Sequência',
      legenda: '',
      mermaid: 'sequenceDiagram\n  participant A as Ana\n  participant B as Bruno\n  A->>B: oi',
    },
  },
  {
    id: 'classe',
    type: 'figura',
    data: {
      tipo: 'imagem',
      imagem: '',
      alt: 'Classes',
      legenda: '',
      mermaid: 'classDiagram\n  class Animal {\n    +String nome\n  }',
    },
  },
  {
    id: 'hostil',
    type: 'figura',
    data: {
      tipo: 'imagem',
      imagem: '',
      alt: 'Hostil',
      legenda: '',
      mermaid: 'flowchart TD\n  A["<img src=x onerror=alert(1)>"] --> B[Seguro]\n  click A "javascript:alert(1)"',
    },
  },
  {
    id: 'init-hostil',
    type: 'figura',
    data: {
      tipo: 'imagem',
      imagem: '',
      alt: 'Init hostil',
      legenda: '',
      mermaid:
        '%%{init: {"securityLevel": "loose", "htmlLabels": true}}%%\nflowchart TD\n  A["<b>HTML</b>"] --> B\n  click A "javascript:alert(1)"',
    },
  },
];

const blocoQuebrado = {
  id: 'quebrado',
  type: 'figura',
  data: { tipo: 'imagem', imagem: '', alt: 'Quebrado', legenda: '', mermaid: 'flowchart TD\n  A[Início -->' },
};

const deck = { titulo: 'Teste Mermaid', slides: [slide(1, blocos), slide(2, [blocoQuebrado])] };
const deckSemMermaid = {
  titulo: 'Sem Mermaid',
  slides: [slide(1, [{ id: 'texto', type: 'texto', data: { texto: 'Sem diagrama' } }])],
};

function fixture(corpo) {
  return `<script lang="ts">
  import DeckSlide from '/src/lib/components/DeckSlide.svelte';
  import { prepararFigurasParaExportacao } from '/src/lib/tikz/exportacao';
  const slides = ${JSON.stringify(corpo.slides)};
  function exportar() {
    document.body.dataset.exportacao = 'iniciando';
    void prepararFigurasParaExportacao(document.getElementById('stage'), 20000)
      .then(() => { document.body.dataset.exportacao = 'ok'; })
      .catch(erro => { document.body.dataset.exportacao = 'erro:' + (erro instanceof Error ? erro.message : String(erro)); });
  }
</script>
<div id="stage"><DeckSlide slide={slides[0]} slidesDaTimeline={slides} skeleton={false} /></div>
<div id="presentation"><DeckSlide slide={slides[0]} slidesDaTimeline={slides} presentation={{ active: true, mode: 'static', step: 0, granularity: { text: 'block', code: 'block', list: 'block', table: 'block' } }} skeleton={false} /></div>
<div id="thumbnail"><DeckSlide slide={slides[0]} slidesDaTimeline={slides} skeleton={false} ariaHidden unlabelled imageLoading="lazy" /></div>
{#if slides[1]}<div id="broken"><DeckSlide slide={slides[1]} slidesDaTimeline={slides} skeleton={false} /></div>{/if}
<button id="exportar" type="button" onclick={exportar}>Exportar</button>

<style>
  #stage, #presentation, #broken { width: 900px; }
  #thumbnail { width: 320px; }
</style>`;
}

async function escrever(nome, corpo) {
  await writeFile(`${root}${nome}.svelte`, fixture(corpo));
  await writeFile(
    `${root}${nome}.html`,
    `<!doctype html><html><head>${links}</head><body><main></main><script type="module">import{mount}from'svelte';import Fixture from './${nome}.svelte';mount(Fixture,{target:document.querySelector('main')})</script></body></html>`,
  );
}

function urlsMermaid(urls) {
  return urls.filter((url) =>
    /\/src\/lib\/mermaid\/|node_modules\/\.vite\/deps\/mermaid|@mermaid-js|mermaid\.esm|mermaid\.js/.test(url),
  );
}

test(
  'Mermaid no navegador: flowchart/sequence/class reais, erro isolado e carga sob demanda',
  { timeout: 240_000 },
  async () => {
    try {
      await escrever(fixtureComMermaid, deck);
      await escrever(fixtureSemMermaid, deckSemMermaid);
      server = await createServer({
        root,
        server: { port: 0, strictPort: false, host: '127.0.0.1' },
        clearScreen: false,
      });
      await server.listen();
      browser = await chromium.launch({
        headless: true,
        executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
      });
      const origem = `http://127.0.0.1:${server.httpServer.address().port}`;

      // 1) Sem bloco Mermaid: o bundle/módulo inicial não pode baixar a biblioteca.
      const paginaSem = await browser.newPage();
      const requisicoesSem = [];
      const errosSem = [];
      paginaSem.on('request', (requisicao) => requisicoesSem.push(requisicao.url()));
      paginaSem.on('pageerror', (erro) => errosSem.push(erro.message));
      paginaSem.on('console', (mensagem) => {
        if (mensagem.type() === 'error') errosSem.push(`console: ${mensagem.text()}`);
      });
      await paginaSem.goto(`${origem}/${fixtureSemMermaid}.html`);
      try {
        await paginaSem.waitForSelector('#stage .deck-slide');
      } catch (erro) {
        console.log(JSON.stringify({ errosSem, requisicoesSem: requisicoesSem.slice(-12) }, null, 2));
        throw erro;
      }
      await paginaSem.waitForTimeout(ESPERA_CARGA_OCIOSA_MS);
      assert.deepEqual(urlsMermaid(requisicoesSem), [], 'o módulo inicial não pode carregar Mermaid');
      assert.deepEqual(errosSem, []);
      await paginaSem.close();

      // 2) Com Mermaid: flowchart, sequence, class, hostil (click/HTML) e init loose no mesmo deck.
      const pagina = await browser.newPage({ viewport: { width: 1200, height: 2400 } });
      const requisicoes = [];
      const erros = [];
      pagina.on('request', (requisicao) => requisicoes.push(requisicao.url()));
      pagina.on('pageerror', (erro) => erros.push(erro.message));
      await pagina.goto(`${origem}/${fixtureComMermaid}.html`);
      await pagina.waitForFunction(
        () => document.querySelectorAll('#stage .mermaid-figure[data-state="ready"]').length === 5,
        null,
        { timeout: 30_000 },
      );
      await pagina.waitForFunction(
        () => document.querySelectorAll('#presentation .mermaid-figure[data-state="ready"]').length === 5,
        null,
        { timeout: 30_000 },
      );
      await pagina.waitForFunction(
        () => document.querySelectorAll('#thumbnail .mermaid-figure[data-state="ready"]').length === 5,
        null,
        { timeout: 30_000 },
      );
      await pagina.waitForSelector('#broken .mermaid-figure[data-state="error"] .mermaid-figure__error', {
        timeout: 30_000,
      });

      const info = await pagina.evaluate(() => {
        const ler = (seletor) => {
          const figura = document.querySelector(seletor);
          const svg = figura?.querySelector('svg');
          const semEstilo = svg?.cloneNode(true);
          semEstilo?.querySelectorAll('style').forEach((estilo) => estilo.remove());
          return {
            estado: figura?.getAttribute('data-state'),
            texto: semEstilo?.textContent ?? '',
            temSvg: Boolean(svg),
            temScript: Boolean(svg?.querySelector('script')),
            temForeignObject: Boolean(svg?.querySelector('foreignObject')),
            temImg: Boolean(svg?.querySelector('img')),
            temHandler: [...(svg?.querySelectorAll('*') ?? [])].some((elemento) =>
              [...elemento.attributes].some((atributo) => atributo.name.toLowerCase().startsWith('on')),
            ),
            hrefs: [...(svg?.querySelectorAll('[href], [xlink\\:href]') ?? [])].map(
              (elemento) => elemento.getAttribute('href') ?? elemento.getAttribute('xlink:href') ?? '',
            ),
          };
        };
        const quebrada = document.querySelector('#broken .mermaid-figure[data-state="error"] .mermaid-figure__error');
        return {
          fluxo: ler('#stage [data-block="fluxo"] .mermaid-figure'),
          sequencia: ler('#stage [data-block="sequencia"] .mermaid-figure'),
          classe: ler('#stage [data-block="classe"] .mermaid-figure'),
          hostil: ler('#stage [data-block="hostil"] .mermaid-figure'),
          initHostil: ler('#stage [data-block="init-hostil"] .mermaid-figure'),
          apresentacao: document.querySelectorAll('#presentation .mermaid-figure svg').length,
          miniatura: document.querySelectorAll('#thumbnail .mermaid-figure svg').length,
          erro: quebrada?.textContent ?? '',
          deckQuebradoAindaExiste: Boolean(document.querySelector('#broken .deck-slide')),
          figurasBoasAindaProntas: document.querySelectorAll('#stage .mermaid-figure[data-state="ready"]').length,
        };
      });

      assert.equal(info.fluxo.temSvg, true);
      assert.match(info.fluxo.texto, /Início/);
      assert.match(info.fluxo.texto, /Fim/);
      assert.equal(info.sequencia.temSvg, true);
      assert.match(info.sequencia.texto, /Ana/);
      assert.match(info.sequencia.texto, /Bruno/);
      assert.match(info.sequencia.texto, /oi/);
      assert.equal(info.classe.temSvg, true);
      assert.match(info.classe.texto, /Animal/);
      assert.match(info.classe.texto, /nome/);

      for (const [nome, figura] of Object.entries({
        fluxo: info.fluxo,
        sequencia: info.sequencia,
        classe: info.classe,
        hostil: info.hostil,
      })) {
        assert.equal(figura.temScript, false, `${nome} não pode ter <script>`);
        assert.equal(figura.temForeignObject, false, `${nome} não pode ter <foreignObject>`);
        assert.equal(figura.temHandler, false, `${nome} não pode ter handler on*`);
        assert.equal(
          figura.hrefs.every((href) => href === '' || href.startsWith('#')),
          true,
          `${nome} só aceita href de fragmento: ${figura.hrefs}`,
        );
      }
      assert.equal(info.hostil.temImg, false, 'HTML de rótulo não pode virar <img> ativo');
      assert.match(info.hostil.texto, /Seguro/, 'o rótulo seguro do diagrama hostil deve aparecer como texto');

      assert.equal(info.apresentacao, 5, 'a apresentação também renderiza os 5 diagramas');
      assert.equal(info.miniatura, 5, 'a miniatura também renderiza os 5 diagramas');
      assert.match(info.erro, /Sintaxe Mermaid inválida/);
      assert.equal(info.deckQuebradoAindaExiste, true, 'erro de sintaxe não pode derrubar o slide');
      assert.equal(info.figurasBoasAindaProntas, 5, 'erro em um diagrama não pode derrubar os outros');

      await pagina.click('#exportar');
      await pagina.waitForFunction(
        () => document.body.dataset.exportacao && document.body.dataset.exportacao !== 'iniciando',
        null,
        { timeout: 30_000 },
      );
      const exportacao = await pagina.evaluate(() => document.body.dataset.exportacao);
      assert.equal(exportacao, 'ok', `prepararFigurasParaExportacao deveria concluir: ${exportacao}`);

      assert.ok(urlsMermaid(requisicoes).length > 0, 'o caminho com Mermaid deve baixar a biblioteca sob demanda');
      assert.deepEqual(erros, []);
      console.log(
        JSON.stringify(
          {
            result: 'PASS',
            requisicoesMermaid: urlsMermaid(requisicoes).length,
            estados: {
              fluxo: info.fluxo.estado,
              sequencia: info.sequencia.estado,
              classe: info.classe.estado,
              hostil: info.hostil.estado,
              initHostil: info.initHostil.estado,
            },
            apresentacao: info.apresentacao,
            miniatura: info.miniatura,
            erro: info.erro,
          },
          null,
          2,
        ),
      );
    } finally {
      await browser?.close();
      await server?.close();
      await Promise.all(
        [fixtureComMermaid, fixtureSemMermaid].flatMap((nome) =>
          ['svelte', 'html'].map((ext) => unlink(`${root}${nome}.${ext}`).catch(() => {})),
        ),
      );
    }
  },
);
