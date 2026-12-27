import { arquivoValido, nomeValido } from '../../deck/projetos.ts';

/** Contrato persistente do bloco Texto vazado. Puro: sem DOM, Svelte ou estado de renderização. */

export type TipoFundoVazado = 'imagem' | 'cor' | 'gradiente';
export type FamiliaVazado =
  | 'titulo'
  | 'corpo'
  | 'mono'
  | 'geometrica'
  | 'elegante'
  | 'condensada'
  | 'cartaz'
  | 'manuscrita';
export type AlinhamentoVazado = 'esquerda' | 'centro' | 'direita';
export type ModoTelaVazado = 'automatica' | 'grade';
export type IdiomaVazado = 'pt-BR' | 'en-US';

export interface DadosVazado {
  /** Até 3 linhas de até 80 caracteres Unicode; linha inteira `$...$` (fórmula) aceita até 2000. */
  texto: string;
  fundo: {
    tipo: TipoFundoVazado;
    /** `imagens/arquivo` ou `/api/projetos/NOME/imagens/arquivo`; vazio enquanto não escolhida. */
    imagem: string;
    alt: string;
    credito: string;
    /** Ponto focal da imagem, frações de 0 a 1. */
    foco: { x: number; y: number };
    /** Hex de 6 dígitos. */
    cor: string;
    gradiente: { inicio: string; fim: string; angulo: number };
  };
  visual: {
    familia: FamiliaVazado;
    /** Inteiro de 100 a 900. */
    peso: number;
    italico: boolean;
    maiusculas: boolean;
    /** Espaçamento entre letras em cqw: -0,2 a 1. */
    espacamento: number;
    alinhamento: AlinhamentoVazado;
    /** Tamanho da fonte em cqw: 1 a 40. */
    tamanho: number;
    /** Posição vertical, fração de 0 a 1. */
    posicaoVertical: number;
    /** Largura do texto, fração de 0,1 a 1. */
    largura: number;
  };
  veu: { cor: string; opacidade: number };
  /** Desfoque em cqw (0 a 4); saturação 0 a 2; matiz em graus; vinheta 0 a 1. */
  efeitos: { desfoque: number; saturacao: number; matiz: number; vinheta: number };
  movimento: { kenBurns: boolean; parallax: boolean; entrada: boolean };
  tela: { modo: ModoTelaVazado; rotulos: boolean };
}

export const TIPOS_FUNDO_VAZADO: readonly TipoFundoVazado[] = ['imagem', 'cor', 'gradiente'];
export const FAMILIAS_VAZADO: readonly FamiliaVazado[] = [
  'titulo',
  'corpo',
  'mono',
  'geometrica',
  'elegante',
  'condensada',
  'cartaz',
  'manuscrita',
];

/** `font-family` de cada opção. As `Nw …` vêm no projeto (`styles/fonts.css`), iguais em qualquer computador. */
export const CSS_DA_FAMILIA_VAZADO: Record<FamiliaVazado, string> = {
  titulo: 'var(--font-serif, var(--font-ui))',
  corpo: 'var(--font-ui)',
  mono: 'var(--font-mono)',
  geometrica: "'Nw geometrica', var(--font-ui)",
  elegante: "'Nw elegante', var(--font-serif)",
  condensada: "'Nw condensada', var(--font-ui)",
  cartaz: "'Nw cartaz', var(--font-ui)",
  manuscrita: "'Nw manuscrita', cursive",
};

/** Atalhos de tamanho do estúdio, em cqw. */
export const TAMANHOS_VAZADO = [
  ['P', 4],
  ['M', 7],
  ['G', 12],
  ['GG', 20],
  ['XG', 32],
] as const;
export const ALINHAMENTOS_VAZADO: readonly AlinhamentoVazado[] = ['esquerda', 'centro', 'direita'];
export const MODOS_TELA_VAZADO: readonly ModoTelaVazado[] = ['automatica', 'grade'];

export const LIMITES_VAZADO = {
  linhasMax: 3,
  caracteresLinhaMax: 80,
  caracteresFormulaMax: 2000,
  tamanhoMin: 1,
  tamanhoMax: 40,
  espacamentoMin: -0.2,
  espacamentoMax: 1,
  larguraMin: 0.1,
  larguraMax: 1,
  posicaoVerticalMin: 0,
  posicaoVerticalMax: 1,
  pesoMin: 100,
  pesoMax: 900,
  focoMin: 0,
  focoMax: 1,
  desfoqueMin: 0,
  desfoqueMax: 4,
  saturacaoMin: 0,
  saturacaoMax: 2,
  matizMin: -180,
  matizMax: 180,
  vinhetaMin: 0,
  vinhetaMax: 1,
  opacidadeMin: 0,
  opacidadeMax: 1,
  anguloMin: -180,
  anguloMax: 180,
} as const;
const L = LIMITES_VAZADO;

