<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { skeleton } from '../actions/skeleton';
  import { autossave } from '../projetos/autossave.svelte';
  import { diagnostico } from '../diagnostico/diagnostico.svelte';
  import { modoArmazenamento } from '../projetos/modoArmazenamento.svelte';
  import { pastaLocal } from '../projetos/pastaLocal.svelte';
  import { idioma } from '../state/idioma.svelte';
  import simboloNuwell from '../../assets/marca/nuwell-simbolo.svg';
  import { exportarApresentacaoNdjson, exportarBackupWorkspace, importarArquivoNoCliente } from './backupNavegador';
  import DashboardCardThumb from './DashboardCardThumb.svelte';
  import DashboardDialogs from './DashboardDialogs.svelte';
  import SaudeSite from './saude/SaudeSite.svelte';
  import DashboardSelect, { type SelectOption } from './DashboardSelect.svelte';
  import { workspaceState } from './estado.svelte';
  import { formatarDataModificacao, type OrdenacaoDashboard } from './filtros';
  import { navegacao } from './navegacao.svelte';
  import type { WorkspacePresentation, WorkspaceProject } from './types';
  import './dashboard.css';

  const pt = $derived(idioma.atual === 'pt-BR');
  const txt = (p: string, e: string) => (pt ? p : e);

  let dialogs = $state<DashboardDialogs>();
  let retornarAoEditorAoCancelar = false;
  let searchInput = $state<HTMLInputElement>();
  let newProjInput = $state<HTMLInputElement>();
  let backupInputEl = $state<HTMLInputElement>();
  let mobileMenuOpen = $state(false);
  let inlineNewProjOpen = $state(false);
  let inlineNewProjName = $state('');
  let inlineNewProjFolder = $state('');

  interface CtxItem {
    id: string;
    label: string;
    danger?: boolean;
    kbd?: string;
    sep?: boolean;
    action?: () => void;
  }
  let ctxMenu = $state<{ x: number; y: number; items: CtxItem[] } | null>(null);

  const projetos = $derived(workspaceState.dados.projetos);
  const apresentacoes = $derived(workspaceState.dados.apresentacoes);
  const pastas = $derived(workspaceState.dados.pastas);
  const filtradas = $derived(workspaceState.filtradas);
  const visiveis = $derived(workspaceState.visiveis);
  const todasVisiveisMarcadas = $derived(
    visiveis.length > 0 && visiveis.every((deck) => workspaceState.marcadasIds.includes(deck.id)),
  );
  const algumaVisivelMarcada = $derived(visiveis.some((deck) => workspaceState.marcadasIds.includes(deck.id)));
  const recentesLimitadas = $derived(
    workspaceState.visao === 'recent' && !workspaceState.busca.trim() && apresentacoes.length > filtradas.length,
  );
  const intervaloVisivel = $derived.by(() => {
    if (!filtradas.length) return { inicio: 0, fim: 0 };
    const inicio = (workspaceState.pagina - 1) * workspaceState.tamanhoPagina + 1;
    const fim = Math.min(filtradas.length, inicio + visiveis.length - 1);
    return { inicio, fim };
  });
  const paginasNavegaveis = $derived.by<(number | '…')[]>(() => {
    const total = workspaceState.totalPaginas;
    const atual = workspaceState.pagina;
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const itens: (number | '…')[] = [1];
    if (atual > 3) itens.push('…');
    for (let p = Math.max(2, atual - 1); p <= Math.min(total - 1, atual + 1); p += 1) {
      itens.push(p);
    }
    if (atual < total - 2) itens.push('…');
    itens.push(total);
    return itens;
  });

  const nomeProjetoDe = (projetoId: string) =>
    projetos.find((p) => p.id === projetoId)?.nome ?? txt('Sem projeto', 'No project');

  const ultimaApresentacao = $derived.by(() => {
    const id = navegacao.ultimaApresentacaoId || autossave.nome;
    return id ? apresentacoes.find((a) => a.id === id) : undefined;
  });

  const pastaFiltroOpcoes = $derived<SelectOption[]>([
    { value: 'all', label: txt('Todas as pastas', 'All folders') },
    ...pastas.map((f) => ({ value: f.id, label: f.nome, hint: f.caminho })),
  ]);

  const projetoFiltroOpcoes = $derived<SelectOption[]>([
    { value: 'all', label: txt('Todos os projetos', 'All projects') },
    ...projetos.map((projeto) => ({ value: projeto.id, label: projeto.nome })),
  ]);

  const ordenacaoOpcoes = $derived<SelectOption[]>([
    { value: 'recent', label: txt('Mais recentes', 'Most recent') },
    { value: 'name', label: txt('Nome A–Z', 'Name A–Z') },
    { value: 'slides', label: txt('Mais slides', 'Most slides') },
  ]);

  const pastaNovoProjOpcoes = $derived<SelectOption[]>(
    pastas.map((f) => ({ value: f.id, label: f.nome, hint: f.caminho })),
  );

  const tituloPagina = $derived.by(() => {
    if (workspaceState.visao === 'storage') return txt('Pastas no disco', 'Storage folders');
    if (workspaceState.visao === 'saude') return txt('Saúde do site', 'Site health');
    if (workspaceState.visao === 'all') return txt('Todas as apresentações', 'All presentations');
    if (workspaceState.visao === 'recent') return txt('Recentes', 'Recent');
    if (workspaceState.visao.startsWith('project:')) {
      const id = workspaceState.visao.slice('project:'.length);
      return projetos.find((p) => p.id === id)?.nome ?? txt('Projeto', 'Project');
    }
    return txt('Projetos', 'Projects');
  });

  const subtituloPagina = $derived.by(() => {
    if (workspaceState.visao === 'storage') {
      return txt(
        'Locais onde seus projetos e apresentações são gravados pelo servidor local',
        'Folders where your projects and presentations are saved locally',
      );
    }
    if (workspaceState.visao === 'saude') {
      return txt('Veja o que está funcionando e conserte o que travou', 'See what is working and fix what got stuck');
    }
    if (workspaceState.visao === 'all') {
      return txt(
        'Visão unificada de todos os projetos e pastas cadastradas',
        'Unified view across all projects and storage folders',
      );
    }
    if (workspaceState.visao === 'recent') {
      return txt('Apresentações abertas ou atualizadas recentemente', 'Recently opened or updated presentations');
    }
    if (workspaceState.visao.startsWith('project:')) {
      const id = workspaceState.visao.slice('project:'.length);
      const pasta = workspaceState.pastaDoProjeto(id);
      return pasta ? `${txt('Armazenamento', 'Storage')}: ${pasta.nome} · ${pasta.caminho}` : '';
    }
    return '';
  });

  const fracaoUso = $derived(
    modoArmazenamento.usoBytes !== null && modoArmazenamento.cotaBytes
      ? Math.min(1, modoArmazenamento.usoBytes / modoArmazenamento.cotaBytes)
      : null,
  );

  onMount(() => {
    void pastaLocal.restaurar();
    void modoArmazenamento.atualizarCota();
    void workspaceState.carregar().then(async () => {
      if (!inlineNewProjFolder) inlineNewProjFolder = workspaceState.dados.pastaPadrao || pastas[0]?.id || '';
      const acao = navegacao.consumirAcaoInicial();
      await tick();
      if (acao === 'storage' || acao === 'saude') workspaceState.definirVisao(acao);
      else if (acao === 'new') {
        retornarAoEditorAoCancelar = true;
        dialogs?.abrirNova();
      } else if (acao === 'copy') {
        retornarAoEditorAoCancelar = true;
        dialogs?.abrirNova({ copiarDeId: navegacao.ultimaApresentacaoId || autossave.nome || undefined });
      } else if (acao === 'import') {
        retornarAoEditorAoCancelar = true;
        dialogs?.abrirImportar();
      } else if (acao === 'replace') {
        retornarAoEditorAoCancelar = true;
        dialogs?.abrirImportar({ substituirId: navegacao.ultimaApresentacaoId || autossave.nome || undefined });
      }
    });
  });

  function abrirMenuContexto(event: MouseEvent, items: CtxItem[]) {
    event.stopPropagation();
    const target = event.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    const menuW = 236;
    const menuH = Math.min(360, items.length * 34 + 16);
    const x = Math.min(window.innerWidth - menuW - 10, Math.max(10, rect.right - menuW));
    const y = rect.bottom + menuH + 10 > window.innerHeight ? Math.max(10, rect.top - menuH - 4) : rect.bottom + 5;
    ctxMenu = { x, y, items };
  }

  function fecharMenuContexto() {
    ctxMenu = null;
  }

  async function abrirApresentacao(id: string, apresentar = false) {
    const ok = await navegacao.abrirNoEditor(id, { apresentar });
    if (!ok) {
      workspaceState.notificar(txt('Não foi possível abrir a apresentação', 'Could not open presentation'));
    }
  }

  function abrirPorDuploClique(event: MouseEvent, id: string) {
    const alvo = event.target;
    if (alvo instanceof Element && alvo.closest('button, a, input, select, textarea')) return;
    void abrirApresentacao(id);
  }

  function alternarMarcacaoVisiveis() {
    const idsVisiveis = new Set(visiveis.map((deck) => deck.id));
    if (!idsVisiveis.size) return;
    if (todasVisiveisMarcadas) {
      workspaceState.marcadasIds = workspaceState.marcadasIds.filter((id) => !idsVisiveis.has(id));
      return;
    }
    workspaceState.marcadasIds = [...new Set([...workspaceState.marcadasIds, ...idsVisiveis])];
  }

  async function duplicarIds(ids: string[]) {
    let ultimoId = '';
    for (const id of ids) {
      const orig = apresentacoes.find((a) => a.id === id);
      if (!orig) continue;
      const res = await workspaceState.executar({
        acao: 'criar-apresentacao',
        titulo: `${orig.titulo} (${txt('Cópia', 'Copy')})`,
        projetoId: orig.projetoId,
        pastaId: orig.pastaId,
        origemId: orig.id,
      });
      if (res.ok && res.id) ultimoId = res.id;
    }
    if (ultimoId) {
      workspaceState.selecionadaId = ultimoId;
      workspaceState.limparMarcadas();
      workspaceState.notificar(
        ids.length > 1
          ? txt(`${ids.length} cópias criadas`, `${ids.length} copies created`)
          : txt('Cópia criada', 'Copy created'),
      );
    }
  }

  function copiarTexto(valor: string, aviso?: string) {
    void navigator.clipboard?.writeText(valor).catch(() => {});
    workspaceState.notificar(aviso || txt('Caminho copiado', 'Path copied'));
  }

  function formatarBytes(bytes: number | null): string {
    if (bytes === null || !Number.isFinite(bytes)) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  async function baixarApresentacao(id: string) {
    const ok = await exportarApresentacaoNdjson(id);
    workspaceState.notificar(
      ok
        ? txt('Arquivo .ndjson exportado', '.ndjson file exported')
        : txt('Não foi possível exportar a apresentação', 'Could not export presentation'),
    );
  }

  async function baixarBackupCompleto() {
    try {
      const res = await exportarBackupWorkspace();
      workspaceState.notificar(
        txt(
          `Backup exportado (${res.apresentacoes} ${res.apresentacoes === 1 ? 'apresentação' : 'apresentações'})`,
          `Backup exported (${res.apresentacoes} ${res.apresentacoes === 1 ? 'presentation' : 'presentations'})`,
        ),
      );
    } catch {
      workspaceState.notificar(txt('Não foi possível exportar o backup', 'Could not export backup'));
    }
  }

  async function importarBackupSelecionado(files: FileList | null) {
    const arquivo = files?.[0];
    if (!arquivo) return;
    // Um `.ndjson` é uma apresentação avulsa: abre o diálogo de importação para o
    // professor ver e escolher o projeto de destino, em vez de cair no primeiro.
    if (arquivo.name.toLowerCase().endsWith('.ndjson')) {
      if (backupInputEl) backupInputEl.value = '';
      dialogs?.abrirImportar({ arquivos: [arquivo] });
      return;
    }
    try {
      const res = await importarArquivoNoCliente(arquivo);
      await workspaceState.carregar();
      if (res.kind === 'backup') {
        workspaceState.notificar(
          txt(
            `Backup importado (${res.importadas} ${res.importadas === 1 ? 'apresentação' : 'apresentações'})`,
            `Backup imported (${res.importadas} ${res.importadas === 1 ? 'presentation' : 'presentations'})`,
          ),
        );
      } else {
        workspaceState.notificar(txt('Apresentação importada', 'Presentation imported'));
      }
    } catch (err) {
      workspaceState.notificar(
        err instanceof Error ? err.message : txt('Falha ao importar arquivo', 'Failed to import file'),
      );
    } finally {
      if (backupInputEl) backupInputEl.value = '';
    }
  }

  function menuDaApresentacao(deck: WorkspacePresentation): CtxItem[] {
    return [
      {
        id: 'open',
        label: txt('Abrir no editor', 'Open in editor'),
        kbd: 'Enter',
        action: () => void abrirApresentacao(deck.id),
      },
      {
        id: 'present',
        label: txt('Apresentar agora', 'Present now'),
        action: () => void abrirApresentacao(deck.id, true),
      },
      { id: 'sep1', label: '', sep: true },
      {
        id: 'rename',
        label: txt('Renomear…', 'Rename…'),
        action: () => dialogs?.abrirRenomear({ kind: 'deck', id: deck.id }),
      },
      {
        id: 'move',
        label: txt('Mover para projeto…', 'Move to project…'),
        action: () => dialogs?.abrirMover({ kind: 'deck', ids: [deck.id] }),
      },
      { id: 'dup', label: txt('Duplicar', 'Duplicate'), action: () => void duplicarIds([deck.id]) },
      {
        id: 'export',
        label: txt('Exportar .ndjson', 'Export .ndjson'),
        action: () => void baixarApresentacao(deck.id),
      },
      {
        id: 'copy',
        label: txt('Copiar caminho da pasta', 'Copy folder path'),
        action: () => copiarTexto(deck.caminho),
      },
      { id: 'sep2', label: '', sep: true },
      {
        id: 'del',
        label: txt('Excluir…', 'Delete…'),
        danger: true,
        action: () => dialogs?.abrirExcluir({ kind: 'deck', ids: [deck.id] }),
      },
    ];
  }

  function menuDoProjeto(projeto: WorkspaceProject): CtxItem[] {
    return [
      {
        id: 'new-in',
        label: txt('Nova apresentação aqui', 'New presentation here'),
        action: () => dialogs?.abrirNova({ projetoId: projeto.id }),
      },
      { id: 'sep1', label: '', sep: true },
      {
        id: 'rename',
        label: txt('Renomear projeto…', 'Rename project…'),
        action: () => dialogs?.abrirRenomear({ kind: 'project', id: projeto.id }),
      },
      {
        id: 'move',
        label: txt('Mover para outra pasta…', 'Move to another folder…'),
        action: () => dialogs?.abrirMover({ kind: 'project', ids: [projeto.id] }),
      },
      { id: 'sep2', label: '', sep: true },
      {
        id: 'del',
        label: txt('Excluir projeto…', 'Delete project…'),
        danger: true,
        action: () => dialogs?.abrirExcluir({ kind: 'project', ids: [projeto.id] }),
      },
    ];
  }

  async function criarProjetoInline() {
    const nome = inlineNewProjName.trim();
    if (!nome) return;
    const pastaId = inlineNewProjFolder || workspaceState.dados.pastaPadrao || pastas[0]?.id || '';
    const res = await workspaceState.executar({ acao: 'criar-projeto', nome, pastaId });
    if (res.ok) {
      inlineNewProjName = '';
      inlineNewProjOpen = false;
      if (res.id) workspaceState.definirVisao(`project:${res.id}`);
      workspaceState.notificar(txt(`Projeto "${nome}" criado`, `Project "${nome}" created`));
    }
  }

  async function definirPastaPadrao(id: string) {
    const res = await workspaceState.executar({ acao: 'pasta-padrao', id });
    if (res.ok) workspaceState.notificar(txt('Pasta padrão atualizada', 'Default folder updated'));
  }

  function toggleLeft() {
    if (typeof window !== 'undefined' && window.innerWidth <= 780) {
      mobileMenuOpen = !mobileMenuOpen;
    } else {
      workspaceState.alternarPainelEsquerdo();
    }
  }

  function handleWindowDragOver(event: DragEvent) {
    if (!event.dataTransfer || !Array.from(event.dataTransfer.types).includes('Files')) return;
    if (document.querySelector('dialog[open]')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }

  function handleWindowDrop(event: DragEvent) {
    const arquivos = Array.from(event.dataTransfer?.files ?? []);
    if (!arquivos.length) return;
    if (document.querySelector('dialog[open]')) return;
    event.preventDefault();
    dialogs?.abrirImportar({ arquivos });
  }

  function handleWindowKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      if (ctxMenu) {
        fecharMenuContexto();
        return;
      }
      if (mobileMenuOpen) {
        mobileMenuOpen = false;
        return;
      }
    }
    if (document.querySelector('dialog[open]')) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('input, textarea, [contenteditable="true"]')) return;

    if (event.key === '/') {
      event.preventDefault();
      searchInput?.focus();
    } else if ((event.key === 'n' || event.key === 'N') && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      dialogs?.abrirNova();
    } else if ((event.key === 'i' || event.key === 'I') && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      dialogs?.abrirImportar();
    } else if (event.key === '[') {
      toggleLeft();
    } else if ((event.key === 't' || event.key === 'T') && !event.ctrlKey && !event.metaKey) {
      workspaceState.alternarTema();
    }
  }
