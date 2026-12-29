// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Repro browser da composição em duas colunas no slide 14 real.
// Lê o NDJSON como fixture somente; todas as rotas /api/** são interceptadas
// e os PUTs ficam num Map em memória, sem gravar em projetos/.
// Rodar com o Vite em execução: FRONTEND_URL=http://127.0.0.1:5190/ node scripts/repro-duas-colunas.mjs

import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const deckPath = resolve('projetos/cidade-de-15-minutos/deck.ndjson');
const deckFonte = readFileSync(deckPath, 'utf8');
const dirCapturas = '/tmp/repro-duas-colunas';
mkdirSync(dirCapturas, { recursive: true });

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  console.error('Playwright não encontrado no workspace; não instale dependências para esta reprodução.');
  process.exit(2);
}

const urlBase = process.env.FRONTEND_URL ?? 'http://127.0.0.1:5190/';
const chamadasApi = [];
const projetosFalsos = new Map();
const errosPagina = [];
const runtimeUrls = {};
const runtimePaths = {
  editor: '/src/lib/state/editor.svelte.ts',
  autossave: '/src/lib/projetos/autossave.svelte.ts',
};
let revisao = 0;
const browser = await chromium.launch({ channel: 'chrome', headless: process.env.HEADED !== '1' });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
const page = await context.newPage();

page.on('request', (request) => {
  try {
    const pathname = new URL(request.url()).pathname;
    for (const [name, route] of Object.entries(runtimePaths)) {
      if (pathname === route) runtimeUrls[name] = request.url();
    }
  } catch {
    /* ignora URL não HTTP */
  }
});
page.on('pageerror', (error) => errosPagina.push(String(error)));

// O deck usado no primeiro GET vem da leitura acima. Toda gravação de autosave
// atualiza somente este Map; nenhuma chamada passa ao servidor de arquivos.
await page.route('**/api/**', async (route) => {
  const request = route.request();
  const url = new URL(request.url());
  const method = request.method().toUpperCase();
  const call = { method, path: url.pathname, status: null };
  chamadasApi.push(call);
  const reply = async (status, body) => {
    call.status = status;
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  };
  if (method === 'GET' && url.pathname === '/api/projetos') {
    return reply(200, {
      projetos: [
        {
          nome: 'cidade-de-15-minutos',
          titulo: 'Fixture de duas colunas',
          revisao: 'fixture-read-only',
          modificadoEm: '2026-10-12T00:00:00.000Z',
        },
      ],
    });
  }
  if (method === 'GET' && /^\/api\/projetos\/[^/]+$/.test(url.pathname)) {
    const stored = projetosFalsos.get(url.pathname);
    return reply(
      200,
      stored ?? { nome: url.pathname.split('/').at(-1), revisao: 'fixture-read-only', texto: deckFonte },
    );
  }
  if (method === 'PUT' && /^\/api\/projetos\/[^/]+$/.test(url.pathname)) {
    const payload = request.postDataJSON();
    assert.equal(typeof payload.texto, 'string', 'autosave envia NDJSON textual');
    assert.ok(payload.texto.endsWith('\n'), 'NDJSON salvo termina em newline');
    const nextRevision = `memoria-${++revisao}`;
    projetosFalsos.set(url.pathname, {
      nome: url.pathname.split('/').at(-1),
      revisao: nextRevision,
      texto: payload.texto,
    });
    return reply(200, { revisao: nextRevision });
  }
  return reply(404, { erro: `Rota interceptada: ${method} ${url.pathname}` });
});

// Evita que HMR de edições paralelas substitua os módulos durante a medição.
await page.routeWebSocket('**/*', () => {});

function runtime(name) {
  assert.ok(runtimeUrls[name], `URL real do módulo ${name} não foi observada`);
  return runtimeUrls[name];
}

