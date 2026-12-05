<script lang="ts">
  import type { BlockId, Slide } from '../types';
  import { editor } from '../state/editor.svelte';
  import { idioma } from '../state/idioma.svelte';
  import { cssDaGrade, VAZIO, type Grade } from '../deck/grade';
  import { idDeSlide } from '../deck/ndjson';
  import { sangriaDoSlide } from '../deck/sangria';
  import {
    areasDeComposicao,
    gradeAoPassar,
    materializarComposicao,
    restaurarAlturaDoTitulo,
    separarArea,
    unificarAreas,
    type SelecaoDeComposicao,
  } from '../deck/composicaoExperimental';
  import Icon from './Icon.svelte';
  import { swapLabel } from './deckSlideConsultas';

  let {
    slide,
    onpreview,
    onselecao,
    onajustardivisorias,
  }: {
    slide: Slide;
    onpreview: (preview: { slideId: number; grade: Grade } | null) => void;
    onajustardivisorias: () => void;
    onselecao: (selecao: SelecaoDeComposicao | null) => void;
  } = $props();

  const linhasFixas = $derived(!slide.grid.rolagem && (slide.layout !== 'coluna' || slide.grid.vagas !== undefined));
  const podeAjustarDivisorias = $derived(
    slide.grid.colunas.length > 1 || (linhasFixas && slide.grid.linhas.length > 1),
  );
  const sangria = $derived(sangriaDoSlide(slide));
  const pt = $derived(idioma.atual === 'pt-BR');
  const areas = $derived(areasDeComposicao(slide.grid));
  const tamanho = $derived(Math.max(5, Math.ceil(Math.sqrt(areas.length))));
  const celulas = $derived(Array.from({ length: tamanho * tamanho }, (_, i) => i));
  const nomes = $derived(new Map(slide.blocks.map((bloco) => [bloco.id, swapLabel(bloco)])));
  let modo = $state<'passe' | 'desenho' | 'unir'>('passe');
  let editandoPasse = $state(false);
  let rascunhoPasse = $state.raw<Grade | null>(null);
  let celulaEscolhida = $state<number | null>(null);
  let hover = $state<number | null>(null);
  let proporcao = $state<number | null>(null);
  const proporcoes = [2, 1, 0.5] as const;
  const baseProporcional = $derived(rascunhoPasse ?? slide.grid);
  function gradeProporcional(peso: number): Grade {
    const base = baseProporcional;
    return {
      ...base,
      colunas: base.colunas.map((_, c) => (peso === 1 ? 1 : Math.pow(peso, 0.5 - c / (base.colunas.length - 1)))),
    };
  }
  let selecionados = $state<BlockId[]>([]);
  let desenho = $state<string[][]>([]);
  let bloco = $state<BlockId>('');
  let inicio = $state<number | null>(null);
  let arrastando = $state<number | null>(null);
  let mensagem = $state('');
  const linhas = (i: number) => Math.floor(i / tamanho) + 1;
  const colunas = (i: number) => (i % tamanho) + 1;
  const candidatoPasse = $derived(
    editandoPasse && hover !== null && !rascunhoPasse ? gradeAoPassar(slide, linhas(hover), colunas(hover)) : null,
  );
  const gradeDesenhada = $derived(
    modo === 'desenho' && desenho.length && inicio === null ? materializarComposicao(desenho, areas) : null,
  );
  const previa = $derived(
    editandoPasse
      ? (rascunhoPasse ?? candidatoPasse ?? (proporcao === null ? null : gradeProporcional(proporcao)))
      : gradeDesenhada,
  );
  const celulaDestacada = $derived(celulaEscolhida ?? (rascunhoPasse ? null : hover));
  const gradeExibida = $derived(previa ?? slide.grid);
  const cssPrevia = $derived(cssDaGrade({ ...gradeExibida, rolagem: false }));
  const unida = $derived(unificarAreas(slide.grid, selecionados));
  const separada = $derived(selecionados.length === 1 ? separarArea(slide.grid, selecionados[0]!) : null);
  const titulo = $derived(restaurarAlturaDoTitulo(slide));
  const css = $derived(cssDaGrade(slide.grid));
  const caixa = $derived(inicio === null || hover === null ? null : caixaEntre(inicio, hover));
  const sobrepoe = $derived(
    caixa !== null &&
      desenho.some((linha, l) => linha.some((id, c) => id !== VAZIO && id !== bloco && dentro(caixa!, l, c))),
  );

  $effect(() => {
    const grade = sangria ? null : previa;
    onpreview(grade ? { slideId: slide.id, grade } : null);
    return () => onpreview(null);
  });

  $effect(() => {
    // Uma edição externa invalida a seleção anterior, mesmo quando o slide continua aberto.
    void slide.grid;
    cancelarPasse();
    selecionados = [];
  });

  $effect(() => {
    onselecao(!sangria && modo === 'unir' ? { selecionados, alternar } : null);
    return () => onselecao(null);
  });

  function alternar(id: BlockId) {
    mensagem = '';
    selecionados = selecionados.includes(id) ? selecionados.filter((item) => item !== id) : [...selecionados, id];
  }

  function cancelarPasse() {
    editandoPasse = false;
    rascunhoPasse = null;
    celulaEscolhida = null;
    hover = null;
    proporcao = null;
  }

  function iniciarPasse() {
    mensagem = '';
    editandoPasse = true;
  }

  function abrir(novo: typeof modo) {
    modo = novo;
    cancelarPasse();
    inicio = null;
    arrastando = null;
    selecionados = [];
    mensagem = '';
    if (novo === 'desenho') {
      desenho = Array.from({ length: tamanho }, () => Array<string>(tamanho).fill(VAZIO));
      bloco = areas[0]?.id ?? '';
    }
  }

  function aplicar(grade: Grade | null, texto: string) {
    if (!grade || editor.slide.id !== slide.id) return;
    const resultado = editor.aplicarOperacoes([{ op: 'grid', s: idDeSlide(slide.id), g: $state.snapshot(grade) }]);
    if (!resultado.ok) {
      mensagem = resultado.erro;
      return;
    }
    editor.clearSwapSource();
    abrir(modo);
    mensagem = texto;
    editor.announcement = texto;
  }

  function encaixarNaGrade() {
    const atual = slide.blocks.find((item) => item.id === sangria?.id);
    if (!atual) return;
    const dados =
      atual.type === 'vazado' || atual.type === 'dinamico'
        ? { ...atual.data, tela: { ...atual.data.tela, modo: 'grade' } }
        : { ...atual.data, sangria: false };
    const resultado = editor.updateBlockContent(slide.id, atual.id, $state.snapshot(dados));
    mensagem = resultado.ok ? (pt ? 'Bloco encaixado na grade.' : 'Block placed in the grid.') : resultado.erro;
  }

  function caixaEntre(a: number, b: number) {
    return {
      l0: Math.min(linhas(a), linhas(b)) - 1,
      l1: Math.max(linhas(a), linhas(b)),
      c0: Math.min(colunas(a), colunas(b)) - 1,
      c1: Math.max(colunas(a), colunas(b)),
    };
  }

  function dentro(ret: ReturnType<typeof caixaEntre>, l: number, c: number) {
    return l >= ret.l0 && l < ret.l1 && c >= ret.c0 && c < ret.c1;
  }

  function pintar(i: number) {
    if (!bloco) return;
    if (inicio === null) {
      inicio = i;
      hover = i;
      return;
    }
    const ret = caixaEntre(inicio, i);
    inicio = null;
    if (desenho.some((linha, l) => linha.some((id, c) => id !== VAZIO && id !== bloco && dentro(ret, l, c)))) {
      mensagem = pt ? 'Escolha uma área livre.' : 'Choose an empty area.';
      return;
    }
    desenho = desenho.map((linha, l) => linha.map((id, c) => (dentro(ret, l, c) ? bloco : id === bloco ? VAZIO : id)));
    const proximo = areas.find(({ id }) => !desenho.some((linha) => linha.includes(id)));
    if (proximo) bloco = proximo.id;
    mensagem = '';
  }

  function indiceNoPonteiro(event: PointerEvent) {
    const alvo = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-celula]');
    if (!alvo || !(event.currentTarget as HTMLElement).contains(alvo)) return null;
    return Number(alvo.dataset.celula);
  }

  function iniciarArrasto(event: PointerEvent) {
    if (modo !== 'desenho' || event.button !== 0 || inicio !== null || !bloco) return;
    const i = indiceNoPonteiro(event);
    if (i === null) return;
    arrastando = event.pointerId;
    inicio = i;
    hover = i;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function moverArrasto(event: PointerEvent) {
    if (arrastando !== event.pointerId) return;
    hover = indiceNoPonteiro(event);
  }

  function finalizarArrasto(event: PointerEvent) {
    if (arrastando !== event.pointerId) return;
    arrastando = null;
    const i = indiceNoPonteiro(event);
    if (i === null || i === inicio) {
      if (i === null) inicio = null;
      return;
    }
    pintar(i);
  }

  function clicarCelula(event: MouseEvent, i: number) {
    if (modo === 'passe') {
      if (!editandoPasse) return;
      const grade = gradeAoPassar(slide, linhas(i), colunas(i));
      if (!grade) return;
      rascunhoPasse = grade;
      celulaEscolhida = i;
    } else if (event.target === event.currentTarget || event.detail === 0) {
      pintar(i);
    }
  }
</script>

<div class="experimental">
  {#if sangria}
    <div class="aviso">
      <p>{pt ? 'O bloco está ocupando o slide inteiro.' : 'The block fills the entire slide.'}</p>
      <button type="button" onclick={encaixarNaGrade}>
        <Icon name="fit" />{pt ? 'Encaixar bloco na grade' : 'Place block in the grid'}
      </button>
    </div>
  {/if}
  <section class="modos-card">
    <div class="modos" role="group" aria-label={pt ? 'Ferramentas de composição' : 'Composition tools'}>
      <button type="button" aria-pressed={modo === 'passe'} disabled={Boolean(sangria)} onclick={() => abrir('passe')}>
        <Icon name="grid" /><span>{pt ? 'Passe e clique' : 'Hover and click'}</span>
      </button>
      <button
        type="button"
        aria-pressed={modo === 'desenho'}
        disabled={!areas.length || Boolean(sangria)}
        onclick={() => abrir('desenho')}
      >
        <Icon name="edit" /><span>{pt ? 'Desenhar áreas' : 'Draw areas'}</span>
      </button>
      <button
        type="button"
        aria-pressed={modo === 'unir'}
        disabled={!areas.length || Boolean(sangria)}
        onclick={() => abrir('unir')}
      >
        <Icon name="organize" /><span>{pt ? 'Unificar e separar' : 'Merge and split'}</span>
      </button>
    </div>
  </section>

  {#if !sangria}
    <div class="ferramenta">
      {#if modo === 'unir'}
        <p>
          {pt
            ? 'Selecione na grade ou no slide os blocos que formam um retângulo. Para separar, selecione uma área unificada.'
            : 'Select blocks that form a rectangle in the grid or on the slide. To split, select a merged area.'}
        </p>
        <div
          class="mapa"
          style:grid-template-columns={css.columns}
          style:grid-template-rows={cssDaGrade({ ...slide.grid, rolagem: false }).rows}
        >
          {#each areas as area (area.id)}
            <button
              type="button"
              aria-pressed={selecionados.includes(area.id)}
              style:grid-column={`${area.caixa.c0 + 1} / ${area.caixa.c1 + 1}`}
              style:grid-row={`${area.caixa.l0 + 1} / ${area.caixa.l1 + 1}`}
              onclick={() => alternar(area.id)}
            >
              {area.membros.map((id) => nomes.get(id)).join(' · ')}
            </button>
          {/each}
        </div>
        <div class="commands">
          <button
            type="button"
            disabled={!unida}
            onclick={() => aplicar(unida, pt ? 'Blocos unificados.' : 'Blocks merged.')}
          >
            {pt ? 'Unificar blocos' : 'Merge blocks'}
          </button>
          <button
            type="button"
            disabled={!separada}
            onclick={() => aplicar(separada, pt ? 'Blocos separados.' : 'Blocks split.')}
          >
            {pt ? 'Separar blocos' : 'Split blocks'}
          </button>
        </div>
      {:else}
        {#if modo === 'desenho' || editandoPasse}
          <p>
            {modo === 'passe'
              ? pt
                ? 'Passe pelas células para pré-visualizar. Clique para escolher uma grade e depois salve.'
                : 'Hover over the cells to preview. Click to choose a grid, then save.'
              : pt
                ? 'Escolha um bloco e arraste entre dois cantos. Pelo teclado, confirme os dois cantos com Enter.'
                : 'Choose a block and drag between two corners. With the keyboard, confirm both corners with Enter.'}
          </p>
        {/if}
        {#if modo === 'desenho'}
          <label class="seletor-bloco">
            <span>{pt ? 'Bloco para desenhar' : 'Block to place'}</span>
            <select
              bind:value={bloco}
              onchange={() => {
                inicio = null;
                mensagem = '';
              }}
            >
              {#each areas as area, i (area.id)}
                {@const nome = area.membros.map((id) => nomes.get(id)).join(' · ')}
                {@const caracteres = Array.from(nome)}
                <option value={area.id} title={nome}>
                  {i + 1}. {caracteres.length > 20 ? caracteres.slice(0, 20).join('').trimEnd() + '...' : nome}
                </option>
              {/each}
            </select>
          </label>
        {/if}
        <div class="grade-e-previa">
          {#if modo === 'desenho' || editandoPasse}
            <div class="grade-controle">
              <div
                class="caixinha"
                class:desenho={modo === 'desenho'}
                style:grid-template-columns={`repeat(${tamanho}, minmax(0, 1fr))`}
                role="group"
                aria-label={pt ? 'Caixinha da grade' : 'Grid picker'}
                onpointerdown={iniciarArrasto}
                onpointermove={moverArrasto}
                onpointerup={finalizarArrasto}
                onpointercancel={() => {
                  arrastando = null;
                  inicio = null;
                }}
                onpointerleave={() => {
                  if (arrastando === null) hover = null;
                }}
                onfocusout={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) hover = null;
                }}
              >
                {#each celulas as i (i)}
                  {@const l = linhas(i)}
                  {@const c = colunas(i)}
                  {@const pintada =
                    modo === 'desenho' ? areas.findIndex(({ id }) => id === desenho[l - 1]?.[c - 1]) + 1 : 0}
                  <button
                    type="button"
                    data-celula={i}
                    class:pintada={Boolean(pintada)}
                    class:previa={modo === 'passe'
                      ? celulaDestacada !== null && l <= linhas(celulaDestacada) && c <= colunas(celulaDestacada)
                      : caixa !== null && dentro(caixa, l - 1, c - 1)}
                    class:invalida={modo === 'passe'
                      ? !rascunhoPasse && hover !== null && candidatoPasse === null
                      : sobrepoe}
                    aria-label={modo === 'passe'
                      ? pt
                        ? `${l} ${l === 1 ? 'linha' : 'linhas'} por ${c} ${c === 1 ? 'coluna' : 'colunas'}`
                        : `${l} ${l === 1 ? 'row' : 'rows'} by ${c} ${c === 1 ? 'column' : 'columns'}`
                      : pt
                        ? `Linha ${l}, coluna ${c}`
                        : `Row ${l}, column ${c}`}
                    aria-disabled={modo === 'passe' && l * c < areas.length}
                    aria-pressed={modo === 'passe' ? celulaEscolhida === i : undefined}
                    onpointerenter={() => {
                      if (arrastando === null) hover = i;
                    }}
                    onfocus={() => (hover = i)}
                    onclick={(event) => clicarCelula(event, i)}
                  >
                    {pintada || ''}
                  </button>
                {/each}
              </div>
              {#if modo === 'passe'}
                <p class="medida" aria-live="polite">
                  {celulaDestacada === null
                    ? '\u00a0'
                    : celulaEscolhida !== null || candidatoPasse
                      ? `${linhas(celulaDestacada)} × ${colunas(celulaDestacada)}`
                      : pt
                        ? 'Espaço insuficiente para os blocos.'
                        : 'Too few cells for the blocks.'}
                </p>
              {/if}
            </div>
          {/if}
          <div class="previa-slide">
            <span class="rotulo">{previa ? (pt ? 'Prévia' : 'Preview') : pt ? 'Grade atual' : 'Current grid'}</span>
            <div
              class="mapa mapa-previa"
              aria-label={pt ? 'Prévia da grade' : 'Grid preview'}
              role="img"
              style:grid-template-columns={cssPrevia.columns}
              style:grid-template-rows={cssPrevia.rows}
            >
              {#each areasDeComposicao(gradeExibida) as area (area.id)}
                <div
                  style:grid-column={`${area.caixa.c0 + 1} / ${area.caixa.c1 + 1}`}
                  style:grid-row={`${area.caixa.l0 + 1} / ${area.caixa.l1 + 1}`}
                >
                  {area.membros.map((id) => nomes.get(id)).join(' · ')}
                </div>
              {/each}
              {#each gradeExibida.vagas ?? [] as vaga (`${vaga.l0}:${vaga.c0}`)}
                <div
                  class="vaga"
                  style:grid-column={`${vaga.c0 + 1} / ${vaga.c1 + 1}`}
                  style:grid-row={`${vaga.l0 + 1} / ${vaga.l1 + 1}`}
                ></div>
              {/each}
            </div>
          </div>
        </div>
        {#if modo === 'passe'}
          {#if editandoPasse && baseProporcional.colunas.length > 1}
            <div
              class="commands proporcoes"
              role="group"
              aria-label={pt ? 'Proporções das colunas atuais' : 'Current column proportions'}
            >
              <span class="rotulo">{pt ? 'Proporção das colunas' : 'Column proportions'}</span>
              {#each proporcoes as peso, i (peso)}
                <button
                  type="button"
                  onfocus={() => (proporcao = peso)}
                  onblur={() => (proporcao = null)}
                  onpointerenter={() => (proporcao = peso)}
                  onpointerleave={() => (proporcao = null)}
                  onclick={() => (rascunhoPasse = gradeProporcional(peso))}
                >
                  {pt
                    ? ['Alargar à esquerda', 'Igualar colunas', 'Alargar à direita'][i]
                    : ['Wider left', 'Equal columns', 'Wider right'][i]}
                </button>
              {/each}
            </div>
          {/if}
          <div class="commands">
            {#if editandoPasse}
              <button
                type="button"
                class="confirmar"
                disabled={!rascunhoPasse}
                onclick={() => aplicar(rascunhoPasse, pt ? 'Grade salva.' : 'Grid saved.')}
              >
                <Icon name="check" />{pt ? 'Salvar' : 'Save'}
              </button>
              <button type="button" onclick={cancelarPasse}>{pt ? 'Cancelar' : 'Cancel'}</button>
            {:else}
              <button type="button" onclick={iniciarPasse}>
                <Icon name="edit" />{pt ? 'Editar' : 'Edit'}
              </button>
            {/if}
          </div>
        {:else}
          <button
            type="button"
            class="confirmar"
            disabled={!gradeDesenhada}
            onclick={() => aplicar(gradeDesenhada || null, pt ? 'Áreas aplicadas.' : 'Areas applied.')}
          >
            <Icon name="check" />{pt ? 'Aplicar áreas' : 'Apply areas'}
          </button>
        {/if}
      {/if}
    </div>
  {/if}
  <div class="commands ajustes">
    <button
      type="button"
      disabled={editandoPasse || Boolean(sangria) || !podeAjustarDivisorias}
      onclick={onajustardivisorias}
    >
      <Icon name="sliders" />{pt ? 'Ajustar divisórias' : 'Adjust dividers'}
    </button>
    <button
      type="button"
      disabled={editandoPasse || !titulo}
      onclick={() => aplicar(titulo, pt ? 'Altura do título restaurada.' : 'Title height restored.')}
    >
      <Icon name="heading" />{pt ? 'Restaurar altura do título' : 'Restore title height'}
    </button>
    <button
      type="button"
      disabled={editandoPasse ||
        Boolean(sangria) ||
        slide.grid.rolagem ||
        (slide.layout === 'coluna' && slide.grid.vagas === undefined) ||
        slide.grid.linhas.length < 2}
      onclick={() =>
        aplicar(
          { ...slide.grid, linhas: slide.grid.linhas.map(() => 1) },
          pt ? 'Alturas igualadas.' : 'Row heights equalized.',
        )}
    >
      <Icon name="arrow-up-down" />{pt ? 'Igualar altura das linhas' : 'Equalize row heights'}
    </button>
    <button
      type="button"
      disabled={editandoPasse || !editor.podeDesfazer}
      onclick={() => {
        if (editor.desfazer()) abrir(modo);
      }}
    >
      <Icon name="undo" />{pt ? 'Desfazer' : 'Undo'}
    </button>
  </div>
  <p role="status">
    {mensagem ||
      (modo === 'unir' && selecionados.length > 1 && !unida
        ? pt
          ? 'A seleção precisa formar um retângulo sem espaços vazios.'
          : 'The selection must form a rectangle with no gaps.'
        : '')}
  </p>
</div>

<style>
  .experimental,
  .ferramenta {
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  .experimental p {
    margin: 0;
    color: var(--muted);
    font-size: var(--font-size-md);
    line-height: 1.45;
  }
  .experimental p:empty {
    display: none;
  }
  .ferramenta,
  .aviso,
  .modos-card {
    padding: 14px 16px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  }
  .aviso {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .modos {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 3px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--surface-sunken);
  }
  .modos button {
    flex: 1 1 auto;
    min-height: 32px;
    padding-inline: 10px;
    border-color: transparent;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    font-size: 12.5px;
    font-weight: 600;
  }
  .experimental button {
    gap: 6px;
  }
  .experimental button :global(svg) {
    width: 15px;
    height: 15px;
    flex: none;
  }
  .modos button[aria-pressed='true'] {
    color: var(--accent-ink);
    border-color: transparent;
    background: var(--panel);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.1);
  }
  .commands {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .commands button,
  .aviso button,
  .confirmar {
    padding: 4px 9px;
    font-size: var(--font-size-sm);
  }
  .confirmar {
    justify-self: start;
  }
  .confirmar:not(:disabled) {
    color: var(--accent-ink);
    background: var(--accent-soft);
    border-color: var(--accent);
    font-weight: 600;
  }
  .seletor-bloco {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-self: start;
    gap: 6px 8px;
    color: var(--muted);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }
  .seletor-bloco select {
    width: 9rem;
    max-width: 100%;
    min-width: 0;
    min-height: 32px;
    padding-inline: 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font-weight: 400;
    text-overflow: ellipsis;
  }
  .grade-e-previa {
    display: flex;
    flex-wrap: wrap;
    align-items: start;
    gap: 12px;
  }
  .grade-controle {
    flex: 1 1 150px;
    min-width: 0;
    max-width: 225px;
  }
  .previa-slide {
    flex: 1 1 180px;
    min-width: 0;
    display: grid;
    gap: 6px;
  }
  .rotulo {
    color: var(--muted);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }
  .proporcoes .rotulo {
    flex-basis: 100%;
  }
  .experimental .medida {
    min-height: 1.45em;
    margin-top: 5px;
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
  }
  .caixinha,
  .mapa {
    display: grid;
    gap: 4px;
    padding: 7px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--surface-sunken);
    min-width: 0;
  }
  .caixinha.desenho {
    touch-action: none;
  }
  .caixinha button {
    min-width: 0;
    min-height: 26px;
    padding: 0;
    background: var(--panel);
    border-radius: var(--radius-sm);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }
  .caixinha .pintada {
    background: var(--accent-soft);
    color: var(--accent-ink);
  }
  .caixinha .previa,
  .mapa button[aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--accent-ink);
    border-color: var(--accent);
  }
  .caixinha .previa.invalida {
    border-style: dashed;
    background: var(--panel);
  }
  .caixinha button[aria-disabled='true']:not(.previa) {
    opacity: 0.58;
  }
  .mapa {
    height: 150px;
  }
  .mapa button,
  .mapa-previa > div {
    min-height: 0;
    min-width: 0;
    overflow: hidden;
    padding: 3px 6px;
    font-size: var(--font-size-sm);
  }
  .mapa-previa {
    height: 126px;
  }
  .mapa-previa > div {
    border: 1px solid var(--line);
    background: var(--panel);
    border-radius: var(--radius-sm);
  }
  .mapa-previa > .vaga {
    border-style: dashed;
    background: transparent;
  }
  .ajustes {
    padding-top: 10px;
    border-top: 1px solid var(--line);
  }
  @media (hover: hover) {
    .modos button:hover:not(:disabled):not([aria-pressed='true']) {
      background: var(--surface-hover);
      color: var(--ink);
    }
  }
</style>
