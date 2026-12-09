<script lang="ts">
  import ColorControl from './ColorControl.svelte';
  import { accent as corDestaqueAtual, compositeOver, parseColorWithAlpha } from '../block-studio/cores';
  import { lerCorHarmonica } from '../coresHarmonicas';
  import { paletaMarcadorInteligente, resolverCorInline, resolverParMarcador } from '../math/coresInline';
  import { camposLigados, type TrechoAncorado } from '../colaboracao/registro.svelte';
  import { accent } from '../state/accent.svelte';
  import { ACENTO_OPCOES } from '../state/editorViewPreferences';
  import { idioma } from '../state/idioma.svelte';
  import { tema } from '../state/tema.svelte';

  interface Props {
    ativo: boolean;
  }

  let { ativo }: Props = $props();

  const pt = $derived(idioma.atual === 'pt-BR');

  interface SelecaoAlvo {
    field: HTMLElement;
    range: Range;
    left: number;
    top: number;
    corAtual: string;
    marcaAtual: string;
    fundoEfetivo: string;
    textoEfetivo: string;
    /** Só em campo compartilhado: o trecho preso às letras, que sobrevive às edições alheias. */
    trecho?: TrechoAncorado;
  }

  let selecao = $state<SelecaoAlvo | null>(null);
  let aba = $state<'texto' | 'marcador'>('texto');
  let barEl = $state<HTMLDivElement>();
  let manterBarraSemSelecao = false;

  const destaqueHex = $derived.by(() => {
    const id = accent.value;
    const opcao = ACENTO_OPCOES.find((item) => item.value === id);
    if (opcao && opcao.amostra.startsWith('#')) return opcao.amostra;
    return corDestaqueAtual();
  });

  const sugestoesMarcador = $derived.by(() => {
    const base = destaqueHex;
    const escuro = tema.value === 'dark';
    if (!selecao) return paletaMarcadorInteligente({ destaque: base, fundo: escuro ? '#171f23' : '#ffffff' });
    return paletaMarcadorInteligente({
      destaque: base,
      fundo: selecao.fundoEfetivo,
      texto: selecao.textoEfetivo,
    });
  });

  /** Compõe os fundos visíveis do campo até o slide para obter a cor de fundo real atrás do texto. */
  function fundoRealDoCampo(field: HTMLElement): string {
    const camadas: string[] = [];
    let atual: HTMLElement | null = field;
    while (atual) {
      const bg = getComputedStyle(atual).backgroundColor;
      const parsed = parseColorWithAlpha(bg);
      if (parsed && parsed.a > 0) camadas.push(bg);
      if (atual.classList.contains('deck-slide')) break;
      atual = atual.parentElement;
    }
    let composto = tema.value === 'dark' ? '#171f23' : '#ffffff';
    for (let i = camadas.length - 1; i >= 0; i -= 1) {
      composto = compositeOver(camadas[i]!, composto);
    }
    return composto;
  }

  function dentroDaUiDeCor(node: Node | null): boolean {
    if (!node) return false;
    if (barEl?.contains(node)) return true;
    const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
    return Boolean(el?.closest('.nuwell-color-picker, [data-nuwell-color-picker], .color-picker-popover'));
  }

  function ancestralMarcado(node: Node, field: HTMLElement, seletor: string): HTMLElement | null {
    const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
    const encontrado = el?.closest<HTMLElement>(seletor) ?? null;
    return encontrado && field.contains(encontrado) ? encontrado : null;
  }

  function desembrulhar(el: HTMLElement) {
    const pai = el.parentNode;
    if (!pai) return;
    while (el.firstChild) pai.insertBefore(el.firstChild, el);
    pai.removeChild(el);
  }

  function desembrulharDescendentes(fragment: DocumentFragment, seletor: string) {
    fragment.querySelectorAll<HTMLElement>(seletor).forEach(desembrulhar);
  }

  function atualizarSelecao() {
    if (!ativo) {
      manterBarraSemSelecao = false;
      selecao = null;
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      if (manterBarraSemSelecao || dentroDaUiDeCor(document.activeElement)) return;
      selecao = null;
      return;
    }
    manterBarraSemSelecao = false;
    const range = sel.getRangeAt(0);
    if (dentroDaUiDeCor(range.commonAncestorContainer)) return;
    const comum =
      range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? (range.commonAncestorContainer as Element)
        : range.commonAncestorContainer.parentElement;
    const field = comum?.closest<HTMLElement>('[data-inline-field]');
    if (!field || field.dataset.inlineField === 'codigo') {
      selecao = null;
      return;
    }
    if (!range.toString().length) {
      selecao = null;
      return;
    }
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      selecao = null;
      return;
    }
    const margem = 12;
    const larguraEstimada = barEl?.offsetWidth || 300;
    const alturaEstimada = barEl?.offsetHeight || 78;
    const left = Math.max(
      margem,
      Math.min(rect.left + rect.width / 2 - larguraEstimada / 2, window.innerWidth - larguraEstimada - margem),
    );
    const acima = rect.top - alturaEstimada - 10;
    const top = acima >= margem ? acima : Math.min(window.innerHeight - alturaEstimada - margem, rect.bottom + 10);

    const spanCor = ancestralMarcado(range.commonAncestorContainer, field, '[data-inline-color]');
    const markFundo = ancestralMarcado(range.commonAncestorContainer, field, '[data-inline-mark]');
    const fundoEfetivo = fundoRealDoCampo(field);
    const textoEfetivo = getComputedStyle(field).color || '#111c22';
    const padraoMarca =
      paletaMarcadorInteligente({ destaque: destaqueHex, fundo: fundoEfetivo, texto: textoEfetivo })[0]?.value ??
      'marcador:destaque';

    selecao = {
      field,
      range: range.cloneRange(),
      left,
      top,
      corAtual: spanCor?.dataset.inlineColor ?? '#dc2626',
      marcaAtual: markFundo?.dataset.inlineMark ?? padraoMarca,
      fundoEfetivo,
      textoEfetivo,
      trecho: camposLigados.get(field)?.ancorar(range),
    };
  }

  function fixarAlvoSemHighlight(node: Node): Range {
    const novoRange = document.createRange();
    novoRange.selectNodeContents(node);
    // Remove o destaque azul nativo de seleção para o usuário ver a cor aplicada na hora,
    // mantendo a barrinha aberta apontando para o mesmo trecho caso queira testar outras cores.
    manterBarraSemSelecao = true;
    window.getSelection()?.removeAllRanges();
    return novoRange;
  }

  function aplicarCorVisual(tipo: 'cor' | 'marcador', cor: string) {
    const alvo = selecao;
    if (!alvo || !alvo.field.isConnected) return;
    const seletor = tipo === 'cor' ? '[data-inline-color]' : '[data-inline-mark]';
    const cssCor = tipo === 'cor' ? (lerCorHarmonica(cor) ? cor : resolverCorInline(cor, destaqueHex)) : undefined;
    const parMarca = tipo === 'marcador' ? resolverParMarcador(cor, destaqueHex) : undefined;
    if (tipo === 'cor' && !cssCor) return;
    if (tipo === 'marcador' && !parMarca) return;

    if (alvo.trecho) {
      manterBarraSemSelecao = true;
      window.getSelection()?.removeAllRanges();
      alvo.trecho.pintar(tipo === 'cor' ? 'cor' : 'marca', cor);
      selecao = {
        ...alvo,
        corAtual: tipo === 'cor' ? cor : alvo.corAtual,
        marcaAtual: tipo === 'marcador' ? cor : alvo.marcaAtual,
      };
      return;
    }

    const range = alvo.range.cloneRange();
    const existente = ancestralMarcado(range.commonAncestorContainer, alvo.field, seletor);

    // Se a seleção já cobre o elemento inteiro do mesmo tipo, apenas troca a cor.
    if (existente && range.toString() === (existente.textContent ?? '')) {
      if (tipo === 'cor' && cssCor) {
        existente.dataset.inlineColor = cor;
        existente.style.color = cssCor;
      } else if (parMarca) {
        existente.dataset.inlineMark = cor;
        existente.style.setProperty('--mark-light', parMarca.light);
        existente.style.setProperty('--mark-dark', parMarca.dark);
      }
      const novoRange = fixarAlvoSemHighlight(existente);
      selecao = {
        ...alvo,
        range: novoRange.cloneRange(),
        corAtual: tipo === 'cor' ? cor : alvo.corAtual,
        marcaAtual: tipo === 'marcador' ? cor : alvo.marcaAtual,
      };
      return;
    }

    const fragment = range.extractContents();
    desembrulharDescendentes(fragment, seletor);

    const wrapper = document.createElement(tipo === 'cor' ? 'span' : 'mark');
    if (tipo === 'cor' && cssCor) {
      wrapper.className = 'inline-color';
      wrapper.dataset.inlineColor = cor;
      wrapper.style.color = cssCor;
    } else if (parMarca) {
      wrapper.className = 'inline-mark';
      wrapper.dataset.inlineMark = cor;
      wrapper.style.setProperty('--mark-light', parMarca.light);
      wrapper.style.setProperty('--mark-dark', parMarca.dark);
    }
    wrapper.appendChild(fragment);
    range.insertNode(wrapper);

    // Limpa elementos vazios deixados pela extração
    alvo.field.querySelectorAll<HTMLElement>('[data-inline-color], [data-inline-mark]').forEach((el) => {
      if (!el.textContent) el.remove();
    });

    const novoRange = fixarAlvoSemHighlight(wrapper);
    selecao = {
      ...alvo,
      range: novoRange.cloneRange(),
      corAtual: tipo === 'cor' ? cor : alvo.corAtual,
      marcaAtual: tipo === 'marcador' ? cor : alvo.marcaAtual,
    };
  }

  function limparCorVisual() {
    const alvo = selecao;
    if (!alvo || !alvo.field.isConnected) return;
    if (alvo.trecho) {
      alvo.trecho.pintar('cor', null);
      alvo.trecho.pintar('marca', null);
      return;
    }
    const range = alvo.range.cloneRange();

    const ancCor = ancestralMarcado(range.commonAncestorContainer, alvo.field, '[data-inline-color]');
    const ancMarca = ancestralMarcado(range.commonAncestorContainer, alvo.field, '[data-inline-mark]');
    if (ancCor && range.toString() === (ancCor.textContent ?? '')) desembrulhar(ancCor);
    if (ancMarca && ancMarca.isConnected && range.toString() === (ancMarca.textContent ?? '')) desembrulhar(ancMarca);

    if (!range.collapsed && alvo.field.contains(range.commonAncestorContainer)) {
      const frag = range.extractContents();
      desembrulharDescendentes(frag, '[data-inline-color], [data-inline-mark]');
      const primeiro = frag.firstChild;
      const ultimo = frag.lastChild;
      range.insertNode(frag);
      if (primeiro && ultimo) {
        const novo = document.createRange();
        novo.setStartBefore(primeiro);
        novo.setEndAfter(ultimo);
        manterBarraSemSelecao = true;
        window.getSelection()?.removeAllRanges();
        selecao = { ...alvo, range: novo };
      }
    }
    alvo.field.normalize();
  }

  $effect(() => {
    if (!ativo) {
      manterBarraSemSelecao = false;
      selecao = null;
      return;
    }
    const aoMudar = () => atualizarSelecao();
    const aoApontar = (event: PointerEvent) => {
      if (!manterBarraSemSelecao) return;
      if (dentroDaUiDeCor(event.target as Node | null)) return;
      manterBarraSemSelecao = false;
      selecao = null;
    };
    const aoTeclar = () => {
      if (!manterBarraSemSelecao) return;
      manterBarraSemSelecao = false;
      selecao = null;
    };
    document.addEventListener('selectionchange', aoMudar);
    document.addEventListener('pointerdown', aoApontar, true);
    document.addEventListener('keydown', aoTeclar, true);
    window.addEventListener('scroll', aoMudar, true);
    window.addEventListener('resize', aoMudar);
    return () => {
      document.removeEventListener('selectionchange', aoMudar);
      document.removeEventListener('pointerdown', aoApontar, true);
      document.removeEventListener('keydown', aoTeclar, true);
      window.removeEventListener('scroll', aoMudar, true);
      window.removeEventListener('resize', aoMudar);
    };
  });
