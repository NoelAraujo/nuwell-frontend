/**
 * Expande definições auxiliares simples após vírgula ou ponto-e-vírgula em expressões LaTeX
 * (ex.: `z(x,y) = \sin(r)/r, r = \sqrt{x^2+y^2}` → `z(x,y) = \sin((\sqrt{x^2+y^2}))/(\sqrt{x^2+y^2})`).
 *
 * Regras de segurança para não quebrar sistemas, curvas paramétricas nem PVIs:
 * - Não divide dentro de parênteses/colchetes/chaves nem em expressões com `\begin{...}`.
 * - Só aceita como definição auxiliar um identificador isolado (`r`, `\omega`, etc.) que
 *   **apareça realmente** na expressão principal (ou em outra definição auxiliar usada por ela).
 * - Rejeita definições cujo lado esquerdo seja chamada de função (`y(0)=1`, `y(t)=\sin(t)`),
 *   derivada (`y'=...`), ou contenha operadores (`x + y = 3`).
 * - Protege comandos LaTeX (`\sqrt`, `\frac`, `\right`), palavras (`sin`, `cos`, `arccos`)
 *   e impede ciclos (`a = b, b = a`).
 */

const COMANDOS_ESPACO = /^(?:\\[,;:!]|\\q?quad|\\enspace|\\space|~|\s)+/;
const CONECTOR_TEXTO = /^(?:\\text\s*\{\s*(?:onde|com|para|sendo|where|with|for)\s*\}|(?:onde|com|where|with)\b)\s*/i;
const IDENTIFICADOR_AUX = /^(?:([a-zA-Z])|(\\[a-zA-Z]+))$/;
const COMANDOS_NAO_VARIAVEL = new Set([
  '\\sin',
  '\\cos',
  '\\tan',
  '\\sec',
  '\\csc',
  '\\cot',
  '\\arcsin',
  '\\arccos',
  '\\arctan',
  '\\sinh',
  '\\cosh',
  '\\tanh',
  '\\exp',
  '\\ln',
  '\\log',
  '\\sqrt',
  '\\frac',
  '\\left',
  '\\right',
  '\\text',
  '\\mathrm',
  '\\mathbf',
  '\\operatorname',
  '\\sum',
  '\\prod',
  '\\int',
  '\\lim',
]);

/** Divide `fonte` em vírgulas/ponto-e-vírgula apenas no nível 0 (fora de `()`, `[]`, `{}`). */
function dividirNivelZero(fonte: string): string[] {
  const partes: string[] = [];
  let nivelParen = 0;
  let nivelColchete = 0;
  let nivelChave = 0;
  let inicio = 0;

  for (let i = 0; i < fonte.length; i++) {
    const ch = fonte[i]!;
    if (ch === '\\') {
      // Pula comando de 1 símbolo como `\,`, `\;`, `\{`, `\}`.
      i++;
      continue;
    }
    if (ch === '(') nivelParen++;
    else if (ch === ')') nivelParen = Math.max(0, nivelParen - 1);
    else if (ch === '[') nivelColchete++;
    else if (ch === ']') nivelColchete = Math.max(0, nivelColchete - 1);
    else if (ch === '{') nivelChave++;
    else if (ch === '}') nivelChave = Math.max(0, nivelChave - 1);
    else if ((ch === ',' || ch === ';') && nivelParen === 0 && nivelColchete === 0 && nivelChave === 0) {
      partes.push(fonte.slice(inicio, i));
      inicio = i + 1;
    }
  }
  partes.push(fonte.slice(inicio));
  return partes;
}

/** Encontra o único `=` de nível 0; retorna `-1` se houver 0 ou mais de 1, ou desigualdade (`<=`, `>=`, `!=`). */
function indiceIgualUnicoNivelZero(segmento: string): number {
  let nivelParen = 0;
  let nivelColchete = 0;
  let nivelChave = 0;
  let encontrado = -1;

  for (let i = 0; i < segmento.length; i++) {
    const ch = segmento[i]!;
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === '(') nivelParen++;
    else if (ch === ')') nivelParen = Math.max(0, nivelParen - 1);
    else if (ch === '[') nivelColchete++;
    else if (ch === ']') nivelColchete = Math.max(0, nivelColchete - 1);
    else if (ch === '{') nivelChave++;
    else if (ch === '}') nivelChave = Math.max(0, nivelChave - 1);
    else if (ch === '=' && nivelParen === 0 && nivelColchete === 0 && nivelChave === 0) {
      const ant = segmento[i - 1];
      const prox = segmento[i + 1];
      if (ant === '<' || ant === '>' || ant === '!' || prox === '=') return -1;
      if (encontrado !== -1) return -1;
      encontrado = i;
    }
  }
  return encontrado;
}

function limparPrefixoAuxiliar(texto: string): string {
  let atual = texto.trim();
  let anterior = '';
  while (atual !== anterior) {
    anterior = atual;
    atual = atual.replace(COMANDOS_ESPACO, '').replace(CONECTOR_TEXTO, '').trim();
  }
  return atual;
}

