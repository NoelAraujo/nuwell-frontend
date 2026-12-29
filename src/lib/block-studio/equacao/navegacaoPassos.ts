export function indiceDigitado(campo: string, total: number): number | null {
  const numero = Number.parseInt(campo, 10);
  return numero >= 1 && numero <= total ? numero - 1 : null;
}

export function aceitaAtalhoPasso(evento: KeyboardEvent): boolean {
  const alvo = evento.target as HTMLElement | null;
  return !evento.ctrlKey && !evento.metaKey && !evento.altKey && !alvo?.closest('input, textarea, [contenteditable]');
}
