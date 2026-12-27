import { ESTILOS_CIENTIFICOS, type EstiloCientifico } from './cientifico/estilos.ts';
/**
 * Contrato persistente do bloco "Fundo dinâmico" (`dinamico`). Puro: sem DOM nem Svelte.
 * Não contém estado transitório (quadro da animação, pausa, pré-visualização).
 *
 * Forma em memória (`criarDadosDinamico`/`completarDadosDinamico`): os campos com padrão
 * em `PADROES_DINAMICO` sempre presentes e `cores` derivado da paleta nomeada (`custom`
 * fica sem `cores`: a validação exige). Faltar `animacao`, `corTexto` ou `tela` é o
 * padrão — ligado, automática, sangria. Forma no arquivo (`tirarPadroesDinamico`):
 * sem padrões e com `cores` só quando a paleta é `custom`.
 */

export type EstiloDinamico = 'malha' | 'aurora' | 'conico' | EstiloCientifico;
export type PaletaNomeadaDinamico =
  | 'aurora'
  | 'entardecer'
  | 'oceano'
  | 'papel'
  | 'grafite'
  | 'pleiades'
  | 'crab'
  | 'pillars';
export type PaletaDinamico = PaletaNomeadaDinamico | 'custom';
export type AlinhamentoDinamico = 'esquerda' | 'centro' | 'direita';
export type AlinhamentoVerticalDinamico = 'topo' | 'centro' | 'base';
export type ModoTelaDinamico = 'grade' | 'sangria';

export interface CoresDinamico {
  fundo: string;
  manchas: [string, string, string, string];
}

export interface TelaDinamico {
  /** Ausente = `sangria` (tela cheia quando o bloco é o único do slide). */
  modo?: ModoTelaDinamico;
  /** Mostrar os rótulos do slide em tela cheia. Ausente = false. */
  rotulos?: boolean;
}

export const ZODIACO = {
  aries: { pt: 'Áries', en: 'Aries' },
  touro: { pt: 'Touro', en: 'Taurus' },
  gemeos: { pt: 'Gêmeos', en: 'Gemini' },
  cancer: { pt: 'Câncer', en: 'Cancer' },
  leao: { pt: 'Leão', en: 'Leo' },
  virgem: { pt: 'Virgem', en: 'Virgo' },
  libra: { pt: 'Libra', en: 'Libra' },
  escorpiao: { pt: 'Escorpião', en: 'Scorpius' },
  sagitario: { pt: 'Sagitário', en: 'Sagittarius' },
  capricornio: { pt: 'Capricórnio', en: 'Capricornus' },
  aquario: { pt: 'Aquário', en: 'Aquarius' },
  peixes: { pt: 'Peixes', en: 'Pisces' },
} as const;

export const OUTRAS_CONSTELACOES = {
  menor: { pt: 'Ursa Menor', en: 'Ursa Minor' },
  pegaso: { pt: 'Pégaso', en: 'Pegasus' },
  andromeda: { pt: 'Andrômeda', en: 'Andromeda' },
  centauro: { pt: 'Centauro', en: 'Centaurus' },
  cao: { pt: 'Cão Maior', en: 'Canis Major' },
  aguia: { pt: 'Águia', en: 'Aquila' },
  orion: { pt: 'Órion', en: 'Orion' },
  cassiopeia: { pt: 'Cassiopeia', en: 'Cassiopeia' },
  cruzeiro: { pt: 'Cruzeiro do Sul', en: 'Southern Cross' },
  ursa: { pt: 'Ursa Maior', en: 'Ursa Major' },
  lira: { pt: 'Lira', en: 'Lyra' },
  cisne: { pt: 'Cisne', en: 'Cygnus' },
} as const;
export const CONSTELACOES = { ...ZODIACO, ...OUTRAS_CONSTELACOES };
export type Constelacao = keyof typeof CONSTELACOES;
export const IDS_CONSTELACOES = Object.keys(CONSTELACOES) as Constelacao[];

export const FOTOS_CELESTES = ['pleiades', 'crab', 'pillars'] as const;
export const VOOS = ['tracos', 'atlas', 'rastros'] as const;

