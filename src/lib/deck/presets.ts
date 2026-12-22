import { EXTRA_LAYOUTS } from '../data/extraLayouts.ts';
// LAYOUTS PRONTOS, escritos como grade (docs/PLANO-NDJSON-IA.md §2).
//
// Lidos do CSS que existia antes da grade (`[data-layout=…] .d-…{grid-column;grid-row}`,
// medidos no navegador em 2026-10-11). Uma diferença de propósito: no `photo` a
// foto ia das linhas 1 a 3 e ficava POR CIMA dos dois indicadores; na grade não há
// sobreposição, e ela ocupa as linhas 1 e 2.
//
// Cada área de um preset é uma VAGA com um tipo: aplicar o layout a um slide põe
// em cada vaga um bloco do mesmo tipo (ver `gradeDoLayout`).

// ⚠️ O import de runtime leva `.ts` de propósito: é o que o Node exige para carregar
// este módulo no teste puro (`node --test scripts/ndjson.test.mjs` importa os presets
// de verdade, e não uma cópia deles). O mesmo vale para `deck/editar.ts` e `ndjson.ts`.
import {
  PESO_INTRINSECO_BLOCO,
  PISO_DA_FAIXA,
  VAZIO,
  gradeDeTexto,
  inserirJunto,
  ordemDeLeitura,
  remover,
  retangulos,
  type Grade,
  type Retangulo,
} from './grade.ts';
import type { Block, BlockId, BlockType, LayoutKey, Slide } from '../types';

const extras = Object.fromEntries(
  EXTRA_LAYOUTS.map((layout) => [
    layout.key,
    gradeDeTexto(
      layout.areas[0].split(' ').map(() => 1),
      layout.areas.map(() => 1),
      [...layout.areas],
    ),
  ]),
) as Record<(typeof EXTRA_LAYOUTS)[number]['key'], Grade>;

export const PRESETS: Readonly<Record<LayoutKey, Grade>> = {
  ...extras,
  bento: gradeDeTexto(
    [1.45, 0.95, 0.95, 1.05],
    [1, 1.2, 1],
    ['title    intro   intro intro', 'title    percent time  photo', 'equation list    quote photo'],
  ),
  split: gradeDeTexto([1, 1], [0.3, 0.7], ['title photo', 'intro photo']),
  columns: gradeDeTexto([1, 1], [1], ['a b']),
  center: gradeDeTexto([1, 1], [0.28, 0.72], ['title title', 'intro photo']),
  photo: gradeDeTexto([1, 1], [0.3, 0.7], ['photo title', 'photo intro']),
  stack: gradeDeTexto([1], [0.25, 1, 1], ['title', 'intro', 'list']),
  // Um bloco por linha, na largura toda, e o slide rola. A grade real é montada
  // com os blocos do slide (ver `gradeDoLayout`); esta é a de referência.
  coluna: { ...gradeDeTexto([1], [1, 1, 1], ['title', 'intro', 'list']), rolagem: true },
};

/** O tipo de bloco de cada vaga dos presets. */
export const TIPO_DA_VAGA: Readonly<Record<string, BlockType>> = {
  title: 'titulo',
  intro: 'texto',
  percent: 'indicador',
  time: 'indicador',
  photo: 'figura',
  list: 'lista',
  equation: 'equacao',
  quote: 'citacao',
};

const copiar = (grade: Grade): Grade => ({
  colunas: [...grade.colunas],
  linhas: [...grade.linhas],
  areas: grade.areas.map((linha) => [...linha]),
});

/**
 * Blocos que não encolhem bem: uma equação (sistema, matriz) numa vaga pequena é reduzida até
 * ficar ilegível. Com as áreas mantidas, eles vão para a MAIOR vaga livre do preset.
 */
