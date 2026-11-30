/** Paridade com bibliography.js/cite-resolver.js do importador anterior.
 * Guarda dados, nunca HTML: o renderer escapa os textos uma única vez. */
import type { SlideReference } from '../types.ts';

type Referencia = { fonte: string; texto: string };

const comandos = /\\([a-zA-Z]*cite[a-zA-Z]*\*?)(?:\[[^\]]*\]){0,2}\s*\{([^}]+)\}/g;

function camposBib(fonte: string): Record<string, string> {
  const campos: Record<string, string> = {};
  const re = /(?:,|\n)\s*([a-z]+)\s*=\s*/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(fonte))) {
    let p = re.lastIndex;
    let valor: string;
    if (fonte[p] === '{') {
      let depth = 1;
      const start = ++p;
      for (; p < fonte.length && depth; p++) {
        if (fonte[p] === '\\') {
          p++;
          continue;
        }
        if (fonte[p] === '{') depth++;
        if (fonte[p] === '}') depth--;
      }
      valor = fonte.slice(start, depth ? p : p - 1);
    } else if (fonte[p] === '"') {
      const start = ++p;
      while (p < fonte.length && fonte[p] !== '"') p++;
      valor = fonte.slice(start, p++);
    } else {
      const start = p;
      while (p < fonte.length && !/[,\n}]/.test(fonte[p]!)) p++;
      valor = fonte.slice(start, p);
    }
    campos[m[1]!.toLowerCase()] = valor
      .replace(/\\url\{([^}]*)\}/g, '$1')
      .replace(/\\[A-Za-z]+\{([^{}]*)\}/g, '$1')
      .replace(/[{}]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    re.lastIndex = p;
  }
  return campos;
}

/** Sobrenome citado de um nome BibTeX: `Sobrenome, Nome` ou `Nome Sobrenome`. */
function sobrenomeDoNome(nome: string): string {
  const limpo = nome.replace(/[{}]/g, '').trim();
  if (limpo.includes(',')) return limpo.split(',')[0]!.trim();
  return limpo.split(/\s+/).at(-1) ?? limpo;
}

export function sobrenomePrimeiroAutor(nome: string): string {
  const primeiro =
    String(nome || '')
      .replace(/\s+/g, ' ')
      .trim()
      .split(/\s+and\s+/i)[0]
      ?.replace(/[{}]/g, '')
      .trim() ?? '';
  if (!primeiro) return '';
  return sobrenomeDoNome(primeiro);
}

export function autoresInline(nome: string): string {
  const partes = String(nome || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(/\s+and\s+/i)
    .map((a) => a.trim())
    .filter(Boolean);
  if (!partes.length) return 'Autor';
  if (partes.length === 1) return sobrenomeDoNome(partes[0]!);
  if (partes.length === 2) return `${sobrenomeDoNome(partes[0]!)} & ${sobrenomeDoNome(partes[1]!)}`;
  return `${sobrenomeDoNome(partes[0]!)} et al.`;
}

export function gerarRotuloAlfabetico(campos: Record<string, string>, usados: Set<string>): string {
  const autor = String(campos.author ?? campos.editor ?? '');
  const ano = String(campos.year ?? '');
  const sufixoAno = ano.length >= 2 ? ano.slice(-2) : ano;
  const iniciais = sobrenomePrimeiroAutor(autor)
    .replace(/[^a-zA-Z]/g, '')
    .slice(0, 3);
  const base = iniciais ? `${iniciais}${sufixoAno}` : 'Ref';
  let label = base;
  let suffix = 97;
  while (usados.has(label)) label = base + String.fromCharCode(suffix++);
  usados.add(label);
  return label;
}

export function detectarEstiloCitacao(source: string): 'numeric' | 'authoryear' | 'alphabetic' | 'super' {
  const nat = /\\usepackage\s*\[([^\]]*)\]\s*\{natbib\}/i.exec(source)?.[1]?.toLowerCase() ?? '';
  if (nat) {
    if (/\bnumbers\b/.test(nat)) return 'numeric';
    if (/\bsuper\b/.test(nat)) return 'super';
    if (/\bauthoryear\b/.test(nat)) return 'authoryear';
  }
  const bib = /\\usepackage\s*\[([^\]]*)\]\s*\{biblatex\}/i.exec(source)?.[1]?.toLowerCase() ?? '';
  if (bib) {
    const m = /\bstyle\s*=\s*([a-z-]+)/.exec(bib);
    if (m) {
      if (/authoryear/.test(m[1]!)) return 'authoryear';
      if (/alphabetic/.test(m[1]!)) return 'alphabetic';
      if (/numeric/.test(m[1]!)) return 'numeric';
    }
    return 'numeric';
  }
  const bst = /\\bibliographystyle\s*\{([^}]+)\}/.exec(source)?.[1]?.toLowerCase().trim() ?? '';
  if (/^(plainnat|abbrvnat|humannat|apalike|chicago|mla|apa)$/.test(bst)) return 'authoryear';
  if (bst === 'alpha') return 'alphabetic';
  return 'numeric';
}

