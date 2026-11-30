/** Pré-processamento do documento Beamer: macros e ambientes customizados, referências BibTeX,
 * preâmbulo TikZ, títulos de ambientes de caixa e o tipo de diagnóstico compartilhado. */

import { bytesUtf8, grupo, LIMITE_BYTES_ARQUIVO } from './beamer-sintaxe.ts';

export type Diagnostico = { nivel: 'aviso' | 'erro'; mensagem: string; arquivo?: string };

/** Ambientes TikZ/pgfplots que viram bloco `figura` com `tikz` (nome do ambiente e abertura `\begin{...}`). */
const NOMES_AMBIENTES_TIKZ =
  'tikzpicture|circuitikz|axis|semilogxaxis|semilogyaxis|loglogaxis|polaraxis|groupplot|smithchart|ternaryaxis';
const AMBIENTE_TIKZ = new RegExp(`^(?:${NOMES_AMBIENTES_TIKZ})$`);
const INICIO_AMBIENTE_TIKZ = new RegExp(String.raw`\\begin\{(?:${NOMES_AMBIENTES_TIKZ})\}`);

/** Motivo gravado quando um overlay Beamer não cabe no modelo de etapas do Nuwell. */
const MOTIVO_OVERLAY_NAO_REPRESENTADO =
  'Overlays Beamer preservados como fonte; não equivalem às etapas de animação Nuwell.';

const TITULOS_AMBIENTES_CAIXA: Record<string, { titulo: string; estilo: 'normal' | 'alerta' | 'exemplo' }> = {
  theorem: { titulo: 'Teorema', estilo: 'normal' },
  lemma: { titulo: 'Lema', estilo: 'normal' },
  corollary: { titulo: 'Corolário', estilo: 'normal' },
  definition: { titulo: 'Definição', estilo: 'normal' },
  definitions: { titulo: 'Definições', estilo: 'normal' },
  fact: { titulo: 'Fato', estilo: 'normal' },
  example: { titulo: 'Exemplo', estilo: 'exemplo' },
  examples: { titulo: 'Exemplos', estilo: 'exemplo' },
  proof: { titulo: 'Demonstração', estilo: 'normal' },
  remark: { titulo: 'Observação', estilo: 'normal' },
};

/** Preâmbulo mínimo (bibliotecas TikZ/pgfplots e pacotes pgfplots/circuitikz) copiado do documento para a figura. */
function prefixoPreambuloTikz(src: string): string {
  const bibliotecas = [...src.matchAll(/\\usetikzlibrary\s*\{([^}]+)\}/g)].map((match) => match[1]!).join(',');
  const pgfplotsLibs = [...src.matchAll(/\\usepgfplotslibrary\s*\{([^}]+)\}/g)].map((match) => match[1]!).join(',');
  const pacotes = [...src.matchAll(/\\usepackage(?:\[[^\]]*\])?\s*\{([^}]+)\}/g)]
    .flatMap((match) => match[1]!.split(','))
    .map((n) => n.trim())
    .filter((name) => /^(pgfplots|circuitikz)$/.test(name));
  return [
    bibliotecas ? `\\usetikzlibrary{${bibliotecas}}` : '',
    pgfplotsLibs ? `\\usepgfplotslibrary{${pgfplotsLibs}}` : '',
    ...[...new Set(pacotes)].map((name) => `\\usepackage{${name}}`),
  ]
    .filter(Boolean)
    .join('\n');
}

export type Avisar = (mensagem: string, nivel?: Diagnostico['nivel'], arquivo?: string) => void;
export interface DefinicaoMacro {
  n: number;
  valor: string;
  padrao?: string;
}

const brancoDeLinhas = (trecho: string) => '\n'.repeat((trecho.match(/\n/g) ?? []).length);

/** Remove `\newcommand`/`\renewcommand`/`\providecommand` de `src` (preservando as quebras de linha)
 * e registra cada definição em `macros`. */
