// Memória: hierarquia, cache, coerência MESI e memória virtual. O estado vem de ../../computacao/memoria.js.
import {
  MATRIZ,
  NIVEIS,
  ROTEIRO_MESI,
  ROTEIRO_VIRTUAL,
  busca,
  elementoDe,
  enderecoDe,
  escalaHumana,
  simularCache,
  simularMesi,
  simularVirtual,
} from '../../computacao/memoria.js';
import { num } from '../kit.js';

const COR = {
  dado: '#2f6fe4',
  endereco: '#e8852a',
  controle: '#1f9d68',
  falha: '#d9443f',
  ocioso: '#b9c0cc',
  execucao: '#5845d9',
  texto: '#172338',
  claro: '#eef1f7',
  noCache: '#a9c6fa',
};
const inteiro = (x) => Math.round(x).toLocaleString('pt-BR');
const hex = (x, casas = 4) => '0x' + x.toString(16).toUpperCase().padStart(casas, '0');

/* ---------- Desenho ---------- */

const DENSIDADE = 4;
/** Painel de pé cujo desenho usa as unidades da cena (origem no canto superior esquerdo). */
function placa(k, w, h, at, pintar, fundo = '#ffffff') {
  const desenho = (ctx) => {
    ctx.save();
    ctx.scale(DENSIDADE, DENSIDADE);
    ctx.textBaseline = 'middle';
    pintar(ctx, w, h);
    ctx.restore();
  };
  const node = k.panel(w, h, desenho, { at, density: DENSIDADE, background: fundo });
  node.atualizar = () => node.redraw(desenho);
  return node;
}
function texto(ctx, s, x, y, tamanho = 9, cor = COR.texto, align = 'center', peso = 700) {
  ctx.font = `${peso} ${tamanho}px system-ui, sans-serif`;
  ctx.fillStyle = cor;
  ctx.textAlign = align;
  ctx.fillText(s, x, y);
}
function bloco(ctx, { x, y, w, h, cor, raio = 3 }) {
  ctx.fillStyle = cor;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, raio);
  ctx.fill();
}

/** `ciclo` > 0 congela; 0 percorre o roteiro sozinho, redesenhando só quando o passo muda. */
function relogio(ciclo, total, periodo, pintar) {
  if (ciclo > 0) return void pintar(Math.min(total, Math.round(ciclo)));
  let atual = 1;
  pintar(atual);
  return (t) => {
    const n = (Math.floor(t / periodo) % total) + 1;
    if (n !== atual) pintar((atual = n));
  };
}
const passoDe = (v, total) => (v.ciclo > 0 ? Math.min(total, Math.round(v.ciclo)) : total);
const paramCiclo = (max, label = 'Passo (0 = automático)') => ({ key: 'ciclo', label, min: 0, max, step: 1, value: 0 });

/* ---------- Hierarquia ---------- */

const LARGURAS = [46, 50, 56, 60, 66, 66];
const ALTURAS = [52, 56, 60, 68, 78, 88];
const VAO = 6;
const TOTAL = LARGURAS.reduce((s, w) => s + w, VAO * (LARGURAS.length - 1));
const CENTROS = LARGURAS.map((w, i) => -TOTAL / 2 + LARGURAS.slice(0, i).reduce((s, x) => s + x + VAO, 0) + w / 2);

