<script lang="ts">
  import { untrack } from 'svelte';
  import 'katex/dist/katex.min.css';
  import './morphStyles.css';
  import LatexMath from '../../components/LatexMath.svelte';
  import { wrapLineForDisplay } from './alignedEquationParser';
  import { MorphEngine, type MorphStyle } from './morphEngine';
  import type { PresentationMode } from '../presentationMotion.svelte';

  type CompletionView = 'all' | 'last';
  type Props = {
    rows: string[];
    staticLatex: string;
    startStep: number;
    stepPositions?: number[];
    currentStep: number;
    mode: PresentationMode;
    style: MorphStyle;
    completionView: CompletionView;
    speedFactor: number;
    enabled?: boolean;
    fontScale?: number;
    alignment?: 'left' | 'center' | 'right' | 'justify';
  };

  let {
    rows,
    staticLatex,
    startStep,
    stepPositions,
    currentStep,
    mode,
    style,
    completionView,
    speedFactor,
    enabled = true,
    fontScale = 1,
    alignment = 'center',
  }: Props = $props();

  let current = $state<HTMLDivElement | undefined>();
  let hidden = $state<HTMLDivElement | undefined>();
  let engine = $state.raw<MorphEngine | null>(null);
  let morphRunning = $state(false);

  const wrappedRows = $derived(rows.map(wrapLineForDisplay));
  const localStep = $derived(
    stepPositions
      ? stepPositions.reduce((visible, position, index) => (currentStep >= position ? index : visible), -1)
      : currentStep - startStep,
  );
  const finalRow = $derived(Math.max(0, wrappedRows.length - 1));
  const row = $derived(Math.max(0, Math.min(localStep, finalRow)));
  const targetLatex = $derived(wrappedRows[row] ?? '');
  const completeAll = $derived(completionView === 'all' && localStep >= finalRow);
  const animating = $derived(enabled && mode !== 'static' && localStep >= 0 && !completeAll);

  $effect(() => {
    if (!animating || !current || !hidden) return;
    const visible = current;
    const scratch = hidden;
    const initialLatex = untrack(() => targetLatex);
    const instance = new MorphEngine({ current: visible, hidden: scratch });
    engine = instance;
    instance.renderInitial(initialLatex, true);

    return () => {
      instance.reset();
      if (engine === instance) engine = null;
    };
  });

  $effect(() => {
    const instance = engine;
    const latex = targetLatex;
    if (!animating || !instance || instance.getLastLatex() === latex) return;
    if (instance.getLastLatex() === null) instance.renderInitial(latex, true);
    else {
      // `ativo` é da execução deste efeito; `current` é o <div> do palco.
      let ativo = true;
      morphRunning = true;
      void instance.morphTo(latex, true).finally(() => {
        if (ativo) morphRunning = false;
      });
      return () => {
        ativo = false;
        morphRunning = false;
      };
    }
    return undefined;
  });

  const durationStyle = $derived(
    `--tm-morph-duration:${Math.round(620 * speedFactor)}ms;--tm-flip-duration:${Math.round(1100 * speedFactor)}ms`,
  );
</script>

<div
  class="nuwell-morph-equation katex-display"
  data-morph-phase={animating ? 'morphing' : 'static'}
  data-morph-running={morphRunning ? 'true' : undefined}
  style={durationStyle}
  style:font-size={`${fontScale}em`}
  style:text-align={alignment}
  style:--equation-morph-justify={alignment === 'left' ? 'flex-start' : alignment === 'right' ? 'flex-end' : 'center'}
>
  {#if animating}
    <div class="morph-stage">
      <div bind:this={current} class="morph-current" data-style={style}></div>
      <div bind:this={hidden} class="morph-hidden" aria-hidden="true"></div>
    </div>
  {:else}
    <LatexMath latex={enabled && mode !== 'static' && !completeAll ? targetLatex : staticLatex} />
  {/if}
</div>
