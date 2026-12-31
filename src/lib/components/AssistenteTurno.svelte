<script lang="ts">
  /** Um turno da conversa: a fala da pessoa e o que o assistente fez com ela. */
  import { assistente, type Execucao, type SituacaoDoSlide, type Turno } from '../harness/assistente.svelte';
  import {
    chaveDaEquacao,
    idDeSlideDoNumero,
    mapaDeImpressoes,
    type Conferencia,
    type EstadoConta,
  } from '../harness/conferenciaSympy';
  import { descreverAtividade, descreverEtapa, descreverFim, nomeDaFerramenta, txt } from '../harness/textos';
  import { autossave } from '../projetos/autossave.svelte';
  import { editor } from '../state/editor.svelte';
  import { t } from '../state/idioma.svelte';
  import './assistente-janela.css';
  import DeckSlide from './DeckSlide.svelte';
  import Icon from './Icon.svelte';

  let { turno, ultimo }: { turno: Turno; ultimo: boolean } = $props();

  const CAMPOS: Record<string, readonly [string, string]> = {
    titulo: ['Título', 'Title'], subtitulo: ['Subtítulo', 'Subtitle'], texto: ['Texto', 'Text'], legenda: ['Legenda', 'Caption'],
    pergunta: ['Pergunta', 'Question'], itens: ['Item', 'Item'], opcoes: ['Opção', 'Option'],
  };
  const SITUACOES: Record<SituacaoDoSlide | 'esperando', readonly [string, string]> = {
    esperando: ['na fila', 'queued'], analisando: ['analisando', 'being analyzed'], alterado: ['alterado', 'changed'],
    igual: ['sem mudança', 'unchanged'], falhou: ['falhou', 'failed'],
  };
  const ESTADOS: Record<EstadoConta, readonly [string, string]> = {
    equivalente: ['equivalente', 'equivalent'],
    inconsistente: ['inconsistente', 'inconsistent'],
    'não verificado': ['não verificado', 'not verified'],
  };

  const e = $derived(turno.execucao);
  // A prévia é o próprio slide do editor, reduzido: muda quando a mudança entra nele.
  const slideDaPrevia = $derived(editor.slides[Math.min(editor.slides.length, e?.slide || editor.active + 1) - 1]);
  const conferencia = $derived(turno.conferencia);
  const impressoesAtuais = $derived(conferencia ? mapaDeImpressoes(editor.slides) : null);
  const idsDosSlides = $derived(conferencia ? editor.slides.map((slide) => idDeSlideDoNumero(slide.id)) : []);
  const itensDaConferencia = $derived.by(() => {
    if (!conferencia) return [];
    const mapa = impressoesAtuais;
    const comparar = editor.slides.length > 0;
    return conferencia.itens.map((item) => {
      const indice = idsDosSlides.indexOf(item.slideId);
      const existeNoDeck = indice >= 0;
      const numero = existeNoDeck ? indice + 1 : item.slide;
      const desatualizada =
        comparar && mapa !== null && mapa.get(chaveDaEquacao(item.slideId, item.bloco)) !== item.impressao;
      const estadoExibido: EstadoConta = desatualizada ? 'não verificado' : item.estado;
      return { ...item, numero, existeNoDeck, desatualizada, estadoExibido };
    });
  });
  const resumoDaConferencia = $derived.by(() => {
    if (!conferencia || conferencia.fase !== 'concluida') return '';
    const contagem: Record<EstadoConta, number> = { equivalente: 0, inconsistente: 0, 'não verificado': 0 };
    let desatualizadas = 0;
    for (const item of itensDaConferencia) {
      if (item.desatualizada) desatualizadas++;
      contagem[item.estadoExibido]++;
    }
    const parte = (n: number, a: string, b: string, c: string, d: string) =>
      n ? txt(n === 1 ? '1 ' + a : n + ' ' + b, n === 1 ? '1 ' + c : n + ' ' + d) : '';
    const partes = [
      parte(contagem.equivalente, 'equivalente', 'equivalentes', 'equivalent', 'equivalent'),
      parte(contagem.inconsistente, 'inconsistente', 'inconsistentes', 'inconsistent', 'inconsistent'),
      parte(contagem['não verificado'], 'não verificada', 'não verificadas', 'not verified', 'not verified'),
      parte(desatualizadas, 'desatualizada', 'desatualizadas', 'outdated', 'outdated'),
    ].filter(Boolean);
    return partes.join(' · ');
  });
  function fraseDaConferencia(c: Conferencia): readonly [string, string] | null {
    if (c.problema === 'outra-execucao')
      return [
        'Outra execução começou antes da coleta; a conferência foi omitida para não atribuir resultados à execução errada.',
        'Another run started before collection; the check was skipped to avoid attributing results to the wrong run.',
      ];
    if (c.fase === 'conferindo')
      return [
        'Conferindo contas com SymPy em segundo plano. Isso pode demorar.',
        'Checking calculations with SymPy in the background. This may take a while.',
      ];
    if (c.fase === 'sem-itens')
      return ['Nenhuma igualdade nova reconhecida para conferência.', 'No new equalities recognized for checking.'];
    if (c.fase === 'indisponivel')
      return [
        'A conferência não pôde ser feita nesta execução: não havia o estado inicial das equações.',
        'The check could not run for this run: the initial equation state was unavailable.',
      ];
    if (c.fase === 'falhou') {
      if (c.problema === 'motor')
        return ['O motor SymPy local não carregou. Nenhuma conta foi verificada.', 'The local SymPy engine did not load. No calculation was verified.'];
      return ['Não foi possível concluir a conferência com SymPy.', 'The SymPy check could not be completed.'];
    }
    if (c.fase === 'concluida' && c.problema === 'tempo')
      return [
        'O tempo da conferência esgotou; as igualdades pendentes ficaram como não verificadas.',
        'The check timed out; pending equalities remain not verified.',
      ];
    if (c.fase === 'concluida' && c.problema === 'motor')
      return [
        'O motor SymPy parou antes do fim; as igualdades pendentes ficaram como não verificadas.',
        'The SymPy engine stopped early; pending equalities remain not verified.',
      ];
    if (c.fase === 'concluida' && c.problema === 'cancelada')
      return [
        'A conferência foi cancelada; as igualdades pendentes ficaram como não verificadas.',
        'The check was cancelled; pending equalities remain not verified.',
      ];
    if (c.fase === 'concluida' && c.problema)
      return [
        'A conferência terminou com uma falha; o que não foi decidido ficou como não verificado.',
        'The check ended with a failure; undecided equalities remain not verified.',
      ];
    return null;
  }
  function irParaSlide(numero: number) {
    if (numero >= 1 && numero <= editor.slides.length) editor.selectSlide(numero - 1);
  }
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
    const vazia = ['', 'A execução terminou.'].includes(e.mensagem);
    const semMudanca = ['Nada foi alterado.', 'Nada foi alterado ainda.'].includes(e.mensagem);
    if (e.fim !== 'concluido') return `${descreverFim(e.fim)} ${e.mensagem}`.trim();
    if (!vazia && !semMudanca) return e.mensagem;
    if (comandos(e).length) return txt('Pronto, a mudança já está no slide.', 'Done, the change is on the slide.');
    if (fala(e)) return '';
    return semMudanca ? e.mensagem : '';
  };
  const estadoCurto = (e: Execucao) => {
    if (e.caiu) return txt('Reconectando…', 'Reconnecting…');
    if (e.cancelando) return txt('Cancelando…', 'Cancelling…');
    if (e.atividade.tipo === 'pensando') return txt('Pensando…', 'Thinking…');
    if (e.atividade.tipo === 'respondendo') return txt('Escrevendo…', 'Writing…');
    if (e.atividade.tipo === 'ferramenta') return txt('Trabalhando…', 'Working…');
    if (e.atividade.tipo === 'fila') return txt('Na fila…', 'Queued…');
    if (e.atividade.tipo === 'carregando') return txt('Carregando…', 'Loading…');
    return txt('Aguardando…', 'Waiting…');
  };
  /** O texto de andamento prioriza pensamento e escrita; nos outros passos, mostra a etapa do trabalho. */
  const andamento = (e: Execucao) => {
    if (e.caiu || e.cancelando || e.atividade.tipo === 'pensando' || e.atividade.tipo === 'respondendo') {
      return descreverAtividade(e).replace(/\.$/, '');
    }
    return descreverEtapa(e).replace(/\.$/, '');
  };
  const soPensou = (e: Execucao) => e.fim === 'concluido' && !fala(e) && !desfecho(e)
    && !comandos(e).length && e.passos.some((p) => p.tipo === 'pensando');
