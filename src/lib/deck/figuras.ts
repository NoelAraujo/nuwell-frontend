import type { BlockData, BlockId, EstiloLegenda, FundoLegenda, PosicaoLegenda, Slide } from '../types.ts';

export const ESTILOS_LEGENDA: readonly EstiloLegenda[] = ['nenhuma', 'sobreposta', 'academica', 'simples'];

export function estiloDaLegenda(dados: Pick<BlockData['figura'], 'estiloLegenda'>): EstiloLegenda {
  return dados.estiloLegenda && ESTILOS_LEGENDA.includes(dados.estiloLegenda) ? dados.estiloLegenda : 'sobreposta';
}

export function chaveFigura(slideId: number, blockId: BlockId): string {
  return `${slideId}\u0000${blockId}`;
}

/**
 * Número de "FIGURA N" de cada figura do deck, na ordem dos slides e dos blocos.
 * Só as figuras de legenda acadêmica contam; as outras recebem o número que
 * teriam se passassem a ser acadêmicas (assim a prévia do estúdio já mostra o
 * número certo ao trocar o estilo). `substituto` troca o slide de mesmo id —
 * é o slide com o rascunho do estúdio. Se ele não está no deck, só ele conta.
 */
export function numerarFiguras(slides: readonly Slide[], substituto?: Slide): ReadonlyMap<string, number> {
  const lista = !substituto
    ? slides
    : slides.some((slide) => slide.id === substituto.id)
      ? slides.map((slide) => (slide.id === substituto.id ? substituto : slide))
      : [substituto];
  const numeros = new Map<string, number>();
  let academicas = 0;
  for (const slide of lista) {
    for (const bloco of slide.blocks) {
      if (bloco.type !== 'figura') continue;
      numeros.set(chaveFigura(slide.id, bloco.id), academicas + 1);
      if (estiloDaLegenda(bloco.data) === 'academica') academicas++;
    }
  }
  return numeros;
}

// --- Legenda sobre a foto e tela cheia ---

export const posicoes: readonly PosicaoLegenda[] = [
  'faixa',
  'inferior-esquerda',
  'inferior-direita',
  'superior-esquerda',
  'superior-direita',
];
export const fundos: readonly FundoLegenda[] = ['padrao', 'vidro', 'solido', 'sombra'];
export const VEU_MAXIMO = 0.95;
export const AMPLIACAO_MAXIMA = 3;
export const ESCALA_IMAGEM_MIN = 0.01;
export const ESCALA_IMAGEM_MAX = 2;

const objeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);
const numeroEm = (valor: unknown, minimo: number, maximo: number): valor is number =>
  typeof valor === 'number' && Number.isFinite(valor) && valor >= minimo && valor <= maximo;

/** Valida só os campos novos da figura. Devolve a primeira mensagem de erro, ou `null`. */
export function validarOpcoesFigura(dados: unknown): string | null {
  if (!objeto(dados)) return 'dados da figura precisam ser um objeto.';
  if (dados.mermaid !== undefined && (typeof dados.mermaid !== 'string' || dados.mermaid.length > 50_000)) {
    return 'mermaid precisa ser texto de até 50 mil caracteres.';
  }
  if (dados.posicaoLegenda !== undefined && !posicoes.includes(dados.posicaoLegenda as PosicaoLegenda))
    return `posicaoLegenda inválida ("${String(dados.posicaoLegenda)}").`;
  if (dados.fundoLegenda !== undefined && !fundos.includes(dados.fundoLegenda as FundoLegenda))
    return `fundoLegenda inválido ("${String(dados.fundoLegenda)}").`;
  for (const campo of ['contrasteAutomaticoLegenda', 'rotuloLegenda', 'sangria', 'rotulosSangria']) {
    if (dados[campo] !== undefined && typeof dados[campo] !== 'boolean') return `${campo} precisa ser booleano.`;
  }
  if (dados.veuLegenda !== undefined && !numeroEm(dados.veuLegenda, 0, VEU_MAXIMO))
    return `veuLegenda precisa ser um número de 0 a ${VEU_MAXIMO}.`;
  if (dados.focoImagem !== undefined) {
    const foco = dados.focoImagem;
    if (!objeto(foco) || !numeroEm(foco.x, 0, 1) || !numeroEm(foco.y, 0, 1))
      return 'focoImagem precisa ser {x, y} com números de 0 a 1.';
    if (Object.keys(foco).some((chave) => chave !== 'x' && chave !== 'y')) return 'focoImagem só aceita x e y.';
  }
  if (dados.ampliacaoImagem !== undefined && !numeroEm(dados.ampliacaoImagem, 1, AMPLIACAO_MAXIMA))
    return `ampliacaoImagem precisa ser um número de 1 a ${AMPLIACAO_MAXIMA}.`;
  if (dados.escalaImagem !== undefined && !numeroEm(dados.escalaImagem, ESCALA_IMAGEM_MIN, ESCALA_IMAGEM_MAX))
    return `escalaImagem precisa ser um número de ${ESCALA_IMAGEM_MIN} a ${ESCALA_IMAGEM_MAX}.`;
  return null;
}

/** Escrita: tira os campos novos que só repetem o padrão. O véu só fica com o automático desligado. */
export function limparPadroesFigura<T extends Record<string, unknown>>(dados: T): T {
  const saida: Record<string, unknown> = { ...dados };
  if (saida.posicaoLegenda === 'faixa') delete saida.posicaoLegenda;
  if (saida.fundoLegenda === 'padrao') delete saida.fundoLegenda;
  if (saida.contrasteAutomaticoLegenda !== false) {
    delete saida.contrasteAutomaticoLegenda;
    delete saida.veuLegenda;
  }
  for (const campo of ['rotuloLegenda', 'sangria', 'rotulosSangria']) if (saida[campo] === false) delete saida[campo];
  const foco = saida.focoImagem;
  if (objeto(foco) && foco.x === 0.5 && foco.y === 0.5) delete saida.focoImagem;
  if (saida.ampliacaoImagem === 1) delete saida.ampliacaoImagem;
  if (saida.escalaImagem === 1) delete saida.escalaImagem;
  return saida as T;
}
