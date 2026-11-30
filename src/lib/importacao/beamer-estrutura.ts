/** Estruturas semânticas preservadas pelo importador Beamer. */
import { parseMathText } from '../math/mathText.ts';

export interface ListItem {
  texto: string;
  rotulo?: string;
  filhos?: ListItem[];
  ordenadaFilhos?: boolean;
  /** Resposta do exercício: aparece numa caixa ao lado do item, num passo próprio. */
  solucao?: string;
}

export type ConteudoCaixa =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'equacao'; latex: string }
  | { tipo: 'lista'; estrutura: ListItem[]; ordenada: boolean };

export interface AmbienteLista {
  nome: 'itemize' | 'enumerate' | 'description';
  corpo: string;
}

/** Ambientes cujo conteúdo vira equação/lista; compartilhados pelo inspetor de caixas e pelo parser de frames. */
export const AMBIENTES_MATEMATICOS =
  /^(equation\*?|align\*?|alignat\*?|flalign\*?|gather\*?|multline\*?|displaymath|aligned\*?|alignedat\*?|gathered\*?)$/;
export const AMBIENTES_LISTA = /^(itemize|enumerate|description)$/;
const AMBIENTES_WRAPPER_CAIXA = /^(center|flushleft|flushright|quote|quotation)$/;

/** Extrai argumento opcional `[...]` inicial respeitando escapes, `{...}` e `[...]` aninhados. */
export function colcheteOpcional(s: string, inicio = 0): { valor: string; fim: number } | null {
  let p = inicio;
  while (p < s.length && /\s/.test(s[p]!)) p++;
  if (s[p] !== '[') return null;
  const comeco = ++p;
  let colchetes = 1;
  let chaves = 0;
  for (; p < s.length; p++) {
    const ch = s[p]!;
    if (ch === '\\') {
      p++;
      continue;
    }
    if (ch === '{') {
      chaves++;
      continue;
    }
    if (ch === '}') {
      if (chaves > 0) chaves--;
      continue;
    }
    if (chaves === 0) {
      if (ch === '[') colchetes++;
      else if (ch === ']' && --colchetes === 0) return { valor: s.slice(comeco, p), fim: p + 1 };
    }
  }
  return null;
}

/** Localiza `\end{nome}` balanceado a partir do início do corpo de `\begin{nome}`. */
export function encontrarFimAmbiente(
  s: string,
  inicioCorpo: number,
  nome: string,
): { inicioFechamento: number; fim: number } | null {
  const re = /\\(begin|end)\{([^}]+)\}/g;
  re.lastIndex = inicioCorpo;
  let profundidade = 1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m[2] !== nome) continue;
    profundidade += m[1] === 'begin' ? 1 : -1;
    if (profundidade === 0) return { inicioFechamento: m.index, fim: re.lastIndex };
  }
  return null;
}

