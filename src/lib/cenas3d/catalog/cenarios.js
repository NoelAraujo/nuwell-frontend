import { anguloRampa, marcasRedondas, raioMetros, RAMPA } from '../../blocos/movimento/fisica.ts';
import { prepararModelo, texturasDe } from '../modelos/carregar.js';
import { roundedBox, T } from '../three.js';
import { fis, latao, malha, pintura, torno } from './esculpidos.js';
import { num, palette } from './kit.js';

/**
 * Cenários do bloco `movimento`. Cada um põe o que existe em volta e devolve para onde vai cada ponto da simulação.
 * O objeto escolhe o lugar: carro na estrada, bola no gramado com gol, satélite em volta da Terra.
 */
const TINTA = '#33415a';
const CAL = 0xfafaf5;
const NA_ESTRADA = ['carrinho', 'foguete', 'bola'];
const EM_ORBITA = ['satelite', 'foguete'];
const USA = {
  reta: (corpo) => (NA_ESTRADA.includes(corpo) ? ['asfalto', 'grama'] : ['madeira']),
  obliquo: () => ['grama'],
  circular: (corpo) => (EM_ORBITA.includes(corpo) ? ['terra'] : ['madeira']),
  pendulo: () => ['madeira'],
  rampa: () => ['madeira', 'compensado'],
};
export const prepararCenario = (cenario, corpo) => USA[cenario](corpo).map(prepararModelo);

// ── Materiais e partes ───────────────────────────────────────────────────────
/** A repetição acompanha o tamanho, para o veio ter sempre a mesma escala. */
const madeira = (x, y, cor = 0xffffff) =>
  fis({ ...texturasDe('madeira', x / 120, y / 120), color: cor, roughness: 0.62, clearcoat: 0.25 });
const nogueira = (x, y) => madeira(x, y, 0xa87850);
const compensado = (x, y) => fis({ ...texturasDe('compensado', x / 130, y / 130), roughness: 0.75 });
const grama = (x, y, cor) => fis({ ...texturasDe('grama', x / 40, y / 40), color: cor, roughness: 0.95 });
const terraBatida = () => fis({ color: 0x7a6448, roughness: 1 });

const caixa = (k, [x, y, z], material, pos, raio = 1) =>
  malha(roundedBox(x, y, z, 4, Math.min(raio, z / 2.1, y / 2.1)), material, pos, k.root);
