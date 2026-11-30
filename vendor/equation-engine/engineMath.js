import { all, create } from "mathjs";
import nerdamer from "nerdamer";
import {
  CODIGOS_SEGURANCA,
  ErroSegurancaMotor,
  validarExpressao,
} from "./origem/src/lib/math/seguranca/limites.js";

/**
 * Instância interna do mathjs.
 *
 * O motor precisa de `evaluate`/`parse`/`compile`/`derivative` para os seus
 * próprios solvers, mas a instância NÃO é mais exportada por `entry.js`:
 * nenhum consumidor externo recebe `math` inteiro, então `import`,
 * `createUnit`, `simplify`, `resolve`, `help` e `typed` não atravessam a
 * fronteira pública. As chamadas que recebem texto passam pelo validador
 * abaixo (tamanho, profundidade, tokens, cadeia de potência e AST permitida).
 */
const mathBase = create(all, {
  number: "number",
  precision: 64,
  predictable: true,
});

const PROPS_BLOQUEADAS = new Set([
  "import",
  "createUnit",
  "simplify",
  "resolve",
  "help",
  "typed",
  "config",
  "reviver",
  "replacer",
]);

/** Nós que não têm uso matemático legítimo no motor e abrem superfície. */
const TIPOS_NO_PROIBIDOS = new Set([
  "AccessorNode",
  "FunctionAssignmentNode",
  "BlockNode",
  "ConditionalNode",
  "ObjectNode",
  "UnitNode",
  "IndexNode",
]);

/** Funções que mudam estado, reparseiam texto ou executam código. */
const FUNCOES_PROIBIDAS = new Set([
  "import",
  "createUnit",
  "evaluate",
  "parse",
  "simplify",
  "derivative",
  "resolve",
  "help",
  "typed",
  "compile",
  "config",
  "reviver",
  "replacer",
  "constructor",
  "__proto__",
  "prototype",
  "Function",
  "eval",
]);

const SIMBOLOS_PROIBIDOS = new Set([
  "constructor",
  "__proto__",
  "prototype",
  "globalThis",
  "process",
  "require",
  "module",
  "exports",
  "window",
  "document",
  "Function",
  "eval",
  "this",
]);

const CACHE_VALIDACAO_MAX = 100;
const cacheValidacao = new Map();

function lembrar(chave, valor) {
  if (cacheValidacao.size >= CACHE_VALIDACAO_MAX) {
    const primeira = cacheValidacao.keys().next().value;
    cacheValidacao.delete(primeira);
  }
  cacheValidacao.set(chave, valor);
}

function erroAst(mensagem, node) {
  return new ErroSegurancaMotor(
    CODIGOS_SEGURANCA.EXPRESSAO_INVALIDA,
    mensagem,
    { codigo: CODIGOS_SEGURANCA.EXPRESSAO_INVALIDA, no: node?.type ?? null },
  );
}

/**
 * Percorre a AST iterativamente (a soma gigante da fixture é uma árvore
 * esquerdada de 5.000 níveis: recursão aqui estouraria a pilha). Rejeita
 * acesso a propriedade, atribuição de função, bloco, objeto, unidade,
 * indexação e as funções/símbolos que reparseiam ou executam.
 */
function validarAst(raiz) {
  const pilha = [raiz];
  while (pilha.length) {
    const node = pilha.pop();
    if (!node || typeof node !== "object" || !node.type) continue;
    if (TIPOS_NO_PROIBIDOS.has(node.type)) {
      throw erroAst(`Nó mathjs não permitido: ${node.type}.`, node);
    }
    if (node.type === "FunctionNode") {
      const nome = node.fn?.name ?? node.name ?? "";
      if (!nome || FUNCOES_PROIBIDAS.has(nome)) {
        throw erroAst(`Função mathjs não permitida: ${nome || "?"}.`, node);
      }
    } else if (node.type === "SymbolNode") {
      if (SIMBOLOS_PROIBIDOS.has(node.name)) {
        throw erroAst(`Símbolo mathjs não permitido: ${node.name}.`, node);
      }
    } else if (node.type === "ConstantNode") {
      if (typeof node.value === "string") {
        throw erroAst("String não é permitida em expressão matemática.", node);
      }
    }
    if (typeof node.forEach === "function") {
      node.forEach((filho) => pilha.push(filho));
    }
  }
}

function validarTexto(expr) {
  if (typeof expr !== "string") {
    // `evaluate`/`parse`/`compile` só recebem texto. Aceitar um Node/objeto
    // abriria um caminho para pular a validação de AST.
    throw new ErroSegurancaMotor(
      CODIGOS_SEGURANCA.EXPRESSAO_INVALIDA,
      "A expressão deve ser texto.",
      { codigo: CODIGOS_SEGURANCA.EXPRESSAO_INVALIDA },
    );
  }
  const emCache = cacheValidacao.get(expr);
  if (emCache === true) return;
  if (emCache instanceof Error) throw emCache;

  try {
    validarExpressao(expr);
    const node = mathBase.parse(expr);
    validarAst(node);
    lembrar(expr, true);
  } catch (error) {
    lembrar(expr, error);
    throw error;
  }
}

function avaliar(expr, ...resto) {
  validarTexto(expr);
  return mathBase.evaluate(expr, ...resto);
}

function analisar(expr, ...resto) {
  validarTexto(expr);
  return mathBase.parse(expr, ...resto);
}

function compilar(expr, ...resto) {
  validarTexto(expr);
  return mathBase.compile(expr, ...resto);
}

function derivar(expr, ...resto) {
  if (typeof expr === "string") validarTexto(expr);
  return mathBase.derivative(expr, ...resto);
}

const math = new Proxy(mathBase, {
  get(alvo, prop, receptor) {
    if (PROPS_BLOQUEADAS.has(prop)) return undefined;
    if (prop === "evaluate") return avaliar;
    if (prop === "parse") return analisar;
    if (prop === "compile") return compilar;
    if (prop === "derivative") return derivar;
    return Reflect.get(alvo, prop, receptor);
  },
});

/**
 * Avaliação numérica pública e validada. Substitui o antigo `engine.math`
 * exposto pelo bundle: o chamador não recebe a instância mathjs, só o valor.
 */
export function avaliarExpressao(expr, escopo = {}) {
  return avaliar(expr, escopo);
}

export { math, nerdamer };