export const TIPOS_PESADOS: ReadonlySet<BlockType> = new Set<BlockType>([
  'figura',
  'tabela',
  'codigo',
  'timeline',
  'equacao',
]);
/** Só troca de vaga se a livre for pelo menos 25% maior (evita mexer à toa em empates). */
const GANHO_MINIMO = 1.25;
/** Teto da razão entre a coluna mais larga e a mais estreita de uma composição automática. */
export const RAZAO_MAXIMA_DAS_COLUNAS = 2.5;
const somar = (valores: readonly number[]): number => valores.reduce((total, valor) => total + valor, 0);
/** Peso intrínseco do bloco; tipo desconhecido cai em 1. */
const pesoDoTipo = (tipo: BlockType): number => PESO_INTRINSECO_BLOCO[tipo] ?? 1;

/** Aproxima os pesos da razão máxima, elevando os menores (não mexe na soma dos maiores). */
function limitarRazao(pesos: readonly number[], razaoMaxima: number): number[] {
  const positivos = pesos.filter((peso) => peso > 0);
  if (!positivos.length) return pesos.map(() => 1);
  const maior = Math.max(...positivos);
  const minimo = maior / razaoMaxima;
  return pesos.map((peso) => (peso > 0 ? Math.max(peso, minimo) : 1));
}

/** A ordem da grade persiste entre colagens. Um texto antes de uma fórmula
 * forma um par de leitura, sem fundir os blocos nem criar metadados no deck. */
export function paresDeLeitura(
  blocos: readonly Pick<Block, 'id' | 'type'>[],
  ordem: readonly BlockId[],
): [BlockId, BlockId][] {
  const tipos = new Map(blocos.map((b) => [b.id, b.type]));
  const pares: [BlockId, BlockId][] = [];
  for (let i = 1; i < ordem.length; i++) {
    const antes = ordem[i - 1]!;
    const depois = ordem[i]!;
    if (tipos.get(antes) === 'texto' && tipos.get(depois) === 'equacao') pares.push([antes, depois]);
  }
  return pares;
}

/**
 * A grade de um slide no layout `key`. Cada vaga do preset (na ordem de leitura)
 * recebe primeiro um bloco do MESMO tipo, e o que sobrar entra por ordem. Vaga sem
 * bloco some (o vizinho cresce); bloco sem vaga entra dividindo a área do último.
 *
 * `ordem` é a ordem de leitura atual do slide, com os ocultos no fim: é ela que
 * decide quem fica com a vaga quando há dois blocos do mesmo tipo.
 *
 * Com `manterVagas`, a vaga sem bloco NÃO some: fica como área reservada
 * (`Grade.vagas`), esperando o próximo bloco, e os blocos pesados (equação) ficam com a
 * maior vaga livre. O "Uma coluna" não tem vagas fixas.
 */
