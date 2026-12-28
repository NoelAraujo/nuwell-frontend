/**
 * Contrato de dados e compilador puro do bloco `movimento` (física básica).
 * Compila parâmetros físicos reais diretamente para `DadosFormas`, reutilizando
 * o motor de renderização e animação por passos de `Formas.svelte`.
 */
import {
  ALTURA,
  LARGURA,
  PADRAO_FORMA,
  PADRAO_LIGACAO,
  PADRAO_TEXTO,
  type DadosFormas,
  type EstadoForma,
  type Forma,
  type FundoFormas,
  type Ligacao,
} from '../formas/modelo.ts';

export const CENAS_MOVIMENTO = [
  'mru',
  'mruv',
  'obliquo',
  'circular',
  'pendulo',
  'plano-inclinado',
] as const;

export type CenaMovimento = (typeof CENAS_MOVIMENTO)[number];

export interface DadosMovimento {
  cena: CenaMovimento;
  titulo: string;
  v0: number;
  aceleracao: number;
  angulo: number;
  raio: number;
  gravidade: number;
  passos: number;
  mostrarTrajetoria: boolean;
  mostrarVetores: boolean;
  mostrarGrade: boolean;
  mostrarRotulos: boolean;
  corCorpo: string;
  corVelocidade: string;
  corAceleracao: string;
  fundo: FundoFormas;
  duracao: number;
}

export const PADROES_MOVIMENTO: DadosMovimento = {
  cena: 'obliquo',
  titulo: '',
  v0: 18,
  aceleracao: 3,
  angulo: 42,
  raio: 145,
  gravidade: 9.8,
  passos: 6,
  mostrarTrajetoria: true,
  mostrarVetores: true,
  mostrarGrade: true,
  mostrarRotulos: true,
  corCorpo: '#2f69d2',
  corVelocidade: '#17833f',
  corAceleracao: '#d9483b',
  fundo: 'transparente',
  duracao: 850,
};

export function ehCenaMovimento(valor: unknown): valor is CenaMovimento {
  return typeof valor === 'string' && (CENAS_MOVIMENTO as readonly string[]).includes(valor);
}

export function criarDadosMovimento(idioma: 'pt-BR' | 'en-US' = 'pt-BR'): DadosMovimento {
  return {
    ...PADROES_MOVIMENTO,
    titulo: idioma === 'en-US' ? 'Projectile motion' : 'Lançamento oblíquo',
  };
}

export function completarDadosMovimento(bruto: unknown): DadosMovimento {
  const d = (bruto && typeof bruto === 'object' ? bruto : {}) as Partial<DadosMovimento>;
  const num = (v: unknown, padrao: number, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : padrao;
  const cor = (v: unknown, padrao: string) =>
    typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : padrao;
  const fundo: FundoFormas = d.fundo === 'claro' || d.fundo === 'escuro' ? d.fundo : 'transparente';
  return {
    cena: ehCenaMovimento(d.cena) ? d.cena : PADROES_MOVIMENTO.cena,
    titulo: typeof d.titulo === 'string' ? d.titulo.slice(0, 120) : '',
    v0: num(d.v0, PADROES_MOVIMENTO.v0, 0, 100),
    aceleracao: num(d.aceleracao, PADROES_MOVIMENTO.aceleracao, -40, 40),
    angulo: num(d.angulo, PADROES_MOVIMENTO.angulo, 5, 85),
    raio: num(d.raio, PADROES_MOVIMENTO.raio, 60, 200),
    gravidade: num(d.gravidade, PADROES_MOVIMENTO.gravidade, 1, 25),
    passos: Math.round(num(d.passos, PADROES_MOVIMENTO.passos, 2, 12)),
    mostrarTrajetoria: d.mostrarTrajetoria !== false,
    mostrarVetores: d.mostrarVetores !== false,
    mostrarGrade: d.mostrarGrade !== false,
    mostrarRotulos: d.mostrarRotulos !== false,
    corCorpo: cor(d.corCorpo, PADROES_MOVIMENTO.corCorpo),
    corVelocidade: cor(d.corVelocidade, PADROES_MOVIMENTO.corVelocidade),
    corAceleracao: cor(d.corAceleracao, PADROES_MOVIMENTO.corAceleracao),
    fundo,
    duracao: Math.round(num(d.duracao, PADROES_MOVIMENTO.duracao, 100, 5000)),
  };
}

export function tirarPadroesMovimento(dados: DadosMovimento): Record<string, unknown> {
  const saida: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(dados)) {
    if (v !== PADROES_MOVIMENTO[k as keyof DadosMovimento]) saida[k] = v;
  }
  if (!('cena' in saida)) saida.cena = dados.cena;
  return saida;
}

