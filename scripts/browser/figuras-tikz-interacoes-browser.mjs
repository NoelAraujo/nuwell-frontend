// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const raiz = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const tipos = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};
const servidor = createServer(async (req, res) => {
  try {
    const caminho = resolve(raiz, `.${decodeURIComponent(new URL(req.url, 'http://localhost').pathname)}`);
    if (caminho !== raiz && !caminho.startsWith(raiz + sep)) throw new Error('caminho inválido');
    let arquivo = caminho === raiz ? resolve(raiz, 'index.html') : caminho;
    if ((await stat(arquivo)).isDirectory()) arquivo = resolve(arquivo, 'index.html');
    const conteudo = await readFile(arquivo);
    res.writeHead(200, { 'content-type': tipos[extname(arquivo)] ?? 'application/octet-stream' });
    res.end(conteudo);
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end('não encontrado');
  }
});

let browser;
try {
  const erroServidor = once(servidor, 'error');
  servidor.listen(0, '127.0.0.1');
  await Promise.race([once(servidor, 'listening'), erroServidor.then(([e]) => Promise.reject(e))]);
  const { port } = servidor.address();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1500, height: 1050 }, deviceScaleFactor: 1 });
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') erros.push(`console: ${msg.text()}`);
  });
  page.on('requestfailed', (req) => erros.push(`request: ${req.url()} ${req.failure()?.errorText}`));
  await page.goto(`http://127.0.0.1:${port}/mockups/figuras-tikz/`, { waitUntil: 'networkidle' });
  try {
    await page.waitForFunction(() => document.querySelectorAll('#lista li').length > 0, null, { timeout: 10000 });
  } catch (erro) {
    throw new Error(`${erro.message}; erros do navegador: ${erros.join(' | ')}`, { cause: erro });
  }
  const canvas = page.locator('#palco-three canvas.tela-three');
  await canvas.waitFor({ state: 'visible' });
  assert.equal(
    await canvas.evaluate((el) => Boolean(el.getContext('webgl2') || el.getContext('webgl'))),
    true,
    'WebGL indisponível',
  );
  console.log('OK navegador e WebGL ativos');

  // Seleção e seleção aditiva são verificadas no painel e confrontadas com o modelo.
  const rows = page.locator('#lista li');
  await rows.nth(0).locator('button.nome').click();
  assert.equal(await rows.nth(0).getAttribute('aria-selected'), 'true');
  await rows
    .nth(1)
    .locator('button.nome')
    .click({ modifiers: ['Shift'] });
  assert.equal(await rows.nth(0).getAttribute('aria-selected'), 'true');
  assert.equal(await rows.nth(1).getAttribute('aria-selected'), 'true');
  console.log('OK seleção simples e múltipla com Shift');

  // O ponto fica dentro do canvas, afastado do centro enquadrado da figura.
  const canvasBox = await canvas.boundingBox();
  await page.mouse.click(canvasBox.x + 7, canvasBox.y + 7);
  assert.equal(
    await page.locator('#lista li[aria-selected="true"]').count(),
    0,
    'clique vazio no canvas não desmarcou a seleção',
  );
  console.log('OK clique no vazio do canvas desmarca seleção');

  // Arraste um rótulo real: além do painel, exige mudança no deslocamento do modelo.
  const label = page.locator('#palco-three .rotulo').first();
  await label.waitFor({ state: 'visible' });
  const labelId = await label.getAttribute('data-id');
  await page.locator(`#lista li[data-id="${labelId}"] button.nome`).click();
  assert.equal(
    await page.locator(`#lista li[data-id="${labelId}"]`).getAttribute('aria-selected'),
    'true',
    `rótulo ${labelId} não ficou selecionado`,
  );
  const deslocAntes = await page.evaluate(
    (id) => [...window.__figura().elementos.find((e) => e.id === id).desloc],
    labelId,
  );
  const box = await label.boundingBox();
  assert.ok(box && box.width > 0 && box.height > 0, 'rótulo sem área clicável');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 65, box.y + box.height / 2 + 38, { steps: 8 });
  await page.mouse.up();
  const deslocDepois = await page.evaluate(
    (id) => [...window.__figura().elementos.find((e) => e.id === id).desloc],
    labelId,
  );
  assert.notDeepEqual(
    deslocDepois,
    deslocAntes,
    `arraste não alterou o deslocamento do elemento (${labelId}, ${JSON.stringify(box)})`,
  );
  assert.equal(await page.locator('#desfazer').isEnabled(), true);
  console.log(`OK arraste alterou deslocamento ${JSON.stringify(deslocAntes)} → ${JSON.stringify(deslocDepois)}`);

  // Exclusão por teclado e restauração via botão desfazer.
  await page.locator(`#lista li[data-id="${labelId}"] button.nome`).click();
  const countAntesExcluir = await page.locator('#lista li').count();
  await page.keyboard.press('Delete');
  assert.equal(
    await page.locator('#lista li').count(),
    countAntesExcluir - 1,
    'Delete não removeu o elemento selecionado',
  );
  await page.locator('#desfazer').click();
  assert.equal(await page.locator('#lista li').count(), countAntesExcluir, 'desfazer não restaurou o elemento');
  console.log('OK exclusão e desfazer restauram elemento');

  // Troca o exemplo e confirma que a compilação/reinicialização limpou seleção e histórico.
  await page.locator('#exemplos [data-exemplo="plano"]').click();
  await page.waitForFunction(() => document.querySelector('#situacao').textContent.includes('2D'));
  assert.equal(await page.locator('#lista li[aria-selected="true"]').count(), 0);
  assert.equal(await page.locator('#desfazer').isEnabled(), false);
  console.log('OK troca de exemplo recompila e limpa seleção/histórico');

  // A rotação automática precisa alterar pixels reais do canvas ao longo do tempo.
  await page.locator('#exemplos [data-exemplo="esfera"]').click();
  await page.waitForFunction(() => document.querySelector('#situacao').textContent.includes('3D'));
  const girar = page.locator('#girar');
  await girar.click();
  assert.equal(await girar.getAttribute('aria-pressed'), 'true');
  const frameAntes = await canvas.screenshot();
  await page.waitForTimeout(1200);
  const frameDepois = await canvas.screenshot();
  assert.notDeepEqual(frameDepois, frameAntes, 'giro 3D não alterou o desenho visível');
  await girar.click();
  assert.equal(await girar.getAttribute('aria-pressed'), 'false');
  console.log('OK giro 3D alterou pixels do canvas');

  assert.deepEqual(erros, [], `erros de página: ${erros.join('; ')}`);
  console.log('ROTEIRO PASSOU: seleção, Shift, vazio, arraste, Delete, desfazer, exemplo e giro 3D');
} finally {
  await browser?.close();
  await new Promise((ok) => servidor.close(ok));
}
