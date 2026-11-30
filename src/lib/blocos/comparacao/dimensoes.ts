/** Lê metadados raster antes de decodificar, sem alocar o buffer de pixels. */
export function dimensoesRaster(bytes: Uint8Array, extensao: string): { largura: number; altura: number }[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const texto = (offset: number, size: number) => String.fromCharCode(...bytes.subarray(offset, offset + size));
  const dimensao = (largura: number, altura: number) => [{ largura, altura }];
  if (extensao === 'png' && bytes.length >= 24 && texto(12, 4) === 'IHDR')
    return dimensao(view.getUint32(16), view.getUint32(20));
  if (extensao === 'gif' && bytes.length >= 10) return dimensao(view.getUint16(6, true), view.getUint16(8, true));
  if (extensao === 'jpg') {
    let offset = 2;
    while (offset + 3 < bytes.length) {
      if (bytes[offset++] !== 0xff) return [];
      while (bytes[offset] === 0xff) offset++;
      const marker = bytes[offset++];
      if (marker === undefined || marker === 0xda || marker === 0xd9) return [];
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
      if (offset + 2 > bytes.length) return [];
      const size = view.getUint16(offset);
      if (size < 2 || offset + size > bytes.length) return [];
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        return size >= 8 ? dimensao(view.getUint16(offset + 5), view.getUint16(offset + 3)) : [];
      }
      offset += size;
    }
  }
  if (extensao === 'webp') {
    for (let offset = 12; offset + 8 <= bytes.length;) {
      const type = texto(offset, 4);
      const size = view.getUint32(offset + 4, true);
      const data = offset + 8;
      if (data + size > bytes.length) return [];
      if (type === 'VP8X' && size >= 10) {
        const u24 = (p: number) => bytes[p]! | (bytes[p + 1]! << 8) | (bytes[p + 2]! << 16);
        return dimensao(u24(data + 4) + 1, u24(data + 7) + 1);
      }
      if (type === 'VP8 ' && size >= 10 && texto(data + 3, 3) === '\x9d\x01\x2a')
        return dimensao(view.getUint16(data + 6, true) & 0x3fff, view.getUint16(data + 8, true) & 0x3fff);
      if (type === 'VP8L' && size >= 5 && bytes[data] === 0x2f) {
        const bits = view.getUint32(data + 1, true);
        return dimensao((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
      }
      offset = data + size + (size % 2);
    }
  }
  if (extensao === 'avif') {
    const result: { largura: number; altura: number }[] = [];
    const boxes = (start: number, end: number, depth: number) => {
      if (depth > 6) return;
      for (let offset = start; offset + 8 <= end;) {
        let size = view.getUint32(offset);
        let header = 8;
        const type = texto(offset + 4, 4);
        if (size === 1) {
          if (offset + 16 > end) return;
          const large = view.getBigUint64(offset + 8);
          if (large > BigInt(Number.MAX_SAFE_INTEGER)) return;
          size = Number(large);
          header = 16;
        } else if (size === 0) size = end - offset;
        if (size < header || offset + size > end) return;
        const data = offset + header;
        if (type === 'ispe' && size >= header + 12)
          result.push({ largura: view.getUint32(data + 4), altura: view.getUint32(data + 8) });
        else if (['meta', 'iprp', 'ipco'].includes(type))
          boxes(data + (type === 'meta' ? 4 : 0), offset + size, depth + 1);
        offset += size;
      }
    };
    boxes(0, bytes.length, 0);
    return result;
  }
  return [];
}
