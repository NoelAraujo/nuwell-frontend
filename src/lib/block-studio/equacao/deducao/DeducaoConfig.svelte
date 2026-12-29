<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { selecaoDeducao } from '../ui.svelte';
  import { sessaoEstudio } from '../../sessao.svelte';
  import { equationLatex } from '../../../math/equationLatex';
  import { etapasEquacao } from '../etapas';
  import SettingsDisclosure from '../../SettingsDisclosure.svelte';
  import { htmlDaLinha } from './katex.ts';
  import { latexAlinhado } from './palco.ts';
  import { linhasDaConta } from './quadros.ts';
  import { fatiar, juntar, semAlvo } from './pecas.ts';
  import type { DadosDeducao, LugarNota, ModoDeducao, PassoDeducao } from './tipos.ts';
  import 'katex/dist/katex.min.css';
  import '../controles.css';

  const MODOS: readonly (readonly [ModoDeducao, string, string])[] = [
    ['anota', 'Anota e transforma', 'Uma fórmula só: um clique anota o termo, o outro transforma.'],
    ['encaixa', 'Peças que encaixam', 'A regra aparece em um cartão e o resultado voa para a fórmula.'],
    ['pilha', 'Pilha que recua', 'As linhas antigas encolhem e sobem. No fim, tudo está na tela.'],
    ['mapa', 'Mapa e foco', 'A dedução inteira fica ao lado; o passo atual, grande.'],
    ['conta', 'Conta à parte', 'O trecho difícil é resolvido embaixo e volta pronto.'],
  ];
  const LUGARES: readonly (readonly [LugarNota, string])[] = [
    ['termo', 'Junto ao termo'],
    ['margem', 'Na margem'],
    ['faixa', 'Faixa embaixo'],
  ];

  const dados = $derived(sessaoEstudio.rascunho?.type === 'equacao' ? sessaoEstudio.rascunho.data : null);
  const deducao = $derived(dados?.deducao);
  const modo = $derived(deducao?.modo ?? 'pilha');
  const usaNota = $derived(modo === 'anota' || modo === 'pilha' || modo === 'mapa');

  let editando = $state<number | null>(null);
  let lista = $state<HTMLDivElement>();

  function mostrar(i: number, nota = false) {
    selecaoDeducao.atual = { passo: i, nota };
  }
  onDestroy(() => {
    selecaoDeducao.atual = null;
  });

  async function editar(i: number) {
    editando = i;
    mostrar(i);
    await tick();
    const campo = lista?.querySelector<HTMLTextAreaElement>('[data-formula]');
    campo?.focus();
    campo?.select();
  }

  function gravar(mudanca: Partial<DadosDeducao>) {
    if (!deducao) return;
    const nova = { ...deducao, ...mudanca };
    // `latex` acompanha: numeração, busca e o bloco com o modo desligado leem dali.
    sessaoEstudio.atualizarDados({ deducao: nova, ...(mudanca.passos && { latex: latexAlinhado(nova) }) });
  }
  function ativar() {
    editando = null;
    selecaoDeducao.atual = null;
    if (deducao) return gravar({ ativo: !deducao.ativo });
    const latex = dados ? equationLatex(dados) : '';
    const { temAligned, linhas } = etapasEquacao(latex, 1);
    const passos = (temAligned ? linhas : [latex])
      .map((l) => ({ latex: l.replace(/(?<!\\)&/g, '').trim() }))
      .filter((p) => p.latex);
    sessaoEstudio.atualizarDados({ deducao: { ativo: true, modo: 'pilha', nota: 'termo', passos } });
  }
  function texto(chave: 'dados' | 'objetivo', valor: string) {
    gravar({ [chave]: valor });
  }
  function passo(i: number, mudanca: Partial<PassoDeducao>) {
    if (!deducao) return;
    gravar({ passos: deducao.passos.map((p, j) => (j === i ? { ...p, ...mudanca } : p)) });
    mostrar(i, mudanca.latex === undefined || mudanca.latex.includes('\\alvo'));
  }
  function mover(i: number, para: number) {
    if (!deducao || para < 0 || para >= deducao.passos.length) return;
    const passos = [...deducao.passos];
    passos.splice(para, 0, ...passos.splice(i, 1));
    gravar({ passos });
    void editar(para);
  }
  function inserir(apos: number) {
    if (!deducao) return;
    const passos = [...deducao.passos];
    const latex = passos[apos]?.latex ?? '';
    passos.splice(apos + 1, 0, { latex: semAlvo(latex) });
    gravar({ passos });
    void editar(apos + 1);
  }
  function excluir(i: number) {
    if (!deducao || deducao.passos.length <= 1) return;
    const passos = deducao.passos.filter((_, j) => j !== i);
    gravar({ passos });
    void editar(Math.min(i, passos.length - 1));
  }
  /** Marca ou desmarca um pedaço; vizinhos marcados formam um alvo só. */
  function alternarAlvo(i: number, indice: number) {
    if (!deducao) return;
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

{#if dados}
  <div class="studio-control-stack ded-config">
    <div class="settings-row eq-config-toggle">
      <div>
        <b>Dedução animada</b>
        <p>A fórmula se transforma a cada clique, com anotações sobre o que vai mudar.</p>
      </div>
      <button
        class="settings-switch studio-settings-switch"
        type="button"
        role="switch"
        aria-label="Dedução animada"
        aria-checked={deducao?.ativo === true}
        onclick={ativar}
      >
        <span></span>
      </button>
    </div>
    {#if deducao?.ativo}
      <div class="sequencia" bind:this={lista}>
        {#each deducao.passos as p, i (i)}
          {@const ultimo = i === deducao.passos.length - 1}
          <div class="passo" class:ativo={editando === i}>
            <button
              type="button"
              class="formula-passo"
              aria-label={`Editar fórmula do passo ${i + 1}`}
              aria-expanded={editando === i}
              onclick={() => editar(i)}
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
                <small>Enter cria o próximo passo. Shift + Enter quebra a linha.</small>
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
      <SettingsDisclosure title="Configurar animação e enunciado">
        <div class="modos" role="radiogroup" aria-label="Como a dedução aparece">
          {#each MODOS as [id, nome, descricao] (id)}
            <button type="button" role="radio" aria-checked={modo === id} onclick={() => gravar({ modo: id })}>
              <b>{nome}</b><small>{descricao}</small>
            </button>
          {/each}
        </div>
        {#if usaNota}
          <div class="studio-control-field">
            <span>Onde fica a anotação</span>
            <div class="studio-control-choice" role="group" aria-label="Onde fica a anotação">
              {#each LUGARES as [id, nome] (id)}
                <button
                  type="button"
                  aria-pressed={(deducao.nota ?? 'termo') === id}
                  onclick={() => gravar({ nota: id })}
                >
                  {nome}
                </button>
              {/each}
            </div>
          </div>
        {/if}
        {@render campo('Sabemos', deducao.dados ?? '', (v) => texto('dados', v), 1, 'Dados, com $…$ nas fórmulas')}
        {@render campo('Queremos', deducao.objetivo ?? '', (v) => texto('objetivo', v), 1, '$v(t)$')}
        <label class="independentes">
          <input
            type="checkbox"
            checked={deducao.independentes === true}
            onchange={(e) => gravar({ independentes: e.currentTarget.checked || undefined })}
          />
          <span>Linhas independentes: cada anotação explica a própria linha</span>
        </label>
      </SettingsDisclosure>
    {/if}
  </div>
{/if}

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
  .ded-config .sequencia .transicao textarea {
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
  .ded-config .passo .studio-control-field textarea[data-formula] {
    min-height: 60px;
  }
  .passo .studio-control-actions {
    flex-wrap: wrap;
  }

  .independentes {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .modos {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    margin-block: 8px;
  }
  .modos button {
    display: flex;
    flex-direction: column;
    gap: 2px;
    justify-content: flex-start;
    align-items: flex-start;
    padding: 9px 10px;
    text-align: left;
    background: transparent;
    border: 1px solid var(--line);
    border-radius: 6px;
  }
  .modos button[aria-checked='true'] {
    background: var(--selected);
    border-color: var(--accent);
  }
  .modos small {
    line-height: 1.3;
    opacity: 0.75;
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
