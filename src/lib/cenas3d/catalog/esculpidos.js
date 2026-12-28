import { roundedBox, T } from '../three.js';

/** Corpos esculpidos do bloco `movimento`. Virados para +X, com a base em z = 0; quem usa os centraliza. */
export const fis = (o) => new T.MeshPhysicalMaterial(o);
const aco = () => fis({ color: 0xdfe4ea, metalness: 1, roughness: 0.16 });
export const latao = () => fis({ color: 0xd9a441, metalness: 1, roughness: 0.2 });

export function pintura(w, h, desenhar, cor = true) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  desenhar(canvas.getContext('2d'), w, h);
  const textura = new T.CanvasTexture(canvas);
  if (cor) textura.colorSpace = T.SRGBColorSpace;
  textura.anisotropy = 8;
  return textura;
}
export function malha(geometria, material, pos, pai) {
  const m = new T.Mesh(geometria, material);
  if (pos) m.position.set(...pos);
  m.castShadow = m.receiveShadow = true;
  pai.add(m);
  return m;
}
export function torno(perfil, material, pai) {
  const g = new T.LatheGeometry(
    perfil.map((p) => new T.Vector2(...p)),
    64,
  ).rotateX(Math.PI / 2);
  return malha(g, material, null, pai);
}
function afilado(pts, r0, r1, m, pai, seg = 28, lados = 10) {
  const curva = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p)));
  const g = new T.TubeGeometry(curva, seg, 1, lados);
  const p = g.attributes.position;
  const v = new T.Vector3();
  for (let i = 0; i <= seg; i++) {
    const c = curva.getPointAt(i / seg);
    const r = r0 + ((r1 - r0) * i) / seg;
    for (let j = 0; j <= lados; j++) {
      const k = i * (lados + 1) + j;
      v.fromBufferAttribute(p, k).sub(c).multiplyScalar(r).add(c);
      p.setXYZ(k, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return malha(g, m, null, pai);
}

/** Mapas caros de desenhar: um por combinação de cores, para todas as bolas. */
const guardados = new Map();
function guardado(chave, criar) {
  if (!guardados.has(chave)) guardados.set(chave, criar());
  return guardados.get(chave);
}

/** Icosaedro truncado exato: a face atingida pela direção diz a cor, e a distância à borda, a costura. */
function mapasDaBola(gomo, fundo) {
  const f = (1 + Math.sqrt(5)) / 2;
  const P = [];
  for (const a of [-1, 1]) for (const b of [-f, f]) P.push([0, a, b], [a, b, 0], [b, 0, a]);
  const un = (v) => v.map((c) => c / Math.hypot(...v));
  const F = P.map((p) => [un(p), 0.9393, 1]);
  const perto = (a, b) => Math.hypot(...a.map((c, n) => c - b[n])) < 2.01;
  for (let i = 0; i < 12; i++)
    for (let j = i + 1; j < 12; j++)
      for (let l = j + 1; l < 12; l++)
        if (perto(P[i], P[j]) && perto(P[j], P[l]) && perto(P[i], P[l]))
          F.push([un(P[i].map((c, n) => c + P[j][n] + P[l][n])), 0.915, 0]);
  const [W, H] = [1024, 512];
  const cor = new ImageData(W, H);
  const rel = new ImageData(W, H);
  const rgb = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
  const [cg, cf] = [rgb(gomo), rgb(fundo)];
  for (let y = 0, i = 0; y < H; y++) {
    const la = (Math.PI * (y + 0.5)) / H;
    for (let x = 0; x < W; x++, i += 4) {
      const lo = (2 * Math.PI * (x + 0.5)) / W;
      const d = [-Math.cos(lo) * Math.sin(la), Math.cos(la), Math.sin(lo) * Math.sin(la)];
      let [a, b, p] = [-9, -9, 0];
      for (const [n, h, q] of F) {
        const v = (d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) / h;
        if (v > a) [b, a, p] = [a, v, q];
        else if (v > b) b = v;
      }
      const borda = a - b;
      const costura = Math.min(1, borda / 0.02);
      const c = p ? cg : cf;
      const k = 0.55 + 0.45 * Math.min(1, borda / 0.012);
      cor.data.set([c[0] * k, c[1] * k, c[2] * k, 255], i);
      const alto = 255 * Math.sqrt(1 - (1 - costura) ** 2) - Math.random() * 7;
      rel.data.set([alto, alto, alto, 255], i);
    }
  }
  return [pintura(W, H, (c) => c.putImageData(cor, 0, 0)), pintura(W, H, (c) => c.putImageData(rel, 0, 0), false)];
}

export function bola(gomo = '#1a1c22') {
  const no = new T.Group();
  const [map, bumpMap] = guardado(gomo, () => mapasDaBola(new T.Color(gomo).getHex(), 0xf5f5f2));
  const material = fis({ map, bumpMap, bumpScale: 2.2, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.3 });
  const esfera = malha(new T.SphereGeometry(10, 64, 40), material, [0, 0, 10], no);
  return { no, rolar: (s) => (esfera.rotation.y = s / 10) };
}

export function foguete(cor = '#d8372f') {
  const no = new T.Group();
  const branco = fis({ color: 0xf0f1f3, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.15 });
  const tinta = fis({ color: cor, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 });
  const perfil = (z) => 8.4 * Math.sin(Math.PI * Math.min(1, Math.max(0, 0.2 + (0.8 * (z - 8)) / 58))) ** 0.72;
  const trecho = (a, b, m, folga = 0) =>
    torno(
      Array.from({ length: 33 }, (_, i) => {
        const z = a + ((b - a) * i) / 32;
        return [Math.max(0.001, perfil(z) + folga), z];
      }),
      m,
      no,
    );
  trecho(8, 48, branco);
  trecho(48, 66, tinta);
  trecho(47.3, 48.2, aco(), 0.12);
  trecho(17, 18, tinta, 0.1);
  trecho(19.5, 20, tinta, 0.1);
  torno(
    [
      [0, 9],
      [5.6, 9],
      [5.4, 7.6],
      [3.4, 6],
      [3, 4.4],
      [4.6, 1],
      [4.1, 1],
      [2.4, 4.6],
      [0, 5],
    ],
    fis({ color: 0x545c68, metalness: 1, roughness: 0.32, side: T.DoubleSide }),
    no,
  );
  const f = new T.Shape();
  f.moveTo(5.2, 22);
  f.bezierCurveTo(11, 20, 17, 13, 17.5, 0);
  f.lineTo(15.4, 0);
  f.bezierCurveTo(13.5, 6, 9.5, 8.4, 4.6, 9.4);
  const g = new T.ExtrudeGeometry(f, {
    depth: 1,
    bevelEnabled: true,
    bevelSize: 0.45,
    bevelThickness: 0.45,
    bevelSegments: 4,
    curveSegments: 28,
  })
    .translate(0, 0, -0.5)
    .rotateX(Math.PI / 2);
  for (let i = 0; i < 3; i++) malha(g, tinta, null, no).rotation.z = (i * 2 * Math.PI) / 3 + Math.PI / 6;
  for (const [z, r] of [
    [39, 3],
    [30, 2.2],
  ]) {
    const j = new T.Group();
    j.position.set(0, -perfil(z) + 0.15, z);
    no.add(j);
    malha(new T.TorusGeometry(r, 0.62, 20, 48).rotateX(Math.PI / 2), aco(), null, j);
    malha(
      new T.SphereGeometry(r, 40, 20).scale(1, 0.28, 1),
      fis({ color: 0x123a5e, roughness: 0.04, clearcoat: 1 }),
      null,
      j,
    );
  }
  return { no };
}

export function barata() {
  const no = new T.Group();
  const veios = pintura(512, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#6d2f0f');
    g.addColorStop(0.6, '#8f4518');
    g.addColorStop(1, '#a9602a');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(50,18,4,.42)';
    for (let i = -14; i < 30; i++) {
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(0, h * 0.5 + (i - 8) * 5);
      c.bezierCurveTo(w * 0.35, h * 0.5 + (i - 8) * 13, w * 0.7, h * 0.5 + (i - 8) * 16, w, h * 0.5 + (i - 8) * 14);
      c.stroke();
    }
  });
  const verniz = { roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12 };
  const asaM = fis({ map: veios, bumpMap: veios, bumpScale: 0.6, ...verniz, side: T.DoubleSide });
  const casco = fis({ color: 0x5a260c, ...verniz });
  const claro = fis({ color: 0xb8793a, ...verniz });
  const perna = fis({ color: 0x6f3413, ...verniz });
  // Abdome em anéis
  for (let i = 0; i < 8; i++) {
    const u = i / 7;
    malha(new T.SphereGeometry(1, 40, 20), casco, [-2 - i * 3.1, 0, 5.2], no).scale.set(
      3.1,
      9.6 * Math.sqrt(1 - (u * 0.86) ** 2.4),
      2.5 - u * 0.9,
    );
  }
  // Asas: meia casca em gota, uma por cima da outra
  const asa = (lado, z, giro) => {
    const N = 40;
    const K = 20;
    const pos = [];
    const uv = [];
    const idx = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const larg = 10.4 * Math.sin(Math.PI * (0.18 + 0.79 * u)) ** 0.55;
      for (let j = 0; j <= K; j++) {
        const w = j / K;
        const y = -1.6 + (larg + 1.6) * w;
        pos.push(
          5 - 33 * u,
          lado * y,
          z + 3.1 * Math.sqrt(Math.max(0, 1 - (y / (larg + 0.4)) ** 2)) * (1 - 0.35 * u) - 0.5 * u,
        );
        uv.push(u, 0.5 + lado * w * 0.45);
      }
    }
    for (let i = 0; i < N; i++)
      for (let j = 0; j < K; j++) {
        const a = i * (K + 1) + j;
        idx.push(a, a + 1, a + K + 1, a + 1, a + K + 2, a + K + 1);
      }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    malha(g, asaM, null, no).rotation.z = giro;
  };
  asa(1, 5.7, 0.015);
  asa(-1, 6.05, -0.015);
  // Pronoto: escudo com a borda clara
  malha(new T.SphereGeometry(1, 56, 32), claro, [8.4, 0, 6.1], no).scale.set(6.5, 9.6, 2.6);
  malha(new T.SphereGeometry(1, 56, 32), casco, [8.1, 0, 6.5], no).scale.set(5.3, 8.1, 2.6);
  // Cabeça
  malha(new T.SphereGeometry(1, 40, 28), casco, [14, 0, 4.6], no).scale.set(2.6, 3.3, 2.9);
  for (const l of [-1, 1]) {
    malha(
      new T.SphereGeometry(1, 28, 20),
      fis({ color: 0x0d0a09, roughness: 0.1, clearcoat: 1 }),
      [14.6, l * 2.5, 5.3],
      no,
    ).scale.set(1.2, 0.9, 1.5);
    afilado(
      [
        [16, l * 1.3, 5.6],
        [20, l * 4, 10],
        [26, l * 9, 12],
        [31, l * 16, 9.5],
      ],
      0.34,
      0.07,
      perna,
      no,
      60,
      8,
    );
    afilado(
      [
        [15.6, l * 0.9, 3],
        [17.4, l * 1.6, 1.8],
        [18, l * 1.2, 0.6],
      ],
      0.3,
      0.12,
      claro,
      no,
    );
    afilado(
      [
        [-23, l * 2.6, 5],
        [-27, l * 4.2, 5.8],
        [-31, l * 5, 6.4],
      ],
      0.55,
      0.1,
      casco,
      no,
    );
  }
  const patas = [];
  [
    [9, 5, 12, 12.5, 18],
    [3, 6, 1, 13.5, -1],
    [-4, 6, -12, 13, -22],
  ].forEach(([x, , jx, jy, fx], i) => {
    for (const l of [-1, 1]) {
      const p = new T.Group();
      p.position.set(x, l * 3, 4);
      no.add(p);
      const [J, F] = [
        [jx - x, l * (jy - 5), 4.6],
        [fx - x, l * (jy + 1.5), -3.6],
      ];
      afilado([[0, 0, 0], [J[0] * 0.45, J[1] * 0.5, 3.4], J], 1.25, 0.62, perna, p);
      afilado([J, [(J[0] + F[0]) / 2, (J[1] + F[1]) / 2, 0.2], F], 0.58, 0.3, perna, p);
      afilado(
        [F, [F[0] + (i ? -2 : 2), F[1] + l * 1.4, -3.75], [F[0] + (i ? -4.4 : 4.4), F[1] + l * 2, -3.8]],
        0.26,
        0.12,
        perna,
        p,
      );
      for (let e = 1; e < 6; e++) {
        const u = e / 6;
        const b = [
          J[0] + (F[0] - J[0]) * u,
          J[1] + (F[1] - J[1]) * u,
          J[2] + (F[2] - J[2]) * u - Math.sin(Math.PI * u) * 0.4,
        ];
        afilado(
          [
            b,
            [b[0] + (i ? -0.9 : 0.9), b[1] + l * 0.5, b[2] - 0.5],
            [b[0] + (i ? -1.7 : 1.7), b[1] + l * 0.7, b[2] - 0.9],
          ],
          0.13,
          0.03,
          perna,
          p,
          4,
          5,
        );
      }
      patas.push([p, (i + (l > 0 ? 0 : 1)) * Math.PI]);
    }
  });
  return { no, rolar: (s) => patas.forEach(([p, f]) => (p.rotation.z = 0.2 * Math.sin(s / 3 + f))) };
}

