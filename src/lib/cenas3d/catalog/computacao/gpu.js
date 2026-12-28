import { num } from '../kit.js';
import {
  CPU,
  H100,
  LANCAMENTO_S,
  TAREFAS,
  acessos,
  corrida,
  divergencia,
  escalonar,
  joelho,
  ocupacao,
  tempo,
  teto,
  totais,
  warpsParaEncher,
} from '../../computacao/gpu.js';

/*
 * Peças da GPU. Todas são painéis em pé, de frente (-Y): a vista das cenas é quase frontal.
 * Os números vêm dos modelos puros em ../../computacao/gpu.js.
 */

const COR = {
  dados: '#2f6fe4',
  endereco: '#e8852a',
  controle: '#1f9d68',
  parado: '#d9443f',
  ocioso: '#b9c0cc',
  exec: '#5845d9',
  senao: '#148eb1',
  vazio: '#e8ebf2',
  texto: '#172338',
};
const inteiro = (x) => Math.round(x).toLocaleString('pt-BR');
const pct = (x) => num(x * 100, 3) + ' %';

/**
 * Muitos blocos iguais numa só malha, com cor por bloco. `por(i, x, z, cor, visivel)` muda um deles e
 * `aplicar()` envia as mudanças.
 */
function ladrilhos(k, n, w, h, d = 4) {
  const { T } = k;
  const malha = new T.InstancedMesh(new T.BoxGeometry(w, d, h), k.material('#ffffff', { look: 'flat' }), n);
  const m = new T.Matrix4(),
    c = new T.Color();
  malha.frustumCulled = false;
  k.root.add(malha);
  return {
    por(i, x, z, cor, visivel = true) {
      m.makeTranslation(x, 0, z);
      if (!visivel) m.scale(new T.Vector3(0, 0, 0));
      malha.setMatrixAt(i, m);
      malha.setColorAt(i, c.set(cor));
    },
    aplicar() {
      malha.instanceMatrix.needsUpdate = true;
      if (malha.instanceColor) malha.instanceColor.needsUpdate = true;
      malha.computeBoundingSphere();
    },
  };
}

/** Faixa de texto em pé. `linhas`: [texto, altura em unidades, cor]. `.escrever()` só redesenha se mudar. */
function faixa(k, w, h, at, linhas, { alinhar = 'center', fundo = '#ffffff' } = {}) {
  let atual = JSON.stringify(linhas);
  const pintar = (lista) => (ctx, W, H) => {
    const s = W / w,
      total = lista.reduce((a, [, t]) => a + t * 1.25, 0);
    let y = (h - total) / 2;
    ctx.textBaseline = 'middle';
    ctx.textAlign = alinhar;
    for (const [texto, t, cor = COR.texto] of lista) {
      ctx.font = `700 ${t * s}px system-ui, sans-serif`;
      ctx.fillStyle = cor;
      ctx.fillText(texto, alinhar === 'left' ? 3 * s : W / 2, (y + t * 0.625) * s, W - 6 * s);
      y += t * 1.25;
    }
  };
  const node = k.panel(w, h, pintar(linhas), { at, density: 5, background: fundo });
  node.escrever = (lista) => {
    const chave = JSON.stringify(lista);
    if (chave === atual) return;
    atual = chave;
    node.redraw(pintar(lista));
  };
  return node;
}

/** Placa de fundo, atrás dos ladrilhos. */
const placa = (k, w, h, z) => k.box(w, 3, h, '#ffffff', { at: [0, 5, z], look: 'flat' });

/* ---------------------------------------------------------------- hierarquia */

const chip = {
  id: 'cpt-gpu-chip',
  name: 'GPU: os 132 SMs',
  words: 'h100 nvidia streaming multiprocessor chip hopper',
  icon: 'M4 4h16v16H4zM8 8h2v2H8zM14 8h2v2h-2zM8 14h2v2H8zM14 14h2v2h-2z',
  size: 80,
  params: [
    {
      key: 'destaque',
      label: 'Destaque',
      options: [
        ['todos', 'Todos os SMs'],
        ['um', 'Um SM'],
      ],
      value: 'todos',
    },
  ],
  readings: () => [
    ['SMs', String(H100.sms)],
    ['Núcleos FP32', inteiro(totais().nucleos)],
    ['Warps residentes', inteiro(totais().warps)],
    ['Threads residentes', inteiro(totais().threads)],
  ],
  model:
    'NVIDIA H100 SXM5: 132 SMs × 128 núcleos FP32 (blog "Hopper Architecture In-Depth") e até 2048 threads residentes por SM (CUDA Programming Guide, capacidade 9.0). Desenho esquemático, sem escala.',
  build(k, v) {
    placa(k, 316, 196, 100);
    faixa(k, 300, 30, [0, 0, 180], [['NVIDIA H100: 132 SMs', 19]]);
    faixa(k, 300, 26, [0, 0, 18], [[`132 × 128 = ${inteiro(totais().nucleos)} núcleos FP32`, 15, COR.exec]]);
    const g = ladrilhos(k, H100.sms, 22, 10);
    for (let i = 0; i < H100.sms; i++) {
      const col = i % 12,
        lin = Math.floor(i / 12);
      const cor = v.destaque === 'um' ? (i === 64 ? COR.endereco : COR.ocioso) : COR.exec;
      g.por(i, (col - 5.5) * 24.5, 156 - lin * 11.8, cor);
    }
    g.aplicar();
  },
};

