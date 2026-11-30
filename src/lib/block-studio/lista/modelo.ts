/**
 * Modelo de edição da lista no estúdio.
 *
 * A árvore (`estrutura`) vira linhas planas com nível — é assim que um esboço se
 * edita: Tab recua, Shift+Tab volta, Enter cria a próxima linha. Toda gravação
 * devolve `itens` E `estrutura` juntos, porque o formato exige que `itens` seja
 * exatamente o texto de primeiro nível de `estrutura` (ver `dividir.ts`).
 *
 * Módulo puro (só `import type`), testado por `scripts/lista-modelo.test.mjs`.
 */
import type { ListItem } from '../../importacao/beamer-estrutura';
import { formatarNumero, listaHorizontal, SIMBOLO_MARCADOR, type DadosOpcoesLista } from '../../blocos/lista/opcoes.ts';

export interface LinhaLista {
  texto: string;
  nivel: number;
  rotulo?: string;
  /** Vale para os filhos desta linha (como `ListItem.ordenadaFilhos`). */
  ordenadaFilhos?: boolean;
  /** Resposta do exercício (`ListItem.solucao`). */
  solucao?: string;
}

export interface DadosLista {
  itens: string[];
  ordenada?: boolean;
  estrutura?: ListItem[];
}

/** O Beamer aceita três níveis de `itemize`; mais que isso não cabe num slide. */
export const NIVEL_MAXIMO = 2;

export function linhasDaLista(dados: DadosLista): LinhaLista[] {
  if (Array.isArray(dados.estrutura)) return achatar(dados.estrutura, 0);
  return (dados.itens ?? []).map((texto) => ({ texto, nivel: 0 }));
}

function achatar(itens: readonly ListItem[], nivel: number): LinhaLista[] {
  return itens.flatMap((item) => {
    const linha: LinhaLista = { texto: item.texto, nivel };
    if (item.rotulo !== undefined) linha.rotulo = item.rotulo;
    if (item.ordenadaFilhos !== undefined) linha.ordenadaFilhos = item.ordenadaFilhos;
    if (item.solucao !== undefined) linha.solucao = item.solucao;
    return [linha, ...achatar(item.filhos ?? [], nivel + 1)];
  });
}

/** Primeira linha no nível 0; nenhuma linha mais de um nível abaixo da anterior. */
export function normalizar(linhas: readonly LinhaLista[]): LinhaLista[] {
  let anterior = -1;
  return linhas.map((linha) => {
    const nivel = Math.max(0, Math.min(linha.nivel, anterior + 1, NIVEL_MAXIMO));
    anterior = nivel;
    return nivel === linha.nivel ? linha : { ...linha, nivel };
  });
}

export function arvore(linhas: readonly LinhaLista[]): ListItem[] {
  const raiz: ListItem[] = [];
  const pilha: { nivel: number; filhos: ListItem[] }[] = [{ nivel: -1, filhos: raiz }];
  for (const linha of normalizar(linhas)) {
    while (pilha.at(-1)!.nivel >= linha.nivel) pilha.pop();
    const item: ListItem = { texto: linha.texto };
    if (linha.rotulo !== undefined) item.rotulo = linha.rotulo;
    if (linha.ordenadaFilhos !== undefined) item.ordenadaFilhos = linha.ordenadaFilhos;
    if (linha.solucao !== undefined) item.solucao = linha.solucao;
    pilha.at(-1)!.filhos.push(item);
    pilha.push({ nivel: linha.nivel, filhos: (item.filhos = []) });
  }
  const limpar = (itens: ListItem[]) => {
    for (const item of itens) {
      if (item.filhos?.length) limpar(item.filhos);
      else {
        delete item.filhos;
        delete item.ordenadaFilhos;
      }
    }
  };
  limpar(raiz);
  return raiz;
}

/**
 * Patch para `atualizarDados`: `itens` sempre; `estrutura` quando a lista tem
 * subitens ou rótulos, ou quando já tinha estrutura (preserva o formato de origem).
 */
