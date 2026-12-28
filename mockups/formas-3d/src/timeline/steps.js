import { captureTimes, cueTransition, visualValues } from './cues.js';
import { icon } from '../core/icons.js';
import { editor } from '../core/state.js';
import { interpolateView } from '../viewport/orbit.js';

function createSteps(api) {
  const footer = document.querySelector('footer');
  const play = document.getElementById('play');
  const status = document.getElementById('status');
  footer.classList.add('timeline');
  footer.insertAdjacentHTML(
    'beforeend',
    `<div class="strip" role="group" aria-label="Etapas da apresentação"></div>
    <div class="actions">
      <label class="speed" title="Tempo da animação entre etapas">Transição
        <select id="stepDuration" aria-label="Duração da transição">
          <option value="400">0,4 s</option>
          <option value="1050" selected>1,0 s</option>
          <option value="1800">1,8 s</option>
          <option value="3000">3,0 s</option>
          <option value="5000">5,0 s</option>
        </select>
      </label>
      <button class="quiet" title="Guardar a vista atual como nova etapa">${icon('plus')}Etapa</button>
      <button class="quiet square" aria-label="Excluir etapa" title="Excluir a etapa atual">${icon('trash')}</button>
    </div>`,
  );
  const strip = footer.querySelector('.strip');
  const durationSelect = footer.querySelector('#stepDuration');
  const [add, remove] = footer.querySelectorAll('.actions button');
  let duration = 1050;
  durationSelect.onchange = () => {
    duration = +durationSelect.value || 1050;
    api.commit();
  };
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
      number.textContent = index + 1;
      button.append(number, name);
      button.title = 'A câmera e a profundidade ficam gravadas na etapa. Duplo clique renomeia';
      button.onclick = () => select(index);
      button.ondblclick = () => rename(index);
      button.onkeydown = (event) => {
        if (event.key === 'F2') rename(index);
      };
      strip.append(button);
    });
    remove.disabled = frames.length === 1;
    mark();
  }

  function rename(index) {
    const input = document.createElement('input');
    input.value = frames[index].name;
    input.maxLength = 28;
    input.setAttribute('aria-label', 'Nome da etapa');
    strip.children[index].replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const name = input.value.trim();
      const changed = save && name && name !== frames[index]?.name;
      if (changed) frames[index].name = name;
      render();
      if (changed) api.commit();
    };
    input.onblur = () => finish(true);
    input.onkeydown = (event) => {
      event.stopPropagation();
      if (!['Enter', 'Escape'].includes(event.key)) return;
      event.preventDefault();
      finish(event.key === 'Enter');
      strip.children[index]?.focus({ preventScroll: true });
    };
  }

  function phaseSvg(phase) {
    const inPhase = phase === 'in';
    // Duas ondas (braço 1 azul, braço 2 laranja) + resultante (verde em fase / vermelho cancelada).
    const w1 = 'M3 20 Q18 5 33 20 T63 20 T93 20 T123 20';
    const w2 = inPhase ? 'M3 22 Q18 7 33 22 T63 22 T93 22 T123 22' : 'M3 20 Q18 35 33 20 T63 20 T93 20 T123 20';
    const res = inPhase ? 'M3 20 Q18 1 33 20 T63 20 T93 20 T123 20' : 'M3 20 L123 20';
    const color = inPhase ? '#1d9a68' : '#e0433f';
    const label = inPhase ? 'Em fase (soma)' : 'Fora de fase (π)';
    return `<div class="noteWave"><svg width="126" height="40" viewBox="0 0 126 40" aria-hidden="true">
      <path d="${w1}" fill="none" stroke="#3659d6" stroke-width="1.8" stroke-dasharray="4 2.5"/>
      <path d="${w2}" fill="none" stroke="#ee7d2b" stroke-width="1.8"/>
      <path d="${res}" fill="none" stroke="${color}" stroke-width="2.8"/>
    </svg><small>${label}</small></div>`;
  }

  function mark() {
    editor.stepIndex = current;
    const frame = frames[current];
    status.textContent = `Etapa ${current + 1} de ${frames.length} · ${frame.name}`;
    editor.engine?.setFocus?.(frame.focus || null);
    const noteEl = document.getElementById('stepNote');
    if (noteEl) {
      noteEl.hidden = !frame.note;
      if (frame.note) {
        noteEl.innerHTML = '';
        const head = document.createElement('div');
        head.className = 'noteHead';
        const b = document.createElement('b');
        b.textContent = frame.name;
        head.append(b);
        if (frame.badge) {
          const badge = document.createElement('span');
          badge.className = 'noteBadge';
          badge.textContent = frame.badge;
          head.append(badge);
        }
        const body = document.createElement('div');
        body.className = 'noteBody';
        const p = document.createElement('span');
        p.textContent = frame.note;
        body.append(p);
        if (frame.phase) body.insertAdjacentHTML('beforeend', phaseSvg(frame.phase));
        noteEl.append(head, body);
      }
    }
    Array.from(strip.children).forEach((button, index) => {
      button.classList.toggle('active', index === current);
      button.setAttribute('aria-pressed', String(index === current));
    });
    const selected = strip.children[current];
    const offset = selected.getBoundingClientRect().left - strip.getBoundingClientRect().left;
    if (offset < 0 || offset + selected.offsetWidth > strip.clientWidth)
      strip.scrollLeft += offset - (strip.clientWidth - selected.offsetWidth) / 2;
  }

  function label(name, text) {
    play.innerHTML = `${icon(name)}<span>${text}</span>`;
  }

  function stop() {
    cancelAnimationFrame(animation);
    clearTimeout(timer);
    playing = paused = false;
    label('play', 'Reproduzir');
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
      const t = instant ? 1 : Math.max(0, Math.min(1, (now - start) / duration));
      advance(t);
      api.apply(interpolateView(from, to, t * t * (3 - 2 * t)));
      if (t < 1) animation = requestAnimationFrame(tick);
      else if (playing)
        timer = setTimeout(
          () => {
            if (index + 1 === frames.length) stop();
            else show(index + 1);
          },
          Math.max(1150, duration),
        );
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
      label('play', 'Continuar');
      return;
    }
    const index = paused ? current : 0;
    stop();
    api.before();
    playing = true;
    label('pause', 'Pausar');
    show(index);
  };
  add.onclick = () => {
    stop();
    api.before();
    const values = api.read().slice();
    frames.splice(++current, 0, {
      name: 'Vista',
      values,
      initial: values.slice(),
      times: captureTimes(),
      params: structuredClone(frames[current - 1].params),
    });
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
      event.target.closest(
        'input,textarea,select,[contenteditable],summary,[role=tree],[role=treeitem],[role=tab],[role=menu],#outline,.sheet',
      )
    )
      return;
    const direction = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    // Com um objeto selecionado as setas o movem, a menos que o foco esteja nas etapas.
    if (!direction || (api.busy() && !strip.contains(event.target))) return;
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
    go: select,
    appearance(o) {
      const frame = frames[current];
      frame.appearances ??= {};
      frame.appearances[o.id] = visualValues(o);
      api.commit();
    },
    /** Grava os parâmetros de uma peça do catálogo na etapa atual. */
    params(o) {
      frames[current].params = { ...frames[current].params, [o.id]: { ...o.params } };
      api.commit();
    },
    /** Se a etapa já define a peça, ela acompanha os ajustes. */
    followParams(o) {
      stop();
      if (frames[current].params?.[o.id]) frames[current].params[o.id] = { ...o.params };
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
      return structuredClone({ frames, current, duration });
    },
    restore(data) {
      stop();
      ({ frames, current } = structuredClone(data));
      duration = data.duration || 1050;
      if (durationSelect) durationSelect.value = String(duration);
      render();
      cueTransition(frames[current])(1);
      api.apply(frames[current].values.slice());
    },
  };
}

export { createSteps };
