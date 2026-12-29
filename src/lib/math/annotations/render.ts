import { coresDoTemaNoHtml, coresDoTemaNoLatex } from '../coresFormula.ts';
import katex from 'katex';
import { analisarEstruturaEquacao } from './structure.ts';
import type { EstruturaEquacao } from './structure.ts';
import type { DocumentoAnotacoesEquacao } from './types.ts';

/*
 * Renderiza a fonte LaTeX EXATA com KaTeX e marca trechos com `\htmlData`.
 *
 * Os wrappers nunca vêm de contas sobre texto: a fonte é lida por um tokenizador
 * que monta uma árvore de níveis (grupos, ambientes, \left...\right, argumentos de
 * comandos). Um intervalo pedido é decomposto em "peças" de elementos completos de
 * um mesmo nível, então um wrapper jamais atravessa `&`, `\\`, `{`, `}`,
 * `\begin`, `\end`, `\left`, `\right` nem o argumento de um comando.
 * A fonte persistida não é alterada: só a string entregue ao KaTeX ganha wrappers.
 */

const ATRIBUTO_NO = 'annotation-node';
const ATRIBUTO_ALVO = 'annotation-target';
type AtributoAnotacao = typeof ATRIBUTO_NO | typeof ATRIBUTO_ALVO;
const DATA_NO = `data-${ATRIBUTO_NO}`;
const DATA_ALVO = `data-${ATRIBUTO_ALVO}`;

/** Codificação reversível: só `[A-Za-z0-9-]` passa; o resto (inclusive `_`) vira `_<hex>_`. */
export function codificarIdAnotacao(id: string): string {
  let saida = '';
  for (const caractere of id)
    saida += /[A-Za-z0-9-]/.test(caractere) ? caractere : `_${caractere.codePointAt(0)!.toString(16)}_`;
  return saida;
}

export function decodificarIdAnotacao(token: string): string {
  return token.replace(/_([0-9a-f]+)_/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)));
}

// ───────────────────────────── árvore de níveis ─────────────────────────────

type TipoElemento = 'item' | 'trivia' | 'sep' | 'script';
interface Elemento {
  tipo: TipoElemento;
  ini: number;
  fim: number;
  filhos: Nivel[];
  operador?: boolean;
  modificador?: boolean;
}
interface Nivel {
  ini: number;
  fim: number;
  elementos: Elemento[];
}
interface Especificacao {
  n: number;
  opacos?: number;
  opcional?: boolean;
  barreira?: boolean;
  dimensao?: boolean;
}

const ESPECIFICACOES = new Map<string, Especificacao>();
const definir = (nomes: string, especificacao: Especificacao) => {
  for (const nome of nomes.split(' ')) ESPECIFICACOES.set(nome, especificacao);
};
definir('sqrt xrightarrow xleftarrow xRightarrow xLeftarrow xleftrightarrow xhookrightarrow xmapsto', {
  n: 1,
  opcional: true,
});
definir(
  'text textbf textit textrm textsf texttt textnormal textup emph mbox hbox fbox mathbf mathrm mathit mathcal mathbb mathfrak mathsf mathtt mathscr mathnormal boldsymbol bm pmb operatorname mathop mathbin mathrel mathord mathopen mathclose mathpunct mathinner overline underline hat widehat bar tilde widetilde utilde vec dot ddot dddot check breve acute grave mathring overrightarrow overleftarrow overleftrightarrow underrightarrow underleftarrow underleftrightarrow Overrightarrow overbrace underbrace overgroup undergroup overlinesegment underlinesegment cancel bcancel xcancel sout boxed phantom hphantom vphantom smash llap rlap clap mathllap mathrlap mathclap substack not pmod pod',
  { n: 1 },
);
definir('frac dfrac tfrac cfrac binom dbinom tbinom overset underset stackrel', { n: 2 });
definir('overunderset', { n: 3 });
definir('textcolor colorbox raisebox', { n: 2, opacos: 1 });
definir('fcolorbox', { n: 3, opacos: 2 });
definir('rule', { n: 2, opacos: 2, opcional: true });
definir('genfrac', { n: 6, opacos: 4 });
definir('hspace vspace mspace', { n: 1, opacos: 1 });
definir('kern mkern mskip hskip', { n: 0, dimensao: true });
// Comandos que valem para o resto do grupo, ou que só funcionam no nível da linha: nunca entram num wrapper.
definir(
  'over atop choose brace brack above hline hdashline cr nonumber notag displaystyle textstyle scriptstyle scriptscriptstyle rm bf it sf tt cal tiny scriptsize footnotesize small normalsize large Large LARGE huge Huge',
  { n: 0, barreira: true },
);
definir('color tag label', { n: 1, opacos: 1, barreira: true });

const COM_ESTRELA = new Set(['operatorname', 'hspace', 'vspace', 'tag']);
const MODIFICADORES_LIMITES = new Set(['limits', 'nolimits', 'displaylimits']);
/** Bases cujos scripts mudam de lugar se a base virar um grupo `html`: wrapper cobre base + scripts. */
const OPERADORES = new Set(
  'sum prod coprod int iint iiint oint oiint oiiint intop smallint bigcup bigcap bigvee bigwedge bigoplus bigotimes bigodot biguplus bigsqcup lim limsup liminf max min sup inf det gcd Pr arg argmax argmin deg dim exp hom ker lg ln log sin cos tan cot sec csc sinh cosh tanh coth arcsin arccos arctan operatorname mathop injlim projlim varinjlim varprojlim varlimsup varliminf overbrace underbrace'.split(
    ' ',
  ),
);
const AMBIENTES_COM_ESPECIFICACAO = new Set(['array', 'alignedat', 'subarray', 'darray', 'tabular']);

