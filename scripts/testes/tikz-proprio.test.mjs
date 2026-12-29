// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-proprio.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { compilarTikzPreparadoSincrono, limitesDaFigura, pontosDaFigura } from '../../src/lib/tikz/proprio/compilador.ts';
import { carregarNucleoTikz } from '../../src/lib/tikz/proprio/nucleo.ts';
import { EXEMPLOS } from '../../test-fixtures/tikz/exemplos.js';
import { compilarTikz, limitesDaFigura as limitesMockup } from '../../test-fixtures/tikz/compilador.js';

test('compilador próprio mantém estrutura, dimensão e limites dos 15 exemplos', async () => {
  const nucleo = await carregarNucleoTikz();
  const esperado = {
    area: [13, 2],
    plano: [12, 2],
    malha: [19, 2],
    esfera: [22, 3],
    onda: [46, 3],
    rede: [83, 2],
    automato: [25, 2],
    trig: [43, 2],
    fourier: [16, 2],
    circuito: [25, 2],
    sela: [31, 3],
    cristal: [32, 3],
    solenoide: [22, 3],
    gauss: [31, 3],
    toro: [38, 3],
  };
  assert.equal(EXEMPLOS.length, 15);
  for (const exemplo of EXEMPLOS) {
    const { figura, avisos } = compilarTikzPreparadoSincrono(
      { source: exemplo.tikz, libraries: [], packages: [] },
      nucleo,
    );
    const figuraMockup = compilarTikz(exemplo.tikz).figura;
    const [elementos, dimensao] = esperado[exemplo.id];
    const limites = limitesDaFigura(figura);
    const limitesEsperados = limitesMockup(figuraMockup);
    assert.equal(figura.unidade, 'cm');
    assert.equal(figura.elementos.length, elementos, exemplo.id);
    assert.equal(figura.dimensao, dimensao, exemplo.id);
    if (dimensao === 2) {
      assert.equal(figura.camera.posicao[0], figura.camera.alvo[0], `${exemplo.id}: câmera 2D frontal`);
      assert.equal(figura.camera.posicao[1], figura.camera.alvo[1], `${exemplo.id}: câmera 2D frontal`);
    } else {
      assert.notEqual(figura.camera.posicao[0], figura.camera.alvo[0], `${exemplo.id}: câmera 3D diagonal`);
      assert.notEqual(figura.camera.posicao[1], figura.camera.alvo[1], `${exemplo.id}: câmera 3D diagonal`);
    }
    assert.deepEqual(avisos, [], exemplo.id);
    for (const eixo of [0, 1, 2]) {
      assert.ok(Number.isFinite(limites.min[eixo]));
      assert.ok(Math.abs(limites.min[eixo] - limitesEsperados.min[eixo]) <= 0.03, `${exemplo.id}: min ${eixo}`);
      assert.ok(Math.abs(limites.max[eixo] - limitesEsperados.max[eixo]) <= 0.03, `${exemplo.id}: max ${eixo}`);
    }
    assert.ok(pontosDaFigura(figura).every((p) => p.length === 3 && p.every(Number.isFinite)));
  }
});

test('o trecho depois de uma curva parte do fim dela, e coordenadas 3D relativas somam ao ponto atual', async () => {
  const nucleo = await carregarNucleoTikz();
  const tracos = (corpo) =>
    compilarTikzPreparadoSincrono(
      { source: `\\begin{tikzpicture}${corpo}\\end{tikzpicture}`, libraries: [], packages: [] },
      nucleo,
    ).figura.elementos.flatMap((e) => e.trechos.map((t) => [t.pontos[0], t.pontos.at(-1)]));
  const perto = (obtido, esperado, corpo) => {
    assert.equal(obtido.length, esperado.length, corpo);
    obtido.flat(2).forEach((v, i) => assert.ok(Math.abs(v - esperado.flat(2)[i]) < 1e-3, `${corpo}: ${obtido}`));
  };
  const inteiro = [[[0, 0, 0], [4, 0, 1]]]; // prettier-ignore
  for (const corpo of [
    '\\draw (0,0,0) .. controls (1,1,0) and (2,1,0) .. (3,0,0) -- (4,0,1);',
    '\\coordinate (B) at (3,0); \\draw (0,0) .. controls (1,1) and (2,1) .. (B) -- (4,0,1);',
    '\\draw (0,0,0) -- (1,0,0) -- ++(2,0,0) -- ++(1,0,1);',
    '\\draw (0,0,0) sin (1,1,0) cos (2,0,0) -- (4,0,1);',
  ])
    perto(tracos(corpo), inteiro, corpo);
  // Dentro de um escopo deslocado, só a coordenada absoluta recebe o deslocamento.
  const deslocado = '\\begin{scope}[shift={(1,0)}]\\draw (0,0,0) -- ++(2,0,3);\\end{scope}';
  perto(tracos(deslocado), [[[1, 0, 0], [3, 0, 3]]], deslocado); // prettier-ignore
});

