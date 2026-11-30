// MEMÓRIA: não remover este import. Use npm test -- scripts/comparacao-apresentacao-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarAssentar } from './aguardar.mjs';
import { criarDadosComparacao } from '../src/lib/blocos/comparacao/modelo.ts';

// Pausas de AUSÊNCIA: confirmam que o automático NÃO iniciou nesses prazos (a duração é 1 s).
const PRAZO_CONFIRMAR_SEM_AUTOMATICO_MS = 1100;
const PRAZO_CONFIRMAR_PAUSA_MANUAL_MS = 300;
const PRAZO_CONFIRMAR_SEM_AUTOMATICO_REDUZIDO_MS = 1200;
const data = () => ({
  ...criarDadosComparacao(),
  inicial: { ...criarDadosComparacao().inicial, imagem: 'imagens/a.png' },
  revelada: { ...criarDadosComparacao().revelada, imagem: 'imagens/b.png' },
  anotacoes: [
    { id: 'fora', camada: 'inicial', texto: 'Exterior', ponto: { x: 0.2, y: 0.5 }, caixa: { x: 0.2, y: 0.7 } },
    { id: 'dentro', camada: 'revelada', texto: 'Interior', ponto: { x: 0.8, y: 0.5 }, caixa: { x: 0.8, y: 0.7 } },
  ],
});
const records = [{ f: 'nuwell/deck/1', v: 3, t: 'Comparação interativa' }];
for (let n = 1; n <= 3; n++) {
  const d = data();
  d.revelacao = {
    direcao: n === 2 ? 'horizontal' : 'vertical',
    posicaoInicial: n === 1 ? 100 : 50,
    modo: n === 1 ? 'automatico' : 'manual',
    duracao: 1,
  };
  records.push(
    {
      i: `s000000${n}`,
      T: 'slide',
      d: { categoria: `Comparação ${n}` },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['comparacao']] },
    },
    { i: 'comparacao', T: 'comparacao', d },
  );
}
const text = records.map((r) => JSON.stringify(r)).join('\n') + '\n';
test(
  'comparação no player: automático ativo, pausa manual, teclado, retorno e movimento reduzido',
  { timeout: 120000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-comparacao-player-')),
      previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      await mkdir(join(root, 'projetos', 'demo', 'imagens'), { recursive: true });
      await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), text);
      const image = await readFile('examples/tour-nuwell/imagens/jupiter.jpg');
      for (const name of ['a.png', 'b.png']) await writeFile(join(root, 'projetos', 'demo', 'imagens', name), image);
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { host: '127.0.0.1', port: 0, hmr: false },
      });
      await server.listen();
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'no-preference' });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const base = `http://127.0.0.1:${server.httpServer.address().port}`;
      await page.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
      await page.locator('.mesa-thumb-button').nth(2).waitFor();
      const original = await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.paraNDJSON();
      });
      const stage = page.locator('.main-preview .comparacao');
      await stage.waitFor();
      await page.waitForTimeout(PRAZO_CONFIRMAR_SEM_AUTOMATICO_MS);
      assert.equal(await stage.getAttribute('data-comparacao-posicao'), '100', 'editor não inicia automático');
      assert.equal(await page.locator('.filmstrip .comparacao input').count(), 0);
      // Selecionar o bloco disponibiliza os controles diretamente, sem gravar a posição explorada.
      await page.locator('.main-preview [data-block=comparacao]').click();
      assert.equal(await stage.getByRole('button', { name: 'Explorar comparação', exact: true }).count(), 0);
      await stage.getByRole('button', { name: 'Reiniciar', exact: true }).waitFor();
      const positionControls = () =>
        stage.evaluate((root) => {
          const actions = root.querySelector('.comparacao-acoes'),
            buttons = [...actions.querySelectorAll('button')];
          return {
            bottom: root.clientHeight - actions.offsetTop - actions.offsetHeight,
            width: actions.offsetWidth,
            height: actions.offsetHeight,
            buttons: buttons.map((b) => ({ left: b.offsetLeft, width: b.offsetWidth, height: b.offsetHeight })),
          };
        });
      const controlsBefore = await positionControls();
      await page.evaluate(async () => {
        const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        contentScale.set(1.4);
        editor.slides[0].contentScale = 1.3;
      });
      // A escala só pode ser medida depois que as duas variáveis CSS refletem os novos valores.
      await page.waitForFunction(() => {
        const preview = document.querySelector('.main-preview');
        const slide = preview?.querySelector('.deck-slide');
        return (
          getComputedStyle(preview).getPropertyValue('--deck-content-scale').trim() === '1.4' &&
          getComputedStyle(slide).getPropertyValue('--deck-slide-content-scale').trim() === '1.3'
        );
      });
      assert.deepEqual(
        await positionControls(),
        controlsBefore,
        'escala de conteúdo não muda posição, espaçamento ou tamanho dos controles',
      );
      await page.evaluate(async () => {
        const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        contentScale.reset();
        delete editor.slides[0].contentScale;
      });
      const editingSlider = stage.getByRole('slider');
      await editingSlider.focus();
      await page.keyboard.press('Home');
      assert.equal(await stage.getAttribute('data-comparacao-posicao'), '0');
      await page.keyboard.press('Escape');
      assert.equal(await stage.getAttribute('data-comparacao-posicao'), '100');
      await page.locator('#present-trigger').click();
      const dialog = page.locator('#presentation-dialog');
      await dialog.waitFor({ state: 'visible' });
      const live = dialog.locator('.present-flow-live .comparacao').first();
      await live.waitFor();
      try {
        await page.waitForFunction(
          () => {
            const el = document.querySelector('#presentation-dialog .present-flow-live .comparacao');
            return el && Number(el.getAttribute('data-comparacao-posicao')) < 95;
          },
          {},
          { timeout: 6000 },
        );
      } catch (e) {
        console.log(
          await live.evaluate((el) => ({
            attrs: el.outerHTML.slice(0, 1200),
            layers: [...el.querySelectorAll('.comparacao-camada')].map((x) => ({
              state: x.dataset.estado,
              html: x.innerHTML.slice(0, 150),
            })),
          })),
        );
        throw e;
      }
      const slider = live.getByRole('slider');
      await slider.focus();
      await page.keyboard.press('End');
      assert.equal(await live.getAttribute('data-comparacao-posicao'), '100');
      await page.waitForTimeout(PRAZO_CONFIRMAR_PAUSA_MANUAL_MS);
      assert.equal(await live.getAttribute('data-comparacao-posicao'), '100', 'manual pausa automático');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await live.getAttribute('data-comparacao-posicao'), '99');
      await page.keyboard.press('Home');
      assert.equal(await live.getAttribute('data-comparacao-posicao'), '0');
      assert.equal(await live.locator('[data-anotacao=fora]').count(), 0);
      assert.equal(await live.locator('[data-anotacao=dentro]').count(), 1);
      // Arraste não pode avançar o slide.
      const rect = await slider.boundingBox();
      await page.mouse.move(rect.x + rect.width * 0.2, rect.y + rect.height * 0.5);
      await page.mouse.down();
      await page.mouse.move(rect.x + rect.width * 0.7, rect.y + rect.height * 0.5);
      await page.mouse.up();
      assert.ok(Math.abs(Number(await live.getAttribute('data-comparacao-posicao')) - 70) < 2);
      const handle = live.locator('.comparacao-alca');
      await handle.waitFor({ state: 'visible' });
      const grip = await handle.boundingBox();
      await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
      await page.mouse.down();
      await page.mouse.move(rect.x + rect.width * 0.4, rect.y + rect.height * 0.5);
      await page.mouse.up();
      assert.ok(
        Math.abs(Number(await live.getAttribute('data-comparacao-posicao')) - 40) < 2,
        'alça permite arrastar a divisão',
      );
      const sizes = await live
        .locator('.comparacao-acoes button')
        .evaluateAll((nodes) =>
          nodes.map((el) => ({ w: el.offsetWidth, h: el.offsetHeight, label: el.getAttribute('aria-label') })),
        );
      assert.ok(
        sizes.every((s) => s.w <= 32 && s.h <= 32 && s.label),
        'ações compactas com nomes acessíveis',
      );
      if (process.env.FOTOS) {
        await mkdir(process.env.FOTOS, { recursive: true });
        await live.screenshot({ path: join(process.env.FOTOS, 'controles-revelacao.png') });
      }
      await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
      assert.equal(await live.getAttribute('data-comparacao-posicao'), '100');
      await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
      const first = await live.locator('..').getAttribute('data-block');
      assert.equal(first, 'comparacao');
      // Fora do controle as setas continuam navegando.
      await slider.evaluate((el) => el.blur());
      await page.keyboard.press('ArrowRight');
      const second = dialog.locator('.present-flow-live .comparacao').first();
      await second.waitFor();
      await aguardarAssentar(page, { alvo: '#presentation-dialog .present-flow-live' });
      assert.equal(await second.getAttribute('data-comparacao-direcao'), 'horizontal');
      const horizontal = second.getByRole('slider');
      await horizontal.focus();
      await page.keyboard.press('ArrowDown');
      assert.equal(await second.getAttribute('data-comparacao-posicao'), '51');
      await page.keyboard.press('ArrowUp');
      assert.equal(await second.getAttribute('data-comparacao-posicao'), '50');
      await horizontal.evaluate((el) => el.blur());
      await page.keyboard.press('ArrowLeft');
      await page.waitForFunction(() => {
        const el = document.querySelector('#presentation-dialog .present-flow-live .comparacao');
        return el && Number(el.getAttribute('data-comparacao-posicao')) < 95;
      });
      await page.keyboard.press('Escape');
      assert.equal(
        await page.evaluate(async () => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return editor.paraNDJSON();
        }),
        original,
        'interação não persiste posição/timer',
      );
      const reduced = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        reducedMotion: 'reduce',
        hasTouch: true,
      });
      await reduced.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
      await reduced.locator('.mesa-thumb-button').nth(2).waitFor();
      await reduced.locator('#present-trigger').click();
      const reducedLive = reduced.locator('#presentation-dialog .present-flow-live .comparacao').first();
      await reducedLive.waitFor();
      await reduced.waitForTimeout(PRAZO_CONFIRMAR_SEM_AUTOMATICO_REDUZIDO_MS);
      assert.equal(await reducedLive.getAttribute('data-comparacao-posicao'), '100');
      await reducedLive.getByRole('slider').focus();
      await reduced.keyboard.press('ArrowLeft');
      assert.equal(await reducedLive.getAttribute('data-comparacao-posicao'), '99');
      const touch = await reducedLive.getByRole('slider').boundingBox();
      const cdp = await reduced.context().newCDPSession(reduced);
      const y = touch.y + touch.height * 0.5;
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: touch.x + touch.width * 0.2, y }],
      });
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: touch.x + touch.width * 0.75, y }],
      });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      assert.ok(Math.abs(Number(await reducedLive.getAttribute('data-comparacao-posicao')) - 75) < 2);
      assert.equal(await reducedLive.getAttribute('data-comparacao-direcao'), 'vertical');
      await cdp.detach();
      await reduced.close();
      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      await server?.close();
      if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = previous;
      await rm(root, { recursive: true, force: true });
    }
  },
);
