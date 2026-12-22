import { T } from '../three.js';
import { definirOrientacao, orientacao } from '../vista.js';
import type { VistaMotor } from './enquadramento.ts';

const ZOOM_MINIMO = 40;
const ZOOM_MAXIMO = 280;

export interface OpcoesCamera {
  /** Vista atual: a câmera escreve aqui. */
  vista: () => VistaMotor;
  horizonteFixo: () => boolean;
  /** Tamanho do palco em pixels de layout (não afetado por `transform: scale`). */
  palco: () => { largura: number; altura: number };
  aoMudar: () => void;
}

/** Movimentos da câmera comandados por quem assiste, iguais para ponteiro e teclado. Distâncias em pixels do palco. */
export interface Camera {
  /** Gira a partir da vista `partida`. */
  orbitar(partida: VistaMotor, dx: number, dy: number): void;
  deslocar(partida: VistaMotor, dx: number, dy: number): void;
  aproximar(zoom: number): void;
}

export function criarCamera({ vista, horizonteFixo, palco, aoMudar }: OpcoesCamera): Camera {
  return {
    orbitar(partida, dx, dy) {
      const atual = vista();
      if (horizonteFixo()) {
        // Mesa fixa: gira em torno do eixo vertical e mantém o horizonte nivelado.
        atual[1] = ((((partida[1]! + dx * 0.45 + 180) % 360) + 360) % 360) - 180;
        atual[2] = Math.max(5, Math.min(88, partida[2]! + dy * 0.4));
        atual[5] = 0;
      } else {
        const distancia = Math.hypot(dx, dy);
        if (!distancia) return;
        const { largura, altura } = palco();
        const raio = Math.max(110, Math.min(largura, altura) * 0.34);
        const eixo = new T.Vector3(dy / distancia, dx / distancia, 0);
        const delta = new T.Quaternion().setFromAxisAngle(eixo, distancia / raio);
        definirOrientacao(atual, delta.multiply(orientacao(partida)).normalize());
      }
      aoMudar();
    },
    deslocar(partida, dx, dy) {
      const atual = vista();
      const { largura, altura } = palco();
      atual[6] = partida[6]! + dx / largura;
      atual[7] = partida[7]! + dy / altura;
      aoMudar();
    },
    aproximar(zoom) {
      vista()[3] = Math.min(ZOOM_MAXIMO, Math.max(ZOOM_MINIMO, zoom));
      aoMudar();
    },
  };
}
