import {
  CAMPOS_DO_FUNDO_DINAMICO,
  ALINHAMENTOS_DINAMICO,
  ALINHAMENTOS_VERTICAIS_DINAMICO,
  ESTILOS_DINAMICO,
  LIMITES_DINAMICO as L,
  MODOS_TELA_DINAMICO,
  PADRAO_HEX,
  PALETAS_DINAMICO,
  IDS_CONSTELACOES,
  FOTOS_CELESTES,
  VOOS,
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
    constelacoes: { type: 'array', items: { enum: [...IDS_CONSTELACOES] }, uniqueItems: true },
    fotoCeleste: { enum: [...FOTOS_CELESTES] },
    voo: { enum: [...VOOS] },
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
    animarSemFoco: { type: 'boolean' },
    suavidade: numero(L.suavidadeMin, L.suavidadeMax),
    grao: numero(L.graoMin, L.graoMax),
    titulo: { type: 'string', maxLength: L.titulo },
    subtitulo: { type: 'string', maxLength: L.subtitulo },
    alinhamento: { enum: [...ALINHAMENTOS_DINAMICO] },
    alinhamentoVertical: { enum: [...ALINHAMENTOS_VERTICAIS_DINAMICO] },
    escalaTitulo: numero(L.escalaMin, L.escalaMax),
    escalaSubtitulo: numero(L.escalaMin, L.escalaMax),
    tituloVisivel: { type: 'boolean' },
    subtituloVisivel: { type: 'boolean' },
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

/** `slide.fundo.dinamico`: os campos visuais do bloco, com a mesma regra da paleta `custom`. */
export const ESQUEMA_FUNDO_DINAMICO = {
  ...ESQUEMA_DADOS_DINAMICO,
  properties: Object.fromEntries(
    CAMPOS_DO_FUNDO_DINAMICO.map((campo) => [campo, ESQUEMA_DADOS_DINAMICO.properties[campo]]),
  ),
};
