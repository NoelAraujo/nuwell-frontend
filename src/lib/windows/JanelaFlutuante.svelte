<script lang="ts">
  /**
   * A casca de uma janela flutuante: título, alça de arrastar, pino de
   * redimensionar, foco e a memória de posição/tamanho.
   *
   * Ela NÃO decide o que abre nem o que aparece dentro: recebe uma
   * `JanelaControlada` (criada por `janela(id, opcoes)` em `janelas.svelte.ts`) e
   * um trecho de conteúdo. A aba ativa, se houver, mora na `visao` da memória e é
   * lida pelo componente de dentro.
   *
   * Portada do `FloatingWindow.svelte` do teste-UI-slides (mesma alça, mesmo pino,
   * mesma responsividade por container), com duas diferenças que este projeto
   * pede: a geometria é lembrada (`retangulo.ts` + `memoria.ts`) e o foco de volta
   * só é devolvido se nenhuma outra janela tomou o lugar.
   *
   * Regras de camada/profundidade em `docs/CAMADAS.md`; o contrato da memória em
   * `docs/JANELAS.md`.
   */
  import type { Snippet } from 'svelte';
  import { untrack } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import './janelas.css';
  import { ehJanelaDeCima, janelasAbertas, type JanelaControlada } from './janelas.svelte';
  import { encaixar, type Retangulo, type Viewport } from './retangulo';

  interface Props {
    memoria: JanelaControlada;
    titulo: string;
    children: Snippet;
    /** Classe extra no `<dialog>` (o contrato visual da janela). */
    className?: string;
    rotuloFechar?: string;
    /** Exibe alças nas 4 bordas e nos 4 cantos. */
    redimensionarPorBordas?: boolean;
    /** Foco ao abrir. Sem ele, o primeiro `[data-foco-inicial]` do conteúdo. */
    aoAbrir?: (elemento: HTMLDialogElement) => void;
    /** Ações no cabeçalho, antes do botão de fechar (padrão dos overlays: zoom etc.). */
    acoes?: Snippet;
  }

  let {
    memoria,
    titulo,
    children,
    className = '',
    rotuloFechar,
    redimensionarPorBordas = false,
    aoAbrir,
    acoes,
  }: Props = $props();

  type Borda = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'se' | 'sw';
  const BORDAS: Borda[] = ['n', 's', 'e', 'w', 'nw', 'ne', 'se', 'sw'];
  const nomeBorda: Record<Borda, string> = {
    n: 'superior',
    s: 'inferior',
    e: 'direita',
    w: 'esquerda',
    nw: 'canto superior esquerdo',
    ne: 'canto superior direito',
    se: 'canto inferior direito',
    sw: 'canto inferior esquerdo',
  };

  /** Opções da janela: configuração estática, lida uma vez (não é para reagir a ela). */
  const opcoes = untrack(() => memoria.opcoes);

  let elemento = $state<HTMLDialogElement | null>(null);
  /**
   * Geometria em tela, semeada da memória UMA vez: daí em diante quem manda é o
   * gesto (arrasto/redimensionamento), e a memória é atualizada no fim dele. Pode
   * estar encaixada pelo viewport sem virar preferência gravada.
   */
  let retangulo = $state<Retangulo>(untrack(() => memoria.retanguloPara(viewport())));
  let focoDeRetorno: HTMLElement | null = null;

  let gesto: {
    tipo: 'arrasto' | 'redimensionamento';
    borda?: Borda;
    pointerId: number;
    x: number;
    y: number;
    base: Retangulo;
  } | null = null;

  function viewport(): Viewport {
    return { largura: window.innerWidth, altura: window.innerHeight };
  }

  function focarAoAbrir() {
    const alvo = elemento;
    if (!alvo?.open) return;
    if (aoAbrir) {
      // Callback do chamador: um erro dele não derruba a janela nem o efeito reativo.
      try {
        aoAbrir(alvo);
      } catch (erro) {
        console.warn('[nuwell:janela] Falha no aoAbrir da janela:', erro);
      }
      return;
    }
    alvo.querySelector<HTMLElement>('[data-foco-inicial]')?.focus({ preventScroll: true });
  }

  /** Abre ou fecha o `<dialog>` de verdade quando a memória muda. */
  $effect(() => {
    const alvo = elemento;
    if (!alvo) return;
    if (memoria.aberta && !alvo.open) {
      retangulo = encaixar(retangulo, viewport(), memoria.minima);
      focoDeRetorno = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      try {
        if (opcoes.modal) alvo.showModal();
        else alvo.show();
      } catch {
        // `showModal` lança `InvalidStateError` se a janela saiu do DOM (desmontagem em curso).
      }
      queueMicrotask(focarAoAbrir);
    } else if (!memoria.aberta && alvo.open) {
      alvo.close();
    }
  });

  /** Esc é da janela de cima; com modal aberto o `cancel` nativo resolve. */
  $effect(() => {
    if (!memoria.aberta || opcoes.modal) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key !== 'Escape' || evento.defaultPrevented) return;
      if (document.querySelector('dialog:modal')) return;
      if (!ehJanelaDeCima(memoria.id)) return;
      evento.preventDefault();
      memoria.fechar();
    };
    document.addEventListener('keydown', aoTeclar, true);
    return () => document.removeEventListener('keydown', aoTeclar, true);
  });

  /** O viewport mudou: a janela encolhe até caber, sem tocar na preferência gravada. */
  $effect(() => {
    if (!memoria.aberta) return;
    const aoMudarViewport = () => {
      retangulo = encaixar(retangulo, viewport(), memoria.minima);
    };
    window.addEventListener('resize', aoMudarViewport);
    return () => window.removeEventListener('resize', aoMudarViewport);
  });

  function aoFechar() {
    // Fechou por fora (Esc nativo, `close()` de outro lugar): a memória é a verdade.
    memoria.fechar();
    const alvo = focoDeRetorno;
    focoDeRetorno = null;
    if (!alvo?.isConnected) return;
    if (janelasAbertas().length > 0) return; // outra janela assumiu: não rouba o foco dela
    queueMicrotask(() => {
      if (alvo.isConnected) alvo.focus({ preventScroll: true });
    });
  }

  function cancelar(evento: Event) {
    evento.preventDefault();
    memoria.fechar();
  }

  function iniciarGesto(evento: PointerEvent, tipo: 'arrasto' | 'redimensionamento', borda?: Borda) {
    if (evento.button !== 0) return;
    if (
      tipo === 'arrasto' &&
      evento.target instanceof Element &&
      evento.target.closest('button, a, input, select, textarea, [data-janela-sem-arrasto]')
    )
      return;
    evento.preventDefault();
    try {
      (evento.currentTarget as HTMLElement).setPointerCapture(evento.pointerId);
    } catch {
      // O ponteiro já não está mais ativo (caneta/tocar-e-soltar): nada a capturar.
      return;
    }
    gesto = { tipo, borda, pointerId: evento.pointerId, x: evento.clientX, y: evento.clientY, base: { ...retangulo } };
  }

  function moverGesto(evento: PointerEvent) {
    if (!gesto || gesto.pointerId !== evento.pointerId) return;
    evento.preventDefault();
    const dx = evento.clientX - gesto.x;
    const dy = evento.clientY - gesto.y;
    const borda = gesto.borda ?? 'se';
    const oeste = borda.includes('w');
    const norte = borda.includes('n');
    const larguraBruta = gesto.base.largura + (borda.includes('e') ? dx : oeste ? -dx : 0);
    const larguraLimitada = oeste ? Math.max(memoria.minima.largura, larguraBruta) : larguraBruta;
    const alturaBruta = gesto.base.altura + (borda.includes('s') ? dy : norte ? -dy : 0);
    const alturaLimitada = norte ? Math.max(memoria.minima.altura, alturaBruta) : alturaBruta;
    const proposta =
      gesto.tipo === 'arrasto'
        ? { ...gesto.base, x: gesto.base.x + dx, y: gesto.base.y + dy }
        : {
            ...gesto.base,
            x: oeste ? gesto.base.x + gesto.base.largura - larguraLimitada : gesto.base.x,
            y: norte ? gesto.base.y + gesto.base.altura - alturaLimitada : gesto.base.y,
            largura: larguraLimitada,
            altura: alturaLimitada,
          };
    retangulo = encaixar(proposta, viewport(), memoria.minima);
  }

  function encerrarGesto(evento: PointerEvent) {
    if (!gesto || gesto.pointerId !== evento.pointerId) return;
    const alvo = evento.currentTarget as HTMLElement;
    if (alvo.hasPointerCapture(evento.pointerId)) alvo.releasePointerCapture(evento.pointerId);
    gesto = null;
    memoria.lembrarGeometria(retangulo);
  }

  /** Passo do redimensionamento por teclado, em px (com Shift, o passo grande). */
  const PASSO_TECLA = 16;
  const PASSO_TECLA_GRANDE = 40;

  /**
   * Redimensionar pelo teclado: o pino é um alvo de foco e responde às setas. A seta
   * empurra a borda segura: na borda oeste o sentido do crescimento inverte.
   */
  function redimensionarPeloTeclado(evento: KeyboardEvent, borda: Borda = 'se') {
    const passo = evento.shiftKey ? PASSO_TECLA_GRANDE : PASSO_TECLA;
    const oeste = borda.includes('w');
    const norte = borda.includes('n');
    const horizontal = oeste || borda.includes('e');
    const vertical = norte || borda.includes('s');
    let dLargura = 0;
    let dAltura = 0;
    if (evento.key === 'ArrowLeft' && horizontal) dLargura = oeste ? passo : -passo;
    else if (evento.key === 'ArrowRight' && horizontal) dLargura = oeste ? -passo : passo;
    else if (evento.key === 'ArrowUp' && vertical) dAltura = norte ? passo : -passo;
    else if (evento.key === 'ArrowDown' && vertical) dAltura = norte ? -passo : passo;
    else return;
    evento.preventDefault();
    const novaLargura = oeste
      ? Math.max(memoria.minima.largura, retangulo.largura + dLargura)
      : retangulo.largura + dLargura;
    const novaAltura = norte
      ? Math.max(memoria.minima.altura, retangulo.altura + dAltura)
      : retangulo.altura + dAltura;
    retangulo = encaixar(
      {
        ...retangulo,
        x: oeste ? retangulo.x + retangulo.largura - novaLargura : retangulo.x,
        y: norte ? retangulo.y + retangulo.altura - novaAltura : retangulo.y,
        largura: novaLargura,
        altura: novaAltura,
      },
      viewport(),
      memoria.minima,
    );
    memoria.lembrarGeometria(retangulo);
  }
