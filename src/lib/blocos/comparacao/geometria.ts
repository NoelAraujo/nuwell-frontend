import type { CamadaComparacao, LadoComparacao, PontoComparacao, RevelacaoComparacao } from './modelo.ts';
export interface TamanhoComparacao {
  largura: number;
  altura: number;
}
export interface RetanguloComparacao extends TamanhoComparacao {
  x: number;
  y: number;
}
const limitar = (valor: number, min: number, max: number) => Math.max(min, Math.min(max, valor));
export const percentualComparacao = (valor: number) => (Number.isFinite(valor) ? limitar(valor, 0, 100) : 50);
const tamanhoValido = (t: TamanhoComparacao) =>
  Number.isFinite(t.largura) && Number.isFinite(t.altura) && t.largura > 0 && t.altura > 0;

/** Pixels locais do quadro, sem CSS zoom ou coordenadas da tela. */
export function enquadrarImagemComparacao(
  imagem: TamanhoComparacao,
  quadro: TamanhoComparacao,
  transformacao: CamadaComparacao['transformacao'],
): RetanguloComparacao | null {
  if (!tamanhoValido(imagem) || !tamanhoValido(quadro)) return null;
  const fatores = [quadro.largura / imagem.largura, quadro.altura / imagem.altura];
  const escala =
    (transformacao.encaixe === 'cobrir' ? Math.max(...fatores) : Math.min(...fatores)) * transformacao.ampliacao;
  const largura = imagem.largura * escala;
  const altura = imagem.altura * escala;
  return {
    largura,
    altura,
    x: (quadro.largura - largura) / 2 + transformacao.deslocamento.x * quadro.largura,
    y: (quadro.altura - altura) / 2 + transformacao.deslocamento.y * quadro.altura,
  };
}
export const pontoDaImagemNoQuadro = (ponto: PontoComparacao, imagem: RetanguloComparacao): PontoComparacao => ({
  x: imagem.x + ponto.x * imagem.largura,
  y: imagem.y + ponto.y * imagem.altura,
});
export const pontoDoQuadroNaImagem = (ponto: PontoComparacao, imagem: RetanguloComparacao): PontoComparacao => ({
  x: (ponto.x - imagem.x) / imagem.largura,
  y: (ponto.y - imagem.y) / imagem.altura,
});

export function anotacaoComparacaoVisivel(
  ponto: PontoComparacao,
  quadro: TamanhoComparacao,
  camada: LadoComparacao,
  direcao: RevelacaoComparacao['direcao'],
  posicao: number,
): boolean {
  if (
    !tamanhoValido(quadro) ||
    !Number.isFinite(ponto.x) ||
    !Number.isFinite(ponto.y) ||
    ponto.x < 0 ||
    ponto.y < 0 ||
    ponto.x > quadro.largura ||
    ponto.y > quadro.altura
  )
    return false;
  const percentual = percentualComparacao(posicao);
  if (percentual === 0) return camada === 'revelada';
  if (percentual === 100) return camada === 'inicial';
  const eixo = direcao === 'vertical' ? ponto.x : ponto.y;
  const limite = (percentual / 100) * (direcao === 'vertical' ? quadro.largura : quadro.altura);
  return camada === 'inicial' ? eixo < limite : eixo >= limite;
}
export function recorteInicialComparacao(direcao: RevelacaoComparacao['direcao'], posicao: number): string {
  const resto = 100 - percentualComparacao(posicao);
  return direcao === 'vertical' ? `inset(0 ${resto}% 0 0)` : `inset(0 0 ${resto}% 0)`;
}
/** `caixa` é o centro normalizado do rótulo; o clamp visual não altera o modelo. */
export function caixaRotuloComparacao(
  caixa: PontoComparacao,
  quadro: TamanhoComparacao,
  medida: TamanhoComparacao,
): RetanguloComparacao {
  const largura = Math.min(Math.max(0, medida.largura), Math.max(0, quadro.largura));
  const altura = Math.min(Math.max(0, medida.altura), Math.max(0, quadro.altura));
  return {
    largura,
    altura,
    x: limitar(caixa.x * quadro.largura - largura / 2, 0, Math.max(0, quadro.largura - largura)),
    y: limitar(caixa.y * quadro.altura - altura / 2, 0, Math.max(0, quadro.altura - altura)),
  };
}
export function fimConectorComparacao(ponto: PontoComparacao, caixa: RetanguloComparacao): PontoComparacao {
  return {
    x: limitar(ponto.x, caixa.x, caixa.x + caixa.largura),
    y: limitar(ponto.y, caixa.y, caixa.y + caixa.altura),
  };
}

/** Evita sobrepor rótulos quando existe espaço vertical, sem mudar as posições salvas. */
export function organizarRotulosComparacao<T extends { caixa: RetanguloComparacao }>(
  rotulos: T[],
  quadro: TamanhoComparacao,
  espaco = 4,
): (T & { sobreposto: boolean })[] {
  const colocadas: RetanguloComparacao[] = [];
  const cruza = (a: RetanguloComparacao, b: RetanguloComparacao) =>
    a.x < b.x + b.largura + espaco &&
    a.x + a.largura + espaco > b.x &&
    a.y < b.y + b.altura + espaco &&
    a.y + a.altura + espaco > b.y;
  return rotulos.map((rotulo) => {
    const preferida = rotulo.caixa;
    if (!preferida.largura || !preferida.altura) return { ...rotulo, sobreposto: false };
    const limite = Math.max(0, quadro.altura - preferida.altura);
    const candidatos = [
      ...new Set(
        [
          preferida.y,
          0,
          limite,
          ...colocadas.flatMap((caixa) => [caixa.y - preferida.altura - espaco, caixa.y + caixa.altura + espaco]),
        ].map((y) => limitar(y, 0, limite)),
      ),
    ].sort((a, b) => Math.abs(a - preferida.y) - Math.abs(b - preferida.y));
    const y = candidatos.find((y) => !colocadas.some((caixa) => cruza({ ...preferida, y }, caixa)));
    const caixa = { ...preferida, y: y ?? preferida.y };
    colocadas.push(caixa);
    return { ...rotulo, caixa, sobreposto: y === undefined };
  });
}
