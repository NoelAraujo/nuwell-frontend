<script lang="ts">
  import { tick } from 'svelte';
  import Icon from '../../components/Icon.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import type { DadosCena3d } from '../../blocos/cena3d/modelo';
  import { itemOf } from '../../cenas3d/catalog/registro.js';
  import type { Alvo } from '../../cenas3d/motor/contrato';
  import type { Comandos } from './comandos';
  import { rotuloDaMarca, rotulosDasPecas } from './edicao';
  import { uiCena3d as ui } from './ui.svelte';

  let { dados, comandos }: { dados: DadosCena3d; comandos: Comandos } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const MARGEM = 8;
  const MAXIMO_SOB_O_CURSOR = 8;

  let menu = $state<HTMLDivElement>();
  let posicao = $state({ x: 0, y: 0 });
  let aberto = $derived(ui.menu);

  const montagem = $derived(ui.efetiva(dados));
  const rotulos = $derived(rotulosDasPecas(montagem?.pecas ?? [], (tipo) => itemOf({ fixture: tipo })?.name ?? tipo));
  const escolhidas = $derived(montagem?.pecas.filter((p) => ui.pecas.includes(p.id)) ?? []);
  const nome = $derived(
    escolhidas.length > 1
      ? pt(`${escolhidas.length} peças`, `${escolhidas.length} parts`)
      : escolhidas[0]
        ? (rotulos.get(escolhidas[0].id) ?? '')
        : pt('marca', 'mark'),
  );
  const travadas = $derived(escolhidas.length > 0 && escolhidas.every((p) => p.travada));
  const ocultas = $derived(escolhidas.length > 0 && escolhidas.every((p) => p.oculta));

  function rotuloDoAlvo(alvo: Alvo): string {
    if (alvo.tipo === 'peca') return rotulos.get(alvo.id) ?? alvo.id;
    const marca = montagem?.marcas[alvo.indice];
    return marca
      ? rotuloDaMarca(marca, (id) => rotulos.get(id) ?? id, [pt('Anotação', 'Note'), pt('Feixe', 'Beam'), pt('Fluxo', 'Flow')])
      : '';
  }

  type Item = { id: string; rotulo: string; perigoso?: boolean };
  const itens = $derived.by((): Item[][] => {
    const grupo = (...ids: string[]) =>
      ids.filter((id) => comandos[id]?.vale()).map((id): Item => ({ id, rotulo: comandos[id]!.rotulo }));
    const rotular = (lista: Item[]) =>
      lista.map((item) => {
        if (item.id === 'duplicar') return { ...item, rotulo: pt(`Duplicar ${nome}`, `Duplicate ${nome}`) };
        if (item.id === 'travar') return { ...item, rotulo: travadas ? pt(`Liberar ${nome}`, `Unlock ${nome}`) : pt(`Travar ${nome}`, `Lock ${nome}`) };
        if (item.id === 'ocultar') return { ...item, rotulo: ocultas ? pt(`Mostrar ${nome}`, `Show ${nome}`) : pt(`Ocultar ${nome}`, `Hide ${nome}`) };
        if (item.id === 'centralizar') return { ...item, rotulo: escolhidas.length === 1 ? pt(`Centralizar em ${nome}`, `Center on ${nome}`) : pt('Centralizar a vista', 'Center the view') };
        if (item.id === 'excluir') return { ...item, rotulo: pt(`Excluir ${nome}`, `Delete ${nome}`), perigoso: true };
        return item;
      });
    return [
      grupo('desenhar', 'apoiar'),
      grupo('duplicar', 'copiar', 'colar'),
      grupo('travar', 'ocultar'),
      grupo('alinhar-x', 'alinhar-y', 'alinhar-altura', 'distribuir-x', 'distribuir-y', 'distribuir-altura'),
      grupo('centralizar'),
      grupo('excluir'),
    ]
      .map(rotular)
      .filter((g) => g.length);
  });

  const botoes = () => [...(menu?.querySelectorAll<HTMLButtonElement>('button:enabled') ?? [])];

  function fechar(devolverFoco = true) {
    ui.menu = null;
    if (devolverFoco) document.querySelector<HTMLElement>('dialog[open] .cena3d-canvas')?.focus({ preventScroll: true });
  }

  function executar(id: string) {
    fechar();
    comandos[id]?.executar();
  }

  $effect(() => {
    const atual = aberto;
    if (!atual) return;
    posicao = { x: atual.x, y: atual.y };
    void tick().then(() => {
      if (!menu) return;
      const { width, height } = menu.getBoundingClientRect();
      posicao = {
        x: Math.max(MARGEM, Math.min(atual.x, window.innerWidth - width - MARGEM)),
        y: Math.max(MARGEM, Math.min(atual.y, window.innerHeight - height - MARGEM)),
      };
      botoes()[0]?.focus({ preventScroll: true });
    });
    const fora = (evento: PointerEvent) => {
      if (menu && !menu.contains(evento.target as Node)) ui.menu = null;
    };
    const aoPerderFoco = () => (ui.menu = null);
    document.addEventListener('pointerdown', fora, true);
    window.addEventListener('blur', aoPerderFoco);
    return () => {
      document.removeEventListener('pointerdown', fora, true);
      window.removeEventListener('blur', aoPerderFoco);
    };
  });

  function teclar(evento: KeyboardEvent) {
    const lista = botoes();
    const i = lista.indexOf(document.activeElement as HTMLButtonElement);
    const proximo = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: lista.length - 1 }[evento.key];
    if (proximo !== undefined) {
      evento.preventDefault();
      lista[(proximo + lista.length) % lista.length]?.focus();
    } else if (evento.key === 'Tab') {
      evento.preventDefault();
      fechar();
    }
    evento.stopPropagation();
  }
