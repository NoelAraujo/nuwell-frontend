<script lang="ts">
  import { contentScale } from '../../zoom/contentScale.svelte';
  import { equationFormatting } from '../../math/equationFormatting';
  import { renderizarEquacaoAnotada, geometriaAlvos, geometriaNos } from '../../math/annotations/render';
  import { analisarEstruturaEquacao } from '../../math/annotations/structure';
  import { posicionarAnotacoes, rotasAnotacoes, criarContextoRotas } from '../../math/annotations/layout';
  import { projetarChave, projetarSeta } from '../../math/annotations/decoration';
  import {
    medirCaixaFormula,
    medirAlternativasNotas,
    medirNotas,
    observarGeometria,
    prepararPreviasNotas,
    type PreviaNota,
  } from '../../math/annotations/measure';
  import { decorarMarcas } from '../../math/annotations/marks';
  import { revelacaoAnotada } from '../../math/annotations/etapas';
  import type { DocumentoAnotacoesEquacao } from '../../math/annotations/types';
  import type { BlockAppearance, BlockData } from '../../types';
  import 'katex/dist/katex.min.css';
  import './anotacoes.css';

  let {
    latex,
    documento,
    data,
    appearance,
    remedirChave,
    visiveis,
    atributos = {},
  }: {
    latex: string;
    documento?: DocumentoAnotacoesEquacao | null;
    data?: BlockData['equacao'];
    appearance?: BlockAppearance;
    remedirChave?: unknown;
    /** Linhas do `aligned` já reveladas na apresentação; ausente mostra tudo. */
    visiveis?: number;
    /** Atributos de fragmento da apresentação, na própria raiz: uma caixa em volta a achataria. */
    atributos?: Record<string, string | number | boolean | undefined>;
  } = $props();
  const formato = $derived(equationFormatting(data, appearance));
  const fonte = $derived(data?.latex ?? latex);
  const doc = $derived(documento ?? { estilo: 'proximos' as const, alvos: [], comentarios: [] });
  const markup = $derived(renderizarEquacaoAnotada(fonte, doc));
  const instanceId = $props.id();
  const markerId = `${instanceId}-eq-arrow`;
  let medidas = $state<ReturnType<typeof medirNotas>>({});
  let caixaFormula = $state<ReturnType<typeof medirCaixaFormula>>();
  let alternativas = $state<ReturnType<typeof medirAlternativasNotas>>({});
  let previas = $state<Record<string, PreviaNota>>({});
  let area = $state<HTMLDivElement>();
  let dimensions = $state({ width: 1, height: 1 });
  let boxes = $state<Record<string, { x: number; y: number; largura: number; altura: number }>>({});
  let nodeBoxes = $state<Record<string, { x: number; y: number; largura: number; altura: number }>>({});
  const layoutBoxes = $derived({ ...nodeBoxes, ...boxes });
  const structure = $derived(analisarEstruturaEquacao(fonte));
  const formulaBox = $derived.by(() => {
    const root = structure.nos.find((node) => node.tipo === 'equacao');
    return caixaFormula ?? (root ? nodeBoxes[root.id] : undefined);
  });
  const contextoRotas = $derived(criarContextoRotas(doc.alvos, structure, nodeBoxes));
  const notes = $derived(
    posicionarAnotacoes(doc, layoutBoxes, dimensions.width, dimensions.height, {
      formula: formulaBox,
      medidas,
      medidasAlternativas: alternativas,
      obstaculos: contextoRotas.obstaculos,
      adaptarPosicoesManuais: true,
    }),
  );
  const connectors = $derived(
    rotasAnotacoes(doc.estilo, notes, layoutBoxes, dimensions.width, dimensions.height, formulaBox, contextoRotas),
  );
  // As posições saem do documento inteiro: revelar uma linha não move o que já está na tela.
  const revelacao = $derived(visiveis === undefined ? undefined : revelacaoAnotada(fonte, doc, visiveis));
  const marcas = $derived((doc.marcas ?? []).filter((mark) => !revelacao?.marcasOcultas.has(mark.id)));
  $effect(() => {
    const target = area,
      ocultas = revelacao?.linhasOcultas ?? [];
    void markup;
    for (const elemento of target?.querySelectorAll<HTMLElement>('[data-annotation-node]') ?? []) {
      const tokens = (elemento.getAttribute('data-annotation-node') ?? '').split(/\s+/);
      if (tokens.some((token) => ocultas.includes(token))) elemento.style.visibility = 'hidden';
      else if (elemento.style.visibility) elemento.style.visibility = '';
    }
  });
  $effect(() => {
    const target = area,
      document = doc,
      rendered = markup;
    void formato;
    void contentScale.value;
    void remedirChave;
    if (!target || !rendered) return;
    return observarGeometria(target, () => {
      dimensions = { width: target.clientWidth || 1, height: target.clientHeight || 1 };
      boxes = geometriaAlvos(target, document);
      nodeBoxes = geometriaNos(target);
      caixaFormula = medirCaixaFormula(target);
      previas = prepararPreviasNotas(target, document.comentarios);
      alternativas = medirAlternativasNotas(target, document.comentarios);
      medidas = Object.fromEntries(Object.entries(alternativas).map(([id, sizes]) => [id, sizes[0]!]));
      decorarMarcas(target, document);
    });
  });
</script>

