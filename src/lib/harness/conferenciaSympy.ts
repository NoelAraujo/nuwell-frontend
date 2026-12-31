/**
 * Conferência algébrica conservadora das igualdades dos blocos de equação.
 *
 * O LaTeX é lido por uma gramática própria e limitada. O resultado só é
 * "equivalente" ou "inconsistente" quando a diferença simbólica é exatamente
 * decidível; tudo o que fica fora do formato suportado vira "não verificado".
 * A verificação não afirma nada sobre unidades, hipóteses ou explicações.
 */
import { equationLatex } from '../math/equationLatex.ts';

export type EstadoConta = 'equivalente' | 'inconsistente' | 'não verificado';
export type MotivoConta =
  | 'fora-da-gramatica'
  | 'inconclusivo'
  | 'limite'
  | 'tempo'
  | 'motor'
  | 'cancelada'
  | 'desconhecido';
export type ProblemaConferencia =
  | 'tempo'
  | 'motor'
  | 'limite'
  | 'cancelada'
  | 'outra-execucao'
  | 'desconhecido';
export type FaseConferencia = 'conferindo' | 'concluida' | 'sem-itens' | 'falhou' | 'indisponivel';

export interface ItemConferencia {
  slide: number;
  slideId: string;
  bloco: string;
  original: string;
  lados: [string, string];
  estado: EstadoConta;
  motivo?: MotivoConta;
  impressao: string;
}

export interface Conferencia {
  fase: FaseConferencia;
  itens: ItemConferencia[];
  problema?: ProblemaConferencia;
  truncada?: boolean;
}

export interface Extracao {
  itens: ItemConferencia[];
  truncada: boolean;
}

export interface ResultadoConferencia {
  itens: ItemConferencia[];
  problema?: ProblemaConferencia;
}

export interface OpcoesConferencia {
  timeoutMs?: number;
  sinal?: AbortSignal;
}

/** Quantidade máxima de igualdades apresentadas por execução. */
export const LIMITE_ITENS = 100;
/** Limite da lista guardada na conversa. */
const LIMITE_ITENS_GUARDADOS = 40;
const LIMITE_ORIGINAL = 400;
const LIMITE_ORIGINAL_GUARDADO = 220;
const LIMITE_FONTE = 600;
const LIMITE_EXPRESSAO = 320;
const LIMITE_INTEIRO = 10n ** 12n;
const LIMITE_TEMPO_PADRAO = 60000;

const SEPARADORES = new Set([
  'quad',
  'qquad',
  'Rightarrow',
  'Longrightarrow',
  'rightarrow',
  'to',
  'leftrightarrow',
  'Leftrightarrow',
  'iff',
  'implies',
  'impliedby',
  'therefore',
  'because',
]);

const GREGOS: Readonly<Record<string, string>> = {
  alpha: 'gr_alpha',
  beta: 'gr_beta',
  gamma: 'gr_gamma',
  delta: 'gr_delta',
  epsilon: 'gr_epsilon',
  varepsilon: 'gr_varepsilon',
  zeta: 'gr_zeta',
  eta: 'gr_eta',
  theta: 'gr_theta',
  vartheta: 'gr_vartheta',
  iota: 'gr_iota',
  kappa: 'gr_kappa',
  varkappa: 'gr_varkappa',
  lambda: 'gr_lambda',
  mu: 'gr_mu',
  nu: 'gr_nu',
  xi: 'gr_xi',
  pi: 'gr_pi',
  varpi: 'gr_varpi',
  rho: 'gr_rho',
  varrho: 'gr_varrho',
  sigma: 'gr_sigma',
  varsigma: 'gr_varsigma',
  tau: 'gr_tau',
  upsilon: 'gr_upsilon',
  phi: 'gr_phi',
  varphi: 'gr_varphi',
  chi: 'gr_chi',
  psi: 'gr_psi',
  omega: 'gr_omega',
};

const AMBIENTES_PERMITIDOS = new Set([
  'aligned',
  'aligned*',
  'align',
  'align*',
  'alignat',
  'alignat*',
  'alignedat',
  'alignedat*',
  'gathered',
  'gather',
  'gather*',
  'split',
  'equation',
  'equation*',
  'multline',
  'multline*',
  'flalign',
  'flalign*',
]);

const COMANDOS_IGNORADOS = new Set([
  'left',
  'right',
  'big',
  'Big',
  'bigg',
  'Bigg',
  'bigl',
  'bigr',
  'Bigl',
  'Bigr',
  'biggl',
  'biggr',
  'Biggl',
  'Biggr',
  'displaystyle',
  'textstyle',
  'scriptstyle',
  'scriptscriptstyle',
  'limits',
  'nolimits',
  'boxed',
  'alvo',
  'quad',
  'qquad',
]);

class ErroDeGramatica extends Error {}

interface Token {
  tipo: 'num' | 'var' | 'add' | 'sub' | 'mul' | 'div' | 'pow' | 'eq' | 'abre' | 'fecha' | 'frac';
  valor: string;
  inicio: number;
  fim: number;
}

interface Trecho {
  original: string;
  lados: [string, string];
  chave: string;
  motivo?: MotivoConta;
}

const ABRE: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function textoDe(valor: unknown): string | undefined {
  return typeof valor === 'string' && valor.trim() ? valor : undefined;
}

function cortar(texto: string, limite: number): string {
  if (texto.length <= limite) return texto;
  return texto.slice(0, limite - 1) + '…';
}

