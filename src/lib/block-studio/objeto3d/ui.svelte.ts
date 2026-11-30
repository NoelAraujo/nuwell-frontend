import type { ControleObjeto3d } from '../../blocos/objeto3d/Objeto3d.svelte';
import type { ModeloCatalogo3d } from '../../blocos/objeto3d/catalogos';
/** Somente estado da janela; nunca persistir no bloco. */
export const uiObjeto3d = $state({
  catalogoAberto: false,
  ocupado: false,
  aplicando: false,
  erro: '',
  progresso: 0,
  etapa: '',
  clipes: [] as string[],
  modo: 'camera' as 'camera' | 'rotulos' | 'modelo',
  testar: false,
  selecionado: '',
  controle: null as ControleObjeto3d | null,
  /** Variante preferida ao importar do catálogo. */
  qualidade: 'light' as 'light' | 'full',
  /** A galeria (área principal) pede a importação; quem sabe importar é o painel de controles, que a registra ao abrir. */
  usarCatalogo: null as null | ((modelo: ModeloCatalogo3d, variante: 'full' | 'light') => Promise<void>),
});
