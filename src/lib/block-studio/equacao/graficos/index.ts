import { parseAlignedLatex, splitAlignedLine } from '../../../slides/equationMorph/alignedEquationParser';
import { expandirDefinicoesAuxiliares } from './definicoesAuxiliares';
import type { ConfigSchema, ResultadoFerramenta } from './tipos';
export type { VisualizacaoHandle, ConfigSchema, ConfigField, ResultadoFerramenta } from './tipos';
const RENDER_TYPE: Record<string, string> = {
  explicit_2d: 'line_2d',
  ode_1st: 'ode_1st_order',
  ode_2nd: 'ode_2nd_order',
};

export interface PlotCandidate {
  id: string;
  kind: 'plot' | 'tool';
  type: string;
  label: string;
  confidence: number;
  params: Record<string, unknown>;
  plotCandidate: Record<string, unknown>;
}

export interface AnaliseExpressao {
  candidates: PlotCandidate[];
  errors: { code: string; message: string }[];
  rejection?: { reason: string };
}

type EngineModule = typeof import('./engine.bundle.js');

let enginePromise: Promise<EngineModule> | null = null;

/**
 * O motor de equações chega SOB DEMANDA (~3,5 MB com plotly, mathjs e o
 * anotador): a primeira expressão que precisa dele dispara o download e as
 * demais dividem a mesma promessa. Este módulo é bundlável para Node (testes
 * do motor) — CSS de apresentação fica nos componentes que renderizam.
 */
export function carregarMotor(): Promise<EngineModule> {
  enginePromise ??= import('./engine.bundle.js').catch((error: unknown) => {
    enginePromise = null;
    throw error;
  });
  return enginePromise;
}