const sm = {
  id: 'cpt-gpu-sm',
  name: 'Um SM e seus warps',
  words: 'warp thread nucleo escalonador residente streaming multiprocessor',
  icon: 'M4 4h16v16H4zM8 4v16M12 4v16M16 4v16',
  size: 80,
  params: [
    { key: 'warps', label: 'Warps residentes', min: 0, max: 64, step: 1, value: 64 },
    { key: 'abrir', label: 'Abrir um warp', value: false },
  ],
  readings: (v) => [
    ['Warps residentes', String(Math.round(v.warps))],
    ['Threads residentes', inteiro(Math.round(v.warps) * 32)],
    ['Núcleos FP32', String(H100.nucleosPorSM)],
    ['Threads por núcleo FP32', num((Math.round(v.warps) * 32) / H100.nucleosPorSM)],
  ],
  model:
    'Um SM da H100 guarda até 64 warps de 32 threads (CUDA Programming Guide) divididos entre 4 escalonadores de warp. Os 128 núcleos FP32 se revezam entre eles.',
  build(k, v) {
    const n = Math.round(v.warps);
    placa(k, 316, 196, 100);
    faixa(k, 304, 28, [0, 0, 181], [[`1 SM: ${n} warps × 32 = ${inteiro(n * 32)} threads`, 17]]);
    faixa(k, 150, 16, [-72, 0, 157], [['4 escalonadores · 64 vagas de warp', 9]]);
    const slots = ladrilhos(k, 64, 31, 5.6);
    for (let i = 0; i < 64; i++) {
      // Os warps chegam um por escalonador, em rodízio.
      const col = i % 4,
        lin = Math.floor(i / 4);
      slots.por(i, -124 + col * 35, 142 - lin * 7.6, v.abrir && i === 5 ? COR.endereco : i < n ? COR.exec : COR.vazio);
    }
    slots.aplicar();
    faixa(k, 140, 16, [82, 0, 157], [[v.abrir ? '1 warp = 32 threads' : '128 núcleos FP32', 10]]);
    const dir = ladrilhos(k, 128, 6.6, 6.6);
    for (let i = 0; i < 128; i++) {
      const col = i % 16,
        lin = Math.floor(i / 16);
      if (v.abrir) {
        const c = i % 8,
          l = Math.floor(i / 8);
        dir.por(i, 82 + (c - 3.5) * 16, 138 - l * 16, COR.endereco, i < 32);
      } else dir.por(i, 82 + (col - 7.5) * 8.6, 138 - lin * 8.6, COR.controle);
    }
    // Os quadrados do warp aberto são maiores que os núcleos.
    if (v.abrir) {
      const t = ladrilhos(k, 32, 13, 13);
      for (let i = 0; i < 32; i++) t.por(i, 82 + ((i % 8) - 3.5) * 16, 138 - Math.floor(i / 8) * 16, COR.endereco);
      t.aplicar();
      for (let i = 0; i < 32; i++) dir.por(i, 0, 0, COR.vazio, false);
    }
    dir.aplicar();
  },
};

/* ---------------------------------------------------------------- escalonador */

const JANELA = 48,
  MAX_WARPS = 12;

