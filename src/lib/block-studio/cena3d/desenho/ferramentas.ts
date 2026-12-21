export type Ferramenta = 'selecionar' | 'retangulo' | 'elipse' | 'triangulo' | 'traco' | 'texto';

export const FERRAMENTAS: { id: Ferramenta; tecla: string; icone: string; nome: [string, string] }[] = [
  { id: 'selecionar', tecla: 'V', icone: 'M4 3L20 14L13 15L10 21Z', nome: ['Selecionar', 'Select'] },
  { id: 'retangulo', tecla: 'R', icone: 'M4 4H20V20H4Z', nome: ['Retângulo', 'Rectangle'] },
  { id: 'elipse', tecla: 'O', icone: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0', nome: ['Elipse', 'Ellipse'] },
  { id: 'triangulo', tecla: 'T', icone: 'M12 3L22 20H2Z', nome: ['Triângulo', 'Triangle'] },
  { id: 'traco', tecla: 'P', icone: 'M4 16L17 3L21 7L8 20L3 21ZM14 6L18 10', nome: ['À mão livre', 'Freehand'] },
  { id: 'texto', tecla: 'A', icone: 'M4 7V4H20V7M12 4V20M8 20H16', nome: ['Texto', 'Text'] },
];
