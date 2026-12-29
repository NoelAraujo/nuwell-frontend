// Chips reais: Ryzen 9 9950X (Zen 5), NVIDIA AD102 (Ada) e CVA6 (RISC-V aberto).
// Os mapas são desenhos próprios; a posição dos blocos é esquemática. Fontes: docs/COMPUTACAO-FONTES.md.
import {
  ACESSOS,
  caminhoZen5,
  ESTAGIOS_CVA6,
  PASSOS_WARP,
  PROGRAMA_CVA6,
  RYZEN,
  simularCva6,
  totaisGpu,
  tpcsPorGpc,
  ZEN5,
  bandaDdr5,
} from '../../computacao/chips.js';

const AZUL = '#2f6fe4',
  LARANJA = '#e8852a',
  VERDE = '#1f9d68',
  VERMELHO = '#d9443f',
  CINZA = '#b9c0cc',
  ROXO = '#5845d9',
  TINTA = '#172338',
  SILICIO = '#3a465c';
const PASSO_S = 1.6;
const icone = 'M6 6h12v12H6zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4M10 10h4v4h-4z';

/** Texto centrado que encolhe até caber na largura. */
function escrever(ctx, texto, x, y, tamanho, largura, cor = TINTA, peso = 700) {
  let px = tamanho;
  do {
    ctx.font = `${peso} ${px}px system-ui, sans-serif`;
    if (ctx.measureText(texto).width <= largura) break;
    px -= 1;
  } while (px > 8);
  ctx.fillStyle = cor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(texto, x, y);
}

/** Placa de silício (ou substrato) com um título no fundo. */
function placa(k, w, altura, titulo, cor = SILICIO) {
  // Folga no fundo: os blocos em relevo não encobrem o título.
  const h = altura + 14;
  k.box(w, h, 6, cor, { at: [0, 0, 3] });
  k.panel(w - 8, 15, (ctx, W, H) => escrever(ctx, titulo, W / 2, H / 2, H * 0.85, W * 0.98, '#ffffff'), {
    flat: true,
    at: [0, h / 2 - 11, 6.3],
    background: cor,
  });
}

/**
 * Bloco em relevo com nome no topo. `.estado(cor, extra)` repinta só quando muda;
 * um bloco ativo sobe e fica com a cor cheia.
 */
function bloco(k, { x, y, w, h, nome, sub, cor, alto = 7, desenhar }) {
  const caixa = k.box(w, h, alto, cor, { at: [x, y, 6 + alto / 2] });
  let atual = '';
  let pintura = { ativo: false, tinta: cor, dado: null };
  const pintar = (ctx, W, H) => {
    const { ativo, tinta, dado } = pintura;
    ctx.fillStyle = ativo ? tinta : '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = tinta;
    ctx.lineWidth = Math.max(6, H * 0.05);
    ctx.strokeRect(0, 0, W, H);
    const texto = ativo ? '#ffffff' : TINTA;
    if (desenhar) return desenhar(ctx, W, H, { ativo, texto, dado, tinta });
    const linhas = String(nome).split('\n');
    const total = linhas.length + (sub ? 1 : 0);
    const passo = H / (total + 0.25);
    linhas.forEach((t, i) => escrever(ctx, t, W / 2, passo * (i + 0.66), Math.min(passo * 0.86, 52), W * 0.93, texto));
    if (sub) escrever(ctx, sub, W / 2, passo * (total - 0.34), Math.min(passo * 0.84, 46), W * 0.93, texto, 600);
  };
  const face = k.panel(w - 1.6, h - 1.6, pintar, { flat: true, at: [x, y, 6 + alto + 0.3] });
  return {
    x,
    y,
    w,
    h,
    topo: 6 + alto,
    estado(tinta = cor, { ativo = false, dado = null } = {}) {
      const chave = `${tinta}|${ativo}|${dado}`;
      if (chave === atual) return;
      atual = chave;
      pintura = { ativo, tinta, dado };
      const sobe = ativo ? 7 : 0;
      caixa.material.color.set(tinta);
      caixa.position.z = 6 + alto / 2 + sobe;
      face.position.z = 6 + alto + 0.3 + sobe;
      face.redraw(pintar);
    },
  };
}

/** Passo atual: parado em `ciclo` ou rodando sozinho. */
const passoDe = (ciclo, t, n) => (ciclo > 0 ? Math.min(ciclo, n) - 1 : Math.floor(t / PASSO_S) % n);

