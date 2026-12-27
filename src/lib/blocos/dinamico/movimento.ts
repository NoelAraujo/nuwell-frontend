/** Quem pode animar, entre o palco, o player e o estúdio. Um diálogo cobre o que está
 * atrás: só a camada de cima se move (o diálogo que pediu por último; sem diálogo, a
 * página). Dentro dela, as instâncias comuns andam juntas e, entre as exclusivas
 * (sem "Animar sem foco"), só a que pediu por último; quando ela sai, a anterior volta. */
type Interessado = {
  camada: Element | null;
  exclusivo: boolean;
  anima: boolean;
  perdeu: () => void;
  ganhou: () => void;
};
const interessados: Interessado[] = [];

function repartir() {
  const recentes = [...interessados].reverse();
  const topo = recentes.find((i) => i.camada)?.camada ?? null;
  const unico = recentes.find((i) => i.exclusivo && i.camada === topo);
  // Quem perde é avisado antes de quem ganha.
  for (const anima of [false, true])
    for (const i of interessados) {
      if ((i.camada === topo && (!i.exclusivo || i === unico)) !== anima || i.anima === anima) continue;
      i.anima = anima;
      if (anima) i.ganhou();
      else i.perdeu();
    }
}

export function reservarMovimento(
  perdeu: () => void,
  ganhou: () => void = () => {},
  { camada = null, exclusivo = true }: { camada?: Element | null; exclusivo?: boolean } = {},
): () => void {
  const entrada = { camada, exclusivo, anima: false, perdeu, ganhou };
  interessados.push(entrada);
  repartir();
  return () => {
    const i = interessados.indexOf(entrada);
    if (i < 0) return;
    interessados.splice(i, 1);
    if (entrada.anima) perdeu();
    repartir();
  };
}
