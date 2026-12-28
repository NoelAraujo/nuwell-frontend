import renderMathInElement from 'katex/contrib/auto-render';

// MathML também funciona no player HTML offline, sem fontes ou CSS externos.
export function escreverAnotacao(alvo: HTMLElement, texto: string): void {
  alvo.textContent = texto;
  if (!texto.includes('$') && !texto.includes('\\(') && !texto.includes('\\[')) return;
  renderMathInElement(alvo, {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '$', right: '$', display: false },
      { left: '\\(', right: '\\)', display: false },
      { left: '\\[', right: '\\]', display: true },
    ],
    output: 'mathml',
    trust: false,
    maxExpand: 500,
    maxSize: 10,
    errorCallback: () => {}, // Em caso de erro o auto-render preserva o texto original.
  });
}

// O canvas não interpreta MathML. Não repetir a fonte TeX oculta na captura.
export function textoParaCaptura(alvo: HTMLElement): string {
  if (!alvo.querySelector('math')) return alvo.textContent ?? '';
  const copia = alvo.cloneNode(true) as HTMLElement;
  copia.querySelectorAll('annotation').forEach((n) => n.remove());
  copia.querySelectorAll('mfrac').forEach((n) => n.children[0]?.after('/'));
  copia.querySelectorAll('msup').forEach((n) => n.children[0]?.after('^'));
  return copia.textContent ?? '';
}
