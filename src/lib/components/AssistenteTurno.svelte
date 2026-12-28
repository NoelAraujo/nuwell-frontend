<script lang="ts">
  /** Um turno da conversa: a fala da pessoa e o que o assistente fez com ela. */
  import { assistente, type Execucao, type SituacaoDoSlide, type Turno } from '../harness/assistente.svelte';
  import { descreverEtapa, descreverFim, nomeDaFerramenta, txt } from '../harness/textos';
  import { autossave } from '../projetos/autossave.svelte';
  import { editor } from '../state/editor.svelte';
  import { t } from '../state/idioma.svelte';
  import './assistente-janela.css';
  import DeckSlide from './DeckSlide.svelte';

  let { turno, ultimo }: { turno: Turno; ultimo: boolean } = $props();

  const CAMPOS: Record<string, readonly [string, string]> = {
    titulo: ['Título', 'Title'], subtitulo: ['Subtítulo', 'Subtitle'], texto: ['Texto', 'Text'], legenda: ['Legenda', 'Caption'],
    pergunta: ['Pergunta', 'Question'], itens: ['Item', 'Item'], opcoes: ['Opção', 'Option'],
  };
  const SITUACOES: Record<SituacaoDoSlide | 'esperando', readonly [string, string]> = {
    esperando: ['na fila', 'queued'], analisando: ['analisando', 'being analyzed'], alterado: ['alterado', 'changed'],
    igual: ['sem mudança', 'unchanged'], falhou: ['falhou', 'failed'],
  };

  const e = $derived(turno.execucao);
  // A prévia é o próprio slide do editor, reduzido: muda quando a mudança entra nele.
  const slideDaPrevia = $derived(editor.slides[Math.min(editor.slides.length, e?.slide || editor.active + 1) - 1]);
  let larguraDaPrevia = $state(0);
  let copiado = $state(false);
  function copiarFala(texto: string) {
    void navigator.clipboard?.writeText(texto).catch(() => {});
    copiado = true;
    setTimeout(() => { copiado = false; }, 1400);
  }
  const comandos = (e: Execucao) => e.passos.flatMap((p) => (p.tipo === 'ferramenta' ? [p] : []));
  const fala = (e: Execucao) => e.passos.flatMap((p) => (p.tipo === 'resposta' ? [p.texto] : [])).join('');
  /** A frase com que ele conta como terminou. As frases genéricas do harness não dizem nada. */
  const desfecho = (e: Execucao) => {
    if (!e.fim) return '';
    const generica = ['', 'Nada foi alterado.', 'Nada foi alterado ainda.', 'A execução terminou.'].includes(e.mensagem);
    if (e.fim !== 'concluido') return `${descreverFim(e.fim)} ${e.mensagem}`;
    if (!generica) return e.mensagem;
    return comandos(e).length ? txt('Pronto, a mudança já está no slide.', 'Done, the change is on the slide.') : fala(e) ? '' : e.mensagem;
  };
</script>