export function disco(borracha = '#1b1c1f') {
  const no = new T.Group();
  const lado = pintura(
    512,
    32,
    (c, w, h) => {
      c.fillStyle = '#888';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#fff';
      c.lineWidth = 1.6;
      for (let x = -h; x < w + h; x += 8)
        for (const s of [1, -1]) {
          c.beginPath();
          c.moveTo(x, s > 0 ? 0 : h);
          c.lineTo(x + h, s > 0 ? h : 0);
          c.stroke();
        }
    },
    false,
  );
  lado.wrapS = T.RepeatWrapping;
  lado.repeat.set(3, 1);
  const b = fis({ color: borracha, roughness: 0.55 });
  torno(
    [
      [0, 0],
      [12, 0],
      [13, 0.9],
      [13, 1.4],
      [12.9, 1.5],
    ],
    b,
    no,
  );
  malha(
    new T.CylinderGeometry(12.9, 12.9, 5, 96, 1, true).rotateX(Math.PI / 2),
    fis({ color: borracha, roughness: 0.7, bumpMap: lado, bumpScale: 5 }),
    [0, 0, 4],
    no,
  );
  torno(
    [
      [12.9, 6.5],
      [13, 6.6],
      [13, 7.1],
      [12, 8],
      [0, 8],
    ],
    b,
    no,
  );
  const t = pintura(512, 512, (c) => {
    c.translate(256, 256);
    c.strokeStyle = c.fillStyle = '#e8eaee';
    c.lineWidth = 9;
    c.beginPath();
    c.arc(0, 0, 205, 0, 7);
    c.stroke();
    c.font = '800 128px system-ui';
    c.textAlign = 'center';
    c.fillText('170 g', 0, 45);
  });
  malha(
    new T.CircleGeometry(11.4, 64),
    new T.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6 }),
    [0, 0, 8.04],
    no,
  );
  return { no };
}

/** Bloco de madeira com gancho de latão. `madeira`: as texturas abertas por ../modelos/carregar.js. */
export function bloco(madeira, tinta) {
  const no = new T.Group();
  malha(roundedBox(28, 18, 18, 4, 1.1), fis({ ...madeira, color: tinta ?? 0xffffff, roughness: 0.72 }), [0, 0, 9], no);
  const texto = pintura(512, 256, (c) => {
    c.fillStyle = tinta ? '#ffffff' : 'rgba(58,30,10,.88)';
    c.font = '700 150px Georgia, serif';
    c.textAlign = 'center';
    c.fillText('2 kg', 256, 178);
  });
  const material = new T.MeshStandardMaterial({ map: texto, transparent: true, roughness: 0.9 });
  malha(new T.PlaneGeometry(17, 8.5).rotateX(Math.PI / 2), material, [0, -9.06, 9], no).castShadow = false;
  malha(new T.CylinderGeometry(2.2, 2.2, 0.8, 32).rotateZ(Math.PI / 2), latao(), [14.3, 0, 9], no);
  malha(new T.TorusGeometry(2, 0.5, 14, 40).rotateX(Math.PI / 2), latao(), [17, 0, 9], no);
  return { no };
}
