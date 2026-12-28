/**
 * Contrato de dados do bloco `movimento` (física básica) e compilador da versão 3D.
 * O 2D é desenhado por `Movimento.svelte` a partir da simulação contínua de `fisica.ts`.
 */
import type { DadosCena3d } from '../cena3d/modelo.ts';
import type { EtapaMontagem, PecaMontagem } from '../../cenas3d/tipos.ts';
import type { FundoFormas } from '../formas/modelo.ts';
import { CORPOS_REALISTAS_MOVIMENTO } from './sprites.ts';

export const CENAS_MOVIMENTO = ['mru', 'mruv', 'obliquo', 'circular', 'pendulo', 'plano-inclinado'] as const;

export type CenaMovimento = (typeof CENAS_MOVIMENTO)[number];

export const MOTORES_MOVIMENTO = ['formas', 'formas3d'] as const;
export type MotorMovimento = (typeof MOTORES_MOVIMENTO)[number];

export const CORPOS_MOVIMENTO = [
  'esfera',
  'bola',
  'carrinho',
  'barata',
  'foguete',
  'caixa',
  'satelite',
  'disco',
  ...CORPOS_REALISTAS_MOVIMENTO,
] as const;
export type CorpoMovimento = (typeof CORPOS_MOVIMENTO)[number];

export const ESTILOS_MOVIMENTO = ['classico', 'estroboscopico', 'quadro-negro', 'tecnico'] as const;
export type EstiloMovimento = (typeof ESTILOS_MOVIMENTO)[number];

/** `continuo`: toca sozinho e repete. `passos`: cada clique avança um intervalo. */
export const REPRODUCOES_MOVIMENTO = ['continuo', 'passos'] as const;
export type ReproducaoMovimento = (typeof REPRODUCOES_MOVIMENTO)[number];

export interface DadosMovimento {
  reproducao: ReproducaoMovimento;
  motor: MotorMovimento;
  cena: CenaMovimento;
  corpo: CorpoMovimento;
  estilo: EstiloMovimento;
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
  quadriculado: boolean;
  mostrarRotulos: boolean;
  girarCamera: boolean;
  corCorpo: string;
  corVelocidade: string;
  corAceleracao: string;
  fundo: FundoFormas;
  duracao: number;
}

export const PADROES_MOVIMENTO: DadosMovimento = {
  reproducao: 'continuo',
  motor: 'formas',
  cena: 'obliquo',
  corpo: 'esfera',
  estilo: 'classico',
  titulo: '',
  v0: 18,
  aceleracao: 3,
  angulo: 42,
  raio: 145,
  gravidade: 9.8,
  passos: 7,
  mostrarTrajetoria: true,
  mostrarVetores: true,
  mostrarGrade: true,
  quadriculado: false,
  mostrarRotulos: true,
  girarCamera: false,
  corCorpo: '#2f69d2',
  corVelocidade: '#17833f',
  corAceleracao: '#d9483b',
  fundo: 'transparente',
  duracao: 750,
};

/** Valores que fazem sentido em cada cena: 18 m/s serve ao lançamento, não a uma volta de 1,45 m de raio. */
const PADROES_POR_CENA: Readonly<Record<CenaMovimento, Partial<DadosMovimento>>> = {
  mru: { v0: 6 },
  mruv: { v0: 2, aceleracao: 3 },
  obliquo: {},
  circular: { v0: 3 },
  pendulo: { angulo: 35 },
  'plano-inclinado': { v0: 0, angulo: 30 },
};

export function padroesDaCena(cena: CenaMovimento): DadosMovimento {
  return { ...PADROES_MOVIMENTO, ...PADROES_POR_CENA[cena], cena };
}

/** O que muda junto ao trocar de cena no estúdio. */
export function ajustesAoTrocarCena(cena: CenaMovimento): Partial<DadosMovimento> {
  const { v0, aceleracao, angulo } = padroesDaCena(cena);
  return { v0, aceleracao, angulo };
}

export function ehCenaMovimento(valor: unknown): valor is CenaMovimento {
  return typeof valor === 'string' && (CENAS_MOVIMENTO as readonly string[]).includes(valor);
}