const NOME_COMANDO = /\\([A-Za-z]+)/y;
const DIMENSAO = /\s*[+-]?\s*(?:\d+\.?\d*|\.\d+)\s*[A-Za-z]{2}/y;

function analisarNiveis(fonte: string): Nivel {
  const larguraPonto = (pos: number) => ((fonte.codePointAt(pos) ?? 0) > 0xffff ? 2 : 1);
  const nomeEm = (pos: number): string | null => {
    NOME_COMANDO.lastIndex = pos;
    const achado = NOME_COMANDO.exec(fonte);
    return achado ? achado[1] : null;
  };
  const pular = (pos: number, limite: number) => {
    while (pos < limite && /\s/.test(fonte[pos])) pos++;
    return pos;
  };
  const fimToken = (pos: number, limite: number) => {
    if (pos >= limite) return pos;
    if (fonte[pos] !== '\\') return pos + larguraPonto(pos);
    const nome = nomeEm(pos);
    return nome ? pos + 1 + nome.length : pos + 1 + (pos + 1 < limite ? larguraPonto(pos + 1) : 0);
  };
  const fimGrupo = (abre: number, limite: number): number => {
    let nivel = 0;
    for (let i = abre; i < limite; i++) {
      const c = fonte[i];
      if (c === '\\') i++;
      else if (c === '%') {
        const quebra = fonte.indexOf('\n', i);
        if (quebra < 0 || quebra >= limite) return -1;
        i = quebra;
      } else if (c === '{') nivel++;
      else if (c === '}' && --nivel === 0) return i;
    }
    return -1;
  };
  const fimColchete = (abre: number, limite: number): number => {
    for (let i = abre + 1; i < limite; i++) {
      if (fonte[i] === '{') {
        const f = fimGrupo(i, limite);
        if (f < 0) return -1;
        i = f;
      } else if (fonte[i] === ']') return i;
    }
    return -1;
  };
  const acharRight = (desde: number, limite: number): number => {
    let aninhados = 0,
      chaves = 0;
    for (let i = desde; i < limite; i++) {
      const c = fonte[i];
      if (c === '%') {
        const quebra = fonte.indexOf('\n', i);
        if (quebra < 0) return -1;
        i = quebra;
      } else if (c === '\\') {
        const nome = nomeEm(i);
        if (nome && chaves === 0) {
          if (nome === 'left') aninhados++;
          else if (nome === 'right') {
            if (aninhados === 0) return i;
            aninhados--;
          }
        }
        i += nome ? nome.length : 1;
      } else if (c === '{') chaves++;
      else if (c === '}' && --chaves < 0) return -1;
    }
    return -1;
  };
  const acharFimAmbiente = (nome: string, desde: number, limite: number): number => {
    const abre = `\\begin{${nome}}`,
      fecha = `\\end{${nome}}`;
    let nivel = 1,
      i = desde;
    while (i < limite) {
      const a = fonte.indexOf(abre, i),
        b = fonte.indexOf(fecha, i);
      if (b < 0 || b >= limite) return -1;
      if (a >= 0 && a < b) {
        nivel++;
        i = a + abre.length;
      } else if (--nivel === 0) return b;
      else i = b + fecha.length;
    }
    return -1;
  };

  const consumirArgumentos = (especificacao: Especificacao, desde: number, limite: number) => {
    const filhos: Nivel[] = [];
    let fim = desde;
    if (especificacao.opcional) {
      const k = pular(fim, limite);
      if (fonte[k] === '[') {
        const c = fimColchete(k, limite);
        if (c >= 0) fim = c + 1;
      }
    }
    for (let n = 0; n < especificacao.n; n++) {
      const k = pular(fim, limite);
      if (k >= limite) break;
      if (fonte[k] === '{') {
        const f = fimGrupo(k, limite);
        if (f < 0) break;
        if (n >= (especificacao.opacos ?? 0)) filhos.push(parseNivel(k + 1, f));
        fim = f + 1;
      } else fim = fimToken(k, limite);
    }
    return { fim, filhos };
  };

  const ambiente = (i: number, depois: number, limite: number): Elemento => {
    const k = pular(depois, limite);
    const f = fonte[k] === '{' ? fimGrupo(k, limite) : -1;
    if (f < 0) return { tipo: 'sep', ini: i, fim: depois, filhos: [] };
    const nome = fonte.slice(k + 1, f);
    let corpo = f + 1;
    if (AMBIENTES_COM_ESPECIFICACAO.has(nome)) {
      const k2 = pular(corpo, limite);
      const f2 = fonte[k2] === '{' ? fimGrupo(k2, limite) : -1;
      if (f2 >= 0) corpo = f2 + 1;
    }
    if (nome.endsWith('*') && fonte[corpo] === '[') {
      const c = fimColchete(corpo, limite);
      if (c >= 0) corpo = c + 1;
    }
    const fecha = acharFimAmbiente(nome, corpo, limite);
    if (fecha < 0) return { tipo: 'sep', ini: i, fim: corpo, filhos: [] };
    return { tipo: 'item', ini: i, fim: fecha + `\\end{${nome}}`.length, filhos: [parseNivel(corpo, fecha)] };
  };

  const esquerdaDireita = (i: number, depois: number, limite: number): Elemento => {
    const k = pular(depois, limite);
    if (k >= limite) return { tipo: 'sep', ini: i, fim: depois, filhos: [] };
    const delimitador = fimToken(k, limite);
    const direita = acharRight(delimitador, limite);
    if (direita < 0) return { tipo: 'sep', ini: i, fim: delimitador, filhos: [] };
    const fimDireita = fimToken(pular(direita + '\\right'.length, limite), limite);
    return { tipo: 'item', ini: i, fim: fimDireita, filhos: [parseNivel(delimitador, direita)] };
  };

  const comando = (i: number, limite: number): Elemento => {
    const nome = nomeEm(i);
    if (nome === null) return comandoDeCaractere(i, limite);

    let fim = i + 1 + nome.length;
    if (COM_ESTRELA.has(nome) && fonte[fim] === '*') fim++;
    return comandoNomeado(nome, i, fim, limite);
  };

  const comandoDeCaractere = (i: number, limite: number): Elemento => {
    if (i + 1 >= limite) return { tipo: 'item', ini: i, fim: i + 1, filhos: [] };
    if (fonte[i + 1] !== '\\')
      return { tipo: 'item', ini: i, fim: i + 1 + larguraPonto(i + 1), filhos: [] };

    // `\\` com `*` e `[2pt]` opcionais: tudo faz parte do separador
    let fim = i + 2;
    if (fonte[fim] === '*') fim++;
    const k = pular(fim, limite);
    if (fonte[k] === '[') {
      const c = fimColchete(k, limite);
      if (c >= 0) fim = c + 1;
    }
    return { tipo: 'sep', ini: i, fim, filhos: [] };
  };

  const comandoNomeado = (nome: string, i: number, fim: number, limite: number): Elemento => {
    if (nome === 'begin') return ambiente(i, fim, limite);
    if (nome === 'left') return esquerdaDireita(i, fim, limite);
    if (nome === 'end' || nome === 'right') return fecharComando(nome, i, fim, limite);
    if (/^(?:big|Big|bigg|Bigg)[lrm]?$/.test(nome))
      return { tipo: 'item', ini: i, fim: Math.max(fim, fimToken(pular(fim, limite), limite)), filhos: [] };
    if (MODIFICADORES_LIMITES.has(nome)) return { tipo: 'item', ini: i, fim, filhos: [], modificador: true };

    const especificacao = ESPECIFICACOES.get(nome);
    if (especificacao?.dimensao) return comandoComDimensao(i, fim, limite);
    if (especificacao) return comandoComArgumentos(nome, i, fim, limite, especificacao);
    return comandoDesconhecido(nome, i, fim, limite);
  };

  const fecharComando = (nome: string, i: number, fim: number, limite: number): Elemento => {
    const k = pular(fim, limite);
    return {
      tipo: 'sep',
      ini: i,
      fim:
        nome === 'right'
          ? fimToken(k, limite)
          : fonte[k] === '{' && fimGrupo(k, limite) >= 0
            ? fimGrupo(k, limite) + 1
            : fim,
      filhos: [],
    };
  };

  const comandoComDimensao = (i: number, fim: number, limite: number): Elemento => {
    DIMENSAO.lastIndex = fim;
    const medida = DIMENSAO.exec(fonte);
    return {
      tipo: 'item',
      ini: i,
      fim: medida && fim + medida[0].length <= limite ? fim + medida[0].length : fim,
      filhos: [],
    };
  };

  const comandoComArgumentos = (
    nome: string,
    i: number,
    fim: number,
    limite: number,
    especificacao: Especificacao,
  ): Elemento => {
    const argumentos = consumirArgumentos(especificacao, fim, limite);
    return {
      tipo: especificacao.barreira ? 'sep' : 'item',
      ini: i,
      fim: argumentos.fim,
      filhos: argumentos.filhos,
      ...(OPERADORES.has(nome) ? { operador: true } : {}),
    };
  };

  const comandoDesconhecido = (nome: string, i: number, inicio: number, limite: number): Elemento => {
    // Comando desconhecido ou sem argumentos: grupos adjacentes podem ser argumentos de macro, então ficam juntos.
    const filhos: Nivel[] = [];
    let fim = inicio;
    for (;;) {
      const k = pular(fim, limite);
      const f = fonte[k] === '{' ? fimGrupo(k, limite) : -1;
      if (f < 0) break;
      filhos.push(parseNivel(k + 1, f));
      fim = f + 1;
    }
    return { tipo: 'item', ini: i, fim, filhos, ...(OPERADORES.has(nome) ? { operador: true } : {}) };
  };

  const parseNivel = (ini: number, fim: number): Nivel => {
    const elementos: Elemento[] = [];
    for (let i = ini; i < fim;) {
      const c = fonte[i];
      let elemento: Elemento;
      if (/\s/.test(c)) {
        let j = i + 1;
        while (j < fim && /\s/.test(fonte[j])) j++;
        elemento = { tipo: 'trivia', ini: i, fim: j, filhos: [] };
      } else if (c === '%') {
        const quebra = fonte.indexOf('\n', i);
        elemento = { tipo: 'trivia', ini: i, fim: quebra < 0 || quebra >= fim ? fim : quebra, filhos: [] };
      } else if (c === '{') {
        const f = fimGrupo(i, fim);
        elemento =
          f >= 0
            ? { tipo: 'item', ini: i, fim: f + 1, filhos: [parseNivel(i + 1, f)] }
            : { tipo: 'sep', ini: i, fim: i + 1, filhos: [] };
      } else if (c === '}' || c === '&') elemento = { tipo: 'sep', ini: i, fim: i + 1, filhos: [] };
      else if (c === '_' || c === '^') elemento = { tipo: 'script', ini: i, fim: i + 1, filhos: [] };
      else if (c === '\\') elemento = comando(i, fim);
      else elemento = { tipo: 'item', ini: i, fim: i + larguraPonto(i), filhos: [] };
      elementos.push(elemento);
      i = elemento.fim;
    }
    return { ini, fim, elementos: fundir(elementos) };
  };
  return parseNivel(0, fonte.length);
}

