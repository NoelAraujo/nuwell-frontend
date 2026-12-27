<script lang="ts">
  import { onMount } from 'svelte';
  import { liveActivityStore } from '../../backend/liveActivityStore.svelte';
  import { resolveLiveActivityAssetUrl } from '../../backend/liveActivityApi';
  import { criarCacheDeImagens } from '../../backend/liveActivityImage';
  import FotoResposta from './FotoResposta.svelte';
  import { isOpenResponseProgress, isPoolProgress, isQuizProgress } from '../../backend/liveActivity';
  import { sessionStore } from '../../backend/sessionStore.svelte';
  import { socketStore } from '../../backend/socketStore.svelte';
  import { registrarEvento } from '../../analytics/registrar';
  import { idioma } from '../../state/idioma.svelte';
  import { ZOOM_DEFAULT, ZOOM_STEP } from '../../zoom/zoomLimits';
  import {
    atividadeExpirada,
    calcularPercentualTempoRestante,
    calcularSegundosRestantes,
    formatarDuracao,
  } from '../codigo/atividades/formatacao';
  import { formatarCodigoAcesso } from '../../backend/codigoAcesso';
  import { BORDAS_JANELA, NOME_BORDA_JANELA, criarJanelaMonitor } from '../codigo/monitor/monitorJanela.svelte';
  import {
    calcularPorcentagemOpcao,
    letraDaAlternativa,
    modalidadeDoProgresso,
    rotuloModalidadeAtividade,
  } from './formatacao';
  import MapaCalorGrafo from './MapaCalorGrafo.svelte';
  import { acessosPorVertice, agruparRespostas, lerMapa } from './sequenciaGrafo';
  import { ControlePausaSessao } from './pausaSessao.svelte';
  import {
    baixarCsv,
    construirRodadaDoProgresso,
    gerarCsvRodada,
    nomeArquivoCsv,
    salvarRodadaNoHistorico,
  } from './historicoRodadas';
  import { autossave } from '../../projetos/autossave.svelte';

  const en = $derived(idioma.atual === 'en-US');
  const txt = (pt: string, inglês: string) => (en ? inglês : pt);
  const pausa = new ControlePausaSessao();

  const janela = criarJanelaMonitor({
    storageKey: 'nuwell:live-activity-monitor-bounds',
    fontScaleStorageKey: 'nuwell:live-activity-monitor-font-scale',
    padrao: { largura: 520, altura: 640 },
    minimo: { largura: 340, altura: 320 },
  });

  let agora = $state(Date.now());
  let linkCopiado = $state(false);
  let codigoCopiado = $state(false);
  let erroCopia = $state<string | null>(null);
  let fotoAberta = $state<string | null>(null);

  /** Fotos dos alunos são protegidas por Bearer: viram object URL e são revogadas ao fechar o monitor. */
  const cacheDeFotos = criarCacheDeImagens();

  onMount(() => {
    janela.sincronizarViewport();
    const aoRedimensionar = () => janela.sincronizarViewport();
    window.addEventListener('resize', aoRedimensionar);
    return () => {
      window.removeEventListener('resize', aoRedimensionar);
      fotoAberta = null;
      cacheDeFotos.liberar();
    };
  });

  const progresso = $derived(liveActivityStore.activeProgress);
  const atividade = $derived(progresso?.activity ?? null);
  const expirada = $derived(atividadeExpirada(atividade, agora));
  const ativa = $derived(atividade?.status === 'active' && !expirada);
  const iniciando = $derived(liveActivityStore.status === 'starting');
  const encerrando = $derived(liveActivityStore.status === 'ending');
  const segundosRestantes = $derived(calcularSegundosRestantes(atividade, agora));
  const percentualRestante = $derived(calcularPercentualTempoRestante(atividade, segundosRestantes));
  const codigo = $derived(sessionStore.accessCode || atividade?.sessionCode || sessionStore.sessionId || '------');
  const codigoFormatado = $derived(formatarCodigoAcesso(codigo));
  const caminhoJoin = $derived(`/join?code=${encodeURIComponent(codigo)}`);
  const linkJoin = $derived(typeof window !== 'undefined' ? `${window.location.origin}${caminhoJoin}` : caminhoJoin);
  /** Em localhost/127.0.0.1 o link não abre no celular do aluno; só o código funciona. */
  const origemLocal = $derived(
    typeof window !== 'undefined' &&
      (/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/.test(window.location.origin) ||
        window.location.protocol === 'file:'),
  );
  const rotuloModalidade = $derived(rotuloModalidadeAtividade(modalidadeDoProgresso(progresso)));
  const titulo = $derived((atividade?.slideTitle || atividade?.title || '').trim() || 'Atividade ao vivo');
  const opcoes = $derived(
    isQuizProgress(progresso) || isPoolProgress(progresso) ? progresso.activity.payload.options : [],
  );
  const contagens = $derived(
    isQuizProgress(progresso) || isPoolProgress(progresso) ? progresso.summary.optionCounts : {},
  );
  const totalRespondido = $derived(
    isQuizProgress(progresso) || isPoolProgress(progresso) ? progresso.summary.totalAnswered : 0,
  );
  const idCorreta = $derived(
    isQuizProgress(progresso) && progresso.activity.status === 'ended'
      ? progresso.activity.payload.correctOptionId
      : undefined,
  );
  const alunosEscolha = $derived(isQuizProgress(progresso) || isPoolProgress(progresso) ? progresso.students : []);
  const respostas = $derived(isOpenResponseProgress(progresso) ? progresso.responses : []);
  const porSequencia = $derived(
    isOpenResponseProgress(progresso) && modalidadeDoProgresso(progresso) === 'sequencia-grafo',
  );
  const grupos = $derived(
    agruparRespostas(
      respostas
        .filter((item) => item.status === 'submitted')
        .map((item) => ({ aluno: item.studentName, texto: item.text })),
    ),
  );
  // Só o que os alunos marcaram, sem certo nem errado: o professor decide em aula o que fazer com isso.
  const mapa = $derived(
    porSequencia && isOpenResponseProgress(progresso)
      ? (lerMapa(progresso.activity.payload.promptHtml ?? '')?.mapa ?? null)
      : null,
  );
  const acessos = $derived(acessosPorVertice(grupos.flatMap((grupo) => grupo.alunos.map(() => grupo.sequencia))));
  const acertos = $derived(idCorreta ? alunosEscolha.filter((aluno) => aluno.optionId === idCorreta).length : null);

  $effect(() => {
    const id = atividade?.id;
    if (id && atividade?.status === 'active') void pausa.sincronizar();
  });

  $effect(() => {
    if (atividade?.status !== 'active') return;
    agora = Date.now();
    const timer = setInterval(() => {
      agora = Date.now();
    }, 1000);
    return () => clearInterval(timer);
  });

  /** O foco entra no diálogo ao abrir (teclado e leitor de tela) e volta para a foto de origem ao fechar. */
  function focarAoAbrir(no: HTMLElement) {
    const anterior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    no.focus();
    return { destroy: () => anterior?.isConnected && anterior.focus() };
  }

  async function copiarCodigo() {
    if (typeof navigator === 'undefined' || !navigator.clipboard) {
      erroCopia = txt('Selecione o código e copie manualmente.', 'Select the code and copy it manually.');
      return;
    }
    try {
      await navigator.clipboard.writeText(codigoFormatado);
      codigoCopiado = true;
      erroCopia = null;
      registrarEvento('invite_copied');
      setTimeout(() => {
        codigoCopiado = false;
      }, 2000);
    } catch {
      codigoCopiado = false;
      erroCopia = txt(
        'Não foi possível copiar. Selecione o código e copie manualmente.',
        'Could not copy. Select the code and copy it manually.',
      );
    }
  }

  async function copiarLink() {
    if (typeof navigator === 'undefined' || !navigator.clipboard) {
      erroCopia = txt('Selecione o link e copie manualmente.', 'Select the link and copy it manually.');
      return;
    }
    try {
      await navigator.clipboard.writeText(linkJoin);
      linkCopiado = true;
      erroCopia = null;
      registrarEvento('invite_copied');
      setTimeout(() => {
        linkCopiado = false;
      }, 2000);
    } catch {
      linkCopiado = false;
      erroCopia = txt('Não foi possível copiar o link.', 'Could not copy the link.');
    }
  }
  const nomeDaOpcao = (id: string) => opcoes.find((opcao) => opcao.id === id)?.text ?? id;
  const porcentagem = (id: string) => calcularPorcentagemOpcao(contagens, id, totalRespondido);

  function exportarCsvAtual() {
    if (!progresso) return;
    const salva =
      salvarRodadaNoHistorico(autossave.nome || 'padrao', progresso, codigo) ??
      construirRodadaDoProgresso(progresso, 1, codigo);
    baixarCsv(gerarCsvRodada(salva), nomeArquivoCsv(salva.modalidade, salva.numero));
  }
