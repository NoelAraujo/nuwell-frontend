// Caso do grupo blocos (veio de scripts/dispositivo-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/dispositivo-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { aguardarCondicao } from '../lib/aguardar.mjs';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

// Intervalo que MEDE quantos quadros o aparelho desenha em 1 s (não é espera de efeito).
const INTERVALO_MEDICAO_QUADROS_MS = 1000;
// Provas de ausência: nenhum quadro pode mudar durante esses prazos.
const PRAZO_ESTABILIDADE_REDUZIDA_MS = 450;
const PRAZO_ESTABILIDADE_ABA_OCULTA_MS = 150;

const cabecalho = { f: 'nuwell/deck/1', v: 3, t: 'Fixture de dispositivo' };
const slide = {
  i: 's0000001',
  T: 'slide',
  d: { categoria: 'Dispositivo' },
  g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['.']] },
};

test(
  'dispositivo: aparelhos, cores, orientação, enquadramento, gestos, poster e contexto WebGL',
  { timeout: 110000 },
  async () => {
    const root = await raizDaSessao();
    const originalProjectRoot = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      await mkdir(join(root, 'projetos/demo/imagens'), { recursive: true });
      await writeFile(
        join(root, 'projetos/demo/imagens/tela.svg'),
        '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="500" fill="#1676c8"/><rect width="100" height="500" fill="#ffcc44"/><text x="160" y="260" fill="white" font-size="70">Tela de aula</text></svg>',
      );
      await writeFile(
        join(root, 'projetos/demo/deck.ndjson'),
        [cabecalho, slide].map((item) => JSON.stringify(item)).join('\n') + '\n',
      );

      const html = `<!doctype html><html><head><meta charset="utf-8"><style>
      html,body{margin:0;width:100%;height:100%;background:#202630;color:#fff;font:14px system-ui}
      #host{position:relative;width:560px;height:400px;margin:24px;overflow:hidden;container-type:size;background:#eef1f5}
    </style></head><body><div id="host"></div><script type="module">
      import {mount,unmount} from 'svelte';
      import Dispositivo from '/src/lib/blocos/dispositivo/Dispositivo.svelte';
      import {criarDadosDispositivo} from '/src/lib/blocos/dispositivo/modelo.ts';
      let instancia, dados=criarDadosDispositivo(), capturar;
      const combinar=(a,b)=>({...a,...b,pose:{...a.pose,...(b.pose||{})},deslocamento:{...a.deslocamento,...(b.deslocamento||{})},telas:b.telas||a.telas,comportamento:{...a.comportamento,...(b.comportamento||{})}});
      window.mostrar=async(patch={},opcoes={})=>{
        if(instancia) await unmount(instancia);
        dados=combinar(dados,patch);
        const props={dados,projeto:'demo',apresentacao:true,editavel:false,modo:'girar',...opcoes,onchange:p=>{window.ultimoPatch=p;},oncaptura:f=>{capturar=f;}};
        instancia=mount(Dispositivo,{target:document.querySelector('#host'),props});
        window.dadosAtual=dados;
      };
      window.segunda=async()=>{const el=document.createElement('div');el.id='segunda';el.style.cssText='position:fixed;left:610px;top:24px;width:400px;height:400px';document.body.append(el);window.instanciaSegunda=mount(Dispositivo,{target:el,props:{dados:criarDadosDispositivo(),apresentacao:true}});};
      window.fecharSegunda=async()=>{await unmount(window.instanciaSegunda);document.querySelector('#segunda').remove();};
      window.capturarPoster=proporcao=>capturar ? capturar(proporcao) : Promise.reject(new Error('captura não registrada'));
      window.pronto=true;

    </script></body></html>`;
      server = await subirEditor({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, host: '127.0.0.1', port: 0 },
        plugins: [
          {
            name: 'device-browser-fixture',
            configureServer(vite) {
              vite.middlewares.use('/device-fixture.html', async (_req, res, next) => {
                try {
                  res.setHeader('Content-Type', 'text/html');
                  res.end(await vite.transformIndexHtml('/device-fixture.html', html));
                } catch (erro) {
                  next(erro);
                }
              });
            },
          },
        ],
      });
      await server.listen();
      browser = await abrirNavegador({
        channel: 'chrome',
        headless: true,
        args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
      });
      const page = await browser.newPage({
        viewport: { width: 1100, height: 760 },
        hasTouch: true,
        reducedMotion: 'no-preference',
      });
      const errors = [];
      page.on('pageerror', (erro) => errors.push(erro.message));
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/device-fixture.html`, {
        waitUntil: 'networkidle',
      });
      const host = page.locator('#host .dispositivo');
      const canvas = host.locator('canvas');
      const evidence = 'docs/evidencias/dispositivo';
      await mkdir(evidence, { recursive: true });
      const esperarCena = async () => {
        await page.waitForFunction(() => document.querySelector('#host .dispositivo[data-pronto="true"] canvas'));
        await page.waitForFunction(() => document.querySelector('#host .dispositivo[data-live="true"]'));
      };
      // A pausa fixa cobria o desenho do quadro seguinte: marcamos o quadro atual e esperamos ele mudar.
      const marcarQuadro = () =>
        page.evaluate(() => {
          window.__quadroBase = document.querySelector('#host canvas').toDataURL();
        });
      const esperarQuadroNovo = () =>
        page.waitForFunction(() => document.querySelector('#host canvas').toDataURL() !== window.__quadroBase);
      const mostrar = async (patch, arquivo) => {
        await page.evaluate((p) => window.mostrar(p), patch);
        await esperarCena();
        const dimensoes = await canvas.evaluate((el) => {
          const a = el.getBoundingClientRect(),
            b = el.parentElement.getBoundingClientRect();
          const ctx = el.getContext('2d');
          const pixels = ctx.getImageData(0, 0, el.width, el.height).data;
          let visiveis = 0;
          for (let i = 3; i < pixels.length; i += 64) if (pixels[i] > 0) visiveis++;
          return {
            largura: a.width,
            altura: a.height,
            hostLargura: b.width,
            hostAltura: b.height,
            visiveis,
            larguraPx: el.width,
            alturaPx: el.height,
          };
        });
        assert.ok(
          dimensoes.largura <= dimensoes.hostLargura + 1 && dimensoes.altura <= dimensoes.hostAltura + 1,
          'canvas CSS cabe dentro do bloco',
        );
        assert.ok(dimensoes.visiveis > 20, 'o canvas 2D contém pixels visíveis do aparelho');
        if (arquivo) await canvas.screenshot({ path: join(evidence, arquivo) });
        return dimensoes;
      };

      assert.equal(
        await page.evaluate(() =>
          performance
            .getEntriesByType('resource')
            .some((e) => /three\.js|RoomEnvironment|dispositivo\/motor/.test(e.name)),
        ),
        false,
        'sem cena não carrega Three',
      );
      const inicio = Date.now();
      await page.evaluate(() => window.mostrar());
      await esperarCena();
      const tempoCena = Date.now() - inicio;
      await page.evaluate(() => {
        window.teclasNavegacao = 0;
        window.addEventListener('keydown', (e) => {
          if (e.key.startsWith('Arrow')) window.teclasNavegacao++;
        });
      });
      await page.evaluate(() => window.segunda());
      await page.waitForFunction(() =>
        document.querySelector('#segunda .dispositivo[data-pronto="true"][data-live="true"]'),
      );
      assert.equal(await page.locator('#host [data-live="true"]').count(), 0, 'segunda cena libera a primeira');
      assert.equal(
        await page.evaluate(
          async () => (await import('/src/lib/blocos/dispositivo/motor.ts')).estadoDispositivo().cenasAtivas,
        ),
        1,
      );
      await page.evaluate(() => window.fecharSegunda());
      await esperarCena();
      const aparelhos = ['celular', 'tablet', 'notebook', 'conjunto'];
      for (const aparelho of aparelhos) {
        const telas =
          aparelho === 'conjunto'
            ? {
                principal: { imagem: 'imagens/tela.svg', alt: 'Tela principal', ajuste: 'preencher' },
                secundaria: { imagem: 'imagens/tela.svg', alt: 'Tela do celular', ajuste: 'preencher' },
              }
            : { principal: { imagem: 'imagens/tela.svg', alt: 'Tela', ajuste: 'preencher' } };
        await mostrar({ aparelho, telas }, `aparelho-${aparelho}.png`);
      }
      for (const cor of ['titanio', 'preto', 'branco', 'azul', 'dourado'])
        await mostrar({ aparelho: 'celular', cor }, `cor-${cor}.png`);
      for (const ajuste of ['preencher', 'inteira'])
        await mostrar(
          { telas: { principal: { imagem: 'imagens/tela.svg', alt: 'Captura', ajuste } } },
          `ajuste-${ajuste}.png`,
        );
      for (const orientacao of ['retrato', 'paisagem'])
        await mostrar({ aparelho: 'celular', orientacao }, `orientacao-${orientacao}.png`);
      const tamanhos = [30, 100, 200, 400];
      const cameras = [];
      for (const tamanho of tamanhos) {
        await mostrar({ aparelho: 'notebook', tamanho }, `tamanho-${tamanho}.png`);
        cameras.push(
          await page.evaluate(
            async () => (await import('/src/lib/blocos/dispositivo/motor.ts')).estadoDispositivo().ultimaCamera,
          ),
        );
      }
      assert.ok(
        cameras.every((c) => c.distancia === cameras[0].distancia),
        '30–400% preservam distância e perspectiva',
      );
      assert.deepEqual(
        cameras.map((c) => c.zoom),
        [0.3, 1, 2, 4],
      );
      await writeFile(join(evidence, 'camera.json'), JSON.stringify(cameras, null, 2));

      await mostrar({
        aparelho: 'celular',
        tamanho: 100,
        pose: { rotacao: 25, inclinacao: 0 },
        comportamento: { travar: false, inclinarComMouse: false, flutuar: false },
      });
      const antesSeta = await canvas.screenshot();
      await canvas.focus();
      await marcarQuadro();
      await page.keyboard.press('ArrowRight');
      await esperarQuadroNovo();
      assert.ok(!antesSeta.equals(await canvas.screenshot()), 'seta gira o aparelho na apresentação');
      assert.equal(await page.evaluate(() => window.teclasNavegacao), 0, 'teclas do aparelho não avançam slides');
      await marcarQuadro();
      await page.keyboard.press('Home');
      await esperarQuadroNovo();
      const antesArrasto = await canvas.screenshot();
      const rect = await canvas.boundingBox();
      await marcarQuadro();
      await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
      await page.mouse.down();
      await page.mouse.move(rect.x + rect.width / 2 + 45, rect.y + rect.height / 2 + 15, { steps: 4 });
      await page.mouse.up();
      await esperarQuadroNovo();
      assert.ok(!antesArrasto.equals(await canvas.screenshot()), 'arraste gira sem sair do slide');

      const cdp = await page.context().newCDPSession(page);
      const touchAntes = await canvas.screenshot();
      await marcarQuadro();
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }],
      });
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: rect.x + rect.width / 2 + 60, y: rect.y + rect.height / 2 + 20 }],
      });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await esperarQuadroNovo();
      assert.ok(!touchAntes.equals(await canvas.screenshot()), 'gesto de toque gira o aparelho');
      await mostrar({ comportamento: { travar: false, inclinarComMouse: true, flutuar: true } });
      const antesQuadros = await page.evaluate(async () =>
        (await import('/src/lib/blocos/dispositivo/motor.ts')).estadoDispositivo(),
      );
      await page.waitForTimeout(INTERVALO_MEDICAO_QUADROS_MS);
      const depoisQuadros = await page.evaluate(async () =>
        (await import('/src/lib/blocos/dispositivo/motor.ts')).estadoDispositivo(),
      );
      await writeFile(
        join(evidence, 'custo.json'),
        JSON.stringify(
          {
            tempoCenaMs: tempoCena,
            quadrosEm1s: depoisQuadros.quadros - antesQuadros.quadros,
            cenasAtivas: depoisQuadros.cenasAtivas,
          },
          null,
          2,
        ),
      );
      assert.equal(depoisQuadros.cenasAtivas, 1);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      // O efeito é o desenho parar: espera dois quadros idênticos em vez de um tempo fixo.
      await aguardarCondicao(
        page,
        async () => {
          const c = document.querySelector('#host canvas');
          if (!c) return false;
          const antes = c.toDataURL();
          return new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve(c.toDataURL() === antes))),
          );
        },
        undefined,
        { mensagem: 'o movimento reduzido não estabilizou o quadro' },
      );
      const quadroReduzido = await canvas.screenshot();
      await page.waitForTimeout(PRAZO_ESTABILIDADE_REDUZIDA_MS);
      assert.ok(quadroReduzido.equals(await canvas.screenshot()), 'movimento reduzido mantém pose estável');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { value: true, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await page.waitForFunction(() => !document.querySelector('#host [data-live="true"]'));
      const pausa = await canvas.evaluate((c) => c.toDataURL());
      await page.waitForTimeout(PRAZO_ESTABILIDADE_ABA_OCULTA_MS);
      assert.equal(await canvas.evaluate((c) => c.toDataURL()), pausa, 'aba oculta pausa os quadros e libera recursos');
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { value: false, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await esperarCena();

      // A captura fornecida pelo componente é salva pela API de assets existente antes de remontar em modo estático.
      const proporcao = await host.evaluate((el) => el.clientWidth / el.clientHeight);
      const referenciaPoster = await page.evaluate(async (proporcao) => {
        const blob = await window.capturarPoster(proporcao);
        const { salvarImagemProjeto } = await import('/src/lib/projetos/api.ts');
        const nome = `dispositivo-poster-${crypto.randomUUID()}.png`;
        const url = await salvarImagemProjeto('demo', nome, blob);
        const arquivo = new URL(url, location.href).pathname.split('/').at(-1);
        return { imagem: `imagens/${arquivo}`, proporcao };
      }, proporcao);
      await page.evaluate(
        (referencia) =>
          window.mostrar(
            { poster: referencia, comportamento: { travar: true, inclinarComMouse: false, flutuar: false } },
            { estatico: true, apresentacao: false },
          ),
        referenciaPoster,
      );
      await page.waitForFunction(() => document.querySelector('#host .device-poster')?.complete);
      await page.emulateMedia({ media: 'print' });
      const posterImpresso = await host
        .locator('img.device-poster')
        .screenshot({ path: join(evidence, 'poster-impressao.png') });
      assert.ok(posterImpresso.length > 1000, 'poster está disponível para impressão');
      await page.emulateMedia({ media: 'screen' });
      await page.evaluate(() => document.dispatchEvent(new CustomEvent('nuwell:preparar-figuras')));
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector('#host canvas')).visibility === 'hidden',
      );
      assert.equal(
        await host.locator('.device-poster').evaluate((el) => getComputedStyle(el).visibility),
        'visible',
        'exportação usa poster',
      );
      await page.evaluate(() => document.dispatchEvent(new CustomEvent('nuwell:finalizar-exportacao')));

      await page.evaluate(() => {
        document.querySelector('#host').style.width = '300px';
      });
      await page.waitForFunction(() => document.querySelector('#host .dispositivo[data-pronto="true"]'));
      assert.equal(
        await host.locator('img.device-poster').count(),
        0,
        'poster de outra proporção não aparece (nem encolhido dentro do bloco): vale a cena ao vivo',
      );
      await page.evaluate(() => {
        document.querySelector('#host').style.width = '560px';
      });

      // Perda e recuperação do único contexto WebGL compartilhado com o TikZ.
      await page.evaluate(
        (referencia) => window.mostrar({ poster: referencia }, { estatico: false, apresentacao: true }),
        referenciaPoster,
      );
      await esperarCena();
      const estadoInicial = await page.evaluate(async () => {
        const { estadoRenderizadorTikz } = await import('/src/lib/tikz/proprio/renderizador.ts');
        return estadoRenderizadorTikz();
      });
      assert.equal(estadoInicial.criacoes, 1, 'dispositivo reutiliza o singleton WebGL');
      await page.evaluate(async () => {
        const { obterRenderizadorTikz } = await import('/src/lib/tikz/proprio/renderizador.ts');
        obterRenderizadorTikz().getContext().getExtension('WEBGL_lose_context').loseContext();
      });
      await canvas.focus();
      await page.keyboard.press('ArrowRight');
      const tentar = host.getByRole('button', { name: /tentar novamente/i });
      await tentar.waitFor({ state: 'visible' });
      assert.equal(
        await host.locator('img.device-poster').count(),
        1,
        'contexto perdido mantém o poster como fallback',
      );
      await tentar.click();
      await esperarCena();
      assert.ok(
        (
          await page.evaluate(async () =>
            (await import('/src/lib/tikz/proprio/renderizador.ts')).estadoRenderizadorTikz(),
          )
        ).criacoes <= 2,
        'retry restaura/recria o singleton uma única vez',
      );

      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      await server?.close();
      if (originalProjectRoot === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = originalProjectRoot;
      await rm(root, { recursive: true, force: true });
    }
  },
);
