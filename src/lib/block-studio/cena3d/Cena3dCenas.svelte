<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from '../../components/Icon.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { normalizarTexto } from '../../blocos/tabela/dados';
  import type { DadosCena3d } from '../../blocos/cena3d/modelo';
  import { CENAS, NOMES_DAS_DISCIPLINAS } from '../../cenas3d/indice';
  import type { IdDisciplina } from '../../cenas3d/tipos';
  import Cena3dBusca from './Cena3dBusca.svelte';
  import IconeSvg from './IconeSvg.svelte';
  import { uiCena3d as ui } from './ui.svelte';

  let {
    dados,
    atualizar,
  }: { dados: DadosCena3d; atualizar: (patch: Record<string, unknown>, unset?: string[]) => void } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  let busca = $state('');
  let disciplina = $state<IdDisciplina | ''>('');
  let folha = $state<HTMLElement>();

  const emBranco = $derived(!dados.cena && !!dados.montagem);
  const grupos = $derived.by(() => {
    const termos = normalizarTexto(busca).split(/\s+/).filter(Boolean);
    return NOMES_DAS_DISCIPLINAS.filter((d) => !disciplina || d.id === disciplina)
      .map((d) => ({
        ...d,
        cenas: CENAS.filter((cena) => {
          const texto = normalizarTexto(`${cena.nome} ${cena.dica} ${d.nome} ${cena.etapas.join(' ')}`);
          return cena.disciplina === d.id && termos.every((termo) => texto.includes(termo));
        }),
      }))
      .filter((grupo) => grupo.cenas.length);
  });
  const temTrabalho = $derived(!!dados.montagem && dados.montagem.pecas.length > 0);

  function terminar(aviso: string) {
    ui.folha = '';
    ui.aviso = aviso;
  }

  async function comecarEmBranco() {
    const { montagemEmBranco } = await import('../../cenas3d/montagem');
    ui.etapa = 0;
    ui.trocar(dados, atualizar, { cena: '', etapa: 0, montagem: montagemEmBranco(pt('Vista 1', 'View 1')) });
    terminar(pt('Cena em branco. Ctrl Z desfaz a troca.', 'Blank scene. Ctrl Z undoes the change.'));
  }

  function trocar(id: string) {
    if (id === dados.cena && !dados.montagem) {
      ui.folha = '';
      return;
    }
    ui.etapa = 0;
    ui.trocar(dados, atualizar, { cena: id, etapa: 0 });
    terminar(pt('Cena trocada. Ctrl Z desfaz a troca.', 'Scene changed. Ctrl Z undoes the change.'));
  }

  onMount(() => folha?.querySelector<HTMLInputElement>('input[type="search"]')?.focus());
</script>