</script>

<aside
  class="lam"
  class:is-collapsed={janela.collapsed}
  aria-label="Monitor da atividade ao vivo"
  style:left={`${janela.retangulo.x}px`}
  style:top={`${janela.retangulo.y}px`}
  style:width={janela.collapsed ? undefined : `${janela.retangulo.largura}px`}
  style:height={janela.collapsed ? undefined : `${janela.retangulo.altura}px`}
  style:--lam-font-scale={String(janela.fontScale)}
>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header
    class="lam-header"
    onpointerdown={(evento) => janela.iniciarGesto(evento, 'arrasto')}
    onpointermove={janela.moverGesto}
    onpointerup={janela.encerrarGesto}
    onpointercancel={janela.encerrarGesto}
  >
    <div class="lam-main">
      <span class="lam-grip" aria-hidden="true">⋮⋮</span>
      <strong>Monitor da atividade</strong>
      {#if rotuloModalidade}<span class="lam-badge">{rotuloModalidade}</span>{:else if iniciando}<span
          class="lam-badge"
        >
          Iniciando…
        </span>{/if}
    </div>
    <div class="lam-actions" data-cam-no-drag>
      <button
        type="button"
        disabled={janela.fontAtMin}
        onclick={() => janela.ajustarEscalaFonte(janela.fontScale - ZOOM_STEP)}
        aria-label="Diminuir fonte"
        title="Diminuir fonte"
      >
        A−
      </button>
      <span class="lam-percent" aria-live="polite">{janela.fontPercent}%</span>
      <button
        type="button"
        disabled={janela.fontAtMax}
        onclick={() => janela.ajustarEscalaFonte(janela.fontScale + ZOOM_STEP)}
        aria-label="Aumentar fonte"
        title="Aumentar fonte"
      >
        A+
      </button>
      <button
        type="button"
        disabled={janela.fontAtDefault}
        onclick={() => janela.ajustarEscalaFonte(ZOOM_DEFAULT)}
        aria-label="Restaurar tamanho da fonte"
        title="Restaurar 100%"
      >
        ↺
      </button>
      {#if atividade}<button
          type="button"
          onclick={() => {
            void liveActivityStore.refreshProgress();
          }}
          aria-label="Atualizar"
          title="Atualizar"
        >
          ↻
        </button>{/if}
      <button
        type="button"
        onclick={() => {
          janela.collapsed = !janela.collapsed;
        }}
        aria-expanded={!janela.collapsed}
      >
        {janela.collapsed ? 'Mostrar' : 'Ocultar'}
      </button>
      {#if !ativa && !iniciando}<button
          type="button"
          onclick={() => liveActivityStore.dismissMonitor()}
          aria-label="Fechar monitor"
          title="Fechar monitor"
        >
          ✕
        </button>{/if}
    </div>
  </header>

  {#if !janela.collapsed}
    <div class="lam-body">
      {#if liveActivityStore.error}
        <div class="lam-error" role="alert">
          <span>{liveActivityStore.error}</span><button
            type="button"
            onclick={() => liveActivityStore.clearError()}
            aria-label="Dispensar aviso"
          >
            ✕
          </button>
        </div>
      {/if}
      {#each liveActivityStore.avisos as aviso (aviso)}<p class="lam-aviso" role="status">{aviso}</p>{/each}
      {#if iniciando && !atividade}<p class="lam-nota" role="status">
          Conectando à sessão e iniciando a atividade…
        </p>{/if}

      <section class="lam-hero" aria-label="Código de acesso da sessão">
        <span class="lam-hero-rotulo">{txt('Código de acesso', 'Access code')}</span>
        <strong class="lam-codigo">{codigoFormatado}</strong>
        <div class="lam-join">
          <span>
            {txt('Alunos: acesse', 'Students: open')} <code>/join</code>
            {txt('com o código', 'with the code')} <strong>{codigoFormatado}</strong>
          </span>
          <span class="lam-copiar-acoes">
            <button type="button" class="lam-copiar-codigo" onclick={copiarCodigo}>
              {codigoCopiado ? txt('Código copiado', 'Code copied') : txt('Copiar código', 'Copy code')}
            </button>
            {#if !origemLocal}<button type="button" onclick={copiarLink}>
                {linkCopiado ? txt('Link copiado', 'Link copied') : txt('Copiar link', 'Copy link')}
              </button>{/if}
          </span>
        </div>
        {#if origemLocal}<p class="lam-nota-hero">
            {txt(
              'O link só funciona na máquina do professor; use o código.',
              'The link only works on the teacher’s machine; use the code.',
            )}
          </p>{/if}
        {#if erroCopia}<p class="lam-erro-copia" role="alert">{erroCopia}</p>{/if}
        {#if atividade}
          <div class="lam-tempo">
            <span>Tempo restante</span>
            <strong class:is-baixo={ativa && segundosRestantes <= 30} class:is-fim={!ativa}>
              {ativa ? formatarDuracao(segundosRestantes) : 'Encerrada'}
            </strong>
          </div>
          <div class="lam-trilho" aria-hidden="true">
            <div style:width={`${ativa ? percentualRestante : 0}%`}></div>
          </div>
        {/if}
      </section>

      {#if atividade && progresso}
        <div class="lam-titulo"><strong>{titulo}</strong></div>
        {#if socketStore.connectionStatus !== 'connected'}<p class="lam-nota" role="status">
            {socketStore.connectionStatus === 'connecting'
              ? 'Conectando ao tempo real…'
              : 'Tempo real indisponível; atualizando a cada poucos segundos.'}
          </p>{/if}

        {#if isOpenResponseProgress(progresso)}
          <div class="lam-resumo" aria-label="Resumo da turma">
            <div><span>Conectados</span><strong>{progresso.summary.connectedStudents}</strong></div>
            <div><span>Digitando</span><strong>{progresso.summary.typingStudents}</strong></div>
            <div>
              <span>Enviaram</span><strong>{progresso.summary.totalResponses}/{progresso.summary.totalStudents}</strong>
            </div>
          </div>
          {#if mapa && grupos.length}
            <MapaCalorGrafo
              {mapa}
              {acessos}
              total={grupos.reduce((soma, grupo) => soma + grupo.alunos.length, 0)}
              titulo={txt('Mapa de calor da turma', 'Class heat map')}
              legenda={txt(
                'A cor e o número indicam quantos alunos marcaram cada vértice.',
                'The color and the number show how many students marked each vertex.',
              )}
              rotuloEscala={txt('Número de alunos em cada cor:', 'Number of students for each color:')}
            />
          {/if}
          {#if porSequencia}
            <ul class="lam-grupos" aria-label={txt('Respostas agrupadas', 'Grouped answers')}>
              {#each grupos as grupo (grupo.texto)}
                <li>
                  <strong class="lam-grupo-total">{grupo.alunos.length}</strong>
                  <div>
                    <span>{grupo.texto}</span>
                    <small>{grupo.alunos.join(', ')}</small>
                    <progress max={progresso.summary.totalResponses} value={grupo.alunos.length}></progress>
                  </div>
                </li>
              {:else}
                <li class="lam-nota">{txt('Nenhuma resposta enviada ainda.', 'No answers yet.')}</li>
              {/each}
            </ul>
          {/if}
          <ul class="lam-respostas" aria-label="Respostas dos alunos">
            {#each porSequencia ? [] : respostas as resposta (resposta.studentId)}
              <li class:is-pendente={resposta.status !== 'submitted'}>
                <strong>{resposta.studentName}</strong>
                {#if resposta.status === 'submitted'}
                  {#if resposta.text}<p>
                      {resposta.text}
                    </p>{/if}
                  {#if resposta.image}
                    {@const url = resolveLiveActivityAssetUrl(resposta.image.url)}
                    {#if url}
                      <FotoResposta
                        contentKey={resposta.image.contentKey}
                        {url}
                        cache={cacheDeFotos}
                        alt={`Foto enviada por ${resposta.studentName}`}
                        rotulo={`foto de ${resposta.studentName}`}
                        aoAbrir={(objeto) => {
                          fotoAberta = objeto;
                        }}
                      />
                    {/if}
                  {/if}
                {:else}<em>{resposta.status === 'typing' ? 'Digitando…' : 'Conectado'}</em>{/if}
              </li>
            {:else}<li class="lam-vazio">Nenhuma resposta ainda.</li>{/each}
          </ul>
        {:else}
          <div class="lam-resumo" aria-label="Resumo da turma">
            <div>
              <span>Responderam</span><strong>
                {progresso.summary.totalAnswered}/{progresso.summary.totalStudents}
              </strong>
            </div>
            {#if idCorreta}
              <div data-acertos>
                <span>{txt('Acertaram', 'Correct')}</span><strong>{acertos}/{totalRespondido}</strong>
              </div>
            {:else}
              <div><span>Alternativas</span><strong>{opcoes.length}</strong></div>
            {/if}
          </div>
          <ol class="lam-barras" aria-label="Resultado por alternativa">
            {#each opcoes as opcao, indice (opcao.id)}
              <li class:is-correta={idCorreta === opcao.id}>
                <span class="lam-barra-fundo" style:width={`${porcentagem(opcao.id)}%`} aria-hidden="true"></span>
                <span class="lam-letra">{letraDaAlternativa(indice)}</span>
                <span class="lam-opcao">{opcao.text}</span>
                <span class="lam-conta">{contagens[opcao.id] ?? 0} · {porcentagem(opcao.id)}%</span>
              </li>
            {/each}
          </ol>
          <table class="lam-alunos" aria-label="Alunos">
            <thead>
              <tr>
                <th>Aluno</th><th>Resposta</th>{#if idCorreta}<th>{txt('Acertou?', 'Correct?')}</th>{/if}
              </tr>
            </thead>
            <tbody>
              {#each alunosEscolha as aluno (aluno.studentId)}
                <tr>
                  <td>{aluno.studentName}</td>
                  <td>{aluno.optionId ? nomeDaOpcao(aluno.optionId) : '—'}</td>
                  {#if idCorreta}<td class:is-acerto={aluno.optionId === idCorreta}>
                      {aluno.optionId ? (aluno.optionId === idCorreta ? txt('Sim', 'Yes') : txt('Não', 'No')) : '—'}
                    </td>{/if}
                </tr>
              {:else}<tr><td colspan={idCorreta ? 3 : 2} class="lam-vazio">Nenhum aluno conectado.</td></tr>{/each}
            </tbody>
          </table>
        {/if}

        <footer class="lam-rodape">
          {#if atividade.status === 'active'}
            {#if pausa.erro}<span class="lam-erro-pausa" role="alert">{pausa.erro}</span>{/if}
            <button
              type="button"
              class="lam-pausar"
              aria-pressed={pausa.pausada}
              disabled={pausa.ocupado}
              onclick={() => {
                void pausa.alternar();
              }}
            >
              {pausa.ocupado
                ? txt('Aguarde…', 'Please wait…')
                : pausa.pausada
                  ? txt('Retomar', 'Resume')
                  : txt('Pausar', 'Pause')}
            </button>
            <button
              type="button"
              class="lam-encerrar"
              disabled={encerrando}
              onclick={() => {
                void liveActivityStore.endCurrentActivity();
              }}
            >
              {encerrando ? 'Encerrando…' : 'Encerrar atividade'}
            </button>
          {:else}
            <span class="lam-nota">
              Atividade encerrada{#if idCorreta}{` · ${acertos} de ${totalRespondido} acertaram`}{/if}{idCorreta
                ? ` · correta: ${nomeDaOpcao(idCorreta)}`
                : ''}
            </span>
            <button type="button" class="lam-csv" onclick={exportarCsvAtual}>
              {txt('Baixar CSV', 'Download CSV')}
            </button>
            <button type="button" onclick={() => liveActivityStore.dismissMonitor()}>Fechar</button>
          {/if}
        </footer>
      {/if}
    </div>
    {#each BORDAS_JANELA as borda (borda)}
      <button
        type="button"
        class={`lam-resize borda-${borda}`}
        data-cam-no-drag
        aria-label={`Redimensionar monitor pela ${borda.length === 1 ? 'borda' : 'canto'} ${NOME_BORDA_JANELA[borda]}`}
        title="Arraste para redimensionar; use as setas do teclado"
        onpointerdown={(evento) => janela.iniciarGesto(evento, 'redimensionamento', borda)}
        onpointermove={janela.moverGesto}
        onpointerup={janela.encerrarGesto}
        onpointercancel={janela.encerrarGesto}
        onkeydown={(evento) => janela.redimensionarPeloTeclado(evento, borda)}
      ></button>
    {/each}
  {/if}
</aside>

<svelte:window
  onkeydown={(evento) => {
    if (fotoAberta && evento.key === 'Escape') {
      evento.preventDefault();
      fotoAberta = null;
    }
  }}
/>
{#if fotoAberta}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div
    class="lam-lightbox"
    role="dialog"
    tabindex="-1"
    aria-modal="true"
    aria-label="Foto ampliada"
    onclick={() => {
      fotoAberta = null;
    }}
  >
    <img src={fotoAberta} alt="Foto enviada pelo aluno, ampliada" />
    <button
      type="button"
      aria-label="Fechar foto"
      use:focarAoAbrir
      onclick={() => {
        fotoAberta = null;
      }}
    >
      ✕
    </button>
  </div>
{/if}

<style>
  .lam {
    position: fixed;
    z-index: var(--layer-window);
    min-width: 340px;
    min-height: 240px;
    max-width: calc(100vw - 16px);
    max-height: calc(100dvh - 16px);
    display: flex;
    flex-direction: column;
    border: 1px solid var(--line-mid, var(--line));
    border-radius: var(--radius-lg, var(--radius-md));
    background: color-mix(in srgb, var(--panel) 96%, transparent);
    color: var(--ink);
    box-shadow: var(--shadow-panel, 0 16px 48px rgb(0 0 0 / 34%));
    backdrop-filter: blur(12px);
    font-family: var(--font-ui);
    font-size: var(--font-size-md, 13px);
    container-type: inline-size;
    overflow: hidden;
  }
  .lam.is-collapsed {
    width: auto;
    height: auto;
    min-width: 0;
    min-height: 0;
    container-type: normal;
  }
  .lam-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--line);
    background: color-mix(in srgb, var(--panel) 88%, var(--ink) 4%);
    cursor: grab;
    touch-action: none;
    user-select: none;
    flex-shrink: 0;
  }
  .lam.is-collapsed .lam-header {
    border-bottom: 0;
  }
  .lam-main,
  .lam-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    min-width: 0;
  }
  .lam-grip {
    color: var(--muted);
    font-weight: 700;
    letter-spacing: -0.08em;
    opacity: 0.7;
  }
  .lam-badge {
    padding: 2px 7px;
    border-radius: var(--radius-sm);
    font-size: 0.82em;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent);
  }
  .lam-percent {
    min-width: 36px;
    text-align: center;
    color: var(--muted);
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 0.8em;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .lam button {
    font: inherit;
    cursor: pointer;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    padding: 4px 9px;
    font-size: 0.88em;
    line-height: 1.3;
  }
  .lam button:hover:not(:disabled) {
    border-color: var(--accent);
  }
  .lam button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .lam-body {
    flex: 1;
    min-height: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 16px 8px;
    margin-bottom: 8px;
    font-size: calc(var(--font-size-md, 13px) * var(--lam-font-scale, 1));
    overflow-x: hidden;
    overflow-y: auto;
  }
  .lam-hero {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 14px;
    border-radius: var(--radius-md);
    background: linear-gradient(
      135deg,
      color-mix(in srgb, var(--accent) 22%, #0c1726),
      color-mix(in srgb, var(--accent) 32%, #132238)
    );
    color: #f8fafc;
    flex-shrink: 0;
  }
  .lam-hero-rotulo {
    font-size: 0.8em;
    font-weight: 800;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    text-align: center;
    opacity: 0.82;
  }
  .lam-codigo {
    display: block;
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: min(calc(clamp(2.4rem, 12cqw, 4.2rem) * var(--lam-font-scale, 1)), 13cqw);
    font-weight: 800;
    letter-spacing: 0.06em;
    line-height: 1.05;
    text-align: center;
    color: #fff;
    white-space: nowrap;
    user-select: all;
  }
  .lam-join {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 6px;
    border-top: 1px solid rgb(255 255 255 / 14%);
    font-size: 0.88em;
  }
  .lam-hero .lam-join button {
    background: rgb(255 255 255 / 12%);
    border-color: rgb(255 255 255 / 24%);
    color: #fff;
    font-weight: 600;
  }
  .lam-copiar-acoes {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }
  .lam-hero .lam-join .lam-copiar-codigo {
    background: #fff;
    border-color: #fff;
    color: #0c1726;
  }
  .lam-nota-hero,
  .lam-erro-copia {
    margin: 0;
    font-size: 0.82em;
    color: rgb(255 255 255 / 78%);
  }
  .lam-erro-copia {
    color: #fecaca;
  }
  .lam-tempo {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .lam-tempo strong {
    padding: 0.15em 0.6em;
    border-radius: var(--radius-sm);
    background: rgb(255 255 255 / 14%);
    font-family: var(--font-mono, ui-monospace, monospace);
    font-variant-numeric: tabular-nums;
  }
  .lam-tempo strong.is-baixo {
    background: var(--danger);
  }
  .lam-tempo strong.is-fim {
    opacity: 0.7;
  }
  .lam-trilho {
    height: 10px;
    overflow: hidden;
    border-radius: 999px;
    background: rgb(255 255 255 / 16%);
  }
  .lam-trilho div {
    height: 100%;
    border-radius: inherit;
    background: #38bdf8;
    transition: width 0.24s ease;
  }
  .lam-titulo {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .lam-nota {
    margin: 0;
    color: var(--muted);
    font-size: 0.92em;
    overflow-wrap: anywhere;
  }
  .lam-aviso {
    margin: 0;
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid color-mix(in srgb, #d97706 50%, transparent);
    background: color-mix(in srgb, #d97706 10%, transparent);
    font-size: 0.92em;
    overflow-wrap: anywhere;
  }
  .lam-error {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid color-mix(in srgb, var(--danger) 45%, transparent);
    background: color-mix(in srgb, var(--danger) 10%, transparent);
    font-size: 0.92em;
  }
  .lam-error button {
    border: 0;
    background: transparent;
    padding: 0 4px;
  }
  .lam-resumo {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 8em), 1fr));
    gap: 8px;
  }
  .lam-resumo div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--ink) 3%, transparent);
  }
  .lam-resumo span {
    font-size: 0.8em;
    color: var(--muted);
  }
  .lam-resumo strong {
    font-size: 1.1em;
  }
  .lam-barras {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .lam-barras li {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    overflow: hidden;
  }
  .lam-barras li > :not(.lam-barra-fundo) {
    position: relative;
  }
  .lam-barra-fundo {
    position: absolute;
    inset: 0 auto 0 0;
    background: color-mix(in srgb, var(--accent) 22%, transparent);
    transition: width 0.35s ease;
  }
  .lam-barras li.is-correta {
    border-color: #16a34a;
  }
  .lam-barras li.is-correta .lam-barra-fundo {
    background: color-mix(in srgb, #16a34a 26%, transparent);
  }
  .lam-letra {
    flex: none;
    display: inline-grid;
    place-items: center;
    width: 1.6em;
    height: 1.6em;
    border-radius: 50%;
    font-weight: 800;
    font-size: 0.85em;
    background: color-mix(in srgb, var(--ink) 10%, transparent);
  }
  .lam-opcao {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .lam-conta {
    flex: none;
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    font-size: 0.9em;
  }
  .lam-alunos {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.92em;
  }
  .lam-alunos th,
  .lam-alunos td {
    text-align: start;
    padding: 5px 8px;
    border-bottom: 1px solid var(--line);
    overflow-wrap: anywhere;
  }
  .lam-alunos th {
    color: var(--muted);
    font-weight: 600;
    font-size: 0.85em;
  }
  .lam-alunos td.is-acerto {
    color: #16a34a;
    font-weight: 700;
  }
  .lam-vazio {
    color: var(--muted);
    font-style: italic;
  }
  .lam-grupos {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .lam-grupos li {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    overflow-wrap: anywhere;
  }
  .lam-grupos li > div {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 4px;
  }
  .lam-grupos small {
    color: var(--muted);
  }
  .lam-grupos progress {
    width: 100%;
    height: 6px;
    accent-color: var(--accent);
  }
  .lam-grupo-total {
    min-width: 2ch;
    font-size: 1.8em;
    text-align: center;
  }
  .lam-respostas {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .lam-respostas li {
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    overflow-wrap: anywhere;
  }
  .lam-respostas li.is-pendente {
    opacity: 0.65;
  }
  .lam-respostas p {
    margin: 4px 0 0;
    white-space: pre-wrap;
  }
  .lam-rodape {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    flex-shrink: 0;
    padding-bottom: 10px;
  }
  .lam-rodape .lam-nota {
    margin-inline-end: auto;
  }
  .lam-erro-pausa {
    margin-inline-end: auto;
    color: var(--danger);
    font-size: 0.85em;
  }
  .lam-body .lam-pausar {
    padding: 6px 14px;
    font-weight: 700;
  }
  .lam-body .lam-encerrar {
    border-color: color-mix(in srgb, var(--danger) 55%, transparent);
    background: color-mix(in srgb, var(--danger) 14%, transparent);
    color: var(--danger);
    padding: 6px 14px;
    font-weight: 700;
  }
  .lam-lightbox {
    position: fixed;
    inset: 0;
    z-index: calc(var(--layer-window) + 1);
    display: grid;
    place-items: center;
    background: rgb(0 0 0 / 78%);
    cursor: zoom-out;
  }
  .lam-lightbox img {
    max-width: 92vw;
    max-height: 90vh;
    border-radius: var(--radius-md);
  }
  .lam-lightbox button {
    position: absolute;
    top: 14px;
    right: 14px;
    border: 0;
    border-radius: 50%;
    width: 36px;
    height: 36px;
    font-size: 16px;
    cursor: pointer;
  }
  .lam-resize {
    position: absolute;
    padding: 0 !important;
    border: 0 !important;
    background: transparent !important;
    touch-action: none;
  }
  .lam-resize:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -3px;
  }
  .lam-resize.borda-s {
    left: 14px;
    right: 14px;
    bottom: 0;
    height: 8px;
    cursor: ns-resize;
  }
  .lam-resize.borda-e,
  .lam-resize.borda-w {
    top: 14px;
    bottom: 14px;
    width: 10px;
  }
  .lam-resize.borda-e {
    right: 0;
    cursor: ew-resize;
  }
  .lam-resize.borda-w {
    left: 0;
    cursor: ew-resize;
  }
  .lam-resize.borda-se,
  .lam-resize.borda-sw {
    width: 20px;
    height: 20px;
  }
  .lam-resize.borda-se {
    bottom: 0;
    right: 0;
    cursor: nwse-resize;
  }
  .lam-resize.borda-sw {
    bottom: 0;
    left: 0;
    cursor: nesw-resize;
  }
</style>