/** Marcador que desliza até o bloco ativo e deixa o caminho percorrido. */
function marcador(k, pontos, cor = ROXO, { rastro = true } = {}) {
  const bola = k.sphere(6, cor, { look: 'glow', at: [0, 0, 24] });
  const linha = rastro ? k.line(pontos, cor) : null;
  const alto = ([x, y, z]) => [x, y, z + 11];
  return (i, fr = 1) => {
    const a = alto(pontos[Math.max(0, i - 1)]),
      b = alto(pontos[i]),
      s = Math.min(1, fr * 2.5);
    bola.position.set(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, b[2] + 4);
    linha?.place(pontos.slice(0, i + 1).map(alto));
  };
}

// ---------- Núcleo Zen 5 ----------
function nucleo(k, v) {
  placa(k, 300, 262, 'Núcleo Zen 5');
  const B = {};
  const def = (id, x, y, w, nome, sub, cor, h = 25) => (B[id] = bloco(k, { x, y, w, h, nome, sub, cor }));
  def('prev', -97, 98, 92, 'Previsor', 'de desvios', VERDE);
  def('l1i', 0, 98, 92, 'L1I 32 KB', 'instruções', AZUL);
  def('uop', 97, 98, 92, 'Micro-ops', 'cache 6K', VERDE);
  def('decod', -50, 70, 188, 'Decodificador 2 × 4', null, VERDE, 23);
  def('desp', 0, 43, 286, 'Fila de micro-ops → despacho 8', null, VERDE, 23);
  def('renint', -73, 15, 140, 'Renomeação 8', '240 regs', VERDE);
  def('renfp', 73, 15, 140, 'Renomeação vet. 6', '384 regs 512 b', ROXO);
  def('escint', -73, -14, 140, 'Escalonador inteiro', null, VERDE, 23);
  def('escfp', 73, -14, 140, 'Escalonador FP', null, ROXO, 23);
  def('alu', -108, -44, 70, '6 ALU', 'inteiros', ROXO, 29);
  def('agu', -36, -44, 68, '4 AGU', 'endereços', LARANJA, 29);
  def('fpu', 73, -44, 140, '4 pipes FP', '512 bits', ROXO, 29);
  def('lsq', -73, -76, 140, 'Fila load/store', null, LARANJA, 25);
  def('rob', 73, -76, 140, 'Retirada (ROB 448)', null, VERDE, 25);
  def('l1d', -73, -108, 140, 'L1D 48 KB', '4 ciclos', AZUL, 30);
  def('l2', 73, -108, 140, 'L2 1 MB', '14 ciclos', AZUL, 30);
  const cores = {
    prev: VERDE,
    l1i: AZUL,
    uop: VERDE,
    decod: VERDE,
    desp: VERDE,
    renint: VERDE,
    renfp: ROXO,
    escint: VERDE,
    escfp: ROXO,
    alu: ROXO,
    agu: LARANJA,
    fpu: ROXO,
    lsq: LARANJA,
    rob: VERDE,
    l1d: AZUL,
    l2: AZUL,
  };
  const passos = caminhoZen5(v.instrucao, v.via);
  const mover = marcador(
    k,
    passos.map((p) => [B[p.bloco].x - B[p.bloco].w / 2 + 8, B[p.bloco].y, B[p.bloco].topo + 7]),
    LARANJA,
    { rastro: false },
  );
  return (t) => {
    const i = passoDe(v.ciclo, t, passos.length);
    for (const id in B) B[id].estado(cores[id], { ativo: passos[i].bloco === id });
    mover(i, v.ciclo > 0 ? 1 : (t / PASSO_S) % 1);
  };
}

