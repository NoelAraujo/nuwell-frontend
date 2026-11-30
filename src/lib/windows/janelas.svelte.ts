/**
 * O registro vivo das janelas flutuantes: uma `MemoriaDaJanela` por `id`, com
 * geometria, visão e estado de aberta como runas.
 *
 * `janela(id, opcoes)` é cacheado: o componente da janela e quem a abre
 * compartilham a MESMA instância. É isso que faz um gatilho abrir, o F5
 * restaurar e o shell desenhar sem passar estado entre eles.
 *
 * Persistência: ver `memoria.ts` (geometria = preferência no `localStorage`;
 * abertas + visão = sessão no `sessionStorage`).
 */

import { armazenamentoDeSessao, armazenamentoLocal, type Armazenamento } from './armazenamento';
import {
  chaveDaMemoria,
  chaveDaSessao,
  escreverMemoria,
  escreverSessao,
  janelaDaSessao,
  lerMemoria,
  lerSessao,
  type SessaoGravada,
} from './memoria';
import {
  centralizar,
  encaixar,
  mesmoRetangulo,
  MARGEM,
  MINIMO,
  type Retangulo,
  type Tamanho,
  type Viewport,
} from './retangulo';

export interface OpcoesDaJanela {
  /** Tamanho da janela quando ainda não há geometria lembrada. */
  largura: number;
  altura: number;
  /** Piso do redimensionamento. Padrão: `MINIMO` (`retangulo.ts`). */
  minLargura?: number;
  minAltura?: number;
  /** Abre com `showModal()` (com backdrop) em vez de `show()`. */
  modal?: boolean;
  /**
   * Guarda também a visão no `localStorage`: reabrir a janela (mesmo noutra
   * sessão) volta à última aba/categoria. Padrão: só na sessão.
   */
  lembrarVisao?: boolean;
}

export interface EstadoInicial {
  geometria: Retangulo | null;
  visao: Record<string, unknown>;
  aberta: boolean;
}

/**
 * O que o shell (`JanelaFlutuante.svelte`) precisa de uma memória. É de
 * propósito estrutural: o shell depende do CONTRATO, não da classe genérica
 * `MemoriaDaJanela<TVisao>`, e por isso aceita qualquer janela sem `any`.
 */
export interface JanelaControlada {
  readonly id: string;
  readonly opcoes: Required<OpcoesDaJanela>;
  readonly minima: Tamanho;
  geometria: Retangulo | null;
  aberta: boolean;
  retanguloPara(viewport: Viewport, margem?: number): Retangulo;
  lembrarGeometria(retangulo: Retangulo): void;
  fechar(): void;
}

export class MemoriaDaJanela<TVisao extends Record<string, unknown> = Record<string, unknown>> {
  readonly id: string;
  readonly opcoes: Required<OpcoesDaJanela>;
  /** Geometria lembrada (preferência). `null` = nunca arrastada: usa o padrão centralizado. */
  geometria = $state<Retangulo | null>(null);
  /**
   * Estado próprio da janela (a aba ativa, a categoria aberta). O shell não
   * interpreta: quem lê e escreve é o componente da janela. Fica na sessão e é
   * parcial de propósito — uma sessão antiga pode não ter todas as chaves.
   */
  visao = $state<Partial<TVisao>>({} as Partial<TVisao>);
  aberta = $state(false);

  constructor(id: string, opcoes: OpcoesDaJanela, inicial: EstadoInicial) {
    this.id = id;
    this.opcoes = {
      largura: opcoes.largura,
      altura: opcoes.altura,
      minLargura: opcoes.minLargura ?? MINIMO.largura,
      minAltura: opcoes.minAltura ?? MINIMO.altura,
      modal: opcoes.modal ?? false,
      lembrarVisao: opcoes.lembrarVisao ?? false,
    };
    this.geometria = inicial.geometria;
    this.visao = inicial.visao as Partial<TVisao>;
    this.aberta = inicial.aberta;
  }

  get minima(): Tamanho {
    return { largura: this.opcoes.minLargura, altura: this.opcoes.minAltura };
  }

  /** Como a janela deve abrir AGORA: a geometria lembrada (encaixada) ou o padrão centralizado. */
  retanguloPara(viewport: Viewport, margem = MARGEM): Retangulo {
    return this.geometria
      ? encaixar(this.geometria, viewport, this.minima, margem)
      : centralizar({ largura: this.opcoes.largura, altura: this.opcoes.altura }, viewport, margem);
  }