export interface DadosDinamico {
  /** Ausente mostra todas. Lista vazia mantém o voo sem figuras. */
  fotoCeleste?: (typeof FOTOS_CELESTES)[number];
  constelacoes?: Constelacao[];
  voo?: (typeof VOOS)[number];
  estilo: EstiloDinamico;
  paleta: PaletaDinamico;
  cores: CoresDinamico;
  /** 0,2 a 3. */
  velocidade: number;
  /** Movimento do fundo. Ausente = ligado. */
  animacao?: boolean;
  /** Mantém o movimento após a revelação, mesmo com outro bloco em destaque. */
  animarSemFoco?: boolean;
  /** Desfoque em cqw, 2 a 18. */
  suavidade: number;
  /** 0 a 0,4. */
  grao: number;
  titulo: string;
  subtitulo: string;
  alinhamento: AlinhamentoDinamico;
  alinhamentoVertical?: AlinhamentoVerticalDinamico;
  escalaTitulo?: number;
  escalaSubtitulo?: number;
  tituloVisivel?: boolean;
  subtituloVisivel?: boolean;
  /** Ausente = automática (pior caso de contraste da paleta). */
  corTexto?: string;
  tela?: TelaDinamico;
}

export const ESTILOS_DINAMICO: readonly EstiloDinamico[] = [
  'malha',
  'aurora',
  'conico',
  ...ESTILOS_CIENTIFICOS.map((item) => item.id),
];
export const PALETAS_DINAMICO: readonly PaletaDinamico[] = [
  'aurora',
  'entardecer',
  'oceano',
  'papel',
  'grafite',
  'pleiades',
  'crab',
  'pillars',
  'custom',
];
export const ALINHAMENTOS_DINAMICO: readonly AlinhamentoDinamico[] = ['esquerda', 'centro', 'direita'];
export const ALINHAMENTOS_VERTICAIS_DINAMICO: readonly AlinhamentoVerticalDinamico[] = ['topo', 'centro', 'base'];
export const MODOS_TELA_DINAMICO: readonly ModoTelaDinamico[] = ['grade', 'sangria'];

export const LIMITES_DINAMICO = {
  velocidadeMin: 0.2,
  velocidadeMax: 3,
  suavidadeMin: 2,
  suavidadeMax: 18,
  graoMin: 0,
  graoMax: 0.4,
  titulo: 500,
  subtitulo: 2000,
} as const;

export const PADROES_DINAMICO = {
  estilo: 'malha',
  paleta: 'aurora',
  velocidade: 1,
  animacao: true,
  animarSemFoco: true,
  suavidade: 9,
  grao: 0.12,
  titulo: '',
  subtitulo: '',
  alinhamento: 'esquerda',
  alinhamentoVertical: 'centro',
  escalaTitulo: 1,
  escalaSubtitulo: 1,
  tituloVisivel: true,
  subtituloVisivel: true,
  modoTela: 'sangria',
  rotulos: false,
} as const;

/** Cores exatas do mockup (`blocos-esteticos-foto-e-fundo-vivo.html`, objeto `paletas`). */
const CORES_NOMEADAS: Readonly<
  Record<PaletaNomeadaDinamico, Readonly<{ fundo: string; manchas: readonly [string, string, string, string] }>>
> = {
  aurora: { fundo: '#0b1020', manchas: ['#22d3ee', '#8b5cf6', '#34d399', '#f472b6'] },
  entardecer: { fundo: '#2a0f2e', manchas: ['#ff7a59', '#ffb347', '#c13584', '#5b2a86'] },
  oceano: { fundo: '#06202b', manchas: ['#0ea5a4', '#3b82f6', '#67e8f9', '#164e63'] },
  papel: { fundo: '#f6f1e7', manchas: ['#f4c7ab', '#bfd8d2', '#e8d5f2', '#fbe3a1'] },
  grafite: { fundo: '#14161a', manchas: ['#475569', '#64748b', '#334155', '#94a3b8'] },
  pleiades: { fundo: '#070611', manchas: ['#df647d', '#f1a5a6', '#f4d7d1', '#fff1e8'] },
  crab: { fundo: '#030d12', manchas: ['#39b8cc', '#77c4a0', '#d0bd70', '#e98a4f'] },
  pillars: { fundo: '#050b12', manchas: ['#111923', '#786347', '#d29854', '#89b7c9'] },
};

const ehNomeada = (valor: unknown): valor is PaletaNomeadaDinamico =>
  typeof valor === 'string' && Object.hasOwn(CORES_NOMEADAS, valor);

/** Cópia nova das cores de uma paleta nomeada. */
export function coresDaPaleta(paleta: PaletaNomeadaDinamico): CoresDinamico {
  const { fundo, manchas } = CORES_NOMEADAS[paleta];
  return { fundo, manchas: [...manchas] as CoresDinamico['manchas'] };
}

