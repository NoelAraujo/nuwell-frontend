import { num, palette } from '../kit.js';

// Desenho comum às peças de matemática: escala dos dados, eixos, malhas coloridas e nuvens de pontos.

const TOM_DOS_EIXOS = '#5b6b84';
const EIXO_MINIMO = 24;
const VIRIDIS = ['#440154', '#414487', '#2a788e', '#22a884', '#7ad151', '#fde725'];
const mix = (a, b, f) => a + (b - a) * f;

/** Menor e maior valor de cada coordenada. Um intervalo vazio ganha folga (em z, só para cima: a curva plana fica no chão). */
function limitesDe(pontos) {
  return [0, 1, 2].map((i) => {
    let [min, max] = [Infinity, -Infinity];
    for (const p of pontos) {
      min = Math.min(min, p[i]);
      max = Math.max(max, p[i]);
    }
    return max - min > 1e-9 ? [min, max] : [i < 2 ? min - 1 : min, max + 1];
  });
}

/**
 * Leva os dados ao espaço da peça: centrados em x e y, com o menor z na altura `base`. Sem `caixa`, os três eixos têm a
 * mesma escala e o maior lado mede `lado`; com `caixa`, cada eixo ocupa a medida dada.
 */
function criarEscala(limites, { lado = 170, caixa, base = 0 } = {}) {
  const tamanhos = limites.map(([a, b]) => b - a);
  const igual = lado / Math.max(...tamanhos);
  const [ex, ey, ez] = tamanhos.map((t, i) => (caixa ? caixa[i] / t : igual));
  const [[x0, x1], [y0, y1], [z0]] = limites;
  return {
    limites,
    base,
    lados: [tamanhos[0] * ex, tamanhos[1] * ey, tamanhos[2] * ez],
    ponto: ([x, y, z]) => [(x - (x0 + x1) / 2) * ex, (y - (y0 + y1) / 2) * ey, base + (z - z0) * ez],
  };
}

/** Chão quadriculado e os três eixos, com os valores nos extremos. */
function eixos(k, { limites, base, lados: [w, d, h] }, nomes = ['x', 'y', 'z']) {
  const [x, y] = [w / 2, d / 2];
  const grade = [];
  for (let i = 0; i <= 8; i++) {
    const f = i / 4 - 1;
    grade.push([x * f, -y, base], [x * f, y, base], [-x, y * f, base], [x, y * f, base]);
  }
  k.line(grade, '#b9c4d6', { pairs: true });
  const arestas = [
    [
      [-x, -y, base],
      [x, -y, base],
      [0, -11, 0],
    ],
    [
      [x, -y, base],
      [x, y, base],
      [13, 0, 0],
    ],
    [
      [-x, y, base],
      [-x, y, base + h],
      [-13, 0, 0],
    ],
  ];
  k.line(
    arestas.flatMap(([a, b]) => [a, b]),
    TOM_DOS_EIXOS,
    { pairs: true },
  );
  arestas.forEach(([a, b, fora], i) => {
    // Sem extensão (um movimento plano, por exemplo), os rótulos do eixo só se amontoariam.
    if (Math.hypot(...b.map((v, j) => v - a[j])) < EIXO_MINIMO) return;
    const em = (f) => a.map((v, j) => mix(v, b[j], f) + fora[j]);
    k.label(nomes[i], em(0.5), { size: 13, color: palette.black });
    limites[i].forEach((valor, ponta) =>
      k.label(num(valor, 3), em(ponta ? 0.97 : 0.03), { size: 9, color: TOM_DOS_EIXOS, plate: false }),
    );
  });
}

/** Chão quadriculado e três setas que saem da origem (0, 0, 0), que precisa estar dentro dos limites. */
function eixosDaOrigem(k, { limites, base, lados: [w, d, h], ponto }) {
  const [x, y] = [w / 2, d / 2];
  const grade = [];
  for (let i = 0; i <= 8; i++) {
    const f = i / 4 - 1;
    grade.push([x * f, -y, base], [x * f, y, base], [-x, y * f, base], [x, y * f, base]);
  }
  k.line(grade, '#b9c4d6', { pairs: true });
  const origem = ponto([0, 0, 0]);
  const foras = [
    [0, -10, 0],
    [10, 0, 0],
    [-10, 0, 0],
  ];
  ['x', 'y', 'z'].forEach((nome, i) => {
    if ([w, d, h][i] < EIXO_MINIMO) return;
    const em = (valor, sobra = 0) =>
      ponto([0, 1, 2].map((j) => (j === i ? valor : 0))).map((v, j) => v + (j === i ? sobra : 0));
    const [min, max] = limites[i];
    if (min < 0) k.line([em(min), origem], TOM_DOS_EIXOS);
    k.arrow(origem, em(max, 22), TOM_DOS_EIXOS, { r: 0.7 });
    k.label(nome, em(max, 32), { size: 13, color: palette.black });
    for (const valor of [min, max])
      if (Math.abs(valor) > 1e-9)
        k.label(
          num(valor, 3),
          em(valor).map((v, j) => v + foras[i][j]),
          { size: 9, color: TOM_DOS_EIXOS, plate: false },
        );
  });
  k.sphere(2.4, palette.black, { at: origem });
  k.label(
    'O',
    origem.map((v, j) => v + [-9, -9, 0][j]),
    { size: 12, color: palette.black, plate: false },
  );
}

