// Caso do grupo exportacao (veio de scripts/grafos-tikz-browser.test.mjs).
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/grafos-tikz-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { editorDeTeste } from '../lib/editor-de-teste.mjs';
import { converterBeamer } from '../../src/lib/importacao/beamer.ts';
import { paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
import { abrirNavegador } from '../lib/sessao-de-teste.mjs';

test('o professor transforma o TikZ pelo menu do palco e cria uma atividade', async () => {
  const { deck } = converterBeamer(await readFile('docs/guias/aula-grafos/rotas.tex', 'utf8'));
  const id = deck.slides[0].blocks.find((b) => b.type === 'figura').id;
  const teste = await editorDeTeste('grafo-tikz-');
  let browser;
  try {
    await copyFile('vite/templates/nuwell.py', join(teste.pasta, 'nuwell.py'));
    await writeFile(join(teste.pasta, 'deck.schema.json'), JSON.stringify(ESQUEMA_REGISTROS));
    execFileSync(
      'python3',
      ['-c', 'import nuwell,sys; texto=sys.stdin.read(); nuwell.validar_offline(texto); nuwell.DECK.write_text(texto)'],
      { cwd: teste.pasta, input: paraNDJSON(deck) },
    );
    browser = await abrirNavegador({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    page.setDefaultTimeout(9000);
    await page.goto(teste.url, { waitUntil: 'networkidle', timeout: 45000 });
    const bloco = page.locator('#main-preview [data-block="' + id + '"]').first();
    const tema = async (modo) => {
      await page.evaluate((valor) => {
        document.documentElement.dataset.theme = valor;
        document.documentElement.style.setProperty('--accent', '#2055bb');
      }, modo);
    };
    const desenhoInicial = bloco.locator('.tikz-figure__preview');
    await tema('light');
    await desenhoInicial.locator('.rotulos > span').nth(4).waitFor();
    const lerCores = () =>
      desenhoInicial.evaluate((el) => ({
        fundo: el.querySelector('svg path').getAttribute('fill'),
        letra: getComputedStyle(el.querySelector('.rotulos > span')).color,
        vertices: el.querySelectorAll('svg path[fill]:not([fill="none"])').length,
      }));
    const claro = await lerCores();
    assert.equal(claro.vertices, 5);
    await tema('dark');
    await page.waitForFunction(
      (cor) => document.querySelector('#main-preview .tikz-svg-2d path')?.getAttribute('fill') !== cor,
      claro.fundo,
    );
    const escuro = await lerCores();
    assert.equal(escuro.vertices, 5);
    assert.notEqual(claro.fundo, 'none');
    assert.notEqual(claro.letra, escuro.letra);
    await bloco.click();
    const botao = (texto) => page.getByRole('button', { name: texto, exact: true });
    await botao('BFS · A → T').click();
    await page.locator('#main-preview .d-grafos').first().waitFor();
    const letra = bloco.locator('.grafo-rotulo-v, svg.grafos g text').first();
    await letra.waitFor();
    const corLetra = () =>
      letra.evaluate((el) => (el instanceof SVGElement ? getComputedStyle(el).fill : getComputedStyle(el).color));
    assert.equal(await corLetra(), escuro.letra);
    await tema('light');
    await page.waitForFunction((cor) => {
      const el = document.querySelector('#main-preview .grafo-rotulo-v, #main-preview svg.grafos g text');
      return el && (el instanceof SVGElement ? getComputedStyle(el).fill : getComputedStyle(el).color) === cor;
    }, claro.letra);
    assert.equal(await corLetra(), claro.letra);
    if (!(await botao('Ações do grafo').isVisible())) await bloco.click();
    await botao('Ações do grafo').click();
    await botao('Restaurar TikZ original').click();
    if (!(await botao('Transformar em grafo').isVisible())) await bloco.click();
    await botao('Transformar em grafo').click();
    await botao('Demonstrar BFS').click();
    await page.locator('#main-preview .d-grafos').first().waitFor();
    if (!(await botao('Ações do grafo').isVisible())) await bloco.click();
    await botao('Ações do grafo').click();
    await botao('Caminho com menos arestas').click();
    await page.locator('#main-preview .d-activity').first().waitFor();
    assert.deepEqual(
      await page.evaluate(
        async () =>
          (await import('/src/lib/state/editor.svelte.ts')).editor.slide.blocks.find((b) => b.type === 'atividade').data
            .gabarito,
      ),
      ['A', 'B', 'T'],
    );
    await page.locator('#slide-inserir-trigger').click();
    const catalogo = page.locator('.block-catalog-palette');
    await catalogo.locator('.palette-card').filter({ hasText: 'Imagem, URL, TikZ, Mermaid' }).first().click();
    await catalogo.getByRole('button', { name: /TikZ/ }).click();
    const campo = catalogo.getByLabel('Código TikZ');
    await campo.press('Escape');
    await catalogo.getByRole('button', { name: /Mermaid/ }).waitFor();
    await catalogo.getByRole('button', { name: /Todos os blocos/ }).click();
    const busca = catalogo.getByLabel('Buscar bloco');
    await busca.fill('tikz');
    await busca.press('Enter');
    await campo.fill(deck.slides[1].blocks.find((b) => b.type === 'figura').data.tikz);
    await botao('Inserir figura').click();
    const desenho = page.locator('#main-preview .tikz-figure__preview').last();
    const rotulos = desenho.locator('.rotulos > span');
    await rotulos.nth(9).waitFor();
    assert.deepEqual(
      (await rotulos.allTextContents()).map((t) => t.trim()),
      ['A', 'B', 'C', 'D', 'T', '1', '9', '2', '2', '2'],
    );
    const desvios = await desenho.evaluate((el) => {
      const letras = [...el.querySelectorAll('.rotulos > span')].slice(0, 5);
      const circulos = [...el.querySelectorAll('svg path')].map((p) => p.getBoundingClientRect());
      return letras.map((letra) => {
        const r = letra.getBoundingClientRect();
        return Math.min(
          ...circulos.map((c) =>
            Math.hypot((r.left + r.right - c.left - c.right) / 2, (r.top + r.bottom - c.top - c.bottom) / 2),
          ),
        );
      });
    });
    assert.ok(
      desvios.every((d) => d < 1),
      'Rótulos fora do centro dos vértices: ' + desvios.join(', '),
    );
    await botao('Dijkstra · A → T').click();
    assert.equal(await page.locator('#main-preview .d-grafos').count(), 2);
  } finally {
    await browser?.close();
    await teste.fechar();
  }
});
