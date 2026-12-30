<script lang="ts">
  import type { Token, Tokens } from 'marked';
  import MathText from '../components/MathText.svelte';
  import { idioma } from '../state/idioma.svelte';
  import FiguraMaterial from './FiguraMaterial.svelte';
  import { lerFigura, referencias } from './figuras';
  import { figuras } from './figurasVivas.svelte';
  import { lerMaterial, linkSeguro, pedacos } from './notacao';

  let { texto, previa = false }: { texto: string; previa?: boolean } = $props();
  const doc = $derived(lerMaterial(texto, previa));
  /** Marcadores de fórmula dentro de código voltam a ser o que foi digitado. */
  const cru = (s: string) =>
    pedacos(s, doc.formulas)
      .map((p) => ('latex' in p ? p.latex : p.texto))
      .join('');

  function comReferencias(s: string): Array<{ texto: string } | { ref: string }> {
    const saida: Array<{ texto: string } | { ref: string }> = [];
    let fim = 0;
    for (const m of s.matchAll(referencias())) {
      if (m.index > fim) saida.push({ texto: s.slice(fim, m.index) });
      saida.push({ ref: (m[1] ?? m[2])! });
      fim = m.index + m[0].length;
    }
    if (fim < s.length) saida.push({ texto: s.slice(fim) });
    return saida;
  }
  const pt = $derived(idioma.atual === 'pt-BR');
  function irParaFigura(e: MouseEvent, nome: string) {
    e.preventDefault();
    document
      .querySelector(`.material-wrap [data-figura="${CSS.escape(nome)}"]`)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
</script>

<!-- prettier-ignore -->
{#snippet emLinha(tokens: Token[] | undefined, reserva: string)}{#if !tokens}{@render simples(reserva)}{:else}{#each tokens as t, i (i)}{#if t.type === 'strong'}<strong>{@render emLinha(t.tokens, t.text)}</strong>{:else if t.type === 'em'}<em>{@render emLinha(t.tokens, t.text)}</em>{:else if t.type === 'del'}<del>{@render emLinha(t.tokens, t.text)}</del>{:else if t.type === 'codespan'}<code>{cru(t.text)}</code>{:else if t.type === 'br'}<br />{:else if previa && (t.type === 'link' || t.type === 'image')}{@render emLinha(t.tokens, t.text)}{:else if t.type === 'link' && linkSeguro(t.href)}<a href={linkSeguro(t.href)} target="_blank" rel="noopener noreferrer">{@render emLinha(t.tokens, t.text)}</a>{:else if t.type === 'text' && t.tokens}{@render emLinha(t.tokens, t.text)}{:else if t.type === 'text' || t.type === 'escape'}{@render simples(t.text)}{:else}{@render simples(t.raw)}{/if}{/each}{/if}{/snippet}

<!-- prettier-ignore -->
{#snippet simples(s: string)}{#each s.split(/(==(?=\S)[^\n]*?\S==)/g) as parte, indice (indice)}{#if indice % 2}<mark>{@render conteudo(parte.slice(2,-2))}</mark>{:else}{@render conteudo(parte)}{/if}{/each}{/snippet}

<!-- prettier-ignore -->
{#snippet conteudo(s: string)}{#each pedacos(s, doc.formulas) as p, i (i)}{#if 'latex' in p}<MathText text={p.latex} />{:else}{#each comReferencias(p.texto) as r, j (j)}{#if 'ref' in r}{@const n = figuras.numero(r.ref)}{#if previa}{pt ? 'Figura' : 'Figure'} {n ?? '??'}{:else}<a class="ref-figura" class:is-perdida={!n} href="#fig-{r.ref}" title={n ? `fig:${r.ref}` : pt ? `Nenhuma figura se chama fig:${r.ref}` : `No figure is named fig:${r.ref}`} onclick={(e) => irParaFigura(e, r.ref)}>{pt ? 'Figura' : 'Figure'} {n ?? '??'}</a>{/if}{:else}{r.texto}{/if}{/each}{/if}{/each}{/snippet}

{#snippet blocos(tokens: Token[])}
  {#each tokens as t, i (i)}
    {#if t.type === 'heading'}
      <svelte:element this={`h${Math.min(6, t.depth + 2)}`} class="nivel-{Math.min(3, t.depth)}">
        {@render emLinha(t.tokens, t.text)}
      </svelte:element>
    {:else if t.type === 'paragraph' && lerFigura(t.raw)}
      {@const f = lerFigura(t.raw)!}
      <FiguraMaterial src={f.src} nome={f.nome} legenda={cru(f.legenda)} />
    {:else if t.type === 'paragraph'}
      <p>{@render emLinha(t.tokens, t.text)}</p>
    {:else if t.type === 'text'}
      {@render emLinha(t.tokens, t.text)}
    {:else if t.type === 'list'}
      {@const lista = t as Tokens.List}
      <svelte:element this={lista.ordered ? 'ol' : 'ul'} start={lista.ordered ? Number(lista.start) || 1 : undefined}>
        {#each lista.items as item, n (n)}
          <li class:is-tarefa={item.task}>
            {#if item.task}<span aria-hidden="true">{item.checked ? '☑' : '☐'}</span>{/if}
            {@render blocos(item.tokens)}
          </li>
        {/each}
      </svelte:element>
    {:else if t.type === 'blockquote'}
      <blockquote>{@render blocos(t.tokens ?? [])}</blockquote>
    {:else if t.type === 'code'}
      <pre><code>{cru(t.text)}</code></pre>
    {:else if t.type === 'hr'}
      <hr />
    {:else if t.type === 'table'}
      {@const tabela = t as Tokens.Table}
      <div class="texto-material-tabela">
        <table>
          <thead>
            <tr>
              {#each tabela.header as c, n (n)}
                <th style:text-align={c.align ?? 'left'}>{@render emLinha(c.tokens, c.text)}</th>
              {/each}
            </tr>
          </thead>
          <tbody>
            {#each tabela.rows as linha, r (r)}
              <tr>
                {#each linha as c, n (n)}
                  <td style:text-align={c.align ?? 'left'}>{@render emLinha(c.tokens, c.text)}</td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else if t.type !== 'space' && t.type !== 'def'}
      <p>{@render simples(t.raw)}</p>
    {/if}
  {/each}
{/snippet}

{#if previa}
  {@render emLinha(doc.tokens, texto)}
{:else}
  <div class="texto-material">{@render blocos(doc.tokens)}</div>
{/if}
