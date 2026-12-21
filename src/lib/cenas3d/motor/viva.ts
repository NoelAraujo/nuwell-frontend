import type { Group } from 'three';
import type { SistemaOptico } from '../optics/system.js';
import type { CenaMotor, EtapaMontagem } from '../tipos.ts';
import type { Alvo } from './contrato.ts';
import { completarVista, type VistaMotor } from './enquadramento.ts';
import { liberarArvore } from './liberar.ts';
import type { Pecas } from './pecas.ts';

/** A cena que está na tela: peças, óptica e os dados com que foram montadas. */
export interface Viva {
  cena: CenaMotor;
  grupo: Group;
  pecas: Pecas;
  optica: SistemaOptico | null;
}

/** Cópia que o motor pode alterar (os parâmetros mudam durante as transições). */
export const clonarCena = (cena: CenaMotor): CenaMotor => ({
  ...cena,
  objetos: cena.objetos.map((o) => ({ ...o, params: { ...o.params } })),
});

export function descartar({ optica, grupo }: Pick<Viva, 'optica' | 'grupo'>) {
  optica?.dispose();
  liberarArvore(grupo);
  grupo.removeFromParent();
}

export const vistaDaMontagem = ({ giro, inclinacao, zoom, panX = 0, panY = 0, lateral = 0 }: EtapaMontagem['vista']) =>
  completarVista([0, giro, inclinacao, zoom, 0, lateral, panX, panY]);

const arredondar = (n: number, casas = 1) => Math.round(n * 10 ** casas) / 10 ** casas;
export function vistaParaMontagem(vista: VistaMotor): EtapaMontagem['vista'] {
  const [, giro = 0, inclinacao = 0, zoom = 0, , lateral = 0, panX = 0, panY = 0] = vista;
  return {
    giro: arredondar(giro),
    inclinacao: arredondar(inclinacao),
    zoom: arredondar(zoom),
    ...(lateral && { lateral: arredondar(lateral) }),
    ...(panX && { panX: arredondar(panX, 3) }),
    ...(panY && { panY: arredondar(panY, 3) }),
  };
}

export const indicesDasMarcas = (alvos: Alvo[]) =>
  alvos.flatMap((alvo) => (alvo.tipo === 'marca' ? [alvo.indice] : []));
export const idsDasPecas = (alvos: Alvo[]) => alvos.flatMap((alvo) => (alvo.tipo === 'peca' ? [alvo.id] : []));
