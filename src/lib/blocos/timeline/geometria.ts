import type { EventoTimeline } from './modelo.ts';

export type DensidadeTimeline = 'titulo' | 'ano' | 'marcos';
export interface EntradaGeometriaTimeline {
  eventos: readonly EventoTimeline[];
  largura: number;
  altura: number;
  continuidade?: boolean;
  orientacao?: 'horizontal' | 'vertical';
  escala?: 'uniforme' | 'proporcional';
  detalhe?: boolean;
  fonteData?: number;
  fonteTitulo?: number;
  /** Altura natural medida do painel, antes de decidir se cabe na célula. */
  alturaDetalhe?: number;
}
export interface MarcoTimeline {
  indice: number;
  x: number;
  y: number;
  lado: 'acima' | 'abaixo' | 'direita';
  rotulo: { x: number; y: number; largura: number; altura: number; densidade: DensidadeTimeline };
}
export interface GeometriaTimeline {
  largura: number;
  altura: number;
  orientacao: 'horizontal' | 'vertical';
  marcos: MarcoTimeline[];
  eixo: { x1: number; y1: number; x2: number; y2: number };
  painelPermitido: boolean;
  margemInferiorDetalhe: number;
  larguraDetalheLateral: number;
  alturaDetalhe: number;
  escalaEfetiva: 'uniforme' | 'proporcional';
  semValoresNumericos: boolean;
  espacamentoMinimo: number;
}

/** Não interpreta séculos/meses: valor explícito usa a unidade escolhida pelo usuário. */
export function valorNumericoEvento(evento: EventoTimeline): number | null {
  if (typeof evento.valor === 'number' && Number.isFinite(evento.valor)) return evento.valor;
  const ano = evento.quando.match(/\d{4}/);
  return ano ? Number(ano[0]) : null;
}

const medida = (valor: number | undefined, padrao = 0): number =>
  typeof valor === 'number' && Number.isFinite(valor) ? Math.max(0, valor) : padrao;

/** Relaxamento linear nos dois sentidos; conserva a ordem mesmo com datas desordenadas. */
function distribuir(
  valores: readonly (number | null)[],
  inicio: number,
  fim: number,
  proporcional: boolean,
  minimo: number,
): number[] {
  const n = valores.length;
  if (!n) return [];
  if (n === 1) return [(inicio + fim) / 2];
  const amplitude = fim - inicio;
  const uniforme = Array.from({ length: n }, (_, i) => inicio + (amplitude * i) / (n - 1));
  if (!proporcional) return uniforme;
  // Normalizar antes da subtração evita Infinity ao combinar valores finitos extremos.
  let maiorModulo = 1;
  for (const valor of valores) if (valor !== null) maiorModulo = Math.max(maiorModulo, Math.abs(valor));
  let menor = Infinity,
    maior = -Infinity;
  for (const valor of valores)
    if (valor !== null) {
      menor = Math.min(menor, valor / maiorModulo);
      maior = Math.max(maior, valor / maiorModulo);
    }
  if (!(maior > menor)) return uniforme;
  const posicoes = valores.map((valor, i) =>
    valor === null ? uniforme[i]! : inicio + amplitude * ((valor / maiorModulo - menor) / (maior - menor)),
  );
  // O mínimo cabe no eixo inclusive com milhares de eventos: nunca corta a lista.
  for (let i = 1; i < n; i++) posicoes[i] = Math.max(posicoes[i]!, posicoes[i - 1]! + minimo);
  posicoes[n - 1] = Math.min(fim, posicoes[n - 1]!);
  for (let i = n - 2; i >= 0; i--) posicoes[i] = Math.min(posicoes[i]!, posicoes[i + 1]! - minimo);
  return posicoes.map((posicao) => Math.max(inicio, Math.min(fim, posicao)));
}

