// Contrato de dados puro do bloco `formas`: formas, textos e ligações animados em passos.
// Cada elemento guarda o estado em que nasce (`base`) e só o que muda em cada passo (`mud`).
import { ALCAS, BASES, N, NOMES, reamostrar, tamanhoInicial, type Ponto } from './geometria.ts';

export interface EstadoForma {
  forma: string;
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
  /** Hexadecimal ou `auto` (a cor do texto do tema). */
  cor: string;
  op: number;
  amorfo: number;
  seed: number;
  blur: number;
  rotulo: string;
  lx: number;
  ly: number;
  defs: Ponto[] | null;
  oculto: boolean;
  /** Só em texto solto. */
  tam?: number;
  negrito?: boolean;
  /** Só em desenho à mão (`forma: 'livre'`). */
  desenho?: Ponto[];
}

export interface EstadoLigacao {
  cor: string;
  op: number;
  esp: number;
  ponta: 'fim' | 'dupla' | 'nenhuma';
  tracejado: boolean;
  curva: number;
  rotulo: string;
  oculto: boolean;
}

export interface Forma {
  id: string;
  nasce: number;
  base: EstadoForma;
  mud: Record<string, Partial<EstadoForma>>;
}
export interface Ligacao {
  id: string;
  de: string;
  para: string;
  nasce: number;
  base: EstadoLigacao;
  mud: Record<string, Partial<EstadoLigacao>>;
}
export type Elemento = Forma | Ligacao;
export const ehLigacao = (e: Elemento): e is Ligacao => 'de' in e;

export type FundoFormas = 'transparente' | 'claro' | 'escuro';

export interface DadosFormas {
  passos: number;
  formas: Forma[];
  ligacoes: Ligacao[];
  misturar: boolean;
  fundo: FundoFormas;
  duracao: number;
}

export const LARGURA = 960;
export const ALTURA = 540;
export const CORES = ['#6fa8ff', '#ff8f8f', '#ffd25e', '#7dd6a0', '#b99cff', '#ff9f5a', '#8a8f9c'];
export const LIMITES_FORMAS = { passos: 60, formas: 200, ligacoes: 200, rotulo: 500, duracao: [100, 5000] } as const;
export const PADRAO_ID_FORMA = '^[a-z][a-z0-9-]{0,40}(?![\\s\\S])';
export const PADRAO_COR_FORMA = '^(?:#[0-9a-fA-F]{6}|auto)(?![\\s\\S])';
export const PADROES_FORMAS = { misturar: true, fundo: 'transparente' as FundoFormas, duracao: 900 };

export const PADRAO_FORMA: EstadoForma = {
  forma: 'circulo',
  x: 480,
  y: 270,
  rx: 110,
  ry: 110,
  rot: 0,
  cor: CORES[0]!,
  op: 1,
  amorfo: 0,
  seed: 1,
  blur: 0,
  rotulo: '',
  lx: 0,
  ly: 0,
  defs: null,
  oculto: false,
};
export const PADRAO_TEXTO = { cor: 'auto', tam: 32, negrito: false };
export const PADRAO_LIGACAO: EstadoLigacao = {
  cor: '#7a828e',
  op: 1,
  esp: 4,
  ponta: 'fim',
  tracejado: false,
  curva: 0,
  rotulo: '',
  oculto: false,
};

const clonar = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/* ---------- texto ---------- */
export const fonteDoTexto = (s: EstadoForma) => `${s.negrito ? 700 : 400} ${s.tam}px Heros, Arial, sans-serif`;
let regua: CanvasRenderingContext2D | null | undefined;
function larguraDaLinha(linha: string, s: EstadoForma): number {
  if (regua === undefined)
    regua = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!regua) return linha.length * (s.tam ?? 32) * 0.55;
  regua.font = fonteDoTexto(s);
  return regua.measureText(linha).width;
}
/** A caixa de um texto sai do conteúdo e do tamanho da letra; nunca é gravada. */
function medir(s: EstadoForma) {
  const linhas = (s.rotulo || 'Texto vazio').split('\n');
  s.rx = Math.max(15, Math.max(...linhas.map((l) => larguraDaLinha(l, s))) / 2 + 8);
  s.ry = (linhas.length * (s.tam ?? 32) * 1.25) / 2 + 4;
}

