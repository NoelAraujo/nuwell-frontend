/**
 * Tom (claro/escuro) de um slide com imagem de fundo, medido na própria imagem.
 *
 * Antes o slide com imagem era dado como escuro sem olhar a imagem: um fundo claro (ou uma imagem
 * escura bem transparente sobre o papel branco) deixava todo texto de cor automática — legendas,
 * fontes, rótulos — claro sobre claro. Aqui a imagem é reduzida a uma cor média e composta com a
 * opacidade e o véu, como aparece na tela.
 */
import { compositeOver, formatHex, melhorTomContraste, parseColor } from '../block-studio/cores.ts';

const PAPEL = '#ffffff';
const VEU_CLARO = [255, 255, 255] as const;
const VEU_ESCURO = [10, 18, 24] as const;

export interface CamadasDoFundo {
  /** Cor média da imagem (opaca). */
  media: string;
  /** Opacidade da imagem sobre o papel branco (0–1). */
  opacidade?: number;
  veu?: { cor?: 'claro' | 'escuro'; intensidade?: number };
}

/** A cor que o olho vê: imagem com opacidade sobre o papel e o véu por cima. */
export function corEfetivaDoFundo({ media, opacidade = 1, veu }: CamadasDoFundo): string {
  const [r, g, b] = parseColor(media) ?? [255, 255, 255];
  let cor = compositeOver(formatHex({ r, g, b, a: Math.max(0, Math.min(1, opacidade)) * 100 }), PAPEL);
  const intensidade = veu?.intensidade ?? 0;
  if (intensidade > 0) {
    const [vr, vg, vb] = veu?.cor === 'claro' ? VEU_CLARO : VEU_ESCURO;
    cor = compositeOver(formatHex({ r: vr, g: vg, b: vb, a: Math.min(1, intensidade) * 100 }), cor);
  }
  return cor;
}

export function tomDoFundo(camadas: CamadasDoFundo): { tone: 'dark' | 'light'; backdrop: string } {
  const backdrop = corEfetivaDoFundo(camadas);
  return { tone: melhorTomContraste(backdrop, PAPEL), backdrop };
}

const medidas = new Map<string, string | null>();
const pendentes = new Map<string, Promise<string | null>>();

/** Cor média já medida (ou `null` se a imagem não deixou medir); `undefined` se ainda não mediu. */
export function corMediaConhecida(src: string): string | null | undefined {
  return medidas.get(src);
}

/**
 * Mede a cor média da imagem num canvas pequeno. Pixels transparentes contam como o papel branco.
 * Devolve `null` quando não dá para ler os pixels (imagem de outro site sem CORS, erro de carga).
 */
export function medirCorMedia(src: string): Promise<string | null> {
  const conhecida = medidas.get(src);
  if (conhecida !== undefined) return Promise.resolve(conhecida);
  let pendente = pendentes.get(src);
  if (!pendente) {
    pendente = new Promise<string | null>((ok) => {
      if (typeof Image === 'undefined' || typeof document === 'undefined') return ok(null);
      const imagem = new Image();
      if (!/^(?:data|blob):/i.test(src)) imagem.crossOrigin = 'anonymous';
      imagem.decoding = 'async';
      imagem.onload = () => {
        try {
          const lado = 24;
          const canvas = document.createElement('canvas');
          canvas.width = lado;
          canvas.height = lado;
          const contexto = canvas.getContext('2d', { willReadFrequently: true });
          if (!contexto) return ok(null);
          contexto.drawImage(imagem, 0, 0, lado, lado);
          const { data } = contexto.getImageData(0, 0, lado, lado);
          const soma = [0, 0, 0];
          for (let i = 0; i < data.length; i += 4) {
            const alfa = data[i + 3]! / 255;
            for (let c = 0; c < 3; c++) soma[c]! += data[i + c]! * alfa + 255 * (1 - alfa);
          }
          const pixels = data.length / 4;
          ok(formatHex({ r: soma[0]! / pixels, g: soma[1]! / pixels, b: soma[2]! / pixels }));
        } catch {
          ok(null);
        }
      };
      imagem.onerror = () => ok(null);
      imagem.src = src;
    }).then((cor) => {
      medidas.set(src, cor);
      pendentes.delete(src);
      return cor;
    });
    pendentes.set(src, pendente);
  }
  return pendente;
}
