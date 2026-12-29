export const MODOS_DEDUCAO = ['anota', 'encaixa', 'pilha', 'mapa', 'conta'] as const;
export type ModoDeducao = (typeof MODOS_DEDUCAO)[number];
export const LUGARES_NOTA = ['termo', 'margem', 'faixa'] as const;
export type LugarNota = (typeof LUGARES_NOTA)[number];

export interface RegraDeducao {
  nome?: string;
  latex: string;
}

/** Linha da conta à parte, com o comentário que a explica. */
export interface LinhaConta {
  latex: string;
  nota?: string;
}

/** Uma linha da dedução. `\alvo{…}` dentro do LaTeX marca o que vai mudar no passo seguinte. */
export interface PassoDeducao {
  latex: string;
  /** Nome curto do passo, para a trilha e o mapa. */
  nome?: string;
  /** O que fazer com o alvo para chegar à próxima linha. */
  nota?: string;
  /** Cartões do modo `encaixa`: de onde saem os pedaços da próxima linha. */
  regras?: RegraDeducao[];
  /** Linhas intermediárias do modo `conta`, resolvidas à parte. */
  conta?: (string | LinhaConta)[];
}

/** O conteúdo é um só; `modo` escolhe apenas como ele aparece. */
export interface DadosDeducao {
  ativo: boolean;
  modo: ModoDeducao;
  nota?: LugarNota;
  /** Faixa do topo, sempre à vista. Aceitam `$…$`. */
  dados?: string;
  objetivo?: string;
  /** Linhas que não derivam uma da outra: cada nota explica a própria linha e entra junto com ela. */
  independentes?: boolean;
  passos: PassoDeducao[];
}