// ---------- CCD ----------
function ccd(k, v) {
  placa(k, 300, 262, 'CCD: 8 núcleos + L3 (um CCX)');
  const acesso = ACESSOS[v.dado];
  const ate = acesso?.ate || 0;
  const io = bloco(k, {
    x: -75,
    y: 96,
    w: 136,
    h: 26,
    nome: 'Elo com o IOD',
    sub: '32 B/ciclo de leitura',
    cor: VERDE,
  });
  const dram = bloco(k, { x: 75, y: 96, w: 136, h: 26, nome: 'DDR5 (fora do chip)', sub: '≈ 70 ns', cor: AZUL });
  const l3 = bloco(k, { x: 0, y: -26, w: 62, h: 196, nome: 'L3\n32 MB', sub: 'dos 8', cor: AZUL });
  const nucleos = [],
    l2 = [];
  for (let lado = 0; lado < 2; lado++)
    for (let i = 0; i < 4; i++) {
      const s = lado ? 1 : -1,
        y = 48 - i * 49,
        n = lado * 4 + i;
      nucleos.push(bloco(k, { x: s * 108, y, w: 74, h: 45, nome: `Núcleo ${n}`, sub: 'L1 80 KB', cor: ROXO }));
      l2.push(bloco(k, { x: s * 52, y, w: 36, h: 45, nome: 'L2', sub: '1 MB', cor: AZUL }));
    }
  const rota = [nucleos[1], l2[1], l3, io, dram];
  const trecho = [rota[0], rota[0], ...rota.slice(1)].slice(0, ate === 4 ? 6 : ate + 1);
  const mover = ate
    ? marcador(
        k,
        trecho.map((b) => [
          b.x - b.w / 2 + 8,
          // Desce a trilha para passar por baixo dos nomes.
          b === l3 ? nucleos[1].y - 5 : b === io || b === dram ? b.y - 15 : b.y - 5,
          b.topo + 7,
        ]),
        LARANJA,
      )
    : null;
  return (t) => {
    nucleos.forEach((b, n) => b.estado(n === 1 && ate ? LARANJA : ROXO, { ativo: ate === 1 && n === 1 }));
    l2.forEach((b, n) => b.estado(AZUL, { ativo: ate === 2 && n === 1 }));
    l3.estado(AZUL, { ativo: ate === 3 });
    io.estado(VERDE, { ativo: ate === 4 });
    dram.estado(AZUL, { ativo: ate === 4 });
    if (mover) {
      const fase = (t / 3) % 1;
      const pos = v.ciclo > 0 ? trecho.length - 1 : Math.min(trecho.length - 1, fase * 1.4 * trecho.length);
      mover(Math.min(trecho.length - 1, Math.floor(pos)), v.ciclo > 0 ? 1 : pos % 1);
    }
  };
}

// ---------- Pacote ----------
function pacote(k) {
  placa(k, 300, 262, 'Pacote AM5: Ryzen 9 9950X (sem a tampa)', '#2f5d4a');
  // Lados proporcionais à raiz da área: CCD 70,6 mm² e IOD 122 mm².
  const c = 80,
    io = c * Math.sqrt(RYZEN.areaIodMm2 / RYZEN.areaCcdMm2);
  const ccds = [-1, 1].map((s, i) =>
    bloco(k, { x: s * 58, y: 52, w: c, h: c, nome: `CCD ${i}\n8 núcleos`, sub: '32 MB L3', cor: ROXO, alto: 10 }),
  );
  const iod = bloco(k, {
    x: 0,
    y: -54,
    w: io * 1.35,
    h: io * 0.74,
    nome: 'IOD',
    sub: 'memória · PCIe · GPU',
    cor: VERDE,
    alto: 10,
  });
  const ddr = bloco(k, { x: -113, y: -54, w: 60, h: 64, nome: 'DDR5', sub: '128 bits', cor: AZUL, alto: 4 });
  const pcie = bloco(k, { x: 113, y: -54, w: 60, h: 64, nome: 'PCIe 5.0', sub: '28 vias', cor: LARANJA, alto: 4 });
  // Trechos [de, até], de borda a borda, para não cobrir os nomes.
  const elos = [
    [
      [-48, 12],
      [-36, -15],
    ],
    [
      [48, 12],
      [36, -15],
    ],
    [
      [-83, -54],
      [-71, -54],
    ],
    [
      [71, -54],
      [83, -54],
    ],
  ];
  const bolas = elos.map(([a, b]) => {
    const p = [...a, 20],
      q = [...b, 20];
    k.rod(p, q, 3.2, '#d4a843', { look: 'metal' });
    return { p, q, bola: k.sphere(5, LARANJA, { look: 'glow', at: p }) };
  });
  return (t) => {
    ccds.forEach((b) => b.estado(ROXO));
    iod.estado(VERDE);
    ddr.estado(AZUL);
    pcie.estado(LARANJA);
    bolas.forEach(({ p, q, bola }, i) => {
      const s = (t * 0.6 + i * 0.27) % 1;
      bola.position.set(p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s, 20);
    });
  };
}

// ---------- GPU ----------
function grade(ctx, { x, y, w, h, colunas, linhas, cor }) {
  const dx = w / colunas,
    dy = h / linhas;
  for (let j = 0; j < linhas; j++)
    for (let i = 0; i < colunas; i++) {
      ctx.fillStyle = typeof cor === 'function' ? cor(j * colunas + i) : cor;
      ctx.fillRect(x + i * dx + dx * 0.1, y + j * dy + dy * 0.12, dx * 0.8, dy * 0.76);
    }
}