function extrairDefinicaoAuxiliar(segmento: string): { nome: string; valor: string } | null {
  const limpo = limparPrefixoAuxiliar(segmento);
  if (!limpo) return null;
  const eq = indiceIgualUnicoNivelZero(limpo);
  if (eq <= 0) return null;

  const esquerda = limpo.slice(0, eq).trim();
  const direita = limpo.slice(eq + 1).trim();
  if (!direita) return null;

  const match = IDENTIFICADOR_AUX.exec(esquerda);
  if (!match) return null;
  const nome = match[0];
  if (nome.startsWith('\\') && COMANDOS_NAO_VARIAVEL.has(nome)) return null;
  return { nome, valor: direita };
}

/** Verifica se `nome` aparece como símbolo isolado na expressão (sem colidir com comandos/palavras). */
function contemSimbolo(expressao: string, nome: string): boolean {
  return substituirSimbolo(expressao, nome, '__HIT__') !== expressao;
}

/** Substitui ocorrências isoladas de `nome` em `expressao` por `substituto`, respeitando comandos LaTeX e palavras. */
function substituirSimbolo(expressao: string, nome: string, substituto: string): string {
  if (nome.startsWith('\\')) {
    let resultado = '';
    let i = 0;
    while (i < expressao.length) {
      if (expressao.startsWith(nome, i)) {
        const fim = i + nome.length;
        const prox = expressao[fim] ?? '';
        if (!/[a-zA-Z_]/.test(prox)) {
          resultado += substituto;
          i = fim;
          continue;
        }
      }
      resultado += expressao[i]!;
      i++;
    }
    return resultado;
  }

  // Variável de 1 letra: nunca casa dentro de comandos `\foo`, palavras (`sin`, `arccos`) ou subscritos (`r_1`).
  let resultado = '';
  let i = 0;
  while (i < expressao.length) {
    const ch = expressao[i]!;
    if (ch === '\\') {
      // Consome o comando inteiro (`\sin`, `\sqrt`, `\,`, etc.) sem tocar nas letras dele.
      let j = i + 1;
      if (j < expressao.length && /[a-zA-Z]/.test(expressao[j]!)) {
        while (j < expressao.length && /[a-zA-Z]/.test(expressao[j]!)) j++;
      } else if (j < expressao.length) {
        j++;
      }
      resultado += expressao.slice(i, j);
      i = j;
      continue;
    }
    if (ch === nome) {
      const ant = i > 0 ? expressao[i - 1]! : '';
      const prox = i + 1 < expressao.length ? expressao[i + 1]! : '';
      const isolado = !/[a-zA-Z_]/.test(ant) && !/[a-zA-Z0-9_]/.test(prox);
      if (isolado) {
        resultado += substituto;
        i++;
        continue;
      }
    }
    resultado += ch;
    i++;
  }
  return resultado;
}

/**
 * Tenta expandir definições auxiliares após vírgula/ponto-e-vírgula.
 * Retorna `null` se não houver definições auxiliares válidas ou se nenhuma for usada pela expressão principal.
 */
export function expandirDefinicoesAuxiliares(latex: string): string | null {
  const fonte = String(latex ?? '').trim();
  if (!fonte || /\\begin\s*\{/.test(fonte)) return null;

  const partes = dividirNivelZero(fonte);
  if (partes.length < 2) return null;

  const principal = partes[0]!.trim();
  if (!principal) return null;

  const definicoes = new Map<string, string>();
  for (let i = 1; i < partes.length; i++) {
    const def = extrairDefinicaoAuxiliar(partes[i]!);
    if (!def) return null;
    if (definicoes.has(def.nome)) return null;
    definicoes.set(def.nome, def.valor);
  }
  if (definicoes.size === 0) return null;

  // Resolve dependências entre definições auxiliares (ex.: u = r^2, r = \sqrt{x^2+y^2}) detectando ciclos.
  const resolvidas = new Map<string, string>();
  const visitando = new Set<string>();

  function resolver(nome: string): string | null {
    if (resolvidas.has(nome)) return resolvidas.get(nome)!;
    if (visitando.has(nome)) return null;
    visitando.add(nome);
    let valor = definicoes.get(nome)!;
    for (const outra of definicoes.keys()) {
      if (!contemSimbolo(valor, outra)) continue;
      if (outra === nome) return null;
      const expandida = resolver(outra);
      if (expandida === null) return null;
      valor = substituirSimbolo(valor, outra, `(${expandida})`);
    }
    visitando.delete(nome);
    resolvidas.set(nome, valor);
    return valor;
  }

  for (const nome of definicoes.keys()) {
    if (resolver(nome) === null) return null;
  }

  // Cada definição auxiliar precisa ser usada na principal ou em outra definição usada pela principal.
  const usadasDiretamente = [...definicoes.keys()].filter((nome) => contemSimbolo(principal, nome));
  if (usadasDiretamente.length === 0) return null;

  const alcancaveis = new Set<string>(usadasDiretamente);
  let cresceu = true;
  while (cresceu) {
    cresceu = false;
    for (const nome of [...alcancaveis]) {
      const bruto = definicoes.get(nome)!;
      for (const outra of definicoes.keys()) {
        if (!alcancaveis.has(outra) && contemSimbolo(bruto, outra)) {
          alcancaveis.add(outra);
          cresceu = true;
        }
      }
    }
  }
  if (alcancaveis.size !== definicoes.size) return null;

  let expandida = principal;
  for (const nome of usadasDiretamente) {
    const valor = resolvidas.get(nome)!;
    expandida = substituirSimbolo(expandida, nome, `(${valor})`);
  }

  return expandida === principal ? null : expandida;
}
