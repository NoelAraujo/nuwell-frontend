/**
 * Hash síncrono e estável da fonte Mermaid. A cache é por hash (não pelo texto
 * inteiro) para não guardar a mesma fonte duas vezes no índice.
 */
export function hashFonte(texto: string): string {
  // FNV-1a 32 bits duplicado com sementes diferentes: 64 bits de chave em hex.
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (let i = 0; i < texto.length; i += 1) {
    const codigo = texto.charCodeAt(i);
    a ^= codigo;
    a = Math.imul(a, 0x01000193) >>> 0;
    b ^= codigo + 0x9e37;
    b = Math.imul(b, 0x85ebca6b) >>> 0;
  }
  return `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`;
}

/** Chave completa da cache: versão do renderizador + tema + hash da fonte. */
export function chaveCacheMermaid(fonte: string, tema: string, versao: string): string {
  return JSON.stringify([versao, tema, hashFonte(fonte)]);
}
