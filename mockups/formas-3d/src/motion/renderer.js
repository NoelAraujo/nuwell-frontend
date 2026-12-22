import { activeLayer } from '../core/state.js';
import { hasThickness } from '../layers/appearance.js';
import { player, sampleAt } from './model.js';
import { showValues } from './panel.js';
import { T, vec } from '../viewport/three.js';

function mountMotion(group, l, animations, solids) {
  const m = l.motion,
    playerState = player(m),
    s = m.samples;
  const view = new T.Group();
  group.add(view);
  const pts = s.map((a) => vec(...a.slice(1)));
  const box = new T.Box3().expandByPoint(vec());
  for (const p of pts) box.expandByPoint(p);
  for (const path of m.paths) for (const p of path.pts) box.expandByPoint(vec(...p));
  for (const mark of m.markers) box.expandByPoint(vec(...mark.point));
  const center = box.getCenter(vec()),
    unit = 365 / (Math.max(...box.getSize(vec()).toArray()) || 1);
  view.position.set(-center.x * unit, -center.y * unit, hasThickness(l) ? 12 - box.min.z * unit : -center.z * unit);
  view.scale.setScalar(unit);
  const radius = 1 / unit;
  function stroke(points, color, opacity = 1) {
    const line = new T.Line(
      new T.BufferGeometry().setFromPoints(points),
      new T.LineBasicMaterial({ color, transparent: true, opacity }),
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
      false,
    );
    const line = new T.Mesh(geometry, new T.MeshBasicMaterial({ color }));
    view.add(line);
    return line;
  }
  function sphere(r, color) {
    const ball = new T.Mesh(new T.SphereGeometry(r, 32, 24), new T.MeshStandardMaterial({ color, roughness: 0.36 }));
    view.add(ball);
    return ball;
  }
  function label(text, point, color) {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 48;
    const ctx = cv.getContext('2d');
    ctx.font = '600 30px system-ui';
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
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
    const grid = new T.GridHelper(size, 16, 0xa3b3cf, 0xb5c7de);
    grid.rotation.x = Math.PI / 2;
    grid.position.set(center.x, center.y, 0);
    grid.material.transparent = true;
    grid.material.opacity = 0.43;
    view.add(grid);
    ['X', 'Y', 'Z'].forEach((name, k) => {
      const axis = vec().setComponent(k, 1),
        color = ['#c94c44', '#178a72', '#4157cc'][k];
      const end = box.max.getComponent(k) + 32 * radius,
        start = box.min.getComponent(k) - 14 * radius;
      const arrow = new T.ArrowHelper(
        axis,
        axis.clone().multiplyScalar(start),
        end - start,
        color,
        10 * radius,
        5 * radius,
      );
      view.add(arrow);
      label(name, axis.clone().multiplyScalar(end + 14 * radius), color);
    });
  }
  m.paths.forEach((line, i) => {
    if (i === m.pathIndex && !m.path) return;
    const points = line.pts.map((p) => vec(...p));
    stroke(points, line.color || '#654be8');
    if (line.arrow) {
      const a = points.at(-2),
        b = points.at(-1),
        d = b.clone().sub(a);
      view.add(new T.ArrowHelper(d.clone().normalize(), a, d.length(), line.color, 9 * radius, 5 * radius));
    }
  });
  for (const mark of m.markers) {
    const p = vec(...mark.point);
    if (mark.text) label(mark.text, p, '#27344b');
    else sphere(mark.r || 3 * radius, '#654be8').position.copy(p);
  }
  if (m.static) return;
  const outlined = [];
  if (m.path && !m.paths.length) {
    if (m.method === 'formula' && pts[0].distanceTo(pts[1]) > 0) outlined.push(tube(pts, '#6752d6', 1.45));
    else outlined.push(stroke(pts, '#6752d6'));
  }
  const trail = stroke(pts, '#e96837');
  // A seleção contorna a curva e o corpo, não a grade nem os eixos.
  outlined.push(trail);
  const head = stroke([pts[0], pts[0]], '#e96837');
  head.frustumCulled = false;
  const projections = [];
  for (const [axis, k, color] of [
    ['xy', 2, '#4470ce'],
    ['xz', 1, '#278e76'],
    ['yz', 0, '#b959aa'],
  ]) {
    if (!m[axis]) continue;
    const project = (p) => p.clone().setComponent(k, 0);
    stroke(pts.map(project), color, 0.63);
    projections.push({ project, ball: sphere(4 * radius, color), link: stroke([vec(), vec()], color, 0.55) });
  }
  const solid = solids.get(m.body);
  const ball = solid || sphere(10 * radius, '#ff6c25');
  if (!solid) outlined.push(ball);
  for (const node of outlined) node.userData.outlined = true;
  const arrows = ['#128561', '#e34459', '#354fc1'].map((color) => {
    const arrow = new T.ArrowHelper(vec(1, 0, 0), vec(), 1, color);
    view.add(arrow);
    return arrow;
  });
  function vector(i, start, v, enabled, factor) {
    const arrow = arrows[i],
      length = v.length() * factor;
    arrow.visible = enabled && length > 1e-7;
    if (!arrow.visible) return;
    arrow.position.copy(start);
    arrow.setDirection(v.clone().normalize());
    arrow.setLength(length, Math.min(length * 0.36, 12 * radius), Math.min(length * 0.24, 8 * radius));
  }
  const maxV = Math.max(...s.map((row) => sampleAt(m, row[0]).v.length()), 0.001);
  const maxA = Math.max(...s.map((row) => sampleAt(m, row[0]).acc.length()), 0.001);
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
    for (const { project, ball, link } of projections) {
      ball.position.copy(project(p));
      link.geometry.setFromPoints([p, ball.position]);
      link.frustumCulled = false;
    }
    vector(0, p, v, m.velocity, (88 * radius) / maxV);
    vector(1, p, acc, m.accel, (78 * radius) / maxA);
    vector(2, vec(), p, m.position, 1);
    if (l === activeLayer()) showValues(m, state, p, v, acc);
    return state.playing && l.visible;
  });
}

export { mountMotion };