/** Forma canônica de cor (`#rrggbb`), compartilhada com o JSON Schema (`esquema.ts`). */
export const PADRAO_HEX = /^#[0-9a-fA-F]{6}$/;

/** Objeto novo a cada chamada. O bloco novo nasce com a paleta padrão e texto de exemplo, nunca em branco. */
export function criarDadosDinamico(idioma: 'pt-BR' | 'en-US' = 'pt-BR'): DadosDinamico {
  const ingles = idioma === 'en-US';
  return {
    estilo: PADROES_DINAMICO.estilo,
    paleta: PADROES_DINAMICO.paleta,
    cores: coresDaPaleta(PADROES_DINAMICO.paleta),
    velocidade: PADROES_DINAMICO.velocidade,
    animacao: PADROES_DINAMICO.animacao,
    animarSemFoco: PADROES_DINAMICO.animarSemFoco,
    suavidade: PADROES_DINAMICO.suavidade,
    grao: PADROES_DINAMICO.grao,
    titulo: ingles ? 'Dynamic background' : 'Fundo dinâmico',
    subtitulo: ingles ? 'Slow gradients behind your text' : 'Gradientes lentos por trás do seu texto',
    alinhamento: PADROES_DINAMICO.alinhamento,
    alinhamentoVertical: PADROES_DINAMICO.alinhamentoVertical,
    escalaTitulo: PADROES_DINAMICO.escalaTitulo,
    escalaSubtitulo: PADROES_DINAMICO.escalaSubtitulo,
    tituloVisivel: PADROES_DINAMICO.tituloVisivel,
    subtituloVisivel: PADROES_DINAMICO.subtituloVisivel,
  };
}

const objeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);

/**
 * Leitura: preenche só ausências (campos de `PADROES_DINAMICO` e `cores` derivadas da paleta nomeada).
 * Valores malformados e campos extras passam intactos para que a validação (feita ANTES, no dado cru) os veja.
 */
export function completarDadosDinamico(dados: Record<string, unknown>): Record<string, unknown> {
  const completo: Record<string, unknown> = { ...dados };
  completo.estilo ??= PADROES_DINAMICO.estilo;
  completo.paleta ??= PADROES_DINAMICO.paleta;
  completo.velocidade ??= PADROES_DINAMICO.velocidade;
  completo.suavidade ??= PADROES_DINAMICO.suavidade;
  completo.grao ??= PADROES_DINAMICO.grao;
  completo.titulo ??= PADROES_DINAMICO.titulo;
  completo.subtitulo ??= PADROES_DINAMICO.subtitulo;
  completo.alinhamento ??= PADROES_DINAMICO.alinhamento;
  completo.animacao ??= PADROES_DINAMICO.animacao;
  completo.animarSemFoco ??= PADROES_DINAMICO.animarSemFoco;
  completo.alinhamentoVertical ??= PADROES_DINAMICO.alinhamentoVertical;
  completo.escalaTitulo ??= PADROES_DINAMICO.escalaTitulo;
  completo.escalaSubtitulo ??= PADROES_DINAMICO.escalaSubtitulo;
  completo.tituloVisivel ??= PADROES_DINAMICO.tituloVisivel;
  completo.subtituloVisivel ??= PADROES_DINAMICO.subtituloVisivel;
  if (completo.cores === undefined && ehNomeada(completo.paleta)) completo.cores = coresDaPaleta(completo.paleta);
  return completo;
}

const CAMPOS = [
  'fotoCeleste',
  'constelacoes',
  'voo',
  'estilo',
  'paleta',
  'cores',
  'velocidade',
  'animacao',
  'animarSemFoco',
  'suavidade',
  'grao',
  'titulo',
  'subtitulo',
  'alinhamento',
  'alinhamentoVertical',
  'escalaTitulo',
  'escalaSubtitulo',
  'tituloVisivel',
  'subtituloVisivel',
  'corTexto',
  'tela',
];

function erroDeCampoDesconhecido(
  valor: Record<string, unknown>,
  nomes: readonly string[],
  caminho: string,
): string | null {
  const achado = Object.keys(valor).find((chave) => !nomes.includes(chave));
  return achado ? `${caminho}: campo desconhecido "${achado}".` : null;
}
const numeroEm = (valor: unknown, min: number, max: number) =>
  typeof valor === 'number' && Number.isFinite(valor) && valor >= min && valor <= max;