const escalonador = {
  id: 'cpt-gpu-escalonador',
  name: 'Escalonador de warps',
  words: 'warp scheduler latencia memoria ocupacao rodizio pipeline',
  icon: 'M3 6h6M11 6h10M3 12h12M17 12h4M3 18h3M8 18h13',
  size: 80,
  still: 4.75,
  params: [
    { key: 'warps', label: 'Warps', min: 1, max: MAX_WARPS, step: 1, value: 6 },
    { key: 'calculo', label: 'Instruções antes de ler', min: 1, max: 8, step: 1, value: 4 },
    { key: 'latencia', label: 'Latência da memória', unit: 'ciclos', min: 4, max: 40, step: 1, value: 20 },
    { key: 'ciclo', label: 'Ciclo (0 = roda)', min: 0, max: JANELA, step: 1, value: 0 },
  ],
  readings: (v) => [
    ['Ocupação em regime', pct(ocupacao(v))],
    ['Warps para não parar', String(warpsParaEncher(v.calculo, v.latencia))],
  ],
  model:
    'Modelo didático de um escalonador: uma instrução de warp por ciclo, rodízio entre os prontos e latência fixa. A latência é escolhida para caber na tela; acessos reais à memória levam centenas de ciclos.',
  build(k, v) {
    const n = Math.round(v.warps),
      { emitiu, estados } = escalonar({ ...v, warps: n, ciclos: JANELA }),
      uso = ocupacao({ ...v, warps: n });
    const x = (t) => -130 + t * 5.75 + 2.9;
    const z = (w) => 118 - w * 8.4;
    placa(k, 320, 204, 102);
    faixa(
      k,
      300,
      30,
      [0, 0, 186],
      [[`${n} warp${n > 1 ? 's' : ''}: escalonador ocupado ${pct(uso)}`, 17, uso > 0.99 ? COR.controle : COR.parado]],
    );
    faixa(k, 24, 12, [-145, 0, 140], [['emite', 8]]);
    for (let w = 0; w < MAX_WARPS; w++) if (w < n) faixa(k, 24, 8, [-145, 0, z(w)], [['W' + w, 7]]);
    faixa(k, 92, 14, [-95, 0, 11], [['■ executando', 9, COR.exec]]);
    faixa(k, 112, 14, [10, 0, 11], [['■ espera memória', 9, COR.parado]]);
    faixa(k, 80, 14, [108, 0, 11], [['■ na fila', 9, '#7d879a']]);
    const topo = ladrilhos(k, JANELA, 4.9, 16),
      corpo = ladrilhos(k, MAX_WARPS * JANELA, 4.9, 6.8),
      cursor = k.box(1.6, 3, 136, COR.texto, { look: 'flat' });
    const tinta = { exec: COR.exec, mem: COR.parado, pronto: COR.ocioso };
    let atual = -1;
    const mostrar = (c) => {
      if (c === atual) return;
      atual = c;
      for (let t = 0; t < JANELA; t++) {
        const visto = t < c;
        topo.por(t, x(t), 140, !visto ? COR.vazio : emitiu[t] < 0 ? COR.parado : COR.exec);
        for (let w = 0; w < MAX_WARPS; w++)
          corpo.por(w * JANELA + t, x(t), z(w), visto && w < n ? tinta[estados[w][t]] : COR.vazio, w < n);
      }
      topo.aplicar();
      corpo.aplicar();
      cursor.position.set(x(c) - 2.9, -2, 85);
    };
    const fixo = Math.round(v.ciclo);
    mostrar(fixo || JANELA);
    return fixo ? undefined : (t) => mostrar(1 + (Math.floor(t * 10) % JANELA));
  },
};

/* ---------------------------------------------------------------- divergência */

const PADROES = [
  ['todos', 'Todas no if'],
  ['uma', '1 thread no else'],
  ['metade', 'Metade no else'],
  ['todas_else', 'Todas no else'],
];
const MAX_PASSOS = 18;

const simt = {
  id: 'cpt-gpu-divergencia',
  name: 'Warp com if (divergência)',
  words: 'simt branch desvio mascara if else thread warp eficiencia',
  icon: 'M12 3v6M12 9l-6 6v6M12 9l6 6v6',
  size: 80,
  still: 20,
  params: [
    { key: 'padrao', label: 'Condição do if', options: PADROES, value: 'uma' },
    { key: 'a', label: 'Instruções no if', min: 1, max: 8, step: 1, value: 4 },
    { key: 'b', label: 'Instruções no else', min: 1, max: 8, step: 1, value: 4 },
    { key: 'ciclo', label: 'Ciclo (0 = roda)', min: 0, max: MAX_PASSOS, step: 1, value: 0 },
  ],
  readings: (v) => {
    const d = divergencia(v);
    return [
      ['Ciclos do warp', String(d.ciclos)],
      ['Eficiência SIMT', pct(d.eficiencia)],
    ];
  },
  model:
    'As 32 threads de um warp executam a mesma instrução; num desvio, cada caminho roda em sequência com as demais mascaradas (CUDA Programming Guide, SIMT). Uma instrução por ciclo; o compilador pode usar predicação e mudar os números.',
  build(k, v) {
    const d = divergencia(v);
    const x = (i) => (i - 15.5) * 8.4 + 14;
    const z = (t) => 141 - t * 7;
    placa(k, 324, 206, 102);
    faixa(
      k,
      304,
      28,
      [0, 0, 189],
      [[`${d.ciclos} ciclos · eficiência ${pct(d.eficiencia)}`, 18, d.eficiencia === 1 ? COR.controle : COR.parado]],
    );
    faixa(k, 268, 12, [14, 0, 167], [['32 threads de um warp (cor = caminho que cada uma toma)', 8]]);
    const topo = ladrilhos(k, 32, 7.2, 8);
    d.outro.forEach((fora, i) => topo.por(i, x(i), 155, fora ? COR.senao : COR.exec));
    topo.aplicar();
    const rotulo = { cond: 'cond', if: 'if', else: 'else', fim: 'fim' },
      cor = { cond: COR.controle, if: COR.exec, else: COR.senao, fim: COR.controle };
    d.passos.forEach((p, t) => faixa(k, 30, 6.6, [-138, 0, z(t)], [[rotulo[p.tipo], 6, cor[p.tipo]]]));
    const g = ladrilhos(k, MAX_PASSOS * 32, 7.2, 5.6);
    let atual = -1;
    const mostrar = (c) => {
      if (c === atual) return;
      atual = c;
      for (let t = 0; t < MAX_PASSOS; t++) {
        const p = d.passos[t];
        for (let i = 0; i < 32; i++)
          g.por(t * 32 + i, x(i), z(t), !p || t >= c ? COR.vazio : p.mascara[i] ? cor[p.tipo] : COR.ocioso, !!p);
      }
      g.aplicar();
    };
    const fixo = Math.round(v.ciclo);
    mostrar(fixo || MAX_PASSOS);
    return fixo ? undefined : (t) => mostrar(1 + (Math.floor(t * 4) % (d.ciclos + 4)));
  },
};

