<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { sessaoEstudio } from '../block-studio/sessao.svelte';
  import { autossave } from '../projetos/autossave.svelte';
  import { editor } from '../state/editor.svelte';
  import CursoresColab from './CursoresColab.svelte';
  import type { Conflito } from './copia';
  import Icon from '../components/Icon.svelte';
  import { painel } from './painel.svelte';
  import { grupoUi } from './registro.svelte';
  import type { Block } from '../types';

  let nome = $state('');
  let vagas = $state(4);
  let imagens = $state(true);
  let codigo = $state('');
  /** Aceita o link inteiro ou só o código. */
  const codigoDoConvite = (texto: string) => {
    const limpo = texto.trim();
    try {
      return new URL(limpo).searchParams.get('sala')?.trim().toUpperCase() ?? limpo;
    } catch {
      return limpo.toUpperCase().replace(/[\s-]/g, '');
    }
  };
  let aba = $state<'criar' | 'entrar'>('criar');
  let copiado = $state('');
  let dialogo: HTMLDialogElement | undefined = $state();
  let agora = $state(Date.now());
  const celular = window.matchMedia('(pointer: coarse)').matches;

  const estado = $derived(painel.estado);
  const info = $derived(estado?.info ?? null);
  const souDono = $derived(info?.donoId === painel.sessao?.credencial.pessoaId);
  const eu = $derived(painel.sessao?.credencial.pessoaId);
  /** Diferença entre o relógio do servidor e o daqui. */
  const desvio = $derived(info ? info.agora - Date.now() : 0);
  const minutosRestantes = $derived(info ? Math.max(0, Math.ceil((info.fimEm - agora - desvio) / 60000)) : 0);
  const podeAssumir = $derived(
    Boolean(info?.assumirAPartirDe) && !souDono && agora + desvio >= (info?.assumirAPartirDe ?? 0),
  );
  const noMeuEstudio = $derived.by(() => {
    const alvo = sessaoEstudio.aberto ? sessaoEstudio.endereco : null;
    if (!alvo || !estado) return [];
    return estado.presencas
      .filter((p) => p.onde.estudio && p.onde.slideId === alvo.slideId && p.onde.blocoId === alvo.blockId)
      .map((p) => apelidoDe(p.pessoaId));
  });

  const apelidoDe = (id: string) => info?.pessoas.find((p) => p.id === id)?.apelido ?? 'Alguém';
  function onde(id: string): string {
    const presenca = estado?.presencas.find((p) => p.pessoaId === id);
    if (!presenca) return '';
    if (presenca.onde.parado) return 'ausente';
    const indice = editor.slides.findIndex((s) => s.id === presenca.onde.slideId);
    if (indice < 0) return '';
    return presenca.onde.estudio ? `no estúdio, slide ${indice + 1}` : `slide ${indice + 1}`;
  }
  function irPara(id: string) {
    const presenca = estado?.presencas.find((p) => p.pessoaId === id);
    const indice = editor.slides.findIndex((s) => s.id === presenca?.onde.slideId);
    if (indice >= 0) editor.selectSlide(indice);
  }
  const resumo = (bloco?: Block) => {
    if (!bloco) return '(excluído)';
    const dados = bloco.data as unknown as Record<string, unknown>;
    const texto = Object.values(dados).find((v): v is string => typeof v === 'string' && Boolean(v.trim()));
    return texto?.slice(0, 80) ?? bloco.type;
  };
  const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
  const hora = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const linkDeConvite = $derived(info ? `${location.origin}/?sala=${info.codigo}` : '');
  const alerta = $derived(
    Boolean(info?.encerradaEm || info?.pausada || estado?.aviso || (info && minutosRestantes <= 15)) ||
      estado?.situacao === 'sem-conexao',
  );

  // `agora`, a sessão e a janela entram como dependências: a lista vem do armazenamento do navegador.
  const grupos = $derived.by(() => {
    void grupoUi.aberto;
    return painel.sessao ? [] : painel.grupos().filter((g) => !g.fimEm || g.fimEm > agora);
  });
  const prazo = (fimEm?: number) => {
    if (!fimEm) return '';
    const horas = Math.floor((fimEm - agora) / 3_600_000);
    return horas >= 1 ? `termina em ${plural(horas, 'hora', 'horas')}` : 'termina em menos de 1 hora';
  };

  // O cabeçalho do editor mostra o estado da sala sem carregar este módulo.
  $effect(() => {
    grupoUi.resumo = info
      ? info.encerradaEm
        ? 'Grupo encerrado'
        : info.pausada
          ? 'Grupo pausado'
          : estado?.situacao === 'sem-conexao'
            ? 'Sem conexão'
            : `Grupo ${info.pessoas.filter((p) => p.online).length}/${info.vagas}`
      : grupos.length
        ? 'Voltar ao grupo'
        : '';
    grupoUi.alerta = alerta;
  });
  $effect(() => {
    if (!dialogo) return;
    if (grupoUi.aberto && !dialogo.open) {
      void painel.atualizarCopia();
      dialogo.showModal();
    } else if (!grupoUi.aberto && dialogo.open) dialogo.close();
  });
  $effect(() => {
    // Ao entrar na sala, a janela passa a mostrar a sala; ao sair, volta ao início.
    if (!painel.sessao) copiado = '';
  });

  async function copiar() {
    try {
      await navigator.clipboard.writeText(linkDeConvite);
      copiado = 'link';
    } catch {
      copiado = '';
    }
    setTimeout(() => (copiado = ''), 2000);
  }

  function abrirAviso(elemento: HTMLElement) {
    // Camada do topo: o estúdio é um diálogo modal.
    elemento.showPopover?.();
  }

  function aoEscolherArquivo(event: Event) {
    const entrada = event.currentTarget as HTMLInputElement;
    const arquivo = entrada.files?.[0];
    entrada.value = '';
    if (arquivo) void painel.juntarArquivo(arquivo);
  }

  function limparConvite() {
    const endereco = new URL(location.href);
    if (!endereco.searchParams.has('sala')) return;
    endereco.searchParams.delete('sala');
    history.replaceState(history.state, '', endereco);
  }

  let convite = $state(new URLSearchParams(location.search).get('sala'));

  // O projeto é lido do disco depois que o painel monta: só então dá para saber a sala dele.
  $effect(() => {
    if (!autossave.pronto || !autossave.nome) return;
    untrack(() => void painel.retomar());
  });

  // Quem já esteve na sala do convite volta direto, sem preencher nada.
  $effect(() => {
    if (!convite || !autossave.pronto) return;
    const recebido = convite;
    convite = null;
    untrack(() => {
      codigo = recebido;
      aba = 'entrar';
      const projeto = painel.projetoDoConvite(codigoDoConvite(recebido));
      if (!projeto) return void (grupoUi.aberto = true);
      void painel.voltar(projeto).then(() => {
        if (painel.sessao) limparConvite();
        else grupoUi.aberto = true;
      });
    });
  });

  onMount(() => {
    const pulso = setInterval(() => (agora = Date.now()), 5000);
    return () => {
      clearInterval(pulso);
      painel.sair(false);
    };
  });
