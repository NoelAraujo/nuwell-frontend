import {
  DISPOSITIVOS_ARTIGO,
  ENTORNOS_ARTIGO,
  ESTILOS_DESTAQUE_ARTIGO,
  LIMITES_ARTIGO as L,
  PADRAO_ID_ARTIGO,
  PADRAO_IMAGEM_ARTIGO,
} from './constantes.ts';

const numero = (minimum: number, maximum: number) => ({ type: 'number', minimum, maximum });
const inteiro = (minimum: number, maximum: number) => ({ type: 'integer', minimum, maximum });

export const ESQUEMA_DADOS_ARTIGO = {
  type: 'object',
  additionalProperties: false,
  properties: {
    titulo: { type: 'string', maxLength: L.titulo },
    paginas: {
      type: 'array',
      maxItems: L.paginasMax,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'imagem'],
        properties: {
          id: { type: 'string', pattern: PADRAO_ID_ARTIGO },
          imagem: { type: 'string', maxLength: L.imagem, pattern: PADRAO_IMAGEM_ARTIGO },
          largura: numero(L.dimensaoMin, L.dimensaoMax),
          altura: numero(L.dimensaoMin, L.dimensaoMax),
          rotulo: { type: 'string', maxLength: L.rotuloPagina },
          linhas: {
            type: 'array',
            maxItems: L.linhasPorPagina,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['t', 'x', 'y', 'l', 'a'],
              properties: {
                t: { type: 'string', maxLength: L.textoLinha },
                x: numero(0, 1),
                y: numero(0, 1),
                l: numero(0, 1),
                a: numero(0, 1),
              },
            },
          },
        },
      },
    },
    destaques: {
      type: 'array',
      maxItems: L.destaquesMax,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'pagina', 'area'],
        properties: {
          id: { type: 'string', pattern: PADRAO_ID_ARTIGO },
          pagina: { type: 'string', pattern: PADRAO_ID_ARTIGO },
          ordem: inteiro(1, L.destaquesMax),
          legenda: { type: 'string', maxLength: L.legenda },
          area: {
            type: 'object',
            additionalProperties: false,
            required: ['x', 'y', 'largura', 'altura'],
            properties: {
              x: numero(0, 1),
              y: numero(0, 1),
              largura: { type: 'number', exclusiveMinimum: 0, maximum: 1 },
              altura: { type: 'number', exclusiveMinimum: 0, maximum: 1 },
            },
          },
        },
      },
    },
    estilo: { enum: [...ESTILOS_DESTAQUE_ARTIGO] },
    entorno: { enum: [...ENTORNOS_ARTIGO] },
    dispositivo: { enum: [...DISPOSITIVOS_ARTIGO] },
    zoom: numero(L.zoomMin, L.zoomMax),
    desfoque: numero(L.desfoqueMin, L.desfoqueMax),
    porEtapas: { type: 'boolean' },
    passoInicial: inteiro(0, L.destaquesMax),
  },
};
