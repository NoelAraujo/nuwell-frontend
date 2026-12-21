<script lang="ts">
  import { tick } from 'svelte';
  import { idioma } from '../../state/idioma.svelte';
  import type { DadosCena3d } from '../../blocos/cena3d/modelo';
  import { itemOf } from '../../cenas3d/catalog/registro.js';
  import type { Alvo } from '../../cenas3d/motor/contrato';
  import type { MarcaMontagem } from '../../cenas3d/tipos';
  import { alternarNasPecas, editarMarca, editarPeca, rotuloDaMarca, rotulosDasPecas } from './edicao';
  import IconeSvg from './IconeSvg.svelte';
  import { ICONES } from './iconesEditor';
  import Cena3dMenuAdicionar from './Cena3dMenuAdicionar.svelte';
  import { uiCena3d as ui } from './ui.svelte';
  import Icon from '../../components/Icon.svelte';

  let {
    dados,
    atualizar,
    projeto,
  }: {
    dados: DadosCena3d;
    atualizar: (patch: Record<string, unknown>, unset?: string[]) => void;
    projeto: string;
  } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const montagem = $derived(ui.efetiva(dados));
  const rotulos = $derived(rotulosDasPecas(montagem?.pecas ?? [], (tipo) => itemOf({ fixture: tipo })?.name ?? tipo));
  const nomeDaPeca = (id: string) => rotulos.get(id) ?? id;
  const escolhida = (alvo: Alvo) =>
    ui.selecao.some((a) => a.tipo === alvo.tipo && (a.tipo === 'peca' ? a.id === (alvo as typeof a).id : a.indice === (alvo as typeof a).indice));
  const rotuloMarca = (m: MarcaMontagem) =>
    rotuloDaMarca(m, nomeDaPeca, [pt('Anotação', 'Note'), pt('Feixe', 'Beam'), pt('Fluxo', 'Flow')]);
  const iconeDaMarca = (m: MarcaMontagem) => (m.tipo === 'pin' ? ICONES.anotacao : m.tipo === 'feixe' ? ICONES.feixe : ICONES.fluxo);

  let raiz = $state<HTMLElement>();
  let campo = $state<HTMLInputElement>();

  function escolher(alvo: Alvo, evento: MouseEvent) {
    ui.escolher(alvo, evento.shiftKey);
    ui.gaveta = false;
  }

  function marcarPeca(id: string, campoDaPeca: 'oculta' | 'travada') {
    ui.editar(dados, atualizar, (m) => alternarNasPecas(m, [id], campoDaPeca));
  }

  function abrirMenu(evento: MouseEvent, alvo: Alvo) {
    evento.preventDefault();
    if (!escolhida(alvo)) ui.escolher(alvo);
    ui.menu = { x: evento.clientX, y: evento.clientY, alvos: [alvo] };
  }

  const chaveDaLinha = (alvo: Alvo) => (alvo.tipo === 'peca' ? `peca:${alvo.id}` : `marca:${alvo.indice}`);

  $effect(() => {
    if (!ui.renomeando) return;
    void tick().then(() => campo?.select());
  });

  function gravarNome(alvo: Alvo, texto: string) {
    ui.renomeando = '';
    const nome = texto.trim();
    if (alvo.tipo === 'peca') {
      const atual = montagem?.pecas.find((p) => p.id === alvo.id);
      const padrao = (atual && itemOf({ fixture: atual.peca })?.name) ?? '';
      if (atual && nome !== (atual.nome ?? padrao))
        ui.editar(dados, atualizar, (m) => editarPeca(m, alvo.id, { nome: nome && nome !== padrao ? nome : undefined }));
    } else if (nome) {
      ui.editar(dados, atualizar, (m) => editarMarca(m, alvo.indice, { texto: nome }));
    }
  }

  /** Setas sobem e descem entre as linhas; Home e End vão às pontas. */
  function navegar(evento: KeyboardEvent) {
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(evento.key)) return;
    if (!(evento.target instanceof HTMLElement) || !evento.target.matches('.cena3d-linha-nome')) return;
    const linhas = [...(raiz?.querySelectorAll<HTMLElement>('.cena3d-linha-nome') ?? [])];
    const atual = linhas.indexOf(evento.target);
    const destino = { ArrowUp: atual - 1, ArrowDown: atual + 1, Home: 0, End: linhas.length - 1 }[evento.key]!;
    evento.preventDefault();
    linhas[Math.min(Math.max(destino, 0), linhas.length - 1)]?.focus();
  }

  function aoTeclarNaLinha(evento: KeyboardEvent, alvo: Alvo) {
    if (evento.key !== 'F2') return;
    evento.preventDefault();
    evento.stopPropagation();
    ui.renomeando = chaveDaLinha(alvo);
  }
