<script lang="ts">
  import MathText from './MathText.svelte';
  import BeamerList from './BeamerList.svelte';
  import type { ListItem } from '../importacao/beamer-estrutura';
  type Atributos = Record<string, string | number | boolean | undefined>;
  let {
    items,
    ordered = false,
    start,
    attributes = () => ({}),
    solutionAttributes = () => ({}),
    hideSolutions = false,
    path = '',
  }: {
    items: ListItem[];
    ordered?: boolean;
    /** Primeiro número do `<ol>` (só a lista de primeiro nível recebe). */
    start?: number;
    attributes?: (index: string) => Atributos;
    /** Atributos do passo da solução do item (`solution:<caminho>`). */
    solutionAttributes?: (index: string) => Atributos;
    /** Lista com `solucoes: "ocultas"`: a resposta fica guardada, mas não aparece. */
    hideSolutions?: boolean;
    path?: string;
  } = $props();
</script>

{#snippet texto(item: ListItem)}{#if item.rotulo !== undefined}<span class="item-label">
      <MathText text={item.rotulo} />
    </span>{/if}<MathText text={item.texto} hyphenate />{/snippet}

{#snippet entries()}
  {#each items as item, index (index)}
    {@const itemPath = path ? `${path}.${index}` : `${index}`}
    {@const solucao = hideSolutions ? '' : (item.solucao?.trim() ?? '')}
    <li {...item.filhos?.length ? {} : attributes(itemPath)} class:custom-label={item.rotulo !== undefined}>
      {#if solucao}
        <!-- A caixa fica ao lado do enunciado e ocupa o lugar dela mesmo escondida: nada pula quando ela aparece. -->
        <span class="item-com-solucao">
          <span class="item-enunciado" {...item.filhos?.length ? attributes(itemPath) : {}}>
            {@render texto(item)}
          </span><span class="item-solucao" data-solucao={itemPath} {...solutionAttributes(itemPath)}>
            <MathText text={solucao} hyphenate />
          </span>
        </span>
      {:else}
        <span {...item.filhos?.length ? attributes(itemPath) : {}}>{@render texto(item)}</span>
      {/if}
      {#if item.filhos?.length}<BeamerList
          items={item.filhos}
          ordered={item.ordenadaFilhos ?? false}
          {attributes}
          {solutionAttributes}
          {hideSolutions}
          path={itemPath}
        />{/if}
    </li>
  {/each}
{/snippet}
{#if ordered}<ol class="beamer-list" {start}>{@render entries()}</ol>{:else}<ul class="beamer-list">
    {@render entries()}
  </ul>{/if}

<style>
  .beamer-list {
    margin: 0;
    padding-inline-start: 1.4em;
    font-size: inherit;
    line-height: 1.45;
    list-style: disc;
  }
  ol.beamer-list {
    list-style: decimal;
  }
  .beamer-list li {
    padding-inline-start: 0.15em;
  }
  .beamer-list li::before {
    content: none;
  }
  .beamer-list li + li {
    margin-top: var(--lista-espaco, 0.3em);
  }
  /* Como `\item[termo]` no LaTeX: o termo ocupa o lugar do marcador e não conta na numeração. */
  .beamer-list li.custom-label {
    list-style: none;
    counter-increment: list-item 0;
  }
  .item-label {
    font-weight: 600;
    margin-inline-start: -1.2em;
    margin-inline-end: 0.5em;
  }
  :global([data-presentation-mode='reveal']) .beamer-list li:has(> span[data-fragment-state='future'])::marker {
    color: transparent;
  }
  :global([data-presentation-mode='reveal'])
    .beamer-list
    li:has(> .item-com-solucao > .item-enunciado[data-fragment-state='future'])::marker {
    color: transparent;
  }
  .beamer-list li > span[data-fragment] {
    display: inline-block;
    max-width: 100%;
  }

  /* A resposta começa logo depois do enunciado, sem ocupar a borda direita. */
  .item-com-solucao {
    display: inline-flex;
    align-items: baseline;
    gap: 0.9em;
    width: 100%;
    vertical-align: top;
  }
  /* A resposta quebra dentro de até 45% da linha; o enunciado usa o restante. */
  .item-enunciado {
    flex: 0 1 auto;
    min-width: 0;
  }
  .item-solucao {
    flex: 0 0 auto;
    max-width: 45%;
    padding: 0.08em 0.5em;
    border: max(1.5px, 0.07em) solid var(--lista-cor-marcador, var(--accent, currentColor));
    border-radius: 0.3em;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }
  /* Centra a moldura na altura das maiúsculas, em vez da caixa invisível da fonte.
     A compensação mantém a altura total e o alinhamento das linhas-base. */
  @supports (text-box-trim: trim-both) and (height: 1cap) {
    .item-solucao {
      text-box-trim: trim-both;
      text-box-edge: cap alphabetic;
      padding-block: calc((1.3em - 1cap) / 2 + 0.08em);
    }
  }
</style>
