// MEMÓRIA: não remover este import. Use npm test -- scripts/codigo-rodape-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao, aguardarFontes } from './aguardar.mjs';

const TAMANHOS = [
  { largura: 1280, altura: 720 },
  { largura: 1440, altura: 900 },
  { largura: 1920, altura: 1080 },
];
const SLIDE_CODIGO = 7;
const TOLERANCIA = 1.5;

/** Espera o layout do slide parar de mudar por cinco quadros (as animações de esqueleto não alteram a caixa). */
const estabilizar = (page, seletor) =>
  page.evaluate(
    (alvo) =>
      new Promise((resolve) => {
        let anterior = '';
        let iguais = 0;
        let quadros = 0;
        const medir = () => {
          const el = document.querySelector(alvo);
          const bloco = el?.querySelector('[data-block="cod-periodos"]');
          return `${el?.getBoundingClientRect().height}|${bloco?.getBoundingClientRect().top}|${bloco?.getBoundingClientRect().height}`;
        };
        const passo = () => {
          const atual = medir();
          iguais = atual !== 'undefined|undefined|undefined' && atual === anterior ? iguais + 1 : 0;
          anterior = atual;
          quadros += 1;
          if (iguais >= 5 || quadros > 180) return resolve(iguais >= 5);
          requestAnimationFrame(passo);
        };
        requestAnimationFrame(passo);
      }),
    seletor,
  );

