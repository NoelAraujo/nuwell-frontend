<script lang="ts">
  import { sessaoEstudio } from '../../sessao.svelte';
  import { equationLatex } from '../../../math/equationLatex';
  import { etapasEquacao } from '../etapas';
  import type { DadosDeducao, LugarNota, ModoDeducao } from './tipos.ts';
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

  function gravar(mudanca: Partial<DadosDeducao>) {
    if (deducao) sessaoEstudio.atualizarDados({ deducao: { ...deducao, ...mudanca } });
  }
  function ativar() {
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
      <div class="modos" role="radiogroup" aria-label="Como a dedução aparece">
        {#each MODOS as [id, nome, descricao] (id)}
          <button type="button" role="radio" aria-checked={modo === id} onclick={() => gravar({ modo: id })}>
            <b>{nome}</b><small>{descricao}</small>
          </button>
        {/each}
      </div>
      {#if modo === 'conta'}
        <p class="dica-modo">
          Clique em <b>+ Conta à parte</b> entre dois passos à esquerda. O trecho que muda é marcado automaticamente e você pode ajustar os termos e adicionar etapas.
        </p>
      {:else if modo === 'encaixa'}
        <p class="dica-modo">
          Clique em <b>+ Cartão de regra</b> entre dois passos à esquerda para definir os cartões que encaixam na fórmula.
        </p>
      {/if}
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
    {/if}
  </div>
{/if}

<style>
  .independentes {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: var(--font-size-sm);
    color: var(--ink);
  }
  .independentes input[type='checkbox'] {
    accent-color: var(--accent);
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
    gap: 3px;
    justify-content: flex-start;
    align-items: flex-start;
    padding: 9px 10px;
    text-align: left;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    transition:
      background-color var(--motion-base) var(--motion-ease),
      border-color var(--motion-base) var(--motion-ease);
  }
  .modos button:hover:not(:disabled) {
    background: var(--surface-hover);
    border-color: var(--line-strong);
  }
  .modos button[aria-checked='true'] {
    background: var(--selected);
    border-color: var(--accent);
  }
  .modos button[aria-checked='true'] b {
    color: var(--accent-ink);
  }
  .modos small {
    line-height: 1.35;
    color: var(--muted);
    font-size: var(--font-size-xs);
  }
  .dica-modo {
    margin: 4px 0 8px;
    padding: 10px 12px;
    font-size: var(--font-size-sm);
    line-height: 1.45;
    color: var(--ink);
    background: var(--accent-soft);
    border: 1px solid var(--accent-strong);
    border-radius: var(--radius-lg);
  }
  .dica-modo b {
    color: var(--accent-ink);
  }
</style>
