/** Aparência da caixa (o destaque do Beamer), independente da variação normal/alerta/exemplo. */
export const VISUAIS_CAIXA = [
  'moldura',
  'sublinhado',
  'sombra',
  'faixa',
  'cantoneiras',
  'tonal',
  'capsula',
  'elevada',
  'regua',
] as const;
export type VisualCaixa = (typeof VISUAIS_CAIXA)[number];

/** Título cortando a moldura. Ausente no arquivo = este. */
export const VISUAL_PADRAO_CAIXA: VisualCaixa = 'moldura';

export const ehVisualCaixa = (valor: unknown): valor is VisualCaixa => VISUAIS_CAIXA.includes(valor as VisualCaixa);