function hash(texto: string): string {
  let h1 = 0xdeadbeef ^ texto.length;
  let h2 = 0x41c6ce57 ^ texto.length;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return texto.length.toString(36) + ':' + (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function chaveDaEquacao(slideId: string, bloco: string): string {
  return slideId + '\u0000' + bloco;
}

export function idDeSlideDoNumero(id: number): string {
  return 's' + String(id).padStart(7, '0');
}

function chaveDaConta(a: string, b: string): string {
  return 'ok:' + a + '\u0000' + b;
}

function chaveCrua(texto: string): string {
  return 'raw:' + texto.replace(/\s+/g, '');
}

/** Fontes LaTeX efetivamente exibidas no bloco de equação. */
export function fontesDaEquacao(dados: unknown): string[] {
  if (!ehObjeto(dados)) return [];
  const fontes: string[] = [];
  const deducao = ehObjeto(dados.deducao) ? dados.deducao : null;
  const passos = deducao && Array.isArray(deducao.passos) ? deducao.passos : [];
  const ativa = Boolean(deducao && deducao.ativo === true && passos.length);
  if (ativa && deducao) {
    for (const bruto of passos) {
      if (!ehObjeto(bruto)) continue;
      const latex = textoDe(bruto.latex);
      if (latex) fontes.push(latex);
      if (Array.isArray(bruto.regras)) {
        for (const regra of bruto.regras) {
          if (ehObjeto(regra)) {
            const r = textoDe(regra.latex);
            if (r) fontes.push(r);
          }
        }
      }
      if (deducao.modo === 'conta' && Array.isArray(bruto.conta)) {
        for (const linha of bruto.conta) {
          const t = typeof linha === 'string' ? linha : ehObjeto(linha) ? textoDe(linha.latex) : undefined;
          if (t) fontes.push(t);
        }
      }
    }
    return fontes;
  }
  const latex = textoDe(dados.latex);
  if (latex) {
    fontes.push(latex);
    return fontes;
  }
  try {
    const legado = equationLatex(dados as never);
    if (legado.trim()) fontes.push(legado);
  } catch {
    /* dados legados inválidos: não há o que conferir */
  }
  return fontes;
}

function impressaoDasFontes(fontes: readonly string[]): string {
  return fontes.length ? hash(fontes.join('\u0000')) : '';
}

/** Impressão do conteúdo de equação do bloco, estável entre editor e NDJSON. */
export function impressaoDaEquacao(dados: unknown): string {
  return impressaoDasFontes(fontesDaEquacao(dados));
}

interface BlocoLido {
  slide: number;
  slideId: string;
  bloco: string;
  fontes: string[];
  impressao: string;
}

function* blocosDeEquacao(ndjson: string): Generator<BlocoLido> {
  let slide = 0;
  let slideId = '';
  for (const linha of ndjson.split('\n')) {
    if (!linha.trim()) continue;
    let bruto: unknown;
    try {
      bruto = JSON.parse(linha);
    } catch {
      continue;
    }
    if (!ehObjeto(bruto)) continue;
    if (bruto.T === 'slide') {
      slide++;
      slideId = typeof bruto.i === 'string' ? bruto.i : '#' + slide;
      continue;
    }
    if (bruto.T !== 'equacao' || slide === 0) continue;
    if (typeof bruto.i !== 'string' || !bruto.i) continue;
    const fontes = fontesDaEquacao(bruto.d);
    if (!fontes.length) continue;
    yield {
      slide,
      slideId,
      bloco: bruto.i,
      fontes,
      impressao: impressaoDasFontes(fontes),
    };
  }
}

/** Mapa das equações existentes antes de uma execução, para achar só o que mudou. */
export function instantaneo(ndjson: string): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const bloco of blocosDeEquacao(ndjson)) {
    mapa.set(chaveDaEquacao(bloco.slideId, bloco.bloco), bloco.impressao);
  }
  return mapa;
}

/** Mapa das equações do documento atual do editor, para marcar resultados desatualizados. */
export function mapaDeImpressoes(
  slides: readonly { id: number; blocks: readonly { id: string; type: string; data: unknown }[] }[],
): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const slide of slides) {
    const slideId = idDeSlideDoNumero(slide.id);
    for (const bloco of slide.blocks) {
      if (bloco.type !== 'equacao') continue;
      const impressao = impressaoDaEquacao(bloco.data);
      if (impressao) mapa.set(chaveDaEquacao(slideId, bloco.id), impressao);
    }
  }
  return mapa;
}

function removerDelimitadores(texto: string): string {
  let s = texto.trim();
  for (let n = 0; n < 4; n++) {
    if (s.startsWith('$$') && s.endsWith('$$') && s.length >= 4) s = s.slice(2, -2).trim();
    else if (s.startsWith('\\[') && s.endsWith('\\]') && s.length >= 4) s = s.slice(2, -2).trim();
    else if (s.startsWith('\\(') && s.endsWith('\\)') && s.length >= 4) s = s.slice(2, -2).trim();
    else if (s.startsWith('$') && s.endsWith('$') && s.length >= 2) s = s.slice(1, -1).trim();
    else break;
  }
  return s;
}

function pularEspaco(texto: string, pos: number): number {
  let i = pos;
  while (i < texto.length && /\s/.test(texto[i]!)) i++;
  return i;
}

