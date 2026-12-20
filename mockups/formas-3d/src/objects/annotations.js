import { $, stage } from '../core/dom.js';
import { commit } from '../core/history.js';
import { editor } from '../core/state.js';
import { selectLayer } from '../layers/actions.js';
import { showPanel } from './inspector.js';
import { T, vec } from '../viewport/three.js';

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
    $('pins').replaceChildren();
    for (const l of editor.layers)
      for (const m of l.marks || []) {
        if (m.type === 'pin') {
          const leader = document.createElement('i'),
            b = document.createElement('button');
          b.title = 'Arraste o texto para reposicionar. Clique para editar.';
          $('pins').append(leader, b);
          b.onpointerdown = (e) => {
            e.stopPropagation();
            b.setPointerCapture(e.pointerId);
            const x = m.dx,
              y = m.dy;
            let moved = false;
            b.onpointermove = (p) => {
              const dx = p.clientX - e.clientX,
                dy = p.clientY - e.clientY;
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
                showPanel('bench');
                $('mark-' + m.id)?.focus();
              }
            };
          };
          entries.push({ l, m, b, leader });
        } else {
          const points = m.anchors.map(() => mesh(new T.SphereGeometry(3, 14, 10), m.color));
          const beams = m.anchors
            .slice(1)
            .map(() =>
              [1, 3, 6].map((r, j) => mesh(new T.CylinderGeometry(r, r, 1, 10), m.color, [1, 0.23, 0.075][j])),
            );
          const pulse = mesh(new T.SphereGeometry(2.7, 12, 10), 0xffffff);
          pulse.renderOrder = 41;
          entries.push({ l, m, points, beams, pulse });
        }
      }
  }
  function locate(a) {
    const holder = solids.get(a.object);
    const node = a.object
      ? a.part == null
        ? holder?.children[0]
        : holder?.userData.parts?.[a.part]?.mesh
      : planes[editor.layers.findIndex((l) => l.uid === a.layer)]?.children[0];
    if (!node) return null;
    for (let p = node; p; p = p.parent) if (!p.visible) return null;
    return node.localToWorld(vec(...a.point));
  }
  function paint(ms) {
    let animating = false;
    const w = stage.clientWidth,
      h = stage.clientHeight;
    for (const { l, m, b, leader, points, beams, pulse } of entries) {
      const path = m.anchors.map(locate);
      const visible = l.visible && path.every(Boolean);
      if (b) {
        b.hidden = leader.hidden = !visible;
        if (!visible) continue;
        const p = path[0].project(camera);
        const x = ((p.x + 1) * w) / 2,
          y = ((1 - p.y) * h) / 2;
        if (b.textContent !== m.text) b.textContent = m.text || 'Anotação';
        const margin = b.offsetWidth / 2 + 6;
        const left = Math.max(margin, Math.min(w - margin, x + m.dx)),
          top = Math.max(38, Math.min(h - 40, y + m.dy));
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
        const d = path[i].clone().sub(path[i - 1]),
          length = d.length();
        total += length;
        distances.push(length);
        for (const ray of beams[i - 1]) {
          ray.material.color.set(m.color);
          ray.position.lerpVectors(path[i - 1], path[i], 0.5);
          ray.scale.y = length;
          ray.quaternion.setFromUnitVectors(vec(0, 1, 0), d.normalize());
        }
      });
      pulse.visible = m.animate && total > 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (pulse.visible) {
        animating = true;
        let s = ((ms / 2400) % 1) * total;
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

export { makeAnnotations };