/* ---------------------------------------------------------------- memória */

const memoria = {
  id: 'cpt-gpu-memoria',
  name: 'Leitura de um warp na memória',
  words: 'coalescencia coalescida passo stride aleatorio transacao setor hbm',
  icon: 'M4 5h16v4H4zM4 13h4v4H4zM10 13h4v4h-4zM16 13h4v4h-4z',
  size: 80,
  still: 10,
  params: [
    {
      key: 'modo',
      label: 'Padrão',
      options: [
        ['passo', 'Passo fixo'],
        ['aleatorio', 'Aleatório'],
      ],
      value: 'passo',
    },
    {
      key: 'passo',
      label: 'Passo entre threads',
      unit: 'floats',
      min: 1,
      max: 16,
      step: 1,
      value: 1,
      when: (v) => v.modo === 'passo',
    },
    { key: 'ciclo', label: 'Transações mostradas (0 = roda)', min: 0, max: 32, step: 1, value: 0 },
  ],
  readings: (v) => {
    const a = acessos(v);
    return [
      ['Transações de 32 B', String(a.transacoes)],
      ['Bytes úteis / trazidos', '128 / ' + a.transacoes * 32],
      ['Aproveitamento', pct(a.eficiencia)],
      ['Teto útil na H100', num(a.bandaUtilGBs / 1000) + ' TB/s'],
    ];
  },
  model:
    'Um warp de 32 threads lê um float cada; a memória global responde em transações de 32 B (CUDA Programming Guide). O teto útil é 3,35 TB/s × aproveitamento; cache e latência ficam de fora.',
  build(k, v) {
    const a = acessos(v);
    placa(k, 324, 206, 102);
    faixa(
      k,
      310,
      28,
      [0, 0, 190],
      [
        [
          `${a.transacoes} transações · ${pct(a.eficiencia)} útil · ${num(a.bandaUtilGBs / 1000)} TB/s`,
          16,
          a.eficiencia === 1 ? COR.controle : COR.parado,
        ],
      ],
    );
    const pedido = v.modo === 'aleatorio' ? 'endereços sorteados' : `thread i lê x[i × ${Math.round(v.passo)}]`;
    faixa(k, 300, 14, [0, 0, 168], [[`32 threads, 4 B cada: ${pedido}`, 10, COR.endereco]]);
    const threads = ladrilhos(k, 32, 7.6, 10);
    for (let i = 0; i < 32; i++) threads.por(i, (i - 15.5) * 9.2, 154, COR.endereco);
    threads.aplicar();
    faixa(k, 300, 12, [0, 0, 137], [['cada barra = 1 transação de 32 B (8 floats)', 8.5]]);
    faixa(k, 130, 14, [-70, 0, 10], [['■ float usado', 10, COR.dados]]);
    faixa(k, 170, 14, [82, 0, 10], [['■ trazido e jogado fora', 10, COR.parado]]);
    const g = ladrilhos(k, 256, 7.6, 9.6);
    let atual = -1;
    const mostrar = (c) => {
      if (c === atual) return;
      atual = c;
      for (let s = 0; s < 32; s++) {
        const setor = s < c ? a.setores[s] : null,
          col = s % 4,
          lin = Math.floor(s / 4);
        for (let p = 0; p < 8; p++)
          g.por(
            s * 8 + p,
            -150 + col * 77 + p * 8.4 + 4,
            123 - lin * 13,
            !setor ? COR.vazio : setor.palavras[p] < 0 ? COR.parado : COR.dados,
          );
      }
      g.aplicar();
    };
    const fixo = Math.round(v.ciclo);
    mostrar(fixo || 32);
    return fixo ? undefined : (t) => mostrar(1 + (Math.floor(t * 8) % 40));
  },
};

