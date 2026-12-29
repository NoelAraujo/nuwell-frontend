import '../exigir-limite-memoria.mjs';
// Memória: rode só pelo limitador (`npm test -- scripts/abre-espaco.test.mjs`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { chromium } from 'playwright';
import { abrir, serializar } from '../../src/lib/deck/ndjson.ts';

test('a marca "abre espaço" sobrevive a abrir e salvar', () => {
  const linhas = [
    { f: 'nuwell/deck/1', v: 3, t: 'a' },
    { i: 's0000001', T: 'slide', d: {}, g: { base: 'stack', linhas: [1], areas: [['b1']], colunas: [1] } },
    { i: 'b1', T: 'texto', d: { texto: 'x' }, abreEspaco: true },
  ];
  const aberto = abrir(linhas.map((l) => JSON.stringify(l)).join('\n'));
  assert.equal(aberto.ok, true, JSON.stringify(aberto));
  assert.equal(aberto.deck.slides[0].blocks[0].abreEspaco, true);
  assert.match(JSON.stringify(serializar(aberto.deck)), /"abreEspaco":true/);
});

test('revelar um bloco com margem interna não mexe nas linhas da grade nem no título', async () => {
  const fonte = await readFile(new URL('../../src/lib/presentation/abrirEspaco.ts', import.meta.url), 'utf8');
  const modulo = stripTypeScriptTypes(fonte).replace('export function abrirEspaco', 'window.abrirEspaco = function');
  const navegador = await chromium.launch({ channel: 'chrome', chromiumSandbox: true });
  try {
    const pagina = await navegador.newPage({ viewport: { width: 1000, height: 800 } });
    await pagina.setContent(`<style>*{box-sizing:border-box;min-height:0}</style>
      <div id="g" style="position:relative;display:grid;height:700px;grid-template-rows:1.3fr 6.5fr 2.2fr">
        <section data-block="t">Título</section>
        <section data-block="a" data-abre-espaco data-fragment-state="current">Equação</section>
        <section data-block="b" data-abre-espaco data-fragment-state="future" style="padding:40px;border:1px solid">Caixa</section>
      </div>`);
    await pagina.addScriptTag({ content: modulo });
    const medidas = await pagina.evaluate(async () => {
      const grade = document.querySelector('#g');
      const titulo = grade.querySelector('[data-block="t"]');
      const caixa = grade.querySelector('[data-block="b"]');
      const alturas = [titulo.offsetHeight];
      let avisos = 0;
      titulo.addEventListener('contentgeometrychange', () => avisos++);
      const seguir = async (ms) => {
        const fim = performance.now() + ms;
        while (performance.now() < fim) {
          await new Promise(requestAnimationFrame);
          alturas.push(titulo.offsetHeight);
        }
      };
      window.abrirEspaco(grade, { ativo: true, duracao: 150 });
      await seguir(60);
      for (const estado of ['current', 'future', 'current']) {
        caixa.dataset.fragmentState = estado;
        await seguir(350);
      }
      return { menor: Math.min(...alturas), maior: Math.max(...alturas), avisos };
    });
    assert.ok(medidas.maior - medidas.menor <= 1, `a linha do título variou: ${JSON.stringify(medidas)}`);
    assert.equal(medidas.avisos, 3, 'o título mede o layout assentado no fim de cada animação');
  } finally {
    await navegador.close();
  }
});