/** `\limits` gruda no operador anterior; operador com scripts vira um elemento só. */
function fundir(elementos: Elemento[]): Elemento[] {
  const base: Elemento[] = [];
  for (const elemento of elementos) {
    if (elemento.modificador) {
      let k = base.length - 1;
      while (k >= 0 && base[k].tipo === 'trivia') k--;
      if (k >= 0 && base[k].tipo === 'item') {
        base.length = k + 1;
        base[k] = { ...base[k], fim: elemento.fim, operador: true };
        continue;
      }
    }
    base.push(elemento);
  }
  const saida: Elemento[] = [];
  for (let k = 0; k < base.length; k++) {
    let atual = base[k];
    if (atual.operador) {
      let ultimo = k;
      for (;;) {
        let s = ultimo + 1;
        while (s < base.length && base[s].tipo === 'trivia') s++;
        if (!base[s] || base[s].tipo !== 'script') break;
        let a = s + 1;
        while (a < base.length && base[a].tipo === 'trivia') a++;
        if (!base[a] || base[a].tipo !== 'item') break;
        atual = { ...atual, fim: base[a].fim, filhos: [...atual.filhos, ...base[a].filhos] };
        ultimo = a;
      }
      k = ultimo;
    }
    saida.push(atual);
  }
  return saida;
}