// O bloco de código (periodos.py, 14 linhas) não pode invadir o rodapé do slide 8 do Tour do Nuwell.
// Se não couber, rola por dentro do bloco — nunca desenha linhas sobre o rodapé.
test('bloco de código não invade o rodapé no editor e na apresentação', { timeout: 240000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-codigo-rodape-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server;
  let browser;
  try {
    const origem = 'examples/tour-nuwell';
    await mkdir(join(root, 'projetos', 'demo', 'imagens'), { recursive: true });
    for (const nome of await readdir(join(origem, 'imagens')))
      await writeFile(join(root, 'projetos', 'demo', 'imagens', nome), await readFile(join(origem, 'imagens', nome)));
    await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), await readFile(join(origem, 'deck.ndjson')));
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const base = `http://127.0.0.1:${server.httpServer.address().port}`;
    const erros = [];
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(20000);
    page.on('pageerror', (e) => erros.push(e.message));
    await page.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.locator('.mesa-thumb-button').nth(SLIDE_CODIGO).waitFor();

    const medir = (raiz) =>
      page.evaluate((seletor) => {
        const slide = document.querySelector(seletor);
        if (!slide) return null;
        const bloco = slide.querySelector('[data-block="cod-periodos"]');
        const rodape = slide.querySelector('.deck-footer');
        const conteudo = slide.querySelector('.deck-content');
        const pre = slide.querySelector('.deck-code-renderer');
        const linhas = [...slide.querySelectorAll('.deck-code-line')];
        const ret = (el) => (el ? el.getBoundingClientRect() : null);
        const br = ret(bloco);
        const rr = ret(rodape);
        const cr = ret(conteudo);
        const pr = ret(pre);
        const ultima = linhas.length ? ret(linhas[linhas.length - 1]) : null;
        return {
          slide: ret(slide),
          bloco: br && { top: br.top, bottom: br.bottom, height: br.height },
          rodape: rr && { top: rr.top, bottom: rr.bottom },
          conteudo: cr && {
            top: cr.top,
            bottom: cr.bottom,
            clientH: conteudo.clientHeight,
            scrollH: conteudo.scrollHeight,
            rolagem: conteudo.hasAttribute('data-rolagem'),
          },
          pre: pr && { top: pr.top, bottom: pr.bottom, clientH: pre.clientHeight, scrollH: pre.scrollHeight },
          linhas: linhas.length,
          ultimaLinha: ultima && { top: ultima.top, bottom: ultima.bottom },
        };
      }, raiz);

    /** Rola o código até o fim e devolve onde a última linha ficou. */
    const rolarCodigoAteOFim = (raiz) =>
      page.evaluate((seletor) => {
        const slide = document.querySelector(seletor);
        const pre = slide.querySelector('.deck-code-renderer');
        pre.scrollTop = pre.scrollHeight;
        const linhas = [...slide.querySelectorAll('.deck-code-line')];
        const ultima = linhas[linhas.length - 1].getBoundingClientRect();
        const bloco = slide.querySelector('[data-block="cod-periodos"]').getBoundingClientRect();
        return { ultimaFim: ultima.bottom, blocoFim: bloco.bottom, scrollTop: pre.scrollTop };
      }, raiz);

    const verificar = async (rotulo, m, seletor) => {
      assert.ok(m, `${rotulo}: slide de código não encontrado`);
      assert.ok(m.rodape, `${rotulo}: rodapé não encontrado`);
      assert.ok(m.ultimaLinha, `${rotulo}: nenhuma linha de código renderizada`);
      assert.ok(
        m.bloco.bottom <= m.rodape.top + TOLERANCIA,
        `${rotulo}: o bloco de código termina em ${m.bloco.bottom.toFixed(1)} e invade o rodapé que começa em ${m.rodape.top.toFixed(1)} (${JSON.stringify(m)})`,
      );
      if (m.ultimaLinha.bottom > m.bloco.bottom + TOLERANCIA) {
        assert.ok(
          m.pre && m.pre.scrollH > m.pre.clientH + 1,
          `${rotulo}: a última linha ficou fora do bloco sem rolagem interna (${JSON.stringify(m)})`,
        );
        const fim = await rolarCodigoAteOFim(seletor);
        assert.ok(
          fim.ultimaFim <= fim.blocoFim + TOLERANCIA,
          `${rotulo}: rolando o código até o fim a última linha termina em ${fim.ultimaFim.toFixed(1)}, além do bloco (${fim.blocoFim.toFixed(1)})`,
        );
      }
    };

    const selecionar = async () => {
      await page.locator('.mesa-thumb-button').nth(SLIDE_CODIGO).dispatchEvent('click');
      await aguardarCondicao(
        page,
        async (i) => (await import('/src/lib/state/editor.svelte.ts')).editor.active === i,
        SLIDE_CODIGO,
        { mensagem: 'o palco não selecionou o slide do código' },
      );
      await aguardarFontes(page);
      await aguardarCondicao(page, () => !document.querySelector('#main-preview [data-skeleton]'), undefined, {
        mensagem: 'o palco continuou no esqueleto de carregamento',
      });
      await aguardarCondicao(
        page,
        () =>
          !document.querySelector('.composition-stage.is-transferindo-slide') &&
          !document.querySelector('#main-preview .is-entering, #main-preview .is-leaving'),
        undefined,
        { mensagem: 'a transição de entrada do slide não terminou' },
      );
      await estabilizar(page, '.main-preview .deck-slide');
    };

    for (const { largura, altura } of TAMANHOS) {
      await page.setViewportSize({ width: largura, height: altura });
      await selecionar();
      const editor = await medir('.main-preview .deck-slide');
      await verificar(`editor ${largura}x${altura}`, editor, '.main-preview .deck-slide');

      // A escala de conteúdo aumenta a altura do código: o limite ao rodapé tem de acompanhar.
      if (largura === 1440) {
        await page.evaluate(async () => {
          const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
          contentScale.set(2);
        });
        await estabilizar(page, '.main-preview .deck-slide');
        await verificar(
          'editor 1440x900 · escala 200%',
          await medir('.main-preview .deck-slide'),
          '.main-preview .deck-slide',
        );
        await page.evaluate(async () => {
          const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
          contentScale.set(1);
        });
        await estabilizar(page, '.main-preview .deck-slide');
      }

      await page.locator('#present-trigger').click();
      await page.locator('#presentation-dialog[open]').waitFor();
      await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
      await page.locator('#presentation-dialog .present-rendered-slide').waitFor();
      await aguardarFontes(page);
      await aguardarCondicao(page, () => !document.querySelector('#presentation-dialog [data-skeleton]'), undefined, {
        mensagem: 'a apresentação continuou no esqueleto de carregamento',
      });
      await estabilizar(page, '#presentation-dialog .present-rendered-slide');
      const apresentacao = await medir('#presentation-dialog .present-rendered-slide');
      await verificar(
        `apresentação ${largura}x${altura}`,
        apresentacao,
        '#presentation-dialog .present-rendered-slide',
      );

      await page.keyboard.press('Escape');
      await page.locator('#presentation-dialog').waitFor({ state: 'hidden' });
      await page.waitForFunction(() => !document.fullscreenElement);
    }

    assert.deepEqual(erros, [], `erros de página: ${erros.join(' | ')}`);
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
