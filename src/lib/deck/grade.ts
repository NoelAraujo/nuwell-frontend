// A GRADE DE UM SLIDE: o layout como DADO (docs/PLANO-NDJSON-IA.md §2).
//
// É o `grid-template-areas` do CSS: colunas e linhas com peso (`fr`) e uma matriz
// de nomes, um por célula. O nome é o id de um bloco do slide, ou `.` (vazio).
// Cada bloco ocupa um RETÂNGULO de células (regra do próprio CSS grid). Um bloco
// do slide que não aparece na grade fica oculto, mas é guardado.
//
// Puro e sem imports: roda no navegador e no Node (`node --test scripts/grade.test.mjs`).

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
}

/** Retângulo de células: início inclusivo, fim exclusivo, a partir de 0. */
export interface Retangulo {
  c0: number;
  c1: number;
  l0: number;
  l1: number;
}

const copiar = (grade: Grade): Grade => ({
  colunas: [...grade.colunas],
  linhas: [...grade.linhas],
  areas: grade.areas.map((linha) => [...linha]),
  ...(grade.rolagem && { rolagem: true }),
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
  const nova = copiar(grade);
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

/** Na grade com rolagem, a linha que só tinha o bloco some (as de baixo sobem). */
function removerLinhas(grade: Grade, id: string, caixa: Retangulo): Grade {
  const nova = copiar(grade);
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

/** Na grade com rolagem, o bloco novo ganha uma linha inteira, antes ou depois da do vizinho. */
function inserirLinha(grade: Grade, novo: string, vizinho: string | null, depois: boolean): Grade {
  const nova = copiar(grade);
  const caixa = vizinho ? retangulos(nova).get(vizinho) : undefined;
  const indice = caixa ? (depois ? caixa.l1 : caixa.l0) : nova.linhas.length;
  if (!nova.colunas.length) nova.colunas = [1];
  nova.linhas.splice(indice, 0, 1);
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
function duplicarFaixa(grade: Grade, eixo: 'coluna' | 'linha', indice: number): Grade {
  const nova = copiar(grade);
  if (eixo === 'coluna') {
    const peso = nova.colunas[indice]! / 2;
    nova.colunas.splice(indice, 1, peso, peso);
    nova.areas = nova.areas.map((linha) => [...linha.slice(0, indice + 1), linha[indice]!, ...linha.slice(indice + 1)]);
  } else {
    const peso = nova.linhas[indice]! / 2;
    nova.linhas.splice(indice, 1, peso, peso);
    nova.areas.splice(indice + 1, 0, [...nova.areas[indice]!]);
  }
  return nova;
}

/**
 * Põe um bloco NOVO na grade, junto de `vizinho`: a área do vizinho é dividida ao
 * meio no sentido mais comprido, e o bloco novo fica na metade de antes ou de
 * depois (na leitura). Se a área do vizinho é uma célula só, a faixa dela é
 * dividida primeiro (as outras áreas mantêm o tamanho).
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
  const celulas = eixo === 'coluna' ? caixa.c1 - caixa.c0 : caixa.l1 - caixa.l0;
  if (celulas < 2) {
    atual = duplicarFaixa(atual, eixo, eixo === 'coluna' ? caixa.c0 : caixa.l0);
    caixa = retangulos(atual).get(vizinho)!;
  }
  const meio =
    eixo === 'coluna'
      ? caixa.c0 + Math.ceil((caixa.c1 - caixa.c0) / 2)
      : caixa.l0 + Math.ceil((caixa.l1 - caixa.l0) / 2);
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
