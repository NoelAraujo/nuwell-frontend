// Caso do grupo app (veio de scripts/acessibilidade-responsivo-browser.test.mjs).
// MEMÓRIA: não remover este import. Use npm test -- scripts/acessibilidade-responsivo-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { aguardarCondicao } from '../lib/aguardar.mjs';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

const DECK =
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Acessibilidade' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'TESTE', rodape: '', cantosRetos: false },
      g: { base: 'coluna', colunas: [1], linhas: [1, 1], areas: [['title'], ['intro']], rolagem: true },
    },
    { i: 'title', T: 'titulo', d: { titulo: 'Título acessível', subtitulo: 'Subtítulo' } },
    { i: 'intro', T: 'texto', d: { texto: 'Parágrafo de teste.' } },
    {
      i: 's0000002',
      T: 'slide',
      d: { categoria: 'TESTE', rodape: '', cantosRetos: false },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['title2']], rolagem: true },
    },
    { i: 'title2', T: 'titulo', d: { titulo: 'Segundo slide', subtitulo: '' } },
  ]
    .map((item) => JSON.stringify(item))
    .join('\n') + '\n';

async function launchBrowser() {
  try {
    return await abrirNavegador({ channel: 'chrome', headless: true });
  } catch {
    for (const executablePath of ['/usr/bin/chromium-browser', '/usr/bin/chromium', '/usr/bin/google-chrome']) {
      try {
        return await abrirNavegador({ executablePath, headless: true, args: ['--no-sandbox'] });
      } catch {
        /* tenta o próximo */
      }
    }
    throw new Error('Chrome/Chromium não encontrado para o teste de navegador.');
  }
}

// Nome acessível simplificado (aria-labelledby/aria-label/label/texto/title/placeholder/alt).
const NOME_ACESSIVEL = `(el) => {
  const visivel = (n) => {
    const s = getComputedStyle(n);
    if (s.display === 'none' || s.visibility === 'hidden') return false;
    const r = n.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const texto = (n) => (n.innerText || n.textContent || '').replace(/\\s+/g, ' ').trim();
  const ids = (el.getAttribute('aria-labelledby') || '').split(/\\s+/).filter(Boolean);
  const porId = ids.map((id) => document.getElementById(id)).filter(Boolean).map(texto).join(' ');
  if (porId) return porId;
  const aria = (el.getAttribute('aria-label') || '').trim();
  if (aria) return aria;
  if (el.labels && el.labels.length) return Array.from(el.labels).map(texto).join(' ').trim();
  const t = texto(el);
  if (t) return t;
  if (el.tagName === 'IMG') return (el.getAttribute('alt') || '').trim();
  return ((el.getAttribute('title') || el.getAttribute('placeholder') || '') + '').trim();
}`;

function auditarNomes(page) {
  return page.evaluate((fonte) => {
    const nome = eval(fonte);
    const seletor =
      'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="menuitem"], [role="checkbox"], [role="tab"]';
    const visivel = (n) => {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false;
      const r = n.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    return Array.from(document.querySelectorAll(seletor))
      .filter(visivel)
      .filter((el) => !el.disabled && el.getAttribute('aria-hidden') !== 'true')
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        classe: (el.className || '').toString().slice(0, 80),
        texto: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 50),
        nome: nome(el),
      }))
      .filter((r) => !r.nome);
  }, NOME_ACESSIVEL);
}

function medirTransbordo(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const excesso = doc.scrollWidth - doc.clientWidth;
    const largura = window.innerWidth;
    const culpados = [];
    for (const el of document.querySelectorAll('body *')) {
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || s.position === 'fixed') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > largura + 1 || r.left < -1) {
        culpados.push({
          tag: el.tagName.toLowerCase(),
          classe: (el.className || '').toString().slice(0, 70),
          esq: Math.round(r.left),
          dir: Math.round(r.right),
        });
      }
      if (culpados.length >= 8) break;
    }
    return { excesso, culpados };
  });
}

