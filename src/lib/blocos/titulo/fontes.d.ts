export interface FontInfo {
  id: string;
  name: string;
  family: string;
}
export const fonts: FontInfo[];
export function fontFor(id?: string): FontInfo | undefined;
export function loadFont(id: string): Promise<void>;
