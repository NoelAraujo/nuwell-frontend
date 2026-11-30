import type { FormatoEstatisticas, ResumoEstatisticas } from './api';

/** Toda a página é pt-BR, como o restante do produto. */
export const LOCALE_ESTATISTICAS = 'pt-BR';

const numero = new Intl.NumberFormat(LOCALE_ESTATISTICAS);

export function formatarNumero(valor: number): string {
  return numero.format(Number.isFinite(valor) ? valor : 0);
}

/** Data/hora completa para o "Atualizado em". Texto neutro se vier inválida. */
export function formatarDataHora(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return 'data indisponível';
  return new Intl.DateTimeFormat(LOCALE_ESTATISTICAS, {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(data);
}

/** Início da semana vem como `YYYY-MM-DD`; formata em UTC para não deslocar o dia. */
export function formatarDataCurta(iso: string): string {
  const data = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(data.getTime())) return iso;
  return new Intl.DateTimeFormat(LOCALE_ESTATISTICAS, {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  }).format(data);
}

/** Concordância explícita: "1 professor" e "23 professores" não saem do mesmo molde. */
export function textoProfessores(valor: number): string {
  return valor === 1 ? '1 professor' : `${formatarNumero(valor)} professores`;
}

export function textoAulasEntregues(valor: number): string {
  return valor === 1 ? '1 aula entregue' : `${formatarNumero(valor)} aulas entregues`;
}

export function fraseContexto(professores: number, aulas: number): string {
  return `entraram numa aula publicada por ${textoProfessores(professores)} e somam ${textoAulasEntregues(aulas)}.`;
}

export interface ResumoParaExibicao {
  numeroPrincipal: number;
  frase: string;
  maiorSemana: number;
  formatosComDados: FormatoEstatisticas[];
}

/**
 * Deriva da resposta apenas o que a tela desenha. Separado do componente para
 * que o caso vazio (sem semanas e sem formatos) tenha teste puro.
 */
export function prepararResumo(resumo: ResumoEstatisticas): ResumoParaExibicao {
  const formatosComDados = resumo.formatos.filter((item) => item.periodo > 0);
  const maiorSemana = Math.max(1, ...resumo.semanas.map((semana) => semana.aulasEntregues));

  return {
    numeroPrincipal: resumo.periodo.alunosEmAula,
    frase: fraseContexto(resumo.periodo.professoresAtivos, resumo.periodo.aulasEntregues),
    maiorSemana,
    formatosComDados,
  };
}

/** Altura/participação em % pronta para `style`, sempre entre 0 e 100. */
export function porcentagem(valor: number, total: number): string {
  if (!Number.isFinite(valor) || !Number.isFinite(total) || total <= 0) return '0%';
  const pct = Math.max(0, Math.min(100, (valor / total) * 100));
  return `${pct}%`;
}

/** Percentual textual arredondado, como no legado (`toFixed(0)`). */
export function formatarPorcentagem(fracao: number): string {
  const normalizada = Number.isFinite(fracao) ? Math.max(0, Math.min(1, fracao)) : 0;
  return `${(normalizada * 100).toFixed(0)}%`;
}

const ROTULOS_FORMATO: Record<string, string> = {
  tex: 'TeX',
  pptx: 'PPTX',
  md: 'Markdown',
  ipynb: 'Jupyter',
  image: 'Imagem',
  other: 'Outro',
};

/** Nome legível para o formato bruto que o backend devolve. */
export function rotuloFormato(formato: string): string {
  return ROTULOS_FORMATO[formato] ?? formato;
}
