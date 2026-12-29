<script lang="ts">
  import { tick } from 'svelte';
  import { sessaoEstudio } from '../../sessao.svelte';
  import SettingsDisclosure from '../../SettingsDisclosure.svelte';
  import { htmlDaLinha } from './katex.ts';
  import { latexAlinhado } from './palco.ts';
  import { linhasDaConta } from './quadros.ts';
  import { fatiar, juntar, semAlvo } from './pecas.ts';
  import type { DadosDeducao, PassoDeducao } from './tipos.ts';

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
  const contaEmTexto = (p: PassoDeducao) =>
    linhasDaConta(p)
      .map((l) => (l.nota ? `${l.latex} // ${l.nota}` : l.latex))
      .join('\n');
  const lerConta = (t: string) =>
    linhasDe(t).map((l) => {
      const [latex = '', ...nota] = l.split('//');
      return { latex: latex.trim(), ...(nota.length && { nota: nota.join('//').trim() }) };
    });
  const linhasDe = (t: string) => t.split('\n').filter((l) => l.trim());
  const regrasEmTexto = (p: PassoDeducao) =>
    (p.regras ?? []).map((r) => (r.nome ? `${r.nome}: ${r.latex}` : r.latex)).join('\n');
  const lerRegras = (t: string) =>
    linhasDe(t).map((l) => {
      const nome = /^([^:\\$={}]+):\s*(.+)$/.exec(l);
      return nome ? { nome: nome[1]!.trim(), latex: nome[2]! } : { latex: l.trim() };
    });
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

<div class="sequencia" bind:this={lista} style:--escala-formula={escala}>
  {#each deducao.passos as p, i (i)}
    {@const ultimo = i === deducao.passos.length - 1}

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
            <div class="studio-control-field">
              <span>Clique no que vai mudar</span>
              <div class="pecas">
                {#each fatiar(p.latex) as peca, j (j)}
                  {#if !peca.solta}
                    <button type="button" aria-pressed={peca.alvo >= 0} onclick={() => alternarAlvo(i, j)}>
                      <!-- eslint-disable-next-line svelte/no-at-html-tags -- KaTeX com `trust` restrito -->
                      {@html htmlDaLinha(peca.tex)}
                    </button>
                  {/if}
                {/each}
              </div>
            </div>
          {/if}
          {#if !ultimo && modo === 'encaixa'}
            {@render campo(
              'Cartões, um por linha',
              regrasEmTexto(p),
              (v) => passo(i, { regras: lerRegras(v) }),
              3,
              'Valor inicial: v(0)=2R\\omega',
            )}
          {/if}
          {#if !ultimo && modo === 'conta'}
            {@render campo(
              'Conta à parte: uma linha por etapa, com o comentário depois de //',
              contaEmTexto(p),
              (v) => passo(i, { conta: lerConta(v) }),
              3,
            )}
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
  .passo {
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  .passo.ativo {
    border-color: var(--accent);
    padding: 0 10px 10px;
  }
  .formula-passo {
    display: flex;
    justify-content: flex-start;
    text-align: left;
    gap: 12px;
    min-height: 50px;
    padding: 8px;
    background: transparent;
    border: 0;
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
    overflow-x: auto;
    padding: 5px 0;
  }
  .expressao small {
    display: block;
    margin-bottom: 6px;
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
    padding: 6px;
    border: 1px solid transparent;
  }
  .transicao textarea:hover,
  .transicao textarea:focus {
    border-color: var(--line);
  }
  .transicao button {
    min-width: 32px;
  }
  .adicionar {
    border-style: dashed;
  }
  .passo .studio-control-field textarea[data-formula] {
    min-height: 60px;
    font-size: calc(1rem * var(--escala-formula));
  }
  .passo .studio-control-actions {
    flex-wrap: wrap;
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
    color: var(--muted);
  }
  .formula-passo {
    flex: 1;
    min-width: 0;
    min-height: 72px;
  }
  .expressao {
    text-align: center;
    font-size: calc(1.45rem * var(--escala-formula));
  }
  .expressao small {
    font-size: var(--font-size-sm);
  }
  .ativo .expressao :global([data-peca]:hover),
  .expressao :global([data-alvo]) {
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    border-radius: 4px;
  }
  .studio-control-field {
    display: grid;
    gap: 5px;
    min-width: 0;
  }
  .studio-control-field textarea,
  .studio-control-field input {
    font: inherit;
    color: inherit;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 8px;
    width: 100%;
    resize: vertical;
  }
  .studio-control-actions button {
    padding: 4px 10px;
  }
  .studio-control-actions button:last-child {
    margin-left: auto;
    background: var(--accent);
    color: white;
  }
  .pecas {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .pecas button {
    padding: 4px 8px;
    background: transparent;
    border: 1px solid var(--line);
    border-radius: 4px;
  }
  .pecas button[aria-pressed='true'] {
    background: color-mix(in srgb, var(--harmonia-wheel-3, #7c3aed) 16%, transparent);
    border-color: var(--harmonia-wheel-3, #7c3aed);
  }
</style>