export function detectarOrdemCitacao(source: string, estilo: string): 'appearance' | 'alpha' {
  if (estilo === 'authoryear' || estilo === 'alphabetic') return 'alpha';
  const bst = /\\bibliographystyle\s*\{([^}]+)\}/.exec(source)?.[1]?.toLowerCase().trim() ?? '';
  if (!bst) return 'appearance';
  return /^(unsrt|unsrtnat|ieeetr|acm)$/.test(bst) ? 'appearance' : 'alpha';
}

export function criarCitacoes(
  source: string,
  referencias: Map<string, Referencia>,
  avisar: (mensagem: string) => void,
) {
  const mapa = new Map(
    [...referencias].map(([key, ref]) => [key.toLowerCase(), { ...ref, campos: camposBib(ref.fonte) }]),
  );
  const estilo = detectarEstiloCitacao(source);
  const ordemTipo = detectarOrdemCitacao(source, estilo);
  const numeros = new Map<string, number>();
  const labels = new Map<string, string>();
  const usados = new Set<string>();
  const todos = [...source.matchAll(comandos)]
    .flatMap((m) => m[2]!.split(',').map((k) => k.trim().toLowerCase()))
    .filter((k) => k && k !== '*');
  const ordem = [...new Set(todos)];
  if (ordemTipo === 'alpha') {
    ordem.sort((a, b) =>
      sobrenomePrimeiroAutor(mapa.get(a)?.campos.author ?? mapa.get(a)?.campos.editor ?? a).localeCompare(
        sobrenomePrimeiroAutor(mapa.get(b)?.campos.author ?? mapa.get(b)?.campos.editor ?? b),
      ),
    );
  }
  for (const key of ordem) {
    numeros.set(key, numeros.size + 1);
    const campos = mapa.get(key)?.campos ?? {};
    labels.set(key, gerarRotuloAlfabetico(campos, usados));
  }
  let presentes = new Map<string, SlideReference>();
  function substituir(s: string): string {
    return s.replace(comandos, (_, command: string, keys: string) => {
      const cmd = command.toLowerCase().replace(/\*$/, '');
      const chaves = keys
        .split(',')
        .map((k) => k.trim().toLowerCase())
        .filter((k) => k && k !== '*');
      if (!chaves.length) return '';
      const entradas = chaves.map((key) => {
        if (!numeros.has(key)) numeros.set(key, numeros.size + 1);
        const ref = mapa.get(key);
        const campos = ref?.campos ?? {};
        const autor = autoresInline(campos.author ?? campos.editor ?? (ref ? '' : key));
        const ano = campos.year ?? 's.d.';
        const rotuloBarra =
          estilo === 'authoryear'
            ? `${autor}, ${ano}`
            : estilo === 'alphabetic'
              ? (labels.get(key) ?? '?')
              : String(numeros.get(key) ?? '?');
        if (!presentes.has(key)) {
          if (!ref) avisar(`Referência bibliográfica não resolvida: ${key}.`);
          presentes.set(key, {
            chave: key,
            rotulo: estilo === 'alphabetic' ? (labels.get(key) ?? key) : rotuloBarra,
            texto: ref
              ? [
                  campos.author ?? campos.editor,
                  campos.title ?? 'Sem título',
                  ano,
                  campos.journal ?? campos.booktitle ?? campos.publisher,
                ]
                  .filter(Boolean)
                  .join('. ')
              : `${key} (referência não encontrada no .bib)`,
            ...(!ref && { ausente: true }),
          });
        }
        return { key, autor, ano, rotuloBarra, alpha: labels.get(key) ?? '?', numero: String(numeros.get(key) ?? '?') };
      });
      if (cmd === 'nocite') return '';
      if (cmd === 'citeauthor') return entradas.map((e) => e.autor).join('; ');
      if (cmd === 'citeyear') return entradas.map((e) => e.ano).join(', ');
      if (cmd === 'citeyearpar') return `(${entradas.map((e) => e.ano).join(', ')})`;
      if (estilo === 'alphabetic') return `[${entradas.map((e) => e.alpha).join('; ')}]`;
      if (estilo !== 'authoryear') return `[${entradas.map((e) => e.numero).join(', ')}]`;
      if (cmd === 'citet' || cmd === 'textcite') return entradas.map((e) => `${e.autor} (${e.ano})`).join('; ');
      if (cmd === 'citealt' || cmd === 'citealp') return entradas.map((e) => `${e.autor}, ${e.ano}`).join('; ');
      return `(${entradas.map((e) => `${e.autor}, ${e.ano}`).join('; ')})`;
    });
  }
  return {
    substituir,
    iniciarSlide() {
      presentes = new Map();
    },
    referenciasDoSlide: () => [...presentes.values()],
  };
}