/* ---------------------------------------------------------------- roofline */

const banda = {
  id: 'cpt-gpu-banda',
  name: 'Teto de banda (roofline)',
  words: 'roofline largura de banda gargalo intensidade flops saxpy matriz',
  icon: 'M3 20h18M3 20V4M4 18l7-11h10',
  size: 80,
  params: [
    { key: 'tarefa', label: 'Tarefa', options: Object.entries(TAREFAS).map(([id, t]) => [id, t.nome]), value: 'saxpy' },
  ],
  readings: (v) => {
    const t = TAREFAS[v.tarefa];
    return [
      ['Intensidade', num(t.intensidade) + ' FLOP/B'],
      ['Teto na GPU', num(teto(H100, t.intensidade)) + ' TFLOPS'],
      ['Teto na CPU', num(teto(CPU, t.intensidade)) + ' TFLOPS'],
      ['Joelho da GPU', num(joelho(H100)) + ' FLOP/B'],
    ];
  },
  model:
    'Roofline: desempenho ≤ mín(pico, intensidade × banda). GPU H100 SXM5: 67 TFLOPS e 3,35 TB/s (NVIDIA). CPU suposta: 8 núcleos, 0,896 TFLOPS, 76,8 GB/s. Escalas logarítmicas.',
  build(k, v) {
    const t = TAREFAS[v.tarefa],
      I = t.intensidade,
      limitada = I < joelho(H100);
    placa(k, 320, 204, 102);
    faixa(
      k,
      310,
      28,
      [0, 0, 188],
      [
        [
          `${t.nome}: a GPU chega a ${pct(teto(H100, I) / H100.tflops)} do pico`,
          15,
          limitada ? COR.parado : COR.controle,
        ],
      ],
    );
    k.panel(
      300,
      166,
      (ctx, W, H) => {
        const s = W / 300,
          esq = 36 * s,
          dir = W - 8 * s,
          alto = 8 * s,
          baixo = H - 28 * s;
        const X = (i) => esq + ((Math.log10(i) + 1) / 4) * (dir - esq);
        const Y = (p) => baixo - ((Math.log10(p) + 2) / 4) * (baixo - alto);
        ctx.font = `600 ${9 * s}px system-ui, sans-serif`;
        ctx.textBaseline = 'middle';
        ctx.lineWidth = s * 0.6;
        ctx.strokeStyle = '#d5dbe6';
        ctx.fillStyle = COR.texto;
        for (const i of [0.1, 1, 10, 100, 1000]) {
          ctx.beginPath();
          ctx.moveTo(X(i), alto);
          ctx.lineTo(X(i), baixo);
          ctx.stroke();
          ctx.textAlign = i === 1000 ? 'right' : 'center';
          ctx.fillText(num(i), X(i), baixo + 8 * s);
        }
        for (const p of [0.01, 0.1, 1, 10, 100]) {
          ctx.beginPath();
          ctx.moveTo(esq, Y(p));
          ctx.lineTo(dir, Y(p));
          ctx.stroke();
          ctx.textAlign = 'right';
          ctx.fillText(num(p), esq - 3 * s, Y(p));
        }
        ctx.textAlign = 'center';
        ctx.fillText('FLOP por byte (escala log)', (esq + dir) / 2, H - 7 * s);
        ctx.textAlign = 'left';
        ctx.fillText('TFLOPS', esq + 3 * s, alto + 5 * s);
        for (const [maquina, cor, nome] of [
          [H100, COR.exec, 'GPU'],
          [CPU, COR.controle, 'CPU'],
        ]) {
          ctx.strokeStyle = cor;
          ctx.lineWidth = 2.6 * s;
          ctx.beginPath();
          ctx.moveTo(X(0.1), Y(teto(maquina, 0.1)));
          ctx.lineTo(X(joelho(maquina)), Y(maquina.tflops));
          ctx.lineTo(X(1000), Y(maquina.tflops));
          ctx.stroke();
          ctx.fillStyle = cor;
          ctx.font = `700 ${11 * s}px system-ui, sans-serif`;
          ctx.textAlign = 'right';
          ctx.fillText(`${nome} ${num(maquina.tflops)} TFLOPS`, X(1000), Y(maquina.tflops) - 8 * s);
        }
        ctx.strokeStyle = COR.endereco;
        ctx.lineWidth = 1.6 * s;
        ctx.setLineDash([5 * s, 4 * s]);
        ctx.beginPath();
        ctx.moveTo(X(I), baixo);
        ctx.lineTo(X(I), Y(teto(H100, I)));
        ctx.stroke();
        ctx.setLineDash([]);
        for (const maquina of [H100, CPU]) {
          ctx.fillStyle = COR.endereco;
          ctx.beginPath();
          ctx.arc(X(I), Y(teto(maquina, I)), 4.5 * s, 0, 7);
          ctx.fill();
          ctx.fillStyle = COR.texto;
          ctx.textAlign = I > 30 ? 'right' : 'left';
          ctx.fillText(num(teto(maquina, I)), X(I) + (I > 30 ? -7 : 7) * s, Y(teto(maquina, I)) + 8 * s);
        }
      },
      { at: [0, 0, 87], density: 4 },
    );
  },
};

