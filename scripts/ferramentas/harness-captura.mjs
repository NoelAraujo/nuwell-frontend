import '../exigir-limite-memoria.mjs';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

// Um slide ({slide, passo}) ou vários no mesmo navegador ({alvos: [{slide, passo}]}): sai uma linha JSON por captura.
const { deck, alvos, ...unico } = JSON.parse(await readFile('/dev/stdin', 'utf8'));
const pasta = await mkdtemp(join(tmpdir(), 'nuwell-captura-'));
let servidor, navegador;
try {
  process.env.NUWELL_PROJECT_ROOT = pasta;
  servidor = await createServer({
    cacheDir: join(pasta, 'cache'),
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0, hmr: false },
  });
  await servidor.listen();
  const local = 'http://127.0.0.1:' + servidor.httpServer.address().port;
  navegador = await chromium.launch({
    channel: 'chrome',
    chromiumSandbox: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const pagina = await navegador.newPage({ viewport: { width: 1200, height: 750 } });
  const falhas = [];
  const anotar = (texto) => {
    if (falhas.length < 20 && !falhas.includes(texto)) falhas.push(texto.slice(0, 300));
  };
  pagina.on('pageerror', (e) => anotar('erro: ' + e.message));
  pagina.on('console', (m) => {
    if (m.type() === 'error' && !/WebSocket|websocket|ERR_FAILED/.test(m.text())) anotar('console: ' + m.text());
  });
  pagina.on('response', (r) => {
    if (r.status() >= 400) anotar(r.status() + ' ' + r.url().replace(local, ''));
  });
  const css = (await readFile('index.html', 'utf8')).match(/<link rel="stylesheet"[^>]+>/g)?.join('') ?? '';
  await pagina.route('**/*', (r) => {
    const url = new URL(r.request().url());
    if (url.href === local + '/__captura')
      return r.fulfill({
        contentType: 'text/html',
        body:
          '<!doctype html><html lang="pt-BR"><head>' +
          css +
          '</head><body style="margin:0"><main style="width:100vw;height:100vh;position:relative"></main></body></html>',
      });
    const caminho = new URL(decodeURIComponent(url.pathname), local).pathname;
    if (url.origin === local && caminho.startsWith('/examples/tour-nuwell/'))
      return r.fulfill({ contentType: 'text/javascript', body: "export default '';" });
    if (
      url.origin === local &&
      (/^\/(?:src|vite|node_modules|fonts|vendor|public)\//.test(caminho) ||
        // Arquivos públicos que os blocos baixam, e o compilador TikZ próprio.
        /^\/(?:assets|cenas3d|decoders|figure-studio|mockups\/figuras-tikz\/vendor)\//.test(caminho) ||
        /^\/@(?:vite|id|react-refresh)(?:\/|$)/.test(caminho) ||
        caminho.startsWith('/@fs' + pasta + '/cache/'))
    )
      return r.continue();
    anotar('bloqueado: ' + url.href.replace(local, ''));
    return r.abort();
  });
  const capturar = async ({ slide, passo = null }) => {
    falhas.length = 0;
    await pagina.goto(local + '/__captura');
    const contexto = await pagina
      .evaluate(
        async ({ deck, slide, passo }) => {
          const resposta = await fetch('/src/main.ts');
          const modulo = (await resposta.text()).match(/from\s+"([^"]*\/deps\/svelte(?:\.js)?[^"]*)"/)?.[1];
          if (!modulo) throw new Error('Módulo Svelte indisponível.');
          const { mount } = await import(modulo);
          const { default: DeckSlide } = await import('/src/lib/components/DeckSlide.svelte');
          const { abrir } = await import('/src/lib/deck/ndjson.ts');
          const lido = abrir(deck);
          if (!lido.ok || !lido.deck.slides[slide - 1]) throw new Error(lido.erro || 'Slide inexistente.');
          const { collectSlideFragments } = await import('/src/lib/slides/slideFragments.ts');
          const { scheduleFragments, fragmentStepCount } = await import('/src/lib/slides/fragmentSchedule.ts');
          const alvo = lido.deck.slides[slide - 1];
          const granularity = {
            text: 'block',
            list: 'block',
            block: 'block',
            equation: 'block',
            code: 'block',
            table: 'block',
          };
          const ultimoPasso = Math.max(
            0,
            fragmentStepCount(scheduleFragments(collectSlideFragments(alvo, granularity, false))) - 1,
          );
          if (passo > ultimoPasso) throw new Error(`O slide ${slide} vai do passo 0 ao ${ultimoPasso}.`);
          // Sem isto, destaque1 a destaque4 saem na cor do texto.
          const { atualizarCoresHarmonicas } = await import('/src/lib/block-studio/cores.ts');
          atualizarCoresHarmonicas();
          mount(DeckSlide, {
            target: document.querySelector('main'),
            props: {
              slide: alvo,
              skeleton: false,
              ...(passo !== null && { presentation: { active: true, mode: 'reveal', step: passo, granularity } }),
            },
          });
          return { slide, passo, ultimoPasso };
        },
        { deck, slide, passo },
      )
      .catch((e) => {
        throw new Error(e.message + '\n' + falhas.join('\n'));
      });
    await pagina.locator('.deck-slide').waitFor({ timeout: 10000 });
    await pagina.evaluate(() => document.fonts.ready);
    await pagina
      .waitForFunction(
        () =>
          [...document.querySelectorAll('.cena3d')].every((e) => !e.checkVisibility() || e.dataset.pronto === 'true'),
        null,
        { timeout: 14000 },
      )
      .catch(() => {});
    const FIGURAS = '[data-tikz-pendente], [data-mermaid-pendente], .tikz-figure, .mermaid-figure';
    // O motor TeX compila no navegador e pode levar vários segundos.
    await pagina
      .waitForFunction(
        (seletor) =>
          [...document.querySelectorAll(seletor)].every((e) => {
            const f = e.matches('.tikz-figure, .mermaid-figure') ? e : e.querySelector('.tikz-figure, .mermaid-figure');
            return !e.checkVisibility() || ['ready', 'error'].includes(f?.dataset.state);
          }),
        FIGURAS,
        { timeout: 25000 },
      )
      .catch(() => {});
    const diagnostico = await pagina.evaluate(() => {
      // Menor letra do bloco já com o encolhimento do encaixe, em px de um slide de 1200 px. Índices de fórmulas não contam.
      const LETRA_MINIMA = 18;
      const quadro = document.querySelector('.deck-slide');
      const escala =
        ((quadro.getBoundingClientRect().width / quadro.offsetWidth) * 1200) / quadro.getBoundingClientRect().width;
      const letra = (bloco) => {
        const tamanhos = [];
        const medir = (e) => tamanhos.push(parseFloat(getComputedStyle(e).fontSize) * (e.currentCSSZoom ?? 1) * escala);
        // A dedução animada usa .katex direto, sem .latex-math; dentro dele há espaçadores de 1 px.
        for (const e of bloco.querySelectorAll('.latex-math, .ded-cena .katex')) if (e.checkVisibility()) medir(e);
        const textos = document.createTreeWalker(bloco, NodeFilter.SHOW_TEXT);
        while (textos.nextNode()) {
          const e = textos.currentNode.parentElement;
          if (
            textos.currentNode.data.trim() &&
            !e.closest('.latex-math, .katex, .visually-hidden, svg, button, style, .cena3d') &&
            e.checkVisibility()
          )
            medir(e);
        }
        return tamanhos.length ? Math.round(Math.min(...tamanhos)) : null;
      };
      const blocos = [...document.querySelectorAll('[data-block]:not([hidden])')].filter((e) => e.checkVisibility());
      return {
        letraPequena: blocos
          .map((e) => ({ id: e.dataset.block, px: letra(e) }))
          .filter((b) => b.px !== null && b.px < LETRA_MINIMA)
          .map(
            (b) =>
              `${b.id}: letra de ${b.px} px, mínimo ${LETRA_MINIMA}. Dê mais altura ao bloco, junte equações ou divida o slide.`,
          ),
        cenas: [...document.querySelectorAll('.cena3d')]
          .filter((e) => e.checkVisibility())
          .map((e) => ({
            etapa: Number(e.dataset.etapa) + 1,
            pronta: e.dataset.pronto === 'true',
          })),
        figuras: [...document.querySelectorAll('.tikz-figure, .mermaid-figure')]
          .filter((e) => e.checkVisibility())
          .map((e) => ({
            id: e.closest('[data-block]')?.dataset.block,
            pronta: e.dataset.state === 'ready',
            ...(e.dataset.state === 'error' && { erro: e.textContent.trim().replace(/\s+/g, ' ').slice(0, 400) }),
          })),
        // Um cifrão visível indica LaTeX que o KaTeX recusou.
        formulasPendentes: [...document.querySelectorAll('.cena3d-cartao, .cena3d-pin')]
          .filter((e) => e.checkVisibility() && /\$|\\[([]/.test(e.textContent))
          .map((e) => e.textContent.trim().slice(0, 160)),
        cartoesCortados: [...document.querySelectorAll('.cena3d-cartao')].filter(
          (e) => e.checkVisibility() && e.scrollHeight > e.clientHeight + 3,
        ).length,
        blocos: blocos.map((e) => ({
          id: e.dataset.block,
          letra: letra(e),
          rolagem: e.scrollHeight > e.clientHeight + 3,
        })),
      };
    });
    // Em lote, a entrada animada dos blocos precisa terminar antes da imagem.
    if (alvos) await pagina.waitForTimeout(900);
    const imagem = await pagina.locator('.deck-slide').screenshot({ timeout: 15000 });
    // O flock do limitador escreve no mesmo stdout: as quebras isolam o JSON na linha dele.
    process.stdout.write(
      '\n' + JSON.stringify({ ...contexto, ...diagnostico, falhas, png: imagem.toString('base64') }) + '\n',
    );
  };
  if (!alvos) await capturar(unico);
  // Em lote, um slide com defeito não perde os outros.
  for (const alvo of alvos ?? [])
    await capturar(alvo).catch((e) =>
      process.stdout.write('\n' + JSON.stringify({ ...alvo, erro: e.message.slice(0, 400) }) + '\n'),
    );
} finally {
  await navegador?.close();
  await servidor?.close();
  await rm(pasta, { recursive: true, force: true });
}
