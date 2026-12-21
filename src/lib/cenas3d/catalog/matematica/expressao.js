// Fórmulas escritas pelo professor. Só aritmética e funções conhecidas: o texto nunca é executado como JavaScript.

const FUNCOES = {
  sen: Math.sin,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  tg: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  sqrt: Math.sqrt,
  raiz: Math.sqrt,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log,
  log10: Math.log10,
  abs: Math.abs,
};
const CONSTANTES = { pi: Math.PI, π: Math.PI, e: Math.E };
const LIMITE = 400;
const PECAS = /\s*(?:(\d+(?:[.,]\d+)?(?:[eE][+-]?\d+)?|[.,]\d+)|([\p{L}_][\p{L}\p{N}_]*)|(\*\*|[-+*/^()−·×]))/uy;
const SINONIMOS = { '**': '^', '−': '-', '·': '*', '×': '*' };

function separar(texto) {
  const pecas = [];
  PECAS.lastIndex = 0;
  while (texto.slice(PECAS.lastIndex).trim()) {
    const inicio = PECAS.lastIndex;
    const achado = PECAS.exec(texto);
    if (!achado) throw Error(`Não entendi “${texto.slice(inicio).trim().slice(0, 12)}”.`);
    const [, numero, nome, sinal] = achado;
    if (numero) pecas.push({ numero: Number(numero.replace(',', '.')) });
    else if (nome) pecas.push({ nome });
    else pecas.push({ sinal: SINONIMOS[sinal] ?? sinal });
  }
  return pecas;
}

/**
 * Compila uma fórmula. `nomes` são as variáveis aceitas; a função devolvida recebe um objeto com os valores delas.
 * Aceita `2t` e `3 sen(t)` (produto sem sinal), vírgula decimal e `^` ou `**`. Lança Error com texto para o professor.
 */
function compilar(texto, nomes = []) {
  if (texto.length > LIMITE) throw Error('Fórmula muito longa.');
  const pecas = separar(texto);
  if (!pecas.length) throw Error('Escreva uma fórmula.');
  let i = 0;
  const eh = (sinal) => pecas[i]?.sinal === sinal;
  const consumir = (sinal) => eh(sinal) && ((i += 1), true);

  function soma() {
    let a = produto();
    while (eh('+') || eh('-')) {
      const [esquerda, menos] = [a, pecas[i++].sinal === '-'];
      const direita = produto();
      a = menos ? (v) => esquerda(v) - direita(v) : (v) => esquerda(v) + direita(v);
    }
    return a;
  }
  function produto() {
    let a = sinal();
    for (;;) {
      const esquerda = a;
      if (consumir('/')) {
        const direita = sinal();
        a = (v) => esquerda(v) / direita(v);
      } else if (consumir('*') || pecas[i]?.nome || pecas[i]?.numero !== undefined || eh('(')) {
        const direita = sinal();
        a = (v) => esquerda(v) * direita(v);
      } else return a;
    }
  }
  // Em matemática −x² é −(x²): a potência vem antes do sinal.
  function sinal() {
    if (consumir('-')) {
      const a = sinal();
      return (v) => -a(v);
    }
    return consumir('+') ? sinal() : potencia();
  }
  function potencia() {
    const base = atomo();
    if (!consumir('^')) return base;
    const expoente = sinal();
    return (v) => base(v) ** expoente(v);
  }
  function parenteses() {
    const a = soma();
    if (!consumir(')')) throw Error('Falta fechar um parêntese.');
    return a;
  }
  function atomo() {
    const peca = pecas[i++];
    if (peca?.numero !== undefined) return () => peca.numero;
    if (peca?.sinal === '(') return parenteses();
    const nome = peca?.nome;
    if (!nome) throw Error(peca ? `“${peca.sinal}” está fora do lugar.` : 'A fórmula está incompleta.');
    if (nomes.includes(nome)) return (v) => v[nome];
    if (Object.hasOwn(FUNCOES, nome)) {
      if (!consumir('(')) throw Error(`Use parênteses: ${nome}(…).`);
      const [f, a] = [FUNCOES[nome], parenteses()];
      return (v) => f(a(v));
    }
    if (Object.hasOwn(CONSTANTES, nome)) return () => CONSTANTES[nome];
    throw Error(`Não conheço “${nome}”.${nomes.length ? ` Use ${nomes.join(', ')}, pi e funções como sen().` : ''}`);
  }

  const formula = soma();
  if (i < pecas.length) throw Error(`“${pecas[i].sinal}” está fora do lugar.`);
  return formula;
}

export { compilar };
