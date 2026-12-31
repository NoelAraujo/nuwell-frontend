<script lang="ts">
  /**
   * O assistente de IA numa janela que flutua sobre o editor, sem bloqueá-lo: o pedido,
   * o acompanhamento ao vivo e, atrás de um botão, só o que é configuração de IA.
   * Texto do modelo entra só como texto, nunca como HTML.
   */
  import { tick, untrack } from 'svelte';
  import '../../styles/global-settings.css';
  import { assistente, type Provedor } from '../harness/assistente.svelte';
  import { BLOCOS, LIMITE_DO_PEDIDO, MODELOS_DE_PEDIDO, OPCOES_PADRAO } from '../harness/opcoes';
  import { txt } from '../harness/textos';
  import { t } from '../state/idioma.svelte';
  import JanelaFlutuante from '../windows/JanelaFlutuante.svelte';
  import './assistente-janela.css';
  import AssistenteOpcoes, { mudar, NOME_DO_DESTINO } from './AssistenteOpcoes.svelte';
  import AssistenteTurno from './AssistenteTurno.svelte';
  import Icon from './Icon.svelte';

  const memoria = assistente.memoria;

  const opcoes = $derived(assistente.opcoes);
  const execucao = $derived(assistente.execucao);
  const rodando = $derived(assistente.rodando);
  const emOpcoes = $derived(!!memoria.visao.opcoes);
  const provedorAtual = $derived<Provedor>(assistente.destino?.provedor ?? 'local');

  const turnos = $derived(assistente.turnos);
  const podeEnviar = $derived(
    !rodando && !assistente.enviando && assistente.conexao === 'pronto' && !!(assistente.pedido.trim() || assistente.pdf) &&
      opcoes.blocosDesligados.length < BLOCOS.length,
  );
  let erroDoPedido = $state('');
  $effect(() => {
    if (memoria.aberta) untrack(() => void Promise.all([assistente.consultar(), assistente.carregarDestino()]));
  });

  let fio = $state<HTMLDivElement>();
  // Acompanha o fim da conversa, a não ser que a pessoa tenha rolado para cima.
  let noFim = true;
  let fioVisto: HTMLDivElement | undefined;
  let turnosVistos = 0;
  function aoRolar() {
    if (fio) noFim = fio.scrollHeight - fio.scrollTop - fio.clientHeight < 40;
  }
  $effect(() => {
    const ultimoTurno = turnos.at(-1);
    const ultimo = ultimoTurno?.execucao;
    void [
      ultimo?.passos.map((p) => (p.tipo === 'ferramenta' ? p.pronta : p.texto)),
      ultimo?.fim,
      ultimo?.propostas.length,
      ultimo?.slides.join(),
      ultimoTurno?.conferencia?.fase,
      ultimoTurno?.conferencia?.itens.length,
    ];
    const caixa = fio;
    const total = turnos.length;
    if (!caixa) return;
    // Um turno novo, ou a conversa que volta à tela, começa pelo fim.
    if (caixa !== fioVisto || total !== turnosVistos) noFim = true;
    fioVisto = caixa;
    turnosVistos = total;
    if (noFim) void tick().then(() => (caixa.scrollTop = caixa.scrollHeight));
  });

  let campoDoPedido = $state<HTMLTextAreaElement>();
  function preencher(texto: string) {
    assistente.pedido = texto;
    // Deixa o trecho entre colchetes já selecionado, para a pessoa só digitar o tema.
    void tick().then(() => {
      const inicio = texto.indexOf('[');
      const fim = inicio >= 0 ? texto.indexOf(']', inicio) : -1;
      campoDoPedido?.focus();
      if (inicio >= 0 && fim > inicio) campoDoPedido?.setSelectionRange(inicio, fim + 1);
    });
  }
  function usarModeloPronto(indice: number) {
    const modelo = MODELOS_DE_PEDIDO[indice];
    if (!modelo) return;
    // Parte dos padrões de conteúdo, mas não apaga material nem instruções.
    const { slides, duracao, publico, estilo, idioma, interacoes, atividadesDesligadas, blocosDesligados } = OPCOES_PADRAO;
    Object.assign(assistente.opcoes, { slides, duracao, publico, estilo, idioma, interacoes, atividadesDesligadas, blocosDesligados }, modelo.opcoes);
    assistente.gravarOpcoes();
    preencher(modelo.pedido);
  }

  /** O mesmo teto do harness (`MAX_PDF`). */
  const LIMITE_DO_PDF = 24 * 1024 * 1024;

  async function anexar(evento: Event) {
    const campo = evento.currentTarget as HTMLInputElement;
    const arquivo = campo.files?.[0];
    campo.value = '';
    if (!arquivo) return;
    if (arquivo.type === 'application/pdf' || /\.pdf$/i.test(arquivo.name)) {
      const grande = arquivo.size > LIMITE_DO_PDF;
      erroDoPedido = grande ? txt('O PDF é grande demais: use no máximo 24 MB.', 'The PDF is too large: use up to 24 MB.') : '';
      assistente.pdf = grande ? null : arquivo;
      return;
    }
    const texto = await arquivo.text();
    if (texto.length > LIMITE_DO_PEDIDO) {
      erroDoPedido = txt(
        `O material é grande demais: use um texto de até ${LIMITE_DO_PEDIDO.toLocaleString('pt-BR')} caracteres.`,
        `The material is too large: use up to ${LIMITE_DO_PEDIDO.toLocaleString('en-US')} characters.`,
      );
      return;
    }
    erroDoPedido = '';
    mudar('material', texto);
  }

  async function enviar() {
    if (!podeEnviar) return;
    erroDoPedido = '';
    try {
      await assistente.enviar();
    } catch (erro) {
      erroDoPedido = (erro as Error).message || txt('Não foi possível enviar o pedido. Confira se o assistente está ligado.', 'The request could not be sent. Check that the assistant is running.');
    }
  }
  function teclas(evento: KeyboardEvent) {
    if (evento.key !== 'Enter' || evento.shiftKey || evento.isComposing) return;
    evento.preventDefault();
    void enviar();
  }

  let mostrarConversas = $state(false);
  let buscaConversa = $state('');
  const conversasFiltradas = $derived.by(() => {
    const q = buscaConversa.trim().toLowerCase();
    if (!q) return assistente.conversas;
    return assistente.conversas.filter((c) => c.falas.some((f) => f.p.toLowerCase().includes(q)));
  });
  const emConversas = $derived(mostrarConversas && !emOpcoes);
  const dataDaConversa = (quando: number) =>
    new Date(quando).toLocaleString(txt('pt-BR', 'en-US'), { dateStyle: 'short', timeStyle: 'short' });
  function novaConversa() {
    assistente.novaConversa();
    erroDoPedido = '';
    buscaConversa = '';
    mostrarConversas = false;
    mostrarOpcoes(false);
    void tick().then(() => campoDoPedido?.focus());
  }
  function abrirConversa(id: string) {
    assistente.abrirConversa(id);
    mostrarConversas = false;
  }

  function mostrarOpcoes(sim: boolean) {
    memoria.definirVisao({ opcoes: sim });
  }