</script>

<dialog
  bind:this={elemento}
  class={`janela-flutuante ${className}`.trim()}
  data-janela={memoria.id}
  aria-label={titulo}
  style="left:{retangulo.x}px; top:{retangulo.y}px; width:{retangulo.largura}px; height:{retangulo.altura}px"
  oncancel={cancelar}
  onclose={aoFechar}
>
  <!-- Alça de arrastar: o gesto é do ponteiro; o teclado move pelo pino de
       redimensionar, e o arrasto não tem equivalente de teclado. -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header
    class="janela-alca"
    onpointerdown={(evento) => iniciarGesto(evento, 'arrasto')}
    onpointermove={moverGesto}
    onpointerup={encerrarGesto}
    onpointercancel={encerrarGesto}
  >
    <h2 class="janela-titulo">{titulo}</h2>
    <div class="janela-acoes">
      {#if acoes}{@render acoes()}{/if}
      <button
        type="button"
        class="icon-control"
        aria-label={rotuloFechar ?? `Fechar ${titulo}`}
        onclick={() => memoria.fechar()}
      >
        <Icon name="close" />
      </button>
    </div>
  </header>
  <div class="janela-conteudo">{@render children()}</div>
  {#if redimensionarPorBordas}
    {#each BORDAS as borda (borda)}
      <button
        type="button"
        class={`janela-redimensionar borda-${borda}`}
        data-janela-sem-arrasto
        aria-label={`Redimensionar ${titulo} pela ${borda.length === 1 ? 'borda' : 'canto'} ${nomeBorda[borda]}`}
        title="Arraste para redimensionar; use as setas do teclado"
        onpointerdown={(evento) => iniciarGesto(evento, 'redimensionamento', borda)}
        onpointermove={moverGesto}
        onpointerup={encerrarGesto}
        onpointercancel={encerrarGesto}
        onkeydown={(evento) => redimensionarPeloTeclado(evento, borda)}
      ></button>
    {/each}
  {:else}
    <button
      type="button"
      class="janela-redimensionar"
      data-janela-sem-arrasto
      aria-label={`Redimensionar ${titulo}`}
      title="Arraste para redimensionar; use as setas do teclado"
      onpointerdown={(evento) => iniciarGesto(evento, 'redimensionamento')}
      onpointermove={moverGesto}
      onpointerup={encerrarGesto}
      onpointercancel={encerrarGesto}
      onkeydown={redimensionarPeloTeclado}
    ></button>
  {/if}
</dialog>
