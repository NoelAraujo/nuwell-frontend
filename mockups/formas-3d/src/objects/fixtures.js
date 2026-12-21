import { commit, restore } from '../core/history.js';
import { createLayer, editor } from '../core/state.js';
import { select } from '../core/selection.js';
import { makeSolid } from './inspector.js';
import { T, lib3 } from '../viewport/three.js';

// Optical fixtures use a common local origin at the base of the mounting post.
const fixtures = {
  table: ['Mesa', 'M2 5h20v12H2zM5 17v4m14-4v4M6 9h12M6 13h12'],
  laser: ['Laser', 'M2 8h12v8H2zM14 10h3v4h-3M18 12h6'],
  lens: ['Lente', 'M12 2Q3 10 12 18Q21 10 12 2ZM12 18v4M7 22h10'],
  mirror: ['Espelho', 'M5 3l14 14M3 5l14 14M12 14v8M6 22h12'],
  screen: ['Anteparo', 'M3 3h18v14H3zM12 17v5M6 22h12M10 10h4M12 8v4'],
};
function fixture(key, x = 0, y = 0) {
  return {
    ...makeSolid(0, x, -y),
    fixture: key,
    name: fixtures[key][0],
    color: key === 'laser' ? '#234e86' : '#41526d',
  };
}
function buildFixture(rotor, o) {
  const g = new T.Group();
  rotor.add(g);
  g.scale.setScalar(1 / 80);
  const metal = 0x8ea2bb,
    dark = 0x273548,
    black = 0x172338;
  function mesh(geometry, c, x, y, z) {
    const m = new T.Mesh(geometry, new T.MeshStandardMaterial({ color: c, metalness: 0.32, roughness: 0.36 }));
    m.position.set(x, y, z);
    g.add(m);
    return m;
  }
  const box = (w, d, h, c, x, y, z) =>
    mesh(new lib3.RoundedBoxGeometry(w, d, h, 2, Math.min(1.6, w / 6, d / 6, h / 6)), c, x, y, z);
  function drum(r, h, c, x, y, z, axial = false) {
    const geo = new T.CylinderGeometry(r, r, h, 36);
    if (axial) geo.rotateZ(Math.PI / 2);
    else geo.rotateX(Math.PI / 2);
    return mesh(geo, c, x, y, z);
  }
  if (o.fixture === 'table') {
    box(456, 296, 17, black, 0, 0, -13);
    const plate = new T.Shape();
    plate.moveTo(-228, -148);
    plate.lineTo(228, -148);
    plate.lineTo(228, 148);
    plate.lineTo(-228, 148);
    plate.closePath();
    for (let x = -14; x <= 14; x++) {
      for (let y = -9; y <= 9; y++) {
        const hole = new T.Path();
        hole.absarc(x * 15, y * 15, 1.75, 0, Math.PI * 2, true);
        plate.holes.push(hole);
      }
    }
    const plateGeometry = new T.ExtrudeGeometry(plate, {
      depth: 6,
      bevelEnabled: false,
      curveSegments: 16,
    });
    plateGeometry.translate(0, 0, -6.2);
    mesh(plateGeometry, 0x9dacc4, 0, 0, 0);
    for (const x of [-198, 198]) for (const y of [-121, 121]) drum(15, 14, dark, x, y, -27);
    return;
  }
  box(43, 35, 5, dark, 0, 0, 3);
  for (const x of [-16, 16]) for (const y of [-11, 11]) drum(2.6, 2, metal, x, y, 6);
  drum(9, 23, black, 0, 0, 17);
  drum(5, 24, metal, 0, 0, 34);
  drum(8, 6, dark, 0, 0, 39);
  drum(3, 13, black, 10, 0, 22, true);
  if (o.fixture === 'laser') {
    box(66, 32, 32, o.color, 0, 0, 60);
    for (let x = -26; x < 16; x += 5) box(2, 32.5, 32.5, dark, x, 0, 60);
    drum(13, 10, black, 37, 0, 60, true);
    drum(8, 3, metal, 43, 0, 60, true);
    drum(5, 3, 0xff2121, 45, 0, 60, true).material.emissive.setHex(0xe01212);
    drum(3, 2, 0x29f09d, 24, 0, 77).material.emissive.setHex(0x009967);
  } else if (o.fixture === 'lens') {
    mesh(new T.TorusGeometry(29, 4.2, 12, 64).rotateY(Math.PI / 2), dark, 0, 0, 60);
    mesh(new T.TorusGeometry(25, 1.5, 10, 64).rotateY(Math.PI / 2), metal, 0, 0, 60);
    const lens = mesh(new T.SphereGeometry(25, 48, 24), 0x79ddff, 0, 0, 60);
    lens.scale.x = 0.24;
    Object.assign(lens.material, { transparent: true, opacity: 0.29, depthWrite: false });
  } else if (o.fixture === 'mirror') {
    const frame = new T.Group();
    g.add(frame);
    for (const part of [box(5, 53, 47, black, 3, 0, 60), box(1, 48, 42, 0x9be5fd, 0, 0, 60)]) frame.attach(part);
    frame.rotation.z = -Math.PI / 4;
  } else {
    box(81, 6, 77, dark, 0, 3, 60);
    box(74, 1, 70, 0xf6fbff, 0, -0.5, 60);
    for (let k = -3; k <= 3; k++) {
      box(0.35, 0.25, 69, 0xb0c2d2, k * 10, -1.1, 60);
      box(72, 0.25, 0.35, 0xb0c2d2, 0, -1.1, 60 + k * 10);
    }
  }
}

function benchDemo() {
  const l = createLayer('Bancada óptica');
  l.scene = l.name;
  // A mesa é o fundo da montagem: começa presa para não sair do lugar ao arrastar as peças.
  const table = { ...fixture('table'), locked: true },
    laser = fixture('laser', -155, -65),
    lens = fixture('lens', -22, -65);
  const mirror = fixture('mirror', 110, -65),
    screen = fixture('screen', 110, 90);
  l.objects = [table, laser, lens, mirror, screen];
  const anchor = (o, x = 0, y = 0, z = 60) => ({ object: o.id, point: [x / 80, y / 80, z / 80] });
  const pin = (text, p, dx, dy) => ({
    id: crypto.randomUUID(),
    type: 'pin',
    text,
    anchors: [p],
    dx,
    dy,
    color: '#4053bb',
  });
  l.marks = [
    {
      id: crypto.randomUUID(),
      type: 'beam',
      color: '#ff233f',
      animate: true,
      anchors: [anchor(laser, 47), anchor(lens), anchor(mirror, -1), anchor(screen, -1, -2)],
    },
    pin('Fonte laser', anchor(laser, 0, 0, 76), -47, -76),
    pin('Lente', anchor(lens, 0, 0, 91), -34, -74),
    pin('Espelho a 45°', anchor(mirror, 0, 0, 79), 79, 65),
    pin('Anteparo', anchor(screen, 0, -2, 92), 46, -72),
  ];
  const frames = [
    [0, 24, 54, 116],
    [0, 0, 8, 112],
    [0, -36, 67, 118],
  ].map((values, i) => {
    values.push(0);
    return { name: ['Montagem', 'Vista superior', 'Trajeto'][i], values, initial: values.slice() };
  });
  editor.editing = false;
  editor.solidId = laser.id;
  restore(JSON.stringify({ layers: [l], index: 0, steps: { frames, current: 0 } }));
  select('solid', 0, laser.id);
  commit();
}

export { benchDemo, buildFixture, fixture, fixtures };
