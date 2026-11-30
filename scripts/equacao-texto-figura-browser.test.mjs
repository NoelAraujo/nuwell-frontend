// MEMÓRIA: não remover este import. Execute via npm test -- scripts/equacao-texto-figura-browser.test.mjs;
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

// `aguardarAssentar` nunca veria zero animações no editor: a entrada da estrutura
// (`fill: both`) e os esqueletos das miniaturas ficam em document.getAnimations().
// Esperamos só a caixa do alvo ficar parada por alguns quadros.
async function aguardarLayout(page, seletor, timeout = 8000) {
  // Zera a medição anterior: chamadas seguidas com o mesmo seletor precisam
  // esperar quadros novos, não reaproveitar a estabilidade da chamada passada.
  await page.evaluate(() => {
    window.__assentarLayout = null;
  });
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const atual = `${r.x}|${r.y}|${r.width}|${r.height}|${el.scrollHeight}|${el.scrollWidth}|${el.scrollTop}`;
      const estado = (window.__assentarLayout ??= { sel, anterior: null, estaveis: 0 });
      if (estado.sel !== sel) Object.assign(estado, { sel, anterior: null, estaveis: 0 });
      estado.estaveis = atual === estado.anterior ? estado.estaveis + 1 : 0;
      estado.anterior = atual;
      return estado.estaveis >= 3;
    },
    seletor,
    { polling: 'raf', timeout },
  );
}

// Verificação de ausência: o clique direito não tem efeito, então a pausa é a janela
// em que um menu teria aparecido. Não há estado observável a esperar.
const ESPERA_SEM_MENU_MS = 800;

// Fórmula no meio de um texto: o clique ESQUERDO abre o menu e a figura vai para a janela redimensionável.
const records = [
  { f: 'nuwell/deck/1', v: 3, t: 'Figura da fórmula do texto' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Equação' },
    g: { base: 'coluna', areas: [['t']], linhas: [1], colunas: [1] },
  },
  { i: 't', T: 'titulo', d: { titulo: 'A parábola $y = x^2$ no plano', subtitulo: '' } },
];

