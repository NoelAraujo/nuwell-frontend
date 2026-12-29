import { hexReservado } from '../math/coresFormula.ts';
import { etapasDaFigura, MACRO_ETAPA } from './etapas.ts';
export interface PreparedTikzSource {
  source: string;
  libraries: string[];
  packages: string[];
  /** Figure placement options; these are not TeX packages. */
  opcoesLatex?: string;
}

export interface TikzSourceOptions {
  libraries?: readonly string[];
  packages?: readonly string[];
  opcoesLatex?: string;
}

const MAX_SOURCE_LENGTH = 50_000;

/** Accepts a TikZ snippet or a small standalone LaTeX file and keeps its body. */
export function prepareTikzSource(input: string, options: TikzSourceOptions = {}): PreparedTikzSource {
  const original = input.trim();
  if (!original) throw new Error('Adicione código TikZ para gerar a figura.');
  if (original.length > MAX_SOURCE_LENGTH) {
    throw new Error('O código excede o limite de 50 mil caracteres.');
  }

  const libraries = new Set<string>();
  const packages = new Set<string>();
  options.libraries
    ?.map((name) => name.trim())
    .filter(Boolean)
    .forEach((name) => libraries.add(name));
  options.packages
    ?.map((name) => name.trim())
    .filter(Boolean)
    .forEach((name) => packages.add(name));
  // Comentários TeX (`%` sem barra par antes) não declaram bibliotecas nem pacotes.
  let source = original.replace(/((?:^|[^\\])(?:\\\\)*)%[^\n]*/g, '$1');

  source = source.replace(/\\usetikzlibrary\s*\{([^}]*)\}/g, (_match, names: string) => {
    names
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean)
      .forEach((name) => libraries.add(name));
    return '';
  });
  source = source.replace(/\\usepackage(?:\[[^\]]*\])?\s*\{([^}]*)\}/g, (_match, names: string) => {
    names
      .split(',')
      .map((name: string) => name.trim())
      .filter(Boolean)
      .forEach((name: string) => packages.add(name));
    return '';
  });

  const documentStart = source.match(/\\begin\s*\{document\}/i);
  if (documentStart?.index !== undefined) {
    source = source.slice(documentStart.index + documentStart[0].length);
    source = source.replace(/\\end\s*\{document\}\s*$/i, '');
  }
  source = source.replace(/\\documentclass(?:\[[^\]]*\])?\s*\{[^}]*\}/g, '');

  // Do not infer packages from examples printed inside node labels or comments.
  const semanticSource = source
    .replace(/(^|[^\\])((?:\\\\)*)%[^\r\n]*/gm, '$1$2')
    .replace(/(?:\\node|\bnode)\b[^;]*?\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/gs, '');
  if (/\\begin\s*\{circuitikz\}/i.test(semanticSource)) packages.add('circuitikz');
  if (
    /\\begin\s*\{(?:axis|semilogxaxis|semilogyaxis|loglogaxis|polaraxis|groupplot|smithchart|ternaryaxis)\}/i.test(
      semanticSource,
    )
  ) {
    packages.add('pgfplots');
  }
  if (!/\\begin\s*\{(?:tikzpicture|circuitikz)\}/i.test(source)) {
    source = `\\begin{tikzpicture}\n${source}\n\\end{tikzpicture}`;
  }

  // As mesmas cores do tema das fórmulas: o TeX desenha com HEX reservados, trocados no SVG (`coresFormula.ts`).
  const doTema = [...new Set(source.match(/\bdestaque[1-4]\b/g) ?? [])];
  const cores = doTema.map((nome) => `\\definecolor{${nome}}{HTML}{${hexReservado(nome).toUpperCase()}}`).join('');

  return {
    source: cores + (etapasDaFigura(source) ? MACRO_ETAPA : '') + source.trim(),
    libraries: [...libraries],
    packages: [...packages],
    ...(options.opcoesLatex === undefined ? {} : { opcoesLatex: options.opcoesLatex }),
  };
}
