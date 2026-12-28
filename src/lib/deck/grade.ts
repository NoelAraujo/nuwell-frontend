// A GRADE DE UM SLIDE: o layout como DADO (docs/PLANO-NDJSON-IA.md §2).
//
// É o `grid-template-areas` do CSS: colunas e linhas com peso (`fr`) e uma matriz
// de nomes, um por célula. O nome é o id de um bloco do slide, ou `.` (vazio).
// Cada bloco ocupa um RETÂNGULO de células (regra do próprio CSS grid). Um bloco
// do slide que não aparece na grade fica oculto, mas é guardado.
//
// Puro e sem imports de runtime: roda no navegador e no Node
// (`node --test scripts/grade.test.mjs`). O único import é de TIPO, apagado na
// compilação, para os pesos intrínsecos usarem os mesmos nomes de bloco do deck.
import type { BlockType } from '../types.ts';

export const VAZIO = '.';

export interface Grade {
  /** Pesos `fr` das colunas. */
  colunas: number[];
  /** Pesos `fr` das linhas. */
  linhas: number[];
  /** `areas[linha][coluna]`: id do bloco ou `.`. */
  areas: string[][];
  /**
   * Linhas na altura do conteúdo, e o slide ROLA para mostrar o resto (como a
   * superfície do slide no nuwell-frontend: `overflow-y: auto`). Os pesos de
   * `linhas` são ignorados. Inserir abre uma linha nova; remover tira a linha.
   */
  rolagem?: boolean;
  /**
   * Áreas RESERVADAS da composição: retângulos de células vazias (`.`) que esperam
   * um bloco. Com a lista presente (mesmo vazia) o slide "mantém a composição":
   * o bloco novo ocupa a próxima área reservada em vez de dividir a do vizinho, e
   * o bloco apagado deixa a área dele reservada em vez de o vizinho crescer.
   * Fora do editor elas são só espaço em branco. Com `rolagem` a lista fica vazia:
   * só guarda a escolha, para a próxima composição em grade já vir com as áreas.
   */
  vagas?: Retangulo[];
  /** Grupos de blocos que compartilham uma área quando formam um retângulo. */
  unificacoes?: string[][];
}

/** Retângulo de células: início inclusivo, fim exclusivo, a partir de 0. */
export interface Retangulo {
  c0: number;
  c1: number;
  l0: number;
  l1: number;
}

/** Eixo da grade: colunas (largura) ou linhas (altura). */
export type EixoDaGrade = 'coluna' | 'linha';

/** Lado de um bloco para onde o vizinho novo entra. */
export type DirecaoInsercao = 'acima' | 'abaixo' | 'esquerda' | 'direita';

/**
 * Ação de um gesto nas divisórias da grade. `inicio`/`fim` delimitam um arrasto
 * (um passo só de histórico); `aplicar` traz a grade já recalculada; `resetar`
 * iguala as duas faixas da divisória (duplo clique).
 */
export type AcaoDeGrade =
  | { tipo: 'inicio' }
  | { tipo: 'aplicar'; grade: Grade }
  | { tipo: 'resetar'; eixo: EixoDaGrade; indice: number }
  | { tipo: 'fim' };

/**
 * Peso intrínseco de cada tipo de bloco, em `fr`: quanto espaço o desenho do
 * bloco pede quando a composição é automática. O título é compacto (faixa fina),
 * o indicador também, e os blocos pesados (figura, tabela, código, timeline,
 * equação) pedem mais área para continuarem legíveis.
 */
export const PESO_INTRINSECO_BLOCO: Readonly<Record<BlockType, number>> = {
  titulo: 0.25,
  indicador: 0.55,
  texto: 1,
  lista: 1,
  citacao: 0.9,
  fonte: 0.6,
  caixa: 0.95,
  vazado: 1,
  figura: 1.6,
  tabela: 1.6,
  codigo: 1.5,
  timeline: 1.8,
  grafos: 1.8,
  cena3d: 1.8,
  artigo: 1.8,
  formas: 1.8,
  movimento: 1.8,
  equacao: 1.5,
  comparacao: 1.4,
  dinamico: 1.3,
  dispositivo: 1.3,
  objeto3d: 1.4,
  atividade: 1.1,
  video: 1.4,
  relogio: 0.7,
};

const copiar = (grade: Grade): Grade => ({
  colunas: [...grade.colunas],
  linhas: [...grade.linhas],
  areas: grade.areas.map((linha) => [...linha]),
  ...(grade.rolagem && { rolagem: true }),
  ...(grade.unificacoes && { unificacoes: grade.unificacoes.map((grupo) => [...grupo]) }),
  ...(grade.vagas && { vagas: grade.vagas.map((vaga) => ({ ...vaga })) }),
});

/** As áreas reservadas na ordem de leitura. */
const ordenarVagas = (vagas: Retangulo[]) => vagas.sort((a, b) => a.l0 - b.l0 || a.c0 - b.c0);

/** A grade escrita como no CSS: `"title intro intro" "title percent time"`. */
export function gradeDeTexto(colunas: number[], linhas: number[], areas: string[]): Grade {
  return { colunas, linhas, areas: areas.map((linha) => linha.trim().split(/\s+/)) };
}

