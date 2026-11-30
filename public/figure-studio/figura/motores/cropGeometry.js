// Adaptado de nuwell-frontend/src/lib/image-editor/cropGeometry.ts (núcleo puro existente).
// Transpilação para o laboratório estático; sem alteração da matemática.
/**
 * cropGeometry.ts — aritmética pura do recorte de imagem.
 *
 * Sem DOM, sem canvas, sem `img`/`sel`. A interface com o resto do runtime
 * é feita por tipos primitivos: `CropRect` (pixels da imagem natural) ↔
 * `SelectionBox` (pixels de tela). O caller é responsável por ler
 * `img.offsetWidth/Height` e `img.naturalWidth/Height` antes de chamar.
 */
/** Largura/altura mínima da caixa de seleção (em pixels de tela). */
export const MIN_SELECTION_PX = 10;
/**
 * Converte um `CropRect` (coordenadas da imagem natural) para a caixa da
 * seleção em pixels de tela. Devolve `null` quando as dimensões naturais
 * forem inválidas (0 / NaN) — o caller trata como "imagem ainda não
 * carregada" (no runtime: `resetSelection()`).
 *
 * A matemática é exatamente a do `setSelectionFromRect` original:
 *   scaleX = dispW / natW;  scaleY = dispH / natH
 *   selW = max(10, min(round(rect.width  * scaleX), dispW))
 *   selH = max(10, min(round(rect.height * scaleY), dispH))
 *   selL = max(0, min(round(rect.x * scaleX), dispW - selW))
 *   selT = max(0, min(round(rect.y * scaleY), dispH - selH))
 */
export function selectionBoxFromCropRect(
  rect,
  displayWidth,
  displayHeight,
  naturalWidth,
  naturalHeight,
) {
  if (!naturalWidth || !naturalHeight) {
    return null;
  }
  const scaleX = displayWidth / naturalWidth;
  const scaleY = displayHeight / naturalHeight;
  let width = Math.round(rect.width * scaleX);
  let height = Math.round(rect.height * scaleY);
  width = Math.max(MIN_SELECTION_PX, Math.min(width, displayWidth));
  height = Math.max(MIN_SELECTION_PX, Math.min(height, displayHeight));
  const left = Math.max(
    0,
    Math.min(Math.round(rect.x * scaleX), displayWidth - width),
  );
  const top = Math.max(
    0,
    Math.min(Math.round(rect.y * scaleY), displayHeight - height),
  );
  return { left, top, width, height };
}
/**
 * Inverso de `selectionBoxFromCropRect`: caixa da seleção (pixels de tela) →
 * `CropRect` (pixels da imagem natural). É a matemática do `applyCrop`
 * original, fatorada.
 */
export function sourceRectFromSelectionBox(
  selectionBox,
  displayWidth,
  displayHeight,
  naturalWidth,
  naturalHeight,
) {
  return {
    x: Math.round((selectionBox.left / displayWidth) * naturalWidth),
    y: Math.round((selectionBox.top / displayHeight) * naturalHeight),
    width: Math.round((selectionBox.width / displayWidth) * naturalWidth),
    height: Math.round((selectionBox.height / displayHeight) * naturalHeight),
  };
}
