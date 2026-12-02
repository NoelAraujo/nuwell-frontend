/**
 * model-cdn.js — de onde o browser busca os modelos/runtime ONNX.
 *
 * Objetivo: NÃO servir esses bytes pelo backend Railway (egress pago). O browser
 * busca direto de um CDN externo; o Railway fica só como fallback raro (guardado
 * por 2GB, degrada p/ modo clássico se estourar).
 *
 *   - Runtime (ort.min.js + wasm): jsDelivr npm oficial (onnxruntime-web).
 *   - Modelos custom (legenda det/cls/rec + charset, e model_int8 da separação):
 *     Hugging Face Hub -> fallback Railway.
 *
 * O coi-serviceworker está desativado (single-thread, sem COOP/COEP), então
 * carregar cross-origin do jsDelivr/HF funciona sem restrição de CORP.
 */

// Runtime onnxruntime-web. Mantido em 1.18.0 (versão testada no código).
export const ORT_CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/';

// Modelos no Hugging Face Hub (repo público). CORS dinâmico (ecoa a origem no
// 302 do LFS, '*' no arquivo final) → funciona cross-origin no browser.
export const HF_BASE = 'https://huggingface.co/noelAraujoMoreira/nuwell-chart-models/resolve/main/';
export const HF_RAW_BASE = 'https://huggingface.co/noelAraujoMoreira/nuwell-chart-models/raw/main/';

// Fallback: backend Railway (rota /model/:filename, guard de 2GB).
const API_BASE =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_URL
    ? String(import.meta.env.VITE_API_URL).replace(/\/+$/, '')
    : '');
export const RAILWAY_BASE = `${API_BASE}/api/assets/model/`;

// Ordem de tentativa p/ os modelos custom. Para JSONs, tenta raw/main que não bloqueia CORS.
function bases(filename = '') {
  const out = [];
  if (HF_BASE && !HF_BASE.includes('USER/REPO')) {
    if (filename.endsWith('.json')) {
      out.push(HF_RAW_BASE);
    }
    out.push(HF_BASE);
    if (!filename.endsWith('.json')) {
      out.push(HF_RAW_BASE);
    }
  }
  out.push(RAILWAY_BASE);
  return out;
}

async function tryBases(filename, parse) {
  let lastErr = null;
  for (const base of bases(filename)) {
    try {
      const r = await fetch(base + filename);
      if (r.ok) return await parse(r);
      lastErr = new Error(`${base}${filename} -> HTTP ${r.status}`);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('modelo indisponível: ' + filename);
}

async function getCachedOrFetch(filename, parse) {
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await caches.open('nuwell-model-cache');
      const cacheKey = new URL(`/model-cache/${filename}`, window.location.origin).toString();
      const cachedRes = await cache.match(cacheKey);
      if (cachedRes) {
        console.log(`[Cache] Carregando ${filename} do cache local`);
        return await parse(cachedRes);
      }

      const rawData = await tryBases(filename, async (res) => {
        // Consome o corpo da resposta primeiro para obter os dados em memória
        const data = await parse(res);
        try {
          const isArrayBuffer = data instanceof ArrayBuffer;
          const cachedResponse = isArrayBuffer
            ? new Response(data)
            : new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });

          await cache.put(cacheKey, cachedResponse);
          console.log(`[Cache] Salvou ${filename} no cache local`);
        } catch (cacheErr) {
          console.warn('[Cache] Falha ao salvar no cache:', cacheErr);
        }
        return data;
      });
      return rawData;
    } catch (err) {
      console.warn('[Cache] Erro no Cache API, tentando download sem cache:', err);
    }
  }
  return tryBases(filename, parse);
}

/** Baixa um modelo como ArrayBuffer (p/ ort.InferenceSession.create(buffer)). */
export function fetchModelBuffer(filename) {
  return getCachedOrFetch(filename, (r) => r.arrayBuffer());
}

/** Baixa um asset JSON (ex.: charset). */
export function fetchModelJson(filename) {
  return getCachedOrFetch(filename, (r) => r.json());
}
