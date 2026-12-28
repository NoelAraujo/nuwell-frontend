/**
 * Medidas e consertos do painel "Saúde do site". Só mexe no que o site sabe refazer sozinho; projetos
 * (`nuwell-workspace-db`), cópias de colaboração e pasta local não têm rota de limpeza aqui, de propósito.
 */
import { obterDistroLocalMeta, removerDistroLocal } from '../../blocos/codigo/execucao/unkernelDistroStore';
import { svgsEmDisco } from '../../tikz/disco';

const ROTA = '/__nuwell/saude';
const CACHE_MODELOS = 'nuwell-model-cache';

export type Nivel = 'bom' | 'atencao' | 'ruim';

export interface Graficos {
  nivel: Nivel;
  estado: 'placa' | 'software' | 'desligado';
  placa: string;
}

/** Cria e descarta um contexto WebGL de verdade: é o único jeito de saber se o 3D vai abrir. */
export function testarGraficos(): Graficos {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return { nivel: 'ruim', estado: 'desligado', placa: '' };
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const placa = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /swiftshader|llvmpipe|softpipe|basic render/i.test(placa)
    ? { nivel: 'atencao', estado: 'software', placa }
    : { nivel: 'bom', estado: 'placa', placa };
}

/** Endereço interno que reinicia o navegador. Páginas não podem abri-lo: o usuário cola na barra. */
export function enderecoDeReinicio(): string | null {
  const nav = navigator as Navigator & { brave?: unknown };
  if (nav.brave) return 'brave://restart';
  if (/Edg\//.test(nav.userAgent)) return 'edge://restart';
  if (/Chrome\//.test(nav.userAgent)) return 'chrome://restart';
  return null;
}

export interface Servidor {
  respostaMs: number;
  inicio: number;
  memoriaBytes: number;
}

export async function medirServidor(): Promise<Servidor | null> {
  const antes = performance.now();
  try {
    const r = await fetch(ROTA, { cache: 'no-store', signal: AbortSignal.timeout(4000) });
    if (!r.ok) return null;
    const corpo = (await r.json()) as Omit<Servidor, 'respostaMs'>;
    return { ...corpo, respostaMs: Math.round(performance.now() - antes) };
  } catch {
    return null;
  }
}

export async function assistenteNoAr(): Promise<boolean> {
  try {
    const r = await fetch('/harness/api/estado', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
    return r.ok;
  } catch {
    return false;
  }
}

async function pedir(acao: string): Promise<void> {
  const r = await fetch(`${ROTA}/${acao}`, { method: 'POST' });
  if (!r.ok) throw new Error(`O servidor respondeu ${r.status}.`);
}

/** Pede o reinício e espera o servidor novo responder. */
export async function reiniciarServidor(anterior: number): Promise<boolean> {
  await pedir('reiniciar');
  for (const limite = Date.now() + 30_000; Date.now() < limite;) {
    await new Promise((r) => setTimeout(r, 500));
    const agora = await medirServidor();
    if (agora && agora.inicio !== anterior) return true;
  }
  return false;
}

export type IdCache = 'figuras' | 'linux' | 'modelos' | 'arquivos';

export interface Uso {
  itens: number;
  bytes: number;
}

export interface CacheDoSite {
  id: IdCache;
  /** `null`: o navegador não informa o tamanho. */
  medir(): Promise<Uso | null>;
  limpar(): Promise<void>;
}

const modelos: CacheDoSite = {
  id: 'modelos',
  async medir() {
    // `caches.open` criaria o cache vazio.
    if (!('caches' in window) || !(await caches.has(CACHE_MODELOS))) return { itens: 0, bytes: 0 };
    const cache = await caches.open(CACHE_MODELOS);
    const respostas = await Promise.all((await cache.keys()).map((k) => cache.match(k)));
    const tamanhos = await Promise.all(respostas.map(async (r) => (r ? (await r.blob()).size : 0)));
    return { itens: tamanhos.length, bytes: tamanhos.reduce((a, b) => a + b, 0) };
  },
  async limpar() {
    if ('caches' in window) await caches.delete(CACHE_MODELOS);
  },
};

export const CACHES: readonly CacheDoSite[] = [
  { id: 'figuras', medir: () => svgsEmDisco.medir(), limpar: () => svgsEmDisco.limpar() },
  modelos,
  {
    id: 'linux',
    async medir() {
      const meta = await obterDistroLocalMeta();
      return meta ? { itens: 1, bytes: meta.tamanhoBytes } : { itens: 0, bytes: 0 };
    },
    limpar: removerDistroLocal,
  },
  // Depende do cabeçalho Clear-Site-Data, que só o servidor local envia.
  ...(import.meta.env.DEV
    ? [{ id: 'arquivos', medir: async () => null, limpar: () => pedir('limpar-cache') } satisfies CacheDoSite]
    : []),
];

/** Memória de JavaScript da aba. Só navegadores Chromium informam. */
export function memoriaDaAba(): { usado: number; limite: number } | null {
  const m = (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
  return m ? { usado: m.usedJSHeapSize, limite: m.jsHeapSizeLimit } : null;
}
