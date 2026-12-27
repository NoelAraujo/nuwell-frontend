<script lang="ts">
  import SettingsDisclosure from '../SettingsDisclosure.svelte';
  import { tick } from 'svelte';
  import ColorControl from '../../components/ColorControl.svelte';
  import Icon from '../../components/Icon.svelte';
  import type { Block, Slide } from '../../types';
  import { persistirImagemTimeline, urlImagemTimeline } from '../../blocos/timeline/arquivos';
  import {
    PADROES_TIMELINE,
    validarDadosTimeline,
    type DadosTimeline,
    type EstiloTimeline,
    type EventoTimeline,
  } from '../../blocos/timeline/modelo';
  import { calcularGeometriaTimeline, valorNumericoEvento } from '../../blocos/timeline/geometria';
  import {
    origemReparticao,
    prepararReparticao,
    validarPreviaReparticao,
    type PreviaReparticao,
  } from '../../blocos/timeline/repartir';
  import { parseEventosTabela } from '../../blocos/timeline/tabela';

  type TimelineBlock = Extract<Block, { type: 'timeline' }>;
  interface Props {
    dados: DadosTimeline;
    atualizar: (patch: Record<string, unknown>, unset?: string[]) => void;
    ferramenta: string;
    selecionado?: number;
    onselecionar?: (indice: number) => void;
    medidas?: { largura: number; altura: number; fonteData?: number; fonteTitulo?: number };
    projeto?: string;
    idioma?: 'pt-BR' | 'en-US';
    slides?: readonly Slide[];
    slideId?: number;
    bloco?: TimelineBlock;
    eventosBase?: number;
    onrepartir?: (previa: PreviaReparticao) => { ok: true } | { ok: false; erro: string };
    onabrirferramenta?: (id: string) => void;
  }
  let {
    dados,
    atualizar,
    ferramenta,
    selecionado,
    onselecionar,
    medidas,
    projeto = '',
    idioma = 'pt-BR',
    slides,
    slideId,
    bloco,
    eventosBase,
    onrepartir,
    onabrirferramenta,
  }: Props = $props();
  let selecaoLocal = $state(0);
  let linhas = $state('');
  let mostrarImportar = $state(false);
  let mensagem = $state('');
  let enviandoImagem = $state(false);
  let erroImagem = $state('');
  let painelRepartir = $state<'nenhum' | 'repartir' | 'reunir'>('nenhum');
  let modoRepartir = $state<'slides' | 'eventosPorSlide'>('slides');
  let quantidadeSlides = $state(2);
  let eventosPorSlide = $state(2);
  let quebras = $state<number[]>([]);
  let erroRepartir = $state('');
  let arquivoInput = $state<HTMLInputElement>();

  const atual = $derived(Math.max(0, Math.min(dados.eventos.length - 1, selecionado ?? selecaoLocal)));
  const evento = $derived(dados.eventos[atual]);
  const en = $derived(idioma === 'en-US');
  const textos = $derived(
    en
      ? {
          add: 'Add event',
          sort: 'Sort by date',
          paste: 'Import table',
          import: 'Import events',
          quando: 'Date',
          titulo: 'Title',
          texto: 'Text',
          valor: 'Numeric value (optional)',
          imagem: 'Highlight image',
          alt: 'Image description (alt)',
          enviarImagem: 'Upload image',
          removerImagem: 'Remove',
          vazio: 'Add your first event or import a table (Markdown / CSV).',
        }
      : {
          add: 'Adicionar evento',
          sort: 'Ordenar por data',
          paste: 'Importar tabela',
          import: 'Importar eventos',
          quando: 'Data',
          titulo: 'Título',
          texto: 'Texto',
          valor: 'Valor numérico (opcional)',
          imagem: 'Imagem do destaque',
          alt: 'Descrição da imagem (alt)',
          enviarImagem: 'Enviar imagem',
          removerImagem: 'Remover',
          vazio: 'Adicione o primeiro evento ou importe uma tabela (Markdown / CSV).',
        },
  );

  const erro = $derived(validarDadosTimeline(dados));
  const geometria = $derived(
    medidas
      ? calcularGeometriaTimeline({
          eventos: dados.eventos,
          ...medidas,
          orientacao: dados.orientacao,
          escala: dados.escala,
          detalhe: dados.detalhe !== false,
        })
      : null,
  );
  const semDatas = $derived(
    dados.escala === 'proporcional' &&
      dados.eventos.length > 0 &&
      dados.eventos.every((item) => valorNumericoEvento(item) === null),
  );
  const datasAusentes = $derived(
    dados.escala === 'proporcional' && dados.eventos.some((item) => valorNumericoEvento(item) === null),
  );
  const baixaLegibilidade = $derived(geometria?.marcos.some((marco) => marco.rotulo.densidade !== 'titulo') ?? false);

  const origemLinha = $derived.by(() => {
    if (!slides || slideId === undefined || !bloco) return null;
    try {
      return origemReparticao(slides, slideId, bloco);
    } catch {
      return null;
    }
  });
  const estaRepartida = $derived((origemLinha?.trechos.length ?? 0) >= 2);
  const eventosAlteradosNaLinha = $derived(
    estaRepartida && eventosBase !== undefined && dados.eventos.length !== eventosBase,
  );
  const previaReparticao = $derived.by((): { previa: PreviaReparticao; valida: boolean } | { erro: string } | null => {
    if (painelRepartir === 'nenhum' || !slides || slideId === undefined || !bloco || !origemLinha) return null;
    try {
      const opcoes =
        painelRepartir === 'reunir'
          ? ('reunir' as const)
          : modoRepartir === 'slides'
            ? { slides: quantidadeSlides, quebras }
            : { eventosPorSlide, quebras };
      const previa = prepararReparticao(slides, slideId, bloco, opcoes);
      return { previa, valida: validarPreviaReparticao(slides, slideId, bloco, previa) };
    } catch (e) {
      return { erro: e instanceof Error ? e.message : String(e) };
    }
  });

  const imagemAtualUrl = $derived(evento?.imagem ? urlImagemTimeline(evento.imagem, projeto) : '');
  const estilosVisuais: { id: EstiloTimeline; label: string }[] = $derived(
    en
      ? [
          { id: 'classico', label: 'Classic' },
          { id: 'cartao', label: 'Card' },
          { id: 'trilho', label: 'Bold track' },
          { id: 'capsula', label: 'Pill' },
        ]
      : [
          { id: 'classico', label: 'Clássico' },
          { id: 'cartao', label: 'Cartão' },
          { id: 'trilho', label: 'Trilho' },
          { id: 'capsula', label: 'Cápsula' },
        ],
  );

  function abrirPlanejador(modo: 'repartir' | 'reunir') {
    erroRepartir = '';
    painelRepartir = modo;
    if (modo === 'repartir' && origemLinha) {
      const total = origemLinha.eventos.length;
      const sugeridos = estaRepartida ? origemLinha.trechos.length : 2;
      quantidadeSlides = Math.max(2, Math.min(total, sugeridos));
      eventosPorSlide = Math.max(1, Math.min(total - 1, Math.ceil(total / quantidadeSlides)));
      quebras = [];
    }
  }
  function alternarQuebra(indice: number) {
    quebras = quebras.includes(indice)
      ? quebras.filter((item) => item !== indice)
      : [...quebras, indice].sort((a, b) => a - b);
  }
  function confirmarReparticao() {
    if (!previaReparticao || !('previa' in previaReparticao) || !previaReparticao.valida || !onrepartir) return;
    const resultado = onrepartir(previaReparticao.previa);
    if (!resultado.ok) erroRepartir = resultado.erro;
    else painelRepartir = 'nenhum';
  }
  function selecionar(indice: number) {
    selecaoLocal = indice;
    erroImagem = '';
    onselecionar?.(indice);
  }
  /** `true` quando o valor é o padrão: a chave some do bloco em vez de gravar o default. */
  function ehPadraoDoCampo(chave: keyof DadosTimeline, valor: unknown): boolean {
    if (chave === 'visaoLinha') return valor === 'trechos';
    if (chave === 'transicao') return valor === 'deslizar';
    return chave !== 'eventos' && valor === PADROES_TIMELINE[chave as keyof typeof PADROES_TIMELINE];
  }
  function campo<K extends keyof DadosTimeline>(chave: K, valor: DadosTimeline[K]) {
    if (ehPadraoDoCampo(chave, valor)) atualizar({}, [chave]);
    else atualizar({ [chave]: valor });
  }
  function editar(chave: keyof EventoTimeline, valor: string | number | undefined) {
    const eventos = dados.eventos.map((item, indice) => {
      if (indice !== atual) return item;
      const novo = { ...item };
      if (chave === 'quando' || chave === 'titulo') novo[chave] = String(valor ?? '');
      else if (chave === 'texto' || chave === 'imagem' || chave === 'alt') {
        if (typeof valor === 'string' && valor) novo[chave] = valor;
        else delete novo[chave];
      } else if (typeof valor === 'number') novo.valor = valor;
      else delete novo.valor;
      return novo;
    });
    atualizar({ eventos });
  }
  function substituir(eventos: EventoTimeline[], indice: number, destaque: number) {
    const seguro = Math.max(0, Math.min(eventos.length - 1, destaque));
    atualizar({ eventos, ...(seguro ? { destaque: seguro } : {}) }, seguro ? [] : ['destaque']);
    selecionar(Math.max(0, Math.min(eventos.length - 1, indice)));
  }
  async function adicionar() {
    const indice = dados.eventos.length;
    atualizar({ eventos: [...dados.eventos, { quando: '', titulo: '' }] });
    selecionar(indice);
    mensagem = '';
    await tick();
    document.getElementById(`timeline-quando-${indice}`)?.focus();
  }
  function remover(indice: number) {
    const destaque = dados.destaque ?? 0;
    substituir(
      dados.eventos.filter((_, i) => i !== indice),
      atual > indice ? atual - 1 : atual,
      destaque > indice ? destaque - 1 : destaque === indice ? Math.min(destaque, dados.eventos.length - 2) : destaque,
    );
  }
  function mover(indice: number, passo: number) {
    const destino = indice + passo;
    if (destino < 0 || destino >= dados.eventos.length) return;
    const eventos = [...dados.eventos];
    [eventos[indice], eventos[destino]] = [eventos[destino]!, eventos[indice]!];
    const remapear = (valor: number) => (valor === indice ? destino : valor === destino ? indice : valor);
    substituir(eventos, remapear(atual), remapear(dados.destaque ?? 0));
  }
  function ordenar() {
    const ordem = dados.eventos
      .map((item, indice) => ({ item, indice, valor: valorNumericoEvento(item) }))
      .sort((a, b) =>
        a.valor === null
          ? b.valor === null
            ? a.indice - b.indice
            : 1
          : b.valor === null
            ? -1
            : a.valor - b.valor || a.indice - b.indice,
      );
    substituir(
      ordem.map((item) => item.item),
      ordem.findIndex((item) => item.indice === atual),
      ordem.findIndex((item) => item.indice === (dados.destaque ?? 0)),
    );
    mensagem = en
      ? 'Events sorted by date. Undated events stay at the end.'
      : 'Eventos ordenados por data. Eventos sem valor numérico ficam no fim.';
  }
  function colar() {
    const resultado = parseEventosTabela(linhas, idioma);
    if (!resultado.ok) {
      mensagem = resultado.erro;
      return;
    }
    const primeiro = dados.eventos.length;
    atualizar({ eventos: [...dados.eventos, ...resultado.eventos] });
    selecionar(primeiro);
    linhas = '';
    mostrarImportar = false;
    mensagem = en
      ? `${resultado.eventos.length} events imported (${resultado.formato}).`
      : `${resultado.eventos.length} eventos importados (${resultado.formato}).`;
  }
  async function enviarArquivoImagem(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const arquivo = input.files?.[0];
    input.value = '';
    if (!arquivo) return;
    enviandoImagem = true;
    erroImagem = '';
    const indiceAlvo = atual;
    try {
      const referencia = await persistirImagemTimeline(projeto, arquivo);
      const eventos = dados.eventos.map((item, indice) =>
        indice === indiceAlvo ? { ...item, imagem: referencia } : item,
      );
      atualizar({ eventos });
    } catch (e) {
      erroImagem = e instanceof Error ? e.message : String(e);
    } finally {
      enviandoImagem = false;
    }
  }
