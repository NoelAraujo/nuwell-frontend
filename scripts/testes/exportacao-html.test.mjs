// AVISO DE MEMÓRIA: rode via `npm test -- scripts/exportacao-html.test.mjs` (limitador cgroup de 4 GiB).
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { unzipSync, strFromU8 } from 'fflate';
import { detectarRecursosHtml } from '../../src/lib/exportacao/htmlRecursos.ts';
import { regraCssNecessaria, cssTransicoesSelecionadas } from '../../src/lib/exportacao/htmlCss.ts';
import {
  deduplicarImagensHtml,
  gerarHtmlApresentacao,
  gerarZipApresentacao,
  sanitizarHtmlSlide,
} from '../../src/lib/exportacao/gerarHtmlApresentacao.ts';
import { DEFAULT_ANIMATION_SETTINGS } from '../../src/lib/slides/presentationMotionConfig.ts';

const SCRIPTS = {
  nucleo: fs.readFileSync(new URL('../../src/lib/exportacao/player/nucleo.js', import.meta.url), 'utf8'),
  flow: fs.readFileSync(new URL('../../src/lib/exportacao/player/flow.js', import.meta.url), 'utf8'),
  morph: fs.readFileSync(new URL('../../src/lib/exportacao/player/morph.js', import.meta.url), 'utf8'),
  etapas: fs.readFileSync(new URL('../../src/lib/exportacao/player/etapas.js', import.meta.url), 'utf8'),
};

const IMG_BASE64_LONGA = `data:image/png;base64,${'A'.repeat(1600)}`;

test('detectarRecursosHtml inclui apenas os recursos realmente presentes no deck', () => {
  const slideSimples = {
    id: 1,
    number: '01',
    category: '',
    footer: '',
    credit: '',
    square: false,
    layout: 'stack',
    grid: { colunas: [1], linhas: [1], areas: [['b1']], rolagem: false },
    blocks: [{ id: 'b1', type: 'texto', data: { texto: 'Olá mundo' } }],
  };

  const recSimples = detectarRecursosHtml({
    slides: [slideSimples],
    transicaoGlobal: 'fade',
    animacaoGlobal: { ...DEFAULT_ANIMATION_SETTINGS, mode: 'static' },
  });
  assert.equal(recSimples.temMatematica, false);
  assert.equal(recSimples.temCodigo, false);
  assert.equal(recSimples.temNotas, false);
  assert.equal(recSimples.temFragmentos, false);
  assert.equal(recSimples.usaMotorFlow, false);
  assert.equal(recSimples.usaEquationMorph, false);
  assert.equal(recSimples.temTimelineEtapas, false);

  const slideRico = {
    ...slideSimples,
    id: 2,
    notes: 'Lembrar de pausar aqui.',
    motion: { transition: { transition: 'editorial', speed: 1 } },
    blocks: [
      { id: 'b1', type: 'equacao', data: { latex: 'a = b \\\\ c = d', legenda: '' } },
      { id: 'b2', type: 'codigo', data: { linguagem: 'python', codigo: 'print(1)' } },
      {
        id: 'b3',
        type: 'timeline',
        data: {
          orientacao: 'horizontal',
          escala: 'uniforme',
          detalhe: false,
          marcador: 'circulo',
          estilo: 'classico',
          cor: 'var(--deck-ink)',
          destaque: 0,
          revelacao: 'um-a-um',
          eventos: [
            { quando: '01', titulo: 'Início' },
            { quando: '02', titulo: 'Fim' },
          ],
        },
      },
    ],
  };

  const recRico = detectarRecursosHtml({
    slides: [slideRico],
    transicaoGlobal: 'fade',
    animacaoGlobal: { ...DEFAULT_ANIMATION_SETTINGS, mode: 'reveal', equationMorph: true },
  });
  assert.equal(recRico.temMatematica, true);
  assert.equal(recRico.temCodigo, true);
  assert.equal(recRico.temNotas, true);
  assert.equal(recRico.temFragmentos, true);
  assert.equal(recRico.usaMotorFlow, true);
  assert.equal(recRico.usaEquationMorph, true);
  assert.equal(recRico.temTimelineEtapas, true);
});

