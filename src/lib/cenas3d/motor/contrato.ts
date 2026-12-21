import type { AncoraMontagem, CenaMotor, EtapaMontagem, PecaMontagem, Valores } from '../tipos.ts';

/** O que se pode escolher na cena. Uma marca é citada pela posição em `montagem.marcas`. */
export type Alvo = { tipo: 'peca'; id: string } | { tipo: 'marca'; indice: number };
/** Lugar, tamanho e giro de uma peça, com os campos (e os eixos) da montagem. */
export type Transformacao = Partial<
  Pick<PecaMontagem, 'x' | 'y' | 'altura' | 'tamanho' | 'giro' | 'inclinaX' | 'inclinaY'>
>;
export type Transformacoes = Record<string, Transformacao>;
/** `ancorar`: o próximo clique em uma peça devolve o ponto exato, em vez de escolhê-la. */
export type ModoDoPalco = 'escolher' | 'ancorar';

export interface OpcoesMotorCena3d {
  canvas: HTMLCanvasElement;
  /** Camada HTML sobre o canvas, do mesmo tamanho, onde o motor posiciona os pins. */
  camadaPins: HTMLElement;
  /** Arrastar gira, roda aproxima. Pode mudar depois com `definirGirar`. */
  girar: boolean;
  /** WebGL 2 indisponível ou contexto perdido: quem usa o motor mostra a alternativa estática. */
  aoFalhar: (erro: Error) => void;
  /** Só no estúdio: clique em uma peça ou marca (null no fundo). `somar`: com Shift. */
  aoEscolher?: (alvo: Alvo | null, somar: boolean) => void;
  /**
   * Só no estúdio: as peças escolhidas foram arrastadas (mover), giradas (Ctrl + arrastar) ou redimensionadas
   * (Ctrl + roda). O motor já as mostra no lugar novo; `fim` marca o último aviso do gesto.
   */
  aoTransformar?: (mudancas: Transformacoes, fim: boolean) => void;
  /** Quais peças um gesto que começa em `id` move juntas; vazio faz o arraste girar a cena. */
  pecasDoGesto?: (id: string) => string[];
  /** Só no estúdio, no modo `ancorar`: ponto clicado em uma peça. */
  aoAncorar?: (ancora: AncoraMontagem) => void;
  /** Só no estúdio: botão direito, com tudo o que está sob o cursor, da frente para trás (pixels da janela). */
  aoAbrirMenu?: (alvos: Alvo[], x: number, y: number) => void;
  /** Só no estúdio: duplo clique em uma peça. No fundo, volta à vista da etapa. */
  aoAbrirPeca?: (id: string) => void;
}

/** Uma cena 3D em um canvas. Várias podem coexistir; nenhuma usa ids do documento nem estado global. */
export interface MotorCena3d {
  /**
   * Troca a cena inteira e mostra a etapa sem animação. A montagem cede o quadro entre as peças e
   * resolve com o primeiro quadro já desenhado; as demais chamadas esperam por ela. `manterCamera` serve para refazer
   * a mesma cena depois de uma edição: se o usuário girou a cena nesta etapa, ela continua como ele deixou.
   */
  carregar(cena: CenaMotor, etapa: number, opcoes?: { manterCamera?: boolean }): Promise<void>;
  /** Leva câmera, parâmetros, foco e pins à etapa. Resolve no fim; uma nova chamada interrompe a anterior. */
  irPara(etapa: number, duracaoMs: number): Promise<void>;
  /** Refaz só uma peça, sem reconstruir a cena. */
  definirParametros(id: string, params: Valores): void;
  /** Muda lugar, tamanho ou giro de peças sem reconstruir a cena. */
  transformar(mudancas: Transformacoes): void;
  definirModo(modo: ModoDoPalco): void;
  definirGirar(girar: boolean): void;
  /** Contorna o que está escolhido no estúdio. */
  destacar(alvos: Alvo[]): void;
  /** Leva a câmera a uma vista (botões Frontal, Perspectiva, Lateral). */
  mostrarVista(vista: EtapaMontagem['vista'], duracaoMs: number): void;
  /** Centraliza a peça, ou a cena toda sem `id`, mantendo o giro. */
  centralizar(id?: string): void;
  /** Vista atual da câmera, para gravar em uma etapa. */
  vista(): EtapaMontagem['vista'];
  /** Resultados calculados da peça, inclusive a luz que chegou nela. */
  leituras(id: string): [rotulo: string, valor: string][];
  /** Imagem PNG (data URL) do quadro atual, com fundo transparente e pins desenhados. */
  capturar(largura: number, altura: number): Promise<string>;
  /** Altura (px de layout) de um cartão sobre a base do palco: a cena se acomoda acima dele, com suavidade. */
  definirReserva(altura: number): void;
  /** Pausa ou retoma as animações (slide fora de vista, aba oculta). */
  definirAtivo(ativo: boolean): void;
  destruir(): void;
}
