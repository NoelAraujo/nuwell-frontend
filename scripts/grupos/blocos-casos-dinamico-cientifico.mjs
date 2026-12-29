// Caso do grupo blocos (veio de scripts/dinamico-cientifico-browser.test.mjs).
// MEMÓRIA: manter o portão. npm test -- scripts/dinamico-cientifico-browser.test.mjs.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { aguardarCondicao } from '../lib/aguardar.mjs';
import { ESTILOS_CIENTIFICOS } from '../../src/lib/blocos/dinamico/cientifico/estilos.ts';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

const grupos = process.env.NUWELL_THEME_GROUPS?.split(',').filter(Boolean) ?? [];
for (const grupo of grupos)
  assert.ok(
    ESTILOS_CIENTIFICOS.some((e) => e.grupo === grupo),
    `tema solicitado ausente: ${grupo}`,
  );
const estilos = ESTILOS_CIENTIFICOS.filter((e) => !grupos.length || grupos.includes(e.grupo));
assert.ok(estilos.length > 0, 'filtro de temas precisa selecionar estilos existentes');

test(
  `${estilos.length} cenas: desenho real, pose fixa, movimento único, pausa, impressão e movimento reduzido`,
  { timeout: 90000 },
  async () => {
    const root = await raizDaSessao();
    const previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      const html = `<!doctype html><html><head><meta charset="utf-8"><style>
      body{margin:0;background:#0b1020;color:white;font:14px system-ui}#galeria{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;padding:12px}.celula{aspect-ratio:5/3;position:relative;container-type:inline-size;overflow:hidden}#ativa{height:500px;width:900px;position:relative;container-type:inline-size}#ativa:empty{display:none}.nome{position:absolute;bottom:6px;left:8px;font-size:12px;pointer-events:none}
      </style></head><body><div id="galeria"></div><div id="ativa"></div><script type="module">
      import {mount,unmount} from 'svelte';
      import Fundo from '/src/lib/blocos/dinamico/FundoDinamico.svelte';
      import {ESTILOS_CIENTIFICOS} from '/src/lib/blocos/dinamico/cientifico/estilos.ts';
      const galeria=document.querySelector('#galeria');
      for(const e of ESTILOS_CIENTIFICOS.filter(e=>${JSON.stringify(estilos.map((e) => e.id))}.includes(e.id))){const div=document.createElement('div');div.className='celula';galeria.append(div);mount(Fundo,{target:div,props:{dados:{estilo:e.id}}});const label=document.createElement('div');label.className='nome';label.textContent=e.pt;div.append(label);}
      let instancia;
      window.mostrar=async(estilo,animar=false,animacao=true)=>{if(instancia)await unmount(instancia);instancia=mount(Fundo,{target:document.querySelector('#ativa'),props:{dados:{estilo,velocidade:2,animacao},animar}});document.querySelector('#ativa').scrollIntoView();};
      window.pronto=true;
      </script></body></html>`;
      server = await subirEditor({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, host: '127.0.0.1', port: 0 },
        plugins: [
          {
            name: 'science-fixture',
            configureServer(s) {
              s.middlewares.use('/science-fixture.html', async (_req, res, next) => {
                try {
                  res.setHeader('Content-Type', 'text/html');
                  res.end(await s.transformIndexHtml('/science-fixture.html', html));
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
      const page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, reducedMotion: 'no-preference' });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/science-fixture.html`, {
        waitUntil: 'networkidle',
      });
      await page.waitForFunction(
        (total) => document.querySelectorAll('#galeria canvas[data-pronto]').length === total,
        estilos.length,
      );
      const desenhos = await page.locator('#galeria canvas').evaluateAll((nodes) =>
        nodes.map((c) => {
          const ctx = c.getContext('2d');
          const data = ctx.getImageData(0, 0, c.width, c.height).data;
          let diferentes = 0;
          for (let i = 0; i < data.length; i += 16)
            if (data[i] !== 11 || data[i + 1] !== 16 || data[i + 2] !== 32) diferentes++;
          return { estilo: c.dataset.cena, diferentes };
        }),
      );
      for (const d of desenhos) assert.ok(d.diferentes > 10, `${d.estilo}: desenha formas sobre o fundo`);
      assert.equal(await page.locator('[data-movendo]').count(), 0);
      const dir = 'docs/evidencias/foto-legenda-e-dinamico';
      await mkdir(dir, { recursive: true });
      await page.locator('#galeria').screenshot({ path: join(dir, `tematicos-${estilos.length}.png`) });
      const active = page.locator('#ativa canvas');
      for (const e of estilos) {
        await page.evaluate((id) => window.mostrar(id, true), e.id);
        await active.waitFor();
        await page.waitForFunction(() => document.querySelector('#ativa canvas[data-pronto][data-animando]'));
        const a = await active.evaluate((c) => c.toDataURL());
        await aguardarCondicao(page, (antes) => document.querySelector('#ativa canvas').toDataURL() !== antes, a, {
          mensagem: `${e.id}: a cena animada não mudou de pixels`,
        });
        assert.ok(a !== (await active.evaluate((c) => c.toDataURL())), `${e.id}: movimento real`);
        assert.equal(await page.locator('[data-movendo]').count(), 1);
      }
      // Pausa é a configuração `animacao: false` do bloco (não há mais botão no fundo).
      const ultimo = estilos.at(-1).id;
      await page.evaluate((id) => window.mostrar(id, true, false), ultimo);
      await page.waitForFunction(() => {
        const canvas = document.querySelector('#ativa canvas');
        return canvas?.hasAttribute('data-pronto') && !canvas.hasAttribute('data-animando');
      });
      assert.equal(await page.locator('#ativa button').count(), 0, 'sem botão de pausa');
      assert.equal(await page.locator('[data-movendo]').count(), 0, 'animacao desligada não move');
      const paused = await active.evaluate((c) => c.toDataURL());
      // Pausa de AUSÊNCIA: confirma que a animação desligada mantém os pixels parados.
      const ESPERA_CONFIRMAR_PAUSA_MS = 100;
      await page.waitForTimeout(ESPERA_CONFIRMAR_PAUSA_MS);
      assert.ok(paused === (await active.evaluate((c) => c.toDataURL())), 'pausa mantém pixels');
      await page.evaluate((id) => window.mostrar(id, true, true), ultimo);
      await page.emulateMedia({ media: 'print' });
      await page.waitForFunction(() => !document.querySelector('#ativa [data-animando]'));
      const fixed = await active.evaluate((c) => c.toDataURL());
      await page.evaluate((id) => window.mostrar(id, false), estilos.at(-1).id);
      await page.waitForFunction(() => document.querySelector('#ativa canvas[data-pronto]'));
      assert.ok(fixed === (await active.evaluate((c) => c.toDataURL())), 'impressão usa pose inicial determinística');
      await page.emulateMedia({ media: 'screen', reducedMotion: 'reduce' });
      await page.evaluate((id) => window.mostrar(id, true), estilos[0].id);
      await page.waitForFunction(() => document.querySelector('#ativa canvas[data-pronto]'));
      assert.equal(await page.locator('[data-animando]').count(), 0);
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