function gpuChip(k, v) {
  const tot = totaisGpu(v.versao);
  placa(k, 340, 262, v.versao === 'rtx4090' ? 'AD102 como RTX 4090' : 'AD102 completo (Ada Lovelace)');
  bloco(k, { x: 0, y: 96, w: 250, h: 20, nome: 'PCIe + GigaThread (distribui o trabalho)', cor: VERDE }).estado(VERDE);
  const ligados = tpcsPorGpc(v.versao);
  const gpcs = ligados.map((n, i) => {
    const x = -118 + (i % 6) * 47.2,
      y = i < 6 ? 46 : -60;
    return bloco(k, {
      x,
      y,
      w: 44,
      h: 72,
      cor: n ? ROXO : CINZA,
      desenhar(ctx, W, H) {
        escrever(ctx, `GPC ${i}`, W / 2, H * 0.09, H * 0.11, W * 0.9);
        // 6 TPCs de 2 SMs cada.
        grade(ctx, { x: W * 0.06, y: H * 0.18, w: W * 0.88, h: H * 0.8, colunas: 2, linhas: 6, cor: (c) => (Math.floor(c / 2) < n ? ROXO : CINZA) });
      },
    });
  });
  const l2 = bloco(k, { x: 0, y: -7, w: 280, h: 26, nome: `L2 compartilhado · ${tot.l2MB} MB`, cor: AZUL });
  const mcs = [];
  for (let i = 0; i < 12; i++) {
    const lado = i < 6;
    mcs.push(
      lado
        ? bloco(k, { x: -117.5 + i * 47, y: -112, w: 44, h: 22, nome: '32 bits', cor: LARANJA, alto: 4 })
        : bloco(k, { x: i < 9 ? -156 : 156, y: 46 - (i % 3) * 53, w: 22, h: 46, nome: '32 b', cor: LARANJA, alto: 4 }),
    );
  }
  return () => {
    gpcs.forEach((g, i) => g.estado(ligados[i] ? ROXO : CINZA));
    l2.estado(AZUL);
    mcs.forEach((m) => m.estado(LARANJA));
  };
}

function gpc(k) {
  placa(k, 300, 262, 'Um GPC: 6 TPCs, 12 SMs', '#403a6e');
  const todos = [bloco(k, { x: 0, y: 96, w: 270, h: 22, nome: 'Motor de rasterização', cor: VERDE })];
  const cores = [VERDE];
  for (let i = 0; i < 6; i++) {
    const x = -94 + (i % 3) * 94,
      y = i < 3 ? 51 : -40;
    todos.push(bloco(k, { x, y: y + 23, w: 88, h: 16, nome: `TPC ${i} · PolyMorph`, cor: VERDE, alto: 4 }));
    cores.push(VERDE);
    for (let s = 0; s < 2; s++) {
      todos.push(bloco(k, { x: x - 22 + s * 44, y: y - 17, w: 42, h: 60, nome: 'SM', sub: '128 FP32', cor: ROXO }));
      cores.push(ROXO);
    }
  }
  for (const s of [-1, 1]) {
    todos.push(bloco(k, { x: s * 69, y: -108, w: 132, h: 24, nome: '8 ROPs', sub: 'gravam os pixels', cor: LARANJA }));
    cores.push(LARANJA);
  }
  return () => todos.forEach((b, i) => b.estado(cores[i]));
}

function sm(k, v) {
  placa(k, 340, 262, 'Um SM: 4 partições iguais', '#403a6e');
  const partes = [0, 1, 2, 3].map((p) => {
    const x = p % 2 ? 84 : -84,
      y = p < 2 ? 58 : -35;
    return bloco(k, {
      x,
      y,
      w: 163,
      h: 89,
      cor: ROXO,
      desenhar(ctx, W, H, { dado }) {
        const passo = p === 0 ? dado : null;
        const faixa = passo === 2 ? 0 : passo === 3 ? 1 : null;
        const caixa = (tx, x0, y0, w, h, cor, aceso) => {
          ctx.fillStyle = aceso ? cor : '#eef1f7';
          ctx.fillRect(x0, y0, w, h);
          ctx.strokeStyle = cor;
          ctx.lineWidth = 3;
          ctx.strokeRect(x0, y0, w, h);
          escrever(ctx, tx, x0 + w / 2, y0 + h / 2, h * 0.62, w * 0.94, aceso ? '#fff' : TINTA);
        };
        caixa(
          passo === 5 ? 'Escalonador: outro warp' : 'Escalonador de warp',
          W * 0.02,
          H * 0.03,
          W * 0.63,
          H * 0.17,
          VERDE,
          passo === 0 || passo === 5,
        );
        caixa('L0 instr.', W * 0.67, H * 0.03, W * 0.31, H * 0.17, VERDE, false);
        caixa('Registradores 64 KB', W * 0.02, H * 0.23, W * 0.96, H * 0.16, AZUL, passo === 1);
        escrever(
          ctx,
          faixa === null ? '16 FP32 + 16 FP32/INT32' : `threads ${faixa * 16} a ${faixa * 16 + 15}`,
          W / 2,
          H * 0.455,
          H * 0.11,
          W * 0.96,
        );
        grade(ctx, { x: W * 0.02, y: H * 0.52, w: W * 0.96, h: H * 0.12, colunas: 16, linhas: 1, cor: faixa === null ? '#b9b2ee' : ROXO });
        grade(ctx, { x: W * 0.02, y: H * 0.65, w: W * 0.96, h: H * 0.12, colunas: 16, linhas: 1, cor: '#b9b2ee' });
        caixa('1 Tensor', W * 0.02, H * 0.8, W * 0.31, H * 0.17, ROXO, false);
        caixa('4 LSU', W * 0.345, H * 0.8, W * 0.31, H * 0.17, LARANJA, passo === 4);
        caixa('SFU', W * 0.67, H * 0.8, W * 0.31, H * 0.17, ROXO, false);
      },
    });
  });
  const l1 = bloco(k, { x: -84, y: -106, w: 163, h: 31, nome: 'L1 / memória compartilhada', sub: '128 KB', cor: AZUL });
  const tex = bloco(k, { x: 40, y: -106, w: 75, h: 31, nome: '4 texturas', cor: LARANJA });
  const rt = bloco(k, { x: 124, y: -106, w: 83, h: 31, nome: '1 núcleo RT', sub: 'raios', cor: VERDE });
  return (t) => {
    const i = passoDe(v.ciclo, t, PASSOS_WARP.length);
    partes.forEach((b, p) => b.estado(p === 0 ? TINTA : ROXO, { dado: p === 0 ? i : null }));
    l1.estado(AZUL, { ativo: i === 4 });
    tex.estado(LARANJA);
    rt.estado(VERDE);
  };
}