<div {...atributos} class="eq-annotations-readonly" bind:this={area}>
  <div
    class="eq-annotations-equation"
    role="math"
    aria-label={fonte}
    style:font-size={`${formato.escala}em`}
    style:color={formato.cor}
    style:text-align={formato.alinhamento}
    style:justify-content={formato.posicao}
    style:align-items={formato.posicaoVertical}
  >
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- HTML do KaTeX sanitizado por renderizarEquacaoAnotada (trust restrito a anotações) -->
    <div class="eq-formula-fit">{@html markup}</div>
  </div>
  <svg class="eq-leaders eq-readonly-leaders" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      {#each marcas as mark (mark.id)}
        {@const box = boxes[mark.alvo]}
        {#if mark.tipo === 'seta' && box}
          {@const seta = projetarSeta(box, dimensions.width, dimensions.height)}
          <marker
            id={`${markerId}-${mark.id}`}
            markerUnits="userSpaceOnUse"
            viewBox="0 0 8 8"
            preserveAspectRatio="none"
            markerWidth={10000 / (seta.vertical ? dimensions.height : dimensions.width)}
            markerHeight={10000 / (seta.vertical ? dimensions.width : dimensions.height)}
            refX="7"
            refY="4"
            orient="auto"
          >
            <path d="M0,0 L0,8 L8,4 z" fill={mark.cor} />
          </marker>
        {/if}
      {/each}
    </defs>
    {#each connectors.filter((item) => !revelacao?.comentariosOcultos.has(item.id)) as route (route.id)}
      {@const nota = notes.find((item) => item.comentario.id === route.id)}
      {@const alvo = boxes[route.comentario.alvo]}
      {#if doc.estilo === 'chaves' && nota && alvo}
        {@const desenho = projetarChave(alvo, nota, dimensions.width, dimensions.height)}
        <path
          class="eq-annotation-brace"
          d={desenho.chave}
          fill="none"
          stroke={route.comentario.cor ?? '#397b8b'}
          stroke-width="2.4"
        />
        <polyline
          class="eq-annotation-connector"
          points={route.pontos.map((p) => `${p.x * 1000},${p.y * 1000}`).join(' ')}
          fill="none"
          stroke={route.comentario.cor ?? '#397b8b'}
          stroke-width="2"
          opacity=".65"
        />
      {:else}
        <polyline
          class="eq-annotation-connector"
          data-annotation-comment={route.id}
          points={route.pontos.map((point) => `${point.x * 1000},${point.y * 1000}`).join(' ')}
          fill="none"
          stroke={route.comentario.cor ?? '#397b8b'}
          stroke-width="2.4"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      {/if}
    {/each}
    {#each marcas as mark (mark.id)}
      {@const box = boxes[mark.alvo]}
      {#if box}<g stroke={mark.cor} fill="none" stroke-width="2.5">
          <rect
            x={(box.x - 0.01) * 1000}
            y={(box.y - 0.015) * 1000}
            width={(box.largura + 0.02) * 1000}
            height={(box.altura + 0.03) * 1000}
            rx="5"
            fill={mark.tipo === 'cor' ? mark.cor : 'none'}
            fill-opacity={mark.tipo === 'cor' ? '.14' : '0'}
          />
          {#if mark.tipo === 'seta'}<path
              class="eq-mark-arrow"
              d={projetarSeta(box, dimensions.width, dimensions.height).caminho}
              fill="none"
              stroke-width="2"
              vector-effect="non-scaling-stroke"
              marker-end={`url(#${markerId}-${mark.id})`}
            />{/if}
          {#if mark.tipo === 'chave'}<path
              d={`M ${box.x * 1000} ${(box.y + box.altura + 0.02) * 1000} Q ${box.x * 1000} ${(box.y + box.altura + 0.07) * 1000} ${(box.x + box.largura / 2) * 1000} ${(box.y + box.altura + 0.07) * 1000} Q ${(box.x + box.largura) * 1000} ${(box.y + box.altura + 0.07) * 1000} ${(box.x + box.largura) * 1000} ${(box.y + box.altura + 0.02) * 1000}`}
            />{/if}
        </g>{/if}
    {/each}
  </svg>
  {#each marcas as mark (mark.id)}
    {@const box = boxes[mark.alvo]}
    {#if mark.tipo === 'rotulo' && box}
      <span
        class="eq-mark-label"
        style:left={`${Math.max(0.2, Math.min(0.8, box.x + box.largura / 2)) * 100}%`}
        style:top={`${Math.min(0.75, box.y + box.altura + 0.025) * 100}%`}
        style:color={mark.cor}
      >
        {mark.rotulo}
      </span>
    {/if}
  {/each}
  {#each notes.filter((nota) => !revelacao?.comentariosOcultos.has(nota.comentario.id)) as item (item.comentario.id)}
    <div
      class="eq-note"
      role="note"
      aria-label={`${item.comentario.titulo}${item.comentario.texto ? ': ' + item.comentario.texto : ''}`}
      data-annotation-comment={item.comentario.id}
      class:eq-note-pending={item.pendente}
      style:width={`${item.largura * 100}%`}
      style:max-width="none"
      style:left={`${item.x * 100}%`}
      style:top={`${item.y * 100}%`}
      style:--note-color={item.comentario.cor ?? '#397b8b'}
    >
      <b>{previas[item.comentario.id]?.titulo ?? item.comentario.titulo}</b>{#if item.comentario.texto}<span
          class="eq-note-body"
        >
          {previas[item.comentario.id]?.texto ?? item.comentario.texto}
        </span>{/if}{#if previas[item.comentario.id]?.resumida}<small>
          Prévia resumida
        </small>{/if}{#if item.pendente}<small>Alvo pendente</small>{/if}
    </div>
  {/each}
  <span class="eq-layout-status" role="status">
    {Object.values(previas).some((item) => item.resumida)
      ? 'Prévia resumida por falta de espaço. Texto completo no editor.'
      : notes.some((item) => item.composicao)
        ? 'Algumas anotações se sobrepõem.'
        : ''}
  </span>
</div>
