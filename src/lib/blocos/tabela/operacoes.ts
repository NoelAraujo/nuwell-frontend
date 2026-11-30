/**
 * Mutações estruturais imutáveis do bloco `tabela`.
 * Mantém sincronizados todos os metadados indexados por linha/coluna
 * (`destaques`, `estilo.alinhamentoColunas`, `mapaCalor.colunas`, `grafico.colunaX`/`series`/`serie`).
 */

import { clonarLinhas, compararCelulas, importarMatrizTabular, transporTabela } from './dados.ts';
import type { AlinhamentoTabela, DadosTabela, EstiloTabela, GraficoTabela, MapaCalorTabela } from './modelo.ts';

function trocar<T>(lista: T[], a: number, b: number) {
  [lista[a], lista[b]] = [lista[b]!, lista[a]!];
}

/** Desloca os destaques para baixo quando uma linha é inserida em `indice`. */
function deslocarDestaquesAoInserir(destaques: number[] | undefined, indice: number): number[] {
  return (destaques ?? []).map((i) => (i >= indice ? i + 1 : i));
}

function remapearIndiceColuna(
  idx: number,
  modo: 'inserir' | 'remover' | 'trocar',
  pos: number,
  alvo = pos,
): number | null {
  if (modo === 'inserir') return idx >= pos ? idx + 1 : idx;
  if (modo === 'remover') {
    if (idx === pos) return null;
    return idx > pos ? idx - 1 : idx;
  }
  if (idx === pos) return alvo;
  if (idx === alvo) return pos;
  return idx;
}

function remapearMetadadosColuna(
  dados: DadosTabela,
  modo: 'inserir' | 'remover' | 'trocar',
  pos: number,
  alvo = pos,
): Pick<Partial<DadosTabela>, 'estilo' | 'mapaCalor' | 'grafico'> {
  const patch: Pick<Partial<DadosTabela>, 'estilo' | 'mapaCalor' | 'grafico'> = {};

  if (dados.estilo?.alinhamentoColunas) {
    const novoAlinh: Record<number, AlinhamentoTabela> = {};
    for (const [k, v] of Object.entries(dados.estilo.alinhamentoColunas)) {
      const novo = remapearIndiceColuna(Number(k), modo, pos, alvo);
      if (novo !== null) novoAlinh[novo] = v;
    }
    const estilo: EstiloTabela = { ...dados.estilo };
    if (Object.keys(novoAlinh).length) estilo.alinhamentoColunas = novoAlinh;
    else delete estilo.alinhamentoColunas;
    patch.estilo = estilo;
  }

  if (dados.mapaCalor?.colunas?.length) {
    const novasCols = dados.mapaCalor.colunas
      .map((c) => remapearIndiceColuna(c, modo, pos, alvo))
      .filter((c): c is number => c !== null)
      .sort((a, b) => a - b);
    const mapa: MapaCalorTabela = { ...dados.mapaCalor };
    if (novasCols.length) mapa.colunas = [...new Set(novasCols)];
    else delete mapa.colunas;
    patch.mapaCalor = mapa;
  }

  if (dados.grafico) {
    const g: GraficoTabela = { ...dados.grafico };
    if (g.colunaX !== undefined) {
      const novoX = remapearIndiceColuna(g.colunaX, modo, pos, alvo);
      g.colunaX = novoX ?? 0;
    }
    if (g.series?.length) {
      const novasSeries = g.series
        .map((s) => remapearIndiceColuna(s, modo, pos, alvo))
        .filter((s): s is number => s !== null);
      if (novasSeries.length) {
        g.series = [...new Set(novasSeries)];
        g.serie = g.series[0];
      } else {
        delete g.series;
        delete g.serie;
      }
    } else if (g.serie !== undefined) {
      const novaSerie = remapearIndiceColuna(g.serie, modo, pos, alvo);
      if (novaSerie !== null) g.serie = novaSerie;
      else delete g.serie;
    }
    patch.grafico = g;
  }

  return patch;
}

export function adicionarLinhaTabela(
  dados: DadosTabela,
  pos: number,
): { patch: Partial<DadosTabela>; novoIndice: number } {
  const novas = clonarLinhas(dados.linhas);
  const idx = Math.max(0, Math.min(novas.length, pos));
  const nova = dados.cabecalhos.map((_, c) => (c === 0 ? `Item ${novas.length + 1}` : ''));
  novas.splice(idx, 0, nova);
  return { patch: { linhas: novas, destaques: deslocarDestaquesAoInserir(dados.destaques, idx) }, novoIndice: idx };
}

export function duplicarLinhaTabela(
  dados: DadosTabela,
  r: number,
): { patch: Partial<DadosTabela>; novoIndice: number } | null {
  if (r < 0 || r >= dados.linhas.length) return null;
  const novas = clonarLinhas(dados.linhas);
  const idx = r + 1;
  novas.splice(idx, 0, [...novas[r]!]);
  return { patch: { linhas: novas, destaques: deslocarDestaquesAoInserir(dados.destaques, idx) }, novoIndice: idx };
}

export function removerLinhaTabela(
  dados: DadosTabela,
  r: number,
): { patch: Partial<DadosTabela>; proximoIndice: number } | null {
  if (dados.linhas.length <= 1 || r < 0 || r >= dados.linhas.length) return null;
  const novas = clonarLinhas(dados.linhas);
  novas.splice(r, 1);
  const destaques = (dados.destaques ?? []).filter((i) => i !== r).map((i) => (i > r ? i - 1 : i));
  return { patch: { linhas: novas, destaques }, proximoIndice: Math.min(r, novas.length - 1) };
}