/* ---------------------------------------------------------------- CPU × GPU */

const TAMANHOS = [
  ['1e3', 'mil elementos'],
  ['1e5', '100 mil elementos'],
  ['1e6', '1 milhão de elementos'],
  ['1e8', '100 milhões de elementos'],
];
const entrada = (v) => ({ n: Number(v.n), copiar: v.dados === 'copiar', vezes: Math.round(v.vezes) });

const disputa = {
  id: 'cpt-gpu-corrida',
  name: 'CPU × GPU no mesmo trabalho',
  words: 'comparacao saxpy pcie copia transferencia tempo lancamento',
  icon: 'M3 7h14M3 12h8M3 17h18',
  size: 80,
  still: 20,
  params: [
    { key: 'n', label: 'Elementos', options: TAMANHOS, value: '1e8' },
    {
      key: 'dados',
      label: 'Onde estão os dados',
      options: [
        ['copiar', 'Na CPU: copiar pela PCIe'],
        ['gpu', 'Já na GPU'],
      ],
      value: 'copiar',
    },
    { key: 'vezes', label: 'Passadas sobre os dados', min: 1, max: 100, step: 1, value: 1 },
    { key: 'ciclo', label: 'Avanço % (0 = roda)', min: 0, max: 100, step: 1, value: 0 },
  ],
  readings: (v) => {
    const r = corrida(entrada(v));
    return [
      ['CPU', tempo(r.cpu)],
      ['GPU: cópia PCIe', tempo(r.gpu.copia)],
      ['GPU: cálculo', tempo(r.gpu.calculo)],
      ['GPU: total', tempo(r.gpu.total)],
      ['CPU ÷ GPU', num(r.ganho) + '×'],
    ];
  },
  model: `SAXPY FP32 (12 B e 2 FLOP por elemento). CPU suposta: 76,8 GB/s. H100: 3,35 TB/s e PCIe Gen5 de 64 GB/s por sentido (NVIDIA). Lançamento suposto de ${tempo(LANCAMENTO_S)} por passada; caches ignorados.`,
  build(k, v) {
    const r = corrida(entrada(v)),
      maior = Math.max(r.cpu, r.gpu.total),
      larg = 290;
    const gpuGanha = r.ganho > 1;
    placa(k, 324, 204, 102);
    faixa(
      k,
      310,
      30,
      [0, 0, 186],
      [
        [
          gpuGanha ? `GPU ${num(r.ganho)}× mais rápida` : `CPU ${num(1 / r.ganho)}× mais rápida`,
          20,
          gpuGanha ? COR.exec : COR.controle,
        ],
      ],
    );
    faixa(k, 290, 20, [0, 0, 152], [[`CPU: ${tempo(r.cpu)}`, 14]], { alinhar: 'left' });
    faixa(k, 290, 20, [0, 0, 98], [[`GPU: ${tempo(r.gpu.total)}`, 14]], { alinhar: 'left' });
    faixa(k, 80, 14, [-100, 0, 34], [['■ lançar', 10, COR.controle]]);
    faixa(k, 110, 14, [0, 0, 34], [['■ copiar (PCIe)', 10, COR.dados]]);
    faixa(k, 80, 14, [104, 0, 34], [['■ calcular', 10, COR.exec]]);
    faixa(
      k,
      300,
      14,
      [0, 0, 14],
      [[`SAXPY · ${TAMANHOS.find(([id]) => id === v.n)[1]} · ${Math.round(v.vezes)} passada(s)`, 9]],
    );
    const trechos = [
      [132, 0, r.cpu, COR.exec],
      [76, 0, r.gpu.lancamento, COR.controle],
      [76, r.gpu.lancamento, r.gpu.copia, COR.dados],
      [76, r.gpu.lancamento + r.gpu.copia, r.gpu.calculo, COR.exec],
    ];
    for (const z of [132, 76]) k.box(larg, 2, 24, COR.vazio, { at: [0, 2, z], look: 'flat' });
    const barras = trechos.map(([z, , , cor]) => k.box(1, 4, 24, cor, { at: [0, 0, z], look: 'flat', round: 0 }));
    const mostrar = (f) => {
      const agora = f * maior;
      trechos.forEach(([, ini, dur], i) => {
        const w = (Math.max(0, Math.min(dur, agora - ini)) / maior) * larg;
        barras[i].visible = w > 0.05;
        barras[i].scale.x = Math.max(w, 0.05);
        barras[i].position.x = -larg / 2 + (ini / maior) * larg + w / 2;
      });
    };
    const fixo = Math.round(v.ciclo);
    mostrar(fixo ? fixo / 100 : 1);
    // As duas barras andam no mesmo relógio: 3 s para o mais lento, 1 s parado no fim.
    return fixo ? undefined : (t) => mostrar(Math.min(1, (t % 4) / 3));
  },
};

