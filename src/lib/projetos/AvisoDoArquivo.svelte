<script lang="ts">
  /*
   * O AVISO DO ARQUIVO (F5). A faixa que aparece quando o `deck.ndjson` muda POR FORA
   * e a tela acompanha — ou quando o arquivo não abre e a tela fica como estava.
   *
   * Quem decide o texto é o autosave (que é quem lê o arquivo); aqui só se desenha. O
   * sucesso some sozinho em 6 s; o erro fica até alguém fechar, porque erro que some
   * sozinho é erro que ninguém lê.
   */
  import Icon from '../components/Icon.svelte';
  import { autossave } from './autossave.svelte';
  import './aviso.css';
</script>

{#if autossave.aviso}
  <div class="aviso-do-arquivo" class:erro={autossave.aviso.tipo === 'erro'} role="status" aria-live="polite">
    <Icon name={autossave.aviso.tipo === 'erro' ? 'close' : 'check'} />
    <p>{autossave.aviso.texto}</p>
    {#if autossave.estado === 'conflito' && autossave.conflito}
      <div class="aviso-acoes" aria-label="Resolver conflito">
        <button type="button" onclick={() => autossave.resolverConflito('disco').catch(erro => console.warn('[nuwell:conflito]', erro))}>Carregar versão do disco</button>
        <button type="button" onclick={() => autossave.resolverConflito('local').catch(erro => console.warn('[nuwell:conflito]', erro))}>Salvar minha versão</button>
      </div>
    {:else}
      <button type="button" title="Fechar aviso" aria-label="Fechar aviso" onclick={() => autossave.fecharAviso()}><Icon name="close" /></button>
    {/if}
  </div>
{/if}
