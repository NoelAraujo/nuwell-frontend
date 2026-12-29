// MEMÓRIA: não remover este import. Use npm test -- scripts/comparacao-render-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, cp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarAssentar, aguardarCondicao } from '../lib/aguardar.mjs';
import { criarDadosComparacao } from '../../src/lib/blocos/comparacao/modelo.ts';
const nota = (id, camada, ponto, caixa, texto = id) => ({ id, camada, ponto, caixa, texto });
const data = () => ({
  ...criarDadosComparacao(),
  inicial: { ...criarDadosComparacao().inicial, imagem: 'imagens/inicial.png', descricao: 'Salmão por fora' },
  revelada: { ...criarDadosComparacao().revelada, imagem: 'imagens/revelada.png', descricao: 'Interior ilustrativo' },
  anotacoes: [
    nota('escamas', 'inicial', { x: 0.2, y: 0.5 }, { x: 0.2, y: 0.78 }, 'Escamas'),
    nota('branquias', 'revelada', { x: 0.8, y: 0.5 }, { x: 0.8, y: 0.78 }, 'Brânquias'),
    nota('borda-inicial', 'inicial', { x: 0.5, y: 0.5 }, { x: 0.4, y: 0.2 }, 'Exterior na divisão'),
    nota('borda-revelada', 'revelada', { x: 0.5, y: 0.5 }, { x: 0.6, y: 0.2 }, 'Interior na divisão'),
  ],
});
const block = (id, d = data()) => ({ i: id, T: 'comparacao', d });
const records = [{ f: 'nuwell/deck/1', v: 3, t: 'Comparação — renderizador' }];
function slide(blocks, areas, linhas = [1], colunas = [1]) {
  records.push(
    {
      i: `s${String(records.filter((x) => x.T === 'slide').length + 1).padStart(7, '0')}`,
      T: 'slide',
      d: { categoria: 'Comparação', rodape: 'Rodapé secundário' },
      g: { base: 'coluna', areas, linhas, colunas },
    },
    ...blocks,
  );
}
slide([block('c')], [['c']]);
slide(
  [block('faixa'), block('estreito'), block('grande')],
  [
    ['faixa', 'estreito'],
    ['grande', 'estreito'],
  ],
  [1, 4],
  [4, 1],
);
const horizontal = data();
horizontal.revelacao.direcao = 'horizontal';
horizontal.anotacoes = [
  nota('topo', 'inicial', { x: 0.3, y: 0.25 }, { x: 0.2, y: 0.15 }, 'Exterior'),
  nota('baixo', 'revelada', { x: 0.7, y: 0.75 }, { x: 0.8, y: 0.85 }, 'Interior'),
];
slide([block('horizontal', horizontal)], [['horizontal']]);
const empty = criarDadosComparacao(),
  missing = data(),
  broken = data();
missing.revelada.imagem = '';
broken.inicial.imagem = 'imagens/inexistente.png';
slide(
  [block('vazio', empty), block('ausente', missing), block('erro', broken)],
  [['vazio', 'ausente', 'erro']],
  [1],
  [1, 1, 1],
);
const text = records.map((x) => JSON.stringify(x)).join('\n') + '\n';
// Espera de propósito: prova que o modo automático ainda NÃO anima nesta fase.
const PAUSA_PROVA_SEM_ANIMACAO_AUTOMATICA_MS = 1100;