/* ---------------------------------------------------------------- cenas */

// Painel de 320 × 205 entre a barra de vistas e o cartão da etapa.
const frente = { turn: 0, tilt: 87, zoom: 212, pan: [0, 0.16] };

const cenaHierarquia = {
  id: 'cpt-cena-gpu-hierarquia',
  name: 'SMs, warps e threads',
  hint: 'Chip, SM, warp, thread',
  build({ part, step }) {
    const c = part('cpt-gpu-chip', { x: -175 }),
      s = part('cpt-gpu-sm', { x: 175, params: { warps: 0 } });
    const perto = (x) => ({ ...frente, pan: [x, 0.16] });
    step('1. O chip', perto(0.46), [[c, { destaque: 'todos' }]], {
      badge: '132 SMs · 16 896 núcleos FP32',
      focus: [c],
      note: 'Cada quadrado é um SM (streaming multiprocessor). A H100 tem 132 deles.',
    });
    step(
      '2. Um SM',
      perto(-0.46),
      [
        [c, { destaque: 'um' }],
        [s, { warps: 4 }],
      ],
      {
        badge: '4 warps = 128 threads',
        focus: [s],
        note: 'Dentro do SM, o trabalho vive em warps: grupos de 32 threads.',
      },
    );
    step(
      '3. O SM lotado',
      perto(-0.46),
      [
        [c, { destaque: 'um' }],
        [s, { warps: 64 }],
      ],
      {
        badge: '64 × 32 = 2 048 threads para 128 núcleos',
        focus: [s],
        note: 'São 16 threads residentes para cada núcleo FP32. A sobra não é desperdício: esconde a espera.',
      },
    );
    step(
      '4. Um warp aberto',
      { ...frente, zoom: 228, pan: [-0.5, 0.16] },
      [
        [c, { destaque: 'um' }],
        [s, { warps: 64, abrir: true }],
      ],
      {
        badge: '1 warp = 32 threads',
        focus: [s],
        note: 'A vaga laranja é um warp: 32 threads que executam juntas a mesma instrução.',
      },
    );
    step(
      '5. O chip inteiro',
      { ...frente, zoom: 104, pan: [0, 0.09] },
      [
        [c, { destaque: 'todos' }],
        [s, { warps: 64, abrir: false }],
      ],
      { badge: '132 × 2 048 = 270 336 threads', note: 'Centenas de milhares de threads residentes em um só chip.' },
    );
  },
};

const cenaEscalonador = {
  id: 'cpt-cena-gpu-escalonador',
  name: 'Warps × latência',
  hint: 'Enquanto um espera, outro executa',
  build({ part, step }) {
    const e = part('cpt-gpu-escalonador', { params: { warps: 1, ciclo: 48 } });
    const passo = (nome, warps, ciclo, badge, note) => step(nome, frente, [[e, { warps, ciclo }]], { badge, note });
    passo(
      '1. Um warp pede dado',
      1,
      4,
      '4 instruções, depois uma leitura',
      'Linha W0: o warp executa 4 ciclos (roxo).',
    );
    passo(
      '2. E fica esperando',
      1,
      48,
      `ocupação ${pct(ocupacao({ warps: 1 }))}`,
      'Faixa de cima vermelha: o escalonador não tem o que emitir enquanto o dado não chega.',
    );
    passo(
      '3. Três warps',
      3,
      48,
      `ocupação ${pct(ocupacao({ warps: 3 }))}`,
      'Outros warps usam parte da espera. Ainda sobram buracos vermelhos em cima.',
    );
    passo(
      '4. Seis warps',
      6,
      48,
      `(4 + 20) ÷ 4 = 6 warps → ${pct(ocupacao({ warps: 6 }))}`,
      'A faixa de cima fica toda roxa: sempre há um warp pronto.',
    );
    passo(
      '5. Doze warps',
      12,
      48,
      `ocupação continua ${pct(ocupacao({ warps: 12 }))}`,
      'Passar de 6 não acelera o escalonador: os warps a mais só esperam na fila (cinza).',
    );
  },
};