const hierarquia = {
  id: 'cpt-memoria-hierarquia',
  name: 'Hierarquia de memória',
  words: 'latencia registrador l1 l2 l3 ram ssd cache ciclos',
  icon: 'M3 20h18M5 20v-4h3v4M10 20v-8h4v8M16 20V5h3v15',
  size: 80,
  params: [
    { key: 'onde', label: 'O dado está em', options: NIVEIS.map((n) => [n.id, n.nome]), value: 'l1' },
    paramCiclo(300000, 'Ciclo (0 = automático)'),
  ],
  readings(v) {
    const b = busca(v.onde, v.ciclo || Infinity);
    return [
      ['Latência', `${inteiro(b.total)} ciclos`],
      ['A 4 GHz', tempo(b.ns)],
      ['Se 1 ciclo = 1 s', escalaHumana(b.total)],
      ['Vezes a L1', num(b.total / NIVEIS[1].ciclos, 3) + '×'],
    ];
  },
  model:
    'Latências típicas até o dado chegar, a 4 GHz (ordens de grandeza, não um chip específico). Larguras e alturas dos blocos não estão em escala de capacidade.',
  build(k, v) {
    k.box(TOTAL + 16, 46, 6, k.palette.dark, { at: [0, 0, 3] });
    const blocos = NIVEIS.map((n, i) => {
      const w = LARGURAS[i],
        h = ALTURAS[i],
        corpo = k.box(w, 24, h, COR.ocioso, { at: [CENTROS[i], 6, 30 + h / 2] });
      const face = placa(k, w - 6, h - 8, [CENTROS[i], -6.4, 30 + h / 2], () => {});
      return { corpo, face, n, w: w - 6, h: h - 8 };
    });
    // Barras de latência em escala logarítmica, acima dos blocos.
    const painel = placa(k, TOTAL + 16, 104, [0, 8, 180], () => {});
    k.rod([-TOTAL / 2, -14, 18], [TOTAL / 2, -14, 18], 1.2, k.palette.steel);
    const pacote = k.sphere(8, COR.endereco, { look: 'glow', at: [CENTROS[0], -14, 18] });
    const pintar = (ciclo, andamento) => {
      const b = busca(v.onde, ciclo);
      const voltando = andamento != null && b.entregue;
      blocos.forEach(({ corpo, face, n, w, h }, i) => {
        const falhou = i < b.atual,
          consultando = i === b.atual && !b.entregue,
          achou = i === b.alvo && b.entregue;
        const cor = achou ? COR.dado : consultando ? COR.endereco : falhou ? COR.falha : COR.ocioso;
        corpo.material.color.set(cor);
        face.redraw((ctx) => {
          ctx.scale(DENSIDADE, DENSIDADE);
          ctx.textBaseline = 'middle';
          bloco(ctx, { x: 0, y: 0, w, h, cor: achou || consultando || falhou ? cor : COR.claro, raio: 4 });
          const tinta = achou || consultando || falhou ? '#ffffff' : COR.texto;
          texto(ctx, n.id === 'reg' ? 'Reg.' : n.nome, w / 2, 9, 11, tinta);
          texto(ctx, n.capacidade, w / 2, 21, 7, tinta, 'center', 600);
          texto(ctx, achou ? 'DADO' : consultando ? 'procura' : falhou ? 'não tem' : '', w / 2, h - 9, 9, tinta);
        });
      });
      painel.redraw((ctx) => {
        ctx.scale(DENSIDADE, DENSIDADE);
        ctx.textBaseline = 'middle';
        const meio = (TOTAL + 16) / 2;
        const titulo = b.entregue
          ? `Dado em ${NIVEIS[b.alvo].nome}: ${inteiro(b.total)} ciclos = ${tempo(b.ns)}`
          : `Ciclo ${inteiro(ciclo)}: procurando em ${NIVEIS[b.atual].nome}`;
        texto(ctx, titulo, meio, 11, 13);
        texto(ctx, `se 1 ciclo durasse 1 s: ${escalaHumana(b.entregue ? b.total : ciclo)}`, meio, 26, 10, COR.execucao);
        NIVEIS.forEach((n, i) => {
          const x = meio + CENTROS[i],
            alt = 6 + (Math.log10(n.ciclos) / Math.log10(NIVEIS.at(-1).ciclos)) * 46;
          const usado = i === b.alvo;
          bloco(ctx, { x: x - 12, y: 91 - alt, w: 24, h: alt, cor: usado ? COR.dado : COR.ocioso, raio: 2 });
          texto(ctx, inteiro(n.ciclos), x, 85 - alt, 9, usado ? COR.dado : COR.texto);
          texto(ctx, n.nome, x, 98, n.id === 'reg' ? 6.5 : 8, COR.texto);
        });
        texto(ctx, 'ciclos (escala log)', 6, 40, 7.5, '#5b677d', 'left', 600);
      });
      // Pacote: endereço (laranja) descendo; dado (azul) voltando à CPU.
      let x = CENTROS[b.entregue ? b.alvo : b.atual];
      if (andamento != null) {
        const fim = CENTROS[b.alvo];
        x = voltando ? fim + (CENTROS[0] - fim) * andamento : CENTROS[0] + (fim - CENTROS[0]) * andamento;
      }
      pacote.position.x = x;
      pacote.material.color.set(b.entregue ? COR.dado : COR.endereco);
      pacote.material.emissive.set(b.entregue ? COR.dado : COR.endereco);
    };
    if (v.ciclo > 0) return void pintar(v.ciclo);
    const alvo = busca(v.onde, 0).alvo;
    let chave = '';
    const tic = (t) => {
      const fase = (t % 5) / 5,
        ida = fase < 0.6,
        andamento = ida ? fase / 0.6 : Math.min(1, (fase - 0.6) / 0.3);
      const nivel = ida ? Math.min(alvo, Math.floor(andamento * (alvo + 1))) : alvo;
      const ciclo = ida ? (nivel ? NIVEIS[nivel - 1].ciclos : 0) : NIVEIS[alvo].ciclos;
      const nova = `${ida}:${nivel}`;
      if (nova !== chave) {
        chave = nova;
        pintar(ciclo, andamento);
      } else {
        const fim = CENTROS[alvo];
        pacote.position.x = ida ? CENTROS[0] + (fim - CENTROS[0]) * andamento : fim + (CENTROS[0] - fim) * andamento;
      }
    };
    tic(0);
    return tic;
  },
};
function tempo(ns) {
  return ns >= 1000 ? `${num(ns / 1000, 3)} µs` : `${num(ns, 3)} ns`;
}

/* ---------- Cache: RAM (matriz), linhas e placar ---------- */

const PADROES = [
  ['linha', 'Matriz por linha'],
  ['coluna', 'Matriz por coluna'],
  ['conflito', 'Dois blocos em conflito'],
  ['rodizio', 'A reusado entre novos'],
];
const paramsCache = [
  { key: 'padrao', label: 'Padrão de acesso', options: PADROES, value: 'linha' },
  {
    key: 'vias',
    label: 'Associatividade',
    options: [
      ['1', 'Direta (1 via)'],
      ['2', '2 vias'],
      ['4', 'Total (4 vias)'],
    ],
    value: '1',
  },
  {
    key: 'politica',
    label: 'Substituição',
    options: [
      ['lru', 'LRU'],
      ['fifo', 'FIFO'],
      ['aleatoria', 'Aleatória'],
    ],
    value: 'lru',
    when: (v) => v.vias !== '1',
  },
  paramCiclo(64, 'Acesso nº (0 = automático)'),
];
const simular = (v, passos) => simularCache({ padrao: v.padrao, vias: Number(v.vias), politica: v.politica, passos });
const totalDe = (v) => simularCache({ padrao: v.padrao }).total;
const leiturasCache = (v) => {
  const s = simular(v, passoDe(v, totalDe(v)));
  return [
    ['Acessos', String(s.passos)],
    ['Acertos', `${s.acertos} (${num(s.taxa * 100, 3)}%)`],
    ['Falhas', String(s.falhas)],
    ['Tempo médio', `${num(s.medio, 3)} ciclos`],
  ];
};
const modeloCache =
  'Cache didática de 64 B (4 linhas de 16 B) e matriz de int 8×8 guardada por linhas. Tempo médio = 4 + taxa de falha × 300 ciclos (só L1 e RAM).';
