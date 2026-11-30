/**
 * Avisos que outra parte da interface já comunica e que o toast não repete.
 * Casa só as mensagens exatas do editor: um filtro por palavra ("notes") engolia
 * erros reais, como "Linha 4: notes precisa ser texto." ao abrir um deck inválido.
 */
const AVISOS_JA_COMUNICADOS =
  /^(?:Anotações atualizadas no editor\.|Notes updated in the editor\.|Deck aberto:|Deck opened:)/i;

export function avisoSuprimido(message: string): boolean {
  return AVISOS_JA_COMUNICADOS.test(message);
}
