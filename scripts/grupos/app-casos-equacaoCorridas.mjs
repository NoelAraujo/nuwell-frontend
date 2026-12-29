// Caso do grupo app (veio de scripts/equacaoCorridas-browser.test.mjs).
// MEMÓRIA: não remover este import. Use npm test -- scripts/equacaoCorridas-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { subirEditor, abrirNavegador } from '../lib/sessao-de-teste.mjs';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.equacao-corridas-${process.pid}`;
// Espera de propósito: prova a AUSÊNCIA de rejeição não tratada depois do clique.
const PAUSA_OBSERVAR_REJEICAO_NAO_TRATADA_MS = 500;

async function subir(ferramenta) {
  const links = (await readFile(`${root}index.html`, 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  await writeFile(
    `${root}${fixture}.svelte`,
    `<script lang="ts">
import BlockStudioDialog from '/src/lib/block-studio/BlockStudioDialog.svelte';
import { estadoEstudio } from '/src/lib/state/editorStudio.svelte';
import { sessaoEstudio } from '/src/lib/block-studio/sessao.svelte';
import { editor } from '/src/lib/state/editor.svelte';
const initial = { id: 'eq', type: 'equacao', data: { latex: 'y=x^2', legenda: '' } };
const sourceSlide = editor.slides[0];
editor.slides = [{ ...sourceSlide, id: 1, blocks: [initial], grid: { colunas: [1], linhas: [1], areas: [['eq']] } }];
editor.active = 0;
editor.title = 'Teste corridas equação';
if (!estadoEstudio.abrir(1, 'eq')) throw new Error('Não foi possível abrir a sessão de fixture.');
estadoEstudio.ferramentaAtiva = '${ferramenta}';
window.eqSession = sessaoEstudio;
window.eqStudio = estadoEstudio;
</script>
<BlockStudioDialog />`,
  );
  await writeFile(
    `${root}${fixture}.html`,
    `<!doctype html><html><head>${links}</head><body><script type="module">import {mount} from 'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.body});</script></body></html>`,
  );
  // Cache próprio: com a suíte inteira em paralelo, vários Vite otimizando dependências no
  // mesmo node_modules/.vite fazem a página recarregar no meio e o estúdio não monta.
  const cacheDir = await mkdtemp(join(tmpdir(), 'nuwell-equacao-corridas-'));
  const server = await subirEditor({
    logLevel: 'error',
    cacheDir,
    server: { hmr: false, host: '127.0.0.1', port: 0 },
  });
  await server.listen();
  const browser = await abrirNavegador({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
  });
  return { server, browser, cacheDir, url: `http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html` };
}
async function limpar(ctx) {
  await ctx?.browser?.close();
  await ctx?.server?.close();
  await unlink(`${root}${fixture}.svelte`).catch(() => {});
  await unlink(`${root}${fixture}.html`).catch(() => {});
  if (ctx?.cacheDir) await rm(ctx.cacheDir, { recursive: true, force: true });
}

test(
  'copiar LaTeX com a área de transferência negada não gera rejeição sem tratamento',
  { timeout: 90000 },
  async () => {
    let ctx;
    try {
      ctx = await subir('latex');
      const page = await ctx.browser.newPage({ viewport: { width: 1100, height: 820 } });
      const erros = [];
      page.on('pageerror', (e) => erros.push(e.message));
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: () => Promise.reject(new DOMException('negado', 'NotAllowedError')) },
        });
      });
      await page.route('**/api/projetos/**', (r) =>
        r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
      );
      await page.goto(ctx.url, { waitUntil: 'networkidle' });
      const botao = page.getByRole('button', { name: /copiar/i }).first();
      await botao.waitFor({ timeout: 60000 });
      await botao.click();
      await page.waitForTimeout(PAUSA_OBSERVAR_REJEICAO_NAO_TRATADA_MS);
      assert.deepEqual(erros, [], 'rejeição da área de transferência deve ser tratada');
    } finally {
      await limpar(ctx);
    }
  },
);