test('regraCssNecessaria filtra seletores do editor e recursos não usados', () => {
  const recBasico = detectarRecursosHtml({
    slides: [],
    transicaoGlobal: 'fade',
    animacaoGlobal: { ...DEFAULT_ANIMATION_SETTINGS, mode: 'static' },
  });
  assert.equal(regraCssNecessaria('.editor-header { display: flex; }', recBasico), false);
  assert.equal(regraCssNecessaria('.filmstrip-item { width: 100px; }', recBasico), false);
  assert.equal(regraCssNecessaria('.block-tools-toolbar { gap: 4px; }', recBasico), false);
  assert.equal(regraCssNecessaria('.katex { font-size: 1em; }', recBasico), false);
  assert.equal(regraCssNecessaria('.shiki { background: #000; }', recBasico), false);
  assert.equal(regraCssNecessaria('.deck-slide { background: #fff; }', recBasico), true);
  assert.match(cssTransicoesSelecionadas(['fade']), /data-tx="fade"/);
  assert.doesNotMatch(cssTransicoesSelecionadas(['fade']), /data-tx="cube"/);
});

test('sanitizarHtmlSlide remove contenteditable e escapa </script>', () => {
  const sujo = '<div contenteditable="true" data-block-selectable="1"><p>Oi</p><script>x</script></div>';
  const limpo = sanitizarHtmlSlide(sujo);
  assert.doesNotMatch(limpo, /contenteditable/i);
  assert.doesNotMatch(limpo, /data-block-selectable/i);
  assert.doesNotMatch(limpo, /<\/script>/i);
});

test('gerarHtmlApresentacao deduplica imagens repetidas e inclui só módulos necessários', () => {
  const slidesHtml = Array.from(
    { length: 6 },
    (_, i) => `<article class="deck-slide"><img src="${IMG_BASE64_LONGA}" alt="bg"><p>Slide ${i + 1}</p></article>`,
  );
  const { slides, assets } = deduplicarImagensHtml(slidesHtml);
  assert.equal(Object.keys(assets).length, 1);
  assert.ok(slides.every((s) => s.includes('data-nw-asset="a0"')));

  const recursos = detectarRecursosHtml({
    slides: [],
    transicaoGlobal: 'fade',
    animacaoGlobal: { ...DEFAULT_ANIMATION_SETTINGS, mode: 'static' },
  });
  const res = gerarHtmlApresentacao({
    titulo: 'Aula Teste',
    idioma: 'pt-BR',
    tema: 'claro',
    accent: '#2563eb',
    width: 960,
    height: 540,
    initialZoom: 1,
    transition: 'fade',
    transitionSpeed: 1,
    incluirNotas: false,
    slides: slidesHtml.map((html, idx) => ({ id: idx + 1, html })),
    cssConteudo: '.deck-slide{background:#fff;color:#111}',
    recursos,
    scripts: SCRIPTS,
  });

  assert.deepEqual(res.modulosIncluidos, ['player-core']);
  assert.equal(res.assetsDeduplicados, 1);
  // A imagem longa só deve aparecer uma vez no HTML (em window.__NUWELL_ASSETS__), não 6x.
  const ocorrencias = res.html.split('A'.repeat(1600)).length - 1;
  assert.equal(ocorrencias, 1);
  assert.doesNotMatch(res.html, /id="nw-notes"/);
});

test('gerarZipApresentacao empacota index.html + assets/ com imagens extraídas', () => {
  const png1x1 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const recursos = detectarRecursosHtml({
    slides: [],
    transicaoGlobal: 'editorial',
    animacaoGlobal: { ...DEFAULT_ANIMATION_SETTINGS, mode: 'reveal' },
  });
  const zip = gerarZipApresentacao({
    titulo: 'Deck Zip',
    idioma: 'pt-BR',
    tema: 'claro',
    accent: '#2563eb',
    width: 960,
    height: 540,
    initialZoom: 1,
    transition: 'editorial',
    transitionSpeed: 1,
    incluirNotas: true,
    slides: [
      { id: 1, html: `<article class="deck-slide"><img src="${png1x1}" alt="A"></article>`, notes: 'Nota 1' },
      { id: 2, html: `<article class="deck-slide"><img src="${png1x1}" alt="B"></article>` },
    ],
    cssConteudo: '.deck-slide{background:#fff}',
    recursos: { ...recursos, temNotas: true },
    scripts: SCRIPTS,
  });

  assert.deepEqual(zip.modulosIncluidos, ['player-flow', 'player-core']);
  assert.equal(zip.totalAssets, 1);
  const arquivos = unzipSync(zip.zipBytes);
  assert.ok(arquivos['index.html']);
  assert.ok(arquivos['assets/img-1.png']);
  const indexHtml = strFromU8(arquivos['index.html']);
  assert.match(indexHtml, /src="assets\/img-1\.png"/);
  assert.match(indexHtml, /id="nw-notes"/);
});
