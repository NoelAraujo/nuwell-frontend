export type TrechoRotulo = { tipo: 'texto' | 'matematica'; fonte: string; display?: boolean };

/** Divide texto comum e matemática $…$, $$…$$, \(…\) ou \[…\]. */
export function dividirRotulo(fonte: string): TrechoRotulo[] {
  const trechos: TrechoRotulo[] = [];
  const delimitador = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g;
  let inicio = 0;
  let match: RegExpExecArray | null;
  while ((match = delimitador.exec(fonte))) {
    const indice = match.index ?? 0;
    let barras = 0;
    for (let i = indice - 1; i >= 0 && fonte[i] === '\\'; i -= 1) barras += 1;
    if (barras % 2 === 1) {
      delimitador.lastIndex = indice + 1;
      continue;
    }
    if (indice > inicio) trechos.push({ tipo: 'texto', fonte: fonte.slice(inicio, indice) });
    const display = match[1] ?? match[3];
    trechos.push({
      tipo: 'matematica',
      fonte: display ?? match[2] ?? match[4] ?? '',
      ...(display !== undefined ? { display: true } : {}),
    });
    inicio = indice + match[0].length;
  }
  if (inicio < fonte.length) trechos.push({ tipo: 'texto', fonte: fonte.slice(inicio) });
  return trechos;
}

const escaparHtml = (texto: string) =>
  texto.replace(
    /[&<>"']/g,
    (caractere) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[caractere]!,
  );

function renderizarTexto(fonte: string): string {
  const marcadores: string[] = [];
  let texto = fonte.replace(/\\\\/g, () => {
    const indice = marcadores.push('<br>') - 1;
    return `\u0000${indice}\u0000`;
  });
  texto = texto.replace(/\\textbf\{([^{}]*)\}/g, (_, conteudo: string) => {
    const indice = marcadores.push(`<strong>${escaparHtml(conteudo)}</strong>`) - 1;
    return `\u0000${indice}\u0000`;
  });
  texto = texto.replace(/\\(?:textit|emph)\{([^{}]*)\}/g, (_, conteudo: string) => {
    const indice = marcadores.push(`<em>${escaparHtml(conteudo)}</em>`) - 1;
    return `\u0000${indice}\u0000`;
  });
  texto = texto
    .replace(/\\[a-zA-Z]+\s*/g, '')
    .replace(/[{}]/g, '')
    .replace(/\\\$/g, '$');
  // eslint-disable-next-line no-control-regex -- NUL é o delimitador interno dos marcadores temporários.
  return escaparHtml(texto).replace(/\u0000(\d+)\u0000/g, (_, indice: string) => marcadores[Number(indice)] ?? '');
}

/** Renderiza sem aceitar HTML arbitrário nem comandos HTML do KaTeX. KaTeX é carregado sob demanda. */
export async function renderizarRotulo(fonte: string): Promise<string> {
  const katex = await import('katex');
  return dividirRotulo(fonte)
    .map((trecho) => {
      if (trecho.tipo === 'texto') return renderizarTexto(trecho.fonte).replace(/\n/g, '<br>');
      return katex.default.renderToString(trecho.fonte, {
        displayMode: Boolean(trecho.display),
        throwOnError: false,
        trust: false,
        strict: 'error',
        maxExpand: 100,
        maxSize: 20,
        output: 'htmlAndMathml',
      });
    })
    .join('');
}
