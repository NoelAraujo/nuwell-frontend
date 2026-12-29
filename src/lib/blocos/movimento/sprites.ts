/**
 * Registro único de corpos do bloco `movimento` (vetores clássicos + 24 recortes
 * realistas em `public/assets/movimento/`). Fonte única de verdade para proporção,
 * apoio no chão, orientação pela tangente e agrupamento no Estúdio de Blocos.
 */
export type GrupoCorpoMovimento = 'parabola' | 'aero' | 'veiculos' | 'animais' | 'classicos';

export interface SpriteMovimento {
  arquivo: string;
  largura: number;
  altura: number;
  /** Distância do centro do sprite até a base que toca o solo/rampa (viewBox 960×540). */
  apoio: number;
  /** Quando true, acompanha a tangente da velocidade em trajetórias curvas. */
  orientado?: boolean;
  /** Rotação fixa em graus para sprites originalmente verticais (ex.: barata vista de cima). */
  rotBase?: number;
  /** Quando true, gira proporcionalmente à distância percorrida (bolas). */
  gira?: boolean;
  /** Atribuição opcional do recorte para tooltip SVG. */
  credito?: string;
  grupo: Exclude<GrupoCorpoMovimento, 'classicos'>;
}

export const CORPOS_VETOR_MOVIMENTO = [
  'esfera',
  'bola',
  'carrinho',
  'barata',
  'foguete',
  'caixa',
  'satelite',
  'disco',
] as const;

export type CorpoVetorMovimento = (typeof CORPOS_VETOR_MOVIMENTO)[number];

export const CORPOS_REALISTAS_MOVIMENTO = [
  'basquete',
  'futebol',
  'golfinho',
  'aguia',
  'satelite-real',
  'falcon9',
  'aviao',
  'helicoptero',
  'maria-fumaca',
  'trem-bala',
  'formula1',
  'esportivo',
  'van',
  'moto',
  'bicicleta',
  'skate',
  'navio',
  'caixa-carga',
  'guepardo',
  'zebra',
  'cavalo',
  'capivara',
  'tartaruga',
  'barata-real',
] as const;

export type CorpoRealistaMovimento = (typeof CORPOS_REALISTAS_MOVIMENTO)[number];

const APOIO_VETOR: Readonly<Record<CorpoVetorMovimento, number>> = {
  esfera: 20,
  bola: 20,
  carrinho: 20,
  barata: 19,
  foguete: 12,
  caixa: 20,
  satelite: 44,
  disco: 10,
};

const ORIENTADOS_VETOR = new Set<string>(['foguete', 'satelite']);

function sprite(
  arquivo: string,
  nw: number,
  nh: number,
  largura: number,
  grupo: Exclude<GrupoCorpoMovimento, 'classicos'>,
  opcoes: { orientado?: boolean; rotBase?: number; gira?: boolean; apoio?: number; credito?: string } = {},
): SpriteMovimento {
  const altura = Number(((largura * nh) / nw).toFixed(1));
  const visAltura = opcoes.rotBase === 90 ? largura : altura;
  return {
    arquivo,
    largura,
    altura,
    apoio: opcoes.apoio ?? Math.round(visAltura / 2),
    orientado: opcoes.orientado,
    rotBase: opcoes.rotBase,
    gira: opcoes.gira,
    credito: opcoes.credito,
    grupo,
  };
}

export const SPRITES_MOVIMENTO: Readonly<Record<CorpoRealistaMovimento, SpriteMovimento>> = {
  // Esporte & Voo
  basquete: sprite('basquete.png', 504, 501, 44, 'parabola', { gira: true }),
  futebol: sprite('futebol.png', 520, 514, 44, 'parabola', { gira: true }),
  golfinho: sprite('golfinho.png', 510, 189, 102, 'parabola', { orientado: true }),
  aguia: sprite('aguia.png', 395, 300, 88, 'parabola'),
  // Aeroespacial & Órbita
  'satelite-real': sprite('satelite-real.png', 497, 319, 86, 'aero'),
  falcon9: sprite('falcon9.png', 520, 40, 134, 'aero', { orientado: true, apoio: 12 }),
  aviao: sprite('aviao.png', 512, 171, 126, 'aero', { orientado: true }),
  helicoptero: sprite('helicoptero.png', 520, 221, 98, 'aero'),
  // Trens, Veículos & Cargas
  'maria-fumaca': sprite('maria-fumaca.png', 520, 259, 114, 'veiculos'),
  'trem-bala': sprite('trem-bala.png', 520, 118, 134, 'veiculos'),
  formula1: sprite('formula1.png', 520, 116, 126, 'veiculos'),
  esportivo: sprite('esportivo.png', 520, 154, 114, 'veiculos'),
  van: sprite('van.png', 520, 232, 104, 'veiculos'),
  moto: sprite('moto.png', 485, 253, 102, 'veiculos'),
  bicicleta: sprite('bicicleta.png', 520, 389, 82, 'veiculos'),
  skate: sprite('skate.png', 512, 293, 86, 'veiculos'),
  navio: sprite('navio.png', 326, 191, 98, 'veiculos'),
  'caixa-carga': sprite('caixa-carga.png', 325, 233, 62, 'veiculos'),
  // Animais Realistas
  guepardo: sprite('guepardo.png', 520, 197, 112, 'animais'),
  zebra: sprite('zebra.png', 508, 366, 92, 'animais'),
  cavalo: sprite('cavalo.png', 520, 488, 78, 'animais'),
  capivara: sprite('capivara.png', 265, 274, 70, 'animais'),
  tartaruga: sprite('tartaruga.png', 427, 211, 86, 'animais'),
  'barata-real': sprite('barata-real.png', 265, 519, 44, 'animais', { rotBase: 90, apoio: 22 }),
};

export const GRUPOS_CORPOS_MOVIMENTO: readonly [GrupoCorpoMovimento, readonly string[]][] = [
  ['parabola', CORPOS_REALISTAS_MOVIMENTO.filter((id) => SPRITES_MOVIMENTO[id].grupo === 'parabola')],
  ['aero', CORPOS_REALISTAS_MOVIMENTO.filter((id) => SPRITES_MOVIMENTO[id].grupo === 'aero')],
  ['veiculos', CORPOS_REALISTAS_MOVIMENTO.filter((id) => SPRITES_MOVIMENTO[id].grupo === 'veiculos')],
  ['animais', CORPOS_REALISTAS_MOVIMENTO.filter((id) => SPRITES_MOVIMENTO[id].grupo === 'animais')],
  ['classicos', CORPOS_VETOR_MOVIMENTO],
];

export function spriteDoCorpo(tipo: string): SpriteMovimento | null {
  return (SPRITES_MOVIMENTO as Record<string, SpriteMovimento | undefined>)[tipo] ?? null;
}

export function apoioDoCorpo(tipo: string): number {
  const sp = spriteDoCorpo(tipo);
  if (sp) return sp.apoio;
  return (APOIO_VETOR as Record<string, number | undefined>)[tipo] ?? 20;
}

export function corpoEhOrientado(tipo: string): boolean {
  const sp = spriteDoCorpo(tipo);
  return sp ? Boolean(sp.orientado) : ORIENTADOS_VETOR.has(tipo);
}