export function gradeDoLayout(
  key: LayoutKey,
  blocos: readonly { id: BlockId; type: BlockType }[],
  ordem: readonly BlockId[],
  manterVagas = false,
): Grade {
  const preset = PRESETS[key];
  const vagas = ordemDeLeitura(preset);
  const porId = new Map(blocos.map((bloco) => [bloco.id, bloco]));
  const fila = [
    ...ordem.filter((id) => porId.has(id)),
    ...blocos.map((bloco) => bloco.id).filter((id) => !ordem.includes(id)),
  ];
  const pares = paresDeLeitura(blocos, fila);
  // Uma coluna: todos os blocos, na ordem de leitura atual, um por linha.
  if (preset.rolagem)
    return {
      colunas: [1],
      linhas: fila.map(() => 1),
      areas: fila.map((id) => [id]),
      rolagem: true,
      ...(manterVagas && { vagas: [] }),
    };
  // Empilhado: todos os blocos em 1 coluna cabendo na altura do slide (sem rolagem),
  // com a altura de cada faixa tirada do peso intrínseco do tipo (título compacto).
  if (key === 'stack' && (!manterVagas || pares.length) && fila.length > 0) {
    return {
      colunas: [1],
      linhas: fila.map((id) => pesoDoTipo(porId.get(id)!.type)),
      areas: fila.map((id) => [id]),
      ...(manterVagas && { vagas: [] }),
    };
  }
  // Não deixar um título ou parágrafo avulso deslocar os pares em uma célula.
  if (key === 'columns' && pares.length) {
    const formulas = new Map(pares);
    const areas: BlockId[][] = [];
    const linhas: number[] = [];
    for (let i = 0; i < fila.length; i++) {
      const id = fila[i]!;
      const formula = formulas.get(id);
      areas.push([id, formula ?? id]);
      linhas.push(pesoDoTipo(formula ? 'equacao' : porId.get(id)!.type));
      if (formula) i++;
    }
    return { colunas: [1, 1], linhas, areas, ...(manterVagas && { vagas: [] }) };
  }
  // 2 colunas: distribui os corpos em duas colunas equilibradas (com título acima, se houver).
  if (key === 'columns' && !manterVagas && fila.length > 0) {
    const titulos = fila.filter((id) => porId.get(id)?.type === 'titulo');
    const corpos = fila.filter((id) => porId.get(id)?.type !== 'titulo');
    const temTituloTopo = titulos.length === 1 && fila[0] === titulos[0] && corpos.length >= 2;
    const itens = temTituloTopo ? corpos : fila;
    if (itens.length >= 2) {
      const linhasAreas: BlockId[][] = [];
      const pesosLinhas: number[] = [];
      if (temTituloTopo) {
        linhasAreas.push([titulos[0]!, titulos[0]!]);
        pesosLinhas.push(pesoDoTipo('titulo'));
      }
      for (let i = 0; i < itens.length; i += 2) {
        const esq = itens[i]!;
        const dir = itens[i + 1] ?? esq;
        linhasAreas.push([esq, dir]);
        // A linha é tão alta quanto o bloco mais exigente dos dois.
        pesosLinhas.push(Math.max(pesoDoTipo(porId.get(esq)!.type), pesoDoTipo(porId.get(dir)!.type)));
      }
      const cargaDaColuna = (indice: 0 | 1) =>
        somar(linhasAreas.map((linha) => (linha[0] === linha[1] ? 0 : pesoDoTipo(porId.get(linha[indice]!)!.type))));
      const colunas = limitarRazao([cargaDaColuna(0), cargaDaColuna(1)], RAZAO_MAXIMA_DAS_COLUNAS);
      return { colunas, linhas: pesosLinhas, areas: linhasAreas };
    }
  }
  const dono = new Map<string, BlockId>();
  const livres = new Set(fila);

  for (const vaga of vagas) {
    const mesmoTipo = fila.find((id) => livres.has(id) && porId.get(id)!.type === TIPO_DA_VAGA[vaga]);
    if (mesmoTipo) {
      dono.set(vaga, mesmoTipo);
      livres.delete(mesmoTipo);
    }
  }
  for (const vaga of vagas) {
    if (dono.has(vaga)) continue;
    const proximo = fila.find((id) => livres.has(id));
    if (proximo) {
      dono.set(vaga, proximo);
      livres.delete(proximo);
    }
  }

  // Com as áreas mantidas, a vaga do tipo da equação é pequena em todo preset: a equação sozinha ficava
  // espremida ali, com o resto do slide vazio. Blocos pesados passam para a maior vaga livre.
  if (manterVagas) {
    const caixas = retangulos(preset);
    const peso = (vaga: string): number => {
      const caixa = caixas.get(vaga)!;
      return somar(preset.colunas.slice(caixa.c0, caixa.c1)) * somar(preset.linhas.slice(caixa.l0, caixa.l1));
    };
    for (const [vaga, id] of [...dono]) {
      if (!TIPOS_PESADOS.has(porId.get(id)!.type)) continue;
      const maiorLivre = vagas.filter((candidata) => !dono.has(candidata)).sort((a, b) => peso(b) - peso(a))[0];
      if (maiorLivre && peso(maiorLivre) > peso(vaga) * GANHO_MINIMO) {
        dono.delete(vaga);
        dono.set(maiorLivre, id);
      }
    }
  }

  // As vagas sem dono saem antes de renomear (os nomes do preset não colidem com os blocos).
  let grade = copiar(preset);
  if (manterVagas) {
    const caixas = retangulos(preset);
    const reservadas: Retangulo[] = vagas.filter((vaga) => !dono.has(vaga)).map((vaga) => ({ ...caixas.get(vaga)! }));
    grade.vagas = reservadas;
  } else for (const vaga of vagas) if (!dono.has(vaga)) grade = remover(grade, vaga);
  grade.areas = grade.areas.map((linha) => linha.map((nome) => (nome === VAZIO ? VAZIO : (dono.get(nome) ?? VAZIO))));
  for (const id of fila.filter((id) => livres.has(id))) {
    const ultimo = ordemDeLeitura(grade).at(-1) ?? null;
    grade = inserirJunto(grade, id, ultimo, true, undefined, {
      novo: pesoDoTipo(porId.get(id)!.type),
      vizinho: ultimo ? pesoDoTipo(porId.get(ultimo)!.type) : 1,
    });
  }
  if (pares.length) {
    // As divisões das vagas excedentes também podem mudar a ordem espacial.
    // Reatribuir só os nomes preserva a geometria e as vagas reservadas.
    const nomes = new Map(ordemDeLeitura(grade).map((id, i) => [id, fila[i]!]));
    grade.areas = grade.areas.map((linha) => linha.map((id) => nomes.get(id) ?? id));
  }
  return grade;
}

