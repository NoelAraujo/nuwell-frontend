import { existsSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { chromium } from 'playwright';

const CAMINHOS_CHROMIUM = ['/usr/bin/chromium-browser', '/usr/bin/chromium', '/usr/bin/google-chrome'];

async function abrirNavegadorPdf() {
  const canal = process.env.NUWELL_PDF_CHROMIUM_CHANNEL || 'chrome';
  try {
    return await chromium.launch({ channel: canal, chromiumSandbox: true, timeout: 15_000 });
  } catch {
    for (const executablePath of CAMINHOS_CHROMIUM) {
      if (existsSync(executablePath)) {
        return await chromium.launch({ executablePath, chromiumSandbox: true, timeout: 15_000 });
      }
    }
    return await chromium.launch({ chromiumSandbox: true, timeout: 15_000 });
  }
}

const MAX_BYTES = 48 * 1024 * 1024;
const ORIGEM_RENDER = 'https://pdf.nuwell.invalid/';
const CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; base-uri 'none'; form-action 'none'";
let renderizando = false;

async function lerHtml(req: IncomingMessage): Promise<string | undefined> {
  const blocos: Buffer[] = [];
  let tamanho = 0;
  for await (const bloco of req.iterator({ destroyOnReturn: false })) {
    tamanho += bloco.length;
    if (tamanho > MAX_BYTES) {
      req.resume();
      return;
    }
    blocos.push(bloco);
  }
  const dados: unknown = JSON.parse(Buffer.concat(blocos).toString('utf8'));
  if (dados && typeof dados === 'object' && 'html' in dados && typeof dados.html === 'string') return dados.html;
  return undefined;
}

export async function atenderPdf(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') {
    res.writeHead(415).end();
    return;
  }
  if (Number(req.headers['content-length']) > MAX_BYTES) {
    res.writeHead(413).end();
    return;
  }
  if (renderizando) {
    res.writeHead(503).end();
    return;
  }
  renderizando = true;
  try {
    const html = await lerHtml(req);
    if (!html) {
      res.writeHead(400).end();
      return;
    }
    const browser = await abrirNavegadorPdf();
    const limite = setTimeout(() => {
      void browser.close().catch(() => {});
    }, 45_000);
    try {
      const page = await browser.newPage({ javaScriptEnabled: false, serviceWorkers: 'block', acceptDownloads: false });
      await page.route('**/*', (route) =>
        route.request().isNavigationRequest() &&
        route.request().frame() === page.mainFrame() &&
        route.request().url() === ORIGEM_RENDER
          ? route.fulfill({
              body: html,
              contentType: 'text/html; charset=utf-8',
              headers: { 'Content-Security-Policy': CSP },
            })
          : route.abort(),
      );
      await page.goto(ORIGEM_RENDER, { timeout: 20_000 });
      const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store' }).end(pdf);
    } finally {
      clearTimeout(limite);
      await browser.close();
    }
  } catch (erro) {
    console.error('[nuwell:pdf] Falha ao gerar o arquivo:', erro);
    if (!res.headersSent) res.writeHead(500).end();
  } finally {
    renderizando = false;
  }
}
