<script lang="ts">
  import { tick } from 'svelte';
  import { sessaoEstudio } from '../../sessao.svelte';
  import SettingsDisclosure from '../../SettingsDisclosure.svelte';
  import { htmlDaLinha } from './katex.ts';
  import { latexAlinhado } from './palco.ts';
  import { casar, fatiar, juntar, semAlvo, type Peca } from './pecas.ts';
  import type { DadosDeducao, LinhaConta, PassoDeducao, RegraDeducao } from './tipos.ts';

  let {
    deducao,
    mostrar,
    escala,
  }: {
    deducao: DadosDeducao;
    escala: number;
    mostrar: (i: number, nota?: boolean) => void;
  } = $props();
  const modo = $derived(deducao.modo);
  let origem = $state<number | null>(null);
  let destino = $state<number | null>(null);

  const SEPARADOR = /^[=+\-,;]|^\\(?:pm|mp|to|Rightarrow|Leftrightarrow|approx|equiv|leq?|geq?)$/;

  function soltar(i: number) {
    if (origem !== null && origem !== i) mover(origem, i);
    origem = destino = null;
  }

  function clicarFormula(evento: MouseEvent, i: number) {
    if (editando === i && i < deducao.passos.length - 1 && evento.target instanceof Element) {
      const termo = evento.target.closest<HTMLElement>('[data-peca]');
      const indice = Number(termo?.dataset.peca);
      const peca = fatiar(deducao.passos[i]!.latex)[indice];
      if (peca && !peca.solta) {
        alternarAlvo(i, indice);
        return;
      }
    }
    void editar(i);
  }

  let editando = $state<number | null>(null);
  let lista = $state<HTMLDivElement>();

  async function editar(i: number) {
    editando = i;
    mostrar(i);
    await tick();
    const campo = lista?.querySelector<HTMLTextAreaElement>('[data-formula]');
    campo?.scrollIntoView({ block: 'nearest' });
    campo?.focus();
    campo?.select();
  }

  function gravar({ passos }: Pick<DadosDeducao, 'passos'>) {
    const nova = { ...deducao, passos };
    sessaoEstudio.atualizarDados({ deducao: nova, latex: latexAlinhado(nova) });
  }
  function passo(i: number, mudanca: Partial<PassoDeducao>) {
    gravar({ passos: deducao.passos.map((p, j) => (j === i ? { ...p, ...mudanca } : p)) });
    mostrar(i, mudanca.latex === undefined || mudanca.latex.includes('\\alvo'));
  }
  function mover(i: number, para: number) {
    if (para < 0 || para >= deducao.passos.length) return;
    const passos = [...deducao.passos];
    passos.splice(para, 0, ...passos.splice(i, 1));
    gravar({ passos });
    void editar(para);
  }
  function inserir(apos: number) {
    const passos = [...deducao.passos];
    const latex = passos[apos]?.latex ?? '';
    passos.splice(apos + 1, 0, { latex: semAlvo(latex) });
    gravar({ passos });
    void editar(apos + 1);
  }
  function excluir(i: number) {
    if (deducao.passos.length <= 1) return;
    const passos = deducao.passos.filter((_, j) => j !== i);
    gravar({ passos });
    void editar(Math.min(i, passos.length - 1));
  }

  /** Marca ou desmarca um pedaço; vizinhos marcados formam um alvo só. */
  function alternarAlvo(i: number, indice: number) {
    const pecas = fatiar(deducao.passos[i]!.latex);
    pecas[indice]!.alvo = pecas[indice]!.alvo >= 0 ? -1 : 0;
    let grupo = -1;
    let dentro = false;
    const marcadas = pecas.map((p) => {
      if (p.solta) return { ...p, alvo: dentro ? grupo : -1 };
      if (p.alvo >= 0 && !dentro) grupo++;
      dentro = p.alvo >= 0;
      return { ...p, alvo: dentro ? grupo : -1 };
    });
    passo(i, { latex: juntar(marcadas) });
  }

  function limparAlvos(i: number) {
    passo(i, { latex: semAlvo(deducao.passos[i]!.latex) });
  }

  /** Expande um intervalo de índices até os separadores adjacentes (ex.: inclui o "c" colado em "12c"). */
  function expandirIntervalo(pecas: readonly Peca[], indices: number[]): [number, number] | null {
    if (!indices.length) return null;
    let ini = Math.min(...indices);
    let fim = Math.max(...indices);
    while (ini > 0 && !pecas[ini - 1]!.solta && !SEPARADOR.test(pecas[ini - 1]!.sinal)) ini--;
    while (fim < pecas.length - 1 && !pecas[fim + 1]!.solta && !SEPARADOR.test(pecas[fim + 1]!.sinal)) fim++;
    return [ini, fim];
  }

  /** Detecta automaticamente o trecho que muda entre o passo `i` e o `i + 1` e o resultado correspondente. */
  function sugerirMudanca(i: number): { latexComAlvo: string; resultado: string } {
    const atual = deducao.passos[i]!;
    const proximo = deducao.passos[i + 1];
    if (!proximo) return { latexComAlvo: atual.latex, resultado: '' };
    const antes = fatiar(atual.latex);
    const depois = fatiar(proximo.latex);
    const { trocas } = casar(antes, depois);
    const sai = trocas.flatMap((t) => t.sai);
    const entra = trocas.flatMap((t) => t.entra);
    let latexComAlvo = atual.latex;
    if (!atual.latex.includes('\\alvo')) {
      const faixaAntes = expandirIntervalo(antes, sai);
      if (faixaAntes) {
        const [a, b] = faixaAntes;
        const marcadas = antes.map((p, idx) => ({ ...p, alvo: idx >= a && idx <= b ? 0 : -1 }));
        latexComAlvo = juntar(marcadas);
      }
    }
    const faixaDepois = expandirIntervalo(depois, entra);
    const resultado = faixaDepois
      ? depois
          .slice(faixaDepois[0], faixaDepois[1] + 1)
          .map((p) => p.tex)
          .join(' ')
          .trim()
      : '';
    return { latexComAlvo, resultado };
  }

  // --- Conta à parte (estruturada, sem sintaxe `//`) ---
  const linhasEditaveisConta = (p: PassoDeducao): LinhaConta[] =>
    (p.conta ?? []).map((l) => (typeof l === 'string' ? { latex: l, nota: '' } : { latex: l.latex, nota: l.nota ?? '' }));

  const gravarConta = (i: number, linhas: LinhaConta[], latexExtra?: string) => {
    const limpo = linhas.map((l) => (l.nota?.trim() ? { latex: l.latex, nota: l.nota } : { latex: l.latex }));
    passo(i, {
      ...(latexExtra !== undefined ? { latex: latexExtra } : {}),
      conta: limpo.length ? limpo : undefined,
    });
  };

  async function abrirConta(i: number) {
    const { latexComAlvo, resultado } = sugerirMudanca(i);
    gravarConta(i, [{ latex: resultado, nota: '' }], latexComAlvo);
    await tick();
    const campo = lista?.querySelector<HTMLInputElement>(`[data-conta="${i}-0"]`);
    campo?.focus();
    campo?.select();
  }

  async function adicionarLinhaConta(i: number, apos?: number) {
    const linhas = linhasEditaveisConta(deducao.passos[i]!);
    if (linhas.length >= 12) return;
    const pos = apos === undefined ? linhas.length : apos + 1;
    linhas.splice(pos, 0, { latex: '', nota: '' });
    gravarConta(i, linhas);
    await tick();
    lista?.querySelector<HTMLInputElement>(`[data-conta="${i}-${pos}"]`)?.focus();
  }

  function atualizarLinhaConta(i: number, j: number, mudanca: Partial<LinhaConta>) {
    const linhas = linhasEditaveisConta(deducao.passos[i]!);
    linhas[j] = { ...linhas[j]!, ...mudanca };
    gravarConta(i, linhas);
  }

  function removerLinhaConta(i: number, j: number) {
    const linhas = linhasEditaveisConta(deducao.passos[i]!).filter((_, k) => k !== j);
    gravarConta(i, linhas);
  }

  // --- Cartões de regra do modo `encaixa` (estruturados, sem sintaxe `Nome: LaTeX`) ---
  const regrasEditaveis = (p: PassoDeducao): RegraDeducao[] =>
    (p.regras ?? []).map((r) => ({ nome: r.nome ?? '', latex: r.latex }));

  const gravarRegras = (i: number, regras: RegraDeducao[], latexExtra?: string) => {
    const limpo = regras.map((r) => (r.nome?.trim() ? { nome: r.nome, latex: r.latex } : { latex: r.latex }));
    passo(i, {
      ...(latexExtra !== undefined ? { latex: latexExtra } : {}),
      regras: limpo.length ? limpo : undefined,
    });
  };

  async function abrirRegras(i: number) {
    const { latexComAlvo } = sugerirMudanca(i);
    gravarRegras(i, [{ nome: '', latex: '' }], latexComAlvo);
    await tick();
    lista?.querySelector<HTMLInputElement>(`[data-regra="${i}-0"]`)?.focus();
  }

  async function adicionarRegra(i: number) {
    const regras = regrasEditaveis(deducao.passos[i]!);
    if (regras.length >= 4) return;
    regras.push({ nome: '', latex: '' });
    gravarRegras(i, regras);
    await tick();
    lista?.querySelector<HTMLInputElement>(`[data-regra="${i}-${regras.length - 1}"]`)?.focus();
  }

  function atualizarRegra(i: number, j: number, mudanca: Partial<RegraDeducao>) {
    const regras = regrasEditaveis(deducao.passos[i]!);
    regras[j] = { ...regras[j]!, ...mudanca };
    gravarRegras(i, regras);
  }

  function removerRegra(i: number, j: number) {
    const regras = regrasEditaveis(deducao.passos[i]!).filter((_, k) => k !== j);
    gravarRegras(i, regras);
  }

  function textoAlvoMarcado(latex: string): string {
    const marcadas = fatiar(latex).filter((p) => p.alvo >= 0);
    return marcadas.map((p) => p.tex).join(' ').trim();
  }