/* ---------- estado por passo ---------- */
export function estado(f: Forma, k: number): EstadoForma;
export function estado(f: Ligacao, k: number): EstadoLigacao;
export function estado(f: Elemento, k: number): EstadoForma | EstadoLigacao;
export function estado(f: Elemento, k: number): EstadoForma | EstadoLigacao {
  const s = { ...f.base } as EstadoForma;
  for (let i = f.nasce + 1; i <= k; i++) Object.assign(s, f.mud[i]);
  if (!ehLigacao(f) && s.forma === 'texto') medir(s);
  return s;
}

export const todos = (d: DadosFormas): Elemento[] => [...d.formas, ...d.ligacoes];
export const achar = (d: DadosFormas, id: string) => todos(d).find((e) => e.id === id);

export function gravar(f: Elemento, passo: number, prop: string, valor: unknown) {
  if (passo <= f.nasce) (f.base as unknown as Record<string, unknown>)[prop] = valor;
  else ((f.mud[passo] ??= {}) as Record<string, unknown>)[prop] = valor;
}
export const mudouNoPasso = (f: Elemento, passo: number) =>
  passo > f.nasce && Object.keys(f.mud[passo] ?? {}).length > 0;

export function nomeDe(d: DadosFormas, f: Elemento, passo: number): string {
  const k = Math.max(passo, f.nasce);
  if (!ehLigacao(f)) {
    const s = estado(f, k);
    return s.rotulo.replace(/\n/g, ' ') || NOMES[s.forma] || s.forma;
  }
  const ponta = (id: string) => {
    const alvo = d.formas.find((x) => x.id === id);
    return alvo ? nomeDe(d, alvo, k) : '?';
  };
  return estado(f, k).rotulo || `${ponta(f.de)} → ${ponta(f.para)}`;
}

/* ---------- criação ---------- */
export function novoId(d: DadosFormas): string {
  const usados = new Set(todos(d).map((e) => e.id));
  let id: string;
  do id = 'f' + Math.random().toString(36).slice(2, 8);
  while (usados.has(id));
  return id;
}

export function novaForma(tipo: string, extra: Partial<EstadoForma> = {}): EstadoForma {
  return {
    ...PADRAO_FORMA,
    ...(tipo === 'texto' ? { ...PADRAO_TEXTO, rotulo: 'Texto' } : tamanhoInicial(tipo)),
    seed: +(Math.random() * 10).toFixed(2),
    ...extra,
    forma: tipo,
  };
}

export function adicionar(d: DadosFormas, passo: number, base: EstadoForma): string {
  const id = novoId(d);
  d.formas.push({ id, nasce: passo, base, mud: {} });
  return id;
}

export function ligar(d: DadosFormas, passo: number, de: string, para: string, extra: Partial<EstadoLigacao> = {}) {
  const id = novoId(d);
  d.ligacoes.push({ id, de, para, nasce: passo, base: { ...PADRAO_LIGACAO, ...extra }, mud: {} });
  return id;
}

/* ---------- comandos ---------- */
export interface Recorte {
  formas: { id: string; s: EstadoForma }[];
  ligacoes: { de: string; para: string; s: EstadoLigacao }[];
}

/** Copia as formas escolhidas e as ligações entre elas, como estão no passo. */
export function copiar(d: DadosFormas, passo: number, ids: ReadonlySet<string>): Recorte {
  const formas = d.formas.filter((f) => ids.has(f.id) && f.nasce <= passo);
  const dentro = new Set(formas.map((f) => f.id));
  return {
    formas: formas.map((f) => ({ id: f.id, s: clonar(estado(f, passo)) })),
    ligacoes: d.ligacoes
      .filter((l) => l.nasce <= passo && dentro.has(l.de) && dentro.has(l.para))
      .map((l) => ({ de: l.de, para: l.para, s: clonar(estado(l, passo)) })),
  };
}

export function colar(d: DadosFormas, passo: number, recorte: Recorte, desvio = 30): string[] {
  const nova = new Map<string, string>();
  for (const { id, s } of recorte.formas)
    nova.set(id, adicionar(d, passo, { ...clonar(s), x: s.x + desvio, y: s.y + desvio }));
  for (const l of recorte.ligacoes) ligar(d, passo, nova.get(l.de)!, nova.get(l.para)!, clonar(l.s));
  return [...nova.values()];
}

