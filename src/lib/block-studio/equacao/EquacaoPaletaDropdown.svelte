<script lang="ts">
  import { tick } from 'svelte';
  import { t } from '../i18n';
  import {
    CATEGORIAS_PALETA,
    categoriaDaPaleta,
    separarInversao,
    type CategoriaPaleta,
    type OpcaoPaleta,
  } from './paletas';

  // Mesmo seletor do nuwell-frontend (paletteDropdown.ts): aba por categoria, faixa de cores como prévia e "Inverter",
  // que grava a chave com o sufixo `_reversed` (o motor de gráficos já entende esse sufixo).
  let {
    paletas,
    valor,
    rotulo,
    onchange,
  }: {
    paletas: OpcaoPaleta[];
    valor: string;
    rotulo: string;
    onchange: (chave: string) => void;
  } = $props();

  const separado = $derived(separarInversao(valor));
  const chave = $derived(separado.chave || paletas[0]?.key || '');
  const invertido = $derived(separado.invertido);
  const atual = $derived(paletas.find((item) => item.key === chave) ?? paletas[0]);
  let aberto = $state(false);
  let categoria = $state<CategoriaPaleta>('sequencial');
  let gatilho = $state<HTMLButtonElement>();
  let lista = $state<HTMLDivElement>();
  let esquerda = $state(0),
    topo = $state(0),
    largura = $state(0),
    paraCima = $state(false);

  const categoriasDisponiveis = $derived(
    CATEGORIAS_PALETA.filter((cat) => paletas.some((item) => categoriaDaPaleta(item.key) === cat)),
  );
  const visiveis = $derived(paletas.filter((item) => categoriaDaPaleta(item.key) === categoria));
  const faixa = (cores: string[]) => (invertido ? [...cores].reverse() : cores);
  const gravar = (proxima: string, inverter = invertido) => onchange(proxima + (inverter ? '_reversed' : ''));

  function posicionar() {
    if (!gatilho || !lista) return;
    const caixa = gatilho.getBoundingClientRect();
    const larguraPopover = Math.max(caixa.width, 260);
    const abaixo = window.innerHeight - caixa.bottom;
    paraCima = abaixo < 320 && caixa.top > abaixo;
    esquerda = Math.max(8, Math.min(caixa.left, window.innerWidth - larguraPopover - 8));
    largura = caixa.width;
    topo = paraCima ? Math.max(8, caixa.top - lista.offsetHeight - 4) : caixa.bottom + 4;
  }

  async function alternar() {
    aberto = !aberto;
    if (!aberto) return;
    categoria = categoriaDaPaleta(chave);
    await tick();
    posicionar();
  }

  $effect(() => {
    if (!aberto) return;
    void categoria;
    void tick().then(posicionar);
    const fora = (evento: PointerEvent) => {
      const alvo = evento.target as Node;
      if (!gatilho?.contains(alvo) && !lista?.contains(alvo)) aberto = false;
    };
    const tecla = (evento: KeyboardEvent) => {
      if (evento.key !== 'Escape') return;
      evento.stopPropagation();
      aberto = false;
      gatilho?.focus();
    };
    window.addEventListener('resize', posicionar);
    document.addEventListener('scroll', posicionar, true);
    document.addEventListener('pointerdown', fora, true);
    document.addEventListener('keydown', tecla, true);
    return () => {
      window.removeEventListener('resize', posicionar);
      document.removeEventListener('scroll', posicionar, true);
      document.removeEventListener('pointerdown', fora, true);
      document.removeEventListener('keydown', tecla, true);
    };
  });

  // Promove o popover para a camada de topo nativa (`popover="manual"` + `showPopover()`),
  // escapando tanto de `<dialog:modal>` quanto de `overflow: hidden` / `transform` em `JanelaFlutuante`.
  function montar(no: HTMLElement) {
    if (typeof no.showPopover === 'function') {
      try {
        no.showPopover();
        return {
          destroy() {
            try {
              if (no.matches(':popover-open')) no.hidePopover();
            } catch {
              // Ignora se o nó já saiu do DOM.
            }
          },
        };
      } catch {
        // Fallback para ambientes sem suporte a Popover API.
      }
    }
    const raiz =
      (gatilho?.closest('dialog:modal') as HTMLElement | null) ??
      (document.fullscreenElement as HTMLElement | null) ??
      document.body;
    raiz.appendChild(no);
    return {
      destroy() {
        no.remove();
      },
    };
  }
</script>

