import { preferenciasProduto } from '../../block-studio/equacao/produtoMatricial/preferencias.svelte';
import { preferenciasSistema } from '../../block-studio/equacao/sistemaLinear/preferencias.svelte';

/** O zoom chega em porcentagem; "aumente"/"diminua" chegam como ['relativo', passo]. */
function zoom(prefs: { zoom: number; ajustarZoom: (valor: number) => void }, valor: number | ['relativo', number]) {
  prefs.ajustarZoom(Array.isArray(valor) ? prefs.zoom + valor[1] / 100 : valor / 100);
}

export const preferencias: Record<string, (valor: any) => void> = {
  'editor.equacao_produto_modo': (valor) => (preferenciasProduto.modo = valor),
  'editor.equacao_produto_indices': (valor) => (preferenciasProduto.indices = valor),
  'editor.equacao_produto_zoom': (valor) => zoom(preferenciasProduto, valor),
  'editor.equacao_sistema_metodo': (valor) => (preferenciasSistema.metodo = valor),
  'editor.equacao_sistema_formato': (valor) => (preferenciasSistema.formato = valor),
  'editor.equacao_sistema_rotulos': (valor) => (preferenciasSistema.rotulos = valor),
  'editor.equacao_sistema_zoom': (valor) => zoom(preferenciasSistema, valor),
};
