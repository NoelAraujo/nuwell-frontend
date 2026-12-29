// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
/**
 * E2E da calculadora de sistemas lineares num Chrome de verdade: abre a ferramenta pelo estúdio da
 * equação e confere os três métodos (Gauss, Cramer e gráfico), o formato fração/decimal, os rótulos,
 * o zoom, o giro do gráfico 3D e a janela estreita.
 *
 *   node scripts/sistema-linear-browser.mjs            (SHOTS=/pasta salva capturas)
 */
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

// `aguardarAssentar` não vê zero animações nesta página: componentes montados pelo
// estúdio mantêm animações finalizadas na lista. Esperamos a caixa do alvo parar.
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

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.sistema-linear-${process.pid}`;
const shots = process.env.SHOTS;
let server;
let browser;

const sistema = (...eqs) => `\\begin{cases}${eqs.join('\\\\')}\\end{cases}`;
const TRES = sistema('2x+y-z=8', '-3x-y+2z=-11', '-2x+y+2z=-3'); // (2, 3, −1), com troca de linhas
const DUAS = sistema('x+y=3', 'x-y=1'); // (2, 1)
const FRAC = sistema('3x+2y=1', '2x+3y=1'); // (1/5, 1/5)
const SEM = sistema('x+y=2', '2x+2y=5'); // paralelas
const CONC = sistema('x+y=4', 'x-y=0', '2x+y=6'); // 3 retas no mesmo ponto (2, 2)

try {
  const links = (await readFile(`${root}index.html`, 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  await writeFile(
    `${root}${fixture}.svelte`,
    `<script lang="ts">
