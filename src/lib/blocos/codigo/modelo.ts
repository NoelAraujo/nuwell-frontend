export interface ConfigAtividadesCodigo {
  typing?: boolean;
  reconstruction?: boolean;
  durationSeconds?: number;
  maxStudents?: number;
}

/** Fonte literal e opções editoriais persistentes do bloco de código.
 * Tokens, HTML, saída de execução e estado da atividade ficam fora do deck. */
export interface DadosCodigo {
  codigo: string;
  linguagem: string;
  titulo?: string;
  numeracao?: boolean;
  quebraDeLinha?: boolean;
  /** Números das linhas, começando por 1; sem repetição e dentro da fonte. */
  linhasDestacadas?: number[];
  compacto?: boolean;
  atividades?: ConfigAtividadesCodigo;
  executar?: boolean;
}

export const PADROES_CODIGO = {
  titulo: '',
  numeracao: false,
  quebraDeLinha: false,
  compacto: false,
  executar: true,
} as const;

export const PADROES_ATIVIDADES_CODIGO: Required<ConfigAtividadesCodigo> = {
  typing: true,
  reconstruction: true,
  durationSeconds: 600,
  maxStudents: 45,
};

const objeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);

function validarAtividades(valor: unknown): string | null {
  if (!objeto(valor)) return 'codigo.atividades precisa ser objeto.';
  for (const campo of ['typing', 'reconstruction']) {
    if (valor[campo] !== undefined && typeof valor[campo] !== 'boolean') {
      return `codigo.atividades.${campo} precisa ser booleano.`;
    }
  }
  if (valor.durationSeconds !== undefined) {
    const d = valor.durationSeconds;
    if (typeof d !== 'number' || !Number.isSafeInteger(d) || d < 30 || d > 7200) {
      return 'codigo.atividades.durationSeconds precisa ser inteiro entre 30 e 7200.';
    }
  }
  if (valor.maxStudents !== undefined) {
    const m = valor.maxStudents;
    if (typeof m !== 'number' || !Number.isSafeInteger(m) || m < 1 || m > 1000) {
      return 'codigo.atividades.maxStudents precisa ser inteiro entre 1 e 1000.';
    }
  }
  return null;
}

/** Valida também dados esparsos do arquivo: fonte/linguagem ausentes são vazias.
 * Mantém a política legada do codec de preservar campos ainda desconhecidos. */
export function validarDadosCodigo(valor: unknown): string | null {
  if (!objeto(valor)) return 'codigo precisa ser objeto.';
  for (const campo of ['codigo', 'linguagem', 'titulo']) {
    if (valor[campo] !== undefined && typeof valor[campo] !== 'string') return `codigo.${campo} precisa ser texto.`;
  }
  for (const campo of ['numeracao', 'quebraDeLinha', 'compacto', 'executar']) {
    if (valor[campo] !== undefined && typeof valor[campo] !== 'boolean') return `codigo.${campo} precisa ser booleano.`;
  }
  if (valor.linhasDestacadas !== undefined) {
    const linhas = valor.linhasDestacadas;
    if (!Array.isArray(linhas)) return 'codigo.linhasDestacadas precisa ser lista de números de linha.';
    const total = typeof valor.codigo === 'string' ? valor.codigo.split('\n').length : 1;
    const vistas = new Set<number>();
    for (const linha of linhas) {
      if (typeof linha !== 'number' || !Number.isSafeInteger(linha) || linha < 1 || linha > total) {
        return `codigo.linhasDestacadas precisa conter inteiros entre 1 e ${total}.`;
      }
      if (vistas.has(linha)) return 'codigo.linhasDestacadas não pode repetir números de linha.';
      vistas.add(linha);
    }
  }
  if (valor.atividades !== undefined) {
    const erroAtividades = validarAtividades(valor.atividades);
    if (erroAtividades) return erroAtividades;
  }
  return null;
}

/** Não completa opções ausentes: decks antigos mantêm exatamente seu modelo.
 * A renderização usa os defaults opcionais. A escrita nunca altera a fonte. */
export function tirarPadroesCodigo(dados: Record<string, unknown>): Record<string, unknown> {
  const resultado = { ...dados };
  for (const [campo, padrao] of Object.entries(PADROES_CODIGO)) {
    if (resultado[campo] === padrao) delete resultado[campo];
  }
  if (Array.isArray(resultado.linhasDestacadas) && resultado.linhasDestacadas.length === 0)
    delete resultado.linhasDestacadas;
  if (objeto(resultado.atividades)) {
    const atividades = { ...resultado.atividades };
    for (const [campo, padrao] of Object.entries(PADROES_ATIVIDADES_CODIGO)) {
      if (atividades[campo] === padrao) delete atividades[campo];
    }
    if (Object.keys(atividades).length === 0) delete resultado.atividades;
    else resultado.atividades = atividades;
  }
  for (const campo of ['codigo', 'linguagem']) if (resultado[campo] === '') delete resultado[campo];
  return resultado;
}

/** Edição da fonte no palco/editor: invalida somente destaques herdados que
 * deixaram de existir. Arquivos e operações remotas continuam sendo estritos.
 * Se a lista foi editada explicitamente junto da fonte, não a corrige. */
export function reconciliarLinhasDestacadasCodigo(
  anterior: Record<string, unknown>,
  proximo: Record<string, unknown>,
): { dados: Record<string, unknown>; removidas: number[] } {
  const herdadas = anterior.linhasDestacadas;
  const recebidas = proximo.linhasDestacadas;
  if (
    typeof proximo.codigo !== 'string' ||
    proximo.codigo === anterior.codigo ||
    !Array.isArray(herdadas) ||
    !Array.isArray(recebidas) ||
    recebidas.length !== herdadas.length ||
    recebidas.some((linha, indice) => linha !== herdadas[indice]) ||
    validarDadosCodigo(anterior) !== null
  )
    return { dados: proximo, removidas: [] };
  const total = proximo.codigo.split('\n').length;
  const removidas = recebidas.filter((linha): linha is number => typeof linha === 'number' && linha > total);
  const mantidas = recebidas.filter((linha): linha is number => typeof linha === 'number' && linha <= total);
  return removidas.length
    ? { dados: { ...proximo, linhasDestacadas: mantidas }, removidas }
    : { dados: proximo, removidas: [] };
}
