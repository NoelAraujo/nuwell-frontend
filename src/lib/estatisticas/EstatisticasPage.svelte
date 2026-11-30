<script lang="ts">
  import { onMount } from 'svelte';
  import { carregarEstatisticas, MENSAGEM_ERRO_ESTATISTICAS, type ResumoEstatisticas } from './api';
  import {
    formatarDataCurta,
    formatarDataHora,
    formatarNumero,
    formatarPorcentagem,
    porcentagem,
    prepararResumo,
    rotuloFormato,
  } from './formato';

  let resumo = $state<ResumoEstatisticas | null>(null);
  let carregando = $state(true);
  let erro = $state(false);

  const exibicao = $derived(resumo ? prepararResumo(resumo) : null);

  onMount(() => {
    const controlador = new AbortController();

    carregarEstatisticas(controlador.signal)
      .then((dados) => {
        if (!controlador.signal.aborted) resumo = dados;
      })
      .catch((falha: unknown) => {
        if (controlador.signal.aborted) return;
        if ((falha as { name?: string } | null)?.name === 'AbortError') return;
        erro = true;
      })
      .finally(() => {
        if (!controlador.signal.aborted) carregando = false;
      });

    return () => controlador.abort();
  });
</script>

<svelte:head>
  <title>Os números do NuWell</title>
  <meta
    name="description"
    content="Números públicos do NuWell: alunos em aula, aulas entregues, professores ativos, slides criados e importações."
  />
</svelte:head>

