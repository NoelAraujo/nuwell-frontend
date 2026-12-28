import type { CenaMotor } from '../tipos.ts';

export interface OpcoesMotorCena3d {
  canvas: HTMLCanvasElement;
  /** Camada HTML sobre o canvas, do mesmo tamanho, onde o motor posiciona os pins. */
  camadaPins: HTMLElement;
  /** Arrastar gira, roda aproxima. Pode mudar depois com `definirGirar`. */
  girar: boolean;
  /** WebGL 2 indisponível ou contexto perdido: quem usa o motor mostra a alternativa estática. */
  aoFalhar: (erro: Error) => void;
}

/** Uma cena 3D em um canvas. Várias podem coexistir; nenhuma usa ids do documento nem estado global. */
export interface MotorCena3d {
  /**
   * Troca a cena inteira e mostra a etapa sem animação. A montagem cede o quadro entre as peças e
   * resolve com o primeiro quadro já desenhado; as demais chamadas esperam por ela.
   */
  carregar(cena: CenaMotor, etapa: number): Promise<void>;
  /** Leva câmera, parâmetros, foco e pins à etapa. Resolve no fim; uma nova chamada interrompe a anterior. */
  irPara(etapa: number, duracaoMs: number): Promise<void>;
  definirGirar(girar: boolean): void;
  /** Imagem PNG (data URL) do quadro atual, com fundo transparente e pins desenhados. */
  capturar(largura: number, altura: number): Promise<string>;
  /** Altura (px de layout) de um cartão sobre a base do palco: a cena se acomoda acima dele, com suavidade. */
  definirReserva(altura: number): void;
  /** Pausa ou retoma as animações (slide fora de vista, aba oculta). */
  definirAtivo(ativo: boolean): void;
  destruir(): void;
}
