import katexPuro from 'katex';
import { coresDoTemaNoHtml, coresDoTemaNoLatex } from '../../../math/coresFormula.ts';
import { fatiar, type Peca } from './pecas.ts';

const katex = {
  renderToString: (latex: string, o: Parameters<typeof katexPuro.renderToString>[1]) =>
    coresDoTemaNoHtml(katexPuro.renderToString(coresDoTemaNoLatex(latex), o)),
};

const opcoes = { strict: false, maxExpand: 500, maxSize: 20, output: 'html' } as const;
// O único comando liberado é o que marca as peças; links, classes e estilos continuam recusados.
const trust = ({ command }: { command: string }) => command === '\\htmlData';

export function htmlDasPecas(pecas: readonly Peca[]): string {
  const marcado = pecas
    .map((p, i) => (p.solta ? p.tex : `\\htmlData{peca=${i}${p.alvo >= 0 ? ',alvo=1' : ''}}{${p.tex}}`))
    .join(' ');
  try {
    return katex.renderToString('\\displaystyle ' + marcado, { ...opcoes, trust, throwOnError: true });
  } catch {
    // Um comando que não aceita ser dividido: a linha anda inteira.
    const tudo = pecas.map((p) => p.tex).join(' ');
    return katex.renderToString(`\\displaystyle \\htmlData{peca=0}{${tudo}}`, {
      ...opcoes,
      trust,
      throwOnError: false,
    });
  }
}

export const htmlDaLinha = (latex: string) => htmlDasPecas(fatiar(latex));

const escapar = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Texto comum com `$…$`. */
export const htmlDoTexto = (texto: string) =>
  texto
    .split(/(\$[^$]+\$)/)
    .map((t) =>
      /^\$[^$]+\$$/.test(t)
        ? katex.renderToString(t.slice(1, -1), { ...opcoes, trust: false, throwOnError: false })
        : escapar(t),
    )
    .join('');
