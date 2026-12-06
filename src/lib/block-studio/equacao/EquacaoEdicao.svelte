<script lang="ts">
  import { sessaoEstudio } from '../sessao.svelte';
  import type { BlockData } from '../../types';
  import { equationLatex } from '../../math/equationLatex';
  import { etapasEquacao } from './etapas';
  import ColorControl from '../../components/ColorControl.svelte';
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import './controles.css';

  type Equacao = BlockData['equacao'];
  let { ferramenta }: { ferramenta: 'latex' | 'steps' } = $props();

  function dadosDo(bloco: typeof sessaoEstudio.rascunho): Equacao | null {
    return bloco?.type === 'equacao' ? bloco.data : null;
  }

  type OpcaoEscolha = readonly [valor: string, rotulo: string];
  const MODOS_ESCRITA: readonly OpcaoEscolha[] = [
    ['math', 'Fórmula'],
    ['text', 'Texto comum'],
    ['latex', 'LaTeX'],
  ];
  const ALINHAMENTOS: readonly OpcaoEscolha[] = [
    ['left', 'À esquerda'],
    ['center', 'Centralizado'],
    ['right', 'À direita'],
  ];
  const ALINHAMENTOS_VERTICAIS: readonly OpcaoEscolha[] = [
    ['top', 'No topo'],
    ['center', 'Centralizado'],
    ['bottom', 'Na base'],
  ];

  const dados = $derived(dadosDo(sessaoEstudio.rascunho));
  const base = $derived(dadosDo(sessaoEstudio.base));
  const latex = $derived(dados ? equationLatex(dados) : '');
  const modo = $derived(dados?.modoEscrita ?? 'math');
  const tamanho = $derived(Number(dados?.tamanho ?? 32));
  const alinhamento = $derived(dados?.alinhamento ?? 'center');
  const alinhamentoVertical = $derived(dados?.alinhamentoVertical ?? 'center');
  const etapas = $derived(etapasEquacao(latex, Number(dados?.linhasVisiveis ?? 1)));
  const linhasVisiveis = $derived(etapas.linhasVisiveis);

  $effect(() => {
    if (ferramenta !== 'steps' || !dados) return;
    if (!etapas.temAligned || etapas.linhas.length <= 1) return;
    if (dados.linhasVisiveis !== etapas.linhasVisiveis) atualizar('linhasVisiveis', etapas.linhasVisiveis);
  });

  function atualizar(chave: keyof Equacao, valor: unknown) {
    sessaoEstudio.atualizarDados({ [chave]: valor });
  }
  function restaurar() {
    if (base?.latex === undefined) sessaoEstudio.atualizarDados({}, ['latex']);
    else atualizar('latex', base.latex);
  }
  function definirNumerada(value: boolean) {
    if (value) atualizar('numerada', true);
    else sessaoEstudio.atualizarDados({}, ['numerada']);
  }
  async function copiar() {
    // Permissão negada ou documento sem foco rejeitam a promessa; copiar é conveniência, não falha.
    await navigator.clipboard?.writeText(latex).catch(() => {});
  }
</script>

{#snippet escolha(titulo: string, atual: string, chave: keyof Equacao, opcoes: readonly OpcaoEscolha[])}
  <div class="studio-control-field">
    <span>{titulo}</span>
    <div class="studio-control-choice" role="group" aria-label={titulo}>
      {#each opcoes as [valor, rotulo] (valor)}
        <button type="button" aria-pressed={atual === valor} onclick={() => atualizar(chave, valor)}>{rotulo}</button>
      {/each}
    </div>
  </div>
{/snippet}

{#if dados}
  <div class="studio-control-stack eq-edit-controls">
    {#if ferramenta === 'latex'}
      <p class="studio-control-note">
        Edite a expressão e escolha como escrever matemática, texto comum ou comandos LaTeX.
      </p>
      {@render escolha('Modo de escrita', modo, 'modoEscrita', MODOS_ESCRITA)}
      <label class="studio-control-field" for="eq-latex-source">
        <span>Expressão em LaTeX</span>
        <textarea
          id="eq-latex-source"
          rows="4"
          value={latex}
          oninput={(event) => atualizar('latex', event.currentTarget.value)}></textarea>
      </label>
      <label class="studio-control-field" for="eq-caption">
        <span>Legenda</span>
        <input
          id="eq-caption"
          type="text"
          value={dados.legenda ?? ''}
          oninput={(event) => atualizar('legenda', event.currentTarget.value)}
        />
      </label>
      <div class="settings-row eq-config-toggle">
        <div>
          <b>Numerar equação</b>
          <p>Mostra o número sequencial <code>(n)</code> na margem direita, como no LaTeX.</p>
        </div>
        <button
          class="settings-switch studio-settings-switch"
          type="button"
          role="switch"
          aria-label="Numerar equação"
          aria-checked={dados.numerada === true}
          onclick={() => definirNumerada(dados.numerada !== true)}
        >
          <span></span>
        </button>
      </div>
      <SettingsSlider
        id="eq-size"
        label="Tamanho"
        min={18}
        max={64}
        step={1}
        value={tamanho}
        format={(value) => `${value}px`}
        oninput={(value) => atualizar('tamanho', value)}
      />
      {@render escolha('Alinhamento', alinhamento, 'alinhamento', ALINHAMENTOS)}
      {@render escolha('Alinhamento vertical', alinhamentoVertical, 'alinhamentoVertical', ALINHAMENTOS_VERTICAIS)}
      <div class="studio-control-field">
        <span>Cor</span>
        <ColorControl
          label="Cor da equação"
          value={dados.cor ?? '#1f2937'}
          oninput={(value) => atualizar('cor', value)}
        />
      </div>
      <div class="studio-control-actions">
        <button type="button" onclick={copiar}>Copiar LaTeX</button>
        <button type="button" onclick={restaurar}>Restaurar expressão de origem</button>
      </div>
    {:else}
      <p class="studio-control-note">
        Prévia progressiva das linhas de aligned. A animação do slide continua nas configurações da apresentação.
      </p>
      {#if etapas.temAligned && etapas.linhas.length > 1}
        <SettingsSlider
          id="eq-visible-steps"
          label="Linhas visíveis"
          min={1}
          max={etapas.linhas.length}
          step={1}
          value={linhasVisiveis}
          format={(value) => `${value} de ${etapas.linhas.length}`}
          oninput={(value) => atualizar('linhasVisiveis', value)}
        />
      {:else if etapas.temAligned}
        <p class="studio-control-note" role="status">
          A expressão alinhada tem uma linha. Adicione <code>\\</code> para criar etapas.
        </p>
      {:else}
        <p class="studio-control-note" role="status">
          Divida a expressão em linhas com <code>\\</code> dentro de <code>aligned</code> para revelar as etapas.
        </p>
      {/if}
    {/if}
  </div>
{/if}

<style>
  .eq-edit-controls {
    gap: 0;
  }
  .eq-edit-controls :global(.studio-control-choice) {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .eq-edit-controls :global(.studio-control-choice button) {
    min-height: 42px;
    padding: 8px 10px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--ink);
    cursor: pointer;
  }
  .eq-edit-controls :global(.studio-control-choice button[aria-pressed='true']) {
    background: var(--selected);
    color: var(--ink);
  }
  .eq-edit-controls :global(.studio-control-choice button:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