</script>

<JanelaFlutuante {memoria} redimensionarPorBordas titulo={txt('Assistente de IA', 'AI assistant')} className="global-settings assistente-janela">
  {#snippet acoes()}
    <span class="selo" title={assistente.modelo?.nome}>{assistente.modelo?.nome ?? ''}</span>
    {#if assistente.modelo?.pensa === false}
      <span class="selo selo-sem-pensamento" title={txt('Este modelo responde sem pensar antes.', 'This model answers without thinking first.')}>{txt('sem raciocínio', 'no reasoning')}</span>
    {/if}
    <button type="button" class="botao-opcoes" disabled={rodando} aria-label={txt('Nova conversa', 'New conversation')} title={txt('Nova conversa', 'New conversation')} onclick={novaConversa}>
      <Icon name="plus" />
    </button>
    <button type="button" class="botao-opcoes" aria-pressed={emConversas} aria-label={txt('Conversas anteriores', 'Past conversations')} title={txt('Conversas anteriores', 'Past conversations')} onclick={() => { mostrarConversas = !emConversas; mostrarOpcoes(false); }}>
      <Icon name="clock" />
    </button>
    <button type="button" class="botao-opcoes" aria-pressed={emOpcoes} aria-label={txt('Opções do assistente', 'Assistant options')} title={txt('Opções', 'Options')} onclick={() => { mostrarConversas = false; mostrarOpcoes(!emOpcoes); }}>
      <Icon name="sliders" />
    </button>
  {/snippet}

  <div class="corpo">
    {#if assistente.conexao !== 'pronto'}
      <p class="alerta" data-conexao={assistente.conexao} role="status">
        {#if assistente.conexao === 'verificando'}{txt('Procurando o assistente neste computador.', 'Looking for the assistant on this computer.')}
        {:else if assistente.conexao === 'sem-harness'}{txt('O harness não está ligado. O editor continua funcionando normalmente. Ele liga junto com npm run dev; para ligar à parte, rode: npm run harness', 'The harness is not running. The editor keeps working. To use the assistant, run: npm run harness')}
        {:else if assistente.conexao === 'sem-ollama'}{assistente.estado?.ollama.erro}
        {:else}{txt('Não há um modelo com ferramentas disponível.', 'There is no model with tool support available.')}{/if}
      </p>
    {:else}<span data-conexao="pronto" hidden></span>{/if}

    {#if emOpcoes}
      <div class="topo-opcoes">
        <strong>{txt('Opções do assistente', 'Assistant options')}</strong>
        <button type="button" class="botao-voltar" onclick={() => mostrarOpcoes(false)}>{t('assistant.backToChat')}</button>
      </div>
      <AssistenteOpcoes />
    {:else if emConversas}
      <div class="topo-opcoes">
        <strong>{txt('Conversas anteriores', 'Past conversations')}</strong>
        <button type="button" class="botao-voltar" onclick={() => (mostrarConversas = false)}>{t('assistant.backToChat')}</button>
      </div>
      {#if assistente.conversas.length}
        <input
          type="search"
          class="busca-conversa"
          bind:value={buscaConversa}
          placeholder={t('assistant.searchConversationPlaceholder')}
          aria-label={t('assistant.searchConversation')}
        />
        {#if conversasFiltradas.length}
          <ul class="conversas">
            {#each conversasFiltradas as conversa (conversa.id)}
              <li class:atual={conversa.id === assistente.conversaAtual}>
                <button type="button" class="abrir" disabled={rodando && conversa.id !== assistente.conversaAtual} onclick={() => abrirConversa(conversa.id)}>
                  <span>{conversa.falas[0]?.p}</span>
                  <small>{dataDaConversa(conversa.data)}</small>
                </button>
                <button type="button" class="botao-opcoes" disabled={rodando && conversa.id === assistente.conversaAtual} aria-label={txt('Apagar esta conversa', 'Delete this conversation')} title={txt('Apagar esta conversa', 'Delete this conversation')} onclick={() => assistente.apagarConversa(conversa.id)}>
                  <Icon name="trash" />
                </button>
              </li>
            {/each}
          </ul>
        {:else}
          <div class="conversas-vazio">
            <p class="ajuda">{t('assistant.noConversationsFound')}</p>
            <button type="button" class="quiet-button" onclick={() => (buscaConversa = '')}>{t('assistant.clearSearch')}</button>
          </div>
        {/if}
      {:else}
        <p class="ajuda">{txt('Ainda não há conversas guardadas desta apresentação.', 'There are no saved conversations for this presentation yet.')}</p>
      {/if}
    {:else}
      <div class="fio" bind:this={fio} onscroll={aoRolar}>
        {#if !turnos.length}
          <div class="mensagem">
            <div class="mensagem-topo">
              <span class="mensagem-avatar" aria-hidden="true"><Icon name="robot" /></span>
              <span class="mensagem-autor">{txt('Assistente', 'Assistant')}</span>
            </div>
            <div class="balao">
              <p class="fala">{txt('Oi! Diga o que você quer fazer com os slides. Eu posso mudar o visual, criar atividades, corrigir o português, contar o que há na aula e conversar antes de mexer.', 'Hi! Tell me what you want to do with the slides.')}</p>
            </div>
          </div>
          <div class="sugestoes">
            {#each [txt('Tem algum slide ruim?', 'Is any slide bad?'), txt('Faça um resumo deste slide.', 'Summarize this slide.'), txt('Crie um quiz sobre este slide.', 'Create a quiz about this slide.'), txt('Corrija o português deste slide.', 'Fix the grammar on this slide.')] as sugestao (sugestao)}
              <button type="button" onclick={() => preencher(sugestao)}>{sugestao}</button>
            {/each}
            {#each MODELOS_DE_PEDIDO as modelo, i (modelo.pt)}
              <button type="button" onclick={() => usarModeloPronto(i)}>{txt(modelo.pt, modelo.en)}</button>
            {/each}
          </div>
        {/if}

        {#each turnos as turno, n (turno.id)}
          <AssistenteTurno {turno} ultimo={n === turnos.length - 1} />
        {/each}
        {#if assistente.falhaAoAplicar}<p class="alerta" role="alert">{assistente.falhaAoAplicar}</p>{/if}
      </div>

      {#if erroDoPedido}<p class="alerta" role="alert">{erroDoPedido}</p>{/if}
      {#if rodando && execucao?.falhaAoCancelar}<p class="alerta" role="alert">{txt('Não foi possível cancelar. Tente de novo.', 'The run could not be cancelled. Try again.')}</p>{/if}
      {#if opcoes.material.trim()}
        <p class="resumo">{txt('Há material de apoio anexado.', 'Support material is attached.')} <button type="button" class="quiet-button" onclick={() => { mudar('material', ''); erroDoPedido = ''; }}>{txt('Remover', 'Remove')}</button></p>
      {/if}
      {#if assistente.pdf}
        <p class="resumo">{txt(`O PDF “${assistente.pdf.name}” será convertido em slides.`, `“${assistente.pdf.name}” will be turned into slides.`)} <button type="button" class="quiet-button" onclick={() => (assistente.pdf = null)}>{txt('Remover', 'Remove')}</button></p>
        <fieldset class="modo-pdf">
          <legend>{txt('Como montar os slides', 'How to build the slides')}</legend>
          <label><input type="radio" name="modo-pdf" value="fiel" bind:group={assistente.modoPdf} /><span><strong>{txt('Fiel ao PDF', 'Faithful to the PDF')}</strong> {txt('Mesma ordem e montagem do professor.', 'Same order and arrangement as the original.')}</span></label>
          <label><input type="radio" name="modo-pdf" value="melhorado" bind:group={assistente.modoPdf} /><span><strong>{txt('Melhorado', 'Improved')}</strong> {txt('Texto ao lado do desenho e exemplos em caixa.', 'Text beside the drawing and examples in boxes.')}</span></label>
          <label><input type="radio" name="modo-pdf" value="guiada" bind:group={assistente.modoPdf} /><span><strong>{txt('Aula guiada', 'Guided lesson')}</strong> {txt('Reescreve tudo: uma ideia por slide e contas passo a passo. Para física e matemática; leva alguns minutos.', 'Rewrites everything: one idea per slide, step-by-step derivations. For physics and math; takes a few minutes.')}</span></label>
        </fieldset>
      {/if}
      {#if provedorAtual !== 'local' && provedorAtual !== 'strata'}<p class="alerta">{txt(`A conversa vai para o ${NOME_DO_DESTINO[provedorAtual]}. O conteúdo sai do seu computador.`, `This conversation goes to ${NOME_DO_DESTINO[provedorAtual]}.`)}</p>{/if}
      {#if turnos.length > 0 && !rodando}
        <div class="acoes-rapidas" aria-label={t('assistant.quickActions')}>
          {#each [
            [t('assistant.quickSimplify'), t('assistant.quickSimplifyPrompt')],
            [t('assistant.quickGrammar'), t('assistant.quickGrammarPrompt')],
            [t('assistant.quickQuiz'), t('assistant.quickQuizPrompt')],
          ] as [rotuloChip, textoChip] (rotuloChip)}
            <button type="button" class="chip-rapido" onclick={() => preencher(textoChip)}>{rotuloChip}</button>
          {/each}
        </div>
      {/if}
      <div class="compor">
        <textarea bind:this={campoDoPedido} id="assistente-pedido" data-foco-inicial rows="2" bind:value={assistente.pedido} onkeydown={teclas}
          aria-label={txt('Sua mensagem', 'Your message')} placeholder={turnos.length ? txt('Responda ou peça outra coisa.', 'Reply or ask for something else.') : txt('O que você quer fazer?', 'What do you want to do?')}></textarea>
        <div class="barrinha">
          <label class="anexo" title={txt('Anexar um PDF para virar slides, ou um texto de apoio', 'Attach a PDF to turn into slides, or support text')}><Icon name="upload" /><span>{txt('Anexar', 'Attach')}</span><input type="file" accept=".pdf,.txt,.md,text/*,application/pdf" hidden onchange={anexar} /></label>
          <button
            type="button"
            class="modo-edicao"
            aria-pressed={assistente.ajustes.aplicarAutomatico}
            title={t('assistant.alwaysEditTitle')}
            onclick={() => {
              assistente.ajustes.aplicarAutomatico = !assistente.ajustes.aplicarAutomatico;
              assistente.gravarAjustes();
            }}
          >
            {assistente.ajustes.aplicarAutomatico ? t('assistant.alwaysEdit') : t('assistant.askFirst')}
          </button>
          {#if rodando}
            <button type="button" class="primario" disabled={execucao?.cancelando} onclick={() => assistente.cancelar()}>{txt('Parar', 'Stop')}</button>
          {:else}
            <button type="button" class="primario" disabled={!podeEnviar} onclick={enviar}>{txt('Enviar', 'Send')}</button>
          {/if}
        </div>
      </div>
    {/if}
  </div>
</JanelaFlutuante>

<style>
  :global(dialog.assistente-janela) {
    white-space: normal;
    text-align: start;
  }
  :global(dialog.janela-flutuante.global-settings.assistente-janela .janela-titulo) {
    max-width: none;
    white-space: nowrap;
  }
  .selo {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    height: 24px;
    max-width: 140px;
    padding: 0 9px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface-sunken);
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 500;
    line-height: 1;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .selo-sem-pensamento {
    max-width: none;
    border-style: dashed;
    background: transparent;
    opacity: 0.8;
  }
  .busca-conversa {
    width: 100%;
    height: 32px;
    padding: 0 10px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-control);
    background: var(--surface-sunken);
    color: var(--ink);
    font: inherit;
    font-size: var(--font-size-sm);
    outline: 0;
  }
  .busca-conversa:focus {
    border-color: var(--accent);
    background: var(--panel);
  }
  .conversas-vazio {
    display: grid;
    justify-items: center;
    gap: 8px;
    padding: 18px 12px;
    border: 1px dashed var(--line-strong);
    border-radius: var(--radius-control);
    text-align: center;
  }
  .acoes-rapidas {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .chip-rapido {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 24px;
    min-height: 24px;
    padding: 0 9px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--panel);
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 500;
    line-height: 1;
  }
  .chip-rapido:hover {
    border-color: color-mix(in srgb, var(--accent) 42%, var(--line));
    background: var(--accent-soft);
    color: var(--accent);
  }
  .botao-opcoes {
    display: grid;
    width: 30px;
    height: 30px;
    min-height: 0;
    padding: 0;
    place-items: center;
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--ink);
    cursor: pointer;
  }
  .botao-opcoes:hover,
  .botao-opcoes[aria-pressed='true'] {
    background: var(--surface-hover);
  }
  .botao-opcoes :global(svg),
  .anexo :global(svg) {
    width: 17px;
    height: 17px;
  }
  .corpo {
    display: flex;
    /* A janela corta o que passa da altura dela: a rolagem é daqui. */
    height: 100%;
    box-sizing: border-box;
    flex-direction: column;
    gap: 12px;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
    padding: 16px;
    font-size: var(--font-size-md);
    line-height: 1.45;
  }
  .corpo > :global(*) {
    flex: none;
  }
  .resumo {
    padding: 9px 11px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
    font-size: var(--font-size-sm);
  }
  .modo-pdf {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 9px 11px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
  }
  .modo-pdf legend {
    padding: 0 4px;
    color: var(--muted);
  }
  .modo-pdf label {
    display: flex;
    gap: 8px;
    align-items: baseline;
    cursor: pointer;
  }
  .modo-pdf input {
    flex: none;
    accent-color: var(--accent);
  }
  .compor {
    border: 1px solid var(--line-strong);
    border-radius: 12px;
    background: var(--surface-sunken);
    transition:
      border-color 140ms ease,
      background-color 140ms ease,
      box-shadow 140ms ease;
  }
  .compor:focus-within {
    border-color: var(--accent);
    background: var(--panel);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 14%, transparent);
  }
  .compor textarea {
    border: 0;
    outline: 0;
    background: none;
    resize: none;
    line-height: 1.45;
  }
  .barrinha,
  .topo-opcoes {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .topo-opcoes {
    padding-bottom: 10px;
    border-bottom: 1px solid var(--line);
  }
  .topo-opcoes strong {
    font-size: var(--font-size-md);
    font-weight: 650;
  }
  .botao-voltar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 28px;
    min-height: 28px;
    padding: 0 11px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-xs);
    font-weight: 500;
    line-height: 1;
    box-shadow: var(--shadow-control);
    cursor: pointer;
    white-space: nowrap;
  }
  .botao-voltar:hover {
    background: var(--surface-hover);
    border-color: var(--n-300, var(--line-strong));
  }
  .barrinha {
    justify-content: flex-start;
    padding: 6px 8px 8px;
    gap: 6px;
  }
  .barrinha .primario {
    margin-inline-start: auto;
    border-radius: 999px;
    padding: 6px 14px;
    min-height: 30px;
  }
  .anexo {
    display: flex;
    align-items: center;
    gap: 5px;
    min-height: 28px;
    padding: 0 8px;
    border-radius: var(--radius-md);
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 500;
    cursor: pointer;
  }
  .anexo:hover {
    background: var(--surface-hover);
    color: var(--ink);
  }
  .modo-edicao {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 28px;
    padding: 0 9px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface-sunken);
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 500;
    white-space: nowrap;
  }
  .modo-edicao:hover {
    background: var(--surface-hover);
    color: var(--ink);
  }
  .modo-edicao[aria-pressed='true'] {
    border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 600;
  }
  .sugestoes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(165px, 1fr));
    gap: 8px;
  }
  .sugestoes button {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    min-height: 36px;
    padding: 8px 11px;
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    background: var(--surface-sunken);
    color: var(--ink);
    font-size: var(--font-size-sm);
    font-weight: 500;
    text-align: left;
    line-height: 1.3;
    transition:
      border-color 120ms ease,
      background-color 120ms ease;
  }
  .sugestoes button:hover {
    border-color: color-mix(in srgb, var(--accent) 42%, var(--line));
    background: var(--accent-soft);
  }
  .fio {
    display: flex;
    min-height: 0;
    flex-direction: column;
    gap: 14px;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding-block-end: 4px;
  }
  .fio > :global(*) {
    flex: none;
  }
  .corpo > .fio {
    flex: 1 1 0;
  }
  .botao-opcoes:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .conversas {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .conversas li {
    display: flex;
    align-items: center;
    gap: 6px;
    padding-inline-end: 6px;
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    background: var(--surface-sunken);
    transition:
      border-color 120ms ease,
      background-color 120ms ease;
  }
  .conversas li:hover {
    border-color: var(--line-strong);
    background: var(--surface-hover);
  }
  .conversas li.atual {
    border-color: color-mix(in srgb, var(--accent) 42%, var(--line));
    background: var(--accent-soft);
  }
  .conversas .abrir {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: flex-start;
    justify-content: flex-start;
    gap: 2px;
    height: auto;
    min-width: 0;
    padding: 9px 11px;
    border: 0;
    background: none;
    color: var(--ink);
    font-weight: 500;
    text-align: left;
    cursor: pointer;
  }
  .conversas .abrir span {
    display: block;
    width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .conversas .abrir small {
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 400;
  }
</style>