/** A caixa que cada nome ocupa (o menor retângulo que contém todas as células dele). */
export function retangulos(grade: Grade): Map<string, Retangulo> {
  const caixas = new Map<string, Retangulo>();
  grade.areas.forEach((linha, l) =>
    linha.forEach((nome, c) => {
      if (nome === VAZIO) return;
      const caixa = caixas.get(nome);
      if (!caixa) caixas.set(nome, { c0: c, c1: c + 1, l0: l, l1: l + 1 });
      else {
        caixa.c0 = Math.min(caixa.c0, c);
        caixa.c1 = Math.max(caixa.c1, c + 1);
        caixa.l0 = Math.min(caixa.l0, l);
        caixa.l1 = Math.max(caixa.l1, l + 1);
      }
    }),
  );
  return caixas;
}

/** Todas as células da caixa pertencem ao mesmo nome? (bloco retangular na grade) */
function retanguloCompleto(areas: string[][], nome: string, caixa: Retangulo): boolean {
  for (let l = caixa.l0; l < caixa.l1; l++) {
    for (let c = caixa.c0; c < caixa.c1; c++) {
      if (areas[l]?.[c] !== nome) return false;
    }
  }
  return true;
}

/** Os problemas da grade; vazio quando ela desenha. */
export function validarGrade(grade: Grade): string[] {
  const erros: string[] = [];
  const { colunas, linhas, areas } = grade;
  if (!colunas.length || !linhas.length) erros.push('A grade precisa de ao menos uma coluna e uma linha.');
  if ([...colunas, ...linhas].some((peso) => !(peso > 0)))
    erros.push('Todo peso de coluna e de linha precisa ser maior que zero.');
  if (areas.length !== linhas.length) erros.push(`São ${linhas.length} linhas, mas ${areas.length} linhas de áreas.`);
  areas.forEach((linha, l) => {
    if (linha.length !== colunas.length)
      erros.push(`A linha ${l + 1} das áreas tem ${linha.length} nomes; são ${colunas.length} colunas.`);
  });
  for (const [nome, caixa] of retangulos(grade)) {
    if (!retanguloCompleto(areas, nome, caixa)) erros.push(`O bloco "${nome}" não forma um retângulo.`);
  }
  (grade.vagas ?? []).forEach((vaga, i) => {
    const inteiros = [vaga.c0, vaga.c1, vaga.l0, vaga.l1].every(Number.isInteger);
    if (
      !inteiros ||
      vaga.c0 < 0 ||
      vaga.l0 < 0 ||
      vaga.c1 <= vaga.c0 ||
      vaga.l1 <= vaga.l0 ||
      vaga.c1 > colunas.length ||
      vaga.l1 > linhas.length
    ) {
      erros.push(`A área reservada ${i + 1} fica fora da grade.`);
      return;
    }
    for (let l = vaga.l0; l < vaga.l1; l++)
      for (let c = vaga.c0; c < vaga.c1; c++) {
        if (areas[l]?.[c] !== VAZIO) {
          erros.push(`A área reservada ${i + 1} cobre uma célula ocupada.`);
          return;
        }
      }
    if (
      grade.vagas!.some(
        (outra, j) => j < i && outra.c0 < vaga.c1 && vaga.c0 < outra.c1 && outra.l0 < vaga.l1 && vaga.l0 < outra.l1,
      )
    ) {
      erros.push(`A área reservada ${i + 1} se sobrepõe a outra.`);
    }
  });
  if (grade.vagas?.length && grade.rolagem) erros.push('Grade com rolagem não tem áreas reservadas.');
  return erros;
}

/** Os blocos da grade na ordem de leitura: de cima para baixo, da esquerda para a direita. */
export function ordemDeLeitura(grade: Grade): string[] {
  return [...retangulos(grade)].sort(([, a], [, b]) => a.l0 - b.l0 || a.c0 - b.c0).map(([nome]) => nome);
}

const pintar = (grade: Grade, caixa: Retangulo, nome: string) => {
  for (let l = caixa.l0; l < caixa.l1; l++) for (let c = caixa.c0; c < caixa.c1; c++) grade.areas[l]![c] = nome;
};

/** Troca dois blocos de lugar (o modo "trocar blocos"). */
export function trocar(grade: Grade, a: string, b: string): Grade {
  return {
    ...copiar(grade),
    areas: grade.areas.map((linha) => linha.map((nome) => (nome === a ? b : nome === b ? a : nome))),
  };
}

/**
 * Redistribui os blocos pelas MESMAS áreas: `ordem[i]` recebe a área que estava na
 * posição i da leitura. É o arrastar dentro do slide. Área que sobra fica vazia.
 */
export function distribuir(grade: Grade, ordem: readonly string[]): Grade {
  const caixas = retangulos(grade);
  const vagas = ordemDeLeitura(grade).map((nome) => caixas.get(nome)!);
  const nova = copiar(grade);
  vagas.forEach((caixa, i) => pintar(nova, caixa, ordem[i] ?? VAZIO));
  return nova;
}