  /** Abre (ou traz para a frente) e, se veio visão nova, atualiza antes de gravar a sessão. */
  abrir(visao?: Partial<TVisao>) {
    if (visao) this.#definirVisaoLembrada(visao);
    this.aberta = true;
    gravarSessao();
  }

  fechar() {
    if (!this.aberta) return;
    this.aberta = false;
    gravarSessao();
  }

  /** Grava a preferência de geometria. Só chame ao FIM de um gesto (arrasto/tecla/redimensionamento). */
  lembrarGeometria(retangulo: Retangulo) {
    if (mesmoRetangulo(this.geometria, retangulo)) return;
    this.geometria = retangulo;
    this.#gravarMemoria();
  }

  definirVisao(visao: Partial<TVisao>) {
    this.#definirVisaoLembrada(visao);
    if (this.aberta) gravarSessao();
  }

  /** Atualiza a visão e, nas janelas com `lembrarVisao`, grava-a como preferência. */
  #definirVisaoLembrada(visao: Partial<TVisao>) {
    this.visao = { ...this.visao, ...visao };
    if (this.opcoes.lembrarVisao) this.#gravarMemoria();
  }

  #gravarMemoria() {
    const visao = this.opcoes.lembrarVisao ? ($state.snapshot(this.visao) as Record<string, unknown>) : undefined;
    memoriaArea.gravar(chaveDaMemoria(this.id), escreverMemoria(this.geometria, visao));
  }
}

// eslint-disable-next-line svelte/prefer-svelte-reactivity -- cache de janelas por id, consultado fora do template.
const memorias = new Map<string, MemoriaDaJanela<Record<string, unknown>>>();
const memoriaArea: Armazenamento = armazenamentoLocal();
const sessaoArea: Armazenamento = armazenamentoDeSessao();
let sessaoLida: SessaoGravada | null = null;

function sessao(): SessaoGravada {
  sessaoLida ??= lerSessao(sessaoArea.ler(chaveDaSessao));
  return sessaoLida;
}

/** Grava o retrato da sessão: quais janelas estão abertas e com que visão. */
function gravarSessao() {
  const abertas = janelasAbertas().map((janela) => ({
    id: janela.id,
    visao: $state.snapshot(janela.visao) as Record<string, unknown>,
  }));
  sessaoArea.gravar(chaveDaSessao, escreverSessao(abertas));
}

/**
 * A memória de uma janela. A primeira chamada cria e restaura da sessão; as
 * seguintes devolvem a mesma instância (as `opcoes` da primeira vencem).
 */
export function janela<TVisao extends Record<string, unknown> = Record<string, unknown>>(
  id: string,
  opcoes: OpcoesDaJanela,
): MemoriaDaJanela<TVisao> {
  const existente = memorias.get(id);
  if (existente) return existente as unknown as MemoriaDaJanela<TVisao>;

  const guardada = janelaDaSessao(sessao(), id);
  const lembrada = lerMemoria(memoriaArea.ler(chaveDaMemoria(id)));
  const criada = new MemoriaDaJanela<TVisao>(id, opcoes, {
    geometria: lembrada.geometria,
    visao: guardada?.visao ?? (opcoes.lembrarVisao ? lembrada.visao : undefined) ?? {},
    aberta: guardada !== null,
  });
  memorias.set(id, criada as unknown as MemoriaDaJanela<Record<string, unknown>>);
  return criada;
}

/**
 * A sessão diz que esta janela estava aberta (o F5 deve reabri-la)? Lê sem criar a
 * memória da janela: é o que deixa o componente dela ser carregado sob demanda.
 */
export function janelaEstavaAberta(id: string): boolean {
  return memorias.get(id)?.aberta ?? janelaDaSessao(sessao(), id) !== null;
}

/** As janelas abertas, na ordem em que foram registradas (a última é a de cima). */
export function janelasAbertas(): MemoriaDaJanela<Record<string, unknown>>[] {
  return [...memorias.values()].filter((janela) => janela.aberta);
}

/**
 * A janela que deve receber o Esc: a última registrada entre as abertas. Com as
 * janelas de hoje (exclusivas — abrir uma fecha a outra) isso É a janela aberta;
 * no dia em que duas coexistirem, a ordem passa a ser a de ativação.
 */
export function ehJanelaDeCima(id: string): boolean {
  return janelasAbertas().at(-1)?.id === id;
}
