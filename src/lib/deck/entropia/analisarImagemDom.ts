import { analisarPixelsRgba } from './imagem.ts';
import type { MetricasImagemEntropia } from './modelo.ts';

const MAX_LARGURA = 160;
const MAX_ALTURA = 90;
const LIMITE_CACHE = 40;

export type EstadoAnaliseImagemDom = 'ok' | 'cors-bloqueado' | 'erro';

export interface ResultadoAnaliseImagemDom {
  metricas: MetricasImagemEntropia | null;
  estado: EstadoAnaliseImagemDom;
}

const cache = new Map<string, ResultadoAnaliseImagemDom>();
const emAndamento = new Map<string, Promise<ResultadoAnaliseImagemDom>>();

function guardarCache(chave: string, valor: ResultadoAnaliseImagemDom) {
  if (cache.size >= LIMITE_CACHE) {
    const primeira = cache.keys().next().value;
    if (primeira !== undefined) cache.delete(primeira);
  }
  cache.set(chave, valor);
}

/**
 * Analisa uma imagem no navegador reduzindo para no máximo 160×90 em canvas temporário,
 * retornando tanto as métricas quanto o estado explícito (incluindo detecção de bloqueio CORS).
 */
export async function analisarImagemUrlDetalhada(url: string): Promise<ResultadoAnaliseImagemDom> {
  const chave = url.trim();
  if (!chave || typeof document === 'undefined') {
    return { metricas: null, estado: 'erro' };
  }

  const salvo = cache.get(chave);
  if (salvo) return salvo;

  const pendente = emAndamento.get(chave);
  if (pendente) return pendente;

  const tarefa = new Promise<ResultadoAnaliseImagemDom>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = async () => {
      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;
      if (natW <= 0 || natH <= 0) {
        resolve({ metricas: null, estado: 'erro' });
        return;
      }
      const escala = Math.min(1, MAX_LARGURA / natW, MAX_ALTURA / natH);
      const w = Math.max(8, Math.round(natW * escala));
      const h = Math.max(8, Math.round(natH * escala));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      try {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve({ metricas: null, estado: 'erro' });
          return;
        }
        // A redução assíncrona evita que a leitura do canvas espere pela
        // decodificação e pela escala da imagem original na thread do editor.
        let amostra: ImageBitmap | undefined;
        try {
          amostra = await createImageBitmap(img, { resizeWidth: w, resizeHeight: h, resizeQuality: 'low' });
        } catch {
          // Alguns SVGs e navegadores só oferecem a imagem pelo elemento DOM.
          await img.decode().catch(() => undefined);
        }
        try {
          ctx.drawImage(amostra ?? img, 0, 0, w, h);
        } finally {
          amostra?.close();
        }
        const dados = ctx.getImageData(0, 0, w, h).data;
        const metricas = analisarPixelsRgba(dados, w, h);
        const res: ResultadoAnaliseImagemDom = { metricas, estado: 'ok' };
        guardarCache(chave, res);
        resolve(res);
      } catch (err) {
        // Canvas tainted (SecurityError por CORS externo) ou indisponível
        const ehCors = err instanceof Error && /security|tainted|cross-origin/i.test(`${err.name} ${err.message}`);
        const res: ResultadoAnaliseImagemDom = {
          metricas: null,
          estado: ehCors ? 'cors-bloqueado' : 'erro',
        };
        if (ehCors) guardarCache(chave, res);
        resolve(res);
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
    img.onerror = () => resolve({ metricas: null, estado: 'erro' });
    img.src = chave;
  }).finally(() => {
    emAndamento.delete(chave);
  });

  emAndamento.set(chave, tarefa);
  return tarefa;
}

/**
 * Reduz uma imagem do navegador para no máximo 160×90 em canvas temporário,
 * calcula entropia de luminância/cor/gradiente em < 5 ms e descarta o canvas imediatamente.
 */
export async function analisarImagemUrl(url: string): Promise<MetricasImagemEntropia | null> {
  const res = await analisarImagemUrlDetalhada(url);
  return res.metricas;
}
