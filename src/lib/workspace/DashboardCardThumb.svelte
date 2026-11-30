<script lang="ts" module>
  import type { Slide } from '../types';

  interface CapaEmCache {
    slide: Slide | null;
    equationNumbers: ReadonlyMap<string, number>;
    figureNumbers: ReadonlyMap<string, number>;
  }

  const MAX_CACHE = 80;
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- cache de miniaturas, sem leitura reativa.
  const capaCache = new Map<string, CapaEmCache>();
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- cache de promessas em andamento, sem leitura reativa.
  const emAndamento = new Map<string, Promise<CapaEmCache>>();

  function salvarCache(chave: string, valor: CapaEmCache) {
    if (capaCache.size >= MAX_CACHE) {
      const primeira = capaCache.keys().next().value;
      if (primeira !== undefined) capaCache.delete(primeira);
    }
    capaCache.set(chave, valor);
  }
</script>

<script lang="ts">
  import DeckSlide from '../components/DeckSlide.svelte';
  import { numerarFiguras } from '../deck/figuras';
  import { abrir } from '../deck/ndjson';
  import { numerarEquacoes } from '../math/equationNumbering';
  import { lerProjeto } from '../projetos/api';

  interface Props {
    id: string;
    revisao: string;
    titulo: string;
    projetoNome: string;
    pt: boolean;
    onedit: () => void;
    onpresent: () => void;
  }

  let { id, revisao, titulo, projetoNome, pt, onedit, onpresent }: Props = $props();

  let hostEl = $state<HTMLDivElement | null>(null);
  let visivel = $state(false);
  let capa = $state<CapaEmCache | null>(null);

  const chave = $derived(`${id}:${revisao}`);

  $effect(() => {
    const el = hostEl;
    if (!el || visivel) return;
    if (typeof IntersectionObserver === 'undefined') {
      visivel = true;
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          visivel = true;
          observer.disconnect();
        }
      },
      { rootMargin: '220px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  });

  $effect(() => {
    const k = chave;
    const cached = capaCache.get(k);
    if (cached) {
      capa = cached;
      return;
    }
    if (!visivel || !id) return;

    let cancelado = false;
    let promessa = emAndamento.get(k);
    if (!promessa) {
      const novaPromessa: Promise<CapaEmCache> = lerProjeto(id)
        .then((disk): CapaEmCache => {
          if (!disk?.texto) {
            return { slide: null, equationNumbers: new Map(), figureNumbers: new Map() };
          }
          const parsed = abrir(disk.texto);
          if (!parsed.ok || parsed.deck.slides.length === 0) {
            return { slide: null, equationNumbers: new Map(), figureNumbers: new Map() };
          }
          const slides = parsed.deck.slides;
          return {
            slide: slides[0] ?? null,
            equationNumbers: numerarEquacoes(slides),
            figureNumbers: numerarFiguras(slides),
          };
        })
        .catch((): CapaEmCache => ({ slide: null, equationNumbers: new Map(), figureNumbers: new Map() }))
        .then((res) => {
          salvarCache(k, res);
          emAndamento.delete(k);
          return res;
        });
      emAndamento.set(k, novaPromessa);
      promessa = novaPromessa;
    }

    void promessa.then((res) => {
      if (!cancelado) capa = res;
    });

    return () => {
      cancelado = true;
    };
  });
</script>

<div class="dash-thumb-wrap" class:has-slide-preview={Boolean(capa?.slide)} bind:this={hostEl}>
  {#if capa?.slide}
    <div class="dash-thumb-slide" aria-hidden="true">
      <DeckSlide
        projeto={id}
        slide={capa.slide}
        equationNumbers={capa.equationNumbers}
        figureNumbers={capa.figureNumbers}
        imageLoading="lazy"
        showLabels={false}
      />
    </div>
  {:else}
    <div>
      <div class="dash-mini-chrome"><span>{projetoNome}</span><span>01</span></div>
      <div class="dash-mini-title">{titulo}</div>
    </div>
    <div class="dash-mini-lines"><i></i><i></i><i></i></div>
  {/if}

  <div class="dash-thumb-overlay">
    <button
      type="button"
      class="dash-thumb-action"
      title={pt ? 'Editar apresentação' : 'Edit presentation'}
      aria-label={pt ? `Editar ${titulo}` : `Edit ${titulo}`}
      onclick={(e) => {
        e.stopPropagation();
        onedit();
      }}
    >
      <svg class="dash-ico" viewBox="0 0 24 24">
        <path d="m15 5 4 4M4 20l4.5-1 11-11a2.12 2.12 0 0 0-4-4l-11 11L4 20Z" />
      </svg>
    </button>
    <button
      type="button"
      class="dash-thumb-action primary"
      title={pt ? 'Apresentar em tela cheia' : 'Present fullscreen'}
      aria-label={pt ? `Apresentar ${titulo} em tela cheia` : `Present ${titulo} fullscreen`}
      onclick={(e) => {
        e.stopPropagation();
        onpresent();
      }}
    >
      <svg class="dash-ico" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="m8 5 11 7-11 7Z" /></svg>
    </button>
  </div>
</div>
