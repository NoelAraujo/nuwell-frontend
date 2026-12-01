// MEMÓRIA: não remover este import. Use npm test -- scripts/equacao-area-comportamento-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao, aguardarFontes } from './aguardar.mjs';

const LONG = String.raw`\sum_{k=1}^{n}\frac{\sqrt{a_k^2+b_k^2}}{1+\left|\frac{x_k-y_k}{x_k+y_k}\right|} = \prod_{j=1}^{m}\left(1+\frac{1}{j^2}\right)`;

async function abrirProjeto(records, navegar = true) {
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
    const erros = [];
    page.on('pageerror', (erro) => erros.push(erro.message));
    if (navegar)
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
    return {
      root,
      page,
      erros,
      browser,
      server,
      url: `http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`,
    };
  } catch (erro) {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
    throw erro;
  }
}

async function fecharProjeto(ctx, anterior) {
  await ctx?.browser?.close();
  await ctx?.server?.close();
  if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
  else process.env.NUWELL_PROJECT_ROOT = anterior;
  await rm(ctx.root, { recursive: true, force: true });
}

/** Espera a caixa de um seletor ficar estável por alguns quadros. */
async function assentar(page, seletor, timeout = 8000) {
  await aguardarCondicao(
    page,
    (sel) =>
      new Promise((resolve) => {
        const el = document.querySelector(sel);
        if (!el) return resolve(false);
        const medir = () => {
          const r = el.getBoundingClientRect();
          return `${r.x}|${r.y}|${r.width}|${r.height}|${el.scrollWidth}|${el.scrollHeight}`;
        };
        let anterior = medir();
        let estaveis = 0;
        const inicio = performance.now();
        const quadro = () => {
          const atual = medir();
          estaveis = atual === anterior ? estaveis + 1 : 0;
          anterior = atual;
          if (estaveis >= 3) return resolve(true);
          if (performance.now() - inicio > 5000) return resolve(false);
          requestAnimationFrame(quadro);
        };
        requestAnimationFrame(quadro);
      }),
    seletor,
    { timeout, mensagem: `a caixa de "${seletor}" não assentou` },
  );
}

async function definirEscala(page, escala) {
  await page.evaluate(async (valor) => {
    const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
    contentScale.set(valor);
  }, escala);
}

function medirBloco(page, id) {
  return page
    .locator('.main-preview .deck-slide')
    .first()
    .evaluate((slide, alvo) => {
      const bloco = slide.querySelector(`[data-block="${alvo}"]`);
      const campo = bloco?.querySelector('math-field');
      const latex = bloco?.querySelector('.latex-math');
      let zoom = 1;
      for (let n = latex ?? campo; n && n !== slide; n = n.parentElement) zoom *= Number(getComputedStyle(n).zoom) || 1;
      return {
        scrollW: bloco?.scrollWidth ?? 0,
        clientW: bloco?.clientWidth ?? 0,
        scrollH: bloco?.scrollHeight ?? 0,
        clientH: bloco?.clientHeight ?? 0,
        zoom,
        fonte: latex ? parseFloat(getComputedStyle(latex).fontSize) * zoom : 0,
        slideW: slide.getBoundingClientRect().width,
        existe: Boolean(bloco),
      };
    }, id);
}

const base = (blocks, areas, linhas = [1], colunas = [1]) => [
  { f: 'nuwell/deck/1', v: 3, t: 'Área de equações' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'EQUAÇÕES', rodape: '' },
    g: { base: 'coluna', areas, linhas, colunas },
  },
  ...blocks,
];

