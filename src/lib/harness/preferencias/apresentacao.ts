import { editor } from '../../state/editor.svelte';

/** Os campos "em todos os slides" da seção Rótulos: fazem o mesmo que sair da caixa de texto. */
export const preferencias: Record<string, (valor: any) => void> = {
  'editor.category_de_todos_os_slides': (valor) => editor.setGlobalSlideLabel('category', String(valor)),
  'editor.footer_de_todos_os_slides': (valor) => editor.setGlobalSlideLabel('footer', String(valor)),
  'editor.credit_de_todos_os_slides': (valor) => editor.setGlobalSlideLabel('credit', String(valor)),
};
