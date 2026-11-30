import { LIMITES_DISPOSITIVO } from './modelo.ts';
import type { CorDispositivo } from './modelo.ts';

/**
 * Geometria PURA do bloco Dispositivo: sem DOM e sem Three.js.
 * Tudo o que o motor (câmera, enquadramento, tamanho, deslocamento) e os
 * construtores de aparelhos (dimensões, cores) precisam saber vive aqui, para
 * poder ser testado em Node sem WebGL.
 */

/** Caixa envolvente do aparelho montado, em unidades da cena. */
export interface CaixaAparelho {
  largura: number;
  altura: number;
  profundidade: number;
}
export interface DeslocamentoFracao {
  x: number;
  y: number;
}
export interface DeslocamentoPixels {
  x: number;
  y: number;
}

/** Campo de visão vertical (graus) usado pelo mockup aprovado. */
export const FOV_REFERENCIA = 26;
/** Folga do enquadramento de 100%: o aparelho ocupa ~88% da altura e ~87% da largura. */
export const MARGEM_ALTURA = 1.13;
export const MARGEM_LARGURA = 1.15;
/** Faixa do controle logarítmico de tamanho (posição 0 a 100). */
export const SLIDER_MIN = 0;
export const SLIDER_MAX = 100;

const grausParaRad = (graus: number) => (graus * Math.PI) / 180;
const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const finito = (v: number, padrao: number) => (Number.isFinite(v) ? v : padrao);

/**
 * Distância FIXA da câmera para que o aparelho inteiro caiba no bloco com margem
 * (= tamanho 100%). Não depende do tamanho escolhido: acima ou abaixo de 100% o
 * motor usa `camera.zoom = tamanho / 100`, nunca aproxima a câmera (aproximar
 * aumentaria a distorção de perspectiva).
 *
 * `aspecto` é largura/altura do bloco; a distância é medida até o CENTRO da caixa,
 * por isso soma metade da profundidade (a face frontal não pode atravessar a margem).
 */
export function enquadramentoReferencia(caixa: CaixaAparelho, aspecto: number, fov: number = FOV_REFERENCIA): number {
  if (!Number.isFinite(aspecto) || aspecto <= 0)
    throw new RangeError('aspecto precisa ser número finito maior que zero.');
  if (!Number.isFinite(fov) || fov <= 0 || fov >= 180) throw new RangeError('fov precisa estar entre 0 e 180 graus.');
  for (const medida of [caixa.largura, caixa.altura, caixa.profundidade]) {
    if (!Number.isFinite(medida) || medida < 0)
      throw new RangeError('a caixa do aparelho precisa ter medidas finitas e não negativas.');
  }
  const t = Math.tan(grausParaRad(fov) / 2);
  const porAltura = (caixa.altura * MARGEM_ALTURA) / (2 * t);
  const porLargura = (caixa.largura * MARGEM_LARGURA) / (2 * t * aspecto);
  return Math.max(porAltura, porLargura) + caixa.profundidade / 2;
}

/** Tamanho (30 a 400 %) -> fator de zoom da câmera. */
export function zoomDoTamanho(percentual: number): number {
  return limitarTamanho(percentual) / 100;
}

export function limitarTamanho(percentual: number): number {
  return limitar(finito(percentual, 100), LIMITES_DISPOSITIVO.tamanhoMin, LIMITES_DISPOSITIVO.tamanhoMax);
}

const RAZAO_LOG = Math.log(LIMITES_DISPOSITIVO.tamanhoMax / LIMITES_DISPOSITIVO.tamanhoMin);

/** Porcentagem de tamanho -> posição do controle logarítmico (0 a 100). Passos iguais = razões iguais. */
export function tamanhoParaSlider(percentual: number): number {
  const p = limitarTamanho(percentual);
  return limitar((SLIDER_MAX * Math.log(p / LIMITES_DISPOSITIVO.tamanhoMin)) / RAZAO_LOG, SLIDER_MIN, SLIDER_MAX);
}

/** Inverso de `tamanhoParaSlider`: posição 0..100 -> porcentagem 30..400. */
export function sliderParaTamanho(valor: number): number {
  const v = limitar(finito(valor, tamanhoParaSlider(100)), SLIDER_MIN, SLIDER_MAX);
  if (v <= SLIDER_MIN) return LIMITES_DISPOSITIVO.tamanhoMin;
  if (v >= SLIDER_MAX) return LIMITES_DISPOSITIVO.tamanhoMax;
  return limitarTamanho(LIMITES_DISPOSITIVO.tamanhoMin * Math.exp((v / SLIDER_MAX) * RAZAO_LOG));
}

/**
 * Deslocamento em fração do bloco (-1..1) -> pixels de TELA do canvas.
 * Convenção de tela: x > 0 move o aparelho para a direita, y > 0 para BAIXO.
 * 1 = uma largura (ou altura) inteira do bloco; por ser fração, redimensionar o
 * bloco mantém a composição.
 */
