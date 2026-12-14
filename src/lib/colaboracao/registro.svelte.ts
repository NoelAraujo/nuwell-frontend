// Ponto de contato entre o editor e a edição em grupo. Não importa o Yjs: sem sala
// (padrão), `colaboracao.sessao` é nulo e o editor se comporta como sempre.

export type TipoDePintura = 'cor' | 'marca';

/** Trecho preso às letras: continua valendo depois que os colegas mexem no texto. */
export interface TrechoAncorado {
  pintar(tipo: TipoDePintura, valor: string | null): void;
}

export interface CampoLigado {
  ancorar(range: Range): TrechoAncorado;
}

export interface SessaoNoEditor {
  /** Chave do campo na sala, ou `null` se ele não é compartilhado. */
  chave(slideId: number, blockId: string, field: string): string | null;
  ligar(elemento: HTMLElement, chave: string): { destroy(): void };
  /** Leva ao deck local o que ainda está só no documento da sala. */
  gravar(): void;
}

export const colaboracao = $state<{ sessao: SessaoNoEditor | null; versao: number; ativos: number; videos: Record<string, number> }>({
  sessao: null,
  versao: 0,
  /** Sobe quando um arquivo de projeto (modelo 3D) chega da sala: os blocos tentam abrir de novo. */
  ativos: 0,
  videos: {},
});

export const camposLigados = new WeakMap<Element, CampoLigado>();

/**
 * Ponte leve entre o cabeçalho do editor e a janela do grupo (carregada sob demanda):
 * o menu Arquivo abre a janela por aqui e o chip do cabeçalho mostra o estado da sala.
 */
export const grupoUi = $state<{ aberto: boolean; resumo: string; alerta: boolean; arquivos: string }>({
  aberto: false,
  resumo: '',
  alerta: false,
  /** Imagens e modelos 3D a caminho ("Baixando imagens 3/12"); vazio quando não há nada. */
  arquivos: '',
});
