import { relative, resolve } from 'node:path';

// Código de terceiros que `npm run build:equation-engine` grava dentro de `src/`:
// o motor de equações empacotado pelo esbuild e a cópia do plotly. Não é código nosso,
// então as checagens de camadas e de janelas não o leem.
export const ARQUIVOS_GERADOS = [
  'src/lib/block-studio/equacao/graficos/engine.bundle.js',
  'src/lib/block-studio/equacao/graficos/plotly.min.js',
];

export function ehArquivoGerado(arquivo, raiz = process.cwd()) {
  return ARQUIVOS_GERADOS.includes(relative(raiz, resolve(raiz, arquivo)).split('\\').join('/'));
}
