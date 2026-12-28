<script lang="ts">
  import { observarTemaGrafo, temaClaro } from '../../blocos/grafos/tema';
  let temaGrafo = $state.raw(temaClaro);
  function coresDoGrafo(el: HTMLElement) {
    return observarTemaGrafo(el, (novo) => temaGrafo = novo);
  }
  import { onDestroy, untrack } from 'svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { estadoEstudio } from '../../state/editorStudio.svelte';
  import { sessaoEstudio } from '../sessao.svelte';
  import { quadrosGrafo } from '../../grafos/algoritmos';
  import { renderizarGrafoSvg } from '../../blocos/grafos/svg';
  import type { MotorGrafo3D } from '../../blocos/grafos/motor3d';
  import { uiGrafos } from './ui.svelte';

  let { onferramenta, projeto = '' }: { onferramenta: (id: string) => void; projeto?: string } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const dados = $derived(uiGrafos.dados);
  const modo = $derived(
    estadoEstudio.ferramentaAtiva === 'grafosAula'
      ? 'demonstrar'
      : estadoEstudio.ferramentaAtiva === 'grafosExplorar'
        ? 'explorar'
        : 'construir',
  );
  const quadros = $derived(dados ? quadrosGrafo(dados) : []);
  const quadro = $derived(
    dados && modo === 'demonstrar' && dados.passo > 0 ? quadros[Math.min(dados.passo, quadros.length) - 1] ?? null : null,
  );
  const visual = $derived(
    !dados
      ? undefined
      : uiGrafos.hoverVisual
        ? uiGrafos.hoverVisual
        : modo === 'explorar'
          ? uiGrafos.visualExplorar(dados)
          : undefined,
  );

  let campo = $state<{ indice: number; x: number; y: number; texto: string; antes: string } | null>(null);
  function abrirCampo(indice: number, x: number, y: number) {
    const a = uiGrafos.dados?.arestas[indice];
    if (!a) return;
    const antes = a.rotulo ?? String(a.peso);
    campo = { indice, x, y, texto: antes, antes };
  }
  function fecharCampo(gravar: boolean) {
    const c = campo;
    campo = null;
    if (c && gravar && c.texto.trim() !== c.antes) uiGrafos.escreverAresta(c.indice, c.texto);
  }
  function focar(el: HTMLInputElement) {
    el.focus();
    el.select();
  }
  /** Ao ligar dois nós num grafo com pesos, o campo da ligação já abre. */
  function conectarEEscrever(de: number, para: number) {
    const antes = uiGrafos.dados?.arestas.length ?? 0;
    uiGrafos.conectar(de, para);
    const d = uiGrafos.dados;
    if (!d || d.arestas.length === antes || !d.pesos || d.plano !== '2d' || uiGrafos.ferramenta !== 'select') return;
    const u = d.vertices[de], v = d.vertices[para];
    const meio = u && v && motor?.paraTela({ x: (u.x + v.x) / 2, y: (u.y + v.y) / 2, z: 0 });
    if (meio) abrirCampo(d.arestas.length - 1, meio.x, meio.y);
  }

  let palcoEl = $state<HTMLDivElement>();
  let canvasEl = $state<HTMLCanvasElement>();
  let rotulosEl = $state<HTMLDivElement>();
  let caixaEl = $state<HTMLDivElement>();
  let motor = $state.raw<MotorGrafo3D | null>(null);
  let erroWebGL = $state(false);

  $effect(() => {
    void sessaoEstudio.endereco;
    untrack(() => uiGrafos.reiniciar());
  });

  $effect(() => {
    if (!canvasEl || !rotulosEl || erroWebGL) return;
    let cancelado = false;
    void import('../../blocos/grafos/motor3d').then(({ criarMotorGrafo3D }) => {
      if (cancelado || !canvasEl || !rotulosEl) return;
      const instancia = criarMotorGrafo3D({
        canvas: canvasEl,
        camadaRotulos: rotulosEl,
        caixaSelecao: caixaEl,
        projeto,
        editavel: true,
        interativo: true,
        callbacks: {
          onSelecionar: (idx, shift) => {
            uiGrafos.selecionar(idx, shift);
            if (modo === 'explorar' && dados?.vertices[idx]) {
              uiGrafos.mutar({ origem: dados.vertices[idx].id }, { registrar: false });
            }
          },
          onSelecionarCaixa: (ids) => uiGrafos.selecionarCaixa(ids),
          onSelecionarAresta: (idx) => uiGrafos.selecionarAresta(idx),
          onLimparSelecao: () => uiGrafos.limparSelecao(),
          onAdicionar: (pos) => uiGrafos.adicionarVertice(pos),
          onConectar: conectarEEscrever,
          onTextoAresta: abrirCampo,
          onApagarVertice: (idx) => {
            uiGrafos.selecionar(idx, false);
            uiGrafos.excluirSelecao();
          },
          onMoverVertice: (idx, pos, fim) => uiGrafos.moverVertice(idx, pos, fim),
          onEditarVertice: (idx) => {
            uiGrafos.selecionar(idx, false);
            uiGrafos.subVista = 'grafo';
            onferramenta('grafosRede');
          },
          onEditarAresta: (idx) => {
            uiGrafos.selecionarAresta(idx);
            uiGrafos.subVista = 'grafo';
            onferramenta('grafosRede');
          },
          onMenuContexto: (idx, x, y) => {
            if (idx >= 0) uiGrafos.selecionar(idx, false);
            const rect = palcoEl?.getBoundingClientRect();
            const relX = rect ? x - rect.left : x;
            const relY = rect ? y - rect.top : y;
            uiGrafos.menu = {
              aberto: true,
              indice: idx,
              x: Math.max(8, Math.min(relX, (rect?.width ?? 400) - 190)),
              y: Math.max(8, Math.min(relY, (rect?.height ?? 300) - 240)),
            };
          },
          onCamera: (cam) => {
            uiGrafos.mutar(cam, { registrar: false, resetPasso: false });
          },
          onErroWebGL: () => {
            erroWebGL = true;
          },
        },
      });
      motor = instancia;
      uiGrafos.motor = instancia;
    });
    return () => {
      cancelado = true;
      if (uiGrafos.motor === motor) uiGrafos.motor = null;
      motor?.destruir();
      motor = null;
    };
  });

  $effect(() => {
    if (!motor || !dados) return;
    motor.atualizar(dados, {
      quadro,
      tema: temaGrafo,
      visual,
      selecionados: new Set(uiGrafos.selecionados),
      arestaSelecionada: uiGrafos.arestaSelecionada,
      ferramenta: uiGrafos.ferramenta,
    });
  });

  onDestroy(() => {
    uiGrafos.parar();
    if (uiGrafos.motor === motor) uiGrafos.motor = null;
    motor?.destruir();
  });

  function onKeyDown(e: KeyboardEvent) {
    const alvo = e.target as HTMLElement | null;
    if (alvo?.matches('input,textarea,select,[contenteditable]')) return;
    const key = e.key.toLowerCase();
    if (e.key === 'Escape') {
      uiGrafos.menu = { ...uiGrafos.menu, aberto: false };
      uiGrafos.ferramenta = 'select';
      motor?.cancelarConexao();
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      if (key === 'z') {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) uiGrafos.refazer();
        else uiGrafos.desfazer();
      } else if (key === 'y') {
        e.preventDefault();
        e.stopPropagation();
        uiGrafos.refazer();
      } else if (key === 'd') {
        e.preventDefault();
        e.stopPropagation();
        uiGrafos.duplicarSelecao();
      }
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (uiGrafos.selecionados.length || uiGrafos.arestaSelecionada >= 0) {
        e.preventDefault();
        e.stopPropagation();
        uiGrafos.excluirSelecao();
      }
    } else if (key === 'f') {
      e.preventDefault();
      uiGrafos.focarSelecao();
    }
  }

  function fecharMenu() {
    if (uiGrafos.menu.aberto) uiGrafos.menu = { ...uiGrafos.menu, aberto: false };
  }

  function acaoMenu(fn: () => void) {
    fecharMenu();
    fn();
  }

  const svgFallback = $derived(dados ? renderizarGrafoSvg(dados, { tema: temaGrafo, etapa: dados.passo, quadro, visual }) : '');
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  use:coresDoGrafo
  class="grafos-palco-estudio"
  bind:this={palcoEl}
  tabindex="0"
  role="application"
  aria-label={pt('Área interativa de edição de grafos', 'Interactive graph editing stage')}
  onkeydown={onKeyDown}
  onpointerdown={fecharMenu}
