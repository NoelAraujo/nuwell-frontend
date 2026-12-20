"use strict";
var Formas3D = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key2 of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key2) && key2 !== except)
          __defProp(to, key2, { get: () => from[key2], enumerable: !(desc = __getOwnPropDesc(from, key2)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/main.js
  var main_exports = {};
  __export(main_exports, {
    $: () => $,
    activeLayer: () => activeLayer,
    chosenSolids: () => chosenSolids,
    editor: () => editor,
    laserSource: () => laserSource,
    orientation: () => orientation,
    parseGraph: () => parseGraph,
    player: () => player,
    renderEditor: () => renderEditor,
    sampleAt: () => sampleAt,
    selectedSolid: () => selectedSolid,
    stage: () => stage,
    vec: () => vec
  });

  // src/core/dom.js
  var $ = (id) => document.getElementById(id);
  var stage = $("stage");
  var controls = ["gap", "yaw", "tilt", "zoom", "depth"].map($);
  var views = [...document.querySelectorAll("nav button")];

  // src/core/state.js
  var createLayer = (name) => ({ uid: crypto.randomUUID(), name, items: [], visible: true, base: false });
  var editor = {
    layers: ["Superf\xEDcie", "Aqu\xEDfero", "Rocha"].map((name, map) => ({ ...createLayer(name), map, base: true })),
    layerIndex: 0,
    editing: false,
    tool: "select",
    shapeId: null,
    view: [165, -36, 61, 100, 0, 0, 0],
    cameraProjection: null,
    solidId: null,
    panel: "style",
    drag: null,
    partIndex: -1,
    engine: null,
    timeline: null
  };
  editor.layers[0].items = [
    [72, 217],
    [292, 108]
  ].map(([x, y], i) => ({ type: "circle", id: "pin" + i, color: "#ff5927", x: x - 12, y: y - 12, w: 24, h: 24 }));
  var activeLayer = () => editor.layers[editor.layerIndex];
  var selectedShape = () => activeLayer().items.find((i) => i.id === editor.shapeId);

  // src/flows/current.js
  function drawWater(ctx, tools, a, b, t, r, c, density, scale, angle) {
    const { dot, glow, oval } = tools;
    const { sin, cos, PI, abs, sqrt } = Math;
    const [x, y] = a, [bx, by] = b, dx = bx - x, dy = by - y;
    const flat = Math.max(0.13, cos(angle)), foam = "#ebffff";
    const height = Math.hypot(dx, dy);
    const sign = dy < 0 ? -1 : 1;
    function ripple(cx, cy, radius, alpha) {
      ctx.beginPath();
      for (let i = 0; i <= 70; i++) {
        const theta = i * PI / 35;
        const rr = radius * (1 + 0.033 * cos(theta * 8 + t * 3) + 0.019 * sin(theta * 15 - t * 7));
        ctx.lineTo(cx + cos(theta) * rr, cy + flat * sin(theta) * rr);
      }
      ctx.lineWidth = 1.4 * scale;
      ctx.strokeStyle = foam;
      ctx.globalAlpha = alpha;
      ctx.stroke();
    }
    oval(bx, by, 1.64 * r, 1.64 * r * flat, c, 0.52);
    for (let i = 0; i < 4; i++) {
      const p = (t * 0.54 + i * 0.25) % 1;
      ripple(bx, by, r * (0.88 + p * 1.18), 0.69 * (1 - p));
    }
    if (height > 3) {
      let ribbon2 = function(from, to, lo, hi, paint, alpha, steps) {
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) ctx.lineTo(...point(from + (to - from) * i / steps, lo));
        for (let i = steps; i >= 0; i--) ctx.lineTo(...point(from + (to - from) * i / steps, hi));
        ctx.fillStyle = paint;
        ctx.globalAlpha = alpha;
        ctx.fill();
      };
      var ribbon = ribbon2;
      const lip = Math.min(r * flat * 0.8, height * 0.18);
      oval(x, y, r * 0.85, lip, c, 0.72);
      ripple(x, y, r * 0.78, 0.54);
      const base = ctx.createLinearGradient(x, y, bx, by);
      for (const [p, color] of [
        [0, "#b2fff7"],
        [0.1, c],
        [0.53, c],
        [0.88, "#7ce2f9"],
        [1, foam]
      ])
        base.addColorStop(p, color);
      const point = (p, f) => {
        const fall = p * (0.24 + 0.76 * p);
        const wave = sin(12 * p - 6 * t + f * 5) + 0.48 * sin(28 * p - 10 * t + f * 12);
        const width = 0.78 - 0.21 * sin(p * PI) + 0.31 * p * p + 0.05 * wave;
        const xx = x + dx * p + r * (width * f + (0.017 + 0.053 * p) * wave + 0.04 * sin(p * 8 + f * 3));
        const yy = y + dy * fall + sign * lip * sqrt(Math.max(0, 1 - f * f)) * (1 - p) ** 3;
        return [xx, yy];
      };
      ribbon2(0, 1, -0.93, 0.9, base, 0.86, 38);
      for (let j = 0; j < 33; j++) {
        const f = j / 16 - 1, seed = seeds[j];
        const p = (t * 0.85 + seed) % 1;
        ribbon2(
          0,
          1,
          f,
          f + 0.04 + 0.07 * seed,
          seed < 0.3 ? "#084f8f" : seed > 0.8 ? "#b7fbff" : base,
          0.26 + 0.27 * seed,
          28
        );
        ribbon2(0, 0.05 + 0.23 * p, f, f + 0.054, foam, 0.44 * (1 - p), 8);
      }
      ctx.lineCap = "round";
      for (let i = 0; i < 165 * density; i++) {
        const f = 2.13 * seeds[300 + i] - 1.06;
        const p = (t * (0.78 + seeds[i] * 0.62) + seeds[i + 600]) % 1;
        const tail = 0.024 + 0.23 * seeds[i + 900];
        ctx.beginPath();
        for (let j = 0; j <= 6; j++) ctx.lineTo(...point(Math.max(0, p - tail * j / 6), f));
        ctx.lineWidth = scale * (0.45 + seeds[i] * 2);
        ctx.globalAlpha = (0.21 + 0.53 * seeds[i + 1100]) * sin(PI * p);
        ctx.strokeStyle = foam;
        ctx.stroke();
      }
      for (let i = 0; i < 68 * density; i++) {
        const p = (t * (0.64 + 0.48 * seeds[i]) + seeds[450 + i]) % 1;
        const [u, v] = point(p, (i % 2 ? -1 : 1) * (1 + 0.42 * p * seeds[700 + i]));
        dot(u, v, scale * (0.6 + seeds[i] * 1.25), foam, sin(PI * p) * 0.86);
      }
    }
    for (let i = 0; i < 32; i++) {
      const p = (t * 0.56 + seeds[530 + i]) % 1;
      const u = bx + (seeds[i] - 0.5) * r * (2 + 1.3 * p);
      const v = by - sign * r * p * (0.45 + 0.43 * seeds[370 + i]);
      glow(u, v, r * (0.3 + 0.55 * p), foam, 0.39 * (1 - p));
    }
    for (let i = 0; i < 175 * density; i++) {
      const p = (t * (1 + seeds[i]) + seeds[540 + i]) % 1;
      const theta = 6.283 * seeds[830 + i], speed = seeds[400 + i];
      const radius = r * (0.55 + speed * p * 1.05);
      const u = bx + radius * cos(theta);
      const v = by + radius * flat * sin(theta) * 0.68 - sign * r * (p - p * p) * 2.48 * speed;
      dot(u, v, scale * (0.7 + 3.1 * (1 - p) ** 2), i % 5 ? foam : "#9aefff", 0.96 * (1 - p));
    }
  }
  function drawPath(ctx, tools, a, b, t, r, c, density) {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    const bend = r * 2;
    const at = (p) => [
      a[0] + dx * p + dy / len * bend * p * (1 - p) * 4,
      a[1] + dy * p - dx / len * bend * p * (1 - p) * 4
    ];
    const pts = Array.from({ length: 65 }, (_, i) => at(i / 64));
    tools.line(pts, "#ffffff", 5, 0.74);
    tools.line(pts, c, 2, 0.87);
    for (const p of [a, b]) {
      tools.dot(...p, 7, "white");
      tools.dot(...p, 4, c);
    }
    const n = Math.max(1, Math.round(density * 4));
    for (let i = 0; i < n; i++) {
      const p = (t * 0.37 + i / n) % 1;
      const [x, y] = at(p), [u, v] = at(p - 0.015);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(y - v, x - u));
      tools.line(
        [
          [-7, -5],
          [0, 0],
          [-7, 5]
        ],
        c,
        3.6,
        1
      );
      ctx.restore();
    }
  }

  // src/flows/magic.js
  function presetMagic() {
    const names = ["Lua", "Gigante azul", "Sol"];
    const stack = names.map((name, i) => ({
      ...createLayer(name),
      scene: "Sistema planet\xE1rio",
      star: ["moon", "planet", "sun"][i],
      size: [55, 100, 80][i],
      speed: 4,
      effect: i === 2 ? "embers" : "orbit",
      ink: i === 1 ? "#77dcff" : "#ff9963"
    }));
    stack[1].target = stack[0].uid;
    stack[2].target = stack[1].uid;
    const frames = [
      [175, 0, 76, 100],
      [145, -40, 48, 112],
      [202, 35, 85, 100]
    ].map((v, i) => {
      const values = v.concat([0, 0, 0]);
      return { name: ["Vis\xE3o geral", "Aproxima\xE7\xE3o", "Alinhamento"][i], values, initial: values };
    });
    editor.editing = false;
    restore(JSON.stringify({ layers: stack, index: 1, steps: { frames, current: 0 } }));
    tab(true);
    commit();
  }
  var magicFrame;
  function magicScene(flows, nodes, scale, angle) {
    cancelAnimationFrame(magicFrame);
    const canvas = $("magic"), ctx = canvas.getContext("2d");
    const night = nodes.some(({ l }) => l.star);
    stage.classList.toggle("night", night);
    const w = stage.clientWidth, h = stage.clientHeight, dpr = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { sin, cos, PI } = Math, tau = PI * 2;
    const reduced = matchMedia("(prefers-reduced-motion:reduce)").matches;
    function dot(x, y, r, c, alpha = 1) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, tau);
      ctx.fill();
    }
    function glow(x, y, r, c, a) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, c);
      g.addColorStop(1, c + "00");
      dot(x, y, r, g, a);
    }
    function line(points, c, width, alpha) {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = c;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (const [x, y] of points) ctx.lineTo(x, y);
      ctx.stroke();
    }
    function ring(x, y, r, c, a, slope = 0) {
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.18 + 0.55 * cos(angle)), slope, 0, tau);
      ctx.globalAlpha = a;
      ctx.strokeStyle = c;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    function body({ l, p: [x, y] }, time) {
      if (!l.star || !l.visible) return;
      const r = scale * widthOf(l) * 67;
      const c = { sun: "#ff9d40", moon: "#d5d9ef", planet: "#58caff" }[l.star];
      if (c) {
        glow(x, y, r * 1.8, c, 0.55);
        const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.42, 0, x, y, r);
        g.addColorStop(0, l.star === "sun" ? "#fff8b0" : "#ffffff");
        g.addColorStop(0.5, c);
        g.addColorStop(0.94, l.star === "sun" ? "#f04b17" : "#15184b");
        g.addColorStop(1, c);
        dot(x, y, r, g);
        ctx.save();
        ctx.clip();
        for (let k = 0; k < 24; k++) {
          const v = (k / 12 - 1) * r;
          line(
            Array.from({ length: 32 }, (_, j) => [
              x - r + j * r / 15,
              y + v + sin(j * 0.25 + k * 0.18 + time * 0.25) * r * 0.11
            ]),
            k % 2 ? c : "#ffffff",
            r * 0.043,
            0.14
          );
        }
        ctx.restore();
        if (l.star === "planet")
          for (let k = 0; k < 9; k++) ring(x, y, r * (1.33 + k * 0.059), "#abddff", 0.52 - k * 0.045, -0.23);
      }
    }
    const draw = makeEmitter(ctx, { dot, glow, line, ring }, scale, angle);
    function paint(ms) {
      ctx.clearRect(0, 0, w, h);
      const t = reduced ? 1.8 : ms / 1e3;
      if (night)
        for (let k = 1; k < 320; k++) {
          const x = k * 0.618034 % 1 * w, y = k * k * 0.754877 % 1 * h;
          dot(x, y, k % 14 ? 0.8 : 1.65, "#e5e4ff", 0.52 + 0.36 * sin(k + t));
        }
      for (const f of flows) {
        draw(f.l, f.a, f.b, t);
        if (f.l.both) draw(f.l, f.b, f.a, t);
      }
      nodes.forEach((n) => body(n, t));
      if (!reduced && (flows.length || night) && !editor.editing) magicFrame = requestAnimationFrame(paint);
    }
    paint(performance.now());
  }
  var seeds = Array.from({ length: 2048 }, (_, i) => Math.abs(Math.sin(i * 121.345 + 2) * 12841.67) % 1);
  function makeEmitter(ctx, { dot, glow, line, ring }, scale, angle) {
    const { sin, cos, PI } = Math, tau = PI * 2;
    function oval(x, y, w, h, c, alpha) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.ellipse(x, y, w, h, 0, 0, tau);
      ctx.fill();
    }
    const tools = { dot, glow, oval, line };
    function waterfall(a, b, t, r, c, density) {
      drawWater(ctx, tools, a, b, t, r, c, density, scale, angle);
    }
    return function emit(l, a, b, time) {
      const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
      const t = time * (l.speed || 5) / 5, c = l.ink || defaults.ink, r = Math.max(2, scale * (l.spread ?? 75) * 0.55);
      const density = (l.density ?? 90) / 100, effect = l.effect || defaults.effect;
      if (effect === "water") {
        if (Math.abs(dy) >= Math.abs(dx) * 0.55) return waterfall(a, b, t, r, c, density);
        ctx.save();
        ctx.translate(...a);
        ctx.rotate(Math.atan2(dy, dx) - PI / 2);
        waterfall([0, 0], [0, length], t, r, c, density);
        ctx.restore();
        return;
      }
      if (length < 5) return;
      if (effect === "path") return drawPath(ctx, tools, a, b, t, r, c, density);
      const count = Math.ceil(
        density * ({ orbit: 6, rain: 115, bubbles: 38, embers: 96, vortex: 154, pulse: 4, dots: 60 }[effect] || 60)
      );
      for (let i = 0; i < count; i++) {
        const f = seeds[i], g = seeds[300 + i], j = seeds[600 + i];
        const p = (t * (0.26 + 0.42 * g) + j) % 1, envelope = sin(PI * p);
        const x = a[0] + p * dx, y = a[1] + p * dy;
        const drift = r * (2 * f - 1), size = scale * (1.4 + g * 3.3);
        if (effect === "orbit") {
          for (let k = 0; k < 28; k++) {
            const q = Math.max(0, p - 4e-3 * k), offset = r * sin(PI * q) * cos(tau * q + i * 4 + t);
            const px = a[0] + dx * q - dy * offset / length, py = a[1] + dy * q + dx * offset / length;
            dot(px, py, size * (1 - k / 28), c, envelope * (1 - k / 28));
            if (!k) {
              glow(px, py, 16 * scale, c, envelope);
              dot(px, py, size * 0.55, "#fff", envelope);
            }
          }
        } else if (effect === "rain") {
          const xx = x + drift * 1.6, yy = y + r * 0.26 * cos(i);
          line(
            [
              [xx, yy],
              [xx + dx * 0.035, yy + dy * 0.035]
            ],
            c,
            1.6 * scale,
            0.8 * envelope
          );
          if (p > 0.8) ring(b[0] + drift * 1.6, b[1] + r * 0.26 * cos(i), r * (p - 0.8), c, 1 - (p - 0.8) * 5);
        } else if (effect === "bubbles") {
          const xx = x + drift * 0.85 + r * 0.17 * sin(i + p * 10), s = size * (1 + 2 * p);
          dot(xx, y, s, c, envelope * 0.27);
          ctx.strokeStyle = c;
          ctx.globalAlpha = envelope;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          dot(xx - s * 0.33, y - s * 0.38, s * 0.23, "white", envelope);
        } else if (effect === "embers") {
          const xx = x + drift * (1 - p * 0.6) + r * 0.19 * sin(i + 9 * p + t);
          glow(xx, y, size * 3.5, c, envelope * 0.67);
          dot(xx, y, size * 0.54, i % 3 ? c : "#ffc85b", envelope);
        } else if (effect === "vortex") {
          const theta = 5 * tau * p + t * 2, rad = r * (0.14 + Math.abs(2 * p - 1)) * (0.8 + 0.2 * f);
          dot(x + rad * cos(theta), y + rad * sin(theta) * 0.31, size * 0.62, c, 0.86);
        } else if (effect === "pulse") {
          const q = (t * 0.45 + i / count) % 1;
          ring(a[0] + q * dx, a[1] + q * dy, r * (0.35 + q * 0.6), c, sin(q * PI));
        } else dot(x + drift * envelope, y + r * 0.28 * cos(i) * envelope, size, c, envelope);
      }
    };
  }

  // src/drawing/shapes.js
  var Drawing = /* @__PURE__ */ (() => {
    const escape = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
    const clamp = (n, max = 400) => Math.max(0, Math.min(max, n));
    const corners = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1]
    ];
    function shape(item, index, editing) {
      const { type, color, x, y, w, h } = item;
      let body;
      switch (type) {
        case "rect":
          body = `<rect width="${w}" height="${h}"/>`;
          break;
        case "circle":
          body = `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2}" ry="${h / 2}"/>`;
          break;
        case "triangle":
          body = `<polygon points="${w / 2},0 ${w},${h} 0,${h}"/>`;
          break;
        case "pen": {
          const points = item.points.map(([u, v]) => [u * w, v * h].join(",")).join(" ");
          body = `<polyline points="${points}" fill="none" stroke="${escape(color)}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
          break;
        }
        case "text":
          body = `<text y="${h * 0.8}" font-size="${h * 0.85}" font-weight="600" textLength="${w}" lengthAdjust="spacingAndGlyphs">${escape(item.text)}</text>`;
          break;
        default:
          return "";
      }
      if (item.warp && type !== "text") {
        const vertices = type === "rect" ? [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1]
        ] : type === "triangle" ? [
          [0.5, 0],
          [1, 1],
          [0, 1]
        ] : item.points;
        const pts = Array.from({ length: 121 }, (_, i) => {
          const t = i * Math.PI / 60, z = item.seed || 0;
          let a = 0.5 + 0.5 * Math.cos(t), b = 0.5 + 0.5 * Math.sin(t);
          if (vertices) {
            const u = i / 120 * (type === "pen" ? vertices.length - 1 : vertices.length);
            const n = Math.floor(u), p = vertices[n % vertices.length], q = vertices[(n + 1) % vertices.length];
            a = p[0] + (q[0] - p[0]) * (u - n);
            b = p[1] + (q[1] - p[1]) * (u - n);
          }
          const f = 1 + 32e-4 * item.warp * (0.55 * Math.sin(3 * t + z * 7.3) + 0.35 * Math.sin(5 * t + z * 3.1) + 0.25 * Math.sin(2 * t + z * 11.7));
          return [w * (0.5 + (a - 0.5) * f), h * (0.5 + (b - 0.5) * f)].join(",");
        }).join(" ");
        body = type === "pen" ? `<polyline points="${pts}" stroke="${escape(color)}" stroke-width="4" fill="none"/>` : `<polygon points="${pts}"/>`;
      }
      return `<g style="filter:blur(${item.soft || 0}px);opacity:${(item.alpha ?? 100) / 100}" ${editing ? 'data-item="' + index + '"' : ""} transform="translate(${x} ${y})" fill="${escape(color)}">${body}</g>`;
    }
    function render(items, selectedId, editing) {
      const art2 = items.map((item, i) => shape(item, i, editing)).join("");
      const selected = editing && items.find((i) => i.id === selectedId);
      if (!selected) return art2;
      const { x, y, w, h } = selected;
      return art2 + `<g stroke="#573fe1" stroke-width="1.5" fill="white">
      <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" pointer-events="none"/>
      ${corners.map(([u, v], i) => `<circle data-handle="${i}" cx="${x + u * w}" cy="${y + v * h}" r="5" style="cursor:${u === v ? "nwse" : "nesw"}-resize"/>`).join("")}
    </g>`;
    }
    function bind(svg2, api) {
      let drag;
      svg2.style.touchAction = "none";
      function point(event) {
        const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg2.getScreenCTM().inverse());
        return [clamp(p.x), clamp(p.y)];
      }
      svg2.addEventListener("pointerdown", (event) => {
        if (drag || event.button !== 0) return;
        const { items, selectedId, tool, color } = api.get();
        if (tool === "none") return;
        event.stopPropagation();
        const [x, y] = point(event);
        let index = items.length;
        let item = { id: crypto.randomUUID(), color, type: tool, x, y, w: 1, h: 1 };
        const handle = corners[event.target.dataset.handle];
        if (tool === "select") {
          index = handle ? items.findIndex((i) => i.id === selectedId) : Number(event.target.closest("[data-item]")?.dataset.item);
          item = items[index];
          if (!item) return api.change(items, null, true);
        } else if (tool === "text") {
          const text = prompt("Texto da camada")?.trim();
          if (!text) return;
          const w = clamp(text.length * 12, 350);
          api.change([...items, { ...item, text, w, h: 24, x: clamp(x, 400 - w), y: clamp(y, 376) }], item.id, true);
          return;
        }
        svg2.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, items, index, item, x, y, tool, handle, points: [[x, y]] };
        if (tool === "select") api.change(items, item.id, false);
      });
      function update(event, final) {
        if (!drag || drag.id !== event.pointerId) return;
        const { items, item, index, x, y, tool, handle, points } = drag;
        const [a, b] = point(event);
        const next = { ...item };
        if (tool === "select") {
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
        } else if (tool === "pen") {
          points.push([a, b]);
          const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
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
      svg2.addEventListener("pointermove", (event) => update(event, false));
      svg2.addEventListener("pointerup", (event) => update(event, true));
      svg2.addEventListener("lostpointercapture", (event) => {
        if (drag?.id !== event.pointerId) return;
        const { items } = drag;
        drag = null;
        api.change(items, null, true);
      });
      svg2.addEventListener("dblclick", (event) => {
        const { items, tool } = api.get();
        const item = items[event.target.closest("[data-item]")?.dataset.item];
        if (tool !== "select" || item?.type !== "text") return;
        const text = prompt("Editar texto", item.text)?.trim();
        if (text)
          api.change(
            items.map((i) => i === item ? { ...i, text } : i),
            item.id,
            true
          );
      });
    }
    return { render, bind };
  })();

  // src/viewport/three.js
  var lib3 = window.lib3;
  var T = lib3.THREE;
  var vec = (...args) => new T.Vector3(...args);

  // src/motion/model.js
  function expression(source, scope = null) {
    const text = "(" + source.replaceAll("^", "**") + ")";
    if (text.length > 400) throw Error("Express\xE3o muito longa.");
    const tree = lib3.parseExpressionAt(text, 0, { ecmaVersion: 2022, preserveParens: true });
    if (tree.end !== text.length) throw Error("Express\xE3o incompleta.");
    const funcs = {
      sinh: Math.sinh,
      cosh: Math.cosh,
      tanh: Math.tanh,
      sin: Math.sin,
      sen: Math.sin,
      cos: Math.cos,
      tan: Math.tan,
      sqrt: Math.sqrt,
      exp: Math.exp,
      abs: Math.abs,
      log: Math.log
    };
    const ops = {
      "+": (a, b) => a + b,
      "-": (a, b) => a - b,
      "*": (a, b) => a * b,
      "/": (a, b) => a / b,
      "**": (a, b) => a ** b
    };
    function parse(n) {
      if (n.type === "ParenthesizedExpression") return parse(n.expression);
      if (n.type === "Literal" && typeof n.value === "number") return () => n.value;
      if (n.type === "Identifier" && scope && Object.hasOwn(scope, n.name)) return () => scope[n.name];
      if (n.type === "Identifier" && n.name === "t") return (t) => t;
      if (n.type === "Identifier" && n.name === "pi") return () => Math.PI;
      if (n.type === "UnaryExpression" && ["-", "+"].includes(n.operator)) {
        const f = parse(n.argument);
        return (t) => n.operator === "-" ? -f(t) : f(t);
      }
      if (n.type === "BinaryExpression" && Object.hasOwn(ops, n.operator)) {
        const a = parse(n.left), b = parse(n.right);
        return (t) => ops[n.operator](a(t), b(t));
      }
      if (n.type === "CallExpression" && Object.hasOwn(funcs, n.callee.name) && n.arguments.length === 1) {
        const f = parse(n.arguments[0]);
        return (t) => funcs[n.callee.name](f(t));
      }
      throw Error("Use n\xFAmeros, t, pi, + \u2212 * / ^ e fun\xE7\xF5es como sin(t).");
    }
    return parse(tree);
  }
  var sessions = /* @__PURE__ */ new WeakMap();
  function player(m) {
    if (!sessions.has(m)) sessions.set(m, { time: m.samples[0][0], playing: false, rate: 1 });
    return sessions.get(m);
  }
  function sampleAt(m, t) {
    const s = m.samples;
    let a = 0, b = s.length - 1;
    while (b - a > 1) {
      const k = a + b >> 1;
      if (s[k][0] > t) b = k;
      else a = k;
    }
    const lerp = (i, j2) => vec(...s[j2].slice(1)).sub(vec(...s[i].slice(1))).divideScalar(s[j2][0] - s[i][0]);
    const p = vec(...s[a].slice(1)).addScaledVector(lerp(a, b), t - s[a][0]);
    const j = Math.max(1, Math.min(s.length - 2, a));
    const acc = s.length === 2 ? vec() : lerp(j, j + 1).sub(lerp(j - 1, j)).multiplyScalar(2 / (s[j + 1][0] - s[j - 1][0]));
    const v = lerp(a, b).addScaledVector(acc, t - (s[a][0] + s[b][0]) / 2);
    return { p, v, acc, a };
  }
  function readTikz(text) {
    const result = lib3.compile(text);
    const paths = [], markers = [];
    for (const e of result.figura.elementos) {
      if (e.oculto) continue;
      if (e.tipo === "traco") {
        for (const part of e.trechos) {
          const pts = part.pontos.slice();
          if (part.fechado) pts.push(pts[0]);
          if (pts.length > 1)
            paths.push({
              pts,
              name: e.nome || "Curva " + (paths.length + 1),
              color: e.cor || { vermelho: "#dc4431", azul: "#326dd7", verde: "#119678" }[e.papel] || "#485677",
              arrow: e.setaFim
            });
        }
      } else if (e.tipo === "esfera" || e.tipo === "ponto" || e.tipo === "texto") {
        markers.push({ point: e.centro || e.pos, r: e.raio, text: e.tex });
      }
    }
    if (!paths.length && !markers.length) throw Error("Nenhum elemento 3D compat\xEDvel.");
    return { paths, markers, warnings: result.avisos.map((a) => a.mensagem).join(" ") };
  }
  function buildMotion(config) {
    const m = { ...config, path: true, trail: true, velocity: true, accel: false, grid: true, paths: [], markers: [] };
    let { method, t0, t1 } = m;
    if (method !== "csv" && (!Number.isFinite(t1 - t0) || t1 <= t0)) throw Error("O fim deve ser posterior ao in\xEDcio.");
    if (method === "formula") {
      const f = m.formulas.map(expression);
      m.samples = Array.from({ length: 401 }, (_, i) => {
        const t = t0 + (t1 - t0) * i / 400;
        return [t, ...f.map((fn) => fn(t))];
      });
    } else if (method === "csv") {
      const rows = m.data.trim().split(/\r?\n/).filter(Boolean);
      if (/^t[,;\s]/i.test(rows[0])) rows.shift();
      m.samples = rows.map(
        (row) => row.trim().split(/\s*[,;]\s*|\s+/).map((x) => x === "" ? NaN : Number(x))
      );
    } else {
      if (method === "tikz") {
        if (config.converted) Object.assign(m, config.converted);
        else Object.assign(m, readTikz(m.data));
        delete m.converted;
      } else m.paths = penPaths();
      const points = m.paths[m.pathIndex]?.pts;
      if (!points && m.markers.length) {
        m.static = true;
        m.samples = [
          [0, ...m.markers[0].point],
          [1, ...m.markers[0].point]
        ];
      } else {
        if (!points) throw Error("Desenhe um tra\xE7o \xE0 m\xE3o livre na camada ou selecione outro caminho.");
        const arc = [0];
        for (let i = 1; i < points.length; i++)
          arc.push(arc.at(-1) + vec(...points[i]).distanceTo(vec(...points[i - 1])));
        m.samples = points.map((p, i) => [t0 + (t1 - t0) * arc[i] / arc.at(-1), ...p]).filter((p, i, a) => !i || p[0] > a[i - 1][0]);
      }
    }
    const s = m.samples;
    if (s.length < 2 || s.length > 6e3 || s.some(
      (p, i) => p.length !== 4 || p.some((v) => !Number.isFinite(v) || Math.abs(v) > 1e7) || i && p[0] <= s[i - 1][0]
    ))
      throw Error("Use de 2 a 6000 amostras finitas em tempo crescente. Formato t,x,y,z.");
    m.t0 = s[0][0];
    m.t1 = s.at(-1)[0];
    return m;
  }
  function penPaths() {
    return activeLayer().items.filter((s) => s.type === "pen").map((s, i) => ({
      name: "Tra\xE7o " + (i + 1),
      pts: s.points.map(([x, y]) => [(s.x + x * s.w) / 40, (400 - s.y - y * s.h) / 40, 0])
    }));
  }

  // src/objects/transfer.js
  function dragSolid(e, el, i, o) {
    e.stopPropagation();
    editor.timeline.stop();
    pickSolid(i, o);
    if (activeLayer().motion?.body === o.id) {
      feedback("Posi\xE7\xE3o controlada pela trajet\xF3ria na aba F\xEDsica", true);
      return;
    }
    const local = (event) => editor.engine.local(event, i, o.lift + o.size3 / 2);
    const start = local(e), x = o.x, y = o.y;
    const limit = (n) => Math.max(-450, Math.min(450, Math.round(n)));
    trackTransfer(
      e,
      el,
      i,
      (event) => {
        const [a, b] = local(event);
        o.x = limit(x + a - start[0]);
        o.y = limit(y + b - start[1]);
        editor.engine.update(editor.cameraProjection);
        syncInspector();
      },
      () => {
        o.x = x;
        o.y = y;
        editor.engine.update(editor.cameraProjection);
        syncInspector();
      }
    );
  }
  function syncMoveBar() {
    const o = selectedSolid();
    $("moveBar").hidden = editor.editing || editor.panel !== "objects" || !o || editor.layers.length < 2;
    if (!$("moveBar").hidden)
      document.querySelector(".hint").textContent = "Arraste para mover \xB7 Bot\xE3o direito para girar";
    $("movingName").textContent = o?.name || "";
    $("rise").disabled = editor.layerIndex === 0;
    $("sink").disabled = editor.layerIndex === editor.layers.length - 1;
  }
  var feedbackTimer;
  function feedback(text, temporary = false) {
    clearTimeout(feedbackTimer);
    $("feedback").textContent = text;
    $("feedback").hidden = !text;
    if (temporary) feedbackTimer = setTimeout(() => feedback(""), 2100);
  }
  function moveTo(target) {
    const o = selectedSolid();
    if (!o || target === editor.layerIndex || !editor.layers[target]) return;
    editor.timeline.stop();
    if (activeLayer().motion?.body === o.id) activeLayer().motion.body = "";
    activeLayer().objects = activeLayer().objects.filter((s) => s !== o);
    editor.layerIndex = target;
    editor.shapeId = null;
    addSolid(o);
    feedback(o.name + " \u2192 " + activeLayer().name, true);
  }
  function dragFromTree(e, b, i, id) {
    const o = editor.layers[i].objects.find((o2) => o2.id === id);
    pickSolid(i, o);
    trackTransfer(e, b, i);
  }
  function trackTransfer(e, el, source, move, reset) {
    if (e.button !== 0) return;
    const id = e.pointerId;
    let started = false, dest = -1;
    el.setPointerCapture(id);
    function highlight(target) {
      if (dest === target) return;
      dest = target;
      document.querySelectorAll("[data-layer]").forEach((node) => {
        node.classList.toggle("dropHere", +node.dataset.layer === dest);
      });
      feedback(dest < 0 ? "Solte sobre uma camada ou seu nome" : "Solte para mover \u2192 " + editor.layers[dest].name);
    }
    function pointer(event) {
      if (event.pointerId !== id) return;
      if (!started && Math.hypot(event.clientX - e.clientX, event.clientY - e.clientY) < 7) return;
      if (!started) feedback("Solte sobre uma camada ou seu nome");
      started = true;
      const nodes = document.elementsFromPoint(event.clientX, event.clientY);
      const hit = nodes.find((node) => node.matches(".face,.layer,.handle"))?.closest("[data-layer]");
      const candidate = hit ? +hit.dataset.layer : nodes.includes($("viewport")) ? editor.engine.hit(event, true)?.i : -1;
      highlight(candidate != null && candidate !== source ? candidate : -1);
      if (dest < 0) move?.(event);
      else reset?.();
    }
    function finish(event) {
      if (event.pointerId !== void 0 && event.pointerId !== id) return;
      el.removeEventListener("pointermove", pointer);
      el.removeEventListener("pointerup", finish);
      el.removeEventListener("lostpointercapture", finish);
      window.removeEventListener("keydown", cancel);
      if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
      if (!started) return;
      document.querySelectorAll(".dropHere").forEach((node) => node.classList.remove("dropHere"));
      feedback("");
      if (event.type !== "pointerup") reset?.();
      else if (dest >= 0) {
        reset?.();
        moveTo(dest);
      } else if (move) commit();
    }
    function cancel(event) {
      if (event.key === "Escape") finish(event);
    }
    el.addEventListener("pointermove", pointer);
    el.addEventListener("pointerup", finish);
    el.addEventListener("lostpointercapture", finish);
    window.addEventListener("keydown", cancel);
  }

  // src/motion/panel.js
  var draft = null;
  var overlays = {
    path: "Trajet\xF3ria completa",
    trail: "Rastro",
    velocity: "Velocidade",
    accel: "Acelera\xE7\xE3o",
    position: "Vetor posi\xE7\xE3o",
    xy: "Proje\xE7\xE3o XY",
    xz: "Proje\xE7\xE3o XZ",
    yz: "Proje\xE7\xE3o YZ",
    grid: "Eixos e grade"
  };
  var defaultTikz = String.raw`\begin{tikzpicture}
\draw[blue, thick] (0,0,0) .. controls (2,1,4) and (4,3,4) .. (6,4,0);
\draw[->] (0,0,0) -- (6,0,0);
\draw[->] (0,0,0) -- (0,4,0);
\draw[->] (0,0,0) -- (0,0,4);
\end{tikzpicture}`;
  var defaultCSV = "t,x,y,z\n0,0,0,0\n1,2,1,3\n2,4,2,4\n3,6,3,3\n4,8,4,0";
  var loadedLayer;
  var lastMotion;
  var fmt = (x) => Math.abs(x) < 5e-3 ? "0" : x.toFixed(2);
  function showValues(m, state, p, v, acc) {
    $("run").textContent = state.playing ? "\u2161 Pausar" : "\u25B6 Simular";
    $("clock").textContent = fmt(state.time) + " s";
    $("time").value = 1e3 * (state.time - m.t0) / (m.t1 - m.t0);
    $("readings").innerHTML = [
      ["r", p, "#354fc1"],
      ["v", v, "#128561"],
      ["a", acc, "#e34459"]
    ].map(([name, val, c]) => '<b style="color:' + c + '">' + name + "</b> (" + val.toArray().map(fmt).join(", ") + ")").join("<br>");
  }
  function fillPaths(paths, choice = 0) {
    $("pathIndex").replaceChildren(...paths.map((p, i) => new Option(i + 1 + " \xB7 " + p.name, i)));
    $("pathIndex").value = choice;
  }
  function previewXYZ() {
    const path = draft?.paths[+$("pathIndex").value];
    $("coordinates").hidden = !path;
    if (!path) return;
    $("xyz").value = path.pts.map((p) => p.map((v) => Number(v.toFixed(7))).join(", ")).join("\n");
    $("pathColor").value = path.color;
  }
  function form(method, m) {
    draft = method === "tikz" && m ? { paths: structuredClone(m.paths), markers: structuredClone(m.markers), warnings: m.warnings } : null;
    $("method").value = method;
    $("formula").hidden = method !== "formula";
    $("dataBox").hidden = !["tikz", "csv"].includes(method);
    $("pathChoice").hidden = !["tikz", "pen"].includes(method);
    $("analyze").hidden = method !== "tikz";
    $("startTime").hidden = $("endTime").hidden = method === "csv";
    $("data").value = m?.data ?? (method === "tikz" ? defaultTikz : defaultCSV);
    $("t0").value = m?.t0 ?? 0;
    $("t1").value = m?.t1 ?? (method === "formula" ? 4.08163265 : 5);
    ["fx", "fy", "fz"].forEach((id, i) => $(id).value = m?.formulas?.[i] ?? $(id).defaultValue);
    fillPaths(method === "pen" ? penPaths() : m?.paths || [], m?.pathIndex);
    previewXYZ();
    $("message").textContent = m?.warnings || {
      tikz: "Leia o TikZ para escolher a curva. Velocidade constante ao longo do tra\xE7o. Unidades do desenho por segundo.",
      pen: "Use a ferramenta de desenho livre. O movimento acompanha o tra\xE7o a velocidade constante.",
      csv: "Colunas t, x, y, z em ordem crescente de tempo. Interpola\xE7\xE3o linear entre medidas.",
      formula: "Vetores com escala visual independente. Valores num\xE9ricos em m, m/s e m/s\xB2."
    }[method];
  }
  function syncLab() {
    const l = activeLayer(), m = l.motion;
    $("plane").value = l.pitch === 90 && !l.roll ? "XZ" : l.roll === 90 && !l.pitch ? "YZ" : l.pitch || l.roll ? "Inclinado" : "XY";
    for (const id of ["pitch", "roll"]) {
      $(id).value = l[id] || 0;
      $(id).previousElementSibling.lastElementChild.value = $(id).value + "\xB0";
    }
    const body = $("bodyChoice"), signature = JSON.stringify(l.objects || [], ["id", "name"]);
    if (loadedLayer !== l || lastMotion !== m || body.dataset.signature !== signature) {
      body.dataset.signature = signature;
      body.replaceChildren(new Option("Esfera guia", ""), ...(l.objects || []).map((o) => new Option(o.name, o.id)));
      body.value = m?.body || "";
    }
    if (loadedLayer === l && lastMotion === m) return;
    loadedLayer = l;
    lastMotion = m;
    form(m?.method || "formula", m);
    $("transport").hidden = !m;
    if (!m) return;
    $("rate").value = player(m).rate;
    for (const id in overlays) $("opt-" + id).checked = !!m[id];
    for (const id of ["run", "rewind", "time", "rate"]) $(id).disabled = !!m.static;
    if (m.static) {
      $("readings").textContent = "Figura est\xE1tica";
      $("clock").textContent = "";
    }
  }
  function physicsDemo(helix) {
    const l = createLayer(helix ? "H\xE9lice" : "Lan\xE7amento obl\xEDquo");
    l.scene = l.name;
    l.motion = buildMotion({
      method: "formula",
      formulas: helix ? ["3*cos(2*t)", "3*sin(2*t)", "t"] : ["15*t", "0", "20*t-4.9*t^2"],
      t0: 0,
      t1: helix ? 3 * Math.PI : 40 / 9.8
    });
    const m = l.motion;
    m.accel = true;
    m.xy = helix;
    m.xz = helix;
    player(m).time = m.t1 * 0.34;
    const frames = [
      [0, helix ? -28 : 12, helix ? 64 : 79, 115],
      [0, -44, 51, 106],
      [0, 0, 0, 100]
    ].map((a, i) => {
      const values = (!helix && i === 2 ? [0, -24, 78, 112] : a).concat(0);
      return {
        name: (helix ? ["Trajet\xF3ria", "Perspectiva", "Plano XY"] : ["Lan\xE7amento", "\xC1pice", "Impacto"])[i],
        values,
        initial: values,
        times: { [l.uid]: [0.34, 0.5, 1][i] }
      };
    });
    editor.editing = false;
    const data = JSON.stringify({ layers: [l], index: 0, steps: { frames, current: 0 } });
    restore(data);
    player(activeLayer().motion).time = m.t1 * 0.34;
    showPanel("motion");
    commit();
    editor.engine.invalidate();
  }
  function setupLab() {
    for (const b of document.querySelectorAll("[data-load]"))
      b.onclick = () => {
        const kind = b.dataset.load;
        $("imports").open = false;
        if (kind === "svg") {
          $("styleTab").click();
          $("pick").click();
        } else if (kind === "glb") {
          $("objectsTab").click();
          $("modelButton").click();
        } else {
          $("motionTab").click();
          form(kind, activeLayer().motion?.method === kind ? activeLayer().motion : null);
          $("data").focus();
        }
      };
    $("physics").onclick = () => physicsDemo(false);
    $("helix").onclick = () => physicsDemo(true);
    $("cloud").onclick = () => {
      const l = createLayer("Nuvem");
      l.scene = "Forma amorfa";
      const o = { ...makeSolid(1), warp: 90, soft: 26, alpha: 92, breathe: true, size3: 196, color: "#8248df" };
      l.objects = [o];
      editor.solidId = o.id;
      editor.editing = false;
      const values = [0, -15, 58, 130, 0];
      restore(
        JSON.stringify({
          layers: [l],
          index: 0,
          steps: { frames: [{ name: "Nuvem", values, initial: values }], current: 0 }
        })
      );
      showPanel("objects");
      commit();
    };
    $("method").onchange = () => form($("method").value);
    $("pathIndex").onchange = previewXYZ;
    $("data").oninput = () => {
      draft = null;
      previewXYZ();
      fillPaths([]);
    };
    $("analyze").onclick = () => {
      try {
        const m = readTikz($("data").value);
        draft = m;
        fillPaths(m.paths);
        previewXYZ();
        $("message").textContent = m.paths.length + " caminhos. " + (m.warnings || "Escolha um caminho e aplique. Velocidade constante.");
      } catch (e) {
        $("message").textContent = e.message;
      }
    };
    $("fileData").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > 4e5) {
        $("message").textContent = "Arquivo acima de 400 kB.";
        return;
      }
      $("data").value = await file.text();
      if ($("method").value === "tikz") $("analyze").click();
    };
    $("applyMotion").onclick = () => {
      try {
        const l = activeLayer();
        if (draft && !$("coordinates").hidden) {
          const path = draft.paths[+$("pathIndex").value];
          const pts = $("xyz").value.trim().split(/\r?\n/).map(
            (row) => row.trim().split(/[,;\s]+/).map(Number)
          );
          if (pts.length < 2 || pts.length > 6e3 || pts.some((p) => p.length !== 3 || !p.every(Number.isFinite)))
            throw Error("Use tr\xEAs n\xFAmeros por linha, separados por v\xEDrgulas.");
          path.pts = pts;
          path.color = $("pathColor").value;
        }
        const m = buildMotion({
          converted: structuredClone(draft),
          method: $("method").value,
          data: $("data").value,
          formulas: ["fx", "fy", "fz"].map((id) => $(id).value),
          t0: $("t0").valueAsNumber,
          t1: $("t1").valueAsNumber,
          pathIndex: +$("pathIndex").value,
          body: $("bodyChoice").value
        });
        if (l.motion && m.method === l.motion.method) for (const k in overlays) m[k] = l.motion[k];
        l.motion = m;
        l.visible = true;
        if (editor.view[2] < 10) {
          editor.view[2] = 65;
          editor.view[1] = -28;
          editor.timeline.update();
        }
        refreshDesign();
      } catch (e) {
        $("message").textContent = e.message;
      }
    };
    $("cue").onclick = () => {
      editor.timeline.cue();
      feedback("Tempo gravado nesta etapa", true);
    };
    $("clearMotion").onclick = () => {
      delete activeLayer().motion;
      refreshDesign();
    };
    $("time").oninput = () => {
      editor.timeline.stop();
      const m = activeLayer().motion, p = player(m);
      p.time = m.t0 + (m.t1 - m.t0) * $("time").value / 1e3;
      p.playing = false;
      editor.engine.invalidate();
    };
    $("rewind").onclick = () => {
      $("time").value = 0;
      $("time").oninput();
    };
    $("rate").onchange = () => player(activeLayer().motion).rate = +$("rate").value;
    $("run").onclick = () => {
      editor.timeline.stop();
      const m = activeLayer().motion, p = player(m);
      p.playing = !p.playing;
      p.last = performance.now() / 1e3;
      if (p.time >= m.t1) p.time = m.t0;
      editor.engine.invalidate();
    };
    for (const [id, name] of Object.entries(overlays)) {
      const label = document.createElement("label");
      label.innerHTML = name + '<input type="checkbox" id="opt-' + id + '">';
      $("overlays").append(label);
      label.lastChild.onchange = (e) => {
        activeLayer().motion[id] = e.target.checked;
        refreshDesign();
      };
    }
    setupEffects();
  }

  // src/objects/fixtures.js
  var fixtures = {
    table: ["Mesa", "M2 5h20v12H2zM5 17v4m14-4v4M6 9h12M6 13h12"],
    laser: ["Laser", "M2 8h12v8H2zM14 10h3v4h-3M18 12h6"],
    lens: ["Lente", "M12 2Q3 10 12 18Q21 10 12 2ZM12 18v4M7 22h10"],
    mirror: ["Espelho", "M5 3l14 14M3 5l14 14M12 14v8M6 22h12"],
    screen: ["Anteparo", "M3 3h18v14H3zM12 17v5M6 22h12M10 10h4M12 8v4"]
  };
  function fixture(key2, x = 0, y = 0) {
    return {
      ...makeSolid(0, x, -y),
      fixture: key2,
      name: fixtures[key2][0],
      color: key2 === "laser" ? "#234e86" : "#41526d"
    };
  }
  function buildFixture(rotor, o) {
    const g = new T.Group();
    rotor.add(g);
    g.scale.setScalar(1 / 80);
    const metal = 9347771, dark = 2569544, black = 1516344;
    function mesh(geometry, c, x, y, z) {
      const m = new T.Mesh(geometry, new T.MeshStandardMaterial({ color: c, metalness: 0.32, roughness: 0.36 }));
      m.position.set(x, y, z);
      g.add(m);
      return m;
    }
    const box = (w, d, h, c, x, y, z) => mesh(new lib3.RoundedBoxGeometry(w, d, h, 2, Math.min(1.6, w / 6, d / 6, h / 6)), c, x, y, z);
    function drum(r, h, c, x, y, z, axial = false) {
      const geo = new T.CylinderGeometry(r, r, h, 36);
      if (axial) geo.rotateZ(Math.PI / 2);
      else geo.rotateX(Math.PI / 2);
      return mesh(geo, c, x, y, z);
    }
    if (o.fixture === "table") {
      box(456, 296, 17, black, 0, 0, -13);
      box(456, 296, 6, 10333380, 0, 0, -3.2);
      const holes = new T.InstancedMesh(
        new T.CircleGeometry(1.75, 12),
        new T.MeshBasicMaterial({ color: 4609386 }),
        29 * 19
      );
      let n = 0;
      for (let x = -14; x <= 14; x++)
        for (let y = -9; y <= 9; y++) holes.setMatrixAt(n++, new T.Matrix4().makeTranslation(x * 15, y * 15, 0));
      g.add(holes);
      for (const x of [-198, 198]) for (const y of [-121, 121]) drum(15, 14, dark, x, y, -27);
      return;
    }
    box(43, 35, 5, dark, 0, 0, 3);
    for (const x of [-16, 16]) for (const y of [-11, 11]) drum(2.6, 2, metal, x, y, 6);
    drum(9, 23, black, 0, 0, 17);
    drum(5, 24, metal, 0, 0, 34);
    drum(8, 6, dark, 0, 0, 39);
    drum(3, 13, black, 10, 0, 22, true);
    if (o.fixture === "laser") {
      box(66, 32, 32, o.color, 0, 0, 60);
      for (let x = -26; x < 16; x += 5) box(2, 32.5, 32.5, dark, x, 0, 60);
      drum(13, 10, black, 37, 0, 60, true);
      drum(8, 3, metal, 43, 0, 60, true);
      drum(5, 3, 16720161, 45, 0, 60, true).material.emissive.setHex(14684690);
      drum(3, 2, 2748573, 24, 0, 77).material.emissive.setHex(39271);
    } else if (o.fixture === "lens") {
      mesh(new T.TorusGeometry(29, 4.2, 12, 64).rotateY(Math.PI / 2), dark, 0, 0, 60);
      mesh(new T.TorusGeometry(25, 1.5, 10, 64).rotateY(Math.PI / 2), metal, 0, 0, 60);
      const lens = mesh(new T.SphereGeometry(25, 48, 24), 7986687, 0, 0, 60);
      lens.scale.x = 0.24;
      Object.assign(lens.material, { transparent: true, opacity: 0.29, depthWrite: false });
    } else if (o.fixture === "mirror") {
      const frame = new T.Group();
      g.add(frame);
      for (const part of [box(5, 53, 47, black, 3, 0, 60), box(1, 48, 42, 10216957, 0, 0, 60)]) frame.attach(part);
      frame.rotation.z = -Math.PI / 4;
    } else {
      box(81, 6, 77, dark, 0, 3, 60);
      box(74, 1, 70, 16186367, 0, -0.5, 60);
      for (let k = -3; k <= 3; k++) {
        box(0.35, 0.25, 69, 11584210, k * 10, -1.1, 60);
        box(72, 0.25, 0.35, 11584210, 0, -1.1, 60 + k * 10);
      }
    }
  }
  function benchDemo() {
    const l = createLayer("Bancada \xF3ptica");
    l.scene = l.name;
    const table = fixture("table"), laser = fixture("laser", -155, -65), lens = fixture("lens", -22, -65);
    const mirror = fixture("mirror", 110, -65), screen = fixture("screen", 110, 90);
    l.objects = [table, laser, lens, mirror, screen];
    const anchor = (o, x = 0, y = 0, z = 60) => ({ object: o.id, point: [x / 80, y / 80, z / 80] });
    const pin = (text, p, dx, dy) => ({
      id: crypto.randomUUID(),
      type: "pin",
      text,
      anchors: [p],
      dx,
      dy,
      color: "#4053bb"
    });
    l.marks = [
      {
        id: crypto.randomUUID(),
        type: "beam",
        color: "#ff233f",
        animate: true,
        anchors: [anchor(laser, 47), anchor(lens), anchor(mirror, -1), anchor(screen, -1, -2)]
      },
      pin("Fonte laser", anchor(laser, 0, 0, 76), -47, -76),
      pin("Lente", anchor(lens, 0, 0, 91), -34, -74),
      pin("Espelho a 45\xB0", anchor(mirror, 0, 0, 79), 79, 65),
      pin("Anteparo", anchor(screen, 0, -2, 92), 46, -72)
    ];
    const frames = [
      [0, 24, 54, 116],
      [0, 0, 8, 112],
      [0, -36, 67, 118]
    ].map((values, i) => {
      values.push(0);
      return { name: ["Montagem", "Vista superior", "Trajeto"][i], values, initial: values.slice() };
    });
    editor.editing = false;
    editor.solidId = laser.id;
    restore(JSON.stringify({ layers: [l], index: 0, steps: { frames, current: 0 } }));
    showPanel("bench");
    commit();
  }

  // src/objects/parts.js
  function registerParts(holder, model, o) {
    const parts = [];
    model.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const id = parts.length;
      mesh.userData.part = id;
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone();
      const colors2 = [].concat(mesh.material).map((m) => m.color?.clone());
      const pos = mesh.position.clone(), scale = mesh.scale.clone(), quat = mesh.quaternion.clone();
      const size = mesh.geometry.boundingBox || new T.Box3().setFromBufferAttribute(mesh.geometry.attributes.position);
      const step = Math.max(...size.getSize(vec()).toArray()) / 100 || 0.01;
      parts.push({
        name: mesh.name || mesh.parent.name || "Pe\xE7a " + (id + 1),
        mesh,
        update() {
          const p = o.parts?.[id] || {};
          mesh.visible = p.visible !== false;
          mesh.position.copy(pos).addScaledVector(vec(p.x || 0, p.y || 0, p.z || 0), step);
          mesh.scale.copy(scale).multiplyScalar((p.size ?? 100) / 100);
          mesh.quaternion.copy(quat);
          mesh.rotateY((p.turn || 0) * Math.PI / 180);
          [].concat(mesh.material).forEach((m, i) => {
            if (m.color) m.color.set(p.color || colors2[i]);
          });
        }
      });
      parts.at(-1).update();
    });
    holder.userData.parts = parts;
  }
  var partControls = [
    ["x", "Deslocamento X", -200, 200],
    ["y", "Deslocamento Y", -200, 200],
    ["z", "Deslocamento Z", -200, 200],
    ["size", "Escala", 5, 250],
    ["turn", "Rota\xE7\xE3o Y", -180, 180]
  ];
  var loadedParts;
  function syncParts() {
    const o = selectedSolid(), parts = editor.engine.solids.get(o?.id)?.userData.parts;
    $("parts").hidden = !parts?.length;
    if (!parts?.length) return;
    if (loadedParts !== parts) {
      $("part").replaceChildren(new Option("Modelo inteiro", -1), ...parts.map((p, i) => new Option(p.name, i)));
      loadedParts = parts;
    }
    if (!parts[editor.partIndex]) editor.partIndex = -1;
    $("part").value = editor.partIndex;
    $("partSettings").hidden = editor.partIndex < 0;
    if (editor.partIndex < 0) return;
    const config = o.parts?.[editor.partIndex] || {};
    $("partVisible").checked = config.visible !== false;
    $("partColor").value = config.color || "#97accf";
    for (const [k] of partControls) {
      const input = $("part-" + k);
      input.value = config[k] ?? (k === "size" ? 100 : 0);
      input.previousElementSibling.lastElementChild.value = input.value + (k === "turn" ? "\xB0" : "%");
    }
  }
  function updatePart(key2, value) {
    const o = selectedSolid();
    o.parts ??= {};
    if (key2) {
      o.parts[editor.partIndex] ??= {};
      o.parts[editor.partIndex][key2] = value;
    } else delete o.parts[editor.partIndex];
    editor.engine.solids.get(o.id).userData.parts[editor.partIndex].update();
    syncParts();
    editor.engine.invalidate();
  }

  // src/objects/bench.js
  var marking = null;
  var benchSignature = "";
  function stopMarking() {
    marking = null;
    document.body.classList.remove("marking");
    $("laserTool").classList.remove("active");
    $("pinTool").classList.remove("active");
    $("support").classList.remove("active");
    $("supportTip").hidden = true;
  }
  function beginMark(type, m = null, at = null) {
    if (marking && marking.type === type && !m) {
      stopMarking();
      syncBench();
      return;
    }
    stopMarking();
    editor.timeline.stop();
    marking = { type, layer: activeLayer(), mark: m, at };
    document.body.classList.add("marking");
    $(type === "beam" ? "laserTool" : "pinTool").classList.add("active");
    syncBench();
  }
  function placeAnchor(anchor) {
    const { type, layer, mark, at } = marking;
    const m = mark || {
      id: crypto.randomUUID(),
      type,
      color: type === "beam" ? "#ff233f" : "#4658bc",
      text: "Anota\xE7\xE3o",
      anchors: [],
      animate: true,
      dx: 54,
      dy: -66
    };
    if (!mark) {
      layer.marks ??= [];
      layer.marks.push(m);
    }
    if (at != null) m.anchors[at] = anchor;
    else m.anchors.push(anchor);
    if (at != null || type === "pin") stopMarking();
    else marking.mark = m;
    redrawMarks();
    if (type === "pin" && !mark) {
      const input = $("mark-" + m.id);
      input.focus();
      input.select();
    }
  }
  function redrawMarks() {
    editor.engine.annotations.reset();
    editor.engine.invalidate();
    syncBench();
    commit();
  }
  function removeAnchors(ids, uid) {
    for (const l of editor.layers)
      if (l.marks) {
        for (const m of l.marks)
          m.anchors = m.anchors.filter((a) => !ids.includes(a.object) && (!uid || a.layer !== uid));
        l.marks = l.marks.filter((m) => m.anchors.length);
      }
  }
  function syncBench() {
    if (marking && (marking.layer !== activeLayer() || marking.obj && marking.obj !== selectedSolid())) stopMarking();
    $("laserTool").textContent = marking?.type === "beam" ? "Concluir" : "\uFF0B Feixe";
    $("pinTool").textContent = marking?.type === "pin" ? "Cancelar" : "\uFF0B Anota\xE7\xE3o";
    $("tip").textContent = !marking ? "Escolha uma ferramenta e clique na superf\xEDcie de um objeto." : marking.type === "pin" ? "Clique no ponto que deseja anotar. Esc cancela." : marking.at != null ? "Clique na nova posi\xE7\xE3o do ponto." : "Clique nos pontos em ordem. Enter ou Concluir encerra o feixe.";
    const marks = activeLayer().marks || [];
    const signature = JSON.stringify([activeLayer().uid, marks]);
    if (benchSignature === signature) return;
    benchSignature = signature;
    $("marks").replaceChildren();
    for (const m of marks) {
      const card = document.createElement("article");
      const pin = m.type === "pin";
      card.innerHTML = '<div class="row">' + (pin ? '<input type="text" maxlength="80" aria-label="Anota\xE7\xE3o">' : "<h2>Feixe \xB7 " + m.anchors.length + " pontos</h2>") + '<input type="color" aria-label="Cor"><button title="Excluir" aria-label="Excluir">\xD7</button></div>';
      if (pin) {
        const input = card.querySelector("input");
        input.id = "mark-" + m.id;
        input.value = m.text;
        input.oninput = () => {
          m.text = input.value;
          editor.engine.invalidate();
        };
        input.onchange = () => {
          benchSignature = JSON.stringify([activeLayer().uid, marks]);
          commit();
        };
      }
      const color = card.querySelector("[type=color]");
      color.value = m.color;
      color.oninput = () => {
        m.color = color.value;
        editor.engine.invalidate();
      };
      color.onchange = commit;
      card.querySelector("button").onclick = () => {
        stopMarking();
        activeLayer().marks = marks.filter((v) => v !== m);
        redrawMarks();
      };
      const controls2 = document.createElement("div");
      controls2.className = "row";
      controls2.style.flexWrap = "wrap";
      const button = (title, fn) => {
        const b = document.createElement("button");
        b.textContent = title;
        b.onclick = fn;
        controls2.append(b);
      };
      m.anchors.forEach(
        (a, k) => button(pin ? "Reposicionar" : "P" + (k + 1), () => {
          stopMarking();
          beginMark(m.type, m, k);
        })
      );
      if (!pin) {
        button("\uFF0B Ponto", () => {
          stopMarking();
          beginMark("beam", m);
        });
        if (m.anchors.length > 1)
          button("Retirar \xFAltimo", () => {
            stopMarking();
            m.anchors.pop();
            redrawMarks();
          });
        button(m.animate ? "Pausar" : "Animar", () => {
          m.animate = !m.animate;
          redrawMarks();
        });
        button("Inverter", () => {
          m.anchors.reverse();
          redrawMarks();
        });
      }
      card.append(controls2);
      $("marks").append(card);
    }
  }
  function setupBench() {
    $("opticsDemo").onclick = benchDemo;
    $("support").onclick = () => {
      if (marking) {
        stopMarking();
        return;
      }
      if (activeLayer().motion?.body === selectedSolid().id) {
        feedback("Desative a trajet\xF3ria antes de posicionar o corpo.", true);
        return;
      }
      editor.timeline.stop();
      marking = { type: "support", layer: activeLayer(), obj: selectedSolid() };
      document.body.classList.add("marking");
      $("support").classList.add("active");
      $("supportTip").hidden = false;
    };
    $("benchImport").onclick = () => $("glb").click();
    for (const [key2, [name, icon]] of Object.entries(fixtures)) {
      const b = document.createElement("button");
      b.innerHTML = '<svg viewBox="0 0 24 24"><path d="' + icon + '"/></svg>' + name;
      b.onclick = () => {
        stopMarking();
        addSolid(fixture(key2, key2 === "table" ? 0 : ((activeLayer().objects?.length || 1) % 5 - 2) * 50));
        showPanel("bench");
      };
      $("fixtures").append(b);
    }
    $("laserTool").onclick = () => beginMark("beam");
    $("pinTool").onclick = () => beginMark("pin");
    window.addEventListener("keydown", (e) => {
      if (marking && ["Enter", "Escape"].includes(e.key)) {
        stopMarking();
        syncBench();
      }
    });
    $("part").onchange = (e) => {
      editor.partIndex = +e.target.value;
      syncParts();
    };
    for (const [key2, label, min, max] of partControls) {
      $("partAxes").insertAdjacentHTML(
        "beforeend",
        `<label for="part-${key2}">${label}<output></output></label><input id="part-${key2}" type="range" min="${min}" max="${max}">`
      );
      const input = $("part-" + key2);
      input.oninput = () => updatePart(key2, +input.value);
      input.onchange = commit;
    }
    $("partVisible").onchange = (e) => {
      updatePart("visible", e.target.checked);
      commit();
    };
    $("partColor").oninput = (e) => updatePart("color", e.target.value);
    $("partColor").onchange = commit;
    $("partReset").onclick = () => {
      updatePart();
      commit();
    };
  }
  function attachToSurface(p) {
    const o = marking.obj, l = activeLayer();
    const x = p.x / widthOf(l), y = -p.y / heightOf(l);
    if (Math.abs(x) > 450 || Math.abs(y) > 450 || p.z > 500 || p.z < -250) {
      feedback("Ponto fora dos limites da camada.", true);
      return;
    }
    o.x = x;
    o.y = y;
    o.lift = p.z;
    stopMarking();
    editor.engine.update(editor.cameraProjection);
    syncInspector();
    commit();
    feedback(o.name + " posicionado", true);
  }

  // src/plots/examples.js
  var laserSource = `using GLMakie
myBG = RGBf(6/255, 0, 26/255)
myGridColor = RGBf(30/255, 0, 30/255)
sensor_color = RGBf(247/255,94/255,133/255)
myColor = cgrad([RGBf(4/255,0,21/255), RGBf(0,81/255,123/255),
                 RGBf(0,221/255,236/255), RGBf(201/255,251/255,1)])
fig = Figure(backgroundcolor=myBG)
ax = Axis3(fig[1,1]; xlabel="X", ylabel="Y", zlabel="Z")
# Matrizes externas: atoms.r (3\xD7N), sensors (3\xD7M), vol[x][y][z]
x_a, y_a, z_a = atoms.r[1,:], atoms.r[2,:], atoms.r[3,:]
sx, sy, sz = sensors[1,:], sensors[2,:], sensors[3,:]
w\u2080 = 3\u03C0
x = LinRange(-15, 15, 100)
y = LinRange(-15, 15, 100)
z = LinRange(-15, 15, 100)
plt = volumeslices!(ax, x, y, z, vol, colormap=myColor)
plt[:update_yz][](99)
plt[:update_xz][](99)
plt[:update_xy][](1)
validIdx = 1:6000
scatter!(ax, x_a[validIdx], y_a[validIdx], z_a[validIdx],
         color=z_a[validIdx], colormap=myColor, markersize=20, strokewidth=0.5)
a = w\u2080/2
b = w\u2080/2
c = 12.0
u = LinRange(-1, 1, 50)
v = LinRange(0, 2*pi, 50)
X = [a*cosh(u)*cos(v) for u in u, v in v]
Y = [b*cosh(u)*sin(v) for u in u, v in v]
Z = [c*sinh(u) for u in u, v in v]
surface!(ax, X, Y, Z; color=sqrt.(X .^ 2 .+ Y .^ 2 .+ Z .^ 2), colormap=myColor)
wireframe!(ax, X, Y, Z; linewidth=0.5)
scatter!(ax, sx, sy, sz, color=sensor_color, markersize=20)
xlims!(ax,-15,15)
ylims!(ax,-15,15)
zlims!(ax,-15,15)`;
  var matrixSource = `using GLMakie
# Cada coluna cont\xE9m um ponto (x, y, z).
R = [-3 -2 -1 0 1 2 3;
      0  1  2 3 2 1 0;
      0  2  3 4 3 2 0]
fig = Figure()
ax = Axis3(fig[1,1])
lines!(ax, R[1,:], R[2,:], R[3,:], color=:cyan)
scatter!(ax, R[1,:], R[2,:], R[3,:], color=R[3,:], markersize=30)`;
  var pySource = `import numpy as np
import matplotlib.pyplot as plt
fig = plt.figure()
ax = fig.add_subplot(projection="3d")
x = np.linspace(-4, 4, 64)
y = np.linspace(-4, 4, 64)
X, Y = np.meshgrid(x, y)
Z = np.sin(np.sqrt(X**2 + Y**2))
ax.plot_surface(X, Y, Z, cmap="viridis")
ax.plot_wireframe(X, Y, Z, color="navy")
ax.scatter([0,1,-1], [0,2,2], [1.8,1.5,2], color="orange", s=60)`;

  // src/plots/storage.js
  var largeData = /* @__PURE__ */ new Map();
  function plotText(config) {
    if (!config.dataKey) return config.data || "";
    const text = largeData.get(config.dataKey);
    if (!text) throw Error("Dados externos indispon\xEDveis. Reimporte o JSON.");
    return text;
  }
  async function accessPlotData(key2, value) {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open("nuwell-plot-arrays", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("arrays");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => resolve(open.result);
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction("arrays", value ? "readwrite" : "readonly");
        const store = tx.objectStore("arrays");
        const request = value ? store.put(value, key2) : store.get(key2);
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }
  async function savePlotData(config) {
    const id = crypto.randomUUID();
    await accessPlotData(id, config.data);
    largeData.set(id, config.data);
    config.dataKey = id;
    delete config.data;
  }
  async function loadPlotData(key2) {
    largeData.set(key2, await accessPlotData(key2));
  }

  // src/plots/reader.js
  var cachedPlots = /* @__PURE__ */ new WeakMap();
  function parseGraph(config) {
    if (cachedPlots.has(config)) return cachedPlots.get(config);
    const { source, demo } = config;
    const data = plotText(config);
    if (!source.trim() || source.length > 2e5 || data.length > 24e6)
      throw Error("Informe c\xF3digo com at\xE9 200 mil caracteres e dados com at\xE9 24 MB.");
    const vars = /* @__PURE__ */ Object.create(null), scalars = /* @__PURE__ */ Object.create(null), warnings = [], series = [], colors2 = /* @__PURE__ */ Object.create(null);
    const palette = ["#040015", "#00517b", "#00ddec", "#c9fbff"];
    const limits = [null, null, null];
    const names = ["X", "Y", "Z"];
    const python = /\b(?:np\.|matplotlib|ax\.scatter)/.test(source);
    const expr = (s) => s.replaceAll("np.", "").replaceAll("\u03C0", "pi").replaceAll("\u2080", "0").replace(/(\d)pi\b/g, "$1*pi").replace(/(\d)f0\b/g, "$1");
    const num = (s) => {
      const n = expression(expr(s.trim()), scalars)(0);
      if (!Number.isFinite(n)) throw Error("N\xFAmero inv\xE1lido em " + s);
      return n;
    };
    const rgb = (s) => "#" + s.split(",").map(
      (v) => Math.round(Math.max(0, Math.min(1, num(v))) * 255).toString(16).padStart(2, "0")
    ).join("");
    function color(text) {
      const v = text?.trim().replace(/^:|['"]/g, "");
      if (!v) return null;
      return colors2[v] || (CSS.supports("color", v) ? v : null);
    }
    function args(s) {
      let depth3 = 0, from = 0;
      const out = [];
      for (let i = 0; i < s.length; i++) {
        if ("([".includes(s[i])) depth3++;
        if (")]".includes(s[i])) depth3--;
        if (!depth3 && ",;".includes(s[i])) {
          out.push(s.slice(from, i).trim());
          from = i + 1;
        }
      }
      return out.concat(s.slice(from).trim()).filter(Boolean);
    }
    function external() {
      if (!data.trim()) return;
      if (data.trim().startsWith("{")) {
        const d = JSON.parse(data);
        for (const [key2, val] of Object.entries(d)) {
          if (typeof val === "number") scalars[key2] = val;
          else if (Array.isArray(val)) vars[key2] = val;
          else throw Error("O JSON deve conter matrizes ou n\xFAmeros nomeados.");
        }
      } else {
        const rows = data.trim().split(/\r?\n/).map((row) => row.trim().split(/[,;\s]+/));
        if (rows[0][0].toLowerCase() === "x") rows.shift();
        if (!rows.length || rows.some((row) => row.length !== 3 || row.some((v) => !v || !Number.isFinite(+v))))
          throw Error("CSV esperado com tr\xEAs colunas x,y,z.");
        vars["atoms.r"] = [0, 1, 2].map((i) => rows.map((row) => +row[i]));
        vars.R = vars["atoms.r"];
        if (!source.includes("volumeslices!")) [vars.x, vars.y, vars.z] = vars.R;
      }
    }
    external();
    const supplied = new Set(Object.keys(vars));
    const code = source.replace(/#(?![0-9a-fA-F]{6}['"]).*/g, "").replaceAll("\u2080", "0").replaceAll("\u2208", " in ");
    const statements = [];
    let depth2 = 0, start = 0;
    for (let i = 0; i < code.length; i++) {
      if ("([".includes(code[i])) depth2++;
      if (")]".includes(code[i])) depth2--;
      if (depth2 === 0 && "\n;".includes(code[i])) {
        statements.push(code.slice(start, i).trim());
        start = i + 1;
      }
    }
    statements.push(code.slice(start).trim());
    const missing = (name) => {
      throw Error("Dados ausentes para " + name + ". Informe a matriz no c\xF3digo ou no JSON.");
    };
    let seed = Number(code.match(/seed!\((\d+)\)/)?.[1] || 3456);
    function rand() {
      seed = 1664525 * seed + 1013904223 >>> 0;
      return seed / 4294967296;
    }
    function demoMatrix(name) {
      if (!demo || !["atoms.r", "sensors"].includes(name)) missing(name);
      const [x, y, z] = [[], [], []];
      if (name === "atoms.r") {
        const match = code.match(/Sphere\(\)\s*,\s*(\d+)\s*,\s*([\d.]+)/);
        const count = Math.min(5e4, Number(match?.[1] || 6e3)), radius = Number(match?.[2] || 10);
        while (x.length < count) {
          const a = 2 * rand() - 1, b = 2 * rand() - 1, c = 2 * rand() - 1;
          if (a * a + b * b + c * c <= 1) {
            x.push(a * radius);
            y.push(b * radius);
            z.push(c * radius);
          }
        }
        warnings.push("\xC1tomos ilustrativos");
      } else {
        const count = Math.min(5e4, Number(code.match(/num_pts\s*=\s*(\d+)/)?.[1] || 64));
        const radius = Number(code.match(/kR\s*=\s*([\d.]+)/)?.[1] || 15);
        const theta = num(code.match(/θ\s*=\s*([^,)\n]+)/)?.[1] || "5*pi/12");
        for (let i = 0; i < count; i++) {
          x.push(radius * Math.sin(theta) * Math.cos(i * 2 * Math.PI / count));
          y.push(radius * Math.sin(theta) * Math.sin(i * 2 * Math.PI / count));
          z.push(radius * Math.cos(theta));
        }
        warnings.push("Anel ilustrativo");
      }
      return vars[name] = [x, y, z];
    }
    function array(text) {
      let s = text.trim().replace(/^np\.array\(([\s\S]*)\)$/, "$1");
      if (vars[s]) return vars[s];
      const row = s.match(/^([\w.]+)\[\s*(\d+|:)\s*,\s*(\d+|:)\s*\]$/);
      if (row) {
        const m = vars[row[1]] || demoMatrix(row[1]), shift = python ? 0 : 1;
        return row[2] === ":" ? m.map((r) => r[+row[3] - shift]) : m[+row[2] - shift];
      }
      const subset = s.match(/^(\w+)\[(\w+)\]$/);
      if (subset) {
        const v = vars[subset[1]] || missing(subset[1]), range = vars[subset[2]];
        if (!range) missing(subset[2]);
        return v.slice(range[0] - 1, range[1]);
      }
      if (s.startsWith("[")) {
        if (/^\[\s*\[/.test(s)) return JSON.parse(s);
        const rows = s.slice(1, -1).trim().split(/;|\n/).filter((r) => r.trim()).map(
          (r) => r.trim().split(/[,\s]+/).map(Number)
        );
        return rows.length === 1 ? rows[0] : rows;
      }
      missing(s);
    }
    let gridSize = 0;
    function grid(n, m, fn) {
      gridSize += n * m;
      if (gridSize > 5e5) throw Error("Malha muito grande.");
      return Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_2, j) => fn(i, j)));
    }
    function assign(key2, s) {
      if (supplied.has(key2)) return;
      const range = s.match(/^(?:LinRange|np\.linspace)\((.+)\)$/);
      if (range) {
        const [a, b, n = 50] = args(range[1]).map(num);
        if (!Number.isInteger(n) || n < 2 || n > 5e4) throw Error("Intervalo inv\xE1lido.");
        vars[key2] = Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
        return;
      }
      const comprehension = s.match(/^\[(.+?)\s+for\s+(\w+)\s+in\s+(\w+)\s*,\s*(\w+)\s+in\s+(\w+)\]$/);
      if (comprehension) {
        const [, body, a, u, b, v] = comprehension, scope = { ...scalars, [a]: 0, [b]: 0 };
        const f = expression(expr(body), scope);
        vars[key2] = grid(vars[u].length, vars[v].length, (i, j) => {
          scope[a] = vars[u][i];
          scope[b] = vars[v][j];
          return f(0);
        });
        return;
      }
      if (/^\d+:\d+$/.test(s)) {
        vars[key2] = s.split(":").map(Number);
        return;
      }
      if (/^RGBf\(/.test(s)) {
        colors2[key2] = rgb(s.slice(5, -1));
        return;
      }
      if (/^cgrad\s*\(/.test(s)) {
        const stops = [...s.matchAll(/RGBf\(([^)]+)\)/g)].map((m) => rgb(m[1]));
        if (stops.length > 1) palette.splice(0, palette.length, ...stops);
        return;
      }
      if (/^(Atom\(|get_sensors_ring\(|\[norm\(|Laser\(|Axis3\(|Figure\(|fig\.|plt\.|let$)/.test(s)) return;
      if (s.startsWith("[") || s.startsWith("np.array") || /^[\w.]+\[/.test(s)) {
        vars[key2] = array(s);
        return;
      }
      if (python && vars.X && vars.Y && /\b[XY]\b/.test(s)) {
        const scope = { ...scalars, X: 0, Y: 0 }, f = expression(expr(s), scope);
        vars[key2] = grid(vars.X.length, vars.X[0].length, (i, j) => {
          scope.X = vars.X[i][j];
          scope.Y = vars.Y[i][j];
          return f(0);
        });
        return;
      }
      const refs = [...new Set(expr(s).match(/[A-Za-z_]\w*/g) || [])].filter(
        (k) => Array.isArray(vars[k]) && !Array.isArray(vars[k][0])
      );
      if (refs.length) {
        const scope = { ...scalars };
        for (const k of refs) scope[k] = 0;
        const f = expression(
          expr(s).replace(/\.(?=[*+^/-])/g, "").replace(/(cos|sin|sqrt)\.\(/g, "$1("),
          scope
        );
        vars[key2] = vars[refs[0]].map((_, i) => {
          for (const k of refs) scope[k] = vars[k][i];
          return f(0);
        });
        return;
      }
      scalars[key2] = num(s);
    }
    for (const stmt of statements) {
      if (!stmt) continue;
      if (/^(?:using |import |from |end$|fig$)/.test(stmt)) continue;
      const match = stmt.match(
        /(?:^|=\s*)(?:ax\.)?(scatter3D|scatter|lines|plot3D|plot_surface|plot_wireframe|plot|surface|wireframe|volumeslices|[xyz]lims)!?\(([\s\S]*)\)$/
      );
      if (!match) {
        const a = stmt.match(/^([\w., Δ]+?)\s*=\s*([\s\S]+)$/);
        if (!a) continue;
        const keys = args(a[1]), s = a[2].trim();
        if (s.startsWith("np.meshgrid(")) {
          const [x2, y2] = args(s.slice(12, -1)).map(array);
          vars[keys[0]] = grid(y2.length, x2.length, (i, j) => x2[j]);
          vars[keys[1]] = grid(y2.length, x2.length, (i, j) => y2[i]);
        } else if (keys.length === 1) assign(keys[0], s);
        else args(s).forEach((v, i) => assign(keys[i], v));
        continue;
      }
      const op = match[1], params = args(match[2]);
      if (params[0] === "ax") params.shift();
      if (op.endsWith("lims")) {
        limits["xyz".indexOf(op[0])] = params.map(num);
        continue;
      }
      const opts = Object.fromEntries(
        params.filter((p) => p.includes("=")).map((p) => p.split("=").map((x2) => x2.trim()))
      );
      const coordArgs = params.filter((p) => !p.includes("="));
      let [x, y, z] = coordArgs.slice(0, 3).map(array);
      if (coordArgs.length === 1 && Array.isArray(x) && x.length === 3 && Array.isArray(x[0])) [x, y, z] = x;
      const kind = op.includes("scatter") ? "points" : op.includes("wire") ? "wire" : op.includes("surface") ? "surface" : op === "volumeslices" ? "volume" : "line";
      if (![x, y, z].every(Array.isArray)) throw Error("Use tr\xEAs vetores ou matrizes de coordenadas.");
      const item = {
        kind,
        x,
        y,
        z,
        ink: color(opts.color || opts.c),
        size: Number(opts.markersize || Math.sqrt(+opts.s) * 2 || 16),
        outline: !!opts.strokewidth
      };
      if (kind === "volume") {
        item.values = vars[params[3]];
        if (!item.values) {
          if (!demo) missing(params[3]);
          warnings.push("Campo gaussiano ilustrativo");
          item.waist = scalars.w0 || 3 * Math.PI;
        }
        if ([x, y, z].some((axis) => axis.length < 2 || axis.length > 1024))
          throw Error("Os eixos do volume precisam de 2 a 1024 coordenadas.");
        if (item.values) {
          const volume = item.values;
          if (volume.length !== x.length || volume.some(
            (plane) => !Array.isArray(plane) || plane.length !== y.length || plane.some((row) => !Array.isArray(row) || row.length !== z.length || !row.every(Number.isFinite))
          ))
            throw Error("vol deve seguir as dimens\xF5es [x][y][z].");
        }
        item.slices = ["yz", "xz", "xy"].map(
          (s, i) => Math.min([x, y, z][i].length, Number(code.match(new RegExp("update_" + s + "[^0-9]+([0-9]+)"))?.[1] || 1))
        );
      }
      if (kind === "points" || kind === "line") {
        if (!x.length || x.length > 1e5 || x.length !== y.length || y.length !== z.length)
          throw Error("X, Y e Z devem ter o mesmo n\xFAmero de pontos (at\xE9 100 mil).");
        if ((opts.color || opts.c) && !item.ink) item.scalar = array(opts.color || opts.c);
        if (item.scalar && (item.scalar.length !== x.length || !item.scalar.every(Number.isFinite)))
          throw Error("O vetor de cores deve ter um valor num\xE9rico por ponto.");
        item.name = params[0] === "sx" ? "Sensores" : params[0].startsWith("x_a") ? "\xC1tomos" : kind === "line" ? "Linha" : "Pontos";
      } else if (kind !== "volume") {
        if (!Array.isArray(z[0]) || z.length < 2 || z[0].length < 2 || z.length * z[0].length > 1e5)
          throw Error("Z deve ser uma matriz de at\xE9 100 mil v\xE9rtices.");
        if (!Array.isArray(x[0])) item.x = grid(z.length, z[0].length, (i, j) => python ? x[j] : x[i]);
        if (!Array.isArray(y[0])) item.y = grid(z.length, z[0].length, (i, j) => python ? y[i] : y[j]);
        if ([item.x, item.y, item.z].some((a) => a.length !== z.length || a.some((row) => row.length !== z[0].length)))
          throw Error("Dimens\xF5es das malhas incompat\xEDveis.");
        item.radial = opts.color?.includes("sqrt");
      }
      if (!Number.isFinite(item.size) || item.size <= 0) item.size = 16;
      item.size = Math.min(item.size, 50);
      if (kind === "volume" && !item.values && x.length * y.length > 3e5) throw Error("Cortes muito grandes.");
      if (series.length >= 30) throw Error("Limite de 30 s\xE9ries por gr\xE1fico.");
      series.push(item);
    }
    if (!series.length) throw Error("Nenhum scatter, linha, superf\xEDcie ou corte reconhecido.");
    for (let i = 0; i < 3; i++) {
      let min = Infinity, max = -Infinity;
      for (const seriesItem of series) {
        for (const v of seriesItem["xyz"[i]].flat()) {
          if (!Number.isFinite(v)) throw Error("Coordenada inv\xE1lida.");
          min = Math.min(min, v);
          max = Math.max(max, v);
        }
      }
      limits[i] ??= min === max ? [min - 1, max + 1] : [min, max];
    }
    if (limits.some(([a, b]) => !(b > a))) throw Error("Limites inv\xE1lidos.");
    const result = { series, limits, palette, warnings, names };
    config.bg = colors2.myBG || "#06051c";
    cachedPlots.set(config, result);
    return result;
  }

  // src/plots/renderer.js
  var plotLive = /* @__PURE__ */ new WeakMap();
  function mountPlot(group, config) {
    const { series, limits, palette, names } = parseGraph(config);
    const scale = 365 / Math.max(...limits.map(([lo, hi]) => hi - lo));
    const center = limits.map(([lo, hi]) => (lo + hi) / 2);
    const dimensions = limits.map(([lo, hi]) => (hi - lo) * scale);
    const pos = (x, y, z) => vec(x - center[0], y - center[1], z - center[2]).multiplyScalar(scale);
    const colors2 = palette.map((c) => new T.Color(c));
    function grad(v) {
      const f = Math.min(0.999999, Math.max(0, v)) * (colors2.length - 1), k = Math.floor(f);
      return colors2[k].clone().lerp(colors2[k + 1], f - k);
    }
    const live = [];
    plotLive.set(config, live);
    const box = new T.BoxGeometry(...dimensions);
    const frame = new T.LineSegments(
      new T.EdgesGeometry(box),
      new T.LineBasicMaterial({ color: 9804722, transparent: true, opacity: 0.53 })
    );
    box.dispose();
    group.add(frame);
    const labels = new T.Group();
    group.add(labels);
    names.forEach((name, i) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 96;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.font = "48px system-ui";
      ctx.textAlign = "center";
      ctx.fillText(name, 48, 65);
      const map = new T.CanvasTexture(canvas);
      const sprite = new T.Sprite(new T.SpriteMaterial({ map, depthTest: false }));
      sprite.scale.setScalar(39);
      sprite.renderOrder = 15;
      sprite.position.fromArray(dimensions.map((d, j) => j === i ? 0 : -d / 2 - 19));
      if (i === 2) sprite.position.y *= -1;
      labels.add(sprite);
    });
    live.axes = () => {
      frame.visible = labels.visible = config.axes !== false;
    };
    live.axes();
    for (const [i, s] of series.entries()) {
      const set = config.settings[i], layer = new T.Group();
      group.add(layer);
      let adjust = () => {
      };
      if (s.kind === "points" || s.kind === "line") {
        const coords = [], rgb = [], vals = s.scalar || s.z;
        let lo = Infinity, hi = -Infinity;
        for (const v of vals) {
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
        for (let j = 0; j < s.x.length; j++) {
          coords.push(...pos(s.x[j], s.y[j], s.z[j]).toArray());
          rgb.push(...(s.ink ? new T.Color(s.ink) : grad((vals[j] - lo) / (hi - lo || 1))).toArray());
        }
        const geom = new T.BufferGeometry();
        geom.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
        geom.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
        if (s.kind === "line") layer.add(new T.Line(geom, new T.LineBasicMaterial({ vertexColors: true })));
        else {
          const mat = new T.ShaderMaterial({
            uniforms: { size: { value: 1 }, stroke: { value: s.outline ? 0.16 : 0 } },
            vertexColors: true,
            vertexShader: `uniform float size;varying vec3 tint;
           void main(){tint=color;vec4 p=modelViewMatrix*vec4(position,1.);
           gl_Position=projectionMatrix*p;gl_PointSize=size*2200./(-p.z)*length(modelMatrix[0].xyz);}`,
            fragmentShader: `varying vec3 tint;uniform float stroke;
           void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;
           gl_FragColor=vec4(mix(tint,vec3(.008,0.,.012),smoothstep(1.-max(stroke,.001),1.,d)*step(.001,stroke)),1.);
           #include <colorspace_fragment>
           }`
          });
          const points = new T.Points(geom, mat);
          layer.add(points);
          points.onBeforeRender = (renderer) => mat.uniforms.size.value = set.size * 0.51 * renderer.getPixelRatio();
        }
      } else if (s.kind === "volume") {
        const axes = [s.x, s.y, s.z];
        const slices = [];
        let peak = 0;
        if (s.values) {
          const field = s.values;
          if (field.length !== s.x.length) throw Error("vol requer uma matriz de dimens\xF5es x \xD7 y \xD7 z.");
          for (const col of field) {
            if (col.length !== s.y.length) throw Error("Dimens\xE3o Y de vol incorreta.");
            for (const row of col) {
              if (row.length !== s.z.length) throw Error("Dimens\xE3o Z de vol incorreta.");
              for (const v of row) {
                if (!Number.isFinite(v)) throw Error("Valor inv\xE1lido em vol.");
                peak = Math.max(peak, Math.abs(v));
              }
            }
          }
        }
        for (let axis = 0; axis < 3; axis++) {
          const u = (axis + 1) % 3, v = (axis + 2) % 3;
          const w = axes[u].length, h = axes[v].length;
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 384;
          const ctx = canvas.getContext("2d"), map = new T.CanvasTexture(canvas);
          map.colorSpace = T.SRGBColorSpace;
          const plane = new T.Mesh(
            new T.PlaneGeometry(dimensions[u], dimensions[v]),
            new T.MeshBasicMaterial({ map, side: T.DoubleSide, transparent: true, depthWrite: false })
          );
          const basis = [vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1)];
          plane.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(basis[u], basis[v], basis[axis]));
          plane.renderOrder = -20 + axis;
          layer.add(plane);
          let previous = -1;
          slices.push(() => {
            const at = set.slices[axis] - 1;
            if (previous === at) return;
            previous = at;
            const temp = document.createElement("canvas");
            temp.width = w;
            temp.height = h;
            const g = temp.getContext("2d"), img = g.createImageData(w, h), ix = [];
            ix[axis] = at;
            for (let a = 0; a < w; a++)
              for (let b = 0; b < h; b++) {
                ix[u] = a;
                ix[v] = b;
                const [i2, j, k] = ix;
                const waist = s.waist * Math.hypot(1, 2 * s.z[k] / (s.waist * s.waist));
                const amplitude = s.values ? Math.abs(s.values[i2][j][k]) / (peak || 1) : s.waist / waist * Math.exp(-(s.x[i2] ** 2 + s.y[j] ** 2) / (waist * waist));
                const color = grad(amplitude).convertLinearToSRGB();
                img.data.set([255 * color.r, 255 * color.g, 255 * color.b, 255], 4 * ((h - b - 1) * w + a));
              }
            g.putImageData(img, 0, 0);
            ctx.drawImage(temp, 0, 0, 384, 384);
            ctx.fillStyle = "#17091b88";
            for (let k = 1; k < 6; k++) {
              ctx.fillRect(k * 64, 0, 1, 384);
              ctx.fillRect(0, k * 64, 384, 1);
            }
            map.needsUpdate = true;
            plane.position.setComponent(axis, (axes[axis][at] - center[axis]) * scale);
          });
        }
        adjust = () => {
          for (const fn of slices) fn();
        };
      } else {
        const n = s.z.length, m = s.z[0].length, coords = [], indices = [], values = [];
        let lo = Infinity, hi = -Infinity;
        for (let j = 0; j < n; j++)
          for (let k = 0; k < m; k++) {
            const x = s.x[j][k], y = s.y[j][k], z = s.z[j][k];
            coords.push(...pos(x, y, z).toArray());
            const value = s.radial ? Math.hypot(x, y, z) : z;
            values.push(value);
            lo = Math.min(lo, value);
            hi = Math.max(hi, value);
            const a = j * m + k;
            if (s.kind === "wire") {
              if (j + 1 < n) indices.push(a, a + m);
              if (k + 1 < m) indices.push(a, a + 1);
            } else if (j + 1 < n && k + 1 < m) indices.push(a, a + 1, a + m, a + 1, a + m + 1, a + m);
          }
        const geo = new T.BufferGeometry();
        geo.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
        geo.setIndex(indices);
        if (s.kind === "wire") {
          const lines = new T.LineSegments(
            geo,
            new T.LineBasicMaterial({ color: s.ink || "#2176aa", transparent: true })
          );
          lines.renderOrder = 4;
          layer.add(lines);
        } else {
          geo.setAttribute(
            "color",
            new T.Float32BufferAttribute(
              values.flatMap((v) => grad((v - lo) / (hi - lo || 1)).toArray()),
              3
            )
          );
          geo.computeVertexNormals();
          const mat = new T.MeshPhongMaterial({
            vertexColors: true,
            side: T.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: 1,
            polygonOffsetUnits: 1,
            shininess: 14
          });
          layer.add(new T.Mesh(geo, mat));
        }
      }
      live[i] = () => {
        layer.visible = set.visible;
        if (layer.visible) adjust();
        for (const obj of layer.children) {
          const mat = obj.material;
          mat.opacity = set.opacity / 100;
          mat.transparent = s.kind === "volume" || set.opacity < 100;
          mat.needsUpdate = true;
        }
      };
      live[i]();
    }
  }

  // src/plots/panel.js
  var plotNames = { volume: "Cortes do campo", surface: "Superf\xEDcie", wire: "Malha", points: "Pontos", line: "Linha" };
  var shownPlot;
  function syncPlotPanel() {
    const p = activeLayer().plot;
    $("openPlots").textContent = p ? "Editar gr\xE1fico 3D" : "Gr\xE1fico 3D \xB7 C\xF3digo";
    $("removePlot").hidden = !p;
    if (p === shownPlot) return;
    shownPlot = p;
    $("plotInfo").textContent = "";
    $("plotList").replaceChildren();
    if (!p) {
      $("plotInfo").textContent = "Abra um c\xF3digo para adicionar um gr\xE1fico nesta camada.";
      return;
    }
    const result = parseGraph(p);
    $("plotInfo").textContent = result.warnings.length ? result.warnings.join(" \xB7 ") + "." : "Dados fornecidos pelo c\xF3digo ou pela matriz externa.";
    function control(parent, name, val, max, fn, min = 0) {
      const label = document.createElement("label");
      const input = document.createElement("input");
      label.textContent = name;
      if (!max) {
        input.type = "checkbox";
        input.checked = val;
        label.append(input);
        parent.append(label);
      } else {
        input.type = "range";
        input.max = max;
        input.min = min;
        input.value = val;
        const out = document.createElement("output");
        out.value = val;
        label.append(out);
        parent.append(label, input);
        label.htmlFor = input.id = "series-" + $("plotList").querySelectorAll("input").length;
      }
      input.oninput = () => {
        if (max) label.lastChild.value = input.value;
        fn(max ? +input.value : input.checked);
        editor.engine.invalidate();
      };
      input.onchange = commit;
    }
    control($("plotList"), "Eixos e caixa", p.axes !== false, 0, (v) => {
      p.axes = v;
      plotLive.get(p).axes();
    });
    result.series.forEach((s, i) => {
      const card = document.createElement("article");
      $("plotList").append(card);
      const settings = p.settings[i];
      function option(label, key2, max, min) {
        control(
          card,
          label,
          settings[key2],
          max,
          (v) => {
            settings[key2] = v;
            plotLive.get(p)[i]();
          },
          min
        );
      }
      option(
        (s.name || plotNames[s.kind]) + (s.kind === "points" ? " \xB7 " + s.x.length.toLocaleString("pt-BR") : ""),
        "visible",
        0
      );
      if (s.kind === "points") option("Di\xE2metro", "size", 50, 1);
      else option("Opacidade (%)", "opacity", 100);
      if (s.kind === "volume")
        for (let k = 0; k < 3; k++) {
          control(
            card,
            "Corte " + ["YZ", "XZ", "XY"][k],
            settings.slices[k],
            s["xyz"[k]].length,
            (v) => {
              settings.slices[k] = v;
              plotLive.get(p)[i]();
            },
            1
          );
        }
    });
  }
  function configurePlot(source, data, demo) {
    const config = { source, data, demo, axes: true };
    const result = parseGraph(config);
    config.settings = result.series.map((s) => ({
      visible: true,
      size: s.size,
      opacity: s.kind === "wire" ? 60 : 100,
      slices: s.slices?.slice()
    }));
    return config;
  }
  function atomsDemo() {
    const l = createLayer("\xC1tomos e laser");
    l.scene = l.name;
    l.plot = configurePlot(laserSource, "", true);
    const frames = [
      [0, -41, 66, 103],
      [0, 0, 0, 105],
      [0, -4, 87, 110]
    ].map((v, i) => {
      const values = v.concat(0);
      return { name: ["Perspectiva", "Superior", "Lateral"][i], values, initial: values };
    });
    editor.editing = false;
    restore(JSON.stringify({ layers: [l], index: 0, steps: { frames, current: 0 } }));
    showPanel("plots");
    commit();
  }
  function setupPlots() {
    const load = (source, data = "", demo = false) => {
      $("plotCode").value = source;
      $("plotData").value = data;
      $("illustrative").checked = demo;
      $("plotError").textContent = "";
    };
    function edit() {
      const p = activeLayer().plot;
      load(p?.source || matrixSource, p ? plotText(p) : "", p?.demo);
      $("codeDialog").showModal();
    }
    $("openPlots").onclick = () => activeLayer().plot ? (setDrawingMode(false), showPanel("plots")) : edit();
    $("removePlot").onclick = () => {
      delete activeLayer().plot;
      refreshDesign();
      showPanel("style");
    };
    $("codeImport").onclick = $("editPlot").onclick = edit;
    $("exitCode").onclick = () => $("codeDialog").close();
    $("atomsDemo").onclick = atomsDemo;
    $("loadAtoms").onclick = () => load(laserSource, "", true);
    $("loadMatrix").onclick = () => load(matrixSource);
    $("loadPython").onclick = () => load(pySource);
    for (const [id, button, field] of [
      ["scriptFile", "sourceFile", "plotCode"],
      ["dataFile", "matrixFile", "plotData"]
    ]) {
      $(button).onclick = () => $(id).click();
      $(id).onchange = async (e) => {
        const file = e.target.files[0];
        if (file) $(field).value = await file.text();
        e.target.value = "";
      };
    }
    async function apply(create) {
      try {
        const p = configurePlot($("plotCode").value, $("plotData").value, $("illustrative").checked);
        if (p.data.length > 1e6) await savePlotData(p);
        if (create) {
          restructure((frames) => {
            const l = createLayer("Gr\xE1fico 3D");
            l.plot = p;
            editor.layers.splice(editor.layerIndex, 0, l);
            for (const f of frames.frames) for (const a of [f.values, f.initial]) a.splice(4 + editor.layerIndex, 0, 0);
          });
        } else {
          activeLayer().plot = p;
          activeLayer().visible = true;
          rebuildScene();
        }
        if (editor.view[2] < 5) {
          editor.view[1] = -35;
          editor.view[2] = 65;
          editor.timeline.update();
        }
        setDrawingMode(false);
        showPanel("plots");
        commit();
        $("codeDialog").close();
      } catch (e) {
        $("plotError").textContent = e.message;
      }
    }
    $("newPlot").onclick = () => apply(true);
    $("applyPlot").onclick = () => apply(false);
  }

  // src/objects/inspector.js
  var treeKey = "";
  var kinds = ["Cubo", "Esfera", "Cilindro", "Cone", "Pir\xE2mide", "Cristal"];
  var colors = ["#6960e8", "#e86f34", "#148eb1", "#e19821", "#10a27e", "#b352df"];
  var fields = [
    ["size3", "Tamanho", 8, 500],
    ["x", "Posi\xE7\xE3o X", -450, 450],
    ["y", "Posi\xE7\xE3o Y", -450, 450],
    ["lift", "Eleva\xE7\xE3o", -250, 500],
    ["turn", "Rota\xE7\xE3o", -180, 180],
    ["lean", "Inclina\xE7\xE3o", -180, 180],
    ["bank", "Inclina\xE7\xE3o Y", -180, 180]
  ];
  function selectedSolid() {
    return activeLayer().objects?.find((o) => o.id === editor.solidId);
  }
  function makeSolid(kind, x = 0, y = 0) {
    return {
      kind,
      x,
      y,
      id: crypto.randomUUID(),
      name: kinds[kind],
      color: colors[kind],
      lift: 0,
      size3: 80,
      turn: 0,
      lean: 0,
      material: "matte"
    };
  }
  function showPanel(name) {
    if (name !== "bench") stopMarking();
    editor.panel = name;
    syncMoveBar();
    if (!editor.editing)
      document.querySelector(".hint").textContent = name === "objects" ? "Arraste um s\xF3lido para mover \xB7 Arraste o fundo para girar" : "Arraste o fundo ou use o bot\xE3o direito para girar \xB7 Duplo clique para editar";
    for (const id of ["style", "objects", "flow", "motion", "bench", "view"]) {
      $(id + "Tab").classList.toggle("active", name === id);
      $(id + "Tab").setAttribute("aria-pressed", name === id);
    }
    $("design").hidden = !["style", "flow"].includes(name);
    $("flowPanel").hidden = name !== "flow";
    $("stylePanel").hidden = name !== "style";
    $("local").hidden = name !== "style";
    $("plots").hidden = name !== "plots";
    $("bench").hidden = name !== "bench";
    syncBench();
    $("motion").hidden = name !== "motion";
    $("objects").hidden = name !== "objects";
    $("selection").hidden = name === "view" || name === "flow";
    document.body.classList.toggle("flowMode", name === "flow");
    document.querySelectorAll(".scene").forEach((el) => el.hidden = name !== "view");
    $("properties").hidden = !editor.editing || name !== "style";
    document.querySelector("aside").scrollTop = 0;
  }
  function pickSolid(i, o) {
    selectLayer(i);
    editor.solidId = o.id;
    if (editor.editing) setDrawingMode(false);
    showPanel("objects");
    syncInspector();
  }
  function syncInspector() {
    syncPlotPanel();
    syncEffects();
    syncParts();
    syncBench();
    $("current").textContent = activeLayer().name;
    const o = selectedSolid();
    $("settings").hidden = !o;
    $("empty").hidden = !!o;
    syncMoveBar();
    const signature = JSON.stringify(
      editor.layers.map((l) => [l.uid, l.name, l.objects?.map((s) => [s.id, s.name, s.color])])
    );
    if (signature !== treeKey) {
      treeKey = signature;
      const tree = $("tree");
      tree.innerHTML = "<h2>Objetos 3D</h2>";
      $("parent").replaceChildren();
      editor.layers.forEach((l, i) => {
        $("parent").append(new Option(l.name, i));
        if (!l.objects?.length) return;
        const title = document.createElement("small");
        title.textContent = l.name;
        tree.append(title);
        for (const s of l.objects) {
          const b = document.createElement("button");
          b.innerHTML = "<i></i><span></span>";
          b.firstChild.style.background = s.color;
          b.lastChild.textContent = s.name;
          b.dataset.id = s.id;
          b.title = "Arraste para uma camada ou clique para selecionar";
          b.onpointerdown = (e) => {
            if (!e.shiftKey) dragFromTree(e, b, i, s.id);
          };
          b.onclick = (e) => (e.shiftKey ? toggleSolid : pickSolid)(
            i,
            editor.layers[i].objects.find((v) => v.id === s.id)
          );
          tree.append(b);
        }
      });
      if (!tree.querySelector("button"))
        tree.insertAdjacentHTML("beforeend", "<small>Selecione uma camada e adicione um s\xF3lido.</small>");
    }
    for (const b of $("tree").querySelectorAll("button"))
      b.classList.toggle("active", b.dataset.id === o?.id || extraSelection.has(b.dataset.id));
    refreshSelection();
    if (!editor.editing && editor.panel === "objects" && $("moveBar").hidden)
      document.querySelector(".hint").textContent = "Arraste um s\xF3lido para mover \xB7 Arraste o fundo para girar";
    if (!o) return;
    if (document.activeElement !== $("objectName")) $("objectName").value = o.name;
    $("tint").value = o.color;
    $("material").value = o.material;
    $("spin").checked = !!o.spin;
    $("parent").value = editor.layerIndex;
    for (const [key2] of fields) {
      const c = $("obj-" + key2);
      c.value = o[key2] ?? 0;
      c.previousElementSibling.lastElementChild.value = c.value + (["turn", "lean", "bank"].includes(key2) ? "\xB0" : " px");
    }
  }
  function addSolid(o) {
    extraSelection.clear();
    const l = activeLayer();
    l.objects ??= [];
    l.objects.push(o);
    l.visible = true;
    editor.solidId = o.id;
    rebuildScene();
    setDrawingMode(false);
    showPanel("objects");
    commit();
  }
  function demoSolids() {
    const stack = ["Geometria", "\xD3rbitas", "Base"].map((name, i) => ({
      ...createLayer(name),
      paint: ["#b9c3ff", "#89dcf2", "#8de2d2"][i],
      fill: "solid",
      opacity: 78,
      size: 86,
      objects: []
    }));
    stack[0].objects = [makeSolid(0, -88, 0), makeSolid(1, 88, 0)];
    stack[1].objects = [makeSolid(5, 0, 0)];
    stack[2].objects = [makeSolid(2, -100, 25), makeSolid(4, 94, 10)];
    const frames = [
      [145, -28, 65, 100],
      [155, 28, 76, 100],
      [10, 0, 0, 100]
    ].map((v, i) => {
      const values = v.concat([0, 0, 0]);
      return { name: ["S\xF3lidos", "Lateral", "Frontal"][i], values, initial: values };
    });
    editor.editing = false;
    editor.solidId = stack[0].objects[0].id;
    restore(JSON.stringify({ layers: stack, index: 0, steps: { frames, current: 0 } }));
    showPanel("objects");
    commit();
  }
  function setupStudio() {
    $("browse").onclick = () => $("gallery").showModal();
    $("closeGallery").onclick = () => $("gallery").close();
    $("cards").onclick = (e) => {
      if (e.target.closest("button")) $("gallery").close();
    };
    $("demo").onclick = demoSolids;
    for (const name of ["style", "objects", "flow", "motion", "bench", "view"])
      $(name + "Tab").onclick = () => {
        if (name !== "style" && editor.editing) setDrawingMode(false);
        showPanel(name);
        syncLab();
        if (name === "objects" && !selectedSolid() && activeLayer().objects?.length)
          pickSolid(editor.layerIndex, activeLayer().objects[0]);
      };
    $("insert").onclick = () => {
      $("objectsTab").click();
      $("library").firstChild.focus();
    };
    const icons = [
      "M3 7L12 2L21 7V17L12 22L3 17ZM3 7L12 12L21 7M12 12V22",
      "M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M3 10Q12 17 21 10M12 2Q4 12 12 22",
      "M3 6C3 1 21 1 21 6V18C21 23 3 23 3 18ZM3 6C3 11 21 11 21 6",
      "M12 2L2 19Q12 24 22 19Z",
      "M12 2L2 17L13 22L22 17ZM12 2L13 22",
      "M12 1L3 12L12 23L21 12ZM3 12H21M12 1V23"
    ];
    kinds.forEach((name, i) => {
      const b = document.createElement("button");
      b.innerHTML = `<svg width="30" height="30" viewBox="0 0 24 24"><path d="${icons[i]}" stroke="${colors[i]}" stroke-width="1.45" fill="${colors[i]}22" stroke-linejoin="round"/></svg>${name}`;
      b.onclick = () => addSolid(makeSolid(i, [0, -100, 100][(activeLayer().objects?.length || 0) % 3]));
      $("library").append(b);
    });
    for (const [key2, title, min, max] of fields) {
      $("axes").insertAdjacentHTML(
        "beforeend",
        `<label for="obj-${key2}">${title}<output></output></label><input id="obj-${key2}" type="range" min="${min}" max="${max}">`
      );
      const c = $("obj-" + key2);
      c.oninput = () => {
        const o = selectedSolid();
        o[key2] = +c.value;
        editor.engine.update(editor.cameraProjection);
        syncInspector();
      };
      c.onchange = commit;
    }
    $("objectName").onchange = (e) => {
      selectedSolid().name = e.target.value.trim() || kinds[selectedSolid().kind];
      e.target.value = selectedSolid().name;
      syncInspector();
      commit();
    };
    $("tint").oninput = (e) => {
      selectedSolid().color = e.target.value;
      rebuildScene();
      renderEditor();
    };
    $("tint").onchange = commit;
    $("material").onchange = (e) => {
      selectedSolid().material = e.target.value;
      refreshDesign();
    };
    $("spin").onchange = (e) => {
      selectedSolid().spin = e.target.checked;
      refreshDesign();
    };
    $("duplicate").onclick = () => {
      const o = selectedSolid();
      addSolid({ ...o, id: crypto.randomUUID(), x: o.x > 100 ? o.x - 65 : o.x + 65, name: o.name + " 2" });
    };
    $("discard").onclick = () => {
      removeAnchors([editor.solidId]);
      if (activeLayer().motion?.body === editor.solidId) activeLayer().motion.body = "";
      activeLayer().objects = activeLayer().objects.filter((o) => o.id !== editor.solidId);
      editor.solidId = null;
      refreshDesign();
    };
    $("parent").onchange = (e) => moveTo(+e.target.value);
    $("rise").onclick = () => moveTo(editor.layerIndex - 1);
    $("sink").onclick = () => moveTo(editor.layerIndex + 1);
    window.addEventListener("keydown", (e) => {
      if (!e.altKey || $("moveBar").hidden || !["ArrowUp", "ArrowDown"].includes(e.key) || e.target.matches("input,select"))
        return;
      e.preventDefault();
      moveTo(editor.layerIndex + (e.key === "ArrowUp" ? -1 : 1));
    });
    showPanel("style");
  }

  // src/viewport/orbit.js
  function orientation(values) {
    const r = Math.PI / 180;
    return new T.Quaternion().setFromEuler(
      new T.Euler(-values[2] * r, (values[4 + editor.layers.length] || 0) * r, -values[1] * r)
    );
  }
  function setOrientation(values, q) {
    const e = new T.Euler().setFromQuaternion(q), d = 180 / Math.PI;
    values[1] = -e.z * d;
    values[2] = -e.x * d;
    values[4 + editor.layers.length] = e.y * d;
    return values;
  }
  function interpolateView(from, to, t) {
    if (t >= 1) return to.slice();
    const values = Array.from(
      { length: Math.max(from.length, to.length) },
      (_, i) => (from[i] ?? 0) * (1 - t) + (to[i] ?? 0) * t
    );
    return setOrientation(values, orientation(from).slerp(orientation(to), t));
  }
  function orbitBy(dx, dy) {
    const distance = Math.hypot(dx, dy);
    if (!distance) return;
    const radius = Math.max(110, Math.min(stage.clientWidth, stage.clientHeight) * 0.34);
    const delta = new T.Quaternion().setFromAxisAngle(vec(dy / distance, dx / distance, 0), distance / radius);
    setOrientation(editor.view, delta.multiply(editor.drag.q).normalize());
  }
  function pan(x, y) {
    const offset = 4 + editor.layers.length;
    editor.view[offset] ??= 0;
    editor.view[offset + 1] = x;
    editor.view[offset + 2] = y;
    updateView();
  }
  function recenter() {
    pan(0, 0);
    commit();
    feedback("Cena centralizada", true);
  }
  var middleClick;
  function middleDown(e) {
    e.preventDefault();
    const now = performance.now();
    if (middleClick && now - middleClick.time < 450 && Math.hypot(e.clientX - middleClick.x, e.clientY - middleClick.y) < 7) {
      middleClick = null;
      recenter();
    } else middleClick = { time: now, x: e.clientX, y: e.clientY };
  }
  var extraSelection = /* @__PURE__ */ new Set();
  function chosenSolids() {
    return editor.layers.flatMap(
      (l, i) => (l.objects || []).filter((o) => o.id === editor.solidId || extraSelection.has(o.id)).map((o) => ({ i, o }))
    );
  }
  function toggleSolid(i, o) {
    if (!o) return;
    const list = chosenSolids();
    const picked = list.some((s) => s.o === o) ? list.filter((s) => s.o !== o) : list.concat({ i, o });
    const focus = picked.pop();
    extraSelection.clear();
    if (focus) {
      selectLayer(focus.i);
      editor.solidId = focus.o.id;
      for (const s of picked) extraSelection.add(s.o.id);
    } else editor.solidId = null;
    if (editor.editing) setDrawingMode(false);
    showPanel("objects");
    syncInspector();
  }
  function clearGroup() {
    extraSelection.clear();
    syncInspector();
  }
  function refreshSelection() {
    const list = chosenSolids();
    $("groupStatus").hidden = editor.editing || list.length < 2;
    $("groupCount").textContent = list.length + " selecionados";
    editor.engine.highlight(list.length > 1 ? list.map((s) => s.o.id) : []);
  }
  function transformSelection(dx, dy) {
    const angle = Math.hypot(dx, dy);
    if (!angle) return;
    const delta = new T.Quaternion().setFromAxisAngle(vec(dy / angle, dx / angle, 0), angle / 180);
    for (const { o, parent, q } of editor.drag.objects) {
      const local = parent.clone().invert().multiply(delta).multiply(parent).multiply(q);
      const rot = new T.Euler().setFromQuaternion(local, "ZXY");
      o.lean = rot.x * 180 / Math.PI;
      o.bank = rot.y * 180 / Math.PI;
      o.turn = -rot.z * 180 / Math.PI;
    }
    editor.engine.update(editor.cameraProjection);
    syncInspector();
  }
  function modifiedDrag(e) {
    if (e.button !== 0 || !e.shiftKey && !e.ctrlKey) return false;
    if (e.shiftKey) {
      const hit2 = editor.engine.hit(e);
      editor.drag.pan = {
        x: editor.view[5 + editor.layers.length] || 0,
        y: editor.view[6 + editor.layers.length] || 0,
        hit: hit2
      };
      return true;
    }
    const hit = editor.engine.hit(e);
    if (hit?.o && !chosenSolids().length) pickSolid(hit.i, hit.o);
    editor.drag.objects = chosenSolids().map(({ o }) => {
      const mesh = editor.engine.solids.get(o.id);
      return { o, q: mesh.quaternion.clone(), parent: mesh.parent.getWorldQuaternion(new T.Quaternion()) };
    });
    if (!editor.drag.objects.length) feedback("Selecione um objeto 3D para girar", true);
    return true;
  }
  function viewportWheel(e) {
    if (editor.editing || e.target.closest("select,input")) return;
    e.preventDefault();
    const amount = (e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? stage.clientHeight : 1);
    if (!amount) return;
    if (e.ctrlKey) {
      const list = chosenSolids();
      if (!list.length) return feedback("Selecione um objeto 3D para redimensionar", true);
      const factor = Math.exp(-Math.max(-600, Math.min(600, amount)) * 1e-3);
      for (const { o } of list) o.size3 = Math.max(8, Math.min(500, Math.round(o.size3 * factor * 100) / 100));
      editor.engine.update(editor.cameraProjection);
      syncInspector();
    } else {
      editor.view[3] = Math.min(180, Math.max(40, editor.view[3] - amount * (e.shiftKey ? 0.016 : 0.08)));
      updateView();
    }
    commit();
  }

  // src/viewport/input.js
  function updateView() {
    editor.timeline.update();
    renderEditor();
  }
  function depth(z) {
    editor.view[editor.layerIndex + 4] = Math.max(-200, Math.min(200, z));
    updateView();
  }
  function startDrag(e, i) {
    if (editor.drag || !e.isPrimary || ![0, 2].includes(e.button)) return;
    e.stopPropagation();
    editor.timeline.stop();
    if (i != null) selectLayer(i);
    e.target.setPointerCapture(e.pointerId);
    const q = orientation(editor.view), n = vec(0, 0, 1).applyQuaternion(q);
    editor.drag = { i, id: e.pointerId, x: e.clientX, y: e.clientY, start: editor.view.slice(), q, n };
    if (i == null) modifiedDrag(e);
  }
  function setupCamera() {
    controls.forEach((c, i) => {
      c.oninput = () => {
        editor.view[i === 4 ? 4 + editor.layerIndex : i] = +c.value;
        updateView();
      };
      c.onchange = commit;
    });
    $("sideTurn").oninput = (e) => {
      editor.view[4 + editor.layers.length] = +e.target.value;
      updateView();
    };
    $("sideTurn").onchange = commit;
    views.forEach(
      (b, i) => b.onclick = () => {
        editor.view[4 + editor.layers.length] = 0;
        editor.view.splice(
          1,
          2,
          ...[
            [0, 0],
            [-36, 61],
            [-12, 82]
          ][i]
        );
        updateView();
        commit();
      }
    );
    $("reset").onclick = editor.timeline.reset;
    $("guides").onchange = renderEditor;
    stage.onpointerdown = (e) => {
      if (editor.editing || e.target.closest("nav,button,#moveBar")) return;
      if (e.button === 1) return middleDown(e);
      startDrag(e, null);
    };
    stage.onauxclick = (e) => {
      if (!editor.editing && e.button === 1) e.preventDefault();
    };
    stage.onpointermove = (e) => {
      if (!editor.drag || editor.drag.id !== e.pointerId) return;
      const { x, y, i, start, n } = editor.drag;
      const dx = e.clientX - x, dy = e.clientY - y;
      if (editor.drag.pan) {
        if (!editor.drag.moved && Math.hypot(dx, dy) < 4) return;
        editor.drag.moved = true;
        return pan(editor.drag.pan.x + dx / stage.clientWidth, editor.drag.pan.y + dy / stage.clientHeight);
      }
      if (editor.drag.objects) return transformSelection(dx, dy);
      if (i != null) {
        const delta = (dx * n.x - dy * n.y) / (editor.cameraProjection.scale * Math.max(0.1, n.x * n.x + n.y * n.y));
        return depth(Math.round(start[i + 4] + delta));
      }
      orbitBy(dx, dy);
      editor.drag.x = e.clientX;
      editor.drag.y = e.clientY;
      editor.drag.q = orientation(editor.view);
      updateView();
    };
    stage.onpointerup = (e) => {
      if (editor.drag?.id === e.pointerId && editor.drag.pan && !editor.drag.moved) {
        const hit = editor.drag.pan.hit;
        if (hit?.o) toggleSolid(hit.i, hit.o);
      }
    };
    stage.onlostpointercapture = (e) => {
      if (editor.drag?.id !== e.pointerId) return;
      const click = editor.drag.pan && !editor.drag.moved;
      editor.drag = null;
      if (!click) commit();
    };
    stage.addEventListener("wheel", viewportWheel, { passive: false });
    $("centerView").onclick = recenter;
    $("clearGroup").onclick = clearGroup;
    $("helpMouse").onclick = () => $("mouseKeys").showModal();
    $("closeKeys").onclick = () => $("mouseKeys").close();
    window.addEventListener("keydown", (e) => {
      if (e.target.matches("input,textarea,select")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        $(e.shiftKey ? "redo" : "undo").click();
      }
      if (!editor.editing && e.key === "Escape" && extraSelection.size) clearGroup();
      if (editor.editing && e.key === "Escape") {
        editor.shapeId = null;
        selectTool("select");
      }
      if (editor.editing && editor.shapeId && ["Backspace", "Delete"].includes(e.key)) $("delete").click();
    });
  }

  // src/layers/list.js
  var sides = ["#42875d", "#126dae", "#a74530", "#306957", "#174959"];
  var eye = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  function art(l, edit = false) {
    return backgroundArt(l) + Drawing.render(l.items, edit ? editor.shapeId : null, edit);
  }
  function svg(l, size) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 400 400">${art(l)}</svg>`;
  }
  function rebuildScene() {
    $("layers").replaceChildren();
    $("handles").replaceChildren();
    editor.engine.buildScene();
    editor.layers.forEach((l, i) => {
      const row = document.createElement("div");
      row.className = "layer";
      row.dataset.layer = i;
      if (l.star) row.classList.add("symbol");
      row.innerHTML = `<button title="Selecionar camada">${svg(l, 32)}</button><input aria-label="Nome da camada" maxlength="36"><button title="Desenhar nesta camada">\u270E</button><button title="Mostrar ou ocultar">${eye}</button>`;
      if (l.star) {
        const icon = row.firstChild;
        icon.textContent = { sun: "\u2600", planet: "\u25C9", moon: "\u263E" }[l.star];
        icon.style.color = l.star === "planet" || l.star === "moon" ? "#95dcff" : "#ffdb91";
      }
      const field = row.querySelector("input");
      field.value = l.name;
      field.onfocus = () => selectLayer(i);
      field.onchange = () => {
        field.value = l.name = field.value.trim() || "Camada";
        renderEditor();
        commit();
      };
      field.onkeydown = (e) => {
        if (e.key === "Enter") field.blur();
      };
      row.children[0].onclick = () => selectLayer(i);
      row.children[2].onclick = () => {
        selectLayer(i);
        setDrawingMode(true);
      };
      row.children[3].onclick = () => {
        l.visible = !l.visible;
        renderEditor();
        commit();
      };
      $("layers").append(row);
      const handle = document.createElement("button");
      handle.className = "handle";
      handle.dataset.layer = i;
      handle.textContent = i + 1;
      handle.onpointerdown = (e) => startDrag(e, i);
      handle.onkeydown = (e) => {
        if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
        e.preventDefault();
        selectLayer(i);
        depth(editor.view[i + 4] + (e.key === "ArrowUp" ? 5 : -5));
        commit();
      };
      $("handles").append(handle);
    });
  }

  // src/layers/actions.js
  function selectLayer(i) {
    extraSelection.clear();
    if (editor.layerIndex !== i) editor.solidId = editor.layers[i].objects?.[0]?.id || null;
    if (editor.layerIndex !== i) editor.shapeId = null;
    editor.layerIndex = i;
    renderEditor();
  }
  function setDrawingMode(value) {
    if (value) editor.timeline.stop();
    if (value) showPanel("style");
    editor.editing = value;
    if (value) stage.classList.remove("night");
    document.body.classList.toggle("editing", value);
    $("edit").classList.toggle("active", value);
    $("orbit").classList.toggle("active", !value);
    $("board").hidden = $("properties").hidden = !value;
    selectTool(editor.tool);
    $("changeMode").textContent = value ? "Ver resultado em 3D" : "\u270E\u3000Desenhar na camada";
    renderEditor();
  }
  function restructure(action) {
    editor.timeline.stop();
    const data = editor.timeline.exportData();
    action(data);
    editor.shapeId = null;
    rebuildScene();
    editor.timeline.restore(data);
    commit();
  }
  function insert(copy) {
    restructure((data) => {
      const l = copy ? structuredClone(activeLayer()) : createLayer("Camada " + (editor.layers.length + 1));
      l.uid = crypto.randomUUID();
      if (copy)
        l.objects?.forEach((o) => {
          const id = crypto.randomUUID();
          for (const mark of l.marks || []) for (const a of mark.anchors) if (a.object === o.id) a.object = id;
          if (l.motion?.body === o.id) l.motion.body = id;
          o.id = id;
        });
      if (copy)
        for (const m of l.marks || []) {
          m.id = crypto.randomUUID();
          for (const a of m.anchors) if (!a.object && a.layer === activeLayer().uid) a.layer = l.uid;
        }
      if (copy) l.name += " (c\xF3pia)";
      l.visible = true;
      editor.layers.splice(editor.layerIndex, 0, l);
      for (const f of data.frames) for (const a of [f.values, f.initial]) a.splice(4 + editor.layerIndex, 0, 0);
    });
    setDrawingMode(true);
    selectTool(copy ? "select" : "rect");
  }
  function reorder(dir) {
    restructure((data) => {
      const swap = (a, i) => {
        [a[i], a[i + dir]] = [a[i + dir], a[i]];
      };
      swap(editor.layers, editor.layerIndex);
      for (const f of data.frames) for (const a of [f.values, f.initial]) swap(a, editor.layerIndex + 4);
      editor.layerIndex += dir;
    });
  }
  function setupLayers() {
    $("edit").onclick = () => setDrawingMode(true);
    $("orbit").onclick = () => setDrawingMode(false);
    $("changeMode").onclick = () => setDrawingMode(!editor.editing);
    $("new").onclick = () => insert(false);
    $("copy").onclick = () => insert(true);
    $("remove").onclick = () => restructure((data) => {
      for (const l of editor.layers) if (l.target === activeLayer().uid) delete l.target;
      removeAnchors(
        (activeLayer().objects || []).map((o) => o.id),
        activeLayer().uid
      );
      editor.layers.splice(editor.layerIndex, 1);
      for (const f of data.frames) for (const a of [f.values, f.initial]) a.splice(4 + editor.layerIndex, 1);
      editor.layerIndex = Math.min(editor.layerIndex, editor.layers.length - 1);
    });
    $("up").onclick = () => reorder(-1);
    $("down").onclick = () => reorder(1);
    $("trace").onchange = renderEditor;
  }

  // src/flows/panel.js
  function locationOn(l, id) {
    return l[id] || [l.route === "left" ? -170 : l.route === "right" ? 170 : 0, 0];
  }
  function setupPads() {
    for (const id of ["startPad", "endPad"]) {
      const pad = $(id);
      pad.innerHTML = '<svg viewBox="0 0 400 400"></svg>';
      for (let y = -2; y <= 2; y++)
        for (let x = -2; x <= 2; x++) {
          const b = document.createElement("button");
          b.title = (id === "startPad" ? "Sa\xEDda" : "Chegada") + " \xB7 coluna " + (x + 3) + ", linha " + (y + 3);
          b.onclick = () => {
            activeLayer()[id] = [85 * x, 85 * y];
            renderEditor();
            commit();
          };
          pad.append(b);
        }
    }
    $("centerFlow").onclick = () => {
      activeLayer().startPad = [0, 0];
      activeLayer().endPad = [0, 0];
      renderEditor();
      commit();
    };
  }
  var previews = /* @__PURE__ */ new WeakMap();
  function syncPads(l) {
    const end = editor.layers.find((s) => s.uid === l.target);
    if (!end) return;
    for (const id of ["startPad", "endPad"]) {
      const pad = $(id), source = id === "startPad" ? l : end;
      const [x, y] = locationOn(l, id);
      const current = pad.children[13 + x / 85 + 5 * y / 85];
      if (pad.active !== current) {
        pad.active?.setAttribute("aria-pressed", false);
        current.setAttribute("aria-pressed", true);
        pad.active = current;
      }
      const thumb = $("layers").children[editor.layers.indexOf(source)]?.querySelector("svg");
      if (previews.get(pad) !== thumb) {
        pad.firstChild.innerHTML = source.star ? "" : thumb?.innerHTML || "";
        previews.set(pad, thumb);
      }
    }
  }
  function waterfallDemo() {
    const stack = ["Nascente", "Lago"].map((name, i) => ({
      ...createLayer(name),
      scene: "Cachoeira",
      base: true,
      map: i + 3,
      size: i ? 103 : 77,
      ink: "#0d9ec4",
      effect: "water",
      spread: 100,
      density: 110,
      speed: 4
    }));
    stack[0].target = stack[1].uid;
    const frames = [
      [223, -26, 65, 100],
      [235, 32, 72, 108],
      [190, 10, 48, 100]
    ].map((v, i) => {
      const values = v.concat([0, 0]);
      return { name: ["Queda", "Lateral", "Lago"][i], values, initial: values };
    });
    editor.editing = false;
    restore(JSON.stringify({ layers: stack, index: 0, steps: { frames, current: 0 } }));
    tab(true);
    commit();
  }
  function setupDirection() {
    $("source").onchange = () => selectLayer(+$("source").value);
    $("reverse").onclick = () => {
      activeLayer().reverse = !activeLayer().reverse;
      renderEditor();
      commit();
    };
    $("incoming").onclick = () => selectLayer(editor.layers.findIndex((l) => l.target === activeLayer().uid));
  }
  function syncDirection(l) {
    const number = (s) => editor.layers.indexOf(s) + 1;
    const label = (s) => number(s) + " \xB7 " + s.name;
    const signature = JSON.stringify([editor.layerIndex, ...editor.layers.map((o) => [o.uid, o.name])]);
    if ($("source").dataset.signature !== signature) {
      $("source").replaceChildren(...editor.layers.map((o, i) => new Option(label(o), i)));
      $("target").replaceChildren(
        new Option("Escolher camada\u2026", ""),
        ...editor.layers.filter((o) => o !== l).map((o) => new Option(label(o), o.uid))
      );
      $("source").dataset.signature = signature;
    }
    $("source").value = editor.layerIndex;
    const dest = editor.layers.find((o) => o.uid === l.target);
    const incoming = editor.layers.find((o) => o.target === l.uid);
    $("incoming").hidden = !incoming;
    if (incoming) $("incoming").textContent = "Editar liga\xE7\xE3o com " + incoming.name;
    const swap = !!l.reverse;
    const start = swap ? dest : l, end = swap ? l : dest;
    $("options").hidden = !dest;
    $("direction").textContent = dest ? (!l.visible || !dest.visible ? "Uma camada est\xE1 oculta. " : "") + start.name + (l.both ? " \u2194 " : " \u2192 ") + end.name : editor.layers.length === 1 ? "Adicione uma segunda camada para criar um fluxo." : "Escolha outra camada para criar o fluxo.";
    $("firstEndpoint").style.order = swap ? 1 : 0;
    $("firstEndpoint").firstElementChild.textContent = swap ? "Para" : "De";
    $("secondEndpoint").firstElementChild.textContent = swap ? "De" : "Para";
    $("reverse").disabled = !!l.both;
    $("widthLabel").textContent = l.effect === "path" ? "Curvatura" : "Largura";
    $("densityLabel").textContent = l.effect === "path" ? "Pulsos" : "Densidade";
    for (const [pad, layer] of [
      [$("startPad"), l],
      [$("endPad"), dest]
    ]) {
      const isFrom = layer === start;
      pad.parentNode.style.order = isFrom ? 0 : 1;
      const caption = (isFrom ? "Sa\xEDda" : "Chegada") + " \xB7 " + number(layer);
      pad.previousElementSibling.textContent = caption;
      if (pad.dataset.caption !== caption) {
        pad.dataset.caption = caption;
        pad.querySelectorAll("button").forEach((b, i) => b.title = caption + " \xB7 coluna " + (i % 5 + 1) + ", linha " + (Math.floor(i / 5) + 1));
      }
    }
    editor.layers.forEach((o, i) => {
      const role = o === start ? "De" : o === end ? "Para" : "";
      const text = role ? role + " \xB7 " + o.name : "";
      $("handles").children[i].dataset.caption = text;
      $("layers").children[i].dataset.role = role;
    });
  }

  // src/layers/terrain.js
  var repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
  var river = "M165 -25 C80 100 325 64 234 165 S52 236 148 307 S240 344 212 430";
  function hill(x, y, r) {
    return repeat(
      9,
      (i) => `<path transform="translate(${x} ${y}) scale(${r * (1 - i * 0.099)})" d="M-115 -30 Q-110 -110 -28 -125 C56 -135 124 -72 116 12 S32 88 -6 121 S-156 86 -130 29Z" fill="${["#aad687", "#99cd80", "#84c47a", "#70ba73", "#57ae70", "#459f6b", "#378e65", "#287e5b", "#1d7056"][i]}" stroke="#eaffc6" stroke-opacity=".65" vector-effect="non-scaling-stroke"/>`
    );
  }
  var maps = [
    `<rect width="400" height="400" fill="#cde59a"/>${hill(22, 90, 1.19)}${hill(366, 312, 1.45)}${hill(45, 390, 0.76)}${hill(359, 5, 0.74)}
<path d="${river}" stroke="#ecf3be" stroke-width="39" fill="none"/><path d="${river}" stroke="#43b8e6" stroke-width="27" fill="none"/><path d="${river}" stroke="#bdecff" stroke-width="2" fill="none"/>
<path d="M-10 253Q80 195 144 206T285 114T420 99" stroke="#fff" fill="none" stroke-width="6" stroke-dasharray="10 5"/>
`,
    `<rect width="400" height="400" fill="#79d9ef"/>${repeat(33, (i) => `<path d="M-5 ${i * 16 - 80} q100 -70 200 0 t220 0 v100H-5Z" fill="hsl(${191 + i * 0.7} 76% ${71 - i * 1.05}%)" stroke="#aff6ff" stroke-width="1.4"/>`)}`,
    `<rect width="400" height="400" fill="#ffce90"/>${repeat(18, (i) => `<path d="M-5 ${i * 26 - 60}l90 27 40 -11 104 39 88 -30 100 18v80H-5Z" stroke="#ffe1a9" stroke-width="3" fill="${["#f5ad68", "#e98851", "#d56a45", "#bf5338"][i % 4]}"/>`)}`
  ];
  for (const lake of [false, true]) {
    const shore = lake ? 157 : 88;
    const contour = (radius, k) => Array.from({ length: 100 }, (_, i) => {
      const a = i * Math.PI / 50, r = radius * (1 + 0.083 * Math.sin(4 * a + k) + 0.055 * Math.cos(7 * a + k) + 0.024 * Math.sin(11 * a));
      return [200 + r * Math.cos(a), 200 + r * Math.sin(a)].join(",");
    }).join(" ");
    const greens = ["#114e49", "#186859", "#23846a", "#3d9c72", "#66b678", "#9acd82", "#cbe299", "#f5e6af"];
    const blues = ["#7ceadb", "#42cfcf", "#1ebbc5", "#139ebe", "#0c82ae", "#116898", "#145787"];
    maps.push(
      `<rect width="400" height="400" fill="#154d49"/>` + greens.map(
        (c, i) => `<polygon points="${contour(shore + (7 - i) * 22, i * 0.17)}" fill="${c}" stroke="#e7fbd5" stroke-opacity=".45"/>`
      ).join("") + (lake ? "" : '<path d="M25 -24 Q192 38 153 87 T200 200" stroke="#f4edbf" stroke-width="63" fill="none"/><path d="M25 -24 Q192 38 153 87 T200 200" stroke="#58dcd2" stroke-width="48" fill="none"/>') + blues.map(
        (c, i) => `<polygon points="${contour(shore * (0.96 - i * 0.115), 1.2 + i * 0.12)}" fill="${c}" stroke="#9cf8f5" stroke-opacity=".52"/>`
      ).join("") + repeat(45, (i) => {
        const x = (i * 97 + 14) % 400, y = (i * 131 + 50) % 400;
        return Math.hypot(x - 200, y - 200) > shore + 22 ? `<g transform="translate(${x} ${y})"><ellipse cx="3" cy="4" rx="10" ry="8" fill="#164c4255"/><circle r="9" fill="#196753"/><circle cx="-2" cy="-3" r="6" fill="#5fac69"/></g>` : "";
      })
    );
  }

  // src/layers/appearance.js
  var widthOf = (l) => (l.size ?? 100) / 100;
  var heightOf = (l) => widthOf(l) * (l.ratio ?? 100) / 100;
  var fillOf = (l) => l.base ? "map" : l.fill || "none";
  var hasThickness = (l) => ["map", "solid"].includes(fillOf(l)) && (l.opacity ?? 100) === 100;
  function backgroundArt(l) {
    const image = l.fit === "none" ? "none" : "xMidYMid " + (l.fit || "slice");
    const content = {
      map: maps[l.map],
      solid: `<rect width="400" height="400" fill="${l.paint || "#6756dc"}"/>`,
      image: `<image href="${l.image || ""}" width="400" height="400" preserveAspectRatio="${image}"/>`
    }[fillOf(l)];
    return content ? `<g opacity="${(l.opacity ?? 100) / 100}">${content}</g>` : "";
  }
  var defaults = {
    size: 100,
    ratio: 100,
    opacity: 100,
    speed: 5,
    paint: "#6756dc",
    fit: "slice",
    target: "",
    effect: "water",
    spread: 75,
    density: 90,
    ink: "#118ed7",
    both: false
  };
  function syncDesign() {
    $("arrange").disabled = editor.layers.length < 2;
    const l = activeLayer();
    $("fill").value = fillOf(l);
    $("fill").querySelector("[value=map]").disabled = l.map === void 0;
    $("fitting").hidden = fillOf(l) !== "image";
    syncDirection(l);
    syncPads(l);
    for (const [key2, fallback] of Object.entries(defaults)) {
      const el = $(key2), v = l[key2] ?? fallback;
      if (key2 === "both") el.checked = v;
      else if (el.value !== String(v)) el.value = v;
      if (el.type === "range")
        el.previousElementSibling.querySelector("output").value = v + (key2 === "speed" ? "/10" : "%");
    }
  }
  function refreshDesign() {
    rebuildScene();
    renderEditor();
    commit();
  }
  function setFill(type) {
    const l = activeLayer();
    l.base = type === "map";
    l.fill = type;
    l.paint ??= defaults.paint;
    refreshDesign();
  }
  async function loadImage(file) {
    if (!file) return;
    const l = activeLayer();
    try {
      const img = await createImageBitmap(file);
      const ratio = Math.min(1, 900 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * ratio));
      canvas.height = Math.max(1, Math.round(img.height * ratio));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      img.close();
      if (!editor.layers.includes(l)) return;
      l.image = canvas.toDataURL("image/webp", 0.86);
      l.base = false;
      l.fill = "image";
      refreshDesign();
    } catch {
      alert("N\xE3o foi poss\xEDvel abrir a imagem. Tente um arquivo PNG, JPEG ou WebP.");
    }
  }
  function tab(flow) {
    showPanel(flow ? "flow" : "style");
  }
  function setupDesign() {
    $("cosmos").onclick = presetMagic;
    $("falls").onclick = waterfallDemo;
    setupPads();
    setupDirection();
    $("arrange").onclick = () => {
      editor.layers.forEach((l, i) => {
        l.size = Math.round(32 + 68 * i / (editor.layers.length - 1));
        l.ratio = 100;
      });
      setDrawingMode(false);
      editor.view[4 + editor.layers.length] = 0;
      editor.view.splice(0, 3, Math.min(112, 340 / (editor.layers.length - 1)), -35, 62);
      updateView();
      commit();
    };
    $("styleTab").onclick = () => tab(false);
    $("flowTab").onclick = () => tab(true);
    $("pyramid").onclick = pyramid;
    $("pick").onclick = () => $("upload").click();
    $("upload").onchange = (e) => {
      loadImage(e.target.files[0]);
      e.target.value = "";
    };
    $("fill").onchange = (e) => {
      if (e.target.value === "image" && !activeLayer().image) {
        syncDesign();
        $("upload").click();
      } else setFill(e.target.value);
    };
    for (const paint of ["#263353", "#6053de", "#078aca", "#10aa91", "#ff8251", "#ffffff"]) {
      const b = document.createElement("button");
      b.style.background = paint;
      b.title = paint;
      b.onclick = () => {
        activeLayer().paint = paint;
        setFill("solid");
      };
      document.querySelector(".swatches").append(b);
    }
    for (const key2 of Object.keys(defaults)) {
      const input = $(key2);
      input.oninput = () => {
        const l = activeLayer();
        if (key2 === "target" && !input.value) {
          l.reverse = false;
          l.both = false;
        }
        l[key2] = key2 === "both" ? input.checked : input.type === "range" ? +input.value : input.value;
        if (key2 === "paint") {
          l.base = false;
          l.fill = "solid";
        }
        if (key2 === "opacity" || key2 === "paint" || key2 === "fit") rebuildScene();
        renderEditor();
      };
      input.onchange = commit;
    }
  }
  function pyramid() {
    const colors2 = ["#754ae0", "#3f68e9", "#0098bc", "#10a989"];
    const names = ["Decis\xE3o", "An\xE1lise", "Processamento", "Dados brutos"];
    const stack = names.map((name, i) => {
      const s = [34, 56, 79, 104][i];
      const items = [];
      const circle = (x, y, d, color) => items.push({ id: crypto.randomUUID(), type: "circle", color, x: x - d / 2, y: y - d / 2, w: d, h: d });
      for (let j = 0; j < 4 + i * 2; j++) {
        const a = j * Math.PI * 2 / (4 + i * 2);
        circle(200 + 135 * Math.cos(a), 200 + 135 * Math.sin(a), i ? 17 : 30, "#ffffff");
      }
      circle(200, 200, 185, ["#5431b0", "#2b50bc", "#057b9e", "#08886f"][i]);
      circle(200, 200, 139, colors2[i]);
      items.push({
        id: crypto.randomUUID(),
        type: "text",
        text: "0" + (4 - i),
        x: 150,
        y: 153,
        w: 100,
        h: 94,
        color: "#ffffff"
      });
      return {
        ...createLayer(name),
        items,
        pyramid: true,
        fill: "solid",
        paint: colors2[i],
        size: s,
        effect: "path",
        route: "left",
        spread: 44,
        ink: "#eb4c26"
      };
    });
    stack.forEach((l, i) => {
      if (i) l.target = stack[i - 1].uid;
    });
    const frames = [
      [0, 0, 0, 100],
      [115, -35, 62, 100],
      [135, -12, 81, 100],
      [12, -35, 58, 100]
    ].map((v, i) => {
      const values = v.concat([0, 0, 0, 0]);
      return { name: ["Frontal", "Fluxo", "Lateral", "Pir\xE2mide"][i], values, initial: values };
    });
    editor.editing = false;
    restore(JSON.stringify({ layers: stack, index: 3, steps: { frames, current: 1 } }));
    tab(true);
    commit();
  }

  // src/drawing/effects.js
  var modifiers = [
    ["warp", "Amorfismo", 100],
    ["soft", "Desfoque", 32],
    ["alpha", "Opacidade", 100]
  ];
  function setupEffects() {
    for (const [id, title] of [
      ["pitch", "Inclina\xE7\xE3o X"],
      ["roll", "Inclina\xE7\xE3o Y"]
    ]) {
      $("angles").insertAdjacentHTML(
        "beforeend",
        '<label for="' + id + '">' + title + '<output></output></label><input id="' + id + '" type="range" min="-90" max="90">'
      );
      $(id).oninput = () => {
        activeLayer()[id] = +$(id).value;
        renderEditor();
      };
      $(id).onchange = commit;
    }
    $("plane").onchange = (e) => {
      const mode = e.target.value;
      activeLayer().pitch = mode === "XZ" ? 90 : mode === "Inclinado" ? 35 : 0;
      activeLayer().roll = mode === "YZ" ? 90 : 0;
      renderEditor();
      commit();
    };
    for (const key2 of ["organic", "surface"]) {
      const current = key2 === "organic" ? selectedShape : selectedSolid;
      for (const [name, title, max] of modifiers) {
        const id = key2 + name;
        $(key2).insertAdjacentHTML(
          "beforeend",
          '<label for="' + id + '">' + title + '<output></output></label><input id="' + id + '" type="range" min="0" max="' + max + '">'
        );
        $(id).oninput = () => {
          current()[name] = +$(id).value;
          if (editor.editing) renderSheet();
          else {
            editor.engine.buildScene();
            editor.engine.update(editor.cameraProjection);
          }
          syncEffects();
        };
        $(id).onchange = refreshDesign;
      }
      const button = document.createElement("button");
      button.textContent = "Variar contorno";
      button.onclick = () => {
        current().seed = Math.random() * 20;
        current().warp ||= 60;
        refreshDesign();
      };
      $(key2).append(button);
    }
    $("surface").insertAdjacentHTML("beforeend", '<label>Deforma\xE7\xE3o animada<input type="checkbox" id="breathe"></label>');
    const cue = document.createElement("button");
    cue.textContent = "Gravar apar\xEAncia nesta etapa";
    cue.onclick = () => {
      editor.timeline.appearance(selectedSolid());
      feedback("Apar\xEAncia gravada nesta etapa", true);
    };
    $("surface").append(cue);
    $("breathe").onchange = (e) => {
      selectedSolid().breathe = e.target.checked;
      selectedSolid().warp ||= 50;
      refreshDesign();
    };
    $("modelButton").onclick = () => $("glb").click();
    $("glb").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      e.target.value = "";
      try {
        if (file.size > 24e5) throw Error("Use GLB de at\xE9 2,4 MB.");
        const data = await file.arrayBuffer();
        const header = new DataView(data);
        if (header.getUint32(0, true) !== 1179937895) throw Error("Arquivo GLB inv\xE1lido.");
        const json = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, header.getUint32(12, true))));
        if ([...json.images || [], ...json.buffers || []].some((i) => i.uri && !i.uri.startsWith("data:")))
          throw Error("Use um GLB com recursos incorporados.");
        const bytes = new Uint8Array(data);
        let raw = "";
        for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
        addSolid({ ...makeSolid(0), model: btoa(raw), name: file.name });
      } catch (err) {
        feedback(err.message, true);
      }
    };
  }
  function syncEffects() {
    for (const [key2, o] of [
      ["organic", selectedShape()],
      ["surface", selectedSolid()]
    ]) {
      $(key2).hidden = !o || !!o.model || !!o.fixture;
      if (!o) continue;
      if (key2 === "surface") {
        $("breathe").checked = !!o.breathe;
        $("material").disabled = !!o.model || !!o.fixture;
        $("tint").disabled = !!o.model || !!o.fixture && o.fixture !== "laser";
      }
      for (const [name] of modifiers) {
        const c = $(key2 + name);
        c.value = o[name] ?? (name === "alpha" ? 100 : 0);
        c.previousElementSibling.lastElementChild.value = c.value + (name === "soft" ? " px" : "%");
      }
    }
  }

  // src/drawing/tools.js
  function renderSheet() {
    syncEffects();
    $("board").style.transform = "translate(-50%,-50%) scale(" + Math.min(1, 100 / (activeLayer().ratio || 100)) + "," + Math.min(1, (activeLayer().ratio || 100) / 100) + ")";
    const ghost = $("trace").checked ? editor.layers.map(
      (l, i) => i !== editor.layerIndex && l.visible ? `<g transform="translate(200 200) scale(${widthOf(l) / widthOf(activeLayer())} ${heightOf(l) / heightOf(activeLayer())}) translate(-200 -200)" pointer-events="none" opacity=".18">${art(l)}</g>` : ""
    ).join("") : "";
    $("sheet").innerHTML = ghost + art(activeLayer(), true);
    $("clone").disabled = $("delete").disabled = !selectedShape();
    $("sheet").style.cursor = editor.tool === "select" ? "default" : "crosshair";
  }
  function selectTool(name) {
    editor.tool = name;
    for (const b of $("tools").children) b.classList.toggle("active", editor.editing && b.dataset.tool === name);
    document.querySelector(".hint").textContent = !editor.editing ? "Arraste o fundo ou use o bot\xE3o direito para girar \xB7 Duplo clique para editar" : name === "select" ? "Arraste para mover \xB7 Use os cantos para redimensionar" : name === "text" ? "Clique para escrever \xB7 Clique duas vezes para editar" : "Arraste na prancheta para desenhar";
    if (editor.editing) renderSheet();
  }
  function change(items, id, final) {
    const changed = items !== activeLayer().items;
    activeLayer().items = items;
    editor.shapeId = id;
    if (selectedShape()) $("color").value = selectedShape().color;
    if (final) {
      if (changed) activeLayer().visible = true;
      selectTool("select");
      rebuildScene();
      renderEditor();
      commit();
    } else renderSheet();
  }
  function setupDrawing() {
    const tools = [
      ["select", "Selecionar", "M4 3L20 14L13 15L10 21Z"],
      ["rect", "Ret\xE2ngulo", "M4 4H20V20H4Z"],
      ["circle", "C\xEDrculo", "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0"],
      ["triangle", "Tri\xE2ngulo", "M12 3L22 20H2Z"],
      ["pen", "\xC0 m\xE3o livre", "M4 16L17 3L21 7L8 20L3 21ZM14 6L18 10"],
      ["text", "Texto", "M4 7V4H20V7M12 4V20M8 20H16"]
    ];
    for (const [name, title, path] of tools) {
      const b = document.createElement("button");
      b.title = title;
      b.dataset.tool = name;
      b.innerHTML = `<svg width="21" height="21" viewBox="0 0 24 24"><path stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round" d="${path}"/></svg>`;
      b.onclick = () => {
        if (!editor.editing) setDrawingMode(true);
        if (name !== "select") editor.shapeId = null;
        selectTool(name);
      };
      $("tools").append(b);
    }
    Drawing.bind($("sheet"), {
      get: () => ({
        items: activeLayer().items,
        selectedId: editor.shapeId,
        tool: editor.editing ? editor.tool : "none",
        color: $("color").value
      }),
      change
    });
    $("clone").onclick = () => {
      const c = { ...selectedShape(), id: crypto.randomUUID() };
      c.x = Math.min(400 - c.w, c.x + 15);
      c.y = Math.min(400 - c.h, c.y + 15);
      change([...activeLayer().items, c], c.id, true);
    };
    $("delete").onclick = () => change(
      activeLayer().items.filter((i) => i.id !== editor.shapeId),
      null,
      true
    );
    $("color").oninput = () => {
      if (selectedShape()) {
        selectedShape().color = $("color").value;
        renderSheet();
      }
    };
    $("color").onchange = () => {
      rebuildScene();
      renderEditor();
      commit();
    };
    for (const color of ["#293146", "#6842e9", "#1385da", "#13ad82", "#ff5927", "#ffcb35", "#ffffff"]) {
      const b = document.createElement("button");
      b.style.background = color;
      b.title = color;
      b.onclick = () => {
        $("color").value = color;
        $("color").oninput();
        $("color").onchange();
      };
      $("palette").append(b);
    }
  }

  // src/flows/renderer.js
  function renderFlows(depths, scale, top, angle, yaw) {
    const overlay = $("streams");
    if (editor.editing) return;
    const special = [];
    const project = editor.engine.project;
    function anchor(i, [x, y]) {
      return project(i, x * widthOf(editor.layers[i]), y * heightOf(editor.layers[i]));
    }
    let n = 0;
    function path(d, color, width, extra = "") {
      let el = overlay.children[n++];
      if (!el) {
        el = document.createElementNS("http://www.w3.org/2000/svg", "path");
        el.setAttribute("fill", "none");
        el.setAttribute("stroke-linecap", "round");
        overlay.append(el);
      }
      el.setAttribute("d", d);
      el.setAttribute("stroke", color);
      el.setAttribute("stroke-width", width);
      el.setAttribute("stroke-dasharray", extra || "none");
      el.classList.toggle("moving", !!extra && extra !== "3 6");
      return el;
    }
    if ($("guides").checked && !editor.layers.some((l) => l.scene === "Cachoeira")) {
      for (const x of [-182, 182])
        for (const y of [-182, 182]) {
          const pts = editor.layers.flatMap((l, i) => l.visible ? [project(i, x * widthOf(l), y * heightOf(l))] : []);
          if (pts.length > 1) path("M" + pts.join(" L"), "#42516a45", 1, "3 6");
        }
    }
    editor.layers.forEach((l, i) => {
      if (!l.visible || !l.target) return;
      const j = editor.layers.findIndex((o) => o.uid === l.target && o.visible);
      if (j < 0) return;
      const a = anchor(i, locationOn(l, "startPad")), b = anchor(j, locationOn(l, "endPad"));
      special.push(l.reverse ? { l, a: b, b: a } : { l, a, b });
    });
    magicScene(
      special,
      editor.layers.map((l, i) => ({ l, p: project(i, 0, 0) })),
      scale,
      angle
    );
    while (overlay.children.length > n) overlay.lastChild.remove();
  }

  // src/core/render.js
  function renderEditor() {
    const [gap, yaw, tilt, zoom] = editor.view;
    const depths = editor.layers.map((l, i) => ((editor.layers.length - 1) / 2 - i) * (gap + 12) + editor.view[4 + i]);
    const shown = depths.filter((_, i) => editor.layers[i].visible);
    const low = Math.min(...shown, 0), high = Math.max(...shown, 0);
    const extent = Math.max(640, 2 * Math.max(high, -low) + 320);
    const mobile = matchMedia("(max-width:740px)").matches;
    const scale = Math.min(
      stage.clientWidth / 725,
      (stage.clientHeight - (mobile ? 248 : stage.clientWidth < 620 ? 160 : 110)) / extent
    ) * zoom / 100;
    const top = mobile ? 0.545 : stage.clientWidth < 620 ? 0.56 : 0.52;
    const q = orientation(editor.view);
    const normal = vec(0, 0, 1).applyQuaternion(q);
    const panX = editor.view[5 + editor.layers.length] || 0, panY = editor.view[6 + editor.layers.length] || 0;
    editor.cameraProjection = { scale, top, q, depths, panX, panY };
    $("shadow").style.transform = "translate(" + panX * stage.clientWidth + "px," + panY * stage.clientHeight + "px)";
    editor.engine.update(editor.cameraProjection);
    const angle = Math.acos(Math.min(1, Math.abs(normal.z)));
    const projected = Math.hypot(normal.x, normal.y);
    const direction = projected > 0.01 ? [normal.x / projected, -normal.y / projected] : [0, -1];
    const sign = direction[1] > 0 ? -1 : 1;
    editor.layers.forEach((l, i) => {
      const z = depths[i], row = $("layers").children[i], h = $("handles").children[i];
      row.classList.toggle("selected", editor.layerIndex === i);
      row.lastChild.style.opacity = l.visible ? 1 : 0.35;
      row.lastChild.setAttribute("aria-pressed", l.visible);
      h.hidden = editor.layers.length === 1 || !l.visible || projected < 0.19 || gap < 15 && i !== editor.layerIndex;
      h.classList.toggle("active", i === editor.layerIndex);
      h.title = l.name + " \xB7 Arraste para ajustar a profundidade";
      const [cx, cy] = editor.engine.project(i, 0, 0);
      const offset = Math.min(stage.clientWidth * 0.44, stage.clientHeight * 0.41, 300 * scale + 20) * sign;
      h.style.left = Math.max(18, Math.min(stage.clientWidth - 18, cx - direction[1] * offset)) + "px";
      h.style.top = Math.max(24, Math.min(stage.clientHeight - 30, cy + direction[0] * offset)) + "px";
    });
    $("shadow").hidden = !shown.length || editor.layers.some((l) => l.visible && l.plot);
    const backdrop = editor.layers.find((l) => l.visible && l.plot)?.plot;
    stage.classList.toggle("plotScene", !!backdrop && !editor.editing);
    stage.style.setProperty("--plot-bg", backdrop?.bg || "#06001a");
    controls.forEach((c, i) => {
      c.value = Math.round(editor.view[i === 4 ? 4 + editor.layerIndex : i]);
      c.previousElementSibling.querySelector("output").value = c.value + [" px", "\xB0", "\xB0", "%", " px"][i];
    });
    $("sideTurn").value = Math.round(editor.view[4 + editor.layers.length] || 0);
    $("sideTurn").previousElementSibling.querySelector("output").value = $("sideTurn").value + "\xB0";
    views.forEach((v, i) => v.classList.toggle("active", i === (angle < 0.02 ? 0 : angle > 1.36 ? 2 : 1)));
    syncLab();
    syncDesign();
    syncInspector();
    renderFlows(depths, scale, top, angle, yaw);
    $("up").disabled = editor.layerIndex === 0;
    $("down").disabled = editor.layerIndex === editor.layers.length - 1;
    $("remove").disabled = editor.layers.length === 1;
    $("title").textContent = editor.editing ? activeLayer().name : editor.layers.find((l) => l.scene)?.scene || (editor.layers.some((l) => l.base) ? "Camadas do terreno" : editor.layers.some((l) => l.pyramid) ? "Pir\xE2mide de dados" : "Minha ilustra\xE7\xE3o");
    if (editor.editing) renderSheet();
  }

  // src/core/history.js
  var key = "nuwell.formas3d.v1";
  var snapshot = () => JSON.stringify({ layers: editor.layers, index: editor.layerIndex, steps: editor.timeline.exportData() });
  var past = [];
  var future = [];
  var example;
  var last;
  function save() {
    $("undo").disabled = !past.length;
    $("redo").disabled = !future.length;
    try {
      localStorage.setItem(key, last);
      $("save").textContent = "Salvo neste navegador";
    } catch {
      $("save").textContent = "Sem armazenamento local";
    }
  }
  function commit() {
    const now = snapshot();
    if (now === last) return;
    past.push(last);
    if (past.length > 50) past.shift();
    future.length = 0;
    last = now;
    save();
  }
  function restore(json) {
    extraSelection.clear();
    stopMarking();
    const data = JSON.parse(json);
    editor.layers = data.layers.map((l) => ({ uid: crypto.randomUUID(), ...l }));
    for (const l of editor.layers) {
      if (l.star && !["moon", "planet", "sun"].includes(l.star)) {
        delete l.star;
        delete l.scene;
        delete l.target;
      }
      if (l.effect && !Array.from($("effect").options).some((opt) => opt.value === l.effect)) l.effect = "dots";
    }
    editor.layerIndex = data.index;
    editor.shapeId = null;
    rebuildScene();
    editor.timeline.restore(data.steps);
    setDrawingMode(editor.editing);
  }
  function undo(from, to) {
    if (!from.length) return;
    to.push(last);
    last = from.pop();
    restore(last);
    save();
  }
  function setupHistory() {
    example = snapshot();
    last = example;
    $("undo").onclick = () => undo(past, future);
    $("redo").onclick = () => undo(future, past);
    $("example").onclick = () => {
      editor.editing = false;
      restore(example);
      commit();
    };
    $("blank").onclick = () => {
      const values = [0, 0, 0, 100, 0];
      editor.editing = true;
      restore(
        JSON.stringify({
          layers: [createLayer("Camada 1")],
          index: 0,
          steps: { frames: [{ name: "Frontal", values, initial: values }], current: 0 }
        })
      );
      selectTool("rect");
      commit();
    };
  }
  async function boot() {
    try {
      last = localStorage.getItem(key) || example;
      const refs = JSON.parse(last).layers.map((l) => l.plot?.dataKey).filter(Boolean);
      if (refs.length) await Promise.all(refs.map(loadPlotData));
      restore(last);
    } catch (err) {
      last = example;
      restore(example);
      feedback("N\xE3o foi poss\xEDvel reabrir os dados locais. Importe o arquivo novamente.", true);
    }
    save();
    new ResizeObserver(renderEditor).observe(stage);
  }

  // src/timeline/cues.js
  function captureTimes() {
    return Object.fromEntries(
      editor.layers.filter((l) => l.motion).map((l) => {
        const m = l.motion;
        return [l.uid, (player(m).time - m.t0) / (m.t1 - m.t0)];
      })
    );
  }
  function cueTransition(frame) {
    const tracks = [];
    const morphs = [];
    for (const l of editor.layers)
      for (const o of l.objects || []) {
        const to = frame.appearances?.[o.id];
        if (to) morphs.push([o, visualValues(o), to]);
      }
    for (const l of editor.layers) {
      const m = l.motion, f = frame.times?.[l.uid];
      if (!m || f == null) continue;
      const state = player(m);
      state.playing = false;
      tracks.push([state, state.time, m.t0 + f * (m.t1 - m.t0)]);
    }
    return (t) => {
      for (const [state, from, to] of tracks) state.time = from + (to - from) * t;
      for (const [o, from, to] of morphs) for (const key2 in to) o[key2] = from[key2] + (to[key2] - from[key2]) * t;
    };
  }
  function visualValues(o) {
    return { warp: o.warp || 0, soft: o.soft || 0, alpha: o.alpha ?? 100, seed: o.seed || 0 };
  }

  // src/timeline/steps.js
  function createSteps(api) {
    const footer = document.querySelector("footer");
    const play = document.getElementById("play");
    const status = document.getElementById("status");
    footer.classList.add("timeline");
    footer.innerHTML = `<div class="strip" role="group" aria-label="Etapas da apresenta\xE7\xE3o"></div>
    <div class="actions"><button aria-label="Adicionar etapa" title="Adicionar uma etapa com a vista atual">+</button>
    <button aria-label="Excluir etapa" title="Excluir etapa selecionada">\u2212</button></div>`;
    const strip = footer.querySelector(".strip");
    const [add, remove] = footer.querySelectorAll(".actions button");
    let frames = [
      [0, 0, 0, 100],
      [165, -36, 61, 100],
      [202, -12, 82, 104],
      [0, 0, 0, 100]
    ].map((camera, i) => {
      const values = camera.concat([0, 0, 0]);
      return { name: ["Frontal", "Explos\xE3o", "Lateral", "Reuni\xE3o"][i], values, initial: values.slice() };
    });
    let current = 1;
    let animation, timer, playing = false, paused = false;
    function render() {
      strip.replaceChildren();
      frames.forEach(({ name }, index) => {
        const button = document.createElement("button");
        const number = document.createElement("b");
        number.textContent = String(index + 1).padStart(2, "0");
        button.append(number, name);
        button.title = "Ajustes de c\xE2mera e profundidade s\xE3o gravados nesta etapa";
        button.onclick = () => select(index);
        strip.append(button);
      });
      remove.disabled = frames.length === 1;
      mark();
    }
    function mark() {
      status.textContent = `Etapa ${current + 1} de ${frames.length} \xB7 ${frames[current].name}`;
      Array.from(strip.children).forEach((button, index) => {
        button.classList.toggle("active", index === current);
        button.setAttribute("aria-pressed", String(index === current));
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
      play.textContent = "\u25B6\u3000Reproduzir";
    }
    function show(index) {
      current = index;
      mark();
      const start = performance.now();
      const advance = cueTransition(frames[index]);
      const from = api.read().slice();
      const to = frames[index].values;
      const instant = matchMedia("(prefers-reduced-motion: reduce)").matches;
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
        play.textContent = "\u25B6\u3000Continuar";
        return;
      }
      const index = paused ? current : 0;
      stop();
      api.before();
      playing = true;
      play.textContent = "\u2161\u3000Pausar";
      show(index);
    };
    add.onclick = () => {
      stop();
      api.before();
      const values = api.read().slice();
      frames.splice(++current, 0, { name: "Vista", values, initial: values.slice(), times: captureTimes() });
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
    window.addEventListener("keydown", (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.target.closest("input,textarea,select,[contenteditable],dialog"))
        return;
      const direction = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!direction) return;
      event.preventDefault();
      select((current + direction + frames.length) % frames.length);
      if (strip.contains(event.target)) strip.children[current].focus({ preventScroll: true });
    });
    function adjustLayers(index, count, ...depth2) {
      stop();
      for (const frame of frames) {
        frame.values.splice(4 + index, count, ...depth2);
        frame.initial.splice(4 + index, count, ...depth2);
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
      }
    };
  }

  // src/motion/renderer.js
  function mountMotion(group, l, animations, solids) {
    const m = l.motion, playerState = player(m), s = m.samples;
    const view = new T.Group();
    group.add(view);
    const pts = s.map((a) => vec(...a.slice(1)));
    const box = new T.Box3().expandByPoint(vec());
    for (const p of pts) box.expandByPoint(p);
    for (const path of m.paths) for (const p of path.pts) box.expandByPoint(vec(...p));
    for (const mark of m.markers) box.expandByPoint(vec(...mark.point));
    const center = box.getCenter(vec()), unit = 365 / (Math.max(...box.getSize(vec()).toArray()) || 1);
    view.position.set(-center.x * unit, -center.y * unit, hasThickness(l) ? 12 - box.min.z * unit : -center.z * unit);
    view.scale.setScalar(unit);
    const radius = 1 / unit;
    function stroke(points, color, opacity = 1) {
      const line = new T.Line(
        new T.BufferGeometry().setFromPoints(points),
        new T.LineBasicMaterial({ color, transparent: true, opacity })
      );
      view.add(line);
      return line;
    }
    function tube(points, color, thickness) {
      const geometry = new T.TubeGeometry(
        new T.CatmullRomCurve3(points),
        Math.min(700, Math.max(12, points.length * 2)),
        thickness * radius,
        8,
        false
      );
      const line = new T.Mesh(geometry, new T.MeshBasicMaterial({ color }));
      view.add(line);
      return line;
    }
    function sphere(r, color) {
      const ball2 = new T.Mesh(new T.SphereGeometry(r, 32, 24), new T.MeshStandardMaterial({ color, roughness: 0.36 }));
      view.add(ball2);
      return ball2;
    }
    function label(text, point, color) {
      const cv = document.createElement("canvas");
      cv.width = 256;
      cv.height = 48;
      const ctx = cv.getContext("2d");
      ctx.font = "600 30px system-ui";
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.fillText(text, 128, 34, 248);
      const texture = new T.CanvasTexture(cv);
      texture.colorSpace = T.SRGBColorSpace;
      const sprite = new T.Sprite(new T.SpriteMaterial({ map: texture, depthTest: false }));
      sprite.scale.set(145 * radius, 27 * radius, 1);
      sprite.position.copy(point);
      sprite.renderOrder = 20;
      view.add(sprite);
    }
    if (m.grid) {
      const size = 400 * radius;
      const grid = new T.GridHelper(size, 16, 10728399, 11913182);
      grid.rotation.x = Math.PI / 2;
      grid.position.set(center.x, center.y, 0);
      grid.material.transparent = true;
      grid.material.opacity = 0.43;
      view.add(grid);
      ["X", "Y", "Z"].forEach((name, k) => {
        const axis = vec().setComponent(k, 1), color = ["#c94c44", "#178a72", "#4157cc"][k];
        const end = box.max.getComponent(k) + 32 * radius, start = box.min.getComponent(k) - 14 * radius;
        const arrow = new T.ArrowHelper(
          axis,
          axis.clone().multiplyScalar(start),
          end - start,
          color,
          10 * radius,
          5 * radius
        );
        view.add(arrow);
        label(name, axis.clone().multiplyScalar(end + 14 * radius), color);
      });
    }
    m.paths.forEach((line, i) => {
      if (i === m.pathIndex && !m.path) return;
      const points = line.pts.map((p) => vec(...p));
      stroke(points, line.color || "#654be8");
      if (line.arrow) {
        const a = points.at(-2), b = points.at(-1), d = b.clone().sub(a);
        view.add(new T.ArrowHelper(d.clone().normalize(), a, d.length(), line.color, 9 * radius, 5 * radius));
      }
    });
    for (const mark of m.markers) {
      const p = vec(...mark.point);
      if (mark.text) label(mark.text, p, "#27344b");
      else sphere(mark.r || 3 * radius, "#654be8").position.copy(p);
    }
    if (m.static) return;
    if (m.path && !m.paths.length) {
      if (m.method === "formula" && pts[0].distanceTo(pts[1]) > 0) tube(pts, "#6752d6", 1.45);
      else stroke(pts, "#6752d6");
    }
    const trail = stroke(pts, "#e96837");
    const head = stroke([pts[0], pts[0]], "#e96837");
    head.frustumCulled = false;
    const projections = [];
    for (const [axis, k, color] of [
      ["xy", 2, "#4470ce"],
      ["xz", 1, "#278e76"],
      ["yz", 0, "#b959aa"]
    ]) {
      if (!m[axis]) continue;
      const project = (p) => p.clone().setComponent(k, 0);
      stroke(pts.map(project), color, 0.63);
      projections.push({ project, ball: sphere(4 * radius, color), link: stroke([vec(), vec()], color, 0.55) });
    }
    const solid = solids.get(m.body);
    const ball = solid || sphere(10 * radius, "#ff6c25");
    const arrows = ["#128561", "#e34459", "#354fc1"].map((color) => {
      const arrow = new T.ArrowHelper(vec(1, 0, 0), vec(), 1, color);
      view.add(arrow);
      return arrow;
    });
    function vector(i, start, v, enabled, factor) {
      const arrow = arrows[i], length = v.length() * factor;
      arrow.visible = enabled && length > 1e-7;
      if (!arrow.visible) return;
      arrow.position.copy(start);
      arrow.setDirection(v.clone().normalize());
      arrow.setLength(length, Math.min(length * 0.36, 12 * radius), Math.min(length * 0.24, 8 * radius));
    }
    const maxV = Math.max(...s.map((row) => sampleAt(m, row[0]).v.length()), 1e-3);
    const maxA = Math.max(...s.map((row) => sampleAt(m, row[0]).acc.length()), 1e-3);
    animations.push((now) => {
      const state = playerState;
      if (state.playing) {
        state.time = Math.min(m.t1, state.time + Math.max(0, now - (state.last ?? now)) * state.rate);
        if (state.time >= m.t1) state.playing = false;
      }
      state.last = now;
      const { p, v, acc, a } = sampleAt(m, state.time);
      ball.position.copy(p);
      if (solid) ball.position.multiplyScalar(unit).add(view.position);
      head.visible = m.trail;
      head.geometry.setFromPoints([pts[a], p]);
      trail.visible = m.trail;
      trail.geometry.setDrawRange(0, a + 1);
      for (const { project, ball: ball2, link } of projections) {
        ball2.position.copy(project(p));
        link.geometry.setFromPoints([p, ball2.position]);
        link.frustumCulled = false;
      }
      vector(0, p, v, m.velocity, 88 * radius / maxV);
      vector(1, p, acc, m.accel, 78 * radius / maxA);
      vector(2, vec(), p, m.position, 1);
      if (l === activeLayer()) showValues(m, state, p, v, acc);
      return state.playing && l.visible;
    });
  }

  // src/objects/annotations.js
  function makeAnnotations(scene, camera, planes, solids) {
    const rig = new T.Group();
    scene.add(rig);
    const entries = [];
    function mesh(geometry, color, opacity = 1) {
      const m = new T.Mesh(geometry, new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
      m.renderOrder = 40;
      rig.add(m);
      return m;
    }
    function reset() {
      for (const obj of rig.children) {
        obj.geometry.dispose();
        obj.material.dispose();
      }
      rig.clear();
      entries.length = 0;
      $("pins").replaceChildren();
      for (const l of editor.layers)
        for (const m of l.marks || []) {
          if (m.type === "pin") {
            const leader = document.createElement("i"), b = document.createElement("button");
            b.title = "Arraste o texto para reposicionar. Clique para editar.";
            $("pins").append(leader, b);
            b.onpointerdown = (e) => {
              e.stopPropagation();
              b.setPointerCapture(e.pointerId);
              const x = m.dx, y = m.dy;
              let moved = false;
              b.onpointermove = (p) => {
                const dx = p.clientX - e.clientX, dy = p.clientY - e.clientY;
                if (!moved && Math.hypot(dx, dy) < 4) return;
                moved = true;
                m.dx = x + dx;
                m.dy = y + dy;
                editor.engine.invalidate();
              };
              b.onpointerup = () => {
                b.onpointermove = null;
                if (moved) commit();
                else {
                  selectLayer(editor.layers.indexOf(l));
                  showPanel("bench");
                  $("mark-" + m.id)?.focus();
                }
              };
            };
            entries.push({ l, m, b, leader });
          } else {
            const points = m.anchors.map(() => mesh(new T.SphereGeometry(3, 14, 10), m.color));
            const beams = m.anchors.slice(1).map(
              () => [1, 3, 6].map((r, j) => mesh(new T.CylinderGeometry(r, r, 1, 10), m.color, [1, 0.23, 0.075][j]))
            );
            const pulse = mesh(new T.SphereGeometry(2.7, 12, 10), 16777215);
            pulse.renderOrder = 41;
            entries.push({ l, m, points, beams, pulse });
          }
        }
    }
    function locate(a) {
      const holder = solids.get(a.object);
      const node = a.object ? a.part == null ? holder?.children[0] : holder?.userData.parts?.[a.part]?.mesh : planes[editor.layers.findIndex((l) => l.uid === a.layer)]?.children[0];
      if (!node) return null;
      for (let p = node; p; p = p.parent) if (!p.visible) return null;
      return node.localToWorld(vec(...a.point));
    }
    function paint(ms) {
      let animating = false;
      const w = stage.clientWidth, h = stage.clientHeight;
      for (const { l, m, b, leader, points, beams, pulse } of entries) {
        const path = m.anchors.map(locate);
        const visible = l.visible && path.every(Boolean);
        if (b) {
          b.hidden = leader.hidden = !visible;
          if (!visible) continue;
          const p = path[0].project(camera);
          const x = (p.x + 1) * w / 2, y = (1 - p.y) * h / 2;
          if (b.textContent !== m.text) b.textContent = m.text || "Anota\xE7\xE3o";
          const margin = b.offsetWidth / 2 + 6;
          const left = Math.max(margin, Math.min(w - margin, x + m.dx)), top = Math.max(38, Math.min(h - 40, y + m.dy));
          b.style.cssText = `left:${left}px;top:${top}px;--pin:${m.color}`;
          leader.style.cssText = `left:${x}px;top:${y}px;width:${Math.hypot(left - x, top - y)}px;transform:rotate(${Math.atan2(top - y, left - x)}rad);--pin:${m.color}`;
          continue;
        }
        for (const node of [...points, ...beams.flat(), pulse]) node.visible = visible;
        if (!visible) continue;
        let total = 0;
        const distances = [];
        points.forEach((node, i) => {
          node.position.copy(path[i]);
          node.material.color.set(m.color);
          if (!i) return;
          const d = path[i].clone().sub(path[i - 1]), length = d.length();
          total += length;
          distances.push(length);
          for (const ray of beams[i - 1]) {
            ray.material.color.set(m.color);
            ray.position.lerpVectors(path[i - 1], path[i], 0.5);
            ray.scale.y = length;
            ray.quaternion.setFromUnitVectors(vec(0, 1, 0), d.normalize());
          }
        });
        pulse.visible = m.animate && total > 0 && !matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (pulse.visible) {
          animating = true;
          let s = ms / 2400 % 1 * total;
          for (let k = 0; k < distances.length; k++) {
            if (s < distances[k]) {
              pulse.position.lerpVectors(path[k], path[k + 1], s / distances[k]);
              break;
            }
            s -= distances[k];
          }
        }
      }
      return animating;
    }
    return { reset, paint };
  }

  // src/viewport/blur.js
  function softRenderer(renderer, scene, camera) {
    const targets = [0, 1].map(
      () => new T.WebGLRenderTarget(1, 1, { minFilter: T.LinearFilter, magFilter: T.LinearFilter })
    );
    const screen = new T.Scene(), ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const mat = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      transparent: true,
      premultipliedAlpha: true,
      uniforms: { image: { value: null }, direction: { value: new T.Vector2() }, finalPass: { value: false } },
      vertexShader: "varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader: `uniform sampler2D image;
    uniform vec2 direction;
    uniform bool finalPass;
    varying vec2 coord;
    void main(){
      vec4 sum=vec4(0.);float weight=0.;
      for(int i=-12;i<=12;i++){
        float k=float(i)*.25;
        float w=exp(-.5*k*k);
        sum+=texture2D(image,coord+k*direction)*w;weight+=w;
      }
      vec4 rgba=sum/weight;
      if(finalPass){
        rgba.rgb/=max(rgba.a,.00001);
        rgba.rgb=sRGBTransferOETF(rgba).rgb*rgba.a;
      }
      gl_FragColor=rgba;
    }`
    });
    screen.add(new T.Mesh(new T.PlaneGeometry(2, 2), mat));
    const occluder = new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide });
    const samples = /* @__PURE__ */ new Map();
    return function paint(soft) {
      if (!soft.size) {
        renderer.render(scene, camera);
        return;
      }
      const [a, b] = targets, w = renderer.domElement.width, h = renderer.domElement.height;
      const ratio = renderer.getPixelRatio();
      for (const rt of targets) rt.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
      samples.clear();
      for (const [mesh, sigma] of soft) {
        mesh.visible = false;
        if (!samples.has(sigma)) samples.set(sigma, []);
        samples.get(sigma).push(mesh);
      }
      renderer.render(scene, camera);
      const sharp = [];
      scene.traverseVisible((node) => {
        if (node.material) sharp.push([node, node.material]);
      });
      renderer.autoClear = false;
      for (const [sigma, meshes] of samples) {
        for (const [node, m] of sharp) {
          if (node.isMesh && !m.transparent) node.material = occluder;
          else node.visible = false;
        }
        meshes.forEach((mesh) => mesh.visible = true);
        renderer.setRenderTarget(a);
        renderer.clear();
        renderer.render(scene, camera);
        meshes.forEach((mesh) => mesh.visible = false);
        for (const [node, m] of sharp) {
          node.material = m;
          node.visible = true;
        }
        const u = mat.uniforms;
        u.image.value = a.texture;
        u.direction.value.set(sigma * ratio / w, 0);
        u.finalPass.value = false;
        renderer.setRenderTarget(b);
        renderer.clear();
        renderer.render(screen, ortho);
        u.image.value = b.texture;
        u.direction.value.set(0, sigma * ratio / h);
        u.finalPass.value = true;
        renderer.setRenderTarget(null);
        renderer.render(screen, ortho);
      }
      for (const mesh of soft.keys()) mesh.visible = true;
      renderer.autoClear = true;
    };
  }

  // src/viewport/engine.js
  function makeEngine() {
    const canvas = $("viewport");
    const context = canvas.getContext("webgl2", { antialias: true, alpha: true });
    if (!context) {
      canvas.insertAdjacentHTML(
        "afterend",
        '<p role="alert">A cena 3D precisa de WebGL 2. Ative a acelera\xE7\xE3o gr\xE1fica no navegador e recarregue.</p>'
      );
      throw Error("WebGL 2 indispon\xEDvel");
    }
    const renderer = new T.WebGLRenderer({ canvas, context, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    const camera = new T.PerspectiveCamera(30, 1, 1, 8e3), scene = new T.Scene(), root = new T.Group();
    camera.position.z = 2200;
    const sun = new T.DirectionalLight(16775660, 2.15);
    sun.position.set(-3, 5, 4);
    const rim = new T.DirectionalLight(13952767, 1.5);
    rim.position.set(2, 1, -3);
    scene.add(root, sun, rim, new T.HemisphereLight(16777215, 11317710, 1.6));
    const ray = new T.Raycaster(), planes = [], solids = /* @__PURE__ */ new Map(), animations = [];
    const soft = /* @__PURE__ */ new Map(), render = softRenderer(renderer, scene, camera);
    const boxes = /* @__PURE__ */ new Map();
    function highlight(ids) {
      for (const [id, box] of boxes) {
        if (ids.includes(id) && box.object === solids.get(id)) continue;
        scene.remove(box);
        box.geometry.dispose();
        box.material.dispose();
        boxes.delete(id);
      }
      for (const id of ids) {
        if (boxes.has(id) || !solids.has(id)) continue;
        const box = new T.BoxHelper(solids.get(id), 8545535);
        box.material.depthTest = false;
        box.renderOrder = 100;
        boxes.set(id, box);
        scene.add(box);
      }
      invalidate();
    }
    let queued = false;
    function invalidate() {
      if (!queued) {
        queued = true;
        requestAnimationFrame(paint);
      }
    }
    function paint(ms) {
      queued = false;
      if (editor.editing) return;
      let again = false;
      for (const fn of animations) if (fn(ms / 1e3)) again = true;
      root.updateMatrixWorld(true);
      if (annotations.paint(ms)) again = true;
      for (const box of boxes.values()) {
        box.visible = box.object.parent.visible;
        box.update();
      }
      render(soft);
      if (again) invalidate();
    }
    const annotations = makeAnnotations(scene, camera, planes, solids);
    function dispose() {
      root.traverse((obj) => {
        obj.geometry?.dispose();
        for (const m of [].concat(obj.material || [])) {
          for (const key2 of Object.keys(m)) if (m[key2]?.isTexture) m[key2].dispose();
          m.dispose();
        }
      });
      soft.clear();
      root.clear();
      planes.length = animations.length = 0;
      solids.clear();
    }
    function texture(l) {
      const image = new Image(), map = new T.Texture();
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 4;
      image.onload = () => {
        map.image = image;
        map.needsUpdate = true;
        invalidate();
      };
      image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg(l, 1024).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" '));
      return map;
    }
    function buildScene() {
      dispose();
      annotations.reset();
      editor.layers.forEach((l, i) => {
        const group = new T.Group();
        root.add(group);
        planes.push(group);
        const face = new T.Mesh(
          new T.PlaneGeometry(400, 400),
          new T.MeshBasicMaterial({
            map: texture(l),
            transparent: true,
            side: T.DoubleSide,
            alphaTest: 0.01,
            depthWrite: hasThickness(l)
          })
        );
        face.userData.surface = i;
        face.renderOrder = -1e3 - i;
        group.add(face);
        if (hasThickness(l)) {
          const edge = new T.Mesh(
            new T.BoxGeometry(400, 400, 10),
            new T.MeshStandardMaterial({ color: l.base ? sides[l.map] : l.paint })
          );
          edge.position.z = -5.25;
          group.add(edge);
        }
        for (const o of l.objects || []) addMesh(group, l, i, o);
        if (l.plot) mountPlot(group, l.plot);
        if (l.motion) mountMotion(group, l, animations, solids);
      });
      invalidate();
    }
    function addMesh(group, l, i, o) {
      const holder = new T.Group(), rotor = new T.Group();
      group.add(holder);
      holder.add(rotor);
      holder.userData.pick = { i, o };
      solids.set(o.id, holder);
      if (o.fixture) buildFixture(rotor, o);
      else if (o.model) {
        const manager = new T.LoadingManager();
        manager.setURLModifier((url) => /^(data:|blob:)/.test(url) ? url : "");
        new lib3.GLTFLoader(manager).parse(
          Uint8Array.from(atob(o.model), (c) => c.charCodeAt(0)).buffer,
          "",
          (g) => {
            if (!root.children.includes(group)) return;
            const obj = g.scene;
            obj.rotation.x = Math.PI / 2;
            const bounds = new T.Box3().setFromObject(obj);
            const size = Math.max(...bounds.getSize(vec()).toArray()) || 1;
            obj.position.copy(bounds.getCenter(vec())).multiplyScalar(-1 / size);
            obj.scale.setScalar(1 / size);
            rotor.add(obj);
            holder.userData.bottom = (bounds.max.z - bounds.min.z) / (2 * size);
            registerParts(holder, obj, o);
            position(o, l);
            syncParts();
            invalidate();
          },
          () => feedback("GLB incompat\xEDvel. Use um modelo autocontido sem compress\xE3o.", true)
        );
      } else {
        let deform2 = function(phase) {
          for (let j = 0; j < base.length; j += 3) {
            const x = base[j], y = base[j + 1], z = base[j + 2];
            const f = 1 + (o.warp || 0) / 100 * (0.2 * Math.sin(6 * x + 3 * z + phase) + 0.16 * Math.sin(6 * y + phase * 1.7) + 0.13 * Math.cos(7 * z - 3 * x - phase));
            attr.setXYZ(j / 3, x * f, y * f, z * f);
          }
          attr.needsUpdate = true;
          geometry.computeVertexNormals();
          geometry.computeBoundingSphere();
        };
        var deform = deform2;
        const geometry = [
          () => new lib3.RoundedBoxGeometry(1, 1, 1, 4, 0.045),
          () => new T.SphereGeometry(0.5, 64, 40),
          () => new T.CylinderGeometry(0.5, 0.5, 1, 64).rotateX(Math.PI / 2),
          () => new T.ConeGeometry(0.5, 1, 64).rotateX(Math.PI / 2),
          () => new T.ConeGeometry(0.707, 1, 4).rotateX(Math.PI / 2).rotateZ(Math.PI / 4),
          () => new T.OctahedronGeometry(0.6).scale(0.85, 0.85, 1.1)
        ][o.kind]();
        const metal = o.material === "metal";
        const mat = new T.MeshStandardMaterial({
          color: o.color,
          metalness: metal ? 0.63 : 0.05,
          roughness: metal ? 0.27 : 0.52,
          emissive: o.material === "neon" ? o.color : 0,
          emissiveIntensity: 0.65
        });
        const mesh = new T.Mesh(geometry, mat);
        rotor.add(mesh);
        const attr = geometry.attributes.position, base = attr.array.slice();
        let previousWarp = 0, previousSeed = 0;
        holder.userData.appearance = () => {
          const amount = o.warp || 0;
          if (previousWarp !== amount || previousSeed !== (o.seed || 0)) {
            deform2(o.seed || 0);
            previousWarp = amount;
            previousSeed = o.seed || 0;
          }
          const opacity = (o.alpha ?? 100) / 100;
          if (mat.transparent !== opacity < 1) mat.needsUpdate = true;
          mat.opacity = opacity;
          mat.transparent = opacity < 1;
          mat.depthWrite = opacity === 1;
          if (o.soft) soft.set(mesh, o.soft);
          else soft.delete(mesh);
        };
        if (o.breathe)
          animations.push((t) => {
            if (!o.warp) return false;
            deform2((o.seed || 0) + t);
            return true;
          });
      }
      if (o.spin)
        animations.push((t) => {
          rotor.rotation.z = -t * 0.7;
          return true;
        });
    }
    function position(o, l) {
      const holder = solids.get(o.id);
      if (!holder) return;
      holder.userData.appearance?.();
      holder.scale.setScalar(o.size3);
      holder.rotation.set(o.lean * Math.PI / 180, (o.bank || 0) * Math.PI / 180, -o.turn * Math.PI / 180, "ZXY");
      holder.position.set(
        o.x * widthOf(l),
        -o.y * heightOf(l),
        o.lift + o.size3 * (o.fixture ? 0 : holder.userData.bottom ?? (o.kind === 5 ? 0.66 : 0.5))
      );
    }
    function update({ scale, top, q, depths, panX = 0, panY = 0 }) {
      const w = stage.clientWidth, h = stage.clientHeight;
      if (!w || !h) return;
      if (canvas.clientWidth !== w || canvas.clientHeight !== h || canvas.width !== Math.floor(w * renderer.getPixelRatio()))
        renderer.setSize(w, h, false);
      if (canvas.height !== Math.floor(h * renderer.getPixelRatio())) renderer.setSize(w, h, false);
      camera.fov = 2 * Math.atan(h / 4400) * 180 / Math.PI;
      camera.setViewOffset(w, h, -panX * w, h * (0.5 - top - panY), w, h);
      camera.updateProjectionMatrix();
      root.quaternion.copy(q);
      root.scale.setScalar(scale);
      planes.forEach((g, i) => {
        const l = editor.layers[i];
        g.visible = l.visible;
        g.position.z = depths[i];
        g.rotation.set((l.pitch || 0) * Math.PI / 180, (l.roll || 0) * Math.PI / 180, 0);
        g.children[0].scale.set(widthOf(l), heightOf(l), 1);
        if (hasThickness(l) && g.children[1]) g.children[1].scale.set(widthOf(l), heightOf(l), 1);
        for (const o of l.objects || []) position(o, l);
      });
      root.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      invalidate();
    }
    function project(i, x, y) {
      const p = planes[i].localToWorld(vec(x, -y, 0)).project(camera);
      return [(1 + p.x) * stage.clientWidth / 2, (1 - p.y) * stage.clientHeight / 2];
    }
    function pointer(e) {
      const box = canvas.getBoundingClientRect();
      ray.setFromCamera(
        { x: 2 * (e.clientX - box.left) / box.width - 1, y: 1 - 2 * (e.clientY - box.top) / box.height },
        camera
      );
    }
    function hit(e, onlyPlane = false) {
      pointer(e);
      for (const hit2 of ray.intersectObjects(
        planes.filter((g) => g.visible),
        true
      )) {
        let node = hit2.object;
        if (!node.visible) continue;
        while (node && node.visible) node = node.parent;
        if (node) continue;
        for (let node2 = hit2.object; node2; node2 = node2.parent) {
          if (node2.userData.pick && !onlyPlane) {
            if (marking?.type === "support" && marking.obj === node2.userData.pick.o) break;
            const obj = node2.userData.pick.o;
            const part = hit2.object.userData.part;
            const base = part == null ? node2.children[0] : hit2.object;
            return {
              ...node2.userData.pick,
              part,
              worldPoint: hit2.point,
              anchor: { object: obj.id, part, point: base.worldToLocal(hit2.point.clone()).toArray() }
            };
          }
          if (node2.userData.surface !== void 0) {
            const l = editor.layers[node2.userData.surface];
            if (!onlyPlane && fillOf(l) === "none" && !l.items.length) break;
            return {
              i: node2.userData.surface,
              worldPoint: hit2.point,
              anchor: {
                layer: editor.layers[node2.userData.surface].uid,
                point: node2.worldToLocal(hit2.point.clone()).toArray()
              }
            };
          }
        }
      }
    }
    function local(e, i, z) {
      pointer(e);
      const inv = planes[i].matrixWorld.clone().invert();
      const p = ray.ray.clone().applyMatrix4(inv).intersectPlane(new T.Plane(vec(0, 0, 1), -z), vec());
      return p ? [p.x / widthOf(editor.layers[i]), -p.y / heightOf(editor.layers[i])] : [0, 0];
    }
    canvas.oncontextmenu = (e) => e.preventDefault();
    canvas.onpointerdown = (e) => {
      if (e.button !== 0 || e.altKey || e.shiftKey || e.ctrlKey) return;
      const pick = hit(e);
      if (marking && pick) {
        e.stopPropagation();
        if (marking.type === "support") {
          const target = planes[editor.layerIndex].worldToLocal(pick.worldPoint.clone());
          attachToSurface(target);
        } else placeAnchor(pick.anchor);
        return;
      }
      if (pick?.o) {
        if (pick.part != null) editor.partIndex = pick.part;
        dragSolid(e, canvas, pick.i, pick.o);
      } else if (pick) selectLayer(pick.i);
    };
    canvas.ondblclick = (e) => {
      if (e.shiftKey || e.ctrlKey || e.altKey) return;
      const p = hit(e);
      if (!marking && p && !p.o) {
        selectLayer(p.i);
        setDrawingMode(true);
      }
    };
    return { highlight, annotations, buildScene, update, project, hit, local, invalidate, solids };
  }

  // src/main.js
  editor.timeline = createSteps({
    read: () => editor.view,
    apply: (s) => {
      editor.view = s;
      renderEditor();
    },
    before: () => setDrawingMode(false),
    commit
  });
  setupHistory();
  setupLayers();
  setupDrawing();
  setupCamera();
  editor.engine = makeEngine();
  setupLab();
  setupDesign();
  setupStudio();
  setupBench();
  setupPlots();
  boot();
  return __toCommonJS(main_exports);
})();
