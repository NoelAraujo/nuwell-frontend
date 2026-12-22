/** Reconhece conteúdo rico copiado do Word, sem executar markup copiado. */
export function colagemRica(
  texto: string,
  html: string,
): { type: 'equacao' | 'texto'; data: Record<string, unknown> } | null {
  if (!html || typeof DOMParser === 'undefined') return null;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  if (doc.querySelector('table')) return null;

  const math = doc.querySelector('math');
  const omml = [...doc.getElementsByTagName('*')].find((el) => el.localName.toLowerCase().split(':').pop() === 'omath');
  if (math || omml) {
    const resto = doc.body.cloneNode(true) as HTMLElement;
    for (const el of resto.querySelectorAll('*')) {
      if (['math', 'omath', 'style', 'script'].includes(el.localName.toLowerCase().split(':').pop()!)) el.remove();
    }
    if (resto.textContent?.trim()) return null;
    const latex = math ? mathmlParaLatex(math) : ommlParaLatex(omml!);
    if (latex) return { type: 'equacao', data: { latex, legenda: '' } };
  }

  // O bloco de texto usa os comandos de mathText.ts, sem renderizar HTML externo.
  let formatado = false;
  function ler(no: Node): string {
    if (no.nodeType === Node.TEXT_NODE) return no.textContent ?? '';
    if (!(no instanceof HTMLElement) || /^(SCRIPT|STYLE|META|LINK|XML|HEAD)$/.test(no.tagName)) return '';
    if (no.tagName === 'BR') return '\n';
    let valor = Array.from(no.childNodes, ler).join('');
    if (!valor.trim()) return valor;
    const estilo = no.style;
    const marcar = (comando: string) => {
      formatado = true;
      valor = '\\' + comando + '{' + valor + '}';
    };
    if (/^(B|STRONG)$/.test(no.tagName) || /bold|[6-9]00/.test(estilo.fontWeight)) marcar('textbf');
    if (/^(I|EM)$/.test(no.tagName) || estilo.fontStyle === 'italic') marcar('textit');
    if (no.tagName === 'U' || estilo.textDecoration.includes('underline')) marcar('underline');
    if (no.tagName === 'CODE') marcar('texttt');
    return /^(P|DIV|LI)$/.test(no.tagName) ? valor + '\n' : valor;
  }
  const conteudo = ler(doc.body).trim();
  if (!conteudo || !formatado || !texto.trim()) return null;
  return { type: 'texto', data: { texto: conteudo } };
}

function mathmlParaLatex(root: Element): string {
  const tag = root.localName.toLowerCase();
  const filhos = [...root.children];
  const t = (el: Element) => mathmlParaLatex(el);
  const conteudo = () => filhos.map(t).join('');
  if (tag === 'semantics') return root.querySelector('annotation[encoding="application/x-tex"]')?.textContent ||
    (filhos[0] ? t(filhos[0]) : '');
  if (tag === 'math' || tag === 'mrow' || tag === 'mstyle') return conteudo();
  if (tag === 'mi' || tag === 'mn' || tag === 'mo' || tag === 'mtext') return root.textContent?.trim() ?? '';
  if (tag === 'mfrac' && filhos.length >= 2) return `\\frac{${t(filhos[0]! )}}{${t(filhos[1]!)}}`;
  if (tag === 'msqrt') return `\\sqrt{${conteudo()}}`;
  if (tag === 'mroot' && filhos.length >= 2) return `\\sqrt[${t(filhos[1]!)}]{${t(filhos[0]!)}}`;
  if ((tag === 'msup' || tag === 'msub' || tag === 'msubsup') && filhos.length >= 2) {
    const base = t(filhos[0]!);
    const sub = tag !== 'msup' ? t(filhos[1]!) : '';
    const sup = tag === 'msubsup' ? t(filhos[2]!) : tag === 'msup' ? t(filhos[1]!) : '';
    return `${base}${sub ? `_{${sub}}` : ''}${sup ? `^{${sup}}` : ''}`;
  }
  if (tag === 'mfenced') return `\\left(${conteudo()}\\right)`;
  if (tag === 'mtable') return `\\begin{matrix}${[...root.querySelectorAll(':scope > mtr, :scope > mlabeledtr')].map((r) => [...r.children].map(t).join(' & ')).join(' \\\\ ')}\\end{matrix}`;
  if (tag === 'mtr' || tag === 'mtd') return conteudo();
  return conteudo() || (root.textContent?.trim() ?? '');
}

function ommlParaLatex(root: Element): string {
  const local = (el: Element) => el.localName.toLowerCase().split(':').pop()!;
  const filhos = (el: Element) => [...el.children];
  const direto = (el: Element, nome: string) => filhos(el).find((child) => local(child) === nome.toLowerCase());
  const conteudo = (el: Element) => filhos(el).map(ommlParaLatex).join('');
  const tag = local(root);
  if (tag === 't' || tag === 'deltext') return root.textContent ?? '';
  if (tag === 'r' || tag === 'e' || tag === 'num' || tag === 'den' || tag === 'sub' || tag === 'sup') return conteudo(root);
  if (tag === 'f') {
    const num = direto(root, 'num');
    const den = direto(root, 'den');
    return num && den ? `\\frac{${conteudo(num)}}{${conteudo(den)}}` : conteudo(root);
  }
  if (tag === 'rad') {
    const e = direto(root, 'e');
    const deg = direto(root, 'deg');
    return e ? `\\sqrt${deg ? `[${conteudo(deg)}]` : ''}{${conteudo(e)}}` : conteudo(root);
  }
  if (tag === 'ssup' || tag === 'ssub' || tag === 'ssubsup') {
    const base = direto(root, 'e');
    const sub = direto(root, 'sub');
    const sup = direto(root, 'sup');
    return `${base ? conteudo(base) : ''}${sub ? `_{${conteudo(sub)}}` : ''}${sup ? `^{${conteudo(sup)}}` : ''}`;
  }
  if (tag === 'nary') {
    const props = direto(root, 'naryPr');
    const chr = props?.querySelector('chr')?.getAttribute('val') ?? '∑';
    const comando = chr === '∫' ? '\\int' : chr === '∏' ? '\\prod' : '\\sum';
    const sub = direto(root, 'sub');
    const sup = direto(root, 'sup');
    const e = direto(root, 'e');
    return `${comando}${sub ? `_{${conteudo(sub)}}` : ''}${sup ? `^{${conteudo(sup)}}` : ''}${e ? conteudo(e) : ''}`;
  }
  if (tag === 'd') {
    const e = direto(root, 'e');
    const delimitador = root.querySelector('begChr')?.getAttribute('val') ?? '(';
    const fim = root.querySelector('endChr')?.getAttribute('val') ?? (delimitador === '(' ? ')' : delimitador);
    return `${delimitador}${e ? conteudo(e) : conteudo(root)}${fim}`;
  }
  if (tag === 'm') {
    const linhas = filhos(root).filter((child) => local(child) === 'mr').map((row) => filhos(row).map(conteudo).join(' & '));
    return `\\begin{matrix}${linhas.join(' \\\\ ')}\\end{matrix}`;
  }
  if (tag === 'omath' || tag === 'omathpara' || tag === 'mr') return conteudo(root);
  if (tag.endsWith('pr') || tag === 'ctrlpr') return '';
  return conteudo(root);
}
