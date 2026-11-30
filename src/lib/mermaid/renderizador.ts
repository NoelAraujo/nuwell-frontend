import { CacheMermaid } from './cache.ts';
import { ErroMermaid, erroDeRenderizacao } from './erro.ts';
import { chaveCacheMermaid } from './hash.ts';
import { CONFIG_DOMPURIFY, sanitizarSvg } from './sanitizar.ts';
import { fonteMermaid, temaAtual, variaveisTema, type TemaMermaid } from './tema.ts';

/** Muda quando o formato da cache/sanitização muda; invalida as entradas antigas. */
const VERSAO_RENDERIZADOR = 'mermaid-1';
const LIMITE_FONTE = 50_000;
const TIMEOUT_PADRAO_MS = 12_000;
const LIMITE_CACHE_PADRAO = 32;

export interface MermaidApi {
  initialize(config: Record<string, unknown>): void;
  render(id: string, fonte: string): Promise<string | { svg: string }>;
}

export interface ResultadoRenderizacaoMermaid {
  svg: string;
  tema: TemaMermaid;
  doCache: boolean;
}

export interface OpcoesRenderizacaoMermaid {
  tema?: TemaMermaid;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface OpcoesRenderizadorMermaid {
  carregar?: () => Promise<MermaidApi | { default: MermaidApi }>;
  timeoutMs?: number;
  limiteCache?: number;
}

type ModuloMermaid = MermaidApi | { default: MermaidApi };

function extrairApi(modulo: ModuloMermaid): MermaidApi {
  if ('default' in modulo) return modulo.default;
  return modulo as MermaidApi;
}

async function carregarMermaidPadrao(): Promise<MermaidApi> {
  const modulo = (await import('mermaid')) as unknown as ModuloMermaid;
  return extrairApi(modulo);
}

function erroDeAbort(): Error {
  if (typeof DOMException !== 'undefined') return new DOMException('Renderização Mermaid cancelada.', 'AbortError');
  const erro = new Error('Renderização Mermaid cancelada.');
  erro.name = 'AbortError';
  return erro;
}

export function ehAbortMermaid(cause: unknown): boolean {
  return cause instanceof Error && cause.name === 'AbortError';
}

/** Corre uma promessa contra um relógio (e um AbortSignal opcional). */
export function comTempoLimite<T>(promessa: Promise<T>, ms: number, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) {
      reject(erroDeAbort());
      return;
    }
    let encerrada = false;
    const finalizar = (acao: () => void) => {
      if (encerrada) return;
      encerrada = true;
      clearTimeout(relogio);
      signal?.removeEventListener('abort', aoAbortar);
      acao();
    };
    const relogio = setTimeout(
      () => {
        finalizar(() =>
          reject(
            new ErroMermaid(
              'tempo',
              `O diagrama Mermaid demorou mais de ${Math.max(1, Math.round(ms / 1000))} s para renderizar.`,
            ),
          ),
        );
      },
      Math.max(1, ms),
    );
    const aoAbortar = () => finalizar(() => reject(erroDeAbort()));
    signal?.addEventListener('abort', aoAbortar, { once: true });
    promessa.then(
      (valor) => finalizar(() => resolve(valor)),
      (erro) => finalizar(() => reject(erro)),
    );
  });
}

interface SanitizadorDom {
  sanitize(entrada: string, config?: unknown): string;
}

let dompurifyPromessa: Promise<SanitizadorDom | null> | null = null;

/** DOMPurify é a segunda camada; no Node ele não tem DOM e a allowlist pura basta. */
async function carregarDomPurify(): Promise<SanitizadorDom | null> {
  dompurifyPromessa ??= (async () => {
    try {
      const modulo = (await import('dompurify')) as unknown as { default?: SanitizadorDom } & Partial<SanitizadorDom>;
      const sanitizador = modulo.default ?? (modulo as SanitizadorDom);
      return typeof sanitizador?.sanitize === 'function' ? sanitizador : null;
    } catch {
      return null;
    }
  })();
  return dompurifyPromessa;
}

