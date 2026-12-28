/** Computação, base digital: portas, somadores, ALU, banco de registradores e CPU de um ciclo. */
import * as M from '../../computacao/base.js';

const COR = {
  dado: '#2f6fe4',
  endereco: '#e8852a',
  controle: '#1f9d68',
  alerta: '#d9443f',
  ocioso: '#b9c0cc',
  execucao: '#5845d9',
  tinta: '#172338',
  placa: '#eef2f8',
  bloco: '#cfd8e6',
};

/* ---------- Ferramentas comuns ---------- */

/** Fio de trechos retos sobre a mesa. Os trechos dividem o material: `.cor(c)` pinta o fio todo. */
function fio(k, pontos, z = 4, r = 2.4) {
  const pts = pontos.map(([x, y]) => [x, y, z]);
  let material;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const trecho = k.box(Math.abs(b[0] - a[0]) + r, Math.abs(b[1] - a[1]) + r, r, COR.ocioso, {
      at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z],
      look: 'flat',
    });
    if (material) {
      trecho.material.dispose();
      trecho.material = material;
    } else material = trecho.material;
  }
  return { pts, ativo: false, cor: (c) => material.color.set(c) };
}
/** Pontos correndo nos fios ativos, no sentido do primeiro para o último vértice. */
function fluxo(k, fios, max = 90) {
  const nos = k.dots(
    Array.from({ length: max }, () => [0, 0, 0]),
    2.7,
    '#ffffff',
    { look: 'flat' },
  );
  return (t) => {
    const lista = [];
    for (const f of fios) {
      if (!f.ativo) continue;
      const trechos = f.pts.slice(1).map((b, i) => [f.pts[i], b, Math.hypot(b[0] - f.pts[i][0], b[1] - f.pts[i][1])]);
      const total = trechos.reduce((s, x) => s + x[2], 0);
      for (let d = (t * 32) % 26; d < total && lista.length < max; d += 26) {
        let resto = d;
        for (const [a, b, n] of trechos) {
          if (resto <= n) {
            const u = n ? resto / n : 0;
            lista.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + 2]);
            break;
          }
          resto -= n;
        }
      }
    }
    nos.place(lista);
  };
}
/** Escreve linhas centradas num canvas; cada linha é [texto, cor, tamanho relativo, fundo]. */
function escrever(ctx, W, H, linhas, { alinhar = 'center', mono = false } = {}) {
  const altura = H / linhas.length;
  linhas.forEach(([texto, cor = COR.tinta, tam = 0.66, fundo], i) => {
    if (fundo) {
      ctx.fillStyle = fundo;
      ctx.fillRect(0, i * altura, W, altura);
    }
    let px = altura * tam;
    const fonte = () => `700 ${px}px ${mono ? 'ui-monospace, monospace' : 'system-ui, sans-serif'}`;
    ctx.font = fonte();
    const largura = ctx.measureText(texto).width;
    if (largura > W * 0.94) {
      px *= (W * 0.94) / largura;
      ctx.font = fonte();
    }
    ctx.fillStyle = cor;
    ctx.textAlign = alinhar;
    ctx.textBaseline = 'middle';
    ctx.fillText(texto, alinhar === 'left' ? W * 0.04 : W / 2, (i + 0.52) * altura);
  });
}
/** Placa deitada com texto. Devolve `.linhas(lista)`, que só redesenha quando o conteúdo muda. */
function placa(k, w, h, at, linhas, opcoes) {
  let atual = JSON.stringify(linhas);
  const desenho = (lista) => (ctx, W, H) => escrever(ctx, W, H, lista, opcoes);
  const no = k.panel(w, h, desenho(linhas), { flat: true, at, density: 4, background: opcoes?.fundo });
  return (lista) => {
    const chave = JSON.stringify(lista);
    if (chave === atual) return;
    atual = chave;
    no.redraw(desenho(lista));
  };
}
/** Fileira de bits em relevo, o mais significativo à esquerda. */
function bits(k, n, at, lado = 18) {
  const [x, y, z] = at;
  k.box(n * lado + 4, lado + 4, 6, COR.bloco, { at: [x, y, z + 3] });
  let atual;
  const desenho = (valor, cor) => (ctx, W, H) => {
    const w = W / n;
    for (let i = 0; i < n; i++) {
      const bit = valor === null ? null : (valor >> (n - 1 - i)) & 1;
      ctx.fillStyle = bit ? cor : '#e4e8ef';
      ctx.fillRect(i * w + 3, 3, w - 6, H - 6);
      ctx.fillStyle = bit ? '#ffffff' : '#5b667a';
      ctx.font = `700 ${H * 0.68}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bit === null ? '·' : String(bit), (i + 0.5) * w, H * 0.54);
    }
  };
  const no = k.panel(n * lado, lado, desenho(null, COR.dado), { flat: true, at: [x, y, z + 6.3], density: 4 });
  return (valor, cor = COR.dado) => {
    const chave = valor + cor;
    if (chave === atual) return;
    atual = chave;
    no.redraw(desenho(valor, cor));
  };
}
/** Lâmpada de um bit: pastilha com 0 ou 1. `.por(valor, cor)`. */
function pino(k, [x, y], nome, { r = 11, z = 0, aoLado = false } = {}) {
  const corpo = k.cylinder(r, 9, COR.ocioso, { at: [x, y, z + 4.5] });
  const rotulo = k.label('0', [x, y, z + 14], { size: 13 });
  if (nome) k.label(nome, aoLado ? [x - r - 14, y, z + 9] : [x, y + r + 17, z + 8], { size: 11, plate: false });
  return (v, cor = COR.dado) => {
    corpo.material.color.set(v ? cor : COR.ocioso);
    rotulo.write(String(v));
  };
}
/** Símbolo ANSI de porta, extrudado. A saída fica em x + 15. */
function simbolo(k, op, [x, y], escala = 1) {
  const grupo = k.group([x, y, 0]);
  grupo.scale.set(escala, escala, 1);
  const base = op.replace(/^N(?=AND|OR)/, '');
  const h = 14;
  let contorno;
  const costas = (desloca) =>
    Array.from({ length: 11 }, (_, i) => {
      const v = -h + (i * h) / 5;
      return [desloca + 6 * (1 - (v / h) ** 2), v];
    });
  if (base === 'AND')
    contorno = [
      [-14, -h],
      ...Array.from({ length: 17 }, (_, i) => {
        const a = -Math.PI / 2 + (i * Math.PI) / 16;
        return [h * Math.cos(a) - 1, h * Math.sin(a)];
      }),
      [-14, h],
    ];
  else if (base === 'NOT')
    contorno = [
      [-13, -h],
      [11, 0],
      [-13, h],
    ];
  else
    contorno = [
      ...costas(-14),
      [0, h],
      [9, h * 0.6],
      [15, 0],
      [9, -h * 0.6],
      [0, -h],
    ];
  const corpo = k.prism(contorno, 12, COR.bloco, { to: grupo, at: [0, 0, 8] });
  if (base === 'XOR')
    k.prism([...costas(-20), ...costas(-17.5).reverse()], 12, COR.tinta, { to: grupo, at: [0, 0, 8] });
  if (op === 'NOT' || op === 'NAND' || op === 'NOR')
    k.cylinder(3.5, 12, COR.tinta, { to: grupo, at: [op === 'NAND' ? 16 : 17, 0, 8] });
  k.label(op, [x, y, 24], { size: 10 * Math.min(1.4, escala) });
  return (cor) => corpo.material.color.set(cor);
}
/** Passo que roda sozinho quando `ciclo` é 0, de 1 a `total`. */
const passoEm = (ciclo, total, t, porSegundo) => (ciclo > 0 ? Math.min(ciclo, total) : (Math.floor(t * porSegundo) % total) + 1);
const binario = (x, n) => x.toString(2).padStart(n, '0');

/* ---------- 1. Porta lógica ---------- */

const portaLogica = {
  id: 'cpt-base-porta',
  name: 'Porta lógica',
  words: ['porta', 'logica', 'and', 'or', 'xor', 'nand', 'nor', 'not', 'booleana', 'tabela verdade'],
  icon: 'M6 5h6a7 7 0 0 1 0 14H6zM2 9h4M2 15h4M19 12h3',
  params: [
    {
      key: 'op',
      label: 'Porta',
      options: ['AND', 'OR', 'XOR', 'NAND', 'NOR', 'NOT'].map((o) => [o, o]),
      value: 'AND',
    },
    { key: 'a', label: 'Entrada A', value: true },
    { key: 'b', label: 'Entrada B', value: false, when: (v) => v.op !== 'NOT' },
  ],
  readings: (v) => [['Saída', String(saidaDaPorta(v))]],
  model: 'Porta ideal: a saída é a função booleana das entradas, um atraso depois. Níveis elétricos são desprezados.',
  build(k, v) {
    const nao = v.op === 'NOT';
    const entradas = nao ? [+v.a] : [+v.a, +v.b];
    const s = saidaDaPorta(v);
    const ys = nao ? [0] : [14, -14];
    const fios = entradas.map((valor, i) => {
      const f = fio(k, [
        [-80, ys[i] * 2],
        [-48, ys[i] * 2],
        [-48, ys[i]],
        [-22, ys[i]],
      ]);
      pino(k, [-90, ys[i] * 2], nao || i === 0 ? 'A' : 'B')(valor);
      f.ativo = !!valor;
      f.cor(valor ? COR.dado : COR.ocioso);
      return f;
    });
    simbolo(k, v.op, [0, 0], 1.9)(s ? COR.dado : COR.bloco);
    const saida = fio(k, [
      [30, 0],
      [76, 0],
    ]);
    saida.ativo = !!s;
    saida.cor(s ? COR.dado : COR.ocioso);
    pino(k, [88, 0], 'Saída')(s);
    const linhas = nao ? [[0], [1]] : [0, 1, 2, 3].map((i) => [i >> 1, i & 1]);
    placa(k, 90, 15 * (linhas.length + 1), [0, -92, 1], [
      [nao ? 'A → S' : 'A  B → S', '#5b667a', 0.62],
      ...linhas.map((e) => [
        `${e.join('  ')} → ${M.porta(v.op, e)}`,
        COR.tinta,
        0.7,
        e.join() === entradas.join() ? '#cfe0ff' : undefined,
      ]),
    ]);
    const corre = fluxo(k, [...fios, saida], 30);
    corre(0);
    return corre;
  },
};
function saidaDaPorta(v) {
  return M.porta(v.op, v.op === 'NOT' ? [+v.a] : [+v.a, +v.b]);
}

/* ---------- 2. Somador completo em portas ---------- */

const entradasDe = (v) => ({ a: +v.a, b: +v.b, cin: +v.cin });

const somadorCompleto = {
  id: 'cpt-base-completo',
  name: 'Somador completo',
  words: ['somador', 'full adder', 'portas', 'vai um', 'carry', 'atraso', 'propagacao', 'glitch'],
  icon: 'M4 4h16v16H4zM12 8v8M8 12h8',
  params: [
    { key: 'a', label: 'Entrada A', value: true },
    { key: 'b', label: 'Entrada B', value: false },
    { key: 'cin', label: 'Vai-um de entrada', value: true },
    { key: 'ciclo', label: 'Instante (1 = t 0; 0 roda)', min: 0, max: 4, step: 1, value: 0 },
  ],
  still: 6,
  readings(v) {
    const q = M.propagar(M.SOMADOR_COMPLETO, entradasDe(v)),
      fim = q.at(-1);
    return [
      ['Soma S', String(fim.s)],
      ['Vai-um de saída', String(fim.cout)],
      ['S estável em', M.assentaEm(q, 's') + ' Δ'],
      ['Vai-um estável em', M.assentaEm(q, 'cout') + ' Δ'],
    ];
  },
  model:
    'S = A ⊕ B ⊕ Cin e Cout = A·B + Cin·(A ⊕ B). Todas as portas levam o mesmo atraso Δ; em t = 0 as entradas saem de zero.',
  build(k, v) {
    const e = entradasDe(v);
    const quadros = M.propagar(M.SOMADOR_COMPLETO, e),
      fim = quadros.at(-1);
    const portas = [
      ['p', 'XOR', [-48, 30]],
      ['g', 'AND', [-48, -32]],
      ['s', 'XOR', [40, 42]],
      ['h', 'AND', [40, -10]],
      ['cout', 'OR', [104, -32]],
    ].map(([sinal, op, at]) => [sinal, simbolo(k, op, at)]);
    const rota = (sinal, pontos, z = 4) => [sinal, fio(k, pontos, z)];
    const fios = [
      rota('a', [[-128, 46], [-92, 46], [-92, 36], [-62, 36]]),
      rota('a', [[-92, 46], [-92, -26], [-62, -26]]),
      rota('b', [[-128, 4], [-80, 4], [-80, 24], [-62, 24]], 6.5),
      rota('b', [[-80, 4], [-80, -38], [-62, -38]], 6.5),
      rota('p', [[-33, 30], [-12, 30], [-12, 48], [26, 48]]),
      rota('p', [[-12, 30], [-12, -4], [26, -4]]),
      rota('cin', [[-128, -68], [6, -68], [6, 36], [26, 36]], 6.5),
      rota('cin', [[6, -16], [26, -16]], 6.5),
      rota('g', [[-33, -32], [-22, -32], [-22, -52], [74, -52], [74, -38], [90, -38]]),
      rota('h', [[54, -10], [72, -10], [72, -26], [90, -26]]),
      rota('s', [[55, 42], [140, 42]]),
      rota('cout', [[119, -32], [140, -32]]),
    ];
    const pinos = [
      ['a', pino(k, [-138, 46], 'A', { aoLado: true })],
      ['b', pino(k, [-138, 4], 'B', { aoLado: true })],
      ['cin', pino(k, [-138, -68], 'Cin', { aoLado: true })],
      ['s', pino(k, [152, 42], 'S')],
      ['cout', pino(k, [152, -32], 'Cout')],
    ];
    const relogio = placa(k, 190, 26, [10, -102, 1], [['', COR.tinta]]);
    const corre = fluxo(
      k,
      fios.map(([, f]) => f),
    );
    let visto;
    const mostrar = (n) => {
      if (n === visto) return;
      visto = n;
      const t = n - 1,
        agora = quadros[Math.min(t, quadros.length - 1)];
      const cor = (s) => (agora[s] !== fim[s] ? COR.alerta : agora[s] ? COR.dado : COR.ocioso);
      for (const [s, f] of fios) {
        f.ativo = !!agora[s];
        f.cor(cor(s));
      }
      for (const [s, pintar] of portas) pintar(agora[s] !== fim[s] ? COR.alerta : agora[s] ? COR.dado : COR.bloco);
      for (const [s, por] of pinos) por(agora[s], agora[s] !== fim[s] ? COR.alerta : COR.dado);
      const pronto = ['s', 'cout'].every((s) => agora[s] === fim[s]);
      relogio([[`t = ${t} Δ  ·  ${pronto ? 'saídas certas' : 'saída ainda errada'}`, pronto ? COR.controle : COR.alerta]]);
    };
    const tick = (t) => {
      mostrar(passoEm(v.ciclo, 4, t, 0.8));
      corre(t);
    };
    tick(0);
    return tick;
  },
};

/* ---------- 3. Somador de 4 bits ---------- */

const NOMES = { ripple: 'Ripple-carry (vai-um em fila)', cla: 'Carry-lookahead (vai-um previsto)' };
const somarDe = (v) => M.somar(v.tipo, v.a, v.b, +v.c0);

const somador = {
  id: 'cpt-base-somador',
  name: 'Somador de 4 bits',
  words: ['somador', 'ripple carry', 'lookahead', 'cla', 'vai um', 'atraso', 'caminho critico'],
  icon: 'M3 8h4v8H3zM10 8h4v8h-4zM17 8h4v8h-4zM7 12h3M14 12h3',
  params: [
    {
      key: 'tipo',
      label: 'Tipo',
      options: [
        ['ripple', 'Ripple-carry'],
        ['cla', 'Carry-lookahead'],
      ],
      value: 'ripple',
    },
    { key: 'a', label: 'A', min: 0, max: 15, step: 1, value: 15 },
    { key: 'b', label: 'B', min: 0, max: 15, step: 1, value: 0 },
    { key: 'c0', label: 'Vai-um de entrada', value: true },
    { key: 'ciclo', label: 'Instante (1 = t 0; 0 roda)', min: 0, max: 11, step: 1, value: 0 },
  ],
  still: 7,
  readings(v) {
    const s = somarDe(v);
    return [
      ['Soma', `${v.a} + ${v.b} + ${+v.c0} = ${s.resultado(99)}`],
      ['Pronto nestes operandos', s.atraso + ' Δ'],
      ['Pior caso, 4 bits', M.atrasoPiorCaso(v.tipo, 4) + ' Δ'],
      ['Pior caso, 32 bits', M.atrasoPiorCaso(v.tipo, 32) + ' Δ'],
    ];
  },
  model: (v) =>
    v.tipo === 'ripple'
      ? 'Cada bit espera o vai-um do anterior: pior caso 2n + 1 atrasos de porta.'
      : 'cᵢ₊₁ = gᵢ + pᵢgᵢ₋₁ + … + pᵢ⋯p₀c₀, em E e depois OU: 4 atrasos. Ideal: portas com qualquer número de entradas; na prática, blocos de 4 bits em árvore.',
  build(k, v) {
    const soma = somarDe(v),
      cla = v.tipo === 'cla';
    const X = [105, 35, -35, -105];
    const fios = [],
      sinais = [];
    const ligar = (sinal, pontos, z) => {
      const f = fio(k, pontos, z);
      fios.push(f);
      sinais.push([sinal, f]);
    };
    const fatias = X.map((x, i) => {
      const corpo = k.box(40, 34, 14, COR.bloco, { at: [x, 14, 7] });
      k.label('bit ' + i, [x, 14, 20], { size: 10 });
      ligar('a' + i, [[x - 9, 52], [x - 9, 31]]);
      ligar('b' + i, [[x + 9, 52], [x + 9, 31]]);
      const a = pino(k, [x - 11, 62], null, { r: 9 }),
        b = pino(k, [x + 11, 62], null, { r: 9 });
      k.label(`A${i}  B${i}`, [x, 80, 8], { size: 10, plate: false });
      a((v.a >> i) & 1);
      b((v.b >> i) & 1);
      if (cla) {
        ligar('p' + i, [[x - 8, -3], [x - 8, -34]]);
        ligar('c' + i, [[x + 17, -34], [x + 17, -3]]);
        ligar('s' + i, [[x + 5, -3], [x + 5, -68]], 8);
      } else ligar('s' + i, [[x, -3], [x, -68]]);
      return { corpo, s: pino(k, [x, -76], null, { r: 12 }) };
    });
    let c4;
    const c0 = pino(k, [150, cla ? -44 : 14], 'c0', { r: 9 });
    if (cla) {
      k.box(276, 22, 10, COR.execucao, { at: [0, -45, 5] });
      k.label('lógica de lookahead (p, g → c)', [0, -46, 16], { size: 10 });
      ligar('c0', [[140, -44], [137, -44]]);
      ligar('c4', [[-138, -45], [-150, -45], [-150, -58]]);
      c4 = pino(k, [-150, -68], 'c4', { r: 9 });
    } else {
      ligar('c0', [[141, 14], [125, 14]]);
      for (let i = 1; i < 4; i++) ligar('c' + i, [[X[i - 1] - 20, 14], [X[i] + 20, 14]]);
      ligar('c4', [[X[3] - 20, 14], [-141, 14]]);
      c4 = pino(k, [-150, 14], 'c4', { r: 9 });
      for (let i = 1; i < 4; i++) k.label('c' + i, [X[i] + 35, 0, 8], { size: 10, plate: false });
    }
    for (let i = 0; i < 4; i++) k.label('S' + i, [X[i] - 20, -76, 8], { size: 10, plate: false });
    placa(k, 180, 20, [0, 100, 1], [[NOMES[v.tipo], COR.execucao]]);
    const visor = placa(k, 250, 26, [0, -108, 1], [['', COR.tinta]]);
    const corre = fluxo(k, fios);
    const fim = soma.em(99);
    let visto;
    const mostrar = (n) => {
      if (n === visto) return;
      visto = n;
      const t = n - 1,
        agora = soma.em(t);
      const errado = (s) => t < soma.assenta(s);
      const cor = (s) => (errado(s) ? COR.alerta : agora[s] ? COR.dado : COR.ocioso);
      for (const [s, f] of sinais) {
        f.ativo = !!agora[s];
        f.cor(s[0] === 'c' && agora[s] && !errado(s) ? COR.controle : cor(s));
      }
      fatias.forEach((f, i) => {
        f.s(agora['s' + i], errado('s' + i) ? COR.alerta : COR.dado);
        if (errado('s' + i) && !agora['s' + i]) f.s(0);
        f.corpo.material.color.set(errado('s' + i) ? '#f0b6b4' : COR.bloco);
      });
      c4(agora.c4, errado('c4') ? COR.alerta : COR.controle);
      c0(t > 0 || v.c0 ? +v.c0 : 0, COR.controle);
      const r = soma.resultado(t),
        pronto = t >= soma.atraso;
      visor([
        [
          `t = ${t} Δ  ·  ${binario(r, 5)} = ${r}  ${pronto ? '✓ certo' : r === soma.resultado(99) ? '(ainda instável)' : '✗ errado'}`,
          pronto ? COR.controle : COR.alerta,
        ],
      ]);
    };
    const tick = (t) => {
      mostrar(passoEm(v.ciclo, 11, t, 1.2));
      corre(t);
    };
    tick(0);
    return tick;
  },
};

/* ---------- 4. ALU ---------- */

const SIMBOLO = { add: '+', sub: '−', and: 'E', or: 'OU', xor: '⊕' };
const aluPeca = {
  id: 'cpt-base-alu',
  name: 'ALU de 8 bits',
  words: ['alu', 'ula', 'unidade logica', 'aritmetica', 'flags', 'zero', 'carry', 'overflow', 'complemento de dois'],
  icon: 'M4 4h6l2 4 2-4h6l-4 16H8z',
  params: [
    { key: 'a', label: 'A', min: 0, max: 255, step: 1, value: 100 },
    { key: 'b', label: 'B', min: 0, max: 255, step: 1, value: 27 },
    {
      key: 'op',
      label: 'Operação',
      options: [
        ['add', 'Soma'],
        ['sub', 'Subtração'],
        ['and', 'E'],
        ['or', 'OU'],
        ['xor', 'OU exclusivo'],
      ],
      value: 'add',
    },
  ],
  readings(v) {
    const f = M.alu(v.op, v.a, v.b);
    return [
      ['Resultado sem sinal', String(f.r)],
      ['Com sinal (complemento de 2)', String(M.comSinal(f.r))],
      ['Z N C V', `${f.Z} ${f.N} ${f.C} ${f.V}`],
    ];
  },
  model:
    'Subtração: A + ¬B + 1. C é o vai-um do bit 7 (na subtração, 1 = sem empréstimo); V = vai-um que entra no bit 7 ⊕ o que sai.',
  build(k, v) {
    const f = M.alu(v.op, v.a, v.b),
      sub = v.op === 'sub';
    bits(k, 8, [0, 84, 0])(v.a);
    bits(k, 8, [0, 56, 0])(f.efetivo);
    placa(k, 92, 20, [-128, 84, 7], [[`A = ${v.a} (${M.comSinal(v.a)})`]]);
    placa(k, 92, 20, [-128, 56, 7], [[`B = ${v.b} (${M.comSinal(v.b)})`]]);
    if (sub) placa(k, 70, 20, [118, 56, 7], [['¬B, mais 1', COR.controle]]);
    // Corpo em V da ALU, com as duas entradas atrás e o resultado à frente.
    k.prism(
      [
        [-88, 34],
        [-14, 34],
        [0, 18],
        [14, 34],
        [88, 34],
        [56, -20],
        [-56, -20],
      ],
      12,
      COR.execucao,
      { at: [0, 0, 6] },
    );
    placa(k, 66, 30, [0, -2, 12.4], [[`ALU  ${SIMBOLO[v.op]}`, '#ffffff', 0.6]], { fundo: COR.execucao });
    if (f.vaiUm.length) {
      const linha = f.vaiUm
        .slice(0, 8)
        .reduce((s, c, i) => s | (c << i), 0);
      bits(k, 8, [0, -38, 0], 18)(linha, COR.controle);
      placa(k, 70, 18, [-116, -38, 7], [['vai-um', COR.controle]]);
    }
    bits(k, 8, [0, -66, 0])(f.r, COR.dado);
    placa(k, 92, 20, [-128, -66, 7], [[`R = ${f.r} (${M.comSinal(f.r)})`]]);
    const nomes = { Z: 'zero', N: 'negativo', C: 'vai-um', V: 'estouro' };
    ['Z', 'N', 'C', 'V'].forEach((n, i) => {
      const x = -90 + i * 60;
      placa(k, 54, 26, [x, -100, 1], [
        [`${n} = ${f[n]}`, f[n] ? '#ffffff' : '#5b667a', 0.82],
        [nomes[n], f[n] ? '#ffffff' : '#5b667a', 0.66],
      ], { fundo: f[n] ? (n === 'V' ? COR.alerta : COR.controle) : COR.placa });
    });
    const fios = [
      fio(k, [[-48, 45], [-48, 34]]),
      fio(k, [[48, 45], [48, 34]]),
      fio(k, [[0, -20], [0, -27]]),
    ];
    for (const x of fios) {
      x.ativo = true;
      x.cor(COR.dado);
    }
    const corre = fluxo(k, fios, 8);
    corre(0);
    return corre;
  },
};

/* ---------- 5. Banco de registradores ---------- */

const banco = {
  id: 'cpt-base-banco',
  name: 'Banco de registradores',
  words: ['registrador', 'registradores', 'flip flop', 'clock', 'relogio', 'borda', 'escrita', 'leitura'],
  icon: 'M4 4h16v4H4zM4 10h16v4H4zM4 16h16v4H4z',
  params: [{ key: 'ciclo', label: 'Ciclo (0 roda)', min: 0, max: 6, step: 1, value: 0 }],
  still: 2,
  readings(v) {
    const e = M.bancoNoCiclo(v.ciclo || 1);
    return [
      ['Ciclo mostrado', String(e.ciclo)],
      ['Escrita nesta borda', e.we ? `r${e.rd} ← ${e.dado}` : 'nenhuma'],
      ['Porta A', `r${e.ra} = ${e.lidoA}`],
      ['Porta B', `r${e.rb} = ${e.lidoB}`],
    ];
  },
  model:
    'Quatro registradores de 8 bits, duas leituras combinacionais e uma escrita na borda de subida quando WE = 1. Tempos de preparo e retenção desprezados.',
  build(k, v) {
    const Y = [66, 26, -14, -54];
    const linhas = Y.map((y, i) => {
      k.label('r' + i, [-64, y, 14], { size: 14 });
      return { valor: bits(k, 8, [10, y, 0], 14), texto: placa(k, 34, 18, [90, y, 8], [['0']]) };
    });
    const dado = placa(k, 80, 26, [-148, 66, 7], [['']]);
    const destino = placa(k, 80, 26, [-148, 26, 7], [['']]);
    const we = placa(k, 80, 26, [-148, -14, 7], [['']]);
    const clk = placa(k, 80, 26, [-148, -54, 7], [['']]);
    const portaA = placa(k, 76, 30, [170, 40, 7], [['']]);
    const portaB = placa(k, 76, 30, [170, -28, 7], [['']]);
    const escrita = Y.map((y) => fio(k, [[-108, 66], [-92, 66], [-92, y - 8], [-78, y - 8], [-55, y - 8]], 3));
    const lerA = Y.map((y) => fio(k, [[108, y + 3], [118, y + 3], [118, 40], [132, 40]], 5));
    const lerB = Y.map((y) => fio(k, [[108, y - 3], [126, y - 3], [126, -28], [132, -28]], 3));
    placa(k, 120, 18, [10, 100, 1], [['bits 7 … 0', '#5b667a']]);
    const corre = fluxo(k, [...escrita, ...lerA, ...lerB], 50);
    let visto;
    const mostrar = (n, alto) => {
      const chave = n + '' + alto;
      if (chave === visto) return;
      visto = chave;
      const e = M.bancoNoCiclo(n);
      linhas.forEach((l, i) => {
        const vai = e.we && e.rd === i;
        l.valor(e.regs[i], vai ? COR.controle : COR.dado);
        l.texto([[String(e.regs[i]), vai ? COR.controle : COR.tinta, 0.8]]);
      });
      dado([['dado de escrita', '#5b667a', 0.6], [String(e.dado), COR.dado, 0.9]]);
      destino([['destino', '#5b667a', 0.6], ['r' + e.rd, COR.endereco, 0.9]]);
      we([['WE (escrever)', '#5b667a', 0.6], [e.we ? '1: sim' : '0: não', e.we ? COR.controle : COR.alerta, 0.8]]);
      clk([['relógio', '#5b667a', 0.6], [`ciclo ${e.ciclo}`, alto ? COR.execucao : COR.tinta, 0.8]]);
      portaA([['leitura A', '#5b667a', 0.6], [`r${e.ra} = ${e.lidoA}`, COR.dado, 0.8]]);
      portaB([['leitura B', '#5b667a', 0.6], [`r${e.rb} = ${e.lidoB}`, COR.dado, 0.8]]);
      [
        [escrita, e.we ? e.rd : -1, COR.controle],
        [lerA, e.ra, COR.dado],
        [lerB, e.rb, COR.dado],
      ].forEach(([grupo, ativo, cor]) =>
        grupo.forEach((f, i) => {
          f.ativo = i === ativo;
          // Os fios apagados ficam por baixo do aceso, que divide o mesmo trecho.
          f.cor(f.ativo ? cor : COR.ocioso);
        }),
      );
    };
    const tick = (t) => {
      mostrar(passoEm(v.ciclo, 6, t, 0.5), !v.ciclo && (t * 0.5) % 1 < 0.5);
      corre(t);
    };
    tick(0);
    return tick;
  },
};

/* ---------- 6. CPU de um ciclo ---------- */

const EXEC = M.executar();
const N = EXEC.ciclos.length;
const cpu = {
  id: 'cpt-base-cpu',
  name: 'CPU de um ciclo',
  words: ['cpu', 'processador', 'datapath', 'caminho de dados', 'risc', 'instrucao', 'monociclo', 'pc', 'controle'],
  icon: 'M6 6h12v12H6zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4',
  params: [
    {
      key: 'blocos',
      label: 'Blocos montados',
      min: 1,
      max: 5,
      step: 1,
      value: 5,
    },
    { key: 'ciclo', label: 'Ciclo (0 roda)', min: 0, max: N + 1, step: 1, value: 0 },
  ],
  still: 4,
  readings(v) {
    const c = EXEC.ciclos[(v.ciclo || 1) - 1];
    if (!c) return [['Programa', `terminou em ${N} ciclos`], ['Tempo total', `${N} × ${M.PERIODO} ps = ${(N * M.PERIODO) / 1000} ns`]];
    return [
      ['Instrução', c.texto],
      ['Endereço (PC)', String(c.pc)],
      ['Caminho desta instrução', c.tempo + ' ps'],
      ['Período do relógio', M.PERIODO + ' ps'],
      ['Folga no ciclo', M.PERIODO - c.tempo + ' ps'],
    ];
  },
  model:
    'Subconjunto RISC de um ciclo (instruções de 4 bytes). Atrasos típicos de livro (Patterson e Hennessy): memórias e ALU 200 ps, registradores 100 ps; muxes e controle desprezados.',
  build(k, v) {
    const tem = (n) => v.blocos >= n;
    const bloco = (w, d, cor, x, y, nome) => {
      const corpo = k.box(w, d, 10, cor, { at: [x, y, 5] });
      if (nome) k.label(nome, [x, y + d / 2 + 8, 14], { size: 10.5 });
      return corpo;
    };
    const fios = {};
    const ligar = (nome, desde, pontos, z = 4) => {
      if (tem(desde)) fios[nome] = fio(k, pontos, z, 2.6);
    };

    // 1: busca (PC, memória de instruções, PC + 4)
    bloco(30, 26, COR.endereco, -184, 6, 'PC');
    const pc = placa(k, 26, 20, [-184, 6, 10.4], [['0']]);
    bloco(52, 40, COR.bloco, -128, 6, 'Mem. de instruções');
    const instr = placa(k, 48, 36, [-128, 6, 10.4], [['']]);
    bloco(40, 24, COR.bloco, -156, 66, 'PC + 4 / desvio');
    const prox = placa(k, 36, 20, [-156, 66, 10.4], [['']]);
    ligar('busca', 1, [[-169, 6], [-154, 6]]);
    ligar('soma4', 1, [[-190, 19], [-190, 66], [-176, 66]]);
    ligar('proximo', 1, [[-176, 56], [-180, 56], [-180, 19]], 6);

    let regs, alu, mem, ctrl;
    // 2: banco de registradores
    if (tem(2)) {
      bloco(62, 104, COR.bloco, -50, -2, 'Registradores');
      regs = placa(k, 58, 98, [-50, -2, 10.4], [['']], { mono: true });
      ligar('rs', 2, [[-102, 16], [-81, 16]]);
      ligar('rt', 2, [[-102, -4], [-81, -4]]);
    }
    // 3: ALU e mux do segundo operando
    if (tem(3)) {
      k.prism(
        [
          [24, 34],
          [62, 18],
          [62, -18],
          [24, -34],
          [24, -8],
          [33, 0],
          [24, 8],
        ],
        10,
        COR.execucao,
        { at: [0, 0, 5] },
      );
      k.label('ALU', [44, 42, 14], { size: 10.5 });
      alu = placa(k, 28, 24, [48, 0, 10.4], [['']], { fundo: COR.execucao });
      bloco(12, 30, COR.controle, 4, -20, 'mux');
      ligar('a', 3, [[-19, 20], [24, 20]]);
      ligar('b', 3, [[-19, -14], [-2, -14]]);
      ligar('imm', 3, [[-128, -15], [-128, -62], [-6, -62], [-6, -28], [-2, -28]]);
      ligar('opb', 3, [[10, -20], [24, -20]]);
    }
    // 4: memória de dados e mux de escrita
    if (tem(4)) {
      bloco(56, 62, COR.bloco, 122, -2, 'Mem. de dados');
      mem = placa(k, 52, 58, [122, -2, 10.4], [['']], { mono: true });
      bloco(12, 34, COR.controle, 182, -10, 'mux');
      ligar('endereco', 4, [[62, 4], [94, 4]]);
      ligar('escreve', 4, [[-19, -48], [84, -48], [84, -22], [94, -22]], 6.5);
      ligar('lido', 4, [[150, -16], [176, -16]]);
      ligar('resultado', 4, [[72, 4], [72, 40], [164, 40], [164, 0], [176, 0]], 6.5);
      ligar('volta', 4, [[188, -10], [196, -10], [196, -76], [-50, -76], [-50, -55]]);
    }
    // 5: unidade de controle
    if (tem(5)) {
      bloco(92, 34, COR.controle, 46, 84, 'Controle');
      ctrl = placa(k, 88, 30, [46, 84, 10.4], [['']]);
      ligar('opcode', 5, [[-114, 27], [-114, 92], [11, 92]]);
      ligar('cReg', 5, [[11, 80], [-40, 80], [-40, 51]], 6.5);
      ligar('cAlu', 5, [[40, 67], [40, 30]]);
      ligar('cMem', 5, [[81, 80], [112, 80], [112, 29]]);
    }
    const lista = placa(k, 128, 118, [-112, -150, 1], [['']], { mono: true, alinhar: 'left' });
    const relogio = placa(k, 200, 62, [66, -122, 1], [['']]);
    const corre = fluxo(k, Object.values(fios), 110);
    let visto;
    const mostrar = (n) => {
      if (n === visto) return;
      visto = n;
      const c = EXEC.ciclos[n - 1];
      const estado = c ? c.regs : EXEC.regs,
        memoria = c ? c.mem : EXEC.mem;
      const ctl = c?.c ?? {};
      lista([
        ['programa', '#5b667a', 0.62],
        ...M.PROGRAMA.map((i, j) => {
          const atual = c && c.pc === j * 4;
          return [
            `${String(j * 4).padStart(2)}  ${M.texto(i)}`,
            atual ? '#ffffff' : COR.tinta,
            0.72,
            atual ? COR.execucao : undefined,
          ];
        }),
      ]);
      pc([[c ? String(c.pc) : String(M.PROGRAMA.length * 4), COR.tinta, 0.8]]);
      instr(c ? partes(c.texto) : [['fim', COR.controle, 0.6]]);
      prox([[c ? (c.desvia ? `desvio: ${c.proximo}` : `→ ${c.proximo}`) : '—', c?.desvia ? COR.alerta : COR.tinta, 0.6]]);
      regs?.(
        estado.map((x, i) => {
          const escreve = c && ctl.RegWrite && c.instr.rd === i && i;
          const le = c && (c.instr.rs === i || c.instr.rt === i);
          return [
            escreve ? `r${i} ${x}←${c.volta}` : `r${i} = ${x}`,
            escreve ? COR.controle : le ? COR.dado : COR.tinta,
            0.72,
            escreve ? '#d8f1e5' : le ? '#dbe7fd' : undefined,
          ];
        }),
      );
      alu?.([
        [c ? (ctl.ALUOp === 'sub' ? `${c.a}−${c.b}` : `${c.a}+${c.b}`) : '', '#ffffff', 0.6],
        [c ? `= ${c.res}` : '', '#ffffff', 0.7],
      ]);
      mem?.(
        [0, 4].map((e) => {
          const escreve = c && ctl.MemWrite && c.res === e,
            le = c && ctl.MemRead && c.res === e;
          return [
            escreve ? `[${e}] ${memoria[e]}←${c.rt}` : `[${e}] = ${memoria[e]}`,
            escreve ? COR.controle : le ? COR.dado : COR.tinta,
            0.42,
            escreve ? '#d8f1e5' : le ? '#dbe7fd' : undefined,
          ];
        }),
      );
      ctrl?.([
        [c ? `RegWrite ${ctl.RegWrite}  ALUSrc ${ctl.ALUSrc}` : '', COR.tinta, 0.8],
        [c ? `MemR ${ctl.MemRead}  MemW ${ctl.MemWrite}  Branch ${ctl.Branch}` : '', COR.tinta, 0.8],
      ]);
      relogio(
        c
          ? [
              [`ciclo ${n} de ${N}  ·  ${c.texto}`, COR.execucao, 0.66],
              [`caminho ${c.tempo} ps de ${M.PERIODO} ps`, c.tempo === M.PERIODO ? COR.alerta : COR.tinta, 0.66],
            ]
          : [
              [`fim: ${N} ciclos`, COR.controle, 0.66],
              [`${N} × ${M.PERIODO} ps = ${(N * M.PERIODO) / 1000} ns`, COR.tinta, 0.66],
            ],
      );
      const usa = c
        ? {
            busca: [1, COR.endereco],
            soma4: [1, COR.endereco],
            proximo: [1, COR.endereco],
            rs: [1, COR.endereco],
            rt: [c.instr.rt !== undefined, COR.endereco],
            a: [1, COR.dado],
            b: [!ctl.ALUSrc, COR.dado],
            imm: [ctl.ALUSrc || ctl.Branch, COR.dado],
            opb: [1, COR.dado],
            endereco: [ctl.MemRead || ctl.MemWrite, COR.endereco],
            escreve: [ctl.MemWrite, COR.dado],
            lido: [ctl.MemRead, COR.dado],
            resultado: [ctl.RegWrite && !ctl.MemToReg, COR.dado],
            volta: [ctl.RegWrite, COR.dado],
            opcode: [1, COR.controle],
            cReg: [ctl.RegWrite, COR.controle],
            cAlu: [1, COR.controle],
            cMem: [ctl.MemRead || ctl.MemWrite, COR.controle],
          }
        : {};
      for (const [nome, f] of Object.entries(fios)) {
        const [ativo, cor] = usa[nome] ?? [0];
        f.ativo = !!ativo;
        f.cor(ativo ? cor : COR.ocioso);
      }
    };
    const tick = (t) => {
      mostrar(passoEm(v.ciclo, N + 1, t, 0.55));
      corre(t);
    };
    tick(0);
    return tick;
  },
};
/** Instrução em duas linhas para caber no topo da memória. */
function partes(texto) {
  const corte = texto.indexOf(' ');
  return [
    [texto.slice(0, corte), COR.execucao, 0.8],
    [texto.slice(corte + 1), COR.tinta, 0.62],
  ];
}

/* ---------- Cenas ---------- */

const cenaPortas = {
  id: 'cpt-cena-base-portas',
  name: 'Sinais através das portas',
  hint: 'Cada porta leva um atraso',
  build({ part, step }) {
    const s = part('cpt-base-completo', { x: 0, y: 0, params: { ciclo: 1 } });
    const cam = { turn: 0, tilt: 28, zoom: 195, pan: [0, -0.07] };
    const passo = (nome, ciclo, note, badge) => step(nome, cam, [[s, { ciclo }]], { note, badge });
    passo('Entradas chegam', 1, 'A = 1, B = 0, Cin = 1 acabam de chegar. Vermelho: valor que ainda vai mudar.', '1 + 0 + 1');
    passo('1 atraso', 2, 'O primeiro XOR respondeu. S mostra 1, mas vai voltar a 0.', 't = 1 Δ');
    passo('2 atrasos', 3, 'S já está certo. O vai-um ainda passa pelo E de baixo.', 't = 2 Δ');
    passo('3 atrasos', 4, 'Agora o OU entrega o vai-um: S = 0 e Cout = 1.', '1 + 0 + 1 = 10₂ = 2');
  },
};

const cenaSomadores = {
  id: 'cpt-cena-base-somadores',
  name: 'Ripple-carry × lookahead',
  hint: 'O vai-um em fila',
  build({ part, step }) {
    const params = { a: 15, b: 0, c0: true, ciclo: 1 };
    const r = part('cpt-base-somador', { x: 0, y: 118, params: { ...params, tipo: 'ripple' } });
    const c = part('cpt-base-somador', { x: 0, y: -122, params: { ...params, tipo: 'cla' } });
    const cam = { turn: 0, tilt: 14, zoom: 100, pan: [0, -0.11] };
    const passo = (nome, ciclo, note, badge) =>
      step(
        nome,
        cam,
        [
          [r, { ciclo }],
          [c, { ciclo }],
        ],
        { note, badge },
      );
    passo('A mesma soma', 1, 'Em cima, o vai-um anda bit a bit. Embaixo, é calculado de uma vez. Olhe os visores.', '15 + 0 + 1');
    passo('t = 3 Δ', 4, 'Embaixo os vai-uns já chegaram. Em cima, só ao bit 1.', 't = 3 Δ');
    passo('Lookahead termina', 5, 'O de baixo mostra 16. O de cima ainda está errado.', '4 Δ: pronto embaixo');
    passo('Ripple termina', 10, 'Só agora o de cima chega a 16.', '9 Δ contra 4 Δ');
  },
};

const cenaAlu = {
  id: 'cpt-cena-base-alu',
  name: 'ALU e flags',
  hint: 'Z, N, C e V',
  build({ part, step }) {
    const u = part('cpt-base-alu', { x: 0, y: 0 });
    const cam = { turn: 0, tilt: 20, zoom: 200, pan: [0, -0.08] };
    const passo = (nome, a, b, op, note) => {
      const f = M.alu(op, a, b);
      step(nome, cam, [[u, { a, b, op }]], { note, badge: `Z=${f.Z} N=${f.N} C=${f.C} V=${f.V}` });
    };
    passo('Cabe', 100, 27, 'add', '100 + 27 = 127, o maior positivo de 8 bits com sinal. Nenhuma flag.');
    passo('Estouro com sinal', 100, 50, 'add', '150 não cabe com sinal: lido como −106. V acende.');
    passo('Vai-um', 200, 100, 'add', '300 não cabe em 8 bits: sobra 44 e C acende.');
    passo('Zero', 5, 5, 'sub', 'Subtrair soma o complemento. Resultado 0: Z acende.');
    passo('Negativo', 3, 5, 'sub', '3 − 5 = −2: N acende; C = 0 indica empréstimo.');
  },
};

const cenaBanco = {
  id: 'cpt-cena-base-banco',
  name: 'Escrever e ler registradores',
  hint: 'A borda do relógio grava',
  build({ part, step }) {
    const b = part('cpt-base-banco', { x: 0, y: 0, params: { ciclo: 1 } });
    const cam = { turn: 0, tilt: 22, zoom: 162, pan: [0, -0.07] };
    const passo = (nome, ciclo, note, badge) => step(nome, cam, [[b, { ciclo }]], { note, badge });
    passo('Preparar r1 ← 5', 1, 'O dado 5 espera na entrada. r1 ainda vale 0: falta a borda.', 'WE = 1');
    passo('Depois da borda', 2, 'r1 virou 5. Agora espera a escrita r2 ← 12.', 'r1 = 5');
    passo('WE = 0', 4, 'O dado 99 está na entrada, mas a escrita está desligada.', 'WE = 0');
    passo('r1 não mudou', 5, 'r1 continua 5. Agora, com WE = 1, chega 40.', 'leitura A: r1 = 5');
    passo('Nova borda', 6, 'r1 = 40 e a porta A mostra o valor novo.', 'r1: 5 → 40');
  },
};

const cenaCpu = {
  id: 'cpt-cena-base-cpu',
  name: 'CPU de um ciclo, bloco a bloco',
  hint: 'Monte e execute um programa',
  build({ part, step }) {
    const p = part('cpt-base-cpu', { x: 0, y: 30, params: { blocos: 1, ciclo: 1 } });
    const cam = { turn: 0, tilt: 16, zoom: 142, pan: [0, -0.14] };
    const passo = (nome, blocos, ciclo, note, badge) => step(nome, cam, [[p, { blocos, ciclo }]], { note, badge });
    passo('Buscar', 1, 1, 'O PC dá o endereço; a memória entrega a instrução.', 'PC = 0');
    passo('Registradores', 2, 1, 'Os campos da instrução escolhem quais registradores ler.');
    passo('ALU', 3, 1, 'A ALU soma r0 com o número que veio na instrução.', '0 + 5 = 5');
    passo('Memória de dados', 4, 1, 'O último mux escolhe o que volta ao registrador.');
    passo('Controle', 5, 1, 'O controle liga só os caminhos que a instrução usa.');
    passo('add r3, r1, r2', 5, 3, 'Lê r1 e r2, soma e grava em r3. A memória de dados fica parada.', '600 de 800 ps');
    passo('lw r4, 0(r0)', 5, 5, 'O caminho mais longo: passa pela memória e define o relógio.', '800 ps');
    passo('beq: desvio', 5, 7, 'r5 = r2 = 7: o PC pula de 24 para 32.', '7 − 7 = 0');
    passo('Fim', 5, N + 1, 'r1 continua 5: a instrução do endereço 28 foi pulada.', `${N} ciclos · ${(N * M.PERIODO) / 1000} ns`);
  },
};

export default {
  groups: [{ name: 'Base digital', parts: [portaLogica, somadorCompleto, somador, aluPeca, banco, cpu] }],
  scenes: [cenaPortas, cenaSomadores, cenaAlu, cenaBanco, cenaCpu],
};
