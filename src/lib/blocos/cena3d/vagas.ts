// Cada cena viva custa um contexto WebGL. Duas permitem comparar lado a lado no mesmo slide sem pesar em aparelhos
// simples; as demais mostram a imagem da etapa até uma vaga abrir.
const MAXIMO_VIVAS = 2;

interface Pedido {
  aoMudar: (viva: boolean) => void;
  viva: boolean;
}

const pedidos: Pedido[] = [];

/** Os pedidos mais recentes ficam vivos. Quem perde a vaga é avisado antes de quem ganha. */
function distribuir() {
  const vivas = new Set(pedidos.slice(-MAXIMO_VIVAS));
  const mudaram = pedidos.filter((p) => p.viva !== vivas.has(p)).sort((a, b) => Number(b.viva) - Number(a.viva));
  for (const p of mudaram) {
    p.viva = !p.viva;
    p.aoMudar(p.viva);
  }
}

/** Pede uma vaga e devolve a função que a libera. */
export function pedirVaga(aoMudar: (viva: boolean) => void): () => void {
  const pedido: Pedido = { aoMudar, viva: false };
  pedidos.push(pedido);
  distribuir();
  return () => {
    const indice = pedidos.indexOf(pedido);
    if (indice < 0) return;
    pedidos.splice(indice, 1);
    distribuir();
  };
}
