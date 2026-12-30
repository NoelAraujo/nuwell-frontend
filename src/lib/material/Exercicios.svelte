<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import { tick, untrack } from 'svelte';
  import CampoMaterial from './CampoMaterial.svelte';
  import { campoDe } from './camposAtivos';
  import { organizarPratica, type Questao } from './pratica';
  import type { ComentarioMaterial, Slide } from '../types';
  import { idioma } from '../state/idioma.svelte';
  import { editor } from '../state/editor.svelte';
  import MathText from '../components/MathText.svelte';
  import TextoMaterial from './TextoMaterial.svelte';

  let { slide, compacto = false, destinoBusca }: {
    slide: Slide;
    compacto?: boolean;
    destinoBusca?: { slideId: number; id: string; inicio?: number; fim?: number };
  } = $props();
  const pt = $derived(idioma.atual === 'pt-BR');
  const t = (br: string, en: string) => (pt ? br : en);
  const pratica = $derived(organizarPratica(slide.material ?? []));
  const visiveis = $derived(pratica.questoes.filter((q) => !compacto || !q.enunciado.blockId));
  let mostrarSugestoes = $state(false);
  let aluno = $state(false);
  let abertos = $state<string[]>([]);
  let excluir = $state('');
  let raiz: HTMLElement;
  const contexto = $derived(
    [
      slide.category,
      slide.secao,
      slide.subsecao,
      ...slide.blocks.flatMap((bloco) => {
        const data = bloco.data as unknown as Record<string, unknown>;
        return [data.titulo, data.title, data.subtitulo, data.subtitle];
      }),
    ]
      .filter((valor): valor is string => typeof valor === 'string')
      .join(' ')
      .toLocaleLowerCase(pt ? 'pt-BR' : 'en-US'),
  );
  const cinematica = $derived(/veloc|aceler|cinem|kinematic|motion|vector|movimento|vetor/.test(contexto));

  const modelosGerais = [
    {
      titulo: t('Praticar um conceito', 'Practice a concept'),
      texto: t(
        'Explique com suas palavras o que significa [conceito]. Dê um exemplo.',
        'Explain in your own words what [concept] means. Give an example.',
      ),
    },
    {
      titulo: t('Resolver e justificar', 'Solve and justify'),
      texto: t(
        'Resolva [problema] e justifique cada etapa do seu raciocínio.',
        'Solve [problem] and justify each step of your reasoning.',
      ),
    },
    {
      titulo: t('Comparar estratégias', 'Compare strategies'),
      texto: t(
        'Resolva [problema] de duas maneiras. Compare as estratégias e indique quando cada uma é útil.',
        'Solve [problem] in two ways. Compare the strategies and say when each is useful.',
      ),
    },
  ];
  const modelosCinematica = [
    {
      titulo: t('Velocidade vetorial média', 'Average velocity vector'),
      texto: t(
        'Uma partícula parte de $\\vec r_0=(2,-1)\\,\\mathrm{m}$ e chega a $\\vec r_1=(14,8)\\,\\mathrm{m}$ em 4 s. Determine o deslocamento e a velocidade vetorial média.',
        'A particle moves from $\\vec r_0=(2,-1)\\,\\mathrm{m}$ to $\\vec r_1=(14,8)\\,\\mathrm{m}$ in 4 s. Find its displacement and average velocity vector.',
      ),
      solucao: t(
        'Δr = r₁ − r₀ = (12, 9) m. Logo, **v̄ = Δr/Δt = (3, 2.25) m/s**. O módulo é 3.75 m/s.',
        'Δr = r₁ − r₀ = (12, 9) m. Thus **v̄ = Δr/Δt = (3, 2.25) m/s**. Its magnitude is 3.75 m/s.',
      ),
    },
    {
      titulo: t('Aceleração constante em 2D', 'Constant acceleration in 2D'),
      texto: t(
        'Um móvel tem $\\vec v_0=(4,6)\\,\\mathrm{m/s}$ e aceleração constante $\\vec a=(-1,2)\\,\\mathrm{m/s^2}$. Encontre a velocidade e o deslocamento após 3 s.',
        'An object has $\\vec v_0=(4,6)\\,\\mathrm{m/s}$ and constant acceleration $\\vec a=(-1,2)\\,\\mathrm{m/s^2}$. Find its velocity and displacement after 3 s.',
      ),
      solucao: t(
        '**v(3) = v₀ + at = (1, 12) m/s**. O deslocamento é **Δr = v₀t + ½at² = (7.5, 27) m**.',
        '**v(3) = v₀ + at = (1, 12) m/s**. The displacement is **Δr = v₀t + ½at² = (7.5, 27) m**.',
      ),
    },
    {
      titulo: t('Leitura de componentes', 'Reading components'),
      texto: t(
        'A posição de um móvel é $\\vec r(t)=(3t,12-2t^2)\\,\\mathrm{m}$. Determine $\\vec v(t)$, $\\vec a(t)$ e o instante em que a componente vertical da velocidade é zero.',
        'An object’s position is $\\vec r(t)=(3t,12-2t^2)\\,\\mathrm{m}$. Find $\\vec v(t)$, $\\vec a(t)$, and when the vertical velocity component is zero.',
      ),
      solucao: t(
        'Derivando componente a componente: **v(t) = (3, −4t) m/s** e **a(t) = (0, −4) m/s²**. A componente vertical zera quando −4t = 0, isto é, **t = 0 s**.',
        'Differentiate each component: **v(t) = (3, −4t) m/s** and **a(t) = (0, −4) m/s²**. The vertical component is zero when −4t = 0, so **t = 0 s**.',
      ),
    },
  ];
  const modelos = $derived(cinematica ? modelosCinematica : modelosGerais);

  function nova(cat: 'solucao' | 'exercicio', texto = '', blockId?: string): ComentarioMaterial {
    const id = 'mat-' + slide.id + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    return { id, cat, texto, ...(blockId ? { blockId } : {}) };
  }
  async function focar(id: string) {
    await tick();
    const el = raiz.querySelector<HTMLElement>('[data-pratica="' + CSS.escape(id) + '"]');
    campoDe(el)?.focar();
    el?.closest('li')?.scrollIntoView({ block: 'nearest' });
  }
  $effect(() => {
    const destino = destinoBusca;
    if (!destino || destino.slideId !== slide.id) return;
    untrack(() => {
      aluno = false;
      const questao = visiveis.find((q) => q.resposta?.id === destino.id);
      if (questao && !abertos.includes(questao.enunciado.id)) {
        abertos = [...abertos, questao.enunciado.id];
      }
      void tick().then(() => {
        if (destinoBusca !== destino) return;
        const campo = raiz?.querySelector(`[data-pratica="${CSS.escape(destino.id)}"]`);
        campoDe(campo)?.focar(destino.inicio, destino.fim);
      });
    });
  });

  function salvar(questoes: Questao[], avulsas = pratica.avulsas) {
    excluir = '';
    editor.salvarPratica(slide.id, questoes, avulsas);
  }
  function adicionarModelo(modelo: { texto: string; solucao?: string } = { texto: '' }, depois?: Questao) {
    const bloco = depois?.enunciado.blockId;
    const enunciado = nova('exercicio', modelo.texto, bloco);
    const resposta = modelo.solucao === undefined ? undefined : nova('solucao', modelo.solucao, bloco);
    const lista = [...pratica.questoes];
    lista.splice(depois ? lista.indexOf(depois) + 1 : lista.length, 0, { enunciado, resposta });
    salvar(lista);
    mostrarSugestoes = false;
    void focar(enunciado.id);
  }
  function mover(q: Questao, direcao: number) {
    const vizinha = visiveis[visiveis.indexOf(q) + direcao];
    if (!vizinha) return;
    const lista = pratica.questoes.map((item) => (item === q ? vizinha : item === vizinha ? q : item));
    salvar(lista);
  }
  function vincular(q: Questao, resposta: ComentarioMaterial) {
    salvar(
      pratica.questoes.map((item) => (item === q ? { ...q, resposta } : item)),
      pratica.avulsas.filter((n) => n.id !== resposta.id),
    );
  }
  function alternar(id: string) {
    abertos = abertos.includes(id) ? abertos.filter((x) => x !== id) : [...abertos, id];
  }
