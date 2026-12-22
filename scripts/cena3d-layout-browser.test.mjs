// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-layout-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const cena = { i: 'cena3d', T: 'cena3d', d: { cena: 'opt-cena-mach-zehnder' } };
const coluna = (...ids) => ({
  base: 'coluna',
  colunas: [1],
  linhas: ids.map(() => 1),
  areas: ids.map((id) => [id]),
  rolagem: true,
});
/** O slide que o editor cria por padrão: coluna única com rolagem, em que a linha tem a altura do conteúdo. */
const DECK = [
  { f: 'nuwell/deck/1', v: 3, t: 'Coluna' },
  { i: 's0000001', T: 'slide', d: {}, g: coluna('cena3d') },
  cena,
  { i: 's0000002', T: 'slide', d: {}, g: coluna('title', 'text', 'cena3d') },
  { i: 'title', T: 'titulo', d: { texto: 'Interferômetro' } },
  { i: 'text', T: 'texto', d: { texto: 'um texto' } },
  cena,
];

test('slide de coluna com rolagem: a cena aparece, e clique e duplo clique levam ao estúdio', async () => {
  const raiz = await mkdtemp(join(tmpdir(), 'nuwell-cena3d-layout-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = raiz;
  let vite, browser;
  try {
    await mkdir(join(raiz, 'projetos/demo'), { recursive: true });
    await writeFile(join(raiz, 'projetos/demo/deck.ndjson'), DECK.map((r) => JSON.stringify(r)).join('\n') + '\n');
    vite = await createServer({ logLevel: 'error', cacheDir: join(raiz, '.vite'), server: { port: 0, hmr: false } });
    await vite.listen();
    browser = await chromium.launch({
      channel: 'chrome',
      args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl'],
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(20_000);
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/?projeto=demo`);
    const bloco = page.locator('#main-preview .d-cena3d');
    const estudio = page.locator('dialog[open] .cena3d-palco');
    const conferirProporcao = async (onde) => {
      await bloco.locator('canvas, img').first().waitFor();
      const { width, height } = await bloco.boundingBox();
      assert.ok(width > 400 && Math.abs(width / height - 16 / 9) < 0.05, `${onde}: ${width}×${height}`);
    };
    const fecharEstudio = async () => {
      await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await estudio.waitFor({ state: 'detached' });
    };

    await conferirProporcao('só a cena');
    await bloco.click({ position: { x: 60, y: 60 } });
    await page.getByRole('button', { name: 'Configurar bloco' }).click();
    await estudio.waitFor();
    await page.keyboard.press('Escape');
    const janela = page.locator('dialog[open]');
    await janela.getByRole('button', { name: 'Maximizar', exact: true }).click();
    await janela.getByRole('button', { name: 'Restaurar janela' }).click();
    const apresentar = janela.getByRole('button', { name: 'Apresentar', exact: true });
    await apresentar.click();
    await janela.locator('.settings-panel').waitFor({ state: 'hidden' });
    await page.keyboard.press('Escape');
    await janela.locator('.settings-panel').waitFor();
    await janela.getByRole('button', { name: 'Opções do bloco' }).click();
    await janela.getByRole('button', { name: 'No slide', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    const faixa = estudio.locator('.cena3d-faixa');
    const acionar = (name) => faixa.getByRole('button', { name, exact: true }).click();
    await acionar('Mostrar a etapa 2');
    await acionar('Reproduzir');
    await acionar('Pausar');
    const ativa = (n) => faixa.getByRole('button', { name: 'Mostrar a etapa ' + n, pressed: true }).waitFor();
    await ativa(1);
    await acionar('Continuar');
    await ativa(2);
    await acionar('Mostrar a etapa 1');
    await faixa.getByRole('button', { name: 'Reproduzir' }).waitFor();
    await fecharEstudio();
    await bloco.dblclick({ position: { x: 60, y: 60 } });
    await estudio.waitFor();
    await fecharEstudio();

    await page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.selectSlide(1));
    await page.locator('#main-preview [data-block="title"]').waitFor();
    await conferirProporcao('com título e texto');
    assert.deepEqual(erros, []);
  } finally {
    await browser?.close();
    await vite?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(raiz, { recursive: true, force: true });
  }
});