/** Ligação sem uma das pontas não existe. */
function limpar(d: DadosFormas) {
  const vivas = new Set(d.formas.map((f) => f.id));
  d.ligacoes = d.ligacoes.filter((l) => vivas.has(l.de) && vivas.has(l.para));
}

/** `deTodos` apaga; senão, o que nasceu antes só é escondido deste passo em diante. */
export function remover(d: DadosFormas, passo: number, ids: ReadonlySet<string>, deTodos: boolean) {
  const some = (e: Elemento) => ids.has(e.id) && (deTodos || e.nasce === passo);
  for (const e of todos(d)) if (ids.has(e.id) && !some(e)) gravar(e, passo, 'oculto', true);
  d.formas = d.formas.filter((e) => !some(e));
  d.ligacoes = d.ligacoes.filter((e) => !some(e));
  limpar(d);
}

export function inserirPasso(d: DadosFormas, depoisDe: number): number {
  if (d.passos >= LIMITES_FORMAS.passos) return depoisDe;
  for (const e of todos(d)) {
    e.mud = Object.fromEntries(Object.entries(e.mud).map(([k, v]) => [+k > depoisDe ? +k + 1 : +k, v]));
    if (e.nasce > depoisDe) e.nasce++;
  }
  d.passos++;
  return depoisDe + 1;
}

export function apagarPasso(d: DadosFormas, k: number): number {
  if (d.passos < 2) return k;
  const fica = (e: Elemento) => !(e.nasce === k && k === d.passos - 1);
  d.formas = d.formas.filter(fica);
  d.ligacoes = d.ligacoes.filter(fica);
  for (const e of todos(d)) {
    const mud = e.mud as Record<string, Record<string, unknown>>;
    // As mudanças do passo apagado passam ao seguinte: o que vem depois não muda.
    const resto = mud[k];
    if (e.nasce === k) {
      Object.assign(e.base, mud[k + 1]);
      delete mud[k + 1];
    } else if (resto && k < d.passos - 1) mud[k + 1] = { ...resto, ...mud[k + 1] };
    delete mud[k];
    e.mud = Object.fromEntries(Object.entries(mud).map(([i, v]) => [+i > k ? +i - 1 : +i, v]));
    if (e.nasce > k) e.nasce--;
  }
  d.passos--;
  limpar(d);
  return Math.min(k, d.passos - 1);
}

export function alinhar(d: DadosFormas, passo: number, ids: ReadonlySet<string>, modo: string) {
  const itens = d.formas.filter((f) => ids.has(f.id) && f.nasce <= passo).map((f) => ({ f, s: estado(f, passo) }));
  if (itens.length < 2) return;
  const [eixo, como] = modo.split('-') as ['x' | 'y', 'min' | 'meio' | 'max' | 'dist'];
  const raio = eixo === 'x' ? 'rx' : 'ry';
  if (como === 'dist') {
    itens.sort((a, b) => a.s[eixo] - b.s[eixo]);
    const a = itens[0]!.s[eixo];
    const b = itens.at(-1)!.s[eixo];
    itens.forEach(({ f }, i) => gravar(f, passo, eixo, a + ((b - a) * i) / (itens.length - 1)));
    return;
  }
  const a = Math.min(...itens.map(({ s }) => s[eixo] - s[raio]));
  const b = Math.max(...itens.map(({ s }) => s[eixo] + s[raio]));
  for (const { f, s } of itens)
    gravar(f, passo, eixo, como === 'min' ? a + s[raio] : como === 'max' ? b - s[raio] : (a + b) / 2);
}

/** Um traço à mão vira um desenho fechado de N pontos; `null` se for curto demais. */
export function formaDoTraco(v: Ponto[], cor: string): EstadoForma | null {
  const xs = v.map((p) => p[0]);
  const ys = v.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (v.length < 8 || x1 - x0 < 20 || y1 - y0 < 20) return null;
  const [cx, cy, rx, ry] = [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2];
  let p = reamostrar(v.map(([x, y]) => [(x - cx) / rx, (y - cy) / ry]));
  const area = p.reduce((s, a, i) => {
    const b = p[(i + 1) % N]!;
    return s + a[0] * b[1] - b[0] * a[1];
  }, 0);
  if (area < 0) p.reverse();
  for (let n = 0; n < 4; n++)
    p = p.map((a, i): Ponto => {
      const b = p[(i + N - 1) % N]!;
      const c = p[(i + 1) % N]!;
      return [(b[0] + 2 * a[0] + c[0]) / 4, (b[1] + 2 * a[1] + c[1]) / 4];
    });
  const dist = (a: Ponto) => Math.abs(Math.atan2(a[0], -a[1]));
  const topo = p.reduce((m, a, i) => (dist(a) < dist(p[m]!) ? i : m), 0);
  p = [...p.slice(topo), ...p.slice(0, topo)];
  const curto = (q: Ponto): Ponto => [+q[0].toFixed(4), +q[1].toFixed(4)];
  return { ...novaForma('circulo', { x: cx, y: cy, rx, ry, cor }), forma: 'livre', desenho: p.map(curto) };
}