const hex = (valor: unknown): valor is string => typeof valor === 'string' && PADRAO_HEX.test(valor);
/** Membro de lista fechada a partir de dado cru (igual a `dispositivo`/`vazado`): o `as` fica contido na guarda. */
const enumValido = <T extends string>(v: unknown, valores: readonly T[]): v is T =>
  typeof v === 'string' && valores.includes(v as T);

/** `cores`: forma, hex, quatro manchas e coerência com a paleta nomeada (em `custom` as cores são livres). */
function validarCoresDinamico(cores: unknown, paleta: PaletaDinamico): string | null {
  if (!objeto(cores)) return 'dinamico: cores precisa ser objeto {fundo, manchas}.';
  const erroCampos = erroDeCampoDesconhecido(cores, ['fundo', 'manchas'], 'dinamico.cores');
  if (erroCampos) return erroCampos;
  const { fundo, manchas } = cores;
  if (!hex(fundo)) return 'dinamico.cores.fundo precisa ser cor #rrggbb.';
  if (!Array.isArray(manchas) || manchas.length !== 4 || !manchas.every(hex))
    return 'dinamico.cores.manchas precisa ter 4 cores #rrggbb.';
  if (paleta === 'custom') return null;
  // Paleta nomeada: as cores são derivadas; uma cópia divergente seria um dado que o arquivo não consegue explicar.
  const esperado = coresDaPaleta(paleta);
  const igual =
    fundo.toLowerCase() === esperado.fundo && manchas.every((cor, i) => cor.toLowerCase() === esperado.manchas[i]);
  if (!igual) return `dinamico: cores divergem da paleta "${paleta}"; use paleta "custom" para cores próprias.`;
  return null;
}

/**
 * Valida o dado CRU do arquivo ou o dado completo em memória; campos ausentes passam
 * (têm padrão), exceto `cores` na paleta `custom`. Devolve o primeiro erro.
 */
export function validarDadosDinamico(valor: unknown): string | null {
  if (!objeto(valor)) return 'dinamico precisa ser objeto.';
  const d = valor;
  const desconhecido = erroDeCampoDesconhecido(d, CAMPOS, 'dinamico');
  if (desconhecido) return desconhecido;
  if (
    d.constelacoes !== undefined &&
    (!Array.isArray(d.constelacoes) ||
      d.constelacoes.some((id) => !enumValido(id, IDS_CONSTELACOES)) ||
      new Set(d.constelacoes).size !== d.constelacoes.length)
  )
    return 'dinamico: escolha constelações válidas sem repetições.';
  if (d.voo !== undefined && !enumValido(d.voo, VOOS)) return 'dinamico: voo inválido.';
  if (d.estilo !== undefined && !enumValido(d.estilo, ESTILOS_DINAMICO))
    return `dinamico: estilo inválido ("${String(d.estilo)}").`;
  if (d.fotoCeleste !== undefined && !enumValido(d.fotoCeleste, FOTOS_CELESTES))
    return 'dinamico: foto celeste inválida.';
  if (d.paleta !== undefined && !enumValido(d.paleta, PALETAS_DINAMICO))
    return `dinamico: paleta inválida ("${String(d.paleta)}").`;
  const paleta: PaletaDinamico = enumValido(d.paleta, PALETAS_DINAMICO) ? d.paleta : PADROES_DINAMICO.paleta;
  if (d.cores !== undefined) {
    const erroCores = validarCoresDinamico(d.cores, paleta);
    if (erroCores) return erroCores;
  } else if (paleta === 'custom') {
    return 'dinamico: a paleta "custom" exige cores.';
  }
  const L = LIMITES_DINAMICO;
  if (d.velocidade !== undefined && !numeroEm(d.velocidade, L.velocidadeMin, L.velocidadeMax))
    return `dinamico: velocidade precisa ser número de ${L.velocidadeMin} a ${L.velocidadeMax}.`;
  if (d.animarSemFoco !== undefined && typeof d.animarSemFoco !== 'boolean')
    return 'dinamico: animarSemFoco precisa ser booleano.';
  if (d.animacao !== undefined && typeof d.animacao !== 'boolean') return 'dinamico: animacao precisa ser booleano.';
  if (d.suavidade !== undefined && !numeroEm(d.suavidade, L.suavidadeMin, L.suavidadeMax))
    return `dinamico: suavidade precisa ser número de ${L.suavidadeMin} a ${L.suavidadeMax}.`;
  if (d.grao !== undefined && !numeroEm(d.grao, L.graoMin, L.graoMax))
    return `dinamico: grao precisa ser número de ${L.graoMin} a ${L.graoMax}.`;
  for (const campo of ['titulo', 'subtitulo'] as const) {
    const v = d[campo];
    if (v === undefined) continue;
    if (typeof v !== 'string') return `dinamico: ${campo} precisa ser texto.`;
    if (Array.from(v).length > L[campo]) return `dinamico: ${campo} pode ter no máximo ${L[campo]} caracteres.`;
  }
  if (d.alinhamento !== undefined && !enumValido(d.alinhamento, ALINHAMENTOS_DINAMICO))
    return `dinamico: alinhamento inválido ("${String(d.alinhamento)}").`;
  if (d.alinhamentoVertical !== undefined && !enumValido(d.alinhamentoVertical, ALINHAMENTOS_VERTICAIS_DINAMICO))
    return `dinamico: alinhamentoVertical inválido ("${String(d.alinhamentoVertical)}").`;
  if (d.escalaTitulo !== undefined && !numeroEm(d.escalaTitulo, 0.5, 3))
    return 'dinamico.escalaTitulo precisa estar entre 0,5 e 3.';
  if (d.escalaSubtitulo !== undefined && !numeroEm(d.escalaSubtitulo, 0.5, 3))
    return 'dinamico.escalaSubtitulo precisa estar entre 0,5 e 3.';
  if (d.tituloVisivel !== undefined && typeof d.tituloVisivel !== 'boolean')
    return 'dinamico.tituloVisivel precisa ser booleano.';
  if (d.subtituloVisivel !== undefined && typeof d.subtituloVisivel !== 'boolean')
    return 'dinamico.subtituloVisivel precisa ser booleano.';
  if (d.corTexto !== undefined && !hex(d.corTexto)) return 'dinamico: corTexto precisa ser cor #rrggbb.';
  if (d.tela !== undefined) {
    if (!objeto(d.tela)) return 'dinamico: tela precisa ser objeto.';
    const erroTela = erroDeCampoDesconhecido(d.tela, ['modo', 'rotulos'], 'dinamico.tela');
    if (erroTela) return erroTela;
    if (d.tela.modo !== undefined && !enumValido(d.tela.modo, MODOS_TELA_DINAMICO))
      return `dinamico.tela.modo inválido ("${String(d.tela.modo)}").`;
    if (d.tela.rotulos !== undefined && typeof d.tela.rotulos !== 'boolean')
      return 'dinamico.tela.rotulos precisa ser booleano.';
  }
  return null;
}