</script>

{#if ativo && selecao}
  <div
    bind:this={barEl}
    class="inline-color-bar"
    data-inline-color-bar=""
    role="toolbar"
    tabindex="-1"
    aria-label={pt ? 'Cores do trecho selecionado' : 'Selected text colors'}
    style:left={`${selecao.left}px`}
    style:top={`${selecao.top}px`}
    onmousedown={(event) => {
      if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
    }}
  >
    <div class="inline-color-head">
      <div class="inline-color-tabs" role="tablist" aria-label={pt ? 'Tipo de cor' : 'Color mode'}>
        <button
          type="button"
          role="tab"
          class="inline-color-tab"
          class:is-active={aba === 'texto'}
          aria-selected={aba === 'texto'}
          onclick={() => {
            aba = 'texto';
          }}
        >
          {pt ? 'Cor da letra' : 'Text color'}
        </button>
        <button
          type="button"
          role="tab"
          class="inline-color-tab"
          class:is-active={aba === 'marcador'}
          aria-selected={aba === 'marcador'}
          onclick={() => {
            aba = 'marcador';
          }}
        >
          {pt ? 'Marca-texto' : 'Highlight'}
        </button>
      </div>
      <button type="button" class="inline-color-clear" onclick={limparCorVisual}>
        {pt ? 'Limpar' : 'Clear'}
      </button>
    </div>

    {#if aba === 'texto'}
      <ColorControl
        label={pt ? 'Cor da letra' : 'Text color'}
        value={selecao.corAtual}
        kind="text"
        allowAlpha={false}
        linkHarmony={true}
        oninput={(val) => aplicarCorVisual('cor', val)}
      />
    {:else}
      <ColorControl
        label={pt ? 'Marca-texto' : 'Highlight'}
        value={selecao.marcaAtual}
        kind="background"
        items={sugestoesMarcador}
        allowAlpha={true}
        oninput={(val) => aplicarCorVisual('marcador', val)}
      />
    {/if}
  </div>
{/if}

<style>
  .inline-color-bar {
    position: fixed;
    z-index: var(--layer-menu);
    display: grid;
    gap: 8px;
    padding: 8px 10px;
    border-radius: var(--radius-control, 10px);
    background: var(--panel, #ffffff);
    color: var(--ink, #111c22);
    border: 1px solid var(--line, rgba(17, 28, 34, 0.14));
    box-shadow: var(--shadow-popover, 0 10px 28px rgba(15, 23, 42, 0.16));
    font-family: var(--font-ui);
    user-select: none;
  }

  .inline-color-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .inline-color-tabs {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    background: var(--surface-sunken, rgba(17, 28, 34, 0.06));
    padding: 2px;
    border-radius: 7px;
  }

  .inline-color-tab {
    border: 0;
    background: transparent;
    color: var(--muted, #5c6b75);
    padding: 4px 8px;
    border-radius: 5px;
    cursor: pointer;
    font: 600 11px/1.2 var(--font-ui);
  }

  .inline-color-tab.is-active {
    background: var(--panel, #ffffff);
    color: var(--ink, #111c22);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.12);
  }

  .inline-color-clear {
    border: 0;
    background: transparent;
    color: var(--accent, #256779);
    font: 600 11px/1 var(--font-ui);
    cursor: pointer;
    padding: 2px 4px;
    border-radius: 4px;
  }

  .inline-color-clear:hover {
    text-decoration: underline;
  }
</style>
