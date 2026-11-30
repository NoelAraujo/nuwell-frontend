/**
 * CONTRATO DO MOTOR DE EQUAÇÕES — versão 1 (TAREFA 3.3).
 *
 * Este arquivo é deliberadamente **somente declaração**: tipos, uniões e
 * constantes. Não importa nada — nem DOM, nem Svelte, nem Plotly, nem Three,
 * nem canvas, nem KaTeX/MathJax — e ainda não é importado por nenhum módulo.
 * Ele descreve a fronteira que a extração da TAREFA 3.4 vai implementar; não
 * muda o comportamento atual do motor.
 *
 * Regras do contrato (detalhadas em `docs/MOTOR-EQUACOES-API.md`):
 *
 * 1. A entrada é LaTeX + opções **já validadas** contra o schema da família.
 *    Não se aceita objeto de detecção: as detecções atuais carregam closures
 *    (por exemplo `limitAnalysis.evaluator`) e não são JSON-serializáveis.
 * 2. A saída é discriminada por `tipo`, sempre com `versao` e a lista de
 *    famílias suportadas. Rejeição usa um código de enum fechado; erro usa
 *    outro enum fechado.
 * 3. Toda execução é identificada por `OperacaoMotor`, exatamente os ids que
 *    `vendor/equation-engine/actions.js` já implementa.
 * 4. O motor analisa a entrada como estrutura de dados matemática. Nunca a
 *    executa como JavaScript, comando, arquivo ou rede.
 * 5. Limites são declarados aqui; `LIMITES_MOTOR` marca o que já é imposto
 *    hoje e o que é proposta desta versão.
 */

/** Versão do contrato. Mudança incompatível exige incremento. */
export const CONTRATO_VERSAO = 1 as const;

export type VersaoContrato = typeof CONTRATO_VERSAO;

/* ────────────────────────────── Famílias ────────────────────────────── */

/** As três famílias do registro original (`equation-type-registry`). */
export const FAMILIAS_SUPORTADAS = ['algebra', 'matrix', 'visualization'] as const;

export type FamiliaMotor = (typeof FAMILIAS_SUPORTADAS)[number];

/* ───────────────────────────── Operações ────────────────────────────── */

/**
 * Ids aceitos por `executarAcao` em `vendor/equation-engine/actions.js`.
 * `math.evaluate`, `classifyLatex` e `classifyEquationPlot` são funções
 * internas, não operações públicas deste contrato.
 */
export const OPERACOES_SUPORTADAS = [
  'limit',
  'determinant',
  'matrix_product',
  'gaussian',
  'root_finding',
  'summation',
  'simplex',
] as const;

export type OperacaoMotor = (typeof OPERACOES_SUPORTADAS)[number];

/* ───────────────────────── Catálogo dos 24 tipos ────────────────────── */

/**
 * Catálogo fechado dos 24 tipos do registro, na ordem de prioridade do motor.
 * `operacao` é `null` quando a família é somente de visualização (o cálculo
 * gráfico é feito pela camada de dados, não por `executarAcao`).
 */
export const TIPOS_SUPORTADOS = [
  { id: 'limit', familia: 'algebra', operacao: 'limit' },
  { id: 'determinant', familia: 'matrix', operacao: 'determinant' },
  { id: 'matrix_heatmap', familia: 'matrix', operacao: null },
  { id: 'matrix_product', familia: 'matrix', operacao: 'matrix_product' },
  { id: 'definite_integral', familia: 'visualization', operacao: null },
  { id: 'simplex', familia: 'algebra', operacao: 'simplex' },
  { id: 'indefinite_integral', familia: 'visualization', operacao: null },
  { id: 'gaussian', familia: 'algebra', operacao: 'gaussian' },
  { id: 'pde_heat', familia: 'visualization', operacao: null },
  { id: 'ode_2nd', familia: 'visualization', operacao: null },
  { id: 'ode_1st', familia: 'visualization', operacao: null },
  { id: 'root_finding', familia: 'algebra', operacao: 'root_finding' },
  { id: 'summation', familia: 'algebra', operacao: 'summation' },
  { id: 'vector_field_3d', familia: 'visualization', operacao: null },
  { id: 'vector_field_2d', familia: 'visualization', operacao: null },
  { id: 'parametric_surface_3d', familia: 'visualization', operacao: null },
  { id: 'parametric_3d', familia: 'visualization', operacao: null },
  { id: 'parametric_2d', familia: 'visualization', operacao: null },
  { id: 'linear_constraint', familia: 'visualization', operacao: null },
  { id: 'surface_3d_pm', familia: 'visualization', operacao: null },
  { id: 'surface_3d', familia: 'visualization', operacao: null },
  { id: 'contour_map', familia: 'visualization', operacao: null },
  { id: 'polar', familia: 'visualization', operacao: null },
  { id: 'explicit_2d', familia: 'visualization', operacao: null },
] as const;

