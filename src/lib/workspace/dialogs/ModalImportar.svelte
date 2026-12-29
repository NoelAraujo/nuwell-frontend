<script lang="ts">
  import { untrack } from 'svelte';
  import { skeleton } from '../../actions/skeleton';
  import { registrarEvento } from '../../analytics/registrar';
  import { ehArquivoCodigo } from '../../blocos/codigo/codigoExtensoes';
  import { abrir, paraNDJSON } from '../../deck/ndjson';
  import {
    ACCEPT_IMPORT_NAVEGADOR,
    importarNoNavegador,
    type ProgressoImportacaoNavegador,
  } from '../../importacao/clienteNavegador';
  import { lerProjeto, salvarProjeto } from '../../projetos/api';
  import { modoArmazenamento } from '../../projetos/modoArmazenamento.svelte';
  import { monitorFonte } from '../../projetos/monitorFonte.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { importarArquivoNoCliente, importarPacoteNuwellNoCliente } from '../backupNavegador';
  import { ACCEPT_IMPORT, ehEntradaPrincipal, nomeRelativo } from '../dashboardDialogsArquivos';
  import DashboardSelect from '../DashboardSelect.svelte';
  import { workspaceState } from '../estado.svelte';
  import { pastaDoProjeto } from '../filtros';
  import { importWorkspaceBeamer, type EstagioImportacao } from '../import';
  import BotaoFecharModal from './BotaoFecharModal.svelte';
  import {
    apresentacaoPorId,
    erroMensagemModal,
    lembrarUltimoProjeto,
    opcoesProjetosDashboard,
    projetoInicialDoDashboard,
    textoProgressoImportacao,
    validarArquivosImportacao,
  } from './comuns';

  interface Props {
    substituirId?: string;
    projetoIdInicial?: string;
    arquivosIniciais?: File[];
    busy: boolean;
    onbusy: (valor: boolean) => void;
    onfechar: (concluido?: boolean) => void;
    onimported?: (id: string) => void;
    onmutated?: (mensagem?: string) => void;
  }

  let { substituirId = '', projetoIdInicial, arquivosIniciais, busy, onbusy, onfechar, onimported, onmutated }: Props =
    $props();

  const pt = $derived(idioma.atual === 'pt-BR');
  const opcoesProjetos = $derived(opcoesProjetosDashboard());

  const alvoSubstituicao = untrack(() => (substituirId ? apresentacaoPorId(substituirId) : undefined));
  const idSubstituir = untrack(() => alvoSubstituicao?.id ?? '');

  let inputEl = $state<HTMLInputElement>();
  let files = $state<File[]>([]);
  let principal = $state('');
  let titulo = $state('');
  let projetoId = $state(
    untrack(() => {
      const id = projetoInicialDoDashboard(projetoIdInicial ?? alvoSubstituicao?.projetoId);
      lembrarUltimoProjeto(id);
      return id;
    }),
  );
  let modo = $state<'ndjson' | 'ao-vivo'>('ndjson');
  let stage = $state<EstagioImportacao | ''>('');
  let progresso = $state<ProgressoImportacaoNavegador | null>(null);
  let dragOver = $state(false);
  let erroArquivo = $state('');
  let erro = $state('');
  let abortController: AbortController | null = null;

  const pastaHerdada = $derived(
    pastaDoProjeto(
      projetoId,
      workspaceState.dados.projetos,
      workspaceState.dados.pastas,
      workspaceState.dados.pastaPadrao,
    ),
  );
  const arquivosPrincipais = $derived(files.filter(ehEntradaPrincipal));
  const ehMarkdown = $derived.by(() => {
    if (principal) return /\.(md|markdown)$/i.test(principal);
    return arquivosPrincipais.length > 0 && arquivosPrincipais.every((f) => /\.(md|markdown)$/i.test(f.name));
  });
  const opcoesPrincipal = $derived(
    arquivosPrincipais.map((file) => {
      const rel = nomeRelativo(file);
      return { value: rel, label: rel };
    }),
  );
  const somenteCodigos = $derived(files.length > 0 && files.every((file) => ehArquivoCodigo(nomeRelativo(file))));

  function definirArquivos(lista: FileList | File[] | null) {
    if (!lista) return;
    const arr = Array.from(lista);
    if (!arr.length) return;
    files = arr;
    erro = '';
    erroArquivo = validarArquivosImportacao(arr, pt);
    const principais = arr.filter(ehEntradaPrincipal);
    if (principais.length > 0) {
      const nomes = principais.map(nomeRelativo);
      if (!nomes.includes(principal)) principal = nomes[0] ?? '';
    } else {
      principal = '';
    }
  }

  $effect(() => {
    if (arquivosIniciais?.length) untrack(() => definirArquivos(arquivosIniciais));
  });

  export function cancelarEmAndamento(): boolean {
    if (busy && abortController) {
      abortController.abort();
      return true;
    }
    return false;
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    dragOver = false;
    if (busy) return;
    definirArquivos(event.dataTransfer?.files ?? null);
  }

  async function importarViaCliente(primeiro: File): Promise<boolean> {
    const nomePrimeiro = primeiro.name.toLowerCase();
    if (files.length === 1 && (nomePrimeiro.endsWith('.ndjson') || nomePrimeiro.endsWith('.json'))) {
      const resLocal = await importarArquivoNoCliente(primeiro, {
        projetoId,
        titulo: idSubstituir ? undefined : titulo.trim() || undefined,
        substituirId: idSubstituir || undefined,
      });
      await workspaceState.carregar();
      onbusy(false);
      abortController = null;
      onfechar(true);
      if (resLocal.kind === 'backup') {
        onmutated?.(
          pt
            ? `Backup importado (${resLocal.importadas} ${resLocal.importadas === 1 ? 'apresentação' : 'apresentações'})`
            : `Backup imported (${resLocal.importadas} ${resLocal.importadas === 1 ? 'presentation' : 'presentations'})`,
        );
      } else {
        onmutated?.(pt ? 'Apresentação importada' : 'Presentation imported');
        if (resLocal.id) onimported?.(resLocal.id);
      }
      return true;
    }

    if (files.length === 1 && nomePrimeiro.endsWith('.zip')) {
      const resPacote = await importarPacoteNuwellNoCliente(primeiro, {
        projetoId,
        titulo: idSubstituir ? undefined : titulo.trim() || undefined,
        substituirId: idSubstituir || undefined,
      });
      if (resPacote) {
        await workspaceState.carregar();
        onbusy(false);
        abortController = null;
        onfechar(true);
        const falhas = resPacote.assetsFalharam.length;
        onmutated?.(
          falhas
            ? pt
              ? `Apresentação importada, mas ${falhas} arquivo(s) não foram enviados.`
              : `Presentation imported, but ${falhas} file(s) failed to upload.`
            : pt
              ? 'Apresentação importada'
              : 'Presentation imported',
        );
        if (resPacote.id) onimported?.(resPacote.id);
        return true;
      }
    }
    return false;
  }

  async function enviar(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    if (!files.length) {
      erro = pt ? 'Selecione ou arraste os arquivos para importar.' : 'Select or drop files to import.';
      return;
    }
    if (erroArquivo) {
      erro = erroArquivo;
      return;
    }
    if (!projetoId) {
      erro = pt ? 'Escolha um projeto de destino.' : 'Choose a destination project.';
      return;
    }

    const primeiro = files[0];
    if (primeiro?.name) registrarEvento('import', { arquivo: primeiro.name });

    onbusy(true);
    erro = '';
    stage = 'prepare';
    progresso = null;
    abortController = new AbortController();
    try {
      if (primeiro && (await importarViaCliente(primeiro))) return;

      if (modoArmazenamento.ehNavegador) {
        const resLocal = await importarNoNavegador({
          arquivos: files,
          devolverTextoComImagens: false,
          principal: arquivosPrincipais.length > 1 ? principal || undefined : undefined,
          projetoId,
          pastaId: pastaHerdada?.id,
          titulo: idSubstituir ? undefined : titulo.trim() || undefined,
          substituirId: idSubstituir || undefined,
          onprogress: (s) => {
            stage = s;
            if (s !== 'prepare') progresso = null;
          },
          onprogresso: (p) => {
            progresso = p;
            stage = p.estagio;
          },
          signal: abortController.signal,
        });
        await workspaceState.carregar();
        onbusy(false);
        abortController = null;
        onfechar(true);
        onmutated?.(
          resLocal.diagnosticos.length
            ? pt
              ? `Importação concluída com ${resLocal.diagnosticos.length} aviso(s).`
              : `Import complete with ${resLocal.diagnosticos.length} warning(s).`
            : pt
              ? 'Importação concluída.'
              : 'Import complete.',
        );
        onimported?.(resLocal.id);
        return;
      }

      const usarModoAoVivo = modo === 'ao-vivo' && !ehMarkdown;
      const res = await importWorkspaceBeamer({
        files,
        principal: arquivosPrincipais.length > 1 ? principal || undefined : undefined,
        projetoId,
        pastaId: pastaHerdada?.id,
        titulo: idSubstituir ? undefined : titulo.trim() || undefined,
        substituirId: idSubstituir || undefined,
        preservarOrigem: usarModoAoVivo,
        onprogress: (s) => {
          stage = s;
        },
        signal: abortController.signal,
      });
      const tituloPersonalizado = !idSubstituir ? titulo.trim() : '';
      if (tituloPersonalizado && res.id) {
        const disk = await lerProjeto(res.id).catch(() => null);
        if (disk) {
          const parsed = abrir(disk.texto);
          if (parsed.ok) {
            parsed.deck.titulo = tituloPersonalizado;
            await salvarProjeto(res.id, paraNDJSON(parsed.deck), disk.revisao).catch(() => {
              // título customizado é opcional; mantém deck importado
            });
          }
        }
      }
      if (usarModoAoVivo) {
        await monitorFonte
          .ativar(res.id, {
            ...(arquivosPrincipais.length > 1 && principal ? { principal } : {}),
          })
          .catch(() => {
            // Se era um .zip contendo Markdown, abre normalmente como projeto editável NDJSON.
          });
      }
      await workspaceState.carregar();
      onbusy(false);
      abortController = null;
      onfechar(true);
      onmutated?.(pt ? 'Importação concluída.' : 'Import complete.');
      onimported?.(res.id);
    } catch (err) {
      erro =
        err instanceof DOMException && err.name === 'AbortError'
          ? pt
            ? 'Importação cancelada.'
            : 'Import cancelled.'
          : erroMensagemModal(err, pt);
    } finally {
      onbusy(false);
      abortController = null;
      stage = '';
      progresso = null;
    }
  }