/**
 * Os quatro lados de um buraco (esquerda, direita, acima, abaixo): quem encosta nele,
 * a faixa que cada vizinho cobre ao longo do lado, e o pedaço do buraco que ele
 * ganha (a faixa dele, na largura do buraco).
 */
function ladosDoBuraco(buraco: Retangulo) {
  const horizontal = (encosta: (v: Retangulo) => boolean) => ({
    encosta,
    faixa: (v: Retangulo): [number, number] => [v.l0, v.l1],
    total: [buraco.l0, buraco.l1] as [number, number],
    pedaco: (v: Retangulo): Retangulo => ({ c0: buraco.c0, c1: buraco.c1, l0: v.l0, l1: v.l1 }),
  });
  const vertical = (encosta: (v: Retangulo) => boolean) => ({
    encosta,
    faixa: (v: Retangulo): [number, number] => [v.c0, v.c1],
    total: [buraco.c0, buraco.c1] as [number, number],
    pedaco: (v: Retangulo): Retangulo => ({ c0: v.c0, c1: v.c1, l0: buraco.l0, l1: buraco.l1 }),
  });
  return [
    horizontal((v) => v.c1 === buraco.c0),
    horizontal((v) => v.c0 === buraco.c1),
    vertical((v) => v.l1 === buraco.l0),
    vertical((v) => v.l0 === buraco.l1),
  ];
}

/**
 * Tira o bloco da grade e passa a área dele para os vizinhos de UM lado, quando
 * eles cobrem o buraco inteiro sem deixar de ser retângulos: um vizinho do mesmo
 * tamanho, ou vários empilhados (ex.: dois blocos à esquerda, um em cada linha do
 * buraco, crescem cada um na sua linha). Sem lado assim, a área fica vazia.
 */
export function remover(grade: Grade, id: string): Grade {
  const buraco = retangulos(grade).get(id);
  if (!buraco) return copiar(grade);
  if (grade.rolagem) return removerLinhas(grade, id, buraco);
  const nova = semMembroUnificado(grade, id);
  pintar(nova, buraco, VAZIO);
  // Mantendo a composição, a área fica reservada para o próximo bloco.
  if (nova.vagas) {
    nova.vagas.push(buraco);
    ordenarVagas(nova.vagas);
    return nova;
  }
  return fecharBuraco(nova, buraco);
}

/** Passa o buraco (células já vazias) para os vizinhos de um lado, se eles o cobrem. Altera `nova`. */
function fecharBuraco(nova: Grade, buraco: Retangulo): Grade {
  const caixas = [...retangulos(nova)];
  const lados = ladosDoBuraco(buraco);
  for (const lado of lados) {
    const [ini, fim] = lado.total;
    const vizinhos = caixas.filter(([, v]) => {
      const [a, b] = lado.faixa(v);
      return lado.encosta(v) && a >= ini && b <= fim;
    });
    // Os vizinhos precisam ladrilhar o lado do buraco: sem vão nem sobra entre eles.
    const faixas = vizinhos.map(([, v]) => lado.faixa(v)).sort((x, y) => x[0] - y[0]);
    let cursor = ini;
    for (const [a, b] of faixas) cursor = a === cursor ? b : -1;
    if (!vizinhos.length || cursor !== fim) continue;
    for (const [nome, v] of vizinhos) pintar(nova, lado.pedaco(v), nome);
    return nova;
  }
  return nova;
}

/** Desiste das áreas reservadas: cada uma vai para os vizinhos que a cobrem, como em `remover`. */
export function semVagas(grade: Grade): Grade {
  const { vagas, ...resto } = copiar(grade);
  let nova: Grade = resto;
  for (const vaga of vagas ?? []) nova = fecharBuraco(nova, vaga);
  return nova;
}

/** Leva o bloco para a área reservada `indice`; a área que era dele fica reservada. */
export function moverParaVaga(grade: Grade, id: string, indice: number): Grade {
  const vaga = grade.vagas?.[indice];
  const caixa = retangulos(grade).get(id);
  if (!vaga) return copiar(grade);
  const nova = copiar(grade);
  nova.vagas!.splice(indice, 1);
  if (caixa) {
    pintar(nova, caixa, VAZIO);
    nova.vagas!.push(caixa);
  }
  pintar(nova, vaga, id);
  ordenarVagas(nova.vagas!);
  return nova;
}

function semMembroUnificado(grade: Grade, id: string): Grade {
  const nova = copiar(grade);
  if (nova.unificacoes) {
    nova.unificacoes = nova.unificacoes
      .map((grupo) => grupo.filter((membro) => membro !== id))
      .filter((grupo) => grupo.length > 1);
  }
  return nova;
}

/** Na grade com rolagem, a linha que só tinha o bloco some (as de baixo sobem). */
function removerLinhas(grade: Grade, id: string, caixa: Retangulo): Grade {
  const nova = semMembroUnificado(grade, id);
  for (let l = caixa.l1 - 1; l >= caixa.l0; l--) {
    if (nova.areas[l]!.every((nome) => nome === id || nome === VAZIO)) {
      nova.areas.splice(l, 1);
      nova.linhas.splice(l, 1);
    } else nova.areas[l] = nova.areas[l]!.map((nome) => (nome === id ? VAZIO : nome));
  }
  // Tirar a última linha deixaria a grade sem linhas, que `validarGrade` recusa
  // (o deck salvo não reabriria). Fica uma linha vazia da largura da grade.
  if (!nova.linhas.length) {
    nova.linhas = [1];
    nova.areas = [nova.colunas.map(() => VAZIO)];
  }
  return nova;
}

