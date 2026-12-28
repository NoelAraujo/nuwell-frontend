<script lang="ts">
  /** Quais blocos do slide aparecem no mesmo clique. O grupo mora no bloco (`Block.grupo`). */
  import type { Block, Slide } from '../types';
  import type { SlideAnimationSettings } from '../slides/presentationMotionConfig';
  import { CHAVE_I18N_DO_TIPO } from '../deck/catalogo';
  import { resumoDoBloco } from '../estrutura/estrutura';
  import { editor } from '../state/editor.svelte';
  import { idioma, t } from '../state/idioma.svelte';
  import { collectSlideFragments } from '../slides/slideFragments';
  import { scheduleFragments } from '../slides/fragmentSchedule';

  let { slide, animation }: { slide: Slide; animation: SlideAnimationSettings } = $props();
  const pt = $derived(idioma.atual === 'pt-BR');

  /** Os blocos por clique de entrada, na ordem em que aparecem. */
  const entradas = $derived.by(() => {
    const passos = new Map<string, number>();
    for (const f of scheduleFragments(collectSlideFragments(slide, animation.granularity, animation.equationMorph)))
      passos.set(f.blockId, Math.min(passos.get(f.blockId) ?? Infinity, f.step));
    const porPasso = new Map<number, Block[]>();
    for (const [id, passo] of [...passos].sort((a, b) => a[1] - b[1])) {
      const bloco = slide.blocks.find((b) => b.id === id);
      if (bloco) porPasso.set(passo, [...(porPasso.get(passo) ?? []), bloco]);
    }
    return [...porPasso].map(([passo, blocos]) => ({ passo, blocos }));
  });
  const total = $derived(entradas.reduce((n, e) => n + e.blocos.length, 0));

  function nome(bloco: Block): string {
    const tipo = t(`structure.type.${CHAVE_I18N_DO_TIPO[bloco.type]}`);
    const resumo = resumoDoBloco(bloco)
      .replace(/\\(?:textcolor|colorbox)\{[^{}]*\}/g, '')
      .replace(/\\[a-z]+(?=\{)|[{}]/g, '')
      .trim();
    if (!resumo || resumo === tipo) return tipo;
    return `${tipo}: ${resumo.length > 42 ? `${resumo.slice(0, 41)}…` : resumo}`;
  }
</script>

<section class="grupos-revelacao" aria-labelledby="grupos-revelacao-titulo">
  <header>
    <h4 id="grupos-revelacao-titulo">{pt ? 'Aparecem juntos' : 'Appear together'}</h4>
    <p>
      {#if slide.autoFragment === false}
        {pt ? 'Este slide aparece inteiro de uma vez, sem cliques.' : 'This slide appears all at once, without clicks.'}
      {:else if total < 2}
        {pt
          ? 'É preciso ter pelo menos dois blocos, além do título, para juntar.'
          : 'You need at least two blocks, besides the title, to group.'}
      {:else}
        {pt
          ? 'Escolha com qual bloco cada um aparece. Os que ficam juntos entram no mesmo clique.'
          : 'Choose which block each one appears with. Grouped blocks enter on the same click.'}
      {/if}
    </p>
  </header>
  {#if slide.autoFragment !== false && total >= 2}
    <ol>
      {#each entradas as entrada, n (entrada.passo)}
        <li class:juntos={entrada.blocos.length > 1}>
          <strong>
            {n === 0
              ? pt
                ? 'Ao abrir o slide'
                : 'When the slide opens'
              : pt
                ? `Clique ${entrada.passo}`
                : `Click ${entrada.passo}`}
          </strong>
          {#each entrada.blocos as bloco (bloco.id)}
            <div class="bloco">
              <span title={nome(bloco)}>{nome(bloco)}</span>
              <select
                aria-label={pt ? `${nome(bloco)}: aparece com` : `${nome(bloco)}: appears with`}
                data-grupo-bloco={bloco.id}
                value={entrada.blocos.find((b) => b.id !== bloco.id)?.id ?? ''}
                onchange={(event) => editor.juntarNaRevelacao(slide.id, bloco.id, event.currentTarget.value || null)}
              >
                <option value="">{pt ? 'Sozinho' : 'On its own'}</option>
                {#each entradas as outra (outra.passo)}
                  {@const alvo = outra.blocos.find((b) => b.id !== bloco.id)}
                  {#if alvo}
                    <option value={alvo.id}>
                      {pt ? 'Junto com ' : 'With '}{outra.blocos
                        .filter((b) => b.id !== bloco.id)
                        .map(nome)
                        .join(' + ')}
                    </option>
                  {/if}
                {/each}
              </select>
              <label class="abre-espaco">
                <input
                  type="checkbox"
                  data-abre-espaco-bloco={bloco.id}
                  checked={bloco.abreEspaco ?? false}
                  onchange={(event) => editor.definirAbreEspaco(slide.id, bloco.id, event.currentTarget.checked)}
                />
                {pt ? 'Entra ocupando o espaço dos outros marcados' : 'Takes over the room of the other checked blocks'}
              </label>
            </div>
          {/each}
        </li>
      {/each}
    </ol>
  {/if}
</section>

<style>
  .grupos-revelacao {
    display: grid;
    gap: 10px;
    padding: 14px 16px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--panel);
  }
  h4 {
    margin: 0;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--muted);
  }
  p {
    margin: 3px 0 0;
    font-size: 12px;
    color: var(--muted);
  }
  ol {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    gap: 6px;
    padding: 9px 11px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
  }
  li.juntos {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  strong {
    font-size: 12px;
    color: var(--muted);
  }
  .bloco {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    align-items: center;
    gap: 10px;
  }
  .bloco span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--font-size-md);
  }
  .abre-espaco {
    display: flex;
    grid-column: 1 / -1;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--muted);
  }
  select {
    width: 100%;
    min-width: 0;
    min-height: 34px;
    padding: 6px 10px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-md);
  }
  @media (max-width: 560px) {
    .bloco {
      grid-template-columns: 1fr;
    }
  }
</style>