const nomeDe = (endereco) => {
  const [i, j] = elementoDe(endereco);
  return `a[${i}][${j}]`;
};

const matriz = {
  id: 'cpt-memoria-matriz',
  name: 'Matriz na RAM',
  words: 'matriz vetor localidade espacial linha coluna memoria',
  icon: 'M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16',
  size: 80,
  params: paramsCache,
  readings: leiturasCache,
  model: modeloCache,
  build(k, v) {
    const passo = 20,
      base = 34,
      { n } = MATRIZ;
    const xDe = (j) => -59 + j * passo,
      zDe = (i) => base + (n - 1 - i) * passo;
    k.box(196, 30, 8, k.palette.dark, { at: [0, 0, 4] });
    placa(k, 188, 214, [0, 8, 115], (ctx, w) => {
      texto(ctx, 'RAM · int a[8][8]', w / 2, 11, 13);
      texto(ctx, 'j →', 14, 30, 9, '#5b677d');
      for (let j = 0; j < n; j++) texto(ctx, String(j), w / 2 + xDe(j), 30, 10);
      for (let i = 0; i < n; i++) texto(ctx, `i=${i}`, 14, 222 - zDe(i), 9);
    });
    const celulas = Array.from({ length: n * n }, (_, c) =>
      k.box(17, 9, 17, COR.claro, { at: [xDe(c % n), 0, zDe(Math.floor(c / n))] }),
    );
    const rodape = placa(k, 188, 18, [0, -15.2, 13], () => {});
    return relogio(v.ciclo, totalDe(v), 0.8, (p) => {
      const s = simular(v, p);
      const naCache = new Set(
        s.cache.dados
          .flat()
          .filter(Boolean)
          .map((l) => l.bloco),
      );
      const vistos = new Set(s.historico.map((h) => h.endereco));
      celulas.forEach((celula, c) => {
        const end = enderecoDe(Math.floor(c / n), c % n),
          atual = s.ultimo?.endereco === end;
        celula.material.color.set(
          atual
            ? s.ultimo.acerto
              ? COR.controle
              : COR.falha
            : naCache.has(Math.floor(end / 16))
              ? COR.noCache
              : vistos.has(end)
                ? COR.ocioso
                : '#d5dbe8',
        );
        celula.position.y = atual ? -9 : 0;
      });
      rodape.redraw((ctx) => {
        ctx.scale(DENSIDADE, DENSIDADE);
        ctx.textBaseline = 'middle';
        const u = s.ultimo;
        texto(
          ctx,
          u ? `acesso ${s.passos}: ${nomeDe(u.endereco)} · ${u.acerto ? 'ACERTO' : 'FALHA'}` : 'sem acessos',
          94,
          9,
          11,
          u?.acerto ? COR.controle : COR.falha,
        );
      });
    });
  },
};

const cache = {
  id: 'cpt-memoria-cache',
  name: 'Cache por conjuntos',
  words: 'cache linha conjunto via associatividade lru fifo acerto falha',
  icon: 'M4 5h16v3H4zM4 10.5h16v3H4zM4 16h16v3H4zM9 5v14',
  size: 80,
  params: paramsCache,
  readings: leiturasCache,
  model: modeloCache,
  build(k, v) {
    const vias = Number(v.vias),
      conjuntos = 4 / vias,
      altura = 28,
      vao = 3,
      entreConjuntos = 9;
    const pilha = 4 * altura + 3 * vao + (conjuntos - 1) * (entreConjuntos - vao);
    k.box(214, 34, 6, k.palette.dark, { at: [0, 0, 3] });
    const linhas = [];
    let z = 12 + pilha;
    for (let c = 0; c < conjuntos; c++) {
      for (let via = 0; via < vias; via++) {
        const meio = z - altura / 2;
        const corpo = k.box(210, 16, altura, COR.ocioso, { at: [0, 4, meio] });
        const face = placa(k, 204, altura - 5, [0, -4.4, meio], () => {});
        linhas.push({ c, via, corpo, face });
        z -= altura + vao;
      }
      z -= entreConjuntos - vao;
    }
    const cabeca = placa(k, 214, 44, [0, 0, pilha + 40], () => {});
    return relogio(v.ciclo, totalDe(v), 0.8, (p) => {
      const s = simular(v, p),
        u = s.ultimo;
      linhas.forEach(({ c, via, corpo, face }) => {
        const l = s.cache.dados[c][via],
          atual = u && u.conjunto === c && u.via === via;
        const cor = atual ? (u.acerto ? COR.controle : COR.falha) : l ? COR.dado : COR.ocioso;
        corpo.material.color.set(cor);
        corpo.position.y = atual ? -3 : 4;
        face.position.y = atual ? -11.4 : -4.4;
        face.redraw((ctx) => {
          ctx.scale(DENSIDADE, DENSIDADE);
          ctx.textBaseline = 'middle';
          bloco(ctx, { x: 0, y: 0, w: 46, h: 23, cor, raio: 2 });
          texto(ctx, `conj ${c}`, 23, 7, 8.5, '#ffffff');
          texto(ctx, vias > 1 ? `via ${via}` : 'linha', 23, 17, 8, '#ffffff', 'center', 600);
          for (let e = 0; e < 4; e++) {
            const x = 49 + e * 39,
              end = l ? l.bloco * 16 + e * 4 : null,
              pedido = atual && end === u.endereco;
            bloco(ctx, { x, y: 1, w: 37, h: 21, cor: pedido ? cor : l ? COR.noCache : COR.claro, raio: 2 });
            texto(ctx, l ? nomeDe(end) : '—', x + 18.5, 12, 9, pedido ? '#ffffff' : COR.texto);
          }
        });
      });
      cabeca.redraw((ctx) => {
        ctx.scale(DENSIDADE, DENSIDADE);
        ctx.textBaseline = 'middle';
        const tipo =
          vias === 1
            ? 'mapeamento direto'
            : `${vias === 4 ? 'totalmente associativa' : '2 vias'} · ${{ lru: 'LRU', fifo: 'FIFO', aleatoria: 'aleatória' }[v.politica]}`;
        texto(ctx, `Cache: ${tipo}`, 107, 9, 12);
        if (!u) return;
        texto(ctx, `endereço ${u.endereco} → bloco ${u.bloco} → conjunto ${u.conjunto}`, 107, 23, 9.5, '#b35f10');
        texto(
          ctx,
          u.acerto
            ? 'ACERTO: a linha já estava aqui'
            : u.saiu == null
              ? 'FALHA: a linha inteira vem da RAM'
              : `FALHA: entra ${nomeDe(u.bloco * 16)}, sai ${nomeDe(u.saiu * 16)}`,
          107,
          36,
          10,
          u.acerto ? COR.controle : COR.falha,
        );
      });
    });
  },
};

