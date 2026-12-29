<script lang="ts">
  import type { PropostaTabela } from './redistribuirTabela';
  import type { ResultadoEntropiaSlide, ResultadoOtimizacaoDeck } from '../deck/entropia/index';
  import { blocoPodeSerDividido } from '../deck/dividirBloco';
  import { idioma } from '../state/idioma.svelte';
  import type { BlockId, Slide } from '../types';
  import { ESCALA_MAX, ESCALA_MIN, ESCALA_PASSO } from './entropyBadgeHelpers';

  interface Props {
    slide: Slide;
    resultado: ResultadoEntropiaSlide;
    limiares: { atencao: number; redFlag: number };
    rotuloNivel: string;
    escalaPopover: number;
    proposta: PropostaTabela | null;
    orcamentoSlideSeg: number | null;
    alertaOrcamentoTempo: boolean;
    somenteLeitura: boolean;
    ultimoResumoOtimizacao: ResultadoOtimizacaoDeck['resumo'] | null;
    onajustarescala: (delta: number) => void;
    onfechar: () => void;
    ondestacarbloco: (blockId: BlockId) => void;
    onhoverbloco: (blockId: BlockId | null) => void;
    onredistribuir?: (linhas: number[]) => void;
    ondividir?: () => void;
    onquebrarblocos?: (blockId?: BlockId) => void;
    onotimizardeck?: () => void;
    onativarfragmentacao?: () => void;
    onativarrolagem?: () => void;
    onconvertertabela?: (blockId: BlockId) => void;
    oncorrigircontraste?: (blockId: BlockId) => void;
    onreequilibrargrade?: () => void;
    onabrirnotas?: () => void;
    oninserirbloco?: () => void;
  }

  let {
    slide,
    resultado,
    limiares,
    rotuloNivel,
    escalaPopover,
    proposta,
    orcamentoSlideSeg,
    alertaOrcamentoTempo,
    somenteLeitura,
    ultimoResumoOtimizacao,
    onajustarescala,
    onfechar,
    ondestacarbloco,
    onhoverbloco,
    onredistribuir,
    ondividir,
    onquebrarblocos,
    onotimizardeck,
    onativarfragmentacao,
    onativarrolagem,
    onconvertertabela,
    oncorrigircontraste,
    onreequilibrargrade,
    onabrirnotas,
    oninserirbloco,
  }: Props = $props();

  const pt = $derived(idioma.atual === 'pt-BR');
  const posicaoMarcadorPct = $derived(Math.max(2, Math.min(98, resultado.score)));
  const totalComponentes = $derived(
    Math.max(
      1,
      resultado.componentes.texto +
        resultado.componentes.imagem +
        resultado.componentes.estrutura +
        resultado.componentes.conflito,
    ),
  );
</script>

<div
  class="entropy-popover"
  role="dialog"
  aria-label="S-Score"
  data-texto-grande={escalaPopover >= 1.25 ? '' : undefined}
  style:--ep-scale={escalaPopover}