<div class="paleta">
  <span class="paleta-rotulo" id="paleta-rotulo">{rotulo}</span>
  <button
    bind:this={gatilho}
    type="button"
    class="paleta-gatilho"
    aria-haspopup="listbox"
    aria-expanded={aberto}
    aria-labelledby="paleta-rotulo"
    onclick={alternar}
  >
    {#if atual}<span class="paleta-faixa" aria-hidden="true">
        {#each faixa(atual.colors) as cor, indice (indice)}<i style:background={cor}></i>{/each}
      </span>{/if}
    <span class="paleta-nome">{atual?.label ?? ''}{invertido ? ` ${t('eq.heatmap.paletteInverted')}` : ''}</span>
    <svg
      class:aberto
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="m5 7.5 5 5 5-5" />
    </svg>
  </button>
</div>

{#if aberto}
  <div
    use:montar
    bind:this={lista}
    popover="manual"
    class="paleta-popover"
    class:para-cima={paraCima}
    style:left="{esquerda}px"
    style:top="{topo}px"
    style:width="{Math.max(largura, 260)}px"
  >
    <div class="paleta-cabecalho">
      <span>{t('eq.heatmap.paletteOrder')}</span>
      <label class="paleta-inverter">
        <span>{t('eq.heatmap.paletteInvert')}</span>
        <input
          type="checkbox"
          role="switch"
          checked={invertido}
          onchange={(evento) => gravar(chave, evento.currentTarget.checked)}
        />
      </label>
    </div>
    <div class="paleta-abas" role="tablist">
      {#each categoriasDisponiveis as item (item)}
        <button
          type="button"
          role="tab"
          class:ativa={item === categoria}
          aria-selected={item === categoria}
          onclick={() => (categoria = item)}
        >
          {t(`eq.heatmap.category.${item}`)}
        </button>
      {/each}
    </div>
    <div class="paleta-opcoes" role="listbox" aria-label={rotulo}>
      {#each visiveis as item (item.key)}
        <button
          type="button"
          role="option"
          class="paleta-opcao"
          class:escolhida={item.key === chave}
          aria-selected={item.key === chave}
          onclick={() => {
            gravar(item.key);
            aberto = false;
            gatilho?.focus();
          }}
        >
          <span class="paleta-faixa" aria-hidden="true">
            {#each faixa(item.colors) as cor, indice (indice)}<i style:background={cor}></i>{/each}
          </span>
          <span class="paleta-nome">{item.label}</span>
        </button>
      {/each}
    </div>
  </div>
{/if}

<style>
  .paleta {
    display: grid;
    gap: 6px;
    min-width: 0;
  }
  .paleta-rotulo {
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--muted);
  }
  .paleta-gatilho,
  .paleta-opcao,
  .paleta-abas button {
    font: inherit;
    color: var(--ink);
    cursor: pointer;
  }
  .paleta-gatilho {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 6px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    text-align: left;
  }
  .paleta-gatilho:hover,
  .paleta-gatilho[aria-expanded='true'] {
    border-color: var(--accent);
  }
  .paleta-gatilho:focus-visible,
  .paleta-opcao:focus-visible,
  .paleta-abas button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .paleta-gatilho svg {
    width: 14px;
    height: 14px;
    flex: none;
    color: var(--muted);
    transition: transform 0.15s;
  }
  .paleta-gatilho svg.aberto {
    transform: rotate(180deg);
  }
  .paleta-nome {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .paleta-faixa {
    display: inline-flex;
    flex: none;
    width: 48px;
    height: 14px;
    border-radius: 4px;
    overflow: hidden;
    border: 1px solid var(--line);
  }
  .paleta-faixa i {
    flex: 1;
    min-width: 0;
  }
  .paleta-popover {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 0;
    z-index: calc(var(--layer-window, 11000) + 100);
    box-sizing: border-box;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.18);
    overflow: hidden;
  }
  .paleta-cabecalho {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--line);
    font-size: var(--font-size-sm);
    font-weight: 700;
    color: var(--muted);
  }
  .paleta-inverter {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--ink);
    font-weight: 600;
    cursor: pointer;
  }
  .paleta-inverter input {
    accent-color: var(--accent);
    width: 16px;
    height: 16px;
  }
  .paleta-abas {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    border-bottom: 1px solid var(--line);
  }
  .paleta-abas button {
    padding: 8px 4px;
    border: 0;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--muted);
    font-weight: 600;
    font-size: var(--font-size-sm);
  }
  .paleta-abas button:hover {
    color: var(--ink);
    background: var(--selected);
  }
  .paleta-abas button.ativa {
    color: var(--accent);
    border-bottom-color: var(--accent);
    background: var(--selected);
  }
  .paleta-opcoes {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 4px;
    max-height: min(320px, 50vh);
    overflow-y: auto;
  }
  .paleta-opcao {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 6px 8px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    text-align: left;
  }
  .paleta-opcao:hover {
    background: var(--selected);
  }
  .paleta-opcao.escolhida {
    background: var(--selected);
    font-weight: 700;
    color: var(--accent);
  }
</style>