/** Índice do '}' que fecha o '{' em pos, ou -1. */
function fecharGrupo(texto: string, pos: number): number {
  let chaves = 0;
  for (let i = pos; i < texto.length; i++) {
    const c = texto[i]!;
    if (c === '\\') {
      i++;
      continue;
    }
    if (c === '{') chaves++;
    else if (c === '}') {
      chaves--;
      if (chaves === 0) return i;
    }
  }
  return -1;
}

function pularGrupo(texto: string, pos: number): number {
  const i = pularEspaco(texto, pos);
  if (texto[i] !== '{') throw new ErroDeGramatica();
  const fim = fecharGrupo(texto, i);
  if (fim < 0) throw new ErroDeGramatica();
  return fim + 1;
}

function comandoNoInicio(texto: string): { nome: string; fim: number } | null {
  if (texto[0] !== '\\') return null;
  let j = 1;
  while (j < texto.length && /[A-Za-z]/.test(texto[j]!)) j++;
  if (j === 1) return null;
  return { nome: texto.slice(1, j), fim: j };
}

/** Tira caixas/destaques que embrulham a linha inteira, sem mexer em grupos internos. */
function desembrulhar(texto: string): string {
  let atual = texto.trim();
  for (let n = 0; n < 6; n++) {
    const comando = comandoNoInicio(atual);
    if (!comando) break;
    if (comando.nome === 'boxed' || comando.nome === 'alvo') {
      const i = pularEspaco(atual, comando.fim);
      if (atual[i] !== '{') break;
      const fim = fecharGrupo(atual, i);
      if (fim < 0 || atual.slice(fim + 1).trim() !== '') break;
      atual = atual.slice(i + 1, fim).trim();
      continue;
    }
    if (comando.nome === 'textcolor' || comando.nome === 'color') {
      const corInicio = pularEspaco(atual, comando.fim);
      if (atual[corInicio] !== '{') break;
      const corFim = fecharGrupo(atual, corInicio);
      if (corFim < 0) break;
      const conteudoInicio = pularEspaco(atual, corFim + 1);
      if (atual[conteudoInicio] !== '{') break;
      const conteudoFim = fecharGrupo(atual, conteudoInicio);
      if (conteudoFim < 0 || atual.slice(conteudoFim + 1).trim() !== '') break;
      atual = atual.slice(conteudoInicio + 1, conteudoFim).trim();
      continue;
    }
    break;
  }
  return atual;
}

function lerSubscrito(texto: string, pos: number): { valor: string; fim: number } {
  const i = pos + 1;
  if (texto[i] === '{') {
    const fim = texto.indexOf('}', i + 1);
    if (fim < 0) throw new ErroDeGramatica();
    const conteudo = texto.slice(i + 1, fim);
    if (!/^[A-Za-z0-9]+$/.test(conteudo)) throw new ErroDeGramatica();
    return { valor: conteudo, fim: fim + 1 };
  }
  const c = texto[i];
  if (c && /[A-Za-z0-9]/.test(c)) return { valor: c, fim: i + 1 };
  throw new ErroDeGramatica();
}

function mdc(a: bigint, b: bigint): bigint {
  let x = a;
  let y = b;
  while (y !== 0n) {
    const r = x % y;
    x = y;
    y = r;
  }
  return x;
}

function normalizarNumero(inteiro: string, fracao: string): string {
  const digitos = (inteiro + fracao).replace(/^0+(?=\d)/, '');
  let num = BigInt(digitos === '' ? '0' : digitos);
  let den = 10n ** BigInt(fracao.length);
  if (num > LIMITE_INTEIRO || den > LIMITE_INTEIRO) throw new ErroDeGramatica();
  if (den !== 1n) {
    const d = mdc(num, den);
    num /= d;
    den /= d;
  }
  if (num > LIMITE_INTEIRO || den > LIMITE_INTEIRO) throw new ErroDeGramatica();
  return den === 1n ? num.toString() : '(' + num.toString() + '/' + den.toString() + ')';
}

