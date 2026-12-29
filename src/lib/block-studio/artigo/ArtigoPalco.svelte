<script lang="ts">
  import { untrack } from 'svelte';
  import Artigo from '../../blocos/artigo/Artigo.svelte';
  import { urlImagemArtigo } from '../../blocos/artigo/arquivos';
  import {
    ordenarDestaquesArtigo,
    type AreaArtigo,
    type DadosArtigo,
    type PaginaArtigo,
  } from '../../blocos/artigo/modelo';
  import { idioma } from '../../state/idioma.svelte';
  import { sessaoEstudio } from '../sessao.svelte';
  import { MAX_DESTAQUES_ESTUDIO, novoIdArtigo } from './pdf';
  import { uiArtigo } from './ui.svelte';

  let {
    dados,
    projeto,
    atualizar,
  }: {
    dados: DadosArtigo;
    projeto: string;
    atualizar: (patch: Record<string, unknown>, unset?: string[]) => void;
  } = $props();

  const en = $derived(idioma.atual === 'en-US');

  $effect(() => {
    void sessaoEstudio.endereco;
    untrack(() => uiArtigo.reiniciar());
  });

  const destaquesOrdenados = $derived(ordenarDestaquesArtigo(dados.destaques));

  $effect(() => {
    if (uiArtigo.passoPreview > destaquesOrdenados.length) {
      uiArtigo.passoPreview = destaquesOrdenados.length;
    }
    if (uiArtigo.editandoDestaqueId && !dados.destaques.some((d) => d.id === uiArtigo.editandoDestaqueId)) {
      uiArtigo.editandoDestaqueId = null;
    }
    if (dados.paginas.length && !dados.paginas.some((p) => p.id === uiArtigo.paginaAtivaId)) {
      uiArtigo.paginaAtivaId = dados.paginas[0]!.id;
    }
  });

  const paginaAtiva = $derived.by<PaginaArtigo | null>(() => {
    if (!dados.paginas.length) return null;
    return dados.paginas.find((p) => p.id === uiArtigo.paginaAtivaId) ?? dados.paginas[0] ?? null;
  });

  const urlPagina = $derived.by(() => {
    if (!paginaAtiva?.imagem) return '';
    try {
      return urlImagemArtigo(paginaAtiva.imagem, projeto);
    } catch {
      return '';
    }
  });

  const destaquesNaPagina = $derived.by(() => {
    if (!paginaAtiva) return [];
    return destaquesOrdenados
      .map((destaque, indice) => ({ destaque, numero: indice + 1 }))
      .filter((item) => item.destaque.pagina === paginaAtiva.id);
  });

  const podeDesenhar = $derived(
    Boolean(paginaAtiva && urlPagina) &&
      (Boolean(uiArtigo.editandoDestaqueId) || dados.destaques.length < MAX_DESTAQUES_ESTUDIO),
  );

  let camadaEl = $state<HTMLDivElement | null>(null);
  let inicio = $state<{ x: number; y: number } | null>(null);
  let rascunhoArea = $state<AreaArtigo | null>(null);

  function pontoNormalizado(evento: PointerEvent): { x: number; y: number } | null {
    if (!camadaEl) return null;
    const rect = camadaEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (evento.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (evento.clientY - rect.top) / rect.height)),
    };
  }

  function arredondar(n: number): number {
    return Math.round(n * 10000) / 10000;
  }

  function iniciarSelecao(evento: PointerEvent) {
    if (evento.button !== 0 || !podeDesenhar) return;
    const ponto = pontoNormalizado(evento);
    if (!ponto) return;
    (evento.currentTarget as HTMLElement).setPointerCapture(evento.pointerId);
    inicio = ponto;
    rascunhoArea = { x: ponto.x, y: ponto.y, largura: 0, altura: 0 };
  }

  function moverSelecao(evento: PointerEvent) {
    if (!inicio) return;
    const ponto = pontoNormalizado(evento);
    if (!ponto) return;
    const x = Math.min(inicio.x, ponto.x);
    const y = Math.min(inicio.y, ponto.y);
    const largura = Math.abs(ponto.x - inicio.x);
    const altura = Math.abs(ponto.y - inicio.y);
    rascunhoArea = { x, y, largura, altura };
  }

  function finalizarSelecao(evento: PointerEvent) {
    if (!inicio) return;
    const areaBruta = rascunhoArea;
    inicio = null;
    rascunhoArea = null;
    try {
      (evento.currentTarget as HTMLElement).releasePointerCapture(evento.pointerId);
    } catch {
      // Ponteiro já liberado.
    }
    if (!areaBruta || !paginaAtiva || areaBruta.largura < 0.02 || areaBruta.altura < 0.02) return;

    const x = arredondar(Math.max(0, Math.min(0.98, areaBruta.x)));
    const y = arredondar(Math.max(0, Math.min(0.98, areaBruta.y)));
    const largura = arredondar(Math.min(1 - x, areaBruta.largura));
    const altura = arredondar(Math.min(1 - y, areaBruta.altura));
    if (largura <= 0 || altura <= 0) return;

    const area: AreaArtigo = { x, y, largura, altura };

    if (uiArtigo.editandoDestaqueId) {
      const alvoId = uiArtigo.editandoDestaqueId;
      const proximos = dados.destaques.map((d) => (d.id === alvoId ? { ...d, pagina: paginaAtiva.id, area } : d));
      uiArtigo.editandoDestaqueId = null;
      atualizar({ destaques: proximos });
      return;
    }

    if (dados.destaques.length >= MAX_DESTAQUES_ESTUDIO) return;
    const novo = {
      id: novoIdArtigo('dest'),
      pagina: paginaAtiva.id,
      ordem: dados.destaques.length + 1,
      area,
    };
    atualizar({ destaques: [...dados.destaques, novo] });
  }

  function removerDestaque(id: string) {
    const restantes = dados.destaques
      .filter((d) => d.id !== id)
      .map((d, idx) => ({ ...d, ordem: idx + 1 }));
    if (uiArtigo.editandoDestaqueId === id) uiArtigo.editandoDestaqueId = null;
    atualizar({
      destaques: restantes,
      passoInicial: Math.min(dados.passoInicial, restantes.length),
    });
  }

  const dica = $derived.by(() => {
    if (uiArtigo.passoPreview > 0) {
      return en
        ? `Previewing highlight ${uiArtigo.passoPreview} of ${destaquesOrdenados.length} (${dados.estilo}).`
        : `Prévia do destaque ${uiArtigo.passoPreview} de ${destaquesOrdenados.length} (${dados.estilo}).`;
    }
    if (!paginaAtiva) {
      return en ? 'Import a PDF or images on the right to start.' : 'Importe um PDF ou imagens ao lado para começar.';
    }
    if (uiArtigo.editandoDestaqueId) {
      return en
        ? 'Drag on the page to replace the selected highlight.'
        : 'Arraste na página para substituir o destaque selecionado.';
    }
    if (dados.destaques.length >= MAX_DESTAQUES_ESTUDIO) {
      return en
        ? `Maximum of ${MAX_DESTAQUES_ESTUDIO} highlights reached. Edit or remove one.`
        : `Limite de ${MAX_DESTAQUES_ESTUDIO} destaques atingido. Edite ou remova um destaque.`;
    }
    return en
      ? `Drag on the page to mark a highlight (${dados.destaques.length}/${MAX_DESTAQUES_ESTUDIO}).`
      : `Arraste na página para marcar um destaque (${dados.destaques.length}/${MAX_DESTAQUES_ESTUDIO}).`;
  });
