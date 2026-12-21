/**
 * Quadros sob demanda: só pede o próximo quadro enquanto `pintar` disser que ainda há movimento
 * e `podeRodar` permitir (aba visível, em vista, motor ativo).
 */
export interface Laco {
  /** Garante um quadro (e os seguintes, se houver movimento). */
  invalidar(): void;
  parar(): void;
}

export function criarLaco(pintar: (ms: number) => boolean, podeRodar: () => boolean): Laco {
  let pedido = 0;
  function quadro(ms: number) {
    pedido = 0;
    if (podeRodar() && pintar(ms)) invalidar();
  }
  function invalidar() {
    if (!pedido && podeRodar()) pedido = requestAnimationFrame(quadro);
  }
  return {
    invalidar,
    parar() {
      cancelAnimationFrame(pedido);
      pedido = 0;
    },
  };
}

type Escalonador = { yield?: () => Promise<void> };

/** Devolve o controle ao navegador e volta logo depois, sem a espera mínima dos temporizadores. */
export function ceder(): Promise<void> {
  const escalonador = (globalThis as { scheduler?: Escalonador }).scheduler;
  if (escalonador?.yield) return escalonador.yield();
  if (typeof MessageChannel === 'undefined') return new Promise((resolver) => setTimeout(resolver));
  return new Promise((resolver) => {
    const canal = new MessageChannel();
    canal.port1.onmessage = () => {
      canal.port1.close();
      resolver();
    };
    canal.port2.postMessage(null);
  });
}
