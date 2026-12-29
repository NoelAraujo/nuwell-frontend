<script lang="ts">
  import { estadoEstudio } from '../../../state/editorStudio.svelte';
  import DeducaoEditor from './DeducaoEditor.svelte';
  import { onDestroy } from 'svelte';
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
  let animando = $state(false);
  function mostrar(passo: number, nota = false) {
    if (!deducao) return;
    parar();
    const quadros = quadrosDeducao(deducao);
    const anotacao = quadros.findIndex((q) => q.passo === passo && q.fase !== 'limpa');
    const inicio = quadros.findIndex((q) => q.passo >= passo);
    if (nota && anotacao >= 0) quadro = anotacao;
    else if (inicio < 0) quadro = quadros.length - 1;
    else quadro = quadros[inicio]?.passo === passo ? inicio : Math.max(0, inicio - 1);
  }
  $effect(() => {
    if (!deducao?.ativo) {
      animando = false;
      quadro = 0;
      clearInterval(relogio);
    }
  });
  onDestroy(parar);
</script>

{#if deducao?.ativo && compacto}
  <Deducao dados={deducao} escala={formato.escala} cor={formato.cor} />
{:else if deducao?.ativo}
  <div class="ded-previa">
    <div class="botoes">
      <button
        type="button"
        disabled={!deducao.passos.length}
        onclick={() => {
          parar();
          animando = !animando;
        }}
      >
        {animando ? 'Editar passos' : 'Ver animação'}
      </button>
      {#if animando}
        <button type="button" disabled={atual === 0} onclick={() => andar(-1)}>Voltar</button>
        <button type="button" disabled={atual >= total - 1} onclick={() => andar(1)}>Avançar</button>
        <button type="button" onclick={tocar}>{relogio ? 'Pausar' : 'Tocar'}</button>
      {/if}
      <output>Clique {atual + 1} de {total}</output>
    </div>
    {#if animando && deducao.passos.length}
      <div class="tela"><Deducao dados={deducao} quadro={atual} escala={formato.escala * estadoEstudio.zoom / 100} cor={formato.cor} /></div>
    {:else}
      <DeducaoEditor {deducao} {mostrar} escala={formato.escala * estadoEstudio.zoom / 100} />
    {/if}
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
    height: clamp(320px, calc(100dvh - 320px), 850px);
    min-height: 0;
    padding: 8px;
    box-sizing: border-box;
  }
  .tela {
    position: relative;
    flex: 1;
    min-height: 0;
    padding: 16px;
    color: #1f2937;
    background: #fff;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
  }
  .tela > :global(.deducao) {
    position: absolute;
    inset: 16px;
    width: auto;
    height: auto;
  }
  .botoes {
    padding-inline: 14px;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .botoes button {
    padding: 6px 12px;
    border-radius: var(--radius-control);
  }
</style>