export type TipoSuportado = (typeof TIPOS_SUPORTADOS)[number];

export type IdTipoMotor = TipoSuportado['id'];

/* ─────────────────────── Entrada (LaTeX + opções) ───────────────────── */

/** Onde a figura será usada; muda apenas o conjunto de opções permitidas. */
export type ContextoMotor = 'overlay' | 'slide';

/** Tipos de valor que uma configuração validada pode carregar. */
export type ValorOpcao = number | boolean | string | null;

/**
 * Configuração já validada pela camada de opções (schema da família).
 * A marca `validada: true` é o token de que o motor pode confiar no formato;
 * ainda assim ele revalida limites e chaves, porque o contrato é público.
 */
export interface ConfiguracaoValidada {
  readonly validada: true;
  readonly valores: Readonly<Record<string, ValorOpcao>>;
}

/**
 * Cancelamento mínimo, sem depender de `AbortSignal` (DOM) neste arquivo.
 * Na implementação, o adaptador converte `AbortSignal` para esta forma.
 */
export interface SinalCancelamento {
  readonly cancelado: boolean;
  aoCancelar(ouvinte: () => void): () => void;
}

export interface OpcoesMotor {
  readonly contexto: ContextoMotor;
  readonly configuracao: ConfiguracaoValidada;
  readonly sinal?: SinalCancelamento;
}

/** Pedido de classificação: o motor devolve candidatos/rejeição/erro. */
export interface EntradaAnalise {
  readonly latex: string;
  readonly opcoes: OpcoesMotor;
}

/**
 * Pedido de execução de uma operação. A detecção correspondente é resolvida
 * **dentro do motor** a partir do LaTeX; o chamador nunca envia um objeto de
 * detecção pronto (closures não atravessam a fronteira).
 */
export interface EntradaExecucao extends EntradaAnalise {
  readonly operacao: OperacaoMotor;
}

/* ─────────────────────────────── Saída ──────────────────────────────── */

/**
 * Renderizadores reconhecidos por `isSupportedRenderType`, mais os dois
 * complementos que não são tipos do registry (`matrix_heatmap`, `feasible_region`).
 */
export type TipoRenderizador =
  | 'line_2d'
  | 'surface_3d'
  | 'surface_3d_pm'
  | 'contour_map'
  | 'polar'
  | 'parametric_2d'
  | 'parametric_3d'
  | 'vector_field_2d'
  | 'vector_field_3d'
  | 'ode_1st_order'
  | 'ode_2nd_order'
  | 'pde_heat'
  | 'definite_integral'
  | 'indefinite_integral'
  | 'parametric_surface_3d'
  | 'linear_constraint'
  | 'matrix_heatmap'
  | 'feasible_region';

export interface CandidatoMotor {
  /** Id do tipo detectado (24 ids do catálogo). */
  readonly id: IdTipoMotor;
  readonly familia: FamiliaMotor;
  /** Rótulo pronto para o menu; pode ser vazio quando o tipo não tem botão. */
  readonly rotulo: string;
  /** Confiança do registro, no intervalo fechado [0, 1]. */
  readonly confianca: number;
  /** Renderizador sugerido para este candidato, quando houver. */
  readonly renderizador?: TipoRenderizador;
  /** Operação associada, quando o candidato abre uma ferramenta de cálculo. */
  readonly operacao?: OperacaoMotor;
  /** Dados do candidato, sempre JSON-safe (sem funções, ciclos ou BigInt). */
  readonly dados: Readonly<Record<string, unknown>>;
}

/** Campos comuns a toda resposta: versão e vocabulário suportado. */
export interface ResultadoBase {
  readonly versao: VersaoContrato;
  readonly familiasSuportadas: readonly FamiliaMotor[];
}

/** Códigos fechados de rejeição (a entrada é matemática, mas não é atendida). */
export type CodigoRejeicao =
  | 'entrada-vazia'
  | 'entrada-muito-longa'
  | 'profundidade-excedida'
  | 'entrada-nao-matematica'
  | 'expressao-invalida'
  | 'expressao-ambigua'
  | 'familia-nao-suportada'
  | 'tipo-nao-plotavel'
  | 'matriz-dimensao-excedida'
  | 'parametros-invalidos'
  | 'limite-excedido'
  | 'tempo-excedido'
  | 'cancelado'
  | 'falha-interna';