function extrairDefinicoesMacro(src: string, macros: Map<string, DefinicaoMacro>, avisar: Avisar): string {
  const definicao = /\\(?:re|provide)?newcommand\*?\s*(?:\{\\([A-Za-z]+)\}|\\([A-Za-z]+))(?:\[(\d+)\])?/g;
  let m: RegExpExecArray | null;
  while ((m = definicao.exec(src))) {
    const nomeMacro = (m[1] ?? m[2])!;
    const numArgs = Number(m[3] ?? 0);
    const padrao = grupo(src, definicao.lastIndex, '[', ']');
    const g = grupo(src, padrao?.fim ?? definicao.lastIndex);
    if (!g) {
      avisar(`Definição inválida de macro ${nomeMacro}.`);
      break;
    }
    macros.set(nomeMacro, { n: numArgs, valor: g.valor, ...(padrao && { padrao: padrao.valor }) });
    src = src.slice(0, m.index) + brancoDeLinhas(src.slice(m.index, g.fim)) + src.slice(g.fim);
    definicao.lastIndex = m.index;
  }
  return src;
}

/** A forma de extensão mais comum no Beamer é dar um nome local a uma caixa
 * sem argumentos. Expande apenas wrappers puros de block/alertblock/exampleblock. */
function expandirAmbientesCustomizados(src: string): string {
  const ambientesCustomizados: { nome: string; inicio: string; fim: string; fimDecl: number; inicioDecl: number }[] =
    [];
  const declaracaoAmbiente = /\\(?:re)?newenvironment\s*\{([^}]+)\}(?:\[(\d+)\])?/g;
  let m: RegExpExecArray | null;
  while ((m = declaracaoAmbiente.exec(src))) {
    const inicioGrupo = grupo(src, declaracaoAmbiente.lastIndex);
    const fimGrupo = inicioGrupo && grupo(src, inicioGrupo.fim);
    if (!inicioGrupo || !fimGrupo) continue;
    const tipo = /\\begin\{(block|alertblock|exampleblock)\}(?:\{([^{}]*)\})?/.exec(inicioGrupo.valor);
    const fechamento = tipo !== null && fimGrupo.valor.trim() === `\\end{${tipo[1]}}`;
    if (
      (m[2] ?? '0') === '0' &&
      tipo &&
      fechamento &&
      inicioGrupo.valor.trim() === tipo[0] &&
      fimGrupo.valor.trim() === `\\end{${tipo[1]}}`
    ) {
      ambientesCustomizados.push({
        nome: m[1]!,
        inicio: tipo[0],
        fim: `\\end{${tipo[1]}}`,
        inicioDecl: m.index,
        fimDecl: fimGrupo.fim,
      });
    }
    declaracaoAmbiente.lastIndex = fimGrupo.fim;
  }
  for (const def of ambientesCustomizados.reverse()) {
    src =
      src.slice(0, def.inicioDecl) + brancoDeLinhas(src.slice(def.inicioDecl, def.fimDecl)) + src.slice(def.fimDecl);
    src = src.replaceAll(`\\begin{${def.nome}}`, def.inicio).replaceAll(`\\end{${def.nome}}`, def.fim);
  }
  return src;
}

