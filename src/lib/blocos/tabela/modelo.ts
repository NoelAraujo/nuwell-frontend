/**
 * Modelo canônico, defaults, migração, sanitização de cores e validação do bloco `tabela`.
 * Retrocompatível com decks que possuem apenas `{ cabecalhos, linhas }`.
 */

export type AlinhamentoTabela = 'left' | 'center' | 'right';
export type OperacaoResumoTabela = 'soma' | 'media' | 'min' | 'max';
export type EscalaCalorTabela = 'global' | 'coluna' | 'linha';
export type VisaoGraficoTabela = 'tabela' | 'grafico' | 'ambos';
export type TipoGraficoTabela = 'barras' | 'barras-horizontais' | 'linhas' | 'dispersao' | 'pizza';

/** Faixa aceita para a intensidade da cor do mapa de calor (persistida e usada pela UI). */
export const INTENSIDADE_CALOR_MIN = 20;
export const INTENSIDADE_CALOR_MAX = 100;

export const PADROES_TABELA = {
  intensidadeCalor: 85,
  escalaCalor: 'coluna' as EscalaCalorTabela,
  paletaCalor: 'bicolor',
  visaoGrafico: 'tabela' as VisaoGraficoTabela,
  tipoGrafico: 'barras' as TipoGraficoTabela,
  paletaGrafico: 'set1',
  proporcaoPainel: 50,
} as const;

export interface ResumoTabela {
  ativo: boolean;
  operacao: OperacaoResumoTabela;
}

export interface EstiloTabela {
  zebra?: boolean;
  bordas?: boolean;
  alinhamento?: AlinhamentoTabela;
  alinhamentoColunas?: Record<number, AlinhamentoTabela>;
  compacta?: boolean;
  resumo?: ResumoTabela;
}

export interface MapaCalorTabela {
  ativo: boolean;
  paleta?: string;
  cor?: string;
  intensidade?: number;
  escala?: EscalaCalorTabela;
  colunas?: number[];
  legenda?: boolean;
  ocultarValores?: boolean;
}

export type PosicaoValoresGrafico = 'fora' | 'dentro';
export type EstiloLinhaReferencia = 'solida' | 'tracejada' | 'pontilhada';

export interface LinhaReferenciaGrafico {
  valor: number;
  rotulo: string;
  cor?: string;
  estilo?: EstiloLinhaReferencia;
  espessura?: number;
  negrito?: boolean;
}

export interface GraficoTabela {
  ativo?: boolean;
  visao?: VisaoGraficoTabela;
  tipo: TipoGraficoTabela;
  colunaX?: number;
  series?: number[];
  /** Campo legado (1 série); migrado automaticamente para `series`. */
  serie?: number;
  paleta?: string;
  cor?: string;
  /** Cor alternativa aplicada às barras/linhas destacadas (em vez de esmaecer as demais). */
  corDestaque?: string;
  titulo?: string;
  fonte?: string;
  legenda?: boolean;
  eixos?: boolean;
  mostrarValores?: boolean;
  posicaoValores?: PosicaoValoresGrafico;
  sufixoValor?: string;
  casasDecimais?: number;
  eixoYMin?: number;
  eixoYMax?: number;
  /** Índices de linhas antes dos quais inserir espaço visual extra no eixo categórico. */
  separarAntesDe?: number[];
  /** Linhas horizontais (ou verticais nas barras horizontais) de referência com anotação lateral. */
  linhasReferencia?: LinhaReferenciaGrafico[];
  proporcaoPainel?: number;
}

export interface DadosTabela {
  cabecalhos: string[];
  linhas: string[][];
  estilo?: EstiloTabela;
  destaques?: number[];
  mapaCalor?: MapaCalorTabela;
  grafico?: GraficoTabela;
}

const TIPOS_GRAFICO_VALIDOS = new Set<TipoGraficoTabela>([
  'barras',
  'barras-horizontais',
  'linhas',
  'dispersao',
  'pizza',
]);

const ESCALAS_CALOR_VALIDAS = new Set<EscalaCalorTabela>(['global', 'coluna', 'linha']);
const VISOES_GRAFICO_VALIDAS = new Set<VisaoGraficoTabela>(['tabela', 'grafico', 'ambos']);
const OPERACOES_RESUMO_VALIDAS = new Set<OperacaoResumoTabela>(['soma', 'media', 'min', 'max']);
const ALINHAMENTOS_VALIDOS = new Set<AlinhamentoTabela>(['left', 'center', 'right']);

