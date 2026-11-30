/** Contrato persistível para a geometria editável de uma figura TikZ. */
export type Vetor3 = [number, number, number];
export type Papel =
  'tinta' | 'cinza' | 'vermelho' | 'laranja' | 'amarelo' | 'verde' | 'ciano' | 'azul' | 'roxo' | 'rosa';
export type Estilo = { papel: Papel; cor?: string | null };
export type Trecho = { pontos: Vetor3[]; fechado: boolean };
export type Traco = Estilo & {
  id: string;
  tipo: 'traco';
  nome?: string;
  origem?: [number, number] | null;
  trechos: Trecho[];
  traco: boolean;
  peso: 0 | 1 | 2 | 3;
  tracejado: 'solido' | 'tracejado' | 'pontilhado';
  setaInicio: boolean;
  setaFim: boolean;
  preenchimento: Estilo | null;
  opacidade: number;
  oculto?: boolean;
  desloc?: Vetor3;
};
export type Texto = Estilo & {
  id: string;
  tipo: 'texto';
  nome?: string;
  origem?: [number, number] | null;
  pos: Vetor3;
  tex: string;
  escala: number;
  oculto?: boolean;
  desloc?: Vetor3;
};
export type Ponto = Estilo & {
  id: string;
  tipo: 'ponto';
  nome?: string;
  origem?: [number, number] | null;
  pos: Vetor3;
  tamanho: number;
  oculto?: boolean;
  desloc?: Vetor3;
};
export type Esfera = Estilo & {
  id: string;
  tipo: 'esfera';
  nome?: string;
  origem?: [number, number] | null;
  centro: Vetor3;
  raio: number;
  opacidade: number;
  oculto?: boolean;
  desloc?: Vetor3;
};
export type Elemento = Traco | Texto | Ponto | Esfera;
export type Camera = { posicao: Vetor3; alvo: Vetor3; cima: Vetor3 };
export type Aviso = { codigo: string; mensagem: string };
export type Figura = {
  versao: 1;
  unidade: 'cm';
  dimensao: 2 | 3;
  camera: Camera;
  elementos: Elemento[];
  avisos?: Aviso[];
};

export const LIMITES_FIGURA = Object.freeze({
  elementos: 500,
  trechosPorTraco: 200,
  pontosPorTrecho: 2000,
  pontosTotal: 10000,
  caracteresTexto: 2000,
  avisos: 100,
  coordenada: 10000,
  escala: 100,
  raio: 10000,
});

const papeis: Papel[] = ['tinta', 'cinza', 'vermelho', 'laranja', 'amarelo', 'verde', 'ciano', 'azul', 'roxo', 'rosa'];
const chaves = (v: Record<string, unknown>, obrigatorias: string[], opcionais: string[] = []) => {
  const permitidas = new Set([...obrigatorias, ...opcionais]);
  return obrigatorias.every((k) => Object.hasOwn(v, k)) && Object.keys(v).every((k) => permitidas.has(k));
};
const obj = (v: unknown): v is Record<string, unknown> =>
  v !== null &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  Object.getPrototypeOf(v) === Object.prototype &&
  Reflect.ownKeys(v).every((k) => typeof k === 'string' && Object.getOwnPropertyDescriptor(v, k)?.enumerable);
const num = (v: unknown, min = -Infinity, max = Infinity) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const texto = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 && [...v].length <= max;
const densa = (v: unknown[]): boolean => {
  if (Object.keys(v).length !== v.length) return false;
  for (let i = 0; i < v.length; i += 1) if (!Object.hasOwn(v, i)) return false;
  return true;
};
const vec = (v: unknown): v is Vetor3 =>
  Array.isArray(v) &&
  v.length === 3 &&
  densa(v) &&
  [0, 1, 2].every((i) => num(v[i], -LIMITES_FIGURA.coordenada, LIMITES_FIGURA.coordenada));
