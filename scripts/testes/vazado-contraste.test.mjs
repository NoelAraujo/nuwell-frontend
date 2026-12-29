// MEMÓRIA: não remover este import. Execute via npm test -- scripts/vazado-contraste.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { luminanciaRGB, razaoContraste } from '../../src/lib/blocos/figura/contraste.ts';
import { medirContrasteFundo, medirContrastePixels } from '../../src/lib/blocos/vazado/contraste.ts';

const veuPreto = (opacidade) => ({ cor: '#000000', opacidade });
const perto = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

test('imagem clara e escura sem máscara: estimativa com véu preto', () => {
  const clara = medirContrastePixels([255, 255, 255, 255, 240, 240, 240, 255], veuPreto(0.7));
  assert.equal(clara.estimativa, true);
  assert.equal(clara.amostras, 2);
  assert.ok(clara.razao > 4.5);
  const escura = medirContrastePixels([10, 10, 10, 255], veuPreto(0.7));
  assert.equal(escura.nivel, 'baixo');
  assert.ok(escura.razao < clara.razao);
});

test('uniforme sem véu tem razão 1; preto sobre preto é 1/baixo', () => {
  const r = medirContrastePixels([120, 80, 40, 255, 120, 80, 40, 255], veuPreto(0));
  perto(r.razao, 1);
  const p = medirContrastePixels([0, 0, 0, 255], veuPreto(0.9));
  perto(p.razao, 1);
  assert.equal(p.nivel, 'baixo');
});

test('branco sobre véu preto forte é AAA', () => {
  const r = medirContrastePixels([255, 255, 255, 255], veuPreto(0.9));
  assert.equal(r.nivel, 'AAA');
  perto(r.luminanciaDentro, 1);
});

test('mistura do véu em sRGB é conferível e aceita cor de véu não preta', () => {
  const r = medirContrastePixels([200, 100, 0, 255], veuPreto(0.5));
  perto(r.luminanciaDentro, luminanciaRGB(200, 100, 0));
  perto(r.luminanciaFora, luminanciaRGB(100, 50, 0));
  const branco = medirContrastePixels([0, 0, 0, 255], { cor: '#ffffff', opacidade: 0.5 });
  perto(branco.luminanciaFora, luminanciaRGB(127.5, 127.5, 127.5));
  perto(branco.razao, razaoContraste(0, luminanciaRGB(127.5, 127.5, 127.5)));
});

test('máscara compara pixels distintos e marca estimativa false', () => {
  const pixels = [20, 20, 20, 255, 230, 230, 230, 255];
  const r = medirContrastePixels(pixels, veuPreto(0.5), { mascara: [255, 0] });
  assert.equal(r.estimativa, false);
  perto(r.luminanciaDentro, luminanciaRGB(20, 20, 20));
  perto(r.luminanciaFora, luminanciaRGB(115, 115, 115));
  perto(r.razao, razaoContraste(r.luminanciaDentro, r.luminanciaFora));
});

test('máscara suavizada pondera os dois lados', () => {
  const r = medirContrastePixels([255, 255, 255, 255, 0, 0, 0, 255], veuPreto(0.5), { mascara: [128, 128] });
  const w = 128 / 255;
  perto(r.luminanciaDentro, (1 * w) / (2 * w));
  perto(r.luminanciaFora, (luminanciaRGB(127.5, 127.5, 127.5) / 2) * 1);
});

test('máscara vazia, só dentro ou só fora retorna null', () => {
  const px = [255, 255, 255, 255, 0, 0, 0, 255];
  assert.equal(medirContrastePixels(px, veuPreto(0.5), { mascara: [0, 0] }), null);
  assert.equal(medirContrastePixels(px, veuPreto(0.5), { mascara: [255, 255] }), null);
  assert.equal(medirContrastePixels(px, veuPreto(0.5), { mascara: [] }), null);
});

