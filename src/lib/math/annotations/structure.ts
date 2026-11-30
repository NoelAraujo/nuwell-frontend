/** Parser leve de LaTeX matemático. Todos os offsets públicos contam pontos de código. */
export type TipoNoEquacao =
  | 'equacao'
  | 'simbolo'
  | 'grupo'
  | 'fracao'
  | 'numerador'
  | 'denominador'
  | 'radical'
  | 'matriz'
  | 'celula'
  | 'linha'
  | 'coluna';

export interface NoEquacao {
  id: string;
  tipo: TipoNoEquacao;
  inicio: number;
  fim: number;
  latex: string;
  pai?: string;
  matriz?: string;
  linha?: number;
  coluna?: number;
}

export interface CelulaMatriz {
  linha: number;
  coluna: number;
  inicio: number;
  fim: number;
  latex: string;
}
export interface MatrizEquacao {
  id: string;
  inicio: number;
  fim: number;
  latex: string;
  linhas: number;
  colunas: number;
  celulas: CelulaMatriz[];
}
export interface EstruturaEquacao {
  nos: NoEquacao[];
  matrizes: MatrizEquacao[];
}

/** Converte um offset em pontos de código para o offset UTF-16 usado por APIs JS. */
export function offsetUnicodeParaUtf16(texto: string, offset: number): number {
  const limite = Math.max(0, Math.min(Math.trunc(offset), Array.from(texto).length));
  let utf16 = 0;
  let pontos = 0;
  for (const caractere of texto) {
    if (pontos++ >= limite) break;
    utf16 += caractere.length;
  }
  return utf16;
}

/** Converte um offset UTF-16 em pontos de código, arredondando pares surrogate ao início. */
export function offsetUtf16ParaUnicode(texto: string, offset: number): number {
  const limite = Math.max(0, Math.min(Math.trunc(offset), texto.length));
  let utf16 = 0;
  let pontos = 0;
  for (const caractere of texto) {
    if (utf16 + caractere.length > limite) break;
    utf16 += caractere.length;
    pontos++;
  }
  return pontos;
}

const ambientesMatriz = new Set([
  'matrix',
  'pmatrix',
  'bmatrix',
  'Bmatrix',
  'vmatrix',
  'Vmatrix',
  'smallmatrix',
  'array',
  'aligned',
  'alignedat',
  'cases',
  'matrix*',
  'pmatrix*',
  'bmatrix*',
]);
const simbolosEscapados = new Set(['%', '#', '$', '&', '_', '{', '}', ',', ';', ':', '!', ' ']);
const comandosSimbolo = new Set(
  (
    'alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi varpi rho varrho sigma varsigma tau upsilon phi varphi chi psi omega ' +
    'Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega partial nabla infty infinity sum prod coprod int iint iiint oint lim limsup liminf sup inf max min det gcd sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh log ln exp ' +
    'cdot ast star times div pm mp leq geq neq ne approx equiv sim simeq cong propto to gets leftarrow rightarrow leftrightarrow Leftarrow Rightarrow Leftrightarrow mapsto in notin subset supset subseteq supseteq cup cap land lor neg forall exists emptyset varnothing perp parallel angle degree circ bullet ell hbar Re Im wp ' +
    'quad qquad thinspace enspace hspace vspace big bigg Big Bigg bigl bigr Bigl Bigr displaystyle textstyle scriptstyle scriptscriptstyle limits nolimits '
  ).split(/\s+/),
);
const aridadeComando = new Map<string, number>([
  ...'mathrm mathrm mathbf mathit mathsf mathtt mathcal mathfrak mathbb mathnormal operatorname mathop mathrel mathbin mathopen mathclose mathpunct mathinner text textrm textsf texttt textbf textit emph vec overline underline hat widehat tilde widetilde bar overrightarrow overleftarrow overleftrightarrow overbrace underbrace dot ddot dddot acute grave breve check cyr mathring boldsymbol bm pmb cancel bcanceled boxed fbox phantom hphantom vphantom substack'
    .split(/\s+/)
    .map((nome) => [nome, 1] as [string, number]),
  ...'textcolor overset underset stackrel'.split(/\s+/).map((nome) => [nome, 2] as [string, number]),
]);

