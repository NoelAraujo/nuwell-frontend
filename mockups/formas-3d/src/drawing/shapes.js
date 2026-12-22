// Cada forma usa uma caixa em coordenadas locais da camada (400 × 400).
const Drawing = (() => {
  const escape = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  const clamp = (n, max = 400) => Math.max(0, Math.min(max, n));
  const corners = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  function shape(item, index, editing) {
    const { type, color, x, y, w, h } = item;
    let body;
    switch (type) {
      case 'rect':
        body = `<rect width="${w}" height="${h}"/>`;
        break;
      case 'circle':
        body = `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2}" ry="${h / 2}"/>`;
        break;
      case 'triangle':
        body = `<polygon points="${w / 2},0 ${w},${h} 0,${h}"/>`;
        break;
      case 'pen': {
        const points = item.points.map(([u, v]) => [u * w, v * h].join(',')).join(' ');
        body = `<polyline points="${points}" fill="none" stroke="${escape(color)}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
        break;
      }
      case 'text':
        body = `<text y="${h * 0.8}" font-size="${h * 0.85}" font-weight="600" textLength="${w}" lengthAdjust="spacingAndGlyphs">${escape(item.text)}</text>`;
        break;
      default:
        return '';
    }
    if (item.warp && type !== 'text') {
      const vertices =
        type === 'rect'
          ? [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
            ]
          : type === 'triangle'
            ? [
                [0.5, 0],
                [1, 1],
                [0, 1],
              ]
            : item.points;
      const pts = Array.from({ length: 121 }, (_, i) => {
        const t = (i * Math.PI) / 60,
          z = item.seed || 0;
        let a = 0.5 + 0.5 * Math.cos(t),
          b = 0.5 + 0.5 * Math.sin(t);
        if (vertices) {
          const u = (i / 120) * (type === 'pen' ? vertices.length - 1 : vertices.length);
          const n = Math.floor(u),
            p = vertices[n % vertices.length],
            q = vertices[(n + 1) % vertices.length];
          a = p[0] + (q[0] - p[0]) * (u - n);
          b = p[1] + (q[1] - p[1]) * (u - n);
        }
        const f =
          1 +
          0.0032 *
            item.warp *
            (0.55 * Math.sin(3 * t + z * 7.3) + 0.35 * Math.sin(5 * t + z * 3.1) + 0.25 * Math.sin(2 * t + z * 11.7));
        return [w * (0.5 + (a - 0.5) * f), h * (0.5 + (b - 0.5) * f)].join(',');
      }).join(' ');
      body =
        type === 'pen'
          ? `<polyline points="${pts}" stroke="${escape(color)}" stroke-width="4" fill="none"/>`
          : `<polygon points="${pts}"/>`;
    }
    return `<g style="filter:blur(${item.soft || 0}px);opacity:${(item.alpha ?? 100) / 100}" ${editing ? 'data-item="' + index + '"' : ''} transform="translate(${x} ${y})" fill="${escape(color)}">${body}</g>`;
  }

  function render(items, selectedId, editing) {
    const art = items.map((item, i) => shape(item, i, editing)).join('');
    const selected = editing && items.find((i) => i.id === selectedId);
    if (!selected) return art;
    const { x, y, w, h } = selected;
    return (
      art +
      `<g stroke="#573fe1" stroke-width="1.5" fill="white">
      <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" pointer-events="none"/>
      ${corners.map(([u, v], i) => `<circle data-handle="${i}" cx="${x + u * w}" cy="${y + v * h}" r="5" style="cursor:${u === v ? 'nwse' : 'nesw'}-resize"/>`).join('')}
    </g>`
    );
  }

  function bind(svg, api) {
    let drag;
    svg.style.touchAction = 'none';
    function point(event) {
      const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
      return [clamp(p.x), clamp(p.y)];
    }
    svg.addEventListener('pointerdown', (event) => {
      if (drag || event.button !== 0) return;
      const { items, selectedId, tool, color } = api.get();
      if (tool === 'none') return;
      event.stopPropagation();
      const [x, y] = point(event);
      let index = items.length;
      let item = { id: crypto.randomUUID(), color, type: tool, x, y, w: 1, h: 1 };
      const handle = corners[event.target.dataset.handle];
      if (tool === 'select') {
        index = handle
          ? items.findIndex((i) => i.id === selectedId)
          : Number(event.target.closest('[data-item]')?.dataset.item);
        item = items[index];
        if (!item) return api.change(items, null, true);
      } else if (tool === 'text') {
        const text = prompt('Texto da camada')?.trim();
        if (!text) return;
        const w = clamp(text.length * 12, 350);
        api.change([...items, { ...item, text, w, h: 24, x: clamp(x, 400 - w), y: clamp(y, 376) }], item.id, true);
        return;
      }
      svg.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, items, index, item, x, y, tool, handle, points: [[x, y]] };
      if (tool === 'select') api.change(items, item.id, false);
    });
    function update(event, final) {
      if (!drag || drag.id !== event.pointerId) return;
      const { items, item, index, x, y, tool, handle, points } = drag;
      const [a, b] = point(event);
      const next = { ...item };
      if (tool === 'select') {
        if (handle) {
          const [u, v] = handle;
          const fixedX = item.x + (1 - u) * item.w;
          const fixedY = item.y + (1 - v) * item.h;
          next.w = Math.min(u ? 400 - fixedX : fixedX, Math.max(6, (a - fixedX) * (u ? 1 : -1)));
          next.h = Math.min(v ? 400 - fixedY : fixedY, Math.max(6, (b - fixedY) * (v ? 1 : -1)));
          next.x = fixedX - (1 - u) * next.w;
          next.y = fixedY - (1 - v) * next.h;
        } else {
          next.x = clamp(item.x + a - x, 400 - item.w);
          next.y = clamp(item.y + b - y, 400 - item.h);
        }
      } else if (tool === 'pen') {
        points.push([a, b]);
        const xs = points.map((p) => p[0]),
          ys = points.map((p) => p[1]);
        next.x = Math.min(...xs, 399);
        next.y = Math.min(...ys, 399);
        next.w = Math.max(1, Math.max(...xs) - next.x);
        next.h = Math.max(1, Math.max(...ys) - next.y);
        next.points = points.map(([u, v]) => [(u - next.x) / next.w, (v - next.y) / next.h]);
      } else {
        const click = Math.hypot(a - x, b - y) < 4;
        next.w = click ? 72 : Math.max(5, Math.abs(a - x));
        next.h = click ? 72 : Math.max(5, Math.abs(b - y));
        next.x = clamp(click ? x - 36 : Math.min(a, x), 400 - next.w);
        next.y = clamp(click ? y - 36 : Math.min(b, y), 400 - next.h);
      }
      const result = items.slice();
      result[index] = next;
      if (final) drag = null;
      api.change(result, item.id, final);
    }
    svg.addEventListener('pointermove', (event) => update(event, false));
    svg.addEventListener('pointerup', (event) => update(event, true));
    svg.addEventListener('lostpointercapture', (event) => {
      if (drag?.id !== event.pointerId) return;
      const { items } = drag;
      drag = null;
      api.change(items, null, true);
    });
    svg.addEventListener('dblclick', (event) => {
      const { items, tool } = api.get();
      const item = items[event.target.closest('[data-item]')?.dataset.item];
      if (tool !== 'select' || item?.type !== 'text') return;
      const text = prompt('Editar texto', item.text)?.trim();
      if (text)
        api.change(
          items.map((i) => (i === item ? { ...i, text } : i)),
          item.id,
          true,
        );
    });
  }
  return { render, bind };
})();

export { Drawing };
