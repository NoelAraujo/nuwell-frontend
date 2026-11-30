/**
 * @module math/seguranca/limites
 * @description Limites e erros tipados do motor de equações.
 *
 * Entradas de deck importado/compartilhado NÃO são confiáveis. Este módulo
 * centraliza os tetos usados antes de qualquer parser/avaliador e o erro
 * tipado que os sinks devolvem. Nenhuma função aqui executa código.
 *
 * Valores (ver docs/MOTOR-EQUACOES-ENDURECIMENTO.md):
 *  - LaTeX (fronteira pública): 25.000 caracteres e 14.000 níveis de
 *    agrupamento. O limite de profundidade é um teto duro acima dos 12.000
 *    níveis já recusados pelo parser de LaTeX (que recusa ~3.000 em <20 ms),
 *    preservado para não mudar a rejeição observada na fixture de paridade.
 *  - Expressão mathjs: 24.000 caracteres, 128 níveis de parênteses/colchetes,
 *    50.000 tokens e cadeia de potência de 256 operadores.
 *  - Expressão aritmética da EDO: 4.096 caracteres, 128 níveis e 10.000 tokens.
 *  - Amostragem de grade: 20.000 pontos por série/eixo.
 */

export const LIMITES_MOTOR = Object.freeze({
  LATEX_MAX_CARACTERES: 25000,
  LATEX_MAX_PROFUNDIDADE: 14000,
  EXPRESSAO_MAX_CARACTERES: 24000,
  EXPRESSAO_MAX_PROFUNDIDADE: 128,
  EXPRESSAO_MAX_TOKENS: 50000,
  EXPRESSAO_MAX_CADEIA_POTENCIA: 256,
  ODE_MAX_CARACTERES: 4096,
  ODE_MAX_PROFUNDIDADE: 128,
  ODE_MAX_TOKENS: 10000,
  ODE_MAX_CADEIA_POTENCIA: 256,
  NERDAMER_MAX_CARACTERES: 4096,
  NERDAMER_MAX_PROFUNDIDADE: 128,
  AMOSTRAS_MAX_POR_SERIE: 20000,
  PASSOS_MAX_AVALIACAO: 100000,
});

export const CODIGOS_SEGURANCA = Object.freeze({
  ENTRADA_MUITO_LONGA: 'entrada-muito-longa',
  PROFUNDIDADE_EXCEDIDA: 'profundidade-excedida',
  LIMITE_EXCEDIDO: 'limite-excedido',
  EXPRESSAO_INVALIDA: 'expressao-invalida',
});

/**
 * Erro tipado dos limites. O `codigo` é a chave de decisão; `message` é texto
 * humano e nunca deve ser comparado por igualdade.
 */
export class ErroSegurancaMotor extends Error {
  constructor(codigo, mensagem, detalhe = {}) {
    super(mensagem);
    this.name = 'ErroSegurancaMotor';
    this.codigo = codigo;
    this.detalhe = detalhe;
  }
}

/** Profundidade máxima de agrupadores `(`/`[`/`{` no texto. */
export function medirProfundidadeAgrupadores(texto) {
  let profundidade = 0;
  let maxima = 0;
  for (let i = 0; i < texto.length; i += 1) {
    const char = texto[i];
    if (char === '(' || char === '[' || char === '{') {
      profundidade += 1;
      if (profundidade > maxima) maxima = profundidade;
    } else if (char === ')' || char === ']' || char === '}') {
      if (profundidade > 0) profundidade -= 1;
    }
  }
  return maxima;
}

/**
 * Maior sequência de `^`/`**` sem um `+`/`-` no meio. A soma gigante da
 * fixture (`x^0+x^1+...`) tem cadeia 1; `a^b^c^...` cresce com o número de
 * termos e é recusada antes do parser recursivo.
 */
export function medirCadeiaPotencia(texto) {
  const src = String(texto);
  let atual = 0;
  let maxima = 0;
  for (let i = 0; i < src.length; i += 1) {
    const char = src[i];
    if (char === '+' || char === '-') {
      // Expoente numérico (1e+3) não é operador aditivo.
      const anterior = src[i - 1];
      if (anterior === 'e' || anterior === 'E') continue;
      atual = 0;
    } else if (char === '^') {
      atual += 1;
      if (atual > maxima) maxima = atual;
    } else if (char === '*' && src[i + 1] === '*') {
      atual += 1;
      if (atual > maxima) maxima = atual;
      i += 1;
    }
  }
  return maxima;
}