/** Analisa grupos e estruturas comuns mantendo os intervalos na fonte original. */
export function analisarEstruturaEquacao(latex: string): EstruturaEquacao {
  const nos: NoEquacao[] = [];
  const matrizes: MatrizEquacao[] = [];
  // Precalcula a conversão uma vez; add() é chamado para cada nó e precisa ser O(1).
  const cpPorUtf16 = new Uint32Array(latex.length + 1);
  const utf16PorCp: number[] = [0];
  let cpAtual = 0;
  for (let i = 0; i < latex.length;) {
    cpPorUtf16[i] = cpAtual;
    const largura = (latex.codePointAt(i) ?? 0) > 0xffff ? 2 : 1;
    if (largura === 2) cpPorUtf16[i + 1] = cpAtual;
    i += largura;
    cpAtual++;
    cpPorUtf16[i] = cpAtual;
    utf16PorCp.push(i);
  }
  const cp = (i: number) => cpPorUtf16[Math.max(0, Math.min(Math.trunc(i), latex.length))] ?? cpAtual;
  const utf16 = (i: number) => utf16PorCp[Math.max(0, Math.min(Math.trunc(i), cpAtual))] ?? latex.length;
  const larguraCaractere = (i: number) => ((latex.codePointAt(i) ?? 0) > 0xffff ? 2 : 1);
  /** O comando (com barra) que começa em `pos`, se houver. */
  const comandoEm = (pos: number, limite: number) => latex.slice(pos, limite).match(/^\\(?:[A-Za-z]+|.)/);
  const eComandoSimbolo = (nome: string) => comandosSimbolo.has(nome) || simbolosEscapados.has(nome);
  const add = (
    tipo: TipoNoEquacao,
    inicio16: number,
    fim16: number,
    pai?: string,
    extra: Partial<NoEquacao> = {},
  ): NoEquacao | undefined => {
    while (inicio16 < fim16 && /\s/.test(latex[inicio16] ?? '')) inicio16++;
    while (fim16 > inicio16 && /\s/.test(latex[fim16 - 1] ?? '')) fim16--;
    if (fim16 <= inicio16 || cp(fim16) <= cp(inicio16)) return undefined;
    const inicio = cp(inicio16),
      fim = cp(fim16);
    const discriminator =
      extra.linha !== undefined ? `:r${extra.linha}` : extra.coluna !== undefined ? `:c${extra.coluna}` : '';
    const no: NoEquacao = {
      id: `${tipo}:${inicio}:${fim}${discriminator}`,
      tipo,
      inicio,
      fim,
      latex: latex.slice(inicio16, fim16),
      ...(pai ? { pai } : {}),
      ...extra,
    };
    nos.push(no);
    return no;
  };
  const pularEspacosComentarios = (pos: number, limite: number): number => {
    while (pos < limite) {
      if (/\s/.test(latex[pos] ?? '')) {
        pos++;
        continue;
      }
      if (latex[pos] === '%') {
        const newline = latex.indexOf('\n', pos + 1);
        pos = newline < 0 || newline >= limite ? limite : newline + 1;
        continue;
      }
      break;
    }
    return pos;
  };
  const grupo = (
    pos: number,
    limite: number,
  ): { abre: number; inicio: number; fim: number; prox: number } | undefined => {
    pos = pularEspacosComentarios(pos, limite);
    if (latex[pos] !== '{') return undefined;
    let nivel = 1;
    for (let i = pos + 1; i < limite; i++) {
      if (latex[i] === '\\') {
        i++;
        continue;
      }
      if (latex[i] === '%') {
        const newline = latex.indexOf('\n', i + 1);
        i = newline < 0 || newline >= limite ? limite : newline;
        continue;
      }
      if (latex[i] === '{') nivel++;
      else if (latex[i] === '}' && --nivel === 0) return { abre: pos, inicio: pos + 1, fim: i, prox: i + 1 };
    }
    return undefined;
  };
  const consumirColchetes = (pos: number, limite: number): number | undefined => {
    if (latex[pos] !== '[') return pos;
    let nivel = 1;
    for (let i = pos + 1; i < limite; i++) {
      if (latex[i] === '\\') {
        i++;
        continue;
      }
      if (latex[i] === '%') {
        const newline = latex.indexOf('\n', i + 1);
        i = newline < 0 || newline >= limite ? limite : newline;
        continue;
      }
      if (latex[i] === '[') nivel++;
      else if (latex[i] === ']' && --nivel === 0) return i + 1;
    }
    return undefined;
  };
  const consumirScripts = (pos: number, limite: number): number => {
    while (pos < limite && (latex[pos] === '_' || latex[pos] === '^')) {
      const g = grupo(pos + 1, limite);
      if (g) pos = g.prox;
      else if (latex[pos + 1] === '\\') {
        pos += 1 + (comandoEm(pos + 1, limite)?.[0].length ?? 1);
      } else pos = Math.min(limite, pos + 1 + larguraCaractere(pos + 1));
    }
    return pos;
  };
  const argumentoComando = (pos: number, limite: number): { inicio: number; fim: number; prox: number } | undefined => {
    pos = pularEspacosComentarios(pos, limite);
    const g = grupo(pos, limite);
    if (g) return g;
    if (pos >= limite || latex[pos] === '%' || latex[pos] === '&' || latex[pos] === '}') return undefined;
    const cmd = comandoEm(pos, limite);
    const fim = cmd ? pos + cmd[0].length : pos + larguraCaractere(pos);
    return { inicio: pos, fim, prox: consumirScripts(fim, limite) };
  };
  const encontrarFimAmbiente = (
    nome: string,
    inicio: number,
    limite: number,
  ): { inicio: number; fim: number; prox: number } | undefined => {
    const abre = `\\begin{${nome}}`,
      fecha = `\\end{${nome}}`;
    let nivel = 1;
    for (let i = inicio; i < limite;) {
      if (latex[i] === '%') {
        const newline = latex.indexOf('\n', i + 1);
        i = newline < 0 || newline >= limite ? limite : newline + 1;
        continue;
      }
      if (latex.startsWith(abre, i)) {
        nivel++;
        i += abre.length;
      } else if (latex.startsWith(fecha, i)) {
        if (--nivel === 0) return { inicio, fim: i, prox: i + fecha.length };
        i += fecha.length;
      } else i++;
    }
    return undefined;
  };

  /**
   * Consome os scripts (`_`/`^`) que seguem uma base. Cada script é um nó próprio e o
   * conteúdo entre chaves continua selecionável; sem chaves, só o token seguinte conta.
   */
  const lerScripts = (pos: number, limite: number, paiDoScript: string): { fim: number; nos: NoEquacao[] } => {
    const nos: NoEquacao[] = [];
    let i = pos;
    while (i < limite && (latex[i] === '_' || latex[i] === '^')) {
      i++;
      const script = grupo(i, limite);
      if (script) {
        const filho = add('grupo', script.inicio, script.fim, paiDoScript);
        if (filho) {
          nos.push(filho);
          scan(script.inicio, script.fim, filho.id);
        }
        i = script.prox;
      } else if (i < limite) {
        const fimScript = latex[i] === '\\' ? i + (comandoEm(i, limite)?.[0].length ?? 1) : i + larguraCaractere(i);
        const filho = add('simbolo', i, fimScript, paiDoScript);
        if (filho) nos.push(filho);
        i = fimScript;
      }
    }
    return { fim: i, nos };
  };
  /** A composição cobre a base e seus scripts; os nós menores continuam selecionáveis. */
  const comporComScripts = (base: NoEquacao | undefined, paiDoNo: string, fim: number, nos: NoEquacao[]): void => {
    if (!base || !nos.length) return;
    const composto = add('grupo', utf16(base.inicio), fim, paiDoNo);
    if (!composto) return;
    base.pai = composto.id;
    for (const no of nos) no.pai = composto.id;
  };

  const scan = (inicio: number, fim: number, pai: string): void => {
    for (let i = inicio; i < fim;) {
      if (latex[i] === '%') {
        const newline = latex.indexOf('\n', i + 1);
        i = newline < 0 || newline >= fim ? fim : newline + 1;
        continue;
      }
      if (/\s/.test(latex[i] ?? '') || latex[i] === '&') {
        i++;
        continue;
      }
      const envMatch = latex.slice(i, fim).match(/^\\begin\{([^}]+)\}/);
      if (envMatch) {
        const bodyInicio = i + envMatch[0].length;
        const env = encontrarFimAmbiente(envMatch[1], bodyInicio, fim);
        if (env && ambientesMatriz.has(envMatch[1])) {
          let inicioCorpo = bodyInicio;
          if (envMatch[1] === 'array' || envMatch[1] === 'alignedat') {
            if (envMatch[1] === 'array' && latex[inicioCorpo] === '[') {
              const fimPosicao = latex.indexOf(']', inicioCorpo);
              if (fimPosicao >= 0 && fimPosicao < env.fim) inicioCorpo = fimPosicao + 1;
            }
            const argumento = grupo(inicioCorpo, env.fim);
            if (!argumento) {
              i = env.prox;
              continue;
            }
            inicioCorpo = argumento.prox;
          }
          const matrizNo = add('matriz', i, env.prox, pai);
          if (!matrizNo) {
            i = env.prox;
            continue;
          }
          const matriz: MatrizEquacao = {
            id: matrizNo.id,
            inicio: matrizNo.inicio,
            fim: matrizNo.fim,
            latex: matrizNo.latex,
            linhas: 0,
            colunas: 0,
            celulas: [],
          };
          matrizes.push(matriz);
          const separadores: Array<{ pos: number; tipo: 'coluna' | 'linha'; fim: number }> = [];
          let brace = 0,
            nested = 0;
          for (let j = inicioCorpo; j < env.fim;) {
            if (latex[j] === '%') {
              const newline = latex.indexOf('\n', j + 1);
              j = newline < 0 || newline >= env.fim ? env.fim : newline + 1;
              continue;
            }
            if (latex[j] === '\\') {
              const nestedBegin = latex.slice(j, env.fim).match(/^\\begin\{([^}]+)\}/);
              if (nestedBegin) {
                nested++;
                j += nestedBegin[0].length;
                continue;
              }
              const nestedEnd = latex.slice(j, env.fim).match(/^\\end\{([^}]+)\}/);
              if (nestedEnd) {
                nested = Math.max(0, nested - 1);
                j += nestedEnd[0].length;
                continue;
              }
              if (nested === 0 && brace === 0 && latex.startsWith('\\\\', j)) {
                let sepFim = j + 2;
                let opcional = sepFim;
                while (opcional < env.fim && /\s/.test(latex[opcional] ?? '')) opcional++;
                const fimEspaco = consumirColchetes(opcional, env.fim);
                if (fimEspaco !== undefined && fimEspaco > opcional) sepFim = fimEspaco;
                separadores.push({ pos: j, tipo: 'linha', fim: sepFim });
                j = sepFim;
                continue;
              }
              j += Math.min(2, env.fim - j);
              continue;
            }
            if (latex[j] === '{') brace++;
            else if (latex[j] === '}') brace = Math.max(0, brace - 1);
            else if (nested === 0 && brace === 0 && latex[j] === '&')
              separadores.push({ pos: j, tipo: 'coluna', fim: j + 1 });
            j++;
          }
          let cellStart = inicioCorpo,
            row = 0,
            col = 0;
          const pushCell = (stop: number) => {
            const cellNo = add('celula', cellStart, stop, matrizNo.id, {
              matriz: matrizNo.id,
              linha: row,
              coluna: col,
            });
            if (cellNo) {
              matriz.celulas.push({
                linha: row,
                coluna: col,
                inicio: cellNo.inicio,
                fim: cellNo.fim,
                latex: cellNo.latex,
              });
              scan(cellStart, stop, cellNo.id);
            } else matriz.celulas.push({ linha: row, coluna: col, inicio: cp(stop), fim: cp(stop), latex: '' });
          };
          for (const sep of separadores) {
            pushCell(sep.pos);
            if (sep.tipo === 'linha') {
              row++;
              col = 0;
            } else col++;
            cellStart = sep.fim;
          }
          const terminadorFinal = separadores.at(-1)?.tipo === 'linha' && latex.slice(cellStart, env.fim).trim() === '';
          if (!terminadorFinal) pushCell(env.fim);
          matriz.linhas = Math.max(1, terminadorFinal ? row : row + 1);
          matriz.colunas = Math.max(1, ...matriz.celulas.map((c) => c.coluna + 1));
          // Linhas vazias e linhas curtas continuam formando uma grade retangular.
          for (let r = 0; r < matriz.linhas; r++) {
            const destaLinha = matriz.celulas.filter((cell) => cell.linha === r);
            const ponto = destaLinha.length ? Math.max(...destaLinha.map((cell) => cell.fim)) : cp(bodyInicio);
            for (let c = 0; c < matriz.colunas; c++) {
              if (!destaLinha.some((cell) => cell.coluna === c))
                matriz.celulas.push({ linha: r, coluna: c, inicio: ponto, fim: ponto, latex: '' });
            }
          }
          matriz.celulas.sort((a, b) => a.linha - b.linha || a.coluna - b.coluna);
          for (let r = 0; r < matriz.linhas; r++) {
            const faixa = matriz.celulas.filter((cell) => cell.linha === r);
            if (faixa.length)
              add(
                'linha',
                utf16(Math.min(...faixa.map((c) => c.inicio))),
                utf16(Math.max(...faixa.map((c) => c.fim))),
                matrizNo.id,
                { matriz: matrizNo.id, linha: r },
              );
          }
          for (let c = 0; c < matriz.colunas; c++) {
            const faixa = matriz.celulas.filter((cell) => cell.coluna === c);
            if (faixa.length)
              add(
                'coluna',
                utf16(Math.min(...faixa.map((cell) => cell.inicio))),
                utf16(Math.max(...faixa.map((cell) => cell.fim))),
                matrizNo.id,
                { matriz: matrizNo.id, coluna: c },
              );
          }
          i = env.prox;
          continue;
        }
        // Ambientes não suportados são opacos: conteúdo interno não vira alvo fictício.
        if (env) {
          i = env.prox;
          continue;
        }
        i = fim;
        continue;
      }
      const comando = latex.slice(i, fim).match(/^\\([A-Za-z]+|.)/);
      if (comando) {
        const nome = comando[1],
          depois = i + comando[0].length;
        if (['left', 'right', 'big', 'Big', 'bigl', 'bigr', 'Bigl', 'Bigr'].includes(nome)) {
          const delimitador = comandoEm(depois, fim);
          i = delimitador ? depois + delimitador[0].length : Math.min(fim, depois + larguraCaractere(depois));
          continue;
        }
        if (['frac', 'dfrac', 'tfrac', 'cfrac', 'binom', 'dbinom', 'tbinom'].includes(nome)) {
          const num = argumentoComando(depois, fim),
            den = num && argumentoComando(num.prox, fim);
          if (num && den) {
            const final = consumirScripts(den.prox, fim),
              fracao = add('fracao', i, final, pai);
            if (fracao) {
              const n = add('numerador', num.inicio, num.fim, fracao.id),
                d = add('denominador', den.inicio, den.fim, fracao.id);
              if (n) scan(num.inicio, num.fim, n.id);
              if (d) scan(den.inicio, den.fim, d.id);
            }
            i = final;
            continue;
          }
        }
        if (nome === 'color') {
          const cor = grupo(depois, fim);
          if (!cor) {
            i = fim;
            continue;
          }
          // \color is a declaration; consume its color argument and keep parsing following math.
          i = cor.prox;
          continue;
        }
        if (nome === 'sqrt') {
          let argPos = depois;
          if (latex[argPos] === '[') {
            const close = latex.indexOf(']', argPos);
            if (close >= 0 && close < fim) argPos = close + 1;
          }
          const arg = grupo(argPos, fim);
          if (arg) {
            const radical = add('radical', i, consumirScripts(arg.prox, fim), pai);
            if (radical) scan(arg.inicio, arg.fim, radical.id);
            i = radical ? utf16(radical.fim) : arg.prox;
            continue;
          }
        }
        const aridade = aridadeComando.get(nome);
        if (aridade) {
          const argumentos: Array<{ inicio: number; fim: number; prox: number }> = [];
          let cursor = nome === 'operatorname' && latex[depois] === '*' ? depois + 1 : depois;
          for (let n = 0; n < aridade; n++) {
            const argumento = argumentoComando(cursor, fim);
            if (!argumento) break;
            argumentos.push(argumento);
            cursor = argumento.prox;
          }
          if (argumentos.length !== aridade) {
            i = fim;
            continue;
          }
          const final = consumirScripts(cursor, fim);
          const wrapper = add('grupo', i, final, pai);
          if (wrapper) {
            argumentos.forEach((argumento, indice) => {
              // A cor é metadado, não conteúdo matemático selecionável.
              if ((nome === 'color' || nome === 'textcolor') && indice === 0) return;
              const conteudo = add('grupo', argumento.inicio, argumento.fim, wrapper.id);
              if (conteudo) scan(argumento.inicio, argumento.fim, conteudo.id);
            });
          }
          i = final;
          continue;
        }
        if (!eComandoSimbolo(nome)) {
          // Sem gramática conhecida, a macro e argumentos entre chaves adjacentes não são selecionáveis.
          let opaco = depois;
          const opcional = consumirColchetes(opaco, fim);
          if (opcional === undefined) {
            i = fim;
            continue;
          }
          opaco = opcional;
          const tinhaOpcional = opaco !== depois;
          let argumento = grupo(opaco, fim);
          let quantidadeArgumentos = 0;
          while (argumento) {
            quantidadeArgumentos++;
            opaco = argumento.prox;
            argumento = grupo(opaco, fim);
          }
          // Sem aridade conhecida, um argumento simples pode ser texto de macro; não o selecione por engano.
          if (!tinhaOpcional && quantidadeArgumentos === 0) {
            i = fim;
            continue;
          }
          opaco = consumirScripts(opaco, fim);
          i = Math.max(opaco, depois);
          continue;
        }
        const noComando = add('simbolo', i, depois, pai);
        const scriptsDoComando = lerScripts(depois, fim, noComando?.id ?? pai);
        comporComScripts(noComando, pai, scriptsDoComando.fim, scriptsDoComando.nos);
        i = scriptsDoComando.fim;
        continue;
      }
      if (latex[i] === '{') {
        const g = grupo(i, fim);
        if (g) {
          const no = add('grupo', i, g.prox, pai);
          if (no) scan(g.inicio, g.fim, no.id);
          i = g.prox;
          continue;
        }
      }
      if ('}()[]'.includes(latex[i] ?? '')) {
        i++;
        continue;
      }
      let atomEnd = i + larguraCaractere(i);
      if (/[0-9]/.test(latex[i] ?? '')) while (atomEnd < fim && /[0-9.]/.test(latex[atomEnd] ?? '')) atomEnd++;
      const atom = add('simbolo', i, atomEnd, pai);
      // Scripts pertencem ao átomo, mas mantêm conteúdo próprio selecionável.
      const scriptsDoAtomo = lerScripts(atomEnd, fim, atom?.id ?? pai);
      comporComScripts(atom, pai, scriptsDoAtomo.fim, scriptsDoAtomo.nos);
      i = scriptsDoAtomo.fim;
    }
  };

  const raiz = add('equacao', 0, latex.length);
  if (raiz) scan(0, latex.length, raiz.id);
  return { nos, matrizes };
}
