import { parseGraph } from './reader.js';
import { T, vec } from '../viewport/three.js';

const plotLive = new WeakMap();
function mountPlot(group, config) {
  const { series, limits, palette, names } = parseGraph(config);
  const scale = 365 / Math.max(...limits.map(([lo, hi]) => hi - lo));
  const center = limits.map(([lo, hi]) => (lo + hi) / 2);
  const dimensions = limits.map(([lo, hi]) => (hi - lo) * scale);
  const pos = (x, y, z) => vec(x - center[0], y - center[1], z - center[2]).multiplyScalar(scale);
  const colors = palette.map((c) => new T.Color(c));
  function grad(v) {
    const f = Math.min(0.999999, Math.max(0, v)) * (colors.length - 1),
      k = Math.floor(f);
    return colors[k].clone().lerp(colors[k + 1], f - k);
  }
  const live = [];
  plotLive.set(config, live);
  const box = new T.BoxGeometry(...dimensions);
  const frame = new T.LineSegments(
    new T.EdgesGeometry(box),
    new T.LineBasicMaterial({ color: 0x959bb2, transparent: true, opacity: 0.53 }),
  );
  box.dispose();
  group.add(frame);
  const labels = new T.Group();
  group.add(labels);
  names.forEach((name, i) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.font = '48px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(name, 48, 65);
    const map = new T.CanvasTexture(canvas);
    const sprite = new T.Sprite(new T.SpriteMaterial({ map, depthTest: false }));
    sprite.scale.setScalar(39);
    sprite.renderOrder = 15;
    sprite.position.fromArray(dimensions.map((d, j) => (j === i ? 0 : -d / 2 - 19)));
    if (i === 2) sprite.position.y *= -1;
    labels.add(sprite);
  });
  live.axes = () => {
    frame.visible = labels.visible = config.axes !== false;
  };
  live.axes();
  for (const [i, s] of series.entries()) {
    const set = config.settings[i],
      layer = new T.Group();
    group.add(layer);
    let adjust = () => {};
    if (s.kind === 'points' || s.kind === 'line') {
      const coords = [],
        rgb = [],
        vals = s.scalar || s.z;
      let lo = Infinity,
        hi = -Infinity;
      for (const v of vals) {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
      for (let j = 0; j < s.x.length; j++) {
        coords.push(...pos(s.x[j], s.y[j], s.z[j]).toArray());
        rgb.push(...(s.ink ? new T.Color(s.ink) : grad((vals[j] - lo) / (hi - lo || 1))).toArray());
      }
      const geom = new T.BufferGeometry();
      geom.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
      geom.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
      if (s.kind === 'line') layer.add(new T.Line(geom, new T.LineBasicMaterial({ vertexColors: true })));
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
           }`,
        });
        const points = new T.Points(geom, mat);
        layer.add(points);
        points.onBeforeRender = (renderer) => (mat.uniforms.size.value = set.size * 0.51 * renderer.getPixelRatio());
      }
    } else if (s.kind === 'volume') {
      const axes = [s.x, s.y, s.z];
      const slices = [];
      let peak = 0;
      if (s.values) {
        const field = s.values;
        if (field.length !== s.x.length) throw Error('vol requer uma matriz de dimensões x × y × z.');
        for (const col of field) {
          if (col.length !== s.y.length) throw Error('Dimensão Y de vol incorreta.');
          for (const row of col) {
            if (row.length !== s.z.length) throw Error('Dimensão Z de vol incorreta.');
            for (const v of row) {
              if (!Number.isFinite(v)) throw Error('Valor inválido em vol.');
              peak = Math.max(peak, Math.abs(v));
            }
          }
        }
      }
      for (let axis = 0; axis < 3; axis++) {
        const u = (axis + 1) % 3,
          v = (axis + 2) % 3;
        const w = axes[u].length,
          h = axes[v].length;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 384;
        const ctx = canvas.getContext('2d'),
          map = new T.CanvasTexture(canvas);
        map.colorSpace = T.SRGBColorSpace;
        const plane = new T.Mesh(
          new T.PlaneGeometry(dimensions[u], dimensions[v]),
          new T.MeshBasicMaterial({ map, side: T.DoubleSide, transparent: true, depthWrite: false }),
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
          const temp = document.createElement('canvas');
          temp.width = w;
          temp.height = h;
          const g = temp.getContext('2d'),
            img = g.createImageData(w, h),
            ix = [];
          ix[axis] = at;
          for (let a = 0; a < w; a++)
            for (let b = 0; b < h; b++) {
              ix[u] = a;
              ix[v] = b;
              const [i, j, k] = ix;
              const waist = s.waist * Math.hypot(1, (2 * s.z[k]) / (s.waist * s.waist));
              const amplitude = s.values
                ? Math.abs(s.values[i][j][k]) / (peak || 1)
                : (s.waist / waist) * Math.exp(-(s.x[i] ** 2 + s.y[j] ** 2) / (waist * waist));
              const color = grad(amplitude).convertLinearToSRGB();
              img.data.set([255 * color.r, 255 * color.g, 255 * color.b, 255], 4 * ((h - b - 1) * w + a));
            }
          g.putImageData(img, 0, 0);
          ctx.drawImage(temp, 0, 0, 384, 384);
          ctx.fillStyle = '#17091b88';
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
      const n = s.z.length,
        m = s.z[0].length,
        coords = [],
        indices = [],
        values = [];
      let lo = Infinity,
        hi = -Infinity;
      for (let j = 0; j < n; j++)
        for (let k = 0; k < m; k++) {
          const x = s.x[j][k],
            y = s.y[j][k],
            z = s.z[j][k];
          coords.push(...pos(x, y, z).toArray());
          const value = s.radial ? Math.hypot(x, y, z) : z;
          values.push(value);
          lo = Math.min(lo, value);
          hi = Math.max(hi, value);
          const a = j * m + k;
          if (s.kind === 'wire') {
            if (j + 1 < n) indices.push(a, a + m);
            if (k + 1 < m) indices.push(a, a + 1);
          } else if (j + 1 < n && k + 1 < m) indices.push(a, a + 1, a + m, a + 1, a + m + 1, a + m);
        }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
      geo.setIndex(indices);
      if (s.kind === 'wire') {
        const lines = new T.LineSegments(
          geo,
          new T.LineBasicMaterial({ color: s.ink || '#2176aa', transparent: true }),
        );
        lines.renderOrder = 4;
        layer.add(lines);
      } else {
        geo.setAttribute(
          'color',
          new T.Float32BufferAttribute(
            values.flatMap((v) => grad((v - lo) / (hi - lo || 1)).toArray()),
            3,
          ),
        );
        geo.computeVertexNormals();
        const mat = new T.MeshPhongMaterial({
          vertexColors: true,
          side: T.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
          shininess: 14,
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
        mat.transparent = s.kind === 'volume' || set.opacity < 100;
        mat.needsUpdate = true;
      }
    };
    live[i]();
  }
}

export { mountPlot, plotLive };