</script>

{#snippet conferenciaDoTurno(c: Conferencia)}
  {@const recado = fraseDaConferencia(c)}
  <section class="conferencia" data-fase={c.fase} aria-live="polite">
    <div class="conferencia-topo">
      <span class="conferencia-selo">{txt('Conferência SymPy', 'SymPy check')}</span>
      {#if resumoDaConferencia}<span class="conferencia-resumo">{resumoDaConferencia}</span>{/if}
    </div>
    {#if recado}<p class="ajuda" role="status">{txt(recado[0], recado[1])}</p>{/if}
    {#if itensDaConferencia.length}
      <ul class="conferencia-lista">
        {#each itensDaConferencia as item, i (item.slideId + ':' + item.bloco + ':' + item.original + ':' + i)}
          <li data-estado={item.estadoExibido} class:desatualizada={item.desatualizada}>
            <div class="conferencia-meta">
              {#if item.existeNoDeck}
                <button type="button" class="conferencia-slide" title={txt('Ir para o slide', 'Go to slide')} onclick={() => irParaSlide(item.numero)}>{txt('Slide ' + item.numero, 'Slide ' + item.numero)}</button>
              {:else}
                <span class="conferencia-slide">{txt('Slide ' + item.numero, 'Slide ' + item.numero)}</span>
              {/if}
              <span class="conferencia-bloco">{txt('Bloco', 'Block')} {item.bloco}</span>
              <span class="conferencia-estado">{txt(...ESTADOS[item.estadoExibido])}</span>
              {#if item.desatualizada}<span class="conferencia-desatualizada">{txt('desatualizada', 'outdated')}</span>{/if}
            </div>
            <code class="conferencia-original">{item.original}</code>
          </li>
        {/each}
      </ul>
    {/if}
    {#if c.truncada}<p class="ajuda">{txt('A lista de igualdades foi limitada; algumas não foram conferidas.', 'The equality list was limited; some were not checked.')}</p>{/if}
    <p class="conferencia-nota">{txt('A conferência verifica apenas igualdades algébricas simples. Não confere unidades, hipóteses nem explicações em linguagem natural.', 'The check covers only simple algebraic equalities. It does not verify units, assumptions, or natural-language explanations.')}</p>
  </section>
{/snippet}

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

{#if turno.fala}
  <div class="mensagem">
    <div class="mensagem-topo">
      <span class="mensagem-avatar" aria-hidden="true"><Icon name="robot" /></span>
      <span class="mensagem-autor">{txt('Assistente', 'Assistant')}</span>
    </div>
    <div class="balao"><p class="fala">{turno.fala}</p></div>
  </div>
{/if}

{#if e}
  <div class="mensagem">
    <div class="mensagem-topo">
      <span class="mensagem-avatar" aria-hidden="true"><Icon name="robot" /></span>
      <span class="mensagem-autor">{txt('Assistente', 'Assistant')}</span>
      {#if !e.fim}<span class="mensagem-estado">{estadoCurto(e)}</span>{/if}
    </div>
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
      <div class="balao">
        <p class="fala">{fala(e)}{#if !e.fim}<span class="cursor" aria-hidden="true"></span>{/if}</p>
      </div>
    {:else if !e.fim}
      <div class="balao">
        <p class="digitando" role="status">{andamento(e)}<span aria-hidden="true"><i></i><i></i><i></i></span></p>
      </div>
    {:else if desfecho(e)}
      <div class="balao" data-estado={e.fim === 'concluido' ? 'concluido' : 'erro'}>
        <p class="fala">{desfecho(e)}</p>
      </div>
    {:else if soPensou(e)}
      <div class="balao" data-estado="concluido">
        <p class="mensagem-nota">{txt('O modelo só pensou e não escreveu uma resposta.', 'The model only thought and wrote no answer.')}</p>
      </div>
    {/if}
    {#if fala(e) && desfecho(e) && desfecho(e) !== fala(e) && e.fim}
      <p class="mensagem-nota" class:alerta={e.fim !== 'concluido'}>{desfecho(e)}</p>
    {/if}
    {#if e.fim === 'concluido'}
      <div class="mensagem-fim">
        <span class="fim" role="status"><Icon name="check-circle" /> {txt('Concluído', 'Done')}</span>
        {#if fala(e)}
          <button type="button" class="botao-copiar" onclick={() => copiarFala(fala(e))}>
            {copiado ? t('assistant.copied') : t('assistant.copyReply')}
          </button>
        {/if}
      </div>
    {/if}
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
  </div>
{/if}

{#if turno.conferencia}
  {@render conferenciaDoTurno(turno.conferencia)}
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
  .cursor {
    display: inline-block;
    width: 2px;
    height: 1.05em;
    margin-inline-start: 2px;
    border-radius: 1px;
    background: var(--accent);
    vertical-align: -0.15em;
    animation: piscar 1s steps(2) infinite;
  }
  @keyframes piscar {
    50% {
      opacity: 0;
    }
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
  .conferencia {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 10px 11px;
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    background: var(--panel);
  }
  .conferencia-topo {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px 10px;
  }
  .conferencia-selo {
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .conferencia-resumo {
    color: var(--muted);
    font-size: var(--font-size-xs);
  }
  .conferencia-lista {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .conferencia-lista li {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 7px 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
  }
  .conferencia-lista li.desatualizada {
    border-color: var(--danger-line);
  }
  .conferencia-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
  }
  .conferencia-slide {
    display: inline-flex;
    align-items: center;
    min-height: 24px;
    padding: 2px 7px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .conferencia-slide:hover {
    background: var(--surface-hover);
  }
  span.conferencia-slide {
    cursor: default;
    color: var(--muted);
  }
  .conferencia-bloco {
    color: var(--muted);
    font-size: var(--font-size-xs);
  }
  .conferencia-estado {
    margin-inline-start: auto;
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 700;
  }
  .conferencia-lista li[data-estado='equivalente'] .conferencia-estado {
    color: var(--success);
  }
  .conferencia-lista li[data-estado='inconsistente'] .conferencia-estado {
    color: var(--danger);
  }
  .conferencia-desatualizada {
    padding: 1px 6px;
    border: 1px solid var(--danger-line);
    border-radius: 999px;
    background: var(--danger-soft);
    color: var(--danger);
    font-size: var(--font-size-xs);
    font-weight: 600;
  }
  .conferencia-original {
    display: block;
    padding: 5px 6px;
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: var(--font-size-xs);
    line-height: 1.4;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .conferencia-nota {
    margin: 0;
    color: var(--muted);
    font-size: var(--font-size-xs);
    line-height: 1.4;
  }
</style>