/** Códigos fechados de erro (a operação não pôde nem ser executada). */
export type CodigoErro =
  'operacao-nao-suportada' | 'entrada-invalida' | 'limite-excedido' | 'tempo-excedido' | 'cancelado' | 'falha-interna';

/** Detalhe opcional para explicar qual limite foi atingido. */
export interface DetalheLimite {
  readonly campo?: string;
  readonly limite?: number;
  readonly observado?: number;
}

export interface ResultadoCandidatos extends ResultadoBase {
  readonly tipo: 'candidatos';
  readonly latex: string;
  readonly candidatos: readonly CandidatoMotor[];
}

export interface ResultadoRejeitado extends ResultadoBase {
  readonly tipo: 'rejeitado';
  readonly codigo: CodigoRejeicao;
  /** Mensagem humana; não é chave de decisão — use `codigo`. */
  readonly motivo: string;
  readonly detalhe?: DetalheLimite;
  readonly operacao?: OperacaoMotor;
}

export interface ResultadoErro extends ResultadoBase {
  readonly tipo: 'erro';
  readonly codigo: CodigoErro;
  /** Mensagem humana; não é chave de decisão — use `codigo`. */
  readonly mensagem: string;
  readonly operacao?: OperacaoMotor;
}

/** Resposta da classificação: exatamente a tricotomia pedida pela TAREFA 3.3. */
export type RespostaAnalise = ResultadoCandidatos | ResultadoRejeitado | ResultadoErro;

export interface PassoMotor {
  readonly latex?: string;
  readonly texto?: string;
}

/** Resultado de uma operação de `actions.js` (limite, determinante, …). */
export interface ResultadoExecucao extends ResultadoBase {
  readonly tipo: 'resultado';
  readonly latex: string;
  readonly operacao: OperacaoMotor;
  readonly titulo: string;
  readonly passos: readonly PassoMotor[];
  readonly resultado: unknown;
  /** `true` quando um limite de passos/tamanho cortou a resposta. */
  readonly truncado: boolean;
}

/**
 * Resposta da execução. Reutiliza os mesmos códigos de rejeição/erro da
 * classificação e acrescenta o caso de sucesso `resultado`.
 */
export type RespostaExecucao = ResultadoExecucao | ResultadoRejeitado | ResultadoErro;

/** União total do contrato. */
export type RespostaMotor = RespostaAnalise | RespostaExecucao;

/* ───────────────────── Cancelamento e Worker (plano) ────────────────── */

/**
 * Protocolo do Worker dedicado. O `id` correlaciona pedido e resposta; um
 * `cancelar` só pode interromper o pedido de mesmo `id`. Nenhuma mensagem
 * carrega DOM, função ou objeto de detecção.
 */
export type MensagemParaWorker =
  | { readonly tipo: 'analisar'; readonly id: number; readonly entrada: EntradaAnalise }
  | { readonly tipo: 'executar'; readonly id: number; readonly entrada: EntradaExecucao }
  | { readonly tipo: 'cancelar'; readonly id: number };

export type MensagemDoWorker =
  | {
      readonly tipo: 'resposta';
      readonly id: number;
      readonly resposta: RespostaMotor;
      readonly tempoMs: number;
    }
  | { readonly tipo: 'cancelado'; readonly id: number };

/* ─────────────────────────────── Limites ────────────────────────────── */

/**
 * Corte de tamanho da entrada. Medição da 3.2: 20.801 caracteres foram aceitos
 * como `explicit_2d` em ~170 ms. O teto proposto preserva esse caso com folga
 * modesta e evita entradas de centenas de milhares de caracteres.
 */
export const LATEX_MAX_CARACTERES = 24_000;

/**
 * Profundidade máxima de aninhamento (parênteses/frac/sqrt/ambientes).
 * A 3.2 observou 3.000 e 12.000 níveis recusados pela validação sintática em
 * 16 ms e 71 ms, sem exceção propagada; não havia corte declarado. 128 níveis
 * ficam muito acima de fórmulas reais e abaixo da faixa que estressa a pilha.
 */
export const LATEX_MAX_PROFUNDIDADE = 128;

/** Dimensão máxima (linhas ou colunas) de uma matriz aceita pelo motor. */
export const MATRIZ_MAX_DIMENSAO = 16;

/** Teto de células por matriz (linhas × colunas), para conter passos e memória. */
export const MATRIZ_MAX_CELULAS = 256;

/** O detector de determinante já só aceita 2×2 e 3×3; a API torna isso explícito. */
export const DETERMINANTE_MAX_ORDEM = 3;

/** Amostras por série/curva/superfície. Hoje os laços vão até 1.200 (integrais). */
export const AMOSTRAS_MAX_POR_SERIE = 2_000;