const placar = {
  id: 'cpt-memoria-placar',
  name: 'Contador de acertos',
  words: 'taxa de acerto falha amat tempo medio perf contador',
  icon: 'M4 5h16v12H4zM8 21h8M12 17v4M7 13l3-3 3 2 4-4',
  size: 80,
  params: paramsCache,
  readings: leiturasCache,
  model: modeloCache,
  build(k, v) {
    k.box(70, 34, 6, k.palette.dark, { at: [0, 0, 3] });
    k.box(172, 14, 92, k.palette.dark, { at: [0, 4, 52] });
    const tela = placa(k, 164, 84, [0, -3.4, 52], () => {}, '#101a2c');
    return relogio(v.ciclo, totalDe(v), 0.8, (p) => {
      const s = simular(v, p);
      tela.redraw((ctx) => {
        ctx.scale(DENSIDADE, DENSIDADE);
        ctx.textBaseline = 'middle';
        bloco(ctx, { x: 0, y: 0, w: 164, h: 84, cor: '#101a2c', raio: 0 });
        texto(ctx, `ACERTOS em ${s.passos} ${s.passos === 1 ? 'acesso' : 'acessos'}`, 82, 9, 9, '#aebbd4');
        texto(ctx, `${num(s.taxa * 100, 3)}%`, 82, 31, 30, s.taxa >= 0.5 ? '#43d39a' : '#ff6f6a');
        texto(ctx, `tempo médio: ${num(s.medio, 3)} ciclos`, 82, 54, 11, '#ffffff');
        // Um quadrado por acesso (os 16 mais recentes).
        s.historico.slice(-16).forEach((h, i) => {
          bloco(ctx, { x: 3 + i * 10, y: 65, w: 8.5, h: 12, cor: h.acerto ? '#2fbf85' : '#e5554f', raio: 1.5 });
          texto(ctx, h.acerto ? '✓' : '✕', 7.2 + i * 10, 71.5, 7, '#ffffff');
        });
      });
    });
  },
};

/* ---------- Coerência MESI ---------- */

const ESTADOS = {
  M: ['Modificada', COR.execucao],
  E: ['Exclusiva', COR.controle],
  S: ['Compartilhada', COR.dado],
  I: ['Inválida', '#8c95a6'],
};
const descreve = ([p, op, valor]) => `P${p} ${op === 'ler' ? 'lê x' : `escreve x = ${valor}`}`;