test(
  'inserir equação, editar LaTeX inválido sem quebrar, desfazer/refazer e persistir',
  { timeout: 180000 },
  async () => {
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    let ctx;
    try {
      ctx = await abrirProjeto(base([{ i: 't', T: 'texto', d: { titulo: '', texto: 'Slide de trabalho' } }], [['t']]));
      const { page, erros } = ctx;
      await page.locator('.filmstrip .deck-slide').first().waitFor();
      await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });

      // Inserção pelo card "Inserir" do palco.
      await page.locator('#slide-inserir-trigger').click();
      const paleta = page.locator('.estrutura-paleta');
      await paleta.waitFor({ state: 'visible' });
      await paleta.getByRole('menuitem', { name: /Dados e matemática/ }).click();
      await paleta.getByRole('menuitem', { name: /^Equação/ }).click();
      await aguardarCondicao(
        page,
        async () => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return editor.slide.blocks.some((bloco) => bloco.type === 'equacao');
        },
        undefined,
        { mensagem: 'a equação não foi inserida pelo card do palco' },
      );
      const id = await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slide.blocks.find((bloco) => bloco.type === 'equacao').id;
      });
      await page.locator(`#main-preview [data-block="${id}"]`).waitFor();
      await page.locator(`#main-preview [data-block="${id}"]`).click({ position: { x: 30, y: 20 } });
      await page.getByRole('button', { name: 'Configurar bloco', exact: true }).click();
      const dialogo = page.locator('dialog.block-studio-reference[open]');
      await dialogo.waitFor({ state: 'visible' });
      // O estúdio abre em "Ferramentas rápidas"; sem pinos, é preciso mostrar todas.
      if (await dialogo.locator('[data-host-mode="all"]').count())
        await dialogo.locator('[data-host-mode="all"]').click();
      await dialogo.locator('[data-options-open="latex"]').click();
      const fonte = page.locator('#eq-latex-source');
      await fonte.waitFor({ state: 'visible' });

      // LaTeX inválido não pode quebrar o estúdio: o campo continua editável, sem erro de página.
      await fonte.fill(String.raw`\frac{1}{`);
      await aguardarCondicao(page, () => Boolean(document.querySelector('#eq-latex-source')), undefined, {
        mensagem: 'o campo de LaTeX sumiu com a expressão inválida',
      });
      assert.deepEqual(erros, [], 'LaTeX inválido não pode gerar erro de página');
      await fonte.fill(String.raw`x^2+y^2=1`);
      await dialogo.getByRole('button', { name: 'Aplicar', exact: true }).click();
      await dialogo.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await dialogo.waitFor({ state: 'detached' });
      const salvo = await page.evaluate(async (idBloco) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slide.blocks.find((bloco) => bloco.id === idBloco)?.data;
      }, id);
      assert.equal(salvo.latex, 'x^2+y^2=1');

      // Desfazer/refazer depois de sair do campo (o atalho global do editor).
      await page.locator('.main-preview').click({ position: { x: 5, y: 5 } });
      await page.keyboard.press('Control+z');
      await aguardarCondicao(
        page,
        async (idBloco) => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return editor.slide.blocks.find((bloco) => bloco.id === idBloco)?.data.latex !== 'x^2+y^2=1';
        },
        id,
        { mensagem: 'Ctrl+Z não desfez a edição da equação' },
      );
      await page.keyboard.press('Control+y');
      await aguardarCondicao(
        page,
        async (idBloco) => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return editor.slide.blocks.find((bloco) => bloco.id === idBloco)?.data.latex === 'x^2+y^2=1';
        },
        id,
        { mensagem: 'Ctrl+Y não refez a edição da equação' },
      );

      // Persistência depois de recarregar: espera o autosave gravar o deck em disco.
      const caminhoDeck = join(ctx.root, 'projetos', 'demo', 'deck.ndjson');
      const limite = Date.now() + 10000;
      let gravado = '';
      while (Date.now() < limite) {
        gravado = await readFile(caminhoDeck, 'utf8');
        if (gravado.includes('x^2+y^2=1')) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      assert.ok(gravado.includes('x^2+y^2=1'), 'o autosave não gravou a equação editada no deck');
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('.filmstrip .deck-slide').first().waitFor();
      const latex = await page.evaluate(async (idBloco) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slides.flatMap((slide) => slide.blocks).find((bloco) => bloco.id === idBloco)?.data.latex;
      }, id);
      assert.equal(latex, 'x^2+y^2=1', 'a equação editada deve sobreviver ao recarregamento');
      assert.deepEqual(erros, []);
    } finally {
      await fecharProjeto(ctx, anterior);
    }
  },
);