test(
  'clique esquerdo numa fórmula do texto abre o menu e a figura numa janela redimensionável',
  { timeout: 150000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-equacao-texto-'));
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
      browser = await chromium.launch({
        channel: 'chrome',
        headless: true,
        args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
      });
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });
      const formula = page.locator('.main-preview [data-equacao-latex]').first();
      await formula.waitFor();

      // Botão direito não abre nada.
      await formula.click({ button: 'right' });
      await page.waitForTimeout(ESPERA_SEM_MENU_MS);
      assert.equal(await page.locator('.eq-menu-texto').count(), 0, 'o botão direito não deve abrir o menu');
      await page.keyboard.press('Escape');

      await formula.hover();
      await page.locator('.main-preview [data-equacao-latex][data-equacao-acao]').first().waitFor({ timeout: 60000 });
      const sublinhado = () =>
        page.evaluate(() => {
          const r = getComputedStyle(document.querySelector('[data-equacao-acao] > .latex-math'), '::after');
          return {
            esq: r.left,
            dir: r.right,
            w: parseFloat(getComputedStyle(document.querySelector('[data-equacao-acao] > .latex-math')).width),
          };
        });
      await aguardarCondicao(page, () => {
        const el = document.querySelector('[data-equacao-acao] > .latex-math');
        return Boolean(el) && parseFloat(getComputedStyle(el, '::after').left) === 0;
      });
      const aberto = await sublinhado();
      assert.equal(parseFloat(aberto.esq), 0, 'o sublinhado deveria abrir até a borda esquerda no hover');
      await page.mouse.move(5, 500);
      await aguardarCondicao(page, () => {
        const el = document.querySelector('[data-equacao-acao] > .latex-math');
        return Boolean(el) && parseFloat(getComputedStyle(el, '::after').left) > 1;
      });
      const fechado = await sublinhado();
      assert.ok(parseFloat(fechado.esq) > 1, 'o sublinhado deveria recolher sem o mouse');
      await formula.click();
      const item = page.locator('.eq-menu-texto button').first();
      await item.waitFor();
      assert.match(await item.innerText(), /Ver figura/);
      await item.click();

      const janela = page.locator('dialog.eq-figura-dialog[open]');
      await janela.waitFor();
      const canvas = janela.locator('.equation-visualization-canvas');
      await canvas.locator('svg, canvas, .js-plotly-plot').first().waitFor({ timeout: 60000 });
      const antes = await janela.boundingBox();
      const tela = await janela.locator('.eq-figura-tela').boundingBox();

      // Arrasta o canto inferior direito: a janela cresce e a figura acompanha.
      const canto = await janela.locator('.borda-se').boundingBox();
      await page.mouse.move(canto.x + canto.width / 2, canto.y + canto.height / 2);
      await page.mouse.down();
      await page.mouse.move(canto.x + 220, canto.y + 160, { steps: 6 });
      await page.mouse.up();
      await aguardarLayout(page, 'dialog.eq-figura-dialog[open] .main-svg');
      const depois = await janela.boundingBox();
      const telaDepois = await janela.locator('.eq-figura-tela').boundingBox();
      assert.ok(depois.width > antes.width + 100, `a janela deveria crescer (${antes.width} → ${depois.width})`);
      assert.ok(telaDepois.width > tela.width + 100, 'a área da figura deveria acompanhar a janela');
      const plot = await janela.locator('.main-svg').first().boundingBox();
      assert.ok(plot.width > 400, `o gráfico deveria ocupar a janela (largura ${plot.width})`);

      // Cabeçalho: engrenagem abre o painel de configurações; o zoom aumenta o texto da figura.
      assert.equal(await janela.locator('.eq-figura-painel').count(), 0, 'o painel começa fechado');
      await janela.getByRole('button', { name: 'Configurações da figura', exact: true }).first().click();
      const painel = janela.locator('.eq-figura-painel');
      await painel.waitFor();
      assert.ok(
        (await painel.locator('input, select, button[role=switch]').count()) > 2,
        'o painel deveria ter os campos do esquema',
      );
      const fonteAntes = await janela
        .locator('.main-svg .xtick text')
        .first()
        .evaluate((no) => parseFloat(getComputedStyle(no).fontSize));
      await janela.getByRole('button', { name: 'Aumentar texto' }).click();
      await janela.getByRole('button', { name: 'Aumentar texto' }).click();
      await page.waitForFunction(() => document.querySelector('.pm-zoom-valor')?.textContent.trim() === '120%');
      await page.waitForFunction((antes) => {
        const el = document.querySelector('dialog.eq-figura-dialog[open] .main-svg .xtick text');
        return Boolean(el) && parseFloat(getComputedStyle(el).fontSize) > antes;
      }, fonteAntes);
      assert.equal(await janela.locator('.pm-zoom-valor').innerText(), '120%');
      const fonteDepois = await janela
        .locator('.main-svg .xtick text')
        .first()
        .evaluate((no) => parseFloat(getComputedStyle(no).fontSize));
      assert.ok(fonteDepois > fonteAntes, `o zoom deveria aumentar o texto (${fonteAntes} → ${fonteDepois})`);
      const seletor = painel.locator('select.settings-choice').first();
      if (await seletor.count()) {
        const estilo = await seletor.evaluate((no) => {
          const c = getComputedStyle(no);
          return { aparencia: c.appearance, borda: c.borderTopWidth, alt: parseFloat(c.minHeight) };
        });
        assert.equal(estilo.aparencia, 'none', 'o dropdown deveria usar o estilo próprio, não o do navegador');
        assert.ok(estilo.alt >= 36, 'o dropdown deveria ter a altura do padrão dos controles');
      }
      // Rolagem do painel: mudar uma opção redesenha a figura, mas não leva a lista de volta ao topo.
      await painel.evaluate((no) => {
        no.scrollTop = no.scrollHeight;
      });
      const rolagemAntes = await painel.evaluate((no) => no.scrollTop);
      assert.ok(rolagemAntes > 100, 'o painel deveria ter rolado');
      const ultimoSeletor = painel.locator('select.settings-choice').last();
      await page.evaluate(() => {
        window.__svgAntesDaOpcao = document.querySelector('dialog.eq-figura-dialog[open] .main-svg');
      });
      await ultimoSeletor.selectOption({ index: 1 });
      // A opção recria a figura; só depois disso a rolagem do painel pode ser conferida.
      await page.waitForFunction(() => {
        const atual = document.querySelector('dialog.eq-figura-dialog[open] .main-svg');
        return Boolean(atual) && atual !== window.__svgAntesDaOpcao;
      });
      await aguardarLayout(page, 'dialog.eq-figura-dialog[open] .eq-figura-painel');
      const rolagemDepois = await painel.evaluate((no) => no.scrollTop);
      assert.ok(
        Math.abs(rolagemDepois - rolagemAntes) < 40,
        `a rolagem do painel deveria ficar (${rolagemAntes} → ${rolagemDepois})`,
      );
      await painel.evaluate((no) => {
        no.scrollTop = 0;
      });
      // Exportação: o PNG sai no tamanho da área da figura (não nos 640×400 da tela interna).
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        painel.getByRole('button', { name: 'Baixar PNG' }).click(),
      ]);
      const png = (await import('node:fs')).readFileSync(await download.path());
      const larguraPng = png.readUInt32BE(16),
        alturaPng = png.readUInt32BE(20);
      const areaFigura = await janela.locator('.eq-figura-tela').boundingBox();
      assert.ok(
        Math.abs(larguraPng - areaFigura.width) <= 2 && Math.abs(alturaPng - areaFigura.height) <= 2,
        `o PNG deveria ter o tamanho da área da figura (${areaFigura.width}x${areaFigura.height}), veio ${larguraPng}x${alturaPng}`,
      );
      const interruptor = painel.locator('button[role=switch]').first();
      const marcado = await interruptor.getAttribute('aria-checked');
      await interruptor.click();
      await aguardarCondicao(
        page,
        (valor) => {
          const el = document.querySelector('dialog.eq-figura-dialog[open] button[role=switch]');
          return Boolean(el) && el.getAttribute('aria-checked') !== valor;
        },
        marcado,
        { mensagem: 'a opção não mudou depois do clique' },
      );
      assert.notEqual(await interruptor.getAttribute('aria-checked'), marcado, 'a opção deveria mudar');
      await janela.locator('.main-svg').first().waitFor();

      await page.keyboard.press('Escape');
      await janela
        .waitFor({ state: 'detached', timeout: 5000 })
        .catch(async () => assert.equal(await page.locator('dialog.eq-figura-dialog[open]').count(), 0));
    } finally {
      await browser?.close();
      await server?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
      await rm(root, { recursive: true, force: true });
    }
  },
);

