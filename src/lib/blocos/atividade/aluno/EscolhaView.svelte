<script lang="ts">
  import EnunciadoAluno from './EnunciadoAluno.svelte';
  import MathText from '../../../components/MathText.svelte';
  import { calcularPorcentagemOpcao, letraDaAlternativa } from '../formatacao';
  import type { PoolActivityProgress, QuizActivityProgress } from '../../../backend/liveActivity';

  interface Props {
    progresso: QuizActivityProgress | PoolActivityProgress;
    modalidade: 'quiz' | 'votacao';
    /** Alternativa que ESTE aluno marcou. */
    escolhida?: string;
    enviando?: boolean;
    erro?: string | null;
    /** Encerrada pelo professor ou com o tempo esgotado. */
    finalizada?: boolean;
    /** O professor pausou a sessão: nenhum envio é permitido. */
    pausada?: boolean;
    onescolher: (optionId: string) => void;
  }
  let {
    progresso,
    modalidade,
    escolhida,
    enviando = false,
    erro = null,
    finalizada = false,
    pausada = false,
    onescolher,
  }: Props = $props();

  // Tocar numa alternativa só a MARCA; a resposta só conta (e trava) ao enviar.
  let rascunho = $state<string | undefined>();
  const jaEnviou = $derived(Boolean(escolhida));
  const marcadaAgora = $derived(escolhida ?? rascunho);
  const payload = $derived(progresso.activity.payload);
  const opcoes = $derived(payload.options);
  const contagens = $derived(progresso.summary.optionCounts);
  const total = $derived(progresso.summary.totalAnswered);
  const idCorreta = $derived('correctOptionId' in payload ? payload.correctOptionId : undefined);
  const acertou = $derived(Boolean(idCorreta && escolhida && escolhida === idCorreta));
  const porcentagem = (id: string) => calcularPorcentagemOpcao(contagens, id, total);
</script>

<section class="escolha" aria-live="polite">
  <div class="escolha-enunciado"><EnunciadoAluno html={payload.questionHtml} texto={payload.question} /></div>

  <ol
    class="escolha-opcoes"
    role="radiogroup"
    aria-label={modalidade === 'quiz' ? 'Alternativas do quiz' : 'Opções da votação'}
  >
    {#each opcoes as opcao, indice (opcao.id)}
      {@const marcada = marcadaAgora === opcao.id}
      <li>
        <button
          type="button"
          role="radio"
          aria-checked={marcada}
          data-opcao={opcao.id}
          class="escolha-botao"
          class:is-marcada={marcada}
          class:is-correta={finalizada && idCorreta === opcao.id}
          class:is-errada={finalizada && marcada && idCorreta !== undefined && idCorreta !== opcao.id}
          disabled={finalizada || enviando || jaEnviou || pausada}
          onclick={() => (rascunho = opcao.id)}
        >
          {#if finalizada && (modalidade === 'votacao' || idCorreta !== undefined)}<span
              class="escolha-barra"
              style:width={`${porcentagem(opcao.id)}%`}
              aria-hidden="true"
            ></span>{/if}
          <span class="escolha-letra">{letraDaAlternativa(indice)}</span>
          <span class="escolha-texto"><MathText text={opcao.text} /></span>
          {#if finalizada && (modalidade === 'votacao' || idCorreta !== undefined)}<span class="escolha-numero">
              {porcentagem(opcao.id)}%
            </span>{/if}
        </button>
      </li>
    {/each}
  </ol>

  {#if !finalizada && !jaEnviou}
    <button
      type="button"
      class="escolha-enviar"
      data-enviar
      disabled={!rascunho || enviando || pausada}
      onclick={() => rascunho && onescolher(rascunho)}
    >
      {enviando ? 'Enviando…' : 'Enviar resposta'}
    </button>
  {/if}
  {#if erro}<p class="escolha-erro" role="alert">{erro}</p>{/if}
  {#if finalizada}
    <p
      class="escolha-resultado"
      data-resultado={modalidade === 'quiz'
        ? acertou
          ? 'acertou'
          : escolhida
            ? 'errou'
            : 'sem-resposta'
        : 'encerrada'}
    >
      {#if modalidade === 'quiz'}
        {#if !escolhida}Você não respondeu a tempo.{:else if acertou}Você acertou! 🎉{:else if idCorreta}Não foi dessa
          vez. A resposta correta está destacada.{:else}Atividade encerrada.{/if}
      {:else}
        {escolhida ? 'Seu voto foi registrado. Veja o resultado da turma.' : 'Votação encerrada.'}
      {/if}
    </p>
  {:else if escolhida}
    <p class="escolha-resultado" data-resultado="enviada">Resposta enviada. Ela não pode ser alterada.</p>
  {/if}
</section>

<style>
  .escolha {
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: min(100%, 640px);
    margin-inline: auto;
    padding: 16px;
    box-sizing: border-box;
  }
  .escolha-enunciado {
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--panel);
  }
  .escolha-opcoes {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .escolha-botao {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 56px;
    padding: 10px 14px;
    border: 2px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    font: inherit;
    text-align: start;
    cursor: pointer;
    overflow: hidden;
  }
  .escolha-botao > :not(.escolha-barra) {
    position: relative;
  }
  .escolha-botao:hover:not(:disabled) {
    border-color: var(--accent);
  }
  .escolha-botao:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--accent) 55%, transparent);
    outline-offset: 2px;
  }
  .escolha-botao.is-marcada {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--panel));
  }
  .escolha-botao.is-correta {
    border-color: #16a34a;
    background: color-mix(in srgb, #16a34a 14%, var(--panel));
  }
  .escolha-botao.is-errada {
    border-color: var(--danger);
    background: color-mix(in srgb, var(--danger) 10%, var(--panel));
  }
  .escolha-botao:disabled {
    cursor: default;
  }
  .escolha-barra {
    position: absolute;
    inset: 0 auto 0 0;
    background: color-mix(in srgb, var(--accent) 18%, transparent);
  }
  .escolha-letra {
    flex: none;
    display: inline-grid;
    place-items: center;
    width: 2em;
    height: 2em;
    border-radius: 50%;
    font-weight: 800;
    background: color-mix(in srgb, var(--ink) 10%, transparent);
  }
  .escolha-texto {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .escolha-numero {
    flex: none;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }
  .escolha-enviar {
    min-height: 52px;
    border: 0;
    border-radius: var(--radius-md);
    background: var(--accent);
    color: #fff;
    font: inherit;
    font-weight: 800;
    cursor: pointer;
  }
  .escolha-enviar:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .escolha-erro {
    margin: 0;
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid color-mix(in srgb, var(--danger) 45%, transparent);
    background: color-mix(in srgb, var(--danger) 10%, transparent);
  }
  .escolha-resultado {
    margin: 0;
    text-align: center;
    font-weight: 700;
  }
  .escolha-resultado[data-resultado='acertou'] {
    color: #15803d;
  }
  .escolha-resultado[data-resultado='errou'] {
    color: var(--danger);
  }
  .escolha-resultado[data-resultado='enviada'] {
    color: var(--muted);
    font-weight: 600;
  }
</style>