</script>

{#snippet linha(alvo: Alvo, rotulo: string, icone: string, oculta: boolean, travada: boolean)}
  {@const chave = chaveDaLinha(alvo)}
  <li class="cena3d-linha" class:escolhida={escolhida(alvo)} class:apagada={oculta}>
    {#if ui.renomeando === chave}
      <input
        bind:this={campo}
        class="cena3d-linha-campo"
        value={rotulo}
        maxlength={alvo.tipo === 'peca' ? 60 : 160}
        aria-label={pt('Novo nome', 'New name')}
        onblur={(ev) => gravarNome(alvo, ev.currentTarget.value)}
        onkeydown={(ev) => {
          ev.stopPropagation();
          if (ev.key === 'Enter') ev.currentTarget.blur();
          else if (ev.key === 'Escape') ui.renomeando = '';
        }}
      />
    {:else}
      <button
        type="button"
        class="cena3d-linha-nome"
        aria-pressed={escolhida(alvo)}
        title={pt('Clique escolhe · Shift soma · Duplo clique ou F2 renomeia', 'Click chooses · Shift adds · Double-click or F2 renames')}
        onclick={(ev) => escolher(alvo, ev)}
        ondblclick={() => (ui.renomeando = chave)}
        oncontextmenu={(ev) => abrirMenu(ev, alvo)}
        onkeydown={(ev) => { navegar(ev); aoTeclarNaLinha(ev, alvo); }}
      >
        <IconeSvg d={icone} tamanho={18} /><span>{rotulo}</span>
      </button>
    {/if}
    {#if alvo.tipo === 'peca'}
      <button
        type="button"
        class="cena3d-linha-botao"
        aria-pressed={oculta}
        aria-label={oculta ? pt(`Mostrar ${rotulo}`, `Show ${rotulo}`) : pt(`Ocultar ${rotulo}`, `Hide ${rotulo}`)}
        title={oculta ? pt('Mostrar', 'Show') : pt('Ocultar', 'Hide')}
        onclick={() => marcarPeca(alvo.id, 'oculta')}
      >
        <Icon name={oculta ? 'eye-off' : 'eye'} />
      </button>
      <button
        type="button"
        class="cena3d-linha-botao"
        class:ligado={travada}
        aria-pressed={travada}
        aria-label={travada ? pt(`Liberar ${rotulo}`, `Unlock ${rotulo}`) : pt(`Travar ${rotulo}`, `Lock ${rotulo}`)}
        title={travada ? pt('Liberar', 'Unlock') : pt('Travar', 'Lock')}
        onclick={() => marcarPeca(alvo.id, 'travada')}
      >
        <IconeSvg d={travada ? ICONES.cadeado : ICONES.cadeadoAberto} tamanho={16} />
      </button>
    {/if}
  </li>
{/snippet}

<nav
  bind:this={raiz}
  id="cena3d-na-cena"
  class="cena3d-na-cena"
  class:aberta={ui.gaveta}
  aria-label={pt('Na cena', 'In the scene')}
  data-cena3d-setas
>
  <header>
    <h3>{pt('Na cena', 'In the scene')}</h3>
    <Cena3dMenuAdicionar {dados} {atualizar} {projeto} />
  </header>
  <ul class="cena3d-lista">
    <li class="cena3d-linha" class:escolhida={ui.selecao.length === 0}>
      <button
        type="button"
        class="cena3d-linha-nome"
        onkeydown={navegar}
        aria-pressed={ui.selecao.length === 0}
        onclick={() => {
          ui.selecao = [];
          ui.gaveta = false;
        }}
      >
        <IconeSvg d={ICONES.camera} tamanho={18} /><span>{pt('Câmera e vista', 'Camera and view')}</span>
      </button>
    </li>
  </ul>

  <h4>{pt('Peças', 'Parts')} <span>{montagem?.pecas.length ?? 0}</span></h4>
  <ul class="cena3d-lista" aria-label={pt('Peças', 'Parts')}>
    {#each montagem?.pecas ?? [] as peca (peca.id)}
      {@render linha(
        { tipo: 'peca', id: peca.id },
        nomeDaPeca(peca.id),
        itemOf({ fixture: peca.peca })?.icon ?? ICONES.peca,
        !!peca.oculta,
        !!peca.travada,
      )}
    {:else}
      <li class="cena3d-vazio">{pt('Nenhuma peça ainda.', 'No parts yet.')}</li>
    {/each}
  </ul>

  {#if montagem?.marcas.length}
    <h4>{pt('Marcas', 'Marks')} <span>{montagem.marcas.length}</span></h4>
    <ul class="cena3d-lista" aria-label={pt('Marcas', 'Marks')}>
      {#each montagem.marcas as marca, indice (indice)}
        {@render linha({ tipo: 'marca', indice }, rotuloMarca(marca), iconeDaMarca(marca), false, false)}
      {/each}
    </ul>
  {/if}
</nav>

<style>
  .cena3d-na-cena {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    min-height: 0;
    padding: 12px 10px;
    overflow: auto;
    border-right: 1px solid var(--line-mid);
    background: var(--panel);
    scrollbar-width: thin;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }
  header h3 {
    margin: 0;
    font-size: 15px;
  }
  h4 {
    margin: 12px 4px 2px;
    color: var(--muted);
    font-size: 12px;
    font-weight: 600;
  }
  h4 span {
    font-weight: 400;
  }
  .cena3d-lista {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .cena3d-linha {
    display: flex;
    align-items: center;
    gap: 2px;
    border: 1px solid transparent;
    border-radius: 8px;
  }
  .cena3d-linha:hover {
    background: var(--surface-sunken);
  }
  .cena3d-linha.escolhida {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .cena3d-linha.apagada .cena3d-linha-nome {
    opacity: 0.5;
  }
  .cena3d-linha-nome,
  .cena3d-linha-botao {
    border: 0;
    background: transparent;
    min-height: 32px;
  }
  .cena3d-linha-nome {
    display: flex;
    flex: 1;
    gap: 8px;
    justify-content: flex-start;
    min-width: 0;
    padding: 2px 8px;
    border-radius: 7px;
    font-size: 13px;
    font-weight: 600;
    text-align: left;
  }
  .cena3d-linha-nome span {
    flex: 1;
    overflow: hidden;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .cena3d-linha.escolhida .cena3d-linha-nome {
    color: var(--accent);
  }
  .cena3d-linha-botao {
    flex: none;
    width: 28px;
    min-height: 28px;
    padding: 0;
    color: var(--muted);
    border-radius: 6px;
  }
  .cena3d-linha-botao:hover {
    color: var(--ink);
  }
  .cena3d-linha-botao.ligado {
    color: var(--accent);
  }
  .cena3d-linha-botao :global(svg) {
    width: 16px;
    height: 16px;
  }
  .cena3d-linha-campo {
    flex: 1;
    min-width: 0;
    min-height: 30px;
    margin: 1px;
    border: 1px solid var(--accent);
    border-radius: 6px;
  }
  .cena3d-vazio {
    padding: 6px 8px;
    color: var(--muted);
    font-size: 12.5px;
  }
  @container formas (max-width: 950px) {
    .cena3d-na-cena {
      position: absolute;
      z-index: var(--layer-editor);
      top: 0;
      bottom: 0;
      left: 0;
      width: min(280px, 86%);
      visibility: hidden;
      transform: translateX(-102%);
      transition:
        transform 160ms ease,
        visibility 160ms;
      box-shadow: 6px 0 24px #0003;
    }
    .cena3d-na-cena.aberta {
      visibility: visible;
      transform: none;
    }
  }
</style>
