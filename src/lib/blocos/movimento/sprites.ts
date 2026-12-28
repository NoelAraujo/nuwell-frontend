/**
 * Metadados dos corpos realistas (PNGs transparentes em `public/assets/movimento/`).
 * Origem e licença de cada imagem: docs/IMAGENS-MOVIMENTO.md.
 * Fonte única de verdade para proporção, apoio no chão e orientação na trajetória.
 */
export interface SpriteMovimento {
  arquivo: string;
  largura: number;
  altura: number;
  /** Distância do centro do sprite até a base que toca o solo/rampa (em unidades do viewBox 960×540). */
  apoio: number;
  /** Quando true, o sprite acompanha a tangente da velocidade em trajetórias curvas. */
  orientado?: boolean;
  /** Rotação fixa em graus para sprites originalmente verticais (ex.: barata vista de cima). */
  rotBase?: number;
  /** Quando true, gira proporcionalmente à distância percorrida (bolas). */
  gira?: boolean;
  /** Autor e licença, quando a licença exige crédito; aparece ao passar o mouse e vai junto na exportação. */
  credito?: string;
}

export const CORPOS_REALISTAS_MOVIMENTO = [
  'basquete',
  'futebol',
  'golfinho',
  'aguia',
  'satelite-real',
  'falcon9',
  'helicoptero',
  'caixa-carga',
  'skate',
  'bicicleta',
  'van',
  'tartaruga',
  'maria-fumaca',
  'trem-bala',
  'formula1',
  'esportivo',
  'moto',
  'aviao',
  'navio',
  'guepardo',
  'zebra',
  'cavalo',
  'capivara',
  'barata-real',
] as const;

export type CorpoRealistaMovimento = (typeof CORPOS_REALISTAS_MOVIMENTO)[number];

function sprite(
  arquivo: string,
  nw: number,
  nh: number,
  largura: number,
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
  };
}

export const SPRITES_MOVIMENTO: Readonly<Record<CorpoRealistaMovimento, SpriteMovimento>> = {
  // Parábola / Esporte / Voo
  basquete: sprite('basquete.png', 520, 520, 44, { gira: true }),
  futebol: sprite('futebol.png', 520, 520, 44, { gira: true }),
  golfinho: sprite('golfinho.png', 520, 335, 102, { orientado: true }),
  aguia: sprite('aguia.png', 509, 514, 92),
  // Circular / Aeroespacial
  'satelite-real': sprite('satelite-real.png', 520, 217, 118),
  falcon9: sprite('falcon9.png', 520, 40, 134, { orientado: true, apoio: 12 }),
  helicoptero: sprite('helicoptero.png', 520, 296, 104),
  // Plano inclinado / Rampas
  'caixa-carga': sprite('caixa-carga.png', 520, 408, 66),
  skate: sprite('skate.png', 520, 138, 92),
  bicicleta: sprite('bicicleta.png', 520, 328, 88),
  van: sprite('van.png', 520, 232, 104),
  tartaruga: sprite('tartaruga.png', 427, 211, 86, {
    credito: 'Tartaruga: mossi889, CC BY 3.0, via Wikimedia Commons',
  }),
  // MRU / MRUV — Trens, Veículos & Animais
  'maria-fumaca': sprite('maria-fumaca.png', 520, 259, 114),
  'trem-bala': sprite('trem-bala.png', 520, 118, 134),
  formula1: sprite('formula1.png', 520, 116, 126),
  esportivo: sprite('esportivo.png', 520, 154, 114),
  moto: sprite('moto.png', 520, 298, 98),
  aviao: sprite('aviao.png', 520, 166, 132, { orientado: true }),
  navio: sprite('navio.png', 520, 166, 132),
  guepardo: sprite('guepardo.png', 520, 197, 112),
  zebra: sprite('zebra.png', 508, 366, 92, { credito: 'Zebra: mossi889, CC BY 3.0, via Wikimedia Commons' }),
  cavalo: sprite('cavalo.png', 517, 364, 96),
  capivara: sprite('capivara.png', 518, 294, 84),
  'barata-real': sprite('barata-real.png', 265, 519, 44, {
    rotBase: 90,
    apoio: 22,
    credito: 'Barata: Didier Descouens, CC BY-SA 3.0, via Wikimedia Commons (fundo removido)',
  }),
};

export function spriteDoCorpo(tipo: string): SpriteMovimento | null {
  return (SPRITES_MOVIMENTO as Record<string, SpriteMovimento | undefined>)[tipo] ?? null;
}
