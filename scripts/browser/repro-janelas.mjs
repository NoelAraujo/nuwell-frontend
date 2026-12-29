// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Prova no navegador de verdade: a janela de configuração volta na MESMA posição e
// dimensão depois do F5, a aba ativa volta junto, e fechar continua fechado.
//
// Rodar com o dev server no ar:
//   cd nuwell-frontend && node scripts/repro-janelas.mjs
// Variáveis: FRONTEND_URL (padrão http://127.0.0.1:5190), HEADED=1 (ver a janela).
//
// Playwright vem do node_modules da raiz do workspace (não é dependência deste
// pacote): o script falha com recado claro se ele não estiver disponível.
import assert from 'node:assert/strict';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  console.error('Playwright não encontrado. Rode da raiz do workspace (node_modules/playwright) ou instale-o.');
  process.exit(2);
}

const URL_BASE = process.env.FRONTEND_URL ?? 'http://127.0.0.1:5190/';
const tolerancia = 2;
const perto = (a, b) => Math.abs(a - b) <= tolerancia;

const browser = await chromium.launch({ channel: 'chrome', headless: process.env.HEADED !== '1' });
// `reducedMotion: reduce` desliga a animação de entrada (`prefers-reduced-motion`)
// para a medida da caixa não pegar o `scale(.985)` no meio do caminho.
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  reducedMotion: 'reduce',
});
const page = await context.newPage();

const falhas = [];
page.on('pageerror', (erro) => falhas.push(`pageerror: ${erro}`));

const seletorJanela = (id) => `dialog[data-janela="${id}"]`;

async function aberta(id) {
  return page.locator(`${seletorJanela(id)}[open]`).count();
}

async function esperarAberta(id) {
  await page.waitForFunction((sel) => document.querySelector(sel)?.open === true, `${seletorJanela(id)}`, {
    timeout: 8000,
  });
}

async function esperarFechada(id) {
  await page.waitForFunction((sel) => !document.querySelector(sel)?.open, `${seletorJanela(id)}`, { timeout: 8000 });
}

async function caixa(id) {
  const b = await page.locator(seletorJanela(id)).boundingBox();
  assert.ok(b, `sem caixa para ${id}`);
  return { x: b.x, y: b.y, largura: b.width, altura: b.height };
}

/** Arrasta a janela pela alça e devolve a caixa nova. */
async function arrastar(id, dx, dy) {
  const alca = page.locator(`${seletorJanela(id)} .janela-alca`);
  const b = await alca.boundingBox();
  await page.mouse.move(b.x + 40, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 40 + dx, b.y + b.height / 2 + dy, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(120);
  return caixa(id);
}

/** Redimensiona pelo pino e devolve a caixa nova. */
async function redimensionar(id, dx, dy) {
  const pino = page.locator(`${seletorJanela(id)} .janela-redimensionar`);
  const b = await pino.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(120);
  return caixa(id);
}

function conferir(rotulo, real, esperado) {
  const ok = ['x', 'y', 'largura', 'altura'].every((chave) => perto(real[chave], esperado[chave]));
  console.log(`${ok ? 'ok  ' : 'FALHA'} ${rotulo}: ${JSON.stringify(real)} esperado ${JSON.stringify(esperado)}`);
  assert.ok(ok, rotulo);
}

await page.goto(URL_BASE, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#slide-settings-trigger', { timeout: 15000 });
// Sessão limpa: o teste mede o que ELE grava.
await page.evaluate(() => {
  localStorage.clear();
  sessionStorage.clear();
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#slide-settings-trigger', { timeout: 15000 });

// 1) Abrir, arrastar e redimensionar.
await page.click('#slide-settings-trigger');
await esperarAberta('slide-settings');
const depoisDoArrasto = await arrastar('slide-settings', 140, 70);
const depoisDoTamanho = await redimensionar('slide-settings', 90, 50);
assert.ok(depoisDoTamanho.largura > depoisDoArrasto.largura, 'o pino precisa ter aumentado a largura');
assert.ok(depoisDoTamanho.altura > depoisDoArrasto.altura, 'o pino precisa ter aumentado a altura');

// 2) F5 devolve a janela aberta, no mesmo lugar e tamanho.
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#slide-settings-trigger', { timeout: 15000 });
await esperarAberta('slide-settings');
conferir('F5 restaura a caixa', await caixa('slide-settings'), depoisDoTamanho);

// 3) A aba ativa volta junto.
await page.click(`${seletorJanela('slide-settings')} [data-section="appearance"]`);
await page.waitForSelector(`${seletorJanela('slide-settings')} [data-section="appearance"].is-active`, {
  timeout: 5000,
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#slide-settings-trigger', { timeout: 15000 });
await esperarAberta('slide-settings');
assert.equal(
  await page.locator(`${seletorJanela('slide-settings')} [data-section="appearance"].is-active`).count(),
  1,
  'a seção Aparência precisa voltar ativa',
);

// 4) A geometria está no localStorage e a sessão no sessionStorage.
const guardado = await page.evaluate(() => ({
  geometria: localStorage.getItem('nuwell-novo-frontend:janela:slide-settings'),
  sessao: sessionStorage.getItem('nuwell-novo-frontend:sessao'),
}));
assert.ok(guardado.geometria?.includes('"largura"'), 'faltou a geometria no localStorage');
assert.ok(guardado.sessao?.includes('slide-settings'), 'faltou a janela aberta na sessão');

// 5) Esc fecha; e fechar continua fechado depois do F5.
await page.keyboard.press('Escape');
await esperarFechada('slide-settings');
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#slide-settings-trigger', { timeout: 15000 });
assert.equal(await aberta('slide-settings'), 0, 'janela fechada não pode reabrir no F5');

// 6) A janela global (modal, com backdrop) segue o mesmo caminho.
await page.click('#settings-trigger');
await esperarAberta('global-settings');
const globalMovida = await arrastar('global-settings', -120, 60);
const globalMaior = await redimensionar('global-settings', 80, 40);
assert.ok(globalMaior.largura > globalMovida.largura, 'a janela global precisa redimensionar');
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#settings-trigger', { timeout: 15000 });
await esperarAberta('global-settings');
conferir('F5 restaura a janela global', await caixa('global-settings'), globalMaior);
await page.keyboard.press('Escape');
await esperarFechada('global-settings');

await browser.close();

if (falhas.length) {
  console.error('Erros de página:', falhas);
  process.exit(1);
}
console.log('\nJanelas: posição, tamanho, aba e "aberta" sobrevivem ao F5.');