</script>

{#snippet campo(rotulo: string, valor: string, mudar: (v: string) => void, linhas = 1, dica = '')}
  <label class="studio-control-field">
    <span>{rotulo}</span>
    {#if linhas > 1}
      <textarea rows={linhas} placeholder={dica} value={valor} onchange={(e) => mudar(e.currentTarget.value)}
      ></textarea>
    {:else}
      <input type="text" placeholder={dica} value={valor} onchange={(e) => mudar(e.currentTarget.value)} />
    {/if}
  </label>
{/snippet}

{#snippet seletorAlvo(p: PassoDeducao, i: number, titulo: string)}
  {@const pecas = fatiar(p.latex)}
  {@const temMarcado = pecas.some((x) => x.alvo >= 0)}
  <div class="alvo-seletor">
    <div class="alvo-cabecalho">
      <span>{titulo}</span>
      {#if temMarcado}
        <button type="button" class="link-limpar" onclick={() => limparAlvos(i)}>Limpar seleção</button>
      {:else}
        <small>Nenhum termo marcado (usa a linha inteira)</small>
      {/if}
    </div>
    <div class="pecas">
      {#each pecas as peca, j (j)}
        {#if !peca.solta}
          <button type="button" aria-pressed={peca.alvo >= 0} onclick={() => alternarAlvo(i, j)}>
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- KaTeX com `trust` restrito -->
            {@html htmlDaLinha(peca.tex)}
          </button>
        {/if}
      {/each}
    </div>
  </div>
{/snippet}

<div class="sequencia" bind:this={lista} style:--escala-formula={escala}>
  {#each deducao.passos as p, i (i)}
    {@const ultimo = i === deducao.passos.length - 1}
    {@const contaLinhas = linhasEditaveisConta(p)}
    {@const regrasLista = regrasEditaveis(p)}

    <div
      class="passo"
      class:ativo={editando === i}
      class:destino={destino === i && origem !== i}
      role="group"
      aria-label={`Passo ${i + 1}`}
      ondragover={(e) => {
        if (origem === null) return;
        e.preventDefault();
        destino = i;
      }}
      ondrop={(e) => {
        e.preventDefault();
        soltar(i);
      }}
    >
      <div class="linha">
        <button
          type="button"
          class="alca"
          aria-label={`Mover passo ${i + 1}`}
          title="Arraste ou use as setas para cima e para baixo"
          draggable="true"
          ondragstart={(e) => {
            origem = i;
            e.dataTransfer?.setData('text/plain', String(i + 1));
          }}
          ondragend={() => {
            origem = destino = null;
          }}
          onclick={() => editar(i)}
          onkeydown={(e) => {
            if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
            e.preventDefault();
            e.stopPropagation();
            mover(i, i + (e.key === 'ArrowUp' ? -1 : 1));
          }}
        >
          ⠿
        </button>
        <button
          type="button"
          class="formula-passo"
          aria-label={`Editar fórmula do passo ${i + 1}`}
          aria-expanded={editando === i}
          onclick={(e) => clicarFormula(e, i)}
        >
          <span class="numero">{i + 1}</span>
          <span class="expressao">
            {#if p.nome}<small>{p.nome}</small>{/if}
            {#if p.latex.trim()}
              <!-- eslint-disable-next-line svelte/no-at-html-tags -- KaTeX com comandos restritos -->
              {@html htmlDaLinha(p.latex)}
            {:else}
              Escrever fórmula
            {/if}
          </span>
        </button>
      </div>
      {#if editando === i}
        <label class="studio-control-field">
          <span>Fórmula em LaTeX</span>
          <textarea
            rows="2"
            data-formula
            value={p.latex}
            onfocus={() => mostrar(i)}
            oninput={(e) => passo(i, { latex: e.currentTarget.value })}
            onkeydown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
              e.preventDefault();
              e.stopPropagation();
              inserir(i);
            }}></textarea>
          <small>
            {#if !ultimo}Clique nos termos da fórmula acima para marcá-los.
            {/if} Enter cria o próximo passo. Shift + Enter quebra a linha.
          </small>
        </label>
        <SettingsDisclosure title={ultimo ? 'Nome do passo' : 'Nome e termos que mudam'}>
          {@render campo('Nome do passo', p.nome ?? '', (v) => passo(i, { nome: v }))}
          {#if !ultimo}
            {@render seletorAlvo(p, i, 'Clique no que vai mudar')}
          {/if}
        </SettingsDisclosure>
        <div class="studio-control-actions">
          <button type="button" disabled={i === 0} onclick={() => mover(i, i - 1)}>Subir</button>
          <button type="button" disabled={ultimo} onclick={() => mover(i, i + 1)}>Descer</button>
          <button type="button" disabled={deducao.passos.length === 1} onclick={() => excluir(i)}>Excluir</button>
          <button
            type="button"
            onclick={(e) => {
              e.currentTarget.closest('.passo')?.querySelector<HTMLButtonElement>('.formula-passo')?.focus();
              editando = null;
            }}
          >
            Concluir
          </button>
        </div>
      {/if}
    </div>

    {@const propria = deducao.independentes || ultimo}
    <div class="transicao">
      <span aria-hidden="true">{propria ? '·' : '↓'}</span>
      <textarea
        rows="1"
        aria-label={propria ? `Anotação do passo ${i + 1}` : `Justificativa do passo ${i + 1} para o ${i + 2}`}
        placeholder={propria ? 'Anotação opcional' : 'Como chegar à próxima linha?'}
        value={p.nota ?? ''}
        onfocus={() => mostrar(i, true)}
        oninput={(e) => passo(i, { nota: e.currentTarget.value })}></textarea>
      {#if !ultimo && modo === 'conta' && contaLinhas.length === 0}
        <button
          type="button"
          class="btn-extra"
          aria-label={`Abrir conta à parte do passo ${i + 1}`}
          onclick={() => abrirConta(i)}
        >
          + Conta à parte
        </button>
      {/if}
      {#if !ultimo && modo === 'encaixa' && regrasLista.length === 0}
        <button
          type="button"
          class="btn-extra"
          aria-label={`Adicionar cartão de regra do passo ${i + 1}`}
          onclick={() => abrirRegras(i)}
        >
          + Cartão de regra
        </button>
      {/if}
      {#if !ultimo}
        <button
          type="button"
          aria-label={`Inserir após o passo ${i + 1}`}
          title="Inserir passo"
          onclick={() => inserir(i)}
        >
          +
        </button>
      {/if}
    </div>

    {#if !ultimo && modo === 'conta' && contaLinhas.length > 0}
      {@const alvoLatex = textoAlvoMarcado(p.latex)}
      <div class="painel-extra" role="group" aria-label={`Conta à parte do passo ${i + 1}`}>
        <div class="painel-topo">
          <div>
            <b>Conta à parte</b>
            <small>Mostrada embaixo antes de ir para o passo {i + 2}</small>
          </div>
          <button type="button" class="link-limpar" onclick={() => gravarConta(i, [])}>Remover conta</button>
        </div>

        {@render seletorAlvo(p, i, '1. Trecho da fórmula que desce para a conta:')}

        <div class="etapas-conta">
          <span class="etapas-titulo">
            2. Etapas resolvidas embaixo
            {#if alvoLatex}
              <!-- eslint-disable-next-line svelte/no-at-html-tags -- KaTeX com comandos restritos -->
              (partindo de <span class="mini-katex">{@html htmlDaLinha(alvoLatex)}</span>):
            {:else}
              (partindo da linha inteira):
            {/if}
          </span>
          {#each contaLinhas as linha, j (j)}
            <div class="linha-extra">
              <span class="badge-etapa">{j + 1}</span>
              <div class="campos-extra">
                <div class="dupla-inputs">
                  <input
                    type="text"
                    data-conta={`${i}-${j}`}
                    aria-label={`Etapa ${j + 1} da conta à parte do passo ${i + 1}`}
                    placeholder="Ex.: 5c + 7c ou 12c"
                    value={linha.latex}
                    onfocus={() => mostrar(i, true)}
                    oninput={(e) => atualizarLinhaConta(i, j, { latex: e.currentTarget.value })}
                    onkeydown={(e) => {
                      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
                      e.preventDefault();
                      void adicionarLinhaConta(i, j);
                    }}
                  />
                  <input
                    type="text"
                    aria-label={`Comentário da etapa ${j + 1} da conta à parte do passo ${i + 1}`}
                    placeholder="Comentário (opcional)"
                    value={linha.nota ?? ''}
                    onfocus={() => mostrar(i, true)}
                    oninput={(e) => atualizarLinhaConta(i, j, { nota: e.currentTarget.value })}
                  />
                </div>
                {#if linha.latex.trim()}
                  <div class="previa-linha">
                    <!-- eslint-disable-next-line svelte/no-at-html-tags -- KaTeX com comandos restritos -->
                    {@html htmlDaLinha(linha.latex)}
                  </div>
                {/if}
              </div>
              <button
                type="button"
                class="btn-remover"
                aria-label={`Remover etapa ${j + 1} da conta à parte`}
                title="Remover etapa"
                onclick={() => removerLinhaConta(i, j)}
              >
                ×
              </button>
            </div>
          {/each}
          {#if contaLinhas.length < 12}
            <button type="button" class="btn-mais" onclick={() => adicionarLinhaConta(i)}>
              + Adicionar etapa da conta
            </button>
          {/if}
        </div>
      </div>
    {/if}

    {#if !ultimo && modo === 'encaixa' && regrasLista.length > 0}
      <div class="painel-extra" role="group" aria-label={`Cartões de regra do passo ${i + 1}`}>
        <div class="painel-topo">
          <div>
            <b>Cartões de regra</b>
            <small>Aparecem antes do passo {i + 2} e encaixam na fórmula</small>
          </div>
          <button type="button" class="link-limpar" onclick={() => gravarRegras(i, [])}>Remover cartões</button>
        </div>

        {@render seletorAlvo(p, i, '1. Trecho da fórmula onde a regra se aplica:')}

        <div class="etapas-conta">
          <span class="etapas-titulo">2. Cartões (máx. 4):</span>
          {#each regrasLista as regra, j (j)}
            <div class="linha-extra">
              <span class="badge-etapa">{j + 1}</span>
              <div class="campos-extra">
                <div class="dupla-inputs">
                  <input
                    type="text"
                    aria-label={`Nome do cartão ${j + 1} do passo ${i + 1}`}
                    placeholder="Nome (opcional, ex.: Valor inicial)"
                    value={regra.nome ?? ''}
                    onfocus={() => mostrar(i, true)}
                    oninput={(e) => atualizarRegra(i, j, { nome: e.currentTarget.value })}
                  />
                  <input
                    type="text"
                    data-regra={`${i}-${j}`}
                    aria-label={`Fórmula do cartão ${j + 1} do passo ${i + 1}`}
                    placeholder="Fórmula em LaTeX (ex.: v(0)=2R\\omega)"
                    value={regra.latex}
                    onfocus={() => mostrar(i, true)}
                    oninput={(e) => atualizarRegra(i, j, { latex: e.currentTarget.value })}
                  />
                </div>
                {#if regra.latex.trim()}
                  <div class="previa-linha">
                    <!-- eslint-disable-next-line svelte/no-at-html-tags -- KaTeX com comandos restritos -->
                    {@html htmlDaLinha(regra.latex)}
                  </div>
                {/if}
              </div>
              <button
                type="button"
                class="btn-remover"
                aria-label={`Remover cartão ${j + 1}`}
                title="Remover cartão"
                onclick={() => removerRegra(i, j)}
              >
                ×
              </button>
            </div>
          {/each}
          {#if regrasLista.length < 4}
            <button type="button" class="btn-mais" onclick={() => adicionarRegra(i)}>
              + Adicionar cartão
            </button>
          {/if}
        </div>
      </div>
    {/if}
  {/each}
  <button type="button" class="adicionar" onclick={() => inserir(deducao.passos.length - 1)}>
    + Adicionar passo
  </button>
</div>

<style>
  .sequencia,
  .passo {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    min-width: 0;
  }
  .sequencia {
    flex: 1;
    min-height: 0;
    overflow: auto;
    align-content: start;
    padding: 8px 14px 28px;
    scroll-padding: 24px;
  }
  .passo {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    transition:
      border-color var(--motion-base) var(--motion-ease),
      box-shadow var(--motion-base) var(--motion-ease);
  }
  .passo.ativo {
    border-color: var(--accent);
    padding: 0 10px 10px;
  }
  .passo.destino {
    outline: 2px dashed var(--accent);
  }
  .linha,
  .studio-control-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .alca {
    cursor: grab;
    background: transparent;
    border: 0;
    border-radius: var(--radius-control);
    color: var(--muted);
  }
  .formula-passo {
    flex: 1;
    min-width: 0;
    min-height: 72px;
    display: flex;
    justify-content: flex-start;
    text-align: left;
    gap: 12px;
    padding: 8px;
    background: transparent;
    border: 0;
    border-radius: var(--radius-control);
  }
  .formula-passo:hover,
  .adicionar:hover {
    background: var(--selected);
  }
  .numero,
  small,
  .transicao {
    color: var(--muted);
  }
  .expressao {
    flex: 1;
    text-align: center;
    font-size: calc(1.45rem * var(--escala-formula));
    overflow-x: auto;
    overflow-y: hidden;
    padding: 10px 4px;
    line-height: 1.45;
  }
  .expressao small {
    display: block;
    margin-bottom: 6px;
    font-size: var(--font-size-sm);
  }
  .ativo .expressao :global([data-peca]:hover),
  .expressao :global([data-alvo]) {
    background: var(--selection);
    border-radius: var(--radius-sm);
  }
  .transicao {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-left: 12px;
  }
  .sequencia .transicao textarea {
    min-width: 0;
    flex: 1;
    field-sizing: content;
    height: auto;
    min-height: 34px;
    max-height: 9em;
    resize: vertical;
    background: transparent;
    color: var(--ink);
    font: inherit;
    padding: 6px 8px;
    border: 1px solid transparent;
    border-radius: var(--radius-control);
    transition: border-color var(--motion-base) var(--motion-ease);
  }
  .transicao textarea:hover,
  .transicao textarea:focus {
    border-color: var(--line);
  }
  .transicao button {
    min-width: 32px;
    border-radius: var(--radius-control);
  }
  .btn-extra {
    flex-shrink: 0;
    padding: 6px 12px;
    font-size: var(--font-size-sm);
    font-weight: 500;
    color: var(--accent-ink);
    background: var(--accent-soft);
    border: 1px solid var(--accent-strong);
    border-radius: var(--radius-control);
  }
  .btn-extra:hover:not(:disabled) {
    background: var(--selected);
    border-color: var(--accent);
  }
  .painel-extra {
    margin-left: 20px;
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--surface-sunken);
    display: grid;
    gap: 12px;
    transition: border-color var(--motion-base) var(--motion-ease);
  }
  .painel-extra:focus-within {
    border-color: var(--accent-strong);
  }
  .painel-topo {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
  }
  .painel-topo b {
    display: block;
    font-size: var(--font-size-lg);
    font-weight: 600;
    color: var(--ink);
  }
  .painel-topo small {
    font-size: var(--font-size-sm);
  }
  .link-limpar {
    background: transparent;
    border: 1px solid transparent;
    border-radius: var(--radius-control);
    min-height: 28px;
    padding: 4px 8px;
    font-size: var(--font-size-sm);
    color: var(--muted);
  }
  .link-limpar:hover:not(:disabled) {
    color: var(--danger);
    background: var(--danger-soft);
    border-color: var(--danger-line);
  }
  .alvo-seletor {
    display: grid;
    gap: 6px;
  }
  .alvo-cabecalho {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    font-size: var(--font-size-sm);
    color: var(--ink);
  }
  .alvo-cabecalho small {
    font-size: var(--font-size-xs);
  }
  .etapas-conta {
    display: grid;
    gap: 8px;
  }
  .etapas-titulo {
    font-size: var(--font-size-sm);
    color: var(--ink);
  }
  .mini-katex {
    display: inline-block;
    padding: 1px 6px;
    border-radius: var(--radius-sm);
    background: var(--accent-soft);
    color: var(--accent-ink);
  }
  .linha-extra {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }
  .badge-etapa {
    flex-shrink: 0;
    width: 24px;
    height: 24px;
    margin-top: 5px;
    border-radius: var(--radius-pill);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: var(--font-size-xs);
    font-weight: 600;
    color: var(--accent-ink);
    background: var(--accent-soft);
    border: 1px solid var(--accent-strong);
  }
  .campos-extra {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 6px;
  }
  .dupla-inputs {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
    gap: 6px;
  }
  .dupla-inputs input {
    font: inherit;
    font-size: var(--font-size-md);
    color: var(--ink);
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    padding: 6px 10px;
    min-height: 34px;
    width: 100%;
    min-width: 0;
    transition: border-color var(--motion-base) var(--motion-ease);
  }
  .dupla-inputs input:hover {
    border-color: var(--line-strong);
  }
  .dupla-inputs input:focus {
    border-color: var(--accent);
  }
  .previa-linha {
    padding: 6px 10px;
    font-size: 1rem;
    background: var(--panel);
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md);
    overflow-x: auto;
    overflow-y: hidden;
  }
  .btn-remover {
    flex-shrink: 0;
    width: 30px;
    min-height: 34px;
    padding: 0;
    background: transparent;
    border: 1px solid transparent;
    border-radius: var(--radius-control);
    color: var(--muted);
    font-size: 1.05rem;
  }
  .btn-remover:hover:not(:disabled) {
    color: var(--danger);
    background: var(--danger-soft);
    border-color: var(--danger-line);
  }
  .btn-mais {
    justify-self: start;
    padding: 6px 12px;
    font-size: var(--font-size-sm);
    color: var(--accent-ink);
    background: var(--panel);
    border: 1px dashed var(--accent-strong);
    border-radius: var(--radius-control);
  }
  .btn-mais:hover:not(:disabled) {
    background: var(--accent-soft);
    border-color: var(--accent);
  }
  .adicionar {
    border-style: dashed;
    border-radius: var(--radius-control);
  }
  .passo .studio-control-field textarea[data-formula] {
    min-height: 60px;
    font-size: calc(1rem * var(--escala-formula));
  }
  .passo .studio-control-actions {
    flex-wrap: wrap;
  }
  .studio-control-field {
    display: grid;
    gap: 5px;
    min-width: 0;
  }
  .studio-control-field textarea,
  .studio-control-field input {
    font: inherit;
    color: var(--ink);
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    padding: 8px 10px;
    width: 100%;
    resize: vertical;
    transition: border-color var(--motion-base) var(--motion-ease);
  }
  .studio-control-field :is(textarea, input):hover {
    border-color: var(--line-strong);
  }
  .studio-control-field :is(textarea, input):focus {
    border-color: var(--accent);
  }
  .studio-control-actions button {
    padding: 6px 12px;
    border-radius: var(--radius-control);
  }
  .studio-control-actions button:last-child {
    margin-left: auto;
    background: var(--accent);
    border-color: var(--accent);
    color: var(--ink-inverse);
  }
  .studio-control-actions button:last-child:hover:not(:disabled) {
    background: var(--accent-hover);
    border-color: var(--accent-hover);
  }
  .pecas {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .pecas button {
    padding: 4px 10px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    min-height: 32px;
  }
  .pecas button:hover:not(:disabled) {
    background: var(--surface-hover);
    border-color: var(--line-strong);
  }
  .pecas button[aria-pressed='true'] {
    background: var(--selected);
    border-color: var(--accent);
    color: var(--accent-ink);
  }
</style>