/** Pura e sem presets: toda a geometria usa a célula e a tipografia realmente medidas. */
export function calcularGeometriaTimeline(entrada: EntradaGeometriaTimeline): GeometriaTimeline {
  const largura = medida(entrada.largura),
    altura = medida(entrada.altura);
  const fonteData = Math.max(1, medida(entrada.fonteData, 14));
  const fonteTitulo = Math.max(1, medida(entrada.fonteTitulo, 16));
  const orientacao = entrada.orientacao ?? 'horizontal';
  const horizontal = orientacao === 'horizontal';
  const margem = Math.min(fonteData * 0.8, largura * 0.08, altura * 0.08);
  const intervalo = Math.min(fonteData * 0.5, largura * 0.04, altura * 0.04);
  const alturaNaturalDetalhe = medida(entrada.alturaDetalhe, fonteData * 4 + fonteTitulo * 2.4);
  const alturaMinimaDiagrama = fonteData * (horizontal ? 6 : 4);
  // Reserve largura para rótulos e texto antes de escolher a posição lateral.
  const lateral = !horizontal && largura >= fonteTitulo * 24 + margem * 2;
  const larguraDetalheLateral = lateral ? largura * 0.42 : 0;
  const painelPermitido =
    entrada.detalhe !== false &&
    entrada.eventos.length > 0 &&
    largura >= fonteData * 10 &&
    alturaNaturalDetalhe > 0 &&
    altura >= alturaNaturalDetalhe + margem + (lateral ? margem : intervalo + alturaMinimaDiagrama);
  const alturaDetalhe = painelPermitido ? alturaNaturalDetalhe : 0;
  const margemInferiorDetalhe = painelPermitido ? margem : 0;
  const larguraDiagrama = painelPermitido && lateral ? largura * 0.97 - larguraDetalheLateral - intervalo : largura;
  const alturaDiagrama =
    painelPermitido && !lateral ? Math.max(0, altura - alturaDetalhe - margemInferiorDetalhe - intervalo) : altura;
  const valores = entrada.eventos.map(valorNumericoEvento);
  const semValoresNumericos = entrada.escala === 'proporcional' && !valores.some((valor) => valor !== null);
  let primeiroValor: number | null = null,
    valoresDistintos = false;
  for (const valor of valores)
    if (valor !== null) {
      if (primeiroValor === null) primeiroValor = valor;
      else if (valor !== primeiroValor) valoresDistintos = true;
    }
  const escalaEfetiva = entrada.escala === 'proporcional' && valoresDistintos ? 'proporcional' : 'uniforme';
  const alturaAno = fonteData * 1.25;
  const alturaTitulo = alturaAno + fonteTitulo * 2.4;
  const qtd = entrada.eventos.length;
  const fracaoHorizontal = qtd === 2 ? 0.28 : qtd === 3 ? 0.16 : entrada.continuidade ? 0.12 : 0.08;
  const inicio = horizontal
    ? Math.min(largura / 2, Math.max(margem, largura * fracaoHorizontal))
    : Math.min(
        alturaDiagrama / 2,
        Math.max(margem + alturaTitulo / 2, qtd === 2 ? alturaDiagrama * 0.26 : alturaTitulo / 2),
      );
  const fim = Math.max(inicio, (horizontal ? largura : alturaDiagrama) - inicio);
  const amplitude = fim - inicio;
  const espacamentoMinimo =
    entrada.eventos.length > 1 ? Math.min(fonteData * 2, (amplitude / (entrada.eventos.length - 1)) * 0.7) : 0;
  const posicoes = distribuir(valores, inicio, fim, escalaEfetiva === 'proporcional', espacamentoMinimo);
  const eixoX = Math.min(largura / 2, margem + fonteData * 0.4);
  const eixoY = entrada.continuidade ? altura * 0.36 : alturaDiagrama / 2;
  const haste = Math.min(fonteData, alturaDiagrama * 0.12);
  const marcos = posicoes.map((posicao, indice): MarcoTimeline => {
    const anterior = posicoes[indice - (horizontal ? 2 : 1)];
    const seguinte = posicoes[indice + (horizontal ? 2 : 1)];
    const distancia = Math.min(
      anterior === undefined ? Infinity : posicao - anterior,
      seguinte === undefined ? Infinity : seguinte - posicao,
    );
    let x: number, y: number, larguraRotulo: number, alturaRotulo: number;
    const lado = horizontal ? (indice % 2 === 0 ? 'acima' : 'abaixo') : 'direita';
    if (horizontal) {
      larguraRotulo = Math.max(
        0,
        Math.min(fonteTitulo * 16, distancia - intervalo, 2 * (posicao - margem), 2 * (largura - margem - posicao)),
      );
      alturaRotulo = Math.max(
        0,
        Math.min(alturaTitulo, (lado === 'acima' ? eixoY : alturaDiagrama - eixoY) - margem - haste),
      );
      x = posicao - larguraRotulo / 2;
      y = lado === 'acima' ? eixoY - haste - alturaRotulo : eixoY + haste;
    } else {
      const inicioRotulo = Math.min(largura - margem, eixoX + haste);
      larguraRotulo = Math.max(0, larguraDiagrama - margem - inicioRotulo);
      alturaRotulo = Math.max(
        0,
        Math.min(alturaTitulo, distancia - intervalo, 2 * (posicao - margem), 2 * (alturaDiagrama - margem - posicao)),
      );
      x = inicioRotulo;
      y = posicao - alturaRotulo / 2;
    }
    const densidade: DensidadeTimeline =
      larguraRotulo >= fonteTitulo * 7 && alturaRotulo >= alturaTitulo - 0.01
        ? 'titulo'
        : larguraRotulo >= fonteData * 2.4 && alturaRotulo >= alturaAno
          ? 'ano'
          : 'marcos';
    return {
      indice,
      x: horizontal ? posicao : eixoX,
      y: horizontal ? eixoY : posicao,
      lado,
      rotulo: { x, y, largura: larguraRotulo, altura: alturaRotulo, densidade },
    };
  });
  return {
    largura,
    altura,
    orientacao,
    marcos,
    eixo: horizontal ? { x1: inicio, y1: eixoY, x2: fim, y2: eixoY } : { x1: eixoX, y1: inicio, x2: eixoX, y2: fim },
    painelPermitido,
    margemInferiorDetalhe,
    larguraDetalheLateral,
    alturaDetalhe,
    escalaEfetiva,
    semValoresNumericos,
    espacamentoMinimo,
  };
}