export function deslocamentoPixels(
  deslocamento: DeslocamentoFracao,
  largura: number,
  altura: number,
): DeslocamentoPixels {
  const { deslocamentoMin: min, deslocamentoMax: max } = LIMITES_DISPOSITIVO;
  const x = limitar(finito(deslocamento.x, 0), min, max);
  const y = limitar(finito(deslocamento.y, 0), min, max);
  // "+ 0" normaliza -0 para 0.
  return { x: x * finito(largura, 0) + 0, y: y * finito(altura, 0) + 0 };
}

/** Argumentos de `camera.setViewOffset(fullWidth, fullHeight, x, y, width, height)`. */
export interface JanelaViewOffset {
  fullWidth: number;
  fullHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Converte o deslocamento do aparelho na janela de `setViewOffset`.
 * Mover o CONTEÚDO para a direita/baixo exige deslocar a JANELA no sentido oposto,
 * por isso os sinais são invertidos. Com `camera.zoom` o deslocamento continua em
 * pixels do bloco (o three escala a janela pelo zoom), então a posição relativa
 * não muda ao variar o tamanho.
 */
export function janelaViewOffset(deslocamento: DeslocamentoFracao, largura: number, altura: number): JanelaViewOffset {
  const px = deslocamentoPixels(deslocamento, largura, altura);
  return {
    fullWidth: largura,
    fullHeight: altura,
    x: px.x === 0 ? 0 : -px.x,
    y: px.y === 0 ? 0 : -px.y,
    width: largura,
    height: altura,
  };
}

/** Abertura do notebook (graus, 0..180) -> rotação X da tampa em radianos; 90° = tampa em pé. */
export function rotacaoTampa(abertura: number): number {
  const a = limitar(finito(abertura, 0), LIMITES_DISPOSITIVO.aberturaMin, LIMITES_DISPOSITIVO.aberturaMax);
  return -grausParaRad(a - 90);
}

/** Proporção (largura/altura) que a TEXTURA da tela deve ter. Em paisagem a tela física é girada. */
export function proporcaoTextura(larguraTela: number, alturaTela: number, girar: boolean): number {
  if (!(larguraTela > 0) || !(alturaTela > 0)) throw new RangeError('a tela precisa ter largura e altura positivas.');
  return girar ? alturaTela / larguraTela : larguraTela / alturaTela;
}

/** Escala da sombra no chão, presa à base do aparelho (largura e profundidade do plano). */
export function medidasSombra(caixa: CaixaAparelho): { largura: number; profundidade: number } {
  return { largura: caixa.largura * 1.22, profundidade: Math.max(caixa.profundidade * 1.5, caixa.largura * 0.42) };
}

/** Distância da sombra abaixo da base (evita brigar no z-buffer). */
export const FOLGA_SOMBRA = 0.004;

/** Cor (hex), metalicidade e rugosidade do corpo, igual ao mockup aprovado. */
export const CORES_CORPO: Readonly<Record<CorDispositivo, { cor: number; metalico: number; rugosidade: number }>> = {
  titanio: { cor: 0xb8b6b0, metalico: 0.95, rugosidade: 0.3 },
  preto: { cor: 0x1d1e22, metalico: 0.9, rugosidade: 0.38 },
  branco: { cor: 0xe8e6e1, metalico: 0.8, rugosidade: 0.32 },
  azul: { cor: 0x3d4c66, metalico: 0.9, rugosidade: 0.32 },
  dourado: { cor: 0xc9a977, metalico: 0.95, rugosidade: 0.3 },
};

/** Corpo fino tipo "laje" (celular e tablet). W/H/D = largura, altura, espessura; R = raio em planta; bev = abaulamento; m = moldura da tela. */
export interface EspecLaje {
  W: number;
  H: number;
  D: number;
  R: number;
  bev: number;
  m: number;
  ilha: boolean;
  camera: boolean;
}

export const DIMENSOES_CELULAR: Readonly<EspecLaje> = {
  W: 0.78,
  H: 1.6,
  D: 0.09,
  R: 0.125,
  bev: 0.02,
  m: 0.034,
  ilha: true,
  camera: true,
};
export const DIMENSOES_TABLET: Readonly<EspecLaje> = {
  W: 1.1,
  H: 1.52,
  D: 0.066,
  R: 0.075,
  bev: 0.016,
  m: 0.06,
  ilha: false,
  camera: false,
};
export const DIMENSOES_NOTEBOOK = {
  W: 2.3,
  Dp: 1.5,
  base: 0.06,
  tampaAltura: 1.5,
  tampaEspessura: 0.045,
  dobradicaRecuo: 0.035,
} as const;
/** Posição relativa do celular no conjunto notebook + celular. */
export const CONJUNTO = {
  notebookX: -0.55,
  celularEscala: 0.82,
  celularRotacaoYGraus: -14,
  celularX: 1.18,
  celularZ: 0.5,
} as const;

/** Cor (hex numérico) da área de tela enquanto não há imagem: o quadro neutro. */
export const COR_TELA_NEUTRA = 0xdfe4ea;