function tokenizar(texto: string): Token[] {
  const tokens: Token[] = [];
  const aberturas: string[] = [];
  let i = 0;
  const empurrar = (tipo: Token['tipo'], valor: string, inicio: number, fim: number) => {
    tokens.push({ tipo, valor, inicio, fim });
    if (tokens.length > 320) throw new ErroDeGramatica();
  };
  while (i < texto.length) {
    const c = texto[i]!;
    if (/\s/.test(c) || c === '~') {
      i++;
      continue;
    }
    if (c === '\\') {
      if (texto.startsWith('\\begin{', i) || texto.startsWith('\\end{', i)) throw new ErroDeGramatica();
      let j = i + 1;
      while (j < texto.length && /[A-Za-z]/.test(texto[j]!)) j++;
      const nome = texto.slice(i + 1, j);
      if (nome) {
        if (nome === 'frac' || nome === 'dfrac' || nome === 'tfrac') {
          empurrar('frac', 'frac', i, j);
          i = j;
          continue;
        }
        if (nome === 'cdot' || nome === 'times') {
          empurrar('mul', '*', i, j);
          i = j;
          continue;
        }
        if (nome === 'div') {
          empurrar('div', '/', i, j);
          i = j;
          continue;
        }
        if (COMANDOS_IGNORADOS.has(nome)) {
          i = j;
          continue;
        }
        if (nome === 'color' || nome === 'textcolor') {
          i = pularGrupo(texto, j);
          continue;
        }
        const grego = GREGOS[nome];
        if (grego) {
          let fim = j;
          let valor = grego;
          let temSub = false;
          if (texto[fim] === '_') {
            const sub = lerSubscrito(texto, fim);
            valor = grego + '_' + sub.valor;
            fim = sub.fim;
            temSub = true;
          }
          if (!temSub && fim < texto.length && /\d/.test(texto[fim]!)) throw new ErroDeGramatica();
          empurrar('var', valor, i, fim);
          i = fim;
          continue;
        }
        throw new ErroDeGramatica();
      }
      const prox = texto[i + 1];
      if (prox === undefined) throw new ErroDeGramatica();
      if (prox === '\\') throw new ErroDeGramatica();
      if (prox === '{' || prox === '}' || prox === '&' || prox === '%' || prox === '_' || prox === '#' || prox === '$') {
        throw new ErroDeGramatica();
      }
      if (prox === ',' || prox === ';' || prox === ':' || prox === '!' || prox === ' ') {
        i += 2;
        continue;
      }
      throw new ErroDeGramatica();
    }
    if (c === '{' || c === '(' || c === '[') {
      aberturas.push(ABRE[c]!);
      if (aberturas.length > 24) throw new ErroDeGramatica();
      empurrar('abre', c, i, i + 1);
      i++;
      continue;
    }
    if (c === '}' || c === ')' || c === ']') {
      if (aberturas.length === 0 || aberturas[aberturas.length - 1] !== c) throw new ErroDeGramatica();
      aberturas.pop();
      empurrar('fecha', c, i, i + 1);
      i++;
      continue;
    }
    if (c === '+') {
      empurrar('add', c, i, i + 1);
      i++;
      continue;
    }
    if (c === '-') {
      empurrar('sub', c, i, i + 1);
      i++;
      continue;
    }
    if (c === '*') {
      empurrar('mul', c, i, i + 1);
      i++;
      continue;
    }
    if (c === '/') {
      empurrar('div', c, i, i + 1);
      i++;
      continue;
    }
    if (c === '^') {
      empurrar('pow', c, i, i + 1);
      i++;
      continue;
    }
    if (c === '=') {
      if (aberturas.length !== 0) throw new ErroDeGramatica();
      empurrar('eq', c, i, i + 1);
      i++;
      continue;
    }
    if (/\d/.test(c) || (c === '.' && i + 1 < texto.length && /\d/.test(texto[i + 1]!))) {
      const inicio = i;
      let inteiro = '';
      while (i < texto.length && /\d/.test(texto[i]!)) {
        inteiro += texto[i];
        i++;
      }
      let fracao = '';
      if (i < texto.length) {
        if (texto[i] === '.' || texto[i] === ',') {
          if (i + 1 < texto.length && /\d/.test(texto[i + 1]!)) {
            i++;
            while (i < texto.length && /\d/.test(texto[i]!)) {
              fracao += texto[i];
              i++;
            }
          } else {
            throw new ErroDeGramatica();
          }
        } else if (texto.startsWith('{,}', i)) {
          if (i + 3 < texto.length && /\d/.test(texto[i + 3]!)) {
            i += 3;
            while (i < texto.length && /\d/.test(texto[i]!)) {
              fracao += texto[i];
              i++;
            }
          } else {
            throw new ErroDeGramatica();
          }
        }
      }
      if (!inteiro) inteiro = '0';
      if (inteiro.length + fracao.length > 15) throw new ErroDeGramatica();
      empurrar('num', normalizarNumero(inteiro, fracao), inicio, i);
      continue;
    }
    if (/[A-Za-z]/.test(c)) {
      const inicio = i;
      const base = c;
      i++;
      let valor = base;
      let temSub = false;
      if (texto[i] === '_') {
        const sub = lerSubscrito(texto, i);
        valor = base + '_' + sub.valor;
        i = sub.fim;
        temSub = true;
      }
      if (!temSub && i < texto.length && /\d/.test(texto[i]!)) throw new ErroDeGramatica();
      empurrar('var', valor, inicio, i);
      continue;
    }
    throw new ErroDeGramatica();
  }
  if (aberturas.length) throw new ErroDeGramatica();
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k]!;
    if (t.tipo === 'num' && tokens[k + 1]?.tipo === 'num') throw new ErroDeGramatica();
    if (t.tipo === 'var' && t.valor === 'd') {
      let indice = k + 1;
      let p = tokens[indice];
      if (p && p.tipo === 'pow') {
        indice++;
        const expoente = tokens[indice];
        if (expoente && expoente.tipo === 'abre') {
          let profundidade = 0;
          for (; indice < tokens.length; indice++) {
            const atual = tokens[indice]!;
            if (atual.tipo === 'abre') profundidade++;
            else if (atual.tipo === 'fecha') {
              profundidade--;
              if (profundidade === 0) {
                indice++;
                break;
              }
            }
          }
        } else if (expoente) {
          indice++;
        }
        p = tokens[indice];
      }
      if (p && (p.tipo === 'var' || (p.tipo === 'abre' && (p.valor === '(' || p.valor === '[' || p.valor === '{')))) {
        throw new ErroDeGramatica();
      }
    }
  }
  return tokens;
}