<main class="stats-page" aria-labelledby="titulo-estatisticas">
  <header class="stats-topo">
    <nav aria-label="Navegação da página de estatísticas">
      <a class="stats-voltar" href="/">← Início</a>
    </nav>
    <h1 id="titulo-estatisticas">Os números do NuWell</h1>
    <p class="stats-linha-fina">
      Tudo aqui é contado de forma agregada. Não usamos cookie, não guardamos IP e não guardamos identificador de
      usuário.
    </p>
    {#if resumo}
      <p class="stats-atualizado">
        Atualizado em:
        <time datetime={resumo.atualizadoEm}>{formatarDataHora(resumo.atualizadoEm)}</time>
      </p>
    {/if}
  </header>

  {#if carregando}
    <p class="stats-estado" role="status" aria-live="polite">Carregando os números...</p>
  {:else if erro}
    <p class="stats-estado stats-erro" role="alert">{MENSAGEM_ERRO_ESTATISTICAS}</p>
  {:else if resumo && exibicao}
    <section class="stats-principal" aria-labelledby="rotulo-alunos">
      <span class="stats-rotulo" id="rotulo-alunos">Alunos em aula</span>
      <strong class="stats-numero-grande">{formatarNumero(exibicao.numeroPrincipal)}</strong>
      <p class="stats-contexto">{exibicao.frase}</p>
    </section>

    <section class="stats-cartoes" aria-label="Resumo do período">
      <article class="stats-cartao" aria-labelledby="rotulo-aulas">
        <h2 class="stats-rotulo" id="rotulo-aulas">Aulas entregues</h2>
        <strong class="stats-numero">{formatarNumero(resumo.periodo.aulasEntregues)}</strong>
        <span class="stats-nota">
          Desde o início: {formatarNumero(resumo.total.aulasEntregues)}
        </span>
      </article>
      <article class="stats-cartao" aria-labelledby="rotulo-professores">
        <h2 class="stats-rotulo" id="rotulo-professores">Professores ativos</h2>
        <strong class="stats-numero">{formatarNumero(resumo.periodo.professoresAtivos)}</strong>
        <span class="stats-nota">
          Janela anterior: {formatarNumero(resumo.janelaAnterior.professoresAtivos)}
        </span>
      </article>
      <article class="stats-cartao" aria-labelledby="rotulo-slides">
        <h2 class="stats-rotulo" id="rotulo-slides">Slides criados</h2>
        <strong class="stats-numero">{formatarNumero(resumo.periodo.slidesCriados)}</strong>
        <span class="stats-nota">
          Desde o início: {formatarNumero(resumo.total.slidesCriados)}
        </span>
      </article>
      <article class="stats-cartao" aria-labelledby="rotulo-importacoes">
        <h2 class="stats-rotulo" id="rotulo-importacoes">Arquivos importados</h2>
        <strong class="stats-numero">{formatarNumero(resumo.periodo.importacoes)}</strong>
        <span class="stats-nota">
          Desde o início: {formatarNumero(resumo.total.importacoes)}
        </span>
      </article>
    </section>

    <section class="stats-bloco" aria-labelledby="titulo-semanal">
      <h2 id="titulo-semanal">Aulas entregues por semana</h2>
      {#if resumo.semanas.length === 0}
        <p class="stats-nota">Sem aulas registradas nesta janela.</p>
      {:else}
        <table class="stats-tabela">
          <caption class="visually-hidden">Aulas entregues por semana</caption>
          <thead>
            <tr>
              <th scope="col">Semana</th>
              <th scope="col">Aulas entregues</th>
            </tr>
          </thead>
          <tbody>
            {#each resumo.semanas as semana (semana.inicio)}
              <tr>
                <th scope="row">
                  <time datetime={semana.inicio}>{formatarDataCurta(semana.inicio)}</time>
                </th>
                <td>
                  <span class="stats-celula">
                    <span class="stats-barra-celula" aria-hidden="true">
                      <span class="stats-barra" style:width={porcentagem(semana.aulasEntregues, exibicao.maiorSemana)}
                      ></span>
                    </span>
                    <span class="stats-barra-valor">{formatarNumero(semana.aulasEntregues)}</span>
                  </span>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
      <p class="stats-nota">
        Janela atual: {resumo.janela.inicio} → {resumo.janela.fim}
        ({formatarNumero(resumo.janela.dias)} dias)
      </p>
    </section>

    <section class="stats-bloco" aria-labelledby="titulo-formatos">
      <h2 id="titulo-formatos">De onde vem o material</h2>
      {#if exibicao.formatosComDados.length === 0}
        <p class="stats-nota">Ainda não há material importado neste período.</p>
      {:else}
        <table class="stats-tabela">
          <caption class="visually-hidden">Participação de cada formato no material importado</caption>
          <thead>
            <tr>
              <th scope="col">Formato</th>
              <th scope="col">Participação</th>
            </tr>
          </thead>
          <tbody>
            {#each exibicao.formatosComDados as item (item.formato)}
              <tr>
                <th scope="row">{rotuloFormato(item.formato)}</th>
                <td>
                  <span class="stats-celula">
                    <span class="stats-barra-celula" aria-hidden="true">
                      <span class="stats-barra" style:width={porcentagem(item.participacao, 1)}></span>
                    </span>
                    <span class="stats-barra-valor">{formatarPorcentagem(item.participacao)}</span>
                  </span>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    </section>

    <section class="stats-bloco" aria-labelledby="titulo-privacidade">
      <h2 id="titulo-privacidade">Como contamos</h2>
      <p class="stats-linha-fina">
        Aula entregue é uma apresentação publicada que teve pelo menos um aluno entrando. Professor ativo é quem
        publicou ao menos uma aula no período. Para contar pessoas distintas usamos um esboço probabilístico do próprio
        Redis: nenhum IP, nenhum user-agent e nenhum identificador de navegador é guardado.
      </p>
    </section>
  {/if}
</main>

<style>
  .stats-page {
    min-height: 100svh;
    max-width: 60rem;
    margin: 0 auto;
    padding: 2rem 1.5rem 4rem;
    color: var(--ink);
    background: var(--canvas);
    font-family: var(--font-ui);
    font-size: var(--font-size-lg);
  }

  .stats-topo h1 {
    margin: 0.75rem 0 0;
    color: var(--ink);
    font-size: 2rem;
    line-height: 1.15;
  }

  .stats-voltar {
    color: var(--accent);
    font-size: 0.9rem;
    text-decoration: none;
    border-radius: var(--radius-sm);
  }

  .stats-voltar:hover {
    text-decoration: underline;
  }

  .stats-voltar:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }

  .stats-linha-fina {
    margin: 0.75rem 0 0;
    color: var(--muted);
    line-height: 1.55;
  }

  .stats-atualizado {
    margin: 0.75rem 0 0;
    color: var(--muted);
    font-size: 0.8rem;
  }

  .stats-estado {
    margin-top: 2rem;
    padding: 3rem 0;
    color: var(--muted);
  }

  .stats-erro {
    color: var(--danger);
  }

  .stats-principal {
    margin-top: 2.5rem;
    padding: 1.5rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--panel);
  }

  .stats-rotulo {
    display: block;
    margin: 0;
    color: var(--muted);
    font-size: 0.7rem;
    font-weight: 600;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .stats-numero-grande {
    display: block;
    margin-top: 0.5rem;
    color: var(--accent);
    font-size: 3.5rem;
    font-variant-numeric: tabular-nums;
    line-height: 1;
  }

  .stats-contexto {
    margin: 0.75rem 0 0;
    color: var(--muted);
    line-height: 1.5;
  }

  .stats-cartoes {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 1rem;
    margin-top: 1.5rem;
  }

  .stats-cartao {
    padding: 1.25rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--panel);
  }

  .stats-numero {
    display: block;
    margin-top: 0.5rem;
    color: var(--ink);
    font-size: 1.9rem;
    font-variant-numeric: tabular-nums;
    line-height: 1;
  }

  .stats-nota {
    display: block;
    margin-top: 0.5rem;
    color: var(--muted);
    font-size: 0.8rem;
  }

  .stats-bloco {
    margin-top: 2.5rem;
  }

  .stats-bloco h2 {
    margin: 0 0 1rem;
    color: var(--ink);
    font-size: 1.1rem;
  }

  .stats-tabela {
    width: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }

  .stats-tabela caption {
    text-align: left;
  }

  .stats-tabela th,
  .stats-tabela td {
    padding: 0.55rem 0.5rem;
    border-bottom: 1px solid var(--line-soft);
    text-align: left;
    vertical-align: middle;
  }

  .stats-tabela thead th {
    color: var(--muted);
    font-size: 0.72rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .stats-tabela tbody th {
    font-weight: 600;
    white-space: nowrap;
  }

  .stats-celula {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .stats-barra-celula {
    flex: 1;
    height: 0.5rem;
    min-width: 2rem;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background: var(--line-soft);
  }

  .stats-barra {
    display: block;
    min-width: 2px;
    height: 100%;
    border-radius: var(--radius-pill);
    background: var(--accent);
  }

  .stats-barra-valor {
    min-width: 4.5rem;
    color: var(--muted);
    text-align: right;
  }

  @media (max-width: 760px) {
    .stats-cartoes {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 460px) {
    .stats-cartoes {
      grid-template-columns: 1fr;
    }

    .stats-celula {
      flex-direction: column;
      align-items: flex-start;
      gap: 0.35rem;
    }

    .stats-barra-valor {
      min-width: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .stats-voltar {
      transition: none;
    }
  }
</style>