export function gravarLinhas(
  linhas: readonly LinhaLista[],
  tinhaEstrutura: boolean,
): { patch: Record<string, unknown>; unset: string[] } {
  const estrutura = arvore(linhas);
  const itens = estrutura.map((item) => item.texto);
  const precisa =
    tinhaEstrutura ||
    linhas.some((linha) => linha.nivel > 0 || linha.rotulo !== undefined || linha.solucao !== undefined);
  return precisa ? { patch: { itens, estrutura }, unset: [] } : { patch: { itens }, unset: ['estrutura'] };
}

/** Fim (exclusivo) do ramo que começa em `indice`: a linha e todos os seus descendentes. */
export function fimDoRamo(linhas: readonly LinhaLista[], indice: number): number {
  const nivel = linhas[indice]?.nivel ?? 0;
  let fim = indice + 1;
  while (fim < linhas.length && linhas[fim]!.nivel > nivel) fim += 1;
  return fim;
}

/** Nova linha logo depois de `indice`; se a linha já tem filhos, a nova vira o primeiro filho. */
export function inserirDepois(
  linhas: readonly LinhaLista[],
  indice: number,
  texto = '',
): { linhas: LinhaLista[]; foco: number } {
  if (indice < 0 || indice >= linhas.length) return { linhas: [...linhas, { texto, nivel: 0 }], foco: linhas.length };
  const proxima = linhas[indice + 1];
  const nivel = proxima && proxima.nivel > linhas[indice]!.nivel ? proxima.nivel : linhas[indice]!.nivel;
  const novas = [...linhas];
  novas.splice(indice + 1, 0, { texto, nivel });
  return { linhas: novas, foco: indice + 1 };
}

/** Remove a linha; os filhos sobem um nível e ocupam o lugar dela (nada some junto). */
export function remover(linhas: readonly LinhaLista[], indice: number): { linhas: LinhaLista[]; foco: number } {
  if (indice < 0 || indice >= linhas.length) return { linhas: [...linhas], foco: -1 };
  const fim = fimDoRamo(linhas, indice);
  const novas = [
    ...linhas.slice(0, indice),
    ...linhas.slice(indice + 1, fim).map((linha) => ({ ...linha, nivel: linha.nivel - 1 })),
    ...linhas.slice(fim),
  ];
  return { linhas: normalizar(novas), foco: novas.length ? Math.max(0, indice - 1) : -1 };
}

export function podeAvancar(linhas: readonly LinhaLista[], indice: number): boolean {
  const linha = linhas[indice];
  const anterior = linhas[indice - 1];
  return Boolean(linha && anterior && linha.nivel <= anterior.nivel && linha.nivel < NIVEL_MAXIMO);
}

export function podeRecuar(linhas: readonly LinhaLista[], indice: number): boolean {
  return (linhas[indice]?.nivel ?? 0) > 0;
}

/** Tab: a linha e o ramo dela descem um nível (viram filhos do item anterior). */
export function avancar(linhas: readonly LinhaLista[], indice: number): LinhaLista[] {
  if (!podeAvancar(linhas, indice)) return [...linhas];
  const fim = fimDoRamo(linhas, indice);
  if (linhas.slice(indice, fim).some((linha) => linha.nivel >= NIVEL_MAXIMO)) return [...linhas];
  return linhas.map((linha, i) => (i >= indice && i < fim ? { ...linha, nivel: linha.nivel + 1 } : linha));
}

/**
 * Shift+Tab: a linha e o ramo dela sobem um nível. Os irmãos que vinham depois
 * passam a ser filhos dela — como em qualquer editor de tópicos.
 */
export function recuar(linhas: readonly LinhaLista[], indice: number): LinhaLista[] {
  if (!podeRecuar(linhas, indice)) return [...linhas];
  const fim = fimDoRamo(linhas, indice);
  return normalizar(linhas.map((linha, i) => (i >= indice && i < fim ? { ...linha, nivel: linha.nivel - 1 } : linha)));
}

