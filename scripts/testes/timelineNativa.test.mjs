import '../exigir-limite-memoria.mjs';
// MEMÓRIA: não remover este import. Use npm test -- scripts/timelineNativa.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import test from 'node:test';
import assert from 'node:assert/strict';

import { EASINGS, SLIDE_EASE, createContext, createTimeline, easeCss, set } from '../../src/lib/slides/engine/timeline.ts';

/**
 * Elemento falso mínimo: a timeline só precisa de `style` e de `animate`.
 * Isso permite exercitar offsets, duração, keyframes e kill sem DOM real.
 */
function fakeElement() {
  const style = {
    transform: '',
    opacity: '',
    filter: '',
    visibility: '',
    clipPath: '',
    borderRadius: '',
    transformOrigin: '',
    removeProperty(property) {
      const key = property.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      if (key in style && typeof style[key] === 'string') style[key] = '';
    },
  };
  const animations = [];
  return {
    style,
    animations,
    animate(frames, options) {
      const animation = {
        frames,
        options,
        currentTime: 0,
        paused: false,
        played: false,
        cancelled: false,
        pause() {
          this.paused = true;
        },
        play() {
          this.played = true;
        },
        cancel() {
          this.cancelled = true;
        },
      };
      animations.push(animation);
      return animation;
    },
  };
}

function channelAnimation(element, channel) {
  return element.animations.find((animation) => channel in animation.frames[0]);
}

test('easings mapeiam as potências para cubic-bezier e preservam curvas CSS', () => {
  assert.equal(easeCss('none'), 'linear');
  assert.equal(easeCss('power1.in'), EASINGS['power1.in']);
  assert.equal(easeCss('power2.out'), EASINGS['power2.out']);
  assert.equal(easeCss('power3.inOut'), EASINGS['power3.inOut']);
  assert.equal(easeCss(SLIDE_EASE), SLIDE_EASE);
  assert.equal(easeCss('inexistente'), 'linear');
});

test('posicionamento, anexação ao fim e duração total seguem a timeline', () => {
  const element = fakeElement();
  const timeline = createTimeline({ defaults: { ease: 'power2.out' } });

  timeline.to(element, { x: 10, duration: 0.5 }, 0);
  timeline.to(element, { x: 20, duration: 0.4 }, 0.2);
  timeline.to(element, { x: 30, duration: 0.3 });
  timeline.call(() => {}, undefined, 1);

  assert.equal(timeline.duration(), 1);
  assert.equal(timeline.getChildren().length, 4);
  assert.equal(element.animations.length, 3);
  assert.equal(element.animations[0].options.delay, 0);
  assert.equal(element.animations[0].options.duration, 500);
  assert.equal(element.animations[0].options.easing, EASINGS['power2.out']);
  assert.equal(Math.round(element.animations[1].options.delay), 200);
  assert.equal(Math.round(element.animations[2].options.delay), 600);
  assert.equal(element.animations[2].options.duration, 300);

  timeline.kill();
});

test('keyframes preservam offsets, easings por intervalo e duração somada', () => {
  const element = fakeElement();
  const timeline = createTimeline();

  timeline.to(
    element,
    {
      keyframes: [
        { x: 10, duration: 0.2, ease: 'power1.out' },
        { x: 20, opacity: 0, duration: 0.3, ease: 'power1.in' },
      ],
    },
    0,
  );

  assert.equal(timeline.duration(), 0.5);
  const transform = channelAnimation(element, 'transform');
  assert.ok(transform);
  assert.equal(transform.options.duration, 500);
  assert.equal(transform.options.easing, 'linear');
  assert.equal(transform.frames.length, 3);
  assert.equal(transform.frames[0].offset, 0);
  assert.equal(transform.frames[0].easing, EASINGS['power1.out']);
  assert.equal(transform.frames[1].easing, EASINGS['power1.in']);
  assert.equal(transform.frames[2].offset, 1);

  const opacity = channelAnimation(element, 'opacity');
  assert.ok(opacity);
  assert.equal(opacity.frames[0].opacity, 1);
  assert.equal(opacity.frames[2].opacity, 0);

  timeline.kill();
});

test('set escreve transform/opacidade e clearProps devolve o neutro', () => {
  const element = fakeElement();

  set(element, { xPercent: 50, yPercent: -100, autoAlpha: 0 });
  assert.match(element.style.transform, /translate\(50%, -100%\)/);
  assert.equal(element.style.opacity, '0');
  assert.equal(element.style.visibility, 'hidden');

  set(element, { clearProps: 'all' });
  assert.equal(element.style.transform, '');
  assert.equal(element.style.opacity, '');
  assert.equal(element.style.visibility, '');
});

test('kill e context().kill cancelam animações e não aplicam estado final', async () => {
  const direct = fakeElement();
  const directTimeline = createTimeline();
  directTimeline.to(direct, { x: 100, duration: 1 }, 0);
  const directAnimation = direct.animations[0];
  directTimeline.kill();
  assert.equal(directAnimation.cancelled, true);

  const contextual = fakeElement();
  const context = createContext(() => {
    const timeline = createTimeline();
    timeline.to(contextual, { x: 100, duration: 1 }, 0);
  });
  const contextualAnimation = contextual.animations[0];
  context.kill();
  assert.equal(contextualAnimation.cancelled, true);

  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(direct.style.transform, '');
  assert.equal(contextual.style.transform, '');
});

test('tween de objeto numérico interpola e conclui sem DOM', async () => {
  const state = { progress: 0 };
  let updates = 0;
  const timeline = createTimeline();

  timeline.to(
    state,
    {
      progress: 1,
      duration: 0.03,
      ease: 'none',
      onUpdate: () => {
        updates += 1;
      },
    },
    0,
  );

  assert.equal(timeline.duration(), 0.03);
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal(state.progress, 1);
  assert.ok(updates > 0);
});