/**
 * Composição automática a partir dos blocos: o título vira uma faixa compacta no
 * topo e o corpo se organiza pelos pesos intrínsecos. Blocos pesados (figura,
 * tabela, código, timeline, equação) ganham a largura toda; os leves entram em
 * pares, em duas colunas proporcionais. Sem blocos, uma célula vazia.
 */
export function comporAutomatico(blocos: readonly { id: BlockId; type: BlockType }[]): Grade {
  if (!blocos.length) return { colunas: [1], linhas: [1], areas: [[VAZIO]] };
  const ordem = blocos.map((b) => b.id);
  if (paresDeLeitura(blocos, ordem).length) return gradeDoLayout('columns', blocos, ordem);
  const titulo = blocos.find((bloco) => bloco.type === 'titulo');
  const corpo = blocos.filter((bloco) => bloco !== titulo);
  if (!corpo.length) return { colunas: [1], linhas: [1], areas: [[titulo!.id]] };

  type Linha = { ids: BlockId[]; pesos: number[]; altura: number };
  const linhas: Linha[] = [];
  let par: { id: BlockId; peso: number }[] = [];
  const fecharPar = () => {
    if (!par.length) return;
    linhas.push({
      ids: par.map((item) => item.id),
      pesos: par.map((item) => item.peso),
      altura: Math.max(...par.map((item) => item.peso)),
    });
    par = [];
  };
  for (const bloco of corpo) {
    const peso = pesoDoTipo(bloco.type);
    // Um bloco pesado precisa da largura toda: fecha o par pendente e ganha a linha.
    if (TIPOS_PESADOS.has(bloco.type)) {
      fecharPar();
      linhas.push({ ids: [bloco.id], pesos: [peso], altura: peso });
      continue;
    }
    par.push({ id: bloco.id, peso });
    if (par.length === 2) fecharPar();
  }
  fecharPar();

  const duasColunas = linhas.some((linha) => linha.ids.length === 2);
  let colunas: number[];
  if (duasColunas) {
    let esquerda = 0;
    let direita = 0;
    for (const linha of linhas) {
      if (linha.ids.length !== 2) continue;
      esquerda += linha.pesos[0]!;
      direita += linha.pesos[1]!;
    }
    colunas = limitarRazao([esquerda || 1, direita || 1], RAZAO_MAXIMA_DAS_COLUNAS);
  } else colunas = [1];

  const areas: string[][] = [];
  const pesosLinhas: number[] = [];
  if (titulo) {
    pesosLinhas.push(pesoDoTipo('titulo'));
    areas.push(colunas.map(() => titulo.id));
  }
  for (const linha of linhas) {
    pesosLinhas.push(linha.altura);
    areas.push(linha.ids.length === 1 && colunas.length === 2 ? [linha.ids[0]!, linha.ids[0]!] : linha.ids);
  }
  return { colunas, linhas: pesosLinhas, areas };
}

