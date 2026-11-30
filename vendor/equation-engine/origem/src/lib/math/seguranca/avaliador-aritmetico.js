/**
 * @module math/seguranca/avaliador-aritmetico
 * @description Avaliador aritmético por whitelist, sem `eval`/`Function`.
 *
 * Substitui o `new Function` de `ode-field/ode-math.js`. A gramática aceita:
 *   - números decimais/científicos (`1`, `2.5`, `.5`, `1e-3`);
 *   - variáveis declaradas pelo chamador;
 *   - constantes declaradas (`pi`, `e`, ...);
 *   - funções de uma tabela fixa, chamadas com parênteses;
 *   - `+ - * / ^ ** %` e parênteses.
 * Multiplicação implícita é aceita só no caso que o código antigo traduzia:
 * número seguido de identificador (`2x`, `2 sin(x)`), nunca `x y`.
 * Qualquer outro token/identificador/estrutura lança `ErroSegurancaMotor`.
 */

import {
  CODIGOS_SEGURANCA,
  ErroSegurancaMotor,
  LIMITES_MOTOR,
  contarTokensAproximado,
  medirCadeiaPotencia,
  medirProfundidadeAgrupadores,
} from './limites.js';

function falha(mensagem) {
  throw new ErroSegurancaMotor(
    CODIGOS_SEGURANCA.EXPRESSAO_INVALIDA,
    mensagem,
    { codigo: CODIGOS_SEGURANCA.EXPRESSAO_INVALIDA },
  );
}

