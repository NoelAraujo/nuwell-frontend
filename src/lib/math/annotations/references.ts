import type { AlvoEquacao, ComentarioEquacao, MarcaEquacao } from './types.ts';

/** Inclui dependências de regiões ativas e pendentes, necessárias para restaurar a fonte. */
export function alvosReferenciados(
  comentarios: readonly ComentarioEquacao[],
  marcas: readonly MarcaEquacao[],
  alvos: readonly AlvoEquacao[],
): Set<string> {
  const usados = new Set([...comentarios.map((item) => item.alvo), ...marcas.map((item) => item.alvo)]);
  const porId = new Map(alvos.map((alvo) => [alvo.id, alvo]));
  const fila = [...usados];
  while (fila.length) {
    const alvo = porId.get(fila.pop()!);
    const seletor = alvo?.seletor.tipo === 'pendente' ? alvo.seletor.anterior : alvo?.seletor;
    if (seletor?.tipo !== 'regiaoMatriz' || usados.has(seletor.matriz)) continue;
    usados.add(seletor.matriz);
    fila.push(seletor.matriz);
  }
  return usados;
}
