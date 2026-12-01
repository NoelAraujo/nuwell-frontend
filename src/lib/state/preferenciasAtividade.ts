/**
 * Última duração e último máximo de alunos escolhidos pelo professor.
 *
 * O valor fica só nesta máquina: abrir o estúdio não altera o deck, e o
 * arquivo continua portátil. Quem inicia a atividade usa a preferência
 * quando o bloco não define o campo.
 */
export interface PreferenciasAtividade {
  durationSeconds?: number;
  maxStudents?: number;
}

const CHAVE = 'nuwell:atividade:ultimos-valores';
const LIMITES = {
  durationSeconds: [30, 7200],
  maxStudents: [1, 1000],
} as const;

function numeroValido(campo: keyof typeof LIMITES, valor: unknown): number | undefined {
  const [minimo, maximo] = LIMITES[campo];
  return typeof valor === 'number' && Number.isSafeInteger(valor) && valor >= minimo && valor <= maximo
    ? valor
    : undefined;
}

export function lerPreferenciasAtividade(): PreferenciasAtividade {
  if (typeof localStorage === 'undefined') return {};
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (!bruto) return {};
    const lido = JSON.parse(bruto) as Record<string, unknown>;
    if (!lido || typeof lido !== 'object') return {};
    const preferencias: PreferenciasAtividade = {};
    const duracao = numeroValido('durationSeconds', lido.durationSeconds);
    const alunos = numeroValido('maxStudents', lido.maxStudents);
    if (duracao !== undefined) preferencias.durationSeconds = duracao;
    if (alunos !== undefined) preferencias.maxStudents = alunos;
    return preferencias;
  } catch {
    return {};
  }
}

export function salvarPreferenciasAtividade(patch: PreferenciasAtividade): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const atuais = lerPreferenciasAtividade();
    const proximas: PreferenciasAtividade = { ...atuais, ...patch };
    localStorage.setItem(CHAVE, JSON.stringify(proximas));
  } catch {
    /* armazenamento indisponível (navegação privada, cota): a próxima abertura usa o padrão */
  }
}
