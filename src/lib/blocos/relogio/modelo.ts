// Contrato de dados puro do bloco `relogio` (relógio ao vivo ou cronômetro regressivo).

export type ModoRelogio = 'relogio' | 'cronometro';

export interface DadosRelogio {
  /** 'relogio' mostra a hora atual; 'cronometro' executa contagem regressiva. */
  modo: ModoRelogio;
  /** Título / rótulo exibido acima do mostrador (ex.: "Intervalo", "Tempo de prova"). */
  titulo?: string;
  /** Duração inicial em segundos (usado quando modo === 'cronometro'). Padrão: 300 (5 min). */
  duracaoSegundos?: number;
  /** Exibir segundos no mostrador do relógio. Padrão: true. */
  mostrarSegundos?: boolean;
  /** Exibir data atual no modo relógio. Padrão: false. */
  mostrarData?: boolean;
  /** Formato 12h (AM/PM) em vez de 24h no modo relógio. Padrão: false. */
  formato12h?: boolean;
}

export const DURACAO_PADRAO_RELOGIO = 300;
export const DURACAO_MAX_RELOGIO = 24 * 60 * 60;

export function criarDadosRelogio(idioma: 'pt-BR' | 'en-US' = 'pt-BR'): DadosRelogio {
  return {
    modo: 'cronometro',
    titulo: idioma === 'en-US' ? 'Activity timer' : 'Tempo da atividade',
    duracaoSegundos: DURACAO_PADRAO_RELOGIO,
    mostrarSegundos: true,
  };
}

export function completarDadosRelogio(bruto: Record<string, unknown>): DadosRelogio {
  const modo: ModoRelogio = bruto.modo === 'relogio' ? 'relogio' : 'cronometro';
  const titulo = typeof bruto.titulo === 'string' ? bruto.titulo : '';
  const duracaoBruta = Number(bruto.duracaoSegundos);
  const duracaoSegundos =
    Number.isFinite(duracaoBruta) && duracaoBruta > 0
      ? Math.min(DURACAO_MAX_RELOGIO, Math.floor(duracaoBruta))
      : DURACAO_PADRAO_RELOGIO;
  const mostrarSegundos = bruto.mostrarSegundos !== false;
  const mostrarData = bruto.mostrarData === true;
  const formato12h = bruto.formato12h === true;

  return {
    modo,
    ...(titulo ? { titulo } : {}),
    duracaoSegundos,
    mostrarSegundos,
    ...(mostrarData ? { mostrarData: true } : {}),
    ...(formato12h ? { formato12h: true } : {}),
  };
}

export function tirarPadroesRelogio(dados: DadosRelogio): Record<string, unknown> {
  const saida: Record<string, unknown> = { modo: dados.modo === 'relogio' ? 'relogio' : 'cronometro' };
  if (dados.titulo?.trim()) saida.titulo = dados.titulo;
  if (dados.modo !== 'relogio' && dados.duracaoSegundos && dados.duracaoSegundos !== DURACAO_PADRAO_RELOGIO) {
    saida.duracaoSegundos = dados.duracaoSegundos;
  }
  if (dados.mostrarSegundos === false) saida.mostrarSegundos = false;
  if (dados.mostrarData) saida.mostrarData = true;
  if (dados.formato12h) saida.formato12h = true;
  return saida;
}

export function validarDadosRelogio(dados: unknown): string | null {
  if (typeof dados !== 'object' || dados === null || Array.isArray(dados)) {
    return 'bloco relogio precisa de um objeto de dados.';
  }
  const obj = dados as Record<string, unknown>;
  if (obj.modo !== 'relogio' && obj.modo !== 'cronometro') {
    return 'bloco relogio precisa de modo "relogio" ou "cronometro".';
  }
  if (obj.titulo !== undefined && typeof obj.titulo !== 'string') {
    return 'titulo do bloco relogio precisa ser texto.';
  }
  if (obj.duracaoSegundos !== undefined) {
    const n = Number(obj.duracaoSegundos);
    if (!Number.isFinite(n) || n <= 0 || n > DURACAO_MAX_RELOGIO) {
      return 'duracaoSegundos do bloco relogio deve estar entre 1 e 86400.';
    }
  }
  for (const campo of ['mostrarSegundos', 'mostrarData', 'formato12h'] as const) {
    if (obj[campo] !== undefined && typeof obj[campo] !== 'boolean') {
      return `${campo} do bloco relogio precisa ser booleano.`;
    }
  }
  return null;
}

export const ESQUEMA_DADOS_RELOGIO = {
  type: 'object',
  required: ['modo'],
  properties: {
    modo: { enum: ['relogio', 'cronometro'], description: 'Relógio ao vivo ou cronômetro regressivo.' },
    titulo: { type: 'string', description: 'Rótulo opcional exibido acima do mostrador.' },
    duracaoSegundos: { type: 'integer', minimum: 1, maximum: DURACAO_MAX_RELOGIO },
    mostrarSegundos: { type: 'boolean' },
    mostrarData: { type: 'boolean' },
    formato12h: { type: 'boolean' },
  },
  additionalProperties: false,
} as const;