// ───────────────────────── pedidos → peças → fonte anotada ─────────────────────────

interface Pedido {
  atributo: AtributoAnotacao;
  valor: string;
  ini: number;
  fim: number;
  alvo: boolean;
  cortes?: Set<number>;
}
/** `chaves`: argumento de script sem chaves (`x_1`); precisa virar `x_{\htmlData{..}{1}}`. */
interface Peca {
  atributo: AtributoAnotacao;
  valor: string;
  ini: number;
  fim: number;
  chaves: boolean;
}

interface ProjecaoLatex {
  fonte: string;
  offsetProjetadoPorOriginal: number[];
}

/** Remove only a matching outer math fence for KaTeX while keeping source offsets exact. */
function projetarFonteParaKatex(fonte: string): ProjecaoLatex {
  const chars = Array.from(fonte);
  let inicio = 0,
    fim = chars.length;
  while (inicio < fim && /\s/.test(chars[inicio])) inicio++;
  while (fim > inicio && /\s/.test(chars[fim - 1])) fim--;
  const pares: Array<[string, string]> = [
    ['$$', '$$'],
    ['\\[', '\\]'],
    ['\\(', '\\)'],
    ['$', '$'],
  ];
  for (const [abre, fecha] of pares) {
    const ab = Array.from(abre),
      fe = Array.from(fecha);
    if (
      chars.slice(inicio, inicio + ab.length).join('') === abre &&
      chars.slice(fim - fe.length, fim).join('') === fecha
    ) {
      const corpoInicio = inicio + ab.length,
        corpoFim = fim - fe.length;
      const projetada = chars.slice(corpoInicio, corpoFim);
      const offsetProjetadoPorOriginal = Array.from({ length: chars.length + 1 }, (_, index) =>
        Math.max(0, Math.min(projetada.length, index - corpoInicio)),
      );
      return { fonte: projetada.join(''), offsetProjetadoPorOriginal };
    }
  }
  return { fonte, offsetProjetadoPorOriginal: Array.from({ length: chars.length + 1 }, (_, index) => index) };
}

function coletarPedidos(
  fonte: string,
  estrutura: EstruturaEquacao,
  documento: DocumentoAnotacoesEquacao,
  projecao: ProjecaoLatex,
): Pedido[] {
  const pontos: number[] = [];
  for (let i = 0; i < fonte.length;) {
    pontos.push(i);
    const codigo = fonte.codePointAt(i)!;
    i += codigo > 0xffff ? 2 : 1;
  }
  pontos.push(fonte.length);
  const pontosProjetados: number[] = [];
  let utf16 = 0;
  for (const caractere of projecao.fonte) {
    pontosProjetados.push(utf16);
    utf16 += caractere.length;
  }
  pontosProjetados.push(utf16);
  const pedidos: Pedido[] = [];
  const adicionar = (atributo: AtributoAnotacao, id: string, inicio: number, fim: number, alvo: boolean) => {
    if (
      !Number.isInteger(inicio) ||
      !Number.isInteger(fim) ||
      inicio < 0 ||
      fim <= inicio ||
      fim > projecao.offsetProjetadoPorOriginal.length - 1
    )
      return;
    const inicioProjetado = projecao.offsetProjetadoPorOriginal[inicio],
      fimProjetado = projecao.offsetProjetadoPorOriginal[fim];
    if (fimProjetado <= inicioProjetado || fimProjetado >= pontosProjetados.length) return;
    pedidos.push({
      atributo,
      valor: codificarIdAnotacao(id),
      ini: pontosProjetados[inicioProjetado],
      fim: pontosProjetados[fimProjetado],
      alvo,
    });
  };
  const matrizes = new Map(estrutura.matrizes.map((matriz) => [matriz.id, matriz]));
  for (const no of estrutura.nos) {
    // Wrapping the whole math list in `\htmlData` makes KaTeX emit one `.base`
    // instead of its normal line-breakable base sequence. The equation root is
    // represented by the KaTeX host itself and must not be wrapped.
    if (no.tipo === 'equacao') continue;
    if (no.tipo === 'linha' || no.tipo === 'coluna') {
      // Linha/coluna cobrem várias células: cada célula ganha o wrapper, nunca a faixa contínua com `&`.
      for (const celula of matrizes.get(no.matriz ?? '')?.celulas ?? []) {
        if (no.tipo === 'linha' ? celula.linha === no.linha : celula.coluna === no.coluna)
          adicionar(ATRIBUTO_NO, no.id, celula.inicio, celula.fim, false);
      }
    } else adicionar(ATRIBUTO_NO, no.id, no.inicio, no.fim, false);
  }
  for (const alvo of documento.alvos) {
    const seletor = alvo.seletor;
    if (seletor.tipo === 'trecho' || seletor.tipo === 'matriz') {
      // Seletor desatualizado em relação à fonte não pode marcar outro trecho.
      if (
        seletor.inicio >= 0 &&
        seletor.fim < pontos.length &&
        fonte.slice(pontos[seletor.inicio], pontos[seletor.fim]) === seletor.latex
      )
        adicionar(ATRIBUTO_ALVO, alvo.id, seletor.inicio, seletor.fim, true);
    } else if (seletor.tipo === 'regiaoMatriz') {
      const alvoMatriz = documento.alvos.find((item) => item.id === seletor.matriz);
      if (!alvoMatriz || alvoMatriz.seletor.tipo !== 'matriz') continue;
      const { inicio, fim, latex } = alvoMatriz.seletor;
      const matriz = estrutura.matrizes.find(
        (item) => item.inicio === inicio && item.fim === fim && item.latex === latex,
      );
      for (const celula of matriz?.celulas ?? []) {
        if (
          celula.linha >= seletor.linhas[0] &&
          celula.linha < seletor.linhas[1] &&
          celula.coluna >= seletor.colunas[0] &&
          celula.coluna < seletor.colunas[1]
        )
          adicionar(ATRIBUTO_ALVO, alvo.id, celula.inicio, celula.fim, true);
      }
    }
  }
  return pedidos;
}