/* ---------- modelos ---------- */
export type ModeloFormas = 'vazio' | 'venn' | 'fluxo' | 'decisao' | 'metamorfose';

export const vazio = (): DadosFormas => ({ ...PADROES_FORMAS, passos: 1, formas: [], ligacoes: [] });

export function criarModelo(modelo: ModeloFormas, idioma: 'pt-BR' | 'en-US' = 'pt-BR'): DadosFormas {
  const en = idioma === 'en-US';
  const d = vazio();
  const por = (nasce: number, tipo: string, extra: Partial<EstadoForma>, mud: Forma['mud'] = {}) => {
    const id = `f${d.formas.length + 1}`;
    d.formas.push({ id, nasce, base: novaForma(tipo, { seed: 1, ...extra }), mud });
    return id;
  };
  const seta = (nasce: number, de: string, para: string, rotulo = '') =>
    d.ligacoes.push({
      id: `l${d.ligacoes.length + 1}`,
      de,
      para,
      nasce,
      base: { ...PADRAO_LIGACAO, rotulo },
      mud: {},
    });
  if (modelo === 'venn') {
    d.passos = 3;
    (
      [
        [480, 205, 0, en ? 'Physics' : 'Física', 0, -50, 1],
        [395, 335, 1, en ? 'Maths' : 'Matemática', -45, 35, 5],
        [565, 335, 2, en ? 'Computing' : 'Computação', 45, 35, 9],
      ] as const
    ).forEach(([x, y, c, rotulo, lx, ly, seed]) =>
      por(
        0,
        'circulo',
        { x, y, rx: 145, ry: 145, cor: CORES[c], rotulo, lx, ly, seed },
        {
          1: { amorfo: 0.7 },
          2: { blur: 28 },
        },
      ),
    );
  } else if (modelo === 'fluxo') {
    d.passos = 3;
    const nomes = en ? ['Collect', 'Analyse', 'Result'] : ['Coleta', 'Análise', 'Resultado'];
    const ids = nomes.map((rotulo, i) =>
      por(i, 'quadrado', { x: 190 + i * 290, rx: 100, ry: 60, cor: CORES[[0, 4, 3][i]!], rotulo }),
    );
    seta(1, ids[0]!, ids[1]!);
    seta(2, ids[1]!, ids[2]!);
  } else if (modelo === 'decisao') {
    d.passos = 5;
    const ids = (
      [
        ['terminal', 480, 60, 95, 38, 3, en ? 'Start' : 'Início'],
        ['paralelogramo', 480, 175, 115, 42, 0, en ? 'Read x' : 'Ler x'],
        ['losango', 480, 330, 105, 75, 2, 'x > 0 ?'],
        ['quadrado', 760, 330, 100, 45, 3, en ? 'Positive' : 'Positivo'],
        ['quadrado', 480, 480, 120, 42, 1, en ? 'Not positive' : 'Não positivo'],
      ] as const
    ).map(([tipo, x, y, rx, ry, c, rotulo], i) => por(i, tipo, { x, y, rx, ry, cor: CORES[c], rotulo }));
    seta(1, ids[0]!, ids[1]!);
    seta(2, ids[1]!, ids[2]!);
    seta(3, ids[2]!, ids[3]!, en ? 'yes' : 'sim');
    seta(4, ids[2]!, ids[4]!, en ? 'no' : 'não');
  } else if (modelo === 'metamorfose') {
    d.passos = 4;
    por(
      0,
      'circulo',
      { rx: 160, ry: 160, cor: CORES[0], rotulo: en ? 'Idea' : 'Ideia' },
      {
        1: { forma: 'quadrado', cor: CORES[3], rotulo: en ? 'Model' : 'Modelo' },
        2: { forma: 'estrela', cor: CORES[2], rot: 72, rotulo: en ? 'Test' : 'Teste' },
        3: { forma: 'mancha', cor: CORES[4], blur: 20, amorfo: 0.5, rotulo: '?' },
      },
    );
  }
  return d;
}