// ---------- CVA6 ----------
const CORES_INS = [AZUL, ROXO, VERDE];
function cva6(k, v) {
  placa(k, 340, 262, 'CVA6 (RISC-V aberto): 6 estágios, em ordem', '#5a4632');
  const nomes = [
    ['PC', 'próximo'],
    ['IF', 'busca'],
    ['ID', 'decodifica'],
    ['Issue', 'emite'],
    ['EX', 'executa'],
    ['Commit', 'grava'],
  ];
  const estagios = nomes.map(([nome, sub], i) =>
    bloco(k, { x: -135 + i * 54, y: 44, w: 50, h: 58, nome, sub, cor: CINZA }),
  );
  const extra = [
    bloco(k, { x: -81, y: 100, w: 104, h: 24, nome: 'L1I 16 KB', cor: AZUL }),
    bloco(k, { x: 54, y: 100, w: 150, h: 24, nome: 'Placar (scoreboard): 8', cor: VERDE }),
    bloco(k, { x: 81, y: -106, w: 104, h: 26, nome: 'L1D 32 KB', sub: 'load: 3 ciclos', cor: AZUL }),
  ];
  const coresExtra = [AZUL, VERDE, AZUL];
  // Legenda do programa e, abaixo de cada estágio, a instrução que está nele.
  const programa = PROGRAMA_CVA6.map((p, i) =>
    bloco(k, { x: -93, y: -44 - i * 31, w: 140, h: 27, nome: p.texto, cor: CORES_INS[i], alto: 4 }),
  );
  const fichas = PROGRAMA_CVA6.map((p, i) => {
    const g = k.group([0, 0, 0]);
    k.box(40, 22, 10, CORES_INS[i], { to: g, at: [0, 0, 0] });
    const face = k.panel(
      38,
      20,
      (ctx, W, H) => {
        ctx.fillStyle = CORES_INS[i];
        ctx.fillRect(0, 0, W, H);
        escrever(ctx, p.curto, W / 2, H / 2, H * 0.75, W * 0.9, '#fff');
      },
      { flat: true, at: [0, 0, 5.3], to: g },
    );
    const alerta = k.box(46, 28, 3, VERMELHO, { to: g, at: [0, 0, -4] });
    return { g, face, alerta };
  });
  const aviso = k.panel(150, 46, () => {}, { flat: true, at: [66, -54, 7] });
  const ciclos = simularCva6();
  let ultimo = -1;
  return (t) => {
    const c = passoDe(v.ciclo, t, ciclos.length);
    if (c === ultimo) return;
    ultimo = c;
    const agora = ciclos[c];
    estagios.forEach((b, i) => b.estado(agora.some((s) => s?.estagio === i) ? TINTA : CINZA));
    extra.forEach((b, i) => b.estado(coresExtra[i]));
    programa.forEach((b, i) => b.estado(CORES_INS[i]));
    fichas.forEach(({ g, alerta }, i) => {
      const s = agora[i];
      g.visible = !!s;
      if (!s) return;
      g.position.set(-135 + s.estagio * 54, -1, 24 + i * 0.1);
      alerta.visible = s.parado;
    });
    const parados = agora.map((s, i) => (s?.parado ? PROGRAMA_CVA6[i].curto : null)).filter(Boolean);
    aviso.redraw((ctx, W, H) => {
      ctx.fillStyle = parados.length ? VERMELHO : '#ffffff';
      ctx.fillRect(0, 0, W, H);
      const cor = parados.length ? '#ffffff' : TINTA;
      escrever(ctx, `Ciclo ${c + 1} de ${ciclos.length}`, W / 2, H * 0.3, H * 0.4, W * 0.9, cor);
      escrever(
        ctx,
        parados.length ? `parado: ${parados.join(', ')}` : 'sem paradas',
        W / 2,
        H * 0.73,
        H * 0.32,
        W * 0.94,
        cor,
        600,
      );
    });
  };
}