/** Insere o bloco novo em uma linha inteira, antes ou depois da do vizinho. */
export function inserirLinha(grade: Grade, novo: string, vizinho: string | null, depois: boolean, peso = 1): Grade {
  const nova = copiar(grade);
  const caixa = vizinho ? retangulos(nova).get(vizinho) : undefined;
  const indice = caixa ? (depois ? caixa.l1 : caixa.l0) : nova.linhas.length;
  if (!nova.colunas.length) nova.colunas = [1];
  nova.linhas.splice(indice, 0, peso > 0 ? peso : 1);
  nova.areas.splice(
    indice,
    0,
    nova.colunas.map(() => novo),
  );
  return nova;
}

/** Proporção da área de conteúdo do slide (largura ÷ altura), para comparar pesos. */
const PROPORCAO = 2.2;
const soma = (pesos: readonly number[], de: number, ate: number) => pesos.slice(de, ate).reduce((a, b) => a + b, 0);

/** Divide uma faixa (coluna ou linha) em duas de metade do peso; as áreas que a cobriam cobrem as duas. */
/**
 * Divide a faixa em duas. `primeiraParte` é a fração do peso que fica na faixa
 * de antes (0,5 = metade); as áreas que cobriam a faixa passam a cobrir as duas.
 */
function duplicarFaixa(grade: Grade, eixo: 'coluna' | 'linha', indice: number, primeiraParte = 0.5): Grade {
  const nova = copiar(grade);
  const parte = Math.min(Math.max(primeiraParte, 0.05), 0.95);
  if (eixo === 'coluna') {
    const peso = nova.colunas[indice]!;
    nova.colunas.splice(indice, 1, peso * parte, peso * (1 - parte));
    nova.areas = nova.areas.map((linha) => [...linha.slice(0, indice + 1), linha[indice]!, ...linha.slice(indice + 1)]);
  } else {
    const peso = nova.linhas[indice]!;
    nova.linhas.splice(indice, 1, peso * parte, peso * (1 - parte));
    nova.areas.splice(indice + 1, 0, [...nova.areas[indice]!]);
  }
  return nova;
}

/** Fração do espaço que o bloco novo pede no par, limitada para nenhum dos dois sumir. */
function fracaoDoNovo(pesoNovo: number | undefined, pesoVizinho: number | undefined): number {
  const novo = pesoNovo !== undefined && pesoNovo > 0 ? pesoNovo : 1;
  const vizinho = pesoVizinho !== undefined && pesoVizinho > 0 ? pesoVizinho : 1;
  return Math.min(Math.max(novo / (novo + vizinho), 0.2), 0.8);
}

/**
 * Põe um bloco NOVO na grade, junto de `vizinho`: a área do vizinho é dividida no
 * sentido mais comprido, na proporção dos pesos intrínsecos dos dois tipos, e o
 * bloco novo fica na metade de antes ou de depois (na leitura). Se a área do
 * vizinho é uma célula só, a faixa dela é dividida primeiro (as outras áreas
 * mantêm o tamanho).
 *
 * Sem vizinho (slide vazio), o bloco ocupa a primeira célula vazia; sem célula
 * vazia, ganha uma linha nova embaixo.
 */
export function inserirJunto(
  grade: Grade,
  novo: string,
  vizinho: string | null,
  depois: boolean,
  vaga?: number,
  pesos?: { novo?: number; vizinho?: number },
): Grade {
  if (grade.rolagem) return inserirLinha(grade, novo, vizinho, depois);
  let atual = copiar(grade);
  let caixa = vizinho ? retangulos(atual).get(vizinho) : undefined;
  // Há área reservada: o bloco novo é dela. A pedida; senão a primeira depois do
  // vizinho na leitura; senão a primeira.
  if (atual.vagas?.length) {
    const depoisDoVizinho =
      caixa && depois ? atual.vagas.findIndex((v) => v.l0 > caixa!.l0 || (v.l0 === caixa!.l0 && v.c0 > caixa!.c0)) : -1;
    const indice = vaga !== undefined && atual.vagas[vaga] ? vaga : Math.max(depoisDoVizinho, 0);
    const [area] = atual.vagas.splice(indice, 1);
    pintar(atual, area!, novo);
    return atual;
  }
  if (!caixa || !vizinho) return inserirNoVazio(atual, novo);

  const largura = (soma(atual.colunas, caixa.c0, caixa.c1) / soma(atual.colunas, 0, atual.colunas.length)) * PROPORCAO;
  const altura = soma(atual.linhas, caixa.l0, caixa.l1) / soma(atual.linhas, 0, atual.linhas.length);
  const eixo: 'coluna' | 'linha' = largura >= altura ? 'coluna' : 'linha';
  const fracao = fracaoDoNovo(pesos?.novo, pesos?.vizinho);
  const celulas = eixo === 'coluna' ? caixa.c1 - caixa.c0 : caixa.l1 - caixa.l0;
  if (celulas < 2) {
    atual = duplicarFaixa(atual, eixo, eixo === 'coluna' ? caixa.c0 : caixa.l0, depois ? 1 - fracao : fracao);
    caixa = retangulos(atual).get(vizinho)!;
  }
  const totalDeCelulas = eixo === 'coluna' ? caixa.c1 - caixa.c0 : caixa.l1 - caixa.l0;
  // A célula ímpar fica com quem vem PRIMEIRO na leitura (o vizinho, quando o
  // bloco novo entra depois), como no encaixe de uma célula.
  const pedacoDoNovo = depois
    ? totalDeCelulas - Math.min(Math.max(Math.ceil(totalDeCelulas * (1 - fracao)), 1), totalDeCelulas - 1)
    : Math.min(Math.max(Math.ceil(totalDeCelulas * fracao), 1), totalDeCelulas - 1);
  const meio =
    eixo === 'coluna'
      ? depois
        ? caixa.c1 - pedacoDoNovo
        : caixa.c0 + pedacoDoNovo
      : depois
        ? caixa.l1 - pedacoDoNovo
        : caixa.l0 + pedacoDoNovo;
  const primeira: Retangulo = eixo === 'coluna' ? { ...caixa, c1: meio } : { ...caixa, l1: meio };
  const segunda: Retangulo = eixo === 'coluna' ? { ...caixa, c0: meio } : { ...caixa, l0: meio };
  pintar(atual, primeira, depois ? vizinho : novo);
  pintar(atual, segunda, depois ? novo : vizinho);
  return atual;
}

