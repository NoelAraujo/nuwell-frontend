// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-seta-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test('seta em figura pequena tem ponta visível além da espessura da linha', { timeout: 120000 }, async () => {
  // Cache de dependências PRÓPRIO: o `node_modules/.vite` padrão é compartilhado com os outros testes
  // de navegador (a suíte roda 2 em paralelo). Dois otimizadores de dependências no mesmo diretório
  // disputam `deps_temp`/`lock` e o módulo do fixture fica pendente — `window.tikz` nunca nascia.
  const cacheDir = await mkdtemp(join(tmpdir(), 'nuwell-tikz-seta-'));
  const server = await createServer({
    configFile: false,
    root: process.cwd(),
    cacheDir,
    server: { host: '127.0.0.1', port: 0 },
    logLevel: 'error',
  });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage();
    const errosPagina = [];
    page.on('pageerror', (e) => errosPagina.push(e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/scripts/tikz-imagem-browser-fixture.html`);
    // Cache frio sob carga: o primeiro carregamento transforma/otimiza o módulo e pode levar bem
    // mais que os 30 s padrão do Playwright.
    await page
      .waitForFunction(() => Boolean(window.tikz), undefined, { timeout: 90000 })
      .catch((erro) => {
        throw new Error(`window.tikz não nasceu. Erros da página: ${errosPagina.join(' | ') || '(nenhum)'}`, {
          cause: erro,
        });
      });
    const alturas = await page.evaluate(async () => {
      const figura = await window.tikz.compilar(String.raw`\draw[->] (0,0)--(1,0);`);
      const linha = JSON.parse(JSON.stringify(figura));
      linha.elementos[0].setaFim = false;
      const saida = [];
      for (const modelo of [linha, figura]) {
        const imagem = await window.tikz.renderizarImagemFigura(modelo, window.tikz.identidade);
        const img = new Image();
        img.src = imagem.png;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
        let min = c.height,
          max = -1;
        for (let y = 0; y < c.height; y++)
          for (let x = 0; x < c.width; x++) {
            if (pixels[(y * c.width + x) * 4 + 3] > 80) {
              min = Math.min(min, y);
              max = Math.max(max, y);
            }
          }
        saida.push(max - min + 1);
      }
      return saida;
    });
    assert.ok(alturas[0] > 0, 'controle contém a linha');
    assert.ok(alturas[1] >= alturas[0] + 4, `ponta deve ultrapassar a linha (${alturas})`);
  } finally {
    await browser?.close();
    await server.close();
    await rm(cacheDir, { recursive: true, force: true });
  }
});
