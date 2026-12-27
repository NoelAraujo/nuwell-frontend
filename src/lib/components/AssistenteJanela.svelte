<script lang="ts">
  /**
   * O assistente de IA numa janela que flutua sobre o editor, sem bloqueá-lo: o pedido,
   * o acompanhamento ao vivo e, atrás de um botão, só o que é configuração de IA.
   * Texto do modelo entra só como texto, nunca como HTML.
   */
  import { tick, untrack } from 'svelte';
  import '../../styles/global-settings.css';
  import { assistente, ErroDoHarness, type Execucao, type Provedor } from '../harness/assistente.svelte';
  import { ATIVIDADES, BLOCOS, ESTILOS, LIMITE_DO_PEDIDO, MODELOS_DE_PEDIDO, OPCOES_PADRAO, PUBLICOS, type Opcoes } from '../harness/opcoes';
  import { descreverEtapa, descreverFim, nomeDaFerramenta, txt } from '../harness/textos';
  import { autossave } from '../projetos/autossave.svelte';
  import { editor } from '../state/editor.svelte';
  import JanelaFlutuante from '../windows/JanelaFlutuante.svelte';
  import DeckSlide from './DeckSlide.svelte';
  import Icon from './Icon.svelte';

  const memoria = assistente.memoria;
  const GRUPOS_DE_BLOCOS: readonly (readonly [string, string, readonly string[]])[] = [
    ['Texto e destaque', 'Text and highlights', ['titulo', 'texto', 'lista', 'caixa', 'citacao', 'indicador', 'vazado', 'dinamico']],
    ['Ciências e dados', 'Science and data', ['equacao', 'codigo', 'tabela', 'grafos', 'cena3d', 'fonte']],
    ['Imagem e movimento', 'Images and motion', ['figura', 'formas', 'timeline', 'comparacao', 'video', 'objeto3d', 'dispositivo']],
    ['Participação da turma', 'Class participation', ['atividade', 'relogio']],
  ];
  const DESTINOS: readonly (readonly [Provedor, string, string])[] = [
    ['local', 'Neste computador', 'On this computer'],
    ['openrouter', 'OpenRouter', 'OpenRouter'],
    ['deepseek', 'DeepSeek', 'DeepSeek'],
  ];
  const NOME_DO_DESTINO: Record<Provedor, string> = { local: '', openrouter: 'OpenRouter', deepseek: 'DeepSeek' };

  const opcoes = $derived(assistente.opcoes);
  const execucao = $derived(assistente.execucao);
  const rodando = $derived(assistente.rodando);
  const emOpcoes = $derived(!!memoria.visao.opcoes);
  const provedorAtual = $derived<Provedor>(assistente.destino?.provedor ?? 'local');

  const turnos = $derived(assistente.turnos);
  const podeEnviar = $derived(
    !rodando && !assistente.enviando && assistente.conexao === 'pronto' && !!assistente.pedido.trim() &&
      opcoes.blocosDesligados.length < BLOCOS.length,
  );
  let erroDoPedido = $state('');
  $effect(() => {
    if (memoria.aberta) untrack(() => void Promise.all([assistente.consultar(), assistente.carregarDestino()]));
  });
  // A prévia é o próprio slide do editor, reduzido: muda quando a mudança entra nele.
  const numeroDaPrevia = $derived(Math.min(editor.slides.length, execucao?.slide || editor.active + 1));
  const slideDaPrevia = $derived(editor.slides[numeroDaPrevia - 1]);
  let larguraDaPrevia = $state(0);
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

  let fio = $state<HTMLDivElement>();
  // Acompanha o fim da conversa, a não ser que a pessoa tenha rolado para cima.
  $effect(() => {
    const ultimo = turnos.at(-1)?.execucao;
    void [turnos.length, ultimo && fala(ultimo), ultimo?.passos.length, ultimo?.fim, ultimo?.propostas.length];
    const caixa = fio;
    if (!caixa) return;
    void tick().then(() => (caixa.scrollTop = caixa.scrollHeight));
  });
  /** Perguntou e recebeu texto ou proposta, sem nenhum comando: é conversa. */
  const CAMPOS: Record<string, readonly [string, string]> = {
    titulo: ['Título', 'Title'], subtitulo: ['Subtítulo', 'Subtitle'], texto: ['Texto', 'Text'], legenda: ['Legenda', 'Caption'],
    pergunta: ['Pergunta', 'Question'], itens: ['Item', 'Item'], opcoes: ['Opção', 'Option'],
  };

  function mudar<K extends keyof Opcoes>(chave: K, valor: Opcoes[K]) {
    assistente.opcoes[chave] = valor;
    assistente.gravarOpcoes();
  }
  /** Liga ou desliga um ou vários itens de uma vez. */
  function permitir(chave: 'blocosDesligados' | 'atividadesDesligadas', itens: readonly string[], ligado: boolean) {
    const sem = assistente.opcoes[chave].filter((v) => !itens.includes(v));
    mudar(chave, ligado ? sem : [...sem, ...itens]);
  }
  const ligados = (itens: readonly string[]) => itens.filter((v) => !opcoes.blocosDesligados.includes(v)).length;
  const marcado = (itens: readonly string[]) => (ligados(itens) === itens.length ? 'true' : ligados(itens) ? 'mixed' : 'false');
  const TIPOS_DE_BLOCO = BLOCOS.map(([v]) => v);
  function preencher(texto: string) {
    assistente.pedido = texto;
    // Deixa o trecho entre colchetes já selecionado, para a pessoa só digitar o tema.
    void tick().then(() => {
      const campo = document.getElementById('assistente-pedido') as HTMLTextAreaElement | null;
      const inicio = texto.indexOf('[');
      campo?.focus();
      if (inicio >= 0) campo?.setSelectionRange(inicio, texto.indexOf(']') + 1);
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

  async function anexar(evento: Event) {
    const campo = evento.currentTarget as HTMLInputElement;
    const arquivo = campo.files?.[0];
    campo.value = '';
    if (!arquivo) return;
    if (arquivo.size > LIMITE_DO_PEDIDO) {
      erroDoPedido = txt('O material é grande demais: use um texto de até 5 mil caracteres.', 'The material is too large: use up to 5,000 characters.');
      return;
    }
    mudar('material', await arquivo.text());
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
  const emConversas = $derived(mostrarConversas && !emOpcoes);
  const dataDaConversa = (quando: number) =>
    new Date(quando).toLocaleString(txt('pt-BR', 'en-US'), { dateStyle: 'short', timeStyle: 'short' });
  function novaConversa() {
    assistente.novaConversa();
    mostrarConversas = false;
    mostrarOpcoes(false);
    void tick().then(() => document.getElementById('assistente-pedido')?.focus());
  }
  function abrirConversa(id: string) {
    assistente.abrirConversa(id);
    mostrarConversas = false;
  }

  function mostrarOpcoes(sim: boolean) {
    memoria.definirVisao({ opcoes: sim });
  }

  // Conexão: o destino escolhido na tela só vale depois de testado pelo harness.
  let destinoEscolhido = $state<Provedor | null>(null);
  const destino = $derived(destinoEscolhido ?? provedorAtual);
  let porta = $state('');
  let chave = $state('');
  let verChave = $state(false);
  let testando = $state(false);
  let situacao = $state<{ ok: boolean; texto: string } | null>(null);
  const temChave = $derived(destino !== 'local' && !!assistente.destino?.chaves[destino]);

  function escolherDestino(provedor: Provedor) {
    destinoEscolhido = provedor;
    chave = '';
    verChave = false;
    situacao = null;
  }
  async function conectar() {
    testando = true;
    situacao = null;
    try {
      const numero = porta ? Number(porta) : undefined;
      const modelos = await assistente.conectar(
        destino === 'local' ? { provedor: destino, porta: numero } : { provedor: destino, chave: chave || undefined },
      );
      chave = '';
      situacao = { ok: true, texto: txt(`Conectado. Há ${modelos} modelo(s) disponível(is).`, `Connected. ${modelos} model(s) available.`) };
    } catch (erro) {
      const frase = erro instanceof ErroDoHarness ? erro.message : '';
      situacao = { ok: false, texto: `${frase || txt('O assistente não respondeu.', 'The assistant did not respond.')} ${txt('A conexão anterior continua em uso.', 'The previous connection is still in use.')}` };
    } finally {
      testando = false;
    }
  }
  async function esquecerChave() {
    if (destino === 'local') return;
    try {
      await assistente.conectar({ esquecer: destino });
      situacao = { ok: true, texto: txt('A chave foi apagada deste computador.', 'The key was removed from this computer.') };
    } catch (erro) {
      situacao = { ok: false, texto: (erro as Error).message };
    }
  }
</script>

{#snippet chaveLigada(rotulo: string, ligado: boolean | 'mixed' | 'true' | 'false', aoMudar: (v: boolean) => void)}
  <div class="linha-opcao">
    <span>{rotulo}</span>
    <button class="settings-switch" type="button" role="switch" aria-label={rotulo} aria-checked={String(ligado) as 'true' | 'false' | 'mixed'} onclick={() => aoMudar(String(ligado) !== 'true')}><span></span></button>
  </div>
{/snippet}
{#snippet lista(rotulo: string, valor: string, vazio: string, itens: readonly (readonly [string, string])[], aoMudar: (v: string) => void)}
  <label class="linha-opcao"><span>{rotulo}</span>
    <select value={valor} onchange={(e) => aoMudar(e.currentTarget.value)}>
      {#if vazio}<option value="">{vazio}</option>{/if}
      {#each itens as [v, nome] (v)}<option value={v}>{nome}</option>{/each}
    </select>
  </label>
{/snippet}

{#snippet propostaDeMudanca(execucao: Execucao, ultimo: boolean)}
  {#if execucao.propostas.length}
    <div class="proposta">
      <span class="rotulo">{txt('Mudanças propostas', 'Proposed changes')}</span>
      {#each execucao.propostas as proposta, i (i)}
        {#each proposta.mudancas as mudanca, j (j)}
          <div>
            <small>{txt(`Slide ${proposta.slide}`, `Slide ${proposta.slide}`)}, {txt(...(CAMPOS[mudanca.campo] ?? [mudanca.campo, mudanca.campo])).toLowerCase()}</small>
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

<JanelaFlutuante {memoria} titulo={txt('Assistente de IA', 'AI assistant')} className="global-settings assistente-janela">
  {#snippet acoes()}
    <span class="selo" title={assistente.modelo?.nome}>{assistente.modelo?.nome ?? ''}</span>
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
        {:else if assistente.conexao === 'sem-harness'}{txt('O harness não está ligado. O editor continua funcionando normalmente. Para usar o assistente, rode: python3 -m harness.servidor', 'The harness is not running. The editor keeps working. To use the assistant, run: python3 -m harness.servidor')}
        {:else if assistente.conexao === 'sem-ollama'}{assistente.estado?.ollama.erro}
        {:else}{txt('Não há um modelo com ferramentas disponível.', 'There is no model with tool support available.')}{/if}
      </p>
    {:else}<span data-conexao="pronto" hidden></span>{/if}

    {#if emOpcoes}
      <div class="topo-opcoes">
        <strong>{txt('Opções do assistente', 'Assistant options')}</strong>
        <button type="button" class="quiet-button" onclick={() => mostrarOpcoes(false)}>{txt('Voltar ao pedido', 'Back to the request')}</button>
      </div>

      <details open>
        <summary>{txt('Onde o modelo roda', 'Where the model runs')}</summary>
        <div class="segmentado" role="group" aria-label={txt('Onde o modelo roda', 'Where the model runs')}>
          {#each DESTINOS as [id, pt, en] (id)}
            <button type="button" aria-pressed={destino === id} onclick={() => escolherDestino(id)}>{txt(pt, en)}</button>
          {/each}
        </div>
        {#if destino === 'local'}
          <label class="rotulo" for="assistente-porta">{txt('Endereço do Ollama', 'Ollama address')}</label>
          <div class="endereco">
            <span>127.0.0.1:</span>
            <input id="assistente-porta" type="text" inputmode="numeric" autocomplete="off" maxlength="5"
              value={porta || String(assistente.destino?.porta ?? 11434)}
              oninput={(e) => (porta = e.currentTarget.value = e.currentTarget.value.replace(/\D/g, ''))}
              onkeydown={(e) => e.key === 'Enter' && void conectar()} />
            <button type="button" class="quiet-button" disabled={testando || rodando} onclick={conectar}>{txt('Testar e usar', 'Test and use')}</button>
          </div>
        {:else}
          <label class="rotulo" for="assistente-chave">{txt('Sua chave de API', 'Your API key')}</label>
          <div class="endereco">
            <input id="assistente-chave" type={verChave ? 'text' : 'password'} autocomplete="off" spellcheck="false" bind:value={chave}
              placeholder={temChave ? txt('Há uma chave guardada', 'A key is saved') : txt('Cole a chave aqui', 'Paste the key here')}
              onkeydown={(e) => e.key === 'Enter' && void conectar()} />
            <button type="button" class="quiet-button" aria-pressed={verChave} onclick={() => (verChave = !verChave)}>{verChave ? txt('Ocultar', 'Hide') : txt('Mostrar', 'Show')}</button>
            <button type="button" class="quiet-button" disabled={testando || rodando || (!chave && !temChave)} onclick={conectar}>{txt('Testar e usar', 'Test and use')}</button>
          </div>
          <p class="ajuda">{txt('A chave fica guardada no harness, neste computador, e não no navegador.', 'The key is stored by the harness on this computer, not in the browser.')}</p>
          {#if temChave}<button type="button" class="quiet-button" onclick={esquecerChave}>{txt('Apagar a chave guardada', 'Delete the saved key')}</button>{/if}
          <p class="alerta">{txt(`O texto dos seus slides e o material anexado serão enviados ao ${NOME_DO_DESTINO[destino]}, e cada pedido é cobrado na sua conta.`, `Your slide text and attached material will be sent to ${NOME_DO_DESTINO[destino]}, and each request is billed to your account.`)}</p>
        {/if}
        {#if testando}<p class="ajuda" role="status">{txt('Testando a conexão.', 'Testing the connection.')}</p>
        {:else if situacao}<p class="situacao" class:bom={situacao.ok} role="status">{situacao.texto}</p>{/if}
        {#if destino === provedorAtual}
          {@render lista(txt('Modelo', 'Model'), assistente.modelo?.nome ?? '', '', (assistente.estado?.modelos ?? []).filter((m) => m.ferramentas).map((m) => [m.nome, m.nome] as const), (v) => { assistente.ajustes.modelo = v; assistente.gravarAjustes(); })}
        {/if}
      </details>

      <details>
        <summary>{txt('Criação de slides', 'Creating slides')}</summary>
        <p class="ajuda">{txt('Valem quando você pede para criar slides.', 'Used when you ask for new slides.')}</p>
        {@render lista(txt('Quantos slides', 'How many slides'), opcoes.slides, txt('O modelo decide', 'The model decides'), ['1', '3', '5', '8', '12', '15'].map((v) => [v, v] as const), (v) => mudar('slides', v))}
        {@render lista(txt('Duração da aula', 'Lesson length'), opcoes.duracao, txt('Sem duração definida', 'Not set'), ['15', '30', '50', '90'].map((v) => [v, txt(`${v} minutos`, `${v} minutes`)] as const), (v) => mudar('duracao', v))}
        {@render lista(txt('Para quem é a aula', 'Audience'), opcoes.publico, txt('Não informado', 'Not set'), PUBLICOS.map(([v, pt, en]) => [v, txt(pt, en)] as const), (v) => mudar('publico', v))}
        {@render lista(txt('Estilo do texto', 'Writing style'), opcoes.estilo, txt('O modelo decide', 'The model decides'), ESTILOS.map(([v, pt, en]) => [v, txt(pt, en)] as const), (v) => mudar('estilo', v))}
        {@render lista(txt('Idioma do conteúdo', 'Content language'), opcoes.idioma, txt('O mesmo do pedido', 'Same as the request'), [['português do Brasil', 'Português'], ['inglês', 'English'], ['espanhol', 'Español']], (v) => mudar('idioma', v))}
        {@render lista(txt('Momentos de interação', 'Class interactions'), opcoes.interacoes, txt('O modelo decide', 'The model decides'), ['0', '1', '2', '3'].map((v) => [v, v] as const), (v) => mudar('interacoes', v))}
        <label class="rotulo" for="assistente-fixas">{txt('Instruções que valem em todo pedido', 'Instructions for every request')}</label>
        <textarea id="assistente-fixas" rows="2" value={opcoes.instrucoes} oninput={(e) => mudar('instrucoes', e.currentTarget.value)}></textarea>
      </details>

      <details>
        <summary>{txt('Tipos de blocos permitidos', 'Allowed block types')}</summary>
        {@render chaveLigada(txt('Todos os tipos de bloco', 'All block types'), marcado(TIPOS_DE_BLOCO), (v) => permitir('blocosDesligados', TIPOS_DE_BLOCO, v))}
        {#each GRUPOS_DE_BLOCOS as [pt, en, itens] (pt)}
          <fieldset>
            <legend>{txt(pt, en)}</legend>
            {@render chaveLigada(txt('Toda esta categoria', 'This whole category'), marcado(itens), (v) => permitir('blocosDesligados', itens, v))}
            {#each BLOCOS.filter(([v]) => itens.includes(v)) as [v, nome, name] (v)}
              {@render chaveLigada(txt(nome, name), !opcoes.blocosDesligados.includes(v), (l) => permitir('blocosDesligados', [v], l))}
            {/each}
          </fieldset>
        {/each}
        <fieldset>
          <legend>{txt('Modalidades de atividade', 'Activity kinds')}</legend>
          {#each ATIVIDADES as [v, nome, name] (v)}
            {@render chaveLigada(txt(nome, name), !opcoes.atividadesDesligadas.includes(v), (l) => permitir('atividadesDesligadas', [v], l))}
          {/each}
        </fieldset>
      </details>

      <details>
        <summary>{txt('Avançado', 'Advanced')}</summary>
        {#if assistente.modelo?.pensa}
          {@render chaveLigada(txt('Pensar antes de responder', 'Think before answering'), assistente.ajustes.pensar, (v) => { assistente.ajustes.pensar = v; assistente.gravarAjustes(); })}
        {/if}
        {@render lista(txt('Criatividade', 'Creativity'), assistente.ajustes.temperatura, '', [['0.2', txt('Baixa', 'Low')], ['0.5', txt('Média', 'Medium')], ['0.9', txt('Alta', 'High')]], (v) => { assistente.ajustes.temperatura = v; assistente.gravarAjustes(); })}
        {@render lista(txt('Memória de contexto', 'Context memory'), assistente.ajustes.contexto, '', [['4096', '4.096 tokens'], ['8192', '8.192 tokens'], ['16384', '16.384 tokens']], (v) => { assistente.ajustes.contexto = v; assistente.gravarAjustes(); })}
      </details>

    {:else if emConversas}
      <div class="topo-opcoes">
        <strong>{txt('Conversas anteriores', 'Past conversations')}</strong>
        <button type="button" class="quiet-button" onclick={() => (mostrarConversas = false)}>{txt('Voltar à conversa', 'Back to the conversation')}</button>
      </div>
      {#if assistente.conversas.length}
        <ul class="conversas">
          {#each assistente.conversas as conversa (conversa.id)}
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
        <p class="ajuda">{txt('Ainda não há conversas guardadas desta apresentação.', 'There are no saved conversations for this presentation yet.')}</p>
      {/if}
    {:else}
      <div class="fio" bind:this={fio}>
        {#if !turnos.length}
          <p class="fala">{txt('Oi! Diga o que você quer fazer com os slides. Eu posso mudar o visual, criar atividades, corrigir o português, contar o que há na aula e conversar antes de mexer.', 'Hi! Tell me what you want to do with the slides.')}</p>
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
          {@const ultimo = n === turnos.length - 1}
          {@const e = turno.execucao}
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
                  <li data-situacao={estado ?? 'esperando'}><button type="button" title={estado ?? txt('na fila', 'queued')} onclick={() => editor.selectSlide(i)}>{i + 1}</button></li>
                {/each}
              </ol>
            {/if}
            {#if fala(e)}<p class="fala">{fala(e)}</p>{/if}
            {#if !e.fim && !fala(e)}
              <p class="digitando" role="status">{e.dialogo ? txt('Escrevendo a resposta', 'Writing the answer') : descreverEtapa(e).replace(/\.$/, '')}<span aria-hidden="true"><i></i><i></i><i></i></span></p>
            {/if}
            {#if desfecho(e) && desfecho(e) !== fala(e)}<p class="fala" class:alerta={e.fim !== 'concluido'}>{desfecho(e)}</p>{/if}
            {@render propostaDeMudanca(e, ultimo)}
            {#if assistente.ultimaMudanca?.id === turno.id && e.fim}
              {#if slideDaPrevia}
                <div class="previa" bind:clientWidth={larguraDaPrevia} inert>
                  <div class="previa-palco" style:transform={`scale(${larguraDaPrevia / 960})`}>
                    <DeckSlide projeto={autossave.nome || ''} slide={slideDaPrevia} ariaHidden unlabelled skeleton={false} />
                  </div>
                </div>
              {/if}
              <button type="button" class="quiet-button desfazer" onclick={() => assistente.desfazer()}>{txt('Desfazer a mudança', 'Undo the change')}</button>
            {/if}
          {/if}
        {/each}
        {#if assistente.falhaAoAplicar}<p class="alerta" role="alert">{assistente.falhaAoAplicar}</p>{/if}
      </div>

      {#if erroDoPedido}<p class="alerta" role="alert">{erroDoPedido}</p>{/if}
      {#if opcoes.material.trim()}
        <p class="resumo">{txt('Há material de apoio anexado.', 'Support material is attached.')} <button type="button" class="quiet-button" onclick={() => mudar('material', '')}>{txt('Remover', 'Remove')}</button></p>
      {/if}
      {#if provedorAtual !== 'local'}<p class="alerta">{txt(`A conversa vai para o ${NOME_DO_DESTINO[provedorAtual]}. O conteúdo sai do seu computador.`, `This conversation goes to ${NOME_DO_DESTINO[provedorAtual]}.`)}</p>{/if}
      <div class="compor">
        <textarea id="assistente-pedido" data-foco-inicial rows="2" bind:value={assistente.pedido} onkeydown={teclas}
          aria-label={txt('Sua mensagem', 'Your message')} placeholder={turnos.length ? txt('Responda ou peça outra coisa.', 'Reply or ask for something else.') : txt('O que você quer fazer?', 'What do you want to do?')}></textarea>
        <div class="barrinha">
          <label class="anexo" title={txt('Anexar material de apoio', 'Attach support material')}><Icon name="upload" /><span>{txt('Anexar', 'Attach')}</span><input type="file" accept=".txt,.md,text/*" hidden onchange={anexar} /></label>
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
    overflow: hidden;
    max-width: 130px;
    color: var(--muted);
    font-size: var(--font-size-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .botao-opcoes {
    display: grid;
    width: 30px;
    height: 30px;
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
  .corpo > * {
    flex: none;
  }
  p,
  .ajuda,
  small {
    color: var(--muted);
    font-size: var(--font-size-sm);
  }
  small {
    display: block;
  }
  .rotulo {
    display: block;
    margin: 6px 0;
    color: var(--muted);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }
  .alerta,
  .resumo {
    padding: 9px 11px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
    font-size: var(--font-size-sm);
  }
  .alerta {
    border-color: var(--danger-line);
    background: var(--danger-soft);
  }
  .situacao {
    color: var(--danger);
    font-size: var(--font-size-sm);
  }
  .situacao.bom {
    color: var(--accent);
  }
  button:not(.settings-switch) {
    font: inherit;
  }
  .primario {
    padding: 7px 16px;
    border: 0;
    border-radius: var(--radius-md);
    background: var(--accent);
    color: var(--ink-inverse);
    font-weight: 600;
    cursor: pointer;
  }
  .primario:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .segmentado {
    display: flex;
    gap: 3px;
    padding: 3px;
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
  }
  .segmentado button {
    flex: 1;
    padding: 6px;
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  .segmentado button[aria-pressed='true'] {
    background: var(--selected);
    color: var(--ink);
  }
  textarea,
  select,
  .endereco {
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    font: inherit;
  }
  textarea {
    width: 100%;
    box-sizing: border-box;
    padding: 9px 11px;
    resize: vertical;
  }
  select {
    max-width: 210px;
    padding: 6px 8px;
  }
  .compor {
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-lg);
    background: var(--panel);
  }
  .compor:focus-within,
  .endereco:focus-within {
    border-color: var(--accent);
  }
  .compor textarea {
    border: 0;
    outline: 0;
    background: none;
    resize: none;
  }
  .barrinha,
  .acoes,
  .topo-opcoes,
  .linha-opcao {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .barrinha {
    justify-content: flex-start;
    padding: 8px;
  }
  .barrinha .primario {
    margin-inline-start: auto;
  }
  .anexo {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    color: var(--muted);
    cursor: pointer;
  }
  .sugestoes {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .sugestoes button {
    padding: 6px 11px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: none;
    color: var(--ink);
    font-size: var(--font-size-sm);
    cursor: pointer;
  }
  .sugestoes button:hover {
    background: var(--surface-hover);
  }
  details {
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
  }
  details[open] {
    padding-bottom: 12px;
  }
  summary {
    padding: 10px 0;
    font-weight: 600;
    cursor: pointer;
  }
  fieldset {
    margin: 6px 0 0;
    padding: 4px 0 0;
    border: 0;
    border-top: 1px solid var(--line);
  }
  legend {
    padding-inline-end: 6px;
    color: var(--muted);
    font-size: var(--font-size-sm);
  }
  .linha-opcao {
    min-height: 38px;
  }
  .endereco {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 3px;
  }
  .endereco span {
    padding-inline-start: 8px;
    color: var(--muted);
  }
  .endereco input {
    flex: 1;
    min-width: 0;
    padding: 5px 6px;
    border: 0;
    outline: 0;
    background: none;
    color: var(--ink);
    font: inherit;
  }
  .endereco span + input {
    padding-inline-start: 0;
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
    gap: 10px;
  }
  .antes,
  .depois {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .antes {
    color: var(--muted);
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
    border-radius: var(--radius-sm);
    background: none;
    color: var(--ink);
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
  .fio {
    display: flex;
    flex: 1 1 0;
    min-height: 0;
    flex-direction: column;
    gap: 10px;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .fio > * {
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
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .conversas li {
    display: flex;
    align-items: center;
    gap: 4px;
    border-radius: var(--radius-md);
  }
  .conversas li:hover {
    background: var(--surface-hover);
  }
  .conversas li.atual {
    background: var(--selected);
  }
  .conversas .abrir {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: stretch;
    height: auto;
    min-width: 0;
    padding: 8px 10px;
    border: 0;
    background: none;
    color: var(--ink);
    text-align: start;
    cursor: pointer;
  }
  .conversas .abrir span {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .eco {
    align-self: flex-end;
    max-width: 85%;
    margin-top: 6px;
    padding: 8px 12px;
    border-radius: var(--radius-lg);
    background: var(--selected);
    white-space: pre-wrap;
  }
  .fala {
    white-space: pre-wrap;
  }
  .feitos {
    font-size: var(--font-size-sm);
  }
  .desfazer {
    align-self: flex-start;
  }
  .fio .previa {
    max-width: 260px;
  }
</style>
