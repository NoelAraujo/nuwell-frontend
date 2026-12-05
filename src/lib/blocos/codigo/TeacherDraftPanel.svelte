<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import type { CodeActivityStudentProgress } from '$lib/backend/codeActivity';
  import { obterCredenciaisProfessor } from '$lib/backend/teacherSession';
  import { ControladorDraftCodigo } from './draft/controladorDraftCodigo.svelte';
  import EditorCodigoAutoria from './draft/EditorCodigoAutoria.svelte';
  import LegendaAutoria from './draft/LegendaAutoria.svelte';

  interface Props {
    sessionId: string;
    activityId: string;
    students: CodeActivityStudentProgress[];
    linguagem?: string;
  }

  type EstadoListaAluno = 'aguardando' | 'aluno' | 'professor' | 'entregue' | 'offline';

  interface ResumoDraft {
    revisao: number;
    atualizadoEm: number | string;
    editor: 'student' | 'teacher';
    entregue: boolean;
  }

  const ROTULOS_ESTADO_ALUNO: Record<EstadoListaAluno, string> = {
    aguardando: 'Aguardando',
    aluno: 'Aluno editando',
    professor: 'Professor editando',
    entregue: 'Entregue',
    offline: 'Offline',
  };

  let { sessionId, activityId, students, linguagem = '' }: Props = $props();

  let selecionado = $state('');
  let busca = $state('');
  let trocando = $state(false);
  let alvoTroca = $state('');
  let erroTroca = $state<string | null>(null);
  let resumos = $state<Record<string, ResumoDraft>>({});
  let listaRef = $state<HTMLUListElement | null>(null);
  let buscaRef = $state<HTMLInputElement | null>(null);

  // Instância única do controlador. `students` muda a cada progresso e os
  // componentes pais já remontam este painel por `activity.id`; recriar o
  // controlador a cada atualização apagaria o documento carregado. A troca de
  // aluno acontece dentro da mesma instância, por `trocarAluno`. `untrack`
  // documenta que a identidade é intencionalmente a do primeiro render.
  const controlador = untrack(
    () =>
      new ControladorDraftCodigo({
        sessionId,
        activityId,
        papel: 'teacher',
        studentId: '',
        obterToken: async () => (await obterCredenciaisProfessor()).token,
      }),
  );

  const alunoSelecionado = $derived(students.find((aluno) => aluno.studentId === selecionado) ?? null);

  const alunosFiltrados = $derived.by(() => {
    const termos = normalizar(busca.trim()).split(/\s+/).filter(Boolean);
    if (termos.length === 0) return students;
    return students.filter((aluno) => {
      const nome = normalizar(aluno.studentName);
      return termos.every((termo) => nome.includes(termo));
    });
  });

  function normalizar(texto: string): string {
    return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  }

  function formatarAtualizacao(valor: number | string | null): string {
    if (valor === null) return '';
    const data = new Date(valor);
    if (Number.isNaN(data.getTime())) return typeof valor === 'string' ? valor : '';
    const hoje = new Date();
    const mesmoDia = data.toDateString() === hoje.toDateString();
    return mesmoDia
      ? data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
      : data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  }

  function resumoDoAluno(aluno: CodeActivityStudentProgress): ResumoDraft | null {
    if (aluno.studentId === selecionado && controlador.documento) {
      const documento = controlador.documento;
      return {
        revisao: documento.revisao,
        atualizadoEm: documento.atualizadoEm,
        editor: documento.editor,
        entregue: documento.entregue,
      };
    }
    return resumos[aluno.studentId] ?? null;
  }

  function revisaoDoAluno(aluno: CodeActivityStudentProgress): number | null {
    return resumoDoAluno(aluno)?.revisao ?? null;
  }

  function atualizadoDoAluno(aluno: CodeActivityStudentProgress): string {
    const resumo = resumoDoAluno(aluno);
    return formatarAtualizacao(resumo?.atualizadoEm ?? aluno.updatedAt);
  }

  function estadoDoAluno(aluno: CodeActivityStudentProgress): EstadoListaAluno {
    if (!aluno.isOnline || aluno.status === 'offline') return 'offline';
    const resumo = resumoDoAluno(aluno);
    if (resumo) {
      if (resumo.entregue) return 'entregue';
      if (resumo.editor === 'teacher') return 'professor';
      return 'aluno';
    }
    if (aluno.status === 'done') return 'entregue';
    if (aluno.status === 'typing') return 'aluno';
    return 'aguardando';
  }

  function rotuloPresenca(aluno: CodeActivityStudentProgress): string {
    return aluno.isOnline ? 'Online' : 'Offline';
  }

  function aplicarSelecao(studentId: string): void {
    // Antes de zerar o documento no controlador, guarda o estado do aluno que
    // está saindo; a troca é síncrona e o efeito de cache pode não rodar antes.
    registrarResumoAtual();
    selecionado = studentId;
    void controlador.trocarAluno(studentId);
  }

  function registrarResumoAtual(): void {
    const id = controlador.alunoId;
    const documento = controlador.documento;
    if (!id || !documento) return;
    resumos = {
      ...resumos,
      [id]: {
        revisao: documento.revisao,
        atualizadoEm: documento.atualizadoEm,
        editor: documento.editor,
        entregue: documento.entregue,
      },
    };
  }

  async function selecionarAluno(studentId: string): Promise<void> {
    if (studentId === selecionado || trocando || controlador.ocupado) return;
    erroTroca = null;

    if (controlador.precisaDevolver) {
      trocando = true;
      alvoTroca = studentId;
      const devolvido = await controlador.devolver();
      trocando = false;
      alvoTroca = '';
      if (!devolvido) {
        erroTroca =
          'Não foi possível devolver o controle ao aluno atual. ' +
          'A seleção foi mantida para você resolver o erro antes de trocar.';
        return;
      }
    }

    aplicarSelecao(studentId);
  }

  async function devolverControle(): Promise<void> {
    erroTroca = null;
    await controlador.devolver();
  }

  function assumirEdicao(): void {
    erroTroca = null;
    void controlador.assumir();
  }

  async function tentarNovamente(): Promise<void> {
    erroTroca = null;
    await controlador.tentarNovamente();
  }

  function usarVersaoRemota(): void {
    erroTroca = null;
    controlador.usarVersaoRemota();
  }

  async function enviarTextoLocal(): Promise<void> {
    erroTroca = null;
    await controlador.enviarTextoLocal();
  }

  function focarResultado(indice: number): void {
    const botoes = listaRef?.querySelectorAll<HTMLButtonElement>('button[data-aluno-id]');
    if (!botoes || botoes.length === 0) return;
    const alvo = Math.max(0, Math.min(indice, botoes.length - 1));
    botoes[alvo]?.focus();
  }

  async function aoTeclarBusca(evento: KeyboardEvent): Promise<void> {
    if (evento.key === 'ArrowDown') {
      evento.preventDefault();
      await tick();
      focarResultado(0);
      return;
    }
    if (evento.key === 'ArrowUp') {
      evento.preventDefault();
      await tick();
      focarResultado(alunosFiltrados.length - 1);
      return;
    }
    if (evento.key === 'Enter') {
      evento.preventDefault();
      const primeiro = alunosFiltrados[0];
      if (primeiro) await selecionarAluno(primeiro.studentId);
      return;
    }
    if (evento.key === 'Escape' && busca) {
      evento.preventDefault();
      busca = '';
    }
  }

  function aoTeclarAluno(evento: KeyboardEvent, indice: number): void {
    if (evento.key === 'ArrowDown') {
      evento.preventDefault();
      focarResultado(indice + 1);
      return;
    }
    if (evento.key === 'ArrowUp') {
      evento.preventDefault();
      if (indice === 0) buscaRef?.focus();
      else focarResultado(indice - 1);
      return;
    }
    if (evento.key === 'Home') {
      evento.preventDefault();
      focarResultado(0);
      return;
    }
    if (evento.key === 'End') {
      evento.preventDefault();
      focarResultado(alunosFiltrados.length - 1);
    }
  }

  // Guarda a última revisão conhecida de cada aluno visitado, para a lista
  // continuar mostrando revisão/estado ao alternar entre eles. É apenas
  // memória da sessão: nada é gravado no navegador.
  $effect(() => {
    const id = controlador.alunoId;
    const documento = controlador.documento;
    if (!id || !documento) return;
    const atual = untrack(() => resumos[id]);
    if (
      atual &&
      atual.revisao === documento.revisao &&
      atual.atualizadoEm === documento.atualizadoEm &&
      atual.editor === documento.editor &&
      atual.entregue === documento.entregue
    ) {
      return;
    }
    resumos = {
      ...untrack(() => resumos),
      [id]: {
        revisao: documento.revisao,
        atualizadoEm: documento.atualizadoEm,
        editor: documento.editor,
        entregue: documento.entregue,
      },
    };
  });

  // Seleção inicial (e recuperação quando o aluno some da lista). Uma troca
  // causada por clique passa por `selecionarAluno`, que devolve o controle
  // antes de mudar; aqui só entramos quando ainda não há seleção válida.
  $effect(() => {
    const lista = students;
    if (lista.length === 0) {
      if (selecionado) selecionado = '';
      return;
    }
    if (selecionado && lista.some((aluno) => aluno.studentId === selecionado)) return;
    if (trocando || controlador.ocupado || controlador.precisaDevolver) return;
    const candidato = lista.find((aluno) => aluno.isOnline) ?? lista[0];
    if (!candidato) return;
    aplicarSelecao(candidato.studentId);
  });

  onMount(() => () => controlador.destroy());
