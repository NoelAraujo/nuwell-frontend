<script lang="ts">
  import { untrack } from 'svelte';
  import { idioma } from '../../state/idioma.svelte';
  import type { DadosCena3d } from '../../blocos/cena3d/modelo';
  import { itemOf } from '../../cenas3d/catalog/registro.js';
  import type { ItemDesenho } from '../../cenas3d/tipos';
  import { urlDaImagem } from '../../deck/projetos';
  import { editarPeca, rotulosDasPecas } from './edicao';
  import Controles from './desenho/Controles.svelte';
  import { FERRAMENTAS, type Ferramenta } from './desenho/ferramentas';
  import Ferramentas from './desenho/Ferramentas.svelte';
  import Folha from './desenho/Folha.svelte';
  import { COR_PADRAO, MAXIMO_DE_ITENS, moverItem, redimensionarItem } from './desenho/gestos';
  import { duplicarItem, excluirItem, mudarItem, reordenarItem } from './desenho/itens';
  import { ehCamada } from './propriedades/operacoes';
  import { uiCena3d as ui } from './ui.svelte';

  type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;
  let {
    dados,
    atualizar,
    projeto = '',
  }: {
    dados: DadosCena3d;
    atualizar: Atualizar;
    /** Para mostrar a imagem da camada por baixo do desenho. */ projeto?: string;
  } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const PASSO = 1;
  const PASSO_GRANDE = 10;
  let ferramenta = $state<Ferramenta>('selecionar');
  let selecionado = $state(-1);
  let cor = $state(COR_PADRAO);
  let verOutras = $state(false);
  let aviso = $state('');

  const montagem = $derived(ui.efetiva(dados));
  const peca = $derived(montagem?.pecas.find((p) => p.id === ui.desenhando));
  const itens = $derived(peca?.desenho ?? []);
  const item = $derived(itens[selecionado]);
  const nome = $derived.by(() => {
    if (!montagem || !peca) return '';
    return rotulosDasPecas(montagem.pecas, (tipo) => itemOf({ fixture: tipo })?.name ?? tipo).get(peca.id) ?? '';
  });
  const outras = $derived(
    (montagem?.pecas ?? []).filter((p) => ehCamada(p) && p.id !== peca?.id && !p.oculta && p.desenho?.length),
  );
  const proporcao = $derived(Number(peca?.params?.proporcao ?? 100) || 100);
  const fundo = $derived.by(() => {
    if (!peca?.imagem || !projeto) return '';
    try {
      return urlDaImagem(projeto, peca.imagem);
    } catch {
      return '';
    }
  });

  // A camada some (desfazer, remover): a folha não tem mais o que mostrar.
  $effect(() => {
    if (montagem && !peca) untrack(() => (ui.desenhando = ''));
  });
  $effect(() => {
    void ui.desenhando;
    untrack(() => {
      selecionado = -1;
      ferramenta = 'selecionar';
    });
  });

  function gravar(novos: ItemDesenho[], indice: number, grupo = '') {
    const id = peca?.id;
    if (!id) return;
    ui.editar(dados, atualizar, (m) => editarPeca(m, id, { desenho: novos }), grupo);
    selecionado = indice;
  }

  function confirmar(novos: ItemDesenho[], indice: number) {
    gravar(novos, indice);
    if (ferramenta !== 'selecionar' && indice >= 0) ferramenta = 'selecionar';
  }

  function aoAviso(chave: string) {
    aviso =
      chave === 'limite'
        ? pt(`Cada camada guarda até ${MAXIMO_DE_ITENS} itens.`, `Each layer keeps up to ${MAXIMO_DE_ITENS} items.`)
        : chave;
    setTimeout(() => (aviso = ''), 5000);
  }

  function mudarCor(nova: string) {
    if (item) gravar(mudarItem(itens, selecionado, { cor: nova }), selecionado, `desenho-cor-${selecionado}`);
    else cor = nova;
  }
  function mudarCampo(campo: 'opacidade' | 'organico' | 'suave', valor: number) {
    if (!item) return;
    const final = campo === 'opacidade' && valor === 100 ? undefined : valor || undefined;
    gravar(mudarItem(itens, selecionado, { [campo]: final }), selecionado, `desenho-${campo}-${selecionado}`);
  }
  function acao(qual: 'duplicar' | 'excluir' | 'frente' | 'tras') {
    if (!item) return;
    const resultado =
      qual === 'duplicar'
        ? duplicarItem(itens, selecionado)
        : qual === 'excluir'
          ? excluirItem(itens, selecionado)
          : reordenarItem(itens, selecionado, qual);
    if (qual === 'duplicar' && resultado.itens === itens) return aoAviso('limite');
    gravar(resultado.itens, resultado.indice);
  }

  function nudge(e: KeyboardEvent) {
    const passo = e.shiftKey ? PASSO_GRANDE : PASSO;
    const [dx, dy] = { ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] }[
      e.key
    ]!;
    const novo = e.altKey
      ? redimensionarItem(item!, 'se', { x: item!.x + item!.w + dx, y: item!.y + item!.h + dy })
      : moverItem(item!, dx, dy);
    gravar(
      itens.map((outro, i) => (i === selecionado ? novo : outro)),
      selecionado,
      `desenho-teclas-${selecionado}`,
    );
  }

  function teclas(e: KeyboardEvent) {
    const alvo = e.target as HTMLElement;
    if (e.defaultPrevented || ui.folha || alvo.closest('input, textarea, select') || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape') {
      if (ferramenta !== 'selecionar') ferramenta = 'selecionar';
      else selecionado = -1;
    } else if (item && (e.key === 'Delete' || e.key === 'Backspace')) acao('excluir');
    else if (item && e.key.startsWith('Arrow') && !alvo.closest('button')) nudge(e);
    else if (item && e.key === ']') acao('frente');
    else if (item && e.key === '[') acao('tras');
    else {
      const f = FERRAMENTAS.find((x) => x.tecla.toLowerCase() === e.key.toLowerCase());
      if (!f) return;
      ferramenta = f.id;
      if (f.id !== 'selecionar') selecionado = -1;
    }
    e.preventDefault();
    e.stopPropagation();
  }
  function escolherFerramenta(f: Ferramenta) {
    ferramenta = f;
    if (f !== 'selecionar') selecionado = -1;
  }
