interface Reserva {
  readonly id: object;
  readonly ativar: () => void;
  readonly desativar: () => void;
}

const reservas: Reserva[] = [];
let ativa: Reserva | null = null;
let versao = 0;

/** Garante no máximo uma cena interativa: a reserva mais recente fica viva. */
function reconciliar() {
  const estaVersao = ++versao;
  const proxima = reservas.at(-1) ?? null;
  if (proxima === ativa) return;
  const anterior = ativa;
  ativa = null;
  try {
    anterior?.desativar();
  } catch {
    /* Uma falha de descarte não deve prender as reservas seguintes. */
  }
  // Um callback pode liberar ou reservar outra cena de forma síncrona.
  if (estaVersao !== versao) return;
  const atual = reservas.at(-1) ?? null;
  if (!atual) return;
  ativa = atual;
  try {
    atual.ativar();
  } catch {
    if (ativa === atual) ativa = null;
  }
}

/**
 * Reserva o renderizador compartilhado. A última reserva vence; liberar essa
 * reserva reativa a anterior. Os callbacks devem iniciar/parar somente trabalho
 * sob demanda, sem criar laços de renderização próprios.
 */
export function reservarCenaViva(id: object, ativar: () => void, desativar: () => void): () => void {
  if (!id || typeof id !== 'object') throw new Error('A reserva precisa de um identificador por objeto.');
  const duplicada = reservas.findIndex((reserva) => reserva.id === id);
  if (duplicada >= 0) reservas.splice(duplicada, 1);
  const reserva = { id, ativar, desativar } satisfies Reserva;
  reservas.push(reserva);
  reconciliar();
  let liberada = false;
  return () => {
    if (liberada) return;
    liberada = true;
    const indice = reservas.indexOf(reserva);
    if (indice < 0) return;
    reservas.splice(indice, 1);
    reconciliar();
  };
}
