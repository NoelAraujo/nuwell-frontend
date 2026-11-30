import { lerCorHarmonica } from '../../coresHarmonicas.ts';
import type { ListItem } from '../../importacao/beamer-estrutura';

/**
 * Opções visuais da lista guardadas em `data` (como a equação guarda tamanho e
 * alinhamento): tamanho do título, numeração, símbolo e cor do marcador, espaço
 * do título e colunas. Ausente = comportamento de sempre.
 *
 * Módulo puro: o slide (`DeckSlide`), o estúdio, a validação do NDJSON e os
 * testes (`scripts/lista-modelo.test.mjs`) leem daqui.
 */

export const TAMANHOS_TITULO = ['menor', 'igual', 'maior'] as const;
export type TamanhoTituloLista = (typeof TAMANHOS_TITULO)[number];

/** Como os números de primeiro nível aparecem. */
export const ESTILOS_NUMERO = ['1.', '1)', 'a)', 'A.', 'i.'] as const;
export type EstiloNumeroLista = (typeof ESTILOS_NUMERO)[number];

/** Símbolo dos itens não numerados. `nenhum` libera o alinhamento à direita. */
export const MARCADORES = ['ponto', 'traco', 'seta', 'check', 'nenhum'] as const;
export type MarcadorLista = (typeof MARCADORES)[number];

/** Direção dos itens. Na horizontal não há ponto; números continuam possíveis. */
export const DISPOSICOES = ['vertical', 'horizontal'] as const;
export type DisposicaoLista = (typeof DISPOSICOES)[number];

/** O que separa os itens lado a lado. */
export const SEPARADORES = ['barra', 'ponto', 'espaco'] as const;
export type SeparadorLista = (typeof SEPARADORES)[number];

/**
 * Quando as soluções dos itens aparecem na apresentação: `cada` logo depois do
 * próprio item, `fim` todas depois do último item, `ocultas` nunca (versão do aluno).
 */
export const MODOS_SOLUCOES = ['cada', 'fim', 'ocultas'] as const;
export type ModoSolucoes = (typeof MODOS_SOLUCOES)[number];

/** Algum item (em qualquer nível) tem solução escrita. */
export function temSolucoes(itens: readonly ListItem[] | undefined): boolean {
  return (itens ?? []).some((item) => Boolean(item.solucao?.trim()) || temSolucoes(item.filhos));
}

/** As soluções aparecem no slide (existem e a lista não as esconde). */
export function solucoesVisiveis(dados: DadosOpcoesLista): boolean {
  return dados.solucoes !== 'ocultas' && temSolucoes(dados.estrutura);
}

/**
 * Quando a lista pode ficar na horizontal. Ajuste aqui: é o único lugar.
 * - `caracteresPorItem`: texto visível de cada item (termo incluído). É o que garante
 *   que ao menos dois itens caibam lado a lado num slide.
 * - `itensMinimos`: com menos que isso não há o que pôr lado a lado.
 */
export const LIMITES_LISTA_HORIZONTAL = { caracteresPorItem: 15, itensMinimos: 2 } as const;

export const INICIO_MAXIMO = 999;
export const ESPACO_TITULO_MAXIMO = 2;

export interface OpcoesLista {
  ordenada?: boolean;
  tamanhoTitulo?: TamanhoTituloLista;
  estiloNumero?: EstiloNumeroLista;
  inicio?: number;
  marcador?: MarcadorLista;
  corMarcador?: string;
  espacoTitulo?: number;
  colunas?: 1 | 2;
  disposicao?: DisposicaoLista;
  separador?: SeparadorLista;
  solucoes?: ModoSolucoes;
}

/** Os dados que as regras da horizontal precisam ler. */
export type DadosOpcoesLista = OpcoesLista & { itens?: readonly string[]; estrutura?: readonly ListItem[] };

/**
 * Tamanho do texto como aparece no slide: sem `$`, chaves e espaços repetidos;
 * `\textbf{…}` e afins contam só o conteúdo; outro comando LaTeX (`\alpha`, `\to`)
 * conta como um caractere.
 */