/** Escrita: tira o que repete o padrão e as `cores` derivadas. Não altera a entrada. */
export function tirarPadroesDinamico(dados: Record<string, unknown>): Record<string, unknown> {
  const saida: Record<string, unknown> = { ...dados };
  const P = PADROES_DINAMICO;
  if (saida.estilo === P.estilo) delete saida.estilo;
  if (saida.paleta === P.paleta) delete saida.paleta;
  if (saida.paleta !== 'custom') delete saida.cores;
  if (saida.velocidade === P.velocidade) delete saida.velocidade;
  if (saida.animarSemFoco === P.animarSemFoco) delete saida.animarSemFoco;
  if (saida.animacao === P.animacao) delete saida.animacao;
  if (saida.suavidade === P.suavidade) delete saida.suavidade;
  if (saida.grao === P.grao) delete saida.grao;
  if (saida.titulo === P.titulo) delete saida.titulo;
  if (saida.subtitulo === P.subtitulo) delete saida.subtitulo;
  if (saida.alinhamento === P.alinhamento) delete saida.alinhamento;
  if (saida.alinhamentoVertical === P.alinhamentoVertical) delete saida.alinhamentoVertical;
  if (saida.escalaTitulo === P.escalaTitulo) delete saida.escalaTitulo;
  if (saida.escalaSubtitulo === P.escalaSubtitulo) delete saida.escalaSubtitulo;
  if (saida.tituloVisivel === P.tituloVisivel) delete saida.tituloVisivel;
  if (saida.subtituloVisivel === P.subtituloVisivel) delete saida.subtituloVisivel;
  if (objeto(saida.tela)) {
    const tela: Record<string, unknown> = { ...saida.tela };
    if (tela.modo === P.modoTela) delete tela.modo;
    if (tela.rotulos === P.rotulos) delete tela.rotulos;
    if (Object.keys(tela).length) saida.tela = tela;
    else delete saida.tela;
  }
  return saida;
}
