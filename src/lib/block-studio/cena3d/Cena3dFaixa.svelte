<script lang="ts">
  import { tick } from 'svelte';
  import Icon from '../../components/Icon.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import type { DadosCena3d } from '../../blocos/cena3d/modelo';
  import { adicionarEtapa, duplicarEtapa, mudarEtapa, moverEtapa, removerEtapa } from './edicao';
  import { uiCena3d as ui } from './ui.svelte';

  let {
    dados,
    atualizar,
    reproducao = $bindable(),
  }: {
    dados: DadosCena3d;
    reproducao: 'parada' | 'tocando' | 'pausada';
    atualizar: (patch: Record<string, unknown>, unset?: string[]) => void;
  } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const montagem = $derived(ui.efetiva(dados));
  const total = $derived(montagem?.etapas.length ?? 0);
  const indice = $derived(Math.min(ui.etapa, Math.max(0, total - 1)));
  let renomeando = $state(-1);
  let campo = $state<HTMLInputElement>();

  const acao = $derived(
    reproducao === 'tocando'
      ? pt('Pausar', 'Pause')
      : reproducao === 'pausada'
        ? pt('Continuar', 'Resume')
        : pt('Reproduzir', 'Play'),
  );

  function alternarReproducao() {
    if (reproducao === 'tocando') {
      reproducao = 'pausada';
      return;
    }
    if (reproducao === 'parada') ui.etapa = 0;
    reproducao = 'tocando';
  }

  async function renomear(i: number) {
    reproducao = 'parada';
    ui.etapa = i;
    renomeando = i;
    await tick();
    campo?.select();
  }

  function gravarNome(i: number, texto: string) {
    renomeando = -1;
    const nome = texto.trim();
    const atual = montagem?.etapas[i]?.nome;
    if (nome && nome !== atual) ui.editar(dados, atualizar, (m) => mudarEtapa(m, i, { nome }));
  }

  function adicionar() {
    if (!montagem) return;
    const vista = ui.motor?.vista() ?? montagem.etapas.at(-1)!.vista;
    ui.editarEtapas(
      dados,
      atualizar,
      adicionarEtapa(montagem, pt(`Etapa ${total + 1}`, `Step ${total + 1}`), vista),
      total,
    );
  }

  const duplicar = () => montagem && ui.editarEtapas(dados, atualizar, duplicarEtapa(montagem, indice), indice + 1);
  const mover = (delta: -1 | 1) =>
    montagem && ui.editarEtapas(dados, atualizar, moverEtapa(montagem, indice, delta), indice + delta);
  function remover() {
    if (!montagem) return;
    const resultado = removerEtapa(montagem, indice);
    ui.editarEtapas(dados, atualizar, resultado, resultado.mapa(indice));
  }

  function aoTeclar(evento: KeyboardEvent, i: number) {
    if (evento.key === 'F2') {
      evento.preventDefault();
      void renomear(i);
    }
  }
</script>

