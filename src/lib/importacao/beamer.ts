/** Importação pura de Beamer. Não executa TeX, shell, rede nem lê o disco.
 * A extração balanceada segue latex-arguments.js do parser Beamer existente;
 * a saída nasce estruturada, antes dos conversores Markdown/HTML antigos.
 */
import { validar, type Deck } from '../deck/ndjson.ts';
import type { Block, Slide } from '../types.ts';
import { parseMathText } from '../math/mathText.ts';
import { unsupportedGraphicsOptions } from '../deck/figureGeometry.ts';
import {
  AMBIENTES_LISTA,
  AMBIENTES_MATEMATICOS,
  colcheteOpcional,
  inspecionarConteudoCaixa,
  inspecionarListaBeamer,
  parsearConteudoCaixa,
  parsearItensBeamer,
  type ListItem,
} from './beamer-estrutura.ts';
import { criarCitacoes } from './beamer-citacoes.ts';
import {
  achatarCelulasMescladas,
  ambiente,
  bytesUtf8,
  cabecalhoMinipage,
  caminho,
  distribuirEmColunas,
  grupo,
  grupoLinhaUnica,
  LIMITE_BYTES_ARQUIVO,
  LIMITE_BYTES_PACOTE_EXPANDIDO,
  LIMITE_PROFUNDIDADE_INCLUSAO,
  neutralizarOverlays,
  numerarFlutuantes,
  parsearColSpecTabular,
  pesoColunaTex,
  type Ambiente,
  type ColunaTabular,
} from './beamer-sintaxe.ts';
import {
  COMANDOS_TEXTO_CONHECIDOS,
  converterAcentosLatex,
  detectarLinguagemCodigo,
  desembrulharEnfaseComMatematica,
  protegerLiteraisEUrls,
  removerComandoBalanceado,
  restaurarLiterais,
  sanitizarFrontMatterInstituto,
} from './beamer-texto.ts';
import {
  AMBIENTE_TIKZ,
  INICIO_AMBIENTE_TIKZ,
  MOTIVO_OVERLAY_NAO_REPRESENTADO,
  TITULOS_AMBIENTES_CAIXA,
  expandirAmbientesCustomizados,
  expandirMacros,
  extrairDefinicoesMacro,
  lerReferenciasBib,
  prefixoPreambuloTikz,
  type DefinicaoMacro,
  type Diagnostico,
} from './beamer-preprocessamento.ts';

/** `hoje` fixa o valor de `\today`; ausente usa a data da importação. Gravada no deck, ela não muda ao reabrir. */
export interface OpcoesBeamer {
  filename?: string;
  files?: Record<string, string>;
  hoje?: Date;
}
export interface ResultadoBeamer {
  deck: Deck;
  diagnosticos: Diagnostico[];
}

let flutuantesDoDocumento = new Map<string, { rotulo: string; numero: number }>();

function textoSimples(s: string): string {
  const stash: string[] = [];
  let out = protegerLiteraisEUrls(s, stash);
  out = converterAcentosLatex(out);
  out = removerComandoBalanceado(out, /\\note(?:<[^>]*>)?/, 1).replace(
    /\\note(?:<[^>]*>)?(?:\[[^\]]*\])?(?!\s*\{)/g,
    '',
  );
  out = removerComandoBalanceado(
    out,
    /\\(?:usebeamerfont|usebeamercolor|usebeamertemplate|color|rowcolor|cellcolor|columncolor|arrayrulecolor|vspace|hspace|addvspace|label|index|nocite)\*?/,
    1,
  );
  out = removerComandoBalanceado(
    out,
    /\\(?:setbeamerfont|setbeamercolor|setbeamertemplate|setlength|addtolength|colorlet|resizebox)\*?/,
    2,
  );
  out = removerComandoBalanceado(out, /\\definecolor\b/, 3);
  out = out.replace(/\\scalebox\s*\{[^{}]*\}(?:\s*\[[^\]]*\])?/g, '');

  for (let rodada = 0; rodada < 16; rodada++) {
    const antes = out;
    out = out
      .replace(/\\fcolorbox(?:\[[^\]]*\])?\s*\{[^{}]*\}\s*\{[^{}]*\}\s*\{([^{}]*)\}/g, '$1')
      .replace(/\\(?:textcolor|colorbox|hyperlink|hypertarget)(?:\[[^\]]*\])?\s*\{[^{}]*\}\s*\{([^{}]*)\}/g, '$1')
      .replace(/\\parbox(?:\[[^\]]*\]){0,3}\s*\{[^{}]*\}\s*\{([^{}]*)\}/g, '$1')
      .replace(/\\raisebox\s*\{[^{}]*\}(?:\s*\[[^\]]*\]){0,2}\s*\{([^{}]*)\}/g, '$1')
      .replace(/\\(?:framebox|makebox)(?:\[[^\]]*\]){0,2}\s*\{([^{}]*)\}/g, '$1')
      .replace(/\\href\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, u: string, l: string) => {
        const url = u.trim();
        const label = l.trim();
        if (!label || label === url) return url;
        if (!url || url.startsWith('#')) return label;
        return `${label} (${url})`;
      })
      .replace(/\\(?:beamergotobutton|beamerreturnbutton|beamerskipbutton|beamerbutton)\s*\{([^{}]*)\}/g, '$1')
      .replace(
        /\\footnote(?:\[[^\]]*\])?\s*\{([^{}]*)\}/g,
        (todo: string, nota: string, posicao: number, inteiro: string) => {
          const limpo = nota.trim();
          const colado = /[\p{L}\p{N}]/u.test(inteiro[posicao + todo.length] ?? '');
          return limpo ? ` (${limpo})${colado ? ' ' : ''}` : '';
        },
      )
      .replace(/\\eqref\s*\{([^{}]*)\}/g, '($1)')
      .replace(/\\(ref|autoref|pageref)\s*\{([^{}]*)\}/g, (_, cmd: string, chave: string) => {
        const f = cmd === 'pageref' ? undefined : flutuantesDoDocumento.get(chave.trim());
        return f ? (cmd === 'autoref' ? `${f.rotulo} ${f.numero}` : String(f.numero)) : `[${chave}]`;
      })
      .replace(/\\(?:fonte|source)\s*\{([^{}]*)\}/g, 'Fonte: $1')
      .replace(/\\makecell(?:\[[^\]]*\])?\s*\{([^{}]*)\}/g, (_, c: string) => c.replace(/\\\\(?:\s*\[[^\]]*\])?/g, ' '))
      .replace(
        /\\(?:textbf|textit|emph|underline|textrm|textsf|texttt|textsc|textsl|textnormal|textup|textmd|alert|structure|hl|ul|st|textsuperscript|textsubscript|text|mbox|fbox)\s*\{([^{}]*)\}/g,
        '$1',
      )
      .replace(/(?<!\\[A-Za-z]+\*?\s*)\{([^{}]*)\}/g, '$1');
    if (out === antes) break;
  }

  out = out
    .replace(/``/g, '"')
    .replace(/''/g, '"')
    .replace(/\\(?:LaTeX|TeX)\b/g, (m) => m.slice(1))
    .replace(/\\today\b/g, '')
    .replace(/\\checkmark\b/g, '\u2713')
    .replace(/\\times\b/g, '\u00d7')
    .replace(/\\cdot\b/g, '\u00b7')
    .replace(/\\(?:dots|ldots|cdots|textellipsis)(?:\{\})?\b/g, '…')
    .replace(/\\textbullet(?:\{\})?\b/g, '•')
    .replace(/\\textendash(?:\{\})?\b/g, '–')
    .replace(/\\textemdash(?:\{\})?\b/g, '—')
    .replace(/\\textasciitilde(?:\{\})?\b/g, '~')
    .replace(/\\textasciicircum(?:\{\})?\b/g, '^')
    .replace(/\\textbar(?:\{\})?\b/g, '|')
    .replace(/\\textless(?:\{\})?\b/g, '<')
    .replace(/\\textgreater(?:\{\})?\b/g, '>')
    .replace(/\\textregistered(?:\{\})?\b/g, '®')
    .replace(/\\texttrademark(?:\{\})?\b/g, '™')
    .replace(/\\(?:copyright|textcopyright)(?:\{\})?\b/g, '©')
    .replace(/\\(?:degree|textdegree)(?:\{\})?\b/g, '°')
    .replace(/\\slash\b/g, '/')
    .replace(/\\(?:quad|qquad|enspace|thinspace)\b/g, ' ')
    .replace(/\\[,;:! ]/g, ' ')
    .replace(/\\(?:par|newline|linebreak(?:\[[^\]]*\])?)\b/g, '\n')
    .replace(
      /\\(?:tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge|centering|raggedright|raggedleft|justifying|arraybackslash|bfseries|mdseries|itshape|slshape|scshape|upshape|rmfamily|sffamily|ttfamily|normalfont|selectfont|em|hfill|vfill|dotfill|hrulefill|smallskip|medskip|bigskip|tightlist|noindent|indent)\b\s*/g,
      '',
    )
    .replace(/\\\\(?:\s*\[[^\]]*\])?/g, '\n')
    .replace(/~/g, ' ');

  return restaurarLiterais(out, stash);
}