/** Intervalos que se cruzam sem aninhar são cortados na borda um do outro, para os wrappers sempre aninharem. */
function calcularCortes(pedidos: Pedido[]): void {
  const cortar = (pedido: Pedido, posicao: number) => {
    (pedido.cortes ??= new Set()).add(posicao);
  };
  for (const alvo of pedidos) {
    if (!alvo.alvo) continue;
    for (const outro of pedidos) {
      if (outro === alvo) continue;
      if (alvo.ini < outro.ini && outro.ini < alvo.fim && alvo.fim < outro.fim) {
        cortar(alvo, outro.ini);
        cortar(outro, alvo.fim);
      } else if (outro.ini < alvo.ini && alvo.ini < outro.fim && outro.fim < alvo.fim) {
        cortar(alvo, outro.fim);
        cortar(outro, alvo.ini);
      }
    }
  }
}

function primeiroDepois(elementos: Elemento[], posicao: number): number {
  let baixo = 0,
    alto = elementos.length;
  while (baixo < alto) {
    const meio = (baixo + alto) >> 1;
    if (elementos[meio].fim > posicao) alto = meio;
    else baixo = meio + 1;
  }
  return baixo;
}

function decompor(raiz: Nivel, pedido: Pedido): Peca[] {
  const pecas: Peca[] = [];
  const nova = (ini: number, fim: number, chaves: boolean) =>
    pecas.push({ atributo: pedido.atributo, valor: pedido.valor, ini, fim, chaves });

  const emitir = (elementos: Elemento[], indices: number[]) => {
    let baixo = 0,
      alto = indices.length;
    const tipo = (k: number) => elementos[indices[k]].tipo;
    const aparar = () => {
      while (baixo < alto && tipo(baixo) === 'trivia') baixo++;
      while (alto > baixo && tipo(alto - 1) === 'trivia') alto--;
    };
    const precedidoPorScript = (indice: number) => {
      let p = indice - 1;
      while (p >= 0 && elementos[p].tipo === 'trivia') p--;
      return p >= 0 && elementos[p].tipo === 'script';
    };
    aparar();
    while (baixo < alto) {
      if (tipo(baixo) === 'script') {
        // a base ficou fora do intervalo: descarta o script e o argumento dele
        baixo++;
        aparar();
        if (baixo < alto && tipo(baixo) === 'item') baixo++;
        aparar();
      } else if (precedidoPorScript(indices[baixo])) {
        // argumento de script cuja base ficou fora
        const argumento = elementos[indices[baixo]];
        nova(argumento.ini, argumento.fim, true);
        baixo++;
        aparar();
      } else break;
    }
    while (alto > baixo && tipo(alto - 1) === 'script') {
      alto--;
      aparar();
    }
    if (baixo >= alto) return;
    const cortes = pedido.cortes ? [...pedido.cortes] : [];
    let inicioPeca = elementos[indices[baixo]].ini,
      anterior = baixo;
    for (let k = baixo + 1; k < alto; k++) {
      if (tipo(k) === 'trivia') continue;
      const esquerda = elementos[indices[anterior]].fim,
        direita = elementos[indices[k]].ini;
      if (
        tipo(k) !== 'script' &&
        tipo(anterior) !== 'script' &&
        cortes.some((corte) => corte >= esquerda && corte <= direita)
      ) {
        nova(inicioPeca, esquerda, false);
        inicioPeca = direita;
      }
      anterior = k;
    }
    nova(inicioPeca, elementos[indices[anterior]].fim, false);
  };

  const visitar = (nivel: Nivel, de: number, ate: number) => {
    const { elementos } = nivel;
    let corrida: number[] = [];
    const encerrar = () => {
      if (corrida.length) emitir(elementos, corrida);
      corrida = [];
    };
    for (let k = primeiroDepois(elementos, de); k < elementos.length; k++) {
      const elemento = elementos[k];
      if (elemento.ini >= ate) break;
      if (elemento.ini >= de && elemento.fim <= ate) {
        if (elemento.tipo === 'sep') encerrar();
        else corrida.push(k);
      } else {
        // o intervalo corta o elemento: só dá para entrar nos argumentos dele
        encerrar();
        for (const filho of elemento.filhos)
          if (filho.ini < ate && filho.fim > de) visitar(filho, Math.max(de, filho.ini), Math.min(ate, filho.fim));
      }
    }
    encerrar();
  };
  visitar(raiz, pedido.ini, pedido.fim);
  return pecas;
}

