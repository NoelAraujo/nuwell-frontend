<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { idioma } from '../state/idioma.svelte';
  import { tabelas, mudarCelula } from './tabelasMaterial';
  import TextoMaterial from './TextoMaterial.svelte';
  let { inicial, mudar, continuar }: { inicial: string; mudar: (s: string) => void; continuar: () => void } = $props();
  const pt = $derived(idioma.atual === 'pt-BR');
  const t = (br: string, en: string) => (pt ? br : en);
  let fonte = $state(untrack(() => inicial));
  let rascunho = $state('');
  let codigo = $state(false);
  let digitado = $state('');
  let ativa = $state('');
  let area = $state<HTMLTextAreaElement>();
  let caixa: HTMLDivElement;
  const tabela = $derived(tabelas(fonte)[0]!.tabela);
  const linhas = $derived([tabela.header, ...tabela.rows]);
  const valido = $derived.by(() => {
    if (!codigo) return false;
    const v = rascunho.trim();
    const itens = tabelas(v);
    return itens.length === 1 && itens[0]?.inicio === 0 && itens[0]?.fim === v.length;
  });

  function gravar(nova: string) {
    if (fonte === nova || !tabelas(nova).length) return;
    fonte = nova;
    mudar(nova);
  }

  async function editarCodigo() {
    rascunho = fonte;
    codigo = true;
    await tick();
    area?.focus({ preventScroll: true });
  }

  function tecla(e: KeyboardEvent) {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || e.isComposing) return;
    if (e.key === 'Escape') {
      el.blur();
      return;
    }
    if (e.key !== 'Enter' && e.key !== 'Tab') return;
    const campos = Array.from(caixa.querySelectorAll('input'));
    const proximo = campos.indexOf(el) + (e.shiftKey ? -1 : 1) * (e.key === 'Enter' ? tabela.header.length : 1);
    if (proximo < 0) return;
    e.preventDefault();
    if (proximo >= campos.length) continuar();
    else campos[proximo]?.focus();
  }
</script>

<div class="tabela-local" bind:this={caixa}>
  <header>
    {#if codigo}
      <button type="button" onclick={() => (codigo = false)}>{t('Cancelar', 'Cancel')}</button>
      <button
        type="button"
        disabled={!valido}
        onclick={() => {
          gravar(rascunho.trim());
          codigo = false;
        }}
      >
        {t('Aplicar', 'Apply')}
      </button>
    {:else}
      <button type="button" onclick={() => gravar(fonte + '\n|' + '  |'.repeat(tabela.header.length))}>
        {t('+ Linha', '+ Row')}
      </button>
      <button
        type="button"
        onclick={() =>
          gravar(
            fonte
              .split('\n')
              .map((l, i) => l.trimEnd() + (l.trimEnd().endsWith('|') ? '' : ' |') + (i === 1 ? ' --- |' : '  |'))
              .join('\n'),
          )}
      >
        {t('+ Coluna', '+ Column')}
      </button>
      <button type="button" onclick={editarCodigo}>Markdown</button>
    {/if}
  </header>
  {#if codigo}
    <textarea
      bind:this={area}
      bind:value={rascunho}
      rows={Math.min(14, linhas.length + 2)}
      aria-label={t('Markdown da tabela', 'Table Markdown')}
      spellcheck="false"></textarea>
    {#if !valido}<span role="status">
        {t(
          'Use uma única tabela com cabeçalho e linha separadora.',
          'Enter one table with a header and separator row.',
        )}
      </span>{/if}
  {:else}
    <div class="grade">
      <table style:min-width={tabela.header.length * 7 + 'em'}>
        <tbody>
          {#each linhas as linha, i (i)}
            <tr>
              {#each linha as c, j (j)}
                {@const id = i + ':' + j}
                <svelte:element this={i === 0 ? 'th' : 'td'} style:text-align={c.align ?? 'left'}>
                  <div class="celula">
                    <div aria-hidden="true" class:oculto={ativa === id}><TextoMaterial texto={c.text || ' '} /></div>
                    <input
                      aria-label={t('Linha', 'Row') + ' ' + (i + 1) + ', ' + t('coluna', 'column') + ' ' + (j + 1)}
                      value={ativa === id ? digitado : c.text}
                      onfocus={(e) => {
                        digitado = e.currentTarget.value;
                        ativa = id;
                      }}
                      onblur={() => (ativa = '')}
                      onkeydown={tecla}
                      oninput={(e) => {
                        digitado = e.currentTarget.value;
                        gravar(mudarCelula(fonte, i, j, digitado));
                      }}
                    />
                  </div>
                </svelte:element>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</div>

<style>
  .tabela-local {
    white-space: normal;
    color: var(--ink);
    font: inherit;
  }
  header {
    display: flex;
    gap: 0.4em;
    align-items: center;
    justify-content: flex-end;
    margin-bottom: 0.3em;
  }
  button {
    font: 500 var(--font-size-sm) var(--font-ui);
    padding: 0.3em 0.55em;
    color: var(--muted);
    background: transparent;
    border: 0;
  }
  button:hover {
    background: var(--surface-hover);
    color: var(--ink);
  }
  .grade {
    overflow-x: auto;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    table-layout: fixed;
    font: inherit;
  }
  td,
  th {
    padding: 0;
    border: 1px solid var(--line);
  }
  th {
    background: var(--surface-sunken);
    font-weight: 600;
  }
  .celula {
    position: relative;
    min-width: 5em;
    padding: 0.35em 0.6em;
    overflow-wrap: anywhere;
  }
  .oculto {
    visibility: hidden;
  }
  input,
  textarea {
    width: 100%;
    font: inherit;
    color: inherit;
    border: 0;
    background: var(--panel);
    padding: 0.35em 0.6em;
    text-align: inherit;
  }
  input {
    position: absolute;
    inset: 0;
    height: 100%;
    opacity: 0;
    cursor: text;
  }
  input:focus,
  textarea {
    opacity: 1;
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  textarea {
    font: 400 var(--font-size-lg)/1.6 var(--font-mono);
    resize: vertical;
  }
</style>