// ---------- Peças ----------
const ciclo = (max, label = 'Ciclo (0 = roda sozinho)', when) => ({
  key: 'ciclo',
  label,
  unit: '',
  min: 0,
  max,
  step: 1,
  value: 0,
  ...(when && { when }),
});
const PARAMS_NUCLEO = [
  {
    key: 'instrucao',
    label: 'Instrução',
    options: [
      ['soma', 'add rax, [rsi]'],
      ['vetor', 'vaddps zmm0, zmm1, zmm2'],
    ],
    value: 'soma',
  },
  {
    key: 'via',
    label: 'Origem das micro-ops',
    options: [
      ['uop', 'Cache de micro-ops'],
      ['decod', 'Decodificador'],
    ],
    value: 'uop',
  },
];

const parts = [
  {
    id: 'cpt-chips-ryzen',
    name: 'Ryzen 9 9950X',
    words: 'amd zen 5 processador cpu ccd ccx iod cache l3 chiplet',
    icon: icone,
    size: 80,
    params: [
      {
        key: 'nivel',
        label: 'Aproximação',
        options: [
          ['pacote', 'Pacote'],
          ['ccd', 'CCD'],
        ],
        value: 'pacote',
      },
      {
        key: 'dado',
        label: 'Onde está o dado',
        options: [
          ['nenhum', 'Não mostrar'],
          ['l1', 'L1'],
          ['l2', 'L2'],
          ['l3', 'L3'],
          ['dram', 'DRAM'],
        ],
        value: 'nenhum',
        when: (v) => v.nivel === 'ccd',
      },
      ciclo(1, 'Parar no destino (0 = anima)', (v) => v.nivel === 'ccd' && v.dado !== 'nenhum'),
    ],
    readings: (v) =>
      v.nivel === 'pacote'
        ? [
            ['Núcleos / threads', '16 / 32'],
            ['L3 total', '64 MB (2 × 32)'],
            ['CCD / IOD', '70,6 / 122 mm²'],
            ['DDR5-5600, pico', `${bandaDdr5().toLocaleString('pt-BR')} GB/s`],
            ['Base / turbo', '4,3 / 5,7 GHz'],
          ]
        : [
            ['Núcleos no CCX', '8'],
            ['L2 por núcleo', `${RYZEN.l2PorNucleoMB} MB`],
            ['L3 compartilhado', `${RYZEN.l3PorCcdMB} MB`],
            ['Dado encontrado em', ACESSOS[v.dado]?.nome || '—'],
            ['Custo', ACESSOS[v.dado]?.custo || '—'],
          ],
    model:
      'Desenho próprio com posições esquemáticas, a partir de AMD (Hot Chips 2024, “Zen 5”) e áreas publicadas na imprensa. Latência de L1/L2 da AMD; os ≈ 70 ns da DRAM são medida de terceiro (DDR5-6000).',
    build: (k, v) => (v.nivel === 'ccd' ? ccd(k, v) : pacote(k, v)),
  },
  {
    id: 'cpt-chips-zen5',
    name: 'Núcleo Zen 5',
    words: 'amd pipeline front-end micro-op renomeação alu agu fpu load store instrução',
    icon: 'M4 4h16v16H4zM4 9h16M4 14h16M12 9v11',
    size: 80,
    params: [...PARAMS_NUCLEO, ciclo(12, 'Passo (0 = roda sozinho)')],
    readings: (v) => {
      const passos = caminhoZen5(v.instrucao, v.via);
      const p = v.ciclo > 0 ? passos[Math.min(v.ciclo, passos.length) - 1] : null;
      return [
        ['Passo', p ? `${Math.min(v.ciclo, passos.length)} de ${passos.length}` : `${passos.length} passos`],
        ['Bloco', p?.nome || 'rodando'],
        ['Latência publicada', p?.ciclos ? `${p.ciclos} ciclo${p.ciclos > 1 ? 's' : ''}` : '—'],
        ['Despacho / retirada', `${ZEN5.despacho} por ciclo`],
        ['ALU / AGU / FP', `${ZEN5.alu} / ${ZEN5.agu} / ${ZEN5.pipesFp}`],
      ];
    },
    model: (v) => {
      const passos = caminhoZen5(v.instrucao, v.via);
      const p = v.ciclo > 0 ? passos[Math.min(v.ciclo, passos.length) - 1] : null;
      return `${p ? p.texto + ' ' : ''}Fluxo lógico (AMD, Hot Chips 2024); posição dos blocos esquemática, e os passos não são uma contagem de ciclos.`;
    },
    build: nucleo,
  },
  {
    id: 'cpt-chips-gpu',
    name: 'GPU NVIDIA AD102',
    words: 'nvidia ada lovelace rtx 4090 gpc tpc sm cuda warp',
    icon: 'M3 6h18v12H3zM7 9h3v6H7zM14 9h3v6h-3zM6 18v3M10 18v3M14 18v3M18 18v3',
    size: 80,
    params: [
      {
        key: 'nivel',
        label: 'Aproximação',
        options: [
          ['chip', 'Chip inteiro'],
          ['gpc', 'Um GPC'],
          ['sm', 'Um SM'],
        ],
        value: 'chip',
      },
      {
        key: 'versao',
        label: 'Versão',
        options: [
          ['completa', 'AD102 completo'],
          ['rtx4090', 'RTX 4090'],
        ],
        value: 'completa',
        when: (v) => v.nivel === 'chip',
      },
      ciclo(6, 'Passo do warp (0 = roda)', (v) => v.nivel === 'sm'),
    ],
    readings: (v) => {
      if (v.nivel === 'sm')
        return [
          ['FP32 no SM', '128'],
          ['Threads por warp', '32'],
          ['Registradores', '256 KB'],
          ['L1 / compartilhada', '128 KB'],
          ['Passo', v.ciclo > 0 ? PASSOS_WARP[v.ciclo - 1].nome : 'rodando'],
        ];
      if (v.nivel === 'gpc')
        return [
          ['TPCs / SMs', '6 / 12'],
          ['CUDA no GPC', '1.536'],
          ['ROPs', '16'],
        ];
      const t = totaisGpu(v.versao);
      return [
        ['GPCs / SMs', `${t.gpcs} / ${t.sms}`],
        ['CUDA (FP32)', t.cuda.toLocaleString('pt-BR')],
        ['L2', `${t.l2MB} MB`],
        ['Memória', '384 bits (12 × 32)'],
        ['Transistores (chip)', '76,3 bilhões'],
      ];
    },
    model: (v) =>
      (v.nivel === 'sm' && v.ciclo > 0 ? PASSOS_WARP[v.ciclo - 1].texto + ' ' : '') +
      'Desenho próprio a partir do whitepaper “NVIDIA Ada GPU Architecture”; posições esquemáticas, e quais unidades são desligadas varia.',
    build: (k, v) => (v.nivel === 'sm' ? sm(k, v) : v.nivel === 'gpc' ? gpc(k, v) : gpuChip(k, v)),
  },
  {
    id: 'cpt-chips-cva6',
    name: 'RISC-V CVA6',
    words: 'ariane openhw processador aberto pipeline scoreboard',
    icon: 'M3 8h3v8H3zM8 8h3v8H8zM13 8h3v8h-3zM18 8h3v8h-3z',
    size: 80,
    params: [ciclo(simularCva6().length)],
    readings: (v) => {
      const sim = simularCva6();
      const c = v.ciclo > 0 ? sim[Math.min(v.ciclo, sim.length) - 1] : null;
      return [
        ['Ciclo', c ? `${v.ciclo} de ${sim.length}` : `${sim.length} no total`],
        ['Paradas agora', c ? String(c.filter((s) => s?.parado).length) : '—'],
        ['Estágios', String(ESTAGIOS_CVA6.length)],
        ['Emissão', '1 por ciclo, em ordem'],
      ];
    },
    model:
      'CVA6 (OpenHW), configuração cv64a6_imafdc_sv39: L1I 16 KB, L1D 32 KB, placar de 8. Modelo didático sem faltas de cache nem desvios; o arranjo na placa é um diagrama.',
    build: cva6,
  },
];

