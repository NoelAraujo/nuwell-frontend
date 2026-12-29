/**
 * O MathLive (o conversor de LaTeX) carregado SOB DEMANDA. Ele é ~400 KB, metade
 * do bundle do editor, e deck sem fórmula nenhuma não precisa dele: a primeira
 * fórmula desenhada pede o módulo, as outras reaproveitam a mesma promessa.
 */
import { coresDoTemaNoHtml, coresDoTemaNoLatex } from './coresFormula.ts';
export type MathLive = typeof import('mathlive/ssr');

let modulo: MathLive | null = null;
let promessa: Promise<MathLive> | null = null;

/** O módulo, se já chegou; `null` enquanto não. */
export function mathLivePronto(): MathLive | null {
  return modulo;
}

/** Pede o módulo (e o CSS das fórmulas). Rejeita se o download falhar; a próxima chamada tenta de novo. */
export function carregarMathLive(): Promise<MathLive> {
  promessa ??= Promise.all([import('mathlive/ssr'), import('mathlive/static.css')])
    .then(([mathLive]) => (modulo = mathLive))
    .catch((erro: unknown) => {
      promessa = null;
      throw erro;
    });
  return promessa;
}

/** Só links http(s) explícitos passam; o MathLive lança em `javascript:`, `data:` e relativos. */
function urlSegura(url: string): boolean {
  return /^https?:\/\/[^\s"'<>]+$/i.test(url.trim());
}

/**
 * Remove da fórmula os comandos que o MathLive transformaria em link/atributo
 * perigoso (ou que o fariam lançar). `\href`/`\url` só sobrevivem com http(s);
 * `\htmlData` com href executável e `\htmlStyle` com CSS remoto caem fora.
 * O conteúdo entre as chaves continua sendo renderizado como matemática.
 */
export function sanitizarComandosPerigosos(formula: string): string {
  return formula
    .replace(/\\href\s*\{([^{}]*)\}/g, (todo, url: string) => (urlSegura(url) ? todo : ''))
    .replace(/\\url\s*\{([^{}]*)\}/g, (todo, url: string) => (urlSegura(url) ? todo : ''))
    .replace(/\\htmlData\s*\{([^{}]*)\}/g, (todo, dados: string) =>
      /\bhref\s*=\s*(?:javascript|vbscript|data)\s*:/i.test(dados) ? '' : todo,
    )
    .replace(/\\htmlStyle\s*\{([^{}]*)\}/g, (todo, css: string) =>
      css.includes('\\') || /(?:url\s*\(|javascript\s*:|vbscript\s*:|expression\s*\(|@import|behavior\s*:)/i.test(css)
        ? ''
        : todo,
    )
    .replace(/\\includegraphics\s*(?:\[[^\]]*\])?\s*\{[^{}]*\}/g, '');
}

/** Contexto Svelte indicando que o bloco está em uma miniatura (`aria-hidden`): pula MathML de leitor de tela. */
export const CHAVE_CONTEXTO_MINIATURA = Symbol('nuwell-miniatura');

/** Teto do cache: um deck grande cabe; uma sessão longa editando LaTeX não cresce sem fim. */
const LIMITE_DO_CACHE = 500;
const cache = new Map<string, { markup: string; mathml?: string }>();

/**
 * A fórmula convertida, com cache. A mesma fórmula aparece na miniatura, no palco e
 * na apresentação, e o palco a reconvertia a cada troca de slide (medido: ~4,6 ms
 * por troca no deck de física). Quando enche, o mais antigo sai primeiro.
 * Miniaturas (`incluirMathMl = false`) pulam a geração de MathML invisível.
 */
export function converterFormula(
  mathLive: MathLive,
  formula: string,
  display: boolean,
  incluirMathMl = true,
): { markup: string; mathml: string } {
  const chave = `${display ? 'D' : 'I'}${formula}`;
  const pronta = cache.get(chave);
  if (pronta) {
    if (incluirMathMl && pronta.mathml === undefined) {
      pronta.mathml = coresDoTemaNoHtml(
        mathLive.convertLatexToMathMl(coresDoTemaNoLatex(sanitizarComandosPerigosos(formula))),
      );
    }
    return { markup: pronta.markup, mathml: pronta.mathml ?? '' };
  }
  const seguro = coresDoTemaNoLatex(sanitizarComandosPerigosos(formula));
  const entrada: { markup: string; mathml?: string } = {
    markup: coresDoTemaNoHtml(mathLive.convertLatexToMarkup(seguro, { defaultMode: display ? 'math' : 'inline-math' })),
    ...(incluirMathMl ? { mathml: coresDoTemaNoHtml(mathLive.convertLatexToMathMl(seguro)) } : {}),
  };
  if (cache.size >= LIMITE_DO_CACHE) cache.delete(cache.keys().next().value!);
  cache.set(chave, entrada);
  return { markup: entrada.markup, mathml: entrada.mathml ?? '' };
}