/** Caracteres "leves" (sem contar espaços repetidos) de um texto. */
const caracteres = (texto: string): number => texto.replace(/\s+/g, ' ').trim().length;
/** Linhas não vazias de um texto. */
const linhasDe = (texto: string): number => (texto.trim() ? texto.trim().split(/\r?\n/).length : 0);
/** Piso absoluto de uma faixa: 15% do total, como no arrasto das divisórias. */
const pisoDoTotal = (total: number): number => PISO_DA_FAIXA * total;

/**
 * Carga de conteúdo de um bloco: quanta LARGURA o bloco pede. Conta só o que já
 * está no dado (caracteres e linhas de texto/código, células de tabela, eventos de
 * timeline) mais o peso do tipo; não mede o DOM.
 */
export function cargaDoBloco(bloco: Block): number {
  switch (bloco.type) {
    case 'texto':
      return 0.35 + caracteres(bloco.data.texto) / 240 + linhasDe(bloco.data.texto) / 8;
    case 'lista':
      return 0.3 + bloco.data.itens.length * 0.16 + caracteres(bloco.data.itens.join(' ')) / 600;
    case 'codigo':
      return 0.4 + linhasDe(bloco.data.codigo) * 0.08 + caracteres(bloco.data.codigo) / 900;
    case 'tabela': {
      const celulas = bloco.data.linhas.length * Math.max(1, bloco.data.cabecalhos.length);
      return 0.4 + celulas * 0.07;
    }
    case 'equacao':
      return pesoDoTipo('equacao') + caracteres(bloco.data.latex ?? bloco.data.numerador ?? '') / 200;
    case 'timeline':
      return pesoDoTipo('timeline') + bloco.data.eventos.length * 0.08;
    case 'citacao':
      return 0.35 + caracteres(bloco.data.texto) / 240;
    case 'titulo':
      return pesoDoTipo('titulo') + caracteres(bloco.data.titulo) / 160;
    default:
      return pesoDoTipo(bloco.type);
  }
}

/**
 * Os pesos das colunas do slide balanceados pelo conteúdo: cada bloco soma a
 * própria carga nas colunas que ocupa (dividida pela largura do bloco). A razão
 * entre a coluna mais larga e a mais estreita não passa de 2,5:1 e ninguém fica
 * abaixo do piso de 15% — o mesmo do arrasto das divisórias.
 *
 * Devolve os pesos já prontos para `grid.colunas`; a contagem de colunas não muda.
 */
export function calcularPesosProporcionais(slide: Slide): number[] {
  const colunas = slide.grid.colunas;
  if (colunas.length < 2) return [...colunas];
  const carga = colunas.map(() => 0);
  const caixas = retangulos(slide.grid);
  for (const bloco of slide.blocks) {
    const caixa = caixas.get(bloco.id);
    if (!caixa) continue;
    const peso = cargaDoBloco(bloco);
    const largura = caixa.c1 - caixa.c0;
    for (let c = caixa.c0; c < caixa.c1; c++) carga[c] = (carga[c] ?? 0) + peso / largura;
  }
  const somaCarga = somar(carga);
  if (!(somaCarga > 0)) return colunas.map(() => 1);
  const totalAtual = somar(colunas) || colunas.length;
  const proporcionais = carga.map((valor, indice) => (valor > 0 ? (valor / somaCarga) * totalAtual : colunas[indice]!));
  const limitados = limitarRazao(proporcionais, RAZAO_MAXIMA_DAS_COLUNAS);
  const totalLimitado = somar(limitados) || 1;
  return limitados.map((peso) => Math.max(peso, pisoDoTotal(totalLimitado)));
}

/**
 * Densidades de conteúdo por slide: mudam `slide.contentScale` e valem só para o
 * slide atual. Os valores ficam na grade de 10% do controle global de zoom.
 */
export const DENSIDADES_DO_SLIDE = [
  { id: 'compacto', escala: 0.9 },
  { id: 'equilibrado', escala: 1 },
  { id: 'generoso', escala: 1.2 },
] as const;

export type DensidadeDoSlide = (typeof DENSIDADES_DO_SLIDE)[number]['id'];
