<script lang="ts">
  import { onMount } from 'svelte';
  import type { DadosCena3d } from '../../blocos/cena3d/modelo';
  import { criarComandos } from './comandos';
  import { idioma } from '../../state/idioma.svelte';
  import { resolverTecla, teclaEDoAlvo } from './atalhos';
  import Cena3dAtalhos from './Cena3dAtalhos.svelte';
  import Cena3dCenas from './Cena3dCenas.svelte';
  import Cena3dMenuContexto from './Cena3dMenuContexto.svelte';
  import Cena3dNaCena from './Cena3dNaCena.svelte';
  import Cena3dPalco from './Cena3dPalco.svelte';
  import { uiCena3d as ui } from './ui.svelte';

  /** As colunas "Na cena" e palco do editor; as propriedades ficam no painel do estúdio (Cena3dEstudio). */
  let {
    dados,
    atualizar,
    projeto,
  }: {
    dados: DadosCena3d;
    atualizar: (patch: Record<string, unknown>, unset?: string[]) => void;
    projeto: string;
  } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const comandos = criarComandos({ ui, dados: () => dados, atualizar: (patch, unset) => atualizar(patch, unset), pt });
  const DESFAZER_E_REFAZER = ['desfazer', 'refazer'];

  /** Esc solta um nível por vez; as demais teclas viram comandos, menos onde o foco já tem dono (campos, listas). */
  function aoTeclar(evento: KeyboardEvent) {
    if (evento.defaultPrevented) return;
    const consumir = () => {
      evento.preventDefault();
      evento.stopImmediatePropagation();
    };
    if (evento.key === 'Escape') {
      const naFolha = evento.target instanceof Element && evento.target.closest('.cena3d-folha');
      if ((naFolha || !teclaEDoAlvo(evento.target, evento.key)) && ui.soltarUmNivel()) consumir();
      return;
    }
    if (ui.folha || ui.desenhando || ui.menu || teclaEDoAlvo(evento.target, evento.key)) return;
    const temSelecao = ui.selecao.length > 0;
    const noCanvas = evento.target instanceof Element && evento.target.matches('.cena3d-canvas');
    // Sem nada escolhido, as setas na cena giram a câmera (motor/teclado.ts).
    if (noCanvas && !temSelecao && evento.key.startsWith('Arrow')) return;
    const pedido = resolverTecla(evento, temSelecao);
    const comando = pedido && comandos[pedido.comando];
    if (!pedido || !comando) return;
    if (comando.vale()) {
      consumir();
      comando.executar(pedido.valor);
    } else if (DESFAZER_E_REFAZER.includes(comando.id)) consumir();
  }

  onMount(() => {
    window.addEventListener('keydown', aoTeclar, true);
    return () => window.removeEventListener('keydown', aoTeclar, true);
  });
</script>

<div class="cena3d-editor">
  <Cena3dNaCena {dados} {atualizar} {projeto} />
  <div class="cena3d-centro">
    <Cena3dPalco {dados} {atualizar} {projeto} />
    {#if ui.folha === 'cenas'}
      <Cena3dCenas {dados} {atualizar} />
    {:else if ui.folha === 'atalhos'}
      <Cena3dAtalhos />
    {/if}
  </div>
  <Cena3dMenuContexto {dados} {comandos} />
</div>

<style>
  .cena3d-editor {
    position: relative;
    display: grid;
    grid-template-columns: clamp(202px, 18vw, 248px) minmax(0, 1fr);
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }
  .cena3d-centro {
    position: relative;
    min-width: 0;
    min-height: 0;
  }
  @container formas (max-width: 950px) {
    .cena3d-editor {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
