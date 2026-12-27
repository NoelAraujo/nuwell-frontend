/** Preferências do editor que o assistente pode mudar: um arquivo por área, ao lado deste. */
const areas = import.meta.glob<{ preferencias: Record<string, (valor: any) => void> }>(['./*.ts', '!./index.ts'], { eager: true });

export function aplicarPreferencia(id: string, valor: unknown): boolean {
  const aplicar = Object.values(areas).map((a) => a.preferencias[id]).find(Boolean);
  aplicar?.(valor);
  return Boolean(aplicar);
}