export const PADROES_VAZADO = {
  texto: 'Texto vazado',
  fundo: {
    tipo: 'cor',
    imagem: '',
    alt: '',
    credito: '',
    foco: { x: 0.5, y: 0.5 },
    cor: '#285e71',
    gradiente: { inicio: '#285e71', fim: '#172d46', angulo: 135 },
  },
  visual: {
    familia: 'titulo',
    peso: 800,
    italico: false,
    maiusculas: false,
    espacamento: 0,
    alinhamento: 'centro',
    tamanho: 12,
    posicaoVertical: 0.5,
    largura: 0.9,
  },
  veu: { cor: '#000000', opacidade: 0.7 },
  efeitos: { desfoque: 0, saturacao: 1, matiz: 0, vinheta: 0 },
  movimento: { kenBurns: false, parallax: false, entrada: false },
  tela: { modo: 'automatica', rotulos: false },
} as const;

const TEXTO_EN = 'Cutout text';

/** Objeto novo em cada chamada, inclusive os aninhados. */
export function criarDadosVazado(idioma: IdiomaVazado = 'pt-BR'): DadosVazado {
  const copia = structuredClone(PADROES_VAZADO) as unknown as DadosVazado;
  copia.texto = idioma === 'en-US' ? TEXTO_EN : PADROES_VAZADO.texto;
  return copia;
}

type Obj = Record<string, unknown>;
const objeto = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Leitura: completa só ausências (recursivo), sem mutar nem compartilhar objetos; inválidos permanecem. */
export function completarDadosVazado(dados: Record<string, unknown>): Record<string, unknown> {
  const completar = (atual: Obj, base: Obj): Obj => {
    const saida: Obj = {};
    for (const [k, v] of Object.entries(atual)) saida[k] = structuredCloneSeguro(v);
    for (const [k, padrao] of Object.entries(base)) {
      if (saida[k] === undefined) saida[k] = structuredClone(padrao);
      else if (objeto(padrao) && objeto(saida[k])) saida[k] = completar(saida[k] as Obj, padrao);
    }
    return saida;
  };
  return completar(dados, criarDadosVazado() as unknown as Obj);
}

/** structuredClone falha com valores exóticos; objetos/arrays viram cópias rasas recursivas. */
function structuredCloneSeguro(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(structuredCloneSeguro);
  if (objeto(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, structuredCloneSeguro(x)]));
  return v;
}

/** Escrita: omite defaults recursivamente sem mutar a entrada (texto padrão é o PT; EN explícito fica). */
export function tirarPadroesVazado(dados: Record<string, unknown>): Record<string, unknown> {
  const tirar = (atual: Obj, base: Obj): Obj => {
    const saida: Obj = {};
    for (const [k, v] of Object.entries(atual)) {
      const padrao = base[k];
      if (objeto(v) && objeto(padrao)) {
        const filho = tirar(v, padrao);
        if (Object.keys(filho).length) saida[k] = filho;
      } else if (v !== padrao) saida[k] = structuredCloneSeguro(v);
    }
    return saida;
  };
  return tirar(dados, PADROES_VAZADO as unknown as Obj);
}

const enumValido = <T extends string>(v: unknown, valores: readonly T[]): v is T =>
  typeof v === 'string' && valores.includes(v as T);
const numeroEm = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const corValida = (v: unknown) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);

function campos(valor: Obj, permitidos: readonly string[], caminho: string): string | null {
  const x = Object.keys(valor).find((k) => !permitidos.includes(k));
  return x ? `${caminho}: campo desconhecido "${x}".` : null;
}

function erroReferencia(v: unknown): string | null {
  if (typeof v !== 'string') return 'precisa ser texto.';
  if (v === '') return null;
  if (v.startsWith('imagens/'))
    return arquivoValido(v.slice('imagens/'.length))
      ? null
      : 'referência precisa apontar para um arquivo de imagens do projeto.';
  const rota = /^\/api\/projetos\/([^/]+)\/imagens\/([^/]+)$/.exec(v);
  return rota && nomeValido(rota[1]!) && arquivoValido(rota[2]!)
    ? null
    : 'referência precisa apontar para um arquivo de imagens do projeto.';
}

function erroTexto(v: unknown): string | null {
  if (typeof v !== 'string') return 'vazado.texto precisa ser texto.';
  const linhas = v.split(/\r\n|\r|\n/);
  if (linhas.length > L.linhasMax) return `vazado.texto aceita no máximo ${L.linhasMax} linhas.`;
  for (const linha of linhas) {
    const tamanho = Array.from(linha).length;
    if (/^\$.+\$$/s.test(linha)) {
      if (tamanho > L.caracteresFormulaMax)
        return `vazado.texto: fórmula aceita no máximo ${L.caracteresFormulaMax} caracteres.`;
    } else if (tamanho > L.caracteresLinhaMax)
      return `vazado.texto: cada linha aceita no máximo ${L.caracteresLinhaMax} caracteres.`;
  }
  return null;
}