<div class="cena3d-faixa" role="group" aria-label={pt('Etapas', 'Steps')}>
  <button type="button" title={acao} aria-label={acao} disabled={!ui.motor || total < 2} onclick={alternarReproducao}>
    {#if reproducao === 'tocando'}
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
    {:else}
      <Icon name="play" />
    {/if}
    <span>{acao}</span>
  </button>
  <ol class="cena3d-passos">
    {#each montagem?.etapas ?? [] as etapa, i (i)}
      <li class="cena3d-passo" class:ativo={i === indice}>
        {#if renomeando === i}
          <input
            bind:this={campo}
            class="cena3d-nome-etapa"
            value={etapa.nome}
            maxlength="60"
            aria-label={pt(`Nome da etapa ${i + 1}`, `Name of step ${i + 1}`)}
            onblur={(ev) => gravarNome(i, ev.currentTarget.value)}
            onkeydown={(ev) => {
              if (ev.key === 'Enter') ev.currentTarget.blur();
              else if (ev.key === 'Escape') {
                ev.stopPropagation();
                renomeando = -1;
              }
            }}
          />
        {:else}
          <button
            type="button"
            aria-pressed={i === indice}
            aria-label={pt(`Mostrar a etapa ${i + 1}`, `Show step ${i + 1}`)}
            title={pt('Duplo clique ou F2 renomeia', 'Double-click or F2 renames')}
            onclick={() => {
              reproducao = 'parada';
              ui.etapa = i;
            }}
            ondblclick={() => renomear(i)}
            onkeydown={(ev) => aoTeclar(ev, i)}
          >
            <b>{i + 1}</b><span>{etapa.nome}</span>
          </button>
        {/if}
      </li>
    {/each}
  </ol>
  <div class="cena3d-faixa-acoes">
    <button type="button" class="cena3d-adicionar" disabled={!montagem} onclick={adicionar}>
      <Icon name="plus" />{pt('Etapa', 'Step')}
    </button>
    <button
      type="button"
      class="quiet"
      title={pt('Mover para trás', 'Move earlier')}
      aria-label={pt('Mover a etapa para trás', 'Move step earlier')}
      disabled={indice === 0 || !montagem}
      onclick={() => mover(-1)}
    >
      <Icon name="chevron-left" />
    </button>
    <button
      type="button"
      class="quiet"
      title={pt('Mover para frente', 'Move later')}
      aria-label={pt('Mover a etapa para frente', 'Move step later')}
      disabled={indice >= total - 1 || !montagem}
      onclick={() => mover(1)}
    >
      <Icon name="chevron-right" />
    </button>
    <button
      type="button"
      class="quiet"
      title={pt('Duplicar etapa', 'Duplicate step')}
      aria-label={pt('Duplicar etapa', 'Duplicate step')}
      disabled={!montagem}
      onclick={duplicar}
    >
      <Icon name="copy" />
    </button>
    <button
      type="button"
      class="quiet"
      title={pt('Remover etapa', 'Remove step')}
      aria-label={pt('Remover etapa', 'Remove step')}
      disabled={total < 2}
      onclick={remover}
    >
      <Icon name="trash" />
    </button>
  </div>
</div>

<style>
  .cena3d-faixa {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 52px;
    padding: 8px 12px;
    border-top: 1px solid var(--line);
    background: var(--panel);
  }
  .cena3d-faixa > button {
    gap: 6px;
    padding: 0 10px;
    font-size: 13px;
  }
  @container formas (max-width: 1150px) {
    .cena3d-faixa > button span {
      display: none;
    }
  }
  .cena3d-passos {
    display: flex;
    flex: 1;
    gap: 6px;
    min-width: 0;
    margin: 0;
    padding: 0;
    overflow-x: auto;
    list-style: none;
    scrollbar-width: thin;
  }
  .cena3d-passo {
    flex: none;
  }
  .cena3d-passo button,
  .cena3d-nome-etapa {
    min-height: 32px;
    padding: 2px 12px;
    border-radius: 8px;
    font-size: 12.5px;
    white-space: nowrap;
  }
  .cena3d-passo button {
    display: flex;
    justify-content: flex-start;
    text-align: left;
    gap: 6px;
  }
  .cena3d-passo button[aria-pressed='true'] {
    color: var(--accent);
    border-color: var(--accent);
    background: var(--accent-soft);
    font-weight: 600;
  }
  .cena3d-passo span {
    flex: 1;
    text-align: left;
  }
  .cena3d-passo b {
    font-variant-numeric: tabular-nums;
  }
  .cena3d-nome-etapa {
    width: 160px;
    border: 1px solid var(--accent);
  }
  .cena3d-faixa-acoes {
    display: flex;
    flex: none;
    align-items: center;
    gap: 2px;
  }
  .cena3d-faixa-acoes button {
    min-height: 32px;
    padding: 0 8px;
    border-radius: 8px;
    font-size: 12.5px;
    font-weight: 600;
    gap: 4px;
  }
  .cena3d-faixa-acoes button.quiet {
    width: 32px;
    padding: 0;
    border-color: transparent;
  }
  .cena3d-faixa :global(svg) {
    width: 16px;
    height: 16px;
  }
</style>
