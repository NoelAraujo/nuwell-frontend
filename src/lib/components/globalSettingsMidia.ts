/**
 * Mídia da imagem de surround das configurações gerais: posições disponíveis
 * no menu e leitura do arquivo escolhido como data URL. Sem estado reativo.
 */

export const SURROUND_IMAGE_POSITIONS = [
  { id: 'top-left', label: 'Superior esquerdo', labelEn: 'Top left' },
  { id: 'top-right', label: 'Superior direito', labelEn: 'Top right' },
  { id: 'bottom-left', label: 'Inferior esquerdo', labelEn: 'Bottom left' },
  { id: 'bottom-right', label: 'Inferior direito', labelEn: 'Bottom right' },
] as const;

export function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Invalid image data'));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read image'));
    reader.onabort = () => reject(new Error('Image read was cancelled'));
    reader.readAsDataURL(file);
  });
}