// ── Helpers para montar primitivas `Forma` e `Ligacao` ───────────────────────

function formaBase(id: string, base: Partial<EstadoForma>, nasce = 0): Forma {
  return { id, nasce, base: { ...PADRAO_FORMA, ...base }, mud: {} };
}

function ancora(id: string, x: number, y: number): Forma {
  return formaBase(id, { forma: 'circulo', x, y, rx: 1, ry: 1, op: 0, cor: 'auto' });
}

function texto(id: string, x: number, y: number, rotulo: string, tam = 22, negrito = false, cor = 'auto'): Forma {
  return formaBase(id, { forma: 'texto', x, y, rx: 140, ry: 22, rotulo, tam, negrito, cor, ...PADRAO_TEXTO, ...(cor !== 'auto' ? { cor } : {}) });
}

function vetor(id: string, de: string, para: string, cor: string, rotulo = '', esp = 4): Ligacao {
  return {
    id,
    de,
    para,
    nasce: 0,
    base: { ...PADRAO_LIGACAO, cor, esp, ponta: 'fim', rotulo, curva: 0, tracejado: false },
    mud: {},
  };
}

function linha(id: string, de: string, para: string, cor = '#94a3b8', esp = 2, tracejado = false): Ligacao {
  return {
    id,
    de,
    para,
    nasce: 0,
    base: { ...PADRAO_LIGACAO, cor, esp, ponta: 'nenhuma', tracejado, curva: 0, rotulo: '' },
    mud: {},
  };
}

interface Amostra {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ax: number;
  ay: number;
  rotulo: string;
}

function amostrarCena(d: DadosMovimento): Amostra[] {
  const n = d.passos;
  const amostras: Amostra[] = [];
  const rad = (d.angulo * Math.PI) / 180;

  if (d.cena === 'mru') {
    const x0 = 110;
    const x1 = 830;
    const y = 290;
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0 : i / (n - 1);
      amostras.push({ x: x0 + (x1 - x0) * u, y, vx: 90, vy: 0, ax: 0, ay: 0, rotulo: `t${i}` });
    }
    return amostras;
  }

  if (d.cena === 'mruv') {
    const x0 = 110;
    const x1 = 830;
    const y = 290;
    const dir = d.aceleracao >= 0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0 : i / (n - 1);
      const frac = dir > 0 ? u * u : 1 - (1 - u) * (1 - u);
      const vel = dir > 0 ? 30 + 95 * u : 125 - 95 * u;
      amostras.push({ x: x0 + (x1 - x0) * frac, y, vx: vel, vy: 0, ax: dir * 58, ay: 0, rotulo: `t${i}` });
    }
    return amostras;
  }

  if (d.cena === 'obliquo') {
    const x0 = 110;
    const solo = 430;
    const alcance = 740;
    const alturaMax = Math.max(90, Math.min(285, 110 + 190 * Math.sin(rad)));
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0 : i / (n - 1);
      const x = x0 + alcance * u;
      const y = solo - 4 * alturaMax * u * (1 - u);
      const vx = 78;
      const vy = -110 * (1 - 2 * u) * Math.sin(rad);
      amostras.push({ x, y, vx, vy, ax: 0, ay: 68, rotulo: `t${i}` });
    }
    return amostras;
  }

  if (d.cena === 'circular') {
    const cx = LARGURA / 2;
    const cy = 285;
    const r = Math.max(70, Math.min(175, d.raio));
    for (let i = 0; i < n; i++) {
      const theta = -Math.PI / 2 + (2 * Math.PI * i) / n;
      const x = cx + r * Math.cos(theta);
      const y = cy + r * Math.sin(theta);
      const vx = -Math.sin(theta) * 90;
      const vy = Math.cos(theta) * 90;
      const ax = -Math.cos(theta) * 65;
      const ay = -Math.sin(theta) * 65;
      amostras.push({ x, y, vx, vy, ax, ay, rotulo: `t${i}` });
    }
    return amostras;
  }

  if (d.cena === 'pendulo') {
    const px = LARGURA / 2;
    const py = 96;
    const L = Math.max(150, Math.min(290, d.raio * 1.9));
    const amp = Math.min(0.95, Math.max(0.28, rad * 0.9));
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0 : i / (n - 1);
      const theta = amp * Math.cos(Math.PI * u);
      const x = px + L * Math.sin(theta);
      const y = py + L * Math.cos(theta);
      const speed = -Math.sin(Math.PI * u) * 95;
      const vx = speed * Math.cos(theta);
      const vy = -speed * Math.sin(theta);
      amostras.push({ x, y, vx, vy, ax: 0, ay: 60, rotulo: `t${i}` });
    }
    return amostras;
  }

  // Plano inclinado: bloco desce a rampa com vetores P, N e Fat
  const ang = Math.max(14, Math.min(48, d.angulo));
  const rInc = (ang * Math.PI) / 180;
  const xBase = 170;
  const yBase = 440;
  const comp = 600;
  const xTopo = xBase + comp * Math.cos(rInc);
  const yTopo = yBase - comp * Math.sin(rInc);
  for (let i = 0; i < n; i++) {
    const u = n === 1 ? 0 : 0.15 + 0.7 * (i / (n - 1));
    const x = xTopo + (xBase - xTopo) * u;
    const y = yTopo + (yBase - yTopo) * u - 18;
    const v = 40 + 60 * u;
    amostras.push({
      x,
      y,
      vx: -v * Math.cos(rInc),
      vy: v * Math.sin(rInc),
      ax: 0,
      ay: 84,
      rotulo: `t${i}`,
    });
  }
  return amostras;
}

