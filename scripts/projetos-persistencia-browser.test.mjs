// MEMÓRIA: não remover este import. Use npm test -- scripts/projetos-persistencia-browser.test.mjs;
// systemd-run limita Node + Vite + Chrome a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { build } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { player3d } from '../vite/player3d.ts';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

function cabecalhos(tipo) {
  return {
    'content-type': tipo,
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-embedder-policy': 'require-corp',
    'cross-origin-resource-policy': 'same-origin',
    'x-content-type-options': 'nosniff',
  };
}

async function garantirArtefatosDeBuild() {
  if (!existsSync(join(RAIZ, 'src/lib/block-studio/equacao/graficos/engine.bundle.js'))) {
    execFileSync(process.execPath, ['scripts/build-equation-engine.mjs'], { cwd: RAIZ, stdio: 'ignore' });
  }
  if (!existsSync(join(RAIZ, 'mockups/figuras-tikz/vendor/tikz-core.js'))) {
    execFileSync(process.execPath, ['scripts/build-tikz-core.mjs'], { cwd: RAIZ, stdio: 'ignore' });
  }
}

async function compilarEstatico(destino) {
  await garantirArtefatosDeBuild();
  await build({
    configFile: false,
    logLevel: 'error',
    root: RAIZ,
    resolve: { alias: { $lib: join(RAIZ, 'src/lib') } },
    // `player3d()` resolve o módulo virtual que a exportação HTML importa sob demanda.
    plugins: [svelte(), player3d()],
    worker: { format: 'es' },
    build: {
      outDir: destino,
      emptyOutDir: true,
      rollupOptions: { input: join(RAIZ, 'index.html') },
    },
  });
}

function servidorEstatico(dist) {
  return createServer((req, res) => {
    void (async () => {
      try {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        const caminho = decodeURIComponent(url.pathname);
        if (caminho === '/api/status') {
          res.writeHead(200, cabecalhos('application/json; charset=utf-8'));
          res.end(JSON.stringify({ servico: 'estatico' }));
          return;
        }
        if (caminho.startsWith('/api/')) {
          res.writeHead(404, cabecalhos('text/plain; charset=utf-8'));
          res.end('sem servidor');
          return;
        }
        const relativo = caminho === '/' ? 'index.html' : caminho.replace(/^\/+/, '');
        const arquivo = resolve(dist, relativo);
        if (!arquivo.startsWith(dist + sep)) {
          res.writeHead(403, cabecalhos('text/plain; charset=utf-8'));
          res.end('fora');
          return;
        }
        const bytes = await readFile(arquivo);
        res.writeHead(200, cabecalhos(MIME[extname(arquivo)] ?? 'application/octet-stream'));
        res.end(bytes);
      } catch {
        res.writeHead(404, cabecalhos('text/plain; charset=utf-8'));
        res.end('não encontrado');
      }
    })();
  });
}

const TEXTO_SALVO = (page) => page.evaluate(() => document.querySelector('.save-state')?.textContent?.trim() ?? '');

async function aguardarRotuloSalvo(page, timeout = 15000) {
  return aguardarCondicao(
    page,
    () => document.querySelector('.save-state')?.textContent?.includes('Salvo') ?? false,
    undefined,
    {
      timeout,
      mensagem: 'o indicador de autosave não chegou a "Salvo"',
    },
  );
}

async function aguardarDeckGravado(page, titulo, slides, timeout = 15000) {
  await aguardarCondicao(
    page,
    async ({ titulo, slides }) =>
      await new Promise((ok, falha) => {
        const pedido = indexedDB.open('nuwell-workspace-db');
        pedido.onerror = () => falha(pedido.error);
        pedido.onsuccess = () => {
          const banco = pedido.result;
          const todos = banco.transaction('decks', 'readonly').objectStore('decks').getAll();
          todos.onerror = () => falha(todos.error);
          todos.onsuccess = () => ok(todos.result.some((d) => d.titulo === titulo && d.slides === slides));
        };
      }),
    { titulo, slides },
    { timeout, mensagem: `o deck "${titulo}" não foi gravado com ${slides} slides` },
  );
}

async function abrirDashboard(page, base) {
  await page.goto(`${base}/?tela=projetos`, { waitUntil: 'networkidle' });
  await page.locator('.dash-sidebar').waitFor();
  // O workspace carrega depois do mount: a pasta padrão só aparece quando o IndexedDB respondeu.
  await page.locator('.dash-nav-label', { hasText: 'Geral' }).first().waitFor();
}

async function criarProjeto(page, nome) {
  await page.getByRole('button', { name: 'Novo projeto', exact: true }).click();
  await page.getByPlaceholder('Nome do projeto…').fill(nome);
  await page.getByRole('button', { name: 'Criar', exact: true }).click();
  await page.locator('.dash-nav-label', { hasText: nome }).first().waitFor();
}

