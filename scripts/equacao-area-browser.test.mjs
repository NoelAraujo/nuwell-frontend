// MEMÓRIA: não remover este import. Use npm test -- scripts/equacao-area-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

// Uma equação sozinha, trocando de composição COM as áreas vazias mantidas: ela deve ficar legível
// (antes caía na vaga pequena do preset e era reduzida a 22–26px de fonte, de 48px).
const CASOS = {
  sistema: '\\begin{cases} 2x + y - z = 8 \\\\ -3x - y + 2z = -11 \\\\ -2x + y + 2z = -3 \\end{cases}',
  produto: '\\begin{bmatrix}1&2&3\\\\4&5&6\\end{bmatrix}\\cdot\\begin{bmatrix}1&0\\\\0&1\\\\1&1\\end{bmatrix}',
};
const LAYOUTS = ['bento', 'split', 'columns', 'photo', 'center', 'stack'];
const nomes = Object.keys(CASOS);
const records = [{ f: 'nuwell/deck/1', v: 3, t: 'Equação e composição' }];
nomes.forEach((nome, k) =>
  records.push(
    {
      i: `s${String(k + 1).padStart(7, '0')}`,
      T: 'slide',
      d: { categoria: nome, rodape: '' },
      g: { base: 'coluna', areas: [['e']], linhas: [1], colunas: [1] },
    },
    { i: 'e', T: 'equacao', d: { latex: CASOS[nome], legenda: '' } },
  ),
);

test(
  'a equação sozinha continua legível ao trocar de composição com as áreas mantidas',
  { timeout: 120000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-equacao-area-'));
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server;
    let browser;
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
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      await page
        .locator('.filmstrip .deck-slide')
        .nth(nomes.length - 1)
        .waitFor();
      await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
      // O editor tem animações contínuas, então `aguardarAssentar` nunca veria a página sem
      // animações: aqui o efeito observado é a caixa do bloco de equação parar de mudar.
      const assentarBloco = () =>
        aguardarCondicao(
          page,
          () =>
            new Promise((resolve) => {
              const el = document.querySelector('.main-preview [data-block=e]');
              if (!el) return resolve(false);
              const medirCaixa = () => {
                const r = el.getBoundingClientRect();
                return `${r.x}|${r.y}|${r.width}|${r.height}`;
              };
              let anterior = medirCaixa();
              let estaveis = 0;
              const quadro = () => {
                const atual = medirCaixa();
                estaveis = atual === anterior ? estaveis + 1 : 0;
                anterior = atual;
                if (estaveis >= 3) return resolve(true);
                requestAnimationFrame(quadro);
              };
              requestAnimationFrame(quadro);
            }),
          undefined,
          { mensagem: 'o bloco de equação não assentou' },
        );
      const medir = () =>
        page
          .locator('.main-preview .deck-slide')
          .first()
          .evaluate((slide) => {
            const bloco = slide.querySelector('[data-block=e]');
            const ml = bloco.querySelector('.latex-math');
            let zoom = 1;
            for (let n = ml; n && n !== slide; n = n.parentElement) zoom *= Number(getComputedStyle(n).zoom) || 1;
            const rb = bloco.getBoundingClientRect();
            return {
              largura: rb.width,
              altura: rb.height,
              zoom,
              fonte: parseFloat(getComputedStyle(ml).fontSize) * zoom,
            };
          });
      for (let i = 0; i < nomes.length; i += 1) {
        await page.locator('.mesa-thumb-button').nth(i).click();
        for (const layout of LAYOUTS) {
          await page.evaluate(async (l) => {
            const { editor } = await import('/src/lib/state/editor.svelte.ts');
            editor.setKeepSlots(true);
            editor.applyLayout(l);
          }, layout);
          await page.evaluate(() => document.fonts.ready);
          await aguardarCondicao(
            page,
            (layoutEsperado) => document.querySelector('.main-preview .deck-slide')?.dataset.layout === layoutEsperado,
            layout,
            { mensagem: `o layout ${layout} não foi aplicado` },
          );
          await assentarBloco();
          const r = await medir();
          if (process.env.MOSTRAR)
            console.log(
              `${nomes[i].padEnd(8)} ${layout.padEnd(8)} bloco ${Math.round(r.largura)}×${Math.round(r.altura)}  zoom ${r.zoom.toFixed(2)}  fonte ${r.fonte.toFixed(1)}px`,
            );
          // 48px é o tamanho cheio; antes da correção os blocos pequenos caíam para 22–26px.
          assert.ok(
            r.zoom >= 0.6,
            `${nomes[i]} em ${layout}: o bloco tem ${Math.round(r.largura)}×${Math.round(r.altura)}px e a equação foi reduzida a ${(r.zoom * 100).toFixed(0)}% (${r.fonte.toFixed(1)}px)`,
          );
        }
      }
    } finally {
      await browser?.close();
      await server?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
      await rm(root, { recursive: true, force: true });
    }
  },
);
