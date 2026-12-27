<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { ApiError } from '../../../backend/http';
  import { socketStore } from '../../../backend/socketStore.svelte';
  import {
    fetchLiveActivityProgress,
    reportLiveActivityProgress,
    uploadOpenResponseImage,
  } from '../../../backend/liveActivityApi';
  import { fetchLiveSessionState } from '../../../backend/liveSessionApi';
  import { idioma } from '../../../state/idioma.svelte';
  import {
    isInteractiveProgress,
    isOpenResponseProgress,
    isPoolProgress,
    isQuizProgress,
    type InteractiveActivityProgress,
    type LiveActivityKind,
    type LiveActivityProgress,
  } from '../../../backend/liveActivity';
  import { atividadeExpirada, calcularSegundosRestantes, formatarDuracao } from '../../codigo/atividades/formatacao';
  import { modalidadeDoProgresso, rotuloModalidadeAtividade } from '../formatacao';
  import QuizActivityView from './QuizActivityView.svelte';
  import PollActivityView from './PollActivityView.svelte';
  import OpenResponseActivityView from './OpenResponseActivityView.svelte';
  import SequenciaGrafoView from './SequenciaGrafoView.svelte';
  import { lerMapa } from '../sequenciaGrafo';

  const TIPOS: readonly LiveActivityKind[] = ['quiz.multiple-choice', 'poll.multiple-choice', 'open-response.text'];
  const POLL_CONECTADO_MS = 30_000;
  const POLL_DESCONECTADO_MS = 2_500;
  const DIGITANDO_MS = 2_000;

  interface Props {
    sessionId: string;
    studentId: string;
    studentName: string;
    token: string;
    /** Relógio compartilhado do contêiner (`/join`) para evitar dois timers de 1s. */
    agoraMs?: number;
    /** `true` quando há atividade visível na tela (ativa ou resultado aberto): o contêiner esconde a tela da aula. */
    temAtividade?: boolean;
    /** `true` quando a atividade foi encerrada pelo professor e o resultado pode ser consultado. */
    temResultadoEncerrada?: boolean;
    /** Disparado quando o servidor recusa o token do aluno (`401`/`403`). */
    onautherror?: () => void;
  }
  let {
    sessionId,
    studentId,
    studentName,
    token,
    agoraMs,
    temAtividade = $bindable(false),
    temResultadoEncerrada = $bindable(false),
    onautherror,
  }: Props = $props();

  let progresso = $state<InteractiveActivityProgress | null>(null);
  let dispensadas = $state<string[]>([]);
  let resultadoAbertoId = $state('');
  let agoraInterno = $state(Date.now());
  let escolhida = $state<string | undefined>();
  let enviado = $state(false);
  // Texto da própria resposta aberta, restaurado do GET após recarregar a página.
  let textoInicial = $state('');
  let enviando = $state(false);
  let erro = $state<string | null>(null);
  let pausada = $state(false);
  let tipoConhecido: LiveActivityKind | null = null;
  let atividadeLocal = '';
  let ultimoDigitando = 0;
  let timerDigitando: ReturnType<typeof setTimeout> | null = null;

  const agora = $derived(agoraMs ?? agoraInterno);
  const atividade = $derived(progresso?.activity ?? null);
  const modalidade = $derived(modalidadeDoProgresso(progresso));
  const sequencia = $derived(isOpenResponseProgress(progresso) ? lerMapa(progresso.activity.payload.promptHtml) : null);
  const encerradaPeloProfessor = $derived(atividade?.status === 'ended');
  const mostrandoResultado = $derived(
    Boolean(atividade && encerradaPeloProfessor && resultadoAbertoId === atividade.id),
  );
  const visivel = $derived(
    Boolean(atividade && (encerradaPeloProfessor ? mostrandoResultado : !dispensadas.includes(atividade.id))),
  );
  const expirada = $derived(atividadeExpirada(atividade, agora));
  const finalizada = $derived(encerradaPeloProfessor || expirada);
  const restante = $derived(calcularSegundosRestantes(atividade, agora));
  const avisoPausa = $derived(
    idioma.atual === 'en-US' ? 'Session paused by the teacher' : 'Sessão pausada pelo professor',
  );
  $effect(() => {
    temAtividade = visivel;
    temResultadoEncerrada = Boolean(atividade && encerradaPeloProfessor && !mostrandoResultado);
  });

  export function abrirResultadoEncerrada() {
    if (atividade && atividade.status === 'ended') {
      resultadoAbertoId = atividade.id;
    }
  }

  function aplicar(proximo: InteractiveActivityProgress, iniciou = false) {
    const nova = proximo.activity.id !== atividadeLocal;
    if (!nova && progresso && proximo.activity.status === 'active' && progresso.activity.status === 'ended') return;
    progresso = proximo;
    tipoConhecido = proximo.activity.kind;
    if (nova || iniciou) {
      atividadeLocal = proximo.activity.id;
      resultadoAbertoId = '';
      escolhida = undefined;
      enviado = false;
      textoInicial = '';
      erro = null;
      // O GET do aluno devolve só o próprio registro: usá-lo para recuperar a
      // resposta já enviada depois de uma recarga da página.
      if (isQuizProgress(proximo) || isPoolProgress(proximo)) {
        const propria = proximo.students.find((item) => item.studentId === studentId);
        if (propria?.optionId) escolhida = propria.optionId;
      } else if (isOpenResponseProgress(proximo)) {
        const propria = proximo.responses.find((item) => item.studentId === studentId);
        if (propria) {
          textoInicial = propria.text ?? '';
          enviado = propria.status === 'submitted';
        }
      }
      void registrarPresenca(proximo);
    }
  }

  function pedidoBase(p: InteractiveActivityProgress) {
    return { activityId: p.activity.id, studentId, studentName: studentName || 'Aluno' };
  }

  /** O GET para aluno não lista participantes: avisar que entrou faz o aluno aparecer no monitor. */
  async function registrarPresenca(p: InteractiveActivityProgress) {
    if (p.activity.status !== 'active') return;
    try {
      if (isQuizProgress(p))
        await reportLiveActivityProgress(
          sessionId,
          { kind: 'quiz.multiple-choice', ...pedidoBase(p), action: 'join' },
          token,
        );
      else if (isPoolProgress(p))
        await reportLiveActivityProgress(
          sessionId,
          { kind: 'poll.multiple-choice', ...pedidoBase(p), action: 'join' },
          token,
        );
      else if (isOpenResponseProgress(p))
        await reportLiveActivityProgress(
          sessionId,
          { kind: 'open-response.text', ...pedidoBase(p), action: 'join' },
          token,
        );
    } catch {
      /* presença é opcional; a resposta em si reporta de novo */
    }
  }

  const ausente = (e: unknown) => e instanceof ApiError && (e.status === 404 || e.status === 410);
  const naoAutorizado = (e: unknown) => e instanceof ApiError && (e.status === 401 || e.status === 403);

  let sincronizando = false;
  let ultimaSincronizacaoEm = 0;

  export async function sincronizar(forcar = false) {
    if (sincronizando) return;
    if (!forcar && Date.now() - ultimaSincronizacaoEm < 1500) return;
    sincronizando = true;
    ultimaSincronizacaoEm = Date.now();
    try {
      for (const tipo of tipoConhecido ? [tipoConhecido] : TIPOS) {
        try {
          const recebido = await fetchLiveActivityProgress(sessionId, tipo, undefined, token);
          if (!isInteractiveProgress(recebido)) continue;
          if (recebido.activity.status === 'ended' && dispensadas.includes(recebido.activity.id)) continue;
          aplicar(recebido);
          return;
        } catch (e) {
          if (naoAutorizado(e)) {
            onautherror?.();
            return;
          }
          if (!ausente(e)) return;
        }
      }
      // Nada ativo em nenhum tipo: com tipo conhecido, tenta a descoberta completa na próxima rodada.
      if (tipoConhecido) {
        tipoConhecido = null;
        return;
      }
      if (progresso?.activity.status === 'active') progresso = null;
    } finally {
      sincronizando = false;
    }
  }

  function mensagem(e: unknown, padrao: string) {
    if (naoAutorizado(e)) {
      onautherror?.();
      return 'Sessão expirada ou inválida. Entre novamente.';
    }
    if (e instanceof ApiError && e.status === 409) {
      if (e.code === 'E_SESSION_PAUSED') {
        pausada = true;
        return avisoPausa;
      }
      return 'A atividade já foi encerrada.';
    }
    return e instanceof Error && e.message ? e.message : padrao;
  }
  function absorver(retorno: LiveActivityProgress) {
    if (isInteractiveProgress(retorno) && retorno.activity.id === atividadeLocal) progresso = retorno;
  }

  async function escolher(optionId: string) {
    const p = progresso;
    if (!p || finalizada || pausada || enviando || (!isQuizProgress(p) && !isPoolProgress(p))) return;
    const anterior = escolhida;
    escolhida = optionId;
    enviando = true;
    erro = null;
    try {
      absorver(
        await reportLiveActivityProgress(
          sessionId,
          {
            kind: isQuizProgress(p) ? 'quiz.multiple-choice' : 'poll.multiple-choice',
            ...pedidoBase(p),
            action: 'answer',
            optionId,
          },
          token,
        ),
      );
    } catch (e) {
      escolhida = anterior;
      erro = mensagem(e, 'Não foi possível enviar sua resposta. Tente de novo.');
    } finally {
      enviando = false;
    }
  }

  function digitar(texto: string) {
    const p = progresso;
    if (!p || !isOpenResponseProgress(p) || finalizada) return;
    if (timerDigitando) clearTimeout(timerDigitando);
    const espera = Math.max(0, DIGITANDO_MS - (Date.now() - ultimoDigitando));
    timerDigitando = setTimeout(() => {
      timerDigitando = null;
      ultimoDigitando = Date.now();
      void reportLiveActivityProgress(
        sessionId,
        { kind: 'open-response.text', ...pedidoBase(p), action: 'typing', text: texto },
        token,
      ).catch(() => {});
    }, espera);
  }

  async function enviarAberta(texto: string, imagem: File | null) {
    const p = progresso;
    if (!p || !isOpenResponseProgress(p) || finalizada || pausada || enviando) return;
    if (timerDigitando) {
      clearTimeout(timerDigitando);
      timerDigitando = null;
    }
    enviando = true;
    erro = null;
    try {
      const chave = imagem
        ? (await uploadOpenResponseImage({ sessionId, activityId: p.activity.id, studentId, image: imagem, token }))
            .contentKey
        : undefined;
      absorver(
        await reportLiveActivityProgress(
          sessionId,
          {
            kind: 'open-response.text',
            ...pedidoBase(p),
            action: 'submit',
            text: texto,
            ...(chave ? { imageContentKey: chave } : {}),
          },
          token,
        ),
      );
      enviado = true;
    } catch (e) {
      erro = mensagem(e, 'Não foi possível enviar sua resposta. Tente de novo.');
    } finally {
      enviando = false;
    }
  }

  function voltar() {
    resultadoAbertoId = '';
    if (atividade && atividade.status !== 'ended') dispensadas = [...dispensadas, atividade.id];
  }

  let desinscrever: (() => void) | null = null;
  onMount(() => {
    const relogio =
      agoraMs === undefined
        ? setInterval(() => {
            agoraInterno = Date.now();
          }, 1000)
        : null;
    desinscrever = socketStore.subscribeLive(
      (atualizacao) => aplicar(atualizacao.progresso, atualizacao.fase === 'started'),
      () => {
        void sincronizar();
      },
    );
    void sincronizar();
    return () => {
      if (relogio) clearInterval(relogio);
    };
  });
  $effect(() => {
    const intervalo = socketStore.connectionStatus === 'connected' ? POLL_CONECTADO_MS : POLL_DESCONECTADO_MS;
    const id = setInterval(() => {
      void sincronizar();
    }, intervalo);
    return () => clearInterval(id);
  });
  // Enquanto há atividade ativa, consulta o estado de pausa da sessão. O aviso
  // some sozinho quando o professor retoma; erros são silenciosos para não
  // transformar uma falha de rede passageira em alerta na tela do aluno.
  $effect(() => {
    if (!visivel || finalizada || !sessionId || !token) {
      pausada = false;
      return;
    }
    let ativo = true;
    const consultar = async () => {
      try {
        const estado = await fetchLiveSessionState(sessionId, token);
        if (ativo) pausada = estado.paused;
      } catch {
        /* a próxima rodada tenta de novo */
      }
    };
    void consultar();
    const id = setInterval(() => void consultar(), 1500);
    return () => {
      ativo = false;
      clearInterval(id);
    };
  });
  // O backend avisa na hora; o polling acima cobre a retomada e reconexões.
  $effect(() => {
    const socket = socketStore.socket;
    if (!socket) return;
    const aoPausar = (mensagem: unknown) => {
      const erro = (mensagem as { error?: { code?: string } } | null)?.error;
      if (erro?.code === 'E_SESSION_PAUSED') pausada = true;
    };
    socket.on('session:paused', aoPausar);
    return () => {
      socket.off('session:paused', aoPausar);
    };
  });
  onDestroy(() => {
    desinscrever?.();
    if (timerDigitando) clearTimeout(timerDigitando);
  });
