import { z } from 'zod';
import { apiFetch } from '../backend/apiFetch';
import { readCanonicalJson } from '../backend/http';

/**
 * Contrato do resumo público de métricas (`GET /api/stats`).
 *
 * Espelha `nuwell-backend/src/contracts/stats.contract.js`. A resposta chega
 * dentro do envelope canônico `{ success, data, requestId }` aplicado pelo
 * backend; `readCanonicalJson` desembrulha e valida.
 */
export const FormatoEstatisticasSchema = z.object({
  formato: z.string(),
  periodo: z.number(),
  total: z.number(),
  participacao: z.number(),
});

export const SemanaEstatisticasSchema = z.object({
  inicio: z.string(),
  aulasEntregues: z.number(),
});

export const ResumoEstatisticasSchema = z.object({
  atualizadoEm: z.string(),
  janela: z.object({
    dias: z.number(),
    inicio: z.string(),
    fim: z.string(),
  }),
  periodo: z.object({
    aulasEntregues: z.number(),
    alunosEmAula: z.number(),
    professoresAtivos: z.number(),
    slidesCriados: z.number(),
    visitasHome: z.number(),
    visitasDocs: z.number(),
    importacoes: z.number(),
    sessoesAbertas: z.number(),
    doacoesAbertas: z.number(),
    convitesCopiados: z.number(),
    cliquesDoAluno: z.number(),
  }),
  total: z.object({
    aulasEntregues: z.number(),
    alunosEmAula: z.number(),
    slidesCriados: z.number(),
    importacoes: z.number(),
  }),
  janelaAnterior: z.object({
    professoresAtivos: z.number(),
  }),
  semanas: z.array(SemanaEstatisticasSchema),
  formatos: z.array(FormatoEstatisticasSchema),
  retencao: z.object({
    janelaDias: z.number(),
    contadoresDias: z.number(),
    esbocosDias: z.number(),
  }),
});

export type FormatoEstatisticas = z.infer<typeof FormatoEstatisticasSchema>;
export type ResumoEstatisticas = z.infer<typeof ResumoEstatisticasSchema>;

export const MENSAGEM_ERRO_ESTATISTICAS = 'Não foi possível carregar os números agora.';

/**
 * Busca o resumo público. Erros de rede, HTTP e de contrato são propagados
 * para a tela decidir entre estado de erro e de carregamento; a página nunca
 * inventa números.
 */
export async function carregarEstatisticas(signal?: AbortSignal): Promise<ResumoEstatisticas> {
  const resposta = await apiFetch('/api/stats', {
    signal,
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });

  return readCanonicalJson(resposta, ResumoEstatisticasSchema, MENSAGEM_ERRO_ESTATISTICAS);
}