test(
  'comparação: renderiza enquadramento, rótulos e estados no slide, miniatura e prévia externa',
  { timeout: 120000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-comparacao-render-'));
    const previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    const photos = process.env.COMPARACAO_FOTOS;
    const before = Boolean(process.env.COMPARACAO_ANTES);
    let server, browser;
    try {
      await mkdir(join(root, 'projetos', 'demo', 'imagens'), { recursive: true });
      await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), text);
      server = await createServer({
        logLevel: 'error',
        cacheDir: 'node_modules/.vite-testes-plugins',
        plugins: [
          {
            name: 'comparacao-render-fixtures',
            enforce: 'pre',
            transform(code, id) {
              if (before && id.endsWith('/DeckSlide.svelte'))
                return code.replace(
                  /\s*\{:else if block\.type === 'comparacao'\}[\s\S]*?(?=\s*\{:else if block\.type === 'figura'\})/,
                  '',
                );
            },
            resolveId(id) {
              if (id === 'virtual:comparacao-workspace') return '\0virtual:comparacao-workspace';
            },
            load(id) {
              if (id === '\0virtual:comparacao-workspace')
                return `import {mount} from 'svelte';import WorkspacePreview from '/src/lib/components/WorkspacePreview.svelte';const p=new URLSearchParams(location.search).get('projeto')||'';const result=await fetch('/api/projetos/'+p).then(r=>r.json());mount(WorkspacePreview,{target:document.body,props:{texto:result.texto,projeto:p}});`;
            },
            configureServer(vite) {
              vite.middlewares.use('/__comparacao_prepare__', (_req, res) => {
                res.setHeader('content-type', 'text/html');
                res.end('<!doctype html><html lang="pt-BR"><title>Preparação temporária</title><body></body></html>');
              });
              vite.middlewares.use('/__comparacao_workspace__', async (req, res, next) => {
                try {
                  res.setHeader('content-type', 'text/html');
                  res.end(
                    await vite.transformIndexHtml(
                      req.url || '/',
                      `<!doctype html><html lang="pt-BR"><head><title>Prévia externa temporária</title><link rel="stylesheet" href="/src/styles/base.css"><link rel="stylesheet" href="/src/styles/composition.css"><style>:root{--panel:#fff;--deck-ink:#233;--deck-muted:#455;--font-ui:Arial}body{margin:20px}</style></head><body><script type="module" src="/@id/__x00__virtual:comparacao-workspace"></script></body></html>`,
                    ),
                  );
                } catch (e) {
                  next(e);
                }
              });
            },
          },
        ],
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      const base = `http://127.0.0.1:${server.httpServer.address().port}`;
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      const errors = [];
      // `ResizeObserver loop ...` é um aviso benigno do Chrome (não uma exceção) quando o teste muda o `zoom` à força.
      page.on('pageerror', (e) => {
        if (!/ResizeObserver loop/.test(e.message)) errors.push(e.message);
      });
      await page.addInitScript(() => {
        window.__renderErrors = [];
        window.addEventListener('error', (e) => {
          if (e.message) window.__renderErrors.push(e.message);
        });
      });
      await page.goto(`${base}/__comparacao_prepare__?projeto=demo`);
      await page.evaluate(async () => {
        const image = new Image();
        image.src = '/examples/tour-nuwell/imagens/jupiter.jpg';
        await image.decode();
        for (const [index, lado] of ['inicial', 'revelada'].entries()) {
          const canvas = document.createElement('canvas');
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight / 2;
          canvas
            .getContext('2d')
            .drawImage(image, 0, index * canvas.height, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
          const response = await fetch(`/api/projetos/demo/imagens/${lado}.png`, {
            method: 'PUT',
            headers: { 'content-type': 'image/png' },
            body: blob,
          });
          if (!response.ok) throw Error('Falha fixture imagem');
        }
      });
      await mkdir(join(root, 'projetos', 'outro'), { recursive: true });
      await cp(join(root, 'projetos', 'demo', 'imagens'), join(root, 'projetos', 'outro', 'imagens'), {
        recursive: true,
      });
      await writeFile(join(root, 'projetos', 'outro', 'deck.ndjson'), text);
      await page.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
      const mesa = page.locator('.mesa-title');
      if ((await mesa.getAttribute('aria-expanded')) !== 'true') await mesa.click();
      await page.locator('#filmstrip-items').waitFor({ state: 'visible' });
      await page.locator('.mesa-thumb-button').nth(3).waitFor({ state: 'attached' });
      await page.addStyleTag({ content: '.estrutura-flutuante{display:none!important}' });
      const current = page.locator('.main-preview .deck-slide').first();
      if (photos) await mkdir(photos, { recursive: true });
      if (before) {
        await current.screenshot({ path: join(photos || '/tmp', 'antes.png') });
        return;
      }
      await current.locator('.comparacao-camada[data-estado=pronta]').nth(1).waitFor();
      await aguardarAssentar(page, { alvo: '.main-preview' });
      if (photos) await current.screenshot({ path: join(photos, 'depois-inteiro.png') });
      const names = () =>
        current.locator('[data-anotacao]').evaluateAll((nodes) => nodes.map((n) => n.dataset.anotacao).sort());
      assert.deepEqual(await names(), ['borda-revelada', 'branquias', 'escamas']);
      const metrics = async () =>
        current
          .locator('.comparacao')
          .first()
          .evaluate((root) => {
            const imgs = [...root.querySelectorAll('img')].map((img) => ({
              left: parseFloat(img.style.left),
              top: parseFloat(img.style.top),
              width: parseFloat(img.style.width),
              height: parseFloat(img.style.height),
              naturalRatio: img.naturalWidth / img.naturalHeight,
            }));
            const notes = [...root.querySelectorAll('[data-anotacao]')].map((n) => ({
              id: n.dataset.anotacao,
              x: n.offsetLeft,
              y: n.offsetTop,
              w: n.offsetWidth,
              h: n.offsetHeight,
              font: parseFloat(getComputedStyle(n).fontSize),
            }));
            const dot = root.querySelector('circle');
            return {
              raio: dot ? parseFloat(getComputedStyle(dot).r) : null,
              traco: parseFloat(getComputedStyle(root.querySelector('svg')).strokeWidth),
              w: root.clientWidth,
              h: root.clientHeight,
              imgs,
              notes,
              clip: root.querySelector('[data-camada=inicial]').style.clipPath,
              font: parseFloat(getComputedStyle(root).fontSize),
            };
          });
      const initial = await metrics();
      assert.deepEqual(initial.imgs[0], initial.imgs[1]);
      assert.ok(Math.abs(initial.imgs[0].width / initial.imgs[0].height - initial.imgs[0].naturalRatio) < 0.001);
      const patch = async (patch) =>
        page.evaluate(async (patch) => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          const block = editor.slide.blocks.find((b) => b.type === 'comparacao');
          const data = JSON.parse(JSON.stringify(block.data));
          Object.assign(data, patch);
          const result = editor.updateBlockContent(editor.slide.id, block.id, data);
          if (!result.ok) throw Error(result.erro);
        }, patch);
      for (const value of [0, 100, 50]) {
        await patch({ revelacao: { direcao: 'vertical', posicaoInicial: value, modo: 'automatico', duracao: 1 } });
        await aguardarCondicao(
          page,
          (posicao) =>
            Number(document.querySelector('.main-preview .comparacao')?.dataset.comparacaoPosicao) === posicao,
          value,
          { mensagem: `a revelação não chegou à posição ${value}` },
        );
        for (const img of (await metrics()).imgs)
          assert.deepEqual(img, initial.imgs[0], 'mover divisão não redimensiona imagens');
        if (value === 0) assert.deepEqual(await names(), ['borda-revelada', 'branquias']);
        if (value === 100) assert.deepEqual(await names(), ['borda-inicial', 'escamas']);
        if (photos) await current.screenshot({ path: join(photos, `vertical-${value}.png`) });
      }
      const snapshot = await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return JSON.stringify(editor.slide.blocks[0].data);
      });
      await page.waitForTimeout(PAUSA_PROVA_SEM_ANIMACAO_AUTOMATICA_MS);
      assert.equal(
        await current.locator('.comparacao').getAttribute('data-comparacao-posicao'),
        '50',
        'modo automático ainda não executa animação na fase03',
      );
      await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
        contentScale.set(1.4);
        editor.slides[0].contentScale = 1.3;
      });
      await aguardarAssentar(page, { alvo: '.main-preview' });
      const scaled = await metrics();
      assert.deepEqual(scaled.imgs, initial.imgs);
      assert.ok(Math.abs(scaled.font / initial.font - 1.82) < 0.03);
      assert.ok(Math.abs(scaled.raio / initial.raio - 1.82) < 0.03);
      assert.ok(Math.abs(scaled.traco / initial.traco - 1.82) < 0.03);
      assert.ok(
        scaled.notes.every((n) => Math.abs(n.font - scaled.font) < 0.1),
        'anotações mantêm a escala secundária do comparador',
      );
      assert.equal(
        await page.evaluate(async () => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return JSON.stringify(editor.slide.blocks[0].data);
        }),
        snapshot,
        'encaixe visual não altera dados persistentes',
      );
      await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
        contentScale.reset();
        editor.slides[0].contentScale = 1;
      });
      const patched = data().inicial;
      patched.transformacao = { encaixe: 'cobrir', ampliacao: 1.2, deslocamento: { x: 0.1, y: 0 } };
      await patch({ inicial: patched });
      await aguardarAssentar(page, { alvo: '.main-preview' });
      const transformed = await current.locator('.comparacao').evaluate((root) => {
        const img = root.querySelector('[data-camada=inicial] img').getBoundingClientRect();
        const point = root.querySelector('[data-ponto-anotacao=escamas]').getBoundingClientRect();
        return {
          dx: Math.abs(point.x + point.width / 2 - (img.x + img.width * 0.2)),
          dy: Math.abs(point.y + point.height / 2 - (img.y + img.height * 0.5)),
          background: getComputedStyle(root.querySelector('.comparacao-camada[data-camada=inicial]')).backgroundColor,
        };
      });
      assert.ok(transformed.dx < 1.5 && transformed.dy < 1.5);
      assert.notEqual(transformed.background, 'rgba(0, 0, 0, 0)');
      await patch({ inicial: data().inicial });
      await page.evaluate(async () => {
        const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
        contentScale.alturaAcompanha = true;
      });
      await current.locator('[data-comparison-grow]').waitFor();
      await page.waitForFunction(() => (document.querySelector('.main-preview .comparacao')?.clientHeight ?? 0) > 0);
      assert.ok((await metrics()).h > 0);
      await page.evaluate(async () => {
        const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
        contentScale.alturaAcompanha = false;
      });
      await page.waitForFunction(() => !document.querySelector('.main-preview .deck-slide [data-comparison-grow]'));
      await current.locator('[data-block=c]').evaluate((el) => (el.style.display = 'none'));
      await page.waitForFunction(() =>
        [...document.querySelectorAll('.main-preview .comparacao img')].every(
          (img) => getComputedStyle(img).visibility === 'hidden',
        ),
      );
      assert.equal(
        await current
          .locator('.comparacao img')
          .evaluateAll((imgs) => imgs.every((img) => getComputedStyle(img).visibility === 'hidden')),
        true,
      );
      await current.locator('[data-block=c]').evaluate((el) => el.style.removeProperty('display'));
      await page.waitForFunction(() =>
        [...document.querySelectorAll('.main-preview .comparacao img')].every(
          (img) => getComputedStyle(img).visibility !== 'hidden',
        ),
      );
      // Zoom de CSS: o que importa é o resultado visual. A imagem mantém a mesma proporção e posição
      // relativas ao bloco (os valores internos de `style` dependem de como o Chrome aplica `zoom`).
      const razao = () =>
        current.locator('.comparacao').evaluate((root) => {
          const caixa = root.getBoundingClientRect();
          const imagem = root.querySelector('img').getBoundingClientRect();
          return {
            largura: imagem.width / caixa.width,
            altura: imagem.height / caixa.height,
            esquerda: (imagem.left - caixa.left) / caixa.width,
            topo: (imagem.top - caixa.top) / caixa.height,
          };
        });
      const razaoInicial = await razao();
      await current.evaluate((el) => (el.style.zoom = '0.75'));
      await aguardarAssentar(page, { alvo: '.main-preview .deck-slide' });
      const razaoComZoom = await razao();
      for (const chave of Object.keys(razaoInicial))
        assert.ok(
          Math.abs(razaoComZoom[chave] - razaoInicial[chave]) < 0.01,
          `${chave}: ${razaoComZoom[chave].toFixed(3)} deveria continuar ${razaoInicial[chave].toFixed(3)} com zoom 0.75`,
        );
      const aligned = await current.locator('.comparacao').evaluate((root) => {
        const img = root.querySelector('[data-camada=inicial] img').getBoundingClientRect();
        const point = root.querySelector('[data-ponto-anotacao=escamas]').getBoundingClientRect();
        return (
          Math.abs(point.x + point.width / 2 - (img.x + img.width * 0.2)) < 1.5 &&
          Math.abs(point.y + point.height / 2 - (img.y + img.height * 0.5)) < 1.5
        );
      });
      assert.equal(aligned, true);
      await current.evaluate((el) => el.style.removeProperty('zoom'));
      await page.locator('.mesa-thumb-button').nth(1).dispatchEvent('click');
      await current.locator('.comparacao-camada[data-estado=pronta]').nth(5).waitFor();
      await aguardarAssentar(page, { alvo: '.main-preview' });
      const cells = await current.locator('.comparacao').evaluateAll((nodes) =>
        nodes.map((n) => ({
          w: n.clientWidth,
          h: n.clientHeight,
          font: parseFloat(getComputedStyle(n).fontSize),
          overflow: n.scrollWidth > n.clientWidth || n.scrollHeight > n.clientHeight,
          notes: [...n.querySelectorAll('[data-anotacao]')].map((x) => ({
            x: x.offsetLeft,
            y: x.offsetTop,
            w: x.offsetWidth,
            h: x.offsetHeight,
          })),
        })),
      );
      for (const c of cells) {
        assert.ok(c.w > 0 && c.h > 0);
        assert.equal(c.overflow, false);
        for (const n of c.notes) {
          assert.ok(n.x >= 0 && n.y >= 0);
          assert.ok(n.x + n.w <= c.w + 1 && n.y + n.h <= c.h + 1);
        }
      }
      for (const cell of cells)
        for (let i = 0; i < cell.notes.length; i++)
          for (let j = i + 1; j < cell.notes.length; j++) {
            const a = cell.notes[i],
              b = cell.notes[j];
            assert.ok(
              a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y,
              'rótulos não se cobrem nas composições de teste',
            );
          }
      assert.ok(cells.every((c) => Math.abs(c.font - cells[0].font) < 0.1));
      if (photos) await current.screenshot({ path: join(photos, 'depois-celulas.png') });
      await page.locator('.mesa-thumb-button').nth(2).dispatchEvent('click');
      await current.locator('.comparacao-camada[data-estado=pronta]').nth(1).waitFor();
      assert.deepEqual(await names(), ['baixo', 'topo']);
      if (photos) await current.screenshot({ path: join(photos, 'depois-horizontal.png') });
      if (photos) {
        for (const value of [100, 50, 0]) {
          await patch({ revelacao: { direcao: 'horizontal', posicaoInicial: value, modo: 'manual', duracao: 5 } });
          await aguardarAssentar(page, { alvo: '.main-preview' });
          await current.screenshot({ path: join(photos, `horizontal-${value}.png`) });
        }
      }
      await page.locator('.mesa-thumb-button').nth(3).dispatchEvent('click');
      await current
        .locator('[data-block=erro] .comparacao-camada[data-camada=inicial][data-estado=indisponivel]')
        .waitFor();
      assert.equal(
        await current.locator('[data-block=erro] .comparacao-camada[data-camada=revelada]').getAttribute('data-estado'),
        'pronta',
      );
      await current.getByText('Comparação sem imagens.').waitFor();
      assert.equal(
        await current
          .locator('[data-block=ausente] [data-camada=revelada].comparacao-camada')
          .getAttribute('data-estado'),
        'ausente',
      );
      if (photos) await current.screenshot({ path: join(photos, 'depois-estados.png') });
      await page.locator('.mesa-thumb-button').nth(0).dispatchEvent('click');
      const thumb = page.locator('.filmstrip .comparacao').first();
      await thumb.waitFor({ state: 'attached' });
      assert.equal(await thumb.locator('input,button,[role=slider]').count(), 0);
      assert.equal(await thumb.getAttribute('data-comparacao-posicao'), '50');
      await thumb.locator('circle').first().waitFor({ state: 'attached' });
      const markerScale = await thumb.evaluate(
        (el) => parseFloat(getComputedStyle(el.querySelector('circle')).r) / parseFloat(getComputedStyle(el).fontSize),
      );
      assert.ok(Math.abs(markerScale - 0.13) < 0.01);
      await page.setViewportSize({ width: 390, height: 844 });
      await aguardarAssentar(page, { alvo: '.main-preview' });
      assert.ok((await metrics()).w > 0);
      await page.mouse.move(0, 0);
      await aguardarAssentar(page, { alvo: '.main-preview' });
      if (photos) await current.screenshot({ path: join(photos, 'depois-mobile.png') });
      // Workspace não usa o nome do projeto ativo para resolver as referências relativas.
      const workspace = await browser.newPage({ viewport: { width: 1000, height: 900 } });
      workspace.on('pageerror', (e) => {
        if (!/ResizeObserver loop/.test(e.message)) errors.push(e.message);
      });
      await workspace.goto(`${base}/__comparacao_workspace__?projeto=outro`, { waitUntil: 'networkidle' });
      await workspace.locator('.stage-slide .comparacao-camada[data-estado=pronta]').nth(1).waitFor();
      for (const src of await workspace
        .locator('.stage-slide .comparacao img')
        .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('src'))))
        assert.match(src, /\/api\/projetos\/outro\/imagens\//);
      await workspace.close();
      assert.deepEqual(
        (await page.evaluate(() => window.__renderErrors)).filter(
          (mensagem) => !/ResizeObserver loop/.test(String(mensagem)),
        ),
        [],
      );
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