</script>

<svelte:window
  onclick={fecharMenuContexto}
  onkeydown={handleWindowKeydown}
  ondragover={handleWindowDragOver}
  ondrop={handleWindowDrop}
/>

<div
  class="dash-root"
  class:has-bulk={workspaceState.marcadasIds.length > 0}
  data-dash-theme={workspaceState.tema === 'dark' ? 'dark' : undefined}
>
  <div class="dash-shell" class:left-hidden={!workspaceState.painelEsquerdoAberto}>
    <!-- ── SIDEBAR ESQUERDA ──────────────────────────────────────────── -->
    <aside
      class="dash-sidebar"
      class:open={mobileMenuOpen}
      aria-label={txt('Navegação de projetos', 'Project navigation')}
    >
      <div class="dash-sidebar-top">
        <a class="dash-brand" href="/" title={txt('Voltar à página inicial', 'Back to homepage')}>
          <img src={simboloNuwell} alt="nuwell" width="26" height="26" />
          <span>nuwell</span>
        </a>
        <div class="dash-theme-controls">
          <button
            type="button"
            class="dash-lang-btn"
            title={txt('Mudar idioma para inglês', 'Switch language to Portuguese')}
            aria-label={txt('Mudar idioma para inglês', 'Switch language to Portuguese')}
            onclick={() => idioma.definir(pt ? 'en-US' : 'pt-BR')}
          >
            {pt ? 'PT' : 'EN'}
          </button>
          <button
            type="button"
            class="dash-icon-btn"
            title={txt('Alternar tema claro/escuro (T)', 'Toggle light/dark theme (T)')}
            aria-label={txt('Alternar tema claro/escuro', 'Toggle light/dark theme')}
            aria-pressed={workspaceState.tema === 'dark'}
            onclick={() => workspaceState.alternarTema()}
          >
            {#if workspaceState.tema === 'dark'}
              <svg class="dash-ico" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="4" /><path
                  d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"
                />
              </svg>
            {:else}
              <svg class="dash-ico" viewBox="0 0 24 24">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            {/if}
          </button>
        </div>
      </div>

      <nav class="dash-nav-section" aria-label={txt('Visões', 'Views')}>
        <button
          type="button"
          class="dash-nav-item standalone"
          class:active={workspaceState.visao === 'recent'}
          onclick={() => {
            workspaceState.definirVisao('recent');
            mobileMenuOpen = false;
          }}
        >
          <svg class="dash-ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          <span class="dash-nav-label">{txt('Recentes', 'Recent')}</span>
        </button>
        <button
          type="button"
          class="dash-nav-item standalone"
          class:active={workspaceState.visao === 'all'}
          onclick={() => {
            workspaceState.definirVisao('all');
            mobileMenuOpen = false;
          }}
        >
          <svg class="dash-ico" viewBox="0 0 24 24">
            <rect x="3" y="4" width="18" height="14" rx="2" /><path d="M8 21h8M12 18v3" />
          </svg>
          <span class="dash-nav-label">{txt('Todas as apresentações', 'All presentations')}</span>
          <span class="dash-nav-count">{apresentacoes.length}</span>
        </button>
      </nav>

      <div class="dash-nav-section">
        <div class="dash-nav-section-head">
          <span>{txt('Projetos', 'Projects')}</span>
          <button
            type="button"
            class="dash-icon-btn"
            title={txt('Novo projeto', 'New project')}
            aria-label={txt('Novo projeto', 'New project')}
            onclick={async () => {
              inlineNewProjOpen = !inlineNewProjOpen;
              if (inlineNewProjOpen) {
                if (!inlineNewProjFolder) inlineNewProjFolder = workspaceState.dados.pastaPadrao || pastas[0]?.id || '';
                await tick();
                newProjInput?.focus();
              }
            }}
          >
            <svg class="dash-ico" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
          </button>
        </div>

        {#if inlineNewProjOpen}
          <form
            class="dash-inline-new-project open"
            onsubmit={(e) => {
              e.preventDefault();
              void criarProjetoInline();
            }}
          >
            <input
              bind:this={newProjInput}
              type="text"
              bind:value={inlineNewProjName}
              placeholder={txt('Nome do projeto…', 'Project name…')}
              maxlength="60"
              required
            />
            {#if pastaNovoProjOpcoes.length > 0}
              <DashboardSelect
                options={pastaNovoProjOpcoes}
                value={inlineNewProjFolder || pastaNovoProjOpcoes[0]!.value}
                onchange={(v) => {
                  inlineNewProjFolder = v;
                }}
                variant="compact"
                ariaLabel={txt('Pasta do novo projeto', 'New project folder')}
              />
            {/if}
            <div class="dash-inline-row">
              <button
                type="button"
                class="dash-btn sm"
                onclick={() => {
                  inlineNewProjOpen = false;
                  inlineNewProjName = '';
                }}
              >
                {txt('Cancelar', 'Cancel')}
              </button>
              <button type="submit" class="dash-btn sm primary" disabled={workspaceState.ocupado}>
                {txt('Criar', 'Create')}
              </button>
            </div>
          </form>
        {/if}

        {#each projetos as projeto (projeto.id)}
          {@const count = apresentacoes.filter((a) => a.projetoId === projeto.id).length}
          {@const active = workspaceState.visao === `project:${projeto.id}`}
          <div class="dash-nav-row" class:active>
            <button
              type="button"
              class="dash-nav-item"
              onclick={() => {
                workspaceState.definirVisao(`project:${projeto.id}`);
                mobileMenuOpen = false;
              }}
            >
              <svg class="dash-ico" viewBox="0 0 24 24">
                <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
              </svg>
              <span class="dash-nav-label">{projeto.nome}</span>
              <span class="dash-nav-count">{count}</span>
            </button>
            <button
              type="button"
              class="dash-nav-row-more"
              title={txt('Ações do projeto', 'Project actions')}
              aria-label={txt(`Ações de ${projeto.nome}`, `Actions for ${projeto.nome}`)}
              onclick={(e) => abrirMenuContexto(e, menuDoProjeto(projeto))}
            >
              <svg class="dash-ico" viewBox="0 0 24 24">
                <circle cx="12" cy="5" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="12" cy="19" r="1.4" />
              </svg>
            </button>
          </div>
        {/each}
      </div>

      <div class="dash-nav-section">
        <div class="dash-nav-section-head"><span>{txt('Armazenamento', 'Storage')}</span></div>
        <button
          type="button"
          class="dash-nav-item standalone"
          class:active={workspaceState.visao === 'storage'}
          onclick={() => {
            workspaceState.definirVisao('storage');
            mobileMenuOpen = false;
          }}
        >
          <svg class="dash-ico" viewBox="0 0 24 24">
            <ellipse cx="12" cy="5" rx="8" ry="3" /><path
              d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6"
            />
          </svg>
          <span class="dash-nav-label">{txt('Pastas no disco', 'Storage folders')}</span>
          <span class="dash-nav-count">{pastas.length}</span>
        </button>
        <button
          type="button"
          class="dash-nav-item standalone"
          class:active={workspaceState.visao === 'saude'}
          onclick={() => {
            workspaceState.definirVisao('saude');
            mobileMenuOpen = false;
          }}
        >
          <svg class="dash-ico" viewBox="0 0 24 24"><path d="M3 12h4l2.5-6 5 12 2.500-6h4" /></svg>
          <span class="dash-nav-label">{txt('Saúde do site', 'Site health')}</span>
        </button>
      </div>

      <div class="dash-sidebar-footer">
        <div class="dash-server-pill">
          <span class="dash-dot-live" aria-hidden="true"></span>
          {#if modoArmazenamento.ehNavegador}
            <span>
              <strong>{txt('Navegador', 'Browser')}</strong> · {pastaLocal.ativa ? pastaLocal.nome : 'IndexedDB'}
            </span>
          {:else}
            <span>
              <strong>{txt('Servidor local', 'Local server')}</strong> · {pastaLocal.ativa
                ? pastaLocal.nome
                : 'projetos/'}
            </span>
          {/if}
        </div>
        {#if modoArmazenamento.ehNavegador && fracaoUso !== null}
          <div
            class="dash-quota"
            class:is-warn={fracaoUso >= 0.8}
            class:is-danger={fracaoUso >= 0.95}
            title={txt(
              'Espaço do navegador usado por todos os sites e projetos deste endereço.',
              'Browser space used by this site, including all its projects.',
            )}
          >
            <div class="dash-quota-head">
              <span>{txt('Espaço do navegador', 'Browser space')}</span>
              <span>{Math.max(1, Math.round(fracaoUso * 100))}%</span>
            </div>
            <div
              class="dash-quota-bar"
              role="progressbar"
              aria-label={txt('Espaço de armazenamento usado', 'Storage space used')}
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow={Math.round(fracaoUso * 100)}
            >
              <span style="width: {Math.max(2, fracaoUso * 100)}%"></span>
            </div>
            <div class="dash-quota-foot">
              {formatarBytes(modoArmazenamento.usoBytes)}
              {txt('de', 'of')}
              {formatarBytes(modoArmazenamento.cotaBytes)}
              {#if fracaoUso >= 0.8}
                · {txt(
                  'quase cheio: exporte backups e apague o que não usa',
                  'almost full: export backups and delete unused items',
                )}
              {/if}
            </div>
          </div>
        {/if}
        <div class="dash-diag">
          <div class="dash-diag-toggle">
            <span id="dash-diag-rotulo">{txt('Registrar diagnóstico', 'Record diagnostics')}</span>
            <button
              type="button"
              class="dash-switch"
              role="switch"
              aria-labelledby="dash-diag-rotulo"
              aria-checked={diagnostico.ativo}
              onclick={() => diagnostico.definirAtivo(!diagnostico.ativo)}
            >
              <span></span>
            </button>
          </div>
          {#if diagnostico.ativo}
            <p class="dash-diag-note">
              {diagnostico.total}
              {txt(
                'eventos (erros, console, travamentos, memória e espaço). Fica só neste navegador.',
                'events (errors, console, freezes, memory and space). Stays in this browser only.',
              )}
              {#if diagnostico.falhasDePersistencia}
                <strong>
                  {txt(
                    'Não consegui gravar no disco: log só em memória.',
                    'Could not persist to disk: log is in memory only.',
                  )}
                </strong>
              {/if}
            </p>
            <div class="dash-diag-actions">
              <button type="button" onclick={() => void diagnostico.baixar()}>
                {txt('Baixar log', 'Download log')}
              </button>
              <button type="button" onclick={() => diagnostico.limpar()}>{txt('Limpar', 'Clear')}</button>
            </div>
            <p class="dash-diag-note">
              {txt(
                'Revise antes de enviar: mensagens de console podem citar trechos do seu conteúdo.',
                'Review before sharing: console messages may quote parts of your content.',
              )}
            </p>
          {/if}
        </div>
        <button type="button" class="dash-back-editor-btn" onclick={() => void navegacao.abrirNoEditor()}>
          <svg class="dash-ico" viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
          <div>
            <span>{txt('Voltar ao editor', 'Back to editor')}</span>
            {#if ultimaApresentacao}
              <span class="dash-back-sub">{ultimaApresentacao.titulo}</span>
            {/if}
          </div>
        </button>
      </div>
    </aside>

    <!-- ── ÁREA PRINCIPAL ────────────────────────────────────────────── -->
    <main class="dash-main">
      <header class="dash-topbar">
        <div class="dash-topbar-left">
          <button
            type="button"
            class="dash-panel-toggle"
            class:active={workspaceState.painelEsquerdoAberto}
            title={txt('Esconder/mostrar barra lateral ([)', 'Toggle left sidebar ([)')}
            aria-label={txt('Alternar barra lateral esquerda', 'Toggle left sidebar')}
            aria-pressed={workspaceState.painelEsquerdoAberto}
            onclick={toggleLeft}
          >
            <svg class="dash-ico" viewBox="0 0 24 24">
              <rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" />
            </svg>
          </button>
          <div>
            <h1 class="dash-page-title">{tituloPagina}</h1>
            {#if subtituloPagina}<p class="dash-page-subtitle">{subtituloPagina}</p>{/if}
          </div>
        </div>

        <div class="dash-topbar-actions">
          <button type="button" class="dash-btn" onclick={() => dialogs?.abrirImportar()}>
            <svg class="dash-ico" viewBox="0 0 24 24">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />
            </svg>
            <span>{txt('Importar apresentação', 'Import presentation')}</span>
          </button>
          <button type="button" class="dash-btn primary" onclick={() => dialogs?.abrirNova()}>
            <svg class="dash-ico" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
            <span>{txt('Nova apresentação', 'New presentation')}</span>
          </button>
        </div>
      </header>

      {#if workspaceState.erro}
        <div class="dash-error-banner" role="alert">
          <span>{workspaceState.erro}</span>
          <button type="button" class="dash-btn sm" onclick={() => void workspaceState.carregar()}>
            {txt('Tentar novamente', 'Try again')}
          </button>
        </div>
      {/if}

      {#if ultimaApresentacao}
        <button
          type="button"
          class="dash-continue-banner"
          onclick={() => void abrirApresentacao(ultimaApresentacao.id)}
        >
          <span class="dash-continue-icon" aria-hidden="true">
            <svg class="dash-ico" viewBox="0 0 24 24"><path d="m8 5 11 7-11 7Z" /></svg>
          </span>
          <span class="dash-continue-copy">
            <small>{txt('Continuar última aula', 'Continue last class')}</small>
            <strong>{ultimaApresentacao.titulo}</strong>
            <span>{formatarDataModificacao(ultimaApresentacao.modificadoEm, idioma.atual)}</span>
          </span>
          <span class="dash-continue-action">{txt('Abrir no editor', 'Open in editor')}</span>
        </button>
      {/if}

      {#if workspaceState.visao !== 'storage' && workspaceState.visao !== 'saude'}
        <div class="dash-toolbar">
          <div class="dash-search-box">
            <svg class="dash-ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input
              bind:this={searchInput}
              type="search"
              bind:value={workspaceState.busca}
              oninput={() => {
                workspaceState.pagina = 1;
              }}
              placeholder={txt('Buscar apresentações', 'Search presentations')}
              aria-label={txt('Buscar apresentações', 'Search presentations')}
            />
            <button
              type="button"
              class="dash-search-mode"
              class:exact={workspaceState.modoBusca === 'exact'}
              onclick={() => {
                workspaceState.modoBusca = workspaceState.modoBusca === 'fuzzy' ? 'exact' : 'fuzzy';
                workspaceState.pagina = 1;
              }}
            >
              {workspaceState.modoBusca === 'fuzzy' ? txt('Aproximada', 'Fuzzy') : txt('Exata', 'Exact')}
            </button>
          </div>

          <DashboardSelect
            prefix={txt('Pasta:', 'Folder:')}
            options={pastaFiltroOpcoes}
            value={workspaceState.pastaFiltro}
            onchange={(v) => {
              workspaceState.pastaFiltro = v;
              workspaceState.pagina = 1;
            }}
            ariaLabel={txt('Filtrar por pasta', 'Filter by folder')}
          />

          <DashboardSelect
            prefix={txt('Projeto:', 'Project:')}
            options={projetoFiltroOpcoes}
            value={workspaceState.projetoFiltro}
            onchange={(v) => {
              workspaceState.projetoFiltro = v;
              workspaceState.pagina = 1;
            }}
            ariaLabel={txt('Filtrar por projeto', 'Filter by project')}
          />

          <DashboardSelect
            prefix={txt('Ordem:', 'Sort:')}
            options={ordenacaoOpcoes}
            value={workspaceState.ordenacao}
            onchange={(v) => {
              workspaceState.ordenacao = v as OrdenacaoDashboard;
              workspaceState.pagina = 1;
            }}
            ariaLabel={txt('Ordenar por', 'Sort by')}
          />

          <div class="dash-segmented" role="group" aria-label={txt('Modo de exibição', 'View mode')}>
            <button
              type="button"
              class:active={workspaceState.modoExibicao === 'grid'}
              onclick={() => workspaceState.definirModoExibicao('grid')}
            >
              <svg class="dash-ico" viewBox="0 0 24 24">
                <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect
                  x="3"
                  y="14"
                  width="7"
                  height="7"
                  rx="1"
                /><rect x="14" y="14" width="7" height="7" rx="1" />
              </svg>
              <span>{txt('Grade', 'Grid')}</span>
            </button>
            <button
              type="button"
              class:active={workspaceState.modoExibicao === 'list'}
              onclick={() => workspaceState.definirModoExibicao('list')}
            >
              <svg class="dash-ico" viewBox="0 0 24 24">
                <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
              </svg>
              <span>{txt('Lista', 'List')}</span>
            </button>
          </div>
        </div>

        <!-- Sempre presente: aparecer só com seleção empurrava a lista para baixo. -->
        <div class="dash-bulk-bar" class:vazia={!workspaceState.marcadasIds.length}>
          <strong>
            {workspaceState.marcadasIds.length}
            {workspaceState.marcadasIds.length === 1 ? txt('selecionada', 'selected') : txt('selecionadas', 'selected')}
          </strong>
          {#if workspaceState.marcadasIds.length > 0}
            <button
              type="button"
              class="dash-btn sm dash-bulk-clear"
              onclick={() => workspaceState.limparMarcadas()}
            >
              <svg class="dash-ico" viewBox="0 0 24 24" aria-hidden="true">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
              {txt('Limpar seleção', 'Clear selection')}
            </button>
          {/if}
          <button
            type="button"
            class="dash-btn sm"
            disabled={!workspaceState.marcadasIds.length}
            onclick={() => dialogs?.abrirMover({ kind: 'bulk', ids: [...workspaceState.marcadasIds] })}
          >
            {txt('Mover para projeto', 'Move to project')}
          </button>
          <button
            type="button"
            class="dash-btn sm"
            disabled={!workspaceState.marcadasIds.length}
            onclick={() => void duplicarIds([...workspaceState.marcadasIds])}
          >
            {txt('Duplicar', 'Duplicate')}
          </button>
          <button
            type="button"
            class="dash-btn sm danger"
            disabled={!workspaceState.marcadasIds.length}
            onclick={() => dialogs?.abrirExcluir({ kind: 'bulk', ids: [...workspaceState.marcadasIds] })}
          >
            {txt('Excluir', 'Delete')}
          </button>
          <span class="dash-spacer"></span>
        </div>
      {/if}

      <section class="dash-content" aria-live="polite">
        {#if workspaceState.carregando && !apresentacoes.length}
          <div class="dash-deck-grid">
            {#each [1, 2, 3, 4, 5, 6] as n (n)}
              <div class="dash-card" use:skeleton={true}>
                <div class="dash-thumb-wrap"></div>
                <div class="dash-card-body">
                  <div class="dash-card-title">{txt('Carregando apresentação…', 'Loading presentation…')}</div>
                  <div class="dash-card-meta"><span>Projeto · 10 slides</span></div>
                </div>
              </div>
            {/each}
          </div>
        {:else if workspaceState.visao === 'saude'}
          <SaudeSite />
        {:else if workspaceState.visao === 'storage'}
          <div class="dash-storage-grid">
            <div class="dash-storage-list">
              {#each pastas as pasta (pasta.id)}
                {@const count = apresentacoes.filter((a) => a.pastaId === pasta.id).length}
                <div class="dash-storage-item">
                  <div class="dash-storage-icon">
                    <svg class="dash-ico" viewBox="0 0 24 24">
                      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
                    </svg>
                  </div>
                  <div class="dash-storage-info">
                    <strong>
                      {pasta.nome}
                      {#if pasta.padrao}<span class="dash-mode-tag live">{txt('Padrão', 'Default')}</span>{/if}
                    </strong>
                    <code>{pasta.caminho}</code>
                    <div class="dash-storage-sub">
                      {count}
                      {count === 1 ? txt('apresentação', 'presentation') : txt('apresentações', 'presentations')}
                    </div>
                  </div>
                  <div class="dash-storage-actions">
                    <button type="button" class="dash-btn sm" onclick={() => copiarTexto(pasta.caminho)}>
                      {txt('Copiar', 'Copy')}
                    </button>
                    {#if !pasta.padrao}
                      <button
                        type="button"
                        class="dash-btn sm"
                        disabled={workspaceState.ocupado}
                        onclick={() => void definirPastaPadrao(pasta.id)}
                      >
                        {txt('Definir padrão', 'Set default')}
                      </button>
                    {/if}
                  </div>
                </div>
              {/each}
            </div>

            <div class="dash-storage-side">
              {#if modoArmazenamento.ehNavegador}
                <div class="dash-storage-note">
                  <h3>{txt('Armazenamento no navegador (IndexedDB)', 'Browser storage (IndexedDB)')}</h3>
                  <p>
                    {txt(
                      'Seus projetos ficam salvos neste navegador (funciona em Firefox, Chrome, Edge e Safari sem servidor). Exporte backups periodicamente para trocar de computador ou proteger contra limpeza de dados do navegador.',
                      'Your projects are saved in this browser (works in Firefox, Chrome, Edge, and Safari without a server). Export backups regularly to switch computers or protect against clearing browser data.',
                    )}
                  </p>
                  {#if modoArmazenamento.usoBytes !== null || modoArmazenamento.persistente !== null}
                    <p>
                      {modoArmazenamento.persistente
                        ? txt('Persistência protegida ativa', 'Persistent storage granted')
                        : txt('Persistência padrão do navegador', 'Standard browser persistence')}
                      {#if modoArmazenamento.usoBytes !== null}
                        · {formatarBytes(modoArmazenamento.usoBytes)} {txt('em uso', 'used')}
                      {/if}
                    </p>
                  {/if}
                </div>
              {:else}
                <div class="dash-storage-note">
                  <h3>{txt('Pastas do servidor local', 'Local server folders')}</h3>
                  <p>
                    {txt(
                      'Cada projeto aponta para uma pasta no computador e guarda deck.ndjson, imagens/, origem/ e instruções para agentes de IA.',
                      'Each project maps to a folder on disk storing deck.ndjson, imagens/, origem/, and AI agent instructions.',
                    )}
                  </p>
                  <button type="button" class="dash-btn primary" onclick={() => dialogs?.abrirNovaPasta()}>
                    {txt('Adicionar pasta do computador…', 'Add folder from computer…')}
                  </button>
                </div>
              {/if}

              <div class="dash-storage-note">
                <h3>{txt('Backup e portabilidade', 'Backup and portability')}</h3>
                <p>
                  {txt(
                    'Exporte todas as apresentações em um único arquivo .json ou importe um backup / arquivo .ndjson de outro computador.',
                    'Export all presentations into a single .json file or import a backup / .ndjson file from another computer.',
                  )}
                </p>
                <input
                  bind:this={backupInputEl}
                  type="file"
                  accept=".json,.ndjson"
                  style="display:none"
                  onchange={(e) => void importarBackupSelecionado(e.currentTarget.files)}
                />
                <div class="dash-storage-actions">
                  <button type="button" class="dash-btn primary" onclick={() => void baixarBackupCompleto()}>
                    {txt('Exportar backup (.json)', 'Export backup (.json)')}
                  </button>
                  <button type="button" class="dash-btn" onclick={() => backupInputEl?.click()}>
                    {txt('Importar backup / .ndjson', 'Import backup / .ndjson')}
                  </button>
                </div>
              </div>

              {#if pastaLocal.suportado}
                <div class="dash-storage-note">
                  <h3>{txt('Espelhamento no navegador (Pasta Local)', 'Browser mirroring (Local Folder)')}</h3>
                  <p>
                    {pastaLocal.ativa
                      ? modoArmazenamento.ehNavegador
                        ? txt(
                            `Conectado a ${pastaLocal.nome}. A apresentação aberta é monitorada; conflitos aguardam sua escolha.`,
                            `Connected to ${pastaLocal.nome}. The open presentation is monitored; conflicts wait for your choice.`,
                          )
                        : txt(
                            `Conectado a ${pastaLocal.nome} via File System Access API.`,
                            `Connected to ${pastaLocal.nome} via File System Access API.`,
                          )
                      : txt(
                          'Opcional em Chrome/Edge: conecte uma pasta para espelhar decks. No modo navegador, alterações externas são detectadas e conflitos pedem confirmação.',
                          'Optional in Chrome/Edge: connect a folder to mirror decks. In browser mode, external changes are detected and conflicts require confirmation.',
                        )}
                  </p>
                  {#if pastaLocal.ativa}
                    {#if !pastaLocal.permissaoConcedida}
                      <button type="button" class="dash-btn" onclick={() => void pastaLocal.pedirPermissao()}>
                        {txt('Restaurar acesso à pasta', 'Restore folder access')}
                      </button>
                    {/if}
                    <button type="button" class="dash-btn" onclick={() => void pastaLocal.voltarParaServidor()}>
                      {txt('Desconectar pasta local', 'Disconnect local folder')}
                    </button>
                  {:else}
                    <button type="button" class="dash-btn" onclick={() => void pastaLocal.escolher()}>
                      {txt('Conectar pasta local', 'Connect local folder')}
                    </button>
                  {/if}
                </div>
              {/if}
            </div>
          </div>
        {:else if !visiveis.length}
          <div class="dash-empty-state">
            <svg class="dash-ico" style="width:32px;height:32px;stroke-width:1.25" viewBox="0 0 24 24">
              <rect x="3" y="4" width="18" height="14" rx="2" /><path d="M8 21h8M12 18v3" />
            </svg>
            <h3>{txt('Nenhuma apresentação encontrada', 'No presentations found')}</h3>
            <p>
              {txt(
                'Ajuste os filtros de busca ou crie uma nova apresentação neste projeto',
                'Adjust your search filters or create a new presentation',
              )}
            </p>
            <button type="button" class="dash-btn primary" onclick={() => dialogs?.abrirNova()}>
              {txt('Nova apresentação', 'New presentation')}
            </button>
          </div>
        {:else}
          <div class="dash-results-meta">
            <span class="dash-results-count">
              {#if recentesLimitadas}
                {txt(
                  `Mostrando as ${filtradas.length} mais recentes de ${apresentacoes.length}`,
                  `Showing the ${filtradas.length} most recent of ${apresentacoes.length}`,
                )}
                <button
                  type="button"
                  class="dash-inline-link"
                  onclick={() => workspaceState.definirVisao('all')}
                >
                  {txt(`Ver todas (${apresentacoes.length})`, `View all (${apresentacoes.length})`)}
                </button>
              {:else}
                {filtradas.length}
                {filtradas.length === 1 ? txt('apresentação', 'presentation') : txt('apresentações', 'presentations')}
              {/if}
            </span>
            <span class="dash-results-hint">
              {txt('Clique para selecionar · dê duplo clique para abrir', 'Click to select · double-click to open')}
            </span>
          </div>

          {#if workspaceState.modoExibicao === 'grid'}
            <div class="dash-deck-grid">
              {#each visiveis as deck (deck.id)}
                {@const selected = deck.id === workspaceState.selecionadaId}
                {@const checked = workspaceState.marcadasIds.includes(deck.id)}
                <!-- svelte-ignore a11y_no_noninteractive_element_to_interactive_role -->
                <article
                  class="dash-card"
                  class:selected
                  class:checked
                  tabindex="0"
                  role="button"
                  aria-pressed={selected}
                  onclick={() => {
                    workspaceState.selecionadaId = deck.id;
                  }}
                  ondblclick={(e) => abrirPorDuploClique(e, deck.id)}
                  onkeydown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void abrirApresentacao(deck.id);
                    }
                  }}
                >
                  <div class="dash-card-check-wrap">
                    <button
                      type="button"
                      class="dash-check-box"
                      class:checked
                      aria-label={txt(`Selecionar ${deck.titulo}`, `Select ${deck.titulo}`)}
                      aria-pressed={checked}
                      onclick={(e) => {
                        e.stopPropagation();
                        workspaceState.alternarMarcada(deck.id);
                      }}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <path d="M5 13l4 4L19 7" />
                      </svg>
                    </button>
                  </div>
                  <DashboardCardThumb
                    id={deck.id}
                    revisao={deck.revisao}
                    titulo={deck.titulo}
                    projetoNome={nomeProjetoDe(deck.projetoId)}
                    {pt}
                    onedit={() => void abrirApresentacao(deck.id, false)}
                    onpresent={() => void abrirApresentacao(deck.id, true)}
                  />
                  <div class="dash-card-body">
                    <div class="dash-card-title-row">
                      <div class="dash-card-title" title={deck.titulo}>{deck.titulo}</div>
                      <button
                        type="button"
                        class="dash-icon-btn"
                        title={txt('Mais ações', 'More actions')}
                        aria-label={txt(`Ações de ${deck.titulo}`, `Actions for ${deck.titulo}`)}
                        onclick={(e) => abrirMenuContexto(e, menuDaApresentacao(deck))}
                      >
                        <svg class="dash-ico" viewBox="0 0 24 24">
                          <circle cx="12" cy="5" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle
                            cx="12"
                            cy="19"
                            r="1.4"
                          />
                        </svg>
                      </button>
                    </div>
                    <div class="dash-card-meta">
                      <span>{nomeProjetoDe(deck.projetoId)}</span>
                      <span class="dash-sep">·</span>
                      <span>{deck.slides} {deck.slides === 1 ? 'slide' : 'slides'}</span>
                      <span class="dash-sep">·</span>
                      <span>{formatarDataModificacao(deck.modificadoEm, idioma.atual)}</span>
                    </div>
                  </div>
                </article>
              {/each}
            </div>
          {:else}
            <div class="dash-table-wrap">
              <table class="dash-table">
                <thead>
                  <tr>
                    <th style="width:36px">
                      <button
                        type="button"
                        class="dash-check-box"
                        class:checked={todasVisiveisMarcadas}
                        class:indeterminate={algumaVisivelMarcada && !todasVisiveisMarcadas}
                        role="checkbox"
                        aria-checked={todasVisiveisMarcadas ? 'true' : algumaVisivelMarcada ? 'mixed' : 'false'}
                        aria-label={todasVisiveisMarcadas
                          ? txt('Desmarcar todas as apresentações visíveis', 'Deselect all visible presentations')
                          : txt('Selecionar todas as apresentações visíveis', 'Select all visible presentations')}
                        title={todasVisiveisMarcadas
                          ? txt('Desmarcar todas as apresentações visíveis', 'Deselect all visible presentations')
                          : txt('Selecionar todas as apresentações visíveis', 'Select all visible presentations')}
                        disabled={!visiveis.length}
                        onclick={(e) => {
                          e.stopPropagation();
                          alternarMarcacaoVisiveis();
                        }}
                      >
                        {#if todasVisiveisMarcadas}
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M5 13l4 4L19 7" />
                          </svg>
                        {:else if algumaVisivelMarcada}
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round">
                            <path d="M5 12h14" />
                          </svg>
                        {/if}
                      </button>
                    </th>
                    <th>{txt('Apresentação', 'Presentation')}</th>
                    <th>{txt('Projeto', 'Project')}</th>
                    <th>{txt('Slides', 'Slides')}</th>
                    <th>{txt('Modificado', 'Modified')}</th>
                    <th style="text-align:right">{txt('Ações', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {#each visiveis as deck (deck.id)}
                    {@const selected = deck.id === workspaceState.selecionadaId}
                    {@const checked = workspaceState.marcadasIds.includes(deck.id)}
                    <tr
                      class:selected
                      aria-selected={selected}
                      tabindex="0"
                      onclick={() => {
                        workspaceState.selecionadaId = deck.id;
                      }}
                      ondblclick={(e) => abrirPorDuploClique(e, deck.id)}
                      onkeydown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void abrirApresentacao(deck.id);
                        }
                      }}
                    >
                      <td>
                        <button
                          type="button"
                          class="dash-check-box"
                          class:checked
                          aria-label={txt(`Selecionar ${deck.titulo}`, `Select ${deck.titulo}`)}
                          aria-pressed={checked}
                          onclick={(e) => {
                            e.stopPropagation();
                            workspaceState.alternarMarcada(deck.id);
                          }}
                        >
                          {#if checked}<svg
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                            >
                              <path d="M5 13l4 4L19 7" />
                            </svg>{/if}
                        </button>
                      </td>
                      <td><strong>{deck.titulo}</strong></td>
                      <td>{nomeProjetoDe(deck.projetoId)}</td>
                      <td class="num">{deck.slides}</td>
                      <td class="num">{formatarDataModificacao(deck.modificadoEm, idioma.atual)}</td>
                      <td>
                        <div class="dash-row-actions">
                          <button
                            type="button"
                            class="dash-btn sm"
                            onclick={(e) => {
                              e.stopPropagation();
                              void abrirApresentacao(deck.id, true);
                            }}
                          >
                            {txt('Apresentar', 'Present')}
                          </button>
                          <button
                            type="button"
                            class="dash-btn sm"
                            onclick={(e) => {
                              e.stopPropagation();
                              dialogs?.abrirMover({ kind: 'deck', ids: [deck.id] });
                            }}
                          >
                            {txt('Mover', 'Move')}
                          </button>
                          <button
                            type="button"
                            class="dash-icon-btn"
                            title={txt('Mais ações', 'More actions')}
                            aria-label={txt(`Ações de ${deck.titulo}`, `Actions for ${deck.titulo}`)}
                            onclick={(e) => abrirMenuContexto(e, menuDaApresentacao(deck))}
                          >
                            <svg class="dash-ico" viewBox="0 0 24 24">
                              <circle cx="12" cy="5" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle
                                cx="12"
                                cy="19"
                                r="1.4"
                              />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}

          {#if recentesLimitadas}
            <div class="dash-pagination">
              <span>
                {txt(
                  `Exibindo as ${filtradas.length} mais recentes de ${apresentacoes.length}`,
                  `Showing the ${filtradas.length} most recent of ${apresentacoes.length}`,
                )}
              </span>
              <button
                type="button"
                class="dash-btn sm"
                onclick={() => workspaceState.definirVisao('all')}
              >
                {txt(`Ver todas as ${apresentacoes.length} apresentações`, `View all ${apresentacoes.length} presentations`)}
              </button>
            </div>
          {:else if workspaceState.totalPaginas > 1}
            <nav class="dash-pagination" aria-label={txt('Paginação', 'Pagination')}>
              <span class="dash-pagination-info">
                {intervaloVisivel.inicio}–{intervaloVisivel.fim}
                {txt('de', 'of')}
                {filtradas.length}
                ·
                {txt('Página', 'Page')}
                {workspaceState.pagina}
                {txt('de', 'of')}
                {workspaceState.totalPaginas}
              </span>
              <div class="dash-pagination-actions">
                <button
                  type="button"
                  class="dash-btn sm"
                  disabled={workspaceState.pagina <= 1}
                  onclick={() => {
                    workspaceState.pagina -= 1;
                  }}
                >
                  {txt('Anterior', 'Previous')}
                </button>
                <div class="dash-pagination-pages">
                  {#each paginasNavegaveis as item, idx (`${item}-${idx}`)}
                    {#if item === '…'}
                      <span class="dash-page-ellipsis" aria-hidden="true">…</span>
                    {:else}
                      <button
                        type="button"
                        class="dash-btn sm dash-page-num"
                        class:active={item === workspaceState.pagina}
                        aria-current={item === workspaceState.pagina ? 'page' : undefined}
                        aria-label={txt(`Ir para página ${item}`, `Go to page ${item}`)}
                        onclick={() => {
                          workspaceState.pagina = item;
                        }}
                      >
                        {item}
                      </button>
                    {/if}
                  {/each}
                </div>
                <button
                  type="button"
                  class="dash-btn sm"
                  disabled={workspaceState.pagina >= workspaceState.totalPaginas}
                  onclick={() => {
                    workspaceState.pagina += 1;
                  }}
                >
                  {txt('Próxima', 'Next')}
                </button>
              </div>
            </nav>
          {/if}
        {/if}
      </section>
    </main>
  </div>

  {#if ctxMenu}
    <div class="dash-ctx-menu open" role="menu" style:left={`${ctxMenu.x}px`} style:top={`${ctxMenu.y}px`}>
      {#each ctxMenu.items as item (item.id)}
        {#if item.sep}
          <div class="dash-ctx-sep" role="separator"></div>
        {:else}
          <button
            type="button"
            role="menuitem"
            class:danger={item.danger}
            onclick={(e) => {
              e.stopPropagation();
              fecharMenuContexto();
              item.action?.();
            }}
          >
            <span>{item.label}</span>
            {#if item.kbd}<span class="dash-kbd">{item.kbd}</span>{/if}
          </button>
        {/if}
      {/each}
    </div>
  {/if}

  <DashboardDialogs
    bind:this={dialogs}
    onopened={(id) => {
      retornarAoEditorAoCancelar = false;
      void abrirApresentacao(id);
    }}
    onimported={(id) => {
      retornarAoEditorAoCancelar = false;
      void abrirApresentacao(id);
    }}
    oncancelled={() => {
      if (!retornarAoEditorAoCancelar) return;
      retornarAoEditorAoCancelar = false;
      void navegacao.abrirNoEditor();
    }}
    ondeleted={(ids) => {
      for (const id of ids) {
        autossave.desvincularApresentacao(id);
        navegacao.limparUltimaApresentacao(id);
      }
      workspaceState.limparMarcadas();
      void workspaceState.carregar();
    }}
    onmutated={(msg) => {
      if (msg) workspaceState.notificar(msg);
      void workspaceState.carregar();
    }}
  />

  {#if workspaceState.aviso}
    <div class="dash-toast show" role="status">{workspaceState.aviso}</div>
  {/if}
</div>