{#snippet propostaDeMudanca(execucao: Execucao)}
  {#if execucao.propostas.length}
    <div class="proposta">
      <span class="rotulo">{txt('Mudanças propostas', 'Proposed changes')}</span>
      {#each execucao.propostas as proposta, i (i)}
        {#each proposta.mudancas as mudanca, j (j)}
          <div>
            <small>Slide {proposta.slide}, {txt(...(CAMPOS[mudanca.campo] ?? [mudanca.campo, mudanca.campo])).toLowerCase()}</small>
            <p class="antes"><strong>{txt('Antes:', 'Before:')}</strong> {mudanca.antes}</p>
            <p class="depois"><strong>{txt('Depois:', 'After:')}</strong> {mudanca.depois}</p>
          </div>
        {/each}
      {/each}
      {#if execucao.fim && ultimo}
        <div class="acoes">
          <button type="button" class="quiet-button" disabled={assistente.aplicando} onclick={() => assistente.descartarProposta()}>{txt('Descartar', 'Discard')}</button>
          <button type="button" class="primario" disabled={assistente.aplicando} onclick={() => assistente.aplicarProposta()}>
            {assistente.aplicando ? txt('Aplicando', 'Applying') : execucao.propostas.length > 1 ? txt('Aplicar nos slides', 'Apply to the slides') : txt('Aplicar no slide', 'Apply to the slide')}
          </button>
        </div>
      {/if}
    </div>
  {/if}
{/snippet}

<p class="eco">{turno.pergunta}</p>
{#if turno.fala}<p class="fala">{turno.fala}</p>{/if}
{#if e}
  {#if comandos(e).length}
    <details class="feitos">
      <summary>{comandos(e).map((c) => nomeDaFerramenta(c.nome)).slice(-3).join(', ')}</summary>
      <ul class="passos">
        {#each comandos(e) as passo, i (i)}
          <li data-ok={passo.pronta ? passo.ok : 'esperando'}><strong>{nomeDaFerramenta(passo.nome)}</strong><small>{passo.retorno}</small></li>
        {/each}
      </ul>
    </details>
  {/if}
  {#if e.slides.length}
    <p class="ajuda">{txt(`${e.slides.filter((s) => s && s !== 'analisando').length} de ${e.slides.length} slides analisados, ${e.slides.filter((s) => s === 'alterado').length} alterados.`, `${e.slides.filter((s) => s === 'alterado').length} of ${e.slides.length} slides changed.`)}</p>
    <ol class="slides">
      {#each e.slides as estado, i (i)}
        <li data-situacao={estado ?? 'esperando'}><button type="button" title={txt(...SITUACOES[estado ?? 'esperando'])} onclick={() => editor.selectSlide(i)}>{i + 1}</button></li>
      {/each}
    </ol>
  {/if}
  {#if fala(e)}
    <p class="fala">{fala(e)}</p>
    {#if e.fim}
      <div class="acoes-fala">
        <button type="button" class="botao-copiar" onclick={() => copiarFala(fala(e))}>
          {copiado ? t('assistant.copied') : t('assistant.copyReply')}
        </button>
      </div>
    {/if}
  {/if}
  {#if !e.fim && !fala(e)}
    <p class="digitando" role="status">{e.dialogo ? txt('Escrevendo a resposta', 'Writing the answer') : descreverEtapa(e).replace(/\.$/, '')}<span aria-hidden="true"><i></i><i></i><i></i></span></p>
  {/if}
  {#if desfecho(e) && desfecho(e) !== fala(e)}<p class="fala" class:alerta={e.fim !== 'concluido'}>{desfecho(e)}</p>{/if}
  {@render propostaDeMudanca(e)}
  {#if assistente.ultimaMudanca?.id === turno.id && e.fim}
    {#if slideDaPrevia}
      <div class="previa" bind:clientWidth={larguraDaPrevia} inert>
        <div class="previa-palco" style:transform={`scale(${larguraDaPrevia / 960})`}>
          <DeckSlide projeto={autossave.nome || ''} slide={slideDaPrevia} ariaHidden unlabelled skeleton={false} />
        </div>
      </div>
    {/if}
    <!-- Com um pedido em andamento, desfazer descartaria as mudanças dele. -->
    {#if !assistente.rodando}<button type="button" class="quiet-button desfazer" disabled={assistente.aplicando} onclick={() => assistente.desfazer()}>{txt('Desfazer a mudança', 'Undo the change')}</button>{/if}
  {/if}
{/if}

<style>
  .eco {
    align-self: flex-end;
    max-width: 85%;
    margin: 4px 0 0;
    padding: 9px 13px;
    border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--line));
    border-radius: 14px 14px 4px 14px;
    background: var(--accent-soft);
    color: var(--ink);
    line-height: 1.45;
    white-space: pre-wrap;
  }
  .feitos {
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    background: var(--surface-sunken);
    font-size: var(--font-size-sm);
  }
  .desfazer {
    align-self: flex-start;
  }
  .acoes-fala {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: -6px;
  }
  .botao-copiar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 22px;
    min-height: 22px;
    padding: 0 7px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 500;
    line-height: 1;
  }
  .botao-copiar:hover {
    border-color: var(--line);
    background: var(--surface-hover);
    color: var(--ink);
  }
  .acoes {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--line);
  }
  .digitando span {
    display: inline-flex;
    gap: 3px;
    margin-inline-start: 6px;
  }
  .digitando i {
    width: 5px;
    height: 5px;
    border-radius: 999px;
    background: currentColor;
    animation: pontinho 1s infinite;
  }
  .digitando i:nth-child(2) {
    animation-delay: 0.15s;
  }
  .digitando i:nth-child(3) {
    animation-delay: 0.3s;
  }
  @keyframes pontinho {
    50% {
      opacity: 0.2;
    }
  }
  .proposta {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-control);
    background: var(--surface-sunken);
  }
  .antes,
  .depois {
    margin: 2px 0 0;
    padding: 6px 8px;
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
    line-height: 1.45;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .antes {
    color: var(--danger-ink, var(--muted));
    background: var(--danger-soft, transparent);
    border: 1px solid var(--danger-line, transparent);
  }
  .depois {
    color: var(--ink);
    background: var(--accent-soft);
    border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--line));
  }
  .slides {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(34px, 1fr));
    gap: 5px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .slides button {
    width: 100%;
    padding: 4px 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  .slides [data-situacao='analisando'] button {
    border-color: var(--accent);
    background: var(--selected);
  }
  .slides [data-situacao='alterado'] button {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--ink-inverse);
  }
  .slides [data-situacao='igual'] button {
    opacity: 0.55;
  }
  .slides [data-situacao='falhou'] button {
    border-color: var(--danger-line);
    background: var(--danger-soft);
  }
  .previa {
    position: relative;
    max-width: 260px;
    overflow: hidden;
    aspect-ratio: 16 / 9;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
  }
  .previa-palco {
    position: absolute;
    top: 0;
    left: 0;
    width: 960px;
    height: 540px;
    transform-origin: top left;
  }
  .passos {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding-inline-start: 18px;
  }
  .passos li[data-ok='false'] strong {
    color: var(--danger);
  }
</style>
