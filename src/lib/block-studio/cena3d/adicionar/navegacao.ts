export interface Retangulo {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export type SetaDeNavegacao = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Home' | 'End';

const centroX = (r: Retangulo) => (r.left + r.right) / 2;

/**
 * Para onde vai o foco em uma grade de blocos. Esquerda e direita seguem a ordem; cima e baixo vão ao bloco da
 * linha vizinha mais alinhado na horizontal. Devolve -1 quando não há para onde ir (a borda da grade).
 */
export function proximoDaGrade(retangulos: Retangulo[], atual: number, tecla: SetaDeNavegacao): number {
  const fim = retangulos.length - 1;
  if (atual < 0 || atual > fim) return fim < 0 ? -1 : 0;
  if (tecla === 'Home') return 0;
  if (tecla === 'End') return fim;
  if (tecla === 'ArrowLeft') return atual > 0 ? atual - 1 : -1;
  if (tecla === 'ArrowRight') return atual < fim ? atual + 1 : -1;
  const eu = retangulos[atual]!;
  const abaixo = tecla === 'ArrowDown';
  const candidatos = retangulos
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => (abaixo ? r.top >= eu.bottom - 2 : r.bottom <= eu.top + 2));
  if (!candidatos.length) return -1;
  const linha = abaixo
    ? Math.min(...candidatos.map(({ r }) => r.top))
    : Math.max(...candidatos.map(({ r }) => r.bottom));
  const daLinha = candidatos.filter(({ r }) => Math.abs((abaixo ? r.top : r.bottom) - linha) < 4);
  return daLinha.reduce((melhor, c) =>
    Math.abs(centroX(c.r) - centroX(eu)) < Math.abs(centroX(melhor.r) - centroX(eu)) ? c : melhor,
  ).i;
}