/** Estimativa de tokens (números, identificadores e símbolos). */
export function contarTokensAproximado(texto) {
  const matches = String(texto).match(/[A-Za-z_][A-Za-z0-9_]*|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[^\s]/g);
  return matches ? matches.length : 0;
}

function detalhe(codigo, limite, observado, campo) {
  return { codigo, limite, observado, campo };
}

/**
 * Valida tamanho/profundidade/tokens/cadeia de uma expressão antes do parser.
 * Lança `ErroSegurancaMotor` (nunca executa nada).
 */
export function validarExpressao(texto, opcoes = {}) {
  const src = String(texto ?? '');
  const maxCaracteres = opcoes.maxCaracteres ?? LIMITES_MOTOR.EXPRESSAO_MAX_CARACTERES;
  const maxProfundidade = opcoes.maxProfundidade ?? LIMITES_MOTOR.EXPRESSAO_MAX_PROFUNDIDADE;
  const maxTokens = opcoes.maxTokens ?? LIMITES_MOTOR.EXPRESSAO_MAX_TOKENS;
  const maxCadeiaPotencia = opcoes.maxCadeiaPotencia ?? LIMITES_MOTOR.EXPRESSAO_MAX_CADEIA_POTENCIA;

  if (src.length > maxCaracteres) {
    throw new ErroSegurancaMotor(
      CODIGOS_SEGURANCA.ENTRADA_MUITO_LONGA,
      `Entrada excede o limite de ${maxCaracteres} caracteres.`,
      detalhe(CODIGOS_SEGURANCA.ENTRADA_MUITO_LONGA, maxCaracteres, src.length, 'expressao'),
    );
  }
  const profundidade = medirProfundidadeAgrupadores(src);
  if (profundidade > maxProfundidade) {
    throw new ErroSegurancaMotor(
      CODIGOS_SEGURANCA.PROFUNDIDADE_EXCEDIDA,
      `Entrada excede o limite de ${maxProfundidade} níveis de aninhamento.`,
      detalhe(CODIGOS_SEGURANCA.PROFUNDIDADE_EXCEDIDA, maxProfundidade, profundidade, 'profundidade'),
    );
  }
  const tokens = contarTokensAproximado(src);
  if (tokens > maxTokens) {
    throw new ErroSegurancaMotor(
      CODIGOS_SEGURANCA.LIMITE_EXCEDIDO,
      `Entrada excede o limite de ${maxTokens} tokens.`,
      detalhe(CODIGOS_SEGURANCA.LIMITE_EXCEDIDO, maxTokens, tokens, 'tokens'),
    );
  }
  const cadeia = medirCadeiaPotencia(src);
  if (cadeia > maxCadeiaPotencia) {
    throw new ErroSegurancaMotor(
      CODIGOS_SEGURANCA.LIMITE_EXCEDIDO,
      `Cadeia de potência excede o limite de ${maxCadeiaPotencia}.`,
      detalhe(CODIGOS_SEGURANCA.LIMITE_EXCEDIDO, maxCadeiaPotencia, cadeia, 'potencia'),
    );
  }
  return src;
}

/** Valida a entrada LaTeX na fronteira pública (classificação/renderização). */
export function validarEntradaLatex(texto) {
  return validarExpressao(texto, {
    maxCaracteres: LIMITES_MOTOR.LATEX_MAX_CARACTERES,
    maxProfundidade: LIMITES_MOTOR.LATEX_MAX_PROFUNDIDADE,
    maxTokens: 200000,
    maxCadeiaPotencia: Number.POSITIVE_INFINITY,
  });
}

/** Nomes proibidos em qualquer expressão avaliada/interpolada. */
const NOMES_PROIBIDOS = new Set([
  'constructor', '__proto__', 'prototype', 'import', 'createUnit', 'evaluate',
  'parse', 'simplify', 'derivative', 'resolve', 'help', 'typed', 'compile',
  'config', 'reviver', 'replacer', 'function', 'eval', 'new', 'this', 'delete',
  'globalThis', 'process', 'require', 'module', 'exports', 'window', 'document',
  'Function',
]);

