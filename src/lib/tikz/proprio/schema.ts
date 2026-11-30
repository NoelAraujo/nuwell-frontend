/** JSON Schema Draft 2020-12 correspondente ao contrato de modelo.ts. */
import { LIMITES_FIGURA } from './modelo.ts';

export const ESQUEMA_FIGURA_MODELO = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://nuwell.app/schemas/figura-modelo-v1.json',
  title: 'Modelo de figura TikZ Nuwell',
  type: 'object',
  additionalProperties: false,
  required: ['versao', 'unidade', 'dimensao', 'camera', 'elementos'],
  properties: {
    versao: { const: 1 },
    unidade: { const: 'cm' },
    dimensao: { enum: [2, 3] },
    camera: {
      type: 'object',
      additionalProperties: false,
      required: ['posicao', 'alvo', 'cima'],
      properties: {
        posicao: { $ref: '#/$defs/vetor' },
        alvo: { $ref: '#/$defs/vetor' },
        cima: { $ref: '#/$defs/vetor' },
      },
    },
    elementos: {
      type: 'array',
      maxItems: LIMITES_FIGURA.elementos,
      items: {
        oneOf: [
          { $ref: '#/$defs/traco' },
          { $ref: '#/$defs/texto' },
          { $ref: '#/$defs/ponto' },
          { $ref: '#/$defs/esfera' },
        ],
      },
    },
    avisos: { type: 'array', maxItems: LIMITES_FIGURA.avisos, items: { $ref: '#/$defs/aviso' } },
  },
  $defs: {
    vetor: {
      type: 'array',
      minItems: 3,
      maxItems: 3,
      items: { type: 'number', minimum: -LIMITES_FIGURA.coordenada, maximum: LIMITES_FIGURA.coordenada },
    },
    estilo: {
      type: 'object',
      additionalProperties: false,
      required: ['papel'],
      properties: {
        papel: { enum: ['tinta', 'cinza', 'vermelho', 'laranja', 'amarelo', 'verde', 'ciano', 'azul', 'roxo', 'rosa'] },
        cor: { anyOf: [{ type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }, { type: 'null' }] },
      },
    },
    base: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', minLength: 1, maxLength: 100 },
        nome: { type: 'string', maxLength: 120 },
        origem: {
          anyOf: [
            {
              type: 'array',
              minItems: 2,
              maxItems: 2,
              items: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
            },
            { type: 'null' },
          ],
        },
        oculto: { type: 'boolean' },
        desloc: { $ref: '#/$defs/vetor' },
      },
    },
    traco: {
      allOf: [
        { $ref: '#/$defs/base' },
        {
          type: 'object',
          additionalProperties: false,
          required: [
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
          properties: {
            tipo: { const: 'traco' },
            papel: { $ref: '#/$defs/estilo/properties/papel' },
            cor: { $ref: '#/$defs/estilo/properties/cor' },
            trechos: {
              type: 'array',
              minItems: 1,
              maxItems: LIMITES_FIGURA.trechosPorTraco,
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['pontos', 'fechado'],
                properties: {
                  pontos: {
                    type: 'array',
                    minItems: 2,
                    maxItems: LIMITES_FIGURA.pontosPorTrecho,
                    items: { $ref: '#/$defs/vetor' },
                  },
                  fechado: { type: 'boolean' },
                },
              },
            },
            traco: { type: 'boolean' },
            peso: { enum: [0, 1, 2, 3] },
            tracejado: { enum: ['solido', 'tracejado', 'pontilhado'] },
            setaInicio: { type: 'boolean' },
            setaFim: { type: 'boolean' },
            preenchimento: { anyOf: [{ $ref: '#/$defs/estilo' }, { type: 'null' }] },
            opacidade: { type: 'number', minimum: 0, maximum: 1 },
            id: { $ref: '#/$defs/base/properties/id' },
            nome: { $ref: '#/$defs/base/properties/nome' },
            origem: { $ref: '#/$defs/base/properties/origem' },
            oculto: { type: 'boolean' },
            desloc: { $ref: '#/$defs/vetor' },
          },
        },
      ],
    },
    texto: {
      allOf: [
        { $ref: '#/$defs/base' },
        {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'tipo', 'papel', 'pos', 'tex', 'escala'],
          properties: {
            id: { $ref: '#/$defs/base/properties/id' },
            nome: { $ref: '#/$defs/base/properties/nome' },
            origem: { $ref: '#/$defs/base/properties/origem' },
            tipo: { const: 'texto' },
            papel: { $ref: '#/$defs/estilo/properties/papel' },
            cor: { $ref: '#/$defs/estilo/properties/cor' },
            pos: { $ref: '#/$defs/vetor' },
            tex: { type: 'string', minLength: 1, maxLength: LIMITES_FIGURA.caracteresTexto },
            escala: { type: 'number', minimum: 0.01, maximum: LIMITES_FIGURA.escala },
            oculto: { type: 'boolean' },
            desloc: { $ref: '#/$defs/vetor' },
          },
        },
      ],
    },
    ponto: {
      allOf: [
        { $ref: '#/$defs/base' },
        {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'tipo', 'papel', 'pos', 'tamanho'],
          properties: {
            id: { $ref: '#/$defs/base/properties/id' },
            nome: { $ref: '#/$defs/base/properties/nome' },
            origem: { $ref: '#/$defs/base/properties/origem' },
            tipo: { const: 'ponto' },
            papel: { $ref: '#/$defs/estilo/properties/papel' },
            cor: { $ref: '#/$defs/estilo/properties/cor' },
            pos: { $ref: '#/$defs/vetor' },
            tamanho: { type: 'number', minimum: 0.01, maximum: 100 },
            oculto: { type: 'boolean' },
            desloc: { $ref: '#/$defs/vetor' },
          },
        },
      ],
    },
    esfera: {
      allOf: [
        { $ref: '#/$defs/base' },
        {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'tipo', 'papel', 'centro', 'raio', 'opacidade'],
          properties: {
            id: { $ref: '#/$defs/base/properties/id' },
            nome: { $ref: '#/$defs/base/properties/nome' },
            origem: { $ref: '#/$defs/base/properties/origem' },
            tipo: { const: 'esfera' },
            papel: { $ref: '#/$defs/estilo/properties/papel' },
            cor: { $ref: '#/$defs/estilo/properties/cor' },
            centro: { $ref: '#/$defs/vetor' },
            raio: { type: 'number', minimum: 0.000001, maximum: LIMITES_FIGURA.raio },
            opacidade: { type: 'number', minimum: 0, maximum: 1 },
            oculto: { type: 'boolean' },
            desloc: { $ref: '#/$defs/vetor' },
          },
        },
      ],
    },
    aviso: {
      type: 'object',
      additionalProperties: false,
      required: ['codigo', 'mensagem'],
      properties: {
        codigo: { type: 'string', minLength: 1, maxLength: 100 },
        mensagem: { type: 'string', minLength: 1, maxLength: 500 },
      },
    },
  },
} as const;