import BlockStudioDialog from '/src/lib/block-studio/BlockStudioDialog.svelte';
import ResolucaoHost from '/src/lib/block-studio/equacao/ResolucaoHost.svelte';
import { sessaoEstudio } from '/src/lib/block-studio/sessao.svelte';
import { estadoEstudio } from '/src/lib/state/editorStudio.svelte';
import { editor } from '/src/lib/state/editor.svelte';
const initial = { id: 'eq', type: 'equacao', data: { latex: 'y=x^2', legenda: '', grafico: { ativo: false } } };
const sourceSlide = editor.slides[0];
editor.slides = [{ ...sourceSlide, id: 1, blocks: [initial], grid: { colunas: [1], linhas: [1], areas: [['eq']] } }];
editor.active = 0;
editor.title = 'Teste sistema linear';
if (!estadoEstudio.abrir(1, 'eq')) throw new Error('Não foi possível abrir a sessão de fixture.');
estadoEstudio.ferramentaAtiva = 'latex';
window.eqSession = sessaoEstudio;
window.eqStudio = estadoEstudio;
</script>
<BlockStudioDialog />
<ResolucaoHost />`,
  );
  await writeFile(
    `${root}${fixture}.html`,
    `<!doctype html><html><head>${links}</head><body><script type="module">import {mount} from 'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.body});</script></body></html>`,
  );

  server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1240, height: 1000 } });
  page.setDefaultTimeout(30000);
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.route('**/api/projetos/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.locator('.block-studio-reference[open]').waitFor();

  const dlg = page.locator('.eq-math-dialog[open]');
  const sl = dlg.locator('[data-sistema-linear]');
  const foto = async (nome) => {
    if (shots) await dlg.screenshot({ path: `${shots}/${nome}.png` });
  };
  const abrir = async (latex) => {
    await page.evaluate((l) => {
      window.eqSession.atualizarDados({ latex: l, grafico: { ativo: false } });
      window.eqStudio.ferramentaAtiva = 'latex';
    }, latex);
    await page.locator('[data-math-tool="gaussian"]').click();
    await sl.locator('.sl-metodos').waitFor();
  };
  const fechar = async () => {
    await dlg.getByRole('button', { name: 'Fechar ferramenta matemática', exact: true }).click();
    await dlg.waitFor({ state: 'detached' });
  };
  const aba = (id) => sl.locator(`[data-metodo="${id}"]`);
  const total = async () => (await sl.locator('.sl-total').innerText()).replace('/', '').trim();
  const ir = async (n) => {
    await sl.locator('.sl-passos input').fill(String(n));
    await sl.locator('.sl-passos input').press('Enter');
  };
  const selo = async () => (await sl.locator('.sl-selo').first().innerText()).trim();
  const tex = () => sl.locator('.sl-formula .latex-math').first().getAttribute('data-latex'); // o LaTeX que o MathLive recebeu
  const mathLive = () => sl.locator('.sl-formula [class*="ML__"]').first().waitFor({ timeout: 60000 });

  // ── abre pelo estúdio: o nome é "Sistema linear", com três abas ──
  await page.evaluate((l) => {
    window.eqSession.atualizarDados({ latex: l, grafico: { ativo: false } });
    window.eqStudio.ferramentaAtiva = 'latex';
  }, TRES);
  assert.equal((await page.locator('[data-math-tool="gaussian"]').innerText()).trim(), 'Sistema linear');
  await page.locator('[data-math-tool="gaussian"]').click();
  await sl.locator('.sl-metodos').waitFor();
  assert.equal((await dlg.locator('.janela-titulo').innerText()).trim(), 'Sistema linear');
  assert.equal(await sl.locator('[role=tab]').count(), 3);
  assert.deepEqual(await sl.locator('.sl-metodo-longo').allInnerTexts(), [
    'Eliminação gaussiana',
    'Regra de Cramer',
    'Método gráfico',
  ]);
  assert.equal(
    await dlg.locator('.eq-math-body > .latex-math').count(),
    0,
    'sem o LaTeX do sistema repetido como título',
  );

  // ═══ Gauss ═══
  assert.equal(await aba('gauss').getAttribute('aria-selected'), 'true');
  assert.equal(await total(), '10');
  assert.equal(await sl.locator('.sl-tab td').count(), 12, '3 linhas × 4 colunas');
  await ir(2);
  assert.equal(await sl.locator('tr.sl-mover').count(), 2, 'troca: as duas linhas deslizam');
  assert.match(await selo(), /Troca de linhas — L1 ↔ L2/);
  await ir(3);
  assert.equal(await sl.locator('.sl-c-pivo').count(), 1);
  assert.equal(await sl.locator('.sl-c-alvo').count(), 4);
  assert.equal(await sl.locator('.sl-c-linha-pivo').count(), 3);
  assert.match(await selo(), /Eliminação — Pivô 1\/3 · L2\/3/);
  assert.match(await sl.locator('.sl-fator').innerText(), /m2,1\s*=\s*a2,1 = 2\s*\/\s*a1,1 = -3\s*=\s*-2\/3/s);
  await mathLive();
  assert.match(await tex(), /L_\{2\}/);
  await foto('s1-gauss-elimina');
  await ir(4);
  assert.equal(await sl.locator('.sl-c-zerada').count(), 1, 'a célula zerada no passo anterior fica esmaecida');
  await ir(8);
  assert.match(await selo(), /Substituição regressiva — Variável 1\/3/, 'o selo conta a variável do próprio passo');
  await ir(10);
  assert.match(await sl.locator('.sl-resultado').innerText(), /Sistema resolvido: x1 = 2 \| x2 = 3 \| x3 = -1/);
  assert.equal(await sl.locator('.sl-chip--ok').count(), 3);
  assert.equal((await sl.locator('.sl-c-resolvida').count()) > 0, true);
  await foto('s2-gauss-final');

  // fração ↔ decimal, rótulos
  await page.evaluate(() => 0);
  await sl.getByRole('button', { name: /0\.5 Decimal/ }).click();
  await ir(3);
  assert.match(await sl.locator('.sl-fator').innerText(), /-0\.667/);
  await sl.getByRole('button', { name: /½ Fração/ }).click();
  const thVisiveis = () =>
    sl.locator('.sl-tab th').evaluateAll((els) => els.filter((e) => e.offsetParent !== null).length);
  assert.ok((await thVisiveis()) > 0);
  await sl.getByRole('button', { name: /Rótulos/ }).click();
  assert.equal(await thVisiveis(), 0, 'sem rótulos: nenhum cabeçalho visível');
  await sl.getByRole('button', { name: /Rótulos/ }).click();

  // ═══ Cramer ═══
  await aba('cramer').click();
  assert.equal(await total(), '5', 'plano + determinantes + 3 divisões');
  assert.equal(await sl.locator('.sl-divisao').count(), 0);
  await ir(2);
  assert.match(await selo(), /Determinantes — só o resultado/);
  assert.equal(await sl.locator('.sl-det').count(), 4);
  assert.equal(await sl.locator('.sl-mini-troca').count(), 9, 'a coluna trocada por b, em destaque, nos 3 Aᵢ');
  assert.deepEqual(
    (await sl.locator('.sl-det-valor').allInnerTexts()).map((t) => t.replace(/[=\s]/g, '')),
    ['-1', '-2', '-3', '1'],
  );
  await foto('s3-cramer-dets');
  await ir(3);
  assert.match(await selo(), /Divisão · x1/);
  assert.equal(await sl.locator('.sl-fracao--matrizes .sl-mini').count(), 2, '|A₁| sobre |A|');
  assert.equal((await sl.locator('.sl-fracao--valores .sl-num').innerText()).trim(), '-2');
  assert.equal((await sl.locator('.sl-fracao--valores .sl-den').innerText()).trim(), '-1');
  assert.equal((await sl.locator('.sl-div-res').innerText()).trim(), '2');
  const tam = (s) =>
    sl
      .locator(s)
      .first()
      .evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  assert.ok(
    (await tam('.sl-fracao--valores .sl-num')) >= 28 && (await tam('.sl-div-res')) >= 32,
    'a divisão é o maior elemento da tela',
  );
  await foto('s4-cramer-divisao');
  await ir(5);
  assert.match(await sl.locator('.sl-resultado').first().innerText(), /x1 = 2 \| x2 = 3 \| x3 = -1/);
  assert.match(await sl.locator('.sl-resultado--confere').innerText(), /mesma solução/);
  // o passo de cada método é independente
  await aba('gauss').click();
  assert.equal(await sl.locator('.sl-passos input').inputValue(), '3', 'o Gauss voltou ao passo em que estava');
  await aba('cramer').click();
  assert.equal(await sl.locator('.sl-passos input').inputValue(), '5');

  // ═══ Gráfico 3D ═══
  await aba('grafico').click();
  assert.equal(await total(), '6', 'eixos, 3 planos e a reta dos 2 primeiros');
  const planos = [];
  const retas = [];
  for (let i = 1; i <= 6; i += 1) {
    await ir(i);
    await sl.locator('[data-grafico] svg').waitFor();
    planos.push(await sl.locator('.slg-plano').count());
    retas.push(await sl.locator('.slg-reta-int').count());
    assert.ok((await sl.locator('.sl-texto--centro').innerText()).length > 40, `o passo ${i} explica a figura`);
  }
  assert.deepEqual(planos, [0, 1, 2, 2, 3, 3]);
  assert.deepEqual(retas, [0, 0, 0, 1, 1, 1]);
  await ir(3);
  const opac = await sl
    .locator('.slg-plano')
    .evaluateAll((els) => els.map((e) => ({ eq: e.dataset.eq, f: +e.getAttribute('fill-opacity') })));
  assert.equal(opac.find((o) => o.eq === '1').f, 0.34);
  assert.equal(opac.find((o) => o.eq === '0').f, 0.07, 'o plano que entra em destaque, os outros leves');
  await ir(6);
  assert.equal(await sl.locator('.slg-ponto').count(), 1);
  assert.equal(await sl.locator('.slg-rot--canto').textContent(), 'Solução: (2, 3, -1)');
  assert.deepEqual(await sl.locator('.slg-rot--caminho').evaluateAll((els) => els.map((e) => e.textContent)), [
    'x = 2',
    'y = 3',
    'z = -1',
  ]);
  assert.match(await sl.locator('.sl-chave').innerText(), /caminho até o ponto/);
  assert.equal(await sl.locator('[aria-label="Verificação"] .sl-chip').count(), 3);
  await mathLive();
  assert.match(await tex(), /text\{infinitas|\(x,\\,y,\\,z\)/);
  const ladoSvg = () =>
    sl.locator('.slg').evaluate((e) => {
      const r = e.getBoundingClientRect();
      return [Math.round(r.width), Math.round(r.height)];
    });
  const [lw, lh] = await ladoSvg();
  assert.ok(lw >= 260 && lh >= 260, `o gráfico 3D tem tamanho de gráfico, não de ícone (${lw}×${lh})`);
  await foto('s5-grafico-3d');
  // girar arrastando; o botão volta à vista inicial; o giro sobrevive à troca de passo
  const pts = () => sl.locator('.slg-plano').first().getAttribute('points');
  const p0 = await pts();
  const box = await sl.locator('[data-grafico]').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2 + 40, { steps: 6 });
  await page.mouse.up();
  const p1 = await pts();
  assert.notEqual(p1, p0, 'arrastar gira o gráfico');
  await ir(5);
  assert.notEqual(await pts(), p0, 'o giro sobrevive à troca de passo');
  await ir(6);
  await sl.getByRole('button', { name: /Vista/ }).click();
  assert.equal(await pts(), p0, '"↺ Vista" volta ao início');
  await sl.getByRole('button', { name: /Rótulos/ }).click();
  assert.equal(await sl.locator('.slg-tick').count(), 0, 'sem rótulos: sem números nos eixos');
  await sl.getByRole('button', { name: /Rótulos/ }).click();

  // zoom no cabeçalho da janela: só a área escala, a barra e as abas não
  const alturaBarra = () => sl.locator('.sl-barra').evaluate((e) => Math.round(e.getBoundingClientRect().height));
  const h0 = await alturaBarra();
  for (let i = 0; i < 5; i += 1) await dlg.getByRole('button', { name: 'Aumentar texto' }).click();
  assert.equal(await dlg.locator('.pm-zoom-valor').innerText(), '150%');
  assert.equal(await alturaBarra(), h0, 'a barra não escala');
  assert.equal(await sl.locator('.sl-area').evaluate((e) => e.style.zoom), '1.5');
  await page.keyboard.press('0');
  assert.equal(await dlg.locator('.pm-zoom-valor').innerText(), '100%');
  await fechar();

  // ═══ 2D ═══
  await abrir(DUAS);
  await aba('grafico').click();
  assert.equal(await total(), '4');
  const retas2 = [];
  for (let i = 1; i <= 4; i += 1) {
    await ir(i);
    retas2.push(await sl.locator('.slg-reta').count());
  }
  assert.deepEqual(retas2, [0, 1, 2, 2]);
  await ir(2);
  assert.equal(await sl.locator('.slg-eixo-ponto').count(), 2);
  assert.ok((await sl.locator('.slg-rot').evaluateAll((els) => els.map((e) => e.textContent))).includes('(3, 0)'));
  await ir(4);
  assert.equal(await sl.locator('.slg-rot--forte').textContent(), '(2, 1)');
  assert.match(
    await sl.locator('[aria-label="Verificação"]').innerText(),
    /1·2 \+ 1·1 = 3 ✓[\s\S]*1·2 \+ \(-1\)·1 = 1 ✓/,
  );
  const dist = await sl.locator('.slg-ponto').evaluate((c) => {
    const cx = +c.getAttribute('cx');
    const cy = +c.getAttribute('cy');
    return [...document.querySelectorAll('.slg-reta')].map((l) => {
      const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((k) => +l.getAttribute(k));
      return Math.abs((y2 - y1) * cx - (x2 - x1) * cy + x2 * y1 - y2 * x1) / Math.hypot(x2 - x1, y2 - y1);
    });
  });
  assert.ok(dist.length === 2 && dist.every((d) => d < 0.6), `o ponto fica sobre as retas (px: ${dist})`);
  const [w2, h2] = await ladoSvg();
  assert.ok(w2 >= 260 && h2 >= 260 && Math.abs(w2 - h2) <= 1, `o gráfico 2D é quadrado e legível (${w2}×${h2})`);
  await foto('s6-grafico-2d');
  await fechar();

  // frações no Cramer; paralelas; três retas concorrentes
  await abrir(FRAC);
  await aba('cramer').click();
  await ir(await total());
  assert.equal((await sl.locator('.sl-div-res').innerText()).trim(), '1/5');
  await sl.getByRole('button', { name: /0\.5 Decimal/ }).click();
  assert.equal((await sl.locator('.sl-div-res').innerText()).trim(), '0.200');
  await sl.getByRole('button', { name: /½ Fração/ }).click();
  await fechar();
  await abrir(SEM);
  await aba('gauss').click();
  await ir(await total());
  assert.match(await selo(), /Sem solução — Atenção/);
  await aba('cramer').click();
  assert.equal(await total(), '2');
  await ir(2);
  assert.match(await selo(), /det\(A\) = 0/);
  assert.equal(await sl.locator('.sl-resultado').count(), 0);
  await aba('grafico').click();
  await ir(await total());
  assert.match(await sl.locator('.sl-texto--centro').innerText(), /As retas 1 e 2 são paralelas/);
  assert.equal(await sl.locator('.slg-ponto').count(), 0);
  await fechar();
  await abrir(CONC);
  await aba('grafico').click();
  await ir(await total());
  assert.equal(await sl.locator('[aria-label="Verificação"] .sl-chip').count(), 3, '3 retas passam pelo mesmo ponto');
  assert.equal(await sl.locator('.slg-rot--forte').textContent(), '(2, 2)');

  // janela estreita: layout compacto, abas com rótulo curto, sem rolagem horizontal da página
  const padding = () =>
    sl
      .locator('.sl-tab td')
      .first()
      .evaluate((e) => parseFloat(getComputedStyle(e).paddingLeft))
      .catch(() => 0);
  await aba('gauss').click();
  const larga = await padding();
  await page.setViewportSize({ width: 420, height: 1000 });
  await page.locator('.sl-metodo-curto').first().waitFor({ state: 'visible' });
  await aguardarLayout(page, '.sl-tab');
  assert.ok((await padding()) < larga, 'janela estreita → células mais compactas');
  assert.equal(await sl.locator('.sl-metodo-curto').first().isVisible(), true);
  assert.equal(await sl.locator('.sl-metodo-longo').first().isVisible(), false);
  assert.ok(
    !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)),
    'sem rolagem horizontal da página',
  );
  await aba('grafico').click();
  await ir(await total());
  await foto('s7-estreito');
  const larg = await sl
    .locator('.slg')
    .evaluate((s) => [s.getBoundingClientRect().width, s.parentElement.getBoundingClientRect().width]);
  assert.ok(larg[0] <= larg[1] + 1, `o gráfico cabe na janela (${larg})`);
  await page.setViewportSize({ width: 1240, height: 1000 });

  assert.deepEqual(pageErrors, [], `sem exceções: ${pageErrors.join(' | ')}`);
  console.log('sistema-linear-browser: OK');
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(`${root}${fixture}${ext}`).catch(() => {})));
}
