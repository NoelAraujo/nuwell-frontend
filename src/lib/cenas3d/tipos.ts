export const DISCIPLINAS = [
  'fisica',
  'campos',
  'quimica',
  'processos',
  'mecanica',
  'eletrica',
  'optica',
  'eletronica',
  'computacao',
  'matematica',
  'formas',
] as const;
export type IdDisciplina = (typeof DISCIPLINAS)[number];

export type ValorParametro = number | string | boolean;
export type Valores = Record<string, ValorParametro>;

export interface ParametroPeca {
  key: string;
  label: string;
  value: ValorParametro;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: [id: string, texto: string][];
  /** Texto longo (código): o campo abre com esta quantidade de linhas. */
  lines?: number;
  /** O texto é um desenho em TikZ, lido antes de a cena ser montada (./tikz.js). */
  linguagem?: 'tikz';
  when?: (valores: Valores) => boolean;
}
export interface DefinicaoPeca {
  id: string;
  name: string;
  words?: string;
  icon: string;
  params?: ParametroPeca[];
  /** O que a peça baixa antes de ser construída; null quando já está tudo aqui. */
  prepare?: (valores: Valores) => Promise<unknown> | null;
  /** Só na eletrônica: terminais e elementos da peça (circuits/CONTRATO.md). */
  circuit?: (valores: Valores, objeto?: unknown) => unknown;
  /** `recebido`: a luz que chegou (óptica) ou o estado elétrico da peça (circuits/CONTRATO.md). */
  readings?: (valores: Valores, recebido?: unknown) => [rotulo: string, valor: string][];
  model?: string | ((valores: Valores) => string);
  color?: string;
  size?: number;
  locked?: boolean;
}
export interface Disciplina {
  id: IdDisciplina;
  name: string;
  icon: string;
  groups: { name: string; parts: DefinicaoPeca[] }[];
  scenes: DefinicaoCena[];
}
export interface DefinicaoCena {
  id: string;
  name: string;
  hint?: string;
  build: (ferramentas: never) => void;
}

/** Objeto no formato do motor. `y` cresce para a frente (inverso da montagem); 80 é o tamanho 1:1. */
export interface ObjetoCena {
  id: string;
  fixture: string;
  name: string;
  color: string;
  x: number;
  y: number;
  lift: number;
  size3: number;
  turn: number;
  lean: number;
  /** Tombo lateral, em graus. */
  bank?: number;
  /** Gira sozinha em torno do próprio eixo. */
  spin?: boolean;
  params: Valores;
  hidden?: boolean;
  locked?: boolean;
  /** Só nas camadas: desenho 2D sobre a folha (./desenho.js). */
  desenho?: ItemDesenho[];
  /** Só nas camadas: endereço da imagem de fundo, já pronta em ./imagens.js. */
  imagem?: string;
}
export const EFEITOS_DE_FLUXO = [
  'caminho',
  'cachoeira',
  'chuva',
  'bolhas',
  'brasas',
  'cometas',
  'vortice',
  'particulas',
  'pulsos',
] as const;
export type EfeitoDeFluxo = (typeof EFEITOS_DE_FLUXO)[number];
/** Item do desenho de uma camada, em uma folha de 400 × 400 (y para baixo). */
export interface ItemDesenho {
  tipo: 'retangulo' | 'elipse' | 'triangulo' | 'traco' | 'texto';
  x: number;
  y: number;
  w: number;
  h: number;
  cor: string;
  texto?: string;
  /** Traço à mão livre: x0, y0, x1, y1… em fração da caixa (0 a 1). */
  pontos?: number[];
  /** 0 a 100; 100 quando ausente. */
  opacidade?: number;
  /** Contorno orgânico, 0 a 100. */
  organico?: number;
  /** Desfoque, 0 a 20. */
  suave?: number;
}
export interface AncoraCena {
  object: string;
  /** Em unidades da peça ÷ 80. */
  point: [number, number, number];
}
export type MarcaCena =
  | {
      id: string;
      type: 'pin';
      text: string;
      anchors: AncoraCena[];
      dx: number;
      dy: number;
      color: string;
      steps?: number[];
    }
  | { id: string; type: 'beam'; color: string; animate: boolean; anchors: AncoraCena[] }
  | ({ id: string; type: 'flow'; color: string; anchors: AncoraCena[] } & Fluxo);
/** Movimento entre duas peças, da primeira âncora para a segunda. */
export interface Fluxo {
  efeito: EfeitoDeFluxo;
  /** Largura do jorro, em unidades da cena. */
  largura: number;
  /** 10 a 150. */
  densidade: number;
  /** 1 a 10. */
  velocidade: number;
  idaEVolta: boolean;
}
export interface EtapaMotor {
  name: string;
  /** Vista de ./vista.js para uma camada: [0, giro, inclinação, zoom, 0, 0, panX, panY]. */
  values: number[];
  params?: Record<string, Valores>;
  note?: string;
  badge?: string;
  phase?: 'in' | 'out';
  focus?: string[];
}
/** O que o motor desenha. Montado por ./montagem.ts a partir do bloco ou do catálogo. */
export interface CenaMotor {
  objetos: ObjetoCena[];
  marcas: MarcaCena[];
  etapas: EtapaMotor[];
  /** Cena apoiada em mesa: o giro mantém o horizonte nivelado. */
  horizonteFixo: boolean;
}

/** Montagem própria do professor, no formato salvo em deck.ndjson. Mesmos eixos do catálogo (y para o fundo). */
export interface PecaMontagem {
  id: string;
  peca: string;
  nome?: string;
  cor?: string;
  x: number;
  y: number;
  altura?: number;
  tamanho?: number;
  giro?: number;
  /** Tombo para a frente e para o lado, em graus. */
  inclinaX?: number;
  inclinaY?: number;
  girando?: boolean;
  oculta?: boolean;
  travada?: boolean;
  params?: Valores;
  desenho?: ItemDesenho[];
  /** Arquivo em `imagens/` do projeto. */
  imagem?: string;
}
export interface AncoraMontagem {
  peca: string;
  ponto: [number, number, number];
}
export type MarcaMontagem =
  | { tipo: 'pin'; texto: string; ancoras: AncoraMontagem[]; dx: number; dy: number; cor: string; etapas?: number[] }
  | { tipo: 'feixe'; ancoras: AncoraMontagem[]; cor: string; animado: boolean }
  | ({ tipo: 'fluxo'; ancoras: AncoraMontagem[]; cor: string } & Fluxo);
export interface EtapaMontagem {
  nome: string;
  vista: { giro: number; inclinacao: number; zoom: number; panX?: number; panY?: number; lateral?: number };
  params?: Record<string, Valores>;
  nota?: string;
  destaque?: string;
  fase?: 'in' | 'out';
  foco?: string[];
}
export interface MontagemCena {
  pecas: PecaMontagem[];
  marcas: MarcaMontagem[];
  etapas: EtapaMontagem[];
}

/** Resumo de uma cena pronta: basta para menus, contagem de etapas e textos alternativos. */
export interface ResumoCena {
  id: string;
  nome: string;
  dica: string;
  disciplina: IdDisciplina;
  etapas: string[];
}
