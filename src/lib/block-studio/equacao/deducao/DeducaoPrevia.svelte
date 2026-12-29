<script lang="ts">
  import { selecaoDeducao } from '../ui.svelte';
  import { onDestroy, untrack } from 'svelte';
  import { sessaoEstudio } from '../../sessao.svelte';
  import { equationFormatting } from '../../../math/equationFormatting';
  import Deducao from './Deducao.svelte';
  import { quadrosDeducao } from './quadros.ts';

  let { compacto = false }: { compacto?: boolean } = $props();
  const bloco = $derived(sessaoEstudio.rascunho?.type === 'equacao' ? sessaoEstudio.rascunho : null);
  const deducao = $derived(bloco?.data.deducao);
  const formato = $derived(equationFormatting(bloco?.data, bloco?.aparencia));
  const total = $derived(deducao ? quadrosDeducao(deducao).length : 0);
  let quadro = $state(0);
  let relogio = $state<ReturnType<typeof setInterval>>();
  const atual = $derived(Math.min(quadro, Math.max(0, total - 1)));

  function parar() {
    clearInterval(relogio);
    relogio = undefined;
  }
  function tocar() {
    if (relogio) return parar();
    quadro = atual >= total - 1 ? 0 : atual + 1;
    relogio = setInterval(() => {
      if (atual >= total - 1) parar();
      else quadro = atual + 1;
    }, 2400);
  }
  function andar(passo: number) {
    parar();
    quadro = Math.max(0, Math.min(total - 1, atual + passo));
  }
  $effect(() => {
    const pedido = selecaoDeducao.atual;
    if (compacto || !pedido) return;
    untrack(() => {
      if (!deducao) return;
      parar();
      const quadros = quadrosDeducao(deducao);
      const nota = quadros.findIndex((q) => q.passo === pedido.passo && q.fase !== 'limpa');
      // Fórmulas repetidas sem anotação podem compartilhar o quadro anterior.
      const inicio = quadros.findIndex((q) => q.passo >= pedido.passo);
      quadro =
        pedido.nota && nota >= 0
          ? nota
          : inicio < 0
            ? quadros.length - 1
            : quadros[inicio]?.passo === pedido.passo
              ? inicio
              : Math.max(0, inicio - 1);
    });
  });
  onDestroy(parar);
</script>

{#if deducao?.ativo && compacto}
  <Deducao dados={deducao} escala={formato.escala} cor={formato.cor} />
{:else if deducao?.ativo && deducao.passos.length}
  <div class="ded-previa">
    <div class="tela"><Deducao dados={deducao} quadro={atual} escala={formato.escala} cor={formato.cor} /></div>
    <div class="botoes">
      <button type="button" disabled={atual === 0} onclick={() => andar(-1)}>Voltar</button>
      <button type="button" disabled={atual >= total - 1} onclick={() => andar(1)}>Avançar</button>
      <button type="button" onclick={tocar}>{relogio ? 'Pausar' : 'Tocar'}</button>
      <output>Clique {atual + 1} de {total}</output>
    </div>
  </div>
{:else}
  <p class="eq-help">Ative a dedução no painel para ver a prévia.</p>
{/if}

<style>
  .ded-previa {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: 100%;
    height: 100%;
    min-height: 0;
    padding: 20px;
    box-sizing: border-box;
  }
  .tela {
    position: relative;
    aspect-ratio: 2/1;
    padding: 16px;
    color: #1f2937;
    background: #fff;
    border: 1px solid var(--line);
    border-radius: 6px;
  }
  .tela > :global(.deducao) {
    position: absolute;
    inset: 16px;
    width: auto;
    height: auto;
  }
  .botoes {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .botoes button {
    padding: 6px 12px;
  }
</style>
