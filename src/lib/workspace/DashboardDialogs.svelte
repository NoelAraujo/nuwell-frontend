<script lang="ts">
  import { tick } from 'svelte';
  import { skeleton } from '../actions/skeleton';
  import { abrir, paraNDJSON, type Deck } from '../deck/ndjson';
  import { lerProjeto, salvarProjeto } from '../projetos/api';
  import { modoArmazenamento } from '../projetos/modoArmazenamento.svelte';
  import { monitorFonte } from '../projetos/monitorFonte.svelte';
  import { idioma } from '../state/idioma.svelte';
  import { pickWorkspaceDirectory } from './api';
  import { importarArquivoNoCliente, importarPacoteNuwellNoCliente } from './backupNavegador';
  import DashboardSelect from './DashboardSelect.svelte';
  import { workspaceState } from './estado.svelte';
  import { pastaDoProjeto } from './filtros';
  import { importWorkspaceBeamer, type EstagioImportacao } from './import';
  import {
    ACCEPT_IMPORT_NAVEGADOR,
    EXTENSOES_IMPORTACAO_NAVEGADOR,
    importarNoNavegador,
    type ProgressoImportacaoNavegador,
  } from '../importacao/clienteNavegador';
  import { LIMITE_IMPORTACAO } from '../importacao/pacote';
  import { registrarEvento } from '../analytics/registrar';
  import { armazenamentoLocal } from '../windows/armazenamento';
  import { ACCEPT_IMPORT, ehEntradaPrincipal, nomeRelativo } from './dashboardDialogsArquivos';
  import { ehArquivoCodigo } from '../blocos/codigo/codigoExtensoes';
  import ImportarCodigoLoteDialog from '../components/ImportarCodigoLoteDialog.svelte';
  import type ImportarCodigoLoteDialogComponent from '../components/ImportarCodigoLoteDialog.svelte';
  import type { ModalKind, Props } from './dashboardDialogsTipos';

  let { onopened, onimported, ondeleted, onmutated, oncancelled }: Props = $props();

  // O dashboard é o único consumidor: as listas vêm sempre do estado compartilhado.
  const listaProjetos = $derived(workspaceState.dados.projetos);
  const listaApresentacoes = $derived(workspaceState.dados.apresentacoes);
  const listaPastas = $derived(workspaceState.dados.pastas);
  const idPastaPadrao = $derived(workspaceState.dados.pastaPadrao);
  const pt = $derived(idioma.atual === 'pt-BR');

  let dialogEl = $state<HTMLDialogElement>();
  let importInputEl = $state<HTMLInputElement>();
  const armazenamento = armazenamentoLocal();
  const CHAVE_ULTIMO_PROJETO = 'nuwell-dashboard:ultimo-projeto';

  let modalKind = $state<ModalKind | null>(null);
  let busy = $state(false);
  let erro = $state('');

  // --- Nova apresentação ---
  let novaOrigem = $state<'blank' | 'copy' | 'codigo'>('blank');
  let novaCopiarDeId = $state('');
  let novaTitulo = $state('');
  let novaTituloEditado = $state(false);
  let novaProjetoId = $state('');
  let novaAutor = $state('');
  let novaInstituicao = $state('');
  let novaAssunto = $state('');
  let metaToken = 0;

  // --- Importar ---
  let importFiles = $state<File[]>([]);
  let importPrincipal = $state('');
  let importTitulo = $state('');
  let importProjetoId = $state('');
  let importSubstituirId = $state('');
  let importModo = $state<'ndjson' | 'ao-vivo'>('ndjson');
  let importStage = $state<EstagioImportacao | ''>('');
  let importProgresso = $state<ProgressoImportacaoNavegador | null>(null);
  let importDragOver = $state(false);
  let importErroArquivo = $state('');
  let importAbort: AbortController | null = null;
  let codigoLote = $state<ImportarCodigoLoteDialogComponent>();

  // --- Mover ---
  let moverAlvo = $state<{ kind: 'deck' | 'bulk' | 'project'; ids: string[] } | null>(null);
  let moverProjetoId = $state('');
  let moverPastaId = $state('');

  // --- Renomear ---
  let renomearAlvo = $state<{ kind: 'deck' | 'project'; id: string } | null>(null);
  let renomearValor = $state('');

  // --- Excluir ---
  let excluirAlvo = $state<{ kind: 'deck' | 'bulk' | 'project'; ids: string[] } | null>(null);
  let excluirModoProjeto = $state<'move' | 'delete'>('move');
  let excluirDestinoProjetoId = $state('');

  // --- Nova pasta ---
  let pastaNome = $state('');
  let pastaCaminho = $state('');
  let pastaDefinirPadrao = $state(false);

  const projetoPorId = (id: string) => listaProjetos.find((p) => p.id === id);
  const apresentacaoPorId = (id: string) => listaApresentacoes.find((a) => a.id === id);
  const pastaPorId = (id: string) => listaPastas.find((f) => f.id === id);

  const opcoesProjetos = $derived(
    listaProjetos.map((p) => ({
      value: p.id,
      label: p.nome,
      hint: pastaDoProjeto(p.id, listaProjetos, listaPastas, idPastaPadrao)?.nome,
    })),
  );

  const opcoesPastas = $derived(
    listaPastas.map((f) => ({
      value: f.id,
      label: f.nome,
      hint: f.caminho,
    })),
  );

  const opcoesApresentacoes = $derived(
    listaApresentacoes.map((a) => ({
      value: a.id,
      label: a.titulo,
      hint: projetoPorId(a.projetoId)?.nome,
    })),
  );

  const pastaHerdadaNova = $derived(pastaDoProjeto(novaProjetoId, listaProjetos, listaPastas, idPastaPadrao));

  const pastaHerdadaImport = $derived(pastaDoProjeto(importProjetoId, listaProjetos, listaPastas, idPastaPadrao));

  const pastaHerdadaMover = $derived(
    moverAlvo?.kind === 'project'
      ? pastaPorId(moverPastaId)
      : pastaDoProjeto(moverProjetoId, listaProjetos, listaPastas, idPastaPadrao),
  );

  const arquivosPrincipaisImport = $derived(importFiles.filter(ehEntradaPrincipal));
  const ehImportacaoMarkdown = $derived.by(() => {
    if (importPrincipal) return /\.(md|markdown)$/i.test(importPrincipal);
    return (
      arquivosPrincipaisImport.length > 0 && arquivosPrincipaisImport.every((f) => /\.(md|markdown)$/i.test(f.name))
    );
  });
  const opcoesPrincipalImport = $derived(
    arquivosPrincipaisImport.map((file) => {
      const rel = nomeRelativo(file);
      return { value: rel, label: rel };
    }),
  );

  /** Só códigos-fonte na seleção: o modo de abertura LaTeX/NDJSON não faz sentido. */
  const somenteCodigosImport = $derived(
    importFiles.length > 0 && importFiles.every((file) => ehArquivoCodigo(nomeRelativo(file))),
  );

  const filhasDoProjetoExcluir = $derived(
    excluirAlvo?.kind === 'project' && excluirAlvo.ids[0]
      ? listaApresentacoes.filter((a) => a.projetoId === excluirAlvo!.ids[0])
      : [],
  );

  const outrosProjetosExcluir = $derived(
    excluirAlvo?.kind === 'project' && excluirAlvo.ids[0]
      ? listaProjetos
          .filter((p) => p.id !== excluirAlvo!.ids[0])
          .map((p) => ({
            value: p.id,
            label: p.nome,
            hint: pastaDoProjeto(p.id, listaProjetos, listaPastas, idPastaPadrao)?.nome,
          }))
      : [],
  );

  function projetoDaVisao(): string {
    const visao = workspaceState.visao;
    if (!visao.startsWith('project:')) return '';
    const id = visao.slice('project:'.length);
    return projetoPorId(id) ? id : '';
  }

  function lembrarProjeto(id: string) {
    if (projetoPorId(id)) armazenamento.gravar(CHAVE_ULTIMO_PROJETO, id);
  }

  function projetoInicial(preferido?: string): string {
    if (preferido && projetoPorId(preferido)) return preferido;
    const daVisao = projetoDaVisao();
    if (daVisao) return daVisao;
    const ultimo = armazenamento.ler(CHAVE_ULTIMO_PROJETO);
    if (ultimo && projetoPorId(ultimo)) return ultimo;
    return listaProjetos[0]?.id ?? '';
  }

  async function mostrarModal(kind: ModalKind) {
    modalKind = kind;
    erro = '';
    busy = false;
    await tick();
    if (dialogEl && !dialogEl.open) {
      dialogEl.showModal();
    }
    await tick();
    const campo = dialogEl?.querySelector<HTMLElement>(
      'input:not([type="file"]):not(:disabled), button.dash-mode-choice:not(:disabled), button.dash-select:not(:disabled), .dash-modal-foot button:not(:disabled)',
    );
    campo?.focus({ preventScroll: true });
  }

  export function fechar(concluido: unknown = false) {
    if (busy) {
      if (modalKind === 'importar' && importAbort) {
        importAbort.abort();
      }
      return;
    }
    const haviaModal = modalKind !== null;
    metaToken++;
    modalKind = null;
    erro = '';
    if (dialogEl?.open) dialogEl.close();
    if (haviaModal && concluido !== true) oncancelled?.();
  }

  function handleCancel(event: Event) {
    event.preventDefault();
    fechar();
  }

  function handleBackdropClick(event: MouseEvent) {
    if (event.target === dialogEl && !busy) {
      fechar();
    }
  }

  function tituloAutomaticoEmBranco(): string {
    const base = pt ? 'Apresentação sem título' : 'Untitled presentation';
    const usados = new Set(listaApresentacoes.map((a) => a.titulo.trim().toLowerCase()));
    if (!usados.has(base.toLowerCase())) return base;
    let n = 2;
    while (usados.has(`${base} ${n}`.toLowerCase())) n++;
    return `${base} ${n}`;
  }

  function carregarMetadadosOrigem(id: string) {
    const token = ++metaToken;
    const orig = apresentacaoPorId(id);
    if (orig && !novaTituloEditado) {
      novaTitulo = pt ? `${orig.titulo} (cópia)` : `${orig.titulo} (copy)`;
    }
    if (!id) return;
    void lerProjeto(id)
      .then((disk) => {
        if (token !== metaToken || !disk) return;
        const parsed = abrir(disk.texto);
        if (!parsed.ok) return;
        novaAutor = parsed.deck.metadados?.autor ?? '';
        novaInstituicao = parsed.deck.metadados?.instituicao ?? '';
        novaAssunto = parsed.deck.metadados?.assunto ?? '';
      })
      .catch(() => {});
  }

  export function abrirNova(opcoes?: { projetoId?: string; copiarDeId?: string }) {
    const origem = opcoes?.copiarDeId ? apresentacaoPorId(opcoes.copiarDeId) : undefined;
    novaOrigem = origem ? 'copy' : 'blank';
    novaCopiarDeId = origem?.id ?? listaApresentacoes[0]?.id ?? '';
    novaTituloEditado = false;
    novaTitulo = origem ? (pt ? `${origem.titulo} (cópia)` : `${origem.titulo} (copy)`) : tituloAutomaticoEmBranco();
    novaProjetoId = projetoInicial(opcoes?.projetoId ?? origem?.projetoId);
    lembrarProjeto(novaProjetoId);
    novaAutor = '';
    novaInstituicao = '';
    novaAssunto = '';
    if (origem) carregarMetadadosOrigem(origem.id);
    void mostrarModal('nova');
  }

  export function abrirImportar(opcoes?: { substituirId?: string; projetoId?: string; arquivos?: File[] }) {
    const alvo = opcoes?.substituirId ? apresentacaoPorId(opcoes.substituirId) : undefined;
    importFiles = [];
    importPrincipal = '';
    importTitulo = '';
    importSubstituirId = alvo?.id ?? '';
    importProjetoId = projetoInicial(opcoes?.projetoId ?? alvo?.projetoId);
    lembrarProjeto(importProjetoId);
    importStage = '';
    importProgresso = null;
    importDragOver = false;
    importErroArquivo = '';
    void mostrarModal('importar');
    if (opcoes?.arquivos?.length) definirArquivosImport(opcoes.arquivos);
  }

  export function abrirMover(alvo: { kind: 'deck' | 'bulk' | 'project'; ids: string[] }) {
    if (!alvo.ids.length) return;
    moverAlvo = alvo;
    if (alvo.kind === 'project') {
      const proj = projetoPorId(alvo.ids[0]);
      moverPastaId = proj?.pastaId || idPastaPadrao || listaPastas[0]?.id || '';
      moverProjetoId = '';
    } else {
      const first = apresentacaoPorId(alvo.ids[0]);
      moverProjetoId = projetoInicial(first?.projetoId);
      moverPastaId = '';
    }
    void mostrarModal('mover');
  }

  export function abrirRenomear(alvo: { kind: 'deck' | 'project'; id: string }) {
    renomearAlvo = alvo;
    if (alvo.kind === 'deck') {
      renomearValor = apresentacaoPorId(alvo.id)?.titulo ?? '';
    } else {
      renomearValor = projetoPorId(alvo.id)?.nome ?? '';
    }
    void mostrarModal('renomear');
  }

  export function abrirExcluir(alvo: { kind: 'deck' | 'bulk' | 'project'; ids: string[] }) {
    if (!alvo.ids.length) return;
    excluirAlvo = alvo;
    if (alvo.kind === 'project') {
      const outros = listaProjetos.filter((p) => p.id !== alvo.ids[0]);
      excluirDestinoProjetoId = outros[0]?.id ?? '';
      excluirModoProjeto = outros.length > 0 ? 'move' : 'delete';
    }
    void mostrarModal('excluir');
  }

  export function abrirNovaPasta() {
    pastaNome = '';
    pastaCaminho = '';
    pastaDefinirPadrao = false;
    void mostrarModal('pasta');
  }

  /** Terceira origem: abre a janela em lote e cria a apresentação com os slides gerados. */
  function abrirCodigoLote(arquivos?: File[]) {
    novaOrigem = 'codigo';
    erro = '';
    void codigoLote?.abrir(arquivos);
  }

  async function criarApartirDeCodigo(entrada: { titulo: string; slides: Deck['slides'] }) {
    if (!novaProjetoId) novaProjetoId = projetoInicial();
    if (!novaProjetoId) {
      return { ok: false, erro: pt ? 'Escolha um projeto.' : 'Choose a project.' };
    }
    busy = true;
    erro = '';
    try {
      const deck: Deck = { titulo: entrada.titulo, slides: entrada.slides };
      const res = await workspaceState.executar({
        acao: 'criar-apresentacao',
        titulo: entrada.titulo,
        projetoId: novaProjetoId,
        pastaId: pastaHerdadaNova?.id,
        texto: paraNDJSON(deck),
      });
      if (!res.ok) return { ok: false, erro: res.erro };
      busy = false;
      fechar(true);
      onmutated?.(pt ? 'Apresentação criada a partir de códigos-fonte.' : 'Presentation created from source code.');
      if (res.id) onopened?.(res.id);
      return { ok: true };
    } catch (err) {
      return { ok: false, erro: erroMensagem(err) };
    } finally {
      busy = false;
    }
  }

  function definirOrigemNova(modo: 'blank' | 'copy') {
    novaOrigem = modo;
    erro = '';
    if (modo === 'copy') {
      if (!novaCopiarDeId && listaApresentacoes[0]) {
        novaCopiarDeId = listaApresentacoes[0].id;
      }
      if (novaCopiarDeId) carregarMetadadosOrigem(novaCopiarDeId);
    } else if (!novaTituloEditado) {
      novaTitulo = tituloAutomaticoEmBranco();
    }
  }

  function formatarTamano(bytes: number): string {
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function extensaoDe(nome: string): string {
    const minusculo = nome.toLowerCase();
    const ponto = minusculo.lastIndexOf('.');
    return ponto >= 0 ? minusculo.slice(ponto) : '';
  }

  function definirArquivosImport(files: FileList | File[] | null) {
    if (!files) return;
    const arr = Array.from(files);
    if (!arr.length) return;
    importFiles = arr;
    erro = '';
    const aceitas = new Set<string>([
      ...EXTENSOES_IMPORTACAO_NAVEGADOR,
      ...ACCEPT_IMPORT.split(',')
        .map((ext) => ext.trim().toLowerCase())
        .filter(Boolean),
    ]);
    const recusados = arr.filter((arquivo) => !aceitas.has(extensaoDe(arquivo.name)));
    const grandes = arr.filter((arquivo) => arquivo.size > LIMITE_IMPORTACAO);
    const total = arr.reduce((soma, arquivo) => soma + arquivo.size, 0);
    // Arquivos de apoio (um .csv ao lado do .tex) seguem junto sem atrapalhar: só recusa quando
    // NENHUM arquivo escolhido é de um formato que o importador lê.
    if (recusados.length === arr.length) {
      const nomes = recusados.map((arquivo) => arquivo.name).join(', ');
      importErroArquivo = pt
        ? `${recusados.length === 1 ? 'Este arquivo não é aceito' : 'Estes arquivos não são aceitos'}: ${nomes}`
        : `${recusados.length === 1 ? 'This file is not accepted' : 'These files are not accepted'}: ${nomes}`;
    } else if (grandes.length) {
      const nome = grandes[0]?.name ?? '';
      const tamanho = formatarTamano(grandes[0]?.size ?? 0);
      importErroArquivo = pt
        ? `${nome} tem ${tamanho}; o limite é ${formatarTamano(LIMITE_IMPORTACAO)}.`
        : `${nome} is ${tamanho}; the limit is ${formatarTamano(LIMITE_IMPORTACAO)}.`;
    } else if (total > LIMITE_IMPORTACAO) {
      importErroArquivo = pt
        ? `Os arquivos somam ${formatarTamano(total)}; o limite é ${formatarTamano(LIMITE_IMPORTACAO)}.`
        : `The files total ${formatarTamano(total)}; the limit is ${formatarTamano(LIMITE_IMPORTACAO)}.`;
    } else {
      importErroArquivo = '';
    }
    const principais = arr.filter(ehEntradaPrincipal);
    if (principais.length > 0) {
      const nomes = principais.map(nomeRelativo);
      if (!nomes.includes(importPrincipal)) {
        importPrincipal = nomes[0] ?? '';
      }
    } else {
      importPrincipal = '';
    }
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    importDragOver = false;
    if (busy) return;
    definirArquivosImport(event.dataTransfer?.files ?? null);
  }

  function erroMensagem(err: unknown): string {
    return err instanceof Error
      ? err.message
      : pt
        ? 'A operação não foi concluída. Tente novamente.'
        : 'The operation could not be completed. Try again.';
  }

  async function gravarMetadados(id: string) {
    if (!novaAutor.trim() && !novaInstituicao.trim() && !novaAssunto.trim()) return;
    const disk = await lerProjeto(id);
    if (!disk) return;
    const parsed = abrir(disk.texto);
    if (!parsed.ok) return;
    parsed.deck.metadados = {
      ...parsed.deck.metadados,
      ...(novaAutor.trim() && { autor: novaAutor.trim() }),
      ...(novaInstituicao.trim() && { instituicao: novaInstituicao.trim() }),
      ...(novaAssunto.trim() && { assunto: novaAssunto.trim() }),
    };
    const saved = await salvarProjeto(id, paraNDJSON(parsed.deck), disk.revisao);
    if (!saved.ok) {
      throw new Error(saved.erro);
    }
  }

  async function enviarNova(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    if (novaOrigem === 'codigo') {
      abrirCodigoLote();
      return;
    }
    const titulo = novaTitulo.trim();
    if (!titulo) {
      erro = pt ? 'Informe um título para a apresentação.' : 'Enter a presentation title.';
      return;
    }
    if (!novaProjetoId) {
      erro = pt ? 'Escolha um projeto.' : 'Choose a project.';
      return;
    }
    if (novaOrigem === 'copy' && !novaCopiarDeId) {
      erro = pt ? 'Escolha qual apresentação copiar.' : 'Choose a presentation to copy.';
      return;
    }

    busy = true;
    erro = '';
    try {
      const res = await workspaceState.executar({
        acao: 'criar-apresentacao',
        titulo,
        projetoId: novaProjetoId,
        pastaId: pastaHerdadaNova?.id,
        ...(novaOrigem === 'copy' && novaCopiarDeId ? { origemId: novaCopiarDeId } : {}),
      });
      if (!res.ok) {
        erro = res.erro;
        return;
      }
      if (res.id) {
        await gravarMetadados(res.id);
      }
      busy = false;
      fechar(true);
      onmutated?.(pt ? 'Apresentação criada.' : 'Presentation created.');
      if (res.id) onopened?.(res.id);
    } catch (err) {
      erro = erroMensagem(err);
    } finally {
      busy = false;
    }
  }

  async function enviarImportar(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    if (!importFiles.length) {
      erro = pt ? 'Selecione ou arraste os arquivos para importar.' : 'Select or drop files to import.';
      return;
    }
    if (importErroArquivo) {
      erro = importErroArquivo;
      return;
    }
    if (!importProjetoId) {
      erro = pt ? 'Escolha um projeto de destino.' : 'Choose a destination project.';
      return;
    }

    // Métrica anônima: qual formato o professor trouxe (legado disparava ao
    // entrar no builder, cobrindo seletor e arrastar-soltar).
    const nomeImportado = importFiles[0]?.name;
    if (nomeImportado) registrarEvento('import', { arquivo: nomeImportado });

    busy = true;
    erro = '';
    importStage = 'prepare';
    importProgresso = null;
    importAbort = new AbortController();
    try {
      const primeiro = importFiles[0];
      const nomePrimeiro = primeiro?.name.toLowerCase() ?? '';
      const ehArquivoCliente =
        importFiles.length === 1 && (nomePrimeiro.endsWith('.ndjson') || nomePrimeiro.endsWith('.json'));

      if (ehArquivoCliente && primeiro) {
        const resLocal = await importarArquivoNoCliente(primeiro, {
          projetoId: importProjetoId,
          titulo: importSubstituirId ? undefined : importTitulo.trim() || undefined,
          substituirId: importSubstituirId || undefined,
        });
        await workspaceState.carregar();
        busy = false;
        importAbort = null;
        fechar(true);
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
        return;
      }

      if (importFiles.length === 1 && nomePrimeiro.endsWith('.zip') && primeiro) {
        const resPacote = await importarPacoteNuwellNoCliente(primeiro, {
          projetoId: importProjetoId,
          titulo: importSubstituirId ? undefined : importTitulo.trim() || undefined,
          substituirId: importSubstituirId || undefined,
        });
        if (resPacote) {
          await workspaceState.carregar();
          busy = false;
          importAbort = null;
          fechar(true);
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
          return;
        }
      }

      if (modoArmazenamento.ehNavegador) {
        const resLocal = await importarNoNavegador({
          arquivos: importFiles,
          devolverTextoComImagens: false,
          principal: arquivosPrincipaisImport.length > 1 ? importPrincipal || undefined : undefined,
          projetoId: importProjetoId,
          pastaId: pastaHerdadaImport?.id,
          titulo: importSubstituirId ? undefined : importTitulo.trim() || undefined,
          substituirId: importSubstituirId || undefined,
          onprogress: (stage) => {
            importStage = stage;
            if (stage !== 'prepare') importProgresso = null;
          },
          onprogresso: (progresso) => {
            importProgresso = progresso;
            importStage = progresso.estagio;
          },
          signal: importAbort.signal,
        });
        await workspaceState.carregar();
        busy = false;
        importAbort = null;
        fechar(true);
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

      const usarModoAoVivo = importModo === 'ao-vivo' && !ehImportacaoMarkdown;
      const res = await importWorkspaceBeamer({
        files: importFiles,
        principal: arquivosPrincipaisImport.length > 1 ? importPrincipal || undefined : undefined,
        projetoId: importProjetoId,
        pastaId: pastaHerdadaImport?.id,
        titulo: importSubstituirId ? undefined : importTitulo.trim() || undefined,
        substituirId: importSubstituirId || undefined,
        preservarOrigem: usarModoAoVivo,
        onprogress: (stage) => {
          importStage = stage;
        },
        signal: importAbort.signal,
      });
      const tituloPersonalizado = !importSubstituirId ? importTitulo.trim() : '';
      if (tituloPersonalizado && res.id) {
        const disk = await lerProjeto(res.id).catch(() => null);
        if (disk) {
          const parsed = abrir(disk.texto);
          if (parsed.ok) {
            parsed.deck.titulo = tituloPersonalizado;
            await salvarProjeto(res.id, paraNDJSON(parsed.deck), disk.revisao).catch(() => {});
          }
        }
      }
      if (usarModoAoVivo) {
        await monitorFonte
          .ativar(res.id, {
            ...(arquivosPrincipaisImport.length > 1 && importPrincipal ? { principal: importPrincipal } : {}),
          })
          .catch(() => {
            // Se era um .zip contendo Markdown, abre normalmente como projeto editável NDJSON.
          });
      }
      await workspaceState.carregar();
      busy = false;
      importAbort = null;
      fechar(true);
      onmutated?.(pt ? 'Importação concluída.' : 'Import complete.');
      onimported?.(res.id);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        erro = pt ? 'Importação cancelada.' : 'Import cancelled.';
      } else {
        erro = erroMensagem(err);
      }
    } finally {
      busy = false;
      importAbort = null;
      importStage = '';
      importProgresso = null;
    }
  }

  async function enviarMover(event: SubmitEvent) {
    event.preventDefault();
    if (busy || !moverAlvo) return;

    busy = true;
    erro = '';
    try {
      if (moverAlvo.kind === 'project') {
        const id = moverAlvo.ids[0];
        if (!id || !moverPastaId) {
          erro = pt ? 'Escolha uma pasta de armazenamento.' : 'Choose a storage folder.';
          return;
        }
        const res = await workspaceState.executar({
          acao: 'mover-projeto',
          id,
          pastaId: moverPastaId,
        });
        if (!res.ok) {
          erro = res.erro;
          return;
        }
      } else {
        const destino = projetoPorId(moverProjetoId);
        if (!destino) {
          erro = pt ? 'Escolha um projeto de destino.' : 'Choose a destination project.';
          return;
        }
        for (const id of moverAlvo.ids) {
          const res = await workspaceState.executar({
            acao: 'mover-apresentacao',
            id,
            projetoId: destino.id,
            pastaId: destino.pastaId,
          });
          if (!res.ok) {
            erro = res.erro;
            return;
          }
        }
      }
      busy = false;
      fechar();
      onmutated?.(pt ? 'Movido com sucesso.' : 'Moved successfully.');
    } catch (err) {
      erro = erroMensagem(err);
    } finally {
      busy = false;
    }
  }

  async function enviarRenomear(event: SubmitEvent) {
    event.preventDefault();
    if (busy || !renomearAlvo) return;
    const novo = renomearValor.trim();
    if (!novo) {
      erro = pt ? 'Informe o novo nome.' : 'Enter the new name.';
      return;
    }

    busy = true;
    erro = '';
    try {
      const res =
        renomearAlvo.kind === 'deck'
          ? await workspaceState.executar({
              acao: 'renomear-apresentacao',
              id: renomearAlvo.id,
              titulo: novo,
            })
          : await workspaceState.executar({
              acao: 'renomear-projeto',
              id: renomearAlvo.id,
              nome: novo,
            });
      if (!res.ok) {
        erro = res.erro;
        return;
      }
      busy = false;
      fechar();
      onmutated?.(pt ? 'Renomeado com sucesso.' : 'Renamed successfully.');
    } catch (err) {
      erro = erroMensagem(err);
    } finally {
      busy = false;
    }
  }

  async function enviarExcluir(event: SubmitEvent) {
    event.preventDefault();
    if (busy || !excluirAlvo) return;

    busy = true;
    erro = '';
    try {
      if (excluirAlvo.kind === 'project') {
        const projectId = excluirAlvo.ids[0];
        if (!projectId) return;
        const filhas = [...filhasDoProjetoExcluir];
        const removidas: string[] = [];

        if (filhas.length > 0) {
          if (excluirModoProjeto === 'move') {
            const destino = projetoPorId(excluirDestinoProjetoId);
            if (!destino) {
              erro = pt ? 'Escolha um projeto de destino.' : 'Choose a destination project.';
              return;
            }
            for (const deck of filhas) {
              const moved = await workspaceState.executar({
                acao: 'mover-apresentacao',
                id: deck.id,
                projetoId: destino.id,
                pastaId: destino.pastaId,
              });
              if (!moved.ok) {
                erro = moved.erro;
                return;
              }
            }
          } else {
            for (const deck of filhas) {
              const del = await workspaceState.executar({
                acao: 'excluir-apresentacao',
                id: deck.id,
              });
              if (!del.ok) {
                erro = del.erro;
                return;
              }
              removidas.push(deck.id);
            }
          }
        }

        const res = await workspaceState.executar({ acao: 'excluir-projeto', id: projectId });
        if (!res.ok) {
          erro = res.erro;
          return;
        }
        busy = false;
        fechar();
        if (removidas.length) ondeleted?.(removidas);
        onmutated?.(pt ? 'Projeto excluído.' : 'Project deleted.');
      } else {
        const ids = [...excluirAlvo.ids];
        for (const id of ids) {
          const res = await workspaceState.executar({ acao: 'excluir-apresentacao', id });
          if (!res.ok) {
            erro = res.erro;
            return;
          }
        }
        busy = false;
        fechar();
        ondeleted?.(ids);
        onmutated?.(
          ids.length > 1
            ? pt
              ? `${ids.length} apresentações excluídas.`
              : `${ids.length} presentations deleted.`
            : pt
              ? 'Apresentação excluída.'
              : 'Presentation deleted.',
        );
      }
    } catch (err) {
      erro = erroMensagem(err);
    } finally {
      busy = false;
    }
  }

  async function escolherDiretorio() {
    if (busy) return;
    erro = '';
    try {
      const caminho = await pickWorkspaceDirectory();
      if (caminho) {
        pastaCaminho = caminho;
        if (!pastaNome.trim()) {
          const partes = caminho.split(/[/\\]+/).filter(Boolean);
          pastaNome = partes[partes.length - 1] ?? '';
        }
      }
    } catch (err) {
      erro = erroMensagem(err);
    }
  }

  async function enviarPasta(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    const nome = pastaNome.trim();
    const caminho = pastaCaminho.trim();
    if (!nome || !caminho) {
      erro = pt ? 'Informe o nome e o caminho da pasta.' : 'Enter the folder name and path.';
      return;
    }

    busy = true;
    erro = '';
    try {
      const res = await workspaceState.executar({
        acao: 'adicionar-pasta',
        nome,
        caminho,
      });
      if (!res.ok) {
        erro = res.erro;
        return;
      }
      if (pastaDefinirPadrao && res.id) {
        const def = await workspaceState.executar({ acao: 'pasta-padrao', id: res.id });
        if (!def.ok) {
          erro = def.erro;
          return;
        }
      }
      busy = false;
      fechar();
      onmutated?.(pt ? 'Pasta adicionada.' : 'Folder added.');
    } catch (err) {
      erro = erroMensagem(err);
    } finally {
      busy = false;
    }
  }

  function textoEstagioImport(stage: EstagioImportacao | ''): string {
    if (stage === 'prepare') return pt ? 'Convertendo arquivos…' : 'Converting files…';
    if (stage === 'commit') return pt ? 'Salvando apresentação…' : 'Saving presentation…';
    if (stage === 'adopt') return pt ? 'Vinculando ao projeto…' : 'Linking to project…';
    return pt ? 'Importando…' : 'Importing…';
  }

  function textoProgressoImport(stage: EstagioImportacao | ''): string {
    if (stage !== 'prepare' || !importProgresso || importProgresso.estagio !== 'prepare') {
      return textoEstagioImport(stage);
    }
    const porcentagem = importProgresso.porcentagem === undefined ? '' : ` ${Math.round(importProgresso.porcentagem)}%`;
    if (importProgresso.fase === 'lendo') return pt ? `Lendo arquivos…${porcentagem}` : `Reading files…${porcentagem}`;
    if (importProgresso.fase === 'descompactando') {
      return pt ? `Descompactando pacote…${porcentagem}` : `Extracting package…${porcentagem}`;
    }
    if (importProgresso.fase === 'validando') {
      return pt ? `Validando arquivos…${porcentagem}` : `Validating files…${porcentagem}`;
    }
    if (importProgresso.fase === 'assets') {
      return pt ? `Preparando imagens…${porcentagem}` : `Preparing images…${porcentagem}`;
    }
    return pt ? `Convertendo apresentação…${porcentagem}` : `Converting presentation…${porcentagem}`;
  }
</script>

{#snippet botaoFechar(desabilitado: boolean)}
  <button
    type="button"
    class="dash-icon-btn"
    onclick={fechar}
    disabled={desabilitado}
    aria-label={pt ? 'Fechar' : 'Close'}
  >
    <svg
      class="dash-ico"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
    >
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  </button>
{/snippet}

{#snippet erroDoModal()}
  {#if erro}
    <p class="dash-modal-error" role="alert">{erro}</p>
  {/if}
{/snippet}

<dialog class="dash-modal" bind:this={dialogEl} oncancel={handleCancel} onclick={handleBackdropClick}>
  {#if modalKind === 'nova'}
    <form onsubmit={enviarNova}>
      <header class="dash-modal-head">
        <h2>{pt ? 'Nova apresentação' : 'New presentation'}</h2>
        {@render botaoFechar(busy)}
      </header>

      <div class="dash-modal-body">
        <div class="dash-field">
          <span class="dash-field-label">{pt ? 'Origem' : 'Origin'}</span>
          <div
            class="dash-mode-choices"
            role="group"
            aria-label={pt ? 'Origem da apresentação' : 'Presentation origin'}
          >
            <button
              type="button"
              class="dash-mode-choice"
              class:active={novaOrigem === 'blank'}
              aria-pressed={novaOrigem === 'blank'}
              disabled={busy}
              onclick={() => definirOrigemNova('blank')}
            >
              <strong>{pt ? 'Em branco' : 'Blank'}</strong>
              <small>{pt ? 'Começar do zero' : 'Start from scratch'}</small>
            </button>
            <button
              type="button"
              class="dash-mode-choice"
              class:active={novaOrigem === 'copy'}
              aria-pressed={novaOrigem === 'copy'}
              disabled={busy || listaApresentacoes.length === 0}
              onclick={() => definirOrigemNova('copy')}
            >
              <strong>{pt ? 'Cópia' : 'Copy'}</strong>
              <small>{pt ? 'Duplicar uma existente' : 'Duplicate an existing one'}</small>
            </button>
            <button
              type="button"
              class="dash-mode-choice dash-mode-choice-wide"
              class:active={novaOrigem === 'codigo'}
              aria-pressed={novaOrigem === 'codigo'}
              disabled={busy}
              onclick={() => abrirCodigoLote()}
            >
              <strong>{pt ? 'A partir de códigos-fonte' : 'From source code'}</strong>
              <small>
                {pt
                  ? 'Envie vários arquivos, ajuste a ordem e crie os slides de uma vez'
                  : 'Send several files, adjust the order, and create the slides at once'}
              </small>
            </button>
          </div>
        </div>

        {#if novaOrigem === 'copy'}
          <div class="dash-field">
            <span class="dash-field-label">{pt ? 'Copiar de' : 'Copy from'}</span>
            <DashboardSelect
              options={opcoesApresentacoes}
              value={novaCopiarDeId}
              variant="full"
              disabled={busy}
              ariaLabel={pt ? 'Apresentação de origem' : 'Source presentation'}
              onchange={(val) => {
                novaCopiarDeId = val;
                carregarMetadadosOrigem(val);
              }}
            />
          </div>
        {/if}

        <label class="dash-field">
          <span>{pt ? 'Título' : 'Title'}</span>
          <input
            type="text"
            value={novaTitulo}
            oninput={(e) => {
              novaTitulo = e.currentTarget.value;
              novaTituloEditado = true;
            }}
            placeholder={pt ? 'Ex.: Seminário de Mecânica Quântica' : 'e.g. Quantum Mechanics Seminar'}
            disabled={busy}
            required
          />
        </label>

        <div class="dash-field">
          <span class="dash-field-label">{pt ? 'Projeto' : 'Project'}</span>
          <DashboardSelect
            options={opcoesProjetos}
            value={novaProjetoId}
            variant="full"
            disabled={busy}
            ariaLabel={pt ? 'Projeto de destino' : 'Destination project'}
            onchange={(val) => {
              novaProjetoId = val;
              lembrarProjeto(val);
            }}
          />
          {#if pastaHerdadaNova}
            <div class="dash-path-preview" title={pastaHerdadaNova.caminho}>
              <strong>{pastaHerdadaNova.nome}</strong>
              <code>{pastaHerdadaNova.caminho}</code>
            </div>
          {/if}
        </div>

        <details class="dash-details">
          <summary>
            {pt
              ? 'Metadados opcionais (autor, instituição, assunto)'
              : 'Optional metadata (author, institution, subject)'}
          </summary>
          <div class="dash-details-body">
            <label class="dash-field">
              <span>{pt ? 'Autor' : 'Author'}</span>
              <input type="text" bind:value={novaAutor} disabled={busy} />
            </label>
            <label class="dash-field">
              <span>{pt ? 'Instituição' : 'Institution'}</span>
              <input type="text" bind:value={novaInstituicao} disabled={busy} />
            </label>
            <label class="dash-field">
              <span>{pt ? 'Assunto' : 'Subject'}</span>
              <input type="text" bind:value={novaAssunto} disabled={busy} />
            </label>
          </div>
        </details>

        {@render erroDoModal()}
      </div>

      <footer class="dash-modal-foot">
        <button type="button" class="dash-btn" onclick={fechar} disabled={busy}>
          {pt ? 'Cancelar' : 'Cancel'}
        </button>
        <button type="submit" class="dash-btn dash-btn-primary" disabled={busy}>
          {busy ? (pt ? 'Criando…' : 'Creating…') : pt ? 'Criar apresentação' : 'Create presentation'}
        </button>
      </footer>
    </form>
  {:else if modalKind === 'importar'}
    <form onsubmit={enviarImportar}>
      <header class="dash-modal-head">
        <h2>
          {importSubstituirId
            ? pt
              ? 'Substituir slides por arquivo'
              : 'Replace slides from file'
            : pt
              ? 'Importar apresentação'
              : 'Import presentation'}
        </h2>
        {@render botaoFechar(false)}
      </header>

      <div class="dash-modal-body">
        {#if importSubstituirId}
          {@const alvo = apresentacaoPorId(importSubstituirId)}
          <p class="dash-modal-note">
            {pt
              ? `Os slides de "${alvo?.titulo ?? importSubstituirId}" serão substituídos pelo conteúdo importado`
              : `Slides in "${alvo?.titulo ?? importSubstituirId}" will be replaced with the imported content`}
          </p>
        {/if}

        <input
          bind:this={importInputEl}
          class="dash-sr-only"
          type="file"
          multiple
          accept={modoArmazenamento.ehNavegador ? ACCEPT_IMPORT_NAVEGADOR : ACCEPT_IMPORT}
          onchange={(e) => {
            definirArquivosImport(e.currentTarget.files);
            e.currentTarget.value = '';
          }}
        />

        <div
          class="dash-dropzone"
          class:dragging={importDragOver}
          role="button"
          tabindex="0"
          aria-label={pt ? 'Selecionar ou arrastar arquivos para importar' : 'Select or drop files to import'}
          ondragover={(e) => {
            e.preventDefault();
            importDragOver = true;
          }}
          ondragleave={() => {
            importDragOver = false;
          }}
          ondrop={handleDrop}
          onclick={() => {
            if (!busy) importInputEl?.click();
          }}
          onkeydown={(e) => {
            if (!busy && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              importInputEl?.click();
            }
          }}
        >
          {#if importFiles.length === 0}
            <strong>
              {pt ? 'Arraste arquivos aqui ou clique para escolher' : 'Drop files here or click to browse'}
            </strong>
            <small>
              {pt
                ? 'Aceita .ndjson, .json (backup), .tex, .md, .pptx, .odp, .ipynb, .reveal.html, .org, código, imagens e .zip'
                : 'Accepts .ndjson, .json (backup), .tex, .md, .pptx, .odp, .ipynb, .reveal.html, .org, code, images, and .zip'}
            </small>
          {:else}
            <strong>
              {importFiles.length === 1
                ? importFiles[0].name
                : pt
                  ? `${importFiles.length} arquivos selecionados`
                  : `${importFiles.length} files selected`}
            </strong>
            <small>
              {pt ? 'Clique ou arraste novamente para trocar os arquivos' : 'Click or drop again to change files'}
            </small>
          {/if}
        </div>

        {#if arquivosPrincipaisImport.length > 1}
          <div class="dash-field">
            <span class="dash-field-label">{pt ? 'Arquivo principal' : 'Main file'}</span>
            <DashboardSelect
              options={opcoesPrincipalImport}
              value={importPrincipal}
              variant="full"
              disabled={busy}
              ariaLabel={pt ? 'Arquivo principal para conversão' : 'Main file for conversion'}
              onchange={(val) => {
                importPrincipal = val;
              }}
            />
          </div>
        {/if}

        {#if !importSubstituirId}
          <label class="dash-field">
            <span>{pt ? 'Título (opcional)' : 'Title (optional)'}</span>
            <input
              type="text"
              bind:value={importTitulo}
              placeholder={pt ? 'Usar o título do documento' : 'Use the document title'}
              disabled={busy}
            />
          </label>
        {/if}

        {#if !modoArmazenamento.ehNavegador && ehImportacaoMarkdown}
          <p class="dash-modal-note">
            {pt
              ? 'Projetos Markdown abrem direto como apresentação editável (NDJSON), com o painel Markdown ao vivo disponível ao lado dos slides'
              : 'Markdown projects open directly as an editable presentation (NDJSON), with the live Markdown panel available alongside the slides'}
          </p>
        {:else if !modoArmazenamento.ehNavegador && somenteCodigosImport}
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
                class:active={importModo === 'ndjson'}
                aria-pressed={importModo === 'ndjson'}
                disabled={busy}
                onclick={() => {
                  importModo = 'ndjson';
                }}
              >
                <strong>
                  {pt ? 'Importar para editar (NDJSON + Markdown)' : 'Import to edit (NDJSON + Markdown)'}
                </strong>
                <small>
                  {pt
                    ? 'Converte para editar blocos, estúdios, gráficos e usar o painel Markdown ao vivo'
                    : 'Convert to edit blocks, studios, charts, and use the live Markdown panel'}
                </small>
              </button>
              <button
                type="button"
                class="dash-mode-choice"
                class:active={importModo === 'ao-vivo'}
                aria-pressed={importModo === 'ao-vivo'}
                disabled={busy}
                onclick={() => {
                  importModo = 'ao-vivo';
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
            value={importProjetoId}
            variant="full"
            disabled={busy}
            ariaLabel={pt ? 'Projeto de destino' : 'Destination project'}
            onchange={(val) => {
              importProjetoId = val;
              lembrarProjeto(val);
            }}
          />
          {#if pastaHerdadaImport}
            <div class="dash-path-preview" title={pastaHerdadaImport.caminho}>
              <strong>{pastaHerdadaImport.nome}</strong>
              <code>{pastaHerdadaImport.caminho}</code>
            </div>
          {/if}
        </div>

        {#if importErroArquivo}
          <p class="dash-modal-error" role="alert">{importErroArquivo}</p>
        {/if}

        {#if busy}
          <div class="dash-import-progress" role="status">
            {#if importProgresso?.porcentagem !== undefined && importStage === 'prepare'}
              <div
                class="dash-import-bar"
                role="progressbar"
                aria-label={pt ? 'Progresso da importação' : 'Import progress'}
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow={Math.round(importProgresso.porcentagem)}
              >
                <span style:width={`${Math.min(100, Math.max(0, importProgresso.porcentagem))}%`}></span>
              </div>
            {:else}
              <div class="dash-import-bar indeterminate" use:skeleton={true}></div>
            {/if}
            <span>{textoProgressoImport(importStage)}</span>
            {#if importProgresso?.detalhe}
              <small class="dash-import-detail">{importProgresso.detalhe}</small>
            {/if}
          </div>
        {/if}

        {@render erroDoModal()}
      </div>

      <footer class="dash-modal-foot">
        <button type="button" class="dash-btn" onclick={fechar}>
          {busy ? (pt ? 'Cancelar importação' : 'Cancel import') : pt ? 'Cancelar' : 'Cancel'}
        </button>
        <button
          type="submit"
          class="dash-btn dash-btn-primary"
          disabled={busy || importFiles.length === 0 || Boolean(importErroArquivo)}
        >
          {busy ? (pt ? 'Importando…' : 'Importing…') : pt ? 'Importar' : 'Import'}
        </button>
      </footer>
    </form>
  {:else if modalKind === 'mover' && moverAlvo}
    <form onsubmit={enviarMover}>
      <header class="dash-modal-head">
        <h2>
          {#if moverAlvo.kind === 'project'}
            {pt ? 'Mover projeto' : 'Move project'}
          {:else if moverAlvo.kind === 'bulk'}
            {pt ? `Mover ${moverAlvo.ids.length} apresentações` : `Move ${moverAlvo.ids.length} presentations`}
          {:else}
            {pt ? 'Mover apresentação' : 'Move presentation'}
          {/if}
        </h2>
        {@render botaoFechar(busy)}
      </header>

      <div class="dash-modal-body">
        {#if moverAlvo.kind === 'project'}
          {@const proj = projetoPorId(moverAlvo.ids[0] ?? '')}
          {#if proj}
            <p class="dash-modal-note">
              {pt
                ? `Escolha a pasta de armazenamento para o projeto "${proj.nome}"`
                : `Choose the storage folder for project "${proj.nome}"`}
            </p>
          {/if}
          <div class="dash-field">
            <span class="dash-field-label">{pt ? 'Pasta de armazenamento' : 'Storage folder'}</span>
            <DashboardSelect
              options={opcoesPastas}
              value={moverPastaId}
              variant="full"
              disabled={busy}
              ariaLabel={pt ? 'Pasta de armazenamento' : 'Storage folder'}
              onchange={(val) => {
                moverPastaId = val;
              }}
            />
            {#if pastaHerdadaMover}
              <div class="dash-path-preview" title={pastaHerdadaMover.caminho}>
                <strong>{pastaHerdadaMover.nome}</strong>
                <code>{pastaHerdadaMover.caminho}</code>
              </div>
            {/if}
          </div>
        {:else}
          {@const deck = moverAlvo.ids.length === 1 ? apresentacaoPorId(moverAlvo.ids[0] ?? '') : undefined}
          {#if deck}
            <p class="dash-modal-note">
              {pt
                ? `Escolha o projeto de destino para "${deck.titulo}"`
                : `Choose the destination project for "${deck.titulo}"`}
            </p>
          {/if}
          <div class="dash-field">
            <span class="dash-field-label">{pt ? 'Projeto de destino' : 'Destination project'}</span>
            <DashboardSelect
              options={opcoesProjetos}
              value={moverProjetoId}
              variant="full"
              disabled={busy}
              ariaLabel={pt ? 'Projeto de destino' : 'Destination project'}
              onchange={(val) => {
                moverProjetoId = val;
              }}
            />
            {#if pastaHerdadaMover}
              <div class="dash-path-preview" title={pastaHerdadaMover.caminho}>
                <strong>{pastaHerdadaMover.nome}</strong>
                <code>{pastaHerdadaMover.caminho}</code>
              </div>
            {/if}
          </div>
        {/if}

        {@render erroDoModal()}
      </div>

      <footer class="dash-modal-foot">
        <button type="button" class="dash-btn" onclick={fechar} disabled={busy}>
          {pt ? 'Cancelar' : 'Cancel'}
        </button>
        <button type="submit" class="dash-btn dash-btn-primary" disabled={busy}>
          {busy ? (pt ? 'Movendo…' : 'Moving…') : pt ? 'Mover' : 'Move'}
        </button>
      </footer>
    </form>
  {:else if modalKind === 'renomear' && renomearAlvo}
    <form onsubmit={enviarRenomear}>
      <header class="dash-modal-head">
        <h2>
          {renomearAlvo.kind === 'project'
            ? pt
              ? 'Renomear projeto'
              : 'Rename project'
            : pt
              ? 'Renomear apresentação'
              : 'Rename presentation'}
        </h2>
        {@render botaoFechar(busy)}
      </header>

      <div class="dash-modal-body">
        <label class="dash-field">
          <span>
            {renomearAlvo.kind === 'project'
              ? pt
                ? 'Nome do projeto'
                : 'Project name'
              : pt
                ? 'Título da apresentação'
                : 'Presentation title'}
          </span>
          <input type="text" bind:value={renomearValor} disabled={busy} required />
        </label>

        {@render erroDoModal()}
      </div>

      <footer class="dash-modal-foot">
        <button type="button" class="dash-btn" onclick={fechar} disabled={busy}>
          {pt ? 'Cancelar' : 'Cancel'}
        </button>
        <button type="submit" class="dash-btn dash-btn-primary" disabled={busy}>
          {busy ? (pt ? 'Salvando…' : 'Saving…') : pt ? 'Renomear' : 'Rename'}
        </button>
      </footer>
    </form>
  {:else if modalKind === 'excluir' && excluirAlvo}
    <form onsubmit={enviarExcluir}>
      <header class="dash-modal-head">
        <h2>
          {#if excluirAlvo.kind === 'project'}
            {pt ? 'Excluir projeto' : 'Delete project'}
          {:else if excluirAlvo.kind === 'bulk'}
            {pt ? `Excluir ${excluirAlvo.ids.length} apresentações` : `Delete ${excluirAlvo.ids.length} presentations`}
          {:else}
            {pt ? 'Excluir apresentação' : 'Delete presentation'}
          {/if}
        </h2>
        {@render botaoFechar(busy)}
      </header>

      <div class="dash-modal-body">
        {#if excluirAlvo.kind === 'project'}
          {@const proj = projetoPorId(excluirAlvo.ids[0] ?? '')}
          <p class="dash-modal-note">
            {pt
              ? `Tem certeza de que deseja excluir o projeto "${proj?.nome ?? ''}"?`
              : `Are you sure you want to delete project "${proj?.nome ?? ''}"?`}
          </p>

          {#if filhasDoProjetoExcluir.length > 0}
            <p class="dash-modal-note">
              {pt
                ? `Este projeto contém ${filhasDoProjetoExcluir.length} ${filhasDoProjetoExcluir.length === 1 ? 'apresentação' : 'apresentações'}. O que deseja fazer com ${filhasDoProjetoExcluir.length === 1 ? 'ela' : 'elas'}?`
                : `This project contains ${filhasDoProjetoExcluir.length} ${filhasDoProjetoExcluir.length === 1 ? 'presentation' : 'presentations'}. What would you like to do with ${filhasDoProjetoExcluir.length === 1 ? 'it' : 'them'}?`}
            </p>

            <div
              class="dash-mode-choices"
              role="group"
              aria-label={pt ? 'Ação para apresentações do projeto' : 'Action for project presentations'}
            >
              <button
                type="button"
                class="dash-mode-choice"
                class:active={excluirModoProjeto === 'move'}
                aria-pressed={excluirModoProjeto === 'move'}
                disabled={busy || outrosProjetosExcluir.length === 0}
                onclick={() => {
                  excluirModoProjeto = 'move';
                }}
              >
                <strong>{pt ? 'Mover para outro projeto' : 'Move to another project'}</strong>
                <small>{pt ? 'Mantém os arquivos intactos' : 'Keeps files intact'}</small>
              </button>
              <button
                type="button"
                class="dash-mode-choice"
                class:active={excluirModoProjeto === 'delete'}
                aria-pressed={excluirModoProjeto === 'delete'}
                disabled={busy}
                onclick={() => {
                  excluirModoProjeto = 'delete';
                }}
              >
                <strong>{pt ? 'Excluir junto' : 'Delete as well'}</strong>
                <small>{pt ? 'Remove permanentemente do disco' : 'Permanently removes from disk'}</small>
              </button>
            </div>

            {#if excluirModoProjeto === 'move' && outrosProjetosExcluir.length > 0}
              <div class="dash-field">
                <span class="dash-field-label">{pt ? 'Projeto de destino' : 'Destination project'}</span>
                <DashboardSelect
                  options={outrosProjetosExcluir}
                  value={excluirDestinoProjetoId}
                  variant="full"
                  disabled={busy}
                  ariaLabel={pt ? 'Projeto de destino' : 'Destination project'}
                  onchange={(val) => {
                    excluirDestinoProjetoId = val;
                  }}
                />
              </div>
            {/if}
          {/if}
        {:else if excluirAlvo.kind === 'bulk'}
          <p class="dash-modal-note">
            {pt
              ? `As ${excluirAlvo.ids.length} apresentações selecionadas serão removidas permanentemente do disco. Essa ação não pode ser desfeita.`
              : `The ${excluirAlvo.ids.length} selected presentations will be permanently removed from disk. This action cannot be undone.`}
          </p>
        {:else}
          {@const deck = apresentacaoPorId(excluirAlvo.ids[0] ?? '')}
          <p class="dash-modal-note">
            {pt
              ? `A apresentação "${deck?.titulo ?? ''}" será removida permanentemente do disco. Essa ação não pode ser desfeita.`
              : `The presentation "${deck?.titulo ?? ''}" will be permanently removed from disk. This action cannot be undone.`}
          </p>
        {/if}

        {@render erroDoModal()}
      </div>

      <footer class="dash-modal-foot">
        <button type="button" class="dash-btn" onclick={fechar} disabled={busy}>
          {pt ? 'Cancelar' : 'Cancel'}
        </button>
        <button type="submit" class="dash-btn danger-solid" disabled={busy}>
          {#if busy}
            {pt ? 'Excluindo…' : 'Deleting…'}
          {:else if excluirAlvo.kind === 'project'}
            {pt ? 'Excluir projeto' : 'Delete project'}
          {:else if excluirAlvo.kind === 'bulk'}
            {pt ? `Excluir ${excluirAlvo.ids.length} apresentações` : `Delete ${excluirAlvo.ids.length} presentations`}
          {:else}
            {pt ? 'Excluir apresentação' : 'Delete presentation'}
          {/if}
        </button>
      </footer>
    </form>
  {:else if modalKind === 'pasta'}
    <form onsubmit={enviarPasta}>
      <header class="dash-modal-head">
        <h2>{pt ? 'Adicionar pasta de armazenamento' : 'Add storage folder'}</h2>
        {@render botaoFechar(busy)}
      </header>

      <div class="dash-modal-body">
        <label class="dash-field">
          <span>{pt ? 'Nome' : 'Name'}</span>
          <input
            type="text"
            bind:value={pastaNome}
            placeholder={pt ? 'Ex.: Aulas 2026' : 'e.g. Lectures 2026'}
            disabled={busy}
            required
          />
        </label>

        <div class="dash-field">
          <span class="dash-field-label">{pt ? 'Caminho no disco' : 'Disk path'}</span>
          <div class="dash-path-input-row">
            <input
              type="text"
              bind:value={pastaCaminho}
              placeholder={pt ? '/caminho/para/pasta' : '/path/to/folder'}
              disabled={busy}
              required
            />
            <button type="button" class="dash-btn" onclick={escolherDiretorio} disabled={busy}>
              {pt ? 'Escolher' : 'Browse'}
            </button>
          </div>
        </div>

        <button
          type="button"
          class="dash-check-row"
          role="switch"
          aria-checked={pastaDefinirPadrao}
          disabled={busy}
          onclick={() => {
            pastaDefinirPadrao = !pastaDefinirPadrao;
          }}
        >
          <span>{pt ? 'Definir como pasta padrão' : 'Set as default folder'}</span>
          <span class="dash-switch-track" class:checked={pastaDefinirPadrao} aria-hidden="true">
            <span class="dash-switch-thumb"></span>
          </span>
        </button>

        {@render erroDoModal()}
      </div>

      <footer class="dash-modal-foot">
        <button type="button" class="dash-btn" onclick={fechar} disabled={busy}>
          {pt ? 'Cancelar' : 'Cancel'}
        </button>
        <button type="submit" class="dash-btn dash-btn-primary" disabled={busy}>
          {busy ? (pt ? 'Adicionando…' : 'Adding…') : pt ? 'Adicionar pasta' : 'Add folder'}
        </button>
      </footer>
    </form>
  {/if}
</dialog>

<ImportarCodigoLoteDialog
  bind:this={codigoLote}
  modo="dashboard"
  oncriar={criarApartirDeCodigo}
  onfechar={() => {
    if (novaOrigem === 'codigo') novaOrigem = 'blank';
  }}
/>

<style>
  .dash-mode-choice-wide {
    grid-column: 1 / -1;
  }

  .dash-sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }

  .dash-path-input-row {
    display: flex;
    gap: 8px;
    align-items: stretch;
  }

  .dash-path-input-row input {
    flex: 1;
    min-width: 0;
  }

  .dash-details {
    border: 1px solid var(--dash-line-mid);
    border-radius: var(--dash-radius-sm, 6px);
    padding: 8px 12px;
  }

  .dash-details summary {
    cursor: pointer;
    font-size: 12px;
    font-weight: 500;
    color: var(--dash-muted);
    border-radius: var(--dash-radius-xs, 4px);
  }

  .dash-details summary:focus-visible {
    outline: 2px solid var(--dash-accent);
    outline-offset: 2px;
  }

  .dash-details-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 12px;
  }

  .dash-modal-note {
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--dash-muted);
  }

  .dash-modal-error {
    margin: 0;
    padding: 8px 12px;
    border-radius: var(--dash-radius-sm, 6px);
    background: var(--dash-danger-soft);
    border: 1px solid var(--dash-danger-line);
    color: var(--dash-danger);
    font-size: 13px;
  }

  .dash-import-progress {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 12px;
    color: var(--dash-muted);
  }

  .dash-import-bar {
    width: 100%;
    height: 8px;
    border-radius: 999px;
    overflow: hidden;
    background: var(--dash-n-150, #edf0f1);
  }

  .dash-import-bar > span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--dash-accent, #256779);
    transition: width 150ms var(--dash-ease-out, ease-out);
  }

  .dash-import-detail {
    font-size: 12px;
    color: var(--dash-muted);
    overflow-wrap: anywhere;
  }
</style>
