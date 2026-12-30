import { ESQUEMA_DADOS_CENA3D } from '../blocos/cena3d/esquema.ts';
import { CENAS, NOMES_DAS_DISCIPLINAS } from '../cenas3d/indice.ts';
import { ESQUEMA_DADOS_GRAFOS } from '../blocos/grafos/esquema.ts';
import { ESQUEMA_DADOS_ATIVIDADE } from '../blocos/atividade/esquema.ts';
import { ESQUEMA_DADOS_FORMAS } from '../blocos/formas/esquema.ts';
import { ESQUEMA_DADOS_MOVIMENTO } from '../blocos/movimento/esquema.ts';
import { ESQUEMA_DADOS_TIMELINE } from '../blocos/timeline/esquema.ts';
import { ESQUEMA_DADOS_VIDEO } from '../blocos/video/modelo.ts';
import { ESQUEMA_DADOS_RELOGIO } from '../blocos/relogio/modelo.ts';
import { VISUAIS_CAIXA } from '../blocos/caixa/visual.ts';
import { ESQUEMA_DADOS_COMPARACAO } from '../blocos/comparacao/esquema.ts';
import { ESQUEMA_DADOS_DINAMICO, ESQUEMA_FUNDO_DINAMICO } from '../blocos/dinamico/esquema.ts';
import { ESQUEMA_DADOS_VAZADO } from '../blocos/vazado/esquema.ts';
import { ESQUEMA_DADOS_OBJETO3D } from '../blocos/objeto3d/esquema.ts';
import { ESQUEMA_DADOS_DISPOSITIVO } from '../blocos/dispositivo/esquema.ts';
import { ESQUEMA_DADOS_ARTIGO } from '../blocos/artigo/esquema.ts';
import { LAYOUTS } from '../data/layouts.ts';
import { ALINHAMENTOS_DINAMICO, coresDaPaleta, PALETAS_DINAMICO, type PaletaNomeadaDinamico } from '../blocos/dinamico/modelo.ts';
import { criarDadosObjeto3d } from '../blocos/objeto3d/modelo.ts';
import { TRANSITIONS } from '../slides/presentationMotionConfig.ts';
import { ZOOM_MAX, ZOOM_MIN } from '../zoom/zoomLimits.ts';
/** Schema compartilhável com agentes. Derivado do catálogo usado pelo codec;
 * validação semântica de IDs, referências e grade continua em validar(). */