>
  <div class="grafos-toolbar" role="toolbar" aria-label={pt('Ferramentas do grafo', 'Graph tools')}>
    {#if modo === 'construir'}
      <button
        type="button"
        aria-pressed={uiGrafos.ferramenta === 'select'}
        onclick={() => {
          uiGrafos.ferramenta = 'select';
          motor?.cancelarConexao();
        }}
      >
        {pt('Selecionar', 'Select')}
      </button>
      {#if dados?.plano === '3d'}
      <button
        type="button"
        aria-pressed={uiGrafos.ferramenta === 'add'}
        onclick={() => {
          uiGrafos.ferramenta = 'add';
          motor?.cancelarConexao();
        }}
      >
        {pt('+ Vértice', '+ Vertex')}
      </button>
      <button
        type="button"
        aria-pressed={uiGrafos.ferramenta === 'connect'}
        onclick={() => {
          uiGrafos.ferramenta = 'connect';
          motor?.cancelarConexao();
        }}
      >
        {pt('Conectar', 'Connect')}
      </button>
      {/if}
      <span class="nomes" role="group" aria-label={pt('Rótulo dos nós', 'Node labels')}>
        {#each [['nenhum', pt('Sem texto', 'No text')], ['letras', 'A B C'], ['numeros', '1 2 3']] as const as [id, texto] (id)}
          <button type="button" aria-pressed={dados?.nomes === id} onclick={() => uiGrafos.mutar({ nomes: id }, { resetPasso: false })}>{texto}</button>
        {/each}
      </span>
      <span class="sep"></span>
    {/if}
    {#if dados}
      <button
        type="button"
        aria-pressed={dados.plano === '2d'}
        onclick={() => uiGrafos.alternarPlano('2d')}
      >
        2D
      </button>
      <button
        type="button"
        aria-pressed={dados.plano === '3d'}
        onclick={() => uiGrafos.alternarPlano('3d')}
      >
        3D
      </button>
      <button type="button" onclick={() => uiGrafos.enquadrar()}>
        {pt('Centralizar', 'Center')}
      </button>
      <span class="sep"></span>
      <button type="button" disabled={!uiGrafos.podeDesfazer} onclick={() => uiGrafos.desfazer()}>
        {pt('Desfazer', 'Undo')}
      </button>
      <button type="button" disabled={!uiGrafos.podeRefazer} onclick={() => uiGrafos.refazer()}>
        {pt('Refazer', 'Redo')}
      </button>
    {/if}
  </div>

  <div class="grafos-viewport">
    {#if !erroWebGL}
      <canvas class="grafos-canvas" bind:this={canvasEl}></canvas>
      <div class="grafos-rotulos" bind:this={rotulosEl}></div>
      {#if campo}
        <input
          class="grafos-campo-aresta"
          aria-label={pt('Texto da ligação', 'Edge text')}
          maxlength="40"
          size={Math.max(3, campo.texto.length + 1)}
          style:left={`${campo.x}px`}
          style:top={`${campo.y}px`}
          bind:value={campo.texto}
          use:focar
          onblur={() => fecharCampo(true)}
          onpointerdown={(e) => e.stopPropagation()}
          onkeydown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') fecharCampo(true);
            else if (e.key === 'Escape') fecharCampo(false);
          }}
        />
      {/if}
      <div class="grafos-caixa-selecao" bind:this={caixaEl} hidden></div>
    {:else}
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- SVG gerado por renderizarGrafoSvg (svg.ts), que escapa todo texto do usuário -->
      {@html svgFallback}
    {/if}
  </div>

  {#if dados}
    <div class="grafos-rodape">
      <span>
        {dados.vertices.length} {pt('vértices', 'vertices')} · {dados.arestas.length} {pt('arestas', 'edges')}
      </span>
      <span class="dica">
        {#if uiGrafos.ferramenta === 'select' && dados.plano === '2d'}
          {pt('Clique no vazio: novo nó · Clique em dois nós: liga · Clique na ligação: texto', 'Click empty: new node · Click two nodes: connect · Click an edge: text')}
        {:else if uiGrafos.ferramenta === 'connect'}
          {pt('Clique na origem e depois no destino', 'Click origin then target')}
        {:else if uiGrafos.ferramenta === 'add'}
          {pt('Clique no fundo para inserir um vértice', 'Click background to add a vertex')}
        {:else if dados.plano === '2d'}
          {pt('Arraste o fundo para mover · Shift+arraste para caixa · Roda para zoom', 'Drag background to pan · Shift+drag box select · Wheel to zoom')}
        {:else}
          {pt('Arraste o fundo para girar · Shift+arraste para caixa · Roda para zoom', 'Drag background to orbit · Shift+drag box select · Wheel to zoom')}
        {/if}
      </span>
    </div>
  {/if}

  {#if uiGrafos.menu.aberto && dados}
    {@const idx = uiGrafos.menu.indice}
    {@const v = idx >= 0 ? dados.vertices[idx] : null}
    <div
      class="grafos-menu-contexto"
      role="menu"
      tabindex="-1"
      style:left={`${uiGrafos.menu.x}px`}
      style:top={`${uiGrafos.menu.y}px`}
      onpointerdown={(e) => e.stopPropagation()}
    >
      {#if v}
        <button type="button" role="menuitem" onclick={() => acaoMenu(() => { uiGrafos.subVista = 'grafo'; onferramenta('grafosRede'); })}>
          <span>{pt('Editar propriedades', 'Edit properties')}</span>
        </button>
        <button type="button" role="menuitem" onclick={() => acaoMenu(() => uiGrafos.focarSelecao())}>
          <span>{pt('Focar', 'Focus')}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onclick={() =>
            acaoMenu(() => {
              onferramenta('grafosRede');
              uiGrafos.ferramenta = 'connect';
              motor?.iniciarConexao(idx);
            })}
        >
          <span>{pt('Conectar a…', 'Connect to…')}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onclick={() => acaoMenu(() => uiGrafos.editarVerticesSelecionados({ fixo: !v.fixo }))}
        >
          <span>{v.fixo ? pt('Liberar posição', 'Unpin position') : pt('Fixar posição', 'Pin position')}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onclick={() =>
            acaoMenu(() => {
              uiGrafos.mutar({ origem: v.id, ocultarExterior: false });
              onferramenta('grafosExplorar');
            })}
        >
          <span>{pt('Ver vizinhança', 'View neighborhood')}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onclick={() =>
            acaoMenu(() => {
              uiGrafos.mutar({ origem: v.id, ocultarExterior: true, profundidade: 1 });
              onferramenta('grafosExplorar');
            })}
        >
          <span>{pt('Isolar vizinhança', 'Isolate neighborhood')}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onclick={() =>
            acaoMenu(() => {
              uiGrafos.mutar({ origem: v.id });
              onferramenta('grafosAula');
            })}
        >
          <span>{pt('Definir origem', 'Set origin')}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onclick={() =>
            acaoMenu(() => {
              uiGrafos.mutar({ destino: v.id });
              onferramenta('grafosAula');
            })}
        >
          <span>{pt('Definir destino', 'Set target')}</span>
        </button>
        <button type="button" role="menuitem" onclick={() => acaoMenu(() => uiGrafos.duplicarSelecao())}>
          <span>{pt('Duplicar', 'Duplicate')}</span>
        </button>
        <button type="button" role="menuitem" onclick={() => acaoMenu(() => uiGrafos.excluirSelecao())}>
          <span>{pt('Excluir', 'Delete')}</span>
        </button>
      {:else}
        <button type="button" role="menuitem" onclick={() => acaoMenu(() => uiGrafos.enquadrar())}>
          <span>{pt('Centralizar', 'Center')}</span>
        </button>
        <button type="button" role="menuitem" disabled={!uiGrafos.podeDesfazer} onclick={() => acaoMenu(() => uiGrafos.desfazer())}>
          <span>{pt('Desfazer', 'Undo')}</span>
        </button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .grafos-palco-estudio {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 360px;
    display: flex;
    flex-direction: column;
    background: var(--surface-subtle, var(--surface, #f4f6fb));
    border-radius: 10px;
    overflow: hidden;
    outline: none;
  }
  .grafos-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--line, rgba(128, 128, 128, 0.2));
    background: var(--surface, #ffffff);
  }
  .grafos-toolbar button {
    min-height: 28px;
    padding: 3px 9px;
    font-size: 12px;
    border-radius: 6px;
  }
  .grafos-toolbar button[aria-pressed='true'] {
    color: var(--accent);
    border-color: currentColor;
    font-weight: 600;
  }
  .grafos-toolbar .sep {
    width: 1px;
    height: 18px;
    background: var(--line, rgba(128, 128, 128, 0.25));
  }
  .grafos-campo-aresta {
    position: absolute;
    transform: translate(-50%, -50%);
    padding: 3px 6px;
    text-align: center;
    font: 600 15px system-ui, sans-serif;
    border: 2px solid var(--accent);
    border-radius: var(--radius-control);
  }
  .nomes {
    display: flex;
    gap: 4px;
  }
  .grafos-viewport {
    position: relative;
    flex: 1;
    min-height: 0;
    width: 100%;
  }
  .grafos-canvas {
    width: 100%;
    height: 100%;
    display: block;
    touch-action: none;
  }
  .grafos-rotulos {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: hidden;
  }
  .grafos-rotulos :global(.grafo-rotulo-v),
  .grafos-rotulos :global(.grafo-rotulo-p) {
    position: absolute;
    transform: translate(-50%, -50%);
    white-space: nowrap;
    font-weight: 700;
    font-size: 12px;
    line-height: 1.1;
    padding: 1px 5px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--surface, #ffffff) 86%, transparent);
    color: var(--ink, #152443);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14);
  }
  .grafos-rotulos :global(.grafo-rotulo-p) {
    font-size: 11px;
    font-weight: 600;
  }
  .grafos-caixa-selecao {
    position: absolute;
    pointer-events: none;
    background: color-mix(in srgb, var(--accent, #5845d9) 14%, transparent);
    border: 1px solid var(--accent, #5845d9);
  }
  .grafos-rodape {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    padding: 6px 10px;
    font-size: 12px;
    color: var(--muted, #5c6b80);
    border-top: 1px solid var(--line, rgba(128, 128, 128, 0.2));
    background: var(--surface, #ffffff);
  }
  .grafos-rodape .dica {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .grafos-menu-contexto {
    position: absolute;
    min-width: 176px;
    display: flex;
    flex-direction: column;
    padding: 4px;
    border-radius: 8px;
    border: 1px solid var(--line, rgba(128, 128, 128, 0.3));
    background: var(--surface, #ffffff);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);
  }
  /* Regra AGENTS.md: todo botão de menu precisa declarar display:flex + justify-content:flex-start + text-align:left */
  .grafos-menu-contexto button {
    display: flex;
    justify-content: flex-start;
    text-align: left;
    border: 0;
    min-height: 28px;
    padding: 5px 10px;
    font-size: 12px;
    border-radius: 5px;
    background: transparent;
  }
  .grafos-menu-contexto button:hover {
    background: color-mix(in srgb, var(--accent, #5845d9) 12%, transparent);
  }
  .grafos-menu-contexto button span {
    flex: 1;
    text-align: left;
  }
</style>
