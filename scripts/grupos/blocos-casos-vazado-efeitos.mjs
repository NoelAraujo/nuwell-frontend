// Caso do grupo blocos (veio de scripts/vazado-efeitos-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/vazado-efeitos-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

test(
  'efeitos vazado preservam intensidade e vinheta ao mudar tamanho e ativar movimento',
  { timeout: 45000 },
  async () => {
    const root = await raizDaSessao(),
      anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      await mkdir(join(root, 'projetos/demo/imagens'), { recursive: true });
      await writeFile(
        join(root, 'projetos/demo/imagens/branco.svg'),
        '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400"><rect width="1200" height="400" fill="white"/></svg>',
      );
      const html = `<!doctype html><html><body style="margin:0"><div class="deck-slide" id="host" style="container-type:inline-size"></div><button id="full" onclick="document.getElementById('host').requestFullscreen()">Tela cheia</button><script type="module">
   import {mount,unmount} from 'svelte';import Vazado from '/src/lib/blocos/vazado/Vazado.svelte';import {criarDadosVazado} from '/src/lib/blocos/vazado/modelo.ts';
   let instancia;window.mostrar=async(largura,ativo,razao=16/9)=>{if(instancia)await unmount(instancia);const host=document.querySelector('#host');host.style.width=largura+'px';host.style.height=largura/razao+'px';const dados=criarDadosVazado();dados.texto='';dados.fundo={...dados.fundo,tipo:'imagem',imagem:'imagens/branco.svg',cor:'#ffffff',foco:{x:.2,y:.8}};dados.veu.opacidade=0;dados.efeitos={desfoque:2,saturacao:1.4,matiz:35,vinheta:.8};dados.movimento.parallax=true;instancia=mount(Vazado,{target:host,props:{dados,projeto:'demo',apresentacaoAtiva:ativo}});};window.pronto=true;
   </script></body></html>`;
      server = await subirEditor({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, host: '127.0.0.1', port: 0 },
        plugins: [
          {
            name: 'efeitos-fixture',
            configureServer(vite) {
              vite.middlewares.use('/efeitos.html', async (_req, res, next) => {
                try {
                  res.setHeader('Content-Type', 'text/html');
                  res.end(await vite.transformIndexHtml('/efeitos.html', html));
                } catch (e) {
                  next(e);
                }
              });
            },
          },
        ],
      });
      await server.listen();
      browser = await abrirNavegador({ channel: 'chrome', headless: true });
      const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, reducedMotion: 'no-preference' });
      page.setDefaultTimeout(8000);
      const erros = [];
      page.on('pageerror', (e) => erros.push(e.message));
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/efeitos.html?projeto=demo`);
      await page.waitForFunction(() => window.pronto);
      const medicoes = [],
        amostras = [];
      for (const largura of [320, 960, 1400])
        for (const ativo of [false, true]) {
          await page.evaluate(async (p) => window.mostrar(p.largura, p.ativo), { largura, ativo });
          await page.waitForFunction(
            () =>
              document.querySelector('.vazado-imagem')?.naturalWidth > 0 &&
              document.querySelector('.vazado-cena').getAttribute('aria-busy') === 'false',
          );
          if (ativo) await page.waitForFunction(() => document.querySelector('.usa-proxy-movimento'));
          const m = await page.locator('.vazado').evaluate((el) => {
            const slide = el.closest('.deck-slide'),
              img = el.querySelector('img'),
              canvas = el.querySelector('canvas'),
              layer = el.querySelector('.vazado-parallax-fundo'),
              v = el.querySelector('.vazado-vinheta'),
              a = el.getBoundingClientRect(),
              b = v.getBoundingClientRect();
            return {
              filtro: getComputedStyle(img).filter,
              preprocessado: canvas.dataset.filtroAplicado || '',
              canvasW: canvas.width,
              canvasH: canvas.height,
              layerW: layer.clientWidth,
              slideW: slide.clientWidth,
              bordas: [a.left - b.left, a.top - b.top, a.right - b.right, a.bottom - b.bottom],
              parent: v.parentElement.className,
            };
          });
          assert.ok(
            m.bordas.every((v) => Math.abs(v) < 0.01),
            'vinheta cobre sempre o quadro, sem ampliação do parallax',
          );
          assert.ok(m.parent.split(' ').includes('vazado-cena'));
          assert.ok(Math.abs((parseFloat(m.filtro.match(/blur\(([\d.]+)/)[1]) / m.slideW) * 100 - 2) < 0.01);
          assert.match(m.filtro, /saturate\(1.4\).*hue-rotate\(35deg\)/);
          if (ativo) {
            const blur = parseFloat(m.preprocessado.match(/blur\(([\d.]+)/)[1]);
            assert.ok(Math.abs(((blur * m.layerW) / m.canvasW / m.slideW) * 100 - 2) < 0.02, JSON.stringify(m));
            assert.ok(Math.max(m.canvasW, m.canvasH) <= 1280);
            assert.match(m.preprocessado, /saturate\(1.4\).*hue-rotate\(35deg\)/);
          }
          const captura = await page.locator('.vazado').screenshot();
          const pixels = await page.evaluate(async (base64) => {
            const bin = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)),
              bmp = await createImageBitmap(new Blob([bin], { type: 'image/png' })),
              canvas = document.createElement('canvas');
            canvas.width = bmp.width;
            canvas.height = bmp.height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(bmp, 0, 0);
            bmp.close();
            return [
              [0.2, 0.2],
              [0.3, 0.3],
              [0.5, 0.5],
            ].map(([x, y]) =>
              Array.from(ctx.getImageData(Math.round(x * canvas.width), Math.round(y * canvas.height), 1, 1).data),
            );
          }, captura.toString('base64'));
          amostras.push({ largura, ativo, pixels });
          medicoes.push({ largura, ativo, ...m });
        }
      for (let i = 0; i < amostras.length; i += 2)
        for (let p = 0; p < 3; p++)
          for (let c = 0; c < 3; c++)
            assert.ok(
              Math.abs(amostras[i].pixels[p][c] - amostras[i + 1].pixels[p][c]) <= 2,
              'mesma vinheta com movimento ligado/desligado',
            );
      await page.locator('#full').click();
      await page.waitForFunction(() => Boolean(document.fullscreenElement));
      await page.waitForFunction(() => {
        const host = document.querySelector('#host'),
          canvas = host.querySelector('canvas'),
          layer = host.querySelector('.vazado-parallax-fundo'),
          blur = parseFloat(canvas.dataset.filtroAplicado?.match(/blur\(([\d.]+)/)?.[1]);
        return Math.abs(((blur * layer.clientWidth) / canvas.width / host.clientWidth) * 100 - 2) < 0.02;
      });
      const clone = await page.locator('.vazado').evaluate((el) => {
        const c = el.cloneNode(true),
          host = document.createElement('div');
        host.setAttribute('data-presentation-static', '');
        host.append(c);
        document.body.append(host);
        const r = {
          img: getComputedStyle(c.querySelector('img')).display,
          canvas: getComputedStyle(c.querySelector('canvas')).display,
        };
        host.remove();
        return r;
      });
      assert.deepEqual(clone, { img: 'block', canvas: 'none' });
      await page.evaluate(() => document.exitFullscreen());
      await mkdir('docs/evidencias/vazado', { recursive: true });
      await writeFile(
        'docs/evidencias/vazado/efeitos-paridade.json',
        JSON.stringify({ medicoes, amostras }, null, 2) + '\n',
      );
      assert.deepEqual(erros, []);
    } finally {
      await browser?.close();
      await server?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
      await rm(root, { recursive: true, force: true });
    }
  },
);