export const criarDadosFormas = (idioma: 'pt-BR' | 'en-US' = 'pt-BR') => criarModelo('venn', idioma);

/* ---------- codec ---------- */
type Objeto = Record<string, unknown>;
const ehObjeto = (v: unknown): v is Objeto => typeof v === 'object' && v !== null && !Array.isArray(v);
const lista = (v: unknown): Objeto[] => (Array.isArray(v) ? v.filter(ehObjeto) : []);

function completarElemento(bruto: Objeto, padrao: object): Objeto {
  const base = ehObjeto(bruto.base) ? bruto.base : {};
  const texto = base.forma === 'texto' ? PADRAO_TEXTO : {};
  // Ordem fixa das chaves: o editor compara dados pelo JSON.
  return {
    id: bruto.id,
    ...(bruto.de === undefined ? {} : { de: bruto.de, para: bruto.para }),
    nasce: bruto.nasce ?? 0,
    base: { ...clonar(padrao), ...texto, ...clonar(base) },
    mud: ehObjeto(bruto.mud) ? clonar(bruto.mud) : {},
  };
}

export function completarDadosFormas(bruto: Objeto): DadosFormas {
  return {
    ...PADROES_FORMAS,
    ...bruto,
    passos: typeof bruto.passos === 'number' ? bruto.passos : 1,
    formas: lista(bruto.formas).map((f) => completarElemento(f, PADRAO_FORMA) as unknown as Forma),
    ligacoes: lista(bruto.ligacoes).map((l) => completarElemento(l, PADRAO_LIGACAO) as unknown as Ligacao),
  } as DadosFormas;
}

const iguais = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function tirarDoElemento(e: Elemento, padrao: object): Objeto {
  const texto = !ehLigacao(e) && e.base.forma === 'texto';
  const referencia = { ...padrao, ...(texto ? PADRAO_TEXTO : {}) } as Objeto;
  const base = Object.fromEntries(
    Object.entries(e.base).filter(([k, v]) => !(texto && (k === 'rx' || k === 'ry')) && !iguais(v, referencia[k])),
  );
  const mud = Object.fromEntries(Object.entries(e.mud).filter(([, v]) => Object.keys(v).length));
  return {
    id: e.id,
    ...(ehLigacao(e) ? { de: e.de, para: e.para } : {}),
    ...(e.nasce ? { nasce: e.nasce } : {}),
    base,
    ...(Object.keys(mud).length ? { mud } : {}),
  };
}

export function tirarPadroesFormas(dados: Objeto): Objeto {
  const d = completarDadosFormas(dados);
  return {
    passos: d.passos,
    formas: d.formas.map((f) => tirarDoElemento(f, PADRAO_FORMA)),
    ...(d.ligacoes.length ? { ligacoes: d.ligacoes.map((l) => tirarDoElemento(l, PADRAO_LIGACAO)) } : {}),
    ...(d.misturar === PADROES_FORMAS.misturar ? {} : { misturar: d.misturar }),
    ...(d.fundo === PADROES_FORMAS.fundo ? {} : { fundo: d.fundo }),
    ...(d.duracao === PADROES_FORMAS.duracao ? {} : { duracao: d.duracao }),
  };
}

const NUMEROS_FORMA = ['x', 'y', 'rx', 'ry', 'rot', 'op', 'amorfo', 'seed', 'blur', 'lx', 'ly', 'tam'];
const NUMEROS_LIGACAO = ['op', 'esp', 'curva'];
const cor = new RegExp(PADRAO_COR_FORMA);
const pares = (v: unknown, n: number) =>
  Array.isArray(v) && v.length === n && v.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));