type Regra =
  | { t: 'num'; min: number; max: number; inteiro?: boolean }
  | { t: 'enum'; v: readonly string[] }
  | { t: 'bool' }
  | { t: 'cor' }
  | { t: 'texto' }
  | { t: 'ref' }
  | { t: 'obj'; c: Record<string, Regra> };

const num = (min: number, max: number, inteiro = false): Regra => ({ t: 'num', min, max, inteiro });
const ESPEC: Record<string, Regra> = {
  fundo: {
    t: 'obj',
    c: {
      tipo: { t: 'enum', v: TIPOS_FUNDO_VAZADO },
      imagem: { t: 'ref' },
      alt: { t: 'texto' },
      credito: { t: 'texto' },
      foco: { t: 'obj', c: { x: num(L.focoMin, L.focoMax), y: num(L.focoMin, L.focoMax) } },
      cor: { t: 'cor' },
      gradiente: { t: 'obj', c: { inicio: { t: 'cor' }, fim: { t: 'cor' }, angulo: num(L.anguloMin, L.anguloMax) } },
    },
  },
  visual: {
    t: 'obj',
    c: {
      familia: { t: 'enum', v: FAMILIAS_VAZADO },
      peso: num(L.pesoMin, L.pesoMax, true),
      italico: { t: 'bool' },
      maiusculas: { t: 'bool' },
      espacamento: num(L.espacamentoMin, L.espacamentoMax),
      alinhamento: { t: 'enum', v: ALINHAMENTOS_VAZADO },
      tamanho: num(L.tamanhoMin, L.tamanhoMax),
      posicaoVertical: num(L.posicaoVerticalMin, L.posicaoVerticalMax),
      largura: num(L.larguraMin, L.larguraMax),
    },
  },
  veu: { t: 'obj', c: { cor: { t: 'cor' }, opacidade: num(L.opacidadeMin, L.opacidadeMax) } },
  efeitos: {
    t: 'obj',
    c: {
      desfoque: num(L.desfoqueMin, L.desfoqueMax),
      saturacao: num(L.saturacaoMin, L.saturacaoMax),
      matiz: num(L.matizMin, L.matizMax),
      vinheta: num(L.vinhetaMin, L.vinhetaMax),
    },
  },
  movimento: { t: 'obj', c: { kenBurns: { t: 'bool' }, parallax: { t: 'bool' }, entrada: { t: 'bool' } } },
  tela: { t: 'obj', c: { modo: { t: 'enum', v: MODOS_TELA_VAZADO }, rotulos: { t: 'bool' } } },
};

function validarRegra(v: unknown, r: Regra, caminho: string): string | null {
  switch (r.t) {
    case 'num':
      return numeroEm(v, r.min, r.max) && (!r.inteiro || Number.isInteger(v))
        ? null
        : `${caminho} precisa ser ${r.inteiro ? 'inteiro' : 'número finito'} de ${r.min} a ${r.max}.`;
    case 'enum':
      return enumValido(v, r.v) ? null : `${caminho} inválido ("${String(v)}").`;
    case 'bool':
      return typeof v === 'boolean' ? null : `${caminho} precisa ser booleano.`;
    case 'cor':
      return corValida(v) ? null : `${caminho} precisa ser cor hex de 6 dígitos (#rrggbb).`;
    case 'texto':
      return typeof v === 'string' ? null : `${caminho} precisa ser texto.`;
    case 'ref': {
      const e = erroReferencia(v);
      return e ? `${caminho} ${e}` : null;
    }
    case 'obj': {
      if (!objeto(v)) return `${caminho} precisa ser objeto.`;
      const extra = campos(v, Object.keys(r.c), caminho);
      if (extra) return extra;
      for (const [k, sub] of Object.entries(r.c)) {
        if (v[k] === undefined) continue;
        const e = validarRegra(v[k], sub, `${caminho}.${k}`);
        if (e) return e;
      }
      return null;
    }
  }
}

/** Valida tanto a forma crua do arquivo quanto a forma completa em memória. */
export function validarDadosVazado(valor: unknown): string | null {
  if (!objeto(valor)) return 'vazado precisa ser objeto.';
  const extra = campos(valor, ['texto', ...Object.keys(ESPEC)], 'vazado');
  if (extra) return extra;
  if (valor.texto !== undefined) {
    const e = erroTexto(valor.texto);
    if (e) return e;
  }
  for (const [k, r] of Object.entries(ESPEC)) {
    if (valor[k] === undefined) continue;
    const e = validarRegra(valor[k], r, `vazado.${k}`);
    if (e) return e;
  }
  return null;
}