const mesi = {
  id: 'cpt-memoria-mesi',
  name: 'Coerência MESI',
  words: 'multicore nucleos coerencia barramento snoop invalidacao modified exclusive shared invalid',
  icon: 'M3 4h7v7H3zM14 4h7v7h-7zM6.5 11v4h11v-4M12 15v2M5 17h14v4H5z',
  size: 80,
  params: [paramCiclo(ROTEIRO_MESI.length, 'Operação (0 = automático)')],
  readings(v) {
    const s = simularMesi(passoDe(v, ROTEIRO_MESI.length)),
      u = s.ultimo;
    return [
      ['Operação', u ? descreve(ROTEIRO_MESI[s.passos - 1]) : '—'],
      ['Barramento', u?.barramento ?? 'nenhum'],
      ['Estado P0 / P1', s.estados.join(' / ')],
      ['x na RAM', String(s.memoria)],
    ];
  },
  model: 'MESI com escuta do barramento, uma variável x, dois núcleos. Valor antigo em linha I não pode ser usado.',
  build(k, v) {
    const lado = [-88, 88];
    k.box(300, 46, 6, k.palette.dark, { at: [0, 0, 3] });
    k.box(130, 18, 34, k.palette.steel, { at: [0, 6, 24] });
    const ram = placa(k, 124, 28, [0, -3.4, 24], () => {});
    const barra = k.box(268, 10, 8, COR.ocioso, { at: [0, 0, 64] });
    k.rod([0, 0, 41], [0, 0, 62], 2.4, k.palette.steel);
    const linhas = lado.map((x, p) => {
      k.rod([x, 0, 66], [x, 0, 82], 2.4, k.palette.steel);
      const corpo = k.box(112, 18, 62, COR.ocioso, { at: [x, 6, 114] });
      const face = placa(k, 104, 54, [x, -3.4, 114], () => {});
      k.box(96, 20, 28, COR.execucao, { at: [x, 6, 165] });
      placa(k, 90, 22, [x, -4.4, 165], (ctx) => texto(ctx, `Núcleo P${p}`, 45, 11, 13, '#ffffff'), COR.execucao);
      k.rod([x, 6, 145], [x, 6, 151], 3, k.palette.steel);
      return { corpo, face };
    });
    const mensagem = placa(k, 150, 18, [0, -8, 64], () => {});
    const cabeca = placa(k, 290, 22, [0, 0, 198], () => {});
    const pacote = k.sphere(7, COR.dado, { look: 'glow', at: [0, -12, 64] });
    let rota = null;
    const pintar = (n) => {
      const s = simularMesi(n),
        u = s.ultimo;
      linhas.forEach(({ corpo, face }, p) => {
        const estado = s.estados[p],
          [nome, cor] = ESTADOS[estado],
          invalidada = u.invalidou.includes(p);
        corpo.material.color.set(invalidada ? COR.falha : cor);
        face.redraw((ctx) => {
          ctx.scale(DENSIDADE, DENSIDADE);
          ctx.textBaseline = 'middle';
          bloco(ctx, { x: 0, y: 0, w: 104, h: 54, cor: '#ffffff', raio: 0 });
          bloco(ctx, { x: 3, y: 3, w: 30, h: 48, cor, raio: 4 });
          texto(ctx, estado, 18, 28, 30, '#ffffff');
          texto(ctx, 'L1', 68, 8, 9, '#5b677d');
          texto(ctx, nome, 68, 21, nome.length > 11 ? 8.4 : 11, cor);
          texto(
            ctx,
            estado === 'I' ? (s.valores[p] == null ? 'x = —' : `x = ${s.valores[p]} (velho)`) : `x = ${s.valores[p]}`,
            68,
            40,
            estado === 'I' ? 8.4 : 15,
            estado === 'I' ? '#8c95a6' : COR.texto,
          );
        });
      });
      const usaBarramento = u.barramento != null;
      barra.material.color.set(usaBarramento ? COR.controle : COR.ocioso);
      mensagem.redraw((ctx) => {
        ctx.scale(DENSIDADE, DENSIDADE);
        ctx.textBaseline = 'middle';
        bloco(ctx, { x: 0, y: 0, w: 150, h: 18, cor: usaBarramento ? COR.controle : '#8c95a6', raio: 0 });
        const efeito = u.invalidou.length ? ` · invalida P${u.invalidou.join(', P')}` : '';
        texto(ctx, usaBarramento ? u.barramento + efeito : 'barramento livre', 75, 9.5, 10.5, '#ffffff');
      });
      ram.redraw((ctx) => {
        ctx.scale(DENSIDADE, DENSIDADE);
        ctx.textBaseline = 'middle';
        texto(ctx, `RAM: x = ${s.memoria}`, 62, u.escreveuMemoria ? 9 : 14, 14, COR.dado);
        if (u.escreveuMemoria) texto(ctx, `atualizada por ${u.origem}`, 62, 22, 8, COR.falha);
      });
      cabeca.redraw((ctx) => {
        ctx.scale(DENSIDADE, DENSIDADE);
        ctx.textBaseline = 'middle';
        texto(ctx, `${s.passos}/${ROTEIRO_MESI.length} · ${descreve(ROTEIRO_MESI[s.passos - 1])}`, 145, 11.5, 14);
      });
      // O dado vai de quem o fornece até quem pediu.
      const de = u.origem === 'RAM' ? [0, 40] : u.origem.startsWith('P') ? [lado[Number(u.origem[1])], 86] : null;
      rota = u.op === 'ler' || u.barramento === 'BusRdX' ? de && [de, [lado[u.nucleo], 86]] : null;
      pacote.visible = !!rota;
      if (rota) pacote.position.set(rota[1][0] / 2, -12, 64);
    };
    const mover = relogio(v.ciclo, ROTEIRO_MESI.length, 2, pintar);
    return (t, dt) => {
      mover?.(t, dt);
      if (!rota) return;
      // Sobe ou desce até o barramento, corre por ele e entra na cache de destino.
      const [[x0, z0], [x1, z1]] = rota,
        f = ((t / 2) % 1) * 3;
      const x = f < 1 ? x0 : f < 2 ? x0 + (x1 - x0) * (f - 1) : x1,
        z = f < 1 ? z0 + (64 - z0) * f : f < 2 ? 64 : 64 + (z1 - 64) * (f - 2);
      pacote.position.set(x, -12, z);
    };
  },
};

/* ---------- Memória virtual ---------- */

function resultadoVirtual(u) {
  if (u.acertoTlb) return ['acerto na TLB', COR.controle];
  if (!u.falta) return ['falha na TLB: percorre a tabela de páginas', '#b35f10'];
  if (u.vitima == null) return ['FALTA DE PÁGINA: busca no SSD', COR.falha];
  return [`FALTA DE PÁGINA: a página ${u.vitima} sai, a ${u.pagina} vem do SSD`, COR.falha];
}