function normalizarFonte(fonte: string): string {
  const texto = String(fonte ?? '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!texto) throw new ErroMermaid('fonte-vazia', 'Adicione a fonte Mermaid para gerar o diagrama.');
  if (texto.length > LIMITE_FONTE) {
    throw new ErroMermaid('fonte-longa', 'A fonte Mermaid excede o limite de 50 mil caracteres.');
  }
  return texto;
}

function extrairSvg(resultado: string | { svg: string }): string {
  const svg = typeof resultado === 'string' ? resultado : resultado?.svg;
  if (typeof svg !== 'string' || !/<svg[\s>]/i.test(svg)) {
    throw new ErroMermaid('renderizacao', 'O Mermaid não devolveu um SVG válido.');
  }
  return svg;
}

interface EstadoRenderizador {
  cache: CacheMermaid;
  carregar: () => Promise<ModuloMermaid>;
  timeoutMs: number;
  api: Promise<MermaidApi> | null;
  fila: Promise<void>;
  temaInicializado: TemaMermaid | null;
  sequencia: number;
}

async function sanitizarComDom(svg: string): Promise<string> {
  const sanitizador = await carregarDomPurify();
  if (!sanitizador) return svg;
  return sanitizarSvg(sanitizador.sanitize(svg, CONFIG_DOMPURIFY));
}

function inicializar(api: MermaidApi, tema: TemaMermaid, estado: EstadoRenderizador): void {
  if (estado.temaInicializado === tema) return;
  api.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: tema === 'escuro' ? 'dark' : 'default',
    themeVariables: variaveisTema(tema),
    fontFamily: fonteMermaid(),
    // v12: o `htmlLabels` de cada diagrama está depreciado; o global é o que vale.
    htmlLabels: false,
    flowchart: { useMaxWidth: true },
    sequence: { useMaxWidth: true, wrap: true },
    class: { useMaxWidth: true },
    gantt: { useMaxWidth: true },
    pie: { useMaxWidth: true },
    er: { useMaxWidth: true },
    journey: { useMaxWidth: true },
    gitGraph: { useMaxWidth: true },
    mindmap: { useMaxWidth: true },
    timeline: { useMaxWidth: true },
  });
  estado.temaInicializado = tema;
}

async function renderizarNoEstado(
  estado: EstadoRenderizador,
  fonte: string,
  opcoes: OpcoesRenderizacaoMermaid,
): Promise<ResultadoRenderizacaoMermaid> {
  const tema = opcoes.tema ?? temaAtual();
  const chave = chaveCacheMermaid(fonte, tema, VERSAO_RENDERIZADOR);
  const cacheado = estado.cache.obter(chave);
  if (cacheado !== undefined) return { svg: cacheado, tema, doCache: true };

  const tarefa = async (): Promise<ResultadoRenderizacaoMermaid> => {
    const novamente = estado.cache.obter(chave);
    if (novamente !== undefined) return { svg: novamente, tema, doCache: true };

    if (!estado.api) {
      estado.api = Promise.resolve(estado.carregar()).then(extrairApi);
      estado.api.catch(() => {
        estado.api = null;
      });
    }
    const api = await estado.api;
    inicializar(api, tema, estado);
    const id = `nuwell-mermaid-${++estado.sequencia}`;
    const bruto = extrairSvg(
      await comTempoLimite(api.render(id, fonte), opcoes.timeoutMs ?? estado.timeoutMs, opcoes.signal),
    );
    const limpo = await sanitizarComDom(sanitizarSvg(bruto));
    if (!/<svg[\s>]/i.test(limpo) || !/(?:<path|<rect|<text|<line|<circle|<polyline|<polygon|<ellipse)/i.test(limpo)) {
      throw new ErroMermaid('sanitizacao', 'O SVG do diagrama ficou vazio depois da sanitização.');
    }
    estado.cache.guardar(chave, limpo);
    return { svg: limpo, tema, doCache: false };
  };

  const resultado = estado.fila.then(tarefa, tarefa);
  estado.fila = resultado.then(
    () => undefined,
    () => undefined,
  );
  try {
    return await resultado;
  } catch (cause) {
    if (cause instanceof ErroMermaid || ehAbortMermaid(cause)) throw cause;
    throw erroDeRenderizacao(cause);
  }
}

export interface RenderizadorMermaid {
  renderizar(fonte: string, opcoes?: OpcoesRenderizacaoMermaid): Promise<ResultadoRenderizacaoMermaid>;
  limparCache(): void;
  tamanhoCache(): number;
}

export function criarRenderizadorMermaid(opcoes: OpcoesRenderizadorMermaid = {}): RenderizadorMermaid {
  const estado: EstadoRenderizador = {
    cache: new CacheMermaid(opcoes.limiteCache ?? LIMITE_CACHE_PADRAO),
    carregar: opcoes.carregar ?? carregarMermaidPadrao,
    timeoutMs: opcoes.timeoutMs ?? TIMEOUT_PADRAO_MS,
    api: null,
    fila: Promise.resolve(),
    temaInicializado: null,
    sequencia: 0,
  };
  return {
    renderizar(fonte, opcoesRenderizacao = {}) {
      let texto: string;
      try {
        texto = normalizarFonte(fonte);
      } catch (cause) {
        return Promise.reject(cause);
      }
      return renderizarNoEstado(estado, texto, opcoesRenderizacao);
    },
    limparCache: () => estado.cache.limpar(),
    tamanhoCache: () => estado.cache.tamanho,
  };
}

const padrao = criarRenderizadorMermaid();

export const renderizarMermaid = padrao.renderizar;
export const limparCacheMermaid = padrao.limparCache;
export const tamanhoCacheMermaid = padrao.tamanhoCache;
