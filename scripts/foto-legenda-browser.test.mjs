// MEMÓRIA: não remover este import. Use npm test -- scripts/foto-legenda-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarFontes } from './aguardar.mjs';
const dados = {
  imagem: '/examples/tour-nuwell/imagens/jupiter.jpg',
  legenda: 'O salmão: detalhes que a imagem revela.',
  fonte: 'Imagem do mockup aprovado',
  alt: 'Salmão',
};
const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Foto com legenda' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Fotografia', rodape: 'Uma legenda que acompanha a imagem' },
    g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['foto']] },
  },
  { i: 'foto', T: 'figura', d: dados },
];
test(
  'figura: compatibilidade visual, posições, fundos, contraste, encaixe e sangria',
  { timeout: 120000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'foto-legenda-'));
    const prev = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      await mkdir(join(root, 'projetos/demo'), { recursive: true });
      await writeFile(
        join(root, 'projetos/demo/deck.ndjson'),
        registros.map((x) => JSON.stringify(x)).join('\n') + '\n',
      );
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      const slide = page.locator('.main-preview .deck-slide').first();
      // `aguardarAssentar` não serve aqui: o editor mantém animação infinita de skeleton,
      // então getAnimations() nunca fica vazio. Espera o layout da legenda e o próximo render.
      const aguardarRender = () =>
        page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))),
            ),
        );
      await slide.locator('img').waitFor();
      await slide.locator('img').evaluate((img) => img.decode());
      await aguardarFontes(page);
      await page.waitForFunction(() => {
        const legenda = document.querySelector('.main-preview .deck-slide figcaption');
        const figura = legenda?.parentElement;
        const imagem = figura?.querySelector('img');
        if (!legenda || !figura || !imagem) return false;
        const a = legenda.getBoundingClientRect(),
          b = figura.getBoundingClientRect(),
          c = imagem.getBoundingClientRect();
        return Math.abs(a.width - b.width) <= 2 && a.bottom >= b.bottom - 2 && a.top >= c.top;
      });
      await aguardarRender();
      // Capturas ficam no diretório temporário do teste (não poluem o repositório).
      const dir = join(root, 'evidencias');
      await mkdir(dir, { recursive: true });
      await slide.screenshot({ path: join(dir, 'depois-legenda-padrao.png') });
      // Padrão (sem posição escolhida): a legenda é uma faixa no rodapé da figura, com a largura dela.
      const padrao = await slide.locator('figcaption').evaluate((el) => {
        const legenda = el.getBoundingClientRect();
        const figura = el.parentElement.getBoundingClientRect();
        const imagem = el.parentElement.querySelector('img').getBoundingClientRect();
        return {
          larguraIgual: Math.abs(legenda.width - figura.width) <= 2,
          noRodape: legenda.bottom >= figura.bottom - 2 && legenda.top >= imagem.top,
        };
      });
      assert.deepEqual(
        padrao,
        { larguraIgual: true, noRodape: true },
        'a faixa padrão fica no rodapé da figura, na largura dela',
      );
      if ((await page.locator('#slide-estrutura-trigger').getAttribute('aria-pressed')) === 'true')
        await page.locator('#slide-estrutura-trigger').click();
      const patch = async (d) => {
        await page.evaluate(async (d) => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          const b = editor.slide.blocks[0];
          editor.updateBlockContent(editor.slide.id, b.id, { ...b.data, ...d });
        }, d);
        await aguardarRender();
      };
      const tamanho = () =>
        slide.locator('figure').evaluate((el) => ({
          w: el.getBoundingClientRect().width,
          h: el.getBoundingClientRect().height,
          zoom: getComputedStyle(el).zoom,
        }));
      const base = await tamanho();
      for (const posicaoLegenda of [
        'faixa',
        'inferior-esquerda',
        'inferior-direita',
        'superior-esquerda',
        'superior-direita',
      ]) {
        await patch({ posicaoLegenda });
        const rect = await slide.locator('figcaption').evaluate((el) => {
          const a = el.getBoundingClientRect(),
            b = el.parentElement.getBoundingClientRect();
          return { x: a.x - b.x, y: a.y - b.y, w: a.width, h: a.height, bw: b.width, bh: b.height };
        });
        assert.ok(
          rect.x >= -0.5 && rect.y >= -0.5 && rect.x + rect.w <= rect.bw + 0.5 && rect.y + rect.h <= rect.bh + 0.5,
          JSON.stringify(rect),
        );
        if (posicaoLegenda !== 'faixa') {
          assert.ok(rect.w <= rect.bw * 0.47);
          if (posicaoLegenda.startsWith('superior')) assert.ok(rect.y < rect.bh * 0.2, `topo: ${JSON.stringify(rect)}`);
          if (posicaoLegenda.endsWith('direita')) assert.ok(rect.x > rect.bw * 0.4, `direita: ${JSON.stringify(rect)}`);
        }
        assert.deepEqual(await tamanho(), base, 'legenda absoluta não encolhe figura');
        await slide.screenshot({ path: join(dir, `legenda-${posicaoLegenda}.png`) });
      }
      for (const fundoLegenda of ['padrao', 'vidro', 'solido', 'sombra']) {
        await patch({ fundoLegenda, rotuloLegenda: true });
        if (fundoLegenda === 'vidro') {
          await page.waitForFunction(
            () => Number(document.querySelector('.main-preview figcaption')?.dataset.contraste) >= 4.5,
          );
          assert.ok(Number(await slide.locator('figcaption').getAttribute('data-contraste')) >= 4.5);
        }
        await slide.screenshot({ path: join(dir, `fundo-legenda-${fundoLegenda}.png`) });
      }
      // Células estreita e baixa: canto encolhe só a letra, nunca a mídia.
      for (const forma of ['estreita', 'baixa']) {
        await page.evaluate(async (forma) => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          editor.slide.grid =
            forma === 'estreita'
              ? { colunas: [1, 3], linhas: [1], areas: [['foto', '.']] }
              : { colunas: [1], linhas: [1, 4], areas: [['foto'], ['.']] };
        }, forma);
        await patch({
          posicaoLegenda: 'inferior-direita',
          legenda:
            'Legenda extensa que precisa continuar legível dentro do canto da fotografia, com outras informações importantes e uma fonte de referência.',
          rotuloLegenda: true,
        });
        const medidas = await slide.locator('figure').evaluate((el) => {
          const cap = el.querySelector('figcaption'),
            midia = el.querySelector('.figure-media'),
            a = cap.getBoundingClientRect(),
            b = el.getBoundingClientRect();
          return {
            cap: a.height,
            altura: b.height,
            fonte: parseFloat(getComputedStyle(cap).fontSize),
            zoom: Number(midia.style.zoom || 1),
            top: a.top - b.top,
            left: a.left - b.left,
            right: a.right - b.right,
            bottom: a.bottom - b.bottom,
          };
        });
        assert.equal(medidas.zoom, 1, 'legenda não faz imagem encolher');
        assert.ok(medidas.cap <= medidas.altura * 0.41 + 1);
        assert.ok(
          medidas.top >= -1 && medidas.left >= -1 && medidas.right <= 1 && medidas.bottom <= 1,
          JSON.stringify(medidas),
        );
        await slide.screenshot({ path: join(dir, `legenda-celula-${forma}.png`) });
      }
      await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        editor.slide.grid = { colunas: [1], linhas: [1], areas: [['foto']] };
      });
      await patch({ legenda: 'O salmão: detalhes que a imagem revela.' });
      await patch({ fundoLegenda: 'vidro', contrasteAutomaticoLegenda: false, veuLegenda: 0.3 });
      assert.equal(
        await slide.locator('figcaption').evaluate((el) => el.style.getPropertyValue('--legenda-veu')),
        '0.3',
      );
      await patch({ sangria: true, focoImagem: { x: 0.3, y: 0.6 }, ampliacaoImagem: 1.2 });
      const tela = await slide.evaluate((el) => {
        const a = el.getBoundingClientRect(),
          b = el.querySelector('figure').getBoundingClientRect();
        return {
          dx: a.x - b.x,
          dy: a.y - b.y,
          dw: a.width - b.width,
          dh: a.height - b.height,
          labels: el.querySelector('.deck-header') !== null,
        };
      });
      for (const k of ['dx', 'dy', 'dw', 'dh']) assert.ok(Math.abs(tela[k]) < 1, JSON.stringify(tela));
      assert.equal(tela.labels, false);
      await slide.screenshot({ path: join(dir, 'figura-tela-cheia.png') });
      for (const proporcao of ['1', '1.333333', '2.333333']) {
        await slide.evaluate((el, p) => el.style.setProperty('--slide-ratio', p), proporcao);
        await page.waitForFunction(() => {
          const el = document.querySelector('.main-preview .deck-slide');
          const a = el.getBoundingClientRect();
          const b = el.querySelector('figure').getBoundingClientRect();
          return Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1;
        });
        assert.ok(
          await slide.evaluate((el) => {
            const a = el.getBoundingClientRect(),
              b = el.querySelector('figure').getBoundingClientRect();
            return Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1;
          }),
        );
      }
      await slide.evaluate((el) => el.style.removeProperty('--slide-ratio'));
      await patch({ rotulosSangria: true });
      assert.ok(await slide.locator('.deck-header').isVisible());
      assert.equal(errors.length, 0, errors.join('\n'));
    } finally {
      await browser?.close();
      await server?.close();
      if (prev === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = prev;
      await rm(root, { recursive: true, force: true });
    }
  },
);
