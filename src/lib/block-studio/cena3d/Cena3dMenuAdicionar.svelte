<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import Icon from '../../components/Icon.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import type { DadosCena3d } from '../../blocos/cena3d/modelo';
  import { itemOf } from '../../cenas3d/catalog/registro.js';
  import { NOMES_DAS_DISCIPLINAS } from '../../cenas3d/indice';
  import { DISCIPLINAS, type Disciplina, type IdDisciplina, type PecaMontagem } from '../../cenas3d/tipos';
  import {
    ICONE_FORMAS,
    buscarItens,
    gruposDaDisciplina,
    itensDeCamada,
    itensDeMarcacao,
    itensDeMovimento,
    type CategoriaDoMenu,
    type GrupoDoMenu,
    type ItemDoMenu,
  } from './adicionar/itens';
  import { proximoDaGrade, type SetaDeNavegacao } from './adicionar/navegacao';
  import { lugarDaNovaPeca, ID_CAMADA } from './adicionar/posicao';
  import { adicionarPeca, editarPeca } from './edicao';
  import { TIPOS_ACEITOS, enviarImagemDaCamada, problemaDaImagem } from './imagemDaCamada';
  import IconeSvg from './IconeSvg.svelte';
  import { travadaEfetiva } from './propriedades/operacoes';
  import { uiCena3d as ui } from './ui.svelte';

  type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;
  let {
    dados,
    atualizar,
    projeto = '',
  }: {
    dados: DadosCena3d;
    atualizar: Atualizar;
    /** Nome do projeto: só a camada com imagem precisa dele. */ projeto?: string;
  } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const idMenu = $props.id();
  const LARGURA = 540;
  const ALTURA = 560;
  const MARGEM = 8;
  const ATRASO_DO_DOWNLOAD_MS = 220;
  const TEMPO_DO_AVISO_MS = 7000;

  const CATEGORIAS: { id: CategoriaDoMenu; nome: () => string; icone: string }[] = [
    { id: 'formas', nome: () => pt('Formas', 'Shapes'), icone: ICONE_FORMAS },
    { id: 'camadas', nome: () => pt('Camadas', 'Layers'), icone: 'M3 8l9-5 9 5-9 5zM3 13l9 5 9-5' },
    {
      id: 'marcacoes',
      nome: () => pt('Marcações', 'Markers'),
      icone: 'M12 21s-6-5.500-6-10a6 6 0 0 1 12 0c0 4.500-6 10-6 10zM12 8v3',
    },
    {
      id: 'movimento',
      nome: () => pt('Movimento e gráficos', 'Motion and charts'),
      icone: 'M4 20V4M4 20h17M6 15q4-12 7-4t8-5',
    },
    ...NOMES_DAS_DISCIPLINAS.filter((d) => d.id !== 'formas').map((d) => ({
      id: d.id as CategoriaDoMenu,
      nome: () => d.nome,
      icone: d.icone,
    })),
  ];

  let aberto = $state(false);
  let categoria = $state<CategoriaDoMenu>('formas');
  let busca = $state('');
  let baixadas = $state.raw<Partial<Record<IdDisciplina, Disciplina>>>({});
  let baixando = $state.raw<ReadonlySet<IdDisciplina>>(new Set());
  let falhas = $state.raw<ReadonlySet<IdDisciplina>>(new Set());
  let buscandoTudo = $state(false);
  let todasPedidas = false;
  let aviso = $state('');
  let estilo = $state('');
  let botao: HTMLButtonElement;
  let menu: HTMLDivElement;
  let campoBusca = $state<HTMLInputElement>();
  let campoArquivo: HTMLInputElement;
  let atrasoDownload: ReturnType<typeof setTimeout> | undefined;
  let atrasoAviso: ReturnType<typeof setTimeout> | undefined;

  const montagem = $derived(ui.efetiva(dados));
  const pecasNaCena = $derived(montagem?.pecas.length ?? 0);
  const procurando = $derived(busca.trim().length > 0);
  const disciplinaDaCategoria = (c: CategoriaDoMenu): IdDisciplina | null =>
    c === 'camadas' || c === 'marcacoes' ? null : c === 'movimento' ? 'matematica' : c;

  const grupos = $derived.by((): GrupoDoMenu[] => {
    if (categoria === 'camadas') return [{ nome: '', itens: itensDeCamada(pt) }];
    if (categoria === 'marcacoes') return [{ nome: '', itens: itensDeMarcacao(pt, pecasNaCena) }];
    const id = disciplinaDaCategoria(categoria);
    const disciplina = id && baixadas[id];
    if (!disciplina) return [];
    if (categoria === 'movimento') return [{ nome: '', itens: itensDeMovimento(disciplina) }];
    return gruposDaDisciplina(disciplina);
  });
  const resultados = $derived.by(() => {
    if (!procurando) return [];
    const doCatalogo = Object.values(baixadas).flatMap((d) => (d ? gruposDaDisciplina(d).flatMap((g) => g.itens) : []));
    const todos = [...itensDeCamada(pt), ...itensDeMarcacao(pt, pecasNaCena), ...doCatalogo];
    return buscarItens(todos, busca);
  });
  const carregandoCategoria = $derived.by(() => {
    const id = disciplinaDaCategoria(categoria);
    return Boolean(id && baixando.has(id));
  });
  const falhouCategoria = $derived.by(() => {
    const id = disciplinaDaCategoria(categoria);
    return Boolean(id && falhas.has(id) && !baixadas[id]);
  });

  async function carregar(id: IdDisciplina) {
    if (baixadas[id] || baixando.has(id)) return;
    baixando = new Set([...baixando, id]);
    falhas = new Set([...falhas].filter((f) => f !== id));
    try {
      const { carregarDisciplina } = await import('../../cenas3d/carregar.js');
      const disciplina = (await carregarDisciplina(id)) as Disciplina;
      // A primeira peça da disciplina já pode entrar sem desabilitar o botão que recuperou o foco.
      ui.registrarDisciplinas([id]);
      baixadas = { ...baixadas, [id]: disciplina };
    } catch {
      falhas = new Set([...falhas, id]);
    } finally {
      baixando = new Set([...baixando].filter((b) => b !== id));
    }
  }

  async function baixarTudo() {
    if (todasPedidas) return;
    todasPedidas = true;
    buscandoTudo = true;
    await Promise.allSettled(DISCIPLINAS.map(carregar));
    buscandoTudo = false;
    // Uma falha não fica guardada: a próxima busca tenta de novo só o que faltou.
    todasPedidas = DISCIPLINAS.every((id) => baixadas[id]);
  }
  $effect(() => {
    if (aberto && procurando) void baixarTudo();
  });

  function escolherCategoria(id: CategoriaDoMenu, agora = true) {
    categoria = id;
    clearTimeout(atrasoDownload);
    const disciplina = disciplinaDaCategoria(id);
    if (!disciplina) return;
    if (agora) void carregar(disciplina);
    else atrasoDownload = setTimeout(() => categoria === id && void carregar(disciplina), ATRASO_DO_DOWNLOAD_MS);
  }

  function posicionar() {
    const alvo = botao.getBoundingClientRect();
    const largura = Math.min(LARGURA, innerWidth - 2 * MARGEM);
    const altura = Math.min(ALTURA, innerHeight - 2 * MARGEM);
    const limitar = (v: number, tamanho: number, total: number) =>
      Math.max(MARGEM, Math.min(v, total - tamanho - MARGEM));
    estilo = `left:${limitar(alvo.left, largura, innerWidth)}px;top:${limitar(alvo.bottom + 6, altura, innerHeight)}px;width:${largura}px;height:${altura}px`;
  }

  async function abrir(pelaTecla: boolean) {
    if (aberto) return;
    aberto = true;
    busca = '';
    escolherCategoria(categoria);
    await tick();
    posicionar();
    menu.showPopover?.();
    if (pelaTecla) menu.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus();
    else if (matchMedia('(hover: hover)').matches) campoBusca?.focus({ preventScroll: true });
  }
  function fechar(devolverFoco: boolean) {
    if (!aberto) return;
    aberto = false;
    clearTimeout(atrasoDownload);
    if (menu.matches(':popover-open')) menu.hidePopover();
    if (devolverFoco) botao.focus({ preventScroll: true });
  }

  $effect(() => {
    if (!aberto) return;
    const fora = (e: Event) => {
      const alvo = e.target as Node;
      if (!menu.contains(alvo) && !botao.contains(alvo)) fechar(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      fechar(true);
    };
    document.addEventListener('pointerdown', fora, true);
    document.addEventListener('focusin', fora);
    window.addEventListener('keydown', esc, true);
    window.addEventListener('resize', posicionar);
    return () => {
      document.removeEventListener('pointerdown', fora, true);
      document.removeEventListener('focusin', fora);
      window.removeEventListener('keydown', esc, true);
      window.removeEventListener('resize', posicionar);
    };
  });
  onDestroy(() => {
    clearTimeout(atrasoDownload);
    clearTimeout(atrasoAviso);
  });

  // ----- Teclado -----

  const blocos = () => [...menu.querySelectorAll<HTMLElement>('[data-bloco]')];
  const abas = () => [...menu.querySelectorAll<HTMLElement>('[role=tab]')];
  const abaAtiva = () => menu.querySelector<HTMLElement>('[role=tab][aria-selected=true]');

  function teclasDoCampoBusca(e: KeyboardEvent) {
    if (!['Enter', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const primeiro = procurando ? blocos()[0] : abaAtiva();
    if (e.key === 'Enter' && procurando) primeiro?.click();
    else primeiro?.focus();
  }

  function teclasDoMenu(e: KeyboardEvent) {
    const alvo = e.target as HTMLElement;
    if (alvo === campoBusca || !['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key))
      return;
    e.preventDefault();
    e.stopPropagation();
    const nasAbas = alvo.getAttribute('role') === 'tab';
    if (nasAbas) return teclasDasAbas(e, alvo);
    const lista = blocos();
    const proximo = proximoDaGrade(
      lista.map((b) => b.getBoundingClientRect()),
      lista.indexOf(alvo),
      e.key as SetaDeNavegacao,
    );
    if (proximo >= 0) lista[proximo]?.focus();
    else if (e.key === 'ArrowLeft' && !procurando) abaAtiva()?.focus();
    else if (e.key === 'ArrowUp') campoBusca?.focus();
  }
  function teclasDasAbas(e: KeyboardEvent, alvo: HTMLElement) {
    if (e.key === 'ArrowRight') return void blocos()[0]?.focus();
    const lista = abas();
    const passo = { ArrowDown: 1, ArrowUp: -1 }[e.key] ?? 0;
    const atual = lista.indexOf(alvo);
    const indice =
      e.key === 'Home' ? 0 : e.key === 'End' ? lista.length - 1 : (atual + passo + lista.length) % lista.length;
    if (e.key === 'ArrowLeft') return;
    lista[indice]?.focus();
    escolherCategoria(CATEGORIAS[indice]!.id, false);
  }

  // ----- Ações -----

  function dizer(texto: string) {
    aviso = texto;
    clearTimeout(atrasoAviso);
    atrasoAviso = setTimeout(() => (aviso = ''), TEMPO_DO_AVISO_MS);
  }

  function entrarNaCena(tipo: string, extras: Partial<PecaMontagem> = {}, desenhar = false) {
    const base = ui.efetiva(dados);
    if (!base) return;
    const lugar = lugarDaNovaPeca(base.pecas, tipo, (p) => travadaEfetiva(p, itemOf({ fixture: p.peca })));
    const nova = adicionarPeca(base, tipo, lugar.x, lugar.y);
    const campos = { ...(lugar.altura && { altura: lugar.altura }), ...extras };
    const montagemNova = Object.keys(campos).length ? editarPeca(nova.montagem, nova.id, campos) : nova.montagem;
    ui.editar(dados, atualizar, () => montagemNova);
    ui.selecionado = nova.id;
    if (desenhar) ui.desenhando = nova.id;
  }

  async function imagemEscolhida(arquivo: File | undefined) {
    if (!arquivo) return;
    const problema = problemaDaImagem(arquivo, pt);
    if (problema) return dizer(problema);
    if (!projeto) return dizer(pt('Abra um projeto para guardar a imagem.', 'Open a project to store the image.'));
    dizer(pt('Enviando a imagem…', 'Uploading the image…'));
    try {
      const imagem = await enviarImagemDaCamada(projeto, arquivo);
      entrarNaCena(ID_CAMADA, { imagem });
      dizer('');
    } catch (falha) {
      dizer(
        falha instanceof Error
          ? falha.message
          : pt('Não foi possível enviar a imagem.', 'The image could not be uploaded.'),
      );
    } finally {
      campoArquivo.value = '';
    }
  }

  function escolher(item: ItemDoMenu) {
    if (item.indisponivel) return dizer(item.indisponivel);
    const { acao } = item;
    fechar(true);
    if (acao.tipo === 'peca') entrarNaCena(acao.peca);
    else if (acao.tipo === 'camada-desenho') entrarNaCena(ID_CAMADA, {}, true);
    else if (acao.tipo === 'camada-imagem') campoArquivo.click();
    else ui.marcacao = { tipo: acao.marca, ancoras: [] };
  }
</script>

{#snippet bloco(item: ItemDoMenu, linha: boolean)}
  <button
    type="button"
    class={linha ? 'c3a-linha' : 'c3a-bloco'}
    data-bloco
    data-item={item.chave}
    aria-disabled={item.indisponivel ? 'true' : undefined}
    title={item.indisponivel ?? (linha ? undefined : item.nome)}
    onclick={() => escolher(item)}
  >
    <IconeSvg d={item.icone} tamanho={linha ? 22 : 26} />
    {#if linha}
      <span><b>{item.nome}</b><small>{item.indisponivel ?? item.detalhe}</small></span>
    {:else}
      <span>{item.nome}</span>
    {/if}
  </button>
{/snippet}

<div class="c3a">
  <button
    bind:this={botao}
    type="button"
    class="primary c3a-botao"
    aria-haspopup="dialog"
    aria-expanded={aberto}
    aria-controls={idMenu}
    disabled={!montagem}
    onclick={(e) => (aberto ? fechar(true) : abrir(e.detail === 0))}
    onkeydown={(e) => {
      if (e.key !== 'ArrowDown') return;
      e.preventDefault();
      void abrir(true);
    }}
  >
    <Icon name="plus" />{pt('Adicionar', 'Add')}
  </button>
  {#if aviso}<p class="c3a-aviso" role="status">{aviso}</p>{/if}

  <div
    bind:this={menu}
    id={idMenu}
    popover="manual"
    class="c3a-menu"
    role="dialog"
    tabindex="-1"
    aria-label={pt('O que adicionar', 'What to add')}
    style={estilo}
    onkeydown={teclasDoMenu}
  >
    {#if aberto}
      <input
        bind:this={campoBusca}
        bind:value={busca}
        class="c3a-busca"
        type="search"
        autocomplete="off"
        placeholder={pt('Buscar: pêndulo, béquer, viga…', 'Search: pendulum, beaker, beam…')}
        aria-label={pt('Buscar o que adicionar', 'Search what to add')}
        onkeydown={teclasDoCampoBusca}
      />
      {#if procurando}
        <div class="c3a-achados" aria-label={pt('Resultados da busca', 'Search results')}>
          {#if buscandoTudo}<p class="c3a-nota" role="status">{pt('Buscando…', 'Searching…')}</p>{/if}
          <div class="c3a-blocos">
            {#each resultados as item (item.chave)}{@render bloco(item, false)}{/each}
          </div>
          {#if !resultados.length && !buscandoTudo}
            <p class="c3a-nota">{pt('Nada encontrado. Tente outro termo.', 'Nothing found. Try another term.')}</p>
          {/if}
        </div>
      {:else}
        <div
          class="c3a-abas"
          role="tablist"
          aria-label={pt('O que adicionar', 'What to add')}
          aria-orientation="vertical"
        >
          {#each CATEGORIAS as c (c.id)}
            <button
              type="button"
              role="tab"
              id={`${idMenu}-${c.id}`}
              aria-controls={`${idMenu}-painel`}
              aria-selected={categoria === c.id}
              tabindex={categoria === c.id ? 0 : -1}
              onclick={() => escolherCategoria(c.id)}
            >
              <IconeSvg d={c.icone} /><span>{c.nome()}</span>
            </button>
          {/each}
        </div>
        <div class="c3a-painel" role="tabpanel" id={`${idMenu}-painel`} aria-labelledby={`${idMenu}-${categoria}`}>
          {#if carregandoCategoria}
            <p class="c3a-nota" role="status">{pt('Baixando as peças…', 'Downloading the parts…')}</p>
          {:else if falhouCategoria}
            <p class="c3a-nota" role="alert">
              {pt(
                'Não foi possível baixar. Confira a conexão e tente de novo.',
                'Download failed. Check your connection and try again.',
              )}
            </p>
            <button type="button" data-bloco class="c3a-tentar" onclick={() => escolherCategoria(categoria)}>
              {pt('Tentar de novo', 'Try again')}
            </button>
          {/if}
          {#each grupos as grupo (grupo.nome)}
            {#if grupo.nome}<h3>{grupo.nome}</h3>{/if}
            {#if categoria === 'camadas' || categoria === 'marcacoes'}
              <div class="c3a-linhas">
                {#each grupo.itens as item (item.chave)}{@render bloco(item, true)}{/each}
              </div>
            {:else}
              <div class="c3a-blocos">
                {#each grupo.itens as item (item.chave)}{@render bloco(item, false)}{/each}
              </div>
            {/if}
          {/each}
        </div>
      {/if}
    {/if}
  </div>
  <input
    bind:this={campoArquivo}
    type="file"
    hidden
    accept={TIPOS_ACEITOS}
    onchange={(e) => imagemEscolhida(e.currentTarget.files?.[0])}
  />
</div>

<style>
  .c3a {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .c3a-botao {
    width: 100%;
    min-height: 34px;
    gap: 6px;
  }
  .c3a-aviso {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.4;
  }
  .c3a-menu {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.22);
    color: var(--ink);
  }
  .c3a-menu:popover-open {
    display: grid;
    grid-template-columns: 164px minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
  }
  .c3a-busca {
    grid-column: 1 / -1;
    margin: 8px;
    min-height: 34px;
  }
  .c3a-abas {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-height: 0;
    padding: 8px;
    overflow: auto;
    border-top: 1px solid var(--line);
    border-right: 1px solid var(--line);
    background: color-mix(in srgb, var(--ink) 4%, var(--panel));
  }
  .c3a-abas button {
    display: flex;
    justify-content: flex-start;
    gap: 8px;
    min-height: 36px;
    padding: 6px 8px;
    border: 0;
    background: none;
    text-align: left;
  }
  .c3a-abas button span {
    flex: 1;
    min-width: 0;
    text-align: left;
    overflow-wrap: anywhere;
  }
  .c3a-abas button:hover {
    background: color-mix(in srgb, var(--ink) 7%, transparent);
  }
  .c3a-abas button[aria-selected='true'] {
    background: var(--accent-soft);
    color: var(--accent-ink);
  }
  .c3a-painel,
  .c3a-achados {
    min-height: 0;
    padding: 12px;
    overflow: auto;
    border-top: 1px solid var(--line);
    scrollbar-width: thin;
  }
  .c3a-achados {
    grid-column: 1 / -1;
  }
  .c3a-painel h3 {
    margin: 14px 0 6px 2px;
    font-size: 12px;
    color: var(--muted);
  }
  .c3a-painel h3:first-child {
    margin-top: 0;
  }
  .c3a-blocos {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    gap: 6px;
  }
  .c3a-bloco {
    flex-direction: column;
    gap: 5px;
    min-height: 70px;
    height: auto;
    padding: 8px 4px;
    font-size: 12px;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }
  .c3a-bloco:hover {
    border-color: var(--accent);
  }
  .c3a-bloco :global(.cena3d-icone) {
    color: var(--accent);
    stroke-width: 1.6;
  }
  .c3a-linhas {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .c3a-linha {
    display: flex;
    justify-content: flex-start;
    gap: 12px;
    width: 100%;
    min-height: 52px;
    padding: 8px 10px;
    border: 0;
    text-align: left;
  }
  .c3a-linha :global(.cena3d-icone) {
    color: var(--accent);
  }
  .c3a-linha span {
    flex: 1;
    min-width: 0;
    text-align: left;
  }
  .c3a-linha b,
  .c3a-linha small {
    display: block;
  }
  .c3a-linha small {
    margin-top: 1px;
    color: var(--muted);
    font-weight: 400;
  }
  .c3a-linha[aria-disabled='true'] {
    opacity: 0.55;
  }
  .c3a-nota {
    margin: 0 0 8px;
    color: var(--muted);
    font-size: 12.5px;
  }
  .c3a-tentar {
    min-height: 32px;
  }
  @media (max-width: 560px) {
    .c3a-menu:popover-open {
      grid-template-columns: 112px minmax(0, 1fr);
    }
  }
</style>
