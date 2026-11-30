import * as THREE from 'three';

/** Retângulo de cantos arredondados centrado na origem. */
export function formaArredondada(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  const raio = Math.max(0.0005, Math.min(r, w / 2, h / 2));
  s.moveTo(x + raio, y);
  s.lineTo(x + w - raio, y);
  s.absarc(x + w - raio, y + raio, raio, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - raio);
  s.absarc(x + w - raio, y + h - raio, raio, 0, Math.PI / 2, false);
  s.lineTo(x + raio, y + h);
  s.absarc(x + raio, y + h - raio, raio, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + raio);
  s.absarc(x + raio, y + raio, raio, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** Plano de cantos arredondados com UV NORMALIZADA (0..1) sobre a caixa: a textura cobre a tela inteira. */
export function planoArredondado(w: number, h: number, r: number): THREE.ShapeGeometry {
  const g = new THREE.ShapeGeometry(formaArredondada(w, h, r), 14);
  const p = g.attributes.position!;
  const uv = g.attributes.uv!;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + w / 2) / w, (p.getY(i) + h / 2) / h);
  uv.needsUpdate = true;
  return g;
}

/**
 * Corpo fino com canto grande em planta e borda abaulada. Usa ExtrudeGeometry (e
 * não RoundedBoxGeometry) porque o raio em planta é maior que a espessura.
 * Espessura total = D; centrado em z.
 */
export function placa(W: number, H: number, D: number, R: number, bev: number): THREE.ExtrudeGeometry {
  const profundidade = Math.max(0.0001, D - 2 * bev);
  const g = new THREE.ExtrudeGeometry(formaArredondada(W - 2 * bev, H - 2 * bev, R - bev), {
    depth: profundidade,
    bevelEnabled: true,
    bevelThickness: bev,
    bevelSize: bev,
    bevelSegments: 6,
    curveSegments: 22,
  });
  g.translate(0, 0, -profundidade / 2);
  return g;
}

/** Apoia o objeto em y = 0 (base tocando o chão). */
export function pousar<T extends THREE.Object3D>(objeto: T): T {
  objeto.updateMatrixWorld(true);
  const caixa = new THREE.Box3().setFromObject(objeto);
  objeto.position.y -= caixa.min.y;
  objeto.updateMatrixWorld(true);
  return objeto;
}