// Percorre os primeiros focáveis com Tab e verifica se há indicador de foco visível
// (outline, box-shadow no próprio elemento ou em um ancestral com :focus-within).
async function auditarFoco(page, limite = 18) {
  await page.evaluate(() => document.body.focus());
  const vistos = [];
  for (let i = 0; i < limite; i += 1) {
    await page.keyboard.press('Tab');
    const item = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body || el === document.documentElement) return null;
      const nome = (
        el.getAttribute('aria-label') ||
        el.innerText ||
        el.getAttribute('placeholder') ||
        el.getAttribute('title') ||
        ''
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 45);
      const pistas = [];
      for (let n = el, nivel = 0; n && nivel < 3; n = n.parentElement, nivel += 1) {
        const s = getComputedStyle(n);
        if (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 1) pistas.push(`outline:${nivel}`);
        if (s.boxShadow && s.boxShadow !== 'none') pistas.push(`sombra:${nivel}`);
      }
      const r = el.getBoundingClientRect();
      return {
        tag: el.tagName.toLowerCase(),
        classe: (el.className || '').toString().slice(0, 55),
        nome,
        pistas,
        dentro: r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1,
      };
    });
    if (!item) break;
    vistos.push(item);
  }
  return vistos;
}

test('acessibilidade e responsivo das telas principais', { timeout: 240000 }, async () => {
  const root = await raizDaSessao();
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server;
  let browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), DECK);
    server = await subirEditor({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    const base = `http://127.0.0.1:${server.httpServer.address().port}`;
    browser = await launchBrowser();
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));

    const relatorio = {};

    // ---------- Dashboard vazio ----------
    await page.goto(`${base}/projetos`, { waitUntil: 'networkidle' });
    await page.locator('.dash-page-title').waitFor({ state: 'visible' });
    relatorio.dashboard = {
      nomes: await auditarNomes(page),
      foco: await auditarFoco(page),
      larguras: {},
    };
    for (const [nome, width, height] of [
      ['360', 360, 740],
      ['768', 768, 900],
      ['1440', 1440, 960],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => document.readyState === 'complete');
      relatorio.dashboard.larguras[nome] = await medirTransbordo(page);
    }

    // Criar projeto só pelo teclado.
    await page.setViewportSize({ width: 1440, height: 960 });
    const novoProjeto = page.getByRole('button', { name: 'Novo projeto', exact: true });
    await novoProjeto.focus();
    await page.keyboard.press('Enter');
    const campoProjeto = page.locator('.dash-inline-new-project input[type="text"]');
    await campoProjeto.waitFor({ state: 'visible' });
    relatorio.criarProjeto = {
      focoNoCampo: await campoProjeto.evaluate((el) => el === document.activeElement),
      nomeDoCampo: await page.getByRole('textbox', { name: /Nome do projeto/ }).count(),
    };

    // ---------- Editor ----------
    await page.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.locator('#filmstrip-items .mesa-item-wrap').nth(1).waitFor({ state: 'attached' });
    await aguardarCondicao(
      page,
      async () => {
        const { autossave } = await import('/src/lib/projetos/autossave.svelte.ts');
        return autossave.pronto;
      },
      undefined,
      { mensagem: 'editor não carregou o deck' },
    );
    relatorio.editor = {
      nomes: await auditarNomes(page),
      foco: await auditarFoco(page),
      larguras: {},
    };
    for (const [nome, width, height] of [
      ['360', 360, 740],
      ['768', 768, 900],
      ['1440', 1440, 960],
    ]) {
      await page.setViewportSize({ width, height });
      relatorio.editor.larguras[nome] = await medirTransbordo(page);
    }

    // Zoom de 200%: viewport de 720 px CSS equivale ao layout com zoom 200% em 1440.
    await page.setViewportSize({ width: 720, height: 480 });
    relatorio.editor.zoom200 = await medirTransbordo(page);

    // Apresentação aberta pelo teclado.
    await page.setViewportSize({ width: 1440, height: 960 });
    const apresentar = page.getByRole('button', { name: /Apresentar/ }).first();
    await apresentar.focus();
    await page.keyboard.press('Enter');
    const dialogo = page.locator('#presentation-dialog');
    await dialogo.waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('#presentation-dialog')?.open === true);
    const contador = page.locator('#presentation-dialog .present-slide-counter');
    await contador.waitFor({ state: 'visible' });
    const tituloAntes = (await contador.innerText()).replace(/\s+/g, ' ').trim();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction((antes) => {
      const c = document.querySelector('#presentation-dialog .present-slide-counter');
      return c && c.innerText.replace(/\s+/g, ' ').trim() !== antes;
    }, tituloAntes);
    const tituloDepois = (await contador.innerText()).replace(/\s+/g, ' ').trim();
    relatorio.apresentacao = {
      nomeDialogo: await dialogo.getAttribute('aria-label'),
      slideAntes: tituloAntes,
      slideDepois: tituloDepois,
      nomes: await auditarNomes(page),
      foco: await auditarFoco(page, 12),
    };
    await page.keyboard.press('Escape');
    await dialogo.waitFor({ state: 'hidden' });

    // Movimento reduzido: nenhuma animação longa deve continuar rodando.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    relatorio.movimentoReduzido = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running')
        .map((a) => ({
          tipo: a.constructor.name,
          alvo: a.effect?.target?.className?.toString?.().slice(0, 50) || '',
          duracao: a.effect?.getTiming?.().duration,
        }))
        .slice(0, 10),
    );

    // ---------- Entrada do aluno ----------
    await page.goto(`${base}/join`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Entrar na atividade' }).waitFor();
    relatorio.aluno = {
      nomes: await auditarNomes(page),
      foco: await auditarFoco(page, 6),
      larguras: {},
    };
    for (const [nome, width, height] of [
      ['360', 360, 740],
      ['768', 768, 900],
      ['1440', 1440, 960],
    ]) {
      await page.setViewportSize({ width, height });
      relatorio.aluno.larguras[nome] = await medirTransbordo(page);
    }

    assert.deepEqual(erros, [], `erros de página: ${erros.join(' | ')}`);
    assert.ok(relatorio.dashboard.foco.length > 0, 'o dashboard não recebeu foco por Tab');
    assert.ok(relatorio.editor.foco.length > 0, 'o editor não recebeu foco por Tab');
    assert.ok(relatorio.aluno.foco.length > 0, 'a entrada do aluno não recebeu foco por Tab');
    assert.ok(relatorio.criarProjeto.nomeDoCampo >= 1, 'o campo de nome do novo projeto não tem nome acessível');
    assert.ok(relatorio.apresentacao.nomeDialogo, 'o diálogo de apresentação não tem nome acessível');
    assert.ok(relatorio.apresentacao.slideAntes, 'a apresentação não exibiu o contador de slides');
    assert.notEqual(
      relatorio.apresentacao.slideDepois,
      relatorio.apresentacao.slideAntes,
      'a seta direita não avançou o slide na apresentação',
    );
    // Diagnóstico agregado: falha mostra tudo o que foi medido.
    const problemas = [];
    for (const [tela, dados] of Object.entries(relatorio)) {
      if (dados.nomes?.length)
        problemas.push(`${tela}: controles sem nome acessível -> ${JSON.stringify(dados.nomes)}`);
      const semFoco = (dados.foco || []).filter((f) => f.pistas.length === 0);
      if (semFoco.length) problemas.push(`${tela}: foco sem indicador -> ${JSON.stringify(semFoco)}`);
      for (const [largura, m] of Object.entries(dados.larguras || {})) {
        if (m.excesso > 1)
          problemas.push(`${tela} @${largura}: rolagem horizontal ${m.excesso}px -> ${JSON.stringify(m.culpados)}`);
      }
      if (dados.zoom200?.excesso > 1) problemas.push(`${tela} @zoom200: rolagem horizontal ${dados.zoom200.excesso}px`);
    }
    if (!relatorio.criarProjeto.focoNoCampo) problemas.push('criar projeto: foco não vai para o campo de nome');
    assert.deepEqual(problemas, [], `\n${problemas.join('\n')}\n\nMEDIDO: ${JSON.stringify(relatorio, null, 2)}`);
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
