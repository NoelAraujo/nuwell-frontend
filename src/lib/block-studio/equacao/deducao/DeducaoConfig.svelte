<script lang="ts">
  import { sessaoEstudio } from '../../sessao.svelte';
  import { equationLatex } from '../../../math/equationLatex';
  import { etapasEquacao } from '../etapas';
  import SettingsDisclosure from '../../SettingsDisclosure.svelte';
  import { htmlDaLinha } from './katex.ts';
  import { latexAlinhado } from './palco.ts';
  import { linhasDaConta } from './quadros.ts';
  import { fatiar, juntar } from './pecas.ts';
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

  function gravar(mudanca: Partial<DadosDeducao>) {
    if (!deducao) return;
    const nova = { ...deducao, ...mudanca };
    // `latex` acompanha: numeração, busca e o bloco com o modo desligado leem dali.
    sessaoEstudio.atualizarDados({ deducao: nova, ...(mudanca.passos && { latex: latexAlinhado(nova) }) });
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
  function passo(i: number, mudanca: Partial<PassoDeducao>) {
    if (!deducao) return;
    gravar({ passos: deducao.passos.map((p, j) => (j === i ? { ...p, ...mudanca } : p)) });
  }
  function mover(i: number, para: number) {
    if (!deducao || para < 0 || para >= deducao.passos.length) return;
    const passos = [...deducao.passos];
    passos.splice(para, 0, ...passos.splice(i, 1));
    gravar({ passos });
  }
  function acrescentar() {
    if (!deducao) return;
    const { latex = '' } = deducao.passos.at(-1) ?? {};
    gravar({ passos: [...deducao.passos, { latex: juntar(fatiar(latex).map((p) => ({ ...p, alvo: -1 }))) }] });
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
      {#each deducao.passos as p, i (i)}
        {@const ultimo = i === deducao.passos.length - 1}
        <SettingsDisclosure title={`${i + 1}. ${p.nome || 'Passo sem nome'}`}>
          {@render campo('Nome do passo', p.nome ?? '', (v) => passo(i, { nome: v }))}
          {@render campo('Fórmula em LaTeX', p.latex, (v) => passo(i, { latex: v }), 3)}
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
          {@render campo(
            'Anotação',
            p.nota ?? '',
            (v) => passo(i, { nota: v }),
            2,
            ultimo ? 'Comentário final, se quiser' : 'O que fazer com esse trecho',
          )}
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
          <div class="studio-control-actions">
            <button type="button" disabled={i === 0} onclick={() => mover(i, i - 1)}>Subir</button>
            <button type="button" disabled={ultimo} onclick={() => mover(i, i + 1)}>Descer</button>
            <button
              type="button"
              disabled={deducao.passos.length === 1}
              onclick={() => gravar({ passos: deducao.passos.filter((_, j) => j !== i) })}
            >
              Excluir
            </button>
          </div>
        </SettingsDisclosure>
      {/each}
      <div class="studio-control-actions">
        <button type="button" onclick={acrescentar}>Adicionar passo</button>
      </div>
    {/if}
  </div>
{/if}

<style>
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