/** Estes valores vão para dentro do SVG: só passa o que tem exatamente o tipo esperado. */
function erroDoEstado(s: unknown, ligacao: boolean, onde: string): string | null {
  if (!ehObjeto(s)) return `${onde} precisa ser um objeto.`;
  for (const [k, v] of Object.entries(s)) {
    const ok = (ligacao ? NUMEROS_LIGACAO : NUMEROS_FORMA).includes(k)
      ? typeof v === 'number' && Number.isFinite(v)
      : k === 'cor'
        ? typeof v === 'string' && cor.test(v)
        : k === 'rotulo'
          ? typeof v === 'string' && v.length <= LIMITES_FORMAS.rotulo
          : k === 'oculto' || (k === 'tracejado' && ligacao) || (k === 'negrito' && !ligacao)
            ? typeof v === 'boolean'
            : ligacao
              ? k === 'ponta' && ['fim', 'dupla', 'nenhuma'].includes(v as string)
              : k === 'forma'
                ? v === 'livre' || (typeof v === 'string' && Object.hasOwn(BASES, v))
                : k === 'defs'
                  ? v === null || pares(v, ALCAS)
                  : k === 'desenho' && pares(v, N);
    if (!ok) return `${onde}.${k} inválido.`;
  }
  return null;
}

export function validarDadosFormas(dados: unknown): string | null {
  if (!ehObjeto(dados)) return 'bloco formas precisa de um objeto de dados.';
  const conhecidos = ['passos', 'formas', 'ligacoes', 'misturar', 'fundo', 'duracao'];
  const estranho = Object.keys(dados).find((k) => !conhecidos.includes(k));
  if (estranho) return `formas: campo desconhecido "${estranho}".`;
  const passos = dados.passos ?? 1;
  if (!Number.isInteger(passos) || (passos as number) < 1 || (passos as number) > LIMITES_FORMAS.passos)
    return `formas.passos precisa ser inteiro entre 1 e ${LIMITES_FORMAS.passos}.`;
  if (dados.misturar !== undefined && typeof dados.misturar !== 'boolean')
    return 'formas.misturar precisa ser booleano.';
  if (dados.fundo !== undefined && !['transparente', 'claro', 'escuro'].includes(dados.fundo as string))
    return 'formas.fundo inválido.';
  const [min, max] = LIMITES_FORMAS.duracao;
  if (
    dados.duracao !== undefined &&
    !(typeof dados.duracao === 'number' && dados.duracao >= min && dados.duracao <= max)
  )
    return `formas.duracao precisa estar entre ${min} e ${max}.`;
  const ids = new Set<string>();
  const formas = new Set<string>();
  for (const campo of ['formas', 'ligacoes'] as const) {
    const itens = dados[campo] ?? [];
    if (!Array.isArray(itens) || itens.length > LIMITES_FORMAS[campo]) return `formas.${campo} precisa ser uma lista.`;
    for (const [i, e] of itens.entries()) {
      const onde = `formas.${campo}[${i}]`;
      if (!ehObjeto(e)) return `${onde} precisa ser um objeto.`;
      const ligacao = campo === 'ligacoes';
      const chaves = ['id', 'nasce', 'base', 'mud', ...(ligacao ? ['de', 'para'] : [])];
      if (Object.keys(e).some((k) => !chaves.includes(k))) return `${onde} tem campo desconhecido.`;
      if (typeof e.id !== 'string' || !new RegExp(PADRAO_ID_FORMA).test(e.id) || ids.has(e.id))
        return `${onde}.id inválido ou repetido.`;
      ids.add(e.id);
      if (!ligacao) formas.add(e.id);
      else if (![e.de, e.para].every((v) => typeof v === 'string' && formas.has(v)))
        return `${onde}: "de" e "para" precisam apontar para formas existentes.`;
      const nasce = e.nasce ?? 0;
      if (!Number.isInteger(nasce) || (nasce as number) < 0 || (nasce as number) >= (passos as number))
        return `${onde}.nasce fora dos passos.`;
      const erro = erroDoEstado(e.base ?? {}, ligacao, `${onde}.base`);
      if (erro) return erro;
      const base = (e.base ?? {}) as Objeto;
      if (base.forma === 'livre' && !base.desenho) return `${onde}: desenho livre precisa de "desenho".`;
      if (e.mud !== undefined && !ehObjeto(e.mud)) return `${onde}.mud precisa ser um objeto.`;
      for (const [k, v] of Object.entries((e.mud ?? {}) as Objeto)) {
        if (!/^[1-9][0-9]?$/.test(k) || +k >= (passos as number)) return `${onde}.mud: passo "${k}" inválido.`;
        const erroPasso = erroDoEstado(v, ligacao, `${onde}.mud.${k}`);
        if (erroPasso) return erroPasso;
      }
    }
  }
  return null;
}
