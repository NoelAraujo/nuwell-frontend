import renderMathInElement from 'katex/contrib/auto-render';
import { coresDoTemaNoDom, coresDoTemaNoLatex } from '../math/coresFormula.ts';

// MathML também funciona no player HTML offline, sem fontes ou CSS externos. O aplicativo tem a folha do KaTeX
// (`anotacaoKatex.ts`) e desenha com ela: sem fonte matemática no sistema, o MathML desloca setas e índices.
let saida: 'mathml' | 'htmlAndMathml' = 'mathml';
export function desenharComKatex(): void {
  saida = 'htmlAndMathml';
}

export function escreverAnotacao(alvo: HTMLElement, texto: string): void {
  alvo.textContent = coresDoTemaNoLatex(texto);
  if (!texto.includes('$') && !texto.includes('\\(') && !texto.includes('\\[')) return;
  renderMathInElement(alvo, {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '$', right: '$', display: false },
      { left: '\\(', right: '\\)', display: false },
      { left: '\\[', right: '\\]', display: true },
    ],
    output: saida,
    trust: false,
    maxExpand: 500,
    maxSize: 10,
    errorCallback: () => {}, // Em caso de erro o auto-render preserva o texto original.
  });
  coresDoTemaNoDom(alvo);
}

// O canvas não interpreta MathML. Não repetir a fonte TeX oculta na captura.
export function textoParaCaptura(alvo: HTMLElement): string {
  if (!alvo.querySelector('math')) return alvo.textContent ?? '';
  const copia = alvo.cloneNode(true) as HTMLElement;
  copia.querySelectorAll('.katex-html').forEach((n) => n.remove());
  copia.querySelectorAll('annotation').forEach((n) => n.remove());
  copia.querySelectorAll('mfrac').forEach((n) => n.children[0]?.after('/'));
  copia.querySelectorAll('msup').forEach((n) => n.children[0]?.after('^'));
  return copia.textContent ?? '';
}