function parsearExpressao(tokens: readonly Token[]): string {
  let i = 0;
  const ver = (): Token | undefined => tokens[i];
  const comer = (): Token => {
    const t = tokens[i];
    if (!t) throw new ErroDeGramatica();
    i++;
    return t;
  };
  const grupo = (): string => {
    const abre = comer();
    if (abre.tipo !== 'abre' || abre.valor !== '{') throw new ErroDeGramatica();
    const dentro = expr();
    const fecha = comer();
    if (fecha.tipo !== 'fecha' || fecha.valor !== '}') throw new ErroDeGramatica();
    return dentro;
  };
  const primario = (): string => {
    const t = comer();
    if (t.tipo === 'num' || t.tipo === 'var') return t.valor;
    if (t.tipo === 'abre') {
      const esperado = ABRE[t.valor]!;
      const dentro = expr();
      const fecha = comer();
      if (fecha.tipo !== 'fecha' || fecha.valor !== esperado) throw new ErroDeGramatica();
      return '(' + dentro + ')';
    }
    if (t.tipo === 'frac') {
      const numerador = grupo();
      const denominador = grupo();
      return '((' + numerador + ')/(' + denominador + '))';
    }
    throw new ErroDeGramatica();
  };
  const potencia = (): string => {
    const base = primario();
    const t = ver();
    if (t && t.tipo === 'pow') {
      i++;
      const expoente = unario();
      return '(' + base + '**(' + expoente + '))';
    }
    return base;
  };
  const unario = (): string => {
    const t = ver();
    if (t && (t.tipo === 'add' || t.tipo === 'sub')) {
      i++;
      const valor = unario();
      return t.tipo === 'sub' ? '(-' + valor + ')' : valor;
    }
    return potencia();
  };
  const termo = (): string => {
    let saida = unario();
    for (;;) {
      const t = ver();
      if (!t) break;
      if (t.tipo === 'mul' || t.tipo === 'div') {
        i++;
        saida = '(' + saida + t.valor + unario() + ')';
      } else if (t.tipo === 'num' || t.tipo === 'var' || t.tipo === 'frac' || t.tipo === 'abre') {
        saida = '(' + saida + '*' + unario() + ')';
      } else break;
    }
    return saida;
  };
  const expr = (): string => {
    let saida = termo();
    for (;;) {
      const t = ver();
      if (!t) break;
      if (t.tipo === 'add' || t.tipo === 'sub') {
        i++;
        saida = '(' + saida + t.valor + termo() + ')';
      } else break;
    }
    return saida;
  };
  const resultado = expr();
  if (i !== tokens.length) throw new ErroDeGramatica();
  if (resultado.length > LIMITE_EXPRESSAO) throw new ErroDeGramatica();
  return resultado;
}

function limparAlinhamento(texto: string): { limpo: string; separador: boolean; espacos: boolean } {
  let saida = '';
  let i = 0;
  let chaves = 0;
  let colchetes = 0;
  const ambientes: string[] = [];
  let conteudoAntes = false;
  let separador = false;
  let espacos = false;
  const topo = () => chaves === 0 && colchetes === 0 && ambientes.length === 0;
  while (i < texto.length) {
    const c = texto[i]!;
    if (c === '\\') {
      if (texto.startsWith('\\begin{', i)) {
        const fim = texto.indexOf('}', i + 7);
        if (fim < 0) throw new ErroDeGramatica();
        ambientes.push(texto.slice(i + 7, fim));
        saida += texto.slice(i, fim + 1);
        conteudoAntes = true;
        i = fim + 1;
        continue;
      }
      if (texto.startsWith('\\end{', i)) {
        const fim = texto.indexOf('}', i + 5);
        if (fim < 0) throw new ErroDeGramatica();
        const nome = texto.slice(i + 5, fim);
        const indice = ambientes.lastIndexOf(nome);
        if (indice >= 0) ambientes.splice(indice, 1);
        saida += texto.slice(i, fim + 1);
        conteudoAntes = true;
        i = fim + 1;
        continue;
      }
      let j = i + 1;
      while (j < texto.length && /[A-Za-z]/.test(texto[j]!)) j++;
      const nome = texto.slice(i + 1, j);
      if (nome) {
        if (topo() && SEPARADORES.has(nome)) separador = true;
        if (nome === 'quad' || nome === 'qquad') {
          if (topo()) espacos = true;
        } else {
          conteudoAntes = true;
        }
        saida += texto.slice(i, j);
        i = j;
        continue;
      }
      const prox = texto[i + 1];
      if (prox === undefined) throw new ErroDeGramatica();
      if (prox === '\\') {
        if (topo()) {
          separador = true;
          espacos = true;
        }
        saida += texto.slice(i, i + 2);
        conteudoAntes = true;
        i += 2;
        continue;
      }
      if (prox === '{' || prox === '}') {
        saida += texto.slice(i, i + 2);
        conteudoAntes = true;
        i += 2;
        continue;
      }
      saida += texto.slice(i, i + 2);
      if (prox === ' ' || prox === ',' || prox === ';' || prox === ':' || prox === '!') {
        if (topo()) espacos = true;
      } else {
        conteudoAntes = true;
      }
      i += 2;
      continue;
    }
    if (c === '{') {
      chaves++;
      saida += c;
      conteudoAntes = true;
      i++;
      continue;
    }
    if (c === '}') {
      chaves = Math.max(0, chaves - 1);
      saida += c;
      i++;
      continue;
    }
    if (c === '[' || c === '(') {
      colchetes++;
      saida += c;
      conteudoAntes = true;
      i++;
      continue;
    }
    if (c === ']' || c === ')') {
      colchetes = Math.max(0, colchetes - 1);
      saida += c;
      i++;
      continue;
    }
    if (c === '&' && topo()) {
      let k = i + 1;
      while (k < texto.length && /\s/.test(texto[k]!)) k++;
      if (!conteudoAntes || texto[k] === '=' || k >= texto.length) {
        i++;
        continue;
      }
      separador = true;
      saida += c;
      conteudoAntes = true;
      i++;
      continue;
    }
    if (c === ',' && topo()) {
      const anterior = texto[i - 1] ?? '';
      const seguinte = texto[i + 1] ?? '';
      if (/\d/.test(anterior) && /\d/.test(seguinte)) {
        saida += c;
        conteudoAntes = true;
        i++;
        continue;
      }
      separador = true;
      saida += c;
      conteudoAntes = true;
      i++;
      continue;
    }
    if (c === ';' && topo()) {
      separador = true;
      saida += c;
      conteudoAntes = true;
      i++;
      continue;
    }
    if (c === '\n' || c === '\r') {
      if (topo()) espacos = true;
      saida += c;
      i++;
      continue;
    }
    if (/\s/.test(c)) {
      saida += c;
      i++;
      continue;
    }
    saida += c;
    conteudoAntes = true;
    i++;
  }
  return { limpo: saida.trim(), separador, espacos };
}

