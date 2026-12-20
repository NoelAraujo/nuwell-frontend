import { captureTimes, cueTransition, visualValues } from './cues.js';
import { interpolateView } from '../viewport/orbit.js';

function createSteps(api) {
  const footer = document.querySelector('footer');
  const play = document.getElementById('play');
  const status = document.getElementById('status');
  footer.classList.add('timeline');
  footer.innerHTML = `<div class="strip" role="group" aria-label="Etapas da apresentação"></div>
    <div class="actions"><button aria-label="Adicionar etapa" title="Adicionar uma etapa com a vista atual">+</button>
    <button aria-label="Excluir etapa" title="Excluir etapa selecionada">−</button></div>`;
  const strip = footer.querySelector('.strip');
  const [add, remove] = footer.querySelectorAll('.actions button');
  let frames = [
    [0, 0, 0, 100],
    [165, -36, 61, 100],
    [202, -12, 82, 104],
    [0, 0, 0, 100],
  ].map((camera, i) => {
    const values = camera.concat([0, 0, 0]);
    return { name: ['Frontal', 'Explosão', 'Lateral', 'Reunião'][i], values, initial: values.slice() };
  });
  let current = 1;
  let animation,
    timer,
    playing = false,
    paused = false;

  function render() {
    strip.replaceChildren();
    frames.forEach(({ name }, index) => {
      const button = document.createElement('button');
      const number = document.createElement('b');
      number.textContent = String(index + 1).padStart(2, '0');
      button.append(number, name);
      button.title = 'Ajustes de câmera e profundidade são gravados nesta etapa';
      button.onclick = () => select(index);
      strip.append(button);
    });
    remove.disabled = frames.length === 1;
    mark();
  }

  function mark() {
    status.textContent = `Etapa ${current + 1} de ${frames.length} · ${frames[current].name}`;
    Array.from(strip.children).forEach((button, index) => {
      button.classList.toggle('active', index === current);
      button.setAttribute('aria-pressed', String(index === current));
    });
    const selected = strip.children[current];
    const offset = selected.getBoundingClientRect().left - strip.getBoundingClientRect().left;
    if (offset < 0 || offset + selected.offsetWidth > strip.clientWidth)
      strip.scrollLeft += offset - (strip.clientWidth - selected.offsetWidth) / 2;
  }

  function stop() {
    cancelAnimationFrame(animation);
    clearTimeout(timer);
    playing = paused = false;
    play.textContent = '▶　Reproduzir';
  }

  function show(index) {
    current = index;
    mark();
    const start = performance.now();
    const advance = cueTransition(frames[index]);
    const from = api.read().slice();
    const to = frames[index].values;
    const instant = matchMedia('(prefers-reduced-motion: reduce)').matches;
    function tick(now) {
      const t = instant ? 1 : Math.max(0, Math.min(1, (now - start) / 1050));
      advance(t);
      api.apply(interpolateView(from, to, t * t * (3 - 2 * t)));
      if (t < 1) animation = requestAnimationFrame(tick);
      else if (playing)
        timer = setTimeout(() => {
          if (index + 1 === frames.length) stop();
          else show(index + 1);
        }, 1150);
    }
    tick(start);
  }

  function select(index) {
    stop();
    api.before();
    show(index);
  }

  play.onclick = () => {
    if (playing) {
      stop();
      paused = true;
      play.textContent = '▶　Continuar';
      return;
    }
    const index = paused ? current : 0;
    stop();
    api.before();
    playing = true;
    play.textContent = 'Ⅱ　Pausar';
    show(index);
  };
  add.onclick = () => {
    stop();
    api.before();
    const values = api.read().slice();
    frames.splice(++current, 0, { name: 'Vista', values, initial: values.slice(), times: captureTimes() });
    api.commit();
    render();
    strip.children[current].focus({ preventScroll: true });
  };
  remove.onclick = () => {
    if (frames.length === 1) return;
    stop();
    api.before();
    frames.splice(current, 1);
    current = Math.min(current, frames.length - 1);
    api.commit();
    render();
    show(current);
  };
  window.addEventListener('keydown', (event) => {
    if (
      event.defaultPrevented ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      event.target.closest('input,textarea,select,[contenteditable],dialog')
    )
      return;
    const direction = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    select((current + direction + frames.length) % frames.length);
    if (strip.contains(event.target)) strip.children[current].focus({ preventScroll: true });
  });

  function adjustLayers(index, count, ...depth) {
    stop();
    for (const frame of frames) {
      frame.values.splice(4 + index, count, ...depth);
      frame.initial.splice(4 + index, count, ...depth);
    }
  }

  render();
  return {
    stop,
    appearance(o) {
      const frame = frames[current];
      frame.appearances ??= {};
      frame.appearances[o.id] = visualValues(o);
      api.commit();
    },
    cue() {
      frames[current].times = captureTimes();
      api.commit();
    },

    update() {
      stop();
      frames[current].values = api.read().slice();
    },
    reset() {
      frames[current].values = frames[current].initial.slice();
      api.commit();
      select(current);
    },
    insertLayer(index) {
      adjustLayers(index, 0, 0);
    },
    removeLayer(index) {
      adjustLayers(index, 1);
    },
    exportData() {
      return structuredClone({ frames, current });
    },
    restore(data) {
      stop();
      ({ frames, current } = structuredClone(data));
      render();
      cueTransition(frames[current])(1);
      api.apply(frames[current].values.slice());
    },
  };
}

export { createSteps };
