// MEMÓRIA: não remover este import. Use npm test -- scripts/global-settings-stage.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitSlideToStage, normalizeStageZoom } from '../../src/lib/presentation/stageGeometry.ts';
import {
  dimensaoEmPixels,
  dimensaoNaUnidade,
  rotuloPreset,
  SLIDE_DIMENSION_PRESETS,
  PIXELS_PER_CENTIMETER,
  MAX_SLIDE_DIMENSION_PX,
} from '../../src/lib/presentation/slideDimensions.ts';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.00001, `${actual} ≈ ${expected}`);

test('zoom físico ocupa 100% do espaço útil, sem redução fixa de 80%', () => {
  assert.deepEqual(fitSlideToStage({ width: 1280, height: 720 }, { width: 1920, height: 1080 }), {
    width: 1280,
    height: 720,
  });
});

test('zoom físico reduz o quadro e o seu espaço de layout uma única vez', () => {
  const available = { width: 1200, height: 675 },
    slide = { width: 1920, height: 1080 };
  for (const zoom of [60, 70, 80, 90, 100]) {
    const fit = fitSlideToStage(available, slide, zoom);
    near(fit.width, (1200 * zoom) / 100);
    near(fit.height, (675 * zoom) / 100);
  }
  assert.deepEqual(fitSlideToStage(available, slide, 100), fitSlideToStage(available, slide));
});

test('limite vertical reage à altura restante depois da Mesa', () => {
  near(fitSlideToStage({ width: 1400, height: 600 }, { width: 1920, height: 1080 }).width, (600 * 16) / 9);
  near(fitSlideToStage({ width: 1400, height: 400 }, { width: 1920, height: 1080 }).height, 400);
});

test('cronômetro reserva espaço no palco sem ser cortado nem alterar a proporção', () => {
  const fit = fitSlideToStage({ width: 1400, height: 600 }, { width: 1920, height: 1080 }, 100, 40);
  near(fit.height, 560);
  near(fit.width / fit.height, 16 / 9);
  assert.deepEqual(fitSlideToStage({ width: 100, height: 20 }, { width: 1920, height: 1080 }, 100, 40), {
    width: 0,
    height: 0,
  });
});

test('resoluções de mesma proporção preservam o tamanho físico no palco', () => {
  const available = { width: 900, height: 700 };
  const base = fitSlideToStage(available, { width: 1920, height: 1080 });
  for (const id of ['hd', 'full-hd', '2.5k', '4k']) {
    const preset = SLIDE_DIMENSION_PRESETS.find((p) => p.id === id);
    const value = fitSlideToStage(available, { width: preset.widthPx, height: preset.heightPx });
    near(value.width, base.width);
    near(value.height, base.height);
  }
});

test('todos os presets cabem no palco em desktop, celular e tela estreita', () => {
  for (const preset of SLIDE_DIMENSION_PRESETS)
    for (const available of [
      { width: 1296, height: 606 },
      { width: 282, height: 535 },
      { width: 212, height: 180 },
    ])
      for (const zoom of [60, 100]) {
        const value = fitSlideToStage(available, { width: preset.widthPx, height: preset.heightPx }, zoom);
        assert.ok(value.width <= available.width + 0.00001);
        assert.ok(value.height <= available.height + 0.00001);
        near(value.width / value.height, preset.widthPx / preset.heightPx);
      }
});

test('proporções retrato, quadrado e ultrawide preservam razão e limites', () => {
  for (const slide of [
    { width: 3, height: 4 },
    { width: 1, height: 1 },
    { width: 21, height: 9 },
  ]) {
    const value = fitSlideToStage({ width: 1000, height: 600 }, slide);
    near(value.width / value.height, slide.width / slide.height);
    assert.ok(value.width <= 1000 && value.height <= 600);
  }
});

test('zoom físico limita valores inválidos sem confundir com zoom tipográfico', () => {
  assert.equal(normalizeStageZoom(20), 60);
  assert.equal(normalizeStageZoom(500), 100);
  assert.equal(normalizeStageZoom(85.6), 86);
  assert.equal(normalizeStageZoom(NaN), 100);
  assert.equal(normalizeStageZoom(Infinity), 100);
});

test('área vazia e dimensões inválidas não geram NaN nem geometria infinita', () => {
  assert.deepEqual(fitSlideToStage({ width: 0, height: 0 }, { width: 1920, height: 1080 }), { width: 0, height: 0 });
  assert.deepEqual(fitSlideToStage({ width: NaN, height: Infinity }, { width: 0, height: -2 }), {
    width: 0,
    height: 0,
  });
  near(fitSlideToStage({ width: 800, height: 600 }, { width: 0, height: 0 }).width, 800);
});

test('conversão de dimensões px/cm, limites e identificação de presets', () => {
  near(dimensaoEmPixels(2.54, 'cm'), 96);
  assert.equal(dimensaoNaUnidade(96, 'cm'), 2.54);
  assert.equal(dimensaoEmPixels(-5, 'px'), 1);
  assert.equal(dimensaoEmPixels(1e9, 'px'), MAX_SLIDE_DIMENSION_PX);
  for (const preset of SLIDE_DIMENSION_PRESETS) assert.equal(rotuloPreset(preset.widthPx, preset.heightPx), preset.id);
  assert.equal(rotuloPreset(1001, 777), 'custom');
  near(PIXELS_PER_CENTIMETER, 96 / 2.54);
});
