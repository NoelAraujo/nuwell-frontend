<script lang="ts">
  /**
   * A janela do assistente de IA, com a mesma casca das Configurações globais
   * (`JanelaFlutuante` + `global-settings.css`). Texto do modelo entra só como
   * texto, nunca como HTML.
   */
  import { tick, untrack } from 'svelte';
  import '../../styles/global-settings.css';
  import { assistente, ErroDoHarness, type SecaoDoAssistente } from '../harness/assistente.svelte';
  import {
    ATIVIDADES, BLOCOS, ESTILOS, LIMITE_DO_PEDIDO, MODELOS_DE_PEDIDO, OPCOES_PADRAO, PUBLICOS, TRANSICOES, type Opcoes,
  } from '../harness/opcoes';
  import { descreverAtividade, descreverFim, nomeDaFerramenta, txt } from '../harness/textos';
  import { idioma } from '../state/idioma.svelte';
  import { ACENTO_OPCOES } from '../state/editorViewPreferences';
  import { editor } from '../state/editor.svelte';
  import JanelaFlutuante from '../windows/JanelaFlutuante.svelte';
  import Icon from './Icon.svelte';

  const memoria = assistente.memoria;
  const GRUPOS_DE_BLOCOS: readonly (readonly [string, string, readonly string[]])[] = [
    ['Texto e destaque', 'Text and highlights', ['titulo', 'texto', 'lista', 'caixa', 'citacao', 'indicador', 'vazado', 'dinamico']],
    ['Ciências e dados', 'Science and data', ['equacao', 'codigo', 'tabela', 'grafos', 'cena3d', 'fonte']],
    ['Imagem e movimento', 'Images and motion', ['figura', 'formas', 'timeline', 'comparacao', 'video', 'objeto3d', 'dispositivo']],
    ['Participação da turma', 'Class participation', ['atividade', 'relogio']],
  ];
  const SECOES: readonly (readonly [SecaoDoAssistente, string, string, 'edit' | 'list' | 'grid' | 'palette' | 'sliders' | 'clock'])[] = [
    ['pedido', 'Pedido', 'Request', 'edit'],
    ['conteudo', 'Conteúdo da aula', 'Lesson content', 'list'],
    ['blocos', 'Tipos de bloco', 'Block types', 'grid'],
    ['aparencia', 'Aparência', 'Appearance', 'palette'],
    ['modelo', 'Modelo de IA', 'AI model', 'sliders'],
    ['andamento', 'Andamento', 'Progress', 'clock'],
  ];
  const secao = $derived<SecaoDoAssistente>(SECOES.find(([id]) => id === memoria.visao.secao)?.[0] ?? 'pedido');
  const opcoes = $derived(assistente.opcoes);
  const tamanhoDoPedido = $derived(assistente.pedidoCompleto.length);
  const podeEnviar = $derived(
    !rodandoAgora() && !assistente.enviando && assistente.conexao === 'pronto' && !!assistente.pedido.trim() && tamanhoDoPedido <= LIMITE_DO_PEDIDO &&
      assistente.opcoes.blocosDesligados.length < BLOCOS.length,
  );
  function rodandoAgora() {
    return assistente.rodando;
  }

  function mudar<K extends keyof Opcoes>(chave: K, valor: Opcoes[K]) {
    assistente.opcoes[chave] = valor;
    assistente.gravarOpcoes();
  }
  /** Liga ou desliga um ou vários itens de uma vez. */
  function permitir(chave: 'blocosDesligados' | 'atividadesDesligadas', itens: readonly string[], ligado: boolean) {
    const sem = assistente.opcoes[chave].filter((v) => !itens.includes(v));
    mudar(chave, ligado ? sem : [...sem, ...itens]);
  }
  const TIPOS_DE_BLOCO = BLOCOS.map(([v]) => v);
  const ligados = (itens: readonly string[]) => itens.filter((v) => !opcoes.blocosDesligados.includes(v)).length;
  const contagem = (itens: readonly string[]) =>
    txt(`${ligados(itens)} de ${itens.length} tipos ligados.`, `${ligados(itens)} of ${itens.length} types on.`);
  function usarModelo(indice: number) {
    const modelo = MODELOS_DE_PEDIDO[indice];
    if (!modelo) return;
    // Um modelo pronto parte dos padrões de conteúdo, mas não apaga aparência, material nem instruções.
    const { slides, duracao, publico, estilo, idioma: lingua, interacoes, atividadesDesligadas, blocosDesligados } = OPCOES_PADRAO;
    Object.assign(assistente.opcoes, { slides, duracao, publico, estilo, idioma: lingua, interacoes, atividadesDesligadas, blocosDesligados }, modelo.opcoes);
    assistente.pedido = modelo.pedido;
    assistente.gravarOpcoes();
    // Deixa o trecho entre colchetes já selecionado, para a pessoa só digitar o tema.
    void tick().then(() => {
      const campo = document.getElementById('assistente-pedido') as HTMLTextAreaElement | null;
      const inicio = modelo.pedido.indexOf('[');
      campo?.focus();
      if (inicio >= 0) campo?.setSelectionRange(inicio, modelo.pedido.indexOf(']') + 1);
    });
  }
  const execucao = $derived(assistente.execucao);
  const rodando = $derived(assistente.rodando);

  let categoriasAbertas = $state(false);
  let paineis = $state<HTMLDivElement>();
  let agora = $state(Date.now());
  let erroDoPedido = $state('');

  $effect(() => {
    if (memoria.aberta) untrack(() => void assistente.consultar());
  });
  $effect(() => {
    if (!memoria.aberta || !rodando) return;
    agora = Date.now();
    const relogio = window.setInterval(() => (agora = Date.now()), 1000);
    return () => window.clearInterval(relogio);
  });

  // Acompanha o fim do registro, a não ser que a pessoa tenha rolado para cima.
  $effect.pre(() => {
    const ultimo = execucao?.passos.at(-1);
    void [execucao?.passos.length, ultimo && (ultimo.tipo === 'ferramenta' ? ultimo.pronta : ultimo.texto), execucao?.fim];
    const caixa = paineis;
    if (!caixa || !rodando || untrack(() => secao) !== 'andamento') return;
    if (caixa.scrollHeight - caixa.scrollTop - caixa.clientHeight < 60)
      void tick().then(() => (caixa.scrollTop = caixa.scrollHeight));
  });

  function escolher(proxima: SecaoDoAssistente) {
    categoriasAbertas = false;
    memoria.definirVisao({ secao: proxima });
    paineis?.scrollTo({ top: 0 });
  }

  function duracao(segundos: number) {
    const s = Math.max(0, Math.round(segundos));
    return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
  }

  const situacao = $derived(execucao ? descreverAtividade(execucao) : '');
  const desfecho = $derived(execucao?.fim ? descreverFim(execucao.fim) : '');

  const textoDoErro = (erro: unknown) =>
    (erro as Error).message ||
    (erro instanceof ErroDoHarness
      ? txt('O assistente não respondeu. Confira se o harness está ligado.', 'The assistant did not answer. Check that the harness is running.')
      : txt('Não foi possível concluir a ação.', 'The action could not be completed.'));

  async function enviar(evento?: Event) {
    evento?.preventDefault();
    if (!podeEnviar) return;
    erroDoPedido = '';
    const invalido = paineis?.querySelector<HTMLInputElement>('input[type="number"]:invalid');
    if (invalido) {
      escolher('modelo');
      await tick();
      invalido.closest('details')?.setAttribute('open', '');
      invalido.reportValidity();
      return;
    }
    try {
      await assistente.enviar();
      // Fecha a janela para a pessoa ver o slide mudando; a barra mostra o andamento.
      escolher('andamento');
      memoria.fechar();
    } catch (erro) {
      erroDoPedido = textoDoErro(erro);
    }
  }

  function teclar(evento: KeyboardEvent) {
    if (evento.key === 'Enter' && (evento.ctrlKey || evento.metaKey)) void enviar(evento);
  }

  const tamanho = (bytes?: number) =>
    bytes ? ` (${(bytes / 1e9).toLocaleString(idioma.atual, { maximumFractionDigits: 1 })} GB)` : '';
