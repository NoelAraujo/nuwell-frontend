<script lang="ts">
  import MathText from '../../components/MathText.svelte';
  import type { DadosAtividade } from './modelo';
  import {
    calcularPorcentagemOpcao,
    idDaAlternativa,
    letraDaAlternativa,
    resolverIndiceCorretoExibido,
  } from './formatacao';
  import {
    isOpenResponseProgress,
    isPoolProgress,
    isQuizProgress,
    type InteractiveActivityProgress,
  } from '../../backend/liveActivity';

  interface Props {
    dados: DadosAtividade;
    /** Progresso da sessão ao vivo DESTE bloco, quando houver. */
    progresso?: InteractiveActivityProgress | null;
    /** Mostra qual alternativa é a correta antes de o quiz encerrar (forçado). */
    revelarCorreta?: boolean;
    /** Exibe botão discreto de olho para o professor alternar a visualização do gabarito no palco. */
    permitirAlternarGabarito?: boolean;
    /** Quantidade de blocos do slide vinculados ao enunciado; `0` esconde o selo. */
    vinculados?: number;
    idioma?: 'pt-BR' | 'en-US';
    /** Ações ao vivo; sem `interativo` (miniatura, prévia, edição) os botões não aparecem. */
    interativo?: boolean;
    oniniciar?: () => void;
    onencerrar?: () => void;
    onmonitor?: () => void;
    monitorVisivel?: boolean;
  }
  let {
    dados,
    progresso = null,
    revelarCorreta = false,
    permitirAlternarGabarito = false,
    vinculados = 0,
    idioma = 'pt-BR',
    interativo = false,
    oniniciar,
    onencerrar,
    onmonitor,
    monitorVisivel = false,
  }: Props = $props();

  const en = $derived(idioma === 'en-US');
  const texto = $derived(
    en
      ? {
          aoVivo: 'Live',
          encerrada: 'Ended',
          vinculados: (n: number) => `${n} linked block${n === 1 ? '' : 's'}`,
          respostas: (n: number) => `${n} response${n === 1 ? '' : 's'}`,
          dica: 'Students answer on their phones; responses show in the monitor.',
          semTexto: 'Photo only',
          dicaSequencia: 'Students tap the graph vertices in order, on their phones.',
          iniciar: 'Start activity',
          iniciarCurto: 'Start',
          encerrar: 'End activity',
          encerrarCurto: 'End',
          monitor: 'Show monitor',
          monitorCurto: 'Monitor',
          ocultar: 'Hide monitor',
          mostrarGabarito: 'Show answer',
          ocultarGabarito: 'Hide answer',
          votos: (n: number) => `${n} vote${n === 1 ? '' : 's'}`,
        }
      : {
          aoVivo: 'Ao vivo',
          encerrada: 'Encerrada',
          vinculados: (n: number) => `${n} bloco${n === 1 ? '' : 's'} no enunciado`,
          respostas: (n: number) => `${n} resposta${n === 1 ? '' : 's'}`,
          dica: 'Os alunos respondem no celular; as respostas aparecem no monitor.',
          semTexto: 'Só foto',
          dicaSequencia: 'Os alunos tocam nos vértices do grafo em ordem, no celular.',
          iniciar: 'Iniciar atividade',
          iniciarCurto: 'Iniciar',
          encerrar: 'Encerrar atividade',
          encerrarCurto: 'Encerrar',
          monitor: 'Abrir monitor',
          monitorCurto: 'Monitor',
          ocultar: 'Ocultar monitor',
          mostrarGabarito: 'Mostrar gabarito',
          ocultarGabarito: 'Ocultar gabarito',
          votos: (n: number) => `${n} voto${n === 1 ? '' : 's'}`,
        },
  );

  const ativa = $derived(progresso?.activity.status === 'active');
  const encerrada = $derived(progresso?.activity.status === 'ended');
  const opcoes = $derived(dados.opcoes ?? []);
  const contagens = $derived(
    isQuizProgress(progresso) || isPoolProgress(progresso) ? progresso.summary.optionCounts : null,
  );
  const totalRespondido = $derived(
    isQuizProgress(progresso) || isPoolProgress(progresso) ? progresso.summary.totalAnswered : 0,
  );
  let gabaritoVisivel = $state(false);
  const podeAlternarGabarito = $derived(
    permitirAlternarGabarito &&
      dados.modalidade === 'quiz' &&
      !encerrada,
  );
  const revelarEfetivo = $derived(revelarCorreta || (podeAlternarGabarito && gabaritoVisivel));
  const indiceCorreto = $derived(resolverIndiceCorretoExibido(dados, progresso, revelarEfetivo));
  const respostas = $derived(
    isOpenResponseProgress(progresso)
      ? progresso.responses.filter((item) => item.status === 'submitted' && item.text.trim())
      : [],
  );
  const porcentagem = (indice: number) => calcularPorcentagemOpcao(contagens, idDaAlternativa(indice), totalRespondido);
  const mostrarControles = $derived(interativo || ativa || encerrada || vinculados > 0 || podeAlternarGabarito);
