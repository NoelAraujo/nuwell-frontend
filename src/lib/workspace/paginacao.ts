/** Utilitários puros de paginação para o dashboard de apresentações (testáveis em Node). */

export interface IntervaloPaginacao {
  inicio: number;
  fim: number;
}

export function calcularIntervaloVisivel(
  pagina: number,
  tamanhoPagina: number,
  visiveis: number,
  total: number,
): IntervaloPaginacao {
  if (total <= 0 || visiveis <= 0) return { inicio: 0, fim: 0 };
  const inicio = (Math.max(1, pagina) - 1) * tamanhoPagina + 1;
  return { inicio, fim: Math.min(total, inicio + visiveis - 1) };
}

export function calcularPaginasNavegaveis(atual: number, total: number): (number | '…')[] {
  if (total <= 1) return total === 1 ? [1] : [];
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pagina = Math.max(1, Math.min(atual, total));
  const itens: (number | '…')[] = [1];
  if (pagina > 3) itens.push('…');
  for (let p = Math.max(2, pagina - 1); p <= Math.min(total - 1, pagina + 1); p += 1) {
    itens.push(p);
  }
  if (pagina < total - 2) itens.push('…');
  itens.push(total);
  return itens;
}