function costurar(fonte: string, pecas: Peca[]): string {
  const vistas = new Set<string>();
  const unicas = pecas.filter((peca) => {
    const chave = `${peca.atributo}|${peca.valor}|${peca.ini}|${peca.fim}|${peca.chaves}`;
    return !vistas.has(chave) && vistas.add(chave);
  });
  // Mesmo intervalo: o wrapper com chaves vem primeiro, para as chaves ficarem por fora.
  unicas.sort((a, b) => a.ini - b.ini || b.fim - a.fim || Number(b.chaves) - Number(a.chaves));
  let saida = '',
    cursor = 0;
  const pilha: Peca[] = [];
  const copiarAte = (posicao: number) => {
    saida += fonte.slice(cursor, posicao);
    cursor = posicao;
  };
  const fechar = () => {
    const peca = pilha.pop();
    if (!peca) return;
    copiarAte(peca.fim);
    saida += peca.chaves ? '}}' : '}';
  };
  for (const peca of unicas) {
    while (pilha.length && pilha[pilha.length - 1].fim <= peca.ini) fechar();
    const topo = pilha[pilha.length - 1];
    if (topo && peca.fim > topo.fim) continue; // cruzamento que não pôde ser cortado: melhor sem wrapper do que sintaxe quebrada
    copiarAte(peca.ini);
    saida += `${peca.chaves ? '{' : ''}\\htmlData{${peca.atributo}=${peca.valor}}{`;
    pilha.push(peca);
  }
  while (pilha.length) fechar();
  copiarAte(fonte.length);
  return saida;
}

function montarFonteAnotada(fonte: string, documento: DocumentoAnotacoesEquacao): string {
  const estrutura = analisarEstruturaEquacao(fonte);
  const projecao = projetarFonteParaKatex(fonte);
  const pedidos = coletarPedidos(fonte, estrutura, documento, projecao);
  if (!pedidos.length) return projecao.fonte;
  calcularCortes(pedidos);
  const raiz = analisarNiveis(projecao.fonte);
  return costurar(
    projecao.fonte,
    pedidos.flatMap((pedido) => decompor(raiz, pedido)),
  );
}

interface SpanHtml {
  aberturaInicio: number;
  fechamentoFim: number;
  inicioTexto: number;
  fimTexto: number;
  pai: SpanHtml | null;
  atributos: Record<string, string>;
  classes: string;
}

const ENTIDADES = new Map([
  ['&amp;', '&'],
  ['&lt;', '<'],
  ['&gt;', '>'],
  ['&quot;', '"'],
  ['&#39;', "'"],
]);
/**
 * Marcador de espaçamento que o KaTeX move ao redor de um grupo `htmlData`. Não
 * renderiza, então não pode deslocar o mapeamento de texto da instrumentação.
 */
const ESPACO_INVISIVEL = /\u200b/g;
function decodificarTextoHtml(texto: string): string {
  return texto.replace(/&(?:amp|lt|gt|quot|#39|#\d+|#x[\da-f]+);/gi, (entidade) => {
    const conhecida = ENTIDADES.get(entidade);
    if (conhecida !== undefined) return conhecida;
    const hexadecimal = /^&#x([\da-f]+);$/i.exec(entidade);
    const decimal = /^&#(\d+);$/.exec(entidade);
    const codigo = hexadecimal ? parseInt(hexadecimal[1], 16) : decimal ? Number(decimal[1]) : NaN;
    return Number.isFinite(codigo) ? String.fromCodePoint(codigo) : entidade;
  });
}

/** Parse KaTeX span boundaries without changing their layout or text content. */
function spansHtml(html: string): { spans: SpanHtml[]; texto: string } {
  const spans: SpanHtml[] = [],
    stack: SpanHtml[] = [];
  let texto = '',
    cursor = 0;
  const tokens = /<span\b[^>]*>|<\/span\s*>|<[^>]*>|[^<]+/gi;
  for (const match of html.matchAll(tokens)) {
    const token = match[0],
      start = match.index!;
    if (/^<span\b/i.test(token)) {
      const atributos: Record<string, string> = {};
      for (const attr of token.matchAll(/\b(data-annotation-(?:node|target))="([^"]*)"/g)) atributos[attr[1]] = attr[2];
      const classes = /\bclass="([^"]*)"/.exec(token)?.[1] ?? '';
      const node: SpanHtml = {
        aberturaInicio: start,
        fechamentoFim: start + token.length,
        inicioTexto: cursor,
        fimTexto: cursor,
        pai: stack.at(-1) ?? null,
        atributos,
        classes,
      };
      spans.push(node);
      stack.push(node);
    } else if (/^<\/span/i.test(token)) {
      const node = stack.pop();
      if (node) {
        node.fimTexto = cursor;
        node.fechamentoFim = start + token.length;
      }
    } else if (!token.startsWith('<')) {
      texto += decodificarTextoHtml(token);
      cursor = texto.replace(ESPACO_INVISIVEL, '').length;
    }
  }
  return { spans, texto };
}

/** O valor de um atributo de anotação é uma lista de ids separada por espaço. */
function tokensDoAtributo(valor: string): string[] {
  return valor.split(/\s+/).filter(Boolean);
}

