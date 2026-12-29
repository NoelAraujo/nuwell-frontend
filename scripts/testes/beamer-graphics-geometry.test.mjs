// MEMÓRIA: não remover este import. Use npm test -- scripts/beamer-graphics-geometry.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  figureGeometry,
  normalizeGraphicsLength,
  splitGraphicsOptions,
  unsupportedGraphicsOptions,
} from '../../src/lib/deck/figureGeometry.ts';

test('separa options com grupos e normaliza largura/altura relativas ao slide', () => {
  assert.deepEqual(
    splitGraphicsOptions(String.raw`width=\linewidth,height=0.45\textheight,trim={450 1300 450 50},clip`),
    [String.raw`width=\linewidth`, String.raw`height=0.45\textheight`, 'trim={450 1300 450 50}', 'clip'],
  );
  assert.equal(normalizeGraphicsLength(String.raw`0.78\linewidth`), '78%');
  const geometry = figureGeometry(String.raw`width=\linewidth,height=0.45\textheight,keepaspectratio`);
  assert.match(geometry.imageStyle, /width:100%/);
  assert.match(geometry.imageStyle, /height:calc\(49cqw/);
  assert.match(geometry.imageStyle, /object-fit:contain/);
});

test('Taylor: scale=0.22 aplica escala sobre o tamanho físico natural do arquivo', () => {
  const geometry = figureGeometry('scale=0.22');
  assert.equal(geometry.naturalScale, true);
  assert.match(geometry.imageStyle, /width:auto/);
  assert.match(geometry.imageStyle, /height:auto/);
  assert.match(geometry.imageStyle, /transform:scale\(0\.22\)/);
  assert.match(geometry.imageStyle, /max-width:none/);
  assert.match(geometry.imageStyle, /max-height:none/);
});

test('Taylor: angle=8 gera rotação anti-horária de oito graus sem cortar o wrapper', () => {
  const geometry = figureGeometry(String.raw`width=0.78\linewidth,angle=8`);
  assert.match(geometry.imageStyle, /width:78%/);
  assert.match(geometry.imageStyle, /rotate\(-8deg\)/);
  assert.equal(geometry.angle, 8);
  assert.match(geometry.wrapperStyle, /overflow:visible/);
});

test('Taylor: trim + clip aplica corte visual na ordem LaTeX left bottom right top', () => {
  const geometry = figureGeometry(String.raw`width=\linewidth,trim=450 1300 450 50,clip`);
  assert.equal(geometry.clip, true);
  assert.deepEqual(geometry.trim, ['450pt', '1300pt', '450pt', '50pt']);
  assert.match(geometry.wrapperStyle, /overflow:hidden/);
  assert.match(geometry.imageStyle, /position:absolute/);
  assert.equal(/clip-path/.test(geometry.imageStyle), false);
  assert.deepEqual(figureGeometry(String.raw`trim={1 2 3 4},clip`).trim, ['1pt', '2pt', '3pt', '4pt']);
});

test('conserva opções de altura isolada e respeita keepaspectratio', () => {
  const geometry = figureGeometry(String.raw`height=0.52\textheight,keepaspectratio`);
  assert.match(geometry.imageStyle, /height:calc\(49cqw/);
  assert.match(geometry.imageStyle, /width:auto/);
});

test('classifica as opções Taylor como aplicadas e sinaliza opções desconhecidas ou inválidas', () => {
  for (const options of [
    String.raw`width=\linewidth,height=0.45\textheight,keepaspectratio`,
    'scale=0.22',
    String.raw`width=0.78\linewidth,angle=8`,
    String.raw`width=\linewidth,trim=450 1300 450 50,clip`,
    String.raw`height=0.52\textheight,keepaspectratio`,
  ])
    assert.deepEqual(unsupportedGraphicsOptions(options), [], options);
  assert.deepEqual(unsupportedGraphicsOptions(String.raw`draft,width=\paperwidth`), [
    'draft',
    String.raw`width=\paperwidth`,
  ]);
  assert.deepEqual(unsupportedGraphicsOptions('trim=1 2 3 4'), ['trim=1 2 3 4']);
});