async function waitEditor() {
  await page.waitForSelector('#slide-legibility-trigger', { timeout: 20000 });
  await page.evaluate(async (url) => {
    const { autossave } = await import(url);
    const deadline = Date.now() + 15000;
    while (!autossave.pronto && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    if (!autossave.pronto) throw new Error(`Leitura inicial não terminou: ${autossave.estado}`);
  }, runtime('autossave'));
}

async function readEditor() {
  return page.evaluate(async (url) => {
    const { editor } = await import(url);
    return {
      snapshot: JSON.stringify(editor.slides),
      passos: editor.passos,
      slides: editor.slides,
      active: editor.active,
    };
  }, runtime('editor'));
}

try {
  await page.goto(urlBase, { waitUntil: 'domcontentloaded' });
  await waitEditor();

  const fixture = await page.evaluate(
    async ({ raw, editorUrl }) => {
      const codec = await import('/src/lib/deck/ndjson.ts');
      const parsed = codec.abrir(raw);
      if (!parsed.ok) throw new Error(`NDJSON lido não abre: ${parsed.erro}`);
      const sourceSlide = parsed.deck.slides.find((slide) => slide.id === 14);
      if (!sourceSlide) throw new Error('O deck lido não contém slide interno 14.');
      const originalText = sourceSlide.blocks.find((block) => block.id === 'derivacao')?.data?.texto;
      if (typeof originalText !== 'string') throw new Error('O slide 14 perdeu o bloco derivacao no parse NDJSON.');
      const { editor } = await import(editorUrl);
      editor.selectSlide(editor.slides.findIndex((slide) => slide.id === 14));
      if (editor.slide?.id !== 14) throw new Error(`Slide ativo inesperado: ${editor.slide?.id}`);
      window.__reproDuasColunasEditor = editor;
      return {
        slide: structuredClone(sourceSlide),
        originalText,
        deckTitle: parsed.deck.titulo,
        editorSlides: editor.slides.length,
        sourceMathMarkers: [...originalText.matchAll(/\\\[|\\begin\{align\*\}/g)].length,
      };
    },
    { raw: deckFonte, editorUrl: runtime('editor') },
  );

  const baseline = await readEditor();
  assert.equal(fixture.editorSlides, 16, 'fixture real mantém a apresentação completa');
  const sourceBlock = fixture.slide.blocks.find((block) => block.id === 'derivacao');
  assert.equal(sourceBlock.data.texto, fixture.originalText);
  assert.ok(fixture.originalText.includes('\\begin{align*}'), 'a derivação tem ambiente align*');
  assert.ok(fixture.originalText.includes('\\psi_n'), 'a normalização mantém a notação da função de onda');

  await page.click('#slide-legibility-trigger');
  await page.waitForFunction(() => document.querySelector('dialog[data-janela="split-assistant"]')?.open);
  const previewButton = page.getByRole('button', { name: 'Pré-visualizar duas colunas' });
  await previewButton.waitFor({ state: 'visible', timeout: 15000 });
  const optIn = page.locator('#auto-two-columns');
  if (await optIn.count())
    assert.equal(await optIn.isChecked(), true, 'duas colunas começa explicitamente selecionado');
  await previewButton.click();

  const status = page.locator('dialog[data-janela="split-assistant"] [role="status"]');
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if (await page.getByRole('button', { name: 'Aplicar opção segura' }).count()) {
      const apply = page.getByRole('button', { name: 'Aplicar opção segura' });
      if (!(await apply.isDisabled()) || (await status.count())) break;
    }
    await page.waitForTimeout(1000);
  }
  const radio = page.locator('.auto-option').filter({ hasText: 'Duas colunas no mesmo slide' }).first();
  await radio.waitFor({ state: 'visible', timeout: 10000 });
  await radio.locator('input[type="radio"]').check();
  await page.waitForTimeout(100);

  const candidateReport = await page.evaluate(() => {
    const option = [...document.querySelectorAll('.auto-option')].find((node) =>
      node.textContent?.includes('Duas colunas no mesmo slide'),
    );
    const preview = document.querySelector('.auto-results .auto-preview .deck-slide');
    const metrics = [...document.querySelectorAll('.auto-results .auto-metrics')].map((node) =>
      node.textContent?.trim(),
    );
    const content = preview?.querySelector('.deck-content');
    const measurementDiagnostics = [...(preview?.querySelectorAll('[data-block]') ?? [])].map((block) => {
      const selectors =
        'h1, h2, h3, h4, p, li, blockquote, cite, figcaption, div, span, strong, b, em, i, small, sub, sup';
      const candidates = [...(block.matches(selectors) ? [block] : []), ...block.querySelectorAll(selectors)];
      const failures = [];
      for (const element of candidates) {
        if (element.closest('.visually-hidden')) continue;
        const text = element.textContent?.trim();
        if (!text || element.getClientRects().length === 0) continue;
        const style = getComputedStyle(element);
        if (style.display === 'none' || style.visibility === 'hidden' || style.fontSize === '0px') continue;
        const sample = element.closest('.latex-math')
          ? text
          : /\p{Script=Latin}/u.test(text)
            ? 'x'
            : /^[\p{N}\p{P}\s%‰°+\-×÷=<>]+$/u.test(text)
              ? text
              : null;
        if (sample === null) {
          failures.push({
            selector: element.tagName,
            class: element.className,
            cause: 'amostra fora dos alfabetos medidos',
            text: text.slice(0, 100),
            font: style.font,
          });
          continue;
        }
        let checked = false;
        try {
          checked = document.fonts.check(style.font, sample);
        } catch {}
        if (!checked) {
          failures.push({
            selector: element.tagName,
            class: element.className,
            cause: 'FontFaceSet.check=false',
            sample: sample.slice(0, 100),
            font: style.font,
            fontSize: style.fontSize,
          });
          continue;
        }
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          failures.push({ selector: element.tagName, class: element.className, cause: 'canvas indisponível' });
          continue;
        }
        const expected = Number.parseFloat(style.fontSize);
        ctx.font = '123px serif';
        ctx.font = style.font;
        const applied = Number.parseFloat(ctx.font.match(/(?:^|\s)([\d.]+)px(?:\s*\/|\s|$)/)?.[1] ?? '');
        if (!Number.isFinite(expected) || !Number.isFinite(applied) || Math.abs(applied - expected) > 0.01) {
          failures.push({
            selector: element.tagName,
            class: element.className,
            cause: 'font do canvas não confere com CSS',
            expected,
            applied,
            serialized: ctx.font,
            css: style.font,
          });
        }
      }
      return { block: block.dataset.block, failures: failures.slice(0, 8) };
    });
    return {
      option: option?.textContent?.trim(),
      selected: Boolean(option?.querySelector('input')?.checked),
      metrics,
      reasons: [...document.querySelectorAll('.auto-results details')].map((node) => node.textContent?.trim()),
      status: document.querySelector('dialog[data-janela="split-assistant"] .split-gain')?.innerText?.trim(),
      layout: preview?.getAttribute('data-layout'),
      columns: content ? getComputedStyle(content).gridTemplateColumns : null,
      titleRect: (() => {
        const node = preview?.querySelector('[data-block="title"]');
        const r = node?.getBoundingClientRect();
        return r && { x: r.x, y: r.y, width: r.width, height: r.height };
      })(),
      bodyRects: [...(preview?.querySelectorAll('[data-block^="derivacao"]') ?? [])].map((node) => {
        const r = node.getBoundingClientRect();
        return {
          id: node.getAttribute('data-block'),
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
          math: node.querySelectorAll('.latex-math').length,
          text: node.textContent?.trim().slice(0, 140),
        };
      }),
      alignCount: preview?.querySelectorAll('.latex-math').length ?? 0,
      visibleMathMarkup: preview
        ? [...preview.querySelectorAll('.latex-math > span:first-child')].filter(
            (node) => node.getClientRects().length > 0,
          ).length
        : 0,
      hiddenMathMl: preview ? preview.querySelectorAll('.latex-math .visually-hidden math').length : 0,
      measurementDiagnostics,
    };
  });
  console.log(`Prévia duas colunas: ${JSON.stringify(candidateReport)}`);
  assert.equal((await readEditor()).snapshot, baseline.snapshot, 'prévia de duas colunas não altera os slides');
  assert.equal((await readEditor()).passos, baseline.passos, 'prévia não cria undo');
  assert.match(candidateReport.option ?? '', /Duas colunas no mesmo slide/);
  assert.equal(candidateReport.layout, 'columns', 'a alternativa renderiza o layout columns');
  assert.equal(candidateReport.bodyRects.length, 2, 'a prévia renderiza dois blocos de derivação');
  assert.ok(
    candidateReport.bodyRects[0].x !== candidateReport.bodyRects[1].x,
    'as duas derivações ocupam colunas horizontais distintas',
  );
  assert.ok(
    candidateReport.titleRect?.width > candidateReport.bodyRects[0].width * 1.8,
    'o título e subtítulo usam a faixa completa acima das duas colunas',
  );
  assert.equal(candidateReport.alignCount, fixture.sourceMathMarkers, 'a prévia mantém cada fórmula matemática');
  assert.equal(
    candidateReport.visibleMathMarkup,
    fixture.sourceMathMarkers,
    'a marcação visual das fórmulas tem caixa visível na prévia',
  );
  assert.equal(
    candidateReport.hiddenMathMl,
    fixture.sourceMathMarkers,
    'a representação MathML acessível não desaparece na prévia',
  );

  await page.screenshot({ path: resolve(dirCapturas, 'duas-colunas-desktop.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: resolve(dirCapturas, 'duas-colunas-mobile.png') });
  await page.setViewportSize({ width: 1440, height: 1000 });

  const apply = page.getByRole('button', { name: 'Aplicar opção segura' });
  assert.equal(
    await apply.isDisabled(),
    false,
    `opção precisa estar segura e aplicável: ${candidateReport.option}; ${candidateReport.metrics.join(' || ')}`,
  );
  await apply.click();
  await page.waitForFunction(() => !document.querySelector('dialog[data-janela="split-assistant"]')?.open);
  const applied = await readEditor();
  assert.equal(applied.slides.length, baseline.slides.length, 'otimização permanece em um slide');
  assert.equal(applied.passos, baseline.passos + 1, 'aplicar duas colunas cria uma única entrada de undo');
  const slide14 = applied.slides.find((slide) => slide.id === 14);
  assert.ok(slide14, 'slide 14 continua no deck');
  assert.equal(slide14.layout, 'columns', 'slide aplicado usa layout de duas colunas');
  const textBlocks = slide14.blocks.filter((block) => block.type === 'texto');
  assert.equal(textBlocks.length, 2, 'o parágrafo foi dividido em exatamente dois blocos de texto');
  const leftText = textBlocks[0].data.texto;
  const rightText = textBlocks[1].data.texto;
  assert.equal(
    leftText + '\n\n' + rightText,
    fixture.originalText,
    'os segmentos recompõem byte a byte o texto da derivação',
  );
  assert.match(leftText, /autofunção agora fica apenas com o seno/);
  assert.match(leftText, /\\\[\s*\\psi_n/);
  assert.match(rightText, /Para normalizar:/);
  assert.match(rightText, /\\begin\{align\*\}[\s\S]*\\end\{align\*\}/, 'align* fica inteiro na coluna direita');
  const appliedMath = await page.locator('#main-preview .latex-math').count();
  assert.equal(
    appliedMath,
    fixture.sourceMathMarkers,
    'todas as expressões matemáticas renderizadas continuam presentes',
  );
  assert.equal(
    await page.locator('#main-preview .latex-math .visually-hidden math').count(),
    fixture.sourceMathMarkers,
    'a representação MathML acessível também se mantém para cada expressão',
  );

  await page.waitForTimeout(1100);
  const saved = [...projetosFalsos.values()].at(-1);
  assert.ok(saved, 'autosave foi exercitado no armazenamento falso em memória');
  const roundTrip = await page.evaluate(async (text) => {
    const codec = await import('/src/lib/deck/ndjson.ts');
    const result = codec.abrir(text);
    if (!result.ok) throw new Error(`NDJSON aplicado não reabre: ${result.erro}`);
    return result.deck;
  }, saved.texto);
  assert.equal(roundTrip.slides.length, baseline.slides.length, 'NDJSON conserva o número de slides');
  const roundTripSlide = roundTrip.slides.find((slide) => slide.id === 14);
  assert.equal(roundTripSlide.layout, 'columns');
  assert.equal(
    roundTripSlide.blocks
      .filter((block) => block.type === 'texto')
      .map((block) => block.data.texto)
      .join('\n\n'),
    fixture.originalText,
    'NDJSON conserva a derivação integral e na ordem',
  );

  await page.keyboard.press('Control+z');
  await page.waitForFunction((steps) => window.__reproDuasColunasEditor?.passos === steps, baseline.passos, {
    timeout: 5000,
  });
  const undone = await readEditor();
  assert.equal(undone.snapshot, baseline.snapshot, 'undo restaura profundamente o deck real original');

  assert.ok(
    chamadasApi.length > 0 && chamadasApi.every((call) => ['GET', 'PUT'].includes(call.method)),
    'todas as requisições de projeto foram interceptadas',
  );
  assert.ok(
    chamadasApi.some((call) => call.method === 'GET' && call.status === 200),
    'o deck foi entregue por GET 200 sintético',
  );
  assert.ok(
    chamadasApi.some((call) => call.method === 'PUT' && call.status === 200),
    'autosave ficou contido no Map em memória',
  );
  assert.deepEqual(errosPagina, [], 'sem erros de página não tratados');
  console.log(
    `PASS: duas colunas no slide real 14; ${chamadasApi.length} chamadas API interceptadas; conteúdo e MathML preservados.`,
  );
  console.log(`Capturas: ${dirCapturas}/duas-colunas-desktop.png e duas-colunas-mobile.png`);
} finally {
  await browser.close();
}