export function tamanhoVisivel(texto: string): number {
  return texto
    .replace(/\\(?:textbf|emph|textit|underline)\s*\{/g, '{')
    .replace(/\\[a-zA-Z]+/g, 'x')
    .replace(/[${}^_]/g, '')
    .replace(/\s+/g, ' ')
    .trim().length;
}

export type MotivoSemHorizontal =
  | { codigo: 'poucos'; minimo: number }
  | { codigo: 'subitens' }
  | { codigo: 'solucoes' }
  | { codigo: 'longo'; item: number; tamanho: number; limite: number };

/** Por que a lista não cabe na horizontal (`null` = cabe). */
export function motivoSemHorizontal(
  dados: DadosOpcoesLista,
  limites = LIMITES_LISTA_HORIZONTAL,
): MotivoSemHorizontal | null {
  const itens: readonly { texto: string; rotulo?: string; filhos?: readonly ListItem[] }[] =
    dados.estrutura ?? (dados.itens ?? []).map((texto) => ({ texto }));
  if (itens.length < limites.itensMinimos) return { codigo: 'poucos', minimo: limites.itensMinimos };
  if (itens.some((item) => item.filhos?.length)) return { codigo: 'subitens' };
  // A caixa da solução fica ao lado do item: lado a lado não sobra lugar para ela.
  if (solucoesVisiveis(dados)) return { codigo: 'solucoes' };
  for (const [indice, item] of itens.entries()) {
    const tamanho = tamanhoVisivel(`${item.rotulo ? `${item.rotulo} ` : ''}${item.texto}`);
    if (tamanho > limites.caracteresPorItem)
      return { codigo: 'longo', item: indice + 1, tamanho, limite: limites.caracteresPorItem };
  }
  return null;
}

/** A lista escolheu a horizontal e cabe nela. Se deixou de caber, o slide volta à vertical. */
export function listaHorizontal(dados: DadosOpcoesLista): boolean {
  return dados.disposicao === 'horizontal' && motivoSemHorizontal(dados) === null;
}

const CLASSE_NUMERO: Record<EstiloNumeroLista, string> = {
  '1.': '',
  '1)': 'lista-numero-paren',
  'a)': 'lista-numero-alfa',
  'A.': 'lista-numero-alfa-maiuscula',
  'i.': 'lista-numero-romano',
};

/** Classes do `<section>` da lista; cada uma liga uma regra de `block-appearance.css`. */
export function classesDaLista(dados: DadosOpcoesLista): string[] {
  const classes: string[] = [];
  const horizontal = listaHorizontal(dados);
  if (dados.tamanhoTitulo === 'menor' || dados.tamanhoTitulo === 'igual')
    classes.push(`lista-titulo-${dados.tamanhoTitulo}`);
  if (dados.ordenada && dados.estiloNumero && CLASSE_NUMERO[dados.estiloNumero])
    classes.push(CLASSE_NUMERO[dados.estiloNumero]);
  // Lado a lado não há símbolo nem colunas: o separador faz esse papel.
  if (!horizontal && dados.marcador && dados.marcador !== 'ponto') classes.push(`lista-marcador-${dados.marcador}`);
  if (dados.corMarcador) classes.push('lista-tem-cor-marcador');
  if (dados.espacoTitulo !== undefined) classes.push('lista-tem-espaco-titulo');
  if (!horizontal && dados.colunas === 2) classes.push('lista-colunas-2');
  if (horizontal) classes.push('lista-horizontal', `lista-separador-${dados.separador ?? 'barra'}`);
  if (solucoesVisiveis(dados)) classes.push('lista-tem-solucoes');
  return classes;
}

/** Variáveis CSS do `<section>` (só valores já validados chegam aqui). */
export function estiloDaLista(dados: OpcoesLista): string {
  return [
    dados.corMarcador && `--lista-cor-marcador: ${dados.corMarcador}`,
    dados.espacoTitulo !== undefined && `--lista-espaco-titulo: ${dados.espacoTitulo}em`,
  ]
    .filter(Boolean)
    .join('; ');
}

/** Número do `<ol>` de primeiro nível (atributo `start`); 1 é o padrão e não se escreve. */
export function inicioDaLista(dados: OpcoesLista): number | undefined {
  return dados.ordenada && dados.inicio !== undefined && dados.inicio !== 1 ? dados.inicio : undefined;
}

function alfa(n: number): string {
  let texto = '';
  for (let resto = n; resto > 0; resto = Math.floor((resto - 1) / 26))
    texto = String.fromCharCode(97 + ((resto - 1) % 26)) + texto;
  return texto;
}

function romano(n: number): string {
  const tabela: [number, string][] = [
    [1000, 'm'],
    [900, 'cm'],
    [500, 'd'],
    [400, 'cd'],
    [100, 'c'],
    [90, 'xc'],
    [50, 'l'],
    [40, 'xl'],
    [10, 'x'],
    [9, 'ix'],
    [5, 'v'],
    [4, 'iv'],
    [1, 'i'],
  ];
  let texto = '';
  let resto = n;
  for (const [valor, simbolo] of tabela)
    while (resto >= valor) {
      texto += simbolo;
      resto -= valor;
    }
  return texto;
}

/** O mesmo número que o navegador desenha (ver os `@counter-style` em block-appearance.css). */
export function formatarNumero(n: number, estilo: EstiloNumeroLista = '1.'): string {
  if (n < 1) return `${n}.`;
  if (estilo === '1)') return `${n})`;
  if (estilo === 'a)') return `${alfa(n)})`;
  if (estilo === 'A.') return `${alfa(n).toUpperCase()}.`;
  if (estilo === 'i.') return `${romano(n)}.`;
  return `${n}.`;
}

export const SIMBOLO_MARCADOR: Record<MarcadorLista, string> = {
  ponto: '•',
  traco: '–',
  seta: '→',
  check: '✓',
  nenhum: '',
};

const COR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$/i;

/** Erros dos campos opcionais da lista (vazio = válido). */
export function validarOpcoesLista(dados: Record<string, unknown>): string[] {
  const erros: string[] = [];
  const enumerado = (campo: string, valores: readonly string[]) => {
    if (dados[campo] !== undefined && !valores.includes(dados[campo] as string))
      erros.push(`${campo} precisa ser ${valores.map((valor) => `"${valor}"`).join(', ')}.`);
  };
  enumerado('tamanhoTitulo', TAMANHOS_TITULO);
  enumerado('estiloNumero', ESTILOS_NUMERO);
  enumerado('marcador', MARCADORES);
  if (
    dados.inicio !== undefined &&
    !(Number.isInteger(dados.inicio) && (dados.inicio as number) >= 0 && (dados.inicio as number) <= INICIO_MAXIMO)
  )
    erros.push(`inicio precisa ser um inteiro de 0 a ${INICIO_MAXIMO}.`);
  if (
    dados.corMarcador !== undefined &&
    !(typeof dados.corMarcador === 'string' && (COR.test(dados.corMarcador) || lerCorHarmonica(dados.corMarcador)))
  )
    erros.push('corMarcador precisa ser uma cor (#rrggbb, rgb() ou hsl()).');
  if (
    dados.espacoTitulo !== undefined &&
    !(typeof dados.espacoTitulo === 'number' && dados.espacoTitulo >= 0 && dados.espacoTitulo <= ESPACO_TITULO_MAXIMO)
  )
    erros.push(`espacoTitulo precisa ser um número de 0 a ${ESPACO_TITULO_MAXIMO}.`);
  if (dados.colunas !== undefined && dados.colunas !== 1 && dados.colunas !== 2)
    erros.push('colunas precisa ser 1 ou 2.');
  enumerado('disposicao', DISPOSICOES);
  enumerado('separador', SEPARADORES);
  enumerado('solucoes', MODOS_SOLUCOES);
  return erros;
}
