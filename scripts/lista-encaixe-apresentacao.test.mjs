// MEMÓRIA: não remover este import. Execute via npm test -- scripts/lista-encaixe-apresentacao.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarAssentar } from './aguardar.mjs';

test(
  'lista em tela cheia preserva tamanho legível com slide-left e após transições de slide (morph, parallax, proof-scroll)',
  { timeout: 90000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-lista-encaixe-'));
    const previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    const records = [
      { f: 'nuwell/deck/1', v: 3, t: 'Lista tela cheia' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'Intro', rodape: '' },
        g: { base: 'coluna', areas: [['t0']], linhas: [1], colunas: [1] },
      },
      { i: 't0', T: 'titulo', d: { titulo: 'Slide inicial', subtitulo: 'Antes da lista' } },
      {
        i: 's0000002',
        T: 'slide',
        d: { categoria: 'Lista', rodape: '' },
        g: {
          base: 'editorial',
          areas: [
            ['d', 't'],
            ['d', 'l'],
          ],
          linhas: [1, 1],
          colunas: [1, 1],
        },
      },
      { i: 'd', T: 'texto', d: { texto: 'Bloco à esquerda' } },
      { i: 't', T: 'titulo', d: { titulo: 'Título à direita', subtitulo: '' } },
      {
        i: 'l',
        T: 'lista',
        d: {
          titulo: 'Pontos principais',
          ordenada: true,
          itens: ['Primeiro ponto', 'Segundo ponto', '$f(x)=\\cos(x^2)$'],
          estrutura: [
            { texto: 'Primeiro ponto', solucao: 'resposta' },
            { texto: 'Segundo ponto', solucao: 'resposta longa' },
            { texto: '$f(x)=\\cos(x^2)$' },
          ],
          solucoes: 'fim',
        },
      },
    ];

    let server, browser;
    try {
      await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
      await writeFile(
        join(root, 'projetos', 'demo', 'deck.ndjson'),
        records.map((r) => JSON.stringify(r)).join('\n') + '\n',
      );
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

      await page.addInitScript(() => {
        localStorage.setItem(
          'nuwellSlideAnimations',
          JSON.stringify({
            mode: 'static',
            appearStyle: 'slide-left',
            spotlightStyle: 'box',
            speed: 1,
            equationMorph: false,
            equationMorphStyle: 'fade',
            equationMorphCompletionView: 'last',
            granularity: { block: 'block', table: 'table', code: 'block', text: 'block', list: 'item' },
          }),
        );
      });

      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      await page.getByRole('button', { name: 'Apresentar' }).click();
      await page.locator('#presentation-dialog[open]').waitFor();
      await aguardarAssentar(page, { alvo: '#presentation-dialog .present-flow-live' });

      for (const preset of ['morph', 'parallax', 'proof-scroll']) {
        await page.evaluate(async (p) => {
          const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
          presentationMotion.setTransition(p);
        }, preset);
        await page.keyboard.press('ArrowRight');
        await aguardarAssentar(page, { alvo: '#presentation-dialog .present-flow-live' });

        const metrics = await page.evaluate(() => {
          const el = document.querySelector('#presentation-dialog .present-flow-live [data-block="l"]');
          return [...(el?.children ?? [])].map((c) => ({
            tag: c.tagName,
            zoom: c.style.zoom,
            height: c.getBoundingClientRect().height,
          }));
        });

        const ol = metrics.find((m) => m.tag === 'OL');
        assert.ok(ol, `OL precisa existir após transição ${preset}`);
        assert.ok(
          (Number(ol.zoom) || 1) > 0.5,
          `OL não deve encolher para ~0.1% após transição ${preset} (zoom=${ol.zoom})`,
        );
        assert.ok(ol.height > 80, `OL precisa manter altura legível após transição ${preset} (obtido: ${ol.height})`);

        await page.keyboard.press('ArrowLeft');
        await aguardarAssentar(page, { alvo: '#presentation-dialog .present-flow-live' });
      }

      // Também valida o modo reveal com slide-left no slide da lista
      await page.evaluate(async () => {
        const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
        presentationMotion.updateAnimation('mode', 'reveal');
        presentationMotion.updateAnimation('appearStyle', 'slide-left');
        presentationMotion.setTransition('none');
      });
      await page.keyboard.press('ArrowRight');
      await aguardarAssentar(page, { alvo: '#presentation-dialog .present-flow-live' });
      await page.keyboard.press('ArrowRight');
      await aguardarAssentar(page, { alvo: '#presentation-dialog .present-flow-live' });

      const revealMetrics = await page.evaluate(() => {
        const el = document.querySelector('#presentation-dialog .present-flow-live [data-block="l"]');
        return [...(el?.children ?? [])].map((c) => ({
          tag: c.tagName,
          zoom: c.style.zoom,
          height: c.getBoundingClientRect().height,
        }));
      });
      const revealOl = revealMetrics.find((m) => m.tag === 'OL');
      assert.ok(revealOl, 'OL precisa existir no modo reveal');
      assert.ok(
        (Number(revealOl.zoom) || 1) > 0.5,
        `OL não deve encolher no modo reveal com slide-left (zoom=${revealOl.zoom})`,
      );
      assert.ok(revealOl.height > 80, `OL precisa manter altura legível no modo reveal (obtido: ${revealOl.height})`);
    } finally {
      await browser?.close();
      await server?.close();
      if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = previous;
      await rm(root, { recursive: true, force: true });
    }
  },
);