function inserirNoVazio(grade: Grade, novo: string): Grade {
  const nova = copiar(grade);
  for (let l = 0; l < nova.linhas.length; l++) {
    const c = nova.areas[l]!.indexOf(VAZIO);
    if (c < 0) continue;
    // Cresce para a direita enquanto há vazio, e depois para baixo enquanto a faixa toda está vazia.
    let c1 = c + 1;
    while (c1 < nova.colunas.length && nova.areas[l]![c1] === VAZIO) c1++;
    let l1 = l + 1;
    while (l1 < nova.linhas.length && nova.areas[l1]!.slice(c, c1).every((nome) => nome === VAZIO)) l1++;
    pintar(nova, { c0: c, c1, l0: l, l1 }, novo);
    return nova;
  }
  if (!nova.colunas.length) return { colunas: [1], linhas: [1], areas: [[novo]] };
  const media = soma(nova.linhas, 0, nova.linhas.length) / Math.max(nova.linhas.length, 1) || 1;
  nova.linhas.push(media);
  nova.areas.push(nova.colunas.map(() => novo));
  return nova;
}

/** A mesma área nas duas grades (para saber se o bloco está no lugar do preset). */
export function mesmaArea(a: Retangulo | undefined, b: Retangulo | undefined): boolean {
  return !!a && !!b && a.c0 === b.c0 && a.c1 === b.c1 && a.l0 === b.l0 && a.l1 === b.l1;
}

/** Piso usado na composição automática e no ajuste manual de linhas. */
export const PISO_DA_FAIXA = 0.15;
/** No ajuste manual, uma coluna estreita pode ceder espaço às vizinhas. */
const PISO_DA_COLUNA_MANUAL = 0.05;
/** Proporções que a divisória "gruda" quando o arrasto chega perto (1:1, 3:2, 2:1, 3:1 e inversas). */
const PROPORCOES_IMAS = [1, 1.5, 2, 3] as const;
/** Distância relativa (6%) em que o ímã age. */
const TOLERANCIA_DO_IMA = 0.06;

/** `true` quando todas as células do retângulo são `.` (dentro dos limites). */
function todasVazias(areas: readonly string[][], retangulo: Retangulo): boolean {
  for (let l = retangulo.l0; l < retangulo.l1; l++)
    for (let c = retangulo.c0; c < retangulo.c1; c++) if (areas[l]?.[c] !== VAZIO) return false;
  return true;
}

/** Tira de `vagas` as células do retângulo consumido (um bloco cresceu sobre elas). */
function apararVagas(vagas: readonly Retangulo[], consumido: Retangulo): Retangulo[] {
  const saida: Retangulo[] = [];
  for (const v of vagas) {
    const sobrepoe = v.c0 < consumido.c1 && consumido.c0 < v.c1 && v.l0 < consumido.l1 && consumido.l0 < v.l1;
    if (!sobrepoe) {
      saida.push({ ...v });
      continue;
    }
    // O resto da área reservada que o retângulo não comeu, em faixas retangulares.
    const c0 = Math.max(v.c0, consumido.c0);
    const c1 = Math.min(v.c1, consumido.c1);
    const l0 = Math.max(v.l0, consumido.l0);
    const l1 = Math.min(v.l1, consumido.l1);
    if (v.l0 < l0) saida.push({ ...v, l1: l0 });
    if (l1 < v.l1) saida.push({ ...v, l0: l1 });
    if (v.c0 < c0) saida.push({ c0: v.c0, c1: c0, l0, l1 });
    if (c1 < v.c1) saida.push({ c0: c1, c1: v.c1, l0, l1 });
  }
  return saida;
}

