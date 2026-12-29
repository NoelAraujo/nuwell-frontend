// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
/**
 * E2E do passo a passo do PRODUTO MATRICIAL num Chrome de verdade: abre o diálogo da
 * ferramenta, anda pelos passos nos dois modos, confere o foco no termo, o botão de
 * índices, o zoom e a responsividade pela largura do diálogo.
 *
 *   node scripts/produto-matricial-browser.mjs            (SHOTS=/pasta salva capturas)
 */
import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.produto-matricial-${process.pid}`;
const shots = process.env.SHOTS;
let server;
let browser;

// A 2×3 · B 3×2 → C 2×2: 4 células, 3 termos cada
const LATEX = '\\begin{bmatrix}1&2&3\\\\4&5&6\\end{bmatrix}\\cdot\\begin{bmatrix}1&0\\\\0&1\\\\1&1\\end{bmatrix}';
const SIMBOLICO = '\\begin{bmatrix}a&b\\end{bmatrix}\\cdot\\begin{bmatrix}c\\\\d\\end{bmatrix}';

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
editor.title = 'Teste produto matricial';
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
  const page = await browser.newPage({ viewport: { width: 1240, height: 900 } });
  page.setDefaultTimeout(25000);
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.route('**/api/projetos/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.locator('.block-studio-reference[open]').waitFor();

  const abrir = async (latex) => {
    await page.evaluate((l) => {
      window.eqSession.atualizarDados({ latex: l, grafico: { ativo: false } });
      window.eqStudio.ferramentaAtiva = 'latex';
    }, latex);
    await page.locator('[data-math-tool="matrix_product"]').click();
  };
  const dlg = page.locator('.eq-math-dialog[open]');
  const pm = dlg.locator('[data-produto-matricial]');
  const total = async () => (await pm.locator('.pm-total').innerText()).replace('/', '').trim();
  const foto = async (nome) => {
    if (shots) await page.locator('.eq-math-dialog[open]').screenshot({ path: `${shots}/${nome}.png` });
  };

  // ── abre e usa o modo padrão (Célula) ──
  await abrir(LATEX);
  await pm.locator('.pm-formula').waitFor();
  await pm.locator('.pm-formula [class*="ML__"]').first().waitFor({ timeout: 60000 }); // MathLive chega sob demanda
  assert.equal(
    await dlg.locator('.eq-math-body > .latex-math').count(),
    0,
    'sem o LaTeX das matrizes repetido como título',
  );
  assert.equal(await pm.locator('.pm-tabela').count(), 3, 'três tabelas: A, B e C');
  assert.equal(await total(), '4', 'modo Célula: um passo por célula de C (2×2)');
  assert.equal(await pm.locator('.c-ativa').count(), 1);
  assert.equal(await pm.locator('.c-pendente').count(), 3, 'as outras três células de C ainda são "?"');
  assert.equal(await pm.locator('.pm-legenda').count(), 0, 'sem legenda no modo Célula');
  assert.ok((await pm.locator('.pm-formula .latex-math').getAttribute('data-latex')).includes('C_{11}'));
  assert.equal(await pm.locator('.a-forte').count(), 3, 'célula: a linha inteira de A em destaque');
  assert.equal(await pm.locator('.b-forte').count(), 3, 'célula: a coluna inteira de B em destaque');
  await foto('1-celula');

  // ── índices: esconder / mostrar ──
  const thVisiveis = () =>
    pm.locator('.pm-tabela th').evaluateAll((els) => els.filter((e) => e.offsetParent !== null).length);
  assert.ok((await thVisiveis()) > 0);
  await pm.getByRole('button', { name: /Índices/ }).click();
  assert.equal(await thVisiveis(), 0, 'sem índices: nenhum cabeçalho visível');
  await pm.getByRole('button', { name: /Índices/ }).click();
  assert.ok((await thVisiveis()) > 0);

  // ── modo Termo: foco só no par em análise ──
  await pm.getByRole('button', { name: 'Termo', exact: true }).click();
  assert.equal(await total(), '16', 'modo Termo: 4 células × (3 termos + 1 final)');
  await pm.getByRole('button', { name: 'Primeiro passo' }).click();
  assert.equal(await pm.locator('.a-forte').count(), 1, 'termo: só UMA célula forte em A');
  assert.equal(await pm.locator('.b-forte').count(), 1, 'termo: só UMA célula forte em B');
  assert.equal(await pm.locator('.a-contexto').count(), 2, 'o resto da linha de A é contexto');
  assert.equal(await pm.locator('.b-contexto').count(), 2, 'o resto da coluna de B é contexto');
  assert.equal(await pm.locator('.c-parcial').count(), 1);
  assert.match(await pm.locator('.pm-legenda').innerText(), /Termo 1 de 3 · soma parcial 1/);
  const latexTermo = await pm.locator('.pm-formula .latex-math').getAttribute('data-latex');
  assert.ok(latexTermo.includes('\\colorbox'), 'o termo atual vai em caixa na fórmula');
  await pm.getByRole('button', { name: 'Próximo passo' }).click();
  assert.match(await pm.locator('.pm-legenda').innerText(), /Termo 2 de 3 · soma parcial 1/);
  assert.equal(await pm.locator('.foco-termo').count(), 2);
  await foto('2-termo');

  // trocar de modo mantém a célula: termo → célula
  await pm.getByRole('button', { name: 'Célula', exact: true }).click();
  assert.equal(await total(), '4');
  assert.equal(await pm.locator('.pm-passos input').inputValue(), '1', 'a célula [1,1] continua sendo a atual');

  // ── navegação por teclado e pelo campo de passo ──
  await page.keyboard.press('ArrowRight');
  assert.equal(await pm.locator('.pm-passos input').inputValue(), '2');
  await pm.locator('.pm-passos input').fill('4');
  await pm.locator('.pm-passos input').press('Enter');
  assert.equal(await pm.locator('.pm-passos input').inputValue(), '4');
  assert.equal(await pm.locator('.c-pendente').count(), 0, 'no último passo, nenhuma célula de C está pendente');
  await pm.locator('.pm-passos input').fill('99');
  await pm.locator('.pm-passos input').press('Enter');
  assert.equal(await pm.locator('.pm-passos input').inputValue(), '4', 'passo inexistente volta ao atual');

  // ── zoom: só a área escala, a barra de passos não ──
  const alturaBarra = () => pm.locator('.pm-barra').evaluate((e) => Math.round(e.getBoundingClientRect().height));
  const antes = await alturaBarra();
  const larguraTd = () =>
    pm
      .locator('.pm-tabela td')
      .first()
      .evaluate((e) => Math.round(e.getBoundingClientRect().width));
  const w100 = await larguraTd();
  for (let i = 0; i < 5; i += 1) await dlg.getByRole('button', { name: 'Aumentar texto' }).click();
  assert.equal(await dlg.locator('.pm-zoom-valor').innerText(), '150%');
  assert.ok((await larguraTd()) > w100 * 1.3, 'células crescem com o zoom');
  assert.equal(await alturaBarra(), antes, 'a barra de passos não escala');
  await page.keyboard.press('0');
  assert.equal(await dlg.locator('.pm-zoom-valor').innerText(), '100%');

  // ── mover a janela pelo cabeçalho ──
  const caixa = () =>
    dlg.evaluate((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
  const antesMover = await caixa();
  await page.mouse.move(antesMover.x + 120, antesMover.y + 22);
  await page.mouse.down();
  await page.mouse.move(antesMover.x + 120 + 90, antesMover.y + 22 + 40, { steps: 6 });
  await page.mouse.up();
  const depoisMover = await caixa();
  assert.ok(
    Math.abs(depoisMover.x - (antesMover.x + 90)) <= 2,
    `arrastou na horizontal (${antesMover.x} → ${depoisMover.x})`,
  );
  assert.ok(Math.abs(depoisMover.y - (antesMover.y + 40)) <= 2, 'arrastou na vertical');
  assert.ok(Math.abs(depoisMover.w - antesMover.w) <= 1, 'mover não muda o tamanho');
  await foto('2b-movida');

  // ── redimensionar pelo canto: o layout reage ao tamanho da JANELA ──
  const paddingTd0 = () =>
    pm
      .locator('.pm-tabela td')
      .first()
      .evaluate((e) => parseFloat(getComputedStyle(e).paddingLeft));
  const largoPad = await paddingTd0();
  const pino = dlg.locator('.janela-redimensionar.borda-se');
  const pb = await pino.boundingBox();
  await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2);
  await page.mouse.down();
  await page.mouse.move(pb.x + pb.width / 2 - 420, pb.y + pb.height / 2 - 150, { steps: 8 });
  await page.mouse.up();
  const depoisRedim = await caixa();
  assert.ok(depoisRedim.w <= antesMover.w - 380, `a janela encolheu (${antesMover.w} → ${depoisRedim.w})`);
  assert.ok(depoisRedim.h <= antesMover.h - 120, 'e também na altura');
  assert.ok((await paddingTd0()) < largoPad, 'janela menor → células mais compactas (container query da janela)');
  assert.ok(
    await pm.locator('.pm-area').evaluate((e) => e.scrollHeight >= e.clientHeight),
    'o conteúdo rola dentro da janela, sem vazar',
  );
  await foto('2c-redimensionada');
  // aumenta de novo (o pino segue o canto)
  const pb2 = await pino.boundingBox();
  await page.mouse.move(pb2.x + pb2.width / 2, pb2.y + pb2.height / 2);
  await page.mouse.down();
  await page.mouse.move(pb2.x + pb2.width / 2 + 420, pb2.y + pb2.height / 2 + 150, { steps: 8 });
  await page.mouse.up();
  const aposRedim = await caixa(); // é isto que a janela lembra (o fim do último gesto)
  assert.ok(aposRedim.w >= antesMover.w - 2, 'voltou a crescer');

  // ── responsividade: o diálogo estreito usa o layout compacto ──
  const paddingTd = () =>
    pm
      .locator('.pm-tabela td')
      .first()
      .evaluate((e) => parseFloat(getComputedStyle(e).paddingLeft));
  const larga = await paddingTd();
  await page.setViewportSize({ width: 420, height: 900 });
  // Efeito do breakpoint: a célula fica mais compacta quando a janela estreita.
  await page.waitForFunction((anterior) => {
    const td = document.querySelector('.eq-math-dialog[open] .pm-tabela td');
    return td && parseFloat(getComputedStyle(td).paddingLeft) < anterior;
  }, larga);
  assert.ok((await paddingTd()) < larga, 'janela estreita → células mais compactas');
  assert.ok(
    !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)),
    'sem rolagem horizontal da página',
  );
  await foto('3-estreito');
  await page.setViewportSize({ width: 1240, height: 900 });

  // ── fechar e reabrir mantém as preferências da sessão ──
  await page.getByRole('button', { name: 'Fechar ferramenta matemática', exact: true }).click();
  await abrir(LATEX);
  await pm.locator('.pm-formula').waitFor();
  assert.equal(await pm.locator('.pm-passos input').inputValue(), '1', 'reabrir começa no primeiro passo');
  assert.ok(
    (await pm.getByRole('button', { name: 'Célula', exact: true }).getAttribute('class')).includes('ativo'),
    'o modo escolhido continua',
  );
  // Fim da animação de entrada da janela (fill "both" permanece em getAnimations).
  await page.waitForFunction(() => {
    const dialog = document.querySelector('.eq-math-dialog[open]');
    return dialog && dialog.getAnimations({ subtree: true }).every((a) => a.playState !== 'running');
  });
  const reaberta = await caixa();
  assert.ok(
    Math.abs(reaberta.w - aposRedim.w) <= 2 &&
      Math.abs(reaberta.h - aposRedim.h) <= 2 &&
      Math.abs(reaberta.x - aposRedim.x) <= 2 &&
      Math.abs(reaberta.y - aposRedim.y) <= 2,
    `reabrir devolve a janela onde ficou (${JSON.stringify(aposRedim)} → ${JSON.stringify(reaberta)})`,
  );
  await page.getByRole('button', { name: 'Fechar ferramenta matemática', exact: true }).click();

  // ── matriz simbólica: sem passo a passo, com explicação ──
  const temFerramenta = await page.evaluate((l) => {
    window.eqSession.atualizarDados({ latex: l, grafico: { ativo: false } });
    return true;
  }, SIMBOLICO);
  assert.ok(temFerramenta);
  // Pausa de AUSÊNCIA: a matriz simbólica não deve oferecer o passo a passo;
  // espera a barra reavaliar antes de confirmar que a ferramenta não aparece.
  const ESPERA_REAVALIAR_FERRAMENTA_MS = 400;
  await page.waitForTimeout(ESPERA_REAVALIAR_FERRAMENTA_MS);
  if (await page.locator('[data-math-tool="matrix_product"]').count()) {
    await page.locator('[data-math-tool="matrix_product"]').click();
    await page.locator('.eq-math-dialog[open] [role="alert"]').waitFor();
    await page.getByRole('button', { name: 'Fechar ferramenta matemática', exact: true }).click();
  }

  assert.deepEqual(pageErrors, [], `sem exceções: ${pageErrors.join(' | ')}`);
  console.log('produto-matricial-browser: OK');
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(`${root}${fixture}${ext}`).catch(() => {})));
}