</script>

<svelte:window onkeydown={teclas} />
<div class="c3d" data-desenho>
  <header class="topo">
    <span>{pt('Desenhando em', 'Drawing on')} <b>{nome}</b></span>
    {#if aviso}<small role="status">{aviso}</small>{/if}
    <button type="button" class="primary" onclick={() => (ui.desenhando = '')}>
      {pt('Voltar para 3D', 'Back to 3D')}
    </button>
  </header>
  <div class="ferr"><Ferramentas {ferramenta} aoEscolher={escolherFerramenta} /></div>
  <Folha
    {itens}
    {selecionado}
    {ferramenta}
    {cor}
    {proporcao}
    {fundo}
    fantasmas={verOutras ? outras.map((p) => p.desenho ?? []) : []}
    rotulo={pt(
      'Folha de desenho. Setas movem a forma escolhida; Alt com setas muda o tamanho; Delete exclui.',
      'Drawing sheet. Arrow keys move the chosen shape; Alt with arrows resizes; Delete removes it.',
    )}
    aoSelecionar={(i) => (selecionado = i)}
    aoConfirmar={confirmar}
    {aoAviso}
  />
  <aside class="lateral" aria-label={pt('Ajustes do desenho', 'Drawing settings')}>
    <Controles
      {item}
      {cor}
      bind:verOutras
      haOutras={outras.length > 0}
      aoCor={mudarCor}
      aoCampo={mudarCampo}
      aoAcao={acao}
    />
  </aside>
</div>

<style>
  .c3d {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) 232px;
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-areas:
      'topo topo topo'
      'ferr folha lateral';
    gap: 10px 14px;
    width: 100%;
    height: 100%;
    min-height: 0;
    padding: 10px 12px 12px;
    container-type: inline-size;
    color: var(--ink);
    background: var(--panel);
  }
  .topo {
    grid-area: topo;
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  .topo span {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .topo small {
    color: var(--muted);
  }
  .ferr {
    grid-area: ferr;
  }
  .c3d > :global(.folha-area) {
    grid-area: folha;
  }
  .lateral {
    grid-area: lateral;
    min-height: 0;
    overflow: auto;
    scrollbar-width: thin;
  }
  @container (max-width: 640px) {
    .c3d {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto auto minmax(180px, 1fr) auto;
      grid-template-areas:
        'topo'
        'ferr'
        'folha'
        'lateral';
      overflow: auto;
    }
    .lateral {
      overflow: visible;
    }
  }
</style>
