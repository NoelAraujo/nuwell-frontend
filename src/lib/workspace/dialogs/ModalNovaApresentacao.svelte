<script lang="ts">
  import { untrack } from 'svelte';
  import { abrir, paraNDJSON } from '../../deck/ndjson';
  import { lerProjeto, salvarProjeto } from '../../projetos/api';
  import { idioma } from '../../state/idioma.svelte';
  import DashboardSelect from '../DashboardSelect.svelte';
  import { workspaceState } from '../estado.svelte';
  import { pastaDoProjeto } from '../filtros';
  import BotaoFecharModal from './BotaoFecharModal.svelte';
  import {
    apresentacaoPorId,
    erroMensagemModal,
    lembrarUltimoProjeto,
    opcoesApresentacoesDashboard,
    opcoesProjetosDashboard,
    projetoInicialDoDashboard,
  } from './comuns';

  interface Props {
    projetoIdInicial?: string;
    copiarDeId?: string;
    busy: boolean;
    onbusy: (valor: boolean) => void;
    onfechar: (concluido?: boolean) => void;
    onopened?: (id: string) => void;
    onmutated?: (mensagem?: string) => void;
    onabrircodigolote: (projetoId: string) => void;
  }

  let { projetoIdInicial, copiarDeId, busy, onbusy, onfechar, onopened, onmutated, onabrircodigolote }: Props =
    $props();

  const pt = $derived(idioma.atual === 'pt-BR');
  const listaApresentacoes = $derived(workspaceState.dados.apresentacoes);
  const opcoesProjetos = $derived(opcoesProjetosDashboard());
  const opcoesApresentacoes = $derived(opcoesApresentacoesDashboard());

  function tituloAutomaticoEmBranco(emPortugues: boolean): string {
    const base = emPortugues ? 'Apresentação sem título' : 'Untitled presentation';
    const usados = new Set(workspaceState.dados.apresentacoes.map((a) => a.titulo.trim().toLowerCase()));
    if (!usados.has(base.toLowerCase())) return base;
    let n = 2;
    while (usados.has(`${base} ${n}`.toLowerCase())) n++;
    return `${base} ${n}`;
  }

  const origemInicial = untrack(() => (copiarDeId ? apresentacaoPorId(copiarDeId) : undefined));
  let origem = $state<'blank' | 'copy' | 'codigo'>(origemInicial ? 'copy' : 'blank');
  let copiarId = $state(untrack(() => origemInicial?.id ?? workspaceState.dados.apresentacoes[0]?.id ?? ''));
  let tituloEditado = $state(false);
  let titulo = $state(
    untrack(() => {
      const emPt = idioma.atual === 'pt-BR';
      return origemInicial
        ? emPt
          ? `${origemInicial.titulo} (cópia)`
          : `${origemInicial.titulo} (copy)`
        : tituloAutomaticoEmBranco(emPt);
    }),
  );
  let projetoId = $state(
    untrack(() => {
      const id = projetoInicialDoDashboard(projetoIdInicial ?? origemInicial?.projetoId);
      lembrarUltimoProjeto(id);
      return id;
    }),
  );
  let autor = $state('');
  let instituicao = $state('');
  let assunto = $state('');
  let erro = $state('');
  let metaToken = 0;

  const pastaHerdada = $derived(
    pastaDoProjeto(
      projetoId,
      workspaceState.dados.projetos,
      workspaceState.dados.pastas,
      workspaceState.dados.pastaPadrao,
    ),
  );

  function carregarMetadadosOrigem(id: string) {
    const token = ++metaToken;
    const orig = apresentacaoPorId(id);
    if (orig && !tituloEditado) {
      titulo = pt ? `${orig.titulo} (cópia)` : `${orig.titulo} (copy)`;
    }
    if (!id) return;
    void lerProjeto(id)
      .then((disk) => {
        if (token !== metaToken || !disk) return;
        const parsed = abrir(disk.texto);
        if (!parsed.ok) return;
        autor = parsed.deck.metadados?.autor ?? '';
        instituicao = parsed.deck.metadados?.instituicao ?? '';
        assunto = parsed.deck.metadados?.assunto ?? '';
      })
      .catch(() => {
        // metadados opcionais: falha de leitura não bloqueia a criação da cópia
      });
  }

  $effect(() => {
    if (origemInicial) carregarMetadadosOrigem(origemInicial.id);
    return () => {
      metaToken++;
    };
  });

  export function restaurarSeCodigo() {
    if (origem === 'codigo') origem = 'blank';
  }

  function definirOrigem(modo: 'blank' | 'copy') {
    origem = modo;
    erro = '';
    if (modo === 'copy') {
      if (!copiarId && listaApresentacoes[0]) copiarId = listaApresentacoes[0].id;
      if (copiarId) carregarMetadadosOrigem(copiarId);
    } else if (!tituloEditado) {
      titulo = tituloAutomaticoEmBranco(pt);
    }
  }

  function abrirCodigo() {
    origem = 'codigo';
    erro = '';
    onabrircodigolote(projetoId);
  }

  async function gravarMetadados(id: string) {
    if (!autor.trim() && !instituicao.trim() && !assunto.trim()) return;
    const disk = await lerProjeto(id);
    if (!disk) return;
    const parsed = abrir(disk.texto);
    if (!parsed.ok) return;
    parsed.deck.metadados = {
      ...parsed.deck.metadados,
      ...(autor.trim() && { autor: autor.trim() }),
      ...(instituicao.trim() && { instituicao: instituicao.trim() }),
      ...(assunto.trim() && { assunto: assunto.trim() }),
    };
    const saved = await salvarProjeto(id, paraNDJSON(parsed.deck), disk.revisao);
    if (!saved.ok) throw new Error(saved.erro);
  }

  async function enviar(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    if (origem === 'codigo') {
      abrirCodigo();
      return;
    }
    const tituloLimpo = titulo.trim();
    if (!tituloLimpo) {
      erro = pt ? 'Informe um título para a apresentação.' : 'Enter a presentation title.';
      return;
    }
    if (!projetoId) {
      erro = pt ? 'Escolha um projeto.' : 'Choose a project.';
      return;
    }
    if (origem === 'copy' && !copiarId) {
      erro = pt ? 'Escolha qual apresentação copiar.' : 'Choose a presentation to copy.';
      return;
    }

    onbusy(true);
    erro = '';
    try {
      const res = await workspaceState.executar({
        acao: 'criar-apresentacao',
        titulo: tituloLimpo,
        projetoId,
        pastaId: pastaHerdada?.id,
        ...(origem === 'copy' && copiarId ? { origemId: copiarId } : {}),
      });
      if (!res.ok) {
        erro = res.erro;
        return;
      }
      if (res.id) await gravarMetadados(res.id);
      onbusy(false);
      onfechar(true);
      onmutated?.(pt ? 'Apresentação criada.' : 'Presentation created.');
      if (res.id) onopened?.(res.id);
    } catch (err) {
      erro = erroMensagemModal(err, pt);
    } finally {
      onbusy(false);
    }
  }