const virtual = {
  id: 'cpt-memoria-virtual',
  name: 'Memória virtual e TLB',
  words: 'paginacao tlb tabela de paginas falta page fault quadro mmu endereco virtual fisico swap',
  icon: 'M3 5h6v14H3zM3 10h6M3 14h6M15 5h6v6h-6zM15 15h6v4h-6zM9 8h6M9 17h6',
  size: 80,
  params: [paramCiclo(ROTEIRO_VIRTUAL.length, 'Acesso (0 = automático)')],
  readings(v) {
    const s = simularVirtual(passoDe(v, ROTEIRO_VIRTUAL.length)),
      u = s.ultimo;
    return [
      ['Endereço virtual', hex(u.endereco)],
      ['Endereço físico', hex(u.fisico)],
      ['TLB', u.acertoTlb ? 'acerto' : 'falha'],
      ['Falta de página', u.falta ? 'sim' : 'não'],
      ['Custo da tradução', `${inteiro(u.ciclos)} ciclos`],
    ];
  },
  model:
    'Páginas de 4 KiB, 8 virtuais, 4 quadros e TLB de 2 entradas (reais têm dezenas a milhares), substituição LRU. Falha na TLB = 4 acessos à RAM (pior caso); SSD = 300 mil ciclos.',
  build(k, v) {
    k.box(340, 44, 6, k.palette.dark, { at: [0, 0, 3] });
    const cabeca = placa(k, 340, 44, [0, 0, 208], () => {});
    k.box(98, 14, 62, k.palette.steel, { at: [-118, 8, 141] });
    const tlb = placa(k, 92, 56, [-118, 0.6, 141], () => {});
    k.box(108, 14, 168, k.palette.steel, { at: [-2, 8, 92] });
    const tabela = placa(k, 102, 162, [-2, 0.6, 92], () => {});
    const quadros = [0, 1, 2, 3].map((q) => {
      const z = 164 - q * 27;
      const corpo = k.box(104, 22, 24, COR.dado, { at: [116, 6, z] });
      return { corpo, face: placa(k, 98, 19, [116, -5.4, z], () => {}), z };
    });
    const ssd = k.box(104, 26, 36, k.palette.steel, { at: [116, 6, 27] });
    const discoFace = placa(k, 98, 30, [116, -7.4, 27], () => {});
    const pacote = k.sphere(7, COR.dado, { look: 'glow', at: [116, -16, 45] });
    let destino = null;
    const pintar = (n) => {
      const s = simularVirtual(n),
        u = s.ultimo,
        { mv } = s,
        [frase, cor] = resultadoVirtual(u);
      cabeca.redraw((ctx) => {
        ctx.scale(DENSIDADE, DENSIDADE);
        ctx.textBaseline = 'middle';
        texto(
          ctx,
          `${s.passos}/${ROTEIRO_VIRTUAL.length} · ${u.escrita ? 'escreve em' : 'lê'} ${hex(u.endereco)} = página ${u.pagina} + desloc. ${hex(u.deslocamento, 3)}`,
          170,
          10,
          10.4,
        );
        texto(ctx, frase, 170, 24, 11, cor);
        texto(
          ctx,
          `físico ${hex(u.fisico)} · tradução: ${inteiro(u.ciclos)} ${u.ciclos === 1 ? 'ciclo' : 'ciclos'}`,
          170,
          37,
          10,
          '#5b677d',
        );
      });
      tlb.redraw((ctx) => {
        ctx.scale(DENSIDADE, DENSIDADE);
        ctx.textBaseline = 'middle';
        texto(ctx, 'TLB', 46, 8, 12);
        for (let i = 0; i < 2; i++) {
          const e = mv.tlb[i],
            usada = e?.pagina === u.pagina;
          const fundo = usada ? (u.acertoTlb ? COR.controle : COR.endereco) : COR.claro;
          bloco(ctx, { x: 3, y: 18 + i * 19, w: 86, h: 17, cor: fundo });
          texto(ctx, e ? `pág ${e.pagina} → q ${e.quadro}` : '—', 46, 27 + i * 19, 10.5, usada ? '#ffffff' : COR.texto);
        }
      });
      tabela.redraw((ctx) => {
        ctx.scale(DENSIDADE, DENSIDADE);
        ctx.textBaseline = 'middle';
        texto(ctx, 'Tabela de páginas', 51, 8, 9.2);
        texto(ctx, 'pág', 17, 21, 8, '#5b677d');
        texto(ctx, 'quadro', 66, 21, 8, '#5b677d');
        mv.tabela.forEach((e, p) => {
          const y = 28 + p * 16.5,
            atual = p === u.pagina,
            saiu = p === u.vitima;
          bloco(ctx, { x: 3, y, w: 96, h: 14.5, cor: atual ? (u.falta ? COR.falha : COR.endereco) : saiu ? '#f6c9c7' : COR.claro });
          const tinta = atual ? '#ffffff' : COR.texto;
          texto(ctx, String(p), 17, y + 7.5, 10, tinta);
          texto(
            ctx,
            e.quadro != null ? `${e.quadro}${e.suja ? ' (modif.)' : ''}` : saiu ? 'saiu' : 'no SSD',
            66,
            y + 7.5,
            e.quadro != null ? 10 : 8.5,
            atual ? '#ffffff' : e.quadro != null ? COR.texto : '#7a8499',
          );
        });
      });
      quadros.forEach(({ corpo, face }, q) => {
        const p = mv.quadros[q],
          atual = q === u.quadro;
        const tom = atual ? (u.falta ? COR.falha : COR.controle) : p == null ? COR.ocioso : COR.dado;
        corpo.material.color.set(tom);
        corpo.position.y = atual ? 0 : 6;
        face.position.y = atual ? -11.4 : -5.4;
        face.redraw((ctx) => {
          ctx.scale(DENSIDADE, DENSIDADE);
          ctx.textBaseline = 'middle';
          bloco(ctx, { x: 0, y: 0, w: 98, h: 19, cor: tom, raio: 0 });
          texto(ctx, `quadro ${q}: ${p == null ? 'livre' : `página ${p}`}`, 49, 10, 8.6, '#ffffff');
        });
      });
      ssd.material.color.set(u.falta ? COR.falha : k.palette.steel);
      discoFace.redraw((ctx) => {
        ctx.scale(DENSIDADE, DENSIDADE);
        ctx.textBaseline = 'middle';
        bloco(ctx, { x: 0, y: 0, w: 98, h: 30, cor: u.falta ? COR.falha : '#53627d', raio: 0 });
        texto(ctx, 'SSD', 49, 9, 12, '#ffffff');
        texto(ctx, u.falta ? `lê pág. ${u.pagina}: ~75 µs` : 'ocioso', 49, 22, 9, '#ffffff');
      });
      destino = u.falta ? quadros[u.quadro].z : null;
      pacote.visible = destino != null;
    };
    const mover = relogio(v.ciclo, ROTEIRO_VIRTUAL.length, 2, pintar);
    return (t, dt) => {
      mover?.(t, dt);
      if (destino == null) return;
      // Página subindo do SSD para o quadro, pela lateral.
      const f = (t / 1.6) % 1;
      pacote.position.set(174, -16, 27 + (destino - 27) * f);
    };
  },
};

/* ---------- Cenas ---------- */

