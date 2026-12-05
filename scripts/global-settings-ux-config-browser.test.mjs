// MEMÓRIA: não remover este import. Execute via npm test -- scripts/global-settings-ux-config-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

// Configurações globais x configurações do slide: mudar o global não pode apagar
// a personalização por slide, a cor padrão precisa continuar reescolhível, a aba
// do slide é lembrada e a busca encontra os controles que faltavam.

const raiz = fileURLToPath(new URL('../', import.meta.url));
const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Regressão das configurações', sw: 1920, sh: 1080 },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Categoria', rodape: 'Rodapé', credito: 'Crédito' },
    g: { base: 'coluna', areas: [['t1']], linhas: [1], colunas: [1] },
  },
  { i: 't1', T: 'texto', d: { texto: 'Primeiro slide da regressão.' } },
  {
    i: 's0000002',
    T: 'slide',
    d: { categoria: 'Categoria', rodape: 'Rodapé', credito: 'Crédito' },
    g: { base: 'coluna', areas: [['t2']], linhas: [1], colunas: [1] },
  },
  { i: 't2', T: 'texto', d: { texto: 'Segundo slide da regressão.' } },
];

let projeto;
let servidor;
let navegador;
let origem;
let raizAnterior;

before(async () => {
  projeto = await mkdtemp(join(tmpdir(), 'nuwell-config-ux-'));
  await mkdir(join(projeto, 'projetos', 'demo'), { recursive: true });
  await writeFile(
    join(projeto, 'projetos', 'demo', 'deck.ndjson'),
    registros.map((registro) => JSON.stringify(registro)).join('\n') + '\n',
  );
  raizAnterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = projeto;
  servidor = await createServer({
    root: raiz,
    logLevel: 'error',
    cacheDir: join(projeto, '.vite'),
    server: { hmr: false, port: 0, host: '127.0.0.1' },
  });
  await servidor.listen();
  origem = `http://127.0.0.1:${servidor.httpServer.address().port}`;
  navegador = await chromium.launch({ channel: 'chrome', headless: true });
});

after(async () => {
  await navegador?.close();
  await servidor?.close();
  if (raizAnterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
  else process.env.NUWELL_PROJECT_ROOT = raizAnterior;
  await rm(projeto, { recursive: true, force: true });
});

/** Cada teste abre um contexto limpo: preferências e sessão não vazam de um caso para o outro. */
async function abrirEditor() {
  const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 } });
  const pagina = await contexto.newPage();
  pagina.setDefaultTimeout(8000);
  const erros = [];
  pagina.on('pageerror', (erro) => erros.push(erro.message));
  await pagina.goto(`${origem}/?projeto=demo`, { waitUntil: 'networkidle' });
  await pagina.locator('.main-preview .deck-slide').first().waitFor();
  await ocultarEntropia(pagina);
  const estado = () =>
    pagina.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const { presentationMotion, resolveSlideTransition, resolveSlideAnimation } =
        await import('/src/lib/slides/presentationMotion.svelte.ts');
      return JSON.parse(
        JSON.stringify({
          globalTransition: presentationMotion.transition,
          globalSpeed: presentationMotion.transitionSpeed,
          globalAnimationSpeed: presentationMotion.animation.speed,
          slides: editor.slides.map((slide) => ({
            id: slide.id,
            motion: slide.motion ?? null,
            transition: resolveSlideTransition(slide, presentationMotion),
            animation: resolveSlideAnimation(slide, presentationMotion.animation),
          })),
        }),
      );
    });
  return { contexto, pagina, erros, estado };
}

async function ocultarEntropia(pagina) {
  await pagina.addStyleTag({ content: '.entropy-wrap { display: none !important; }' });
}

function dialogGlobal(pagina) {
  return pagina.locator('dialog[data-janela="global-settings"]');
}