</script>

<form onsubmit={enviar}>
  <header class="dash-modal-head">
    <h2>
      {idSubstituir
        ? pt
          ? 'Substituir slides por arquivo'
          : 'Replace slides from file'
        : pt
          ? 'Importar apresentação'
          : 'Import presentation'}
    </h2>
    <BotaoFecharModal disabled={false} onclick={() => onfechar()} />
  </header>

  <div class="dash-modal-body">
    {#if idSubstituir}
      {@const alvo = apresentacaoPorId(idSubstituir)}
      <p class="dash-modal-note">
        {pt
          ? `Os slides de "${alvo?.titulo ?? idSubstituir}" serão substituídos pelo conteúdo importado`
          : `Slides in "${alvo?.titulo ?? idSubstituir}" will be replaced with the imported content`}
      </p>
    {/if}

    <input
      bind:this={inputEl}
      class="dash-sr-only"
      type="file"
      multiple
      accept={modoArmazenamento.ehNavegador ? ACCEPT_IMPORT_NAVEGADOR : ACCEPT_IMPORT}
      onchange={(e) => {
        definirArquivos(e.currentTarget.files);
        e.currentTarget.value = '';
      }}
    />

    <div
      class="dash-dropzone"
      class:dragging={dragOver}
      role="button"
      tabindex="0"
      aria-label={pt ? 'Selecionar ou arrastar arquivos para importar' : 'Select or drop files to import'}
      ondragover={(e) => {
        e.preventDefault();
        dragOver = true;
      }}
      ondragleave={() => {
        dragOver = false;
      }}
      ondrop={handleDrop}
      onclick={() => {
        if (!busy) inputEl?.click();
      }}
      onkeydown={(e) => {
        if (!busy && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          inputEl?.click();
        }
      }}
    >
      {#if files.length === 0}
        <strong>{pt ? 'Arraste arquivos aqui ou clique para escolher' : 'Drop files here or click to browse'}</strong>
        <small>
          {pt
            ? 'Aceita .ndjson, .json (backup), .tex, .md, .pptx, .odp, .ipynb, .reveal.html, .org, código, imagens e .zip'
            : 'Accepts .ndjson, .json (backup), .tex, .md, .pptx, .odp, .ipynb, .reveal.html, .org, code, images, and .zip'}
        </small>
      {:else}
        <strong>
          {files.length === 1
            ? files[0]!.name
            : pt
              ? `${files.length} arquivos selecionados`
              : `${files.length} files selected`}
        </strong>
        <small>{pt ? 'Clique ou arraste novamente para trocar os arquivos' : 'Click or drop again to change files'}</small>
      {/if}
    </div>

    {#if arquivosPrincipais.length > 1}
      <div class="dash-field">
        <span class="dash-field-label">{pt ? 'Arquivo principal' : 'Main file'}</span>
        <DashboardSelect
          options={opcoesPrincipal}
          value={principal}
          variant="full"
          disabled={busy}
          ariaLabel={pt ? 'Arquivo principal para conversão' : 'Main file for conversion'}
          onchange={(val) => {
            principal = val;
          }}
        />
      </div>
    {/if}

    {#if !idSubstituir}
      <label class="dash-field">
        <span>{pt ? 'Título (opcional)' : 'Title (optional)'}</span>
        <input
          type="text"
          bind:value={titulo}
          placeholder={pt ? 'Usar o título do documento' : 'Use the document title'}
          disabled={busy}
        />
      </label>
    {/if}

    {#if !modoArmazenamento.ehNavegador && ehMarkdown}
      <p class="dash-modal-note">
        {pt
          ? 'Projetos Markdown abrem direto como apresentação editável (NDJSON), com o painel Markdown ao vivo disponível ao lado dos slides'
          : 'Markdown projects open directly as an editable presentation (NDJSON), with the live Markdown panel available alongside the slides'}
      </p>
    {:else if !modoArmazenamento.ehNavegador && somenteCodigos}
      <p class="dash-modal-note">
        {pt
          ? 'Os arquivos de código viram slides editáveis, um por arquivo, nesta mesma apresentação'
          : 'Source files become editable slides, one per file, in this same presentation'}
      </p>
    {:else if !modoArmazenamento.ehNavegador}
      <div class="dash-field">
        <span class="dash-field-label">{pt ? 'Modo de abertura' : 'Opening mode'}</span>
        <div class="dash-mode-choices" role="group" aria-label={pt ? 'Modo de abertura' : 'Opening mode'}>
          <button
            type="button"
            class="dash-mode-choice"
            class:active={modo === 'ndjson'}
            aria-pressed={modo === 'ndjson'}
            disabled={busy}
            onclick={() => {
              modo = 'ndjson';
            }}
          >
            <strong>{pt ? 'Importar para editar (NDJSON + Markdown)' : 'Import to edit (NDJSON + Markdown)'}</strong>
            <small>
              {pt
                ? 'Converte para editar blocos, estúdios, gráficos e usar o painel Markdown ao vivo'
                : 'Convert to edit blocks, studios, charts, and use the live Markdown panel'}
            </small>
          </button>
          <button
            type="button"
            class="dash-mode-choice"
            class:active={modo === 'ao-vivo'}
            aria-pressed={modo === 'ao-vivo'}
            disabled={busy}
            onclick={() => {
              modo = 'ao-vivo';
            }}
          >
            <strong>{pt ? 'Abrir LaTeX ao vivo (somente-leitura)' : 'Open Live LaTeX (read-only)'}</strong>
            <small>
              {pt
                ? 'Código LaTeX à esquerda e slides à direita (ou VS Code em origem/), sem edição direta nos slides'
                : 'LaTeX code on the left and slides on the right (or VS Code in origem/), without direct stage editing'}
            </small>
          </button>
        </div>
      </div>
    {/if}

    <div class="dash-field">
      <span class="dash-field-label">{pt ? 'Projeto de destino' : 'Destination project'}</span>
      <DashboardSelect
        options={opcoesProjetos}
        value={projetoId}
        variant="full"
        disabled={busy}
        ariaLabel={pt ? 'Projeto de destino' : 'Destination project'}
        onchange={(val) => {
          projetoId = val;
          lembrarUltimoProjeto(val);
        }}
      />
      {#if pastaHerdada}
        <div class="dash-path-preview" title={pastaHerdada.caminho}>
          <strong>{pastaHerdada.nome}</strong>
          <code>{pastaHerdada.caminho}</code>
        </div>
      {/if}
    </div>

    {#if erroArquivo}
      <p class="dash-modal-error" role="alert">{erroArquivo}</p>
    {/if}

    {#if busy}
      <div class="dash-import-progress" role="status">
        {#if progresso?.porcentagem !== undefined && stage === 'prepare'}
          <div
            class="dash-import-bar"
            role="progressbar"
            aria-label={pt ? 'Progresso da importação' : 'Import progress'}
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow={Math.round(progresso.porcentagem)}
          >
            <span style:width={`${Math.min(100, Math.max(0, progresso.porcentagem))}%`}></span>
          </div>
        {:else}
          <div class="dash-import-bar indeterminate" use:skeleton={true}></div>
        {/if}
        <span>{textoProgressoImportacao(stage, progresso, pt)}</span>
        {#if progresso?.detalhe}
          <small class="dash-import-detail">{progresso.detalhe}</small>
        {/if}
      </div>
    {/if}

    {#if erro}
      <p class="dash-modal-error" role="alert">{erro}</p>
    {/if}
  </div>

  <footer class="dash-modal-foot">
    <button type="button" class="dash-btn" onclick={() => onfechar()}>
      {busy ? (pt ? 'Cancelar importação' : 'Cancel import') : pt ? 'Cancelar' : 'Cancel'}
    </button>
    <button
      type="submit"
      class="dash-btn dash-btn-primary"
      disabled={busy || files.length === 0 || Boolean(erroArquivo)}
    >
      {busy ? (pt ? 'Importando…' : 'Importing…') : pt ? 'Importar' : 'Import'}
    </button>
  </footer>
</form>