/** Une duas áreas reservadas quando a união delas continua sendo um retângulo. */
function unirVagas(a: Retangulo, b: Retangulo): Retangulo | null {
  const contem = (x: Retangulo, y: Retangulo) => x.c0 <= y.c0 && y.c1 <= x.c1 && x.l0 <= y.l0 && y.l1 <= x.l1;
  if (contem(a, b)) return { ...a };
  if (contem(b, a)) return { ...b };
  if (a.c0 === b.c0 && a.c1 === b.c1 && (a.l1 === b.l0 || b.l1 === a.l0))
    return { c0: a.c0, c1: a.c1, l0: Math.min(a.l0, b.l0), l1: Math.max(a.l1, b.l1) };
  if (a.l0 === b.l0 && a.l1 === b.l1 && (a.c1 === b.c0 || b.c1 === a.c0))
    return { c0: Math.min(a.c0, b.c0), c1: Math.max(a.c1, b.c1), l0: a.l0, l1: a.l1 };
  return null;
}

/** Funde áreas reservadas que viraram vizinhas depois de simplificar a grade. */
function fundirVagas(vagas: readonly Retangulo[]): Retangulo[] {
  const saida: Retangulo[] = [];
  for (const vaga of vagas) {
    let atual = { ...vaga };
    let fundiu = true;
    while (fundiu) {
      fundiu = false;
      for (let i = 0; i < saida.length; i++) {
        const uniao = unirVagas(saida[i]!, atual);
        if (!uniao) continue;
        saida.splice(i, 1);
        atual = uniao;
        fundiu = true;
        break;
      }
    }
    saida.push(atual);
  }
  return saida;
}

/**
 * Funde colunas e linhas vizinhas IDÊNTICAS, somando os pesos: `['a','a','b']`
 * com `[1,1,1]` vira `['a','b']` com `[2,1]`. Some com as divisórias "fantasma"
 * que sobram de inserções e redimensionamentos.
 */
export function simplificarGrade(grade: Grade): Grade {
  const fusaoColuna: number[] = [];
  const colunas: number[] = [];
  for (let c = 0; c < grade.colunas.length; c++) {
    const anterior = c - 1;
    const igual = anterior >= 0 && grade.areas.every((linha) => linha[c] === linha[anterior]);
    if (igual) {
      colunas[colunas.length - 1]! += grade.colunas[c]!;
      fusaoColuna[c] = colunas.length - 1;
    } else {
      colunas.push(grade.colunas[c]!);
      fusaoColuna[c] = colunas.length - 1;
    }
  }
  const areasPorColuna = grade.areas.map((linha) => {
    const saida: string[] = [];
    for (let c = 0; c < linha.length; c++) {
      const indice = fusaoColuna[c]!;
      if (saida.length === indice) saida.push(linha[c]!);
    }
    return saida;
  });
  const fusaoLinha: number[] = [];
  const linhas: number[] = [];
  const areas: string[][] = [];
  for (let l = 0; l < areasPorColuna.length; l++) {
    const anterior = l - 1;
    const igual = anterior >= 0 && areasPorColuna[l]!.every((nome, c) => nome === areasPorColuna[anterior]![c]);
    if (igual) {
      linhas[linhas.length - 1]! += grade.linhas[l]!;
      fusaoLinha[l] = linhas.length - 1;
    } else {
      linhas.push(grade.linhas[l]!);
      areas.push(areasPorColuna[l]!);
      fusaoLinha[l] = linhas.length - 1;
    }
  }
  const vagas = grade.vagas?.map((vaga) => ({
    c0: fusaoColuna[vaga.c0]!,
    c1: fusaoColuna[vaga.c1 - 1]! + 1,
    l0: fusaoLinha[vaga.l0]!,
    l1: fusaoLinha[vaga.l1 - 1]! + 1,
  }));
  return {
    colunas,
    linhas,
    areas,
    ...(grade.rolagem && { rolagem: true }),
    ...(vagas && { vagas: fundirVagas(vagas) }),
    ...(grade.unificacoes && { unificacoes: grade.unificacoes.map((grupo) => [...grupo]) }),
  };
}

const faixasDoEixo = (grade: Grade, eixo: EixoDaGrade): number[] => (eixo === 'coluna' ? grade.colunas : grade.linhas);

const somarPesos = (pesos: readonly number[]): number => pesos.reduce((total, peso) => total + peso, 0);

function comFaixas(grade: Grade, eixo: EixoDaGrade, pesos: number[]): Grade {
  const nova = copiar(grade);
  if (eixo === 'coluna') nova.colunas = pesos;
  else nova.linhas = pesos;
  return nova;
}

/** Aproxima a razão entre as duas faixas de 1:1, 3:2, 2:1 ou 3:1 (e inversas), mantendo a soma. */
function encaixarProporcao(primeira: number, somaDoPar: number): number {
  if (!(primeira > 0) || !(somaDoPar > 0)) return primeira;
  const razao = primeira / (somaDoPar - primeira);
  let melhor: number | null = null;
  let melhorDistancia = TOLERANCIA_DO_IMA;
  for (const alvo of PROPORCOES_IMAS)
    for (const candidata of [alvo, 1 / alvo]) {
      const distancia = Math.abs(razao / candidata - 1);
      if (distancia <= melhorDistancia) {
        melhor = candidata;
        melhorDistancia = distancia;
      }
    }
  return melhor === null ? primeira : (somaDoPar * melhor) / (1 + melhor);
}

