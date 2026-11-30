import { z } from 'zod';
import {
  EndLiveActivitySchema,
  LiveActivityKindSchema,
  LiveActivityProgressSchema,
  OpenResponseImageSchema,
  ReportOpenResponseSchema,
  ReportPoolAnswerSchema,
  ReportQuizAnswerSchema,
  StartOpenResponseActivitySchema,
  StartPoolActivitySchema,
  StartQuizActivitySchema,
} from './contratos/liveActivity.contract';
import type {
  LiveActivityKind,
  LiveActivityProgress,
  OpenResponseImage,
  ReportInteractiveRequest,
  StartInteractiveActivityRequest,
} from './liveActivity';
import { apiFetch, buildApiUrl } from './apiFetch';
import { readCanonicalJson, readStrictJson } from './http';
import { temBackend } from './configuracao';
import { temAssinaturaDeImagemValida, validarImagemRespostaAberta } from '../blocos/atividade/formatacao';
import { compactarFotoAlunoParaWebp } from '../blocos/atividade/midiaDoEnunciado';

export const hasLiveActivityBackend = temBackend;

const DATA_IMAGE_RASTER = /^data:image\/(?:png|jpe?g|gif|webp)(?:;charset=[\w-]+)?(?:;base64)?,[a-z0-9+/=%._,-]+$/i;

/**
 * Resolve e valida a URL de mídia exibida no monitor da atividade aberta.
 * - Prefixa a base da API em caminhos relativos seguros (`/api/...` sem `//` nem `..`).
 * - Permite `http:`/`https:` (sem credenciais embutidas), `blob:` e `data:image/(png|jpeg|gif|webp)`.
 * - Rejeita `javascript:`, `vbscript:`, `data:text/...`, `data:image/svg+xml`, `//...` (protocol-relative) e path traversal.
 */
export function resolveLiveActivityAssetUrl(url: string | null | undefined): string {
  const valor = String(url || '').trim();
  // eslint-disable-next-line no-control-regex -- rejeita de propósito caracteres de controle em URLs.
  if (!valor || /[\x00-\x20"'<>\\]/.test(valor)) return '';
  if (valor.startsWith('//') || /(?:^|\/)\.\.(?:\/|$)/.test(valor)) return '';
  if (/^blob:/i.test(valor)) return valor;
  if (/^data:/i.test(valor)) return DATA_IMAGE_RASTER.test(valor) ? valor : '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(valor)) {
    try {
      const parsed = new URL(valor);
      if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.username || parsed.password) {
        return '';
      }
      return valor;
    } catch {
      return '';
    }
  }
  if (!valor.startsWith('/api/')) return '';
  return buildApiUrl(valor);
}

function validarInicio(pedido: StartInteractiveActivityRequest) {
  if (pedido.kind === 'open-response.text') return StartOpenResponseActivitySchema.parse(pedido);
  if (pedido.kind === 'poll.multiple-choice') return StartPoolActivitySchema.parse(pedido);
  return StartQuizActivitySchema.parse(pedido);
}

