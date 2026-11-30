// MEMÓRIA: não remover este import. Execute via npm test -- scripts/objeto3d-movimento-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { glbFixture } from './fixtures/objeto3d.mjs';

// Mexer no modelo (girar, câmera, luz) só redesenha: o modelo não pode ser baixado e decodificado de novo,
// nem a tela de "Carregando modelo…" aparecer a cada alteração.
// A pausa final existe para provar a AUSÊNCIA de um carregamento atrasado ou de queda da cena depois da
// última alteração: não há efeito positivo a esperar, só um intervalo para o defeito se manifestar.
const ESPERA_APOS_ALTERACOES_MS = 500;
const records = [
  { f: 'nuwell/deck/1', v: 3, t: 'Movimento 3D' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: '3D' },
    g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['m']] },
  },
  { i: 'm', T: 'objeto3d', d: { modelo: { arquivo: 'modelos/triangulo.glb', nome: 'Triângulo' } } },
];

test('objeto3d: alterar orientação, câmera e luz não recarrega o modelo', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-object3d-movimento-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server;
  let browser;
  try {
    const projeto = join(root, 'projetos', 'demo');
    await mkdir(join(projeto, 'modelos'), { recursive: true });
    await writeFile(join(projeto, 'deck.ndjson'), records.map((r) => JSON.stringify(r)).join('\n') + '\n');
    await writeFile(join(projeto, 'modelos', 'triangulo.glb'), glbFixture());
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({
      channel: 'chrome',
      headless: true,
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    let baixados = 0;
    page.on('request', (pedido) => {
      if (/\/modelos\/triangulo\.glb/.test(pedido.url())) baixados += 1;
    });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(1, 'm');
    });
    const vivo = page.locator('dialog[open] .objeto3d[data-live="true"][data-pronto="true"]');
    await vivo.waitFor({ timeout: 60000 });
    const baixadosAntes = baixados;

    // Observa o bloco enquanto as alterações acontecem: a tela de carregamento não pode aparecer e a cena não pode cair.
    await page.evaluate(() => {
      window.__mov = { carregando: 0, cenaCaiu: 0 };
      const bloco = document.querySelector('dialog[open] .objeto3d');
      new MutationObserver(() => {
        if (bloco.querySelector('.object3d-status')) window.__mov.carregando += 1;
        if (bloco.dataset.live !== 'true') window.__mov.cenaCaiu += 1;
      }).observe(bloco, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-live'] });
    });
    await page.evaluate(async () => {
      const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
      const dados = () => sessaoEstudio.rascunho.data;
      for (let passo = 1; passo <= 12; passo++) {
        sessaoEstudio.atualizarDados({
          modelo: { ...dados().modelo, orientacao: { x: passo * 5, y: passo * 10, z: 0 } },
        });
        sessaoEstudio.atualizarDados({ camera: { ...dados().camera, azimute: passo * 8 } });
        sessaoEstudio.atualizarDados({ luz: { ...dados().luz, intensidade: 1 + passo / 10 } });
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
    });
    await page.waitForTimeout(ESPERA_APOS_ALTERACOES_MS);
    const resultado = await page.evaluate(() => window.__mov);
    assert.equal(resultado.carregando, 0, 'a tela de carregamento apareceu durante as alterações');
    assert.equal(resultado.cenaCaiu, 0, 'a cena foi descartada e refeita durante as alterações');
    assert.equal(baixados, baixadosAntes, 'o modelo foi baixado de novo');
    await vivo.waitFor();
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