export function ehCorpoMovimento(valor: unknown): valor is CorpoMovimento {
  return typeof valor === 'string' && (CORPOS_MOVIMENTO as readonly string[]).includes(valor);
}

export function ehEstiloMovimento(valor: unknown): valor is EstiloMovimento {
  return typeof valor === 'string' && (ESTILOS_MOVIMENTO as readonly string[]).includes(valor);
}

export function criarDadosMovimento(idioma: 'pt-BR' | 'en-US' = 'pt-BR'): DadosMovimento {
  return {
    ...PADROES_MOVIMENTO,
    titulo: idioma === 'en-US' ? 'Projectile motion' : 'Lançamento oblíquo',
  };
}

export function completarDadosMovimento(bruto: unknown): DadosMovimento {
  const d = (bruto && typeof bruto === 'object' ? bruto : {}) as Partial<DadosMovimento>;
  const num = (v: unknown, reserva: number, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : reserva;
  const cor = (v: unknown, reserva: string) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : reserva);
  const fundo: FundoFormas = d.fundo === 'claro' || d.fundo === 'escuro' ? d.fundo : 'transparente';
  const cena = ehCenaMovimento(d.cena) ? d.cena : PADROES_MOVIMENTO.cena;
  const padrao = padroesDaCena(cena);
  return {
    reproducao: d.reproducao === 'passos' ? 'passos' : 'continuo',
    motor: d.motor === 'formas3d' ? 'formas3d' : 'formas',
    cena,
    corpo: ehCorpoMovimento(d.corpo) ? d.corpo : PADROES_MOVIMENTO.corpo,
    estilo: ehEstiloMovimento(d.estilo) ? d.estilo : PADROES_MOVIMENTO.estilo,
    titulo: typeof d.titulo === 'string' ? d.titulo.slice(0, 120) : '',
    v0: num(d.v0, padrao.v0, 0, 100),
    aceleracao: num(d.aceleracao, padrao.aceleracao, -40, 40),
    angulo: num(d.angulo, padrao.angulo, 5, 85),
    raio: num(d.raio, PADROES_MOVIMENTO.raio, 60, 200),
    gravidade: num(d.gravidade, PADROES_MOVIMENTO.gravidade, 1, 25),
    passos: Math.round(num(d.passos, PADROES_MOVIMENTO.passos, 2, 12)),
    mostrarTrajetoria: d.mostrarTrajetoria !== false,
    mostrarVetores: d.mostrarVetores !== false,
    mostrarGrade: d.mostrarGrade !== false,
    quadriculado: d.quadriculado === true,
    mostrarRotulos: d.mostrarRotulos !== false,
    girarCamera: d.girarCamera === true,
    corCorpo: cor(d.corCorpo, PADROES_MOVIMENTO.corCorpo),
    corVelocidade: cor(d.corVelocidade, PADROES_MOVIMENTO.corVelocidade),
    corAceleracao: cor(d.corAceleracao, PADROES_MOVIMENTO.corAceleracao),
    fundo,
    duracao: Math.round(num(d.duracao, PADROES_MOVIMENTO.duracao, 100, 5000)),
  };
}

export function tirarPadroesMovimento(dados: DadosMovimento): Record<string, unknown> {
  const padrao = padroesDaCena(dados.cena);
  const saida: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(dados)) {
    if (v !== padrao[k as keyof DadosMovimento]) saida[k] = v;
  }
  if (!('cena' in saida)) saida.cena = dados.cena;
  return saida;
}

// ── Versão 3D: uma peça do catálogo com a mesma simulação do 2D ───────────────

const VISTAS: Readonly<Record<CenaMovimento, { giro: number; inclinacao: number; zoom: number; panY?: number }>> = {
  mru: { giro: -16, inclinacao: 66, zoom: 205 },
  mruv: { giro: -16, inclinacao: 66, zoom: 205 },
  obliquo: { giro: -14, inclinacao: 74, zoom: 172, panY: 0.05 },
  circular: { giro: -18, inclinacao: 46, zoom: 158 },
  pendulo: { giro: -20, inclinacao: 76, zoom: 142, panY: 0.16 },
  'plano-inclinado': { giro: -18, inclinacao: 74, zoom: 158, panY: 0.13 },
};