</script>

<div
  class="timeline-estudio studio-control-stack"
  data-timeline-estudio
  data-timeline-medidas={medidas ? `${medidas.largura}x${medidas.altura}` : undefined}
>
  {#if ferramenta === 'timelineEvents'}
    <div class="timeline-acoes">
      <button type="button" class="primary" data-timeline-add onclick={adicionar}>
        <Icon name="plus" />{textos.add}
      </button>
      <button type="button" data-timeline-sort disabled={dados.eventos.length < 2} onclick={ordenar}>
        {textos.sort}
      </button>
      <button
        type="button"
        data-timeline-toggle-import
        aria-expanded={mostrarImportar}
        onclick={() => {
          mostrarImportar = !mostrarImportar;
        }}
      >
        {textos.paste}
      </button>
    </div>
    {#if mostrarImportar}
      <section class="settings-subsection timeline-importar" data-timeline-import-panel>
        <label class="studio-control-field" for="timeline-colar">
          <b>{en ? 'Markdown, CSV, TSV, or pipe lines' : 'Markdown, CSV, TSV ou linhas com |'}</b>
          <textarea
            id="timeline-colar"
            rows="4"
            placeholder={en
              ? '| Date | Title | Text |\n| 1969 | Apollo 11 | Moon landing |'
              : '| Data | Título | Texto |\n| 1969 | Apollo 11 | Pouso na Lua |'}
            bind:value={linhas}></textarea>
        </label>
        <p class="studio-control-note">
          {en
            ? 'Accepts Markdown tables, CSV (, or ;), TSV, and date | title | text. Headers are detected automatically.'
            : 'Aceita tabelas Markdown, CSV (, ou ;), TSV e data | título | texto. Cabeçalhos são ignorados automaticamente.'}
        </p>
        <div class="timeline-acoes">
          <button type="button" class="primary" data-timeline-import onclick={colar}>{textos.import}</button>
          <button
            type="button"
            onclick={() => {
              mostrarImportar = false;
            }}
          >
            {en ? 'Close' : 'Fechar'}
          </button>
        </div>
      </section>
    {/if}
    {#if !dados.eventos.length}<p class="studio-control-note">{textos.vazio}</p>{/if}
    <ol class="timeline-eventos">
      {#each dados.eventos as item, indice (indice)}
        <li class:selecionado={indice === atual}>
          <button
            type="button"
            class="timeline-escolher"
            aria-pressed={indice === atual}
            aria-label={`${en ? 'Edit event' : 'Editar evento'} ${indice + 1}`}
            onclick={() => selecionar(indice)}
          >
            <span>{item.quando || '—'}</span><strong>
              {item.titulo || (en ? 'Untitled event' : 'Evento sem título')}
            </strong>
          </button>
          <div class="timeline-ordem">
            <button
              type="button"
              disabled={indice === 0}
              aria-label={`${en ? 'Move up event' : 'Subir evento'} ${indice + 1}`}
              onclick={() => mover(indice, -1)}
            >
              <Icon name="arrow-up" />
            </button><button
              type="button"
              disabled={indice === dados.eventos.length - 1}
              aria-label={`${en ? 'Move down event' : 'Descer evento'} ${indice + 1}`}
              onclick={() => mover(indice, 1)}
            >
              <Icon name="arrow-down" />
            </button><button
              type="button"
              aria-label={`${en ? 'Remove event' : 'Remover evento'} ${indice + 1}`}
              onclick={() => remover(indice)}
            >
              <Icon name="trash" />
            </button>
          </div>
        </li>
      {/each}
    </ol>
    {#if evento}
      <fieldset class="settings-subsection timeline-editor" disabled={enviandoImagem}>
        <legend>{en ? 'Event' : 'Evento'} {atual + 1}</legend>
        <div class="timeline-dupla">
          <label class="studio-control-field" for={`timeline-quando-${atual}`}>
            <b>{textos.quando}</b><input
              id={`timeline-quando-${atual}`}
              type="text"
              required
              value={evento.quando}
              oninput={(event) => editar('quando', event.currentTarget.value)}
            />
          </label>
          <label class="studio-control-field" for={`timeline-valor-${atual}`}>
            <b>{textos.valor}</b><input
              id={`timeline-valor-${atual}`}
              type="number"
              step="any"
              value={evento.valor ?? ''}
              oninput={(event) => {
                const input = event.currentTarget;
                editar(
                  'valor',
                  input.validity.badInput ? Number.NaN : input.value === '' ? undefined : Number(input.value),
                );
              }}
            />
          </label>
        </div>
        <label class="studio-control-field" for={`timeline-titulo-${atual}`}>
          <b>{textos.titulo}</b><input
            id={`timeline-titulo-${atual}`}
            type="text"
            required
            value={evento.titulo}
            oninput={(event) => editar('titulo', event.currentTarget.value)}
          />
        </label>
        <SettingsDisclosure
          title={en ? 'Event details' : 'Detalhes do evento'}
          summary={[evento.texto?.trim(), evento.imagem].filter(Boolean).length
            ? en
              ? 'Configured'
              : 'Configurado'
            : en
              ? 'Optional'
              : 'Opcional'}
        >
          <label class="studio-control-field" for={`timeline-texto-${atual}`}>
            <b>{textos.texto}</b><textarea
              id={`timeline-texto-${atual}`}
              rows="3"
              value={evento.texto ?? ''}
              oninput={(event) => editar('texto', event.currentTarget.value)}></textarea>
          </label>
          <p class="studio-control-note">
            {en
              ? 'Titles and text support formulas and LaTeX formatting.'
              : 'Títulos e textos aceitam fórmulas e formatação LaTeX.'}
          </p>
          <div class="studio-control-field">
            <b>{textos.imagem}</b>
            <input bind:this={arquivoInput} type="file" accept="image/*" hidden onchange={enviarArquivoImagem} />
            <div class="timeline-imagem-acoes">
              <button
                type="button"
                data-timeline-upload-image
                onclick={() => arquivoInput?.click()}
                disabled={enviandoImagem}
              >
                <Icon name="upload" />{enviandoImagem ? (en ? 'Uploading…' : 'Enviando…') : textos.enviarImagem}
              </button>
              {#if evento.imagem}
                <button
                  type="button"
                  data-timeline-remove-image
                  onclick={() => {
                    editar('imagem', '');
                    editar('alt', '');
                  }}
                >
                  {textos.removerImagem}
                </button>
              {/if}
            </div>
            {#if imagemAtualUrl}
              <img class="timeline-imagem-previa" src={imagemAtualUrl} alt={evento.alt ?? evento.titulo} />
              <label class="studio-control-field" for={`timeline-alt-${atual}`}>
                <b>{textos.alt}</b>
                <input
                  id={`timeline-alt-${atual}`}
                  type="text"
                  value={evento.alt ?? ''}
                  oninput={(event) => editar('alt', event.currentTarget.value)}
                />
              </label>
            {/if}
            {#if erroImagem}<p class="timeline-aviso" role="alert">{erroImagem}</p>{/if}
          </div>
        </SettingsDisclosure>
      </fieldset>
    {/if}
    {#if eventosAlteradosNaLinha && onrepartir}
      <div class="settings-subsection timeline-redistribuir" data-timeline-redistribuir-aviso role="status">
        <p class="studio-control-note">
          {en
            ? 'You changed the number of events in a split timeline. No text will be deleted. Redistribute slides to rebalance.'
            : 'Você alterou a quantidade de eventos de uma linha já repartida. Nenhum texto será apagado.'}
        </p>
        <button
          type="button"
          data-timeline-abrir-repartir
          onclick={() => {
            abrirPlanejador('repartir');
            onabrirferramenta?.('timelineLayout');
          }}
        >
          {en ? 'Split again' : 'Repartir de novo'}
        </button>
      </div>
    {/if}
  {:else if ferramenta === 'timelineLayout'}
    {#if dados.linha}
      <label class="studio-control-field" for="timeline-visao-linha">
        <b>{en ? 'Timeline view' : 'Visão da linha do tempo'}</b>
        <select
          id="timeline-visao-linha"
          value={dados.visaoLinha ?? 'trechos'}
          onchange={(event) => campo('visaoLinha', event.currentTarget.value as DadosTimeline['visaoLinha'])}
        >
          <option value="trechos">{en ? 'One segment per slide' : 'Um trecho por slide'}</option>
          <option value="inteira">{en ? 'Full timeline with focus' : 'Linha inteira com foco'}</option>
        </select>
      </label>
    {/if}
    <div class="studio-control-field">
      <b>{en ? 'Orientation' : 'Orientação'}</b>
      <div class="timeline-opcoes-grid" role="group" aria-label={en ? 'Orientation' : 'Orientação'}>
        <button
          type="button"
          class="settings-choice"
          aria-pressed={(dados.orientacao ?? 'horizontal') === 'horizontal'}
          onclick={() => campo('orientacao', 'horizontal')}
        >
          Horizontal
        </button>
        <button
          type="button"
          class="settings-choice"
          aria-pressed={dados.orientacao === 'vertical'}
          onclick={() => campo('orientacao', 'vertical')}
        >
          Vertical
        </button>
      </div>
    </div>
    <div class="studio-control-field">
      <b>{en ? 'Spacing' : 'Espaçamento'}</b>
      <div class="timeline-opcoes-grid" role="group" aria-label={en ? 'Spacing' : 'Espaçamento'}>
        <button
          type="button"
          class="settings-choice"
          aria-pressed={(dados.escala ?? 'uniforme') === 'uniforme'}
          onclick={() => campo('escala', 'uniforme')}
        >
          {en ? 'Equal' : 'Igual'}
        </button>
        <button
          type="button"
          class="settings-choice"
          aria-pressed={dados.escala === 'proporcional'}
          onclick={() => campo('escala', 'proporcional')}
        >
          {en ? 'Proportional' : 'Proporcional'}
        </button>
      </div>
    </div>
    <div class="settings-row studio-switch-row">
      <b>{en ? 'Show selected event details' : 'Mostrar o detalhe do evento selecionado'}</b>
      <button
        id="timeline-detalhe"
        class="settings-switch studio-settings-switch"
        type="button"
        role="switch"
        aria-label={en ? 'Show selected event details' : 'Mostrar o detalhe do evento selecionado'}
        aria-checked={dados.detalhe !== false}
        onclick={() => campo('detalhe', dados.detalhe === false)}
      >
        <span></span>
      </button>
    </div>
    <p class="studio-control-note">
      {en
        ? 'The details panel hides when it cannot fit the actual cell. Event order only changes when you choose Sort by date.'
        : 'O painel de detalhe é ocultado quando não cabe na célula real. A ordem dos eventos só muda ao escolher Ordenar por data.'}
    </p>
    {#if origemLinha && onrepartir}
      <section class="settings-subsection timeline-repartir" data-timeline-repartir>
        <h4 class="timeline-subtitulo">{en ? 'Multiple slides' : 'Vários slides'}</h4>
        {#if !estaRepartida}
          <div class="settings-row studio-switch-row">
            <b>{en ? 'Span multiple slides' : 'Ocupar vários slides'}</b>
            <button
              type="button"
              class="settings-switch studio-settings-switch"
              role="switch"
              data-timeline-repartir-abrir
              disabled={origemLinha.eventos.length < 2}
              aria-label={en ? 'Span multiple slides' : 'Ocupar vários slides'}
              aria-checked={painelRepartir === 'repartir'}
              onclick={() =>
                painelRepartir === 'repartir' ? (painelRepartir = 'nenhum') : abrirPlanejador('repartir')}
            >
              <span></span>
            </button>
          </div>
          {#if origemLinha.eventos.length < 2}
            <p class="studio-control-note">
              {en
                ? 'Add at least 2 events to split across slides.'
                : 'Adicione pelo menos 2 eventos para repartir em vários slides.'}
            </p>
          {/if}
        {:else}
          <p class="studio-control-note">
            {en
              ? `Active across ${origemLinha.trechos.length} slides (${origemLinha.eventos.length} events total).`
              : `Ativa em ${origemLinha.trechos.length} slides (${origemLinha.eventos.length} eventos no total).`}
          </p>
          <div class="timeline-acoes">
            <button type="button" data-timeline-repartir-abrir onclick={() => abrirPlanejador('repartir')}>
              {en ? 'Split again' : 'Repartir de novo'}
            </button>
            <button type="button" data-timeline-reunir-abrir onclick={() => abrirPlanejador('reunir')}>
              {en ? 'Merge into 1 slide' : 'Reunir de volta'}
            </button>
          </div>
        {/if}
        {#if painelRepartir === 'repartir'}
          <div class="timeline-planejador" data-timeline-planejador>
            <div class="timeline-opcoes-grid" role="group" aria-label={en ? 'Split by' : 'Repartir por'}>
              <button
                type="button"
                class="settings-choice"
                aria-pressed={modoRepartir === 'slides'}
                onclick={() => {
                  modoRepartir = 'slides';
                }}
              >
                {en ? 'By slides' : 'Por slides'}
              </button>
              <button
                type="button"
                class="settings-choice"
                aria-pressed={modoRepartir === 'eventosPorSlide'}
                onclick={() => {
                  modoRepartir = 'eventosPorSlide';
                }}
              >
                {en ? 'Events / slide' : 'Eventos / slide'}
              </button>
            </div>
            {#if modoRepartir === 'slides'}
              <div class="timeline-slider-campo">
                <div class="timeline-slider-topo">
                  <b>{en ? 'Slides' : 'Quantidade de slides'}</b><output>{quantidadeSlides} slides</output>
                </div>
                <input
                  id="timeline-qtd-slides"
                  data-timeline-qtd-slides
                  type="range"
                  min="2"
                  max={origemLinha.eventos.length}
                  step="1"
                  bind:value={quantidadeSlides}
                />
                <div class="timeline-slider-limites"><span>2</span><span>{origemLinha.eventos.length}</span></div>
              </div>
            {:else}
              <div class="timeline-slider-campo">
                <div class="timeline-slider-topo">
                  <b>{en ? 'Max events per slide' : 'Máximo por slide'}</b><output>{eventosPorSlide}</output>
                </div>
                <input
                  id="timeline-qtd-eventos"
                  data-timeline-qtd-eventos
                  type="range"
                  min="1"
                  max={Math.max(1, origemLinha.eventos.length - 1)}
                  step="1"
                  bind:value={eventosPorSlide}
                />
                <div class="timeline-slider-limites">
                  <span>1</span><span>{Math.max(1, origemLinha.eventos.length - 1)}</span>
                </div>
              </div>
            {/if}
            {#if previaReparticao && 'erro' in previaReparticao}
              <p class="timeline-aviso" data-timeline-repartir-erro role="alert">{previaReparticao.erro}</p>
            {:else if previaReparticao && 'previa' in previaReparticao}
              <div class="timeline-previa" data-timeline-previa>
                <b>{en ? 'Preview' : 'Prévia'} ({previaReparticao.previa.partes.length} slides)</b>
                <ol class="timeline-previa-slides" data-timeline-previa-slides>
                  <!-- As partes são arrays posicionais de eventos, sem identidade própria: o índice é o slide. -->
                  {#each previaReparticao.previa.partes as parte, indice (indice)}
                    <li>
                      <strong>Slide {indice + 1}</strong>
                      <span>
                        {parte.length}
                        {parte.length === 1 ? (en ? 'event' : 'evento') : en ? 'events' : 'eventos'} · {parte
                          .map((ev) => ev.quando || ev.titulo)
                          .join(', ')}
                      </span>
                    </li>
                  {/each}
                </ol>
              </div>
            {/if}
            <details class="timeline-colar timeline-quebras-detalhes">
              <summary>{en ? `Manual breaks (${quebras.length})` : `Quebras manuais (${quebras.length})`}</summary>
              <fieldset class="timeline-quebras" data-timeline-quebras>
                <legend class="sr-only">
                  {en ? 'Manual breaks (new slide before)' : 'Quebras manuais (novo slide antes de)'}
                </legend>
                <!-- Eventos não têm id; a quebra é definida pela posição, então o índice é a chave. -->
                {#each origemLinha.eventos as item, indice (indice)}
                  {#if indice > 0}
                    <label class="timeline-quebra-item">
                      <span>{en ? 'New slide before' : 'Novo slide antes de'}: {item.quando} · {item.titulo}</span>
                      <input
                        type="checkbox"
                        role="switch"
                        class="studio-switch-input"
                        data-timeline-quebra={indice}
                        checked={quebras.includes(indice)}
                        onchange={() => alternarQuebra(indice)}
                      />
                    </label>
                  {/if}
                {/each}
              </fieldset>
            </details>
            {#if erroRepartir}<p class="timeline-aviso" role="alert">{erroRepartir}</p>{/if}
            <div class="timeline-acoes">
              <button
                type="button"
                class="primary"
                data-timeline-aplicar-repartir
                disabled={!previaReparticao || !('previa' in previaReparticao) || !previaReparticao.valida}
                onclick={confirmarReparticao}
              >
                {en ? 'Apply split' : 'Aplicar repartição'}
              </button>
              <button
                type="button"
                onclick={() => {
                  painelRepartir = 'nenhum';
                }}
              >
                {en ? 'Cancel' : 'Cancelar'}
              </button>
            </div>
          </div>
        {:else if painelRepartir === 'reunir'}
          <div class="timeline-planejador" data-timeline-previa-reunir>
            <p class="studio-control-note">
              {en
                ? `Merge all ${origemLinha.eventos.length} events back into a single compact timeline on slide ${origemLinha.trechos[0]?.slideId ?? slideId}.`
                : `Reunir todos os ${origemLinha.eventos.length} eventos em uma única linha do tempo compacta no slide ${origemLinha.trechos[0]?.slideId ?? slideId}.`}
            </p>
            {#if erroRepartir}<p class="timeline-aviso" role="alert">{erroRepartir}</p>{/if}
            <div class="timeline-acoes">
              <button
                type="button"
                class="primary"
                data-timeline-aplicar-reunir
                disabled={!previaReparticao || !('previa' in previaReparticao) || !previaReparticao.valida}
                onclick={confirmarReparticao}
              >
                {en ? 'Confirm merge' : 'Confirmar reunião'}
              </button>
              <button
                type="button"
                onclick={() => {
                  painelRepartir = 'nenhum';
                }}
              >
                {en ? 'Cancel' : 'Cancelar'}
              </button>
            </div>
          </div>
        {/if}
      </section>
    {/if}
  {:else if ferramenta === 'timelineAppearance'}
    <div class="studio-control-field">
      <b>{en ? 'Visual style' : 'Estilo visual'}</b>
      <div class="timeline-opcoes-grid" role="group" aria-label={en ? 'Visual style' : 'Estilo visual'}>
        {#each estilosVisuais as item (item.id)}
          <button
            type="button"
            class="settings-choice"
            data-timeline-estilo-opcao={item.id}
            aria-pressed={(dados.estilo ?? 'classico') === item.id}
            onclick={() => campo('estilo', item.id)}
          >
            {item.label}
          </button>
        {/each}
      </div>
    </div>
    <div class="studio-control-field">
      <b>{en ? 'Marker' : 'Marcador'}</b>
      <div class="timeline-opcoes-grid" role="group" aria-label={en ? 'Marker' : 'Marcador'}>
        <button
          type="button"
          class="settings-choice"
          aria-pressed={(dados.marcador ?? 'circulo') === 'circulo'}
          onclick={() => campo('marcador', 'circulo')}
        >
          {en ? 'Circle' : 'Círculo'}
        </button>
        <button
          type="button"
          class="settings-choice"
          aria-pressed={dados.marcador === 'losango'}
          onclick={() => campo('marcador', 'losango')}
        >
          {en ? 'Diamond' : 'Losango'}
        </button>
      </div>
    </div>
    <div class="studio-control-field">
      <b>{en ? 'Highlight color' : 'Cor de destaque'}</b>
      <ColorControl
        label={en ? 'Highlight color' : 'Cor de destaque'}
        value={dados.cor ?? PADROES_TIMELINE.cor}
        kind="annotation"
        allowAlpha={false}
        linkHarmony
        oninput={(cor) => campo('cor', cor)}
      />
    </div>
    <div class="studio-control-actions">
      <button type="button" onclick={() => campo('cor', PADROES_TIMELINE.cor)}>
        {en ? 'Use deck ink' : 'Usar tinta do deck'}
      </button>
    </div>
  {:else}
    {#if dados.linha}
      <label class="studio-control-field" for="timeline-transicao">
        <b>{en ? 'Slide transition for this timeline' : 'Transição entre slides da linha'}</b>
        <select
          id="timeline-transicao"
          value={dados.transicao ?? 'deslizar'}
          onchange={(event) => campo('transicao', event.currentTarget.value as DadosTimeline['transicao'])}
        >
          <option value="deslizar">{en ? 'Slide (continuous)' : 'Deslizar'}</option>
          <option value="corte">{en ? 'Cut' : 'Corte'}</option>
        </select>
      </label>
    {/if}
    <div class="studio-control-field">
      <b>{en ? 'Event progression' : 'Avanço dos eventos'}</b>
      <div class="timeline-opcoes-grid" role="group" aria-label={en ? 'Event progression' : 'Avanço dos eventos'}>
        <button
          type="button"
          class="settings-choice"
          aria-pressed={(dados.revelacao ?? 'foco') === 'foco'}
          onclick={() => campo('revelacao', 'foco')}
        >
          {en ? 'Move focus' : 'Foco que avança'}
        </button>
        <button
          type="button"
          class="settings-choice"
          aria-pressed={dados.revelacao === 'um-a-um'}
          onclick={() => campo('revelacao', 'um-a-um')}
        >
          {en ? 'Reveal one by one' : 'Revelar um a um'}
        </button>
      </div>
    </div>
    {#if dados.eventos.length >= 2}
      {@const indiceDestaque = Math.max(0, Math.min(dados.eventos.length - 1, dados.destaque ?? 0))}
      <div class="timeline-slider-campo">
        <div class="timeline-slider-topo">
          <b>{en ? 'Initial highlighted event' : 'Evento em destaque inicial'}</b>
          <output>{indiceDestaque + 1}/{dados.eventos.length} · {dados.eventos[indiceDestaque]?.quando}</output>
        </div>
        <input
          id="timeline-destaque-slider"
          type="range"
          min="0"
          max={dados.eventos.length - 1}
          step="1"
          value={indiceDestaque}
          oninput={(event) => campo('destaque', Number(event.currentTarget.value))}
        />
        <div class="timeline-slider-limites">
          <span>{dados.eventos[0]?.quando || '1'}</span><span>
            {dados.eventos.at(-1)?.quando || String(dados.eventos.length)}
          </span>
        </div>
      </div>
    {:else}
      <p class="studio-control-note">
        {en
          ? 'Add at least 2 events to choose the initial highlight.'
          : 'Adicione pelo menos 2 eventos para escolher o destaque inicial.'}
      </p>
    {/if}
    <p class="studio-control-note">
      {en
        ? 'The initial highlight is also used in thumbnails and printing.'
        : 'O destaque inicial também é usado em miniaturas e impressão.'}
    </p>
  {/if}
  {#if semDatas}<p class="timeline-aviso" role="status">
      {en
        ? 'No numeric dates: equal spacing is shown. Enter a four-digit year or a numeric value.'
        : 'Sem datas numéricas: o espaçamento exibido é igual. Informe um ano de quatro dígitos ou um valor numérico.'}
    </p>{:else if datasAusentes}<p class="timeline-aviso" role="status">
      {en
        ? 'Some events have no numeric date and use equal-spacing positions. Enter a numeric value for those events.'
        : 'Alguns eventos não têm data numérica e usam posições de espaçamento igual. Informe um valor numérico nesses eventos.'}
    </p>{/if}
  {#if baixaLegibilidade}<p class="timeline-aviso" role="status">
      {en
        ? 'The actual cell cannot display all titles. Increase the cell or reduce the number of events.'
        : 'A célula real não comporta todos os títulos. Aumente a célula ou distribua o conteúdo em menos eventos.'}
    </p>{/if}
  {#if erro}<p class="timeline-aviso" role="alert">{erro}</p>{/if}
  {#if mensagem}<p class="studio-control-note" role="status">{mensagem}</p>{/if}
</div>

<style>
  .timeline-estudio {
    min-width: 0;
  }
  .timeline-acoes {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 16px;
  }
  .timeline-acoes button {
    font-size: var(--font-size-sm);
  }
  .timeline-eventos {
    list-style: none;
    padding: 0;
    margin: 0 0 24px;
  }
  .timeline-eventos li {
    display: flex;
    align-items: center;
    gap: 4px;
    border-radius: 4px;
  }
  .timeline-eventos li.selecionado {
    background: var(--selected);
  }
  .timeline-escolher {
    display: flex;
    flex: 1;
    justify-content: flex-start;
    gap: 8px;
    min-width: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    text-align: left;
    padding: 10px 6px;
    font-size: var(--font-size-sm);
  }
  .timeline-escolher span {
    flex: none;
    max-width: 8ch;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
  .timeline-escolher strong {
    font-weight: 600;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .timeline-ordem {
    display: flex;
    gap: 2px;
    flex: none;
  }
  .timeline-ordem button {
    border: 0;
    background: transparent;
    min-width: 28px;
    min-height: 28px;
    padding: 4px;
  }
  .timeline-ordem button :global(svg) {
    width: 14px;
    height: 14px;
  }
  .timeline-editor {
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  .timeline-editor legend {
    font-size: 12px;
    font-weight: 700;
    margin-bottom: 12px;
  }
  .timeline-dupla {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .studio-control-field {
    display: flex;
    flex-direction: column;
    gap: 7px;
    margin: 0 0 16px;
    min-width: 0;
  }
  .studio-control-field b {
    font-size: var(--font-size-sm);
    font-weight: 600;
  }
  input,
  select,
  textarea {
    width: 100%;
    min-width: 0;
  }
  textarea {
    resize: vertical;
    min-height: 72px;
  }
  .studio-control-note {
    margin: 8px 0 16px;
    font-size: var(--font-size-sm);
    line-height: 1.5;
    color: var(--muted);
  }
  .timeline-colar {
    margin-top: 12px;
  }
  .timeline-colar summary {
    cursor: pointer;
    font-size: var(--font-size-sm);
    font-weight: 600;
    margin-bottom: 12px;
  }
  .timeline-aviso {
    font-size: var(--font-size-sm);
    line-height: 1.5;
    padding: 12px 0;
    margin: 16px 0;
    color: var(--ink);
  }
  .timeline-repartir,
  .timeline-redistribuir,
  .timeline-importar {
    margin-top: 24px;
  }
  .timeline-subtitulo {
    margin: 0 0 8px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: var(--ink);
  }
  .timeline-planejador {
    margin-top: 12px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .timeline-opcoes-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }
  .timeline-opcoes-grid .settings-choice {
    min-height: 38px;
    justify-content: center;
    text-align: center;
    font-size: var(--font-size-sm);
    border-radius: 4px;
  }
  .timeline-slider-campo {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0 0 8px;
  }
  .timeline-slider-topo {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    font-size: var(--font-size-sm);
  }
  .timeline-slider-topo b {
    font-weight: 600;
  }
  .timeline-slider-topo output {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .timeline-slider-campo input[type='range'] {
    width: 100%;
    accent-color: var(--accent);
  }
  .timeline-slider-limites {
    display: flex;
    justify-content: space-between;
    font-size: 11px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .timeline-imagem-acoes {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: center;
  }
  .timeline-imagem-previa {
    display: block;
    width: 100%;
    max-height: 120px;
    object-fit: contain;
    border-radius: 4px;
    background: var(--selected);
    padding: 4px;
    margin-top: 6px;
  }
  .timeline-quebras-detalhes {
    margin-top: 4px;
    margin-bottom: 8px;
  }
  .timeline-quebras {
    border: 0;
    margin: 0 0 12px;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .timeline-quebra-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: var(--font-size-sm);
    cursor: pointer;
  }
  .timeline-quebra-item span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .timeline-previa {
    margin: 0;
  }
  .timeline-previa b {
    display: block;
    font-size: var(--font-size-sm);
    font-weight: 600;
    margin-bottom: 8px;
  }
  .timeline-previa-slides {
    margin: 0;
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: var(--font-size-sm);
    line-height: 1.4;
  }
  .timeline-previa-slides span {
    color: var(--muted);
    margin-left: 4px;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    border: 0;
  }
</style>