import { CAMPOS_DO_BLOCO, FORMATO, VERSAO } from './ndjson.ts';
import { MAX_SLIDE_DIMENSION_PX } from '../presentation/slideDimensions.ts';
import { DEFAULT_TITLE_STYLE } from '../blocos/titulo/ndjson.ts';
import { LIMITES_ANOTACOES } from '../math/annotations/document.ts';
import { ESQUEMA_FIGURA_MODELO } from '../tikz/proprio/schema.ts';
const texto = { type: 'string' };
/** Cor CSS aceita em `aparencia` (igual a `validarAparencia`) ou referência harmônica. */
const COR_HARMONICA = 'var\\(--harmonia-(?:text|background|annotation|wheel)-[0-3]\\)';
const corDeAparencia = {
  type: 'string',
  pattern: `^(?:\\s*(?:#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|(?:[rR][gG][bB]|[hH][sS][lL])[aA]?\\([0-9.,%\\s]+\\))\\s*|${COR_HARMONICA})$`,
};
const corDeMarcador = {
  type: 'string',
  pattern: `^(?:#[0-9a-fA-F]{3,8}|(?:[rR][gG][bB]|[hH][sS][lL])[aA]?\\([\\s0-9.,%degDEG]+\\)|${COR_HARMONICA})$`,
};
/** Igual a `erroDasConfiguracoesDoDeck`: só o que o codec confere. */
const configuracoes = {
  type: 'object',
  properties: {
    tema: { enum: ['light', 'dark', 'system'] },
    acento: texto,
    escalaConteudo: { type: 'number', minimum: ZOOM_MIN, maximum: ZOOM_MAX },
    transicao: { enum: TRANSITIONS.map((t) => t.id) },
    velocidadeTransicao: { type: 'number' },
    animacao: { type: 'object' },
    entorno: {
      type: 'object',
      properties: { posicaoImagem: { enum: ['top-left', 'top-right', 'bottom-left', 'bottom-right'] } },
    },
    proporcao: { enum: ['tela', 'slide'] },
    cronometro: { type: 'object' },
    execucaoCodigo: { type: 'object' },
  },
  additionalProperties: true,
};
const lista = { type: 'array', items: texto };
const origem = {
  type: 'object',
  required: ['arquivo'],
  properties: { arquivo: texto, linha: { type: 'integer', minimum: 1 } },
  additionalProperties: false,
};
const titleRich = {
  oneOf: [
    texto,
    {
      type: 'array',
      items: {
        oneOf: [
          texto,
          {
            type: 'object',
            required: ['t'],
            properties: {
              t: texto,
              a: {
                type: 'object',
                properties: {
                  bold: { type: 'boolean' },
                  color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
                  accent: { type: 'boolean' },
                  highlight: {
                    oneOf: [
                      { type: 'boolean', const: true },
                      { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
                    ],
                  },
                  font: {
                    enum: [
                      '',
                      'inter',
                      'roboto',
                      'open-sans',
                      'montserrat',
                      'lato',
                      'lora',
                      'merriweather',
                      'playfair-display',
                    ],
                  },
                  script: { enum: ['super', 'sub'] },
                },
                additionalProperties: false,
              },
            },
            additionalProperties: false,
          },
        ],
      },
    },
  ],
};
const titleStyle = {
  type: 'object',
  properties: Object.fromEntries(
    Object.entries(DEFAULT_TITLE_STYLE).map(([k, v]) => [
      k,
      typeof v === 'number'
        ? {
            type: 'number',
            ...(k === 'bgAlpha'
              ? { minimum: 0, maximum: 100 }
              : k === 'gap'
                ? { minimum: 0, maximum: 2 }
                : k === 'padding'
                  ? { minimum: 0, maximum: 80 }
                  : k === 'lineHeight'
                    ? { minimum: 1, maximum: 1.6 }
                    : k === 'subtitleLineHeight'
                      ? { minimum: 1.1, maximum: 2 }
                      : k === 'opacity'
                        ? { minimum: 30, maximum: 100 }
                        : k === 'radius'
                          ? { minimum: 0, maximum: 32 }
                          : {}),
          }
        : typeof v === 'boolean'
          ? { type: 'boolean' }
          : k === 'align'
            ? { enum: ['left', 'center', 'right', 'justify'] }
            : k === 'vertical'
              ? { enum: ['start', 'center', 'end'] }
              : ['titleColor', 'subtitleColor', 'background', 'accentColor', 'highlightColor'].includes(k)
                ? {
                    type: 'string',
                    pattern:
                      k === 'accentColor' || k === 'highlightColor'
                        ? '^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?$'
                        : '^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?$|^$',
                  }
                : texto,
    ]),
  ),
  additionalProperties: false,
};
const slideTransicao = {
  type: 'object',
  properties: {
    transition: { enum: TRANSITIONS.map((t) => t.id) },
    speed: { type: 'number', minimum: 0.5, maximum: 2 },
  },
  additionalProperties: false,
};
const slideAnimacao = {
  type: 'object',
  properties: {
    mode: { enum: ['static', 'reveal', 'spotlight', 'grow'] },
    appearStyle: { enum: ['fade', 'blur-dim', 'slide-up', 'slide-left', 'zoom', 'box', 'neon', 'underline'] },
    spotlightStyle: {
      enum: ['box', 'neon-box', 'dashed-box', 'minimalist', 'professional', 'soft', 'underline', 'bold'],
    },
    speed: { type: 'number', minimum: 0.5, maximum: 2 },
    equationMorph: { type: 'boolean' },
    equationMorphStyle: { enum: ['fade', 'box', 'slide', 'zoom'] },
    equationMorphCompletionView: { enum: ['all', 'last'] },
    granularity: {
      type: 'object',
      properties: {
        block: { enum: ['block', 'parts'] },
        table: { enum: ['table', 'row', 'cell'] },
        code: { enum: ['block', 'line', 'group'] },
        text: { enum: ['block', 'sentence', 'clause'] },
        list: { enum: ['block', 'item'] },
      },
      additionalProperties: false,
    },
  },
  additionalProperties: false,
};
const aparencia = {
  type: 'object',
  properties: {
    corTexto: corDeAparencia,
    corSecundaria: corDeAparencia,
    corFundo: corDeAparencia,
    borda: corDeAparencia,
    alinhamento: { enum: ['left', 'center', 'right', 'justify'] },
    alinhamentoVertical: { enum: ['top', 'center', 'bottom'] },
    espaco: { type: 'number', minimum: 0, maximum: 2 },
    titulo: titleStyle,
  },
  additionalProperties: false,
};
const pos = {
  type: 'array',
  prefixItems: [
    { type: 'number', minimum: 0, maximum: 100 },
    { type: 'number', minimum: 0, maximum: 100 },
    { type: 'number', exclusiveMinimum: 0, maximum: 100 },
    { type: 'number', exclusiveMinimum: 0, maximum: 100 },
  ],
  minItems: 4,
  maxItems: 4,
};
export const ESQUEMA_GRADE = {
  type: 'object',
  required: ['colunas', 'linhas', 'areas'],
  properties: {
    base: { enum: LAYOUTS.map((layout) => layout.key) },
    colunas: { type: 'array', minItems: 1, items: { type: 'number', exclusiveMinimum: 0 } },
    linhas: { type: 'array', minItems: 1, items: { type: 'number', exclusiveMinimum: 0 } },
    areas: { type: 'array', minItems: 1, items: lista },
    rolagem: { type: 'boolean' },
    unificacoes: { type: 'array', items: { ...lista, minItems: 2, uniqueItems: true } },
    vagas: {
      type: 'array',
      items: {
        type: 'object',
        required: ['c0', 'c1', 'l0', 'l1'],
        properties: {
          c0: { type: 'integer', minimum: 0 },
          c1: { type: 'integer', minimum: 1 },
          l0: { type: 'integer', minimum: 0 },
          l1: { type: 'integer', minimum: 1 },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
};
export const ESQUEMA_REGISTROS = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://nuwell.app/schemas/deck-record-v3.json',
  title: 'Registro NDJSON Nuwell v3',
  /** Versão das marcas `x-nuwell-*` que a validação offline do nuwell.py lê. */
  'x-nuwell-offline': 1,
  description:
    'Primeiro registro cabeçalho; slides seguidos de seus blocos. IDs de bloco locais ao slide. Texto usa markup suportado pelo renderizador, matemática mantém LaTeX. Nunca incluir HTML renderizado, medidas ou miniaturas.',
  $defs: {
    annotationTarget: {
      type: 'object',
      required: ['id', 'seletor'],
      properties: {
        id: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$' },
        seletor: {
          oneOf: [
            {
              type: 'object',
              required: ['tipo', 'inicio', 'fim', 'latex'],
              properties: {
                tipo: { enum: ['trecho', 'matriz'] },
                inicio: { type: 'integer', minimum: 0 },
                fim: { type: 'integer', minimum: 1 },
                latex: { type: 'string', maxLength: LIMITES_ANOTACOES.fonte },
              },
              additionalProperties: false,
            },
            {
              type: 'object',
              required: ['tipo', 'matriz', 'linhas', 'colunas'],
              properties: {
                tipo: { const: 'regiaoMatriz' },
                matriz: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$' },
                linhas: {
                  type: 'array',
                  prefixItems: [
                    { type: 'integer', minimum: 0 },
                    { type: 'integer', minimum: 1, maximum: LIMITES_ANOTACOES.fonte },
                  ],
                  minItems: 2,
                  maxItems: 2,
                },
                colunas: {
                  type: 'array',
                  prefixItems: [
                    { type: 'integer', minimum: 0 },
                    { type: 'integer', minimum: 1, maximum: LIMITES_ANOTACOES.fonte },
                  ],
                  minItems: 2,
                  maxItems: 2,
                },
              },
              additionalProperties: false,
            },
            {
              type: 'object',
              required: ['tipo', 'motivo'],
              properties: {
                tipo: { const: 'pendente' },
                motivo: { type: 'string', minLength: 1 },
                anterior: {
                  oneOf: [
                    {
                      type: 'object',
                      required: ['tipo', 'inicio', 'fim', 'latex'],
                      properties: {
                        tipo: { enum: ['trecho', 'matriz'] },
                        inicio: { type: 'integer', minimum: 0, maximum: LIMITES_ANOTACOES.fonte },
                        fim: { type: 'integer', minimum: 1, maximum: LIMITES_ANOTACOES.fonte },
                        latex: { type: 'string', maxLength: LIMITES_ANOTACOES.fonte },
                      },
                      additionalProperties: false,
                    },
                    {
                      type: 'object',
                      required: ['tipo', 'matriz', 'linhas', 'colunas'],
                      properties: {
                        tipo: { const: 'regiaoMatriz' },
                        matriz: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$' },
                        linhas: {
                          type: 'array',
                          prefixItems: [
                            { type: 'integer', minimum: 0 },
                            { type: 'integer', minimum: 1, maximum: LIMITES_ANOTACOES.fonte },
                          ],
                          minItems: 2,
                          maxItems: 2,
                        },
                        colunas: {
                          type: 'array',
                          prefixItems: [
                            { type: 'integer', minimum: 0 },
                            { type: 'integer', minimum: 1, maximum: LIMITES_ANOTACOES.fonte },
                          ],
                          minItems: 2,
                          maxItems: 2,
                        },
                      },
                      additionalProperties: false,
                    },
                  ],
                },
              },
              additionalProperties: false,
            },
          ],
        },
      },
      additionalProperties: false,
    },
    annotation: {
      type: 'object',
      required: ['id', 'alvo', 'titulo'],
      properties: {
        id: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$' },
        alvo: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$' },
        titulo: { type: 'string', maxLength: LIMITES_ANOTACOES.titulo },
        texto: { type: 'string', maxLength: LIMITES_ANOTACOES.texto },
        cor: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        preferencia: { enum: ['auto', 'acima', 'abaixo'] },
        posicoes: {
          type: 'object',
          properties: {
            chamadas: {
              type: 'object',
              required: ['x', 'y'],
              properties: {
                x: { type: 'number', minimum: 0, maximum: 1 },
                y: { type: 'number', minimum: 0, maximum: 1 },
              },
              additionalProperties: false,
            },
            chaves: {
              type: 'object',
              required: ['x', 'y'],
              properties: {
                x: { type: 'number', minimum: 0, maximum: 1 },
                y: { type: 'number', minimum: 0, maximum: 1 },
              },
              additionalProperties: false,
            },
            margem: {
              type: 'object',
              required: ['x', 'y'],
              properties: {
                x: { type: 'number', minimum: 0, maximum: 1 },
                y: { type: 'number', minimum: 0, maximum: 1 },
              },
              additionalProperties: false,
            },
            proximos: {
              type: 'object',
              required: ['x', 'y'],
              properties: {
                x: { type: 'number', minimum: 0, maximum: 1 },
                y: { type: 'number', minimum: 0, maximum: 1 },
              },
              additionalProperties: false,
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    annotationMark: {
      type: 'object',
      required: ['id', 'alvo', 'tipo', 'cor'],
      properties: {
        id: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$' },
        alvo: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$' },
        tipo: { enum: ['cor', 'seta', 'chave', 'rotulo'] },
        cor: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        rotulo: { type: 'string', maxLength: LIMITES_ANOTACOES.rotulo },
      },
      allOf: [
        {
          if: { properties: { tipo: { const: 'rotulo' } }, required: ['tipo'] },
          then: {
            required: ['rotulo'],
            properties: { rotulo: { type: 'string', minLength: 1, maxLength: LIMITES_ANOTACOES.rotulo } },
          },
        },
      ],
      additionalProperties: false,
    },
    annotationDocument: {
      type: 'object',
      required: ['estilo', 'alvos', 'comentarios'],
      properties: {
        estilo: { enum: ['chamadas', 'chaves', 'margem', 'proximos'] },
        alvos: { type: 'array', maxItems: LIMITES_ANOTACOES.alvos, items: { $ref: '#/$defs/annotationTarget' } },
        comentarios: { type: 'array', maxItems: LIMITES_ANOTACOES.comentarios, items: { $ref: '#/$defs/annotation' } },
        marcas: { type: 'array', maxItems: LIMITES_ANOTACOES.marcas, items: { $ref: '#/$defs/annotationMark' } },
      },
      additionalProperties: false,
    },
    listItem: {
      type: 'object',
      required: ['texto'],
      properties: {
        texto,
        rotulo: texto,
        solucao: texto,
        ordenadaFilhos: { type: 'boolean' },
        filhos: { type: 'array', items: { $ref: '#/$defs/listItem' } },
      },
      additionalProperties: false,
    },
    boxPart: {
      oneOf: [
        {
          type: 'object',
          required: ['tipo', 'texto'],
          properties: { tipo: { const: 'texto' }, texto },
          additionalProperties: false,
        },
        {
          type: 'object',
          required: ['tipo', 'latex'],
          properties: { tipo: { const: 'equacao' }, latex: texto },
          additionalProperties: false,
        },
        {
          type: 'object',
          required: ['tipo', 'estrutura', 'ordenada'],
          properties: {
            tipo: { const: 'lista' },
            estrutura: { type: 'array', items: { $ref: '#/$defs/listItem' } },
            ordenada: { type: 'boolean' },
          },
          additionalProperties: false,
        },
      ],
    },
  },
  oneOf: [
    {
      type: 'object',
      required: ['f', 'v', 't'],
      properties: {
        f: { const: FORMATO },
        v: { const: VERSAO },
        t: texto,
        cfg: configuracoes,
        sw: { type: 'number', minimum: 1, maximum: MAX_SLIDE_DIMENSION_PX },
        sh: { type: 'number', minimum: 1, maximum: MAX_SLIDE_DIMENSION_PX },
        ap: {
          type: 'object',
          properties: {
            raio: { type: 'number', minimum: 0, maximum: 3 },
            espaco: { type: 'number', minimum: 0, maximum: 4 },
            margem: { type: 'number', minimum: 0, maximum: 6 },
          },
          additionalProperties: false,
        },
        m: {
          type: 'object',
          properties: {
            autor: texto,
            instituicao: texto,
            data: texto,
            assunto: texto,
            idioma: texto,
            referencias: { type: 'object', additionalProperties: texto },
          },
          additionalProperties: texto,
        },
      },
      dependentRequired: { sw: ['sh'], sh: ['sw'] },
      additionalProperties: false,
    },
    {
      type: 'object',
      required: ['i', 'T', 'd', 'g'],
      properties: {
        i: { type: 'string', pattern: '^s[0-9]{7}$' },
        T: { const: 'slide' },
        g: ESQUEMA_GRADE,
        d: {
          type: 'object',
          properties: {
            categoria: texto,
            rodape: texto,
            referencias: {
              type: 'array',
              items: {
                type: 'object',
                required: ['chave', 'rotulo', 'texto'],
                properties: { chave: texto, rotulo: texto, texto, ausente: { type: 'boolean' } },
                additionalProperties: false,
              },
            },
            credito: texto,
            cantosRetos: { type: 'boolean' },
            aparencia: {
              type: 'object',
              properties: {
                espaco: { type: 'number', minimum: 0, maximum: 4 },
                margem: { type: 'number', minimum: 0, maximum: 6 },
              },
              additionalProperties: false,
            },
            semRotulos: { type: 'boolean' },
            notes: texto,
            material: {
              type: 'array',
              items: {
                type: 'object',
                required: ['id', 'cat', 'texto'],
                properties: {
                  id: texto,
                  blockId: texto,
                  cat: { enum: ['explicacao', 'exemplo', 'erro', 'cabecalho', 'exercicio', 'solucao'] },
                  texto,
                },
                additionalProperties: false,
              },
            },
            hidden: { type: 'boolean' },
            marked: { type: 'boolean' },
            subslide: { type: 'boolean' },
            secao: texto,
            subsecao: texto,
            origem,
            espacamento: { enum: ['normal', 'compact', 'airy'] },
            escalaTexto: { type: 'number', minimum: 0.5, maximum: 5 },
            fragmentacaoAutomatica: { type: 'boolean' },
            transicao: slideTransicao,
            animacao: slideAnimacao,
            fundo: {
              type: 'object',
              required: ['tipo'],
              properties: {
                tipo: { enum: ['cor', 'imagem', 'dinamico'] },
                dinamico: ESQUEMA_FUNDO_DINAMICO,
                areaTexto: { enum: [...ALINHAMENTOS_DINAMICO] },
                cor: texto,
                imagem: texto,
                ajuste: { enum: ['cover', 'contain'] },
                foco: {
                  type: 'object',
                  required: ['x', 'y'],
                  properties: {
                    x: { type: 'number', minimum: 0, maximum: 1 },
                    y: { type: 'number', minimum: 0, maximum: 1 },
                  },
                  additionalProperties: false,
                },
                opacidade: { type: 'number', minimum: 0, maximum: 1 },
                veu: {
                  type: 'object',
                  required: ['cor', 'intensidade'],
                  properties: {
                    cor: { enum: ['escuro', 'claro'] },
                    intensidade: { type: 'number', minimum: 0, maximum: 0.9 },
                  },
                  additionalProperties: false,
                },
                desfoque: { type: 'number', minimum: 0, maximum: 16 },
                texto: { enum: ['auto', 'claro', 'escuro'] },
              },
              additionalProperties: false,
            },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    ...Object.entries(CAMPOS_DO_BLOCO).map(([tipo, campos]) => {
      const properties: Record<string, unknown> = Object.fromEntries(
        Object.entries(campos).map(([campo, forma]) => [
          campo,
          forma === 'texto' ? texto : forma === 'lista' ? lista : { type: 'array', items: lista },
        ]),
      );
      if (tipo === 'codigo') {
        properties.titulo = texto;
        properties.numeracao = { type: 'boolean' };
        properties.quebraDeLinha = { type: 'boolean' };
        properties.compacto = { type: 'boolean' };
        properties.executar = { type: 'boolean' };
        properties.linhasDestacadas = { type: 'array', uniqueItems: true, items: { type: 'integer', minimum: 1 } };
        properties.atividades = {
          type: 'object',
          properties: {
            typing: { type: 'boolean' },
            reconstruction: { type: 'boolean' },
            durationSeconds: { type: 'integer', minimum: 30, maximum: 7200 },
            maxStudents: { type: 'integer', minimum: 1, maximum: 1000 },
          },
          additionalProperties: false,
        };
      }
      if (tipo === 'titulo') properties.semSubtitulo = { type: 'boolean' };
      if (tipo === 'lista') {
        properties.ordenada = { type: 'boolean' };
        properties.estrutura = { type: 'array', items: { $ref: '#/$defs/listItem' } };
        properties.tamanhoTitulo = { enum: ['menor', 'igual', 'maior'] };
        properties.estiloNumero = { enum: ['1.', '1)', 'a)', 'A.', 'i.'] };
        properties.inicio = { type: 'integer', minimum: 0, maximum: 999 };
        properties.marcador = { enum: ['ponto', 'traco', 'seta', 'check', 'nenhum'] };
        properties.corMarcador = corDeMarcador;
        properties.espacoTitulo = { type: 'number', minimum: 0, maximum: 2 };
        properties.colunas = { enum: [1, 2] };
        properties.disposicao = { enum: ['vertical', 'horizontal'] };
        properties.separador = { enum: ['barra', 'ponto', 'espaco'] };
        properties.solucoes = { enum: ['cada', 'fim', 'ocultas'] };
      }
      if (tipo === 'equacao') {
        properties.latex = { type: 'string', maxLength: 20000 };
        properties.anotacoes = texto;
        properties.anotacoesEquacao = { $ref: '#/$defs/annotationDocument' };
        properties.modoEscrita = { enum: ['math', 'text', 'latex'] };
        properties.tamanho = { type: 'number', minimum: 18, maximum: 64 };
        properties.alinhamento = { enum: ['left', 'center', 'right'] };
        properties.alinhamentoVertical = { enum: ['top', 'center', 'bottom'] };
        properties.cor = texto;
        properties.label = texto;
        properties.numerada = { type: 'boolean' };
        properties.linhasVisiveis = { type: 'integer', minimum: 1 };
        properties.deducao = {
          type: 'object',
          properties: {
            ativo: { type: 'boolean' },
            modo: { enum: ['anota', 'encaixa', 'pilha', 'mapa', 'conta'] },
            nota: { enum: ['termo', 'margem', 'faixa'] },
            dados: texto,
            objetivo: texto,
            independentes: { type: 'boolean' },
            passos: {
              type: 'array',
              minItems: 1,
              maxItems: 20,
              items: {
                type: 'object',
                properties: {
                  latex: { type: 'string', maxLength: 4000 },
                  nome: texto,
                  nota: texto,
                  conta: {
                    type: 'array',
                    maxItems: 12,
                    items: {
                      anyOf: [
                        { type: 'string', maxLength: 4000 },
                        {
                          type: 'object',
                          properties: { latex: { type: 'string', maxLength: 4000 }, nota: texto },
                          required: ['latex'],
                          additionalProperties: false,
                        },
                      ],
                    },
                  },
                  regras: {
                    type: 'array',
                    maxItems: 4,
                    items: {
                      type: 'object',
                      properties: { nome: texto, latex: { type: 'string', maxLength: 4000 } },
                      required: ['latex'],
                      additionalProperties: false,
                    },
                  },
                },
                required: ['latex'],
                additionalProperties: false,
              },
            },
          },
          required: ['ativo', 'modo', 'passos'],
          additionalProperties: false,
        };
        properties.grafico = {
          type: 'object',
          properties: {
            ativo: { type: 'boolean' },
            familia: texto,
            titulo: texto,
            paleta: texto,
            eixos: { type: 'boolean' },
            legenda: { type: 'boolean' },
            xMin: { type: 'number' },
            xMax: { type: 'number' },
            ajuste: { enum: ['contain', 'fill'] },
            zoom: { type: 'number', minimum: 50, maximum: 200 },
            opcoes: {
              type: 'object',
              properties: {
                visualStyle: { enum: ['default', 'editorial', 'blueprint', 'custom'] },
                customColors: {
                  type: 'object',
                  properties: {
                    background: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
                    mesh: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
                    accent: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
                  },
                  additionalProperties: false,
                },
                autoRotate: { type: 'boolean' },
                autoRotateSpeed: { enum: ['slow', 'normal', 'fast'] },
                cameraView: { enum: ['isometric', 'top', 'front', 'side'] },
                showLegend: { type: 'boolean' },
                legendPosition: { enum: ['top-right', 'top-left', 'bottom-right', 'bottom-left', 'right', 'bottom'] },
                hoverMode: { enum: ['closest', 'compare', 'none'] },
                dragMode: { enum: ['zoom', 'pan'] },
                exportScale: { enum: [1, 2, 3] },
                exportBackground: { enum: ['white', 'transparent'] },
                description: texto,
              },
              additionalProperties: true,
            },
          },
          additionalProperties: true,
        };
        properties.heatmap = {
          type: 'object',
          properties: {
            ativo: { type: 'boolean' },
            palette: texto,
            showZero: { type: 'boolean' },
            hideLabels: { type: 'boolean' },
            titulo: texto,
            ajuste: { enum: ['contain', 'fill'] },
          },
          additionalProperties: false,
        };
      }
      if (tipo === 'tabela') {
        properties.destaques = { type: 'array', items: { type: 'integer', minimum: 0 } };
        properties.estilo = {
          type: 'object',
          properties: {
            zebra: { type: 'boolean' },
            bordas: { type: 'boolean' },
            alinhamento: { enum: ['left', 'center', 'right'] },
            alinhamentoColunas: { type: 'object', additionalProperties: { enum: ['left', 'center', 'right'] } },
            compacta: { type: 'boolean' },
            resumo: {
              type: 'object',
              properties: {
                ativo: { type: 'boolean' },
                operacao: { enum: ['soma', 'media', 'min', 'max'] },
              },
              additionalProperties: false,
            },
          },
          additionalProperties: false,
        };
        properties.mapaCalor = {
          type: 'object',
          properties: {
            ativo: { type: 'boolean' },
            paleta: texto,
            cor: texto,
            intensidade: { type: 'number', minimum: 20, maximum: 100 },
            escala: { enum: ['global', 'coluna', 'linha'] },
            colunas: { type: 'array', items: { type: 'integer', minimum: 0 } },
            legenda: { type: 'boolean' },
            ocultarValores: { type: 'boolean' },
          },
          additionalProperties: false,
        };
        properties.grafico = {
          type: 'object',
          properties: {
            ativo: { type: 'boolean' },
            visao: { enum: ['tabela', 'grafico', 'ambos'] },
            tipo: { enum: ['barras', 'barras-horizontais', 'linhas', 'dispersao', 'pizza'] },
            colunaX: { type: 'integer', minimum: 0 },
            series: { type: 'array', items: { type: 'integer', minimum: 0 } },
            serie: { type: 'integer', minimum: 0 },
            paleta: texto,
            cor: texto,
            corDestaque: texto,
            titulo: texto,
            fonte: texto,
            legenda: { type: 'boolean' },
            eixos: { type: 'boolean' },
            mostrarValores: { type: 'boolean' },
            posicaoValores: { enum: ['fora', 'dentro'] },
            sufixoValor: { type: 'string', maxLength: 12 },
            casasDecimais: { type: 'integer', minimum: 0, maximum: 4 },
            eixoYMin: { type: 'number' },
            eixoYMax: { type: 'number' },
            separarAntesDe: { type: 'array', items: { type: 'integer', minimum: 1 } },
            linhasReferencia: {
              type: 'array',
              maxItems: 12,
              items: {
                type: 'object',
                required: ['valor', 'rotulo'],
                properties: {
                  valor: { type: 'number' },
                  rotulo: texto,
                  cor: texto,
                  estilo: { enum: ['solida', 'tracejada', 'pontilhada'] },
                  espessura: { type: 'number', minimum: 1, maximum: 4 },
                  negrito: { type: 'boolean' },
                },
                additionalProperties: false,
              },
            },
            proporcaoPainel: { type: 'number', minimum: 30, maximum: 70 },
          },
          additionalProperties: false,
        };
      }
      if (tipo === 'caixa') {
        properties.estilo = { enum: ['normal', 'alerta', 'exemplo'] };
        properties.visual = { enum: [...VISUAIS_CAIXA] };
        properties.conteudo = { type: 'array', items: { $ref: '#/$defs/boxPart' } };
      }
      if (tipo === 'fonte') properties.formato = { const: 'latex' };
      if (tipo === 'figura') {
        properties.tipo = { const: 'imagem' };
        properties.tikz = texto;
        properties.mermaid = { type: 'string', maxLength: 50000 };
        properties.opcoesLatex = texto;
        properties.tikzBibliotecas = lista;
        properties.tikzMotor = { enum: ['auto', 'proprio', 'tex'] };
        properties.figuraModelo = ESQUEMA_FIGURA_MODELO;
        properties.estiloLegenda = { enum: ['nenhuma', 'sobreposta', 'academica', 'simples'] };
        properties.fonte = texto;
        properties.posicaoLegenda = {
          enum: ['faixa', 'inferior-esquerda', 'inferior-direita', 'superior-esquerda', 'superior-direita'],
        };
        properties.fundoLegenda = { enum: ['padrao', 'vidro', 'solido', 'sombra'] };
        properties.contrasteAutomaticoLegenda = { type: 'boolean' };
        properties.veuLegenda = { type: 'number', minimum: 0, maximum: 0.95 };
        properties.rotuloLegenda = { type: 'boolean' };
        properties.sangria = { type: 'boolean' };
        properties.rotulosSangria = { type: 'boolean' };
        properties.focoImagem = {
          type: 'object',
          required: ['x', 'y'],
          properties: { x: { type: 'number', minimum: 0, maximum: 1 }, y: { type: 'number', minimum: 0, maximum: 1 } },
          additionalProperties: false,
        };
        properties.ampliacaoImagem = { type: 'number', minimum: 1, maximum: 3 };
        properties.escalaImagem = { type: 'number', minimum: 0.01, maximum: 2 };
      }
      return {
        type: 'object',
        required: ['i', 'T', 'd'],
        properties: {
          i: { type: 'string', pattern: '^[a-z][a-z0-9-]*$' },
          T: { const: tipo },
          d:
            tipo === 'cena3d'
              ? {
                  ...ESQUEMA_DADOS_CENA3D,
                  'x-nuwell-cenas': CENAS,
                  'x-nuwell-disciplinas': NOMES_DAS_DISCIPLINAS.map(({ id, nome }) => ({ id, nome })),
                }
              : tipo === 'grafos'
                ? ESQUEMA_DADOS_GRAFOS
                : tipo === 'formas'
                  ? ESQUEMA_DADOS_FORMAS
                  : tipo === 'movimento'
                    ? ESQUEMA_DADOS_MOVIMENTO
                    : tipo === 'atividade'
                      ? ESQUEMA_DADOS_ATIVIDADE
                      : tipo === 'timeline'
                        ? ESQUEMA_DADOS_TIMELINE
                        : tipo === 'video'
                          ? ESQUEMA_DADOS_VIDEO
                          : tipo === 'relogio'
                            ? ESQUEMA_DADOS_RELOGIO
                            : tipo === 'objeto3d'
                              ? { ...ESQUEMA_DADOS_OBJETO3D, 'x-nuwell-camera': criarDadosObjeto3d().camera }
                              : tipo === 'vazado'
                                ? ESQUEMA_DADOS_VAZADO
                                : tipo === 'dispositivo'
                                  ? ESQUEMA_DADOS_DISPOSITIVO
                                  : tipo === 'artigo'
                                    ? ESQUEMA_DADOS_ARTIGO
                                    : tipo === 'comparacao'
                                      ? ESQUEMA_DADOS_COMPARACAO
                                      : tipo === 'dinamico'
                                        ? {
                                            ...ESQUEMA_DADOS_DINAMICO,
                                            'x-nuwell-paletas': Object.fromEntries(
                                              PALETAS_DINAMICO.filter((nome) => nome !== 'custom').map((nome) => [
                                                nome,
                                                coresDaPaleta(nome as PaletaNomeadaDinamico),
                                              ]),
                                            ),
                                          }
                                        : {
                                            type: 'object',
                                            properties:
                                              tipo === 'titulo'
                                                ? {
                                                    ...properties,
                                                    titulo: titleRich,
                                                    subtitulo: titleRich,
                                                    descricao: texto,
                                                    tipoVisual: { enum: ['Título', 'Texto', 'Caixa'] },
                                                  }
                                                : properties,
                                            additionalProperties: true,
                                          },
          aparencia,
          pos,
          pinned: { type: 'boolean' },
          grupo: { type: 'integer', minimum: 1, maximum: 99 },
          abreEspaco: { type: 'boolean' },
        },
        additionalProperties: false,
      };
    }),
  ],
};