function dividirLinhas(texto: string): string[] {
  const linhas: string[] = [];
  let i = 0;
  let inicio = 0;
  let chaves = 0;
  let parenteses = 0;
  const ambientes: string[] = [];
  while (i < texto.length) {
    const c = texto[i]!;
    if (c === '\\') {
      if (texto.startsWith('\\begin{', i)) {
        const fim = texto.indexOf('}', i + 7);
        if (fim < 0) throw new ErroDeGramatica();
        ambientes.push(texto.slice(i + 7, fim));
        i = fim + 1;
        continue;
      }
      if (texto.startsWith('\\end{', i)) {
        const fim = texto.indexOf('}', i + 5);
        if (fim < 0) throw new ErroDeGramatica();
        const nome = texto.slice(i + 5, fim);
        const indice = ambientes.lastIndexOf(nome);
        if (indice >= 0) ambientes.splice(indice, 1);
        i = fim + 1;
        continue;
      }
      if (texto[i + 1] === '\\') {
        if (chaves === 0 && parenteses === 0 && ambientes.length === 0) {
          linhas.push(texto.slice(inicio, i));
          let j = i + 2;
          while (j < texto.length && /\s/.test(texto[j]!)) j++;
          if (texto[j] === '[') {
            const fim = texto.indexOf(']', j + 1);
            if (fim >= 0) j = fim + 1;
          }
          i = j;
          inicio = i;
          continue;
        }
        i += 2;
        continue;
      }
      if (texto[i + 1] === '{' || texto[i + 1] === '}') {
        i += 2;
        continue;
      }
      i++;
      continue;
    }
    if (c === '{') chaves++;
    else if (c === '}') chaves = Math.max(0, chaves - 1);
    else if (c === '(' || c === '[') parenteses++;
    else if (c === ')' || c === ']') parenteses = Math.max(0, parenteses - 1);
    i++;
  }
  linhas.push(texto.slice(inicio));
  return linhas.map((linha) => linha.trim()).filter((linha) => linha.length > 0);
}

function extrairLinhas(fonte: string): string[] {
  const texto = removerDelimitadores(fonte.trim());
  if (!texto) return [];
  const abre = /^\\begin\{([A-Za-z*]+)\}/.exec(texto);
  if (abre && AMBIENTES_PERMITIDOS.has(abre[1]!)) {
    const nome = abre[1]!;
    let pos = pularEspaco(texto, abre[0].length);
    if (texto[pos] === '[') {
      const fim = texto.indexOf(']', pos + 1);
      if (fim >= 0) pos = pularEspaco(texto, fim + 1);
    }
    if (nome.startsWith('alignat') || nome.startsWith('alignedat')) {
      if (texto[pos] === '{') {
        const fim = fecharGrupo(texto, pos);
        if (fim >= 0) pos = pularEspaco(texto, fim + 1);
      }
    }
    const fecha = '\\end{' + nome + '}';
    const fim = texto.indexOf(fecha, pos);
    if (fim >= 0 && texto.slice(fim + fecha.length).trim() === '') {
      return dividirLinhas(texto.slice(pos, fim));
    }
  }
  return dividirLinhas(texto);
}

function extrairIgualdades(limpo: string, espacos: boolean, emitir: (trecho: Trecho) => void): void {
  const tokens = tokenizar(limpo);
  const posicoes: number[] = [];
  for (let k = 0; k < tokens.length; k++) if (tokens[k]!.tipo === 'eq') posicoes.push(k);
  if (!posicoes.length) return;
  if (posicoes.length > 1 && espacos) throw new ErroDeGramatica();
  const segmentos: Token[][] = [];
  const crus: string[] = [];
  let tokenInicio = 0;
  let posInicio = 0;
  for (const pos of posicoes) {
    segmentos.push(tokens.slice(tokenInicio, pos));
    const eq = tokens[pos]!;
    crus.push(limpo.slice(posInicio, eq.inicio).trim());
    tokenInicio = pos + 1;
    posInicio = eq.fim;
  }
  segmentos.push(tokens.slice(tokenInicio));
  crus.push(limpo.slice(posInicio).trim());
  const normalizados: string[] = [];
  for (const segmento of segmentos) {
    if (!segmento.length) throw new ErroDeGramatica();
    normalizados.push(parsearExpressao(segmento));
  }
  for (let k = 0; k < posicoes.length; k++) {
    const a = normalizados[k]!;
    const b = normalizados[k + 1]!;
    emitir({
      original: cortar(crus[k] + ' = ' + crus[k + 1], LIMITE_ORIGINAL),
      lados: [a, b],
      chave: chaveDaConta(a, b),
    });
  }
}

