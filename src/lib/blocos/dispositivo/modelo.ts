import { arquivoValido, nomeValido } from '../../deck/projetos.ts';

/** Contrato persistente do bloco Dispositivo. Puro: sem DOM, Svelte ou estado de renderização. */

export type AparelhoDispositivo = 'celular' | 'tablet' | 'notebook' | 'conjunto';
export type OrientacaoDispositivo = 'retrato' | 'paisagem';
export type CorDispositivo = 'titanio' | 'preto' | 'branco' | 'azul' | 'dourado';
export type AjusteTelaDispositivo = 'preencher' | 'inteira';
export type FundoDispositivo = 'claro' | 'escuro' | 'degrade' | 'transparente';

export interface TelaDispositivo {
  /** Referência relativa do projeto ou URL de asset do projeto; vazio enquanto não escolhida. */
  imagem: string;
  alt: string;
  ajuste: AjusteTelaDispositivo;
}
export interface PoseDispositivo {
  /** Rotação em graus: -180 a 180. */
  rotacao: number;
  /** Inclinação em graus: -90 a 90. */
  inclinacao: number;
  /** Abertura da tampa do notebook em graus: 0 a 180. */
  abertura: number;
}
export interface DeslocamentoDispositivo {
  /** Fração da largura do bloco, entre -1 e 1. */
  x: number;
  /** Fração da altura do bloco, entre -1 e 1. */
  y: number;
}
export interface PosterDispositivo {
  imagem: string;
  /** Largura / altura da composição usada para gerar o poster. */
  proporcao: number;
}
export interface ComportamentoDispositivo {
  travar: boolean;
  inclinarComMouse: boolean;
  flutuar: boolean;
}
export interface DadosDispositivo {
  aparelho: AparelhoDispositivo;
  orientacao: OrientacaoDispositivo;
  cor: CorDispositivo;
  telas: { principal: TelaDispositivo; secundaria?: TelaDispositivo };
  pose: PoseDispositivo;
  /** Porcentagem de 30 a 400; 100 = aparelho inteiro enquadrado com margem. */
  tamanho: number;
  deslocamento: DeslocamentoDispositivo;
  /** Opacidade do reflexo, de 0 a 0,2 (0,05 é o valor visual de referência). */
  reflexo: number;
  sombra: boolean;
  fundo: FundoDispositivo;
  poster?: PosterDispositivo;
  comportamento: ComportamentoDispositivo;
  sangria?: boolean;
  rotulosSangria?: boolean;
}

export const APARELHOS_DISPOSITIVO: readonly AparelhoDispositivo[] = ['celular', 'tablet', 'notebook', 'conjunto'];
export const ORIENTACOES_DISPOSITIVO: readonly OrientacaoDispositivo[] = ['retrato', 'paisagem'];
export const CORES_DISPOSITIVO: readonly CorDispositivo[] = ['titanio', 'preto', 'branco', 'azul', 'dourado'];
export const AJUSTES_TELA_DISPOSITIVO: readonly AjusteTelaDispositivo[] = ['preencher', 'inteira'];
export const FUNDOS_DISPOSITIVO: readonly FundoDispositivo[] = ['claro', 'escuro', 'degrade', 'transparente'];

export const LIMITES_DISPOSITIVO = {
  rotacaoMin: -180,
  rotacaoMax: 180,
  inclinacaoMin: -90,
  inclinacaoMax: 90,
  aberturaMin: 0,
  aberturaMax: 180,
  tamanhoMin: 30,
  tamanhoMax: 400,
  deslocamentoMin: -1,
  deslocamentoMax: 1,
  reflexoMin: 0,
  reflexoMax: 0.2,
} as const;

/** Defaults de conteúdo enquadrado; telas e poster começam sem asset. */
export const PADROES_DISPOSITIVO = {
  aparelho: 'celular',
  orientacao: 'retrato',
  cor: 'titanio',
  ajuste: 'preencher',
  rotacao: 25,
  inclinacao: 0,
  abertura: 115,
  tamanho: 100,
  deslocamento: { x: 0, y: 0 },
  reflexo: 0.05,
  sombra: true,
  fundo: 'transparente',
  comportamento: { travar: false, inclinarComMouse: false, flutuar: false },
  sangria: false,
  rotulosSangria: false,
} as const;

const objeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const enumValido = <T extends string>(v: unknown, valores: readonly T[]): v is T =>
  typeof v === 'string' && valores.includes(v as T);
const numeroEm = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const CAMPOS = [
  'aparelho',
  'orientacao',
  'cor',
  'telas',
  'pose',
  'tamanho',
  'deslocamento',
  'reflexo',
  'sombra',
  'fundo',
  'poster',
  'comportamento',
  'sangria',
  'rotulosSangria',
];

function validarCampos(valor: Record<string, unknown>, permitidos: readonly string[], caminho: string): string | null {
  const desconhecido = Object.keys(valor).find((chave) => !permitidos.includes(chave));
  return desconhecido ? `${caminho}: campo desconhecido "${desconhecido}".` : null;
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

const criarTela = (): TelaDispositivo => ({ imagem: '', alt: '', ajuste: PADROES_DISPOSITIVO.ajuste });

/** Objeto novo em cada chamada, inclusive os objetos aninhados. */
export function criarDadosDispositivo(): DadosDispositivo {
  return {
    aparelho: PADROES_DISPOSITIVO.aparelho,
    orientacao: PADROES_DISPOSITIVO.orientacao,
    cor: PADROES_DISPOSITIVO.cor,
    telas: { principal: criarTela() },
    pose: {
      rotacao: PADROES_DISPOSITIVO.rotacao,
      inclinacao: PADROES_DISPOSITIVO.inclinacao,
      abertura: PADROES_DISPOSITIVO.abertura,
    },
    tamanho: PADROES_DISPOSITIVO.tamanho,
    deslocamento: { ...PADROES_DISPOSITIVO.deslocamento },
    reflexo: PADROES_DISPOSITIVO.reflexo,
    sombra: PADROES_DISPOSITIVO.sombra,
    fundo: PADROES_DISPOSITIVO.fundo,
    comportamento: { ...PADROES_DISPOSITIVO.comportamento },
    sangria: PADROES_DISPOSITIVO.sangria,
    rotulosSangria: PADROES_DISPOSITIVO.rotulosSangria,
  };
}

/** Leitura: completa apenas propriedades ausentes; valores inválidos permanecem para validação. */
export function completarDadosDispositivo(dados: Record<string, unknown>): Record<string, unknown> {
  const d = { ...dados };
  const defaults = criarDadosDispositivo() as unknown as Record<string, unknown>;
  for (const campo of CAMPOS) if (d[campo] === undefined && defaults[campo] !== undefined) d[campo] = defaults[campo];
  if (objeto(d.telas)) {
    const telas = { ...d.telas };
    if (telas.principal === undefined) telas.principal = criarTela();
    const aparelhoEfetivo = d.aparelho ?? PADROES_DISPOSITIVO.aparelho;
    if (aparelhoEfetivo === 'conjunto' && telas.secundaria === undefined) telas.secundaria = criarTela();
    for (const chave of ['principal', 'secundaria'] as const) {
      if (!objeto(telas[chave])) continue;
      const tela = { ...telas[chave] };
      const base = criarTela();
      for (const campo of ['imagem', 'alt', 'ajuste'] as const)
        if (tela[campo] === undefined) tela[campo] = base[campo];
      telas[chave] = tela;
    }
    d.telas = telas;
  }
  const bases = {
    pose: {
      rotacao: PADROES_DISPOSITIVO.rotacao,
      inclinacao: PADROES_DISPOSITIVO.inclinacao,
      abertura: PADROES_DISPOSITIVO.abertura,
    },
    deslocamento: PADROES_DISPOSITIVO.deslocamento,
    comportamento: PADROES_DISPOSITIVO.comportamento,
  } as const;
  for (const [campo, base] of Object.entries(bases)) {
    if (!objeto(d[campo])) continue;
    const aninhado = { ...d[campo] };
    for (const [chave, valor] of Object.entries(base)) if (aninhado[chave] === undefined) aninhado[chave] = valor;
    d[campo] = aninhado;
  }
  return d;
}

/** Valida tanto a forma crua do arquivo quanto a forma completa em memória. */
export function validarDadosDispositivo(valor: unknown): string | null {
  if (!objeto(valor)) return 'dispositivo precisa ser objeto.';
  const d = valor;
  const extra = validarCampos(d, CAMPOS, 'dispositivo');
  if (extra) return extra;
  if (d.aparelho !== undefined && !enumValido(d.aparelho, APARELHOS_DISPOSITIVO))
    return `dispositivo: aparelho inválido ("${String(d.aparelho)}").`;
  if (d.orientacao !== undefined && !enumValido(d.orientacao, ORIENTACOES_DISPOSITIVO))
    return `dispositivo: orientacao inválida ("${String(d.orientacao)}").`;
  if (d.cor !== undefined && !enumValido(d.cor, CORES_DISPOSITIVO))
    return `dispositivo: cor inválida ("${String(d.cor)}").`;
  if (d.fundo !== undefined && !enumValido(d.fundo, FUNDOS_DISPOSITIVO))
    return `dispositivo: fundo inválido ("${String(d.fundo)}").`;
  if (d.tamanho !== undefined && !numeroEm(d.tamanho, LIMITES_DISPOSITIVO.tamanhoMin, LIMITES_DISPOSITIVO.tamanhoMax))
    return `dispositivo: tamanho precisa ser número finito de ${LIMITES_DISPOSITIVO.tamanhoMin} a ${LIMITES_DISPOSITIVO.tamanhoMax}%.`;
  if (d.reflexo !== undefined && !numeroEm(d.reflexo, LIMITES_DISPOSITIVO.reflexoMin, LIMITES_DISPOSITIVO.reflexoMax))
    return 'dispositivo: reflexo precisa ser número finito de 0 a 0,2.';
  for (const c of ['sombra', 'sangria', 'rotulosSangria'] as const)
    if (d[c] !== undefined && typeof d[c] !== 'boolean') return `dispositivo: ${c} precisa ser booleano.`;
  if (d.deslocamento !== undefined) {
    if (!objeto(d.deslocamento)) return 'dispositivo.deslocamento precisa ser objeto.';
    const err = validarCampos(d.deslocamento, ['x', 'y'], 'dispositivo.deslocamento');
    if (err) return err;
    for (const eixo of ['x', 'y'] as const)
      if (d.deslocamento[eixo] !== undefined && !numeroEm(d.deslocamento[eixo], -1, 1))
        return `dispositivo.deslocamento.${eixo} precisa ser número finito de -1 a 1.`;
  }
  if (d.pose !== undefined) {
    if (!objeto(d.pose)) return 'dispositivo.pose precisa ser objeto.';
    const err = validarCampos(d.pose, ['rotacao', 'inclinacao', 'abertura'], 'dispositivo.pose');
    if (err) return err;
    for (const [campo, min, max] of [
      ['rotacao', -180, 180],
      ['inclinacao', -90, 90],
      ['abertura', 0, 180],
    ] as const)
      if (d.pose[campo] !== undefined && !numeroEm(d.pose[campo], min, max))
        return `dispositivo.pose.${campo} precisa ser número finito de ${min} a ${max} graus.`;
  }
  if (d.comportamento !== undefined) {
    if (!objeto(d.comportamento)) return 'dispositivo.comportamento precisa ser objeto.';
    const err = validarCampos(d.comportamento, ['travar', 'inclinarComMouse', 'flutuar'], 'dispositivo.comportamento');
    if (err) return err;
    for (const campo of ['travar', 'inclinarComMouse', 'flutuar'] as const)
      if (d.comportamento[campo] !== undefined && typeof d.comportamento[campo] !== 'boolean')
        return `dispositivo.comportamento.${campo} precisa ser booleano.`;
  }
  if (d.telas !== undefined) {
    if (!objeto(d.telas)) return 'dispositivo.telas precisa ser objeto.';
    const err = validarCampos(d.telas, ['principal', 'secundaria'], 'dispositivo.telas');
    if (err) return err;
    for (const lado of ['principal', 'secundaria'] as const) {
      const tela = d.telas[lado];
      if (tela === undefined) continue;
      if (!objeto(tela)) return `dispositivo.telas.${lado} precisa ser objeto.`;
      const extraTela = validarCampos(tela, ['imagem', 'alt', 'ajuste'], `dispositivo.telas.${lado}`);
      if (extraTela) return extraTela;
      const refErr = tela.imagem === undefined ? null : erroReferencia(tela.imagem);
      if (refErr) return `dispositivo.telas.${lado}.imagem ${refErr}`;
      if (tela.alt !== undefined && typeof tela.alt !== 'string')
        return `dispositivo.telas.${lado}.alt precisa ser texto.`;
      if (tela.ajuste !== undefined && !enumValido(tela.ajuste, AJUSTES_TELA_DISPOSITIVO))
        return `dispositivo.telas.${lado}.ajuste inválido.`;
    }
    if (d.telas.secundaria !== undefined && (d.aparelho ?? PADROES_DISPOSITIVO.aparelho) !== 'conjunto')
      return 'dispositivo.telas.secundaria só é aceita no aparelho conjunto.';
  }
  if (d.poster !== undefined) {
    if (!objeto(d.poster)) return 'dispositivo.poster precisa ser objeto.';
    const err = validarCampos(d.poster, ['imagem', 'proporcao'], 'dispositivo.poster');
    if (err) return err;
    if (d.poster.imagem === undefined) return 'dispositivo.poster.imagem é obrigatória.';
    const refErr = erroReferencia(d.poster.imagem);
    if (refErr || d.poster.imagem === '') return `dispositivo.poster.imagem ${refErr ?? 'não pode ficar vazia.'}`;
    if (typeof d.poster.proporcao !== 'number' || !Number.isFinite(d.poster.proporcao) || d.poster.proporcao <= 0)
      return 'dispositivo.poster.proporcao precisa ser número finito maior que zero.';
  }
  return null;
}

/** Escrita: omite defaults sem mutar a entrada; poster e escolhas explícitas permanecem. */
export function tirarPadroesDispositivo(dados: Record<string, unknown>): Record<string, unknown> {
  const d = { ...dados };
  const def = criarDadosDispositivo() as unknown as Record<string, unknown>;
  for (const campo of [
    'aparelho',
    'orientacao',
    'cor',
    'tamanho',
    'reflexo',
    'sombra',
    'fundo',
    'sangria',
    'rotulosSangria',
  ] as const) {
    if (d[campo] === def[campo] || ((campo === 'sangria' || campo === 'rotulosSangria') && d[campo] === false))
      delete d[campo];
  }
  for (const campo of ['pose', 'deslocamento', 'comportamento'] as const) {
    if (!objeto(d[campo])) continue;
    const base = def[campo] as Record<string, unknown>;
    const aninhado = { ...d[campo] };
    for (const [chave, valor] of Object.entries(base)) if (aninhado[chave] === valor) delete aninhado[chave];
    if (Object.keys(aninhado).length) d[campo] = aninhado;
    else delete d[campo];
  }
  if (objeto(d.telas)) {
    const telas = { ...d.telas };
    for (const lado of ['principal', 'secundaria'] as const) {
      if (!objeto(telas[lado])) continue;
      const tela = { ...telas[lado] };
      if (tela.imagem === '') delete tela.imagem;
      if (tela.alt === '') delete tela.alt;
      if (tela.ajuste === PADROES_DISPOSITIVO.ajuste) delete tela.ajuste;
      if (Object.keys(tela).length) telas[lado] = tela;
      else delete telas[lado];
    }
    if (Object.keys(telas).length) d.telas = telas;
    else delete d.telas;
  }
  return d;
}