function plano(k, w, h, material, pos) {
  const m = malha(new T.PlaneGeometry(w, h), material, pos, k.root);
  m.castShadow = false;
  return m;
}
const deFrente = (m) => ((m.rotation.x = Math.PI / 2), m);
function haste(k, a, b, raio, material) {
  const [p, q] = [new T.Vector3(...a), new T.Vector3(...b)];
  const d = q.clone().sub(p);
  const m = malha(new T.CylinderGeometry(raio, raio, d.length(), 24), material, null, k.root);
  m.position.copy(p).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
  return m;
}
const adesivo = (map) => new T.MeshStandardMaterial({ map, transparent: true, roughness: 0.8, side: T.DoubleSide });
function letreiro(w, h, texto, cor, altura = 0.7) {
  return adesivo(
    pintura(Math.round(w * 14), Math.round(h * 14), (c, W, H) => {
      c.fillStyle = cor;
      c.font = `700 ${H * altura}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(texto, W / 2, H * 0.55, W);
    }),
  );
}
const comUnidade = (marcas, m) => num(m) + (m === marcas.at(-1) ? ' m' : '');

/** Bancada de madeira com a régua gravada na borda da frente. */
function bancada(k, { de, ate, fundo = 62, marcas, X, rotulos }) {
  const largura = ate - de;
  const meio = (de + ate) / 2;
  caixa(k, [largura, fundo, 5], madeira(largura, fundo), [meio, 0, -2.5], 1.6);
  if (!marcas) return;
  const faixa = 15;
  const regua = pintura(Math.round(largura * 5), faixa * 5, (c, W) => {
    c.scale(W / largura, 5);
    c.fillStyle = c.strokeStyle = '#3b2410';
    c.lineWidth = 0.8;
    c.font = '700 8px system-ui, sans-serif';
    c.textAlign = 'center';
    c.beginPath();
    c.moveTo(3, 0.5);
    c.lineTo(largura - 3, 0.5);
    for (const m of marcas) {
      c.moveTo(X(m) - de, 0);
      c.lineTo(X(m) - de, 4);
      if (rotulos) c.fillText(comUnidade(marcas, m), X(m) - de, 12.5);
    }
    c.stroke();
  });
  plano(k, largura, faixa, adesivo(regua), [meio, -fundo / 2 + faixa / 2 + 2, 0.15]);
}

/** Estrada com faixas e uma placa por marca de distância. */
function estrada(k, { de, ate, marcas, X, rotulos }) {
  const largura = ate - de;
  const meio = (de + ate) / 2;
  caixa(k, [largura, 104, 6], terraBatida(), [meio, 4, -3.8]);
  for (const y of [-42, 50]) plano(k, largura, 12, grama(largura, 12, 0x6f9f45), [meio, y, -0.6]);
  const pista = fis({ ...texturasDe('asfalto', largura / 80, 1), color: 0xb4b9c1, roughness: 0.9 });
  caixa(k, [largura, 80, 1], pista, [meio, 4, -0.5], 0.2);
  const tinta = fis({ color: CAL, roughness: 0.75 });
  for (const y of [-32, 40]) plano(k, largura, 1.6, tinta, [meio, y, 0.08]);
  for (let x = de + 14; x < ate - 8; x += 34) plano(k, 18, 1.6, tinta, [x, 13, 0.08]);
  const metal = fis({ color: 0xc3cad3, metalness: 1, roughness: 0.38 });
  const verde = fis({ color: 0x1f6b46, roughness: 0.4, clearcoat: 0.5 });
  for (const m of marcas) {
    haste(k, [X(m), 50, -1], [X(m), 50, 14], 0.7, metal);
    if (!rotulos) continue;
    caixa(k, [19, 1.2, 10], verde, [X(m), 50, 18], 0.5);
    deFrente(plano(k, 18, 9, letreiro(18, 9, comUnidade(marcas, m), '#ffffff', 0.78), [X(m), 49.3, 18]));
  }
}

/** Gramado listrado com a linha de distâncias pintada a cal. */
function campo(k, { de, ate, marcas, X, rotulos }) {
  const largura = ate - de;
  caixa(k, [largura, 92, 6], terraBatida(), [(de + ate) / 2, 4, -3.8]);
  const n = Math.max(2, Math.round(largura / 40));
  for (let i = 0; i < n; i++) {
    const w = largura / n;
    plano(k, w, 92, grama(w, 92, i % 2 ? 0x79ab4c : 0x629440), [de + w * (i + 0.5), 4, -0.5]);
  }
  const cal = fis({ color: CAL, roughness: 0.9 });
  plano(k, largura - 8, 1.4, cal, [(de + ate) / 2, -36, -0.35]);
  for (const m of marcas) {
    plano(k, 1.4, 6, cal, [X(m), -33, -0.35]);
    if (rotulos) plano(k, 24, 11, letreiro(24, 11, comUnidade(marcas, m), '#ffffff', 0.92), [X(m), -23, -0.3]);
  }
}
function gol(k, x) {
  const trave = fis({ color: 0xffffff, roughness: 0.3, clearcoat: 0.6 });
  const [perto, longe, alto, fundo] = [-24, 36, 38, 20];
  for (const y of [perto, longe]) {
    haste(k, [x, y, 0], [x, y, alto], 1.3, trave);
    haste(k, [x, y, alto], [x + fundo, y, 0], 0.6, trave);
  }
  haste(k, [x, perto, alto], [x, longe, alto], 1.3, trave);
  const fios = [];
  for (let i = 0; i <= 14; i++) {
    const y = perto + ((longe - perto) * i) / 14;
    fios.push(x, y, alto, x + fundo, y, 0);
  }
  for (let i = 1; i <= 9; i++) {
    const [px, pz] = [x + (fundo * i) / 9, alto * (1 - i / 9)];
    fios.push(px, perto, pz, px, longe, pz);
  }
  const rede = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(fios, 3));
  k.root.add(new T.LineSegments(rede, new T.LineBasicMaterial({ color: 0xaab4c0, transparent: true, opacity: 0.8 })));
}

/** Escala em graus atrás do fio, com o centro no pivô. */
function escalaDoPendulo(k, topo, raio, maximo) {
  const lado = raio + 32;
  const desenho = pintura(Math.round(lado * 8), Math.round(lado * 4), (c, W) => {
    c.scale(W / (2 * lado), W / (2 * lado));
    c.translate(lado, 0);
    const abre = ((maximo + 3) * Math.PI) / 180;
    c.fillStyle = '#f7f1e2';
    c.beginPath();
    c.arc(0, 0, raio + 30, Math.PI / 2 - abre, Math.PI / 2 + abre);
    c.arc(0, 0, raio + 12, Math.PI / 2 + abre, Math.PI / 2 - abre, true);
    c.fill();
    c.strokeStyle = c.fillStyle = '#3a2a1a';
    c.font = '700 6.5px Georgia, serif';
    c.textAlign = 'center';
    for (let g = -maximo; g <= maximo; g++) {
      if (maximo > 45 && g % 5) continue;
      c.save();
      c.rotate((-g * Math.PI) / 180);
      c.lineWidth = g % 5 ? 0.3 : 0.6;
      c.beginPath();
      c.moveTo(0, raio + 12.6);
      c.lineTo(0, raio + (g % 5 ? 16 : 19));
      c.stroke();
      if (g % 10 === 0) c.fillText(`${Math.abs(g)}°`, 0, raio + 26.5);
      c.restore();
    }
  });
  deFrente(plano(k, 2 * lado, lado, adesivo(desenho), [0, 20, topo - lado / 2]));
}

/** Transferidor vazado: o objeto continua visível por trás dele no fim da rampa. */
function transferidor(k, x, y, raio) {
  const desenho = pintura(768, 768, (c, W) => {
    c.scale(W / raio, W / raio);
    c.translate(raio, raio);
    c.fillStyle = '#e7bd63';
    c.beginPath();
    c.arc(0, 0, raio - 0.3, Math.PI, 1.5 * Math.PI);
    c.arc(0, 0, raio * 0.68, 1.5 * Math.PI, Math.PI, true);
    c.fill();
    c.strokeStyle = c.fillStyle = '#4b3209';
    c.lineWidth = 0.35;
    c.font = '700 4.6px system-ui, sans-serif';
    c.textAlign = 'center';
    for (let g = 0; g <= 90; g += 5) {
      c.save();
      c.rotate((g * Math.PI) / 180);
      c.beginPath();
      c.moveTo(-raio + 0.6, 0);
      c.lineTo(-raio + (g % 15 ? 3 : 5), 0);
      c.stroke();
      if (g % 15 === 0 && g > 0 && g < 90) {
        c.translate(-raio + 9.5, 0);
        c.rotate((-g * Math.PI) / 180);
        c.fillText(String(g), 0, 1.6);
      }
      c.restore();
    }
  });
  deFrente(plano(k, raio, raio, adesivo(desenho), [x - raio / 2, y, raio / 2]));
}

/** A Terra gira junto com o satélite, como numa órbita geoestacionária: a volta fecha sem salto. */
function terra(k, z, raio) {
  const eixo = k.group([0, 0, z]);
  eixo.rotation.y = 0.41;
  const globo = malha(
    new T.SphereGeometry(raio, 72, 48).rotateX(Math.PI / 2),
    fis({ ...texturasDe('terra'), color: new T.Color(1.7, 1.7, 1.6), roughness: 0.9, envMapIntensity: 0.6 }),
    null,
    eixo,
  );
  const ar = new T.Mesh(
    new T.SphereGeometry(raio * 1.06, 48, 32),
    new T.ShaderMaterial({
      transparent: true,
      side: T.BackSide,
      depthWrite: false,
      vertexShader:
        'varying vec3 n; varying vec3 p; void main() { n = normalize(normalMatrix * normal); vec4 q = modelViewMatrix * vec4(position, 1.0); p = normalize(-q.xyz); gl_Position = projectionMatrix * q; }',
      fragmentShader:
        'varying vec3 n; varying vec3 p; void main() { float f = clamp(-dot(n, p), 0.0, 1.0); gl_FragColor = vec4(0.32, 0.62, 1.0, pow(f, 1.6) * 1.1); }',
    }),
  );
  ar.position.set(0, 0, z);
  k.root.add(ar);
  return globo;
}

// ── Cenários ─────────────────────────────────────────────────────────────────
export const CENARIOS = {
  reta(k, v, sim, amostras, corpo) {
    const xs = amostras.map((e) => e.x);
    const min = Math.min(0, ...xs);
    const vao = Math.max(Math.max(0, ...xs) - min, 0.5);
    const X = (x) => -135 + ((x - min) / vao) * 250;
    const naEstrada = NA_ESTRADA.includes(v.corpo);
    const medidas = { de: -165, ate: 165, marcas: marcasRedondas(min, min + vao, 6), X, rotulos: v.rotulos };
    if (v.grade) (naEstrada ? estrada : bancada)(k, medidas);
    const [y, z] = [naEstrada ? -10 : 4, corpo.apoio];
    return { ponto: (e) => [X(e.x), y, z], escala: 250 / vao, marca: (p) => [p[0], p[1], 0.4] };
  },
  obliquo(k, v, sim, amostras, corpo) {
    const alcance = sim.em(sim.T).x;
    const altura = sim.em(sim.T / 2).y;
    const S = Math.min(250 / alcance, 150 / altura);
    const x0 = (-alcance * S) / 2;
    const X = (x) => x0 + x * S;
    const z = corpo.apoio;
    if (v.grade) {
      const fim = x0 + alcance * S;
      campo(k, { de: x0 - 34, ate: fim + 40, marcas: marcasRedondas(0, alcance, 5), X, rotulos: v.rotulos });
      if (v.corpo === 'bola') gol(k, fim + 14);
      const topo = [X(alcance / 2), 4, z + altura * S];
      k.line([topo, [topo[0], 4, 0]], palette.steel, { dashed: true });
      if (v.rotulos) {
        // Ao lado da linha e por baixo dos vetores, que passam por aqui durante o voo.
        k.label(`H = ${num(altura)} m`, [topo[0] + 27, 4, (topo[2] + z) / 2 - 4], { size: 9.5 }).renderOrder = 18;
        k.label(`A = ${num(alcance)} m`, [topo[0], -44, -14], { size: 9.5 });
      }
      const arco = Array.from({ length: 16 }, (_, i) => {
        const q = (v.ang * Math.PI * i) / 15 / 180;
        return [x0 + 26 * Math.cos(q), 4, z + 26 * Math.sin(q)];
      });
      k.line(arco, TINTA);
      if (v.rotulos) {
        const meio = (v.ang * Math.PI) / 360;
        const onde = [x0 + 41 * Math.cos(meio), 4, z + 41 * Math.sin(meio)];
        k.label(`${num(v.ang)}°`, onde, { size: 9.5 }).renderOrder = 18;
      }
    }
    return { ponto: (e) => [X(e.x), 4, z + e.y * S], escala: S, plano: 'xz' };
  },
  circular(k, v, sim, amostras, corpo) {
    const S = 88 / raioMetros({ raio: v.raio });
    const emOrbita = EM_ORBITA.includes(v.corpo);
    const z = corpo.apoio + 1;
    const globo = emOrbita ? terra(k, z, 38) : null;
    if (!emOrbita) {
      const perfil = [
        [0, -5],
        [122, -5],
        [125, -3.5],
        [125, -1],
        [123, 0],
        [119, -0.2],
      ];
      torno(perfil, nogueira(120, 120), k.root).castShadow = false;
      malha(new T.CircleGeometry(121, 72), madeira(240, 240), [0, 0, 0.1], k.root).castShadow = false;
      torno(
        [
          [0, 0],
          [6, 0],
          [6, 1.4],
          [3, 2.6],
          [2.4, z + 2],
          [0, z + 2],
        ],
        latao(),
        k.root,
      );
      malha(new T.SphereGeometry(4, 32, 20), latao(), [0, 0, z + 4], k.root);
    }
    if (v.grade && emOrbita) k.torus(88, 0.3, '#7c93b8', { at: [0, 0, z], castShadow: false });
    if (v.grade && !emOrbita) {
      for (const r of [44, 88]) k.torus(r, 0.35, '#6b4423', { at: [0, 0, 0.2], castShadow: false });
      for (let i = 0; i < 12; i++) {
        const q = (i * Math.PI) / 6;
        const [c, s] = [Math.cos(q), Math.sin(q)];
        k.line(
          [
            [108 * c, 108 * s, 0.4],
            [117 * c, 117 * s, 0.4],
          ],
          '#3b2410',
        );
      }
    }
    const fio = k.rod([0, 0, z], [88, 0, z], emOrbita ? 0.4 : 0.7, emOrbita ? '#7c93b8' : TINTA);
    const letra = v.rotulos ? k.label('R', [0, 0, 0], { size: 10, plate: emOrbita, color: TINTA }) : null;
    // Na órbita o raio só aparece fora da Terra, e a letra dá lugar à de a꜀.
    const [onde, afasta] = emOrbita ? [0.62, 21] : [0.3, 11];
    return {
      ponto: (e) => [e.x * S, e.y * S, z],
      escala: S,
      plano: 'xy',
      seguir(e, p) {
        if (globo) globo.rotation.z = e.theta + 2.4;
        fio.place([0, 0, z], p);
        letra?.position.set(p[0] * onde + afasta * Math.sin(e.theta), p[1] * onde - afasta * Math.cos(e.theta), z + 3);
      },
    };
  },
  pendulo(k, v) {
    const L = 118;
    const S = L / raioMetros({ raio: v.raio });
    const topo = 168;
    const metal = latao();
    caixa(k, [150, 64, 8], nogueira(150, 64), [0, 14, 4], 2.4);
    for (const x of [-64, 64]) {
      const coluna = [
        [0, 8],
        [6, 8],
        [6, 9.6],
        [3.6, 11],
        [2.5, 13],
        [2.5, topo + 2],
        [3.8, topo + 3.5],
        [3.8, topo + 6],
        [0, topo + 6],
      ];
      torno(coluna, metal, k.root).position.set(x, 26, 0);
      malha(new T.SphereGeometry(4.4, 32, 20), metal, [x, 26, topo + 9], k.root);
    }
    haste(k, [-64, 26, topo], [64, 26, topo], 2.2, metal);
    haste(k, [0, 26, topo], [0, -3, topo], 1.7, metal);
    malha(new T.SphereGeometry(2.8, 28, 18), metal, [0, -3, topo], k.root);
    if (v.grade) {
      escalaDoPendulo(k, topo, L, Math.min(90, Math.max(20, Math.ceil(v.ang / 10) * 10)));
      k.line(
        [
          [0, 0, topo],
          [0, 0, topo - L - 16],
        ],
        palette.steel,
        { dashed: true },
      );
    }
    const fio = k.rod([0, 0, topo], [0, 0, topo - L], 0.7, TINTA);
    const letra = v.rotulos ? k.label('θ', [0, 0, 0], { size: 11, plate: false, color: TINTA }) : null;
    const N = 14;
    const arco = v.grade ? k.line(Array(N).fill([0, 0, 0]), TINTA) : null;
    return {
      ponto: (e) => [e.x * S, 0, topo + e.y * S],
      escala: S,
      plano: 'xz',
      seguir(e, p) {
        fio.place([0, 0, topo], p);
        arco?.place(
          Array.from({ length: N }, (_, i) => {
            const q = (e.theta * i) / (N - 1);
            return [34 * Math.sin(q), 0, topo - 34 * Math.cos(q)];
          }),
        );
        if (!letra) return;
        letra.visible = Math.abs(e.theta) > 0.12;
        letra.position.set(43 * Math.sin(e.theta / 2), 0, topo - 43 * Math.cos(e.theta / 2));
      },
    };
  },
  rampa(k, v, sim, amostras, corpo) {
    const q = anguloRampa({ angulo: v.ang });
    const S = Math.min(230 / (RAMPA * Math.cos(q)), 150 / (RAMPA * Math.sin(q)));
    const base = RAMPA * Math.cos(q) * S;
    const alto = RAMPA * Math.sin(q) * S;
    const x0 = -base / 2;
    const [fundo, grossura] = [44, 5];
    caixa(k, [base + 72, 70, 5], nogueira(base + 72, 70), [10, 0, -2.5], 1.6);
    const n = [Math.sin(q), Math.cos(q)];
    const tabua = [-n[0] * (grossura / 2), 0, alto / 2 - n[1] * (grossura / 2)];
    caixa(k, [RAMPA * S, fundo, grossura], compensado(RAMPA * S, fundo), tabua, 0.8).rotation.y = q;
    const x = x0 + 8;
    const pe = alto - 11 * Math.tan(q) - grossura / Math.cos(q);
    if (pe > 6) {
      for (const y of [-17, 17]) caixa(k, [6, 6, pe], compensado(6, pe), [x, y, pe / 2], 0.6);
      haste(k, [x, -17, pe * 0.4], [x, 17, pe * 0.4], 1.5, latao());
    }
    if (v.grade) {
      transferidor(k, -x0, -fundo / 2 - 1.5, 44);
      if (v.rotulos) {
        const onde = [-x0 - 66 * Math.cos(q / 2), -fundo / 2 - 2, 66 * Math.sin(q / 2)];
        k.label(`θ = ${num((q * 180) / Math.PI)}°`, onde, { size: 9.5 });
      }
    }
    const folga = corpo.apoio + 0.1;
    return {
      ponto: (e) => [x0 + e.x * S + n[0] * folga, 0, e.y * S + n[1] * folga],
      escala: S,
      plano: 'xz',
      inclinacao: q,
    };
  },
};