</script>

<form onsubmit={enviar}>
  <header class="dash-modal-head">
    <h2>{pt ? 'Nova apresentação' : 'New presentation'}</h2>
    <BotaoFecharModal disabled={busy} onclick={() => onfechar()} />
  </header>

  <div class="dash-modal-body">
    <div class="dash-field">
      <span class="dash-field-label">{pt ? 'Origem' : 'Origin'}</span>
      <div class="dash-mode-choices" role="group" aria-label={pt ? 'Origem da apresentação' : 'Presentation origin'}>
        <button
          type="button"
          class="dash-mode-choice"
          class:active={origem === 'blank'}
          aria-pressed={origem === 'blank'}
          disabled={busy}
          onclick={() => definirOrigem('blank')}
        >
          <strong>{pt ? 'Em branco' : 'Blank'}</strong>
          <small>{pt ? 'Começar do zero' : 'Start from scratch'}</small>
        </button>
        <button
          type="button"
          class="dash-mode-choice"
          class:active={origem === 'copy'}
          aria-pressed={origem === 'copy'}
          disabled={busy || listaApresentacoes.length === 0}
          onclick={() => definirOrigem('copy')}
        >
          <strong>{pt ? 'Cópia' : 'Copy'}</strong>
          <small>{pt ? 'Duplicar uma existente' : 'Duplicate an existing one'}</small>
        </button>
        <button
          type="button"
          class="dash-mode-choice dash-mode-choice-wide"
          class:active={origem === 'codigo'}
          aria-pressed={origem === 'codigo'}
          disabled={busy}
          onclick={abrirCodigo}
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

    {#if origem === 'copy'}
      <div class="dash-field">
        <span class="dash-field-label">{pt ? 'Copiar de' : 'Copy from'}</span>
        <DashboardSelect
          options={opcoesApresentacoes}
          value={copiarId}
          variant="full"
          disabled={busy}
          ariaLabel={pt ? 'Apresentação de origem' : 'Source presentation'}
          onchange={(val) => {
            copiarId = val;
            carregarMetadadosOrigem(val);
          }}
        />
      </div>
    {/if}

    <label class="dash-field">
      <span>{pt ? 'Título' : 'Title'}</span>
      <input
        type="text"
        value={titulo}
        oninput={(e) => {
          titulo = e.currentTarget.value;
          tituloEditado = true;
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

    <details class="dash-details">
      <summary>
        {pt
          ? 'Metadados opcionais (autor, instituição, assunto)'
          : 'Optional metadata (author, institution, subject)'}
      </summary>
      <div class="dash-details-body">
        <label class="dash-field">
          <span>{pt ? 'Autor' : 'Author'}</span>
          <input type="text" bind:value={autor} disabled={busy} />
        </label>
        <label class="dash-field">
          <span>{pt ? 'Instituição' : 'Institution'}</span>
          <input type="text" bind:value={instituicao} disabled={busy} />
        </label>
        <label class="dash-field">
          <span>{pt ? 'Assunto' : 'Subject'}</span>
          <input type="text" bind:value={assunto} disabled={busy} />
        </label>
      </div>
    </details>

    {#if erro}
      <p class="dash-modal-error" role="alert">{erro}</p>
    {/if}
  </div>

  <footer class="dash-modal-foot">
    <button type="button" class="dash-btn" onclick={() => onfechar()} disabled={busy}>
      {pt ? 'Cancelar' : 'Cancel'}
    </button>
    <button type="submit" class="dash-btn dash-btn-primary" disabled={busy}>
      {busy ? (pt ? 'Criando…' : 'Creating…') : pt ? 'Criar apresentação' : 'Create presentation'}
    </button>
  </footer>
</form>
