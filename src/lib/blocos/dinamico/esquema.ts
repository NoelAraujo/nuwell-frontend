import {
  ALINHAMENTOS_DINAMICO,
  ESTILOS_DINAMICO,
  LIMITES_DINAMICO as L,
  MODOS_TELA_DINAMICO,
  PADRAO_HEX,
  PALETAS_DINAMICO,
} from './modelo.ts';

/** Compartilhado com o codec: o formato de cor tem um único dono. */
const cor = { type: 'string', pattern: PADRAO_HEX.source };
const numero = (minimum: number, maximum: number) => ({ type: 'number', minimum, maximum });

/**
 * Campos omitidos são completados pelo codec. Paleta nomeada: `cores` é derivado e não vai ao arquivo;
 * a paleta `custom` exige `cores`. Estado transitório (quadro, pausa) não existe aqui.
 */
export const ESQUEMA_DADOS_DINAMICO = {
  type: 'object',
  additionalProperties: false,
  properties: {
    estilo: { enum: [...ESTILOS_DINAMICO] },
    paleta: { enum: [...PALETAS_DINAMICO] },
    cores: {
      type: 'object',
      additionalProperties: false,
      required: ['fundo', 'manchas'],
      properties: { fundo: cor, manchas: { type: 'array', items: cor, minItems: 4, maxItems: 4 } },
    },
    velocidade: numero(L.velocidadeMin, L.velocidadeMax),
    animacao: { type: 'boolean' },
    suavidade: numero(L.suavidadeMin, L.suavidadeMax),
    grao: numero(L.graoMin, L.graoMax),
    titulo: { type: 'string', maxLength: L.titulo },
    subtitulo: { type: 'string', maxLength: L.subtitulo },
    alinhamento: { enum: [...ALINHAMENTOS_DINAMICO] },
    corTexto: cor,
    tela: {
      type: 'object',
      additionalProperties: false,
      properties: { modo: { enum: [...MODOS_TELA_DINAMICO] }, rotulos: { type: 'boolean' } },
    },
  },
  if: { properties: { paleta: { const: 'custom' } }, required: ['paleta'] },
  then: { required: ['cores'] },
} as const;
