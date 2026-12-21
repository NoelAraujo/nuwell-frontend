<script lang="ts">
  import { idioma } from '../../state/idioma.svelte';
  import { limitarEtapa } from './edicao';
  import { resumoDaCena, type DadosCena3d } from '../../blocos/cena3d/modelo';
  import { uiCena3d as ui } from './ui.svelte';

  let {
    dados,
    atualizar,
  }: { dados: DadosCena3d; atualizar: (patch: Record<string, unknown>, unset?: string[]) => void } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  /** Uma cena criada do zero não tem original do catálogo para onde voltar. */
  const temOriginal = $derived(!!dados.cena);

  function voltar() {
    const etapa = limitarEtapa(dados.etapa, resumoDaCena(dados.cena)?.etapas.length ?? 1);
    ui.etapa = etapa;
    ui.trocar(dados, atualizar, { cena: dados.cena, etapa });
    ui.aviso = pt('Voltou à cena original. Ctrl Z desfaz.', 'Back to the original scene. Ctrl Z undoes it.');
  }
</script>

<div class="studio-control-field cena3d-copia">
  <p class="studio-control-note">
    {#if !temOriginal}
      {pt('Esta cena é toda sua: foi criada do zero neste slide.', 'This scene is all yours: it was created from scratch on this slide.')}
    {:else if dados.montagem}
      {pt(
        'Você está editando uma cópia da cena. A cena original do catálogo não muda.',
        'You are editing a copy of the scene. The original catalog scene is unchanged.',
      )}
    {:else}
      {pt(
        'A primeira alteração cria uma cópia só deste slide.',
        'Your first change creates a copy for this slide only.',
      )}
    {/if}
  </p>
  {#if dados.montagem && temOriginal}
    <div class="studio-control-actions">
      <button type="button" onclick={voltar}>{pt('Voltar à cena original', 'Back to the original scene')}</button>
    </div>
  {/if}
</div>
