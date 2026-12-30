<script lang="ts">
  import { tick } from 'svelte';
  import AssistenteIA from './AssistenteIA.svelte';
  import { abrir } from '../deck/ndjson';
  import { slugDoTitulo } from '../deck/projetos';
  import { deckParaMarkdown, type ModoMarkdown } from '../markdown';
  import { autossave } from '../projetos/autossave.svelte';
  import { embutirUrlsLocais } from '../projetos/imagensExternas';
  import { baixarPacoteHarness } from '../projetos/pacoteHarness';
  import { exportarPacoteNuwellBlob, importarPacoteNuwellArquivo } from '../projetos/pacoteNuwell';
  import { editor } from '../state/editor.svelte';
  import { idioma, t } from '../state/idioma.svelte';
  import { navegacao, type AcaoInicialDashboard } from '../workspace/navegacao.svelte';
  import { sessionStore } from '../backend/sessionStore.svelte';
  import { temBackend } from '../backend/configuracao';
  import { formatarCodigoAcesso, gerarCodigoAcessoSessao } from '../backend/codigoAcesso';
  import {
    disconnectLiveSessionStudents,
    fetchLiveSessionState,
    pauseLiveSession,
    restartLiveSession,
    resumeLiveSession,
  } from '../backend/liveSessionApi';
  import { garantirSessaoProfessor } from '../backend/teacherSession';
  import { liveActivityStore } from '../backend/liveActivityStore.svelte';
  import { codeActivityStore } from '../backend/codeActivityStore.svelte';
  import { grupoUi } from '../colaboracao/registro.svelte';
  import Icon from './Icon.svelte';
  import IconeArquivo from './IconeArquivo.svelte';

  /** Edição em grupo (experimental): só aparece com a flag de build e o servidor configurado. */
  const grupoDisponivel = import.meta.env.VITE_COLAB === 'true' && temBackend();

  let openFileInput = $state<HTMLInputElement>();
  let exportandoPacote = $state(false);
  let exportandoHarness = $state(false);

  let fileMenuOpen = $state(false);
  let editingTitle = $state(false);
  let titleDraft = $state('');
  let titleInput = $state<HTMLInputElement>();
  let fileMenu: HTMLDivElement;
  let fileTrigger: HTMLButtonElement;
  let liveChip = $state<HTMLDivElement>();
  let liveChipTrigger = $state<HTMLButtonElement>();
  let liveChipOpen = $state(false);
  let livePaused = $state(false);
  let liveLoading = $state(false);
  let liveBusy = $state<'pause' | 'restart' | 'disconnect' | null>(null);
  let liveMessage = $state('');
  let liveError = $state('');
  let liveRequest = 0;

  const liveChipVisible = $derived(temBackend() && Boolean(sessionStore.sessionId) && sessionStore.isSessionActive);
  const liveCode = $derived(formatarCodigoAcesso(sessionStore.accessCode || sessionStore.sessionId));

  const MAX_TITLE_LENGTH = 200;
  const hasOpenDialog = () => document.querySelector('dialog[open]') !== null;
  const label = (pt: string, en: string) => (idioma.atual === 'pt-BR' ? pt : en);

  let {
    onsettings,
    onpresent,
    onopenmetadata,
    onexportpdf,
    onexporthtml,
    oninserircodigo,
    markdownAberto = false,
    modoMarkdown = 'limpo',
    ontogglemarkdown,
    modoTrabalho = 'slides',
    onchangemodo,
  }: {
    onsettings: () => void;
    onpresent: () => void;
    /** Abre o diálogo de metadados da apresentação. */
    onopenmetadata?: () => void;
    onexportpdf?: () => void;
    onexporthtml?: () => void;
    /** Abre a janela de inserção em lote de códigos-fonte. */
    oninserircodigo?: () => void;
    markdownAberto?: boolean;
    modoMarkdown?: ModoMarkdown;
    ontogglemarkdown?: () => void;
    modoTrabalho?: 'slides' | 'material';
    onchangemodo?: (modo: 'slides' | 'material') => void;
  } = $props();

  async function startTitleEdit() {
    titleDraft = editor.title;
    editingTitle = true;
    await tick();
    titleInput?.focus();
    titleInput?.select();
  }

  async function finishTitleEdit(save: boolean) {
    if (save) {
      const nextTitle = titleDraft.trim();
      if (!nextTitle) {
        titleInput?.focus();
        return;
      }
      editor.title = nextTitle.slice(0, MAX_TITLE_LENGTH);
    }
    editingTitle = false;
    await tick();
    document.querySelector<HTMLButtonElement>('#document-title')?.focus();
  }

  function toggleFileMenu() {
    fileMenuOpen = !fileMenuOpen;
  }

  function handleWindowClick(event: MouseEvent) {
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (fileMenuOpen && !fileMenu?.contains(target)) fileMenuOpen = false;
    if (liveChipOpen && !liveChip?.contains(target)) liveChipOpen = false;
  }

  function handleWindowKeydown(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === 'o' && !event.shiftKey && !hasOpenDialog()) {
        event.preventDefault();
        void openProjects();
        return;
      }
      if (key === 's' && event.shiftKey && !hasOpenDialog()) {
        event.preventDefault();
        void openProjects('salvar-como');
        return;
      }
      if (key === 's' && !event.shiftKey) {
        event.preventDefault();
        void autossave.forcarSalvar();
        return;
      }
    }
    if (event.key !== 'Escape') return;
    if (editingTitle) {
      event.preventDefault();
      event.stopPropagation();
      void finishTitleEdit(false);
      return;
    }
    if (fileMenuOpen) {
      event.preventDefault();
      fileMenuOpen = false;
      fileTrigger?.focus();
      return;
    }
    if (liveChipOpen) {
      event.preventDefault();
      liveChipOpen = false;
      liveChipTrigger?.focus();
    }
  }

  async function openWorkspace(modo: 'home' | 'projects' | 'new' | 'copy' | 'storage' | 'import' | 'replace' = 'home') {
    fileMenuOpen = false;
    const acao: AcaoInicialDashboard =
      modo === 'new' || modo === 'copy' || modo === 'storage' || modo === 'import' || modo === 'replace'
        ? modo
        : 'default';
    await navegacao.irParaDashboard(acao);
  }

  async function openProjects(modo?: 'novo' | 'salvar-como' | 'pasta') {
    await openWorkspace(
      modo === 'novo' ? 'new' : modo === 'salvar-como' ? 'copy' : modo === 'pasta' ? 'storage' : 'projects',
    );
  }

  async function importBeamer(modo: 'novo' | 'substituir' = 'novo') {
    await openWorkspace(modo === 'substituir' ? 'replace' : 'import');
  }

  function liveFailure(error: unknown, fallback: string) {
    return error instanceof Error && error.message ? error.message : fallback;
  }

  function toggleLiveChip() {
    liveChipOpen = !liveChipOpen;
    if (!liveChipOpen) {
      liveMessage = '';
      liveError = '';
    }
  }

  $effect(() => {
    if (!liveChipOpen || !liveChipVisible) return;
    const sessionId = sessionStore.sessionId;
    const request = ++liveRequest;
    let cancelled = false;
    liveLoading = true;
    liveError = '';
    void (async () => {
      try {
        const estado = await fetchLiveSessionState(sessionId);
        if (!cancelled && request === liveRequest) livePaused = estado.paused;
      } catch (error) {
        if (!cancelled && request === liveRequest) {
          liveError = liveFailure(error, label('Não foi possível consultar a sessão.', 'Could not load the session.'));
        }
      } finally {
        if (!cancelled && request === liveRequest) liveLoading = false;
      }
    })();
    return () => {
      cancelled = true;
    };
  });

  async function copyLiveCode() {
    if (!liveCode) return;
    try {
      await navigator.clipboard?.writeText(liveCode);
      liveMessage = label('Código copiado.', 'Code copied.');
    } catch {
      liveMessage = label('Não foi possível copiar o código.', 'Could not copy the code.');
    }
  }

  async function toggleLivePause() {
    if (liveBusy) return;
    liveBusy = 'pause';
    liveError = '';
    liveMessage = '';
    try {
      const estado = livePaused
        ? await resumeLiveSession(sessionStore.sessionId)
        : await pauseLiveSession(sessionStore.sessionId);
      livePaused = estado.paused;
      liveMessage = estado.paused
        ? label('Sessão pausada.', 'Session paused.')
        : label('Sessão retomada.', 'Session resumed.');
    } catch (error) {
      liveError = liveFailure(error, label('Não foi possível alterar a sessão.', 'Could not change the session.'));
    } finally {
      liveBusy = null;
    }
  }

  async function restartLiveSessionWithNewCode() {
    if (liveBusy) return;
    liveBusy = 'restart';
    liveError = '';
    liveMessage = '';
    const oldSessionId = sessionStore.sessionId;
    const newSessionId = gerarCodigoAcessoSessao();
    try {
      const estado = await restartLiveSession(oldSessionId, newSessionId);
      livePaused = estado.paused;
      sessionStore.setSessionId(newSessionId);
      sessionStore.setAccessCode(newSessionId);
      sessionStore.setAuthToken(null);
      await garantirSessaoProfessor();
      await liveActivityStore.migrarAtividadeParaSessaoNova();
      await codeActivityStore.migrarAtividadeParaSessaoNova();
      liveMessage = label(
        `Novo código: ${formatarCodigoAcesso(newSessionId)}.`,
        `New code: ${formatarCodigoAcesso(newSessionId)}.`,
      );
    } catch (error) {
      liveError = liveFailure(error, label('Não foi possível gerar um novo código.', 'Could not generate a new code.'));
    } finally {
      liveBusy = null;
    }
  }

  async function disconnectLiveStudents() {
    if (liveBusy) return;
    liveBusy = 'disconnect';
    liveError = '';
    liveMessage = '';
    try {
      const estado = await disconnectLiveSessionStudents(sessionStore.sessionId);
      liveMessage = label(
        `${estado.disconnectedStudents ?? 0} aluno(s) desconectado(s).`,
        `${estado.disconnectedStudents ?? 0} student(s) disconnected.`,
      );
    } catch (error) {
      liveError = liveFailure(
        error,
        label('Não foi possível desconectar os alunos.', 'Could not disconnect students.'),
      );
    } finally {
      liveBusy = null;
    }
  }

  function triggerOpenFile() {
    fileMenuOpen = false;
    openFileInput?.click();
  }

  async function abrirPacoteNuwell(file: File) {
    try {
      const resultado = await importarPacoteNuwellArquivo(file, autossave.nome || null);
      if (!resultado.ok) {
        editor.notificar(resultado.erro);
        return;
      }
      const aberto = editor.abrirNDJSON(resultado.ndjson);
      if (!aberto.ok) {
        editor.notificar(aberto.erro);
        return;
      }
      void autossave.forcarSalvar();
      if (resultado.assetsFalharam.length > 0) {
        editor.notificar(
          label(
            `Pacote aberto com ${resultado.assetsFalharam.length} arquivo(s) de mídia não restaurado(s)`,
            `Package opened with ${resultado.assetsFalharam.length} unrestored media file(s)`,
          ),
        );
      } else {
        editor.notificar(
          label(
            `Pacote "${resultado.titulo}" aberto (${resultado.assetsEnviados} mídia(s))`,
            `Package "${resultado.titulo}" opened (${resultado.assetsEnviados} media file(s))`,
          ),
        );
      }
    } catch (erro) {
      console.warn('[nuwell:pacote] Falha ao abrir .nuwell.zip:', erro);
      editor.notificar(label('Não foi possível abrir o pacote .nuwell.zip', 'Could not open the .nuwell.zip package'));
    }
  }

  /** Dispara o download de `blob` pelo link temporário que o navegador exige. */
  function baixarBlob(blob: Blob, nomeArquivo: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = nomeArquivo;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function downloadNuwellZip() {
    if (exportandoPacote) return;
    fileMenuOpen = false;
    exportandoPacote = true;
    try {
      const projeto = autossave.nome || slugDoTitulo(editor.title);
      const { blob, assetsIncluidos, assetsFalharam } = await exportarPacoteNuwellBlob({
        ndjson: await embutirUrlsLocais(editor.paraNDJSON()),
        titulo: editor.title,
        projeto,
      });
      baixarBlob(blob, `${projeto}.nuwell.zip`);
      editor.notificar(
        assetsFalharam.length > 0
          ? label(
              `Pacote exportado com ${assetsIncluidos} mídia(s) (${assetsFalharam.length} indisponível(is))`,
              `Package exported with ${assetsIncluidos} media file(s) (${assetsFalharam.length} unavailable)`,
            )
          : label(
              `Pacote .nuwell.zip exportado (${assetsIncluidos} mídia(s))`,
              `.nuwell.zip package exported (${assetsIncluidos} media file(s))`,
            ),
      );
    } catch (erro) {
      console.warn('[nuwell:pacote] Falha ao exportar .nuwell.zip:', erro);
      editor.notificar(
        label('Não foi possível exportar o pacote .nuwell.zip', 'Could not export the .nuwell.zip package'),
      );
    } finally {
      exportandoPacote = false;
    }
  }

  async function abrirNdjson(file: File) {
    try {
      const text = await file.text();
      const res = editor.abrirNDJSON(text);
      if (!res.ok) {
        editor.notificar(res.erro);
      } else {
        void autossave.forcarSalvar();
      }
    } catch (erro) {
      console.warn('[nuwell:ndjson] Falha ao ler arquivo .ndjson:', erro);
      editor.notificar(label('Não foi possível ler o arquivo selecionado', 'Could not read the selected file'));
    }
  }

  /** Um único item do menu abre pacote (.zip) ou apresentação (.ndjson/.json) pela extensão. */
  async function handleOpenFileSelected(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    fileMenuOpen = false;
    if (/\.(ndjson|json)$/i.test(file.name)) await abrirNdjson(file);
    else await abrirPacoteNuwell(file);
  }

  async function downloadNdjson() {
    fileMenuOpen = false;
    try {
      const text = await embutirUrlsLocais(editor.paraNDJSON());
      baixarBlob(
        new Blob([text], { type: 'application/x-ndjson;charset=utf-8' }),
        `${autossave.nome || slugDoTitulo(editor.title)}.ndjson`,
      );
    } catch {
      editor.notificar(label('Não foi possível exportar o arquivo .ndjson', 'Could not export the .ndjson file'));
    }
  }

  async function downloadMarkdown() {
    fileMenuOpen = false;
    const textoDeck = await embutirUrlsLocais(editor.paraNDJSON()).catch(() => null);
    if (textoDeck === null) {
      editor.notificar(label('Não foi possível exportar o arquivo Markdown', 'Could not export the Markdown file'));
      return;
    }
    const parsed = abrir(textoDeck);
    if (!parsed.ok) {
      editor.notificar(parsed.erro);
      return;
    }
    const { texto } = deckParaMarkdown(parsed.deck, { modo: modoMarkdown, idioma: idioma.atual });
    baixarBlob(
      new Blob([texto], { type: 'text/markdown;charset=utf-8' }),
      `${autossave.nome || slugDoTitulo(editor.title)}.md`,
    );
  }

  function clearCurrentSlides() {
    fileMenuOpen = false;
    editor.clearSlides();
    void autossave.forcarSalvar();
  }

  async function downloadHarnessZip() {
    if (exportandoHarness) return;
    exportandoHarness = true;
    fileMenuOpen = false;
    try {
      await baixarPacoteHarness();
    } catch {
      editor.notificar(t('assistant.downloadCliError'));
    } finally {
      exportandoHarness = false;
    }
  }

  function resetExampleSlides() {
    fileMenuOpen = false;
    editor.resetToExample();
    void autossave.forcarSalvar();
  }
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleWindowKeydown} />

