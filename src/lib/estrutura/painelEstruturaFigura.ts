// Constantes do submenu de Figura: o exemplo exibido no campo Mermaid, os
// formatos aceitos pelo seletor de arquivo e o nome-base único das imagens.

import { TIPOS_DE_IMAGEM } from '../deck/projetos';

/** Exemplo exibido no campo de código Mermaid. */
export const EXEMPLO_MERMAID = 'flowchart TD\n  A[Início] --> B[Fim]';
export const FORMATOS_ACEITOS = [...new Set(Object.values(TIPOS_DE_IMAGEM))].join(',');
/** `fig-<momento>`: único no projeto e legível na pasta `imagens/`. */
export const baseDeArquivo = () => `fig-${Date.now().toString(36)}`;
