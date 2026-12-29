// Caso do grupo app (veio de scripts/dashboard-ux-browser.test.mjs).
// MEMÓRIA: não remover este import. Use npm test -- scripts/dashboard-ux-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { aguardarCondicao } from '../lib/aguardar.mjs';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

const deck = (titulo) =>
  [
    { f: 'nuwell/deck/1', v: 3, t: titulo },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'Aula', rodape: '' },
      g: { base: 'coluna', areas: [['e1']], linhas: [1], colunas: [1] },
    },
    { i: 'e1', T: 'equacao', d: { latex: 'x^2 + y^2 = 1', legenda: '' } },
  ]
    .map((r) => JSON.stringify(r))
    .join('\n') + '\n';

test(
  'dashboard de projetos: dois cliques para abrir, destino padrão, importação avulsa e importar honesto',
  { timeout: 180000 },
  async (t) => {
    const root = await raizDaSessao();
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server;
    let browser;
    let page;
    try {
      await mkdir(join(root, 'projetos'), { recursive: true });
      server = await subirEditor({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      const base = `http://127.0.0.1:${server.httpServer.address().port}`;
      const comando = async (body) => {
        const resposta = await fetch(`${base}/api/workspace`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!resposta.ok) throw new Error(`comando ${body.acao} falhou: ${await resposta.text()}`);
        return resposta.json();
      };
      const inicial = await (await fetch(`${base}/api/workspace`)).json();
      const pastaId = inicial.pastaPadrao;
      const fisica = await comando({ acao: 'criar-projeto', nome: 'Física Geral I', pastaId });
      const calculo = await comando({ acao: 'criar-projeto', nome: 'Cálculo Numérico', pastaId });
      await comando({
        acao: 'criar-apresentacao',
        titulo: 'Cinemática Vetorial',
        projetoId: fisica.id,
        texto: deck('Cinemática Vetorial'),
      });
      await comando({
        acao: 'criar-apresentacao',
        titulo: 'Séries de Taylor',
        projetoId: calculo.id,
        texto: deck('Séries de Taylor'),
      });

      browser = await abrirNavegador({ channel: 'chrome', headless: true });
      page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });

      const abrirDashboard = async () => {
        await page.goto(`${base}/projetos`, { waitUntil: 'networkidle' });
        await page.locator('.dash-card').first().waitFor();
      };

      await t.test('B4 — um clique no card só seleciona; dois cliques abrem a apresentação', async () => {
        await abrirDashboard();
        await page.getByText('Clique para selecionar · dê duplo clique para abrir').waitFor();
        const card = page.locator('.dash-card').first();
        await card.click();
        await page.locator('.dash-card[aria-pressed="true"]').first().waitFor();
        assert.equal(await card.getAttribute('aria-pressed'), 'true', 'um clique seleciona o card');
        assert.equal(new URL(page.url()).pathname, '/projetos', 'um clique não pode abrir a apresentação');
        await card.dblclick();
        await page.locator('.filmstrip .deck-slide').first().waitFor({ state: 'attached', timeout: 15000 });
      });

      await t.test('B4 — Enter no card focado também abre', async () => {
        await abrirDashboard();
        await page.locator('.dash-card').first().focus();
        await page.keyboard.press('Enter');
        await page.locator('.filmstrip .deck-slide').first().waitFor({ state: 'attached', timeout: 15000 });
      });

      await t.test('B3 — Nova e Importar herdam o projeto da visão atual', async () => {
        await abrirDashboard();
        await page.locator('.dash-nav-row .dash-nav-item', { hasText: 'Cálculo Numérico' }).click();
        await page.locator('.dash-topbar-actions').getByRole('button', { name: 'Nova apresentação' }).click();
        const seletor = page.locator('dialog[open] [role="combobox"][aria-label="Projeto de destino"]');
        await seletor.waitFor();
        assert.match(await seletor.innerText(), /Cálculo Numérico/);
        await page.locator('dialog[open]').getByRole('button', { name: 'Cancelar', exact: true }).click();

        await page.locator('.dash-topbar-actions').getByRole('button', { name: 'Importar apresentação' }).click();
        const destino = page.locator('dialog[open] [role="combobox"][aria-label="Projeto de destino"]');
        await destino.waitFor();
        assert.match(await destino.innerText(), /Cálculo Numérico/);
        await page.locator('dialog[open]').getByRole('button', { name: 'Cancelar', exact: true }).click();
      });

      await t.test('A5 — .ndjson no Armazenamento abre o diálogo com o projeto escolhido', async () => {
        await abrirDashboard();
        await page.locator('.dash-nav-row .dash-nav-item', { hasText: 'Cálculo Numérico' }).click();
        await page.locator('.dash-nav-item', { hasText: 'Pastas no disco' }).click();
        const entrada = page.locator('input[type="file"][accept=".json,.ndjson"]');
        await entrada.setInputFiles({
          name: 'aula-avulsa.ndjson',
          mimeType: 'application/x-ndjson',
          buffer: Buffer.from(deck('Aula avulsa')),
        });
        const dialogo = page.locator('dialog[open]');
        await dialogo.waitFor({ timeout: 8000 });
        assert.match(await dialogo.locator('h2').innerText(), /Importar apresentação/i);
        const destino = dialogo.locator('[role="combobox"][aria-label="Projeto de destino"]');
        assert.match(await destino.innerText(), /Cálculo Numérico/);
        await dialogo.getByRole('button', { name: 'Cancelar', exact: true }).click();
      });

      await t.test('B7 — soltar em qualquer lugar abre a importação e valida o arquivo', async () => {
        await abrirDashboard();
        await page.evaluate(() => {
          const dt = new DataTransfer();
          dt.items.add(new File(['conteudo'], 'apostila.docx', { type: 'application/msword' }));
          const alvo = document.querySelector('.dash-content');
          alvo.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
          alvo.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
        });
        const dialogo = page.locator('dialog[open]');
        await dialogo.waitFor({ timeout: 8000 });
        assert.match(await dialogo.locator('h2').innerText(), /Importar apresentação/i);
        await dialogo.getByText(/não (é|são) aceit|não suportado|not accepted|unsupported/i).waitFor();
        assert.equal(
          await dialogo.getByRole('button', { name: 'Importar', exact: true }).isDisabled(),
          true,
          'Importar deve ficar desabilitado para arquivo não suportado',
        );

        await dialogo.locator('input[type="file"]').setInputFiles({
          name: 'aula-solta.ndjson',
          mimeType: 'application/x-ndjson',
          buffer: Buffer.from(deck('Aula solta')),
        });
        await aguardarCondicao(
          page,
          () => {
            const botao = document.querySelector('dialog[open] .dash-modal-foot button[type="submit"]');
            return botao instanceof HTMLButtonElement && !botao.disabled;
          },
          undefined,
          { mensagem: 'Importar deveria habilitar com .ndjson válido' },
        );
        await dialogo.getByRole('button', { name: 'Importar', exact: true }).click();
        await page.locator('.filmstrip .deck-slide').first().waitFor({ state: 'attached', timeout: 20000 });
      });

      await t.test('B5 — botão principal da homepage vai para o painel de projetos', async () => {
        await page.goto(`${base}/`, { waitUntil: 'networkidle' });
        const principal = page.locator('.hero-actions a').first();
        const href = await principal.getAttribute('href');
        assert.equal(href, '/projetos');
        await page.goto(`${base}/editor`, { waitUntil: 'networkidle' });
        // O editor continua acessível pelo seu próprio endereço.
        await page.locator('.filmstrip .deck-slide').first().waitFor({ state: 'attached', timeout: 20000 });
      });
    } finally {
      await browser?.close();
      await server?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
      await rm(root, { recursive: true, force: true });
    }
  },
);
