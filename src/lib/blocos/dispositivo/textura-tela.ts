import type * as THREE from 'three';
import type { AjusteTelaDispositivo } from './modelo.ts';

export interface OpcoesTexturaTela {
  imagem: string;
  largura: number;
  altura: number;
  girar: boolean;
  ajuste: AjusteTelaDispositivo;
  anisotropia?: number;
  signal?: AbortSignal;
}

export interface DimensoesCanvasTela {
  largura: number;
  altura: number;
}
export interface RetanguloImagemTela {
  x: number;
  y: number;
  largura: number;
  altura: number;
}
export const MAX_RESOLUCAO_CANVAS_TELA = 2048;

/** Dimensão em pixels do canvas; em paisagem a textura-base é retrato e roda no UV. */
export function dimensoesCanvasTela(largura: number, altura: number, girar: boolean): DimensoesCanvasTela {
  if (!Number.isFinite(largura) || !Number.isFinite(altura) || largura <= 0 || altura <= 0) {
    throw new Error('A tela precisa ter largura e altura positivas.');
  }
  const w = girar ? altura : largura;
  const h = girar ? largura : altura;
  // largura/altura vêm das dimensões físicas do modelo (podem ser frações de unidade),
  // não da resolução desejada. Sempre usar o lado maior do canvas para definir pixels.
  const escala = MAX_RESOLUCAO_CANVAS_TELA / Math.max(w, h);
  return { largura: Math.max(1, Math.round(w * escala)), altura: Math.max(1, Math.round(h * escala)) };
}

/** Retângulo de desenho central para preencher (cover) ou mostrar a imagem inteira (contain). */
export function retanguloImagemTela(
  imagemLargura: number,
  imagemAltura: number,
  canvasLargura: number,
  canvasAltura: number,
  ajuste: AjusteTelaDispositivo,
): RetanguloImagemTela {
  if (![imagemLargura, imagemAltura, canvasLargura, canvasAltura].every((v) => Number.isFinite(v) && v > 0)) {
    throw new Error('A imagem e o canvas precisam ter dimensões positivas.');
  }
  const escala = (ajuste === 'preencher' ? Math.max : Math.min)(
    canvasLargura / imagemLargura,
    canvasAltura / imagemAltura,
  );
  const largura = imagemLargura * escala,
    altura = imagemAltura * escala;
  return { x: (canvasLargura - largura) / 2, y: (canvasAltura - altura) / 2, largura, altura };
}

function verificarSinal(signal?: AbortSignal) {
  if (signal?.aborted) throw signal.reason ?? new DOMException('Operação cancelada.', 'AbortError');
}

async function carregarImagem(src: string, signal?: AbortSignal): Promise<HTMLImageElement> {
  verificarSinal(signal);
  const imagem = new Image();
  let abortar: (() => void) | undefined;
  const cancelamento = signal
    ? new Promise<never>((_resolve, reject) => {
        abortar = () => {
          imagem.src = '';
          reject(signal.reason ?? new DOMException('Operação cancelada.', 'AbortError'));
        };
        signal.addEventListener('abort', abortar, { once: true });
      })
    : null;
  try {
    imagem.src = src;
    const decode = imagem.decode();
    await (cancelamento ? Promise.race([decode, cancelamento]) : decode);
    verificarSinal(signal);
    if (!imagem.naturalWidth || !imagem.naturalHeight) throw new Error('A imagem da tela não tem dimensões válidas.');
    return imagem;
  } catch (erro) {
    verificarSinal(signal);
    throw new Error(
      `Não foi possível carregar a imagem da tela. ${erro instanceof Error ? erro.message : String(erro)}`,
      { cause: erro },
    );
  } finally {
    if (abortar) signal?.removeEventListener('abort', abortar);
    if (signal?.aborted) imagem.src = '';
  }
}

/**
 * Cria uma textura sRGB com mipmaps para a tela do aparelho. Three é carregado
 * somente nesta chamada; o deck sem dispositivo não baixa o módulo.
 */
export async function criarTexturaTela(opcoes: OpcoesTexturaTela): Promise<THREE.CanvasTexture> {
  verificarSinal(opcoes.signal);
  const dimensoes = dimensoesCanvasTela(opcoes.largura, opcoes.altura, opcoes.girar);
  const canvas = document.createElement('canvas');
  canvas.width = dimensoes.largura;
  canvas.height = dimensoes.altura;
  const contexto = canvas.getContext('2d');
  if (!contexto) throw new Error('Não foi possível criar o canvas da tela.');

  contexto.fillStyle = '#eef1f5';
  contexto.fillRect(0, 0, canvas.width, canvas.height);
  if (opcoes.imagem) {
    const imagem = await carregarImagem(opcoes.imagem, opcoes.signal);
    verificarSinal(opcoes.signal);
    const caixa = retanguloImagemTela(
      imagem.naturalWidth,
      imagem.naturalHeight,
      canvas.width,
      canvas.height,
      opcoes.ajuste,
    );
    contexto.drawImage(imagem, caixa.x, caixa.y, caixa.largura, caixa.altura);
  } else {
    const tamanho = Math.max(14, Math.min(42, Math.round(Math.min(canvas.width, canvas.height) * 0.065)));
    contexto.fillStyle = '#536174';
    contexto.font = `600 ${tamanho}px system-ui, sans-serif`;
    contexto.textAlign = 'center';
    contexto.textBaseline = 'middle';
    contexto.fillText('Escolher imagem', canvas.width / 2, canvas.height / 2, canvas.width * 0.84);
  }
  verificarSinal(opcoes.signal);

  const THREE = await import('three');
  const textura = new THREE.CanvasTexture(canvas);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.generateMipmaps = true;
  textura.minFilter = THREE.LinearMipmapLinearFilter;
  textura.magFilter = THREE.LinearFilter;
  const anisotropia = opcoes.anisotropia;
  textura.anisotropy = anisotropia !== undefined && Number.isFinite(anisotropia) ? Math.max(1, anisotropia) : 1;
  if (opcoes.girar) {
    textura.center.set(0.5, 0.5);
    textura.rotation = -Math.PI / 2;
  }
  textura.needsUpdate = true;
  return textura;
}
