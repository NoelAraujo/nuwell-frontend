// MEMÓRIA: não remover este import. Execute via npm test -- scripts/tom-da-imagem.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';

import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { corEfetivaDoFundo, tomDoFundo } from '../../src/lib/deck/tomDaImagem.ts';

test('tom do fundo com imagem: segue o que aparece (opacidade e véu inclusos)', () => {
  assert.equal(tomDoFundo({ media: '#ffffff' }).tone, 'light', 'imagem clara');
  assert.equal(tomDoFundo({ media: '#0a1218' }).tone, 'dark', 'imagem escura');
  assert.equal(tomDoFundo({ media: '#000000', opacidade: 0.05 }).tone, 'light', 'escura quase transparente no papel');
  assert.equal(corEfetivaDoFundo({ media: '#000000', opacidade: 0 }), '#ffffff');
  assert.equal(tomDoFundo({ media: '#ffffff', veu: { cor: 'escuro', intensidade: 0.8 } }).tone, 'dark', 'véu escuro');
  assert.equal(tomDoFundo({ media: '#000000', veu: { cor: 'claro', intensidade: 0.8 } }).tone, 'light', 'véu claro');
});

test(
  'legenda simples num slide com imagem de fundo clara fica escura (e clara no fundo escuro)',
  { timeout: 100_000 },
  async () => {
    const pasta = await mkdtemp(join(tmpdir(), 'nuwell-tom-'));
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = pasta;
    let vite;
    let browser;
    try {
      vite = await createServer({ logLevel: 'error', cacheDir: join(pasta, '.vite'), server: { port: 0, hmr: false } });
      await vite.listen();
      browser = await chromium.launch({ channel: 'chrome' });
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/?tela=editor`);
      await page.locator('#main-preview').waitFor();
      const cores = await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const imagem = (cor) => {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 8;
          const contexto = canvas.getContext('2d');
          contexto.fillStyle = cor;
          contexto.fillRect(0, 0, 8, 8);
          return canvas.toDataURL('image/png');
        };
        const slide = (id, fundo) => ({
          id,
          layout: 'center',
          square: false,
          category: '',
          number: '',
          footer: '',
          fundo: { tipo: 'imagem', imagem: imagem(fundo) },
          blocks: [
            {
              id: 'foto',
              type: 'figura',
              data: {
                tipo: 'imagem',
                imagem: imagem('#888888'),
                alt: 'Foto',
                legenda: 'Exercício 2',
                estiloLegenda: 'simples',
              },
            },
          ],
          grid: { base: 'coluna', colunas: [1], linhas: [1], areas: [['foto']] },
        });
        const luminancia = (rgb) => {
          const [r, g, b] = rgb.match(/\d+/g).map(Number);
          return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        };
        const medir = async (indice) => {
          editor.selectSlide(indice);
          // A cor média é medida depois que a imagem carrega.
          for (let i = 0; i < 40; i++) {
            await new Promise((ok) => setTimeout(ok, 100));
            const legenda = document.querySelector('.main-preview .d-photo figcaption .figure-caption-text');
            const slideEl = document.querySelector('.main-preview .deck-slide');
            if (legenda && slideEl?.dataset.slideBgTone) {
              const tom = slideEl.dataset.slideBgTone;
              if ((indice === 0 && tom === 'light') || (indice === 1 && tom === 'dark') || i === 39) {
                return { tom, luz: luminancia(getComputedStyle(legenda).color) };
              }
            }
          }
          return null;
        };
        editor.slides = [slide(201, '#ffffff'), slide(202, '#000000')];
        return { claro: await medir(0), escuro: await medir(1) };
      });
      assert.equal(cores.claro?.tom, 'light', 'fundo branco é claro');
      assert.ok(cores.claro.luz < 0.45, `legenda escura no fundo claro (luminância ${cores.claro.luz.toFixed(2)})`);
      assert.equal(cores.escuro?.tom, 'dark', 'fundo preto é escuro');
      assert.ok(cores.escuro.luz > 0.7, `legenda clara no fundo escuro (luminância ${cores.escuro.luz.toFixed(2)})`);
    } finally {
      await browser?.close();
      await vite?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
      await rm(pasta, { recursive: true, force: true });
    }
  },
);
