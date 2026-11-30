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
  VAZIO,
  gradeDeTexto,
  inserirJunto,
  ordemDeLeitura,
  remover,
  retangulos,
  type Grade,
  type Retangulo,
} from './grade.ts';
import type { BlockId, BlockType, LayoutKey } from '../types';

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
  stack: gradeDeTexto([1], [0.24, 0.38, 0.38], ['title', 'intro', 'list']),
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
const TIPOS_PESADOS: ReadonlySet<BlockType> = new Set<BlockType>(['equacao']);
/** Só troca de vaga se a livre for pelo menos 25% maior (evita mexer à toa em empates). */
const GANHO_MINIMO = 1.25;
const somar = (valores: readonly number[]): number => valores.reduce((total, valor) => total + valor, 0);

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
  // Uma coluna: todos os blocos, na ordem de leitura atual, um por linha.
  if (preset.rolagem)
    return {
      colunas: [1],
      linhas: fila.map(() => 1),
      areas: fila.map((id) => [id]),
      rolagem: true,
      ...(manterVagas && { vagas: [] }),
    };
  // Empilhado: todos os blocos em 1 coluna cabendo na altura do slide (sem rolagem).
  if (key === 'stack' && !manterVagas && fila.length > 0) {
    return { colunas: [1], linhas: fila.map(() => 1), areas: fila.map((id) => [id]) };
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
        pesosLinhas.push(0.22);
      }
      const numLinhasCorpo = Math.ceil(itens.length / 2);
      const pesoCorpo = temTituloTopo ? 0.78 / numLinhasCorpo : 1;
      for (let i = 0; i < itens.length; i += 2) {
        const esq = itens[i]!;
        const dir = itens[i + 1] ?? esq;
        linhasAreas.push([esq, dir]);
        pesosLinhas.push(pesoCorpo);
      }
      return { colunas: [1, 1], linhas: pesosLinhas, areas: linhasAreas };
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
    grade = inserirJunto(grade, id, ultimo, true);
  }
  return grade;
}