/** Expande as macros registradas (até 16 rodadas). Lança se o texto passar do limite de bytes. */
function expandirMacros(s: string, macros: ReadonlyMap<string, DefinicaoMacro>, avisar: Avisar): string {
  for (let rodada = 0; rodada < 16; rodada++) {
    let mudou = false;
    s = s.replace(/\\([A-Za-z]+)\b/g, (literal, nome: string) => {
      const macro = macros.get(nome);
      if (!macro || macro.n) return literal;
      mudou ||= macro.valor !== literal;
      return macro.valor;
    });
    for (const [nome, macro] of macros)
      if (macro.n) {
        const re = new RegExp('\\\\' + nome + '\\b', 'g');
        let achado: RegExpExecArray | null;
        while ((achado = re.exec(s))) {
          let p = re.lastIndex;
          const args: string[] = [];
          if (macro.padrao !== undefined) {
            const opt = grupo(s, p, '[', ']');
            args.push(opt?.valor ?? macro.padrao);
            if (opt) p = opt.fim;
          }
          for (let i = args.length; i < macro.n; i++) {
            const g = grupo(s, p);
            if (g) {
              args.push(g.valor);
              p = g.fim;
            } else {
              while (p < s.length && /\s/.test(s[p]!)) p++;
              if (p < s.length && s[p] !== '\\') {
                args.push(s[p]!);
                p++;
              } else break;
            }
          }
          if (args.length !== macro.n) continue;
          const valor = macro.valor.replace(/#([1-9])/g, (_, n) => args[Number(n) - 1] ?? '');
          s = s.slice(0, achado.index) + valor + s.slice(p);
          re.lastIndex = achado.index + valor.length;
          mudou = true;
        }
      }
    if (bytesUtf8(s) > LIMITE_BYTES_ARQUIVO)
      throw new Error('Expansão de macros excedeu o limite de 5.000.000 bytes UTF-8.');
    if (!mudou) return s;
  }
  avisar('Limite de expansão de macros atingido; fonte remanescente preservada.');
  return s;
}

export type ReferenciaBib = { fonte: string; texto: string };

/** Lê as entradas BibTeX de todos os `.bib` do pacote. Uma entrada sem fechamento aborta só aquele arquivo (com aviso). */
function lerReferenciasBib(
  arquivos: Record<string, string>,
  avisar: Avisar,
  textoImportado: (s: string) => string,
): Map<string, ReferenciaBib> {
  const referencias = new Map<string, ReferenciaBib>();
  for (const [arquivo, bib] of Object.entries(arquivos))
    if (/\.bib$/i.test(arquivo)) {
      const entradas = /@(?!comment|preamble|string)([A-Za-z]+)\s*\{/g;
      let entrada: RegExpExecArray | null;
      while ((entrada = entradas.exec(bib))) {
        const g = grupo(bib, entradas.lastIndex - 1);
        if (!g) {
          avisar(`Bibliografia inválida: ${arquivo}.`);
          break;
        }
        entradas.lastIndex = g.fim;
        const virgula = g.valor.indexOf(',');
        if (virgula < 1) continue;
        const chave = g.valor.slice(0, virgula).trim();
        const campos: Record<string, string> = {};
        const campoRe = /([A-Za-z]+)\s*=\s*/g;
        campoRe.lastIndex = virgula + 1;
        let campo: RegExpExecArray | null;
        while ((campo = campoRe.exec(g.valor))) {
          const valor = grupo(g.valor, campoRe.lastIndex);
          let fim = campoRe.lastIndex;
          if (valor) {
            campos[campo[1]!.toLowerCase()] = textoImportado(valor.valor);
            fim = valor.fim;
          } else {
            const literal = /^(?:"([^"]*)"|([^,\n]+))/.exec(g.valor.slice(fim));
            if (literal) {
              campos[campo[1]!.toLowerCase()] = literal[1] ?? literal[2]!;
              fim += literal[0].length;
            }
          }
          campoRe.lastIndex = fim;
        }
        referencias.set(chave, {
          fonte: bib.slice(entrada.index, g.fim),
          texto:
            [campos.author ?? campos.editor, campos.title, campos.year, campos.url ?? campos.doi]
              .filter(Boolean)
              .join('. ') || chave,
        });
      }
    }
  return referencias;
}

export {
  AMBIENTE_TIKZ,
  INICIO_AMBIENTE_TIKZ,
  MOTIVO_OVERLAY_NAO_REPRESENTADO,
  TITULOS_AMBIENTES_CAIXA,
  prefixoPreambuloTikz,
  extrairDefinicoesMacro,
  expandirAmbientesCustomizados,
  expandirMacros,
  lerReferenciasBib,
};