const NOMES: Readonly<Record<CenaMovimento, string>> = {
  mru: 'Movimento retilíneo uniforme',
  mruv: 'Movimento uniformemente variado',
  obliquo: 'Lançamento oblíquo',
  circular: 'Movimento circular uniforme',
  pendulo: 'Pêndulo simples',
  'plano-inclinado': 'Plano inclinado',
};

function notaDaCena(d: DadosMovimento): string {
  const n = (v: number) =>
    String(Number(v.toFixed(2)))
      .replace('.', ',')
      .replace('-', '−');
  const partes: Readonly<Record<CenaMovimento, string[]>> = {
    mru: [`v = ${n(d.v0)} m/s`],
    mruv: [`v₀ = ${n(d.v0)} m/s`, `a = ${n(d.aceleracao)} m/s²`],
    obliquo: [`v₀ = ${n(d.v0)} m/s`, `θ = ${n(d.angulo)}°`],
    circular: [`v = ${n(d.v0)} m/s`, `R = ${n(d.raio / 100)} m`],
    pendulo: [`L = ${n(d.raio / 100)} m`, `θ₀ = ${n(d.angulo)}°`],
    'plano-inclinado': [`θ = ${n(d.angulo)}°`, 'sem atrito'],
  };
  return partes[d.cena].join(' · ');
}

/** Os recortes realistas só existem no 2D. No 3D entra o modelo mais próximo; sem um parecido, a esfera. */
const MODELO_3D: Partial<Record<CorpoMovimento, CorpoMovimento>> = {
  basquete: 'bola',
  futebol: 'bola',
  'satelite-real': 'satelite',
  falcon9: 'foguete',
  'caixa-carga': 'caixa',
  'barata-real': 'barata',
  formula1: 'carrinho',
  esportivo: 'carrinho',
  van: 'carrinho',
};
const corpo3d = (corpo: CorpoMovimento): CorpoMovimento =>
  MODELO_3D[corpo] ?? ((CORPOS_REALISTAS_MOVIMENTO as readonly string[]).includes(corpo) ? 'esfera' : corpo);

export function compilarMovimento3d(bruto: DadosMovimento): DadosCena3d {
  const d = completarDadosMovimento(bruto);
  const porCliques = d.reproducao === 'passos';
  const corpo: PecaMontagem = {
    id: 'corpo',
    peca: 'fis-movimento',
    nome: NOMES[d.cena],
    cor: d.corCorpo,
    x: 0,
    y: 0,
    altura: 0,
    tamanho: 100,
    params: {
      cena: d.cena,
      corpo: corpo3d(d.corpo),
      v0: d.v0,
      acel: d.aceleracao,
      ang: d.angulo,
      raio: d.raio,
      grav: d.gravidade,
      animar: !porCliques,
      andamento: 0,
      vetores: d.mostrarVetores,
      componentes: d.estilo === 'tecnico',
      trajetoria: d.mostrarTrajetoria,
      fantasmas: d.estilo === 'estroboscopico',
      marcas: d.passos,
      grade: d.mostrarGrade,
      rotulos: d.mostrarRotulos,
      corV: d.corVelocidade,
      corA: d.corAceleracao,
    },
  };
  const vista = VISTAS[d.cena];
  const etapas: EtapaMontagem[] = Array.from({ length: porCliques ? d.passos : 1 }, (_, i) => ({
    nome: d.titulo.trim() || NOMES[d.cena],
    vista,
    nota: d.mostrarRotulos ? notaDaCena(d) : '',
    foco: ['corpo'],
    ...(porCliques ? { params: { corpo: { andamento: Math.round((200 * i) / (d.passos - 1)) / 2 } } } : {}),
  }));
  return {
    cena: '',
    montagem: { pecas: [corpo], marcas: [], etapas },
    titulo: d.titulo,
    etapa: 0,
    porEtapas: porCliques,
    notas: d.mostrarRotulos,
    girar: d.girarCamera,
    transicao: d.duracao,
  };
}