</script>

{#snippet campo(n: ComentarioMaterial, rotulo: string)}
  <div class="exercise-text">
    {#if aluno}
      <TextoMaterial texto={n.texto} />
    {:else}
      <CampoMaterial
        texto={n.texto}
        data-pratica={n.id}
        {rotulo}
        placeholder={n.cat === 'exercicio'
          ? t('Escreva o enunciado…', 'Write the prompt…')
          : t('Escreva a resposta ou explique a solução…', 'Write the answer or explain the solution…')}
        onmudar={(texto) => editor.atualizarComentarioMaterial(slide.id, n.id, { texto })}
      />
    {/if}
  </div>
{/snippet}

<section bind:this={raiz} class="exercises" aria-label={t('Exercícios do material', 'Material exercises')}>
  <header>
    <h2>{t('Exercícios', 'Exercises')}</h2>
    <button
      type="button"
      aria-pressed={aluno}
      onclick={() => {
        aluno = !aluno;
        abertos = [];
        excluir = '';
      }}
    >
      <Icon name={aluno ? 'edit' : 'eye'} />{aluno
        ? t('Voltar à edição', 'Back to editing')
        : t('Ver como aluno', 'Student view')}
    </button>
    {#if !aluno}
      <button type="button" class="add" onclick={() => adicionarModelo()}>
        <Icon name="plus" />{t('Novo exercício', 'New exercise')}
      </button>
    {/if}
  </header>
  {#if !aluno && visiveis.length}
    <p class="hint">
      {t(
        'Clique no texto para editar. Use $ para fórmulas e cole ou arraste imagens.',
        'Click text to edit. Use $ for math and paste or drop images.',
      )}
    </p>
  {/if}
  <ol class="exercise-list">
    {#each visiveis as q, i (q.enunciado.id)}
      {@const id = q.enunciado.id}
      {@const aberto = abertos.includes(id)}
      <li>
        <header>
          <strong>{t('Exercício', 'Exercise')} {String(i + 1).padStart(2, '0')}</strong>
          {#if !aluno}
            <button
              type="button"
              disabled={!i}
              title={t('Mover para cima', 'Move up')}
              aria-label={t('Mover para cima', 'Move up')}
              onclick={() => mover(q, -1)}
            >
              <Icon name="arrow-up" />
            </button>
            <button
              type="button"
              disabled={i === visiveis.length - 1}
              title={t('Mover para baixo', 'Move down')}
              aria-label={t('Mover para baixo', 'Move down')}
              onclick={() => mover(q, 1)}
            >
              <Icon name="arrow-down" />
            </button>
            <button
              type="button"
              title={t('Duplicar exercício', 'Duplicate exercise')}
              aria-label={t('Duplicar exercício', 'Duplicate exercise')}
              onclick={() => adicionarModelo({ texto: q.enunciado.texto, solucao: q.resposta?.texto }, q)}
            >
              <Icon name="copy" />
            </button>
            <button
              type="button"
              class="delete"
              title={t('Excluir exercício', 'Delete exercise')}
              aria-label={t('Excluir exercício', 'Delete exercise')}
              onclick={() => (excluir = id)}
            >
              <Icon name="trash" />
            </button>
          {/if}
        </header>
        {@render campo(q.enunciado, t('Enunciado do exercício ', 'Exercise prompt ') + (i + 1))}
        {#if !aluno || q.resposta?.texto.trim()}
          <button type="button" class="toggle" aria-expanded={aberto} onclick={() => alternar(id)}>
            <Icon name="check-circle" />{t('Gabarito', 'Answer key')}
            {#if !aluno && !q.resposta?.texto.trim()}<small>{t('Sem resposta', 'No answer yet')}</small>{/if}
            <Icon name="down" />
          </button>
          {#if aberto}
            <div class="exercise-text">
              {#if aluno}
                <TextoMaterial texto={q.resposta?.texto ?? ''} />
              {:else}
                <CampoMaterial
                  texto={q.resposta?.texto ?? ''}
                  data-pratica={q.resposta?.id}
                  rotulo={t('Resposta ', 'Answer ') + (i + 1)}
                  placeholder={t(
                    'Escreva a resposta ou explique a solução…',
                    'Write the answer or explain the solution…',
                  )}
                  onmudar={(texto) => {
                    if (q.resposta) editor.atualizarComentarioMaterial(slide.id, q.resposta.id, { texto });
                    else if (texto) vincular(q, nova('solucao', texto, q.enunciado.blockId));
                  }}
                />
              {/if}
            </div>
            {#if !aluno && q.resposta}
              <button type="button" class="delete" onclick={() => (excluir = q.resposta!.id)}>
                {t('Remover resposta', 'Remove answer')}
              </button>
            {/if}
          {/if}
        {/if}
        {#if excluir === id || excluir === q.resposta?.id}
          <div class="confirm">
            {excluir === id
              ? t('Excluir exercício e gabarito?', 'Delete exercise and answer?')
              : t('Remover resposta?', 'Remove answer?')}
            <button type="button" onclick={() => (excluir = '')}>{t('Cancelar', 'Cancel')}</button>
            <button
              type="button"
              class="delete"
              onclick={() =>
                salvar(
                  excluir === id
                    ? pratica.questoes.filter((x) => x !== q)
                    : pratica.questoes.map((x) => (x === q ? { enunciado: q.enunciado } : x)),
                )}
            >
              {t('Excluir', 'Delete')}
            </button>
          </div>
        {/if}
      </li>
    {:else}
      <li class="empty">{t('Este slide ainda não tem exercícios.', 'No exercises for this slide yet.')}</li>
    {/each}
  </ol>
  {#if !aluno}
    {#each pratica.avulsas.filter((n) => !compacto || !n.blockId) as n (n.id)}
      <h3>{t('Resposta sem exercício', 'Unassigned answer')}</h3>
      {@render campo(n, t('Resposta sem exercício', 'Unassigned answer'))}
      <select
        aria-label={t('Vincular resposta', 'Assign answer')}
        onchange={(e) => {
          const q = visiveis.find((x) => x.enunciado.id === e.currentTarget.value);
          if (q) {
            if (!abertos.includes(q.enunciado.id)) alternar(q.enunciado.id);
            vincular(q, n);
            void focar(n.id);
          }
        }}
      >
        <option value="">{t('Vincular ao exercício…', 'Assign to exercise…')}</option>
        {#each visiveis as q, i}
          {#if !q.resposta && q.enunciado.blockId === n.blockId}<option value={q.enunciado.id}>
              {t('Exercício', 'Exercise')}
              {i + 1}
            </option>{/if}
        {/each}
      </select>
    {/each}
  {/if}
  {#if !compacto && !aluno}
    <button
      type="button"
      class="toggle"
      aria-expanded={mostrarSugestoes}
      onclick={() => (mostrarSugestoes = !mostrarSugestoes)}
    >
      <Icon name="bulb" />{t('Exercícios sugeridos', 'Suggested exercises')}<Icon name="down" />
    </button>
    {#if mostrarSugestoes}
      {#each modelos as modelo}
        <button type="button" class="template" onclick={() => adicionarModelo(modelo)}>
          <strong><MathText text={modelo.titulo} /></strong><span><MathText text={modelo.texto} /></span><Icon name="plus" />
        </button>
      {/each}
    {/if}
  {/if}
</section>

<style>
  .exercises {
    min-width: 0;
    color: var(--material-slide-ink);
    font: 400 var(--font-size-md)/1.5 var(--font-ui);
  }
  header {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }
  header > :first-child {
    margin: 0 auto 0 0;
  }
  h2 {
    font-size: var(--font-size-lg);
  }
  button {
    padding: 6px;
    gap: 6px;
    color: var(--material-slide-muted);
    border: 1px solid transparent;
    background: transparent;
    border-radius: var(--radius-sm);
    font-size: var(--font-size-sm);
  }
  button :global(svg) {
    width: 16px;
    height: 16px;
    flex: none;
  }
  button:hover {
    background: var(--n-100);
    color: var(--material-azul);
  }
  .delete:hover {
    color: var(--danger, #b83b46);
  }
  .add {
    padding: 6px 10px;
    border-color: var(--material-linha);
    color: var(--material-azul);
  }
  ol {
    margin: 16px 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: block;
    min-width: 0;
    margin: 0 0 14px;
    border: 1px solid var(--material-linha);
    border-radius: var(--radius-md);
    background: var(--n-0);
  }
  li.empty {
    border: 0;
    color: var(--material-slide-muted);
  }
  li header {
    padding: 5px 10px 5px 16px;
    background: var(--n-50);
    border-bottom: 1px solid var(--material-linha);
    border-radius: var(--radius-md) var(--radius-md) 0 0;
    font-size: var(--font-size-sm);
    color: var(--material-slide-muted);
  }
  .exercise-text {
    display: block;
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    overflow: visible;
    overflow-wrap: anywhere;
    padding: 16px 20px;
    font: 400 var(--material-corpo)/1.65 var(--font-serif);
  }
  .hint,
  small {
    color: var(--material-slide-muted);
    font-size: var(--font-size-xs);
  }
  .exercise-text:focus-within {
    box-shadow: inset 3px 0 var(--material-azul);
    background: var(--n-50);
  }
  .exercise-text :global(.campo-material-fonte),
  .exercise-text :global(.campo-material-pronto) {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .exercise-text :global(.texto-material) {
    overflow-x: auto;
  }
  button:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .confirm {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    padding: 8px 14px;
    flex-wrap: wrap;
    background: var(--n-50);
  }
  .confirm .delete {
    color: var(--danger, #b83b46);
  }
  li .toggle {
    padding: 10px 16px;
    color: var(--material-slide-muted);
  }
  li .toggle[aria-expanded='true'] {
    color: var(--material-azul);
  }
  li > .delete {
    margin: 0 12px 8px;
  }
  .toggle,
  .template {
    display: flex;
    justify-content: flex-start;
    text-align: left;
    width: 100%;
    padding: 12px 8px;
    border-radius: 0;
    border-top: 1px solid var(--material-linha);
    color: inherit;
    font-weight: 500;
    gap: 10px;
  }
  .toggle :global(svg:last-child) {
    margin-left: auto;
  }
  .toggle[aria-expanded='true'] :global(svg:last-child) {
    transform: rotate(180deg);
  }
  .template {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 4px 12px;
    padding-left: 34px;
  }
  .template span {
    grid-column: 1;
    color: var(--material-slide-muted);
    font-weight: 400;
  }
  .template :global(svg) {
    grid-column: 2;
    grid-row: 1/3;
    color: var(--material-azul);
  }
</style>
