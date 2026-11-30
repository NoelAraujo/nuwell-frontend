<script lang="ts">
  import { sessaoEstudio } from '../sessao.svelte';
  import { equationLatex } from '../../math/equationLatex';
  import { acoesGrafico } from './ui.svelte';

  const dados = $derived(sessaoEstudio.rascunho?.type === 'equacao' ? sessaoEstudio.rascunho.data : null);
  const ativo = $derived(dados?.grafico?.ativo === true);
  const latex = $derived(dados ? equationLatex(dados) : '');
</script>

<div class="studio-control-actions">
  <button type="button" class="primary" disabled={!ativo} onclick={() => acoesGrafico.atual?.gerar()}>
    Gerar gráfico
  </button>
  <button type="button" disabled={!ativo} onclick={() => acoesGrafico.atual?.exportar('svg')}>
    Baixar gráfico SVG
  </button>
  <button type="button" disabled={!ativo} onclick={() => acoesGrafico.atual?.exportar('png')}>
    Baixar gráfico PNG
  </button>
</div>
<p class="studio-control-note">Expressão em LaTeX: {latex || '—'}</p>