/** Compila `DadosMovimento` em um `DadosFormas` determinístico, pronto para `Formas.svelte`. */
export function compilarMovimento(bruto: DadosMovimento): DadosFormas {
  const d = completarDadosMovimento(bruto);
  const formas: Forma[] = [];
  const ligacoes: Ligacao[] = [];
  const amostras = amostrarCena(d);
  const primeiro = amostras[0]!;

  // Título opcional
  if (d.titulo.trim()) {
    formas.push(texto('titulo-cena', LARGURA / 2, 46, d.titulo.trim(), 28, true));
  }

  // Grade / eixos sutis
  if (d.mostrarGrade) {
    if (d.cena === 'circular') {
      const cx = LARGURA / 2;
      const cy = 285;
      const r = Math.max(70, Math.min(175, d.raio));
      formas.push(
        formaBase('orbita', {
          forma: 'circulo',
          x: cx,
          y: cy,
          rx: r,
          ry: r,
          cor: '#cbd5e1',
          op: 0.25,
        }),
      );
      formas.push(ancora('eixo-x1', cx - r - 45, cy), ancora('eixo-x2', cx + r + 45, cy));
      formas.push(ancora('eixo-y1', cx, cy - r - 35), ancora('eixo-y2', cx, cy + r + 35));
      ligacoes.push(linha('eixo-x', 'eixo-x1', 'eixo-x2', '#94a3b8', 2, true));
      ligacoes.push(linha('eixo-y', 'eixo-y1', 'eixo-y2', '#94a3b8', 2, true));
    } else if (d.cena === 'pendulo') {
      formas.push(ancora('teto-a', LARGURA / 2 - 140, 96), ancora('teto-b', LARGURA / 2 + 140, 96));
      ligacoes.push(linha('teto', 'teto-a', 'teto-b', '#475569', 5));
      formas.push(ancora('pivo', LARGURA / 2, 96));
      formas.push(ancora('ref-b', LARGURA / 2, 405));
      ligacoes.push(linha('vertical-ref', 'pivo', 'ref-b', '#cbd5e1', 2, true));
    } else if (d.cena === 'plano-inclinado') {
      const ang = Math.max(14, Math.min(48, d.angulo));
      const rInc = (ang * Math.PI) / 180;
      const xBase = 170;
      const yBase = 440;
      const comp = 600;
      const xTopo = xBase + comp * Math.cos(rInc);
      const yTopo = yBase - comp * Math.sin(rInc);
      formas.push(ancora('rampa-a', xBase, yBase), ancora('rampa-b', xTopo, yTopo), ancora('rampa-c', xTopo, yBase));
      ligacoes.push(linha('rampa-chao', 'rampa-a', 'rampa-c', '#64748b', 3));
      ligacoes.push(linha('rampa-lado', 'rampa-c', 'rampa-b', '#64748b', 3));
      ligacoes.push(linha('rampa-face', 'rampa-a', 'rampa-b', '#334155', 4));
      if (d.mostrarRotulos) {
        formas.push(texto('rot-ang', xBase + 72, yBase - 18, `θ = ${Math.round(ang)}°`, 20, false, '#475569'));
      }
    } else {
      const ySolo = d.cena === 'obliquo' ? 430 : 340;
      formas.push(ancora('solo-a', 76, ySolo), ancora('solo-b', 884, ySolo));
      formas.push(ancora('eixo-y-top', 110, 92), ancora('eixo-y-bot', 110, ySolo));
      ligacoes.push(linha('eixo-h', 'solo-a', 'solo-b', '#64748b', 3));
      ligacoes.push(linha('eixo-v', 'eixo-y-bot', 'eixo-y-top', '#94a3b8', 2));
      if (d.mostrarRotulos) {
        formas.push(texto('rot-x', 868, ySolo + 26, 'x', 20, true, '#64748b'));
        formas.push(texto('rot-y', 86, 98, 'y', 20, true, '#64748b'));
      }
    }
  }

  // Trajetória e rastros por instante
  if (d.mostrarTrajetoria) {
    for (let i = 0; i < amostras.length - 1; i++) {
      const a = amostras[i]!;
      const b = amostras[i + 1]!;
      const ida = `tr-${i}`;
      const idb = `tr-${i + 1}`;
      if (i === 0) formas.push(ancora(ida, a.x, a.y));
      formas.push(ancora(idb, b.x, b.y));
      ligacoes.push(linha(`seg-${i}`, ida, idb, d.corCorpo, 2.5, true));
    }
    amostras.forEach((a, i) => {
      formas.push(
        formaBase(
          `marca-${i}`,
          { forma: 'circulo', x: a.x, y: a.y, rx: 6, ry: 6, cor: d.corCorpo, op: 0.35 },
          0,
        ),
      );
      if (d.mostrarRotulos) {
        formas.push(texto(`rt-${i}`, a.x, a.y + (d.cena === 'circular' ? 28 : 26), a.rotulo, 15, false, '#64748b'));
      }
    });
  }

  // Corpo móvel principal animado pelos passos
  const corpo: Forma = formaBase('corpo', {
    forma: d.cena === 'plano-inclinado' ? 'retangulo' : 'circulo',
    x: primeiro.x,
    y: primeiro.y,
    rx: d.cena === 'plano-inclinado' ? 24 : 18,
    ry: d.cena === 'plano-inclinado' ? 16 : 18,
    rot: d.cena === 'plano-inclinado' ? -d.angulo : 0,
    cor: d.corCorpo,
    op: 1,
  });

  // Fio do pêndulo acompanhando o corpo
  if (d.cena === 'pendulo') {
    if (!d.mostrarGrade) formas.push(ancora('pivo', LARGURA / 2, 96));
    ligacoes.push(linha('fio-pendulo', 'pivo', 'corpo', '#475569', 3));
  }

  // Vetores velocidade e aceleração/peso
  const pontaV: Forma = ancora('ponta-v', primeiro.x + primeiro.vx, primeiro.y + primeiro.vy);
  const pontaA: Forma = ancora('ponta-a', primeiro.x + primeiro.ax, primeiro.y + primeiro.ay);

  for (let i = 1; i < amostras.length; i++) {
    const a = amostras[i]!;
    const chave = String(i);
    corpo.mud[chave] = { x: a.x, y: a.y };
    pontaV.mud[chave] = { x: a.x + a.vx, y: a.y + a.vy };
    pontaA.mud[chave] = { x: a.x + a.ax, y: a.y + a.ay };
  }

  formas.push(corpo);
  if (d.mostrarVetores) {
    formas.push(pontaV);
    ligacoes.push(
      vetor('vec-v', 'corpo', 'ponta-v', d.corVelocidade, d.mostrarRotulos ? 'v' : '', 4),
    );
    if (d.cena !== 'mru') {
      formas.push(pontaA);
      const rotA = d.cena === 'plano-inclinado' ? 'P' : 'a';
      ligacoes.push(
        vetor('vec-a', 'corpo', 'ponta-a', d.corAceleracao, d.mostrarRotulos ? rotA : '', 4),
      );
    }
  }

  return {
    passos: Math.max(0, amostras.length - 1),
    formas,
    ligacoes,
    misturar: false,
    fundo: d.fundo,
    duracao: d.duracao,
  };
}