async function criarApresentacao(page, titulo, projeto) {
  if (projeto) {
    await page.getByRole('button', { name: `Ações de ${projeto}`, exact: true }).click();
    await page.getByRole('menuitem', { name: /Nova apresentação aqui/ }).click();
  } else {
    await page.locator('.dash-topbar').getByRole('button', { name: 'Nova apresentação', exact: true }).click();
  }
  await page.getByPlaceholder('Ex.: Seminário de Mecânica Quântica').fill(titulo);
  await page.getByRole('button', { name: 'Criar apresentação', exact: true }).click();
  await page.locator('#document-title').filter({ hasText: titulo }).waitFor();
}

const decksNoNavegador = (page) =>
  page.evaluate(
    () =>
      new Promise((ok, falha) => {
        const pedido = indexedDB.open('nuwell-workspace-db');
        pedido.onerror = () => falha(pedido.error);
        pedido.onsuccess = () => {
          const banco = pedido.result;
          const transacao = banco.transaction('decks', 'readonly');
          const todos = transacao.objectStore('decks').getAll();
          todos.onerror = () => falha(todos.error);
          todos.onsuccess = () =>
            ok(
              todos.result.map((d) => ({
                nome: d.nome,
                titulo: d.titulo,
                texto: d.texto,
                revisao: d.revisao,
                slides: d.slides,
              })),
            );
        };
      }),
  );

function deckComSlides(quantidade, titulo) {
  const linhas = [JSON.stringify({ f: 'nuwell/deck/1', v: 3, t: titulo })];
  for (let i = 1; i <= quantidade; i += 1) {
    const id = `s${String(i).padStart(7, '0')}`;
    linhas.push(
      JSON.stringify({
        i: id,
        T: 'slide',
        d: { categoria: '', rodape: '' },
        g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['b']] },
      }),
      JSON.stringify({ i: 'b', T: 'titulo', d: { semSubtitulo: true, titulo: `Slide ${i}` } }),
    );
  }
  return linhas.join('\n') + '\n';
}