/** Irmão anterior/seguinte no mesmo nível, dentro do mesmo pai. */
function irmao(linhas: readonly LinhaLista[], indice: number, sentido: -1 | 1): number {
  const nivel = linhas[indice]!.nivel;
  if (sentido === 1) {
    const proximo = fimDoRamo(linhas, indice);
    return linhas[proximo]?.nivel === nivel ? proximo : -1;
  }
  for (let i = indice - 1; i >= 0; i -= 1) {
    if (linhas[i]!.nivel === nivel) return i;
    if (linhas[i]!.nivel < nivel) return -1;
  }
  return -1;
}

export function podeMover(linhas: readonly LinhaLista[], indice: number, sentido: -1 | 1): boolean {
  return indice >= 0 && indice < linhas.length && irmao(linhas, indice, sentido) >= 0;
}

/** Troca o ramo da linha com o ramo do irmão vizinho; devolve onde a linha foi parar. */
export function mover(
  linhas: readonly LinhaLista[],
  indice: number,
  sentido: -1 | 1,
): { linhas: LinhaLista[]; foco: number } {
  const outro = podeMover(linhas, indice, sentido) ? irmao(linhas, indice, sentido) : -1;
  if (outro < 0) return { linhas: [...linhas], foco: indice };
  const [primeiro, segundo] = sentido === 1 ? [indice, outro] : [outro, indice];
  const ramoA = linhas.slice(primeiro, fimDoRamo(linhas, primeiro));
  const fimB = fimDoRamo(linhas, segundo);
  const ramoB = linhas.slice(segundo, fimB);
  const novas = [...linhas.slice(0, primeiro), ...ramoB, ...ramoA, ...linhas.slice(fimB)];
  return { linhas: novas, foco: sentido === 1 ? primeiro + ramoB.length : primeiro };
}

/**
 * Marcador mostrado na linha do editor — o mesmo do slide: número no estilo e a
 * partir do início escolhidos, símbolo da lista ou bolinha do nível. Linha com
 * termo (`rotulo`) não tem marcador: o termo ocupa o lugar dele.
 */
export function marcadores(linhas: readonly LinhaLista[], opcoes: DadosOpcoesLista | boolean): string[] {
  const {
    ordenada = false,
    estiloNumero,
    inicio = 1,
    marcador = 'ponto',
  } = typeof opcoes === 'boolean' ? { ordenada: opcoes } : opcoes;
  // Na horizontal não há ponto (o separador faz o papel dele); números continuam.
  const semSimbolo = typeof opcoes !== 'boolean' && listaHorizontal(opcoes);
  const contagem: number[] = [];
  const pais: (LinhaLista | null)[] = [];
  const BOLAS = ['•', '◦', '▪'];
  return linhas.map((linha) => {
    contagem.length = linha.nivel + 1;
    // Item com termo não conta (como `\item[termo]` no LaTeX e no slide).
    contagem[linha.nivel] = (contagem[linha.nivel] ?? 0) + (linha.rotulo === undefined ? 1 : 0);
    pais.length = linha.nivel + 1;
    pais[linha.nivel] = linha;
    const pai = linha.nivel > 0 ? pais[linha.nivel - 1] : null;
    const numerada = linha.nivel === 0 ? ordenada : Boolean(pai?.ordenadaFilhos);
    if (linha.rotulo !== undefined) return '';
    if (numerada)
      return linha.nivel === 0 ? formatarNumero(inicio - 1 + contagem[0]!, estiloNumero) : `${contagem[linha.nivel]}.`;
    if (semSimbolo) return '';
    if (marcador !== 'ponto') return SIMBOLO_MARCADOR[marcador];
    return BOLAS[linha.nivel % BOLAS.length]!;
  });
}

/** Liga (texto vazio) ou desliga (`undefined`) a solução do item. */
export function definirSolucao(
  linhas: readonly LinhaLista[],
  indice: number,
  solucao: string | undefined,
): LinhaLista[] {
  return linhas.map((linha, i) => {
    if (i !== indice) return linha;
    const nova = { ...linha };
    if (solucao === undefined) delete nova.solucao;
    else nova.solucao = solucao;
    return nova;
  });
}

