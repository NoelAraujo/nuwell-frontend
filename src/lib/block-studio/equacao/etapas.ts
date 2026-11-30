export interface EtapasEquacao {
  linhas: string[];
  /** Quantas linhas `latexVisivel` mostra de fato: o pedido limitado a `1..linhas.length`. */
  linhasVisiveis: number;
  latexVisivel: string;
  temAligned: boolean;
}

const ALIGNED_ENV = /\\begin\{aligned\*?\}([\s\S]*?)\\end\{aligned\*?\}/;

/** Divide apenas quebras de linha do aligned externo, sem partir grupos nem ambientes internos. */
function dividirLinhasAligned(corpo: string): string[] {
  const linhas: string[] = [];
  const ambientes: string[] = [];
  let profundidade = 0;
  let inicio = 0;

  for (let i = 0; i < corpo.length; i++) {
    if (corpo.startsWith('\\begin{', i)) {
      const fim = corpo.indexOf('}', i + 7);
      if (fim >= 0) {
        ambientes.push(corpo.slice(i + 7, fim));
        i = fim;
        continue;
      }
    }
    if (corpo.startsWith('\\end{', i)) {
      const fim = corpo.indexOf('}', i + 5);
      if (fim >= 0) {
        const ambiente = corpo.slice(i + 5, fim);
        const indice = ambientes.lastIndexOf(ambiente);
        if (indice >= 0) ambientes.splice(indice, 1);
        i = fim;
        continue;
      }
    }
    if (corpo[i] === '\\') {
      if (corpo[i + 1] === '\\' && profundidade === 0 && ambientes.length === 0) {
        linhas.push(corpo.slice(inicio, i));
        i += 1;
        let seguinte = i + 1;
        while (/\s/.test(corpo[seguinte] ?? '') && seguinte < corpo.length) seguinte++;
        if (corpo[seguinte] === '[') {
          const fim = corpo.indexOf(']', seguinte + 1);
          if (fim >= 0) i = fim;
        }
        inicio = i + 1;
        continue;
      }
      // Chaves escapadas (\{ / \}) não alteram a profundidade de grupo.
      if (corpo[i + 1] === '{' || corpo[i + 1] === '}') i++;
      continue;
    }
    if (corpo[i] === '{') profundidade++;
    else if (corpo[i] === '}') profundidade = Math.max(0, profundidade - 1);
  }

  linhas.push(corpo.slice(inicio));
  while (linhas.length > 1 && !linhas.at(-1)?.trim()) linhas.pop();
  return linhas;
}

/** Retorna as linhas da expressão e a expressão LaTeX limitada ao avanço escolhido. */
export function etapasEquacao(latex: string, linhasVisiveis = 1): EtapasEquacao {
  const match = ALIGNED_ENV.exec(latex);
  if (!match || match.index === undefined)
    return { linhas: [latex], linhasVisiveis: 1, latexVisivel: latex, temAligned: false };

  const linhas = dividirLinhasAligned(match[1] ?? '');
  const count = Math.max(1, Math.min(linhas.length, Math.trunc(Number(linhasVisiveis) || 1)));
  const parteVisivel = linhas.slice(0, count).join('\\\\');
  const envFim = match.index + match[0].length;
  const latexVisivel = `${latex.slice(0, match.index)}\\begin{aligned}${parteVisivel}\\end{aligned}${latex.slice(envFim)}`;
  return { linhas, linhasVisiveis: count, latexVisivel, temAligned: true };
}
