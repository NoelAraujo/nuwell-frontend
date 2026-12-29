// MEMÓRIA: não remover este import. Use npm test -- scripts/slide-motion-override.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_ANIMATION_SETTINGS,
  normalizeSlideMotionOverride,
  resolveSlideAnimation,
  resolveSlideTransition,
} from '../../src/lib/slides/presentationMotionConfig.ts';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { gradeDeTexto } from '../../src/lib/deck/grade.ts';

test('resolveSlideTransition e resolveSlideAnimation seguem o global e respeitam sobrescrita individual', () => {
  const globalMotion = {
    transition: 'fade',
    transitionSpeed: 1,
    animation: DEFAULT_ANIMATION_SETTINGS,
  };
  const slideSemOverride = { motion: undefined };
  const slideComOverride = {
    motion: {
      transition: { transition: 'cube', speed: 1.5 },
      animation: { ...DEFAULT_ANIMATION_SETTINGS, mode: 'spotlight', speed: 1.4 },
    },
  };

  assert.deepEqual(resolveSlideTransition(slideSemOverride, globalMotion), {
    transition: 'fade',
    speed: 1,
    overridden: false,
  });
  assert.deepEqual(resolveSlideTransition(slideComOverride, globalMotion), {
    transition: 'cube',
    speed: 1.5,
    overridden: true,
  });

  const animPadrao = resolveSlideAnimation(slideSemOverride, globalMotion.animation);
  assert.equal(animPadrao.overridden, false);
  assert.equal(animPadrao.animation.mode, 'reveal');

  const animSlide = resolveSlideAnimation(slideComOverride, globalMotion.animation);
  assert.equal(animSlide.overridden, true);
  assert.equal(animSlide.animation.mode, 'spotlight');
  assert.equal(animSlide.animation.speed, 1.4);
});

test('normalizeSlideMotionOverride rejeita transições inválidas e limita velocidades', () => {
  assert.equal(normalizeSlideMotionOverride({ transition: { transition: 'inexistente', speed: 1 } }), undefined);
  const norm = normalizeSlideMotionOverride({
    transition: { transition: 'flip', speed: 9 },
    animation: { mode: 'static', speed: 0.1 },
  });
  assert.equal(norm?.transition?.transition, 'flip');
  assert.equal(norm?.transition?.speed, 2);
  assert.equal(norm?.animation?.mode, 'static');
  assert.equal(norm?.animation?.speed, 0.5);
});

test('sobrescrita individual de transição e animação sobrevive a salvar e abrir em deck.ndjson', () => {
  const slides = [
    {
      id: 1,
      layout: 'coluna',
      square: false,
      category: '',
      number: '01',
      footer: '',
      blocks: [{ id: 'title', type: 'titulo', data: { titulo: 'Slide 1', subtitulo: '' } }],
      grid: { ...gradeDeTexto([1], [1], ['title']), rolagem: true },
    },
    {
      id: 2,
      layout: 'coluna',
      square: false,
      category: '',
      number: '02',
      footer: '',
      motion: {
        transition: { transition: 'burn', speed: 1.3 },
        animation: {
          ...DEFAULT_ANIMATION_SETTINGS,
          mode: 'spotlight',
          spotlightStyle: 'neon-box',
          speed: 1.2,
        },
      },
      blocks: [{ id: 'title', type: 'titulo', data: { titulo: 'Slide 2', subtitulo: '' } }],
      grid: { ...gradeDeTexto([1], [1], ['title']), rolagem: true },
    },
  ];

  const texto = paraNDJSON({ titulo: 'Teste motion', slides });
  const aberto = abrir(texto);
  assert.equal(aberto.ok, true, aberto.ok ? '' : aberto.erro);
  if (!aberto.ok) return;

  assert.equal(aberto.deck.slides[0].motion, undefined);
  assert.deepEqual(aberto.deck.slides[1].motion?.transition, { transition: 'burn', speed: 1.3 });
  assert.equal(aberto.deck.slides[1].motion?.animation?.mode, 'spotlight');
  assert.equal(aberto.deck.slides[1].motion?.animation?.spotlightStyle, 'neon-box');
  assert.equal(aberto.deck.slides[1].motion?.animation?.speed, 1.2);
});