function validarRelato(pedido: ReportInteractiveRequest) {
  if (pedido.kind === 'open-response.text') return ReportOpenResponseSchema.parse(pedido);
  if (pedido.kind === 'poll.multiple-choice') return ReportPoolAnswerSchema.parse(pedido);
  return ReportQuizAnswerSchema.parse(pedido);
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const sessao = (sessionId: string) => `/api/live-activity/${encodeURIComponent(sessionId)}`;

/** O `sessionId` vai no corpo do pedido (`request.sessionId`), não na rota. */
export async function startLiveActivity(
  request: StartInteractiveActivityRequest,
  token?: string,
): Promise<LiveActivityProgress> {
  const resposta = await apiFetch('/api/live-activity/start', {
    method: 'POST',
    headers: JSON_HEADERS,
    token,
    body: JSON.stringify(validarInicio(request)),
  });
  return readCanonicalJson(resposta, LiveActivityProgressSchema, 'Falha ao iniciar atividade ao vivo');
}

export async function fetchLiveActivityProgress(
  sessionId: string,
  kind: LiveActivityKind,
  activityId?: string,
  token?: string,
): Promise<LiveActivityProgress> {
  const consulta = new URLSearchParams({ kind: LiveActivityKindSchema.parse(kind) });
  if (activityId) consulta.set('activityId', activityId);
  const resposta = await apiFetch(`${sessao(sessionId)}/progress?${consulta}`, { token, cache: 'no-store' });
  return readCanonicalJson(resposta, LiveActivityProgressSchema, 'Falha ao buscar atividade ao vivo');
}

export async function reportLiveActivityProgress(
  sessionId: string,
  request: ReportInteractiveRequest,
  token?: string,
): Promise<LiveActivityProgress> {
  const resposta = await apiFetch(`${sessao(sessionId)}/progress`, {
    method: 'POST',
    headers: JSON_HEADERS,
    token,
    body: JSON.stringify(validarRelato(request)),
  });
  return readCanonicalJson(resposta, LiveActivityProgressSchema, 'Falha ao enviar resposta');
}

export async function endLiveActivity(
  sessionId: string,
  kind: LiveActivityKind,
  activityId: string,
  token?: string,
): Promise<LiveActivityProgress> {
  const corpo = EndLiveActivitySchema.parse({ kind, activityId });
  const resposta = await apiFetch(`${sessao(sessionId)}/end`, {
    method: 'POST',
    headers: JSON_HEADERS,
    token,
    body: JSON.stringify(corpo),
  });
  return readCanonicalJson(resposta, LiveActivityProgressSchema, 'Falha ao encerrar atividade ao vivo');
}

export interface EnvioImagemRespostaAberta {
  sessionId: string;
  activityId: string;
  studentId: string;
  image: File;
  token?: string;
}

export async function uploadOpenResponseImage({
  sessionId,
  activityId,
  studentId,
  image,
  token,
}: EnvioImagemRespostaAberta): Promise<OpenResponseImage> {
  const erroImagem = validarImagemRespostaAberta(image);
  if (erroImagem) throw new Error(erroImagem);
  const cabecalho = new Uint8Array(await image.slice(0, 12).arrayBuffer());
  if (!temAssinaturaDeImagemValida(cabecalho)) {
    throw new Error('O arquivo selecionado não possui assinatura de imagem válida.');
  }
  const compactada = await compactarFotoAlunoParaWebp(image);
  const formulario = new FormData();
  formulario.set('activityId', activityId);
  formulario.set('studentId', studentId);
  formulario.set('image', compactada);
  const resposta = await apiFetch(`${sessao(sessionId)}/open-response-image`, {
    method: 'POST',
    token,
    body: formulario,
  });
  return readCanonicalJson(resposta, OpenResponseImageSchema, 'Falha ao enviar imagem');
}

const RenameStudentResponseSchema = z
  .object({
    success: z.literal(true),
    name: z.string().trim().min(1).max(64),
  })
  .strict();

/**
 * Registra ou atualiza o nome escolhido pelo aluno na sessão do backend (`/api/live-activity/:sessionId/student/rename`).
 */
export async function renameStudent(
  sessionId: string,
  name: string,
  studentId?: string,
  token?: string,
): Promise<{ success: boolean; name: string }> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('O nome do aluno não pode ser vazio.');
  }
  const resposta = await apiFetch(`${sessao(sessionId)}/student/rename`, {
    method: 'POST',
    headers: JSON_HEADERS,
    token,
    body: JSON.stringify({ name: trimmed, studentId }),
  });
  return readStrictJson(resposta, RenameStudentResponseSchema, 'Falha ao registrar nome do aluno');
}

/**
 * Pede ao servidor um nome de animal ainda não usado na sessão. O aluno entra sem informar nenhum dado
 * pessoal; se já tiver nome (recarga da página), o servidor devolve o mesmo.
 */
export async function atribuirNomeAluno(
  sessionId: string,
  studentId?: string,
  token?: string,
): Promise<{ success: boolean; name: string }> {
  const resposta = await apiFetch(`${sessao(sessionId)}/student/rename`, {
    method: 'POST',
    headers: JSON_HEADERS,
    token,
    body: JSON.stringify({ studentId }),
  });
  return readStrictJson(resposta, RenameStudentResponseSchema, 'Falha ao obter o nome do aluno');
}
