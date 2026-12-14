/** Acesso à câmera viva do bloco no palco; cada registro dura apenas enquanto o bloco estiver montado. */
const cameras = new Map<string, () => Record<string, unknown> | null>();
const chave = (slideId: number, blockId: string) => `${slideId}:${blockId}`;

export function registrarCameraPalco(slideId: number, blockId: string, ler: () => Record<string, unknown> | null) {
  const id = chave(slideId, blockId);
  cameras.set(id, ler);
  return () => {
    if (cameras.get(id) === ler) cameras.delete(id);
  };
}

export function cameraDoPalco(slideId: number, blockId: string): Record<string, unknown> | null {
  return cameras.get(chave(slideId, blockId))?.() ?? null;
}