</script>

<div class="artigo-estudio-palco">
  <div class="artigo-palco-barra">
    <div class="artigo-palco-passos" role="group" aria-label={en ? 'Highlight steps' : 'Passos do destaque'}>
      <button
        type="button"
        disabled={uiArtigo.passoPreview <= 0}
        onclick={() => (uiArtigo.passoPreview = Math.max(0, uiArtigo.passoPreview - 1))}
      >
        ← {en ? 'Back' : 'Voltar'}
      </button>
      <span class="artigo-palco-estado">
        {#if uiArtigo.passoPreview === 0}
          {en ? 'Overview · Edit areas' : 'Visão geral · Editar áreas'}
        {:else}
          {en
            ? `Highlight ${uiArtigo.passoPreview} / ${destaquesOrdenados.length}`
            : `Destaque ${uiArtigo.passoPreview} / ${destaquesOrdenados.length}`}
        {/if}
      </span>
      <button
        type="button"
        disabled={!destaquesOrdenados.length || uiArtigo.passoPreview >= destaquesOrdenados.length}
        onclick={() => (uiArtigo.passoPreview = Math.min(destaquesOrdenados.length, uiArtigo.passoPreview + 1))}
      >
        {en ? 'Next' : 'Avançar'} →
      </button>
    </div>

    <div class="artigo-palco-acoes">
      {#if dados.paginas.length > 0}
        {#if uiArtigo.passoPreview > 0 || uiArtigo.modoPreview}
          <button
            type="button"
            onclick={() => {
              uiArtigo.passoPreview = 0;
              uiArtigo.modoPreview = false;
            }}
          >
            {en ? 'Edit areas' : 'Editar áreas'}
          </button>
        {:else}
          <button type="button" onclick={() => (uiArtigo.modoPreview = true)}>
            {en ? 'Preview' : 'Prévia'}
          </button>
        {/if}
      {/if}
      {#if uiArtigo.editandoDestaqueId}
        <button type="button" onclick={() => (uiArtigo.editandoDestaqueId = null)}>
          {en ? 'Cancel replace' : 'Cancelar substituição'}
        </button>
      {/if}
    </div>
  </div>

  <div class="artigo-palco-area">
    {#if (uiArtigo.passoPreview > 0 || uiArtigo.modoPreview) && dados.paginas.length > 0}
      <div class="artigo-palco-previa">
        <Artigo {dados} {projeto} etapa={uiArtigo.passoPreview} />
      </div>
    {:else if !paginaAtiva || !urlPagina}
      <div class="artigo-palco-vazio">
        <strong>{dados.titulo || (en ? 'Article' : 'Artigo')}</strong>
        <p>{dica}</p>
      </div>
    {:else}
      <div class="artigo-palco-mesa" data-entorno={dados.entorno}>
        <div
          bind:this={camadaEl}
          class="artigo-selecao-camada"
          class:pode-desenhar={podeDesenhar}
          role="application"
          aria-label={en ? 'Page highlight selector' : 'Seletor de destaques da página'}
          onpointerdown={iniciarSelecao}
          onpointermove={moverSelecao}
          onpointerup={finalizarSelecao}
          onpointercancel={finalizarSelecao}
        >
          <img
            class="artigo-selecao-img"
            src={urlPagina}
            alt={paginaAtiva.rotulo || (en ? 'Article page' : 'Página do artigo')}
            draggable="false"
          />

          {#each destaquesNaPagina as item (item.destaque.id)}
            <div
              class="artigo-caixa-destaque"
              class:em-edicao={uiArtigo.editandoDestaqueId === item.destaque.id}
              style:left="{item.destaque.area.x * 100}%"
              style:top="{item.destaque.area.y * 100}%"
              style:width="{item.destaque.area.largura * 100}%"
              style:height="{item.destaque.area.altura * 100}%"
            >
              <button
                type="button"
                class="artigo-caixa-indice"
                title={en ? 'Replace area' : 'Substituir área'}
                onpointerdown={(e) => e.stopPropagation()}
                onclick={() => {
                  uiArtigo.editandoDestaqueId =
                    uiArtigo.editandoDestaqueId === item.destaque.id ? null : item.destaque.id;
                }}
              >
                {item.numero}
              </button>
              <button
                type="button"
                class="artigo-caixa-remover"
                aria-label={en ? 'Remove highlight' : 'Remover destaque'}
                title={en ? 'Remove highlight' : 'Remover destaque'}
                onpointerdown={(e) => e.stopPropagation()}
                onclick={() => removerDestaque(item.destaque.id)}
              >
                ×
              </button>
            </div>
          {/each}

          {#if rascunhoArea && rascunhoArea.largura > 0 && rascunhoArea.altura > 0}
            <div
              class="artigo-caixa-rascunho"
              style:left="{rascunhoArea.x * 100}%"
              style:top="{rascunhoArea.y * 100}%"
              style:width="{rascunhoArea.largura * 100}%"
              style:height="{rascunhoArea.altura * 100}%"
            ></div>
          {/if}
        </div>
      </div>
    {/if}
  </div>

  <p class="artigo-palco-dica">{dica}</p>
</div>

<style>
  .artigo-estudio-palco {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    gap: 10px;
    width: 100%;
    height: 100%;
    min-height: 420px;
  }

  .artigo-palco-barra {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .artigo-palco-passos,
  .artigo-palco-acoes {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .artigo-palco-estado {
    font-size: 12px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  .artigo-palco-area {
    position: relative;
    display: grid;
    place-items: center;
    min-height: 360px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--bg);
    overflow: hidden;
  }

  .artigo-palco-previa {
    width: 100%;
    height: 100%;
    min-height: 360px;
  }

  .artigo-palco-mesa {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    padding: 16px;
    box-sizing: border-box;
  }

  .artigo-selecao-camada {
    position: relative;
    display: inline-block;
    max-width: 100%;
    max-height: 100%;
    user-select: none;
    touch-action: none;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
  }

  .artigo-selecao-camada.pode-desenhar {
    cursor: crosshair;
  }

  .artigo-selecao-img {
    display: block;
    max-width: 100%;
    max-height: 460px;
    width: auto;
    height: auto;
    pointer-events: none;
  }

  .artigo-caixa-destaque {
    position: absolute;
    box-sizing: border-box;
    border: 2px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    border-radius: 4px;
  }

  .artigo-caixa-destaque.em-edicao {
    border-style: dashed;
    background: color-mix(in srgb, var(--accent) 28%, transparent);
  }

  .artigo-caixa-indice,
  .artigo-caixa-remover {
    position: absolute;
    top: -10px;
    min-width: 20px;
    min-height: 20px;
    height: 20px;
    padding: 0 5px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    line-height: 1;
  }

  .artigo-caixa-indice {
    left: -10px;
    background: var(--accent);
    color: #fff;
    border: 1px solid #fff;
  }

  .artigo-caixa-remover {
    right: -10px;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--line);
  }

  .artigo-caixa-rascunho {
    position: absolute;
    box-sizing: border-box;
    border: 2px dashed var(--accent);
    background: color-mix(in srgb, var(--accent) 20%, transparent);
    border-radius: 4px;
    pointer-events: none;
  }

  .artigo-palco-vazio {
    display: grid;
    gap: 6px;
    text-align: center;
    padding: 24px;
    color: var(--muted);
  }

  .artigo-palco-vazio strong {
    color: var(--ink);
    font-size: 15px;
  }

  .artigo-palco-vazio p,
  .artigo-palco-dica {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }
</style>
