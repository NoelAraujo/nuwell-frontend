import { armazenamentoLocal, type Armazenamento } from '../windows/armazenamento.ts';

export const PRESENTATION_PROPORTION_KEY = 'nuwell-novo-frontend:presentation-proportion';
export const PRESENTATION_PROPORTION_DEFAULT = 'tela';

const MODES = ['tela', 'slide'] as const;

/** `tela` preenche a janela (comportamento antigo); `slide` mantém a proporção do palco. */
export type PresentationProportionMode = (typeof MODES)[number];

interface PresentationProportionSettings {
  mode: PresentationProportionMode;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMode(value: unknown): value is PresentationProportionMode {
  return typeof value === 'string' && MODES.some((mode) => mode === value);
}

/**
 * Campo a campo: qualquer JSON inválido ou valor fora dos dois modos conhecidos
 * cai em `tela`. Vale para o que veio do storage e para o patch aplicado.
 */
export function normalizarProporcaoApresentacao(raw: string | null): PresentationProportionMode {
  if (!raw) return PRESENTATION_PROPORTION_DEFAULT;
  try {
    const value: unknown = JSON.parse(raw);
    return isRecord(value) && isMode(value.mode) ? value.mode : PRESENTATION_PROPORTION_DEFAULT;
  } catch {
    return PRESENTATION_PROPORTION_DEFAULT;
  }
}

export function lerProporcaoApresentacao(storage: Armazenamento = armazenamentoLocal()): PresentationProportionMode {
  return normalizarProporcaoApresentacao(storage.ler(PRESENTATION_PROPORTION_KEY));
}

export function gravarProporcaoApresentacao(storage: Armazenamento, value: string): PresentationProportionMode {
  if (!isMode(value)) throw new Error('Invalid presentation proportion');
  const encoded = JSON.stringify({ mode: value } satisfies PresentationProportionSettings);
  storage.gravar(PRESENTATION_PROPORTION_KEY, encoded);
  if (storage.ler(PRESENTATION_PROPORTION_KEY) !== encoded)
    throw new Error('Could not persist presentation proportion');
  return value;
}