test('limita fonte e quantidade expandida e preserva avisos estruturados', async () => {
  const nucleo = await carregarNucleoTikz();
  assert.throws(
    () => compilarTikzPreparadoSincrono({ source: 'x'.repeat(50_001), libraries: [], packages: [] }, nucleo),
    /50 mil/,
  );
  const fake = {
    parseTikz: (source) => ({ figure: source, source }),
    setNuwellAxisProbe: () => {},
    evaluateTikzFigure: () => ({
      scene: {
        elements: Array.from({ length: 501 }, (_, i) => ({
          kind: 'Text',
          text: `x${i}`,
          position: { x: 0, y: 0 },
          style: {},
        })),
      },
      diagnostics: [{ code: 'unknown-command', message: 'comando desconhecido' }],
    }),
  };
  assert.throws(
    () => compilarTikzPreparadoSincrono({ source: 'x', libraries: [], packages: [] }, fake),
    /limite de 500 elementos/,
  );
  const fakeSmall = {
    ...fake,
    evaluateTikzFigure: () => ({
      scene: { elements: [{ kind: 'Text', text: 'x', position: { x: 0, y: 0 }, style: {} }] },
      diagnostics: [{ code: 'unknown-command', message: 'comando desconhecido' }],
    }),
  };
  const result = compilarTikzPreparadoSincrono({ source: 'x', libraries: [], packages: [] }, fakeSmall);
  assert.deepEqual(result.avisos, [{ codigo: 'unknown-command', mensagem: 'comando desconhecido' }]);
});

test('comandos e opções desconhecidos do núcleo real geram avisos para o fallback', async () => {
  const nucleo = await carregarNucleoTikz();
  for (const source of [
    String.raw`\begin{tikzpicture}\draw (0,0)--(1,1);\comandoInexistente{abc}\end{tikzpicture}`,
    String.raw`\begin{tikzpicture}\draw[foo=bar] (0,0)--(1,1);\end{tikzpicture}`,
  ]) {
    const resultado = compilarTikzPreparadoSincrono({ source, libraries: [], packages: [] }, nucleo);
    assert.ok(resultado.avisos.length > 0);
    assert.ok(resultado.avisos.every((a) => a.codigo && a.mensagem));
  }
});

test('opacidade explícita que o modelo não representa vira aviso (cai para o TeX); a representável é preservada', async () => {
  const nucleo = await carregarNucleoTikz();
  const comp = (corpo) =>
    compilarTikzPreparadoSincrono(
      { source: `\\begin{tikzpicture}${corpo}\\end{tikzpicture}`, libraries: [], packages: [] },
      nucleo,
    );
  const codigos = (corpo) => comp(corpo).avisos.map((a) => a.codigo);
  assert.deepEqual(codigos('\\fill[red,opacity=0.3] (0,0) circle (1.5pt);'), ['opacidade-ponto']);
  assert.deepEqual(codigos('\\fill[red,fill opacity=0.3] (0,0) circle (1.5pt);'), ['opacidade-ponto']);
  assert.deepEqual(codigos('\\node[opacity=0.3] at (0,0) {A};'), ['opacidade-texto']);
  assert.deepEqual(codigos('\\node[text opacity=0.3] at (0,0) {A};'), ['opacidade-texto']);
  assert.deepEqual(codigos('\\filldraw[fill=blue,draw=red,draw opacity=0.2] (0,0) rectangle (1,1);'), [
    'opacidade-traco-mista',
  ]);
  assert.deepEqual(codigos('\\filldraw[fill=blue,fill opacity=0.3] (0,0) rectangle (1,1);'), ['opacidade-traco-mista']);
  // representável: uma só opacidade para linha e área
  assert.equal(comp('\\draw[opacity=0.4] (0,0)--(1,1);').figura.elementos[0].opacidade, 0.4);
  assert.equal(comp('\\fill[blue,fill opacity=0.5] (0,0) rectangle (1,1);').figura.elementos[0].opacidade, 0.5);
  assert.equal(
    comp('\\filldraw[fill=blue,draw=red,opacity=0.5] (0,0) rectangle (1,1);').figura.elementos[0].opacidade,
    0.5,
  );
  assert.equal(comp('\\shade[ball color=red,fill opacity=0.4] (0,0) circle (0.5);').figura.elementos[0].opacidade, 0.4);
  // sem opacidade explícita: nada muda
  assert.deepEqual(codigos('\\fill[red] (0,0) circle (1pt); \\node at (1,1) {A}; \\draw (0,0)--(1,1);'), []);
});

test('círculo pequeno com contorno mantém traço e preenchimento separados', async () => {
  const { figura, avisos } = compilarTikzPreparadoSincrono(
    {
      source: String.raw`\begin{tikzpicture}\filldraw[fill=blue,draw=red] (0,0) circle (2pt);\end{tikzpicture}`,
      libraries: [],
      packages: [],
    },
    await carregarNucleoTikz(),
  );
  const elemento = figura.elementos[0];
  assert.equal(elemento.tipo, 'traco');
  assert.equal(elemento.traco, true);
  assert.equal(elemento.papel, 'vermelho');
  assert.equal(elemento.preenchimento.papel, 'azul');
  assert.equal(elemento.trechos[0].fechado, true);
  assert.deepEqual(avisos, []);
});