test('projetos e persistência no navegador (IndexedDB)', { timeout: 300000 }, async (t) => {
  const raiz = await mkdtemp(join(tmpdir(), 'nuwell-projetos-'));
  const dist = join(raiz, 'dist');
  let servidor;
  let browser;
  let base;
  try {
    await compilarEstatico(dist);
    servidor = servidorEstatico(dist);
    await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
    base = `http://127.0.0.1:${servidor.address().port}`;
    browser = await chromium.launch({ channel: 'chrome', headless: true });

    const novaPagina = async (contexto, caminho = '/') => {
      const page = await contexto.newPage();
      await page.goto(`${base}${caminho}`, { waitUntil: 'networkidle' });
      return page;
    };

    await t.test('cria projeto e apresentação, autosave e recarregar preservam os slides', async () => {
      const contexto = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      try {
        const page = await contexto.newPage();
        await abrirDashboard(page, base);
        await criarProjeto(page, 'Física de Teste');
        await criarApresentacao(page, 'Aula de Termodinâmica', 'Física de Teste');
        await aguardarRotuloSalvo(page);

        await page.locator('button.add-slide').click();
        await page.locator('.mesa-count').filter({ hasText: '2 / 2' }).waitFor();
        await aguardarDeckGravado(page, 'Aula de Termodinâmica', 2);
        await aguardarRotuloSalvo(page);
        assert.equal(await TEXTO_SALVO(page), 'Salvo');

        // Recarregar no meio da edição: o deck e a contagem de slides vêm do IndexedDB.
        await page.reload({ waitUntil: 'networkidle' });
        await page.locator('#document-title').filter({ hasText: 'Aula de Termodinâmica' }).waitFor();
        await page.locator('.mesa-count').filter({ hasText: '2 / 2' }).waitFor();
        await aguardarRotuloSalvo(page);

        // Volta ao dashboard e renomeia o projeto; a apresentação continua dentro dele.
        await page.locator('.save-state').click();
        await page.locator('.dash-page-title').waitFor();
        await page.getByRole('button', { name: 'Ações de Física de Teste', exact: true }).click();
        await page.getByRole('menuitem', { name: /Renomear projeto/ }).click();
        await page.locator('.dash-modal-body input[type="text"]').fill('Física Renomeada');
        await page.getByRole('button', { name: 'Renomear', exact: true }).click();
        await page.locator('.dash-nav-label', { hasText: 'Física Renomeada' }).first().waitFor();
        await page.getByText('Aula de Termodinâmica', { exact: true }).first().waitFor();

        // Excluir o projeto (com a apresentação junto) some da navegação e do IndexedDB.
        await page.getByRole('button', { name: 'Ações de Física Renomeada', exact: true }).click();
        await page.getByRole('menuitem', { name: /Excluir projeto/ }).click();
        const excluirJunto = page.getByRole('button', { name: /Excluir junto/ });
        if (await excluirJunto.count()) await excluirJunto.click();
        await page.getByRole('button', { name: 'Excluir projeto', exact: true }).click();
        await page.locator('.dash-nav-label', { hasText: 'Física Renomeada' }).waitFor({ state: 'detached' });
        const decks = await decksNoNavegador(page);
        assert.equal(
          decks.some((d) => d.titulo === 'Aula de Termodinâmica'),
          false,
          'a apresentação do projeto excluído não pode ficar no IndexedDB',
        );
      } finally {
        await contexto.close();
      }
    });

    await t.test('exportar .ndjson e importar de volta mantém o deck idêntico', async () => {
      const contexto = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
        acceptDownloads: true,
      });
      try {
        const page = await novaPagina(contexto, '/?tela=projetos');
        await page.locator('.dash-sidebar').waitFor();
        await page.locator('.dash-nav-label', { hasText: 'Geral' }).first().waitFor();
        await criarApresentacao(page, 'Deck Exportado');
        await page.locator('button.add-slide').click();
        await page.locator('.mesa-count').filter({ hasText: '2 / 2' }).waitFor();
        await aguardarDeckGravado(page, 'Deck Exportado', 2);
        await aguardarRotuloSalvo(page);

        const original = (await decksNoNavegador(page)).find((d) => d.titulo === 'Deck Exportado');
        assert.ok(original, 'o deck criado precisa estar no IndexedDB');

        await page.locator('.save-state').click();
        await page.locator('.dash-page-title').waitFor();
        await page.getByRole('button', { name: 'Ações de Deck Exportado', exact: true }).click();
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('menuitem', { name: /Exportar \.ndjson/ }).click(),
        ]);
        const caminhoBaixado = join(raiz, download.suggestedFilename());
        await download.saveAs(caminhoBaixado);
        const exportado = await readFile(caminhoBaixado, 'utf8');
        assert.match(exportado.split('\n')[0] ?? '', /"f":"nuwell\/deck\/1"/);

        // Exclui e importa o mesmo arquivo pela UI.
        await page.getByRole('button', { name: 'Ações de Deck Exportado', exact: true }).click();
        await page.getByRole('menuitem', { name: /Excluir…/ }).click();
        await page.getByRole('button', { name: 'Excluir apresentação', exact: true }).click();
        await page.locator('.dash-card-title', { hasText: 'Deck Exportado' }).waitFor({ state: 'detached' });

        await page.getByRole('button', { name: 'Importar apresentação', exact: true }).click();
        await page.locator('.dash-modal input[type="file"]').setInputFiles(caminhoBaixado);
        await page.getByRole('button', { name: 'Importar', exact: true }).click();
        await page.locator('#document-title').filter({ hasText: 'Deck Exportado' }).waitFor();
        await page.locator('.filmstrip .deck-slide').nth(1).waitFor();
        assert.equal(
          await page.locator('.filmstrip .deck-slide').count(),
          2,
          'a importação precisa trazer os 2 slides',
        );
        await aguardarRotuloSalvo(page);

        const reimportado = (await decksNoNavegador(page)).find((d) => d.titulo === 'Deck Exportado');
        assert.ok(reimportado, 'a apresentação importada precisa estar no IndexedDB');
        assert.equal(reimportado.texto, exportado, 'o NDJSON reimportado deve ser idêntico ao exportado');
        assert.equal(reimportado.slides, 2);
      } finally {
        await contexto.close();
      }
    });

    await t.test('duas abas no mesmo projeto: a segunda detecta o conflito e pode carregar o disco', async () => {
      const contexto = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      try {
        const a = await novaPagina(contexto, '/?tela=projetos');
        await a.locator('.dash-sidebar').waitFor();
        await a.locator('.dash-nav-label', { hasText: 'Geral' }).first().waitFor();
        await criarApresentacao(a, 'Deck em Duas Abas');
        await aguardarRotuloSalvo(a);
        const url = a.url();

        const b = await novaPagina(contexto, new URL(url).pathname + new URL(url).search);
        await b.locator('#document-title').filter({ hasText: 'Deck em Duas Abas' }).waitFor();
        await aguardarRotuloSalvo(b);

        // Aba A acrescenta um slide e grava (espera o IndexedDB, não o rótulo antigo).
        await a.locator('button.add-slide').click();
        await a.locator('.mesa-count').filter({ hasText: '2 / 2' }).waitFor();
        await aguardarDeckGravado(a, 'Deck em Duas Abas', 2);
        await aguardarRotuloSalvo(a);

        // Aba B (revisão antiga) faz uma edição DIFERENTE (dois slides): o autosave tem de parar
        // em conflito, não sobrescrever. (Um slide em branco igual ao da aba A seria o mesmo texto
        // e o autosave adota a revisão do disco, o que é o comportamento correto.)
        await b.locator('button.add-slide').click();
        await b.locator('button.add-slide').click();
        await b.locator('.mesa-count').filter({ hasText: '3 / 3' }).waitFor();
        let conflitoDetectado = true;
        try {
          await aguardarCondicao(
            b,
            () => document.querySelector('.save-state')?.textContent?.includes('Mudou no disco') ?? false,
            undefined,
            { timeout: 15000, mensagem: 'a aba B não detectou o conflito de revisão' },
          );
        } catch {
          conflitoDetectado = false;
        }
        if (!conflitoDetectado) {
          const diagnostico = {
            abaA: await TEXTO_SALVO(a),
            abaB: await TEXTO_SALVO(b),
            avisoB: await b
              .locator('.aviso-do-arquivo')
              .textContent()
              .catch(() => null),
            decks: await decksNoNavegador(b),
          };
          assert.fail(`a aba B não detectou o conflito de revisão: ${JSON.stringify(diagnostico)}`);
        }
        const aviso = await b.locator('.aviso-do-arquivo').textContent();
        assert.match(aviso ?? '', /outra aba|outra sessão|Mudou/i);

        // Resolver pelo disco: a aba B passa a mostrar os 2 slides gravados pela aba A.
        await b.getByRole('button', { name: 'Carregar versão do disco', exact: true }).click();
        await b.locator('.filmstrip .deck-slide').nth(1).waitFor();
        assert.equal(await b.locator('.filmstrip .deck-slide').count(), 2, 'a aba B deve adotar os 2 slides do disco');
        await aguardarRotuloSalvo(b);
        const decks = await decksNoNavegador(b);
        const deck = decks.find((d) => d.titulo === 'Deck em Duas Abas');
        assert.ok(deck);
        assert.equal(deck.slides, 2);
      } finally {
        await contexto.close();
      }
    });

    await t.test('projeto com 100 slides abre rápido e recarrega sem erro', async () => {
      const contexto = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      try {
        const arquivo = join(raiz, 'cem-slides.ndjson');
        await writeFile(arquivo, deckComSlides(100, 'Deck de Cem Slides'));
        const page = await novaPagina(contexto, '/?tela=projetos');
        await page.locator('.dash-sidebar').waitFor();
        await page.locator('.dash-nav-label', { hasText: 'Geral' }).first().waitFor();

        const inicioImportacao = Date.now();
        await page.getByRole('button', { name: 'Importar apresentação', exact: true }).click();
        await page.locator('.dash-modal input[type="file"]').setInputFiles(arquivo);
        await page.getByRole('button', { name: 'Importar', exact: true }).click();
        await page.locator('.mesa-count').filter({ hasText: '1 / 100' }).waitFor();
        const msImportacao = Date.now() - inicioImportacao;
        await aguardarRotuloSalvo(page, 30000);

        const inicioRecarga = Date.now();
        await page.reload({ waitUntil: 'networkidle' });
        await page.locator('.mesa-count').filter({ hasText: '1 / 100' }).waitFor();
        const msRecarga = Date.now() - inicioRecarga;
        assert.ok(msRecarga < 10000, `recarregar 100 slides levou ${msRecarga} ms (limite 10000 ms)`);
        assert.equal(
          await page.locator('.filmstrip .deck-slide').count(),
          100,
          'a mesa de slides precisa listar os 100 slides',
        );
        // Números medidos no relatório, não só o limite.
        t.diagnostic(`100 slides: importar+abrir ${msImportacao} ms; recarregar+abrir ${msRecarga} ms`);
      } finally {
        await contexto.close();
      }
    });

    await t.test('IndexedDB negado mostra aviso claro em vez de tela vazia', async () => {
      const contexto = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      try {
        await contexto.addInitScript(() => {
          IDBFactory.prototype.open = function () {
            throw new DOMException('Armazenamento negado para teste', 'SecurityError');
          };
        });
        const page = await novaPagina(contexto, '/?tela=projetos');
        await page.locator('.dash-error-banner').waitFor();
        const mensagem = (await page.locator('.dash-error-banner').textContent())?.trim() ?? '';
        assert.match(mensagem, /IndexedDB|armazenamento/i);
        assert.equal(
          await page.getByRole('button', { name: 'Tentar novamente' }).count(),
          1,
          'o aviso precisa oferecer uma ação de tentar de novo',
        );
        assert.equal(await page.locator('.dash-page-title').count(), 1, 'a página não pode ficar vazia');
      } finally {
        await contexto.close();
      }
    });
  } finally {
    await browser?.close();
    if (servidor) await new Promise((ok) => servidor.close(ok));
    await rm(raiz, { recursive: true, force: true });
  }
});
