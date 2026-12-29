// Gera as capturas de tela do README (docs/imagens/) a partir da demonstração pública (Tour do Nuwell).
// Uso: ./scripts/teste-memoria-limitada.sh node scripts/capturar-readme.mjs
// Depois converta para WebP (qualidade 88) e apague os PNG: o README usa `docs/imagens/*.webp`.
import '../exigir-limite-memoria.mjs';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarFontes } from '../lib/aguardar.mjs';

const saida = resolve('docs/guias/imagens');
await mkdir(saida, { recursive: true });
const raiz = await mkdtemp(join(tmpdir(), 'nuwell-capturas-'));
process.env.NUWELL_PROJECT_ROOT = raiz;
const server = await createServer({
  logLevel: 'error',
  cacheDir: join(raiz, '.vite'),
  server: { hmr: false, port: 0, host: '127.0.0.1' },
});
let browser;
try {
  await server.listen();
  const base = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await page.goto(`${base}/editor`, { waitUntil: 'load', timeout: 180000 });
  await page.locator('.filmstrip .deck-slide').first().waitFor({ state: 'attached', timeout: 180000 });
  await aguardarFontes(page);
  await page.locator('.mesa-thumb-button').first().waitFor({ state: 'attached', timeout: 120000 });
  const total = await page.locator('.mesa-thumb-button').count();
  console.log('slides do tour:', total);
  // O limitador de memória não repassa variáveis de ambiente: a lista fica aqui.
  const alvos = [
    { nome: 'editor-capa', indice: 0 },
    { nome: 'editor-movimento', indice: 3 },
    { nome: 'editor-orbitas', indice: 5 },
  ];
  for (const { nome, indice } of alvos) {
    await page.locator('.mesa-thumb-button').nth(indice).dispatchEvent('click');
    // Fundos animados nunca "assentam": uma pausa curta basta para a captura.
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await page.screenshot({ path: join(saida, `${nome}.png`) });
    console.log('capturado', nome, indice);
  }
} finally {
  await browser?.close();
  await server.close();
  await rm(raiz, { recursive: true, force: true });
}