function descartarOpcaoDeListaInicial(corpo: string): { corpoUtil: string; temOverlayOpcao: boolean } {
  const opt = colcheteOpcional(corpo, 0);
  if (!opt) return { corpoUtil: corpo, temOverlayOpcao: false };
  const primeiroItem = corpo.search(/\\item(?:<|\b|\s|\[)/);
  if (primeiroItem >= 0 && opt.fim <= primeiroItem) {
    if (/<[^>]*>/.test(opt.valor)) return { corpoUtil: corpo, temOverlayOpcao: true };
    return { corpoUtil: corpo.slice(opt.fim), temOverlayOpcao: false };
  }
  // A opção não está à frente do primeiro `\item`: o corpo segue inteiro.
  return { corpoUtil: corpo, temOverlayOpcao: false };
}

export interface InspecaoListaBeamer {
  antesDoPrimeiroItem: string;
  textosBrutos: string[];
  temOverlay: boolean;
  ambienteInvalido: boolean;
}

/**
 * Inspeciona recursivamente uma lista Beamer com leitura balanceada de sublistas,
 * sem sofrer com regex não-gulosa em 2+ níveis de aninhamento.
 */
export function inspecionarListaBeamer(corpo: string, profundidade = 0): InspecaoListaBeamer {
  if (profundidade > 16)
    return { antesDoPrimeiroItem: '', textosBrutos: [corpo], temOverlay: false, ambienteInvalido: true };
  const { corpoUtil, temOverlayOpcao } = descartarOpcaoDeListaInicial(corpo);
  if (temOverlayOpcao || /\\(?:only|uncover|visible|onslide|alt|temporal)\b|\\item</.test(corpoUtil)) {
    return { antesDoPrimeiroItem: '', textosBrutos: [], temOverlay: true, ambienteInvalido: false };
  }

  let antesDoPrimeiroItem = '';
  const textosBrutos: string[] = [];
  let viuItem = false;
  let cursor = 0;
  const token = /\\begin\{([^}]+)\}|\\end\{([^}]+)\}|\\item(?:\b|(?=\s|\[|<))/g;
  let m: RegExpExecArray | null;

  while ((m = token.exec(corpoUtil))) {
    if (m[2]) {
      // \end{...} solto no nível atual é inválido
      return { antesDoPrimeiroItem, textosBrutos, temOverlay: false, ambienteInvalido: true };
    }
    if (m[1]) {
      const envName = m[1];
      // Verifica se este \begin{...} está dentro de matemática inline ($...$ ou \(...\))
      const emMatematica = parseMathText(corpoUtil.slice(cursor)).some(
        (p) => p.latex !== undefined && p.text.includes(`\\begin{${envName}}`),
      );
      if (!AMBIENTES_LISTA.test(envName)) {
        if (emMatematica) continue;
        return { antesDoPrimeiroItem, textosBrutos, temOverlay: false, ambienteInvalido: true };
      }
      if (!viuItem) {
        return {
          antesDoPrimeiroItem: corpoUtil.slice(0, m.index) || '\\begin{' + envName + '}',
          textosBrutos,
          temOverlay: false,
          ambienteInvalido: true,
        };
      }
      textosBrutos.push(corpoUtil.slice(cursor, m.index));
      const fecho = encontrarFimAmbiente(corpoUtil, token.lastIndex, envName);
      if (!fecho) return { antesDoPrimeiroItem, textosBrutos, temOverlay: false, ambienteInvalido: true };
      const sub = inspecionarListaBeamer(corpoUtil.slice(token.lastIndex, fecho.inicioFechamento), profundidade + 1);
      if (sub.temOverlay) return { antesDoPrimeiroItem, textosBrutos, temOverlay: true, ambienteInvalido: false };
      if (sub.ambienteInvalido) return { antesDoPrimeiroItem, textosBrutos, temOverlay: false, ambienteInvalido: true };
      if (sub.antesDoPrimeiroItem.trim()) textosBrutos.push(sub.antesDoPrimeiroItem);
      textosBrutos.push(...sub.textosBrutos);
      cursor = fecho.fim;
      token.lastIndex = fecho.fim;
      continue;
    }
    // \item
    const trechoAntes = corpoUtil.slice(cursor, m.index);
    if (!viuItem) {
      antesDoPrimeiroItem = trechoAntes;
      viuItem = true;
    } else {
      textosBrutos.push(trechoAntes);
    }
    const rotulo = colcheteOpcional(corpoUtil, token.lastIndex);
    if (rotulo) {
      textosBrutos.push(rotulo.valor);
      token.lastIndex = rotulo.fim;
    }
    cursor = token.lastIndex;
  }

  if (!viuItem) {
    antesDoPrimeiroItem = corpoUtil;
  } else {
    textosBrutos.push(corpoUtil.slice(cursor));
  }

  return { antesDoPrimeiroItem, textosBrutos, temOverlay: false, ambienteInvalido: false };
}

function anexarTextoItem(atual: string, novo: string): string {
  const limpo = novo.trim();
  if (!limpo) return atual;
  if (!atual.trim()) return limpo;
  return `${atual.trim()} ${limpo}`;
}

