/**
 * Comodidades de digitação do Material do aluno (puras: recebem texto e cursor, devolvem a troca).
 * As macros e o Enter de listas e blocos vêm do editor Markdown, para os dois se comportarem igual.
 */
import type { IconName } from '../components/Icon.svelte';
import {
  autoFecharAoEnter,
  continuarListaAoEnter,
  dentroDeMatematica,
  filtrarMacrosLatex,
  type MacroLatex,
} from '../components/markdownComodidades.ts';

/** Troca `[inicio, fim)` por `texto` e seleciona `[selInicio, selFim)` no resultado. */
export interface Troca {
  inicio: number;
  fim: number;
  texto: string;
  selInicio: number;
  selFim: number;
}
const troca = (inicio: number, fim: number, texto: string, selInicio: number, selFim = selInicio): Troca => ({
  inicio,
  fim,
  texto,
  selInicio,
  selFim,
});

export const aplicarTroca = (fonte: string, t: Troca) => fonte.slice(0, t.inicio) + t.texto + fonte.slice(t.fim);

/** `R$` não abre fórmula. */
const semMoeda = (texto: string) => texto.replace(/(^|[^A-Za-z\\])(R|US)\$/g, '$1$2 ');
export const emMatematica = (texto: string, cursor: number) => dentroDeMatematica(semMoeda(texto), cursor);

/** Troca mínima entre dois textos: o resto do campo (e o desfazer do navegador) fica intacto. */
function diferenca(antes: string, depois: string, cursor: number): Troca {
  let a = 0;
  while (a < antes.length && a < depois.length && antes[a] === depois[a]) a++;
  let z = 0;
  while (z < antes.length - a && z < depois.length - a && antes.at(-1 - z) === depois.at(-1 - z)) z++;
  return troca(a, antes.length - z, depois.slice(a, depois.length - z), cursor);
}

const PARES: Record<string, string> = { $: '$', '{': '}', '(': ')', '[': ']' };

/** Uma tecla de texto que abre, fecha ou envolve. `null` deixa o navegador digitar. */
export function teclaDePar(texto: string, ini: number, fim: number, tecla: string): Troca | null {
  const matematica = emMatematica(texto, ini);
  const anterior = texto[ini - 1] ?? '';
  const seguinte = texto[fim] ?? '';
  if (anterior === '\\') return null;

  if (ini !== fim) {
    if (tecla !== '$' && !(tecla in PARES && matematica)) return null;
    if (tecla === '$' && matematica) return null;
    return troca(ini, fim, tecla + texto.slice(ini, fim) + PARES[tecla], ini + 1, fim + 1);
  }
  if (tecla === '$') {
    // `$|$` + `$` abre a fórmula em destaque; `$x|$` + `$` só sai dela.
    if (anterior === '$' && seguinte === '$' && texto[ini - 2] !== '$') return troca(ini, ini, '$$', ini + 1);
    if (seguinte === '$' && matematica) return troca(ini, ini, '', ini + (texto[ini + 1] === '$' ? 2 : 1));
    if (matematica || /[\w$]/.test(anterior) || /[\wÀ-ÿ]/.test(seguinte)) return null;
    return troca(ini, ini, '$$', ini + 1);
  }
  if (!matematica) return null;
  if ('})]'.includes(tecla) && seguinte === tecla) return troca(ini, ini, '', ini + 1);
  if (tecla in PARES && !/[\w\\]/.test(seguinte)) return troca(ini, ini, tecla + PARES[tecla], ini + 1);
  return null;
}

/** Backspace entre um par vazio apaga os dois lados. */
export function apagarPar(texto: string, cursor: number): Troca | null {
  const par = texto.slice(cursor - 1, cursor + 1);
  if (texto[cursor - 2] === '\\') return null;
  if (par === '$$') return troca(cursor - 1, cursor + 1, '', cursor - 1);
  if (['{}', '()', '[]'].includes(par) && emMatematica(texto, cursor))
    return troca(cursor - 1, cursor + 1, '', cursor - 1);
  return null;
}

