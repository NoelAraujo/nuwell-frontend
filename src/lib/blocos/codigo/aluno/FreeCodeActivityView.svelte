<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { CodeActivity } from '$lib/backend/codeActivity';
  import { ControladorDraftCodigo, DEBOUNCE_DRAFT_CODIGO_MS } from '../draft/controladorDraftCodigo.svelte';
  import EditorCodigoAutoria from '../draft/EditorCodigoAutoria.svelte';
  import LegendaAutoria from '../draft/LegendaAutoria.svelte';

  interface Props {
    activity: CodeActivity;
    sessionId: string;
    studentId: string;
    token: string;
    sessionPaused: boolean;
  }

  let { activity, sessionId, studentId, token, sessionPaused }: Props = $props();

  // Instância única do controlador. O pai entrega um novo objeto `activity` a
  // cada evento de progresso; criar o controlador em `$derived` o recriaria
  // vazio nessas atualizações e o editor voltaria a "Sem rascunho". O
  // componente é remontado por `{#key activeActivity.id}` quando a atividade
  // muda, então esta instância acompanha exatamente um rascunho. `untrack`
  // documenta que a identidade é intencionalmente a do primeiro render.
  const controlador = untrack(
    () =>
      new ControladorDraftCodigo({
        sessionId: activity.sessionId || sessionId,
        activityId: activity.id,
        papel: 'student',
        studentId,
        obterToken: () => token,
      }),
  );

  const linhas = $derived(Math.max(1, controlador.codigo.split('\n').length));
  const caracteres = $derived(Array.from(controlador.codigo).length);
  let pausaAnterior = false;

  // A pausa bloqueia a edição sem desmontar o editor. Ao retomar, busca o
  // documento atual para cobrir qualquer evento de rascunho perdido nesse
  // intervalo; o controlador preserva texto digitado enquanto o GET ocorre.
  $effect(() => {
    const pausada = sessionPaused;
    const retomou = pausaAnterior && !pausada;
    pausaAnterior = pausada;
    if (retomou) untrack(() => void controlador.recarregarSeLimpo());
  });

  function formatarAtualizacao(valor: number | string | null): string {
    if (valor === null) return '';
    const data = new Date(valor);
    if (Number.isNaN(data.getTime())) return typeof valor === 'string' ? valor : '';
    return data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  onMount(() => {
    void controlador.iniciar();
    return () => controlador.destroy();
  });
</script>

<section class="free-code" data-modalidade="livre" data-estado={controlador.estado}>
  <header class="free-toolbar">
    <div class="free-heading">
      <div class="free-title-row">
        <h2>Editor de código</h2>
        {#if activity.language}<span class="free-language">{activity.language}</span>{/if}
      </div>
      <p class="free-subtitle">
        Escreva livremente. O texto é sincronizado com o professor em pequenos lotes; não há envio a cada tecla.
      </p>
    </div>
    <div class="free-actions">
      <span class="free-status" data-estado={controlador.estado} role="status" aria-live="polite">
        {controlador.rotuloEstado}
      </span>
      <button
        type="button"
        class="free-entregar"
        disabled={!controlador.podeEntregar || controlador.ocupado}
        onclick={() => {
          void controlador.entregar();
        }}
      >
        {controlador.ocupado ? 'Entregando…' : controlador.entregue ? 'Entregue' : 'Entregar'}
      </button>
    </div>
  </header>

  {#if controlador.professorEditando}
    <div class="free-banner free-banner-teacher" role="status" data-professor-editando>
      <strong>O professor está editando este código.</strong>
      <span>A edição fica bloqueada até ele devolver o código para você.</span>
    </div>
  {/if}

  {#if controlador.entregue}
    <div class="free-banner free-banner-delivered" role="status" data-entregue>
      <strong>Código entregue ao professor.</strong>
      <span>Se o professor devolver, você poderá continuar editando.</span>
    </div>
  {/if}

  {#if controlador.conflito}
    <div class="free-conflict" role="alert" data-conflito-draft>
      <div class="free-conflict-text">
        <strong>O documento mudou no servidor.</strong>
        <p>
          Seu texto continua no editor e não foi sobrescrito. Escolha como continuar: carregar a versão do servidor ou
          enviar o seu texto como a nova versão.
        </p>
      </div>
      <div class="free-conflict-actions">
        <button
          type="button"
          class="free-secondary-btn free-conflict-use-server"
          onclick={() => controlador.usarVersaoRemota()}
        >
          Usar versão do servidor
        </button>
        <button
          type="button"
          class="free-secondary-btn free-conflict-send-local"
          disabled={!controlador.podeEditar}
          onclick={() => {
            void controlador.enviarTextoLocal();
          }}
        >
          Enviar meu texto
        </button>
      </div>
      {#if controlador.documentoRemoto}
        <details class="free-remote-details">
          <summary>
            Ver versão do servidor (revisão {controlador.documentoRemoto.revisao})
          </summary>
          <pre class="free-remote-preview">{controlador.documentoRemoto.codigo}</pre>
        </details>
      {/if}
    </div>
  {:else if controlador.erro}
    <div class="free-conflict" role="alert" data-erro-draft>
      <div class="free-conflict-text">
        <strong>Não foi possível sincronizar.</strong>
        <p>{controlador.erro}</p>
      </div>
      <div class="free-conflict-actions">
        <button
          type="button"
          class="free-secondary-btn"
          onclick={() => {
            void controlador.tentarNovamente();
          }}
        >
          Tentar novamente
        </button>
      </div>
    </div>
  {/if}

  <div class="free-editor-shell">
    <div class="free-editor-meta">
      <span>{linhas} {linhas === 1 ? 'linha' : 'linhas'}</span>
      <span>{caracteres} caracteres</span>
      {#if controlador.documento}
        <span>revisão {controlador.documento.revisao}</span>
      {/if}
      {#if controlador.atualizadoEm !== null}
        <span>atualizado às {formatarAtualizacao(controlador.atualizadoEm)}</span>
      {/if}
    </div>

    <div class="free-editor-label-row">
      <label class="free-editor-label" for="free-code-textarea">Seu código</label>
      <LegendaAutoria id="free-code-autoria" />
    </div>
    <EditorCodigoAutoria
      id="free-code-textarea"
      rotulo="Seu código"
      value={controlador.codigo}
      marcas={controlador.marcasAutoria}
      descritoPor="free-code-help free-code-autoria"
      classeTextarea="free-code-textarea"
      readonly={!controlador.podeEditar || controlador.ocupado}
      maxlength={16384}
      placeholder="// Escreva seu código aqui…"
      aoDigitar={(valor) => controlador.aoDigitar(valor)}
    />
    <p id="free-code-help" class="free-editor-help">
      {#if controlador.professorEditando}
        O professor está no controle do editor.
      {:else if controlador.entregue}
        A entrega está registrada no servidor.
      {:else if controlador.podeEditar}
        Alterações são agrupadas por cerca de {DEBOUNCE_DRAFT_CODIGO_MS / 1000}s antes do envio.
      {:else}
        Aguardando a liberação do editor.
      {/if}
    </p>
  </div>
</section>

<style>
  .free-code {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: 100%;
    padding: 18px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--panel);
    box-shadow: var(--shadow-preview);
  }

  .free-toolbar {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
  }

  .free-heading {
    min-width: 0;
    flex: 1 1 280px;
  }

  .free-title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .free-title-row h2 {
    margin: 0;
    font-size: 1.1rem;
    color: var(--ink);
  }

  .free-language {
    padding: 2px 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    background: var(--surface-sunken);
    color: var(--muted);
    font-family: var(--font-mono);
    font-size: var(--font-size-sm);
  }

  .free-subtitle {
    margin: 4px 0 0;
    color: var(--muted);
    font-size: var(--font-size-md);
    line-height: 1.5;
  }

  .free-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .free-status {
    padding: 4px 9px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    background: var(--surface-sunken);
    color: var(--muted);
    font-size: var(--font-size-sm);
    font-weight: 600;
    white-space: nowrap;
  }

  .free-status[data-estado='sincronizado'] {
    border-color: color-mix(in srgb, #2f9e66 40%, var(--line));
    background: color-mix(in srgb, #2f9e66 12%, var(--panel));
    color: #1f7a4d;
  }

  .free-status[data-estado='pendente'],
  .free-status[data-estado='salvando'],
  .free-status[data-estado='carregando'] {
    border-color: color-mix(in srgb, var(--accent) 42%, var(--line));
    background: color-mix(in srgb, var(--accent) 10%, var(--panel));
    color: var(--accent);
  }

  .free-status[data-estado='professor'] {
    border-color: color-mix(in srgb, #d97706 45%, var(--line));
    background: color-mix(in srgb, #d97706 12%, var(--panel));
    color: #a15c07;
  }

  .free-status[data-estado='conflito'],
  .free-status[data-estado='erro'] {
    border-color: color-mix(in srgb, var(--danger) 45%, var(--line));
    background: color-mix(in srgb, var(--danger) 10%, var(--panel));
    color: var(--danger);
  }

  .free-status[data-estado='entregue'] {
    border-color: color-mix(in srgb, #2f9e66 45%, var(--line));
    background: color-mix(in srgb, #2f9e66 14%, var(--panel));
    color: #1f7a4d;
  }

  .free-entregar {
    padding: 7px 16px;
    border: 1px solid var(--accent);
    border-radius: var(--radius-md);
    background: var(--accent);
    color: #ffffff;
    font-weight: 700;
    font-size: var(--font-size-md);
    cursor: pointer;
  }

  .free-entregar:hover:not(:disabled) {
    filter: brightness(1.06);
  }

  .free-entregar:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .free-banner {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    font-size: var(--font-size-md);
    line-height: 1.45;
  }

  .free-banner strong {
    color: var(--ink);
  }

  .free-banner span {
    color: var(--muted);
  }

  .free-banner-teacher {
    border-color: color-mix(in srgb, #d97706 45%, var(--line));
    background: color-mix(in srgb, #d97706 10%, var(--panel));
  }

  .free-banner-delivered {
    border-color: color-mix(in srgb, #2f9e66 42%, var(--line));
    background: color-mix(in srgb, #2f9e66 10%, var(--panel));
  }

  .free-conflict {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    border: 1px solid color-mix(in srgb, var(--danger) 42%, var(--line));
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--danger) 8%, var(--panel));
  }

  .free-conflict-text strong {
    color: var(--ink);
  }

  .free-conflict-text p {
    margin: 3px 0 0;
    color: var(--ink);
    font-size: var(--font-size-md);
    line-height: 1.5;
  }

  .free-conflict-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .free-secondary-btn {
    padding: 6px 12px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-md);
    font-weight: 600;
    cursor: pointer;
  }

  .free-secondary-btn:hover:not(:disabled) {
    border-color: var(--accent);
    color: var(--accent);
  }

  .free-secondary-btn:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .free-remote-details {
    color: var(--muted);
    font-size: var(--font-size-sm);
  }

  .free-remote-details summary {
    cursor: pointer;
  }

  .free-remote-preview {
    max-height: 220px;
    margin: 8px 0 0;
    padding: 10px;
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--code-default-bg);
    color: var(--code-default-fg);
    font-family: var(--font-mono);
    font-size: var(--font-size-sm);
    white-space: pre;
  }

  .free-editor-shell {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .free-editor-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    color: var(--muted);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
  }

  .free-editor-label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 12px;
    min-width: 0;
  }

  .free-editor-label {
    color: var(--ink);
    font-size: var(--font-size-sm);
    font-weight: 700;
  }

  .free-editor-shell {
    --autoria-fonte: 14px;
    --autoria-linha: 1.6;
    --autoria-padding: 14px;
    --autoria-altura-min: 340px;
    --autoria-tab: 2;
    --autoria-foco-offset: 2px;
  }

  .free-editor-help {
    margin: 0;
    color: var(--muted);
    font-size: var(--font-size-sm);
  }

  @media (max-width: 640px) {
    .free-code {
      padding: 12px;
    }

    .free-editor-shell {
      --autoria-fonte: 13px;
      --autoria-altura-min: 260px;
    }

    .free-actions {
      width: 100%;
      justify-content: space-between;
    }
  }
</style>