</script>

{#if painel.sessao}<CursoresColab />{/if}

{#if noMeuEstudio.length}
  <div class="colab-flutuante" popover="manual" use:abrirAviso role="status">
    {noMeuEstudio.join(', ')} também está no estúdio deste bloco. Só os campos que você alterar serão aplicados.
  </div>
{/if}

<dialog
  bind:this={dialogo}
  class="colab-dialogo"
  aria-labelledby="colab-titulo"
  oncancel={(event) => {
    event.preventDefault();
    grupoUi.aberto = false;
  }}
  onclose={() => (grupoUi.aberto = false)}
>
  <div class="colab-corpo">
    <header class="colab-cabecalho">
      <div>
        <h2 id="colab-titulo">{info ? info.nome : 'Editar em grupo'}</h2>
        <p>
          {#if info}
            Todos editam esta apresentação ao mesmo tempo.
          {:else}
            Várias pessoas escrevem juntas, cada uma no seu computador.
          {/if}
        </p>
      </div>
      <button
        type="button"
        class="quiet-button colab-fechar"
        aria-label="Fechar"
        onclick={() => (grupoUi.aberto = false)}
      >
        <Icon name="close" />
      </button>
    </header>

    <div class="colab-conteudo">
      {#if celular}
        <p class="colab-aviso">A edição em grupo não está disponível no celular. Abra no computador.</p>
      {:else}
        {#if painel.erro}<p class="colab-aviso erro" role="alert">{painel.erro}</p>{/if}
        {#if estado?.aviso}<p class="colab-aviso erro" role="alert">{estado.aviso}</p>{/if}

        {#if painel.conflitos.length}
          <section class="colab-secao">
            <div class="colab-titulo-secao">
              <h3>Revisão do reencontro</h3>
              <p>Estes blocos mudaram dos dois lados. Eles já estão juntados; escolha se quer outra versão.</p>
            </div>
            {#each painel.conflitos as conflito (`${conflito.slideId}/${conflito.blocoId}`)}
              {@render revisao(conflito)}
            {/each}
          </section>
        {/if}

        {#if !painel.sessao}
          {#if grupos.length}
            <section class="colab-secao" aria-labelledby="colab-meus-titulo">
              <div class="colab-titulo-secao">
                <h3 id="colab-meus-titulo">Seus grupos</h3>
                <p>Sua vaga continua guardada: volte para ver como a apresentação está agora.</p>
              </div>
              <ul class="colab-lista">
                {#each grupos as grupo (grupo.projeto)}
                  <li>
                    <span>{grupo.nome}<small>{prazo(grupo.fimEm)}</small></span>
                    <button
                      type="button"
                      class="present-button"
                      disabled={painel.ocupado}
                      onclick={() =>
                        void painel.voltar(grupo.projeto).then(() => {
                          if (painel.sessao) grupoUi.aberto = false;
                        })}
                    >
                      Voltar ao grupo
                    </button>
                  </li>
                {/each}
              </ul>
            </section>
          {/if}
          <div class="colab-campo">
            <label for="colab-apelido">Como você quer aparecer</label>
            <input
              id="colab-apelido"
              bind:value={painel.apelido}
              maxlength="24"
              autocomplete="off"
              placeholder="Seu apelido"
            />
            <small>Só um apelido: nada de e-mail ou nome completo.</small>
          </div>

          <div class="colab-abas" role="tablist" aria-label="O que você quer fazer">
            <button type="button" role="tab" aria-selected={aba === 'criar'} onclick={() => (aba = 'criar')}>
              {painel.copia ? 'Reunir o grupo' : 'Começar um grupo'}
            </button>
            <button type="button" role="tab" aria-selected={aba === 'entrar'} onclick={() => (aba = 'entrar')}>
              Entrar com um convite
            </button>
          </div>

          {#if aba === 'criar'}
            <form
              class="colab-secao"
              onsubmit={(event) => {
                event.preventDefault();
                void painel.criar(nome.trim() || editor.title, vagas, imagens);
              }}
            >
              <p class="colab-dica">
                {#if painel.copia}
                  Você já editou esta apresentação em grupo (cópia #{painel.hash}). Reunir cria uma nova sala a partir
                  dela.
                {:else}
                  Esta apresentação vira o ponto de partida. O convite é gerado automaticamente quando você criar.
                {/if}
              </p>
              <div class="colab-campo">
                <label for="colab-nome">Nome do grupo</label>
                <input id="colab-nome" bind:value={nome} placeholder={editor.title} maxlength="80" />
              </div>
              <div class="colab-campo">
                <label for="colab-vagas">Quantas pessoas, no máximo</label>
                <select id="colab-vagas" bind:value={vagas}>
                  {#each [2, 3, 4, 5, 6, 7, 8] as n (n)}<option value={n}>{n} pessoas</option>{/each}
                </select>
                <small>Cada pessoa fica com a sua vaga. Quem perder o acesso volta pelo convite, com o mesmo apelido.</small>
              </div>
              <label class="colab-opcao">
                <input type="checkbox" bind:checked={imagens} />
                <span>
                  <strong>Compartilhar imagens e modelos 3D</strong>
                  <small>Os arquivos são enviados ao servidor enquanto o grupo trabalha e apagados depois.</small>
                </span>
              </label>
              <button
                type="submit"
                class="present-button colab-primario"
                disabled={painel.ocupado || !painel.apelido.trim()}
              >
                {painel.copia ? 'Reunir grupo' : 'Criar grupo e gerar convite'}
              </button>
            </form>
          {:else}
            <form
              class="colab-secao"
              onsubmit={(event) => {
                event.preventDefault();
                void painel.entrar(codigoDoConvite(codigo)).then(() => {
                  // Quem entra por convite vai direto para o editor; só fica a janela se houver conflitos a revisar.
                  if (!painel.sessao) return;
                  // Com cópia anterior, espera a sala ligar: se houver conflitos, a revisão fica na janela.
                  const ate = Date.now() + 6000;
                  const fechar = () => {
                    if (painel.conflitos.length || !painel.sessao) return;
                    if (painel.estado?.situacao !== 'ligada' && Date.now() < ate) return void setTimeout(fechar, 100);
                    grupoUi.aberto = false;
                  };
                  if (painel.copia) fechar();
                  else grupoUi.aberto = false;
                  limparConvite();
                });
              }}
            >
              <p class="colab-dica">
                Cole aqui o link que a pessoa do grupo enviou. Se você abriu o link, o convite já veio preenchido. Já
                estava no grupo? Use o mesmo apelido para recuperar a sua vaga.
              </p>
              <div class="colab-campo">
                <label for="colab-codigo">Link do convite</label>
                <input id="colab-codigo" bind:value={codigo} placeholder="Cole o link do convite" autocomplete="off" />
                <small>É o link do grupo de edição, não o código que os alunos usam nas atividades ao vivo.</small>
              </div>
              <button
                type="submit"
                class="present-button colab-primario"
                disabled={painel.ocupado || !painel.apelido.trim() || !codigo.trim()}
              >
                Entrar no grupo
              </button>
            </form>
          {/if}

          {#if painel.copia}
            <details class="colab-detalhes">
              <summary>
                <span><strong>Sem servidor</strong><small>Juntar o arquivo de um colega</small></span>
                <span class="colab-seta" aria-hidden="true"><Icon name="down" /></span>
              </summary>
              <label class="colab-arquivo">
                Escolha o <code>.nuwell.zip</code> dele
                <input type="file" accept=".zip" onchange={aoEscolherArquivo} />
              </label>
            </details>
          {/if}
        {:else}
          {#if estado?.situacao === 'sem-conexao'}
            <p class="colab-aviso erro" role="status">Sem conexão. Continue escrevendo: ao voltar, tudo é juntado.</p>
          {:else if estado?.situacao === 'conectando'}
            <p class="colab-aviso" role="status">Conectando…</p>
          {/if}

          {#if info}
            {#if info.encerradaEm}
              <p class="colab-aviso erro">
                O grupo terminou: somente leitura. Os dados saem do servidor às {hora(info.apagaEm - desvio)}. Se todos
                perderem as cópias, não há como recuperar.
              </p>
            {:else if info.pausada}
              <p class="colab-aviso erro">
                Grupo pausado: o que você escrever agora fica só aqui até retomar.
                <button type="button" class="quiet-button" onclick={() => painel.sessao?.acao('retomar')}>
                  Retomar
                </button>
              </p>
            {:else if minutosRestantes <= 15}
              <p class="colab-aviso erro">O grupo termina em {minutosRestantes} min.</p>
            {/if}

            <section class="colab-secao colab-convite" aria-labelledby="colab-convite-titulo">
              <div class="colab-titulo-secao">
                <h3 id="colab-convite-titulo">Convite</h3>
                <p>
                  {info.fechada
                    ? 'A entrada está fechada: ninguém novo consegue entrar.'
                    : 'Envie este link a quem vai editar junto. Quem abrir só precisa escolher um apelido.'}
                </p>
              </div>
              <input
                class="colab-link"
                data-convite
                readonly
                value={linkDeConvite}
                aria-label="Link do convite"
                onfocus={(e) => e.currentTarget.select()}
              />
              <div class="colab-linha">
                <button type="button" class="present-button" onclick={copiar}>
                  <Icon name="copy" />{copiado ? 'Link copiado' : 'Copiar link do convite'}
                </button>
              </div>
              <p class="colab-dica">
                Este link é só para editar junto. O código para os alunos entrarem em uma atividade ao vivo é outro e
                aparece em Apresentar.
              </p>
              {#if !info.imagens}
                <p class="colab-aviso">
                  As imagens e os modelos 3D não são enviados neste grupo: os colegas veem um quadro cinza no lugar.
                  {#if souDono && !info.encerradaEm}
                    <button type="button" class="quiet-button" onclick={() => painel.sessao?.acao('ligarImagens')}>
                      Compartilhar imagens
                    </button>
                  {/if}
                </p>
              {/if}
            </section>

            <section class="colab-secao" aria-labelledby="colab-pessoas-titulo">
              <div class="colab-titulo-secao">
                <h3 id="colab-pessoas-titulo">Pessoas · {info.pessoas.length} de {info.vagas}</h3>
              </div>
              <ul class="colab-pessoas">
                {#each info.pessoas as pessoa (pessoa.id)}
                  <li>
                    <button
                      type="button"
                      class="colab-pessoa"
                      onclick={() => {
                        irPara(pessoa.id);
                        grupoUi.aberto = false;
                      }}
                    >
                      <span class="colab-ponto" class:on={pessoa.online} aria-hidden="true"></span>
                      <span>
                        {pessoa.apelido}{pessoa.id === eu ? ' (você)' : ''}{pessoa.id === info.donoId ? ' · dono' : ''}
                        <small>{pessoa.online ? onde(pessoa.id) : 'desconectado'}</small>
                      </span>
                    </button>
                    {#if souDono && pessoa.id !== eu && !info.encerradaEm}
                      <span class="colab-linha">
                        <button
                          type="button"
                          class="quiet-button"
                          onclick={() => painel.sessao?.acao('passarDono', pessoa.id)}
                        >
                          Passar o comando
                        </button>
                        <button
                          type="button"
                          class="quiet-button"
                          onclick={() => painel.sessao?.acao('remover', pessoa.id)}
                        >
                          Remover
                        </button>
                      </span>
                    {/if}
                  </li>
                {/each}
              </ul>
              {#if podeAssumir}
                <button type="button" class="quiet-button" onclick={() => painel.sessao?.acao('assumirDono')}>
                  O dono saiu: assumir o comando
                </button>
              {/if}
            </section>

            {#if souDono && !info.encerradaEm}
              <details class="colab-detalhes">
                <summary>
                  <span><strong>Gerenciar o grupo</strong><small>Código, entrada, pausa e encerramento</small></span>
                  <span class="colab-seta" aria-hidden="true"><Icon name="down" /></span>
                </summary>
                <div class="colab-linha colab-gerenciar">
                  <button type="button" class="quiet-button" onclick={() => painel.sessao?.acao('novoCodigo')}>
                    Gerar outro convite
                  </button>
                  <button
                    type="button"
                    class="quiet-button"
                    onclick={() => painel.sessao?.acao(info.fechada ? 'abrirEntrada' : 'fecharEntrada')}
                  >
                    {info.fechada ? 'Reabrir a entrada' : 'Fechar a entrada'}
                  </button>
                  {#if !info.pausada}
                    <button type="button" class="quiet-button" onclick={() => painel.sessao?.acao('pausar')}>
                      Pausar
                    </button>
                  {/if}
                  <button type="button" class="quiet-button perigo" onclick={() => painel.sessao?.acao('encerrar')}>
                    Encerrar para todos
                  </button>
                </div>
              </details>
            {/if}
          {/if}

          <details class="colab-detalhes">
            <summary>
              <span>
                <strong>Lixeira</strong><small>
                  {plural(estado?.lixeira.length ?? 0, 'item removido', 'itens removidos')} por alguém do grupo
                </small>
              </span>
              <span class="colab-seta" aria-hidden="true"><Icon name="down" /></span>
            </summary>
            <ul class="colab-lista">
              {#each estado?.lixeira ?? [] as item (`${item.slideId}/${item.blocoId ?? ''}`)}
                <li>
                  <span>{item.rotulo}<small>{apelidoDe(item.por)}, {hora(item.em)}</small></span>
                  <button type="button" class="quiet-button" onclick={() => painel.sessao?.restaurar(item)}>
                    Restaurar
                  </button>
                </li>
              {/each}
            </ul>
          </details>

          <details class="colab-detalhes">
            <summary>
              <span>
                <strong>Histórico</strong><small>
                  {plural(estado?.fotos.length ?? 0, 'versão salva', 'versões salvas')} neste navegador
                </small>
              </span>
              <span class="colab-seta" aria-hidden="true"><Icon name="down" /></span>
            </summary>
            <ul class="colab-lista">
              {#each estado?.fotos ?? [] as foto (foto)}
                <li>
                  <span>{hora(foto.quando)}<small>{foto.quem.join(', ')}</small></span>
                  <button type="button" class="quiet-button" onclick={() => painel.sessao?.alterar(foto.deck)}>
                    Restaurar
                  </button>
                </li>
              {/each}
            </ul>
          </details>
        {/if}
      {/if}
    </div>

    {#if painel.sessao && !celular}
      <footer class="colab-rodape">
        <button type="button" class="quiet-button" onclick={() => painel.sessao?.desfazer()}>
          Desfazer o meu último
        </button>
        <button type="button" class="quiet-button" onclick={() => void painel.baixar()}>Baixar minha cópia</button>
        <button
          type="button"
          class="quiet-button perigo"
          onclick={() => {
            painel.sair(true);
            grupoUi.aberto = false;
          }}
        >
          Sair do grupo
        </button>
      </footer>
    {/if}
  </div>
</dialog>

{#snippet revisao(conflito: Conflito)}
  <div class="conflito">
    <p><strong>Meu:</strong> {resumo(conflito.meu)}</p>
    <p><strong>{painel.sessao ? 'Do grupo' : 'Do arquivo'}:</strong> {resumo(conflito.sala)}</p>
    <div class="colab-linha">
      <button type="button" class="quiet-button" onclick={() => painel.escolher(conflito, 'junto')}>
        Manter juntado
      </button>
      <button type="button" class="quiet-button" onclick={() => painel.escolher(conflito, 'sala')}>
        {painel.sessao ? 'O do grupo' : 'O do arquivo'}
      </button>
      <button type="button" class="quiet-button" onclick={() => painel.escolher(conflito, 'meu')}>O meu</button>
    </div>
  </div>
{/snippet}

<style>
  .colab-dialogo {
    width: min(560px, calc(100vw - 32px));
    max-height: calc(100dvh - 32px);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-window);
    background: var(--panel);
    color: var(--ink);
    box-shadow: var(--shadow-dialog);
    overflow: hidden;
  }
  .colab-dialogo::backdrop {
    background: var(--overlay);
  }
  .colab-corpo {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    max-height: calc(100dvh - 32px);
    min-height: 0;
  }
  .colab-cabecalho,
  .colab-rodape {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    padding: 20px 24px;
  }
  .colab-cabecalho {
    border-bottom: 1px solid var(--line-soft);
  }
  .colab-rodape {
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    padding: 16px 24px;
    border-top: 1px solid var(--line-soft);
  }
  h2,
  h3,
  p,
  ul {
    margin: 0;
    padding: 0;
  }
  .colab-cabecalho h2 {
    font-size: 20px;
    line-height: 1.25;
    font-weight: 600;
  }
  .colab-cabecalho p,
  .colab-titulo-secao p,
  .colab-dica {
    margin-top: 4px;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.5;
  }
  .colab-fechar {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    min-height: 36px;
    padding: 0;
    flex: none;
  }
  .colab-fechar :global(svg) {
    width: 18px;
    height: 18px;
  }
  .colab-conteudo {
    display: grid;
    align-content: start;
    gap: 20px;
    min-height: 0;
    padding: 20px 24px;
    overflow: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--line-strong) transparent;
  }
  .colab-secao {
    display: grid;
    gap: 14px;
  }
  .colab-titulo-secao h3 {
    font-size: 14px;
    font-weight: 600;
    line-height: 1.35;
  }
  .colab-campo {
    display: grid;
    gap: 8px;
  }
  .colab-campo label {
    font-size: 13px;
    font-weight: 600;
  }
  .colab-campo small,
  small {
    display: block;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.4;
    font-weight: 400;
  }
  .colab-dialogo input:not([type='checkbox']):not([type='file']),
  .colab-dialogo select {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
    min-height: 40px;
    padding: 8px 12px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-control);
    background: var(--panel);
    color: inherit;
    font: inherit;
    font-size: 14px;
  }
  .colab-dialogo input:focus-visible,
  .colab-dialogo select:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--accent) 28%, transparent);
    outline-offset: 1px;
    border-color: var(--accent);
  }
  .colab-abas {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
    padding: 4px;
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    background: var(--surface-hover);
  }
  .colab-abas button {
    min-height: 36px;
    border: 0;
    border-radius: calc(var(--radius-control) - 2px);
    background: transparent;
    color: var(--muted);
    font-size: 13px;
    font-weight: 600;
  }
  .colab-abas button[aria-selected='true'] {
    background: var(--panel);
    color: var(--ink);
    box-shadow: var(--shadow-popover, 0 1px 3px rgba(15, 23, 42, 0.12));
  }
  .colab-opcao {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 12px;
    align-items: start;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    cursor: pointer;
  }
  .colab-opcao strong {
    display: block;
    font-size: 13px;
    margin-bottom: 2px;
  }
  .colab-primario {
    min-height: 40px;
    justify-self: end;
    padding-inline: 16px;
    border-radius: var(--radius-control);
    font-size: 14px;
  }
  .colab-linha {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .colab-linha :global(svg) {
    width: 16px;
    height: 16px;
    margin-inline-end: 6px;
  }
  .colab-convite {
    padding: 16px;
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    background: color-mix(in srgb, var(--accent) 5%, var(--panel));
  }
  .colab-dialogo input.colab-link {
    font-family: var(--font-mono, monospace);
    font-size: 13px;
    background: var(--panel);
  }
  .colab-pessoas,
  .colab-lista {
    display: grid;
    gap: 2px;
    list-style: none;
  }
  .colab-pessoas li,
  .colab-lista li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 0;
    border-bottom: 1px solid var(--line-soft);
  }
  .colab-pessoa {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 10px;
    flex: 1;
    border: 0;
    background: transparent;
    color: inherit;
    font-size: 14px;
    text-align: left;
  }
  .colab-ponto {
    width: 8px;
    height: 8px;
    flex: none;
    border-radius: 50%;
    background: var(--line-strong);
  }
  .colab-ponto.on {
    background: var(--accent);
  }
  .colab-detalhes {
    border-top: 1px solid var(--line);
  }
  .colab-detalhes > summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 56px;
    padding: 10px 0;
    cursor: pointer;
    list-style: none;
  }
  .colab-detalhes > summary::-webkit-details-marker {
    display: none;
  }
  .colab-detalhes > summary > span:first-child {
    display: grid;
    gap: 2px;
  }
  .colab-detalhes > summary strong {
    font-size: 14px;
    font-weight: 600;
  }
  .colab-seta {
    display: inline-flex;
    color: var(--muted);
    transition: transform var(--motion-base) var(--motion-ease);
  }
  .colab-seta :global(svg) {
    width: 16px;
    height: 16px;
  }
  .colab-detalhes[open] > summary .colab-seta {
    transform: rotate(180deg);
  }
  .colab-gerenciar,
  .colab-arquivo {
    padding-bottom: 14px;
  }
  .colab-arquivo {
    display: grid;
    gap: 8px;
    font-size: 13px;
  }
  .colab-aviso {
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    font-size: 13px;
    line-height: 1.45;
  }
  .colab-aviso.erro {
    border-color: color-mix(in srgb, var(--danger) 30%, var(--line));
    background: color-mix(in srgb, var(--danger) 6%, var(--panel));
    color: var(--danger);
  }
  .perigo {
    color: var(--danger);
  }
  .conflito {
    display: grid;
    gap: 6px;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    font-size: 13px;
  }
  .colab-dialogo :is(button, summary):focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  .colab-flutuante {
    inset: 12px auto auto 50%;
    margin: 0;
    transform: translateX(-50%);
    padding: 8px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    background: var(--panel);
    color: var(--ink);
    font: 12px/1.4 var(--font-ui);
  }
  @media (max-width: 600px) {
    .colab-cabecalho,
    .colab-conteudo,
    .colab-rodape {
      padding: 16px;
    }
  }
</style>