function tokenizar(texto, opcoes) {
  const src = String(texto ?? '');
  const maxCaracteres = opcoes.maxCaracteres ?? LIMITES_MOTOR.ODE_MAX_CARACTERES;
  if (!src.trim()) falha('Expressão vazia.');
  if (src.length > maxCaracteres) {
    throw new ErroSegurancaMotor(
      CODIGOS_SEGURANCA.ENTRADA_MUITO_LONGA,
      `Expressão excede o limite de ${maxCaracteres} caracteres.`,
      { codigo: CODIGOS_SEGURANCA.ENTRADA_MUITO_LONGA, limite: maxCaracteres, observado: src.length },
    );
  }
  const profundidade = medirProfundidadeAgrupadores(src);
  const maxProfundidade = opcoes.maxProfundidade ?? LIMITES_MOTOR.ODE_MAX_PROFUNDIDADE;
  if (profundidade > maxProfundidade) {
    throw new ErroSegurancaMotor(
      CODIGOS_SEGURANCA.PROFUNDIDADE_EXCEDIDA,
      `Expressão excede o limite de ${maxProfundidade} níveis.`,
      { codigo: CODIGOS_SEGURANCA.PROFUNDIDADE_EXCEDIDA, limite: maxProfundidade, observado: profundidade },
    );
  }
  const maxTokens = opcoes.maxTokens ?? LIMITES_MOTOR.ODE_MAX_TOKENS;
  const tokens = contarTokensAproximado(src);
  if (tokens > maxTokens) {
    throw new ErroSegurancaMotor(
      CODIGOS_SEGURANCA.LIMITE_EXCEDIDO,
      `Expressão excede o limite de ${maxTokens} tokens.`,
      { codigo: CODIGOS_SEGURANCA.LIMITE_EXCEDIDO, limite: maxTokens, observado: tokens },
    );
  }

  const maxCadeia = opcoes.maxCadeiaPotencia ?? LIMITES_MOTOR.ODE_MAX_CADEIA_POTENCIA;
  const cadeia = medirCadeiaPotencia(src);
  if (cadeia > maxCadeia) {
    throw new ErroSegurancaMotor(
      CODIGOS_SEGURANCA.LIMITE_EXCEDIDO,
      `Cadeia de potência excede o limite de ${maxCadeia}.`,
      { codigo: CODIGOS_SEGURANCA.LIMITE_EXCEDIDO, limite: maxCadeia, observado: cadeia },
    );
  }

  const lista = [];
  let i = 0;
  while (i < src.length) {
    const char = src[i];
    if (/\s/.test(char)) { i += 1; continue; }
    if (char === '*' && src[i + 1] === '*') {
      lista.push({ tipo: 'op', valor: '^' });
      i += 2;
      continue;
    }
    if ('+-*/^%(),'.includes(char)) {
      lista.push({ tipo: char === '(' || char === ')' || char === ',' ? char : 'op', valor: char });
      i += 1;
      continue;
    }
    if (char === '.' && !/\d/.test(src[i + 1] || '')) falha('Ponto decimal isolado.');
    if (/\d/.test(char) || (char === '.' && /\d/.test(src[i + 1] || ''))) {
      const match = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
      if (!match) falha('Número inválido.');
      const numero = Number(match[0]);
      if (!Number.isFinite(numero)) falha('Número não finito.');
      lista.push({ tipo: 'num', valor: numero });
      i += match[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      const match = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
      lista.push({ tipo: 'id', valor: match[0] });
      i += match[0].length;
      continue;
    }
    // Aspas, `;`, `=`, `:`, `\`, `{`, `}`, `[`, `]`, `$`, crase e qualquer
    // outro símbolo caem aqui: a whitelist é explícita.
    falha(`Caractere não permitido: ${JSON.stringify(char)}.`);
  }

  // Multiplicação implícita `2x`, `2 sin(x)`, `2pi` — apenas número seguido de
  // identificador, que é exatamente o caso traduzido pelo código anterior.
  const saida = [];
  for (let indice = 0; indice < lista.length; indice += 1) {
    const atual = lista[indice];
    const proximo = lista[indice + 1];
    saida.push(atual);
    if (atual.tipo === 'num' && proximo?.tipo === 'id') {
      saida.push({ tipo: 'op', valor: '*' });
    }
  }
  return saida;
}

/**
 * Compila uma expressão para `(args: number[]) => number`.
 *
 * @param {string} texto
 * @param {{
 *   variaveis?: string[],
 *   constantes?: Record<string, number>,
 *   funcoes?: Record<string, { aridade: number, aplicar: (...args: number[]) => number }>,
 *   maxCaracteres?: number,
 *   maxProfundidade?: number,
 *   maxTokens?: number,
 * }} opcoes
 */
export function compilarExpressaoAritmetica(texto, opcoes = {}) {
  const variaveis = new Map((opcoes.variaveis ?? []).map((nome, indice) => [nome, indice]));
  const constantes = new Map(Object.entries(opcoes.constantes ?? {}));
  const funcoes = new Map(Object.entries(opcoes.funcoes ?? {}));
  const tokens = tokenizar(texto, opcoes);
  let indice = 0;

  const olhar = () => tokens[indice];
  const consumir = (tipoEsperado, valorEsperado) => {
    const token = tokens[indice];
    if (!token) falha('Expressão terminou antes do esperado.');
    if (token.tipo !== tipoEsperado || (valorEsperado !== undefined && token.valor !== valorEsperado)) {
      falha(`Esperado ${valorEsperado ?? tipoEsperado}.`);
    }
    indice += 1;
    return token;
  };

  function expressao() {
    let esquerda = produto();
    while (olhar()?.tipo === 'op' && (olhar().valor === '+' || olhar().valor === '-')) {
      const operador = consumir('op').valor;
      const direita = produto();
      const anterior = esquerda;
      esquerda = operador === '+'
        ? (args) => anterior(args) + direita(args)
        : (args) => anterior(args) - direita(args);
    }
    return esquerda;
  }

  function produto() {
    let esquerda = unario();
    while (olhar()?.tipo === 'op' && ['*', '/', '%'].includes(olhar().valor)) {
      const operador = consumir('op').valor;
      const direita = unario();
      const anterior = esquerda;
      if (operador === '*') esquerda = (args) => anterior(args) * direita(args);
      else if (operador === '/') esquerda = (args) => anterior(args) / direita(args);
      else esquerda = (args) => anterior(args) % direita(args);
    }
    return esquerda;
  }

  function unario() {
    if (olhar()?.tipo === 'op' && (olhar().valor === '+' || olhar().valor === '-')) {
      const operador = consumir('op').valor;
      const valor = unario();
      return operador === '+' ? valor : (args) => -valor(args);
    }
    return potencia();
  }

  function potencia() {
    const base = primario();
    if (olhar()?.tipo === 'op' && olhar().valor === '^') {
      consumir('op', '^');
      const expoente = unario();
      return (args) => Math.pow(base(args), expoente(args));
    }
    return base;
  }

  function primario() {
    const token = olhar();
    if (!token) falha('Expressão incompleta.');
    if (token.tipo === 'num') {
      consumir('num');
      const valor = token.valor;
      return () => valor;
    }
    if (token.tipo === '(') {
      consumir('(');
      const interno = expressao();
      consumir(')');
      return interno;
    }
    if (token.tipo === 'id') {
      consumir('id');
      const nome = token.valor;
      if (olhar()?.tipo === '(') {
        const funcao = funcoes.get(nome);
        if (!funcao) falha(`Função não permitida: ${nome}.`);
        consumir('(');
        const argumentos = [];
        if (olhar()?.tipo !== ')') {
          argumentos.push(expressao());
          while (olhar()?.tipo === ',') {
            consumir(',');
            argumentos.push(expressao());
          }
        }
        consumir(')');
        if (funcao.aridade >= 0 && argumentos.length !== funcao.aridade) {
          falha(`Função ${nome} espera ${funcao.aridade} argumento(s).`);
        }
        if (funcao.aridade < 0 && argumentos.length < 1) {
          falha(`Função ${nome} espera ao menos um argumento.`);
        }
        const aplicar = funcao.aplicar;
        if (argumentos.length === 1) {
          const a = argumentos[0];
          return (args) => aplicar(a(args));
        }
        if (argumentos.length === 2) {
          const a = argumentos[0];
          const b = argumentos[1];
          return (args) => aplicar(a(args), b(args));
        }
        return (args) => aplicar(...argumentos.map((argumento) => argumento(args)));
      }
      if (funcoes.has(nome)) falha(`Função ${nome} exige parênteses.`);
      if (constantes.has(nome)) {
        const valor = constantes.get(nome);
        return () => valor;
      }
      if (variaveis.has(nome)) {
        const posicao = variaveis.get(nome);
        return (args) => args[posicao];
      }
      falha(`Identificador não permitido: ${nome}.`);
    }
    falha('Token inesperado.');
    return null;
  }

  const raiz = expressao();
  if (indice !== tokens.length) falha('Sobra de tokens na expressão.');
  return (args) => raiz(args);
}