/** Mensagem amigável para qualquer erro solto (`error.message` ou o valor cru). */
export function mensagemErro(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function safeClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const MENSAGEM_PADRAO = 'Falha ao analisar a expressão.';

/** A mensagem crua do motor: a string, o `.message`, o `.reason` ou o próprio valor. */
function mensagemCrua(value: unknown): string {
  if (typeof value === 'string') return value;
  const { message, reason } = (value ?? {}) as { message?: unknown; reason?: unknown };
  if (message) return String(message);
  if (reason) return String(reason);
  return String(value ?? MENSAGEM_PADRAO);
}

function messageOf(value: unknown): string {
  const message = mensagemCrua(value);
  return message
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(?:lt|#0*60);/gi, '<')
    .replace(/&(?:gt|#0*62);/gi, '>')
    .replace(/&(?:amp|#0*38);/gi, '&')
    .replace(/&(?:quot|#0*34);/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .trim();
}

export async function executarFerramenta(
  candidate: PlotCandidate,
  settings: Record<string, unknown> = {},
): Promise<ResultadoFerramenta> {
  const engine = await carregarMotor();
  return engine.executarAcao({ id: candidate.type, params: candidate.params }, settings);
}

export async function configuracoesCandidato(candidate: {
  plotCandidate: Record<string, unknown>;
}): Promise<ConfigSchema> {
  const engine = await carregarMotor();
  return engine.settingsSchema(candidate.plotCandidate);
}

export async function analisarExpressao(latex: unknown): Promise<AnaliseExpressao> {
  const source = String(latex ?? '').trim();
  if (!source) return { candidates: [], errors: [], rejection: { reason: 'Expressão vazia.' } };

  try {
    const engine = await carregarMotor();
    let combined: PlotCandidate | undefined;
    const aligned = parseAlignedLatex(source);
    if (aligned.env && aligned.lines.length > 1) {
      const rows = aligned.lines.map((line) => {
        const halves = splitAlignedLine(line);
        return halves ? `${halves.left}${halves.right}` : line;
      });
      const individual = await Promise.all(rows.map((row) => analisarExpressao(row)));
      const curves = individual.map((result) =>
        result.candidates.find((candidate) => candidate.plotCandidate.type === 'line_2d'),
      );
      if (curves.every((curve): curve is PlotCandidate => Boolean(curve))) {
        const variable = String(curves[0]!.plotCandidate.indepVar || 'x');
        if (curves.every((curve) => String(curve.plotCandidate.indepVar || 'x') === variable)) {
          const expressions = curves.flatMap((curve) =>
            Array.isArray(curve.plotCandidate.exprs) ? curve.plotCandidate.exprs : [curve.plotCandidate.expr],
          );
          const labels = curves.flatMap((curve, index) => {
            const exprs = Array.isArray(curve.plotCandidate.exprs)
              ? curve.plotCandidate.exprs
              : [curve.plotCandidate.expr];
            const left = rows[index]!.includes('=')
              ? rows[index]!.split('=')[0]!
                  .replace(/\\(?:left|right)/g, '')
                  .trim()
              : 'y';
            return exprs.map((expr) => `${left} = ${String(expr)}`);
          });
          combined = {
            id: 'explicit_2d',
            kind: 'plot',
            type: 'line_2d',
            label: `Gráfico conjunto · ${rows.length} equações`,
            confidence: 1,
            params: {},
            plotCandidate: { ...curves[0]!.plotCandidate, exprs: expressions, seriesLabels: labels },
          };
        }
      }
    }
    const volume = engine.detectarIntegralVolume(source);
    if (volume)
      return {
        candidates: [
          {
            id: 'integral_volume',
            kind: 'plot',
            type: 'integral_volume',
            label: String(volume.rotulo ?? 'Integral dupla · volume'),
            confidence: 1,
            params: {},
            plotCandidate: volume,
          },
        ],
        errors: [],
      };
    const analysis = engine.classifyEquationPlot(source);
    const detections = engine.classifyLatex(source);
    const candidates: PlotCandidate[] = combined ? [combined] : [];

    for (const detection of detections) {
      const id = String(detection?.type?.id || '');
      const sourceCandidate = detection?.params?.candidate as Record<string, unknown> | undefined;
      const rendererType = RENDER_TYPE[id] || id;
      if (!id || (combined && rendererType === 'line_2d')) continue;
      const label = String(detection.type.buttonLabel(detection.params) || id)
        .replace(/^[^\p{L}\p{N}|∑∏]+/u, '')
        .trim();
      if (!sourceCandidate) {
        const renderable = engine.isSupportedRenderType(rendererType);
        candidates.push({
          id,
          kind: renderable ? 'plot' : 'tool',
          type: rendererType,
          label,
          confidence: detection.confidence,
          params: detection.params,
          plotCandidate: { type: rendererType, latex: source },
        });
        continue;
      }
      if (!engine.isSupportedRenderType(rendererType)) continue;

      const matches = analysis.candidates.filter((candidate) => candidate.type === sourceCandidate.type);
      const branches = matches.length ? matches : [sourceCandidate];
      branches.forEach((branch, index) => {
        const plotCandidate = safeClone({ ...branch, type: rendererType } as Record<string, unknown>);
        candidates.push({
          kind: 'plot',
          id: branches.length > 1 ? `${id}:${index + 1}` : id,
          type: String(branch.type || sourceCandidate.type),
          label: branches.length > 1 ? `${label} · ramo ${index + 1}` : label,
          confidence: Number(detection.confidence) || 0,
          params: safeClone(
            Object.fromEntries(Object.entries(detection.params || {}).filter(([key]) => key !== 'candidate')) as Record<
              string,
              unknown
            >,
          ),
          plotCandidate,
        });
      });
    }

    const problem = engine.parseSimplexLatex(source);
    if (problem && engine.buildSimplexFeasibleRegionModel(problem)) {
      candidates.push({
        id: 'feasible_region',
        kind: 'plot',
        type: 'feasible_region',
        label: 'Região viável',
        confidence: 1,
        params: {},
        plotCandidate: { type: 'feasible_region', problem },
      });
    }

    if (analysis.error && !candidates.length) {
      const expandida = expandirDefinicoesAuxiliares(source);
      if (expandida) return analisarExpressao(expandida);
      return { candidates: [], errors: [{ code: 'analysis-error', message: messageOf(analysis.error) }] };
    }
    if (!candidates.some((candidate) => candidate.kind === 'plot')) {
      const expandida = expandirDefinicoesAuxiliares(source);
      if (expandida) {
        const alternativa = await analisarExpressao(expandida);
        if (alternativa.candidates.some((candidate) => candidate.kind === 'plot')) return alternativa;
      }
    }
    return {
      candidates,
      errors: [],
      ...(!candidates.length
        ? {
            rejection: safeClone(
              analysis.rejection || {
                reason: 'O classificador não encontrou uma família de figura renderizável para esta entrada.',
              },
            ),
          }
        : {}),
    };
  } catch (error) {
    return { candidates: [], errors: [{ code: 'analysis-error', message: messageOf(error) }] };
  }
}

/**
 * Escolhe o candidato renderizável: `auto` fica com o primeiro da lista, uma
 * família explícita casa pelo id da detecção ou pelo tipo do renderer.
 */
export function selecionarCandidato(
  analise: AnaliseExpressao,
  familia: string,
): { candidato: PlotCandidate | undefined; renderizaveis: PlotCandidate[] } {
  const renderizaveis = analise.candidates.filter((candidate) => candidate.kind === 'plot');
  const candidato =
    familia === 'auto'
      ? renderizaveis[0]
      : renderizaveis.find((candidate) => candidate.id === familia || candidate.plotCandidate.type === familia);
  return { candidato, renderizaveis };
}

const EIXOS = ['X', 'Y', 'Z'] as const;
const PREFIXOS_LIMITE = ['domain', 'window', 'phase'] as const;

/** Rejeita janelas/domínios cujo mínimo não é menor que o máximo. */
export function validarLimites(settings: Record<string, unknown>): void {
  for (const axis of EIXOS)
    for (const prefix of PREFIXOS_LIMITE) {
      const lower = settings[`${prefix}${axis}Min`];
      const upper = settings[`${prefix}${axis}Max`];
      if (
        lower !== undefined &&
        lower !== '' &&
        upper !== undefined &&
        upper !== '' &&
        Number(lower) >= Number(upper)
      ) {
        throw new Error(`O limite mínimo de ${axis.toLowerCase()} deve ser menor que o máximo.`);
      }
    }
}

export async function renderizarCandidato(
  container: HTMLElement,
  {
    candidate,
    settings = {},
    signal,
  }: { candidate: Record<string, unknown>; settings?: Record<string, unknown>; signal?: AbortSignal } = {
    candidate: {},
  },
): Promise<import('./tipos').VisualizacaoHandle> {
  if (!candidate || !Object.keys(candidate).length)
    throw new TypeError('Selecione uma família compatível antes de renderizar.');
  const engine = await carregarMotor();
  return engine.renderEngineCandidate(container, candidate, settings, signal);
}