</script>

{#if visivel && progresso && atividade && modalidade}
  <div class="atv-aluno" data-modalidade={modalidade}>
    <header class="atv-aluno-topo">
      <span class="atv-aluno-rotulo">{rotuloModalidadeAtividade(modalidade)}</span>
      {#if !finalizada && atividade.endsAt > 0}<span
          class="atv-aluno-tempo"
          class:is-baixo={restante <= 30}
          role="timer"
          aria-label="Tempo restante"
        >
          {formatarDuracao(restante)}
        </span>
      {:else}<button type="button" class="atv-aluno-voltar" onclick={voltar}>Voltar para a aula</button>{/if}
    </header>
    {#if pausada && !finalizada}
      <p class="atv-aluno-pausa" role="status" data-sessao-pausada>{avisoPausa}</p>
    {/if}
    {#key progresso.activity.id}
      {#if isQuizProgress(progresso)}
        <QuizActivityView {progresso} {escolhida} {enviando} {erro} {finalizada} {pausada} onescolher={escolher} />
      {:else if isPoolProgress(progresso)}
        <PollActivityView {progresso} {escolhida} {enviando} {erro} {finalizada} {pausada} onescolher={escolher} />
      {:else if isOpenResponseProgress(progresso) && sequencia}
        <SequenciaGrafoView
          mapa={sequencia.mapa}
          html={sequencia.html}
          texto={progresso.activity.payload.prompt}
          {textoInicial}
          {enviado}
          {enviando}
          {erro}
          {finalizada}
          {pausada}
          onenviar={enviarAberta}
        />
      {:else if isOpenResponseProgress(progresso)}
        <OpenResponseActivityView
          {progresso}
          {textoInicial}
          {enviado}
          {enviando}
          {erro}
          {finalizada}
          {pausada}
          ondigitar={digitar}
          onenviar={enviarAberta}
        />
      {/if}
    {/key}
  </div>
{/if}

<style>
  .atv-aluno {
    width: 100%;
  }
  .atv-aluno-topo {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: min(100%, 640px);
    margin: 0 auto;
    padding: 12px 16px 0;
    box-sizing: border-box;
  }
  .atv-aluno-rotulo {
    padding: 3px 10px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent);
    font-size: 0.85em;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .atv-aluno-tempo {
    padding: 4px 12px;
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    font-family: var(--font-mono, ui-monospace, monospace);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }
  .atv-aluno-tempo.is-baixo {
    background: var(--danger);
    color: #fff;
  }
  .atv-aluno-pausa {
    width: min(100%, 640px);
    margin: 12px auto 0;
    padding: 12px 16px;
    box-sizing: border-box;
    border: 1px solid var(--danger-line);
    border-radius: var(--radius-md);
    background: var(--danger-soft);
    color: var(--danger);
    font-weight: 800;
    text-align: center;
  }
  .atv-aluno-voltar {
    min-height: 40px;
    padding: 6px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
</style>
