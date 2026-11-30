import type { PreparedTikzSource } from '../source';

export interface MotivoTex {
  codigo: string;
  mensagem: string;
  recurso?: string;
}

/** Result shape consumed by the future motor coordinator. */
export interface ResultadoProprioCobertura {
  figura: { elementos: unknown[] };
  avisos: readonly unknown[];
}

function semComentarios(input: string): string {
  return input.replace(/(^|[^\\])((?:\\\\)*)%[^\r\n]*/gm, (_m, before: string, slashes: string) => before + slashes);
}

// Ignore braced node content, where command-like words are ordinary label text.
function semTextoDeNodes(input: string): string {
  const chars = input.split('');
  const maskGroup = (open: number): number => {
    let depth = 1;
    for (let i = open + 1; i < chars.length; i++) {
      if (chars[i] === '{' && chars[i - 1] !== '\\') depth++;
      else if (chars[i] === '}' && chars[i - 1] !== '\\' && --depth === 0) {
        for (let j = open + 1; j < i; j++) if (chars[j] !== '\n' && chars[j] !== '\r') chars[j] = ' ';
        return i + 1;
      }
    }
    return chars.length;
  };
  const maskOptionText = (open: number): number => {
    let bracket = 1;
    for (let i = open + 1; i < chars.length && bracket; i++) {
      if (chars[i] === '[' && chars[i - 1] !== '\\') bracket++;
      else if (chars[i] === ']' && chars[i - 1] !== '\\') bracket--;
      if (!bracket) return i + 1;
      const m = input.slice(i).match(/^(?:label|pin)\s*=\s*(\{)/i);
      if (m) {
        const brace = i + m[0].lastIndexOf('{');
        i = maskGroup(brace) - 1;
      }
    }
    return open + 1;
  };
  const re = /(?:\\node|\bnode)\b/g;
  for (const match of input.matchAll(re)) {
    let i = (match.index ?? 0) + match[0].length;
    while (i < chars.length) {
      while (/\s/.test(chars[i] ?? '')) i++;
      if (chars[i] !== '[') break;
      i = maskOptionText(i);
    }
    while (i < chars.length && /\s/.test(chars[i])) i++;
    if (chars[i] === '{') maskGroup(i);
  }
  return chars.join('');
}

function motivo(codigo: string, mensagem: string, recurso?: string): MotivoTex {
  return { codigo, mensagem, ...(recurso ? { recurso } : {}) };
}

/** Returns why the own renderer cannot faithfully handle this TikZ, or null. */
export function precisaDeTex(
  prepared: PreparedTikzSource,
  resultado?: ResultadoProprioCobertura | null,
): MotivoTex | null {
  if (resultado && (resultado.avisos.length > 0 || resultado.figura.elementos.length === 0)) {
    return motivo(
      resultado.avisos.length ? 'avisos' : 'figura-vazia',
      resultado.avisos.length ? 'O compilador próprio emitiu avisos.' : 'O compilador próprio não produziu elementos.',
    );
  }
  const packages = prepared.packages.map((p) => p.toLowerCase());
  const libraries = prepared.libraries.map((p) => p.toLowerCase());
  if (packages.some((p) => /(^|,)circuitikz/.test(p)))
    return motivo('circuitikz', 'Circuitos exigem o compilador TeX.', 'circuitikz');
  if (packages.some((p) => /pgfplots/.test(p)))
    return motivo('pgfplots', 'Gráficos PGFPlots exigem o compilador TeX.', 'pgfplots');
  if (packages.some((p) => /tikz-3dplot|tdplot/.test(p)))
    return motivo('tdplot', 'Vistas tdplot exigem o compilador TeX.', 'tikz-3dplot');
  if (libraries.some((p) => /decorations|patterns/.test(p)))
    return motivo('biblioteca-avancada', 'Esta biblioteca TikZ exige o compilador TeX.');

  const code = semTextoDeNodes(semComentarios(prepared.source));
  const checks: Array<[RegExp, string, string]> = [
    [
      /\\begin\s*\{(?:axis|semilogxaxis|semilogyaxis|loglogaxis|polaraxis|groupplot|smithchart|ternaryaxis)\}/i,
      'pgfplots-axis',
      'Ambiente de gráfico PGFPlots.',
    ],
    [/\\(?:begin\s*\{)?circuitikz\b/i, 'circuitikz', 'Comando de circuito.'],
    [/\\(?:tdplotset|tdplotdraw|tdplottransform)\w*|\btdplot_main_coords\b/i, 'tdplot', 'Comando ou opção tdplot.'],
    [/\\begin\s*\{circuitikz\}/i, 'circuitikz', 'Ambiente circuitikz.'],
    [/canvas\s+is\s+[\w-]+\s+plane/i, 'canvas-plane', 'Plano de canvas especializado.'],
    [/rotate\s+around\s*=/i, 'rotate-around', 'Rotação ao redor de um eixo.'],
    [/\b[xyz]\s*=\s*\{\s*\(/i, 'vista-propria', 'Definição de vista própria.'],
    [/\\pic\b/i, 'pic', 'Comando pic.'],
    [/\\matrix\b|\bmatrix\s+of\s+[\w-]+/i, 'matrix', 'Matriz TikZ.'],
    [/\bdecorate\b/i, 'decorate', 'Decoração TikZ.'],
    [
      /\bpattern\s*=|\bpattern\s+(?:north|horizontal|vertical|dots|crosshatch)/i,
      'pattern',
      'Preenchimento por padrão.',
    ],
    [/\bchild\s*(?:\{|\[)/i, 'child', 'Árvore TikZ com child.'],
  ];
  for (const [pattern, codigo, descricao] of checks) if (pattern.test(code)) return motivo(codigo, descricao);
  return null;
}