const norm = (v: Vetor3) => Math.hypot(...v);
function estilo(v: unknown): boolean {
  if (!obj(v) || !papeis.includes(v.papel as Papel)) return false;
  return v.cor === undefined || v.cor === null || (typeof v.cor === 'string' && /^#[\da-f]{6}$/i.test(v.cor));
}
function preenchimento(v: unknown): boolean {
  return obj(v) && estilo(v) && chaves(v, ['papel'], ['cor']);
}
function posicional(e: Record<string, unknown>) {
  return vec(e.pos) && (e.desloc === undefined || vec(e.desloc));
}

/** Retorna uma mensagem de erro ou null. Nunca corrige nem altera o valor recebido. */
function validarInterno(valor: unknown): string | null {
  if (!obj(valor) || !chaves(valor, ['versao', 'unidade', 'dimensao', 'camera', 'elementos'], ['avisos']))
    return 'Estrutura da figura inválida.';
  if (valor.versao !== 1) return 'Versão de figura não suportada.';
  if (valor.unidade !== 'cm' || (valor.dimensao !== 2 && valor.dimensao !== 3)) return 'Unidade ou dimensão inválida.';
  const c = valor.camera;
  if (!obj(c) || !chaves(c, ['posicao', 'alvo', 'cima']) || !vec(c.posicao) || !vec(c.alvo) || !vec(c.cima))
    return 'Câmera inválida.';
  const posicao = c.posicao as Vetor3,
    alvo = c.alvo as Vetor3,
    cima = c.cima as Vetor3;
  const direcao = alvo.map((n, i) => n - posicao[i]) as Vetor3;
  if (
    norm(direcao) < 1e-8 ||
    norm(cima) < 1e-8 ||
    norm([
      direcao[1] * cima[2] - direcao[2] * cima[1],
      direcao[2] * cima[0] - direcao[0] * cima[2],
      direcao[0] * cima[1] - direcao[1] * cima[0],
    ]) < 1e-8
  )
    return 'Posição, alvo e eixo cima da câmera devem definir uma vista válida.';
  if (!Array.isArray(valor.elementos) || valor.elementos.length > LIMITES_FIGURA.elementos || !densa(valor.elementos))
    return 'Lista de elementos inválida ou acima do limite.';
  if (
    valor.avisos !== undefined &&
    (!Array.isArray(valor.avisos) ||
      valor.avisos.length > LIMITES_FIGURA.avisos ||
      !densa(valor.avisos) ||
      valor.avisos.some(
        (a) => !obj(a) || !chaves(a, ['codigo', 'mensagem']) || !texto(a.codigo, 100) || !texto(a.mensagem, 500),
      ))
  )
    return 'Lista de avisos inválida.';
  const ids = new Set<string>();
  let totalPontos = 0;
  for (const raw of valor.elementos) {
    if (
      !obj(raw) ||
      !texto(raw.id, 100) ||
      ids.has(raw.id as string) ||
      !estilo(raw) ||
      (raw.nome !== undefined && (typeof raw.nome !== 'string' || [...raw.nome].length > 120)) ||
      !origemValida(raw.origem) ||
      (raw.oculto !== undefined && typeof raw.oculto !== 'boolean') ||
      (raw.desloc !== undefined && !vec(raw.desloc))
    )
      return 'Elemento inválido (ID, estilo ou campos).';
    ids.add(raw.id as string);
    if (raw.tipo === 'texto') {
      if (
        !chaves(raw, ['id', 'tipo', 'papel', 'pos', 'tex', 'escala'], ['nome', 'origem', 'cor', 'oculto', 'desloc']) ||
        !posicional(raw) ||
        !texto(raw.tex, LIMITES_FIGURA.caracteresTexto) ||
        !num(raw.escala, 0.01, LIMITES_FIGURA.escala)
      )
        return 'Texto inválido.';
    } else if (raw.tipo === 'ponto') {
      if (
        !chaves(raw, ['id', 'tipo', 'papel', 'pos', 'tamanho'], ['nome', 'origem', 'cor', 'oculto', 'desloc']) ||
        !posicional(raw) ||
        !num(raw.tamanho, 0.01, 100)
      )
        return 'Ponto inválido.';
    } else if (raw.tipo === 'esfera') {
      if (
        !chaves(
          raw,
          ['id', 'tipo', 'papel', 'centro', 'raio', 'opacidade'],
          ['nome', 'origem', 'cor', 'oculto', 'desloc'],
        ) ||
        !vec(raw.centro) ||
        !num(raw.raio, 0.000001, LIMITES_FIGURA.raio) ||
        !num(raw.opacidade, 0, 1)
      )
        return 'Esfera inválida.';
    } else if (raw.tipo === 'traco') {
      if (
        !chaves(
          raw,
          [
            'id',
            'tipo',
            'papel',
            'trechos',
            'traco',
            'peso',
            'tracejado',
            'setaInicio',
            'setaFim',
            'preenchimento',
            'opacidade',
          ],
          ['nome', 'origem', 'cor', 'oculto', 'desloc'],
        ) ||
        !Array.isArray(raw.trechos) ||
        raw.trechos.length < 1 ||
        raw.trechos.length > LIMITES_FIGURA.trechosPorTraco ||
        typeof raw.traco !== 'boolean' ||
        ![0, 1, 2, 3].includes(raw.peso as number) ||
        !['solido', 'tracejado', 'pontilhado'].includes(raw.tracejado as string) ||
        typeof raw.setaInicio !== 'boolean' ||
        typeof raw.setaFim !== 'boolean' ||
        (raw.preenchimento !== null && !preenchimento(raw.preenchimento)) ||
        !num(raw.opacidade, 0, 1)
      )
        return 'Traço inválido.';
      if (!densa(raw.trechos)) return 'Trecho inválido.';
      for (const t of raw.trechos) {
        if (
          !obj(t) ||
          !chaves(t, ['pontos', 'fechado']) ||
          typeof t.fechado !== 'boolean' ||
          !Array.isArray(t.pontos) ||
          t.pontos.length < 2 ||
          t.pontos.length > LIMITES_FIGURA.pontosPorTrecho
        )
          return 'Trecho inválido.';
        totalPontos += t.pontos.length;
        if (totalPontos > LIMITES_FIGURA.pontosTotal) return 'Figura acima do limite total de pontos.';
        if (!densa(t.pontos) || !t.pontos.every(vec)) return 'Trecho inválido.';
      }
    } else return 'Tipo de elemento desconhecido.';
  }
  if (totalPontos > LIMITES_FIGURA.pontosTotal) return 'Figura acima do limite total de pontos.';
  if (valor.dimensao === 2) {
    for (const e of valor.elementos as Record<string, unknown>[]) {
      if (e.tipo === 'esfera') return 'Esferas exigem uma figura 3D.';
      const pontos = e.tipo === 'traco' ? (e.trechos as Trecho[]).flatMap((t) => t.pontos) : [e.pos as Vetor3];
      if ([...pontos, ...(e.desloc ? [e.desloc as Vetor3] : [])].some((p) => Math.abs(p[2]) > 1e-8))
        return 'Geometria 2D deve permanecer no plano z=0.';
    }
  }
  return null;
}

function origemValida(origem: unknown): boolean {
  if (origem === undefined || origem === null) return true;
  return (
    Array.isArray(origem) &&
    origem.length === 2 &&
    densa(origem) &&
    origem.every((n) => num(n, 0, Number.MAX_SAFE_INTEGER) && Number.isInteger(n)) &&
    origem[1] >= origem[0]
  );
}

/** Entrada desconhecida e inclusive objetos hostis nunca escapam como exceção. */
export function validarFiguraModelo(valor: unknown): string | null {
  try {
    return validarInterno(valor);
  } catch {
    return 'Estrutura da figura inválida.';
  }
}

export type TikzMotor = 'auto' | 'proprio' | 'tex';