async function abrirGlobais(pagina, secao) {
  const dialog = dialogGlobal(pagina);
  if (!(await dialog.isVisible())) await pagina.locator('.settings-button').click();
  await dialog.waitFor({ state: 'visible' });
  await pagina.locator(`[data-global-section="${secao}"]`).click();
  await pagina.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

test('submenus de animação mantêm o título perto do botão de voltar', async () => {
  const { contexto, pagina } = await abrirEditor();
  try {
    await abrirGlobais(pagina, 'animation');
    const voltar = pagina.locator('.settings-subpage-back');
    const titulo = pagina.locator('#global-animation-page-title');
    for (const secao of ['steps', 'equations']) {
      await pagina.locator(`#global-animation-${secao}-link`).click();
      await voltar.waitFor();
      const botao = await voltar.boundingBox();
      const cabecalho = await titulo.boundingBox();
      const vao = cabecalho.y - botao.y - botao.height;
      assert.ok(vao >= 0 && vao <= 8, `distância entre botão e título: ${vao}px`);
      await voltar.click();
    }
  } finally {
    await contexto.close();
  }
});

test('A1: mexer nas configurações globais de transição/animação não apaga as sobrescritas por slide', async () => {
  const { contexto, pagina, erros, estado } = await abrirEditor();
  try {
    await pagina.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const [primeiro, segundo] = editor.slides;
      editor.setSlideTransition(primeiro.id, { transition: 'cube', speed: 1.4 });
      editor.setSlideAnimation(segundo.id, { mode: 'reveal', appearStyle: 'zoom', speed: 1.6 });
    });

    await abrirGlobais(pagina, 'transition');
    await pagina.locator('#slide-transition-speed').fill('1.8');
    await pagina.locator('#global-transition-options select').selectOption('flip');
    await abrirGlobais(pagina, 'animation');
    await pagina.locator('#fragment-speed').fill('1.5');

    const depois = await estado();
    assert.equal(depois.globalTransition, 'flip', 'a transição global foi alterada pelo controle real');
    assert.equal(depois.globalSpeed, 1.8, 'a velocidade global foi alterada pelo controle real');
    assert.equal(depois.globalAnimationSpeed, 1.5, 'a velocidade global da animação foi alterada');
    assert.deepEqual(
      depois.slides[0].motion?.transition,
      { transition: 'cube', speed: 1.4 },
      'a transição própria do slide 1 não pode ser apagada ao mexer no global',
    );
    assert.equal(depois.slides[0].transition.transition, 'cube', 'o slide 1 continua usando a transição própria');
    assert.equal(depois.slides[0].transition.speed, 1.4, 'o slide 1 continua usando a velocidade própria');
    assert.ok(
      depois.slides[1].motion?.animation,
      'a animação própria do slide 2 não pode ser apagada ao mexer no global',
    );
    assert.equal(depois.slides[1].motion.animation.mode, 'reveal', 'o slide 2 mantém o modo próprio');
    assert.equal(depois.slides[1].motion.animation.appearStyle, 'zoom', 'o slide 2 mantém o estilo próprio');
    assert.equal(depois.slides[1].motion.animation.speed, 1.6, 'o slide 2 mantém a velocidade própria');
    assert.equal(depois.slides[1].animation.animation.mode, 'reveal', 'o slide 2 continua com a animação própria');
    assert.equal(depois.slides[1].animation.animation.speed, 1.6, 'o slide 2 continua com a velocidade própria');
    assert.deepEqual(erros, [], 'sem exceções de execução');
  } finally {
    await contexto.close();
  }
});

test('A4: a cor padrão (petróleo) aparece na lista, abre marcada e pode ser reescolhida', async () => {
  const { contexto, pagina, erros } = await abrirEditor();
  try {
    await abrirGlobais(pagina, 'accent');
    const opcoes = pagina.locator('[id^="global-accent-"][role="radio"]');
    assert.equal(await opcoes.count(), 10, 'as 9 cores + a cor padrão precisam estar na lista');
    const padrao = pagina.locator('#global-accent-petroleo');
    await padrao.waitFor({ state: 'visible' });
    assert.equal(await padrao.getAttribute('aria-checked'), 'true', 'no primeiro uso o padrão aparece marcado');
    assert.match(await padrao.innerText(), /Padrão/, 'o padrão é identificado como "Padrão"');
    const marcadas = await pagina.locator('[id^="global-accent-"][role="radio"][aria-checked="true"]').count();
    assert.equal(marcadas, 1, 'exatamente uma cor fica marcada na abertura');

    await pagina.locator('#global-accent-blue').click();
    await pagina.locator('#global-accent-petroleo').click();
    assert.equal(await padrao.getAttribute('aria-checked'), 'true', 'o padrão volta a ficar marcado');
    const salvo = await pagina.evaluate(() =>
      JSON.parse(localStorage.getItem('nuwell-novo-frontend:editor-view-preferences') ?? '{}'),
    );
    assert.equal(salvo.acento, 'petroleo', 'a volta ao padrão é gravada nas preferências');
    assert.equal(
      await pagina.locator('html').getAttribute('data-accent'),
      null,
      'petróleo usa a escala base, sem data-accent',
    );
    assert.deepEqual(erros, [], 'sem exceções de execução');
  } finally {
    await contexto.close();
  }
});