function texto(s: string): string {
  return parseMathText(desembrulharEnfaseComMatematica(s))
    .map((parte) => (parte.latex === undefined ? textoSimples(parte.text) : parte.text))
    .join('')
    .trim();
}

/** Sumário de seções/subseções para `\tableofcontents`. Subseção sem seção anterior cai em "Tópicos". */
function extrairSumarioSecoes(src: string): ListItem[] {
  const sumarioSecoes: ListItem[] = [];
  const secRe = /\\(section|subsection)\*?(?:\[[^\]]*\])?\s*/g;
  let secMatch: RegExpExecArray | null;
  let atualSec: ListItem | null = null;
  while ((secMatch = secRe.exec(src))) {
    const g = grupo(src, secRe.lastIndex);
    if (!g) continue;
    secRe.lastIndex = g.fim;
    const t = texto(g.valor).replace(/\n+/g, ' ').trim();
    if (!t) continue;
    if (secMatch[1] === 'section') {
      atualSec = { texto: t };
      sumarioSecoes.push(atualSec);
    } else {
      if (!atualSec) {
        atualSec = { texto: 'Tópicos' };
        sumarioSecoes.push(atualSec);
      }
      atualSec.filhos ??= [];
      atualSec.filhos.push({ texto: t });
    }
  }
  return sumarioSecoes;
}