/**
 * Move a divisória entre `colunas[i]` e `colunas[i+1]` (ou `linhas`): `deltaFr`
 * positivo engrossa a faixa de ANTES e afina a de depois, mantendo a soma do par.
 * Colunas podem chegar a 5% do total e linhas a 15%. Perto de 1:1, 3:2, 2:1 ou
 * 3:1, o valor encaixa na proporção.
 */
export function redimensionarFaixas(grade: Grade, eixo: EixoDaGrade, indiceDivisoria: number, deltaFr: number): Grade {
  const pesos = faixasDoEixo(grade, eixo);
  const indice = indiceDivisoria;
  if (indice < 0 || indice >= pesos.length - 1 || !Number.isFinite(deltaFr) || deltaFr === 0) return copiar(grade);
  const total = somarPesos(pesos);
  const par = pesos[indice]! + pesos[indice + 1]!;
  if (!(total > 0) || !(par > 0)) return copiar(grade);
  const piso = Math.min((eixo === 'coluna' ? PISO_DA_COLUNA_MANUAL : PISO_DA_FAIXA) * total, par / 2);
  // Grades importadas podem chegar com faixas já abaixo do piso. Expandir deve
  // acompanhar o gesto a partir da proporção existente, sem saltar para o piso.
  const pisoAntes = Math.min(piso, pesos[indice]!);
  const tetoAntes = par - Math.min(piso, pesos[indice + 1]!);
  const desejada = Math.min(Math.max(pesos[indice]! + deltaFr, pisoAntes), tetoAntes);
  const comIma = encaixarProporcao(desejada, par);
  const primeira = Math.min(Math.max(comIma, pisoAntes), tetoAntes);
  const novos = [...pesos];
  novos[indice] = primeira;
  novos[indice + 1] = par - primeira;
  return comFaixas(grade, eixo, novos);
}

/** Duplo clique na divisória: as duas faixas ficam iguais (1:1), mantendo a soma. */
export function igualarFaixas(grade: Grade, eixo: EixoDaGrade, indiceDivisoria: number): Grade {
  const pesos = faixasDoEixo(grade, eixo);
  const indice = indiceDivisoria;
  if (indice < 0 || indice >= pesos.length - 1) return copiar(grade);
  const par = pesos[indice]! + pesos[indice + 1]!;
  const novos = [...pesos];
  novos[indice] = par / 2;
  novos[indice + 1] = par / 2;
  return comFaixas(grade, eixo, novos);
}

/** A faixa de UMA célula logo além da borda pedida. */
function faixaDaBorda(caixa: Retangulo, direcao: DirecaoInsercao): Retangulo {
  switch (direcao) {
    case 'esquerda':
      return { c0: caixa.c0 - 1, c1: caixa.c0, l0: caixa.l0, l1: caixa.l1 };
    case 'direita':
      return { c0: caixa.c1, c1: caixa.c1 + 1, l0: caixa.l0, l1: caixa.l1 };
    case 'acima':
      return { c0: caixa.c0, c1: caixa.c1, l0: caixa.l0 - 1, l1: caixa.l0 };
    case 'abaixo':
      return { c0: caixa.c0, c1: caixa.c1, l0: caixa.l1, l1: caixa.l1 + 1 };
  }
}

/**
 * Cresce o bloco uma célula na direção pedida, quando a faixa vizinha está vazia
 * (livre ou área reservada). Sem espaço, a grade volta igual.
 */
export function expandirBloco(grade: Grade, id: string, direcao: DirecaoInsercao): Grade {
  const caixa = retangulos(grade).get(id);
  if (!caixa) return copiar(grade);
  const faixa = faixaDaBorda(caixa, direcao);
  if (
    faixa.c0 < 0 ||
    faixa.l0 < 0 ||
    faixa.c1 > grade.colunas.length ||
    faixa.l1 > grade.linhas.length ||
    !todasVazias(grade.areas, faixa)
  )
    return copiar(grade);
  const nova = copiar(grade);
  pintar(nova, faixa, id);
  if (nova.vagas) nova.vagas = apararVagas(nova.vagas, faixa);
  return validarGrade(nova).length ? copiar(grade) : nova;
}

/**
 * Encolhe o bloco uma célula na direção pedida (só com `span >= 2`); as células
 * devolvidas ficam vazias. Sem espaço para encolher, a grade volta igual.
 */
export function encolherBloco(grade: Grade, id: string, direcao: DirecaoInsercao): Grade {
  const caixa = retangulos(grade).get(id);
  if (!caixa) return copiar(grade);
  const horizontal = direcao === 'esquerda' || direcao === 'direita';
  const span = horizontal ? caixa.c1 - caixa.c0 : caixa.l1 - caixa.l0;
  if (span < 2) return copiar(grade);
  const faixa: Retangulo = horizontal
    ? direcao === 'esquerda'
      ? { ...caixa, c1: caixa.c0 + 1 }
      : { ...caixa, c0: caixa.c1 - 1 }
    : direcao === 'acima'
      ? { ...caixa, l1: caixa.l0 + 1 }
      : { ...caixa, l0: caixa.l1 - 1 };
  const nova = copiar(grade);
  pintar(nova, faixa, VAZIO);
  return validarGrade(nova).length ? copiar(grade) : nova;
}