>
  <div class="entropy-head">
    <div class="entropy-hero">
      <span class="entropy-hero-score" data-nivel={resultado.nivel}>{resultado.score}</span>
      <div class="entropy-head-main">
        <strong>S-Score</strong>
        <span class="entropy-status" data-nivel={resultado.nivel}>
          {rotuloNivel}
        </span>
      </div>
    </div>
    <div class="entropy-font-controls" role="group" aria-label={pt ? 'Tamanho do texto' : 'Text size'}>
      <button
        type="button"
        class="entropy-font-btn"
        disabled={escalaPopover <= ESCALA_MIN}
        title={pt ? 'Diminuir texto' : 'Decrease text size'}
        onclick={() => onajustarescala(-ESCALA_PASSO)}
      >
        A−
      </button>
      <button
        type="button"
        class="entropy-font-btn"
        disabled={escalaPopover >= ESCALA_MAX}
        title={pt ? 'Aumentar texto' : 'Increase text size'}
        onclick={() => onajustarescala(ESCALA_PASSO)}
      >
        A+
      </button>
    </div>
  </div>

  <div class="entropy-gauge-block">
    <div class="entropy-hero-limits">
      <span>{pt ? `Saudável < ${limiares.atencao}` : `Healthy < ${limiares.atencao}`}</span>
      <span>{pt ? `Red flag ≥ ${limiares.redFlag}` : `Red flag ≥ ${limiares.redFlag}`}</span>
    </div>
    <div class="entropy-gauge" aria-hidden="true">
      <span class="gauge-ok" style:width={`${limiares.atencao}%`}></span>
      <span class="gauge-warn" style:width={`${limiares.redFlag - limiares.atencao}%`}></span>
      <span class="gauge-bad" style:width={`${100 - limiares.redFlag}%`}></span>
      <span class="gauge-marker" data-nivel={resultado.nivel} style:left={`${posicaoMarcadorPct}%`}></span>
    </div>
  </div>

  <div class="entropy-bar-block">
    <div class="entropy-bar" aria-hidden="true">
      {#if resultado.componentes.texto > 0}
        <span class="seg-texto" style:width={`${(resultado.componentes.texto / totalComponentes) * 100}%`}></span>
      {/if}
      {#if resultado.componentes.imagem > 0}
        <span class="seg-imagem" style:width={`${(resultado.componentes.imagem / totalComponentes) * 100}%`}></span>
      {/if}
      {#if resultado.componentes.estrutura > 0}
        <span class="seg-estrutura" style:width={`${(resultado.componentes.estrutura / totalComponentes) * 100}%`}
        ></span>
      {/if}
      {#if resultado.componentes.conflito > 0}
        <span class="seg-conflito" style:width={`${(resultado.componentes.conflito / totalComponentes) * 100}%`}></span>
      {/if}
    </div>
    <div class="entropy-legend">
      <span><i class="seg-texto"></i>{pt ? 'Texto' : 'Text'} {Math.round(resultado.componentes.texto)}</span>
      <span><i class="seg-imagem"></i>{pt ? 'Visual' : 'Visual'} {Math.round(resultado.componentes.imagem)}</span>
      <span>
        <i class="seg-estrutura"></i>{pt ? 'Grade' : 'Grid'}
        {Math.round(resultado.componentes.estrutura)}
      </span>
      {#if resultado.componentes.conflito > 0}
        <span>
          <i class="seg-conflito"></i>{pt ? 'Conflito' : 'Conflict'}
          {Math.round(resultado.componentes.conflito)}
        </span>
      {/if}
      {#if resultado.tempoVarreduraSeg !== undefined && resultado.tempoVarreduraSeg > 0}
        <span class:entropy-time-warn={alertaOrcamentoTempo}>
          · ~{Math.round(resultado.tempoVarreduraSeg)}s {pt
            ? 'leitura'
            : 'scan'}{#if orcamentoSlideSeg !== null}/{orcamentoSlideSeg}s{/if}
        </span>
      {/if}
    </div>
  </div>

  {#if resultado.contribuintes.length > 0}
    <div class="entropy-section">
      <span class="entropy-section-title">{pt ? 'Maiores contribuintes' : 'Top contributors'}</span>
      <div class="entropy-list">
        {#each resultado.contribuintes.slice(0, 4) as item (`${item.blockId}:${item.dimensao}`)}
          {#if item.blockId}
            <button
              type="button"
              class="entropy-contrib-row"
              onmouseenter={() => onhoverbloco(item.blockId)}
              onmouseleave={() => onhoverbloco(null)}
              onclick={() => ondestacarbloco(item.blockId)}
            >
              <span class="entropy-contrib-fill" style:width={`${Math.min(100, item.percentual)}%`} aria-hidden="true"
              ></span>
              <span class="entropy-contrib-pct">{item.percentual}%</span>
              <span class="entropy-contrib-desc">{item.detalhe || item.tipo}</span>
              <span class="entropy-contrib-cue">{pt ? 'Destacar →' : 'Highlight →'}</span>
            </button>
          {:else}
            <div class="entropy-contrib-row is-static">
              <span class="entropy-contrib-fill" style:width={`${Math.min(100, item.percentual)}%`} aria-hidden="true"
              ></span>
              <span class="entropy-contrib-pct">{item.percentual}%</span>
              <span class="entropy-contrib-desc">{item.detalhe || item.tipo}</span>
            </div>
          {/if}
        {/each}
      </div>
    </div>
  {/if}

  {#if resultado.sugestoes.length > 0}
    <div class="entropy-section">
      <span class="entropy-section-title">{pt ? 'Sugestões' : 'Suggestions'}</span>
      <div class="entropy-sugestoes">
        {#if proposta && onredistribuir && !somenteLeitura}
          {@const ajuste = proposta}
          <div class="entropy-sug-card" data-redistribuir-tabela>
            <strong>{pt ? 'Dar mais espaço ao texto' : 'Give text more room'}</strong>
            <p>
              {pt
                ? `Aproveite o espaço livre da tabela. A menor fonte dos parágrafos passa de ${Math.round(ajuste.antes)} para ${Math.round(ajuste.depois)} px nesta janela, sem reduzir a fonte da tabela. S-Score estimado de ${ajuste.score}.`
                : `Use spare space around the table. The smallest paragraph font grows from ${Math.round(ajuste.antes)} to ${Math.round(ajuste.depois)} px in this window without shrinking the table font. Estimated S-Score of ${ajuste.score}.`}
            </p>
            <button
              type="button"
              class="entropy-action-btn"
              onclick={() => {
                if (proposta !== ajuste) return;
                onredistribuir?.(ajuste.linhas);
                onfechar();
              }}
            >
              {pt ? 'Redistribuir espaço' : 'Redistribute space'}
            </button>
          </div>
        {/if}
        {#each resultado.sugestoes as sug (sug.codigo)}
          <div class="entropy-sug-card">
            <strong>{sug.titulo}</strong>
            <p>{sug.descricao}</p>
            {#if !somenteLeitura && (sug.codigo === 'dividir-slide' || sug.codigo === 'separar-protagonistas' || sug.codigo === 'separar-imagem' || sug.codigo === 'reduzir-blocos' || sug.codigo === 'quebrar-derivacao') && ondividir}
              {@const blocoDivisivel = sug.blocoAlvo
                ? slide.blocks.find((b) => b.id === sug.blocoAlvo)
                : slide.blocks.find((b) => b.type !== 'titulo' && blocoPodeSerDividido(b, idioma.atual))}
              {@const podeQuebrarAnimado =
                Boolean(onquebrarblocos) &&
                Boolean(blocoDivisivel && blocoPodeSerDividido(blocoDivisivel, idioma.atual))}
              <div class="entropy-action-row">
                <button
                  type="button"
                  class="entropy-action-btn"
                  onclick={() => {
                    onfechar();
                    ondividir();
                  }}
                >
                  {pt ? 'Dividir em 2 slides' : 'Split into 2 slides'}
                </button>
                {#if podeQuebrarAnimado && onquebrarblocos}
                  <button
                    type="button"
                    class="entropy-action-btn"
                    onclick={() => {
                      onfechar();
                      onquebrarblocos(blocoDivisivel?.id);
                    }}
                  >
                    {pt ? 'Quebrar em blocos animados' : 'Split into animated blocks'}
                  </button>
                {/if}
              </div>
            {:else if !somenteLeitura && sug.codigo === 'ativar-fragmentacao' && onativarfragmentacao}
              <button type="button" class="entropy-action-btn" onclick={() => onativarfragmentacao()}>
                {pt ? 'Ativar revelação progressiva' : 'Enable progressive reveal'}
              </button>
            {:else if !somenteLeitura && sug.codigo === 'ativar-rolagem' && onativarrolagem}
              <button type="button" class="entropy-action-btn" onclick={() => onativarrolagem()}>
                {pt ? 'Ativar rolagem vertical' : 'Enable vertical scroll'}
              </button>
            {:else if !somenteLeitura && sug.codigo === 'corrigir-contraste' && sug.blocoAlvo && oncorrigircontraste}
              {@const blocoContraste = sug.blocoAlvo}
              <button type="button" class="entropy-action-btn" onclick={() => oncorrigircontraste(blocoContraste)}>
                {pt ? 'Restaurar contraste do tema' : 'Restore theme contrast'}
              </button>
            {:else if !somenteLeitura && sug.codigo === 'converter-tabela-grafico' && sug.blocoAlvo && onconvertertabela}
              {@const blocoTabela = sug.blocoAlvo}
              <button type="button" class="entropy-action-btn" onclick={() => onconvertertabela(blocoTabela)}>
                {pt ? 'Converter em gráfico' : 'Convert to chart'}
              </button>
            {:else if !somenteLeitura && sug.codigo === 'reequilibrar-grade' && onreequilibrargrade}
              <button type="button" class="entropy-action-btn" onclick={() => onreequilibrargrade()}>
                {pt ? 'Equilibrar colunas' : 'Balance columns'}
              </button>
            {:else if !somenteLeitura && sug.codigo === 'mover-para-notas' && onabrirnotas}
              <button
                type="button"
                class="entropy-action-btn"
                onclick={() => {
                  onfechar();
                  onabrirnotas();
                }}
              >
                {pt ? 'Abrir anotações do slide' : 'Open slide notes'}
              </button>
            {:else if !somenteLeitura && sug.codigo === 'adicionar-ancora-visual' && oninserirbloco}
              <button
                type="button"
                class="entropy-action-btn"
                onclick={() => {
                  onfechar();
                  oninserirbloco();
                }}
              >
                {pt ? 'Inserir elemento visual' : 'Insert visual element'}
              </button>
            {:else if !somenteLeitura && sug.blocoAlvo}
              {@const blocoFoco = sug.blocoAlvo}
              <button
                type="button"
                class="entropy-action-btn"
                onclick={() => {
                  onfechar();
                  ondestacarbloco(blocoFoco);
                }}
              >
                {pt ? 'Destacar bloco' : 'Highlight block'}
              </button>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {:else}
    <p class="entropy-ok-msg">
      {pt
        ? 'Densidade visual equilibrada para este tipo de slide.'
        : 'Balanced visual density for this slide archetype.'}
    </p>
  {/if}

  {#if !somenteLeitura && onotimizardeck}
    <div class="entropy-deck-optimize">
      <button type="button" class="entropy-action-btn" onclick={() => onotimizardeck()}>
        {pt ? 'Deixar apresentação mais leve' : 'Make presentation lighter'}
      </button>
      {#if ultimoResumoOtimizacao}
        <span class="entropy-deck-summary">
          {pt
            ? `Alertas: ${ultimoResumoOtimizacao.alertasAntes} → ${ultimoResumoOtimizacao.alertasDepois} · Slides: ${ultimoResumoOtimizacao.slidesAntes} → ${ultimoResumoOtimizacao.slidesDepois} (Ctrl+Z desfaz)`
            : `Alerts: ${ultimoResumoOtimizacao.alertasAntes} → ${ultimoResumoOtimizacao.alertasDepois} · Slides: ${ultimoResumoOtimizacao.slidesAntes} → ${ultimoResumoOtimizacao.slidesDepois} (Ctrl+Z undoes)`}
        </span>
      {/if}
    </div>
  {/if}
</div>
