<script lang="ts" module>
  import { assistente, ErroDoHarness, type Provedor } from '../harness/assistente.svelte';
  import { ATIVIDADES, BLOCOS, ESTILOS, PUBLICOS, type Opcoes } from '../harness/opcoes';

  export const NOME_DO_DESTINO: Record<Provedor, string> = { local: '', strata: 'Strata', openrouter: 'OpenRouter', deepseek: 'DeepSeek' };

  export function mudar<K extends keyof Opcoes>(chave: K, valor: Opcoes[K]) {
    assistente.opcoes[chave] = valor;
    assistente.gravarOpcoes();
  }
</script>

<script lang="ts">
  /** A tela de opções da janela do assistente: onde o modelo roda e o que ele pode criar. */
  import { txt } from '../harness/textos';
  import { t } from '../state/idioma.svelte';
  import './assistente-janela.css';

  const GRUPOS_DE_BLOCOS: readonly (readonly [string, string, readonly string[]])[] = [
    ['Texto e destaque', 'Text and highlights', ['titulo', 'texto', 'lista', 'caixa', 'citacao', 'indicador', 'vazado', 'dinamico']],
    ['Ciências e dados', 'Science and data', ['equacao', 'codigo', 'tabela', 'grafos', 'movimento', 'cena3d', 'fonte']],
    ['Imagem e movimento', 'Images and motion', ['figura', 'formas', 'timeline', 'comparacao', 'video', 'objeto3d', 'dispositivo']],
    ['Participação da turma', 'Class participation', ['atividade', 'relogio']],
  ];
  const DESTINOS: readonly (readonly [Provedor, string, string])[] = [
    ['local', 'Neste computador', 'On this computer'],
    ['strata', 'Strata (local)', 'Strata (local)'],
    ['openrouter', 'OpenRouter', 'OpenRouter'],
    ['deepseek', 'DeepSeek', 'DeepSeek'],
  ];
  const TIPOS_DE_BLOCO = BLOCOS.map(([v]) => v);
  const opcoes = $derived(assistente.opcoes);
  const totalBlocosAtivos = $derived(TIPOS_DE_BLOCO.length - opcoes.blocosDesligados.length);
  const rodando = $derived(assistente.rodando);
  const provedorAtual = $derived<Provedor>(assistente.destino?.provedor ?? 'local');

  function ajustar<K extends keyof typeof assistente.ajustes>(chave: K, valor: (typeof assistente.ajustes)[K]) {
    assistente.ajustes[chave] = valor;
    assistente.gravarAjustes();
  }
  /** Liga ou desliga um ou vários itens de uma vez. */
  function permitir(chave: 'blocosDesligados' | 'atividadesDesligadas', itens: readonly string[], ligado: boolean) {
    const sem = assistente.opcoes[chave].filter((v) => !itens.includes(v));
    mudar(chave, ligado ? sem : [...sem, ...itens]);
  }
  function marcado(itens: readonly string[]): boolean | 'mixed' {
    const ligados = itens.filter((v) => !opcoes.blocosDesligados.includes(v)).length;
    return ligados === itens.length || (ligados ? 'mixed' : false);
  }

  // Conexão: o destino escolhido na tela só vale depois de testado pelo harness.
  let destinoEscolhido = $state<Provedor | null>(null);
  const destino = $derived(destinoEscolhido ?? provedorAtual);
  /** `null`: a pessoa não mexeu, e o campo mostra a porta em uso. Vazio é um campo apagado. */
  let porta = $state<string | null>(null);
  let chave = $state('');
  let verChave = $state(false);
  let testando = $state(false);
  let situacao = $state<{ ok: boolean; texto: string } | null>(null);
  const temChave = $derived(destino !== 'local' && destino !== 'strata' && !!assistente.destino?.chaves[destino]);

  function escolherDestino(provedor: Provedor) {
    destinoEscolhido = provedor;
    chave = '';
    verChave = false;
    situacao = null;
  }
  async function conectar() {
    // O Enter nos campos chega aqui mesmo com o botão desabilitado.
    if (testando || rodando || (destino !== 'local' && destino !== 'strata' && !chave && !temChave)) return;
    testando = true;
    situacao = null;
    try {
      const numero = porta ? Number(porta) : undefined;
      const modelos = await assistente.conectar(
        destino === 'local'
          ? { provedor: destino, porta: numero }
          : destino === 'strata'
            ? { provedor: destino }
            : { provedor: destino, chave: chave || undefined },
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
    if (destino === 'local' || destino === 'strata') return;
    try {
      await assistente.conectar({ esquecer: destino });
      situacao = { ok: true, texto: txt('A chave foi apagada deste computador.', 'The key was removed from this computer.') };
    } catch (erro) {
      situacao = { ok: false, texto: (erro as Error).message || txt('O assistente não respondeu.', 'The assistant did not respond.') };
    }
  }
</script>

{#snippet chaveLigada(rotulo: string, ligado: boolean | 'mixed', aoMudar: (v: boolean) => void, ajuda?: string)}
  <div class="linha-opcao">
    <span>{rotulo}</span>
    <button class="settings-switch" type="button" role="switch" aria-label={rotulo} aria-checked={ligado} aria-describedby={ajuda} onclick={() => aoMudar(ligado !== true)}><span></span></button>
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
        value={porta ?? String(assistente.destino?.porta ?? 11434)}
        oninput={(e) => (porta = e.currentTarget.value = e.currentTarget.value.replace(/\D/g, ''))}
        onkeydown={(e) => e.key === 'Enter' && void conectar()} />
      <button type="button" class="quiet-button" disabled={testando || rodando} onclick={conectar}>{txt('Testar e usar', 'Test and use')}</button>
    </div>
  {:else if destino === 'strata'}
    <p class="rotulo">{txt('Servidor local do Strata', 'Local Strata server')}</p>
    <div class="endereco">
      <span>http://127.0.0.1:8080</span>
      <button type="button" class="quiet-button" disabled={testando || rodando} onclick={conectar}>{txt('Testar e usar', 'Test and use')}</button>
    </div>
    <p class="ajuda">{txt('O endereço pode ser trocado pela variável NUWELL_STRATA_URL.', 'Set NUWELL_STRATA_URL to use another address.')}</p>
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
    {@render lista(txt('Modelo', 'Model'), assistente.modelo?.nome ?? '', '', (assistente.estado?.modelos ?? []).filter((m) => m.ferramentas).map((m) => [m.nome, m.nome] as const), (v) => ajustar('modelo', v))}
  {/if}
</details>

<details>
  <summary>{txt('Criação de slides', 'Creating slides')}</summary>
  <p class="ajuda">{txt('Valem quando você pede para criar ou editar slides.', 'Used when you ask to create or edit slides.')}</p>
  {@render chaveLigada(t('assistant.alwaysEditAuto'), assistente.ajustes.aplicarAutomatico, (v) => ajustar('aplicarAutomatico', v))}
  {@render chaveLigada(txt('Conferir contas com SymPy', 'Check calculations with SymPy'), opcoes.conferirContas, (v) => mudar('conferirContas', v), 'assistente-conferir-ajuda')}
  <p class="ajuda" id="assistente-conferir-ajuda">{txt('Vale para os pedidos enviados com a opção ligada. A conferência roda em segundo plano e pode demorar; não altera os slides. Verifica apenas igualdades algébricas simples criadas ou alteradas no pedido. Não confere unidades, hipóteses nem explicações em linguagem natural; o que estiver fora do formato suportado aparece como não verificado.', 'Applies to requests sent while this option is on. The check runs in the background and may take a while; it does not change the slides. It covers only simple algebraic equalities created or changed by the request. It does not check units, assumptions, or natural-language explanations; anything outside the supported format appears as not verified.')}</p>
  {@render chaveLigada(txt('Escrever também o material do aluno', 'Also write the student material'), opcoes.materialAluno, (v) => mudar('materialAluno', v))}
  <p class="ajuda">{txt('Desligado, você recebe só os slides. Ligado, cada slide ganha notas de estudo, exercícios resolvidos e propostos com solução, que aparecem no modo Material. Também vale se você pedir isso por escrito.', 'Off, you get slides only. On, each slide also gets study notes plus worked and proposed exercises with solutions, shown in Material mode. It also applies if you ask for it in writing.')}</p>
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
  <summary>
    <span class="summary-titulo">{txt('Tipos de blocos permitidos', 'Allowed block types')}</span>
    <span class="sum-badge">{totalBlocosAtivos}/{TIPOS_DE_BLOCO.length}</span>
  </summary>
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
    {@render chaveLigada(txt('Pensar antes de responder', 'Think before answering'), assistente.ajustes.pensar, (v) => ajustar('pensar', v))}
  {/if}
  {@render lista(txt('Criatividade', 'Creativity'), assistente.ajustes.temperatura, '', [['0.2', txt('Baixa', 'Low')], ['0.5', txt('Média', 'Medium')], ['0.9', txt('Alta', 'High')]], (v) => ajustar('temperatura', v))}
  {@render lista(txt('Memória de contexto', 'Context memory'), assistente.ajustes.contexto, '', [['4096', '4.096 tokens'], ['8192', '8.192 tokens'], ['16384', '16.384 tokens']], (v) => ajustar('contexto', v))}
</details>

<style>
  .situacao {
    color: var(--danger);
    font-size: var(--font-size-sm);
  }
  .situacao.bom {
    color: var(--accent);
  }
  .summary-titulo {
    margin-inline-end: auto;
  }
  .sum-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 20px;
    padding: 0 7px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface-sunken);
    color: var(--muted);
    font-size: var(--font-size-xs);
    font-weight: 600;
    line-height: 1;
    font-variant-numeric: tabular-nums;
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
  select {
    max-width: 210px;
    padding: 6px 8px;
  }
  .endereco:focus-within {
    border-color: var(--accent);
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
  .linha-opcao {
    display: flex;
    min-height: 38px;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
</style>
