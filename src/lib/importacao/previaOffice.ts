import { renderToSvg } from 'wmf-emf-renderer';
import { ehExtensaoImagemSuportada, extensaoDoCaminho } from './comum.ts';

/** O Impress guarda prévias EMF sem extensão em ObjectReplacements/. */
export function imagemOffice(caminho: string, bytes: Uint8Array) {
  const ext = extensaoDoCaminho(caminho);
  if (ehExtensaoImagemSuportada(ext)) return { ext, bytes };
  if (bytes.length < 88 || bytes.length > 8 * 1024 * 1024) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 1 || view.getUint32(40, true) !== 0x464d4520) return null;
  const largura = view.getInt32(16, true) - view.getInt32(8, true);
  const altura = view.getInt32(20, true) - view.getInt32(12, true);
  if (largura <= 0 || altura <= 0) return null;
  const escala = 1200 / Math.max(largura, altura);
  try {
    const svg = renderToSvg(bytes, {
      viewWidth: Math.max(1, Math.round(largura * escala)),
      viewHeight: Math.max(1, Math.round(altura * escala)),
    });
    if (!/<(?:path|text|image|polygon|line|rect|ellipse)\b/.test(svg)) return null;
    return { ext: 'svg', bytes: new TextEncoder().encode(svg) };
  } catch {
    return null;
  }
}
