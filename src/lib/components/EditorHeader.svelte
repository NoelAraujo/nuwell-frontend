<script lang="ts">
  import { tick } from 'svelte';
  import { abrir } from '../deck/ndjson';
  import { slugDoTitulo } from '../deck/projetos';
  import { deckParaMarkdown, type ModoMarkdown } from '../markdown';
  import { autossave } from '../projetos/autossave.svelte';
  import { exportarPacoteNuwellBlob, importarPacoteNuwellArquivo } from '../projetos/pacoteNuwell';
  import { editor } from '../state/editor.svelte';
  import { idioma, t } from '../state/idioma.svelte';
  import { navegacao, type AcaoInicialDashboard } from '../workspace/navegacao.svelte';
  import Icon from './Icon.svelte';

  let ndjsonFileInput = $state<HTMLInputElement>();
  let nuwellZipFileInput = $state<HTMLInputElement>();
  let exportandoPacote = $state(false);

  let fileMenuOpen = $state(false);
  let editingTitle = $state(false);
  let titleDraft = $state('');
  let titleInput = $state<HTMLInputElement>();
  let fileMenu: HTMLDivElement;
  let fileTrigger: HTMLButtonElement;

  const MAX_TITLE_LENGTH = 200;
  const hasOpenDialog = () => document.querySelector('dialog[open]') !== null;
  const label = (pt: string, en: string) => (idioma.atual === 'pt-BR' ? pt : en);

  let {
    onsettings,
    onpresent,
    onexportpdf,
    oninserircodigo,
    markdownAberto = false,
    modoMarkdown = 'limpo',
    ontogglemarkdown,
  }: {
    onsettings: () => void;
    onpresent: () => void;
    onexportpdf?: () => void;
    /** Abre a janela de inserção em lote de códigos-fonte. */
    oninserircodigo?: () => void;
    markdownAberto?: boolean;
    modoMarkdown?: ModoMarkdown;
    ontogglemarkdown?: () => void;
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
    if (fileMenuOpen && event.target instanceof Node && !fileMenu?.contains(event.target)) {
      fileMenuOpen = false;
    }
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

  function triggerOpenNdjson() {
    fileMenuOpen = false;
    ndjsonFileInput?.click();
  }

  function triggerOpenNuwellZip() {
    fileMenuOpen = false;
    nuwellZipFileInput?.click();
  }

  async function handleNuwellZipSelected(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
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
    } finally {
      if (nuwellZipFileInput) nuwellZipFileInput.value = '';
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
        ndjson: editor.paraNDJSON(),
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

  async function handleNdjsonSelected(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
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
    } finally {
      if (ndjsonFileInput) ndjsonFileInput.value = '';
    }
  }

  function downloadNdjson() {
    fileMenuOpen = false;
    const text = editor.paraNDJSON();
    baixarBlob(
      new Blob([text], { type: 'application/x-ndjson;charset=utf-8' }),
      `${autossave.nome || slugDoTitulo(editor.title)}.ndjson`,
    );
  }

  function downloadMarkdown() {
    fileMenuOpen = false;
    const parsed = abrir(editor.paraNDJSON());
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

  function resetExampleSlides() {
    fileMenuOpen = false;
    editor.resetToExample();
    void autossave.forcarSalvar();
  }
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleWindowKeydown} />

<input bind:this={ndjsonFileInput} type="file" accept=".ndjson,.json" hidden onchange={handleNdjsonSelected} />
<input bind:this={nuwellZipFileInput} type="file" accept=".zip,.nuwell.zip" hidden onchange={handleNuwellZipSelected} />

<header class="editor-header" class:is-editing-title={editingTitle}>
  <div class="header-start">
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
            <Icon name="presentation" /><span>{label('Abrir apresentação…', 'Open presentation…')}</span><kbd
              class="file-menu-kbd"
            >
              Ctrl+O
            </kbd>
          </button>
          <button type="button" role="menuitem" id="new-project-trigger" onclick={() => openProjects('novo')}>
            <Icon name="presentation-plus" /><span>{label('Nova apresentação…', 'New presentation…')}</span>
          </button>
          <button type="button" role="menuitem" id="save-as-trigger" onclick={() => openProjects('salvar-como')}>
            <Icon name="copy" /><span>{label('Duplicar apresentação…', 'Duplicate presentation…')}</span><kbd
              class="file-menu-kbd"
            >
              Ctrl+Shift+S
            </kbd>
          </button>
          <button type="button" role="menuitem" id="configure-folder-trigger" onclick={() => openProjects('pasta')}>
            <Icon name="folder" /><span>{label('Armazenamento…', 'Storage…')}</span>
          </button>

          <div class="file-menu-separator" role="separator"></div>

          <div class="file-menu-heading">{label('Importar', 'Import')}</div>
          <button type="button" role="menuitem" id="import-beamer-trigger" onclick={() => importBeamer('novo')}>
            <Icon name="upload" /><span>{label('Importar Beamer', 'Import Beamer')}</span>
          </button>
          <button type="button" role="menuitem" id="replace-beamer-trigger" onclick={() => importBeamer('substituir')}>
            <Icon name="swap" /><span>{label('Substituir slides por Beamer…', 'Replace slides with Beamer…')}</span>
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
            <Icon name="code" /><span>
              {label('Inserir slides de código-fonte…', 'Insert slides from source code…')}
            </span>
          </button>
          <button type="button" role="menuitem" id="open-ndjson-trigger" onclick={triggerOpenNdjson}>
            <Icon name="file" /><span>{label('Abrir arquivo .ndjson…', 'Open .ndjson file…')}</span>
          </button>
          <button type="button" role="menuitem" id="open-nuwell-zip-trigger" onclick={triggerOpenNuwellZip}>
            <Icon name="upload" /><span>{label('Abrir pacote .nuwell.zip…', 'Open .nuwell.zip package…')}</span>
          </button>
          <button type="button" role="menuitem" id="download-ndjson-trigger" onclick={downloadNdjson}>
            <Icon name="file" /><span>{label('Baixar .ndjson', 'Download .ndjson')}</span>
          </button>

          <div class="file-menu-separator" role="separator"></div>

          <div class="file-menu-heading">{label('Apresentação atual', 'Current presentation')}</div>
          <button type="button" role="menuitem" id="clear-slides-trigger" onclick={clearCurrentSlides}>
            <Icon name="trash" /><span>{label('Limpar slides atuais', 'Clear current slides')}</span>
          </button>
          <button type="button" role="menuitem" id="reset-example-trigger" onclick={resetExampleSlides}>
            <Icon name="reset" /><span>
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
            <Icon name="folder" /><span>
              {label('Pacote completo (.nuwell.zip)', 'Full package (.nuwell.zip)')}
            </span><small>ZIP</small>
          </button>
          <button type="button" role="menuitem" id="export-markdown-trigger" onclick={downloadMarkdown}>
            <Icon name="file" /><span>{t('markdown.export')}</span><small>
              {modoMarkdown === 'completo' ? 'NDJSON' : label('Limpo', 'Clean')}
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
            <Icon name="file" /><span>{label('Gerar PDF', 'Generate PDF')}</span><small>PDF</small>
          </button>
          <button type="button" role="menuitem" disabled>
            <Icon name="file" /><span>{label('Exportar PowerPoint', 'Export PowerPoint')}</span><small>
              {label('Em breve', 'Coming soon')}
            </small>
          </button>
        </div>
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

  <div class="header-title" class:is-editing={editingTitle}>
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

  <div class="header-actions">
    {#if autossave.mensagem}
      <button
        type="button"
        class="save-state save-state-chip"
        onclick={() => openProjects()}
        title={autossave.problema ||
          `${autossave.caminho || 'projetos/'} — ${label('Clique para abrir projetos e pasta de salvamento', 'Click to open projects and save folder')}`}
      >
        {#if autossave.estado === 'salvo'}<Icon name="check" />{/if}
        <span>{autossave.mensagem}</span>
      </button>
    {/if}
    {#if ontogglemarkdown}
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
    <button class="quiet-button settings-button" id="settings-trigger" onclick={onsettings}>
      <Icon name="settings" /><span>{t('header.settings')}</span>
    </button>
    <button class="present-button" id="present-trigger" onclick={onpresent}>
      <Icon name="play" /><span>{t('header.present')}</span>
    </button>
  </div>
</header>

<style>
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
</style>