const frente = (zoom = 100, extra) => ({ turn: -10, tilt: 78, zoom, ...extra });

const cenaHierarquia = {
  id: 'cpt-cena-memoria-hierarquia',
  name: 'Hierarquia de memória e latências',
  hint: 'Cada nível longe custa mais',
  build({ part, step }) {
    const h = part('cpt-memoria-hierarquia', { x: 0, y: 0, params: { onde: 'l1', ciclo: 4 } });
    const em = (onde, ciclo) => [[h, { onde, ciclo }]];
    step('1. Dado na L1', frente(170, { pan: [0, 0.15] }), em('l1', 4), {
      badge: '4 ciclos = 1 ns',
      note: 'A CPU acha o dado na L1, o nível logo depois dos registradores.',
    });
    step('2. Não está na L1, L2 nem L3', frente(185, { turn: -4, pan: [0, 0.17] }), em('ram', 20), {
      badge: 'ciclo 20: na L3',
      note: 'Cada nível que não tem o dado (vermelho) atrasa a busca; o pedido desce para o próximo.',
    });
    step('3. Chega da RAM', frente(170, { pan: [0, 0.15] }), em('ram', 300), {
      badge: '4 → 300 ciclos (75×)',
      note: 'Na barra da RAM: o mesmo dado custa 75 vezes mais do que na L1.',
    });
    step('4. Falta: vem do SSD', frente(185, { turn: 6, pan: [0, 0.17] }), em('ssd', 300000), {
      badge: '300 000 ciclos = 75 µs',
      note: 'Se um ciclo durasse 1 s, a L1 responderia em 4 s e o SSD em 3,5 dias.',
    });
  },
};

/** Monta RAM, cache e placar com os mesmos parâmetros e devolve o ajuste de todos para uma etapa. */
function bancadaCache(part, inicial, comMatriz) {
  const pecas = [];
  if (comMatriz) pecas.push(part('cpt-memoria-matriz', { x: -125, y: 0, params: inicial }));
  pecas.push(
    part('cpt-memoria-cache', { x: comMatriz ? 95 : -100, y: 0, lift: comMatriz ? 108 : 0, params: inicial }),
    part('cpt-memoria-placar', { x: comMatriz ? 95 : 105, y: 0, lift: comMatriz ? 0 : 40, params: inicial }),
  );
  const ajuste = (params) => pecas.map((p) => [p, params]);
  return { pecas, ajuste };
}

const cenaLocalidade = {
  id: 'cpt-cena-memoria-localidade',
  name: 'Localidade: matriz por linha e por coluna',
  hint: 'Mesma soma, ordem diferente',
  build({ part, step }) {
    const inicial = { padrao: 'linha', vias: '1', politica: 'lru', ciclo: 1 };
    const {
      pecas: [m, c, p],
      ajuste,
    } = bancadaCache(part, inicial, true);
    const geral = frente(134, { turn: -6, pan: [0, 0.14] });
    const camPlacar = frente(175, { turn: -6, pan: [-0.2, 0.02] });
    step('1. A primeira falha traz 4', geral, ajuste({ padrao: 'linha', ciclo: 1 }), {
      badge: 'linha de cache = 16 B = 4 int',
      note: 'Pediu a[0][0]: a RAM manda a linha inteira, e os três vizinhos vêm junto (azul claro).',
    });
    step(
      '2. Por linha: vizinhos acertam',
      frente(140, { turn: -14, pan: [0, 0.15] }),
      ajuste({ padrao: 'linha', ciclo: 4 }),
      {
        badge: '1 falha → 3 acertos',
        focus: [m, c],
        note: 'a[0][1], a[0][2] e a[0][3] já estavam na cache: célula atual verde.',
      },
    );
    step('3. Antes: placar por linha', camPlacar, ajuste({ padrao: 'linha', ciclo: 16 }), {
      badge: '16 acessos · 75% · 79 ciclos',
      focus: [p],
      note: 'No placar, um verde para cada três acessos em quatro.',
    });
    step('4. Trocar a ordem: por coluna', geral, ajuste({ padrao: 'coluna', ciclo: 5 }), {
      badge: 'j fora, i dentro',
      focus: [m, c],
      note: 'Cada passo pula uma linha inteira da matriz; a[0][0] já foi expulso antes de usar os vizinhos.',
    });
    step('5. Depois: placar por coluna', camPlacar, ajuste({ padrao: 'coluna', ciclo: 16 }), {
      badge: '75% → 0% · 79 → 304 ciclos',
      focus: [p],
      note: 'Mesmos 16 acessos, nenhum acerto: quase 4 vezes mais lento em média.',
    });
  },
};

const cenaAssociatividade = {
  id: 'cpt-cena-memoria-associatividade',
  name: 'Associatividade: falhas de conflito',
  hint: 'Duas vias, fim da briga',
  build({ part, step }) {
    const inicial = { padrao: 'conflito', vias: '1', politica: 'lru', ciclo: 1 };
    const {
      pecas: [c, p],
      ajuste,
    } = bancadaCache(part, inicial, false);
    const camCache = frente(180, { pan: [0.22, 0.13] });
    const camPlacar = frente(175, { pan: [-0.22, 0.11] });
    const em = (vias, ciclo) => ajuste({ vias, ciclo });
    step('1. Dois blocos, um só lugar', frente(150, { pan: [0, 0.13] }), em('1', 1), {
      badge: 'a[0][0] e a[2][0] → conjunto 0',
      note: 'No mapeamento direto, cada bloco só pode morar em uma linha.',
    });
    step('2. Antes: um expulsa o outro', camCache, em('1', 4), {
      badge: 'entra a[2][0], sai a[0][0]',
      focus: [c],
      note: 'A linha do conjunto 0 é disputada; as outras três ficam vazias.',
    });
    step('3. Antes: placar', camPlacar, em('1', 16), {
      badge: '0% de acertos',
      focus: [p],
      note: 'Dezesseis falhas, com três quartos da cache sem uso.',
    });
    step('4. Mesma cache, 2 vias', camCache, em('2', 4), {
      badge: '2 conjuntos × 2 vias',
      focus: [c],
      note: 'O conjunto 0 agora tem duas vagas: os dois blocos ficam e o acesso acerta.',
    });
    step('5. Depois: placar', camPlacar, em('2', 16), {
      badge: '0% → 87,5%',
      focus: [p],
      note: 'Só as duas primeiras falhas (inevitáveis); o tamanho da cache não mudou.',
    });
  },
};