const cenaDivergencia = {
  id: 'cpt-cena-gpu-divergencia',
  name: 'If dentro do warp',
  hint: 'Uma thread diferente já custa',
  build({ part, step }) {
    const d = part('cpt-gpu-divergencia', { params: { padrao: 'todos', ciclo: 18 } });
    const passo = (nome, padrao, ciclo, note) => {
      const r = divergencia({ padrao });
      step(nome, frente, [[d, { padrao, ciclo }]], {
        badge: `${r.ciclos} ciclos · ${pct(r.eficiencia)}`,
        note,
      });
    };
    passo('1. Todas no if', 'todos', 18, 'Todas roxas: o else nem é emitido. Cada linha é uma instrução do warp.');
    passo('2. Uma thread no else: o if', 'uma', 5, 'A thread 17 espera (cinza) enquanto as outras 31 fazem o if.');
    passo('3. E depois o else', 'uma', 18, 'Agora 31 esperam por uma. Os dois caminhos rodaram em sequência.');
    passo(
      '4. Metade no else',
      'metade',
      18,
      'Mesmo tempo do caso de uma thread só: o custo é a soma dos caminhos, não a quantidade de threads.',
    );
  },
};

const cenaMemoria = {
  id: 'cpt-cena-gpu-memoria',
  name: 'Coalescência',
  hint: 'Mesmos 128 bytes, outro custo',
  build({ part, step }) {
    const m = part('cpt-gpu-memoria', { params: { ciclo: 32 } });
    const passo = (nome, dados, note) => {
      const a = acessos(dados);
      step(nome, frente, [[m, { ...dados, ciclo: 32 }]], {
        badge: `${a.transacoes} × 32 B para 128 B úteis`,
        note,
      });
    };
    passo('1. Vizinhos: passo 1', { modo: 'passo', passo: 1 }, '32 floats seguidos cabem em 4 barras, todas azuis.');
    passo('2. Passo 2', { modo: 'passo', passo: 2 }, 'O dobro de barras; metade de cada uma vem à toa (vermelho).');
    passo('3. Passo 8', { modo: 'passo', passo: 8 }, 'Uma barra por thread: 1 quadrado azul e 7 vermelhos em cada.');
    passo(
      '4. Aleatório',
      { modo: 'aleatorio', passo: 8 },
      'Endereços sorteados: também 32 transações, pois cada thread cai num setor diferente.',
    );
  },
};

const cenaGargalo = {
  id: 'cpt-cena-gpu-cpu',
  name: 'CPU × GPU',
  hint: 'Banda e cópia decidem',
  build({ part, step }) {
    const c = part('cpt-gpu-corrida', { x: -175, params: { n: '1e3', ciclo: 100 } }),
      b = part('cpt-gpu-banda', { x: 175 });
    const vista = (x) => ({ ...frente, pan: [x, 0.16] });
    const corre = (nome, dados, note) => {
      const r = corrida(entrada(dados));
      step(nome, vista(0.46), [[c, { ...dados, ciclo: 100 }]], {
        badge: `CPU ${tempo(r.cpu)} · GPU ${tempo(r.gpu.total)}`,
        focus: [c],
        note,
      });
    };
    corre(
      '1. Pouco trabalho',
      { n: '1e3', dados: 'copiar', vezes: 1 },
      'Mil elementos: a GPU gasta quase tudo só para lançar o kernel (verde).',
    );
    corre(
      '2. 100 milhões, copiando',
      { n: '1e8', dados: 'copiar', vezes: 1 },
      'Agora o tempo da GPU é quase todo cópia pela PCIe (azul). A CPU ainda ganha.',
    );
    corre(
      '3. Dados já na GPU',
      { n: '1e8', dados: 'gpu', vezes: 1 },
      'Sem cópia, sobra a barra curta: a memória da H100 é muito mais larga.',
    );
    corre(
      '4. Copiar uma vez, usar 100',
      { n: '1e8', dados: 'copiar', vezes: 100 },
      'A cópia se paga quando muitas passadas usam os mesmos dados.',
    );
    step('5. O teto é a banda', vista(-0.46), [[b, { tarefa: 'saxpy' }]], {
      badge: 'SAXPY: 0,167 FLOP/B',
      focus: [b],
      note: 'Na rampa do gráfico, quem limita é a memória, não os núcleos: a GPU usa menos de 1 % do pico.',
    });
    step('6. Muita conta por byte', vista(-0.46), [[b, { tarefa: 'matriz' }]], {
      badge: 'Matriz × matriz: 171 FLOP/B',
      focus: [b],
      note: 'No patamar, o limite passa a ser o cálculo: 67 TFLOPS.',
    });
  },
};

export default {
  groups: [
    { name: 'GPU: execução', parts: [chip, sm, escalonador, simt] },
    { name: 'GPU: memória e desempenho', parts: [memoria, banda, disputa] },
  ],
  scenes: [cenaHierarquia, cenaEscalonador, cenaDivergencia, cenaMemoria, cenaGargalo],
};