// ---------- Cenas ----------
const vista = (zoom = 175, tilt = 22) => ({ turn: 0, tilt, zoom, pan: [0, -0.08] });

const scenes = [
  {
    id: 'cpt-cena-chips-ryzen',
    name: 'Ryzen: do pacote ao dado',
    hint: 'CCDs, L3 e o custo',
    build({ part, step }) {
      const r = part('cpt-chips-ryzen', {});
      step('O pacote', vista(170, 32), [[r, { nivel: 'pacote' }]], {
        note: 'Três chips num só pacote: dois CCDs com núcleos e um IOD com memória e PCIe.',
        badge: '2 × 8 núcleos + IOD',
      });
      step('Um CCD', vista(), [[r, { nivel: 'ccd', dado: 'nenhum' }]], {
        note: 'Cada núcleo tem seu L2; o L3 no meio é dividido pelos oito.',
        badge: 'L3 de 32 MB por CCD',
      });
      const custo = [
        ['l1', 'Dado no L1', 'Melhor caso: o dado está dentro do próprio núcleo.'],
        ['l2', 'Dado no L2', 'Saiu do L1: siga o marcador até o L2 ao lado.'],
        ['l3', 'Dado no L3', 'Agora vai até o bloco central, compartilhado.'],
        ['dram', 'Dado na DRAM', 'Fora do chip: passa pelo elo com o IOD e vai até a DDR5.'],
      ];
      for (const [dado, nome, note] of custo)
        step(nome, vista(), [[r, { nivel: 'ccd', dado, ciclo: 1 }]], {
          note,
          badge: `${ACESSOS[dado].nome}: ${ACESSOS[dado].custo}`,
        });
    },
  },
  {
    id: 'cpt-cena-chips-instrucao',
    name: 'Uma instrução no Zen 5',
    hint: 'Siga add rax, [rsi]',
    build({ part, step }) {
      const n = part('cpt-chips-zen5', {});
      caminhoZen5('soma', 'uop').forEach((p, i) =>
        step(`${i + 1}. ${p.nome}`, vista(), [[n, { ciclo: i + 1 }]], {
          note: p.texto,
          badge: p.ciclos ? `add rax, [rsi] · ${p.ciclos} ciclo${p.ciclos > 1 ? 's' : ''}` : 'add rax, [rsi]',
        }),
      );
    },
  },
  {
    id: 'cpt-cena-chips-gpu',
    name: 'GPU: do chip ao warp',
    hint: 'AD102, GPC, SM',
    build({ part, step }) {
      const g = part('cpt-chips-gpu', {});
      step('O chip completo', vista(), [[g, { nivel: 'chip', versao: 'completa' }]], {
        note: '12 GPCs iguais em volta do L2, com 12 controladores de memória nas bordas.',
        badge: '144 SMs · 18.432 CUDA',
      });
      step('A placa vendida', vista(), [[g, { nivel: 'chip', versao: 'rtx4090' }]], {
        note: 'A RTX 4090 usa o mesmo silício com partes desligadas (em cinza).',
        badge: '128 SMs · 16.384 CUDA · L2 72 MB',
      });
      step('Um GPC', vista(), [[g, { nivel: 'gpc' }]], {
        note: 'Cada GPC repete 6 TPCs, e cada TPC tem 2 SMs.',
        badge: '12 SMs × 128 = 1.536 CUDA',
      });
      PASSOS_WARP.forEach((p, i) =>
        step(p.nome, vista(), [[g, { nivel: 'sm', ciclo: i + 1 }]], {
          note: p.texto,
          badge: 'Olhe a partição do alto, à esquerda',
        }),
      );
    },
  },
  {
    id: 'cpt-cena-chips-cva6',
    name: 'RISC-V: parada por dependência',
    hint: 'Pipeline do CVA6',
    build({ part, step }) {
      const c = part('cpt-chips-cva6', {});
      const sim = simularCva6();
      sim.forEach((agora, i) => {
        const parados = agora.map((s, j) => (s?.parado ? PROGRAMA_CVA6[j].curto : null)).filter(Boolean);
        let note = 'As instruções avançam um estágio por ciclo.';
        if (agora[0]?.estagio === 4 && !parados.length) note = 'O ld começa a ler o cache de dados: 3 ciclos.';
        if (parados.includes('add')) note = 'add precisa de x5, que o ld ainda lê: fica no Issue (vermelho).';
        if (parados.includes('sub')) note = 'sub não depende de ninguém, mas espera atrás do add: emissão em ordem.';
        if (parados.includes('add') && parados.includes('sub'))
          note = 'add espera x5 do ld; sub, que não depende de ninguém, espera atrás: emissão em ordem.';
        if (!agora[0]) note = 'O ld já gravou; as outras terminam na ordem do programa.';
        step(`Ciclo ${i + 1}`, vista(), [[c, { ciclo: i + 1 }]], { note });
      });
    },
  },
];

export default { groups: [{ name: 'Chips reais', parts }], scenes };