<input
  bind:this={openFileInput}
  type="file"
  accept=".zip,.nuwell.zip,.ndjson,.json"
  hidden
  onchange={handleOpenFileSelected}
/>

<header class="editor-header" class:is-editing-title={editingTitle}>
  <div class="header-start">
    <button
      type="button"
      class="header-back-projects"
      title={label('Voltar aos projetos', 'Back to projects')}
      onclick={() => void navegacao.irParaDashboard()}
    >
      <Icon name="chevron-left" /><span>{label('Projetos', 'Projects')}</span>
    </button>
    <div class="file-menu-wrap" bind:this={fileMenu}>
      <button
        class="file-menu-trigger"
        id="file-menu-trigger"
        bind:this={fileTrigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={fileMenuOpen}
        aria-controls="file-menu"
        onclick={toggleFileMenu}
      >
        <Icon name="folder-open" /><span>{label('Arquivo', 'File')}</span><Icon name="down" />
      </button>
      {#if fileMenuOpen}
        <div class="file-menu" id="file-menu" role="menu" aria-label={label('Menu Arquivo', 'File menu')}>
          <div class="file-menu-heading">{label('Apresentação', 'Presentation')}</div>
          <button type="button" role="menuitem" id="open-projects-trigger" onclick={() => openProjects()}>
            <IconeArquivo nome="abrir" /><span>{label('Abrir apresentação…', 'Open presentation…')}</span><kbd
              class="file-menu-kbd"
            >
              Ctrl+O
            </kbd>
          </button>
          <button
            type="button"
            role="menuitem"
            id="open-metadata-trigger"
            onclick={() => {
              fileMenuOpen = false;
              onopenmetadata?.();
            }}
          >
            <IconeArquivo nome="metadados" /><span>
              {label('Metadados da apresentação…', 'Presentation metadata…')}
            </span>
          </button>
          <button type="button" role="menuitem" id="new-project-trigger" onclick={() => openProjects('novo')}>
            <IconeArquivo nome="nova" /><span>{label('Nova apresentação…', 'New presentation…')}</span>
          </button>
          <button type="button" role="menuitem" id="save-as-trigger" onclick={() => openProjects('salvar-como')}>
            <IconeArquivo nome="duplicar" /><span>
              {label('Duplicar apresentação…', 'Duplicate presentation…')}
            </span><kbd class="file-menu-kbd"> Ctrl+Shift+S </kbd>
          </button>
          <button type="button" role="menuitem" id="configure-folder-trigger" onclick={() => openProjects('pasta')}>
            <IconeArquivo nome="armazenamento" /><span>{label('Armazenamento…', 'Storage…')}</span>
          </button>

          {#if grupoDisponivel}
            <button
              type="button"
              role="menuitem"
              id="group-editing-trigger"
              onclick={() => {
                fileMenuOpen = false;
                grupoUi.aberto = true;
              }}
            >
              <IconeArquivo nome="grupo" /><span>
                {grupoUi.resumo
                  ? label('Grupo de edição…', 'Editing group…')
                  : label('Editar em grupo…', 'Edit as a group…')}
              </span>{#if grupoUi.resumo}<small>{grupoUi.resumo}</small>{/if}
            </button>
          {/if}

          <div class="file-menu-separator" role="separator"></div>

          <div class="file-menu-heading">{label('Importar', 'Import')}</div>
          <button type="button" role="menuitem" id="import-beamer-trigger" onclick={() => importBeamer('novo')}>
            <IconeArquivo nome="importar" /><span>{label('Importar apresentação…', 'Import presentation…')}</span>
          </button>
          <button type="button" role="menuitem" id="replace-beamer-trigger" onclick={() => importBeamer('substituir')}>
            <IconeArquivo nome="beamer" /><span>
              {label('Substituir slides por Beamer…', 'Replace slides with Beamer…')}
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            id="insert-code-slides-trigger"
            onclick={() => {
              fileMenuOpen = false;
              oninserircodigo?.();
            }}
          >
            <IconeArquivo nome="codigo-fonte" /><span>
              {label('Inserir slides de código-fonte…', 'Insert slides from source code…')}
            </span>
          </button>
          <button type="button" role="menuitem" id="open-file-trigger" onclick={triggerOpenFile}>
            <IconeArquivo nome="abrir-arquivo" /><span>
              {label('Abrir arquivo (.nuwell.zip / .ndjson)…', 'Open file (.nuwell.zip / .ndjson)…')}
            </span>
          </button>

          <div class="file-menu-separator" role="separator"></div>

          <div class="file-menu-heading">{label('Apresentação atual', 'Current presentation')}</div>
          <button type="button" role="menuitem" id="clear-slides-trigger" onclick={clearCurrentSlides}>
            <IconeArquivo nome="limpar" /><span>{label('Limpar slides atuais', 'Clear current slides')}</span>
          </button>
          <button type="button" role="menuitem" id="reset-example-trigger" onclick={resetExampleSlides}>
            <IconeArquivo nome="restaurar" /><span>
              {label('Restaurar apresentação de exemplo', 'Restore example presentation')}
            </span>
          </button>

          <div class="file-menu-separator" role="separator"></div>

          <div class="file-menu-heading">{label('Exportar', 'Export')}</div>
          <button
            type="button"
            role="menuitem"
            id="export-nuwell-zip-trigger"
            disabled={exportandoPacote}
            onclick={() => void downloadNuwellZip()}
          >
            <IconeArquivo nome="pacote" /><span>
              {label('Pacote completo (.nuwell.zip)', 'Full package (.nuwell.zip)')}
            </span><small>ZIP</small>
          </button>
          <button
            type="button"
            role="menuitem"
            id="download-harness-zip-trigger"
            disabled={exportandoHarness}
            onclick={() => void downloadHarnessZip()}
          >
            <IconeArquivo nome="codigo-fonte" /><span>{t('assistant.downloadCli')}</span><small>ZIP</small>
          </button>
          <button type="button" role="menuitem" id="export-markdown-trigger" onclick={downloadMarkdown}>
            <IconeArquivo nome="markdown" /><span>{t('markdown.export')}</span><small>
              {modoMarkdown === 'completo' ? 'NDJSON' : label('Limpo', 'Clean')}
            </small>
          </button>
          <button type="button" role="menuitem" id="download-ndjson-trigger" onclick={downloadNdjson}>
            <IconeArquivo nome="ndjson" /><span>{label('Baixar .ndjson', 'Download .ndjson')}</span><small>
              NDJSON
            </small>
          </button>
          <button
            type="button"
            role="menuitem"
            id="export-pdf-trigger"
            onclick={() => {
              fileMenuOpen = false;
              onexportpdf?.();
            }}
          >
            <IconeArquivo nome="pdf" /><span>{label('Gerar PDF', 'Generate PDF')}</span><small>PDF</small>
          </button>
          <button
            type="button"
            role="menuitem"
            id="export-html-trigger"
            onclick={() => {
              fileMenuOpen = false;
              onexporthtml?.();
            }}
          >
            <IconeArquivo nome="html" /><span>{label('Gerar HTML', 'Generate HTML')}</span><small>HTML</small>
          </button>
        </div>
      {/if}
    </div>
    {#if grupoDisponivel && grupoUi.resumo}
      <button
        type="button"
        class="group-chip"
        class:is-alert={grupoUi.alerta}
        title={label('Abrir o grupo de edição', 'Open the editing group')}
        onclick={() => (grupoUi.aberto = true)}
      >
        <span class="group-chip-dot" aria-hidden="true"></span>{grupoUi.resumo}
      </button>
    {/if}
    {#if grupoDisponivel && grupoUi.arquivos}
      <span
        class="group-files"
        role="status"
        title={label(
          'Imagens e modelos 3D do grupo a caminho. As que ainda não chegaram aparecem como um quadro cinza.',
          'Group images and 3D models on the way. Missing ones show as a grey box.',
        )}
      >
        <span class="group-files-spinner" aria-hidden="true"></span>{grupoUi.arquivos}
      </span>
    {/if}
    <div class="header-title-inline" class:is-editing={editingTitle}>
      {#if editingTitle}
        <form
          class="document-title-form"
          onsubmit={(event) => {
            event.preventDefault();
            void finishTitleEdit(true);
          }}
        >
          <input
            bind:this={titleInput}
            bind:value={titleDraft}
            type="text"
            maxlength={MAX_TITLE_LENGTH}
            aria-label={label('Nome do arquivo', 'File name')}
            required
            onkeydown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                void finishTitleEdit(false);
              }
            }}
          />
          <div class="document-title-actions">
            <button type="button" class="title-cancel" onclick={() => finishTitleEdit(false)}>
              {label('Cancelar', 'Cancel')}
            </button>
            <button type="submit" class="title-save">{label('Salvar', 'Save')}</button>
          </div>
        </form>
      {:else}
        <button
          type="button"
          class="document-title"
          id="document-title"
          onclick={startTitleEdit}
          aria-label={`${label('Editar nome do arquivo', 'Edit file name')}: ${editor.title}`}
          title={label('Clique para editar o nome do arquivo', 'Click to edit file name')}
        >
          {editor.title}
        </button>
      {/if}
    </div>
    <div class="header-history" role="group" aria-label={label('Histórico de edição', 'Editing history')}>
      <button
        type="button"
        class="icon-control"
        aria-label={label('Desfazer', 'Undo')}
        title="Ctrl/Cmd + Z"
        disabled={!editor.podeDesfazer}
        onclick={() => editor.desfazer()}
      >
        <Icon name="undo" />
      </button>
      <button
        type="button"
        class="icon-control"
        aria-label={label('Refazer', 'Redo')}
        title="Ctrl/Cmd + Shift + Z"
        disabled={!editor.podeRefazer}
        onclick={() => editor.refazer()}
      >
        <Icon name="redo" />
      </button>
    </div>
  </div>

  <nav class="header-mode-switch" aria-label={label('Modo de trabalho', 'Workspace mode')}>
    <button
      type="button"
      class="header-mode-tab"
      class:is-active={modoTrabalho === 'slides'}
      aria-current={modoTrabalho === 'slides' ? 'page' : undefined}
      onclick={() => onchangemodo?.('slides')}
    >
      {label('Slides', 'Slides')}
    </button>
    <button
      type="button"
      class="header-mode-tab"
      class:is-active={modoTrabalho === 'material'}
      aria-current={modoTrabalho === 'material' ? 'page' : undefined}
      onclick={() => onchangemodo?.('material')}
    >
      {label('Material do aluno', 'Student material')}
    </button>
  </nav>

  <div class="header-actions">
    {#if liveChipVisible}
      <div class="live-session-chip-wrap" bind:this={liveChip}>
        <button
          type="button"
          class="live-session-chip"
          id="live-session-chip"
          bind:this={liveChipTrigger}
          aria-haspopup="dialog"
          aria-expanded={liveChipOpen}
          onclick={toggleLiveChip}
          title={label('Sessão ao vivo', 'Live session')}
        >
          <span class="live-session-dot" aria-hidden="true"></span>
          <code>{liveCode || '---- ----'}</code>
          <Icon name="down" />
        </button>
        {#if liveChipOpen}
          <div class="live-session-popover" role="dialog" aria-label={label('Sessão ao vivo', 'Live session')}>
            <header>
              <b>{label('Sessão ao vivo', 'Live session')}</b>
              <small class:paused={livePaused}>
                {livePaused ? label('Pausada', 'Paused') : label('Ativa', 'Active')}
              </small>
            </header>
            <div class="live-session-code-row">
              <code>{liveCode || '---- ----'}</code>
              <button type="button" class="live-session-action" onclick={copyLiveCode}>
                {label('Copiar', 'Copy')}
              </button>
            </div>
            <button
              type="button"
              class="live-session-action"
              disabled={liveBusy !== null || liveLoading}
              onclick={toggleLivePause}
            >
              {livePaused ? label('Retomar', 'Resume') : label('Pausar', 'Pause')}
            </button>
            <button
              type="button"
              class="live-session-action"
              disabled={liveBusy !== null}
              onclick={restartLiveSessionWithNewCode}
            >
              {label('Gerar novo código', 'Generate new code')}
            </button>
            <button
              type="button"
              class="live-session-action is-danger"
              disabled={liveBusy !== null}
              onclick={disconnectLiveStudents}
            >
              {label('Desconectar alunos', 'Disconnect students')}
            </button>
            {#if liveError}<p class="live-session-feedback is-error" role="alert">{liveError}</p>{/if}
            {#if liveMessage}<p class="live-session-feedback" role="status">{liveMessage}</p>{/if}
          </div>
        {/if}
      </div>
    {/if}
    {#if autossave.mensagem}
      <span
        class="save-state"
        class:is-saved={autossave.estado === 'salvo'}
        role="status"
        aria-live="polite"
        title={autossave.problema || autossave.caminho || undefined}
      >
        <span>{autossave.estado === 'salvo' ? label('Salvo', 'Saved') : autossave.mensagem}</span>
      </span>
    {/if}
    {#if ontogglemarkdown && modoTrabalho === 'slides'}
      <button
        type="button"
        class="quiet-button markdown-toggle-button"
        class:is-active={markdownAberto}
        id="markdown-panel-trigger"
        aria-pressed={markdownAberto}
        onclick={ontogglemarkdown}
        title={t('markdown.toggleTitle')}
      >
        <Icon name="code" /><span>{t('markdown.toggle')}</span>
      </button>
    {/if}
    {#if import.meta.env.DEV && modoTrabalho === 'slides'}<AssistenteIA />{/if}
    <button class="quiet-button settings-button" id="settings-trigger" onclick={onsettings}>
      <Icon name="settings" /><span>{t('header.settings')}</span>
    </button>
    <button
      class="present-button"
      id="present-trigger"
      onclick={onpresent}
      title={label('Apresentar slides em tela cheia', 'Present slides in fullscreen')}
    >
      <Icon name="fit" /><span>{label('Tela cheia', 'Fullscreen')}</span>
    </button>
  </div>
</header>

<style>
  .group-chip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    background: var(--panel);
    color: var(--ink);
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
  }
  .group-chip:hover {
    background: var(--surface-hover);
  }
  .group-chip-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent);
  }
  .group-chip.is-alert .group-chip-dot {
    background: var(--danger);
  }
  .group-files {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--muted, var(--ink));
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .group-files-spinner {
    width: 12px;
    height: 12px;
    border: 2px solid var(--line);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: group-files-spin 0.8s linear infinite;
  }
  @keyframes group-files-spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .group-files-spinner {
      animation: none;
      border-color: var(--accent);
    }
  }
  .header-history {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: none;
  }
  .markdown-toggle-button.is-active {
    background: var(--surface-hover);
    border-color: var(--line-strong);
    color: var(--ink);
  }
  .header-back-projects {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    flex: none;
    padding: 5px 8px 5px 4px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--muted);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }
  .header-back-projects:hover {
    border-color: var(--line);
    background: var(--surface-hover);
    color: var(--ink);
  }
  .header-back-projects :global(svg) {
    width: 15px;
    height: 15px;
  }
  .live-session-chip-wrap {
    position: relative;
    flex: none;
  }
  .live-session-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 30px;
    padding: 4px 9px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--line));
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 10%, var(--panel));
    color: var(--ink);
    font-size: var(--font-size-sm);
  }
  .live-session-chip:hover {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 16%, var(--panel));
  }
  .live-session-chip code {
    font-family: var(--font-mono, monospace);
    font-size: var(--font-size-sm);
    font-weight: 700;
    letter-spacing: 0.04em;
  }
  .live-session-chip :global(svg) {
    width: 13px;
    height: 13px;
    color: var(--muted);
  }
  .live-session-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent);
  }
  .live-session-popover {
    position: absolute;
    top: calc(100% + 8px);
    right: 0;
    z-index: var(--layer-menu);
    width: 250px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-lg, 10px);
    background: var(--panel);
    box-shadow: var(--shadow-dialog);
    color: var(--ink);
  }
  .live-session-popover header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 2px;
  }
  .live-session-popover header b {
    font-size: var(--font-size-md);
  }
  .live-session-popover header small {
    color: var(--accent);
    font-size: var(--font-size-xs, 11px);
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .live-session-popover header small.paused {
    color: var(--muted);
  }
  .live-session-code-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 9px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface-sunken, var(--panel));
  }
  .live-session-code-row code {
    font-family: var(--font-mono, monospace);
    font-size: var(--font-size-md);
    font-weight: 700;
    letter-spacing: 0.06em;
  }
  .live-session-action {
    padding: 6px 9px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-sm);
    text-align: left;
  }
  .live-session-action:hover:not(:disabled) {
    border-color: var(--accent);
    color: var(--accent);
  }
  .live-session-action:disabled {
    opacity: 0.55;
    cursor: default;
  }
  .live-session-action.is-danger {
    color: var(--danger, #d03b3b);
  }
  .live-session-feedback {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: var(--font-size-xs, 11px);
    line-height: 1.4;
  }
  .live-session-feedback.is-error {
    color: var(--danger, #d03b3b);
  }
</style>