</script>

<JanelaFlutuante
  {memoria}
  titulo={txt('Assistente de IA', 'AI assistant')}
  className="global-settings assistente-janela"
  rotuloFechar={txt('Fechar o assistente', 'Close the assistant')}
  redimensionarPorBordas
  aoAbrir={(dialogo) => dialogo.querySelector<HTMLElement>(secao === 'pedido' ? '#assistente-pedido' : '.settings-nav-item.is-active')?.focus()}
>
  <div class="global-settings-layout assistente-layout">
    <div class="composition-settings-body" class:categories-open={categoriasAbertas}>
      <button
        type="button"
        class="settings-category-toggle"
        aria-expanded={categoriasAbertas}
        aria-controls="assistente-secoes"
        onclick={() => (categoriasAbertas = !categoriasAbertas)}
      >
        <Icon name="settings" />{categoriasAbertas ? txt('Voltar ao conteúdo', 'Back to the content') : txt('Ver as seções', 'Show the sections')}
      </button>
      <nav id="assistente-secoes" aria-label={txt('Seções do assistente', 'Assistant sections')}>
        <div class="settings-nav-group">
          <span>{txt('Assistente', 'Assistant')}</span>
          {#each SECOES as [id, pt, ingles, icone] (id)}
            <button type="button" class="settings-nav-item" class:is-active={secao === id} aria-pressed={secao === id} onclick={() => escolher(id)}>
              <span class="settings-nav-label"><Icon name={icone} />{txt(pt, ingles)}</span>
              {#if id === 'blocos' && opcoes.blocosDesligados.length}<span class="settings-nav-count">{ligados(TIPOS_DE_BLOCO)}/{TIPOS_DE_BLOCO.length}</span>{/if}
            </button>
          {/each}
        </div>
      </nav>

      <div class="settings-panels" bind:this={paineis}>
        <section class="assistente-conexao" data-conexao={assistente.conexao} role="status" hidden={assistente.conexao === 'pronto'}>
          <p>
            <i aria-hidden="true"></i>
            <b>
              {#if assistente.conexao === 'verificando'}{txt('Procurando o assistente neste computador.', 'Looking for the assistant on this computer.')}
              {:else if assistente.conexao === 'sem-harness'}{txt('O assistente não está ligado.', 'The assistant is not running.')}
              {:else if assistente.conexao === 'sem-ollama'}{txt('O assistente está ligado, mas o Ollama não respondeu.', 'The assistant is running, but Ollama did not answer.')}
              {:else if assistente.conexao === 'sem-modelo'}{txt('Nenhum modelo instalado consegue montar aulas.', 'No installed model is able to build lessons.')}
              {:else}{txt('O assistente está pronto para receber o seu pedido.', 'The assistant is ready for your request.')}{/if}
            </b>
          </p>
          {#if assistente.conexao === 'sem-harness'}
            <p>{txt('O editor funciona normalmente sem ele. Para ligar, rode este comando na pasta nuwell-harness. Este aviso muda sozinho quando o assistente responder.', 'The editor works normally without it. To start it, run this command in the nuwell-harness folder. This message updates by itself when the assistant answers.')}</p>
            <code>python3 -m harness.servidor --porta 8790</code>
          {:else if assistente.conexao === 'sem-ollama'}
            <p>{txt('Ligue o Ollama com este comando. Este aviso muda sozinho quando ele responder.', 'Start Ollama with this command. This message updates by itself when it answers.')}</p>
            <code>sudo systemctl start ollama</code>
          {:else if assistente.conexao === 'sem-modelo'}
            <p>{txt('Instale um modelo que use ferramentas, por exemplo com este comando.', 'Install a model that supports tools, for example with this command.')}</p>
            <code>ollama pull qwen3:8b</code>
          {/if}
        </section>

        {#snippet escolha(rotulo: string, valor: string, vazio: string, itens: readonly (readonly [string, string])[], aoMudar: (v: string) => void)}
          <label class="global-field">
            <span>{rotulo}</span>
            <select value={valor} onchange={(e) => aoMudar(e.currentTarget.value)}>
              <option value="">{vazio}</option>
              {#each itens as [v, nome] (v)}<option value={v}>{nome}</option>{/each}
            </select>
          </label>
        {/snippet}
        {#snippet chave(rotulo: string, ligado: boolean, aoMudar: (v: boolean) => void, ajuda = '', desligado = false)}
          <div class="settings-row">
            <div>
              <b>{rotulo}</b>
              {#if ajuda}<p>{ajuda}</p>{/if}
            </div>
            <button class="settings-switch" type="button" role="switch" aria-label={rotulo} aria-checked={ligado} disabled={desligado} onclick={() => aoMudar(!ligado)}>
              <span></span>
            </button>
          </div>
        {/snippet}
        {#snippet texto(rotulo: string, valor: string, aoMudar: (v: string) => void)}
          <label class="global-field">
            <span>{rotulo}</span>
            <input type="text" maxlength="120" value={valor} oninput={(e) => aoMudar(e.currentTarget.value)} />
          </label>
        {/snippet}

        <section hidden={secao !== 'pedido'}>
          <div class="settings-section-heading">
            <h3>{txt('Pedido ao modelo', 'Request to the model')}</h3>
            <p>{txt('O assistente escreve direto na apresentação aberta. Ctrl+Z desfaz o que ele fizer.', 'The assistant writes directly into the open presentation. Ctrl+Z undoes what it does.')}</p>
          </div>
          <p class="assistente-alvo">
            <Icon name="presentation" />
            <span>{txt(`Apresentação "${editor.title}", slide ${editor.active + 1} de ${editor.slides.length}.`, `Presentation "${editor.title}", slide ${editor.active + 1} of ${editor.slides.length}.`)}
              {opcoes.slides ? txt('Os slides novos entram no fim.', 'New slides are added at the end.') : txt('As mudanças entram neste slide.', 'Changes go into this slide.')}</span>
          </p>
          <div class="assistente-grade">
            {@render escolha(txt('Começar por um modelo de pedido', 'Start from a request template'), '', txt('Escolha um modelo pronto', 'Choose a template'), MODELOS_DE_PEDIDO.map((m, i) => [String(i), txt(m.pt, m.en)] as const), (v) => usarModelo(Number(v)))}
            {#if assistente.historico.length}
              {@render escolha(txt('Repetir um pedido anterior', 'Repeat an earlier request'), '', txt('Escolha um pedido já enviado', 'Choose a sent request'), assistente.historico.map((h) => [h, h.length > 70 ? `${h.slice(0, 70)}…` : h] as const), (v) => v && (assistente.pedido = v))}
            {/if}
          </div>
          <label class="global-field">
            <span>{txt('O que você quer na aula', 'What you want in the lesson')}</span>
            <textarea
              id="assistente-pedido"
              rows="5"
              maxlength="4000"
              placeholder={txt('Por exemplo: monte uma aula sobre busca em largura, com um grafo e uma pergunta para a turma.', 'For example: build a lesson about breadth-first search, with a graph and a question for the class.')}
              bind:value={assistente.pedido}
              onkeydown={teclar}
            ></textarea>
            <small>{txt('Pressione Ctrl+Enter para enviar o pedido.', 'Press Ctrl+Enter to send the request.')}</small>
          </label>
          <label class="global-field">
            <span>{txt('Material de apoio (opcional)', 'Source material (optional)')}</span>
            <textarea
              rows="4"
              maxlength="4000"
              placeholder={txt('Cole aqui o trecho do livro, o plano de aula ou as suas anotações.', 'Paste the book excerpt, the lesson plan or your notes here.')}
              value={opcoes.material}
              oninput={(e) => mudar('material', e.currentTarget.value)}
            ></textarea>
          </label>
          <details class="settings-collapsible">
            <summary><span><Icon name="edit" />{txt('Ver o texto completo que o modelo vai receber', 'Show the full text the model will receive')}</span></summary>
            <div class="settings-collapsible-body"><pre>{assistente.pedidoCompleto}</pre></div>
          </details>
        </section>

        <section hidden={secao !== 'conteudo'}>
          <div class="settings-section-heading">
            <h3>{txt('Conteúdo da aula', 'Lesson content')}</h3>
            <p>{txt('O que ficar sem escolha é decidido pelo modelo.', 'Whatever you leave unset is decided by the model.')}</p>
          </div>
          <div class="assistente-grade">
            {@render escolha(txt('Slides novos a criar', 'New slides to create'), opcoes.slides, txt('Nenhum: trabalhar no slide atual', 'None: work on the current slide'), ['1', '2', '3', '4', '5', '6', '8', '10', '12'].map((n) => [n, n] as const), (v) => mudar('slides', v))}
            {@render escolha(txt('Duração da aula', 'Lesson length'), opcoes.duracao, txt('Não informar', 'Do not say'), ['10', '15', '30', '45', '60', '90'].map((n) => [n, `${n} min`] as const), (v) => mudar('duracao', v))}
            {@render escolha(txt('Público da aula', 'Audience'), opcoes.publico, txt('Não informar', 'Do not say'), PUBLICOS.map(([v, pt, i]) => [v, txt(pt, i)] as const), (v) => mudar('publico', v))}
            {@render escolha(txt('Estilo do texto', 'Writing style'), opcoes.estilo, txt('O modelo decide', 'The model decides'), ESTILOS.map(([v, pt, i]) => [v, txt(pt, i)] as const), (v) => mudar('estilo', v))}
            {@render escolha(txt('Idioma do conteúdo', 'Content language'), opcoes.idioma, txt('Português do Brasil', 'Brazilian Portuguese'), [['inglês', txt('Inglês', 'English')], ['espanhol', txt('Espanhol', 'Spanish')]], (v) => mudar('idioma', v))}
            {@render escolha(txt('Momentos de interação com a turma', 'Class interaction moments'), opcoes.interacoes, txt('O modelo decide', 'The model decides'), [['0', txt('Nenhum', 'None')], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']], (v) => mudar('interacoes', v))}
          </div>
          <fieldset class="settings-subsection">
            <legend>{txt('Modalidades de atividade permitidas', 'Allowed activity types')}</legend>
            <p class="settings-inline-help">{opcoes.interacoes === '0' ? txt('Sem momentos de interação, nenhuma atividade é criada.', 'With no interaction moments, no activity is created.') : txt('Com todas desligadas, nenhuma atividade é criada.', 'With all of them off, no activity is created.')}</p>
            {#each ATIVIDADES as [v, pt, ingles] (v)}
              {@render chave(txt(pt, ingles), !opcoes.atividadesDesligadas.includes(v), (l) => permitir('atividadesDesligadas', [v], l), '', opcoes.interacoes === '0')}
            {/each}
          </fieldset>
          <label class="global-field">
            <span>{txt('Instruções fixas, enviadas em todos os pedidos', 'Standing instructions, sent with every request')}</span>
            <textarea rows="3" maxlength="800" placeholder={txt('Por exemplo: sempre termine com um slide de resumo.', 'For example: always end with a summary slide.')} value={opcoes.instrucoes} oninput={(e) => mudar('instrucoes', e.currentTarget.value)}></textarea>
          </label>
        </section>

        <section hidden={secao !== 'blocos'}>
          <div class="settings-section-heading">
            <h3>{txt('Tipos de bloco permitidos', 'Allowed block types')}</h3>
            <p>{txt('Desligue o que você não quer na aula. Vídeo e modelo 3D só funcionam com um arquivo citado no pedido.', 'Turn off what you do not want in the lesson. Video and 3D model blocks only work with a file named in the request.')}</p>
          </div>
          <div class="assistente-geral">
            {@render chave(txt('Todos os tipos de bloco', 'All block types'), !opcoes.blocosDesligados.length, (l) => permitir('blocosDesligados', TIPOS_DE_BLOCO, l), contagem(TIPOS_DE_BLOCO))}
          </div>
          {#if !ligados(TIPOS_DE_BLOCO)}
            <p class="assistente-erro" role="alert">{txt('Ligue pelo menos um tipo de bloco para poder enviar o pedido.', 'Turn on at least one block type to send the request.')}</p>
          {:else if opcoes.blocosDesligados.includes('atividade') && opcoes.interacoes !== '' && opcoes.interacoes !== '0'}
            <p class="settings-inline-help assistente-aviso" role="status">{txt('Você pediu momentos de interação, mas "Atividade com a turma" está desligada. Nenhuma atividade será criada.', 'You asked for interaction moments, but "Class activity" is off. No activity will be created.')}</p>
          {/if}
          {#each GRUPOS_DE_BLOCOS as [pt, ingles, tipos] (pt)}
            <fieldset class="settings-subsection">
              <legend>{txt(pt, ingles)}</legend>
              <div class="assistente-grupo">
                {@render chave(txt(`Categoria inteira: ${pt.toLowerCase()}`, `Whole category: ${ingles.toLowerCase()}`), ligados(tipos) === tipos.length, (l) => permitir('blocosDesligados', tipos, l), contagem(tipos))}
              </div>
              <div class="assistente-chaves">
                {#each BLOCOS.filter(([v]) => tipos.includes(v)) as [v, nome, name] (v)}
                  {@render chave(txt(nome, name), !opcoes.blocosDesligados.includes(v), (l) => permitir('blocosDesligados', [v], l))}
                {/each}
              </div>
            </fieldset>
          {/each}
        </section>

        <section hidden={secao !== 'aparencia'}>
          <div class="settings-section-heading">
            <h3>{txt('Aparência e dados da apresentação', 'Appearance and presentation data')}</h3>
            <p>{txt('O editor aplica estas escolhas na apresentação aberta quando você envia um pedido, sem passar pelo modelo.', 'The editor applies these to the open presentation when you send a request, without the model.')}</p>
          </div>
          <div class="assistente-grade">
            {@render escolha(txt('Tema claro ou escuro', 'Light or dark theme'), opcoes.tema, txt('Padrão do editor', 'Editor default'), [['light', txt('Claro', 'Light')], ['dark', txt('Escuro', 'Dark')], ['system', txt('Igual ao sistema', 'Same as the system')]], (v) => mudar('tema', v))}
            {@render escolha(txt('Cor de destaque', 'Accent color'), opcoes.acento, txt('Padrão do editor', 'Editor default'), ACENTO_OPCOES.filter((a) => a.value !== 'petroleo').map((a) => [a.value, a.rotulo] as const), (v) => mudar('acento', v))}
            {@render escolha(txt('Transição entre slides', 'Slide transition'), opcoes.transicao, txt('Padrão do editor', 'Editor default'), TRANSICOES.map((v) => [v, v === 'none' ? txt('Sem transição', 'No transition') : v] as const), (v) => mudar('transicao', v))}
            {@render texto(txt('Nome de quem apresenta', 'Presenter name'), opcoes.autor, (v) => mudar('autor', v))}
            {@render texto(txt('Instituição de ensino', 'Institution'), opcoes.instituicao, (v) => mudar('instituicao', v))}
            {@render texto(txt('Disciplina ou assunto', 'Course or subject'), opcoes.assunto, (v) => mudar('assunto', v))}
          </div>
        </section>

        <section hidden={secao !== 'modelo'}>
          <div class="settings-section-heading">
            <h3>{txt('Modelo de IA deste computador', 'AI model on this computer')}</h3>
          </div>
          <label class="global-field">
            <span>{txt('Modelo do Ollama', 'Ollama model')}</span>
            <select
              disabled={rodando || assistente.conexao !== 'pronto'}
              value={assistente.modelo?.nome ?? ''}
              onchange={(evento) => {
                assistente.ajustes.modelo = evento.currentTarget.value;
                assistente.gravarAjustes();
              }}
            >
              {#if !assistente.modelo}<option value="">{txt('Nenhum modelo está disponível.', 'No model is available.')}</option>{/if}
              {#each assistente.estado?.modelos ?? [] as modelo (modelo.nome)}
                <option value={modelo.nome} disabled={!modelo.ferramentas}>
                  {modelo.nome}{tamanho(modelo.tamanho)}{modelo.ferramentas ? '' : txt(', não usa ferramentas', ', does not support tools')}
                </option>
              {/each}
            </select>
          </label>
                {@render chave(txt('Deixar o modelo pensar antes de agir', 'Let the model think before acting'), assistente.modelo?.pensa !== false && assistente.ajustes.pensar, (v) => { assistente.ajustes.pensar = v; assistente.gravarAjustes(); }, '', assistente.modelo?.pensa === false)}
                <p class="settings-inline-help">
                  {assistente.modelo?.pensa === false
                    ? txt('Este modelo não tem a opção de pensar antes de agir.', 'This model has no option to think before acting.')
                    : txt('Com o pensamento ligado, a geração demora mais e costuma errar menos.', 'With thinking on, generation takes longer and usually makes fewer mistakes.')}
                </p>
                {#snippet numero(chave: 'temperatura' | 'contexto' | 'voltas', rotulo: string, ajuda: string, min: number, max: number, passo: number)}
                  <label class="global-field">
                    <span>{rotulo}</span>
                    <input
                      type="number"
                      {min}
                      {max}
                      step={passo}
                      value={assistente.ajustes[chave]}
                      oninput={(e) => {
                        assistente.ajustes[chave] = e.currentTarget.value;
                        assistente.gravarAjustes();
                      }}
                    />
                    <small>{ajuda}</small>
                  </label>
                {/snippet}
                {@render numero('temperatura', txt('Temperatura da geração', 'Generation temperature'), txt('Valores baixos deixam o texto mais previsível.', 'Low values make the text more predictable.'), 0, 2, 0.1)}
                {@render numero('contexto', txt('Tamanho do contexto em tokens', 'Context size in tokens'), txt('Um contexto maior usa mais memória do computador.', 'A larger context uses more computer memory.'), 2048, 131072, 1)}
                {@render numero('voltas', txt('Máximo de voltas do modelo', 'Maximum number of model turns'), txt('Deixe o campo vazio para usar o limite padrão do assistente.', 'Leave the field empty to use the default limit of the assistant.'), 1, 100, 1)}
        </section>

        <section hidden={secao !== 'andamento'}>
          <div class="settings-section-heading">
            <h3>{txt('Andamento da execução', 'Progress of the run')}</h3>
            {#if !execucao}<p>{txt('Nenhum pedido foi enviado ainda.', 'No request has been sent yet.')}</p>{/if}
          </div>
          {#if assistente.outras.length}
            <p class="settings-inline-help assistente-aviso">{txt(`Outras apresentações com pedido em andamento ou na fila: ${assistente.outras.join(', ')}.`, `Other presentations with a request running or queued: ${assistente.outras.join(', ')}.`)}</p>
          {/if}
          {#if !execucao}<button type="button" class="settings-action is-secondary" onclick={() => escolher('pedido')}>{txt('Escrever o pedido', 'Write the request')}</button>{/if}
          {#if execucao}
            {#if execucao.pedido}
              <details class="settings-collapsible">
                <summary><span>{txt(`Pedido enviado ao modelo ${execucao.modelo}`, `Request sent to the model ${execucao.modelo}`)}</span></summary>
                <div class="settings-collapsible-body"><pre>{execucao.pedido}</pre></div>
              </details>
            {/if}
            <ol class="assistente-passos">
              {#each execucao.passos as passo, i (i)}
                <li>
                  {#if passo.tipo === 'pensando'}
                    <details open={rodando && i === execucao.passos.length - 1}>
                      <summary>{txt('Pensamento do modelo', 'Model thinking')}</summary>
                      <div class="assistente-texto is-pensamento">{passo.texto}</div>
                    </details>
                  {:else if passo.tipo === 'resposta'}
                    <div class="assistente-texto">{passo.texto}</div>
                  {:else}
                    <div class="assistente-ferramenta" data-ok={passo.pronta ? (passo.ok ? 'sim' : 'nao') : undefined}>
                      <p>
                        <b>{txt('Ferramenta para', 'Tool to')} {nomeDaFerramenta(passo.nome)}:</b>
                        {passo.pronta
                          ? passo.ok ? txt('a chamada deu certo.', 'the call worked.') : txt('a chamada deu erro, e o modelo recebe a explicação.', 'the call failed, and the model receives the explanation.')
                          : execucao.fim ? txt('a chamada ficou sem resultado.', 'the call ended without a result.') : txt('a chamada está em andamento.', 'the call is running.')}
                      </p>
                      {#if passo.pronta && !passo.ok}<pre>{passo.retorno}</pre>{/if}
                      <details>
                        <summary>{txt('Ver os dados enviados e o retorno', 'Show the data sent and the reply')}</summary>
                        <pre>{passo.args}</pre>
                        {#if passo.ok && passo.retorno}<pre>{passo.retorno}</pre>{/if}
                      </details>
                    </div>
                  {/if}
                </li>
              {/each}
            </ol>
            {#if execucao.fim}
              <div class="assistente-final" data-fim={execucao.fim} role="status">
                <p><b>{desfecho}</b></p>
                {#if execucao.mensagem && execucao.mensagem !== desfecho}<p class="assistente-texto">{execucao.mensagem}</p>{/if}
                <p>{txt(`A execução levou ${duracao(execucao.duracao)}.`, `The run took ${duracao(execucao.duracao)}.`)}</p>
                {#if assistente.mudou}
                  <p>{txt('As mudanças já estão na apresentação. Revise o conteúdo, porque o modelo pode errar.', 'The changes are already in the presentation. Review the content, because the model can be wrong.')}</p>
                  <button type="button" class="settings-action is-secondary" onclick={() => assistente.desfazer()}>{txt('Desfazer as mudanças (Ctrl+Z)', 'Undo the changes (Ctrl+Z)')}</button>
                {:else}
                  <p>{txt('A apresentação não foi alterada.', 'The presentation was not changed.')}</p>
                {/if}
                {#if assistente.falhaAoAplicar}<p class="assistente-erro" role="alert">{assistente.falhaAoAplicar}</p>{/if}
              </div>
            {/if}
          {/if}
        </section>

      </div>
    </div>

    {#if execucao && !execucao.fim}
      <div class="assistente-barra">
        <div>
          <p role="status"><b>{situacao}</b></p>
          <p>
            {txt('Tempo decorrido:', 'Elapsed time:')} {duracao((agora - execucao.inicio) / 1000)}.
            {#if (agora - execucao.ultimo) / 1000 >= 20}
              {txt(`Não há novidades há ${duracao((agora - execucao.ultimo) / 1000)}, o que é comum com modelos grandes.`, `There has been no news for ${duracao((agora - execucao.ultimo) / 1000)}, which is common with large models.`)}
            {/if}
          </p>
          {#if execucao.falhaAoCancelar}
            <p class="assistente-erro" role="alert">{txt('O cancelamento falhou. Tente de novo.', 'The cancellation failed. Try again.')}</p>
          {/if}
        </div>
        <button type="button" class="settings-action is-danger" disabled={execucao.cancelando} onclick={() => assistente.cancelar()}>
          {execucao.cancelando ? txt('Cancelando a execução', 'Cancelling the run') : txt('Cancelar a execução', 'Cancel the run')}
        </button>
      </div>
    {:else}
      <div class="assistente-barra">
        <div>
          {#if erroDoPedido}<p class="assistente-erro" role="alert">{erroDoPedido}</p>
          {:else if tamanhoDoPedido > LIMITE_DO_PEDIDO}<p class="assistente-erro" role="alert">{txt('O pedido ficou grande demais. Reduza o material de apoio.', 'The request is too long. Shorten the source material.')}</p>
          {:else if !ligados(TIPOS_DE_BLOCO)}<p class="assistente-erro" role="alert">{txt('Todos os tipos de bloco estão desligados. Ligue pelo menos um.', 'Every block type is off. Turn on at least one.')}</p>
          {:else if !assistente.pedido.trim()}<p>{txt('Escreva o pedido na seção "Pedido" para poder enviar.', 'Write your request in the "Request" section to send it.')}</p>
          {:else if assistente.conexao !== 'pronto'}<p>{txt('O envio fica disponível quando o assistente estiver pronto.', 'Sending becomes available when the assistant is ready.')}</p>
          {:else}<p class="assistente-pronto" data-conexao="pronto">{txt(`Pronto para enviar ao modelo ${assistente.modelo?.nome}.`, `Ready to send to the model ${assistente.modelo?.nome}.`)}</p>
            <p class="assistente-contagem">{txt(`O pedido completo tem ${tamanhoDoPedido} de ${LIMITE_DO_PEDIDO} caracteres.`, `The full request has ${tamanhoDoPedido} of ${LIMITE_DO_PEDIDO} characters.`)}</p>{/if}
        </div>
        <button type="button" class="settings-action" disabled={!podeEnviar} onclick={() => enviar()}>{txt('Enviar o pedido', 'Send the request')}</button>
      </div>
    {/if}
  </div>
</JanelaFlutuante>

<style>
  :global(dialog.assistente-janela) {
    white-space: normal;
    text-align: start;
  }
  /* Sem a busca no cabeçalho, o título não precisa ser cortado em telas estreitas. */
  :global(dialog.janela-flutuante.global-settings.assistente-janela .janela-titulo) {
    max-width: none;
  }
  :global(dialog.assistente-janela) .assistente-layout {
    display: flex;
    flex-direction: column;
  }
  :global(dialog.assistente-janela) .assistente-layout > .composition-settings-body {
    flex: 1;
    min-height: 0;
    height: auto;
  }
  .settings-panels > section.assistente-conexao {
    margin-bottom: 18px;
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--panel);
    font-size: var(--font-size-md);
    line-height: 1.5;
  }
  p {
    margin: 0;
  }
  .assistente-conexao i {
    display: inline-block;
    width: 9px;
    height: 9px;
    margin-inline-end: 8px;
    border-radius: 999px;
    background: var(--muted);
  }
  .assistente-conexao[data-conexao='pronto'] i {
    background: var(--accent);
  }
  .assistente-conexao[data-conexao^='sem-'] i {
    background: var(--danger);
  }
  code {
    display: block;
    margin-top: 6px;
    overflow-wrap: anywhere;
    user-select: all;
  }
  textarea,
  select {
    width: 100%;
  }
  textarea {
    padding: 9px 11px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    font: inherit;
    resize: vertical;
  }
  .assistente-grade {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
    gap: 0 14px;
  }
  input[type='text'] {
    width: 100%;
  }
  .assistente-chaves {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
    column-gap: 24px;
  }
  /* Em duas colunas, a linha divisória vai embaixo, para as colunas ficarem alinhadas. */
  :global(dialog.assistente-janela) .assistente-chaves .settings-row {
    border-top: 0;
    border-bottom: 1px solid var(--line);
  }
  .assistente-geral,
  :global(dialog.assistente-janela) .assistente-grupo {
    border-bottom: 1px solid var(--line-strong);
  }
  .assistente-alvo {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 10px 12px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--panel);
    font-size: var(--font-size-md);
    line-height: 1.45;
  }
  /* Os campos não herdam o negrito do rótulo que os envolve. */
  .global-field textarea,
  .global-field select,
  .global-field input {
    font-weight: 400;
  }
  .assistente-pronto::before {
    content: '';
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-inline-end: 8px;
    border-radius: 999px;
    background: var(--accent);
  }
  .assistente-contagem {
    color: var(--muted);
    font-size: var(--font-size-sm);
  }
  .assistente-passos {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .assistente-texto {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    line-height: 1.5;
  }
  .is-pensamento {
    color: var(--muted);
    font-size: var(--font-size-sm);
  }
  summary {
    cursor: pointer;
  }
  .assistente-ferramenta,
  .assistente-final {
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--panel);
    font-size: var(--font-size-md);
    line-height: 1.5;
  }
  .assistente-ferramenta[data-ok='nao'],
  .assistente-final[data-fim='erro'],
  .assistente-final[data-fim='reiniciado'] {
    border-color: var(--danger-line);
    background: var(--danger-soft);
  }
  .assistente-final {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    margin-top: 12px;
  }
  pre {
    max-height: 180px;
    margin: 6px 0 0;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-size: var(--font-size-xs);
  }
  .assistente-erro {
    margin-top: 8px;
    color: var(--danger);
    font-size: var(--font-size-md);
  }
  .assistente-aviso {
    margin-top: 10px;
  }
  .assistente-barra {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 16px;
    padding: 10px 24px 10px 16px;
    border-top: 1px solid var(--line);
    background: var(--panel);
    font-size: var(--font-size-md);
    line-height: 1.45;
  }
  .assistente-barra > div {
    flex: 1 1 220px;
    min-width: 0;
  }
</style>