</script>

{#if aberto}
  <div
    bind:this={menu}
    class="cena3d-menu"
    role="menu"
    tabindex="-1"
    aria-label={pt('Ações', 'Actions')}
    style:left="{posicao.x}px"
    style:top="{posicao.y}px"
    oncontextmenu={(ev) => ev.preventDefault()}
    onkeydown={teclar}
  >
    {#if aberto.alvos.length > 1}
      <small>{pt('Escolher aqui', 'Choose here')}</small>
      {#each aberto.alvos.slice(0, MAXIMO_SOB_O_CURSOR) as alvo, i (i)}
        <button
          type="button"
          role="menuitem"
          tabindex="-1"
          onclick={() => {
            fechar();
            ui.escolher(alvo);
          }}
        >
          <span>{rotuloDoAlvo(alvo)}</span>
        </button>
      {/each}
      <hr />
    {/if}
    {#each itens as grupo, g (g)}
      {#each grupo as item (item.id)}
        <button
          type="button"
          role="menuitem"
          tabindex="-1"
          class:perigo={item.perigoso}
          onclick={() => executar(item.id)}
        >
          <span>{item.rotulo}</span>
          {#if comandos[item.id]?.atalho}<kbd>{comandos[item.id]?.atalho}</kbd>{/if}
          {#if item.perigoso}<Icon name="trash" />{/if}
        </button>
      {/each}
      {#if g < itens.length - 1}<hr />{/if}
    {/each}
  </div>
{/if}

<style>
  .cena3d-menu {
    position: fixed;
    z-index: var(--layer-menu);
    display: flex;
    flex-direction: column;
    min-width: 220px;
    max-width: 320px;
    max-height: calc(100dvh - 16px);
    padding: 6px;
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--panel);
    box-shadow: 0 12px 32px #0003;
  }
  small {
    padding: 4px 8px;
    color: var(--muted);
    font-size: 11.5px;
  }
  hr {
    width: 100%;
    margin: 4px 0;
    border: 0;
    border-top: 1px solid var(--line);
  }
  button {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: flex-start;
    min-height: 30px;
    padding: 4px 10px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    font-size: 13px;
    text-align: left;
  }
  button span {
    flex: 1;
    text-align: left;
  }
  button:hover,
  button:focus-visible {
    background: var(--accent-soft);
  }
  button.perigo {
    color: var(--danger, #c9312c);
  }
  button :global(svg) {
    width: 14px;
    height: 14px;
  }
  kbd {
    color: var(--muted);
    font: inherit;
    font-size: 11.5px;
  }
</style>