/** Divide uma lista TeX em itens, mantendo os ambientes filhos em árvore. */
export function parsearItensBeamer(
  corpo: string,
  _nome: AmbienteLista['nome'],
  limparTexto: (s: string) => string,
  profundidade = 0,
): ListItem[] {
  if (profundidade > 16) return [{ texto: limparTexto(corpo) }];
  const { corpoUtil } = descartarOpcaoDeListaInicial(corpo);
  const itens: ListItem[] = [];
  const token = /\\(begin|end)\{(itemize|enumerate|description)\}|\\item(?:<[^>]*>)?(?:\b|(?=\s|\[|<))/g;
  let cursor = 0;
  let item: ListItem | undefined;
  let m: RegExpExecArray | null;
  while ((m = token.exec(corpoUtil))) {
    if (m[1] === 'end') continue;
    if (m[1] === 'begin') {
      const childName = m[2] as AmbienteLista['nome'];
      const fecho = encontrarFimAmbiente(corpoUtil, token.lastIndex, childName);
      if (!fecho) continue;
      if (item) {
        item.texto = anexarTextoItem(item.texto, limparTexto(corpoUtil.slice(cursor, m.index)));
        item.filhos ??= [];
        if (childName === 'enumerate') item.ordenadaFilhos = true;
        else if (item.ordenadaFilhos === undefined) item.ordenadaFilhos = false;
        item.filhos.push(
          ...parsearItensBeamer(
            corpoUtil.slice(token.lastIndex, fecho.inicioFechamento),
            childName,
            limparTexto,
            profundidade + 1,
          ),
        );
      }
      cursor = fecho.fim;
      token.lastIndex = fecho.fim;
      continue;
    }
    if (!m[0].startsWith('\\item')) continue;
    const antes = corpoUtil.slice(cursor, m.index);
    if (item) {
      item.texto = anexarTextoItem(item.texto, limparTexto(antes));
      itens.push(item);
    } else if (!itens.length && limparTexto(antes).trim()) {
      return [];
    }
    const label = colcheteOpcional(corpoUtil, token.lastIndex);
    item = { texto: '', ...(label && { rotulo: limparTexto(label.valor) }) };
    if (label) token.lastIndex = label.fim;
    cursor = token.lastIndex;
  }
  if (item) {
    const resto = corpoUtil.slice(cursor).replace(/\\end\{(?:itemize|enumerate|description)\}/g, '');
    item.texto = anexarTextoItem(item.texto, limparTexto(resto));
    itens.push(item);
  }
  return itens.map((i) => ({ ...i, texto: i.texto.trim() })).filter((i) => i.texto || i.rotulo || i.filhos?.length);
}

export interface InspecaoCaixaBeamer {
  possuiAmbienteNaoSuportado: boolean;
  possuiOverlay: boolean;
  textosBrutos: string[];
}

/**
 * Inspeciona o conteúdo de uma caixa Beamer respeitando matemática display,
 * listas aninhadas em múltiplos níveis e ambientes de alinhamento/citação.
 */
export function inspecionarConteudoCaixa(corpo: string, profundidade = 0): InspecaoCaixaBeamer {
  if (profundidade > 16) return { possuiAmbienteNaoSuportado: true, possuiOverlay: false, textosBrutos: [] };
  if (/\\(?:only|uncover|visible|onslide|alt|temporal)\b|\\item</.test(corpo)) {
    return { possuiAmbienteNaoSuportado: false, possuiOverlay: true, textosBrutos: [] };
  }
  const textosBrutos: string[] = [];
  let p = 0;
  let acumulado = '';

  while (p < corpo.length) {
    const quebra = /^\\\\(?:\s*\[[^\]]*\])?/.exec(corpo.slice(p));
    if (quebra) {
      acumulado += '\n';
      p += quebra[0].length;
      continue;
    }
    if (corpo.startsWith('$$', p) || corpo.startsWith('\\[', p)) {
      if (acumulado) {
        textosBrutos.push(acumulado);
        acumulado = '';
      }
      const delim = corpo.startsWith('$$', p) ? '$$' : '\\]';
      const end = corpo.indexOf(delim, p + 2);
      if (end < 0) return { possuiAmbienteNaoSuportado: true, possuiOverlay: false, textosBrutos };
      p = end + 2;
      continue;
    }
    if (corpo.startsWith('\\begin{', p)) {
      // Verifica se está dentro de matemática inline ($...$ ou \(...\)) no acumulado/restante
      const m = /^\\begin\{([^}]+)\}/.exec(corpo.slice(p));
      if (!m) {
        acumulado += corpo[p++];
        continue;
      }
      const nome = m[1]!;
      const fecho = encontrarFimAmbiente(corpo, p + m[0].length, nome);
      if (!fecho) return { possuiAmbienteNaoSuportado: true, possuiOverlay: false, textosBrutos };
      const corpoEnv = corpo.slice(p + m[0].length, fecho.inicioFechamento);
      if (acumulado) {
        textosBrutos.push(acumulado);
        acumulado = '';
      }
      if (AMBIENTES_MATEMATICOS.test(nome)) {
        p = fecho.fim;
        continue;
      }
      if (AMBIENTES_LISTA.test(nome)) {
        const inspLista = inspecionarListaBeamer(corpoEnv, profundidade + 1);
        if (inspLista.temOverlay) return { possuiAmbienteNaoSuportado: false, possuiOverlay: true, textosBrutos };
        if (inspLista.ambienteInvalido) return { possuiAmbienteNaoSuportado: true, possuiOverlay: false, textosBrutos };
        if (inspLista.antesDoPrimeiroItem.trim()) textosBrutos.push(inspLista.antesDoPrimeiroItem);
        textosBrutos.push(...inspLista.textosBrutos);
        p = fecho.fim;
        continue;
      }
      if (AMBIENTES_WRAPPER_CAIXA.test(nome)) {
        const sub = inspecionarConteudoCaixa(corpoEnv, profundidade + 1);
        if (sub.possuiOverlay) return { possuiAmbienteNaoSuportado: false, possuiOverlay: true, textosBrutos };
        if (sub.possuiAmbienteNaoSuportado)
          return { possuiAmbienteNaoSuportado: true, possuiOverlay: false, textosBrutos };
        textosBrutos.push(...sub.textosBrutos);
        p = fecho.fim;
        continue;
      }
      return { possuiAmbienteNaoSuportado: true, possuiOverlay: false, textosBrutos };
    }
    // Se abrir matemática inline $...$ ou \(...\), consome inteira para não confundir \begin{bmatrix} interno
    if (corpo.startsWith('\\(', p)) {
      const end = corpo.indexOf('\\)', p + 2);
      if (end >= 0) {
        acumulado += corpo.slice(p, end + 2);
        p = end + 2;
        continue;
      }
    }
    if (corpo[p] === '$' && (p === 0 || corpo[p - 1] !== '\\')) {
      const mInline = /^\$(?:\\.|[^$\\\n])+\$/.exec(corpo.slice(p));
      if (mInline) {
        acumulado += mInline[0];
        p += mInline[0].length;
        continue;
      }
    }
    acumulado += corpo[p++];
  }
  if (acumulado) textosBrutos.push(acumulado);
  return { possuiAmbienteNaoSuportado: false, possuiOverlay: false, textosBrutos };
}

