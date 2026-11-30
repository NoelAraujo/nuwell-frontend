/** Insere uma tabulação no cursor de um `<textarea>` preservando a seleção. */
export function inserirTabNoTextarea(
  event: KeyboardEvent,
  currentValue: string,
  applyValue: (next: string) => void,
): boolean {
  if (event.key !== 'Tab') return false;
  event.preventDefault();
  const target = event.currentTarget as HTMLTextAreaElement;
  const start = target.selectionStart ?? 0;
  const end = target.selectionEnd ?? start;
  applyValue(`${currentValue.slice(0, start)}\t${currentValue.slice(end)}`);
  queueMicrotask(() => {
    target.selectionStart = start + 1;
    target.selectionEnd = start + 1;
  });
  return true;
}