test('na apresentação em tela cheia o menu recebe cliques e a figura abre por cima', { timeout: 150000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-equacao-texto-'));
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
    browser = await chromium.launch({
      channel: 'chrome',
      headless: true,
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, { waitUntil: 'networkidle' });
    await page.locator('#present-trigger').click();
    const pres = page.locator('#presentation-dialog');
    await pres.waitFor({ state: 'visible' });
    const formula = pres.locator('[data-equacao-latex]').first();
    await formula.waitFor();
    await aguardarLayout(page, '#presentation-dialog .deck-slide');
    await formula.hover();
    await page
      .locator('#presentation-dialog [data-equacao-latex][data-equacao-acao]')
      .first()
      .waitFor({ timeout: 60000 });
    await formula.click();
    const menu = page.locator('.eq-menu-texto');
    await menu.waitFor();
    const item = menu.locator('button').first();
    // Com a apresentação (modal) aberta, o menu fora dela ficava inerte: o clique passava direto para o slide.
    const noTopo = await item.evaluate((botao) => {
      const r = botao.getBoundingClientRect();
      const alvo = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return botao === alvo || botao.contains(alvo);
    });
    assert.ok(noTopo, 'o item do menu deveria receber o clique na tela cheia');
    await item.click();
    const janela = page.locator('dialog.eq-figura-dialog[open]');
    await janela.waitFor();
    await janela.locator('.main-svg').first().waitFor({ timeout: 60000 });
    await janela
      .getByRole('button', { name: /fechar/i })
      .first()
      .click();
    await janela.waitFor({ state: 'hidden' });
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.slide.blocks = [
        {
          id: 't',
          type: 'equacao',
          data: {
            latex: String.raw`\begin{vmatrix}1&2\\3&4\end{vmatrix}`,
            legenda: '',
          },
        },
      ];
    });
    assert.equal(await pres.getByRole('button', { name: 'Resolver equação passo a passo (M)' }).count(), 0);
    await pres.locator('[data-block-type="equacao"] [data-equacao-latex]').click();
    await menu.getByRole('menuitem', { name: /resolver/i }).click();
    await page.locator('dialog.eq-math-dialog[open]').waitFor();
    assert.equal(await page.locator('dialog.eq-math-dialog[open]').count(), 1);
    assert.equal(await pres.isVisible(), true);
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
