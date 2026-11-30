import { LIMITES_TIMELINE, PADRAO_COR_TIMELINE, PADRAO_LINHA_TIMELINE } from './modelo.ts';

const extensaoImagem =
  '(?:[pP][nN][gG]|[jJ][pP][gG]|[jJ][pP][eE][gG]|[wW][eE][bB][pP]|[gG][iI][fF]|[sS][vV][gG]|[aA][vV][iI][fF])';
const arquivoImagem = `[A-Za-z0-9][A-Za-z0-9._-]*\\.${extensaoImagem}`;
const referenciaImagem = {
  type: 'string',
  pattern: `^(?:|(?:imagens/|/api/projetos/[a-z0-9][a-z0-9-]{0,59}/imagens/)${arquivoImagem})$`,
};

/** A faixa de destaque depende do número de eventos e é conferida pelo codec. */
export const ESQUEMA_DADOS_TIMELINE = {
  type: 'object',
  additionalProperties: false,
  properties: {
    visaoLinha: { enum: ['trechos', 'inteira'] },
    transicao: { enum: ['deslizar', 'corte'] },
    linha: { type: 'string', pattern: PADRAO_LINHA_TIMELINE },
    eventos: {
      type: 'array',
      items: {
        type: 'object',
        required: ['quando', 'titulo'],
        additionalProperties: false,
        properties: {
          quando: { type: 'string', minLength: 1, maxLength: LIMITES_TIMELINE.quando, pattern: '\\S' },
          titulo: { type: 'string', minLength: 1, maxLength: LIMITES_TIMELINE.titulo, pattern: '\\S' },
          texto: { type: 'string', maxLength: LIMITES_TIMELINE.texto },
          imagem: referenciaImagem,
          alt: { type: 'string', maxLength: LIMITES_TIMELINE.alt },
          valor: { type: 'number' },
        },
      },
    },
    orientacao: { enum: ['horizontal', 'vertical'] },
    escala: { enum: ['uniforme', 'proporcional'] },
    detalhe: { type: 'boolean' },
    marcador: { enum: ['circulo', 'losango'] },
    estilo: { enum: ['classico', 'cartao', 'trilho', 'capsula'] },
    cor: { type: 'string', pattern: PADRAO_COR_TIMELINE },
    destaque: { type: 'integer', minimum: 0 },
    revelacao: { enum: ['foco', 'um-a-um'] },
  },
} as const;