/** Nome de variável aceitável para interpolação no nerdamer. */
export function validarNomeVariavel(nome, campo = 'variavel') {
  const src = String(nome ?? '').trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(src) || NOMES_PROIBIDOS.has(src)) {
    throw new ErroSegurancaMotor(
      CODIGOS_SEGURANCA.EXPRESSAO_INVALIDA,
      `Nome de variável inválido em ${campo}.`,
      { codigo: CODIGOS_SEGURANCA.EXPRESSAO_INVALIDA, campo },
    );
  }
  return src;
}

/**
 * Whitelist para o nerdamer. Aceita apenas números, identificadores,
 * operadores aritméticos, parênteses/colchetes, vírgula e espaço. Também
 * aceita `Infinity`/`-Infinity` no alvo de limite (nomes válidos).
 * Proíbe interpolação estrutural (`:=`, `;`, `$`, aspas, `\`, `{}`), que é o
 * que permitiria mudar a expressão interpretada.
 */
export function validarTextoNerdamer(texto, opcoes = {}) {
  const src = String(texto ?? '').trim();
  const maxCaracteres = opcoes.maxCaracteres ?? LIMITES_MOTOR.NERDAMER_MAX_CARACTERES;
  if (src.length > maxCaracteres) {
    throw new ErroSegurancaMotor(
      CODIGOS_SEGURANCA.ENTRADA_MUITO_LONGA,
      `Expressão simbólica excede o limite de ${maxCaracteres} caracteres.`,
      { codigo: CODIGOS_SEGURANCA.ENTRADA_MUITO_LONGA, limite: maxCaracteres, observado: src.length },
    );
  }
  if (!/^[0-9A-Za-z_+\-*/^().,\s\[\]]+$/.test(src)) {
    throw new ErroSegurancaMotor(
      CODIGOS_SEGURANCA.EXPRESSAO_INVALIDA,
      'Expressão simbólica contém caractere não permitido.',
      { codigo: CODIGOS_SEGURANCA.EXPRESSAO_INVALIDA },
    );
  }
  if (/\b(?:constructor|__proto__|prototype|import|createUnit|evaluate|parse|simplify|derivative|resolve|help|typed|function|eval|new|this|delete|globalThis|process|require|module|exports|window|document)\b/i.test(src)) {
    throw new ErroSegurancaMotor(
      CODIGOS_SEGURANCA.EXPRESSAO_INVALIDA,
      'Expressão simbólica contém identificador proibido.',
      { codigo: CODIGOS_SEGURANCA.EXPRESSAO_INVALIDA },
    );
  }
  if (/:=|;|\$|`|\\|[{}\\]|#|@|!/u.test(src)) {
    throw new ErroSegurancaMotor(
      CODIGOS_SEGURANCA.EXPRESSAO_INVALIDA,
      'Expressão simbólica contém sequência proibida.',
      { codigo: CODIGOS_SEGURANCA.EXPRESSAO_INVALIDA },
    );
  }
  const profundidade = medirProfundidadeAgrupadores(src);
  if (profundidade > (opcoes.maxProfundidade ?? LIMITES_MOTOR.NERDAMER_MAX_PROFUNDIDADE)) {
    throw new ErroSegurancaMotor(
      CODIGOS_SEGURANCA.PROFUNDIDADE_EXCEDIDA,
      'Expressão simbólica excede o limite de aninhamento.',
      { codigo: CODIGOS_SEGURANCA.PROFUNDIDADE_EXCEDIDA, observado: profundidade },
    );
  }
  return src;
}

/** Limita a quantidade de amostras de uma grade/série. */
export function limitarAmostras(pedido, fallback = 401) {
  const numero = Number(pedido);
  const base = Number.isFinite(numero) && numero > 0 ? Math.floor(numero) : fallback;
  return Math.min(base, LIMITES_MOTOR.AMOSTRAS_MAX_POR_SERIE);
}

/**
 * Passo de uma grade que percorre `[lo, hi]`. Preserva o passo original em
 * domínios normais e o aumenta quando o intervalo exigiria mais que
 * `maxPontos` iterações (proteção contra domínio gigante vindo de deck).
 */
export function passoGrade(lo, hi, passoOriginal = 1, maxPontos = 200) {
  const passo = Number(passoOriginal);
  const span = Math.abs(Number(hi) - Number(lo));
  if (!Number.isFinite(span) || span <= 0) return Number.isFinite(passo) && passo > 0 ? passo : 1;
  const base = Number.isFinite(passo) && passo > 0 ? passo : 1;
  return Math.max(base, span / Math.max(1, maxPontos));
}
