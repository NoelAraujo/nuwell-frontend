import type { Armazenamento } from '../windows/armazenamento';

const KEY = 'nuwell-novo-frontend:presentation-scroll-before-advance';

export function readScrollBeforeAdvance(preferences: Armazenamento): boolean {
  return preferences.ler(KEY) === 'true';
}

export function persistScrollBeforeAdvance(preferences: Armazenamento, value: boolean): void {
  preferences.gravar(KEY, String(value));
}