export function moverLinhaTabela(
  dados: DadosTabela,
  r: number,
  delta: -1 | 1,
): { patch: Partial<DadosTabela>; novoIndice: number } | null {
  const alvo = r + delta;
  if (r < 0 || r >= dados.linhas.length || alvo < 0 || alvo >= dados.linhas.length) return null;
  const novas = clonarLinhas(dados.linhas);
  trocar(novas, r, alvo);
  const destaques = (dados.destaques ?? []).map((i) => (i === r ? alvo : i === alvo ? r : i));
  return { patch: { linhas: novas, destaques }, novoIndice: alvo };
}

export function alternarDestaqueTabela(dados: DadosTabela, r: number): Partial<DadosTabela> {
  const prox = new Set(dados.destaques ?? []);
  if (prox.has(r)) prox.delete(r);
  else prox.add(r);
  return { destaques: [...prox].sort((a, b) => a - b) };
}

/** Aplica ordenação física nas linhas e remapeia `destaques` pela permutação resultante. */
export function aplicarOrdenacaoTabela(dados: DadosTabela, coluna: number, direcao: 1 | -1): Partial<DadosTabela> {
  const pares = dados.linhas.map((linha, indice) => ({ linha: [...linha], indice }));
  pares.sort((a, b) => compararCelulas(a.linha[coluna], b.linha[coluna], direcao));
  const mapaAntigoParaNovo = new Map<number, number>();
  pares.forEach((p, novoIdx) => mapaAntigoParaNovo.set(p.indice, novoIdx));
  const destaques = (dados.destaques ?? [])
    .map((antigo) => mapaAntigoParaNovo.get(antigo))
    .filter((i): i is number => i !== undefined)
    .sort((a, b) => a - b);
  return { linhas: pares.map((p) => p.linha), destaques };
}

export function adicionarColunaTabela(
  dados: DadosTabela,
  pos: number,
): { patch: Partial<DadosTabela>; novoIndice: number } {
  const idx = Math.max(0, Math.min(dados.cabecalhos.length, pos));
  const cabecalhos = [...dados.cabecalhos];
  cabecalhos.splice(idx, 0, `Coluna ${dados.cabecalhos.length + 1}`);
  const linhas = dados.linhas.map((l) => {
    const c = [...l];
    c.splice(idx, 0, '');
    return c;
  });
  return {
    patch: { cabecalhos, linhas, ...remapearMetadadosColuna(dados, 'inserir', idx) },
    novoIndice: idx,
  };
}

export function removerColunaTabela(
  dados: DadosTabela,
  c: number,
): { patch: Partial<DadosTabela>; proximoIndice: number } | null {
  if (dados.cabecalhos.length <= 1 || c < 0 || c >= dados.cabecalhos.length) return null;
  const cabecalhos = dados.cabecalhos.filter((_, idx) => idx !== c);
  const linhas = dados.linhas.map((l) => l.filter((_, idx) => idx !== c));
  return {
    patch: { cabecalhos, linhas, ...remapearMetadadosColuna(dados, 'remover', c) },
    proximoIndice: Math.min(c, cabecalhos.length - 1),
  };
}

export function moverColunaTabela(
  dados: DadosTabela,
  c: number,
  delta: -1 | 1,
): { patch: Partial<DadosTabela>; novoIndice: number } | null {
  const alvo = c + delta;
  if (c < 0 || c >= dados.cabecalhos.length || alvo < 0 || alvo >= dados.cabecalhos.length) return null;
  const cabecalhos = [...dados.cabecalhos];
  trocar(cabecalhos, c, alvo);
  const linhas = dados.linhas.map((l) => {
    const copy = [...l];
    trocar(copy, c, alvo);
    return copy;
  });
  return {
    patch: { cabecalhos, linhas, ...remapearMetadadosColuna(dados, 'trocar', c, alvo) },
    novoIndice: alvo,
  };
}

export function limparColunaTabela(dados: DadosTabela, c: number): Partial<DadosTabela> | null {
  if (c < 0 || c >= dados.cabecalhos.length) return null;
  return { linhas: dados.linhas.map((l) => l.map((v, idx) => (idx === c ? '' : v))) };
}

function resetarMetadadosDependentes(dados: DadosTabela): Partial<DadosTabela> {
  const patch: Partial<DadosTabela> = { destaques: [] };
  if (dados.estilo?.alinhamentoColunas) {
    const estilo = { ...dados.estilo };
    delete estilo.alinhamentoColunas;
    patch.estilo = estilo;
  }
  if (dados.mapaCalor?.colunas) {
    const mapa = { ...dados.mapaCalor };
    delete mapa.colunas;
    patch.mapaCalor = mapa;
  }
  if (dados.grafico) {
    const g = { ...dados.grafico };
    delete g.colunaX;
    delete g.series;
    delete g.serie;
    patch.grafico = g;
  }
  return patch;
}

export function transporDadosTabela(dados: DadosTabela): Partial<DadosTabela> {
  const t = transporTabela(dados.cabecalhos, dados.linhas);
  return { ...resetarMetadadosDependentes(dados), cabecalhos: t.cabecalhos, linhas: t.linhas };
}

export function substituirDadosTabular(dados: DadosTabela, texto: string): Partial<DadosTabela> | null {
  const imp = importarMatrizTabular(texto);
  if (!imp) return null;
  return { ...resetarMetadadosDependentes(dados), cabecalhos: imp.cabecalhos, linhas: imp.linhas };
}