function emitirCru(original: string, motivo: MotivoConta, emitir: (trecho: Trecho) => void): void {
  const texto = cortar(original, LIMITE_ORIGINAL);
  emitir({ original: texto, lados: ['', ''], chave: chaveCrua(texto), motivo });
}

function extrairDeLinha(linha: string, emitir: (trecho: Trecho) => void): void {
  const desembrulhada = desembrulhar(linha);
  if (!desembrulhada || !desembrulhada.includes('=')) return;
  let resultado: { limpo: string; separador: boolean; espacos: boolean };
  try {
    resultado = limparAlinhamento(desembrulhada);
  } catch {
    emitirCru(desembrulhada, 'fora-da-gramatica', emitir);
    return;
  }
  const { limpo, separador, espacos } = resultado;
  if (!limpo || !limpo.includes('=')) return;
  if (separador) {
    emitirCru(limpo, 'fora-da-gramatica', emitir);
    return;
  }
  if (limpo.length > LIMITE_FONTE) {
    emitirCru(limpo, 'limite', emitir);
    return;
  }
  try {
    extrairIgualdades(limpo, espacos, emitir);
  } catch {
    emitirCru(limpo, 'fora-da-gramatica', emitir);
  }
}

function extrairDeFonte(fonte: string, emitir: (trecho: Trecho) => void): void {
  try {
    for (const linha of extrairLinhas(fonte)) extrairDeLinha(linha, emitir);
  } catch {
    const original = removerDelimitadores(fonte.trim());
    if (original.includes('=')) emitirCru(original, 'fora-da-gramatica', emitir);
  }
}

/** Igualdades novas ou alteradas desde o instantâneo. Entradas não reconhecidas ficam "não verificado". */
export function extrair(ndjson: string, anteriores: Map<string, string>): Extracao {
  const itens: ItemConferencia[] = [];
  let truncada = false;
  let parar = false;
  for (const bloco of blocosDeEquacao(ndjson)) {
    if (parar) break;
    const chave = chaveDaEquacao(bloco.slideId, bloco.bloco);
    if (anteriores.get(chave) === bloco.impressao) continue;
    const vistos = new Set<string>();
    for (const fonte of bloco.fontes) {
      if (parar) break;
      extrairDeFonte(fonte, (trecho) => {
        if (parar) return;
        if (vistos.has(trecho.chave)) return;
        vistos.add(trecho.chave);
        if (itens.length >= LIMITE_ITENS) {
          truncada = true;
          parar = true;
          return;
        }
        itens.push({
          slide: bloco.slide,
          slideId: bloco.slideId,
          bloco: bloco.bloco,
          original: trecho.original,
          lados: trecho.lados,
          estado: 'não verificado',
          ...(trecho.motivo ? { motivo: trecho.motivo } : {}),
          impressao: bloco.impressao,
        });
      });
    }
  }
  return { itens, truncada };
}

function urlDoWorker(): string {
  const base = import.meta.env?.BASE_URL ?? '/';
  const prefixo = base.endsWith('/') ? base : base + '/';
  return prefixo + 'sympy-verificacao/worker.js';
}

function normalizarEstado(valor: unknown): EstadoConta {
  if (valor === 'equivalente' || valor === 'inconsistente' || valor === 'não verificado') return valor;
  return 'não verificado';
}

function normalizarMotivo(valor: unknown): MotivoConta {
  if (
    valor === 'fora-da-gramatica' ||
    valor === 'inconclusivo' ||
    valor === 'limite' ||
    valor === 'tempo' ||
    valor === 'motor' ||
    valor === 'cancelada' ||
    valor === 'desconhecido'
  ) {
    return valor;
  }
  return 'inconclusivo';
}

let fila: Promise<unknown> = Promise.resolve();

function enfileirar<T>(tarefa: () => Promise<T>): Promise<T> {
  const resultado = fila.then(tarefa, tarefa);
  fila = resultado.then(
    () => undefined,
    () => undefined,
  );
  return resultado;
}

