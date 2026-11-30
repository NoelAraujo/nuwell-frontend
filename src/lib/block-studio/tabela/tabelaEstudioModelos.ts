// Modelos prontos, dimensões e utilidades puras do estúdio de tabela;
// sem estado reativo, consumido por TabelaEstudio.svelte.

export const MAX_ARQUIVO_BYTES = 5 * 1024 * 1024;

export type TipoAlvoGrade = 'linha' | 'coluna' | 'celula';

export function letraColuna(indice: number): string {
  let n = indice;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

export const MODELOS_RAPIDOS: Array<{
  id: string;
  titulo: string;
  descricao: string;
  cabecalhos: string[];
  linhas: string[][];
}> = [
  {
    id: 'metricas',
    titulo: 'Dados numéricos',
    descricao: 'Pronto para mapa de calor e gráfico',
    cabecalhos: ['Região', 'Q1', 'Q2', 'Meta'],
    linhas: [
      ['Norte', '124', '168', '150'],
      ['Sul', '143', '192', '180'],
      ['Leste', '82', '115', '120'],
    ],
  },
  {
    id: 'comparativo',
    titulo: 'Comparativo',
    descricao: 'Critérios × alternativas lado a lado',
    cabecalhos: ['Critério', 'Opção A', 'Opção B'],
    linhas: [
      ['Custo', 'Baixo', 'Médio'],
      ['Desempenho', 'Bom', 'Alto'],
      ['Adoção', 'Rápida', 'Gradual'],
    ],
  },
  {
    id: 'cronograma',
    titulo: 'Cronograma',
    descricao: 'Etapas, responsáveis e status',
    cabecalhos: ['Etapa', 'Responsável', 'Prazo', 'Status'],
    linhas: [
      ['Pesquisa', 'Equipe UX', 'Semana 1', 'Concluído'],
      ['Protótipo', 'Design', 'Semana 2', 'Em curso'],
      ['Validação', 'Produto', 'Semana 3', 'Planejado'],
    ],
  },
  {
    id: 'limpa',
    titulo: 'Grade 3 × 3 limpa',
    descricao: 'Estrutura básica para preencher',
    cabecalhos: ['Coluna 1', 'Coluna 2', 'Coluna 3'],
    linhas: [
      ['', '', ''],
      ['', '', ''],
      ['', '', ''],
    ],
  },
];