test(
  'equação longa encaixa de 100% a 350% e tem o mesmo tamanho no palco e na apresentação',
  { timeout: 180000 },
  async () => {
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    let ctx;
    try {
      ctx = await abrirProjeto(base([{ i: 'e', T: 'equacao', d: { latex: LONG, legenda: '' } }], [['e']]));
      const { page, erros } = ctx;
      await page.locator('.filmstrip .deck-slide').first().waitFor();
      await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
      await aguardarFontes(page);

      for (const escala of [1, 2, 3.5]) {
        await definirEscala(page, escala);
        await assentar(page, '#main-preview [data-block="e"]');
        const r = await medirBloco(page, 'e');
        assert.ok(r.existe, `escala ${escala}: a equação precisa estar no palco`);
        assert.ok(
          r.scrollW <= r.clientW + 1,
          `escala ${escala}: a equação longa transborda o bloco (${r.scrollW} > ${r.clientW})`,
        );
        assert.ok(r.zoom >= 0.35, `escala ${escala}: a equação longa foi reduzida a ${(r.zoom * 100).toFixed(0)}%`);
      }

      // Abre a apresentação no mesmo slide e mesma escala e compara o tamanho normalizado pela largura do slide.
      await definirEscala(page, 3.5);
      await page.locator('#present-trigger').click();
      await page.locator('#presentation-dialog[open]').waitFor({ state: 'visible' });
      const apres = page.locator('#presentation-dialog');
      await apres.locator('.latex-math').first().waitFor({ state: 'visible' });
      await aguardarFontes(page);
      await assentar(page, '#presentation-dialog .present-rendered-slide');
      const a = await apres.locator('.present-rendered-slide').evaluate((slide) => {
        const bloco = slide.querySelector('[data-block="e"]');
        const latex = bloco?.querySelector('.latex-math');
        let zoom = 1;
        for (let n = latex; n && n !== slide; n = n.parentElement) zoom *= Number(getComputedStyle(n).zoom) || 1;
        return {
          fonte: latex ? parseFloat(getComputedStyle(latex).fontSize) * zoom : 0,
          zoom,
          slideW: slide.getBoundingClientRect().width,
          scrollW: bloco?.scrollWidth ?? 0,
          clientW: bloco?.clientWidth ?? 0,
        };
      });
      const palco = await medirBloco(page, 'e');
      assert.ok(a.fonte > 0, 'a equação aparece na apresentação');
      assert.ok(a.scrollW <= a.clientW + 1, `a equação transborda na apresentação (${a.scrollW} > ${a.clientW})`);
      const normalizadoPalco = palco.fonte / palco.slideW;
      const normalizadoApres = a.fonte / a.slideW;
      assert.ok(
        Math.abs(normalizadoPalco - normalizadoApres) / normalizadoPalco < 0.08,
        `tamanho relativo diferente: palco ${(normalizadoPalco * 100).toFixed(2)}% do slide (${palco.fonte.toFixed(1)}px em ${palco.slideW.toFixed(0)}px), apresentação ${(normalizadoApres * 100).toFixed(2)}% (${a.fonte.toFixed(1)}px em ${a.slideW.toFixed(0)}px)`,
      );
      assert.deepEqual(erros, []);
    } finally {
      await fecharProjeto(ctx, anterior);
    }
  },
);

test('equação dentro de coluna e de célula de tabela não transborda', { timeout: 180000 }, async () => {
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  let ctx;
  try {
    const registros = [
      { f: 'nuwell/deck/1', v: 3, t: 'Equação em coluna e tabela' },
      {
        i: 's0000001',
        T: 'slide',
        d: { categoria: 'EQUAÇÕES', rodape: '' },
        g: { base: 'coluna', areas: [['e', 't']], linhas: [1], colunas: [1, 1] },
      },
      { i: 'e', T: 'equacao', d: { latex: LONG, legenda: '' } },
      {
        i: 't',
        T: 'tabela',
        d: {
          cabecalhos: ['Fórmula', 'Valor'],
          linhas: [
            [String.raw`$x^2+y^2=1$`, '1'],
            [String.raw`$\frac{a}{b}=c$`, '2'],
          ],
        },
      },
    ];
    ctx = await abrirProjeto(registros);
    const { page, erros } = ctx;
    await page.locator('.filmstrip .deck-slide').first().waitFor();
    await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
    await aguardarFontes(page);
    await assentar(page, '#main-preview [data-block="e"]');
    const r = await medirBloco(page, 'e');
    assert.ok(r.existe, 'a equação aparece na coluna');
    assert.ok(r.scrollW <= r.clientW + 1, `a equação transborda a coluna (${r.scrollW} > ${r.clientW})`);
    assert.ok(r.zoom >= 0.3, `a equação na coluna foi reduzida a ${(r.zoom * 100).toFixed(0)}%`);
    const tabela = await page.locator('#main-preview [data-block="t"]').evaluate((bloco) => ({
      math: bloco.querySelectorAll('.latex-math').length,
      scrollW: bloco.scrollWidth,
      clientW: bloco.clientWidth,
    }));
    assert.ok(tabela.math >= 2, `as fórmulas LaTeX das células devem ser desenhadas (achei ${tabela.math})`);
    assert.ok(tabela.scrollW <= tabela.clientW + 1, `a tabela transborda (${tabela.scrollW} > ${tabela.clientW})`);
    assert.deepEqual(erros, []);
  } finally {
    await fecharProjeto(ctx, anterior);
  }
});