/** Teto agregado de amostras por pedido, somando todas as séries. */
export const AMOSTRAS_TOTAIS_MAX = 20_000;

/** `rootAction` já faz `clamp(1..100)` em `maxIterations`; o contrato fixa o teto. */
export const ITERACOES_MAX_NEWTON = 100;

/** O laço do Simplex já para em 24 iterações no código atual. */
export const ITERACOES_MAX_SIMPLEX = 24;

/** Somatório/produtório: `MAX_TOTAL_TERMS = 500` já limita a expansão hoje. */
export const TERMOS_MAX_SERIE = 500;

/** Teto de passos devolvidos em `resultado.passos`, para não serializar sem fim. */
export const PASSOS_MAX_RESULTADO = 500;

/** Orçamento de tempo da classificação de uma entrada. Hoje não há timeout. */
export const TEMPO_MAX_CLASSIFICACAO_MS = 1_000;

/** Orçamento de tempo de uma operação de cálculo. Hoje não há timeout. */
export const TEMPO_MAX_OPERACAO_MS = 3_000;

/** Orçamento total de um pedido no Worker (classificação + execução). */
export const TEMPO_MAX_TOTAL_MS = 5_000;

/** O registry já mantém cache LRU de 20 análises (`ANALYSIS_CACHE_MAX`). */
export const CACHE_MAX_ENTRADAS = 20;

/** Teto de tamanho do JSON de resposta, antes de truncar passos/dados. */
export const SAIDA_MAX_CARACTERES = 1_000_000;

export type UnidadeLimite =
  | 'caracteres'
  | 'niveis'
  | 'linhas-ou-colunas'
  | 'celulas'
  | 'ordem'
  | 'amostras'
  | 'iteracoes'
  | 'termos'
  | 'passos'
  | 'milissegundos'
  | 'entradas';

/**
 * Metadado de cada limite. `impostoHoje` responde à pergunta da TAREFA 3.3:
 * `true` = o motor atual já recusa/limita de fato; `false` = valor proposto
 * nesta versão, ainda não aplicado.
 */
export interface LimiteDeclarado {
  readonly valor: number;
  readonly unidade: UnidadeLimite;
  readonly impostoHoje: boolean;
}

export const LIMITES_MOTOR = {
  latexMaxCaracteres: { valor: LATEX_MAX_CARACTERES, unidade: 'caracteres', impostoHoje: false },
  latexMaxProfundidade: { valor: LATEX_MAX_PROFUNDIDADE, unidade: 'niveis', impostoHoje: false },
  matrizMaxDimensao: { valor: MATRIZ_MAX_DIMENSAO, unidade: 'linhas-ou-colunas', impostoHoje: false },
  matrizMaxCelulas: { valor: MATRIZ_MAX_CELULAS, unidade: 'celulas', impostoHoje: false },
  determinanteMaxOrdem: { valor: DETERMINANTE_MAX_ORDEM, unidade: 'ordem', impostoHoje: true },
  amostrasMaxPorSerie: { valor: AMOSTRAS_MAX_POR_SERIE, unidade: 'amostras', impostoHoje: true },
  amostrasTotaisMax: { valor: AMOSTRAS_TOTAIS_MAX, unidade: 'amostras', impostoHoje: false },
  iteracoesMaxNewton: { valor: ITERACOES_MAX_NEWTON, unidade: 'iteracoes', impostoHoje: true },
  iteracoesMaxSimplex: { valor: ITERACOES_MAX_SIMPLEX, unidade: 'iteracoes', impostoHoje: true },
  termosMaxSerie: { valor: TERMOS_MAX_SERIE, unidade: 'termos', impostoHoje: true },
  passosMaxResultado: { valor: PASSOS_MAX_RESULTADO, unidade: 'passos', impostoHoje: false },
  tempoMaxClassificacaoMs: { valor: TEMPO_MAX_CLASSIFICACAO_MS, unidade: 'milissegundos', impostoHoje: false },
  tempoMaxOperacaoMs: { valor: TEMPO_MAX_OPERACAO_MS, unidade: 'milissegundos', impostoHoje: false },
  tempoMaxTotalMs: { valor: TEMPO_MAX_TOTAL_MS, unidade: 'milissegundos', impostoHoje: false },
  cacheMaxEntradas: { valor: CACHE_MAX_ENTRADAS, unidade: 'entradas', impostoHoje: true },
  saidaMaxCaracteres: { valor: SAIDA_MAX_CARACTERES, unidade: 'caracteres', impostoHoje: false },
} as const satisfies Record<string, LimiteDeclarado>;

export type NomeLimite = keyof typeof LIMITES_MOTOR;