/** Cor de 0 a 1 em uma lista de cores. */
function gradiente(k, cores = VIRIDIS) {
  const tons = cores.map((c) => new k.T.Color(c));
  return (f) => {
    const em = Math.min(0.999999, Math.max(0, f)) * (tons.length - 1);
    const i = Math.floor(em);
    return tons[i].clone().lerp(tons[i + 1], em - i);
  };
}

/** Malha de n × m vértices. `ponto(i, j)` devolve [x, y, z], ou null onde não há superfície; `cor(i, j)`, uma T.Color. */
function malha(k, n, m, ponto, cor, opcoes = {}) {
  const [posicoes, cores, indices, existe] = [[], [], [], []];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const p = ponto(i, j);
      existe.push(!!p);
      posicoes.push(...(p ?? [0, 0, 0]));
      cores.push(...(p ? cor(i, j).toArray() : [0, 0, 0]));
    }
  for (let i = 0; i + 1 < n; i++)
    for (let j = 0; j + 1 < m; j++) {
      const a = i * m + j;
      const [b, c, d] = [a + 1, a + m, a + m + 1];
      if (existe[a] && existe[b] && existe[c]) indices.push(a, c, b);
      if (existe[b] && existe[c] && existe[d]) indices.push(b, c, d);
    }
  const { BufferGeometry, Float32BufferAttribute } = k.T;
  const geometria = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(posicoes, 3))
    .setAttribute('color', new Float32BufferAttribute(cores, 3));
  geometria.setIndex(indices);
  geometria.computeVertexNormals();
  const no = k.mesh(geometria, '#ffffff', { double: true, ...opcoes });
  no.material.vertexColors = true;
  return no;
}

/** Esferas iguais com cores próprias. Quantas mais, mais simples cada uma. */
function nuvem(k, pontos, r, cores) {
  const detalhe = pontos.length > 1500 ? [8, 5] : [16, 10];
  const { Color, InstancedMesh, Matrix4, SphereGeometry } = k.T;
  const no = new InstancedMesh(new SphereGeometry(r, ...detalhe), k.material('#ffffff'), pontos.length);
  const matriz = new Matrix4();
  pontos.forEach((p, i) => {
    no.setMatrixAt(i, matriz.makeTranslation(...p));
    no.setColorAt(i, cores[i] instanceof Color ? cores[i] : new Color(cores[i]));
  });
  no.computeBoundingSphere();
  k.root.add(no);
  return no;
}

/** No lugar do desenho, o motivo de não haver desenho: quem escreveu a fórmula corrige sem sair da cena. */
function avisar(k, texto) {
  k.box(120, 50, 4, palette.light, { at: [0, 0, 2] });
  k.label(texto.length > 64 ? `${texto.slice(0, 63)}…` : texto, [0, 0, 26], { size: 11, color: palette.red });
}

/** Guarda os últimos resultados: durante uma transição a peça é refeita a cada quadro com o mesmo texto. */
function lembrar(calcular, capacidade = 12) {
  const guardados = new Map();
  return (chave) => {
    if (!guardados.has(chave)) {
      if (guardados.size >= capacidade) guardados.delete(guardados.keys().next().value);
      guardados.set(chave, calcular(chave));
    }
    return guardados.get(chave);
  };
}
/** `{ valor }` ou `{ erro }`: painel, leituras e desenho tratam o mesmo erro de escrita. */
function tentar(calcular) {
  try {
    return { valor: calcular() };
  } catch (e) {
    return { erro: e.message };
  }
}

export { avisar, criarEscala, eixos, eixosDaOrigem, gradiente, lembrar, limitesDe, malha, mix, nuvem, tentar };
