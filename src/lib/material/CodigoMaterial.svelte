<script lang="ts">
  import { untrack } from 'svelte';
  import { idioma } from '../state/idioma.svelte';
  let { inicial, mudar, continuar }: { inicial: string; mudar: (s: string) => void; continuar: () => void } = $props();
  const fonte = untrack(() => inicial);
  const abertura = fonte.match(/^ {0,3}(`{3,})/)![0];
  const cerca = abertura.trim();
  const linhas = fonte.trimEnd().slice(abertura.length, -cerca.length);
  const multi = linhas.includes('\n');
  const linguagem = multi ? linhas.split('\n')[0]!.trim() : '';
  let codigo = $state(
    multi ? linhas.slice(linhas.indexOf('\n') + 1).replace(/\n *$/, '') : linhas.replace(/^ (.*) $/, '$1'),
  );
  function salvar(valor: string) {
    codigo = valor;
    let limite = cerca;
    while (valor.includes(limite)) limite += '`';
    mudar(limite + linguagem + '\n' + valor + '\n' + limite);
  }
</script>

<div class="codigo-material">
  {#if linguagem}<small>{linguagem}</small>{/if}
  <textarea
    aria-label={idioma.atual === 'pt-BR' ? 'Código' : 'Code'}
    spellcheck="false"
    autocapitalize="off"
    autocomplete="off"
    wrap="off"
    rows={codigo.split('\n').length}
    value={codigo}
    oninput={(e) => salvar(e.currentTarget.value)}
    onkeydown={(e) => {
      if (e.isComposing) return;
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        continuar();
      }
    }}></textarea>
</div>

<style>
  .codigo-material {
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
    padding: 0.65em 1em;
    color: var(--ink);
  }
  small {
    display: block;
    color: var(--muted);
    font: 500 var(--font-size-sm) var(--font-ui);
    margin-bottom: 0.5em;
  }
  textarea {
    display: block;
    width: 100%;
    resize: none;
    overflow: auto;
    border: none;
    background: transparent;
    color: inherit;
    font: 400 0.9em/1.55 var(--font-mono);
    tab-size: 4;
    padding: 0;
    white-space: pre;
    outline: none;
  }
  .codigo-material:focus-within {
    border-color: var(--accent);
  }
</style>
