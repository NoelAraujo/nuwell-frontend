<script lang="ts">
  import { onMount, tick } from 'svelte';
  import MathEquationEditor from '../components/MathEquationEditor.svelte';
  import { idioma } from '../state/idioma.svelte';

  let {
    primeiro,
    concluir,
    cancelar,
  }: {
    primeiro: number;
    concluir: (texto: string) => void;
    cancelar: () => void;
  } = $props();
  const pt = $derived(idioma.atual === 'pt-BR');
  const t = (br: string, en: string) => (pt ? br : en);
  let janela: HTMLDialogElement;
  let proximo = 1;
  let passos = $state([{ id: 0, motivo: '', latex: '' }]);
  let completos = $derived(passos.every((p) => p.motivo.trim() || p.latex.trim()));

  onMount(() => {
    janela.showModal();
    return () => janela.close();
  });

  async function adicionar() {
    passos.push({ id: proximo++, motivo: '', latex: '' });
    await tick();
    janela
      .querySelectorAll('textarea')
      .item(passos.length - 1)
      ?.focus();
  }

  function salvar() {
    if (!completos) return;
    const texto = passos
      .map(({ motivo, latex }, i) => {
        const titulo = '**' + t('Passo ', 'Step ') + (primeiro + i) + '**';
        const calculo = latex.trim() ? '\n\n$$\n' + latex.trim() + '\n$$' : '';
        return titulo + (motivo.trim() ? ' — ' + motivo.trim() : '') + calculo;
      })
      .join('\n\n');
    concluir(texto);
  }
</script>

<dialog bind:this={janela} aria-labelledby="titulo-resolucao" oncancel={cancelar}>
  <h2 id="titulo-resolucao">{t('Resolução passo a passo', 'Worked solution')}</h2>
  <div class="etapas">
    {#each passos as passo, i (passo.id)}
      <section>
        <header>
          <strong>{t('Passo', 'Step')} {primeiro + i}</strong>
          {#if passos.length > 1}
            <button type="button" onclick={() => passos.splice(i, 1)}>{t('Remover', 'Remove')}</button>
          {/if}
        </header>
        <label>
          {t('Explicação', 'Explanation')}
          <textarea
            rows="2"
            bind:value={passo.motivo}
            placeholder={t('Ex.: subtraímos 3 dos dois lados da igualdade.', 'Example: subtract 3 from both sides.')}
          ></textarea>
        </label>
        <span>{t('Cálculo', 'Calculation')}</span>
        <MathEquationEditor
          label={t('Cálculo do passo ', 'Calculation for step ') + (primeiro + i)}
          value={passo.latex}
          oninput={(v) => (passo.latex = v)}
        />
      </section>
    {/each}
  </div>
  <footer>
    <button type="button" disabled={!completos} onclick={adicionar}>{t('+ Próximo passo', '+ Next step')}</button>
    <button type="button" onclick={cancelar}>{t('Cancelar', 'Cancel')}</button>
    <button type="button" class="salvar" disabled={!completos} onclick={salvar}>
      {t('Inserir no texto', 'Insert into text')}
    </button>
  </footer>
</dialog>

<style>
  dialog {
    width: min(38rem, 94vw);
    padding: 0;
    border: 1px solid var(--line);
    background: var(--panel);
    color: var(--ink);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-dialog);
    font: 400 var(--font-size-lg)/1.5 var(--font-ui);
  }
  dialog::backdrop {
    background: color-mix(in srgb, var(--n-900) 30%, transparent);
  }
  h2,
  footer {
    margin: 0;
    padding: 1em 1.4em;
  }
  h2 {
    font-size: 1.2em;
  }
  .etapas {
    max-height: 56dvh;
    overflow: auto;
    border-block: 1px solid var(--line);
  }
  section {
    padding: 1.2em 1.5em;
    display: grid;
    gap: 0.5em;
    grid-template-columns: minmax(0, 1fr);
  }
  section + section {
    border-top: 1px solid var(--line);
  }
  header,
  footer {
    display: flex;
    align-items: center;
    gap: 0.6em;
    flex-wrap: wrap;
  }
  strong,
  footer button:first-child {
    margin-right: auto;
    color: var(--accent);
  }
  textarea {
    display: block;
    width: 100%;
    margin-top: 0.35em;
    padding: 0.65em;
    resize: vertical;
    font: inherit;
    color: var(--ink);
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
  }
  button {
    font: inherit;
    padding: 0.4em 0.7em;
  }
  .salvar {
    background: var(--accent);
    color: var(--ink-inverse);
  }
</style>