test('alpha compõe sobre o fundo transparente (padrão branco ou informado)', () => {
  const branco = medirContrastePixels([0, 0, 0, 0], veuPreto(0.5));
  perto(branco.luminanciaDentro, 1);
  const meio = medirContrastePixels([0, 0, 0, 255 / 2], veuPreto(0), { fundoTransparente: '#ff0000' });
  perto(meio.luminanciaDentro, luminanciaRGB(255 * (1 - 0.5), 0, 0), 1e-9);
  const sobrePreto = medirContrastePixels([0, 0, 0, 0], veuPreto(0.5), { fundoTransparente: '#000000' });
  perto(sobrePreto.luminanciaDentro, 0);
});

test('fundo: cor usa um pixel; gradiente usa grade 32x32 e respeita o ângulo', () => {
  const cor = medirContrasteFundo({ tipo: 'cor', cor: '#ffffff' }, veuPreto(0.5));
  assert.equal(cor.amostras, 1);
  assert.equal(cor.estimativa, true);
  const grad = medirContrasteFundo(
    { tipo: 'gradiente', gradiente: { inicio: '#000000', fim: '#ffffff', angulo: 90 } },
    veuPreto(0.5),
  );
  assert.equal(grad.amostras, 1024);
  assert.equal(grad.estimativa, true);
  const mesma = medirContrasteFundo(
    { tipo: 'gradiente', gradiente: { inicio: '#000000', fim: '#ffffff', angulo: 90 } },
    veuPreto(0.5),
  );
  assert.deepEqual(grad, mesma);
  // 0° e 180° espelham o gradiente: a média de luminância é igual por simetria.
  const sobe = medirContrasteFundo(
    { tipo: 'gradiente', gradiente: { inicio: '#000000', fim: '#ffffff', angulo: 0 } },
    veuPreto(0.5),
  );
  const desce = medirContrasteFundo(
    { tipo: 'gradiente', gradiente: { inicio: '#000000', fim: '#ffffff', angulo: 180 } },
    veuPreto(0.5),
  );
  perto(sobe.luminanciaDentro, desce.luminanciaDentro, 1e-9);
  const uniforme = medirContrasteFundo(
    { tipo: 'gradiente', gradiente: { inicio: '#808080', fim: '#808080', angulo: 45 } },
    veuPreto(0),
  );
  perto(uniforme.razao, 1);
  assert.equal(medirContrasteFundo({ tipo: 'imagem', imagem: 'imagens/a.png' }, veuPreto(0.5)), null);
});

test('entradas inválidas retornam null e nada é mutado', () => {
  const px = [10, 20, 30, 255];
  const copia = [...px];
  const v = veuPreto(0.5);
  assert.equal(medirContrastePixels([], v), null);
  assert.equal(medirContrastePixels([1, 2, 3], v), null);
  assert.equal(medirContrastePixels([256, 0, 0, 255], v), null);
  assert.equal(medirContrastePixels([NaN, 0, 0, 255], v), null);
  assert.equal(medirContrastePixels([0, 0, 0, -1], v), null);
  assert.equal(medirContrastePixels(px, veuPreto(1.1)), null);
  assert.equal(medirContrastePixels(px, veuPreto(NaN)), null);
  assert.equal(medirContrastePixels(px, { cor: 'preto', opacidade: 0.5 }), null);
  assert.equal(medirContrastePixels(px, v, { fundoTransparente: '#fff' }), null);
  assert.equal(medirContrastePixels(px, v, { mascara: [255, 0] }), null);
  assert.equal(medirContrastePixels(px, v, { mascara: [300] }), null);
  assert.equal(medirContrasteFundo({ tipo: 'cor', cor: 'azul' }, v), null);
  assert.equal(
    medirContrasteFundo({ tipo: 'gradiente', gradiente: { inicio: '#000000', fim: '#ffffff', angulo: 181 } }, v),
    null,
  );
  assert.equal(
    medirContrasteFundo({ tipo: 'gradiente', gradiente: { inicio: '#000000', fim: '#ffffff', angulo: NaN } }, v),
    null,
  );
  assert.equal(medirContrasteFundo({ tipo: 'cor', cor: '#ffffff' }, veuPreto(-0.1)), null);
  assert.deepEqual(px, copia);
  assert.deepEqual(v, veuPreto(0.5));
});
