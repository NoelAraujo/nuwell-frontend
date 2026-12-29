// Caso do grupo estatico (veio de scripts/importacao-formatos-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/importacao-formatos-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador } from '../lib/sessao-de-teste.mjs';
import { distEstatico, servidorEstatico, MIME } from '../ferramentas/site-estatico.mjs';

// Ponta a ponta no NAVEGADOR (build estático, IndexedDB, sem backend): cada
// formato entra pelo diálogo de importação e precisa abrir no editor. As fixtures
// são sintéticas e mínimas (tema astronomia): PPTX/ODP são ZIPs gerados por
// scripts/gerar-fixtures-importacao-minima.mjs; IPYNB e reveal.html são texto.

const RAIZ = fileURLToPath(new URL('../..', import.meta.url));
const FIXTURES = join(RAIZ, 'test-fixtures/importacao-minima');

function arquivoDeTeste(nome) {
  return {
    name: nome,
    mimeType: MIME[extname(nome).toLowerCase()] ?? 'application/octet-stream',
    buffer: readFileSync(join(FIXTURES, nome)),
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

async function importar(page, dialog, nome) {
  await dialog.locator('input[type="file"]').setInputFiles(arquivoDeTeste(nome));
  await dialog.locator('button[type="submit"]').click();
  try {
    await page.waitForURL((url) => url.searchParams.has('projeto'), { timeout: 60000 });
  } catch (erro) {
    const mensagem = await dialog
      .locator('[role="alert"]')
      .innerText()
      .catch(() => '<sem alerta>');
    throw new Error(`Importação de ${nome} não abriu o editor. Diálogo: ${mensagem}\n${erro.message}`, {
      cause: erro,
    });
  }
  await page.locator('.filmstrip-slide').first().waitFor({ state: 'attached', timeout: 30000 });
}

const CASOS = [
  { nome: 'astronomia.pptx', slides: 1, texto: /O Sistema Solar/ },
  { nome: 'astronomia.odp', slides: 1, texto: /O Sistema Solar/ },
  { nome: 'astronomia.ipynb', slides: 2, texto: /O Sistema Solar/ },
  { nome: 'astronomia.reveal.html', slides: 2, texto: /O Sistema Solar/ },
];

test(
  'importa pptx, odp, ipynb e reveal.html no build estático e abre cada deck no editor',
  { timeout: 280000 },
  async () => {
    const temporario = await mkdtemp(join(tmpdir(), 'nuwell-importacao-formatos-'));
    const dist = await distEstatico();
    const requisicoesApiProjetos = [];
    const errosDeConsole = [];
    const errosDePagina = [];
    let servidor;
    let navegador;
    try {
      servidor = servidorEstatico(dist, requisicoesApiProjetos);
      await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
      const porta = servidor.address().port;
      const origem = `http://127.0.0.1:${porta}`;

      navegador = await abrirNavegador({ channel: 'chrome', headless: true });
      const context = await navegador.newContext({ viewport: { width: 1440, height: 960 } });
      const page = await context.newPage();
      page.on('pageerror', (erro) => errosDePagina.push(erro.message));
      page.on('console', (mensagem) => {
        if (mensagem.type() === 'error') errosDeConsole.push(mensagem.text());
      });

      for (const caso of CASOS) {
        await page.goto(`${origem}/?tela=projetos`, { waitUntil: 'domcontentloaded' });
        await page
          .getByRole('button', { name: /Importar apresentação|Import presentation/ })
          .first()
          .waitFor({ timeout: 30000 });
        const dialog = await abrirImportacao(page);
        await importar(page, dialog, caso.nome);

        const slides = await page.locator('.filmstrip-slide').count();
        assert.ok(slides >= caso.slides, `${caso.nome}: esperava ao menos ${caso.slides} slide(s), veio ${slides}`);
        // O palco aplica hifenização com hífens suaves (U+00AD) no texto.
        const texto = (await page.locator('#main-preview').innerText()).replace(/\u00ad/g, '');
        assert.match(texto, caso.texto, `${caso.nome}: o deck importado precisa aparecer no editor`);
      }

      const dados = await page.evaluate(async () => {
        const abrir = () =>
          new Promise((resolver, rejeitar) => {
            const pedido = indexedDB.open('nuwell-workspace-db');
            pedido.onsuccess = () => resolver(pedido.result);
            pedido.onerror = () => rejeitar(pedido.error);
          });
        const db = await abrir();
        const ler = (loja) =>
          new Promise((resolver, rejeitar) => {
            const pedido = db.transaction(loja, 'readonly').objectStore(loja).getAll();
            pedido.onsuccess = () => resolver(pedido.result);
            pedido.onerror = () => rejeitar(pedido.error);
          });
        const decks = await ler('decks');
        const origens = await ler('origens');
        db.close();
        return {
          decks: decks.length,
          origens: origens.map((origem) => String(origem.caminho)),
        };
      });
      assert.ok(dados.decks >= CASOS.length, `as quatro importações precisam virar decks separados (${dados.decks})`);
      for (const extensao of ['.pptx', '.odp', '.ipynb', '.reveal.html']) {
        assert.ok(
          dados.origens.some((caminho) => caminho.endsWith(extensao)),
          `o arquivo original ${extensao} precisa ficar no IndexedDB`,
        );
      }

      assert.deepEqual(requisicoesApiProjetos, [], 'o modo navegador não pode chamar /api/projetos*');
      assert.deepEqual(errosDePagina, [], 'sem erros de página');
      assert.deepEqual(errosDeConsole, [], 'sem erros de console');
    } finally {
      await navegador?.close().catch(() => {});
      if (servidor) await new Promise((resolver) => servidor.close(resolver)).catch(() => {});
      await rm(temporario, { recursive: true, force: true });
    }
  },
);
