import { z } from 'zod';

/**
 * Contrato do rascunho colaborativo de código.
 *
 * Esta rota não faz parte do contrato gerado de `live-activity`; os schemas
 * abaixo são o formato compartilhado desta rodada com o backend:
 * `GET /api/code-activity/:sessionId/draft` e
 * `PATCH /api/code-activity/:sessionId/draft`.
 */
export const CodeDraftDocumentSchema = z
  .object({
    codigo: z.string(),
    revisao: z.number().int().nonnegative(),
    editor: z.enum(['student', 'teacher']),
    entregue: z.boolean(),
    // O backend pode usar epoch em ms (como o restante das atividades) ou ISO.
    atualizadoEm: z.union([z.number().int().nonnegative(), z.string().min(1)]),
  })
  .describe('Documento de código compartilhado entre aluno e professor.');

export const CodeDraftCommandSchema = z
  .object({
    tipo: z.enum(['editar', 'assumir', 'devolver', 'entregar']),
    revisao: z.number().int().nonnegative(),
    codigo: z.string().max(16_384).optional(),
  })
  .strict()
  .describe('Comando aplicado ao rascunho; a revisão evita sobrescrita silenciosa.');

export const CodeDraftPatchSchema = z
  .object({
    activityId: z.string().trim().min(1).max(120),
    studentId: z.string().trim().min(1).max(120).optional(),
    comando: CodeDraftCommandSchema,
  })
  .strict()
  .describe('Corpo aceito por PATCH /api/code-activity/:sessionId/draft.');

/** Resposta simples documentada; aceita também o envelope canônico por robustez. */
export const CodeDraftResponseSchema = z.union([
  z.object({ documento: CodeDraftDocumentSchema }),
  z.object({
    success: z.literal(true),
    data: z.object({ documento: CodeDraftDocumentSchema }),
  }),
]);

export type CodeDraftDocument = z.infer<typeof CodeDraftDocumentSchema>;
export type CodeDraftCommand = z.infer<typeof CodeDraftCommandSchema>;
export type CodeDraftPatchRequest = z.infer<typeof CodeDraftPatchSchema>;

export function desembrulharRespostaDraft(body: z.infer<typeof CodeDraftResponseSchema>): CodeDraftDocument {
  return 'documento' in body ? body.documento : body.data.documento;
}