function executarConferencia(base: ItemConferencia[], opcoes: OpcoesConferencia): Promise<ResultadoConferencia> {
  return new Promise((resolve) => {
    const pendentes = base.filter((item) => item.lados[0] !== '' && item.lados[1] !== '');
    if (!pendentes.length) {
      resolve({ itens: base });
      return;
    }
    let finalizado = false;
    let worker: Worker | undefined;
    const abortar = () => terminar('cancelada');
    const terminar = (problema?: ProblemaConferencia) => {
      if (finalizado) return;
      finalizado = true;
      clearTimeout(timer);
      opcoes.sinal?.removeEventListener('abort', abortar);
      try {
        worker?.terminate();
      } catch {
        /* o worker já pode ter morrido */
      }
      if (problema === 'tempo' || problema === 'motor' || problema === 'cancelada') {
        const motivo: MotivoConta = problema === 'tempo' ? 'tempo' : problema === 'motor' ? 'motor' : 'cancelada';
        for (const item of base) {
          if (item.estado === 'não verificado' && !item.motivo) item.motivo = motivo;
        }
      } else {
        for (const item of base) {
          if (item.estado === 'não verificado' && !item.motivo) item.motivo = 'inconclusivo';
        }
      }
      resolve({ itens: base, ...(problema ? { problema } : {}) });
    };
    const timer = setTimeout(() => terminar('tempo'), opcoes.timeoutMs ?? LIMITE_TEMPO_PADRAO);
    if (opcoes.sinal?.aborted) {
      terminar('cancelada');
      return;
    }
    try {
      worker = new Worker(urlDoWorker());
    } catch {
      terminar('motor');
      return;
    }
    opcoes.sinal?.addEventListener('abort', abortar, { once: true });
    worker.onerror = () => terminar('motor');
    worker.onmessage = (evento: MessageEvent) => {
      const dado: unknown = evento.data;
      if (!ehObjeto(dado)) return;
      if (dado.tipo === 'item') {
        const indice = Number(dado.indice);
        if (!Number.isInteger(indice) || indice < 0 || indice >= base.length) return;
        const estado = normalizarEstado(dado.estado);
        const item = base[indice]!;
        item.estado = estado;
        if (estado === 'não verificado') {
          item.motivo = normalizarMotivo(dado.motivo);
        } else {
          delete item.motivo;
        }
      } else if (dado.tipo === 'fim') {
        terminar();
      } else if (dado.tipo === 'erro') {
        terminar('motor');
      }
    };
    worker.postMessage({
      id: 1,
      itens: base
        .map((item, indice) => ({ indice, a: item.lados[0], b: item.lados[1] }))
        .filter((item) => item.a !== '' && item.b !== ''),
    });
  });
}

/**
 * Confere as igualdades no worker local. Falhas, timeout e cancelamento
 * preservam os resultados parciais e deixam o restante como "não verificado".
 */
export function conferir(itens: readonly ItemConferencia[], opcoes: OpcoesConferencia = {}): Promise<ResultadoConferencia> {
  const base: ItemConferencia[] = itens.map((item) => ({
    ...item,
    estado: 'não verificado',
    ...(item.lados[0] !== '' && item.lados[1] !== '' ? { motivo: undefined } : {}),
  }));
  return enfileirar(() => executarConferencia(base, opcoes));
}

/** Versão compacta para guardar na conversa, sem os lados já processados. */
export function compactarConferencia(conferencia: Conferencia): Conferencia {
  const itens = conferencia.itens.slice(0, LIMITE_ITENS_GUARDADOS).map((item) => ({
    ...item,
    original: cortar(item.original, LIMITE_ORIGINAL_GUARDADO),
    lados: ['', ''] as [string, string],
  }));
  return {
    fase: conferencia.fase,
    itens,
    ...(conferencia.problema ? { problema: conferencia.problema } : {}),
    ...(conferencia.truncada || conferencia.itens.length > LIMITE_ITENS_GUARDADOS ? { truncada: true } : {}),
  };
}

/** Lê do armazenamento apenas a estrutura conhecida; o resto vira "não verificado" ou é descartado. */
export function lerConferenciaSalva(valor: unknown): Conferencia | undefined {
  if (!ehObjeto(valor)) return undefined;
  const fase = valor.fase;
  if (fase !== 'concluida' && fase !== 'sem-itens' && fase !== 'falhou' && fase !== 'indisponivel') return undefined;
  if (!Array.isArray(valor.itens)) return undefined;
  let truncada = valor.truncada === true;
  const itens: ItemConferencia[] = [];
  for (const bruto of valor.itens.slice(0, LIMITE_ITENS_GUARDADOS)) {
    if (!ehObjeto(bruto)) {
      truncada = true;
      continue;
    }
    const slide = Number(bruto.slide);
    const slideId = typeof bruto.slideId === 'string' ? bruto.slideId : '';
    const bloco = typeof bruto.bloco === 'string' ? bruto.bloco : '';
    const original = typeof bruto.original === 'string' ? cortar(bruto.original, LIMITE_ORIGINAL_GUARDADO) : '';
    const impressao = typeof bruto.impressao === 'string' ? bruto.impressao : '';
    if (!Number.isFinite(slide) || slide < 0 || !slideId || !bloco || !original || !impressao) {
      truncada = true;
      continue;
    }
    const estado = normalizarEstado(bruto.estado);
    const motivo = normalizarMotivo(bruto.motivo);
    itens.push({
      slide,
      slideId,
      bloco,
      original,
      lados: ['', ''],
      estado,
      ...(estado === 'não verificado' ? { motivo } : {}),
      impressao,
    });
  }
  if (valor.itens.length > LIMITE_ITENS_GUARDADOS) truncada = true;
  const problema = valor.problema;
  const problemaValido =
    problema === 'tempo' ||
    problema === 'motor' ||
    problema === 'limite' ||
    problema === 'cancelada' ||
    problema === 'outra-execucao' ||
    problema === 'desconhecido';
  return {
    fase,
    itens,
    ...(problemaValido ? { problema } : {}),
    ...(truncada ? { truncada: true } : {}),
  };
}
