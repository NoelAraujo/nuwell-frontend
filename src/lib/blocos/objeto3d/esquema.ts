/** Contrato fechado: dados transitórios e referências fora do projeto são recusados. */
export const LIMITES_OBJETO3D = { rotulos: 32, textoRotulo: 240 } as const;
const numero = (minimum: number, maximum?: number) => ({
  type: 'number',
  minimum,
  ...(maximum === undefined ? {} : { maximum }),
});
const positivo = { type: 'number', exclusiveMinimum: 0 };
const texto = { type: 'string' };
const booleano = { type: 'boolean' };
const escolha = (...valores: string[]) => ({ enum: valores });
const objeto = (properties: Record<string, unknown>, required?: string[]) => ({
  type: 'object',
  additionalProperties: false,
  properties,
  ...(required ? { required } : {}),
});
const vetor = (min: number, max: number) => objeto({ x: numero(min, max), y: numero(min, max), z: numero(min, max) });
const referencia = (pasta: string, extensao: string) => ({
  type: 'string',
  pattern: `^(?:|${pasta}/[A-Za-z0-9][A-Za-z0-9._-]*\\.(?:${extensao}))$`,
});
export const ESQUEMA_DADOS_OBJETO3D = objeto({
  modelo: objeto({
    arquivo: referencia('modelos', '[gG][lL][bB]'),
    nome: texto,
    escala: positivo,
    orientacao: vetor(-180, 180),
    pivo: vetor(-0.5, 0.5),
  }),
  credito: objeto({ autor: texto, licenca: texto, fonte: texto, exigeAtribuicao: booleano }),
  camera: objeto({
    azimute: numero(-180, 180),
    elevacao: numero(-89, 89),
    distancia: positivo,
    alvo: vetor(-0.5, 0.5),
    permitirGiro: booleano,
    zoomMin: positivo,
    zoomMax: positivo,
  }),
  luz: objeto({
    predefinicao: escolha('estudio', 'suave', 'contraste'),
    intensidade: numero(0),
    sombraContato: booleano,
  }),
  fundo: objeto({ tipo: escolha('transparente', 'tema'), cor: { type: 'string', pattern: '^(?:|#[0-9a-fA-F]{6})$' } }),
  animacao: objeto({ clipe: texto, laco: booleano, velocidade: numero(0.1, 4) }),
  rotacao: objeto({
    eixo: escolha('x', 'y', 'z'),
    velocidade: numero(-180, 180),
    modo: escolha('desligada', 'automatica'),
    pausarAoInteragir: booleano,
  }),
  rotulos: {
    type: 'array',
    maxItems: LIMITES_OBJETO3D.rotulos,
    items: objeto(
      {
        id: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$' },
        texto: { type: 'string', minLength: 1, maxLength: LIMITES_OBJETO3D.textoRotulo },
        ponto: { ...vetor(-0.5, 0.5), required: ['x', 'y', 'z'] },
        caixa: objeto({ x: numero(0, 1), y: numero(0, 1) }, ['x', 'y']),
      },
      ['id', 'texto', 'ponto', 'caixa'],
    ),
  },
  poster: objeto(
    {
      imagem: { ...referencia('imagens', '[pP][nN][gG]|[wW][eE][bB][pP]|[jJ][pP][eE]?[gG]'), minLength: 1 },
      proporcao: positivo,
    },
    ['imagem', 'proporcao'],
  ),
});