export function converterBeamer(source: string, options: OpcoesBeamer = {}): ResultadoBeamer {
  const diagnosticos: Diagnostico[] = [];
  let arquivoAtual = options.filename;
  const avisar = (mensagem: string, nivel: Diagnostico['nivel'] = 'aviso', arquivo = arquivoAtual) =>
    diagnosticos.push({ nivel, mensagem, ...(arquivo && { arquivo }) });
  let avisouFormatacao = false;
  let avisouNota = false;
  const textoImportado = (s: string) => {
    if (
      !avisouFormatacao &&
      /\\(?:textbf|textit|emph|underline|texttt|textsc|textsl|alert|structure|textcolor|colorbox|fcolorbox|color)\b/.test(
        s,
      )
    ) {
      avisar('Ênfase tipográfica Beamer convertida em texto simples; a fonte original permanece no pacote.');
      avisouFormatacao = true;
    }
    if (!avisouNota && /\\note(?:<|\b|\[|\{)/.test(s)) {
      avisar('Notas de apresentador (\\note) omitidas da superfície do slide; permanecem na origem do pacote.');
      avisouNota = true;
    }
    return texto(s);
  };
  const tituloFallback =
    options.filename
      ?.split('/')
      .at(-1)
      ?.replace(/\.tex$/i, '') || 'Apresentação importada';
  const deck: Deck = { titulo: tituloFallback, slides: [] };
  if (bytesUtf8(source) > LIMITE_BYTES_ARQUIVO) {
    avisar('O arquivo excede o limite de 5.000.000 bytes de texto UTF-8.', 'erro');
    return { deck, diagnosticos };
  }
  const arquivos = options.files ?? {};
  const literais: string[] = [];
  const origens: { arquivo: string; linha: number }[] = [];
  const marcarOrigem = (arquivo: string, linha: number) => `NUWELLORIGEM${origens.push({ arquivo, linha }) - 1}FIM`;
  let bytesIncluidos = 0;
  function proteger(s: string): string {
    s = s.replace(
      /\\begin\{(verbatim|lstlisting|minted)\}[\s\S]*?\\end\{\1\}/g,
      (literal) => `NUWELLCODIGO${literais.push(literal) - 1}FIM${'\n'.repeat((literal.match(/\n/g) ?? []).length)}`,
    );
    // `%` abre comentário se precedido por número PAR de barras (`\\%` é quebra de linha + comentário).
    return s.replace(/((?:^|[^\\])(?:\\\\)*)%[^\n]*/g, '$1');
  }
  function incluir(s: string, arquivo: string, pilha: string[]): string {
    bytesIncluidos += bytesUtf8(s);
    if (bytesIncluidos > LIMITE_BYTES_PACOTE_EXPANDIDO) {
      avisar('Pacote expandido excede o limite de 20.000.000 bytes UTF-8.', 'erro', arquivo);
      return '';
    }
    s = proteger(s);
    if (pilha.length > LIMITE_PROFUNDIDADE_INCLUSAO) {
      avisar('Limite de profundidade das inclusões excedido.', 'erro', arquivo);
      return '';
    }
    return (
      marcarOrigem(arquivo, 1) +
      s.replace(/\\(?:input|include)\s*\{([^}]+)\}/g, (literal, nome: string, posicao: number) => {
        let destino: string;
        try {
          destino = caminho(
            /\.tex$/i.test(nome) ? nome : `${nome}.tex`,
            arquivo.includes('/') ? arquivo.slice(0, arquivo.lastIndexOf('/')) : '',
          );
        } catch {
          avisar(`Inclusão recusada: ${nome}.`, 'erro', arquivo);
          return literal;
        }
        if (pilha.includes(destino)) {
          avisar(`Inclusão circular: ${[...pilha, destino].join(' → ')}.`, 'erro', arquivo);
          return literal;
        }
        const conteudo = arquivos[destino];
        if (conteudo === undefined) {
          avisar(`Arquivo incluído ausente: ${destino}.`, 'erro', arquivo);
          return literal;
        }
        return (
          incluir(conteudo, destino, [...pilha, destino]) +
          marcarOrigem(arquivo, s.slice(0, posicao).split('\n').length)
        );
      })
    );
  }
  let src = incluir(source, options.filename ?? 'main.tex', [options.filename ?? 'main.tex']);
  const macros = new Map<string, DefinicaoMacro>();
  src = extrairDefinicoesMacro(src, macros, avisar);
  let m: RegExpExecArray | null;
  src = expandirAmbientesCustomizados(src);
  try {
    src = expandirMacros(src, macros, avisar);
  } catch (e) {
    avisar((e as Error).message, 'erro');
    return { deck, diagnosticos };
  }
  const metatitulo = /\\title(?:\[[^\]]*\])?\s*/.exec(src);
  if (metatitulo) {
    const g = grupo(src, metatitulo.index + metatitulo[0].length);
    if (g) deck.titulo = textoImportado(g.valor);
  }
  let subtituloDocumento = '';
  const metasubtitulo = /\\subtitle(?:\[[^\]]*\])?\s*/.exec(src);
  if (metasubtitulo) {
    const g = grupo(src, metasubtitulo.index + metasubtitulo[0].length);
    if (g) subtituloDocumento = textoImportado(g.valor);
  }
  const metadados: NonNullable<Deck['metadados']> = {};
  for (const [cmd, campo] of [
    ['author', 'autor'],
    ['institute', 'instituicao'],
    ['date', 'data'],
    ['subject', 'assunto'],
  ] as const) {
    const re = new RegExp('\\\\' + cmd + '(?:\\[[^\\]]*\\])?\\s*');
    const match = re.exec(src);
    if (match) {
      const g = grupo(src, match.index + match[0].length);
      if (g) {
        let bruto = cmd === 'institute' ? sanitizarFrontMatterInstituto(g.valor) : g.valor;
        if (cmd === 'date')
          bruto = bruto.replace(/\\today\b(?:\{\})?/g, () =>
            new Intl.DateTimeFormat('pt-BR', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
              timeZone: 'UTC',
            }).format(options.hoje ?? new Date()),
          );
        const limpo = textoImportado(bruto).replace(/\s+/g, ' ').trim();
        if (limpo) metadados[campo] = limpo;
      }
    }
  }
  const referencias = lerReferenciasBib(arquivos, avisar, textoImportado);
  if (referencias.size) metadados.referencias = Object.fromEntries([...referencias].map(([k, v]) => [k, v.fonte]));
  if (Object.keys(metadados).length) deck.metadados = metadados;
  const subtituloCapa = [subtituloDocumento, metadados.autor, metadados.instituicao, metadados.data]
    .filter(Boolean)
    .join('\n');

  flutuantesDoDocumento = numerarFlutuantes(src);
  const sumarioSecoes = extrairSumarioSecoes(src);

  const citacoes = criarCitacoes(src, referencias, (mensagem) => avisar(mensagem));
  let linguagemLstset = '';
  const lstset = /\\lstset\s*/g;
  let configLst: RegExpExecArray | null;
  while ((configLst = lstset.exec(src))) {
    const g = grupo(src, configLst.index + configLst[0].length);
    if (g) {
      linguagemLstset = /(?:^|,)\s*language\s*=\s*([^,}]+)/i.exec(g.valor)?.[1]?.trim() ?? linguagemLstset;
      lstset.lastIndex = g.fim;
    }
  }
  let secao = '';
  let subsecao = '';
  let cursor: number;
  const frames = /\\(?:begin\{frame\}|frame\b(?![A-Za-z])|(?:section|subsection)\*?(?:\[[^\]]*\])?)/g;
  while ((m = frames.exec(src))) {
    cursor = frames.lastIndex;
    if (/^\\(?:section|subsection)/.test(m[0])) {
      const g = grupo(src, cursor);
      if (g) {
        if (m[0].startsWith('\\subsection')) {
          if (!secao) secao = 'Tópicos';
          subsecao = textoImportado(g.valor);
        } else {
          secao = textoImportado(g.valor);
          subsecao = '';
        }
        frames.lastIndex = g.fim;
      }
      continue;
    }
    let corpo = '';
    let fim: number;
    let opcoesShorthand = '';
    if (m[0] === '\\begin{frame}') {
      const a = ambiente(src, m.index);
      if (!a) {
        avisar('Frame sem fechamento \\end{frame}.', 'erro');
        break;
      }
      corpo = a.corpo;
      fim = a.fim;
    } else {
      const optFrame = colcheteOpcional(src, cursor);
      if (optFrame) {
        opcoesShorthand = optFrame.valor.trim();
        cursor = optFrame.fim;
      }
      const g = grupo(src, cursor);
      if (!g) {
        avisar('Comando frame sem corpo.', 'erro');
        continue;
      }
      corpo = g.valor;
      fim = g.fim;
    }
    frames.lastIndex = fim;
    const antes = src.slice(0, m.index);
    const marcadores = [...antes.matchAll(/NUWELLORIGEM(\d+)FIM/g)];
    const ultimoMarcador = marcadores.at(-1);
    const origem = (ultimoMarcador && origens[Number(ultimoMarcador[1])]) ?? {
      arquivo: options.filename ?? 'main.tex',
      linha: 1,
    };
    arquivoAtual = origem.arquivo;
    const linhaOrigem =
      origem.linha +
      antes.slice(ultimoMarcador ? ultimoMarcador.index! + ultimoMarcador[0].length : 0).split('\n').length -
      1;
    citacoes.iniciarSlide();
    corpo = citacoes.substituir(corpo.replace(/NUWELLORIGEM\d+FIM/g, ''));
    const semOverlay = neutralizarOverlays(corpo);
    corpo = semOverlay.texto;
    if (semOverlay.n)
      avisar(
        `Slide ${deck.slides.length + 1}: ${semOverlay.n} overlay(s) Beamer (\\only, \\uncover, <2->…) convertido(s) em conteúdo sempre visível; o modelo não tem etapa por bloco e a fonte permanece no pacote.`,
      );
    corpo = corpo.replace(/NUWELLCODIGO(\d+)FIM/g, (_, n) => literais[Number(n)] ?? '');

    const blocks: Block[] = [];
    const linhas: string[][] = [];
    let colunas = [1];
    function bloco(type: string, data: Record<string, unknown>): string {
      const id = `b-${blocks.length + 1}`;
      blocks.push({ id, type, data } as Block);
      return id;
    }
    function fallback(codigo: string, motivo: string): string {
      const id = bloco('fonte', { formato: 'latex', codigo, motivo });
      avisar(`Slide ${deck.slides.length + 1}, bloco ${id}: ${motivo}`);
      return id;
    }
    function avisarLabelsNoBloco(s: string, id: string): void {
      const chaves = [...s.matchAll(/\\(label|index)\s*\{([^{}]*)\}/g)].map((m) => `\\${m[1]}{${m[2]}}`);
      if (chaves.length)
        avisar(
          `Slide ${deck.slides.length + 1}, bloco ${id}: ${chaves.join(', ')} não foram mapeados como referências; permanecem disponíveis na origem do pacote.`,
        );
    }
    function comandosSemRepresentacao(s: string): string[] {
      const stash: string[] = [];
      const textoForaDeMatematica = parseMathText(s)
        .filter((parte) => parte.latex === undefined)
        .map((parte) => protegerLiteraisEUrls(parte.text, stash))
        .join('')
        .replace(/\\\\(?:\s*\[[^\]]*\])?/g, '\n');
      return [
        ...new Set(
          [...textoForaDeMatematica.matchAll(/\\([A-Za-z]+)\*?/g)]
            .map((m) => m[1]!)
            .filter((nome) => !COMANDOS_TEXTO_CONHECIDOS.has(nome)),
        ),
      ];
    }
    function textoBloco(s: string): string | null {
      const temLabels = /\\(?:label|index)\s*\{[^{}]*\}/.test(s);
      const comandosDesconhecidos = comandosSemRepresentacao(s);
      const limpo = textoImportado(s);
      if (comandosDesconhecidos.length) {
        const id = fallback(s.trim(), 'Comando LaTeX não suportado preservado como fonte.');
        if (temLabels) avisarLabelsNoBloco(s, id);
        return id;
      }
      if (!limpo) return null; // só `\label`/`\index`: não há o que mostrar; o rótulo já entrou em `flutuantesDoDocumento`.
      const id = bloco('texto', { texto: limpo });
      avisarLabelsNoBloco(s, id);
      return id;
    }
    function criarBlocoTikz(literalTikz: string): string {
      const prefixo = prefixoPreambuloTikz(src);
      return bloco('figura', {
        tipo: 'imagem',
        imagem: '',
        alt: 'Diagrama TikZ',
        legenda: '',
        tikz: [prefixo, literalTikz].filter(Boolean).join('\n'),
      });
    }
    function ambienteEquacao(a: Ambiente): string[] {
      const ids: string[] = [];
      ids.push(bloco('equacao', { latex: a.literal.trim(), legenda: '' }));
      return ids;
    }
    function ambienteLista(a: Ambiente): string[] {
      const ids: string[] = [];
      const insp = inspecionarListaBeamer(a.corpo);
      if (insp.temOverlay) {
        ids.push(fallback(a.literal, MOTIVO_OVERLAY_NAO_REPRESENTADO));
      } else if (insp.ambienteInvalido) {
        ids.push(fallback(a.literal, 'Lista com estrutura não suportada preservada como fonte.'));
      } else {
        const antesLimpo = textoImportado(insp.antesDoPrimeiroItem);
        const comandosAntes = comandosSemRepresentacao(insp.antesDoPrimeiroItem);
        const comandosItens = comandosSemRepresentacao(insp.textosBrutos.join('\n'));
        const comandosLista = [...new Set([...comandosAntes, ...comandosItens])];
        if (antesLimpo) ids.push(fallback(a.literal, 'Conteúdo anterior aos itens preservado como fonte.'));
        else if (comandosLista.length)
          ids.push(
            fallback(
              a.literal,
              `Lista com comando(s) sem representação (${comandosLista.map((c) => `\\${c}`).join(', ')}) preservada como fonte.`,
            ),
          );
        else {
          const estrutura = parsearItensBeamer(
            a.corpo,
            a.nome as 'itemize' | 'enumerate' | 'description',
            textoImportado,
          );
          const itens = estrutura.map((item) => item.texto);
          ids.push(
            bloco('lista', {
              titulo: a.nome === 'enumerate' ? 'Lista ordenada' : '',
              itens,
              estrutura,
              ...(a.nome === 'enumerate' && { ordenada: true }),
            }),
          );
        }
      }
      return ids;
    }
    function ambienteCaixa(a: Ambiente): string[] {
      const ids: string[] = [];
      let tituloCaixa: string;
      let conteudo = a.corpo;
      let estiloCaixa: 'normal' | 'alerta' | 'exemplo' =
        a.nome === 'alertblock' ? 'alerta' : a.nome === 'exampleblock' ? 'exemplo' : 'normal';
      if (a.nome in TITULOS_AMBIENTES_CAIXA) {
        const meta = TITULOS_AMBIENTES_CAIXA[a.nome]!;
        estiloCaixa = meta.estilo;
        const optTitulo = colcheteOpcional(conteudo, 0);
        if (optTitulo) {
          const sub = textoImportado(optTitulo.valor);
          tituloCaixa = sub ? `${meta.titulo} (${sub})` : meta.titulo;
          conteudo = conteudo.slice(optTitulo.fim);
        } else {
          tituloCaixa = meta.titulo;
        }
      } else {
        const optOverlay = colcheteOpcional(conteudo, 0);
        if (optOverlay && /<[^>]*>/.test(optOverlay.valor)) {
          ids.push(fallback(a.literal, MOTIVO_OVERLAY_NAO_REPRESENTADO));
          return ids;
        }
        const titulo = grupo(conteudo, 0);
        tituloCaixa = textoImportado(titulo?.valor ?? '');
        conteudo = titulo ? conteudo.slice(titulo.fim) : conteudo;
      }
      const inspCaixa = inspecionarConteudoCaixa(conteudo);
      if (inspCaixa.possuiOverlay) {
        ids.push(fallback(a.literal, MOTIVO_OVERLAY_NAO_REPRESENTADO));
      } else if (inspCaixa.possuiAmbienteNaoSuportado) {
        ids.push(fallback(a.literal, 'Caixa com conteúdo estruturado preservada como fonte.'));
      } else {
        const comandosCaixa = comandosSemRepresentacao([tituloCaixa, ...inspCaixa.textosBrutos].join('\n'));
        if (comandosCaixa.length) {
          ids.push(
            fallback(
              a.literal,
              `Caixa com comando(s) sem representação (${comandosCaixa.map((c) => `\\${c}`).join(', ')}) preservada como fonte.`,
            ),
          );
        } else {
          const caixaConteudo = parsearConteudoCaixa(conteudo, textoImportado);
          ids.push(
            bloco('caixa', {
              titulo: tituloCaixa,
              texto: textoImportado(conteudo),
              conteudo: caixaConteudo,
              estilo: estiloCaixa,
            }),
          );
        }
      }
      return ids;
    }
    function ambienteCodigo(a: Ambiente): string[] {
      const ids: string[] = [];
      let codigo = a.corpo;
      let linguagem = a.nome === 'lstlisting' ? linguagemLstset : '';
      const opts = grupo(codigo, 0, '[', ']');
      if (opts) {
        linguagem = /(?:^|,)\s*language\s*=\s*([^,\]]+)/i.exec(opts.valor)?.[1]?.trim() ?? linguagem;
        codigo = codigo.slice(opts.fim);
      }
      if (a.nome === 'minted') {
        const optMinted = grupo(codigo, 0, '[', ']');
        const g = grupo(codigo, optMinted?.fim ?? 0);
        if (g) {
          linguagem = g.valor.trim();
          codigo = codigo.slice(g.fim);
        }
      }
      const codigoLimpo = codigo.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
      if (!linguagem && a.nome === 'lstlisting') linguagem = detectarLinguagemCodigo(codigoLimpo);
      const mermaid = fonteMermaidDoAmbiente(a.nome, linguagem, codigoLimpo);
      if (mermaid) {
        ids.push(bloco('figura', { tipo: 'imagem', imagem: '', alt: 'Diagrama Mermaid', legenda: '', mermaid }));
        return ids;
      }
      ids.push(bloco('codigo', { codigo: codigoLimpo, linguagem }));
      return ids;
    }
    /** Fonte Mermaid em `mermaid`, `lstlisting[language=mermaid]`, `minted{mermaid}` ou cerca dentro de verbatim. */
    function fonteMermaidDoAmbiente(nome: string, linguagem: string, codigo: string): string | null {
      if (nome === 'mermaid' || /^mermaid$/i.test(linguagem.trim())) return codigo.trim() || null;
      const cerca = /```+\s*mermaid\s*\n([\s\S]*?)```+/i.exec(codigo);
      return cerca?.[1]?.trim() || null;
    }
    function ambienteTabular(a: Ambiente): string[] {
      const ids: string[] = [];
      let posSpec = 0;
      if (a.nome === 'tabular*' || a.nome === 'tabularx') {
        const larguraTab = grupo(a.corpo, 0);
        if (larguraTab) posSpec = larguraTab.fim;
      }
      const optPos = colcheteOpcional(a.corpo, posSpec);
      if (optPos) posSpec = optPos.fim;
      const spec = grupo(a.corpo, posSpec);
      const parsedSpec = spec ? parsearColSpecTabular(spec.valor) : { ok: false, colunas: [] as ColunaTabular[] };
      const alinhamento = parsedSpec.colunas.map((c) => c.alinhamento).join('');
      const temLarguraOuStretch = parsedSpec.colunas.some((c) => c.tipo !== 'auto') || a.nome !== 'tabular';
      let conteudo = spec ? a.corpo.slice(spec.fim) : a.corpo;
      const temMescla = /\\(?:multirow|multicolumn)\b/.test(conteudo);
      if (!parsedSpec.ok) {
        ids.push(
          fallback(
            a.literal,
            'Tabela com alinhamento, largura ou regra de coluna não representável preservada como fonte.',
          ),
        );
        return ids;
      }
      const temEstiloCorOuRegra =
        /\\(?:rowcolor|cellcolor|columncolor|arrayrulecolor|noalign|cline|cmidrule|specialrule)\b/.test(conteudo);
      conteudo = removerComandoBalanceado(conteudo, /\\(?:noalign|arrayrulecolor|rowcolor|cellcolor|columncolor)\b/, 1)
        .replace(/\\(?:hline|toprule|midrule|bottomrule|morecmidrules)\b/g, '')
        .replace(/\\(?:cline|cmidrule(?:\([^)]*\))?)\s*\{[^}]*\}/g, '')
        .replace(/\\addlinespace(?:\[[^\]]*\])?/g, '')
        .replace(/\\specialrule\s*\{[^{}]*\}\s*\{[^{}]*\}\s*\{[^{}]*\}/g, '');
      let linhasBrutas = conteudo
        .split(/\\\\(?:\s*\[[^\]]*\])?/)
        .map((row) => row.trim())
        .filter(Boolean)
        .map((row) => row.split(/(?<!\\)&/));
      if (temMescla) linhasBrutas = achatarCelulasMescladas(linhasBrutas).linhas;
      const comandosTabela = comandosSemRepresentacao(
        temMescla ? linhasBrutas.map((l) => l.join(' & ')).join(' \\\\ ') : conteudo,
      );
      if (comandosTabela.length) {
        ids.push(
          fallback(
            a.literal,
            `Tabela com comando(s) de célula sem representação (${comandosTabela.map((c) => `\\${c}`).join(', ')}) preservada como fonte.`,
          ),
        );
      } else {
        const rows = linhasBrutas.map((row) => row.map(textoImportado));
        if (!rows.length || rows.some((row) => row.length !== rows[0]!.length)) {
          ids.push(fallback(a.literal, 'Tabela com composição ou estilo avançado preservada como fonte.'));
        } else {
          const idTabela = bloco('tabela', { cabecalhos: rows.shift() ?? [], linhas: rows });
          if (/[cr]/.test(alinhamento))
            avisar(
              `Slide ${deck.slides.length + 1}, bloco ${idTabela}: alinhamento central/direito tabular (${alinhamento}) não é aplicado; veja a fonte preservada no pacote.`,
            );
          if (temLarguraOuStretch || temEstiloCorOuRegra)
            avisar(
              `Slide ${deck.slides.length + 1}, bloco ${idTabela}: cores, regras ou larguras de coluna tabular foram simplificadas para o modelo de tabela; a fonte original permanece no pacote.`,
            );
          if (temMescla)
            avisar(
              `Slide ${deck.slides.length + 1}, bloco ${idTabela}: células mescladas (\\multirow/\\multicolumn) foram achatadas; a fonte original permanece no pacote.`,
            );
          ids.push(idTabela);
        }
      }
      return ids;
    }
    function ambienteTikz(a: Ambiente): string[] {
      const ids: string[] = [];
      ids.push(criarBlocoTikz(a.literal));
      return ids;
    }
    function ambienteCitacao(a: Ambiente): string[] {
      const ids: string[] = [];
      const comandosCitacao = comandosSemRepresentacao(a.corpo);
      if (comandosCitacao.length) {
        ids.push(
          fallback(
            a.literal,
            `Citação com comando(s) sem representação (${comandosCitacao.map((c) => `\\${c}`).join(', ')}) preservada como fonte.`,
          ),
        );
      } else {
        const textoCit = textoImportado(a.corpo);
        if (textoCit) ids.push(bloco('citacao', { texto: textoCit, fonte: '' }));
      }
      return ids;
    }
    function ambienteMinipage(a: Ambiente, profundidade: number): string[] {
      const ids: string[] = [];
      const { largura: largMini, pos: posMini } = cabecalhoMinipage(a.corpo);
      const corpoMini = a.corpo.slice(largMini ? largMini.fim : posMini);
      ids.push(...parsear(corpoMini, profundidade + 1));
      return ids;
    }
    function ambienteWrapper(a: Ambiente, profundidade: number): string[] {
      const ids: string[] = [];
      let corpoWrapper = a.corpo;
      if (/^(figure|table)\*?$/.test(a.nome)) {
        const optPos = colcheteOpcional(corpoWrapper, 0);
        if (optPos && /^[htbpH!\s]*$/.test(optPos.valor)) corpoWrapper = corpoWrapper.slice(optPos.fim);
      }
      ids.push(...parsear(corpoWrapper, profundidade + 1));
      return ids;
    }
    function parsear(s: string, profundidade = 0): string[] {
      if (profundidade > 16) return [fallback(s, 'Aninhamento excede o limite suportado.')];
      if (/\\(?:only|uncover|visible|onslide|alt|temporal)\b|\\item</.test(s))
        return [fallback(s, MOTIVO_OVERLAY_NAO_REPRESENTADO)];
      const ids: string[] = [];
      let p = 0;
      let acumulado = '';
      const flush = () => {
        const id = textoBloco(acumulado);
        if (id) ids.push(id);
        acumulado = '';
      };
      while (p < s.length) {
        // TeX line breaks may carry a spacing option (for example `\\[4pt]`).
        // Consume the whole token before testing `\[` as display math.
        const quebra = /^\\\\(?:\s*\[[^\]]*\])?/.exec(s.slice(p));
        if (quebra) {
          acumulado += '\n';
          p += quebra[0].length;
          continue;
        }
        const quebraParagrafo = /^(?:\r?\n[ \t]*){2,}|^\\par\b\s*/.exec(s.slice(p));
        if (quebraParagrafo) {
          flush();
          p += quebraParagrafo[0].length;
          continue;
        }
        if (s.startsWith('\\begin{', p)) {
          flush();
          const a = ambiente(s, p);
          if (!a) {
            ids.push(fallback(s.slice(p), 'Ambiente sem fechamento preservado.'));
            break;
          }
          p = a.fim;
          if (AMBIENTES_MATEMATICOS.test(a.nome)) {
            ids.push(...ambienteEquacao(a));
          } else if (AMBIENTES_LISTA.test(a.nome)) {
            ids.push(...ambienteLista(a));
          } else if (/^(block|alertblock|exampleblock)$/.test(a.nome) || a.nome in TITULOS_AMBIENTES_CAIXA) {
            ids.push(...ambienteCaixa(a));
          } else if (/^(verbatim|lstlisting|minted|mermaid)$/.test(a.nome)) {
            ids.push(...ambienteCodigo(a));
          } else if (/^(tabular|tabular\*|tabularx)$/.test(a.nome)) {
            ids.push(...ambienteTabular(a));
          } else if (AMBIENTE_TIKZ.test(a.nome)) {
            ids.push(...ambienteTikz(a));
          } else if (/^(quote|quotation)$/.test(a.nome)) {
            ids.push(...ambienteCitacao(a));
          } else if (a.nome === 'minipage') {
            ids.push(...ambienteMinipage(a, profundidade));
          } else if (/^(figure\*?|center|table\*?|flushleft|flushright)$/.test(a.nome)) {
            ids.push(...ambienteWrapper(a, profundidade));
          } else ids.push(fallback(a.literal, `Ambiente ${a.nome} preservado como fonte.`));
          continue;
        }
        const tikzInline = /^\\tikz(?:\s*\[[^\]]*\])?\s*\\[a-zA-Z]+[^;]*;/.exec(s.slice(p));
        if (tikzInline) {
          flush();
          ids.push(
            criarBlocoTikz(
              `\\begin{tikzpicture}\n${tikzInline[0].replace(/^\\tikz(?:\s*\[[^\]]*\])?\s*/, '')}\n\\end{tikzpicture}`,
            ),
          );
          p += tikzInline[0].length;
          continue;
        }
        if (s.startsWith('\\[', p) || s.startsWith('$$', p)) {
          flush();
          const delimitador = s.startsWith('$$', p) ? '$$' : '\\]';
          const end = s.indexOf(delimitador, p + 2);
          if (end < 0) {
            ids.push(fallback(s.slice(p), 'Equação sem fechamento.'));
            break;
          }
          ids.push(bloco('equacao', { latex: s.slice(p + 2, end).trim(), legenda: '' }));
          p = end + 2;
          continue;
        }
        const toc = /^\\tableofcontents(?:\[[^\]]*\])?\s*/.exec(s.slice(p));
        if (toc) {
          flush();
          p += toc[0].length;
          if (sumarioSecoes.length) {
            const estruturaToc = structuredClone(sumarioSecoes);
            ids.push(
              bloco('lista', { titulo: 'Sumário', itens: estruturaToc.map((i) => i.texto), estrutura: estruturaToc }),
            );
          } else {
            ids.push(bloco('texto', { texto: '(Sem seções definidas)' }));
          }
          continue;
        }
        const bibliografia = /^\\(?:bibliographystyle|bibliography|printbibliography)\b(?:\[[^\]]*\])?\s*/.exec(
          s.slice(p),
        );
        if (bibliografia) {
          flush();
          const g = grupo(s, p + bibliografia[0].length);
          p = g?.fim ?? p + bibliografia[0].length;
          if (!bibliografia[0].startsWith('\\bibliographystyle')) {
            if (referencias.size)
              for (const [chave, ref] of referencias) ids.push(bloco('citacao', { texto: ref.texto, fonte: chave }));
            else
              ids.push(
                fallback(bibliografia[0] + (g ? `{${g.valor}}` : ''), 'Bibliografia ausente; comando preservado.'),
              );
          }
          continue;
        }
        const grafico = /^\\includegraphics\b/.exec(s.slice(p));
        if (grafico) {
          flush();
          const inicioArgumentos = p + grafico[0].length;
          const opcoes = grupo(s, inicioArgumentos, '[', ']');
          const argumento = grupo(s, opcoes?.fim ?? inicioArgumentos);
          if (argumento) {
            const opcoesLatex = opcoes?.valor;
            const naoAplicadas = opcoesLatex ? unsupportedGraphicsOptions(opcoesLatex) : [];
            if (naoAplicadas.length)
              avisar(
                `Opções de includegraphics não aplicadas ao renderizador (${naoAplicadas.join(', ')}); foram preservadas no bloco.`,
              );
            ids.push(
              bloco('figura', {
                tipo: 'imagem',
                imagem: argumento.valor,
                alt: argumento.valor,
                legenda: '',
                ...(opcoesLatex && { opcoesLatex }),
              }),
            );
            p = argumento.fim;
            continue;
          }
        }
        const caption =
          /^\\(?:caption\*?(?:\[[^\]]*\])?|captionof\s*\{\s*(?:figure|table)\s*\}(?:\[[^\]]*\])?)\s*/.exec(s.slice(p));
        if (caption) {
          flush();
          const g = grupo(s, p + caption[0].length);
          if (g) {
            const textoLeg = textoImportado(g.valor);
            const ultimo = blocks.at(-1);
            if (ultimo?.type === 'figura') {
              ultimo.data.legenda = ultimo.data.legenda ? `${ultimo.data.legenda} — ${textoLeg}` : textoLeg;
            } else {
              const id = textoBloco(g.valor);
              if (id) ids.push(id);
            }
            p = g.fim;
            continue;
          }
        }
        const cmdFonteFigura = /^\\(?:fonte|source)\s*/.exec(s.slice(p));
        if (cmdFonteFigura) {
          flush();
          const g = grupo(s, p + cmdFonteFigura[0].length);
          if (g) {
            const textoFonte = `Fonte: ${textoImportado(g.valor)}`;
            const ultimo = blocks.at(-1);
            if (ultimo?.type === 'figura') {
              ultimo.data.legenda = ultimo.data.legenda ? `${ultimo.data.legenda} (${textoFonte})` : textoFonte;
            } else {
              ids.push(bloco('texto', { texto: textoFonte }));
            }
            p = g.fim;
            continue;
          }
        }
        if (s.startsWith('\\titlepage', p) || s.startsWith('\\maketitle', p)) {
          flush();
          ids.push(bloco('titulo', { titulo: deck.titulo, subtitulo: subtituloCapa }));
          p += 10;
          continue;
        }
        if (s.startsWith('\\pause', p) && !/[A-Za-z]/.test(s[p + 6] ?? '')) {
          flush();
          avisar('Pause importado como separação de blocos; etapas seguem as preferências de apresentação.');
          p += 6;
          continue;
        }
        acumulado += s[p++];
      }
      flush();
      return ids;
    }

    corpo = corpo.trimStart();
    const opts = grupo(corpo, 0, '[', ']');
    const opcoesFrame = opts?.valor.trim() || opcoesShorthand;
    if (opcoesFrame) avisar(`Opções do frame preservadas na origem, mas não representadas no slide: [${opcoesFrame}].`);
    if (opts) corpo = corpo.slice(opts.fim).trimStart();
    let titulo = grupoLinhaUnica(corpo, 0);
    let subtituloSlide = '';
    if (titulo) {
      corpo = corpo.slice(titulo.fim);
      // O subtítulo só conta quando o `{` continua na mesma linha do título do frame.
      if (/^\s*\{/.test(corpo) && !/^\s*\n/.test(corpo)) {
        const subMatch = grupoLinhaUnica(corpo, 0);
        if (subMatch) {
          subtituloSlide = textoImportado(subMatch.valor);
          corpo = corpo.slice(subMatch.fim);
        }
      }
    }
    const comandoTitulo = /\\frametitle(?:\[[^\]]*\])?\s*/.exec(corpo);
    if (comandoTitulo) {
      const g = grupo(corpo, comandoTitulo.index + comandoTitulo[0].length);
      if (g) {
        titulo = g;
        corpo = corpo.slice(0, comandoTitulo.index) + corpo.slice(g.fim);
      }
    }
    const comandoSubtitulo = /\\framesubtitle(?:\[[^\]]*\])?\s*/.exec(corpo);
    if (comandoSubtitulo) {
      const g = grupo(corpo, comandoSubtitulo.index + comandoSubtitulo[0].length);
      if (g) {
        subtituloSlide = textoImportado(g.valor);
        corpo = corpo.slice(0, comandoSubtitulo.index) + corpo.slice(g.fim);
      }
    }
    if (titulo?.valor) {
      const idTitulo = bloco('titulo', { titulo: textoImportado(titulo.valor), subtitulo: subtituloSlide });
      avisarLabelsNoBloco(titulo.valor, idTitulo);
      linhas.push([idTitulo]);
    }

    const columnsStart = corpo.indexOf('\\begin{columns}');
    if (columnsStart >= 0) {
      const a = ambiente(corpo, columnsStart);
      if (a) {
        const anteriores = parsear(corpo.slice(0, columnsStart));
        linhas.push(...anteriores.map((id) => [id]));
        const inicioBlocosColunas = blocks.length;
        let cursorColunas = 0;
        let composicaoInvalida = false;
        const optColumns = colcheteOpcional(a.corpo, 0);
        if (optColumns) cursorColunas = optColumns.fim;
        const cols: { ids: string[]; peso: number }[] = [];
        const re = /\\begin\{column\}/g;
        re.lastIndex = cursorColunas;
        let c: RegExpExecArray | null;
        const separadorColunaLimpo = (trecho: string) =>
          trecho.replace(/\\(?:hfill|vfill|vspace\*?\s*\{[^}]*\}|hspace\*?\s*\{[^}]*\})/g, '').trim() === '';
        while ((c = re.exec(a.corpo))) {
          const env = ambiente(a.corpo, c.index);
          if (!env) break;
          if (!separadorColunaLimpo(a.corpo.slice(cursorColunas, c.index))) composicaoInvalida = true;
          let posCol = 0;
          const optCol = colcheteOpcional(env.corpo, 0);
          if (optCol) posCol = optCol.fim;
          const largura = grupo(env.corpo, posCol);
          cols.push({
            ids: parsear(largura ? env.corpo.slice(largura.fim) : env.corpo.slice(posCol)),
            peso: largura ? pesoColunaTex(largura.valor) : 1,
          });
          re.lastIndex = env.fim;
          cursorColunas = env.fim;
        }
        if (cols.length && !separadorColunaLimpo(a.corpo.slice(cursorColunas))) composicaoInvalida = true;
        if (!cols.length) {
          const comandos = [...a.corpo.slice(cursorColunas).matchAll(/\\column(?:\[[^\]]*\])?\s*/g)];
          const baseOffset = cursorColunas;
          if (comandos.length && !separadorColunaLimpo(a.corpo.slice(baseOffset, baseOffset + comandos[0]!.index!)))
            composicaoInvalida = true;
          for (let i = 0; i < comandos.length; i++) {
            const cmd = comandos[i]!;
            const startCmd = baseOffset + cmd.index! + cmd[0].length;
            const largura = grupo(a.corpo, startCmd);
            if (!largura) continue;
            const nextStart = i + 1 < comandos.length ? baseOffset + comandos[i + 1]!.index! : a.corpo.length;
            cols.push({ ids: parsear(a.corpo.slice(largura.fim, nextStart)), peso: pesoColunaTex(largura.valor) });
          }
        }
        if (cols.length > 0 && cols.length <= 12 && !composicaoInvalida) {
          colunas = cols.map((c) => c.peso);
          distribuirEmColunas(linhas, cols);
        } else {
          blocks.splice(inicioBlocosColunas);
          linhas.push([fallback(a.literal, 'Composição de colunas não suportada; fonte preservada.')]);
        }
        linhas.push(...parsear(corpo.slice(a.fim)).map((id) => Array(colunas.length).fill(id)));
      } else linhas.push(...parsear(corpo).map((id) => [id]));
    } else if (corpo.includes('\\begin{minipage}')) {
      const miniRe = /\\begin\{minipage\}/g;
      const minis: { inicio: number; fim: number; peso: number; corpoInterno: string }[] = [];
      let mm: RegExpExecArray | null;
      while ((mm = miniRe.exec(corpo))) {
        const env = ambiente(corpo, mm.index);
        if (!env) break;
        const { largura: largMini, pos: posMini } = cabecalhoMinipage(env.corpo);
        minis.push({
          inicio: mm.index,
          fim: env.fim,
          peso: largMini ? pesoColunaTex(largMini.valor) : 1,
          corpoInterno: largMini ? env.corpo.slice(largMini.fim) : env.corpo.slice(posMini),
        });
        miniRe.lastIndex = env.fim;
      }
      const separadorMini = (trecho: string) =>
        /^(?:\s|\\hfill|\\vfill|\\vspace\*?\s*\{[^}]*\}|\\hspace\*?\s*\{[^}]*\})*$/.test(trecho);
      if (
        minis.length >= 2 &&
        minis.length <= 12 &&
        minis.slice(1).every((item, idx) => separadorMini(corpo.slice(minis[idx]!.fim, item.inicio)))
      ) {
        const anteriores = parsear(corpo.slice(0, minis[0]!.inicio));
        linhas.push(...anteriores.map((id) => [id]));
        const cols = minis.map((item) => ({ ids: parsear(item.corpoInterno), peso: item.peso }));
        colunas = cols.map((c) => c.peso);
        distribuirEmColunas(linhas, cols);
        linhas.push(...parsear(corpo.slice(minis.at(-1)!.fim)).map((id) => Array(colunas.length).fill(id)));
      } else {
        linhas.push(...parsear(corpo).map((id) => [id]));
      }
    } else linhas.push(...parsear(corpo).map((id) => [id]));
    if (!blocks.length) linhas.push(Array(colunas.length).fill(bloco('texto', { texto: '' })));
    const id = deck.slides.length + 1;
    const refsSlide = citacoes.referenciasDoSlide();
    deck.slides.push({
      id,
      ...(refsSlide.length && { referencias: refsSlide }),
      ...(secao && { secao }),
      ...(subsecao && { subsecao }),
      origem: { arquivo: origem.arquivo, linha: linhaOrigem },
      layout: colunas.length > 1 ? 'columns' : 'stack',
      square: false,
      category: secao || `Slide ${id}`,
      number: String(id).padStart(2, '0'),
      footer: '',
      blocks,
      grid: { colunas, linhas: linhas.map(() => 1), areas: linhas },
    } satisfies Slide);
  }
  if (!deck.slides.length && /\\documentclass(?:\[[^\]]*\])?\s*\{standalone\}/i.test(src)) {
    const mTikz = INICIO_AMBIENTE_TIKZ.exec(src);
    const aTikz = mTikz ? ambiente(src, mTikz.index) : null;
    if (aTikz) {
      const prefixo = prefixoPreambuloTikz(src);
      deck.slides.push({
        id: 1,
        origem: { arquivo: options.filename ?? 'main.tex', linha: 1 },
        layout: 'stack',
        square: false,
        category: 'Slide 1',
        number: '01',
        footer: '',
        blocks: [
          { id: 'b-1', type: 'titulo', data: { titulo: deck.titulo, subtitulo: '' } },
          {
            id: 'b-2',
            type: 'figura',
            data: {
              tipo: 'imagem',
              imagem: '',
              alt: 'Diagrama TikZ',
              legenda: '',
              tikz: [prefixo, aTikz.literal].filter(Boolean).join('\n'),
            },
          },
        ],
        grid: { colunas: [1], linhas: [0.35, 1.4], areas: [['b-1'], ['b-2']] },
      });
    }
  }
  if (!deck.slides.length) avisar('Nenhum frame Beamer encontrado.', 'erro');
  else for (const erro of validar(deck).erros) avisar(`Documento convertido inválido: ${erro}`, 'erro');
  return { deck, diagnosticos };
}
