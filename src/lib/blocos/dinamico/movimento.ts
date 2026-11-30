/** Compartilhado pelo player e estúdio. O último interessado tem prioridade;
 * quando sai, a instância ainda ativa anterior recupera o movimento. */
const interessados: { perdeu: () => void; ganhou: () => void }[] = [];
export function reservarMovimento(perdeu: () => void, ganhou: () => void = () => {}): () => void {
  interessados.at(-1)?.perdeu();
  const entrada = { perdeu, ganhou };
  interessados.push(entrada);
  ganhou();
  return () => {
    const i = interessados.indexOf(entrada);
    if (i < 0) return;
    const eraAtual = i === interessados.length - 1;
    interessados.splice(i, 1);
    if (eraAtual) {
      perdeu();
      interessados.at(-1)?.ganhou();
    }
  };
}