test('B10: as configurações do slide reabrem na última aba usada, inclusive depois de recarregar', async () => {
  const { contexto, pagina, erros } = await abrirEditor();
  try {
    const dialog = pagina.locator('dialog[data-janela="slide-settings"]');
    const abrir = async () => {
      await pagina.locator('#slide-settings-trigger').click();
      await dialog.waitFor({ state: 'visible' });
    };
    const fechar = async () => {
      await dialog.getByRole('button', { name: 'Fechar configurações do slide' }).click();
      await dialog.waitFor({ state: 'hidden' });
    };

    await abrir();
    await dialog.getByRole('button', { name: 'Transição e animação' }).click();
    assert.equal(
      await dialog.getByRole('button', { name: 'Transição e animação' }).getAttribute('aria-pressed'),
      'true',
    );
    await fechar();

    await abrir();
    assert.equal(
      await dialog.getByRole('button', { name: 'Transição e animação' }).getAttribute('aria-pressed'),
      'true',
      'reabrir precisa voltar na aba Transição e animação',
    );
    await fechar();

    await pagina.evaluate(() => sessionStorage.clear());
    await pagina.reload({ waitUntil: 'networkidle' });
    await pagina.locator('.main-preview .deck-slide').first().waitFor();
    await ocultarEntropia(pagina);
    await abrir();
    assert.equal(
      await dialog.getByRole('button', { name: 'Transição e animação' }).getAttribute('aria-pressed'),
      'true',
      'a aba lembrada não pode depender só da sessão do navegador',
    );
    assert.deepEqual(erros, [], 'sem exceções de execução');
  } finally {
    await contexto.close();
  }
});

test('B10: a busca das configurações encontra tema, PDF, embed, unkernel, execução remota e ações da sessão', async () => {
  const { contexto, pagina, erros } = await abrirEditor();
  try {
    await pagina.locator('.settings-button').click();
    const dialog = dialogGlobal(pagina);
    await dialog.waitFor({ state: 'visible' });
    const busca = pagina.locator('#global-settings-search');
    const casos = [
      ['pdf', /PDF/, 'global-pdf-normalize'],
      ['tema', /Tema claro/, 'global-theme-light'],
      ['embed', /Auto-embed/, 'global-auto-embed'],
      ['linux', /unkernel/, 'global-unkernel-code'],
      ['remoto', /Execução remota/, 'global-remote-code'],
    ];
    for (const [termo, rotulo, alvo] of casos) {
      await busca.fill(termo);
      const resultado = pagina.getByRole('option', { name: rotulo });
      await resultado.first().waitFor({ state: 'visible' });
      await resultado.first().click();
      await aguardarCondicao(pagina, (id) => document.activeElement?.id === id, alvo, {
        mensagem: `"${termo}" deveria focar #${alvo}`,
        timeout: 4000,
      });
    }
    // Sem sessão ao vivo o campo de ações fica desabilitado, mas a busca precisa
    // achar as três ações e levar à seção onde elas vivem.
    for (const [termo, rotulo] of [
      ['pausar sessao', /Pausar sessão/],
      ['novo codigo', /Gerar novo código/],
      ['desconectar', /Desconectar alunos/],
    ]) {
      await busca.fill(termo);
      const resultado = pagina.getByRole('option', { name: rotulo });
      await resultado.first().waitFor({ state: 'visible' });
      await resultado.first().click();
      assert.equal(
        await pagina.locator('[data-global-section="live"]').getAttribute('aria-pressed'),
        'true',
        `"${termo}" deveria abrir a seção Ao vivo`,
      );
    }
    assert.deepEqual(erros, [], 'sem exceções de execução');
  } finally {
    await contexto.close();
  }
});
