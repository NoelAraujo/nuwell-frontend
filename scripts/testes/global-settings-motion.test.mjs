// MEMÓRIA: não remover este import. Use npm test -- scripts/global-settings-motion.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ANIMATION_SETTINGS,
  TRANSITIONS,
  clampMotionSpeed,
  normalizeAnimationSettings,
} from '../../src/lib/slides/presentationMotionConfig.ts';
import { armazenamentoEmMemoria } from '../../src/lib/windows/armazenamento.ts';
import {
  readScrollBeforeAdvance,
  persistScrollBeforeAdvance,
} from '../../src/lib/presentation/presentationNavigationPreferences.ts';

test('transições públicas incluem todos os presets conectados à apresentação', () => {
  assert.deepEqual(
    TRANSITIONS.map(({ id }) => id),
    ['none', 'fade', 'slide', 'editorial', 'morph', 'proof-scroll', 'parallax', 'burn', 'cube', 'flip'],
  );
});

test('clamp de velocidade respeita limites, precisão e fallback', () => {
  assert.equal(clampMotionSpeed(-4), 0.5);
  assert.equal(clampMotionSpeed(0.501), 0.5);
  assert.equal(clampMotionSpeed(1.236), 1.24);
  assert.equal(clampMotionSpeed(9), 2);
  assert.equal(clampMotionSpeed(Number.NaN), 1);
  assert.equal(clampMotionSpeed(Infinity), 1);
  assert.equal(clampMotionSpeed(null), 1);
  assert.equal(clampMotionSpeed(''), 1);
  assert.equal(clampMotionSpeed(false), 1);
});

test('normaliza modos, estilos, morph e granularidades conhecidas', () => {
  const settings = normalizeAnimationSettings({
    mode: 'spotlight',
    appearStyle: 'neon',
    spotlightStyle: 'professional',
    speed: 1.5,
    equationMorph: true,
    equationMorphStyle: 'zoom',
    equationMorphCompletionView: 'all',
    granularity: { block: 'parts', table: 'row', code: 'group', text: 'clause', list: 'block' },
  });
  assert.deepEqual(settings, {
    mode: 'spotlight',
    appearStyle: 'neon',
    spotlightStyle: 'professional',
    speed: 1.5,
    equationMorph: true,
    equationMorphStyle: 'zoom',
    equationMorphCompletionView: 'all',
    granularity: { block: 'parts', table: 'row', code: 'group', text: 'clause', list: 'block' },
  });
});

test('valores inválidos revertem a defaults e configurações antigas parts mapeiam para tabela/código', () => {
  assert.deepEqual(normalizeAnimationSettings(null), DEFAULT_ANIMATION_SETTINGS);
  assert.deepEqual(
    normalizeAnimationSettings({
      mode: 'automatic',
      appearStyle: 'unknown',
      spotlightStyle: null,
      speed: 'bad',
      equationMorph: 'yes',
      equationMorphStyle: 'none',
      equationMorphCompletionView: 'future',
      granularity: { block: 'parts', table: 'invalid', code: 'invalid', text: 'invalid', list: 'invalid' },
    }),
    {
      ...DEFAULT_ANIMATION_SETTINGS,
      granularity: { block: 'parts', table: 'cell', code: 'line', text: 'block', list: 'item' },
    },
  );
});

test('preferência de rolagem carrega como false por padrão e persiste o switch', () => {
  const storage = armazenamentoEmMemoria();
  assert.equal(readScrollBeforeAdvance(storage), false);
  persistScrollBeforeAdvance(storage, true);
  assert.equal(readScrollBeforeAdvance(storage), true);
  persistScrollBeforeAdvance(storage, false);
  assert.equal(readScrollBeforeAdvance(storage), false);
});
