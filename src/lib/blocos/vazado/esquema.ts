import {
  ALINHAMENTOS_VAZADO,
  FAMILIAS_VAZADO,
  LIMITES_VAZADO as L,
  MODOS_TELA_VAZADO,
  TIPOS_FUNDO_VAZADO,
} from './modelo.ts';

const numero = (minimum: number, maximum: number) => ({ type: 'number', minimum, maximum });
const cor = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' };
const booleano = { type: 'boolean' };
// Cada alternativa mede pontos Unicode (JSON Schema usa RegExp com flag u).
// Fórmula inteira inclui os dois delimitadores no limite de 2000 caracteres.
const linhaTexto = `(?:[^\\r\\n]{0,${L.caracteresLinhaMax}}|\\$[^\\r\\n]{1,${L.caracteresFormulaMax - 2}}\\$)`;
const padraoTexto = `^${linhaTexto}(?:(?:\\r\\n|\\r|\\n)${linhaTexto}){0,${L.linhasMax - 1}}$(?![\\s\\S])`;
const extensaoImagem =
  '(?:[pP][nN][gG]|[jJ][pP][gG]|[jJ][pP][eE][gG]|[wW][eE][bB][pP]|[gG][iI][fF]|[sS][vV][gG]|[aA][vV][iI][fF])';
const arquivoImagem = `[A-Za-z0-9][A-Za-z0-9._-]*\\.${extensaoImagem}`;
const referencia = {
  type: 'string',
  pattern: `^(?:|(?:imagens/|/api/projetos/[a-z0-9][a-z0-9-]{0,59}/imagens/)${arquivoImagem})$`,
};
const objeto = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, properties });

/** Estado transitório (parallax, quadro da animação, seleção) não pertence ao contrato persistente. */
export const ESQUEMA_DADOS_VAZADO = {
  type: 'object',
  additionalProperties: false,
  properties: {
    texto: { type: 'string', pattern: padraoTexto },
    fundo: objeto({
      tipo: { enum: [...TIPOS_FUNDO_VAZADO] },
      imagem: referencia,
      alt: { type: 'string' },
      credito: { type: 'string' },
      foco: objeto({ x: numero(L.focoMin, L.focoMax), y: numero(L.focoMin, L.focoMax) }),
      cor,
      gradiente: objeto({ inicio: cor, fim: cor, angulo: numero(L.anguloMin, L.anguloMax) }),
    }),
    visual: objeto({
      familia: { enum: [...FAMILIAS_VAZADO] },
      peso: { type: 'integer', minimum: L.pesoMin, maximum: L.pesoMax },
      italico: booleano,
      maiusculas: booleano,
      espacamento: numero(L.espacamentoMin, L.espacamentoMax),
      alinhamento: { enum: [...ALINHAMENTOS_VAZADO] },
      tamanho: numero(L.tamanhoMin, L.tamanhoMax),
      posicaoVertical: numero(L.posicaoVerticalMin, L.posicaoVerticalMax),
      largura: numero(L.larguraMin, L.larguraMax),
    }),
    veu: objeto({ cor, opacidade: numero(L.opacidadeMin, L.opacidadeMax) }),
    efeitos: objeto({
      desfoque: numero(L.desfoqueMin, L.desfoqueMax),
      saturacao: numero(L.saturacaoMin, L.saturacaoMax),
      matiz: numero(L.matizMin, L.matizMax),
      vinheta: numero(L.vinhetaMin, L.vinhetaMax),
    }),
    movimento: objeto({ kenBurns: booleano, parallax: booleano, entrada: booleano }),
    tela: objeto({ modo: { enum: [...MODOS_TELA_VAZADO] }, rotulos: booleano }),
  },
} as const;