/** Liga (texto vazio) ou desliga (`undefined`) o termo antes do item. */
export function definirRotulo(linhas: readonly LinhaLista[], indice: number, rotulo: string | undefined): LinhaLista[] {
  return linhas.map((linha, i) => {
    if (i !== indice) return linha;
    const nova = { ...linha };
    if (rotulo === undefined) delete nova.rotulo;
    else nova.rotulo = rotulo;
    return nova;
  });
}

const MARCADOR_COLADO = /^(?:[-*+•–→✓▪◦]|\d{1,3}[.)]|[a-zA-Z][.)]|[ivxlcdmIVXLCDM]{1,6}[.)])\s+/;

/** Linhas de um texto colado: recuo relativo (tab = 4 espaços) vira nível, marcador some. */
export function linhasColadas(texto: string): { texto: string; recuo: number }[] {
  const brutas = texto
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((linha) => linha.trim() !== '');
  const larguras = brutas.map((linha) => linha.match(/^[ \t]*/)![0].replace(/\t/g, '    ').length);
  const degraus = [...new Set(larguras)].sort((a, b) => a - b);
  return brutas.map((linha, i) => ({
    texto: linha.trim().replace(MARCADOR_COLADO, '').trim(),
    recuo: degraus.indexOf(larguras[i]!),
  }));
}

/**
 * Colar várias linhas dentro de um item: a primeira entra no lugar da seleção, as
 * outras viram itens logo abaixo (o recuo do texto colado vira nível) e o que vinha
 * depois do cursor vai para o fim da última. Uma linha só não passa por aqui.
 */
export function colarLinhas(
  linhas: readonly LinhaLista[],
  indice: number,
  texto: string,
  inicioSelecao: number,
  fimSelecao: number,
): { linhas: LinhaLista[]; foco: number; cursor: number } | null {
  const coladas = linhasColadas(texto);
  const atual = linhas[indice];
  if (!atual || coladas.length < 2) return null;
  const antes = atual.texto.slice(0, inicioSelecao);
  const depois = atual.texto.slice(fimSelecao);
  const base = coladas[0]!.recuo;
  // No meio de um texto a primeira linha entra como veio (o espaço antes dela conta);
  // no começo do item ela é limpa como as outras (recuo e marcador somem).
  const primeiraBruta = texto
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .find((linha) => linha.trim() !== '')!
    .trimEnd();
  const novas: LinhaLista[] = coladas.map((colada, i) =>
    i === 0
      ? { ...atual, texto: antes + (antes ? primeiraBruta : colada.texto) }
      : { texto: colada.texto, nivel: Math.max(0, atual.nivel + colada.recuo - base) },
  );
  const ultima = novas.at(-1)!;
  const cursor = ultima.texto.length;
  ultima.texto += depois;
  // Cursor no fim de um item com subitens: as linhas novas vão depois do ramo, para
  // não roubar os filhos dele (eles continuam do item onde estavam).
  const fim = depois === '' ? fimDoRamo(linhas, indice) : indice + 1;
  const ramo = linhas.slice(indice + 1, fim);
  const resultado = normalizar([
    ...linhas.slice(0, indice),
    novas[0]!,
    ...ramo,
    ...novas.slice(1),
    ...linhas.slice(fim),
  ]);
  return { linhas: resultado, foco: indice + ramo.length + novas.length - 1, cursor };
}

/** Estado das numerações dos subitens: todos numerados, nenhum, ou misto. */
export function numeracaoDosSubitens(linhas: readonly LinhaLista[]): 'numeros' | 'pontos' | 'misto' | null {
  const pais = linhas.filter((linha, i) => (linhas[i + 1]?.nivel ?? -1) > linha.nivel);
  if (!pais.length) return null;
  const numerados = pais.filter((linha) => linha.ordenadaFilhos).length;
  return numerados === pais.length ? 'numeros' : numerados === 0 ? 'pontos' : 'misto';
}

export function definirNumeracaoDosSubitens(linhas: readonly LinhaLista[], numerada: boolean): LinhaLista[] {
  return linhas.map((linha, i) => {
    if ((linhas[i + 1]?.nivel ?? -1) <= linha.nivel) return linha;
    const nova = { ...linha };
    if (numerada) nova.ordenadaFilhos = true;
    else delete nova.ordenadaFilhos;
    return nova;
  });
}
