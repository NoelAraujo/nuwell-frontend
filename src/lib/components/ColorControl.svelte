<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { colorLine, titlePalette, palette, parseColorWithAlpha, type PaletteKind } from '../block-studio/cores';
  import { valorDoInputCor } from './colorControlValue';
  import { loadColorPicker } from '../colors/picker';
  import { referenciaCorHarmonica } from '../coresHarmonicas';
  import { accent } from '../state/accent.svelte';
  import '../block-studio/estilos/controles.css';

  let {
    label,
    value,
    kind = 'text',
    items: customItems,
    allowAlpha = true,
    linkHarmony = false,
    oninput,
  }: {
    label: string;
    value: string;
    kind?: PaletteKind;
    items?: { label: string; color: string; value?: string }[];
    allowAlpha?: boolean;
    linkHarmony?: boolean;
    oninput: (value: string) => void;
  } = $props();
  let host: HTMLDivElement;
  const suggestions = $derived.by(() => {
    void accent.value;
    if (customItems?.length) return customItems;
    if (!linkHarmony) return kind === 'annotation' || kind === 'wheel' ? palette(kind) : titlePalette(kind);
    // Depois dos tons do destaque, os outros três da roda, para o que precisa contrastar entre si.
    const roda = kind === 'background' ? [] : palette('wheel').slice(1);
    return [
      ...palette(kind).map((item, i) => ({ ...item, value: referenciaCorHarmonica(kind, i) })),
      ...roda.map((item, i) => ({ ...item, value: referenciaCorHarmonica('wheel', i + 1) })),
    ];
  });
  // O DOM do input permanece estável enquanto a roda publica mudanças contínuas.
  const initialMarkup = untrack(() =>
    colorLine({
      value,
      label,
      kind,
      items: suggestions,
      inputAttrs: `data-color-control-input data-color-alpha="${allowAlpha}"`,
      swatchAttrs: (item, index) => {
        const customVal = (item as { value?: string }).value;
        const val = customVal ?? (linkHarmony ? referenciaCorHarmonica(kind, index) : item.color);
        return `data-color-control-value="${val}"`;
      },
    }),
  );

  $effect(() => {
    const current = value;
    const items = suggestions;
    const name = label;
    const alphaEnabled = allowAlpha;
    if (!host) return;
    const input = host.querySelector<HTMLInputElement>('input[type="color"]');
    if (input) {
      input.setAttribute('aria-label', name);
      input.dataset.colorAlpha = String(alphaEnabled);
      input.dataset.alpha = String(parseColorWithAlpha(current)?.a ?? 100);
      input.value = valorDoInputCor(
        current === 'var(--deck-ink)' ? getComputedStyle(host).getPropertyValue('--deck-ink').trim() : current,
      );
      input.dataset.cssColor = linkHarmony ? input.value : current;
    }
    host.querySelector('.studio-swatches')?.setAttribute('aria-label', name);
    host.querySelector<HTMLElement>('.studio-color-custom')?.style.setProperty('--custom-color-preview', current);
    const hex = host.querySelector('output');
    if (hex) hex.textContent = linkHarmony ? (input?.value.toUpperCase() ?? '') : current.toUpperCase();
    host.querySelectorAll<HTMLButtonElement>('[data-color-control-value]').forEach((button, index) => {
      const item = items?.[index] as { label: string; color: string; value?: string } | undefined;
      if (item) {
        button.dataset.colorControlValue =
          item.value ?? (linkHarmony ? referenciaCorHarmonica(kind, index) : item.color);
        button.style.setProperty('--studio-swatch-color', item.color);
      }
      button.setAttribute(
        'aria-pressed',
        String(button.dataset.colorControlValue?.toLowerCase() === current.toLowerCase()),
      );
    });
  });

  function input(event: Event) {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.matches('[data-color-control-input]')) {
      const cssColor = target.dataset.cssColor;
      oninput(allowAlpha && cssColor?.slice(0, 7) === target.value ? cssColor : target.value);
    }
  }
  function click(event: MouseEvent) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const color = target.closest<HTMLButtonElement>('[data-color-control-value]')?.dataset.colorControlValue;
    if (color) oninput(color);
  }
  onMount(() => {
    host.addEventListener('input', input);
    host.addEventListener('click', click);
    let runtime: Awaited<ReturnType<typeof loadColorPicker>> | undefined;
    let disposed = false;
    void loadColorPicker()
      .then((loaded) => {
        if (!disposed) runtime = loaded;
      })
      .catch(() => {
        /* O input nativo continua disponível. */
      });
    return () => {
      disposed = true;
      host.removeEventListener('input', input);
      host.removeEventListener('click', click);
      runtime?.closeColorPickerFor(host);
    };
  });
</script>

<div class="studio-controls shared-color-control" bind:this={host} role="group" aria-label={label}>
  <!-- eslint-disable svelte/no-at-html-tags -- markup de colorLine; atributos escapados por escapeAttr -->{@html initialMarkup}<!-- eslint-enable svelte/no-at-html-tags -->
</div>
