<script lang="ts">
  import { autossave } from '../../projetos/autossave.svelte';
  import { onMount, untrack } from 'svelte';
  import type { Operacao } from '../../deck/operacoes';
  import { idDeSlide } from '../../deck/ndjson';
  import DeckSlide from '../../components/DeckSlide.svelte';
  import { editor } from '../../state/editor.svelte';
  import { fecharEstudioTitulo } from '../../state/editorTitulo.svelte';
  import JanelaFlutuante from '../../windows/JanelaFlutuante.svelte';
  import { janela } from '../../windows/janelas.svelte';
  import type { Block, BlockAppearance, BlockId, Slide } from '../../types';
  import { blocoDoModelo, modeloDoBloco, textoDoTituloConvertido } from './adaptador';
  import { montarEditorTitulo, type EditorView } from './controlador.js';
  import type { TitleModel } from './modelo';
  import markup from './editor.html?raw';
  import './titulo.css';
  import { loadColorPicker } from '../../colors/picker';

  type TitleBlock = Extract<Block, { type: 'titulo' }>;
  type OriginalTitle = {
    slideId: number;
    block: TitleBlock;
    model: TitleModel;
  };
  type TitleDocument = { blocks: TitleModel[] };

  let { slideId, blockId }: { slideId: number; blockId: BlockId } = $props();
  let host: HTMLDivElement;
  let realPreview: HTMLDivElement;

  const originals: OriginalTitle[] = untrack(() =>
    editor.slides.flatMap((slide) =>
      slide.blocks.flatMap((block) => {
        if (block.type !== 'titulo') return [];

        const snapshot = structuredClone($state.snapshot(block));
        return [
          {
            slideId: slide.id,
            block: snapshot,
            model: {
              ...modeloDoBloco(snapshot, slide.number),
              id: `s${slide.id}-${block.id}`,
            },
          },
        ];
      }),
    ),
  );
  const originalsByModelId = new Map(originals.map((item) => [item.model.id, item]));
  const originalsByBlockKey = new Map(originals.map((item) => [`${item.slideId}:${item.block.id}`, item]));
  const activeId = untrack(() => `s${slideId}-${blockId}`);
  const original = originalsByModelId.get(activeId);

  let preview = $state<Slide | null>(null);
  let view = $state<EditorView>({ view: 'block', zoom: 100, compare: false, pendingType: '' });
  let started = $state(false);

  const memoria = janela('block-title-studio', {
    largura: 1240,
    altura: 820,
    minLargura: 620,
    minAltura: 480,
    modal: false,
  });

  function announce(message: string) {
    editor.announcement = message;
    editor.actionRevision++;
  }

  function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Erro desconhecido.';
  }

  function aparenciaLegada(model: TitleModel): BlockAppearance {
    const appearance = {
      corTexto: model.titleColor,
      corSecundaria: model.subtitleColor,
      corFundo: model.background,
      alinhamento: model.align,
      espaco: model.gap,
      ...(model.border ? { borda: model.accentColor } : {}),
    };

    return Object.fromEntries(
      Object.entries(appearance).filter(([, value]) => value !== '' && value !== undefined),
    ) as BlockAppearance;
  }

  function close() {
    try {
      memoria.fechar();
    } catch (error) {
      console.warn('[titulo] Falha ao persistir o fechamento do estúdio:', error);
    }
    fecharEstudioTitulo();
  }

  function destroyController(controller?: ReturnType<typeof montarEditorTitulo>) {
    try {
      controller?.destroy();
    } catch (error) {
      console.error('[titulo] Falha ao liberar o estúdio:', error);
    }
  }

  function asConvertedBlock(block: TitleBlock, model: TitleModel): Block {
    const common = { id: block.id, aparencia: aparenciaLegada(model) };

    if (model.kind === 'Caixa') {
      return {
        ...common,
        type: 'caixa',
        data: { titulo: model.title, texto: model.subtitle, estilo: 'normal' },
      };
    }

    return {
      ...common,
      type: 'texto',
      data: { texto: textoDoTituloConvertido(model) },
    };
  }

  function apply(document: TitleDocument): string | null {
    if (!original) return 'O bloco não existe mais.';
    if (!document || !Array.isArray(document.blocks)) {
      return 'O editor retornou dados inválidos para aplicar.';
    }

    try {
      const operations: Operacao[] = [];

      for (const model of document.blocks) {
        const source = originalsByModelId.get(model.id);
        if (!source || JSON.stringify(source.model) === JSON.stringify(model)) continue;

        const live = editor.slides
          .find((slide) => slide.id === source.slideId)
          ?.blocks.find((block) => block.id === source.block.id);
        if (!live || JSON.stringify($state.snapshot(live)) !== JSON.stringify(source.block)) {
          return 'Um dos títulos mudou enquanto você editava. Feche e reabra o editor para usar a versão atual.';
        }

        const final = blocoDoModelo(source.block, model);
        if (model.kind === 'Texto' || model.kind === 'Caixa') {
          operations.push({
            op: 'replace-block',
            s: idDeSlide(source.slideId),
            i: source.block.id,
            bloco: asConvertedBlock(final, model),
          });
          continue;
        }

        operations.push(
          {
            op: 'set',
            s: idDeSlide(source.slideId),
            i: source.block.id,
            d: final.data,
            unset: Object.keys(source.block.data).filter((key) => !(key in final.data)),
          },
          {
            op: 'set-block',
            s: idDeSlide(source.slideId),
            i: source.block.id,
            d: { aparencia: null },
          },
          {
            op: 'set-block',
            s: idDeSlide(source.slideId),
            i: source.block.id,
            d: { aparencia: final.aparencia },
          },
        );
      }

      if (operations.length) {
        const result = editor.aplicarOperacoes(operations);
        if (!result.ok) return result.erro;
      }

      editor.announcement = 'Título atualizado.';
      close();
      return null;
    } catch (error) {
      return errorMessage(error) || 'Não foi possível aplicar o título.';
    }
  }

  function buildPreview(document: TitleDocument, next: EditorView) {
    if (!original || !Array.isArray(document?.blocks)) return null;

    const target = next.activeId ? (originalsByModelId.get(next.activeId) ?? original) : original;
    const current = editor.slides.find((slide) => slide.id === target.slideId);
    if (!current) return null;

    const blocks = current.blocks.map((block) => {
      const source = originalsByBlockKey.get(`${current.id}:${block.id}`);
      if (next.compare && source) return structuredClone(source.block);
      if (!source) return structuredClone($state.snapshot(block));

      const model = document.blocks.find((item) => item.id === source.model.id);
      if (!model) return structuredClone($state.snapshot(block));

      const proposed = {
        ...model,
        kind: source === target ? next.pendingType || model.kind : model.kind,
      };
      const title = blocoDoModelo(source.block, proposed);

      if (source === target && proposed.kind !== 'Título') {
        return asConvertedBlock(title, proposed);
      }
      return title;
    });

    return { ...structuredClone($state.snapshot(current)), blocks };
  }

  $effect(() => {
    if (started && !memoria.aberta) fecharEstudioTitulo();
  });

  onMount(() => {
    if (!original) {
      announce('O bloco de título selecionado não existe mais.');
      close();
      return;
    }

    let picker: Awaited<ReturnType<typeof loadColorPicker>> | undefined;
    let disposed = false;
    void loadColorPicker()
      .then((runtime) => {
        if (!disposed) picker = runtime;
      })
      .catch(() => {});
    let controller: ReturnType<typeof montarEditorTitulo> | undefined;
    try {
      const previewCanvas = host.querySelector<HTMLElement>('.preview-canvas');
      if (!previewCanvas) throw new Error('A prévia do título não está disponível.');

      const initial = { blocks: originals.map((item) => item.model) };
      controller = montarEditorTitulo(host, {
        initial,
        activeId,
        slideRatio: editor.slideWidthPx / editor.slideHeightPx,
        onapply: apply,
        oncancel: close,
        onpreview: (document, next) => {
          try {
            view = next;
            preview = buildPreview(document, next);
          } catch (error) {
            preview = null;
            announce(`Não foi possível atualizar a prévia: ${errorMessage(error)}`);
          }
        },
      });

      previewCanvas.append(realPreview);
      memoria.abrir();
      started = true;
      host.querySelector<HTMLInputElement>('#search')?.focus();
    } catch (error) {
      destroyController(controller);
      announce(`Não foi possível abrir o editor de título: ${errorMessage(error)}`);
      close();
      return;
    }

    return () => {
      disposed = true;
      picker?.closeColorPickerFor(host);
      destroyController(controller);
      try {
        memoria.fechar();
      } catch (error) {
        console.warn('[titulo] Falha ao persistir o fechamento do estúdio:', error);
      }
    };
  });
</script>

<JanelaFlutuante
  {memoria}
  titulo="Editar título"
  className="title-studio-window"
  rotuloFechar="Fechar editor de título"
>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- markup é o editor.html estático do app, importado com ?raw. -->
  <div class="titulo-editor" bind:this={host}>{@html markup}</div>
  <div bind:this={realPreview} class="real-slide-preview" hidden={view.view !== 'slide'}>
    {#if preview}
      <DeckSlide
        projeto={autossave.nome || ''}
        slide={preview}
        editMode={false}
        selected={blockId}
        showLabels={editor.showSlideLabels}
        skeleton={false}
        unlabelled
        ariaHidden
      />
    {/if}
  </div>
</JanelaFlutuante>