/** Separa prosa, matemática display e listas para o conteúdo estruturado de caixas. */
export function parsearConteudoCaixa(
  corpo: string,
  limparTexto: (s: string) => string,
  profundidade = 0,
): ConteudoCaixa[] {
  if (profundidade > 16) {
    const t = limparTexto(corpo);
    return t ? [{ tipo: 'texto', texto: t }] : [];
  }
  const resultado: ConteudoCaixa[] = [];
  let p = 0;
  let acumulado = '';
  const flush = () => {
    const texto = limparTexto(acumulado);
    if (texto) resultado.push({ tipo: 'texto', texto });
    acumulado = '';
  };

  while (p < corpo.length) {
    const quebra = /^\\\\(?:\s*\[[^\]]*\])?/.exec(corpo.slice(p));
    if (quebra) {
      acumulado += '\n';
      p += quebra[0].length;
      continue;
    }
    if (corpo.startsWith('$$', p) || corpo.startsWith('\\[', p)) {
      flush();
      const delim = corpo.startsWith('$$', p) ? '$$' : '\\]';
      const end = corpo.indexOf(delim, p + 2);
      if (end < 0) {
        acumulado += corpo.slice(p);
        break;
      }
      const latex = corpo.slice(p + 2, end).trim();
      if (latex) resultado.push({ tipo: 'equacao', latex });
      p = end + 2;
      continue;
    }
    if (corpo.startsWith('\\begin{', p)) {
      const m = /^\\begin\{([^}]+)\}/.exec(corpo.slice(p));
      if (!m) {
        acumulado += corpo[p++];
        continue;
      }
      const nome = m[1]!;
      const fecho = encontrarFimAmbiente(corpo, p + m[0].length, nome);
      if (!fecho) {
        acumulado += corpo.slice(p);
        break;
      }
      const corpoEnv = corpo.slice(p + m[0].length, fecho.inicioFechamento);
      const literalEnv = corpo.slice(p, fecho.fim);
      if (AMBIENTES_MATEMATICOS.test(nome)) {
        flush();
        const usarCorpo = /^(equation\*?|displaymath)$/.test(nome);
        resultado.push({ tipo: 'equacao', latex: (usarCorpo ? corpoEnv : literalEnv).trim() });
        p = fecho.fim;
        continue;
      }
      if (AMBIENTES_LISTA.test(nome)) {
        flush();
        const nomeLista = nome as AmbienteLista['nome'];
        resultado.push({
          tipo: 'lista',
          estrutura: parsearItensBeamer(corpoEnv, nomeLista, limparTexto, profundidade + 1),
          ordenada: nomeLista === 'enumerate',
        });
        p = fecho.fim;
        continue;
      }
      if (AMBIENTES_WRAPPER_CAIXA.test(nome)) {
        flush();
        resultado.push(...parsearConteudoCaixa(corpoEnv, limparTexto, profundidade + 1));
        p = fecho.fim;
        continue;
      }
    }
    if (corpo.startsWith('\\(', p)) {
      const end = corpo.indexOf('\\)', p + 2);
      if (end >= 0) {
        acumulado += corpo.slice(p, end + 2);
        p = end + 2;
        continue;
      }
    }
    if (corpo[p] === '$' && (p === 0 || corpo[p - 1] !== '\\')) {
      const mInline = /^\$(?:\\.|[^$\\\n])+\$/.exec(corpo.slice(p));
      if (mInline) {
        acumulado += mInline[0];
        p += mInline[0].length;
        continue;
      }
    }
    acumulado += corpo[p++];
  }
  flush();
  return resultado;
}
