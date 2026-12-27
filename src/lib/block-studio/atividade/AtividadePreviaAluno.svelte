<script lang="ts">
  import QuizActivityView from '../../blocos/atividade/aluno/QuizActivityView.svelte';
  import PollActivityView from '../../blocos/atividade/aluno/PollActivityView.svelte';
  import OpenResponseActivityView from '../../blocos/atividade/aluno/OpenResponseActivityView.svelte';
  import SequenciaGrafoView from '../../blocos/atividade/aluno/SequenciaGrafoView.svelte';
  import { lerMapa } from '../../blocos/atividade/sequenciaGrafo';
  import { serializarEnunciadoAtividade, type BlocoAtividade } from '../../blocos/atividade/enunciado';
  import { montarProgressoPreviaAtividade, rotuloModalidadeAtividade } from '../../blocos/atividade/formatacao';
  import { capturarMidiaDoDom } from '../../blocos/atividade/midiaDoEnunciado';
  import type {
    OpenResponseActivityProgress,
    PoolActivityProgress,
    QuizActivityProgress,
  } from '../../backend/liveActivity';
  import type { Block, Slide } from '../../types';

  /** O que o aluno veria no celular: as MESMAS telas de `/join`, alimentadas pelo rascunho, sem rede. */
  let {
    slide,
    bloco,
    idioma = 'pt-BR',
  }: { slide: Slide; bloco: BlocoAtividade; idioma?: 'pt-BR' | 'en-US' } = $props();

  const en = $derived(idioma === 'en-US');
  const texto = $derived(
    en
      ? {
          espera: 'Preview of what students see. Nothing is sent.',
          encerrar: 'See the ended screen',
          voltar: 'Back to answering',
          semPergunta: '(No question yet)',
          aviso: 'Warnings',
        }
      : {
          espera: 'Prévia do que o aluno vê. Nada é enviado.',
          encerrar: 'Ver tela de encerramento',
          voltar: 'Voltar a responder',
          semPergunta: '(Sem pergunta definida)',
          aviso: 'Avisos',
        },
  );

  let html = $state('');
  let plano = $state('');
  let avisos = $state<string[]>([]);
  let erro = $state<string | null>(null);
  let escolhida = $state<string | undefined>();
  let encerrada = $state(false);

  // A captura (WebP) é cara: uma por figura enquanto o estúdio estiver aberto, não uma por tecla digitada.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- cache local (não reativo) de capturas já feitas.
  const cache = new Map<string, Promise<string | null>>();
  const capturar = (figura: Extract<Block, { type: 'figura' }>, orcamento: number) => {
    const chave = `${figura.id}:${Math.round(orcamento / 2000)}:${JSON.stringify(figura.data)}`;
    if (!cache.has(chave)) cache.set(chave, capturarMidiaDoDom(figura, orcamento));
    return cache.get(chave)!;
  };

  $effect(() => {
    // Lê o rascunho e os blocos vizinhos: qualquer mudança agenda uma nova serialização (com atraso, para não travar a digitação).
    JSON.stringify([bloco.data, slide.blocks.map((item) => [item.id, item.type, item.data])]);
    let ativo = true;
    const espera = setTimeout(() => {
      serializarEnunciadoAtividade({ slide, bloco, capturarMidia: capturar }).then(
        (resultado) => {
          if (!ativo) return;
          html = resultado.html;
          plano = resultado.texto;
          avisos = resultado.avisos;
          erro = null;
        },
        (falha) => {
          if (!ativo) return;
          html = '';
          plano = bloco.data.pergunta || texto.semPergunta;
          avisos = [];
          erro = falha instanceof Error ? falha.message : String(falha);
        },
      );
    }, 250);
    return () => {
      ativo = false;
      clearTimeout(espera);
    };
  });

  const modalidade = $derived(bloco.data.modalidade);
  const progresso = $derived(
    montarProgressoPreviaAtividade({
      slide,
      bloco,
      html,
      texto: plano,
      escolhida,
      encerrada,
      textoSemPergunta: texto.semPergunta,
    }),
  );

  // Mudou de modalidade ou de alternativas: a marcação de teste deixa de valer.
  $effect(() => {
    // Lê modalidade e a quantidade de alternativas para reagir à troca de qualquer uma.
    const assinatura = `${modalidade}:${(bloco.data.opcoes ?? []).length}`;
    if (assinatura) escolhida = undefined;
  });
  const sequencia = $derived(modalidade === 'sequencia-grafo' ? lerMapa(html) : null);
  const rotuloModalidade = $derived(rotuloModalidadeAtividade(modalidade, idioma));
