// Caso do grupo blocos (veio de scripts/objeto3d-carregador-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/objeto3d-carregador-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { glbFixture } from '../fixtures/objeto3d.mjs';
import { subirEditor, abrirNavegador, raizDaSessao } from '../lib/sessao-de-teste.mjs';

test('GLTFLoader decodifica GLB e compressões locais sem rede externa; cópia via API', { timeout: 90000 }, async () => {
  const root = await raizDaSessao(),
    original = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos/demo/modelos'), { recursive: true });
    await writeFile(join(root, 'projetos/demo/modelos/triangulo.glb'), glbFixture());
    await writeFile(
      join(root, 'projetos/demo/deck.ndjson'),
      '{"f":"nuwell/deck/1","v":3,"t":"Demo"}\n{"i":"s0000001","T":"slide","d":{"categoria":"Demo"},"g":{"base":"coluna","colunas":[1],"linhas":[1],"areas":[["."]]}}\n',
    );
    for (const tipo of ['draco', 'meshopt', 'basis'])
      await writeFile(
        join(root, `projetos/demo/modelos/${tipo}.glb`),
        await readFile(`scripts/fixtures/objeto3d/${tipo}.glb`),
      );
    server = await subirEditor({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, host: '127.0.0.1', port: 0 },
      plugins: [
        {
          name: 'glb-fixture',
          configureServer(v) {
            v.middlewares.use('/glb-fixture.html', async (_req, res) => {
              res.setHeader('content-type', 'text/html');
              res.end(
                await v.transformIndexHtml(
                  '/glb-fixture.html',
                  '<html><body><script type="module">window.pronto=true;</script></body></html>',
                ),
              );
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
    const page = await browser.newPage();
    const externas = [];
    page.on('request', (req) => {
      if (
        !req.url().startsWith('http://127.0.0.1:') &&
        !req.url().startsWith('blob:') &&
        !req.url().startsWith('data:')
      )
        externas.push(req.url());
    });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/glb-fixture.html?projeto=demo`);
    await page.waitForFunction(() => window.pronto);
    for (const tipo of ['triangulo', 'draco', 'meshopt', 'basis']) {
      const resultado = await page.evaluate(async (tipo) => {
        performance.clearResourceTimings();
        const { prepararModeloObjeto3d } = await import('/src/lib/blocos/objeto3d/arquivos.ts');
        const blob = await (await fetch(`/api/projetos/demo/modelos/${tipo}.glb`)).blob();
        const stats = await prepararModeloObjeto3d(blob, new AbortController().signal);
        return { stats, recursos: performance.getEntriesByType('resource').map((r) => r.name) };
      }, tipo);
      assert.ok(resultado.stats.triangulos > 0);
      if (tipo === 'triangulo') assert.ok(!resultado.recursos.some((n) => /decoders\/|meshopt_decoder/.test(n)));
      if (tipo === 'draco') assert.ok(resultado.recursos.some((n) => /decoders\/draco/.test(n)));
      if (tipo === 'basis') assert.ok(resultado.stats.extensoes.includes('KHR_texture_basisu'));
    }
    const reduzidas = await page.evaluate(async () => {
      const { validarGlb } = await import('/src/lib/blocos/objeto3d/validarGlb.ts');
      const { decodificarGlb, descartarModelo } = await import('/src/lib/blocos/objeto3d/carregador.ts');
      const { obterRenderizadorTikz } = await import('/src/lib/tikz/proprio/renderizador.ts');
      const blob = await (await fetch('/api/projetos/demo/modelos/basis.glb')).blob(),
        stats = await validarGlb(blob),
        renderer = obterRenderizadorTikz(),
        maximo = renderer.capabilities.maxTextureSize;
      renderer.capabilities.maxTextureSize = 64;
      try {
        const modelo = await decodificarGlb(blob, stats, new AbortController().signal, renderer);
        const dimensoes = [];
        modelo.scene.traverse((o) => {
          for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : [])
            for (const t of Object.values(m))
              if (t?.isTexture) dimensoes.push(Math.max(t.image?.width || 0, t.image?.height || 0));
        });
        descartarModelo(modelo.scene);
        return dimensoes;
      } finally {
        renderer.capabilities.maxTextureSize = maximo;
      }
    });
    assert.ok(
      reduzidas.length > 0 && reduzidas.every((n) => n <= 64),
      'KTX2 acima do máximo simulado é reduzida sem recusa',
    );
    assert.deepEqual(externas, []);
    assert.equal(
      await page.evaluate(async () => {
        const { copiarAssetsObjeto3dNoDeck } = await import('/src/lib/blocos/objeto3d/arquivos.ts');
        const { criarDadosObjeto3d } = await import('/src/lib/blocos/objeto3d/modelo.ts');
        const dados = criarDadosObjeto3d();
        dados.modelo.arquivo = 'modelos/triangulo.glb';
        const d = await copiarAssetsObjeto3dNoDeck(
          { titulo: 'Cópia', slides: [{ blocks: [{ id: 'a', type: 'objeto3d', data: dados }] }] },
          'demo',
          'copia',
        );
        return (await fetch('/api/projetos/copia/' + d.slides[0].blocks[0].data.modelo.arquivo)).ok;
      }),
      true,
    );
  } finally {
    await browser?.close();
    await server?.close();
    if (original === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = original;
    await rm(root, { recursive: true, force: true });
  }
});