/** Tab dentro de uma fórmula: próxima lacuna `{}` ou, sem lacunas, o fim da fórmula. */
export function proximaLacuna(texto: string, cursor: number): Troca | null {
  if (!emMatematica(texto, cursor)) return null;
  let fim = cursor;
  while (fim < texto.length && !(texto[fim] === '$' && texto[fim - 1] !== '\\')) fim++;
  if (fim === texto.length) return null;
  const vazia = texto.slice(cursor, fim).search(/\{\}/);
  if (vazia >= 0) return troca(cursor, cursor, '', cursor + vazia + 1);
  while (texto[fim] === '$') fim++;
  return troca(cursor, cursor, '', fim);
}

/** O Enter que pertence ao próprio texto (lista, tabela, fórmula, código). `null`: novo parágrafo. */
export function enterNoTexto(texto: string, cursor: number): Troca | null {
  const lista = autoFecharAoEnter(texto, cursor) ?? continuarListaAoEnter(texto, cursor);
  if (lista) return diferenca(texto, lista.texto, lista.cursor);
  const quebra = troca(cursor, cursor, '\n', cursor + 1);
  // `$$|$$`: abre a fórmula em linhas próprias.
  if (texto.slice(cursor - 2, cursor + 2) === '$$$$') return troca(cursor, cursor, '\n\n', cursor + 1);
  const antes = texto.slice(0, cursor);
  const linha = antes.slice(antes.lastIndexOf('\n') + 1);
  const abertos = (antes.match(/\\begin\{/g)?.length ?? 0) - (antes.match(/\\end\{/g)?.length ?? 0);
  const cercas = antes.match(/^ {0,3}(```|~~~)/gm)?.length ?? 0;
  if (abertos > 0 || cercas % 2 || /^\s*[|>]./.test(linha)) return quebra;
  // Dentro de `$…$`, Enter termina a fórmula em vez de partir ela ao meio.
  if (emMatematica(texto, cursor) && !((semMoeda(antes).replace(/\\\$/g, '').match(/\$\$/g)?.length ?? 0) % 2)) {
    const fecha = texto.slice(cursor).search(/(?<!\\)\$|\n/);
    if (fecha >= 0 && texto[cursor + fecha] === '$') return troca(cursor, cursor, '', cursor + fecha + 1);
  }
  // `$x$` numa linha só não prende o Enter; `$$ … $$` prende.
  const destaque = semMoeda(antes).replace(/\\\$/g, '').match(/\$\$/g)?.length ?? 0;
  return destaque % 2 ? quebra : null;
}

export interface GatilhoComando {
  inicio: number;
  fim: number;
  filtro: string;
  matematica: boolean;
}

/** Cursor logo depois de `\coma…`, dentro ou fora de uma fórmula. */
export function detectarComando(texto: string, cursor: number): GatilhoComando | null {
  const m = /\\([a-zA-Z]*)$/.exec(texto.slice(0, cursor));
  if (!m || texto[m.index - 1] === '\\') return null;
  const matematica = emMatematica(texto, cursor);
  // Fora de fórmula, uma barra sozinha ainda não é um pedido de símbolo.
  if (!matematica && !m[1]) return null;
  return { inicio: m.index, fim: cursor, filtro: m[1]!, matematica };
}

/** Estes valem no texto; os outros precisam de `$…$`, posto ao escolher. */
const DE_TEXTO = new Set(['textcolor', 'colorbox', 'textbf', 'emph']);
const COMANDOS_DE_TEXTO: MacroLatex[] = [
  { comando: 'textbf', insercao: '\\textbf{}', glifo: 'N', cursor: 8, descricao: 'Negrito' },
  { comando: 'emph', insercao: '\\emph{}', glifo: 'I', cursor: 6, descricao: 'Itálico' },
];
const DE_ESTRUTURA: MacroLatex[] = [
  { comando: 'section', insercao: '\\section{}', glifo: 'H1', cursor: 9, descricao: 'Título' },
  { comando: 'subsection', insercao: '\\subsection{}', glifo: 'H2', cursor: 12, descricao: 'Subtítulo' },
  {
    comando: 'itemize',
    insercao: '\\begin{itemize}\n\\item \n\\end{itemize}',
    glifo: '•',
    cursor: 22,
    descricao: 'Lista com marcadores',
  },
  {
    comando: 'enumerate',
    insercao: '\\begin{enumerate}\n\\item \n\\end{enumerate}',
    glifo: '1.',
    cursor: 24,
    descricao: 'Lista numerada',
  },
];
const SISTEMAS: MacroLatex[] = [
  {
    comando: 'cases',
    insercao: '\\begin{cases}  \\\\  \\end{cases}',
    glifo: '{',
    cursor: 14,
    descricao: 'Sistema ou função por partes',
  },
  {
    comando: 'aligned',
    insercao: '\\begin{aligned}  &=  \\\\  &=  \\end{aligned}',
    glifo: '=',
    cursor: 16,
    descricao: 'Contas alinhadas no igual',
  },
];

export const ehDeTexto = (macro: MacroLatex) => DE_TEXTO.has(macro.comando) || DE_ESTRUTURA.includes(macro);

export function sugerirComandos(g: GatilhoComando, soSlide = false, limite = 8): MacroLatex[] {
  const termo = g.filtro.toLowerCase();
  const casa = (m: MacroLatex) =>
    m.comando.toLowerCase().includes(termo) || (m.descricao ?? '').toLowerCase().includes(termo);
  const extras = [...SISTEMAS, ...(g.matematica ? [] : [...COMANDOS_DE_TEXTO, ...(soSlide ? [] : DE_ESTRUTURA)])];
  const todos = [...filtrarMacrosLatex(g.filtro), ...extras.filter(casa)].filter(
    (m) => !g.matematica || !DE_TEXTO.has(m.comando),
  );
  // Maiúscula importa: `\Delta` antes de `\delta` quando foi pedido com D.
  const peso = (m: MacroLatex) =>
    m.comando === g.filtro ? 0 : m.comando.startsWith(g.filtro) ? 1 : m.comando.toLowerCase().startsWith(termo) ? 2 : 3;
  return todos
    .map((macro, i) => ({ macro, i, p: peso(macro) }))
    .sort((a, b) => a.p - b.p || a.i - b.i)
    .slice(0, limite)
    .map((x) => x.macro);
}

export function aplicarComando(g: GatilhoComando, macro: MacroLatex): Troca {
  const cifrao = !g.matematica && !ehDeTexto(macro) ? '$' : '';
  return troca(g.inicio, g.fim, cifrao + macro.insercao + cifrao, g.inicio + cifrao.length + macro.cursor);
}

/** Negrito, itálico e fórmula por atalho; repetir com a mesma seleção desfaz. */
export function envolver(texto: string, ini: number, fim: number, abre: string, fecha = abre): Troca {
  const dentro = texto.slice(ini, fim);
  if (texto.endsWith(abre, ini) && ini >= abre.length && texto.startsWith(fecha, fim)) {
    const sobraAsterisco = abre === '*' && (texto[ini - 2] === '*') !== (texto[ini - 3] === '*');
    if (!sobraAsterisco)
      return troca(ini - abre.length, fim + fecha.length, dentro, ini - abre.length, fim - abre.length);
  }
  return troca(ini, fim, abre + dentro + fecha, ini + abre.length, fim + abre.length);
}

// --- Menu "/" ----------------------------------------------------------------

export type ModeloAula = 'tutorial' | 'resolvido' | 'aula';

export function montarAula(
  modelo: ModeloAula,
  pt: boolean,
): Pick<import('../types').ComentarioMaterial, 'cat' | 'texto'>[] {
  const t = (br: string, en: string) => (pt ? br : en);
  const titulo = (texto: string) => ({ cat: 'cabecalho' as const, texto });
  const paragrafo = (texto = '') => ({ cat: 'explicacao' as const, texto });
  const pratica = [
    { cat: 'exercicio' as const, texto: '' },
    { cat: 'solucao' as const, texto: '1. ' },
  ];
  switch (modelo) {
    case 'tutorial':
      return [
        titulo(''),
        paragrafo(t('Objetivo: ', 'Goal: ')),
        titulo(t('Passo a passo', 'Steps')),
        paragrafo('1. '),
        titulo(t('Como conferir o resultado', 'Check your result')),
        paragrafo(),
      ];
    case 'resolvido':
      return pratica;
    case 'aula':
      return [
        titulo(''),
        paragrafo(t('Ao final desta aula, você vai conseguir ', 'By the end of this lesson, you will be able to ')),
        titulo(t('Ideia central', 'Key idea')),
        paragrafo(),
        { cat: 'exemplo', texto: '' },
        titulo(t('Agora é sua vez', 'Your turn')),
        ...pratica,
        titulo(t('Para lembrar', 'Key takeaways')),
        paragrafo(),
      ];
  }
}

export type AcaoInserir =
  | { sequencia: ModeloAula }
  | { cat: 'explicacao' | 'exemplo' | 'erro' | 'cabecalho' | 'exercicio' | 'solucao'; modelo?: string }
  | { bloco: 'caixa' | 'texto' | 'lista' | 'figura' | 'equacao' | 'tabela' }
  | { passo: true }
  | { figura: true };
export interface ItemInserir {
  id: string;
  grupo: 'aula' | 'texto' | 'caixas' | 'figuras' | 'matematica' | 'slide';
  icone: IconName;
  /** O que se digita para ter o mesmo sem abrir o menu. */
  atalho?: string;
  pt: [nome: string, descricao: string];
  en: [name: string, description: string];
  /** Outras palavras que também acham o item. */
  busca?: string;
  acao: AcaoInserir;
}

/** `‸` marca onde o cursor começa dentro do modelo. */
export const CURSOR = '‸';
const M = (modelo: string): AcaoInserir => ({ cat: 'explicacao', modelo });

export const ITENS_INSERIR: readonly ItemInserir[] = [
  {
    id: 'prose',
    grupo: 'texto',
    icone: 'paragraph',
    pt: ['Parágrafo', 'Markdown e LaTeX juntos'],
    en: ['Paragraph', 'Markdown and LaTeX together'],
    busca: 'texto text',
    acao: M(''),
  },
  {
    id: 'cabecalho',
    grupo: 'texto',
    icone: 'heading',
    atalho: '##',
    pt: ['Título', 'O mesmo que ## no começo da linha'],
    en: ['Heading', 'Same as ## at line start'],
    busca: 'cabecalho section secao',
    acao: M(`## ${CURSOR}`),
  },
  {
    id: 'lista',
    grupo: 'texto',
    icone: 'list',
    atalho: '-',
    pt: ['Lista', 'O mesmo que - no começo da linha'],
    en: ['List', 'Same as - at line start'],
    busca: 'itemize topicos',
    acao: M(`- ${CURSOR}`),
  },
  {
    id: 'numerada',
    grupo: 'texto',
    icone: 'list-ordered',
    atalho: '1.',
    pt: ['Lista numerada', 'O mesmo que 1. no começo da linha'],
    en: ['Numbered list', 'Same as 1. at line start'],
    busca: 'enumerate ordenada',
    acao: M(`1. ${CURSOR}`),
  },
  {
    id: 'citacao',
    grupo: 'texto',
    icone: 'quote',
    atalho: '>',
    pt: ['Citação', 'O mesmo que > no começo da linha'],
    en: ['Quote', 'Same as > at line start'],
    busca: 'quote',
    acao: M(`> ${CURSOR}`),
  },
  {
    id: 'secao',
    grupo: 'texto',
    icone: 'minus',
    atalho: '---',
    pt: ['Separador', 'Linha entre seções, o mesmo que ---'],
    en: ['Divider', 'Line between sections, same as ---'],
    busca: 'quebra hr linha section break',
    acao: M('---'),
  },
  {
    id: 'exemplo',
    grupo: 'caixas',
    icone: 'bulb',
    pt: ['Exemplo', 'Caixa verde de exemplo'],
    en: ['Example', 'Green example box'],
    acao: { cat: 'exemplo' },
  },
  {
    id: 'erro',
    grupo: 'caixas',
    icone: 'alert',
    pt: ['Erro comum', 'Caixa de atenção'],
    en: ['Common pitfall', 'Caution box'],
    busca: 'atencao alerta',
    acao: { cat: 'erro' },
  },
  {
    id: 'exercicio',
    grupo: 'caixas',
    icone: 'help',
    pt: ['Exercício', 'Enunciado para o aluno resolver'],
    en: ['Exercise', 'Prompt for the student'],
    busca: 'questao problema',
    acao: { cat: 'exercicio' },
  },
  {
    id: 'passo',
    grupo: 'caixas',
    icone: 'summation',
    pt: ['Resolução passo a passo', 'Combine explicações e cálculos numerados'],
    en: ['Worked solution', 'Combine numbered explanations and calculations'],
    busca: 'passo etapa step calculo',
    acao: { passo: true },
  },
  {
    id: 'solucao',
    grupo: 'caixas',
    icone: 'check-circle',
    pt: ['Solução', 'Resolução para leitura do aluno'],
    en: ['Solution', 'Worked solution'],
    busca: 'resolucao resposta',
    acao: { cat: 'solucao' },
  },
  {
    id: 'tutorial',
    grupo: 'aula',
    icone: 'steps',
    pt: ['Tutorial', 'Objetivo, passos numerados e verificação'],
    en: ['Tutorial', 'Goal, numbered steps and verification'],
    busca: 'passo procedimento guia',
    acao: { sequencia: 'tutorial' },
  },
  {
    id: 'resolvido',
    grupo: 'aula',
    icone: 'select',
    pt: ['Problema resolvido', 'Enunciado e solução passo a passo'],
    en: ['Worked problem', 'Exercise with a step-by-step solution'],
    busca: 'resolvido exercicio gabarito',
    acao: { sequencia: 'resolvido' },
  },
  {
    id: 'aula',
    grupo: 'aula',
    icone: 'notes',
    pt: ['Aula escrita', 'Objetivo, explicação, exemplo, prática e resumo'],
    en: ['Written lesson', 'Goal, explanation, example, practice and recap'],
    busca: 'conteudo apostila lesson',
    acao: { sequencia: 'aula' },
  },
  {
    id: 'teorema',
    grupo: 'caixas',
    icone: 'theorem',
    pt: ['Teorema', 'Enunciado em destaque'],
    en: ['Theorem', 'Highlighted statement'],
    busca: 'lema proposicao corolario',
    acao: M(`> **Teorema.** ${CURSOR}`),
  },
  {
    id: 'definicao',
    grupo: 'caixas',
    icone: 'definition',
    pt: ['Definição', 'Conceito em destaque'],
    en: ['Definition', 'Highlighted concept'],
    busca: 'conceito',
    acao: M(`> **Definição.** ${CURSOR}`),
  },
  {
    id: 'demonstracao',
    grupo: 'caixas',
    icone: 'proof',
    pt: ['Demonstração', 'Termina com o quadrado ∎'],
    en: ['Proof', 'Ends with ∎'],
    busca: 'prova proof',
    acao: M(`**Demonstração.** ${CURSOR} $\\blacksquare$`),
  },
  {
    id: 'figura',
    grupo: 'figuras',
    icone: 'image',
    pt: ['Figura', 'Imagem com legenda, número e nome'],
    en: ['Figure', 'Image with caption, number and label'],
    busca: 'imagem foto image grafico',
    acao: { figura: true },
  },
  {
    id: 'ref-figura',
    grupo: 'figuras',
    icone: 'at',
    atalho: '@',
    pt: ['Citar figura', 'Escreva @ e escolha: vira “Figura 1”'],
    en: ['Cite figure', 'Type @ and pick: becomes “Figure 1”'],
    busca: 'referencia ref label',
    acao: M(`@${CURSOR}`),
  },
  {
    id: 'equacao',
    grupo: 'matematica',
    icone: 'summation',
    atalho: '$$',
    pt: ['Equação', 'Fórmula centralizada: $$ … $$'],
    en: ['Equation', 'Centered formula: $$ … $$'],
    busca: 'formula latex',
    acao: M(`$$\n${CURSOR}\n$$`),
  },
  {
    id: 'contas',
    grupo: 'matematica',
    icone: 'equal-steps',
    pt: ['Contas alinhadas', 'Passo a passo com o = na mesma coluna'],
    en: ['Aligned steps', 'Step by step, aligned at ='],
    busca: 'aligned align deducao passos',
    acao: M(`$$\n\\begin{aligned}\n${CURSOR} &= \\\\\n&= \n\\end{aligned}\n$$`),
  },
  {
    id: 'sistema',
    grupo: 'matematica',
    icone: 'brace',
    pt: ['Sistema', 'Equações com chave, ou função por partes'],
    en: ['System', 'Braced equations or piecewise function'],
    busca: 'cases partes chave',
    acao: M(`$$\n\\begin{cases}\n${CURSOR} \\\\\n\n\\end{cases}\n$$`),
  },
  {
    id: 'matriz',
    grupo: 'matematica',
    icone: 'matrix',
    pt: ['Matriz', 'Colunas com & e linhas com \\\\'],
    en: ['Matrix', 'Columns with & and rows with \\\\'],
    busca: 'matrix determinante',
    acao: M(`$$\n\\begin{bmatrix}\n${CURSOR} & \\\\\n & \n\\end{bmatrix}\n$$`),
  },
  {
    id: 'tabela',
    grupo: 'matematica',
    icone: 'table',
    atalho: '|',
    pt: ['Tabela', 'Colunas separadas por |'],
    en: ['Table', 'Columns separated by |'],
    busca: 'table dados',
    acao: M(`| ${CURSOR} |  |\n| --- | --- |\n|  |  |`),
  },
  {
    id: 'codigo',
    grupo: 'matematica',
    icone: 'code',
    atalho: '```',
    pt: ['Código', 'Trecho com espaços preservados'],
    en: ['Code', 'Snippet with preserved spacing'],
    busca: 'code python programa',
    acao: M('```\n' + CURSOR + '\n```'),
  },
  {
    id: 'sync-caixa',
    grupo: 'slide',
    icone: 'comment',
    pt: ['Caixa', 'Aparece também na projeção'],
    en: ['Box', 'Also projected'],
    acao: { bloco: 'caixa' },
  },
  {
    id: 'sync-texto',
    grupo: 'slide',
    icone: 'paragraph',
    pt: ['Texto', 'Aparece também na projeção'],
    en: ['Text', 'Also projected'],
    acao: { bloco: 'texto' },
  },
  {
    id: 'sync-lista',
    grupo: 'slide',
    icone: 'list',
    pt: ['Lista', 'Aparece também na projeção'],
    en: ['List', 'Also projected'],
    acao: { bloco: 'lista' },
  },
  {
    id: 'sync-figura',
    grupo: 'slide',
    icone: 'image',
    pt: ['Figura', 'Aparece também na projeção'],
    en: ['Figure', 'Also projected'],
    busca: 'imagem image',
    acao: { bloco: 'figura' },
  },
  {
    id: 'sync-equacao',
    grupo: 'slide',
    icone: 'summation',
    pt: ['Equação', 'Aparece também na projeção'],
    en: ['Equation', 'Also projected'],
    busca: 'formula',
    acao: { bloco: 'equacao' },
  },
  {
    id: 'sync-tabela',
    grupo: 'slide',
    icone: 'table',
    pt: ['Tabela', 'Aparece também na projeção'],
    en: ['Table', 'Also projected'],
    busca: 'dados',
    acao: { bloco: 'tabela' },
  },
];

const semAcento = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
export function filtrarItensInserir(filtro: string): ItemInserir[] {
  const termos = semAcento(filtro).trim().split(/\s+/).filter(Boolean);
  if (!termos.length) return [...ITENS_INSERIR];
  return ITENS_INSERIR.filter((item) => {
    const palavras = semAcento([item.pt[0], item.en[0], item.busca, item.atalho].join(' ')).split(/\s+/);
    return termos.every((termo) => palavras.some((palavra) => palavra.startsWith(termo)));
  });
}

/** `/` ou `/equa` sozinho no campo é um pedido do menu. */
export const filtroDoMenu = (texto: string): string | null => /^\/([\p{L}\d]*)$/u.exec(texto)?.[1] ?? null;