</script>

<div class="previa-aluno" data-previa-aluno>
  <div class="previa-celular" aria-label={texto.espera}>
    <div class="previa-entalhe" aria-hidden="true"></div>
    <div class="previa-tela">
      <div class="previa-status">
        <span class="previa-selo">{rotuloModalidade}</span><span class="previa-tempo">
          {encerrada ? '00:00' : '09:45'}
        </span>
      </div>
      {#if erro}<p class="previa-erro" role="alert">{erro}</p>{/if}
      {#if modalidade === 'quiz'}
        <QuizActivityView
          progresso={progresso as QuizActivityProgress}
          {escolhida}
          finalizada={encerrada}
          onescolher={(id) => {
            if (!encerrada) escolhida = id;
          }}
        />
      {:else if modalidade === 'votacao'}
        <PollActivityView
          progresso={progresso as PoolActivityProgress}
          {escolhida}
          finalizada={encerrada}
          onescolher={(id) => {
            if (!encerrada) escolhida = id;
          }}
        />
      {:else if sequencia}
        <SequenciaGrafoView
          mapa={sequencia.mapa}
          html={sequencia.html}
          texto={plano}
          finalizada={encerrada}
          onenviar={() => {}}
        />
      {:else if modalidade === 'resposta-aberta'}
        <OpenResponseActivityView
          progresso={progresso as OpenResponseActivityProgress}
          finalizada={encerrada}
          onenviar={() => {}}
        />
      {/if}
    </div>
  </div>
  <p class="previa-dica">{texto.espera}</p>
  <button
    type="button"
    class="previa-alternar"
    data-previa-encerrar
    aria-pressed={encerrada}
    onclick={() => {
      encerrada = !encerrada;
    }}
  >
    {encerrada ? texto.voltar : texto.encerrar}
  </button>
  {#if avisos.length}
    <ul class="previa-avisos" aria-label={texto.aviso}>
      {#each avisos as aviso (aviso)}<li>{aviso}</li>{/each}
    </ul>
  {/if}
</div>

<style>
  .previa-aluno {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 12px;
    width: 100%;
    box-sizing: border-box;
  }
  .previa-celular {
    width: min(100%, 360px);
    border: 8px solid #1e293b;
    border-radius: 30px;
    background: var(--canvas, #fff);
    color: var(--ink);
    box-shadow: 0 10px 28px rgb(15 23 42 / 0.16);
    overflow: hidden;
  }
  .previa-entalhe {
    width: 96px;
    height: 14px;
    margin: 0 auto;
    background: #1e293b;
    border-bottom-left-radius: 10px;
    border-bottom-right-radius: 10px;
  }
  .previa-tela {
    max-height: 560px;
    overflow-y: auto;
    font-size: 13px;
  }
  .previa-tela :global(.escolha),
  .previa-tela :global(.aberta) {
    padding: 10px;
    gap: 10px;
  }
  .previa-tela :global(.escolha-botao) {
    min-height: 44px;
    padding: 6px 10px;
  }
  .previa-status {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px 0;
    font-size: 11px;
  }
  .previa-selo {
    padding: 2px 8px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent);
    font-weight: 800;
  }
  .previa-tempo {
    font-family: var(--font-mono, ui-monospace, monospace);
    font-weight: 700;
    color: var(--muted);
  }
  .previa-erro {
    margin: 8px 14px 0;
    padding: 8px 10px;
    border-radius: 6px;
    border: 1px solid color-mix(in srgb, var(--danger) 45%, transparent);
    background: color-mix(in srgb, var(--danger) 10%, transparent);
    font-size: 12px;
  }
  .previa-dica {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
    text-align: center;
  }
  .previa-alternar {
    padding: 6px 14px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--panel);
    color: var(--ink);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }
  .previa-alternar[aria-pressed='true'] {
    border-color: var(--accent);
  }
  .previa-avisos {
    margin: 0;
    padding: 8px 12px 8px 26px;
    max-width: 360px;
    border-radius: 6px;
    border: 1px solid color-mix(in srgb, #d97706 50%, transparent);
    background: color-mix(in srgb, #d97706 10%, transparent);
    font-size: 12px;
  }
</style>