const COR_CSS_SEGURA =
  /^(?:#(?:[0-9a-f]{3}|[0-9a-f]{6})|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/i;

/** Sanitiza cor CSS para impedir XSS em SVG e injeção de declarações CSS inline. */
export function sanitizarCorCss(valor: unknown): string | undefined {
  if (typeof valor !== 'string') return undefined;
  const limpo = valor.trim();
  return COR_CSS_SEGURA.test(limpo) ? limpo : undefined;
}

/** Alinhamento efetivo da coluna: override por coluna -> geral -> padrão (1ª à esquerda, demais ao centro). */
export function alinhamentoDaColuna(estilo: EstiloTabela | undefined, colIndex: number): AlinhamentoTabela {
  const porColuna = estilo?.alinhamentoColunas?.[colIndex];
  if (porColuna) return porColuna;
  if (estilo?.alinhamento) return estilo.alinhamento;
  return colIndex === 0 ? 'left' : 'center';
}

function textoDe(valor: unknown): string {
  return typeof valor === 'string' ? valor : valor == null ? '' : String(valor);
}

/** Normaliza matriz para que todas as linhas tenham exatamente `colunas` células. */
export function normalizarMatrizTabela(
  cabecalhosRaw: unknown,
  linhasRaw: unknown,
): {
  cabecalhos: string[];
  linhas: string[][];
} {
  const cabecalhosBase = Array.isArray(cabecalhosRaw) ? cabecalhosRaw.map(textoDe) : [];
  const linhasBase = Array.isArray(linhasRaw)
    ? linhasRaw.map((linha) => (Array.isArray(linha) ? linha.map(textoDe) : []))
    : [];
  let largura = cabecalhosBase.length;
  for (const linha of linhasBase) if (linha.length > largura) largura = linha.length;

  const cabecalhos = largura > 0 ? Array.from({ length: largura }, (_, idx) => cabecalhosBase[idx] ?? '') : [];
  const linhas = linhasBase.map((linha) => Array.from({ length: largura }, (_, idx) => linha[idx] ?? ''));
  return { cabecalhos, linhas };
}

/** Aceita apenas objeto simples (não nulo, não array) vindo do NDJSON. */
function objetoPlano(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return raw as Record<string, unknown>;
}

function normalizarAlinhamentoColunas(raw: unknown, largura: number): Record<number, AlinhamentoTabela> | undefined {
  const obj = objetoPlano(raw);
  if (!obj) return undefined;
  const resultado: Record<number, AlinhamentoTabela> = {};
  for (const [chave, valor] of Object.entries(obj)) {
    const idx = Number(chave);
    if (
      Number.isInteger(idx) &&
      idx >= 0 &&
      (largura === 0 || idx < largura) &&
      ALINHAMENTOS_VALIDOS.has(valor as AlinhamentoTabela)
    ) {
      resultado[idx] = valor as AlinhamentoTabela;
    }
  }
  return Object.keys(resultado).length ? resultado : undefined;
}

function normalizarEstilo(raw: unknown, largura: number): EstiloTabela | undefined {
  const obj = objetoPlano(raw);
  if (!obj) return undefined;
  const estilo: EstiloTabela = {};
  if (typeof obj.zebra === 'boolean') estilo.zebra = obj.zebra;
  if (typeof obj.bordas === 'boolean') estilo.bordas = obj.bordas;
  if (ALINHAMENTOS_VALIDOS.has(obj.alinhamento as AlinhamentoTabela)) {
    estilo.alinhamento = obj.alinhamento as AlinhamentoTabela;
  }
  const porColuna = normalizarAlinhamentoColunas(obj.alinhamentoColunas, largura);
  if (porColuna) estilo.alinhamentoColunas = porColuna;
  if (typeof obj.compacta === 'boolean') estilo.compacta = obj.compacta;
  const resumoRaw = objetoPlano(obj.resumo);
  if (resumoRaw && typeof resumoRaw.ativo === 'boolean') {
    const operacao = OPERACOES_RESUMO_VALIDAS.has(resumoRaw.operacao as OperacaoResumoTabela)
      ? (resumoRaw.operacao as OperacaoResumoTabela)
      : 'soma';
    estilo.resumo = { ativo: resumoRaw.ativo, operacao };
  }
  return Object.keys(estilo).length ? estilo : undefined;
}

function normalizarMapaCalor(raw: unknown, largura: number): MapaCalorTabela | undefined {
  const obj = objetoPlano(raw);
  if (!obj) return undefined;
  const mapa: MapaCalorTabela = {
    ativo: obj.ativo === true,
  };
  if (typeof obj.paleta === 'string' && obj.paleta.trim()) mapa.paleta = obj.paleta.trim();
  const corSegura = sanitizarCorCss(obj.cor);
  if (corSegura) mapa.cor = corSegura;
  if (typeof obj.intensidade === 'number' && Number.isFinite(obj.intensidade)) {
    mapa.intensidade = Math.max(INTENSIDADE_CALOR_MIN, Math.min(INTENSIDADE_CALOR_MAX, Math.round(obj.intensidade)));
  }
  if (ESCALAS_CALOR_VALIDAS.has(obj.escala as EscalaCalorTabela)) {
    mapa.escala = obj.escala as EscalaCalorTabela;
  }
  if (Array.isArray(obj.colunas)) {
    const colunas = [
      ...new Set(
        obj.colunas.filter(
          (c): c is number => typeof c === 'number' && Number.isInteger(c) && c >= 0 && (largura === 0 || c < largura),
        ),
      ),
    ];
    if (colunas.length) mapa.colunas = colunas;
  }
  if (typeof obj.legenda === 'boolean') mapa.legenda = obj.legenda;
  if (typeof obj.ocultarValores === 'boolean') mapa.ocultarValores = obj.ocultarValores;
  return mapa;
}

const POSICOES_VALORES_VALIDAS = new Set<PosicaoValoresGrafico>(['fora', 'dentro']);
const ESTILOS_LINHA_REF_VALIDOS = new Set<EstiloLinhaReferencia>(['solida', 'tracejada', 'pontilhada']);

function normalizarLinhasReferencia(raw: unknown): LinhaReferenciaGrafico[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const resultado: LinhaReferenciaGrafico[] = [];
  for (const item of raw) {
    const o = objetoPlano(item);
    if (!o || typeof o.valor !== 'number' || !Number.isFinite(o.valor)) continue;
    const linha: LinhaReferenciaGrafico = {
      valor: o.valor,
      rotulo: typeof o.rotulo === 'string' ? o.rotulo.slice(0, 140) : '',
    };
    const cor = sanitizarCorCss(o.cor);
    if (cor) linha.cor = cor;
    if (ESTILOS_LINHA_REF_VALIDOS.has(o.estilo as EstiloLinhaReferencia)) {
      linha.estilo = o.estilo as EstiloLinhaReferencia;
    }
    if (typeof o.espessura === 'number' && Number.isFinite(o.espessura)) {
      linha.espessura = Math.max(1, Math.min(4, Math.round(o.espessura * 2) / 2));
    }
    if (typeof o.negrito === 'boolean') linha.negrito = o.negrito;
    resultado.push(linha);
    if (resultado.length >= 12) break;
  }
  return resultado.length ? resultado : undefined;
}

function normalizarGrafico(raw: unknown, largura: number): GraficoTabela | undefined {
  const obj = objetoPlano(raw);
  if (!obj) return undefined;
  const tipo = TIPOS_GRAFICO_VALIDOS.has(obj.tipo as TipoGraficoTabela)
    ? (obj.tipo as TipoGraficoTabela)
    : PADROES_TABELA.tipoGrafico;
  const grafico: GraficoTabela = { tipo };
  if (typeof obj.ativo === 'boolean') grafico.ativo = obj.ativo;
  if (VISOES_GRAFICO_VALIDAS.has(obj.visao as VisaoGraficoTabela)) {
    grafico.visao = obj.visao as VisaoGraficoTabela;
  }
  if (
    typeof obj.colunaX === 'number' &&
    Number.isInteger(obj.colunaX) &&
    obj.colunaX >= 0 &&
    (largura === 0 || obj.colunaX < largura)
  ) {
    grafico.colunaX = obj.colunaX;
  }
  const seriesRaw = Array.isArray(obj.series)
    ? obj.series.filter(
        (s): s is number => typeof s === 'number' && Number.isInteger(s) && s >= 0 && (largura === 0 || s < largura),
      )
    : [];
  const serieLegada =
    typeof obj.serie === 'number' &&
    Number.isInteger(obj.serie) &&
    obj.serie >= 0 &&
    (largura === 0 || obj.serie < largura)
      ? obj.serie
      : undefined;
  if (seriesRaw.length) {
    grafico.series = [...new Set(seriesRaw)];
  } else if (serieLegada !== undefined) {
    grafico.series = [serieLegada];
  }
  // Sempre que `series` fica preenchido (inclusive a partir de `serie`), a
  // propriedade legada `serie` acompanha a primeira série.
  if (grafico.series?.length) grafico.serie = grafico.series[0];
  if (typeof obj.paleta === 'string' && obj.paleta.trim()) grafico.paleta = obj.paleta.trim();
  const corSegura = sanitizarCorCss(obj.cor);
  if (corSegura) grafico.cor = corSegura;
  const corDestaqueSegura = sanitizarCorCss(obj.corDestaque);
  if (corDestaqueSegura) grafico.corDestaque = corDestaqueSegura;
  if (typeof obj.titulo === 'string') grafico.titulo = obj.titulo;
  if (typeof obj.fonte === 'string') grafico.fonte = obj.fonte;
  if (typeof obj.legenda === 'boolean') grafico.legenda = obj.legenda;
  if (typeof obj.eixos === 'boolean') grafico.eixos = obj.eixos;
  if (typeof obj.mostrarValores === 'boolean') grafico.mostrarValores = obj.mostrarValores;
  if (POSICOES_VALORES_VALIDAS.has(obj.posicaoValores as PosicaoValoresGrafico)) {
    grafico.posicaoValores = obj.posicaoValores as PosicaoValoresGrafico;
  }
  if (typeof obj.sufixoValor === 'string' && obj.sufixoValor.length > 0) {
    grafico.sufixoValor = obj.sufixoValor.slice(0, 12);
  }
  if (typeof obj.casasDecimais === 'number' && Number.isInteger(obj.casasDecimais)) {
    grafico.casasDecimais = Math.max(0, Math.min(4, obj.casasDecimais));
  }
  if (typeof obj.eixoYMin === 'number' && Number.isFinite(obj.eixoYMin)) {
    grafico.eixoYMin = obj.eixoYMin;
  }
  if (typeof obj.eixoYMax === 'number' && Number.isFinite(obj.eixoYMax)) {
    grafico.eixoYMax = obj.eixoYMax;
  }
  if (Array.isArray(obj.separarAntesDe)) {
    const sep = [
      ...new Set(obj.separarAntesDe.filter((i): i is number => typeof i === 'number' && Number.isInteger(i) && i > 0)),
    ].sort((a, b) => a - b);
    if (sep.length) grafico.separarAntesDe = sep;
  }
  const refs = normalizarLinhasReferencia(obj.linhasReferencia);
  if (refs) grafico.linhasReferencia = refs;
  if (typeof obj.proporcaoPainel === 'number' && Number.isFinite(obj.proporcaoPainel)) {
    grafico.proporcaoPainel = Math.max(30, Math.min(70, Math.round(obj.proporcaoPainel)));
  }
  return grafico;
}

/** Completa campos obrigatórios e migra propriedades legadas ao ler do NDJSON. */
export function completarDadosTabela(dados: Record<string, unknown>): Record<string, unknown> {
  const { cabecalhos, linhas } = normalizarMatrizTabela(dados.cabecalhos, dados.linhas);
  const largura = cabecalhos.length;
  const completo: Record<string, unknown> = { ...dados, cabecalhos, linhas };

  const estilo = normalizarEstilo(dados.estilo, largura);
  if (estilo) completo.estilo = estilo;
  else delete completo.estilo;

  if (Array.isArray(dados.destaques)) {
    const validos = [
      ...new Set(
        dados.destaques.filter(
          (idx): idx is number => typeof idx === 'number' && Number.isInteger(idx) && idx >= 0 && idx < linhas.length,
        ),
      ),
    ];
    if (validos.length) completo.destaques = validos;
    else delete completo.destaques;
  }

  const mapaCalor = normalizarMapaCalor(dados.mapaCalor, largura);
  if (mapaCalor) completo.mapaCalor = mapaCalor;
  else delete completo.mapaCalor;

  const grafico = normalizarGrafico(dados.grafico, largura);
  if (grafico) completo.grafico = grafico;
  else delete completo.grafico;

  return completo;
}

/** Remove campos iguais aos padrões antes de gravar no NDJSON. */
export function tirarPadroesTabela(dados: Record<string, unknown>): Record<string, unknown> {
  const enxuto: Record<string, unknown> = { ...dados };

  if (Array.isArray(enxuto.cabecalhos) && enxuto.cabecalhos.length === 0) delete enxuto.cabecalhos;
  if (Array.isArray(enxuto.linhas) && enxuto.linhas.length === 0) delete enxuto.linhas;

  if (Array.isArray(enxuto.destaques) && enxuto.destaques.length === 0) {
    delete enxuto.destaques;
  }

  if (enxuto.estilo && typeof enxuto.estilo === 'object' && !Array.isArray(enxuto.estilo)) {
    const e = { ...(enxuto.estilo as EstiloTabela) };
    if (e.zebra === true) delete e.zebra;
    if (e.bordas === true) delete e.bordas;
    if (e.compacta === false) delete e.compacta;
    if (e.alinhamentoColunas && Object.keys(e.alinhamentoColunas).length === 0) delete e.alinhamentoColunas;
    if (e.resumo && !e.resumo.ativo) delete e.resumo;
    if (Object.keys(e).length === 0) delete enxuto.estilo;
    else enxuto.estilo = e;
  }

  if (enxuto.mapaCalor && typeof enxuto.mapaCalor === 'object' && !Array.isArray(enxuto.mapaCalor)) {
    const m = { ...(enxuto.mapaCalor as MapaCalorTabela) };
    if (m.escala === PADROES_TABELA.escalaCalor) delete m.escala;
    if (m.colunas && m.colunas.length === 0) delete m.colunas;
    if (m.ocultarValores === false) delete m.ocultarValores;
    if (m.legenda === false) delete m.legenda;
    if (!m.ativo) {
      delete enxuto.mapaCalor;
    } else {
      enxuto.mapaCalor = m;
    }
  }

  if (enxuto.grafico && typeof enxuto.grafico === 'object' && !Array.isArray(enxuto.grafico)) {
    const g = { ...(enxuto.grafico as GraficoTabela) };
    if (g.visao === PADROES_TABELA.visaoGrafico) delete g.visao;
    if (g.legenda === true) delete g.legenda;
    if (g.eixos === true) delete g.eixos;
    if (g.mostrarValores === false) delete g.mostrarValores;
    if (g.posicaoValores === 'fora') delete g.posicaoValores;
    if (!g.sufixoValor) delete g.sufixoValor;
    if (g.separarAntesDe && g.separarAntesDe.length === 0) delete g.separarAntesDe;
    if (g.linhasReferencia && g.linhasReferencia.length === 0) delete g.linhasReferencia;
    if (g.proporcaoPainel === PADROES_TABELA.proporcaoPainel) delete g.proporcaoPainel;
    if (g.series?.length) g.serie = g.series[0];
    if (!g.ativo && !g.visao && !g.titulo && !g.fonte) {
      delete enxuto.grafico;
    } else {
      enxuto.grafico = g;
    }
  }

  return enxuto;
}

/** Valida integridade estrutural da tabela antes de confirmar no deck. */
export function validarDadosTabela(dados: DadosTabela): string | null {
  if (!Array.isArray(dados.cabecalhos) || !Array.isArray(dados.linhas)) {
    return 'A tabela precisa de listas válidas para cabeçalhos e linhas.';
  }
  const largura = dados.cabecalhos.length;
  if (largura === 0 && dados.linhas.length > 0) {
    return 'A tabela não pode ter linhas sem cabeçalhos.';
  }
  for (let i = 0; i < dados.linhas.length; i++) {
    if (!Array.isArray(dados.linhas[i]) || dados.linhas[i].length !== largura) {
      return `A linha ${i + 1} tem quantidade de colunas diferente do cabeçalho.`;
    }
  }
  return null;
}