</script>

<section class="teacher-draft" data-superficie="professor-draft">
  <header class="tdp-header">
    <div class="tdp-heading">
      <h3>Código do aluno</h3>
      <p>Busque um aluno, acompanhe o rascunho e devolva o controle quando terminar.</p>
    </div>
    {#if linguagem}<span class="tdp-language">{linguagem}</span>{/if}
  </header>

  {#if students.length === 0}
    <p class="tdp-empty">Nenhum aluno registrou atividade de código ainda.</p>
  {:else}
    <div class="tdp-layout">
      <aside class="tdp-sidebar" aria-label="Alunos da atividade">
        <label class="tdp-search" for="tdp-busca">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <circle cx="10.5" cy="10.5" r="6.5"></circle>
            <path d="m16 16 4 4"></path>
          </svg>
          <input
            id="tdp-busca"
            bind:this={buscaRef}
            type="search"
            placeholder="Buscar aluno"
            aria-label="Buscar aluno por nome"
            title="Digite para filtrar; use ↑↓ para navegar e Enter para abrir."
            autocomplete="off"
            bind:value={busca}
            onkeydown={aoTeclarBusca}
          />
        </label>

        <div class="tdp-count-row">
          <span class="tdp-count" aria-live="polite">{alunosFiltrados.length} de {students.length}</span>
          {#if busca}
            <button
              type="button"
              class="tdp-clear"
              aria-label="Limpar busca"
              onclick={() => {
                busca = '';
                buscaRef?.focus();
              }}
            >
              Limpar
            </button>
          {/if}
        </div>

        {#if alunosFiltrados.length === 0}
          <p class="tdp-list-empty">Nenhum aluno encontrado.</p>
        {:else}
          <ul class="tdp-student-list" bind:this={listaRef} aria-label="Alunos encontrados">
            {#each alunosFiltrados as aluno, indice (aluno.studentId)}
              {@const estado = estadoDoAluno(aluno)}
              {@const revisao = revisaoDoAluno(aluno)}
              {@const atualizado = atualizadoDoAluno(aluno)}
              <li>
                <button
                  type="button"
                  class="tdp-student"
                  class:is-selected={selecionado === aluno.studentId}
                  class:is-pending={alvoTroca === aluno.studentId}
                  data-aluno-id={aluno.studentId}
                  data-estado={estado}
                  aria-pressed={selecionado === aluno.studentId}
                  aria-busy={alvoTroca === aluno.studentId}
                  onclick={() => {
                    void selecionarAluno(aluno.studentId);
                  }}
                  onkeydown={(evento) => aoTeclarAluno(evento, indice)}
                >
                  <span class="tdp-student-top">
                    <span class="tdp-dot" class:is-online={aluno.isOnline} aria-hidden="true"></span>
                    <span class="tdp-student-name" title={aluno.studentName}>{aluno.studentName}</span>
                  </span>
                  <span class="tdp-student-meta">
                    <span class="tdp-presence">{rotuloPresenca(aluno)}</span>
                    <span class="tdp-badge" data-estado={estado}>{ROTULOS_ESTADO_ALUNO[estado]}</span>
                  </span>
                  <span class="tdp-student-meta tdp-updated">
                    <span>{revisao === null ? 'rev. —' : `rev. ${revisao}`}</span>
                    <span>{atualizado ? `atualizado ${atualizado}` : 'sem atualização'}</span>
                  </span>
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </aside>

      <div class="tdp-editor-pane" aria-busy={trocando || controlador.carregando}>
        {#if alunoSelecionado}
          <div class="tdp-editor-head">
            <div class="tdp-editor-title">
              <span
                class="tdp-dot"
                class:is-online={alunoSelecionado.isOnline}
                title={alunoSelecionado.isOnline ? 'Aluno online' : 'Aluno offline'}
              ></span>
              <strong title={alunoSelecionado.studentName}>{alunoSelecionado.studentName}</strong>
              <span class="tdp-status" data-estado={controlador.estado} role="status" aria-live="polite">
                {controlador.rotuloEstado}
              </span>
            </div>
            <div class="tdp-meta">
              {#if controlador.documento}
                <span>revisão {controlador.documento.revisao}</span>
                <span>
                  {controlador.documento.editor === 'teacher' ? 'professor no controle' : 'aluno no controle'}
                </span>
              {/if}
              {#if controlador.atualizadoEm !== null}
                <span>atualizado às {formatarAtualizacao(controlador.atualizadoEm)}</span>
              {/if}
              {#if controlador.documento?.entregue}
                <span class="tdp-delivered">entregue</span>
              {/if}
            </div>
          </div>

          {#if trocando}
            <div class="tdp-banner" role="status" data-trocando-aluno>
              Salvando o texto e devolvendo o controle antes de trocar de aluno…
            </div>
          {/if}

          {#if erroTroca}
            <div class="tdp-alert" role="alert" data-erro-troca>
              <strong>A troca de aluno foi cancelada.</strong>
              <p>{erroTroca}</p>
            </div>
          {/if}

          {#if controlador.conflito}
            <div class="tdp-alert tdp-conflict" role="alert" data-conflito-draft>
              <strong>O documento do aluno mudou no servidor.</strong>
              <p>Confira a versão remota ou envie a versão que está neste editor.</p>
              <div class="tdp-actions">
                <button type="button" class="tdp-secondary tdp-conflict-use-server" onclick={usarVersaoRemota}>
                  Usar versão do servidor
                </button>
                <button
                  type="button"
                  class="tdp-secondary tdp-conflict-send-local"
                  disabled={!controlador.podeEditar || trocando}
                  onclick={() => {
                    void enviarTextoLocal();
                  }}
                >
                  Enviar meu texto
                </button>
              </div>
              {#if controlador.documentoRemoto}
                <details class="tdp-remote-details">
                  <summary>Ver versão do servidor (revisão {controlador.documentoRemoto.revisao})</summary>
                  <pre class="tdp-remote-preview">{controlador.documentoRemoto.codigo}</pre>
                </details>
              {/if}
            </div>
          {:else if controlador.erro}
            <div class="tdp-alert" role="alert" data-erro-draft>
              <strong>Não foi possível sincronizar.</strong>
              <p>{controlador.erro}</p>
              <div class="tdp-actions">
                <button
                  type="button"
                  class="tdp-secondary"
                  onclick={() => {
                    void tentarNovamente();
                  }}
                >
                  Tentar novamente
                </button>
              </div>
            </div>
          {/if}

          {#if controlador.documento?.editor === 'teacher' && !controlador.professorEditando}
            <div class="tdp-banner" role="status">
              Você está no controle. As alterações são salvas automaticamente; devolva ao aluno quando terminar.
            </div>
          {:else if controlador.documento && controlador.documento.editor === 'student' && !controlador.entregue}
            <div class="tdp-banner tdp-banner-muted" role="status">
              O aluno está editando. Assuma a edição para alterar o código.
            </div>
          {/if}

          {#if controlador.carregando && !controlador.documento}
            <p class="tdp-loading" role="status">Carregando rascunho…</p>
          {/if}

          <div class="tdp-editor-label-row">
            <label class="tdp-editor-label" for="tdp-codigo">Código do aluno</label>
            <LegendaAutoria id="tdp-autoria" />
          </div>
          <EditorCodigoAutoria
            id="tdp-codigo"
            rotulo="Código do aluno"
            value={controlador.codigo}
            marcas={controlador.marcasAutoria}
            descritoPor="tdp-autoria"
            classeTextarea="tdp-code"
            readonly={!controlador.podeEditar || controlador.ocupado || trocando}
            maxlength={16384}
            placeholder={controlador.carregando ? 'Carregando rascunho…' : 'O aluno ainda não escreveu nada.'}
            aoDigitar={(valor) => controlador.aoDigitar(valor)}
          />

          <div class="tdp-actions tdp-actions-end">
            <button
              type="button"
              class="tdp-primary"
              disabled={!controlador.podeAssumir || controlador.ocupado || controlador.carregando || trocando}
              onclick={assumirEdicao}
            >
              Assumir edição
            </button>
            <button
              type="button"
              class="tdp-secondary"
              disabled={!controlador.podeDevolver || controlador.ocupado || controlador.carregando || trocando}
              onclick={() => {
                void devolverControle();
              }}
            >
              Devolver ao aluno
            </button>
          </div>
        {:else}
          <p class="tdp-editor-empty">Selecione um aluno na lista para abrir o rascunho.</p>
        {/if}
      </div>
    </div>
  {/if}
</section>

<style>
  .teacher-draft {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--panel) 92%, var(--ink) 3%);
  }

  .tdp-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .tdp-heading {
    min-width: 0;
  }

  .tdp-heading h3 {
    margin: 0;
    color: var(--ink);
    font-size: 0.98em;
  }

  .tdp-heading p {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 0.84em;
    line-height: 1.4;
  }

  .tdp-language {
    padding: 2px 7px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    color: var(--muted);
    font-family: var(--font-mono);
    font-size: 0.8em;
  }

  .tdp-empty {
    margin: 0;
    padding: 12px;
    text-align: center;
    color: var(--muted);
    font-size: 0.9em;
  }

  .tdp-layout {
    display: grid;
    grid-template-columns: minmax(148px, 0.85fr) minmax(0, 1.5fr);
    align-items: start;
    gap: 10px;
    min-width: 0;
  }

  .tdp-sidebar {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .tdp-search {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    padding: 0 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--muted);
  }

  .tdp-search:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .tdp-search svg {
    width: 14px;
    height: 14px;
    flex: 0 0 auto;
  }

  .tdp-search input {
    width: 100%;
    min-width: 0;
    padding: 5px 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 0.84em;
  }

  .tdp-count-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    min-width: 0;
    color: var(--muted);
    font-size: 0.7em;
  }

  .tdp-count {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tdp-clear {
    justify-content: flex-end;
    flex-shrink: 0;
    min-height: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--accent);
    font-size: 1em;
    font-weight: 700;
  }

  .tdp-clear:hover:not(:disabled) {
    background: transparent;
    text-decoration: underline;
  }

  .tdp-list-empty {
    margin: 0;
    padding: 12px 6px;
    text-align: center;
    color: var(--muted);
    font-size: 0.8em;
    line-height: 1.4;
  }

  .tdp-student-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: min(46vh, 320px);
    margin: 0;
    padding: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    list-style: none;
    scrollbar-gutter: stable;
  }

  .tdp-student-list li {
    min-width: 0;
  }

  .tdp-student {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-start;
    gap: 3px;
    width: 100%;
    min-height: 0;
    padding: 6px 7px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--ink) 3%, transparent);
    color: var(--ink);
    text-align: left;
    font-size: 1em;
  }

  .tdp-student:hover:not(:disabled) {
    border-color: color-mix(in srgb, var(--accent) 35%, var(--line));
    background: color-mix(in srgb, var(--accent) 7%, var(--panel));
  }

  .tdp-student.is-selected {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 11%, var(--panel));
  }

  .tdp-student.is-selected:hover:not(:disabled) {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 13%, var(--panel));
  }

  .tdp-student.is-pending {
    opacity: 0.6;
  }

  .tdp-student-top {
    display: flex;
    align-items: center;
    gap: 5px;
    width: 100%;
    min-width: 0;
  }

  .tdp-student-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: left;
    font-size: 0.82em;
    font-weight: 700;
  }

  .tdp-student-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 2px 4px;
    width: 100%;
    min-width: 0;
    color: var(--muted);
    font-size: 0.68em;
    line-height: 1.25;
  }

  .tdp-presence {
    flex-shrink: 0;
    white-space: nowrap;
  }

  .tdp-updated {
    font-variant-numeric: tabular-nums;
  }

  .tdp-updated span:last-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tdp-badge {
    display: inline-block;
    padding: 1px 5px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--ink) 7%, transparent);
    color: var(--muted);
    font-size: 0.95em;
    font-weight: 700;
    line-height: 1.3;
    white-space: nowrap;
  }

  .tdp-badge[data-estado='aluno'] {
    background: color-mix(in srgb, var(--accent) 15%, transparent);
    color: var(--accent);
  }

  .tdp-badge[data-estado='professor'] {
    background: color-mix(in srgb, #d97706 16%, transparent);
    color: #a15c07;
  }

  .tdp-badge[data-estado='entregue'] {
    background: color-mix(in srgb, #2f9e66 16%, transparent);
    color: #1f7a4d;
  }

  .tdp-badge[data-estado='offline'] {
    opacity: 0.82;
  }

  .tdp-editor-pane {
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-width: 0;
    padding-left: 10px;
    border-left: 1px solid var(--line);
    --autoria-fonte: 0.8em;
    --autoria-linha: 1.5;
    --autoria-padding: 8px;
    --autoria-altura-min: 165px;
    --autoria-altura-max: 42vh;
    --autoria-tab: 2;
    --autoria-raio: var(--radius-sm);
    --autoria-foco-offset: 1px;
  }

  .tdp-editor-head {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .tdp-editor-title {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    min-width: 0;
  }

  .tdp-editor-title strong {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--ink);
    font-size: 0.9em;
  }

  .tdp-editor-empty,
  .tdp-loading {
    margin: 0;
    padding: 18px 8px;
    text-align: center;
    color: var(--muted);
    font-size: 0.84em;
    line-height: 1.45;
  }

  .tdp-status {
    padding: 2px 7px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    background: var(--surface-sunken);
    color: var(--muted);
    font-size: 0.72em;
    font-weight: 600;
    white-space: nowrap;
  }

  .tdp-status[data-estado='sincronizado'] {
    color: #1f7a4d;
    border-color: color-mix(in srgb, #2f9e66 40%, var(--line));
    background: color-mix(in srgb, #2f9e66 12%, var(--panel));
  }

  .tdp-status[data-estado='conflito'],
  .tdp-status[data-estado='erro'] {
    color: var(--danger);
    border-color: color-mix(in srgb, var(--danger) 45%, var(--line));
    background: color-mix(in srgb, var(--danger) 10%, var(--panel));
  }

  .tdp-status[data-estado='pendente'],
  .tdp-status[data-estado='salvando'],
  .tdp-status[data-estado='carregando'] {
    color: var(--accent);
    border-color: color-mix(in srgb, var(--accent) 42%, var(--line));
    background: color-mix(in srgb, var(--accent) 10%, var(--panel));
  }

  .tdp-status[data-estado='professor'] {
    color: #a15c07;
    border-color: color-mix(in srgb, #d97706 45%, var(--line));
    background: color-mix(in srgb, #d97706 12%, var(--panel));
  }

  .tdp-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 2px 8px;
    color: var(--muted);
    font-size: 0.74em;
    font-variant-numeric: tabular-nums;
  }

  .tdp-dot {
    width: 7px;
    height: 7px;
    flex: 0 0 auto;
    border-radius: 50%;
    background: var(--muted);
    opacity: 0.5;
  }

  .tdp-dot.is-online {
    background: #2f9e66;
    opacity: 1;
  }

  .tdp-delivered {
    color: #1f7a4d;
    font-weight: 700;
  }

  .tdp-banner {
    padding: 6px 8px;
    border: 1px solid color-mix(in srgb, #d97706 38%, var(--line));
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, #d97706 9%, var(--panel));
    color: var(--ink);
    font-size: 0.78em;
    line-height: 1.4;
  }

  .tdp-banner-muted {
    border-color: var(--line);
    background: var(--surface-sunken);
    color: var(--muted);
  }

  .tdp-alert {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 8px;
    border: 1px solid color-mix(in srgb, var(--danger) 42%, var(--line));
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--danger) 8%, var(--panel));
    font-size: 0.8em;
  }

  .tdp-alert strong {
    color: var(--ink);
  }

  .tdp-alert p {
    margin: 0;
    color: var(--ink);
    line-height: 1.4;
  }

  .tdp-remote-details {
    color: var(--muted);
    font-size: 0.82em;
  }

  .tdp-remote-details summary {
    cursor: pointer;
  }

  .tdp-remote-preview {
    max-height: 170px;
    margin: 6px 0 0;
    padding: 8px;
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--code-default-bg);
    color: var(--code-default-fg);
    font-family: var(--font-mono);
    font-size: 0.82em;
    white-space: pre;
  }

  .tdp-editor-label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
    min-width: 0;
  }

  .tdp-editor-label {
    color: var(--ink);
    font-size: 0.78em;
    font-weight: 700;
  }

  .tdp-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .tdp-actions-end {
    justify-content: flex-end;
  }

  .tdp-primary,
  .tdp-secondary {
    min-height: 0;
    padding: 5px 9px;
    border-radius: var(--radius-sm);
    font: inherit;
    font-size: 0.8em;
    font-weight: 700;
    cursor: pointer;
  }

  .tdp-primary {
    border: 1px solid var(--accent);
    background: var(--accent);
    color: #ffffff;
  }

  .tdp-secondary {
    border: 1px solid var(--line);
    background: var(--panel);
    color: var(--ink);
  }

  .tdp-primary:hover:not(:disabled) {
    filter: brightness(1.06);
  }

  .tdp-secondary:hover:not(:disabled) {
    border-color: var(--accent);
    color: var(--accent);
  }

  .tdp-primary:disabled,
  .tdp-secondary:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  @container (max-width: 430px) {
    .tdp-layout {
      grid-template-columns: minmax(132px, 0.9fr) minmax(0, 1.35fr);
      gap: 8px;
    }

    .tdp-editor-pane {
      padding-left: 8px;
    }

    .tdp-student {
      padding: 5px 6px;
    }

    .tdp-student-meta {
      font-size: 0.64em;
    }
  }
</style>