/** Um atributo de anotação guarda vários ids separados por espaço: agrupa e não repete valor. */
function valoresPorAtributo(atributos: ReadonlyArray<[string, string]>): Array<[string, string]> {
  const porAtributo = new Map<string, string[]>();
  for (const [chave, valor] of atributos) {
    const valores = porAtributo.get(chave) ?? [];
    if (!valores.includes(valor)) valores.push(valor);
    porAtributo.set(chave, valores);
  }
  return [...porAtributo].map(([chave, valores]): [string, string] => [chave, valores.join(' ')]);
}

/** Transfer data attributes from instrumented KaTeX to the exact uninstrumented HTML tree. */
function preservarHtmlBase(htmlBase: string, htmlInstrumentado: string): string {
  const instrumentado = spansHtml(htmlInstrumentado),
    base = spansHtml(htmlBase);
  // KaTeX can place zero-width spacing markers differently when `htmlData`
  // introduces a group. They do not render and are ignored for source mapping.
  if (instrumentado.texto.replace(ESPACO_INVISIVEL, '') !== base.texto.replace(ESPACO_INVISIVEL, '')) {
    console.error('MISMATCH', JSON.stringify(instrumentado.texto), JSON.stringify(base.texto));
    return htmlBase;
  }
  const atribuicoes = new Map<number, { span: SpanHtml; atributos: Array<[string, string]> }>();
  const novosWrappers: Array<{ inicio: number; fim: number; atributos: Array<[string, string]> }> = [];
  const intervalos = new Map<string, Array<[number, number]>>();
  for (const span of instrumentado.spans)
    for (const [atributo, valor] of Object.entries(span.atributos)) {
      if (span.fimTexto <= span.inicioTexto) continue;
      const chave = `${atributo}\0${valor}`;
      const faixas = intervalos.get(chave) ?? [];
      faixas.push([span.inicioTexto, span.fimTexto]);
      intervalos.set(chave, faixas);
    }
  for (const [chave, faixas] of intervalos) {
    const separador = chave.indexOf('\0'),
      atributo = chave.slice(0, separador),
      valor = chave.slice(separador + 1);
    for (const [inicio, fim] of faixas) {
      const candidatos = base.spans.filter(
        (span) => span.inicioTexto >= inicio && span.fimTexto <= fim && span.fimTexto > span.inicioTexto,
      );
      const selecionados = candidatos.filter(
        (span) =>
          !candidatos.some((outro) => {
            if (outro === span) return false;
            for (let ancestor = span.pai; ancestor; ancestor = ancestor.pai) if (ancestor === outro) return true;
            return false;
          }),
      );
      const exatos = base.spans.filter((span) => span.inicioTexto === inicio && span.fimTexto === fim);
      const melhor = exatos.length
        ? exatos.filter((span) => !exatos.some((outro) => outro !== span && outro.pai === span)).slice(0, 1)
        : selecionados;
      const parentes = new Set(melhor.map((span) => span.pai));
      const pai = parentes.size === 1 ? melhor[0]?.pai : null;
      let emVlist = false;
      for (let ancestral = pai; ancestral; ancestral = ancestral.pai) {
        if (/(?:^|\s)vlist(?:$|\s)/.test(ancestral.classes)) {
          emVlist = true;
          break;
        }
      }
      if (!exatos.length && melhor.length > 1 && pai && !emVlist) {
        novosWrappers.push({
          inicio: Math.min(...melhor.map((span) => span.aberturaInicio)),
          fim: Math.max(...melhor.map((span) => span.fechamentoFim)),
          atributos: [[atributo, valor]],
        });
        continue;
      }
      for (const span of melhor) {
        const row = atribuicoes.get(span.aberturaInicio) ?? { span, atributos: [] };
        if (!row.atributos.some(([key, id]) => key === atributo && id === valor)) row.atributos.push([atributo, valor]);
        atribuicoes.set(span.aberturaInicio, row);
      }
    }
  }
  const insercoes: Array<{ posicao: number; texto: string }> = [];
  for (const { span, atributos } of atribuicoes.values()) {
    const fimAbertura = htmlBase.indexOf('>', span.aberturaInicio);
    const textoAtributos = valoresPorAtributo(atributos)
      .map(([chave, valores]) => ` ${chave}="${valores}"`)
      .join('');
    insercoes.push({ posicao: fimAbertura, texto: textoAtributos });
  }
  for (const wrapper of novosWrappers) {
    const htmlAttrs = valoresPorAtributo(wrapper.atributos)
      .map(([chave, valores]) => `${chave}="${valores}"`)
      .join(' ');
    insercoes.push({
      posicao: wrapper.inicio,
      texto: `<span data-annotation-wrapper="true" style="display:contents" ${htmlAttrs}>`,
    });
    insercoes.push({ posicao: wrapper.fim, texto: '</span>' });
  }
  insercoes.sort((a, b) => b.posicao - a.posicao);
  let saida = htmlBase;
  for (const insercao of insercoes)
    saida = saida.slice(0, insercao.posicao) + insercao.texto + saida.slice(insercao.posicao);
  return saida;
}

// ───────────────────────────────── KaTeX ─────────────────────────────────

const OPCOES_KATEX = { displayMode: true, strict: 'ignore', output: 'html' } as const;
const VALOR_SEGURO = /^[A-Za-z0-9_-]*$/;
/** Só os dois atributos de anotação, com valor ASCII seguro: nada de `\htmlClass`, `\htmlStyle`, `\href`... */
const confiarSomenteEmAnotacoes = (contexto: { command: string; attributes?: Record<string, string> }) =>
  contexto.command === '\\htmlData' &&
  !!contexto.attributes &&
  Object.entries(contexto.attributes).every(
    ([chave, valor]) => (chave === DATA_NO || chave === DATA_ALVO) && VALOR_SEGURO.test(valor),
  );