</script>

<div class="atividade" data-modalidade={dados.modalidade} class:is-ao-vivo={ativa}>
  <div class="atividade-cabecalho">
    <div class="atividade-enunciado">
      {#if dados.titulo}<h2 class="atividade-titulo"><MathText text={dados.titulo} /></h2>{/if}
      <p class="atividade-pergunta"><MathText text={dados.pergunta} /></p>
    </div>

    {#if mostrarControles}
      <div class="atividade-controles">
        {#if vinculados > 0}<span class="atividade-vinculo">{texto.vinculados(vinculados)}</span>{/if}
        {#if podeAlternarGabarito}
          <button
            type="button"
            class="atividade-gabarito-btn"
            class:is-ativo={gabaritoVisivel}
            aria-pressed={gabaritoVisivel}
            aria-label={gabaritoVisivel ? texto.ocultarGabarito : texto.mostrarGabarito}
            title={gabaritoVisivel ? texto.ocultarGabarito : texto.mostrarGabarito}
            onclick={(e) => {
              e.stopPropagation();
              gabaritoVisivel = !gabaritoVisivel;
            }}
          >
            {#if gabaritoVisivel}
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4Z" />
                <circle cx="8" cy="8" r="1.9" />
              </svg>
            {:else}
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M2.2 2.2 13.8 13.8" />
                <path d="M6.4 4.2A6.8 6.8 0 0 1 8 4c4.1 0 6.5 4 6.5 4a11.3 11.3 0 0 1-2.2 2.6" />
                <path d="M9.6 11.8A6.8 6.8 0 0 1 8 12c-4.1 0-6.5-4-6.5-4a11.3 11.3 0 0 1 2.2-2.6" />
              </svg>
            {/if}
          </button>
        {/if}
        {#if ativa}
          <span class="atividade-vivo"><i aria-hidden="true"></i>{texto.aoVivo}</span>
        {:else if encerrada}
          <span class="atividade-fim">{texto.encerrada}</span>
        {/if}

        {#if interativo}
          <div class="atividade-acoes">
            {#if ativa}
              <button
                type="button"
                class="atividade-botao is-perigo"
                aria-label={texto.encerrar}
                title={texto.encerrar}
                onclick={() => onencerrar?.()}
              >
                <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" />
                </svg>
                <span>{texto.encerrarCurto}</span>
              </button>
            {:else}
              <button
                type="button"
                class="atividade-botao is-primario"
                aria-label={texto.iniciar}
                title={texto.iniciar}
                onclick={() => oniniciar?.()}
              >
                <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <path d="M4.2 3.1a.9.9 0 0 1 1.35-.78l8.1 4.9a.9.9 0 0 1 0 1.56l-8.1 4.9A.9.9 0 0 1 4.2 12.9V3.1Z" />
                </svg>
                <span>{texto.iniciarCurto}</span>
              </button>
            {/if}

            {#if progresso}
              <button
                type="button"
                class="atividade-botao"
                aria-pressed={monitorVisivel}
                aria-label={monitorVisivel ? texto.ocultar : texto.monitor}
                title={monitorVisivel ? texto.ocultar : texto.monitor}
                onclick={() => onmonitor?.()}
              >
                <svg
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <rect x="2" y="3" width="12" height="10" rx="1.8" />
                  <path d="M5 10V8M8 10V6M11 10V7" />
                </svg>
                <span>{monitorVisivel ? texto.ocultar : texto.monitorCurto}</span>
              </button>
            {/if}
          </div>
        {/if}
      </div>
    {/if}
  </div>

  {#if dados.modalidade === 'sequencia-grafo'}
    <p class="atividade-dica">
      {isOpenResponseProgress(progresso) && (ativa || encerrada)
        ? texto.respostas(progresso.summary.totalResponses)
        : texto.dicaSequencia}
    </p>
  {:else if dados.modalidade === 'resposta-aberta'}
    {#if encerrada && respostas.length}
      <ul class="atividade-respostas">
        {#each respostas.slice(0, 3) as resposta (resposta.studentId)}<li>
            <strong>{resposta.studentName}</strong> <span>{resposta.text}</span>
          </li>{/each}
      </ul>
      <p class="atividade-dica">{texto.respostas(respostas.length)}</p>
    {:else}
      <p class="atividade-dica">
        {ativa && isOpenResponseProgress(progresso)
          ? texto.respostas(progresso.summary.totalResponses)
          : texto.dica}{#if dados.permiteTexto === false}
          · {texto.semTexto}{/if}
      </p>
    {/if}
  {:else}
    <ol class="atividade-opcoes">
      {#each opcoes as opcao, indice (indice)}
        <li
          class="atividade-opcao"
          class:is-correta={indiceCorreto === indice}
          class:is-errada={encerrada && indiceCorreto !== undefined && indiceCorreto !== indice}
        >
          {#if contagens}<span class="atividade-barra" style:width={`${porcentagem(indice)}%`} aria-hidden="true"
            ></span>{/if}
          <span class="atividade-letra">{letraDaAlternativa(indice)}</span>
          <span class="atividade-texto"><MathText text={opcao} /></span>
          {#if contagens}<span class="atividade-numero" title={texto.votos(contagens[idDaAlternativa(indice)] ?? 0)}>
              {porcentagem(indice)}%
            </span>{/if}
        </li>
      {/each}
    </ol>
  {/if}
</div>

<style>
  .atividade {
    display: flex;
    flex-direction: column;
    gap: 0.65em;
    min-width: 0;
    min-height: 0;
    width: 100%;
    padding: var(--blk-espaco, 0.4em 0.5em);
    box-sizing: border-box;
    color: var(--deck-ink);
    font-size: var(--deck-font-corpo);
    text-align: var(--blk-align, start);
  }
  .atividade-cabecalho {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75em;
    min-width: 0;
  }
  .atividade-enunciado {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.2em;
  }
  .atividade-titulo {
    margin: 0;
    font-size: 0.82em;
    color: var(--blk-secundaria, var(--deck-muted));
    font-weight: 600;
    line-height: 1.25;
  }
  .atividade-pergunta {
    margin: 0;
    font-size: 1em;
    font-weight: 700;
    line-height: 1.32;
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }
  .atividade-controles {
    flex: none;
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.4em;
    padding-top: 0.08em;
  }
  .atividade-vinculo,
  .atividade-fim {
    padding: 0.2em 0.65em;
    border-radius: 999px;
    font-size: 0.58em;
    font-weight: 600;
    background: color-mix(in srgb, var(--deck-ink) 8%, transparent);
    color: var(--blk-secundaria, var(--deck-muted));
    white-space: nowrap;
  }
  .atividade-vivo {
    display: inline-flex;
    align-items: center;
    gap: 0.38em;
    padding: 0.2em 0.65em;
    border-radius: 999px;
    font-size: 0.58em;
    font-weight: 700;
    background: color-mix(in srgb, var(--danger, #dc2626) 12%, transparent);
    color: var(--danger, #dc2626);
    white-space: nowrap;
  }
  .atividade-vivo i {
    width: 0.5em;
    height: 0.5em;
    border-radius: 50%;
    background: currentColor;
    animation: atividade-pulso 1.4s ease-in-out infinite;
  }
  @keyframes atividade-pulso {
    50% {
      opacity: 0.3;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .atividade-vivo i {
      animation: none;
    }
  }
  .atividade-acoes {
    display: inline-flex;
    align-items: center;
    gap: 0.35em;
  }
  .atividade-botao {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.38em;
    font: inherit;
    font-size: 0.6em;
    font-weight: 700;
    line-height: 1;
    min-height: 0;
    padding: 0.42em 0.85em;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--deck-ink) 20%, transparent);
    background: color-mix(in srgb, var(--deck-ink) 4%, transparent);
    color: inherit;
    cursor: pointer;
    white-space: nowrap;
    transition:
      background 140ms ease,
      border-color 140ms ease,
      transform 140ms ease;
  }
  .atividade-botao svg {
    width: 1.05em;
    height: 1.05em;
    flex: none;
  }
  .atividade-botao:hover {
    background: color-mix(in srgb, var(--deck-ink) 10%, transparent);
  }
  .atividade-botao.is-primario {
    background: var(--accent, #2563eb);
    border-color: var(--accent, #2563eb);
    color: var(--ink-inverse, #fff);
    box-shadow: 0 2px 6px color-mix(in srgb, var(--accent, #2563eb) 28%, transparent);
  }
  .atividade-botao.is-primario:hover {
    filter: brightness(0.94);
  }
  .atividade-botao.is-perigo {
    background: var(--danger, #dc2626);
    border-color: var(--danger, #dc2626);
    color: var(--ink-inverse, #fff);
  }
  .atividade-botao:focus-visible {
    outline: 2px solid var(--accent, #2563eb);
    outline-offset: 2px;
  }
  .atividade-gabarito-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.55em;
    height: 1.55em;
    min-height: 0;
    padding: 0;
    border-radius: 999px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--deck-ink);
    opacity: 0.48;
    cursor: pointer;
    font-size: 0.72em;
    transition:
      opacity 140ms ease,
      background 140ms ease,
      border-color 140ms ease,
      color 140ms ease;
  }
  .atividade-gabarito-btn svg {
    width: 1em;
    height: 1em;
    flex: none;
  }
  .atividade-gabarito-btn:hover {
    opacity: 0.9;
    background: color-mix(in srgb, var(--deck-ink) 8%, transparent);
    border-color: color-mix(in srgb, var(--deck-ink) 16%, transparent);
  }
  .atividade-gabarito-btn.is-ativo {
    opacity: 0.95;
    color: var(--accent, #2563eb);
    background: color-mix(in srgb, var(--accent, #2563eb) 10%, transparent);
    border-color: color-mix(in srgb, var(--accent, #2563eb) 28%, transparent);
  }
  .atividade-gabarito-btn:focus-visible {
    opacity: 1;
    outline: 2px solid var(--accent, #2563eb);
    outline-offset: 2px;
  }
  .atividade-opcoes {
    display: flex;
    flex-direction: column;
    gap: 0.4em;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .atividade-opcao {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.65em;
    padding: 0.48em 0.75em;
    border-radius: 0.55em;
    border: 1px solid color-mix(in srgb, var(--deck-ink) 14%, transparent);
    overflow: hidden;
    background: color-mix(in srgb, var(--deck-ink) 2.5%, transparent);
    transition:
      border-color 180ms ease,
      background 180ms ease;
  }
  .atividade-opcao > :not(.atividade-barra) {
    position: relative;
  }
  .atividade-barra {
    position: absolute;
    inset: 0 auto 0 0;
    background: color-mix(in srgb, var(--accent, #2563eb) 18%, transparent);
    transition: width 360ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .atividade-letra {
    flex: none;
    display: inline-grid;
    place-items: center;
    width: 1.55em;
    height: 1.55em;
    border-radius: 50%;
    font-size: 0.78em;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    background: color-mix(in srgb, var(--deck-ink) 9%, transparent);
    color: var(--deck-ink);
  }
  .atividade-texto {
    flex: 1;
    min-width: 0;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }
  .atividade-numero {
    flex: none;
    font-size: 0.8em;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }
  .atividade-opcao.is-correta {
    border-color: color-mix(in srgb, var(--success, #16a34a) 68%, transparent);
    background: color-mix(in srgb, var(--success, #16a34a) 11%, transparent);
  }
  .atividade-opcao.is-correta .atividade-letra {
    background: var(--success, #16a34a);
    color: #fff;
  }
  .atividade-opcao.is-errada {
    opacity: 0.55;
  }
  .atividade-dica {
    margin: 0;
    font-size: 0.72em;
    color: var(--blk-secundaria, var(--deck-muted));
    line-height: 1.4;
  }
  .atividade-respostas {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.35em;
    font-size: 0.82em;
  }
  .atividade-respostas li {
    padding: 0.4em 0.65em;
    border-radius: 0.45em;
    background: color-mix(in srgb, var(--deck-ink) 5%, transparent);
    overflow-wrap: anywhere;
  }
</style>