<div bind:this={folha} class="cena3d-folha" role="dialog" aria-label={pt('Cenas', 'Scenes')}>
  <header>
    <div>
      <h3>{pt('Cenas', 'Scenes')}</h3>
      <p>
        {pt('Comece do zero ou parta de um exemplo pronto.', 'Start from scratch or from a ready-made example.')}
      </p>
    </div>
    <button type="button" class="quiet" aria-label={pt('Fechar', 'Close')} onclick={() => (ui.folha = '')}>
      <Icon name="close" />
    </button>
  </header>

  <div class="cena3d-folha-corpo">
    <button type="button" class="cena3d-em-branco" aria-pressed={emBranco} onclick={comecarEmBranco}>
      <span class="cena3d-em-branco-icone"><Icon name="plus" /></span>
      <span>
        <strong>{pt('Em branco', 'Blank')}</strong>
        <small>
          {pt(
            'Uma mesa vazia: adicione formas, mova, gire e crie as etapas.',
            'An empty stage: add shapes, move and turn them, and build the steps.',
          )}
        </small>
      </span>
    </button>

    <div class="cena3d-filtros">
      <Cena3dBusca bind:valor={busca} rotulo={pt('Buscar cena ou assunto', 'Search scenes or topics')} />
      <div class="cena3d-disciplinas" role="group" aria-label={pt('Disciplina', 'Subject')}>
        <button type="button" aria-pressed={!disciplina} onclick={() => (disciplina = '')}>
          {pt('Todas', 'All')}
        </button>
        {#each NOMES_DAS_DISCIPLINAS as d (d.id)}
          <button type="button" aria-pressed={disciplina === d.id} onclick={() => (disciplina = d.id)}>
            <IconeSvg d={d.icone} tamanho={14} />{d.nome}
          </button>
        {/each}
      </div>
    </div>

    {#if temTrabalho}
      <p class="cena3d-nota">
        {pt(
          'O que está no palco será substituído. Dá para desfazer logo depois.',
          'What is on the stage will be replaced. You can undo right afterwards.',
        )}
      </p>
    {/if}

    {#each grupos as grupo (grupo.id)}
      <section class="cena3d-grupo" aria-label={grupo.nome}>
        <h4>{grupo.nome} <span>{grupo.cenas.length}</span></h4>
        <div class="cena3d-cartoes">
          {#each grupo.cenas as cena (cena.id)}
            <button
              type="button"
              class="cena3d-miniatura"
              aria-pressed={cena.id === dados.cena && !dados.montagem}
              onclick={() => trocar(cena.id)}
            >
              <span class="cena3d-poster">
                <img
                  src={`${import.meta.env.BASE_URL}cenas3d/${cena.id}.webp`}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  onerror={(e) => e.currentTarget.remove()}
                />
              </span>
              <strong>{cena.nome}</strong>
              <small>{cena.dica}</small>
              <small class="cena3d-etapas-total">
                {pt(`${cena.etapas.length} etapas`, `${cena.etapas.length} steps`)}
              </small>
            </button>
          {/each}
        </div>
      </section>
    {:else}
      <p class="cena3d-nota">{pt('Nenhuma cena encontrada.', 'No scenes found.')}</p>
    {/each}
  </div>
</div>

<style>
  .cena3d-folha {
    position: absolute;
    inset: 0;
    z-index: var(--layer-menu-inline);
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--panel);
  }
  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 18px 8px;
  }
  header h3 {
    margin: 0;
    font-size: 17px;
  }
  header p {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 12.5px;
  }
  header button {
    width: 32px;
    padding: 0;
    border-color: transparent;
  }
  .cena3d-folha-corpo {
    display: grid;
    flex: 1;
    align-content: start;
    gap: 14px;
    min-height: 0;
    padding: 6px 18px 18px;
    overflow: auto;
  }
  .cena3d-em-branco {
    display: flex;
    gap: 14px;
    align-items: center;
    justify-content: flex-start;
    min-height: 88px;
    padding: 14px 18px;
    border: 1.5px dashed var(--line-strong);
    border-radius: 12px;
    text-align: left;
    background: var(--surface-sunken);
  }
  .cena3d-em-branco:hover,
  .cena3d-em-branco[aria-pressed='true'] {
    border-color: var(--accent);
  }
  .cena3d-em-branco span:last-child {
    display: grid;
    gap: 2px;
    text-align: left;
  }
  .cena3d-em-branco strong {
    font-size: 15px;
  }
  .cena3d-em-branco small {
    color: var(--muted);
    font-size: 12.5px;
  }
  .cena3d-em-branco-icone {
    display: grid;
    flex: none;
    place-items: center;
    width: 48px;
    height: 48px;
    border-radius: 12px;
    color: var(--ink-inverse, #fff);
    background: var(--accent);
  }
  .cena3d-em-branco-icone :global(svg) {
    width: 24px;
    height: 24px;
  }
  .cena3d-filtros {
    display: grid;
    gap: 8px;
  }
  .cena3d-disciplinas {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .cena3d-disciplinas button {
    gap: 6px;
    min-height: 28px;
    padding: 2px 10px;
    border-radius: 999px;
    font-size: 12.5px;
  }
  .cena3d-disciplinas button[aria-pressed='true'] {
    color: var(--accent);
    border-color: var(--accent);
    background: var(--accent-soft);
    font-weight: 600;
  }
  .cena3d-nota {
    margin: 0;
    color: var(--muted);
    font-size: 12.5px;
  }
  .cena3d-grupo {
    display: grid;
    gap: 8px;
  }
  .cena3d-grupo h4 {
    margin: 0;
    font-size: 13px;
  }
  .cena3d-grupo h4 span {
    color: var(--muted);
    font-weight: 400;
  }
  .cena3d-cartoes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
    gap: 10px;
  }
  .cena3d-miniatura {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-start;
    gap: 4px;
    min-height: 0;
    padding: 6px;
    text-align: left;
    border-radius: 8px;
  }
  .cena3d-miniatura[aria-pressed='true'] {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }
  .cena3d-poster {
    display: block;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border-radius: 6px;
    background: var(--surface-sunken);
  }
  .cena3d-poster img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .cena3d-miniatura strong {
    font-size: 12.5px;
    line-height: 1.25;
  }
  .cena3d-miniatura small {
    color: var(--muted);
    font-size: 11.5px;
    line-height: 1.3;
  }
  .cena3d-etapas-total {
    font-variant-numeric: tabular-nums;
  }
</style>
