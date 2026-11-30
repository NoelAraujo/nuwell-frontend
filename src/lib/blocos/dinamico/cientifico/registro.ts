import { ESTILOS_CIENTIFICOS, type EstiloCientifico } from './estilos';
import type { DesenharCena } from './contrato';
const carregadores = {
  biologia: () => import('./cenas/biologia/index'),
  aquatico: () => import('./cenas/aquatico/index'),
  cosmos: () => import('./cenas/cosmos/index'),
  'fisico-quimica': () => import('./cenas/fisico-quimica/index'),
  matematica: () => import('./cenas/matematica/index'),
  terra: () => import('./cenas/terra/index'),
  musica: () => import('./cenas/musica/index'),
  sociologia: () => import('./cenas/sociologia/index'),
  costura: () => import('./cenas/costura/index'),
  pintura: () => import('./cenas/pintura/index'),
  artes: () => import('./cenas/artes/index'),
};
/** Um pacote de cinco cenas por tema, carregado apenas quando escolhido. */
export async function carregarCena(id: EstiloCientifico): Promise<DesenharCena> {
  const estilo = ESTILOS_CIENTIFICOS.find((item) => item.id === id);
  if (!estilo) throw new Error(`Estilo ausente: ${id}`);
  const modulo = await carregadores[estilo.grupo]();
  const cena = modulo.cenas[id];
  if (!cena) throw new Error(`Cena ausente: ${id}`);
  return cena;
}