const cenaSubstituicao = {
  id: 'cpt-cena-memoria-substituicao',
  name: 'Substituição: LRU contra FIFO',
  hint: 'Quem sai da cache',
  build({ part, step }) {
    const inicial = { padrao: 'rodizio', vias: '2', politica: 'lru', ciclo: 3 };
    const {
      pecas: [c, p],
      ajuste,
    } = bancadaCache(part, inicial, false);
    const camCache = frente(180, { pan: [0.22, 0.13] });
    const camPlacar = frente(175, { pan: [-0.22, 0.11] });
    const em = (politica, ciclo) => ajuste({ politica, ciclo });
    step('1. Conjunto cheio', frente(150, { pan: [0, 0.13] }), em('lru', 3), {
      badge: 'a[0][0], a[1][0], a[0][0]…',
      note: 'As duas vias do conjunto 0 estão ocupadas; a[0][0] acabou de ser reusado.',
    });
    step('2. LRU: sai o menos usado', camCache, em('lru', 4), {
      badge: 'entra a[2][0], sai a[1][0]',
      focus: [c],
      note: 'LRU olha o último uso e preserva a[0][0].',
    });
    step('3. FIFO: sai o mais antigo', camCache, em('fifo', 4), {
      badge: 'entra a[2][0], sai a[0][0]',
      focus: [c],
      note: 'FIFO olha só a ordem de chegada e joga fora justamente o bloco reusado.',
    });
    step('4. Placar com LRU', camPlacar, em('lru', 16), {
      badge: 'LRU: 7 acertos em 16',
      focus: [p],
      note: 'Todas as voltas a a[0][0] acertam.',
    });
    step('5. Placar com FIFO', camPlacar, em('fifo', 16), {
      badge: '43,8% → 25%',
      focus: [p],
      note: 'Mesmos acessos, três acertos a menos.',
    });
  },
};

const cenaMesi = {
  id: 'cpt-cena-memoria-mesi',
  name: 'Coerência MESI entre dois núcleos',
  hint: 'Escrever invalida a outra cópia',
  build({ part, step }) {
    const m = part('cpt-memoria-mesi', { x: 0, y: 0, params: { ciclo: 1 } });
    const passo = (nome, n, badge, note, vista = frente(185, { pan: [0, 0.12] })) =>
      step(nome, vista, [[m, { ciclo: n }]], { badge, note });
    passo(
      '1. P0 lê',
      1,
      'I → E',
      'Só P0 tem a cópia de x: estado E (exclusiva e limpa).',
      frente(175, { pan: [0, 0.12] }),
    );
    passo('2. P1 também lê', 2, 'E → S, S', 'As duas caches guardam x: ambas passam a S (compartilhada).');
    passo('3. P0 escreve 7', 3, 'P0: M · P1: I', 'Antes de escrever, P0 invalida a cópia de P1. A RAM continua com 0.');
    passo('4. P1 lê de novo', 4, 'RAM: 0 → 7', 'P0 entrega o valor modificado e atualiza a RAM; as duas voltam a S.');
    passo('5. P1 escreve 9', 5, 'P1: M · P0: I', 'Os papéis se invertem: agora a cópia inválida (vermelha) é a de P0.');
    passo(
      '6. P0 escreve sem ter a linha',
      6,
      'BusRdX: M muda de dono',
      'P1 devolve o 9 à RAM, perde a linha, e P0 fica com a única cópia modificada.',
    );
  },
};

const cenaVirtual = {
  id: 'cpt-cena-memoria-virtual',
  name: 'Memória virtual: TLB e falta de página',
  hint: 'Do endereço virtual ao quadro',
  build({ part, step }) {
    const m = part('cpt-memoria-virtual', { x: 0, y: 0, params: { ciclo: 1 } });
    const passo = (nome, n, badge, note, vista = frente(170, { pan: [0, 0.13] })) =>
      step(nome, vista, [[m, { ciclo: n }]], { badge, note });
    passo(
      '1. Acerto na TLB',
      1,
      '1 ciclo',
      'A TLB já sabe: página 0 está no quadro 0. Nem consulta a tabela.',
      frente(160, { pan: [0, 0.13] }),
    );
    passo('2. Falha na TLB', 2, '1 201 ciclos', 'A página 1 está na RAM, mas a tradução só está na tabela de páginas.');
    passo(
      '3. Falta de página',
      3,
      '301 201 ciclos',
      'A página 5 está só no SSD: o sistema operacional a carrega no quadro livre.',
      frente(170, { turn: -16, pan: [0, 0.13] }),
    );
    passo(
      '4. Sem quadro livre',
      4,
      'sai a página 2 (LRU)',
      'A RAM está cheia: a página há mais tempo sem uso dá lugar à 6.',
      frente(170, { turn: -2, pan: [0, 0.13] }),
    );
    passo(
      '5. De novo a página 6',
      5,
      '301 201 → 1 ciclo',
      'O endereço vizinho reaproveita a tradução guardada na TLB.',
    );
  },
};

export default {
  groups: [{ name: 'Memória', parts: [hierarquia, matriz, cache, placar, mesi, virtual] }],
  scenes: [cenaHierarquia, cenaLocalidade, cenaAssociatividade, cenaSubstituicao, cenaMesi, cenaVirtual],
};
