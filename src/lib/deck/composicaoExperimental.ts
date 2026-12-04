import {
  PESO_INTRINSECO_BLOCO,
  ordemDeLeitura,
  retangulos,
  validarGrade,
  VAZIO,
  type Grade,
  type Retangulo,
} from './grade';
import type { BlockId, Slide } from '../types';

export interface AreaDeComposicao {
  id: BlockId;
  membros: BlockId[];
  caixa: Retangulo;
}

export interface SelecaoDeComposicao {
  selecionados: readonly BlockId[];
  alternar: (id: BlockId) => void;
}

function caixaUnificavel(grade: Grade, ids: readonly BlockId[]): Retangulo | null {
  const caixas = retangulos(grade);
  const partes = ids.map((id) => caixas.get(id));
  if (partes.length < 2 || partes.some((caixa) => !caixa)) return null;
  const caixa = {
    c0: Math.min(...partes.map((parte) => parte!.c0)),
    c1: Math.max(...partes.map((parte) => parte!.c1)),
    l0: Math.min(...partes.map((parte) => parte!.l0)),
    l1: Math.max(...partes.map((parte) => parte!.l1)),
  };
  const selecionados = new Set(ids);
  const completo = grade.areas
    .slice(caixa.l0, caixa.l1)
    .every((linha) => linha.slice(caixa.c0, caixa.c1).every((id) => selecionados.has(id)));
  return completo ? caixa : null;
}

export function areasDeComposicao(grade: Grade): AreaDeComposicao[] {
  const caixas = retangulos(grade);
  const porMembro = new Map<BlockId, AreaDeComposicao>();
  for (const membros of grade.unificacoes ?? []) {
    const caixa = caixaUnificavel(grade, membros);
    if (!caixa || membros.some((id) => porMembro.has(id))) continue;
    const area = { id: membros[0]!, membros, caixa };
    membros.forEach((id) => porMembro.set(id, area));
  }
  return [
    ...new Set(ordemDeLeitura(grade).map((id) => porMembro.get(id) ?? { id, membros: [id], caixa: caixas.get(id)! })),
  ];
}

export function unificarAreas(grade: Grade, selecionados: readonly BlockId[]): Grade | null {
  const areas = areasDeComposicao(grade);
  const unidas = areas.filter(({ id }) => selecionados.includes(id));
  if (unidas.length < 2) return null;
  const membros = unidas.flatMap((area) => area.membros);
  if (!caixaUnificavel(grade, membros)) return null;
  return {
    ...grade,
    unificacoes: [
      ...areas.filter((area) => area.membros.length > 1 && !unidas.includes(area)).map((area) => area.membros),
      membros,
    ],
  };
}

export function separarArea(grade: Grade, id: BlockId): Grade | null {
  const grupos = areasDeComposicao(grade).filter((area) => area.membros.length > 1);
  if (!grupos.some((area) => area.id === id)) return null;
  return { ...grade, unificacoes: grupos.filter((area) => area.id !== id).map((area) => area.membros) };
}

/** Converte áreas lógicas em uma grade real, subdividindo a altura para os membros de cada grupo. */
export function materializarComposicao(logica: string[][], areas: AreaDeComposicao[]): Grade | null {
  const largura = logica[0]!.length;
  const grade: Grade = { colunas: Array.from({ length: largura }, () => 1), linhas: [], areas: [], vagas: [] };
  const porId = new Map(areas.map((area) => [area.id, area]));
  const logicaGrade = { colunas: grade.colunas, linhas: logica.map(() => 1), areas: logica };
  const caixas = retangulos(logicaGrade);
  if (caixas.size !== areas.length || validarGrade(logicaGrade).length) return null;
  const faixa = [0];
  logica.forEach((linha, l) => {
    const quantas = Math.max(
      1,
      ...linha.map((id) => {
        const caixa = caixas.get(id);
        return caixa?.l0 === l ? (porId.get(id)?.membros.length ?? 1) : 1;
      }),
    );
    grade.linhas.push(...Array.from({ length: quantas }, () => 1 / quantas));
    for (let i = 0; i < quantas; i++) grade.areas.push(linha.map(() => VAZIO));
    faixa.push(grade.linhas.length);
  });
  for (const area of areas) {
    const caixa = caixas.get(area.id);
    if (!caixa) return null;
    const inicio = faixa[caixa.l0]!;
    const fim = faixa[caixa.l1]!;
    for (let l = inicio; l < fim; l++) {
      const membro = Math.floor(((l - inicio) * area.membros.length) / (fim - inicio));
      grade.areas[l]!.fill(area.membros[membro]!, caixa.c0, caixa.c1);
    }
  }
  logica.forEach((linha, l) =>
    linha.forEach((id, c) => {
      if (id === VAZIO) grade.vagas!.push({ c0: c, c1: c + 1, l0: faixa[l]!, l1: faixa[l + 1]! });
    }),
  );
  const grupos = areas.filter((area) => area.membros.length > 1).map((area) => area.membros);
  if (grupos.length) grade.unificacoes = grupos;
  return grade;
}

export function gradeAoPassar(slide: Slide, linhas: number, colunas: number): Grade | null {
  const areas = areasDeComposicao(slide.grid);
  if (linhas * colunas < areas.length) return null;
  const logica = Array.from({ length: linhas }, () => Array<string>(colunas).fill(VAZIO));
  const primeira = areas[0];
  const tituloNoTopo =
    primeira?.membros.length === 1 &&
    slide.blocks.some((bloco) => bloco.id === primeira.id && bloco.type === 'titulo') &&
    linhas > 1 &&
    (linhas - 1) * colunas >= areas.length - 1;
  if (tituloNoTopo) logica[0]!.fill(primeira.id);
  let indice = tituloNoTopo ? 1 : 0;
  for (const linha of logica) {
    for (let c = 0; c < colunas && indice < areas.length; c++) {
      if (linha[c] === VAZIO) linha[c] = areas[indice++]!.id;
    }
  }
  return materializarComposicao(logica, areas);
}

export function restaurarAlturaDoTitulo(slide: Slide): Grade | null {
  const { grid } = slide;
  if (grid.rolagem || (slide.layout === 'coluna' && grid.vagas === undefined)) return null;
  const titulos = new Set(slide.blocks.filter((bloco) => bloco.type === 'titulo').map((bloco) => bloco.id));
  const linhasTitulo = grid.areas.map((linha) => titulos.has(linha[0]!) && linha.every((id) => id === linha[0]));
  if (linhasTitulo.every(Boolean) || !linhasTitulo.some(Boolean)) return null;
  const total = (titulo: boolean) =>
    grid.linhas.reduce((soma, peso, l) => soma + (linhasTitulo[l] === titulo ? peso : 0), 0);
  const pesoTitulo = total(true);
  const mediaCorpo = total(false) / linhasTitulo.filter((titulo) => !titulo).length;
  return {
    ...grid,
    linhas: grid.linhas.map((peso, l) =>
      linhasTitulo[l] ? (peso / pesoTitulo) * PESO_INTRINSECO_BLOCO.titulo * mediaCorpo : peso,
    ),
  };
}