/**
 * Insere `novoId` EXATAMENTE na direção pedida de `alvoId`: abre uma coluna (ou
 * linha) ao lado do bloco alvo, com peso `pesoNovo` (ausente = o peso da faixa
 * vizinha) e, opcionalmente, troca o peso da faixa do alvo por `pesoAlvo`. O
 * bloco novo ocupa as linhas (ou colunas) do alvo na faixa aberta; o resto da
 * faixa fica vazio, porque a grade é global.
 */
export function inserirEmDirecao(
  grade: Grade,
  novoId: string,
  alvoId: string,
  direcao: DirecaoInsercao,
  pesoNovo?: number,
  pesoAlvo?: number,
): Grade {
  const caixa = retangulos(grade).get(alvoId);
  if (!caixa || !novoId || novoId === alvoId) return copiar(grade);
  const vertical = direcao === 'acima' || direcao === 'abaixo';
  const nova = copiar(grade);
  const faixas = vertical ? nova.linhas : nova.colunas;
  const indice = vertical ? (direcao === 'abaixo' ? caixa.l1 : caixa.l0) : direcao === 'direita' ? caixa.c1 : caixa.c0;
  const faixaDoAlvo = vertical
    ? direcao === 'abaixo'
      ? caixa.l1 - 1
      : caixa.l0
    : direcao === 'direita'
      ? caixa.c1 - 1
      : caixa.c0;
  const pesoDaFaixa = faixas[faixaDoAlvo] ?? 1;
  if (pesoAlvo !== undefined && pesoAlvo > 0) faixas[faixaDoAlvo] = pesoAlvo;
  const novoPeso = pesoNovo !== undefined && pesoNovo > 0 ? pesoNovo : pesoDaFaixa;
  faixas.splice(indice, 0, novoPeso);
  if (vertical)
    nova.areas.splice(
      indice,
      0,
      nova.colunas.map(() => VAZIO),
    );
  else
    nova.areas = nova.areas.map((linha) => {
      const copia = [...linha];
      copia.splice(indice, 0, VAZIO);
      return copia;
    });
  const retanguloNovo: Retangulo = vertical
    ? { c0: caixa.c0, c1: caixa.c1, l0: indice, l1: indice + 1 }
    : { c0: indice, c1: indice + 1, l0: caixa.l0, l1: caixa.l1 };
  if (nova.vagas) {
    nova.vagas = apararVagas(
      nova.vagas.map((vaga) =>
        vertical
          ? {
              ...vaga,
              l0: vaga.l0 >= indice ? vaga.l0 + 1 : vaga.l0,
              l1: vaga.l1 > indice ? vaga.l1 + 1 : vaga.l1,
            }
          : {
              ...vaga,
              c0: vaga.c0 >= indice ? vaga.c0 + 1 : vaga.c0,
              c1: vaga.c1 > indice ? vaga.c1 + 1 : vaga.c1,
            },
      ),
      retanguloNovo,
    );
  }
  pintar(nova, retanguloNovo, novoId);
  return nova;
}

/**
 * Os valores de CSS da grade. Três regimes de altura de linha:
 *
 * - **fração (padrão):** a linha é uma fatia fixa do slide. O texto que não couber
 *   é cortado pelo `overflow: hidden` dos blocos.
 * - **`rolagem` do layout:** cada linha tem a altura do conteúdo (`max-content`), e
 *   não `auto`. Com a altura do slide fixa, o grid ENCOLHE linhas `auto` até o
 *   mínimo, e os blocos têm `overflow: hidden` (mínimo zero): as linhas sumiam e os
 *   blocos se sobrepunham em vez de o slide rolar.
 * - **opção global `alturaAcompanha`:** `minmax(min-content, 1fr)` — no mínimo o que
 *   o conteúdo precisa, no máximo a fração. Em 100% a fração vence, então o desenho
 *   do layout não muda; quando o texto cresce, a linha cresce junto e o slide rola.
 *   (`minmax(1fr, max-content)` seria o ideal no papel, mas é CSS inválido: o
 *   navegador descarta a declaração inteira.)
 */
export function cssDaGrade(grade: Grade, alturaAcompanha = false): { columns: string; rows: string; areas: string } {
  const fr = (pesos: number[]) => pesos.map((peso) => `${+peso.toFixed(4)}fr`).join(' ');
  return {
    columns: fr(grade.colunas),
    rows: grade.rolagem
      ? grade.linhas.map(() => 'max-content').join(' ')
      : alturaAcompanha
        ? grade.linhas.map((peso) => `minmax(min-content, ${+peso.toFixed(4)}fr)`).join(' ')
        : fr(grade.linhas),
    areas: grade.areas.map((linha) => `"${linha.join(' ')}"`).join(' '),
  };
}