/**
 * Renderiza `latex` (fonte exata) com wrappers `data-annotation-node` (nós da estrutura) e
 * `data-annotation-target` (alvos do documento). Valores são `codificarIdAnotacao(id)`.
 * Se a anotação falhar por qualquer motivo, a fórmula é renderizada sem wrappers.
 */
export function renderizarEquacaoAnotada(latex: string, documento: DocumentoAnotacoesEquacao): string {
  const fonteProjetada = projetarFonteParaKatex(latex).fonte;
  const base = katex.renderToString(coresDoTemaNoLatex(fonteProjetada), { ...OPCOES_KATEX, throwOnError: false });
  // Um `\html...` escrito pelo usuário não pode se passar por anotação nossa.
  if (!/\\html[A-Za-z]/.test(latex)) {
    try {
      const anotada = montarFonteAnotada(latex, documento);
      if (anotada !== fonteProjetada) {
        const htmlInstrumentado = katex.renderToString(coresDoTemaNoLatex(anotada), {
          ...OPCOES_KATEX,
          throwOnError: true,
          trust: confiarSomenteEmAnotacoes,
        });
        return coresDoTemaNoHtml(preservarHtmlBase(base, htmlInstrumentado));
      }
    } catch {
      /* cai na renderização sem anotações */
    }
  }
  return coresDoTemaNoHtml(base);
}

// ──────────────────────────────── geometria ────────────────────────────────

export interface CaixaNormalizada {
  x: number;
  y: number;
  largura: number;
  altura: number;
}
interface Uniao {
  esquerda: number;
  topo: number;
  direita: number;
  fundo: number;
}

/** Os spans do KaTeX são inline: o retângulo do wrapper não cobre frações/matrizes. A caixa é a união dele com todos os descendentes visíveis. */
function incluirElemento(uniao: Uniao | null, elemento: Element): Uniao | null {
  const caixa = elemento.getBoundingClientRect();
  if (!(caixa.width > 0 && caixa.height > 0)) return uniao;
  return uniao
    ? {
        esquerda: Math.min(uniao.esquerda, caixa.left),
        topo: Math.min(uniao.topo, caixa.top),
        direita: Math.max(uniao.direita, caixa.right),
        fundo: Math.max(uniao.fundo, caixa.bottom),
      }
    : { esquerda: caixa.left, topo: caixa.top, direita: caixa.right, fundo: caixa.bottom };
}

function agruparPorAtributo(root: Element, atributo: string): Map<string, Uniao> {
  const grupos = new Map<string, Uniao>();
  for (const elemento of Array.from(root.querySelectorAll(`[${atributo}]`))) {
    const valor = elemento.getAttribute(atributo);
    if (valor === null) continue;
    for (const token of tokensDoAtributo(valor)) {
      let uniao = incluirElemento(grupos.get(token) ?? null, elemento);
      for (const descendente of Array.from(elemento.querySelectorAll('*'))) uniao = incluirElemento(uniao, descendente);
      if (uniao) grupos.set(token, uniao);
    }
  }
  return grupos;
}

function normalizar(
  uniao: Uniao,
  raiz: DOMRect | { left: number; top: number; width: number; height: number },
): CaixaNormalizada {
  return {
    x: (uniao.esquerda - raiz.left) / raiz.width,
    y: (uniao.topo - raiz.top) / raiz.height,
    largura: (uniao.direita - uniao.esquerda) / raiz.width,
    altura: (uniao.fundo - uniao.topo) / raiz.height,
  };
}

/** Caixa de cada alvo do documento, em fração do retângulo de `root`. Alvos sem wrapper visível ficam de fora. */
export function geometriaAlvos(
  root: HTMLElement,
  documento: DocumentoAnotacoesEquacao,
): Record<string, CaixaNormalizada> {
  const raiz = root.getBoundingClientRect();
  const saida: Record<string, CaixaNormalizada> = {};
  if (!(raiz.width > 0 && raiz.height > 0)) return saida;
  const grupos = agruparPorAtributo(root, DATA_ALVO);
  for (const alvo of documento.alvos) {
    if (alvo.seletor.tipo === 'pendente') continue;
    const uniao = grupos.get(codificarIdAnotacao(alvo.id));
    if (uniao) saida[alvo.id] = normalizar(uniao, raiz);
  }
  return saida;
}

/** Caixa de cada nó da estrutura (id original, já decodificado), para seleção por clique. */
export function geometriaNos(root: HTMLElement): Record<string, CaixaNormalizada> {
  const raiz = root.getBoundingClientRect();
  const saida: Record<string, CaixaNormalizada> = {};
  if (!(raiz.width > 0 && raiz.height > 0)) return saida;
  for (const [token, uniao] of agruparPorAtributo(root, DATA_NO))
    saida[decodificarIdAnotacao(token)] = normalizar(uniao, raiz);
  return saida;
}

/** Ids de nós e alvos que envolvem `origem` (do mais interno ao mais externo), parando em `root`. */
export function anotacoesDoElemento(root: Element, origem: Element | null): { nos: string[]; alvos: string[] } {
  const nos: string[] = [],
    alvos: string[] = [];
  for (let elemento = origem; elemento && elemento !== root; elemento = elemento.parentElement) {
    const no = elemento.getAttribute(DATA_NO),
      alvo = elemento.getAttribute(DATA_ALVO);
    if (no !== null) nos.push(...tokensDoAtributo(no).map(decodificarIdAnotacao));
    if (alvo !== null) alvos.push(...tokensDoAtributo(alvo).map(decodificarIdAnotacao));
  }
  return { nos, alvos };
}
