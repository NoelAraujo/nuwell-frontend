<script lang="ts">
  import { onDestroy, tick, untrack } from 'svelte';
  import { idioma } from '../../state/idioma.svelte';
  import Icon from '../../components/Icon.svelte';
  import { instrucoesDaCamera } from '../../blocos/cena3d/instrucoes';
  import { nomesDasEtapas, resumoDaCena, type DadosCena3d } from '../../blocos/cena3d/modelo';
  import { prepararImagens } from '../../blocos/cena3d/imagens';
  import { prepararTikz } from '../../blocos/cena3d/tikz';
  import { defaultsOf, itemOf } from '../../cenas3d/catalog/registro.js';
  import type { Alvo, MotorCena3d, Transformacoes } from '../../cenas3d/motor/contrato';
  import type { AncoraMontagem, CenaMotor, EtapaMontagem, MontagemCena } from '../../cenas3d/tipos';
  import Cena3dDesenho from './Cena3dDesenho.svelte';
  import Cena3dFaixa from './Cena3dFaixa.svelte';
  import Cena3dMenuAdicionar from './Cena3dMenuAdicionar.svelte';
  import {
    ANCORAS_MAXIMAS,
    ANCORAS_MINIMAS,
    adicionarMarca,
    apoiarPeca,
    arredondarTransformacoes,
    chaveEstrutural,
    diferencasAoVivo,
    marcaNova,
    pecasDoGesto,
    transformarPecas,
    trocarAncora,
    valoresDaPeca,
  } from './edicao';
  import IconeSvg from './IconeSvg.svelte';
  import { ICONES } from './iconesEditor';
  import { uiCena3d as ui } from './ui.svelte';

  let {
    dados,
    atualizar,
    projeto,
  }: {
    dados: DadosCena3d;
    atualizar: (patch: Record<string, unknown>, unset?: string[]) => void;
    projeto: string;
  } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  /** Refazer a cena espera o fim do gesto: durante um arraste de parâmetro, o ajuste ao vivo basta. */
  const ESPERA_REFAZER_MS = 350;
  const DURACAO_DA_VISTA_MS = 600;
  const TEMPO_DO_AVISO_MS = 6000;

  /** Vistas rápidas: a câmera de cada uma, com o zoom em 100. */
  const VISTAS: { id: string; br: string; en: string; vista: EtapaMontagem['vista'] }[] = [
    { id: 'frontal', br: 'Frontal', en: 'Front', vista: { giro: 0, inclinacao: 90, zoom: 100 } },
    { id: 'perspectiva', br: 'Perspectiva', en: 'Perspective', vista: { giro: -28, inclinacao: 64, zoom: 100 } },
    { id: 'lateral', br: 'Lateral', en: 'Side', vista: { giro: -90, inclinacao: 90, zoom: 100 } },
  ];

  let canvas = $state<HTMLCanvasElement>();
  let camadaPins = $state<HTMLDivElement>();
  let falhou = $state(false);
  let desenhada = $state('');
  let converter: ((montagem: MontagemCena) => CenaMotor) | null = $state.raw(null);
  let vistaEscolhida = $state('');
  let ultimaChave = '';
  let etapaMostrada = -1;
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  let anterior: MontagemCena | null = null;
  let doGesto: MontagemCena | null = null;

  const montagem = $derived(ui.efetiva(dados));
  const nomes = $derived(montagem ? montagem.etapas.map((e) => e.nome) : nomesDasEtapas(dados));
  const poster = $derived(`${import.meta.env.BASE_URL}cenas3d/${dados.cena}.webp`);
  const titulo = $derived(dados.titulo || resumoDaCena(dados.cena)?.nome || pt('Cena 3D', '3D scene'));
  const etapaAtual = $derived(Math.min(ui.etapa, Math.max(0, nomes.length - 1)));
  const vazia = $derived(!!montagem && !montagem.pecas.length && !montagem.marcas.length);
  const marcacao = $derived(ui.marcacao);

  $effect(() => {
    if (!canvas || !camadaPins || falhou) return;
    let cancelado = false;
    let motor: MotorCena3d | undefined;
    void Promise.all([import('../../cenas3d/motor/motor'), import('../../cenas3d/montagem')])
      .then(([{ criarMotorCena3d }, { motorDeMontagem }]) => {
        if (cancelado || !canvas || !camadaPins) return;
        motor = criarMotorCena3d({
          canvas,
          camadaPins,
          girar: true,
          aoFalhar: () => (falhou = true),
          aoEscolher: (alvo, somar) => ui.escolher(alvo, somar),
          aoTransformar: transformar,
          pecasDoGesto: pecasDoGestoAtual,
          aoAncorar: ancorar,
          aoAbrirMenu: abrirMenu,
          aoAbrirPeca: abrirPeca,
        });
        converter = motorDeMontagem;
        ui.motor = motor;
      })
      .catch(() => (falhou = true));
    return () => {
      cancelado = true;
      clearTimeout(temporizador);
      motor?.destruir();
      if (ui.motor === motor) ui.motor = null;
      ultimaChave = '';
      etapaMostrada = -1;
      anterior = null;
    };
  });

  /** Primeira vez imediata; depois, só quando a estrutura muda, esperando o gesto acabar. */
  $effect(() => {
    const motor = ui.motor;
    if (!motor || !converter || !montagem) return;
    const chave = chaveEstrutural(montagem);
    if (chave === ultimaChave) return;
    const refazer = () =>
      untrack(() => {
        ultimaChave = chave;
        const conteudo = converter!(montagem);
        const mostrar = () => {
          if (ui.motor !== motor || ultimaChave !== chave) return;
          const etapa = Math.min(ui.etapa, montagem.etapas.length - 1);
          motor.carregar(conteudo, etapa, { manterCamera: desenhada === dados.cena });
          etapaMostrada = etapa;
          desenhada = dados.cena;
          anterior = montagem;
          ui.revisao++;
        };
        // Sem rede para o compilador, a cena abre assim mesmo e a peça avisa que o TikZ não foi lido.
        const preparos = [prepararTikz(conteudo), prepararImagens(conteudo, projeto)].filter((p) => p !== null);
        if (preparos.length) void Promise.allSettled(preparos).then(mostrar);
        else mostrar();
      });
    clearTimeout(temporizador);
    if (!ultimaChave) refazer();
    else temporizador = setTimeout(refazer, ESPERA_REFAZER_MS);
  });

  /** Lugar, tamanho, giro e parâmetros mudados fora do palco (painel, teclado) chegam ao motor sem refazer a cena. */
  $effect(() => {
    const nova = montagem;
    const motor = ui.motor;
    if (!nova || !motor || !ultimaChave) return;
    untrack(() => {
      const antes = anterior;
      anterior = nova;
      if (!antes || antes === nova || nova === doGesto) return;
      if (chaveEstrutural(antes) !== chaveEstrutural(nova)) return;
      const { transformar: mudancas, parametros } = diferencasAoVivo(antes, nova);
      if (Object.keys(mudancas).length) motor.transformar(mudancas);
      for (const id of parametros) aplicarParametros(motor, nova, id);
      if (parametros.length || Object.keys(mudancas).length) ui.revisao++;
    });
  });

  function aplicarParametros(motor: MotorCena3d, base: MontagemCena, id: string) {
    const peca = base.pecas.find((p) => p.id === id);
    const definicao = peca && itemOf({ fixture: peca.peca });
    if (!peca || !definicao) return;
    const valores = valoresDaPeca(base, id, ui.etapa, defaultsOf(definicao));
    motor.definirParametros(id, valores);
    // Um desenho em TikZ é lido em segundo plano; depois a peça se refaz com o que tiver então.
    const preparo = prepararTikz({ objetos: [{ id, fixture: peca.peca, params: valores }], etapas: [] });
    void preparo?.then(() => {
      if (ui.motor === motor) motor.definirParametros(id, valores);
      ui.revisao++;
    });
  }

  let reproducao = $state<'parada' | 'tocando' | 'pausada'>('parada');

  $effect(() => {
    const etapa = etapaAtual;
    const motor = ui.motor;
    if (!motor || !ultimaChave) return;
    if (ui.folha || ui.desenhando || nomes.length < 2) reproducao = 'parada';
    const tocando = reproducao === 'tocando';
    if (!tocando && etapa === etapaMostrada) return;
    etapaMostrada = etapa;
    vistaEscolhida = '';
    const transicao = motor.irPara(etapa, dados.transicao);
    if (!tocando) return;

    // Como no mockup, o tempo de leitura começa só quando a câmera chega à vista.
    const espera = Math.max(1150, dados.transicao);
    let cancelada = false;
    let timer: ReturnType<typeof setTimeout>;
    void transicao.then(() => {
      if (cancelada) return;
      timer = setTimeout(() => {
        if (etapa + 1 >= nomes.length) reproducao = 'parada';
        else ui.etapa = etapa + 1;
      }, espera);
    });
    return () => {
      cancelada = true;
      clearTimeout(timer);
    };
  });

  $effect(() => {
    void ui.revisao;
    const alvos = ui.selecao;
    ui.motor?.destacar(alvos);
  });

  // O aviso some sozinho: é só uma confirmação.
  $effect(() => {
    if (!ui.aviso) return;
    const espera = setTimeout(() => (ui.aviso = ''), TEMPO_DO_AVISO_MS);
    return () => clearTimeout(espera);
  });

  $effect(() => {
    ui.motor?.definirModo(marcacao ? 'ancorar' : 'escolher');
  });

  // ----- Motor → editor -----

  function transformar(mudancas: Transformacoes, _fim: boolean) {
    const arredondadas = arredondarTransformacoes(mudancas);
    ui.editar(
      dados,
      atualizar,
      (m) => {
        doGesto = transformarPecas(m, arredondadas);
        return doGesto;
      },
      'transformar',
    );
  }

  /** Se a peça já está na escolha, o gesto leva todas as livres; senão só ela, que passa a ser a escolhida. */
  function pecasDoGestoAtual(id: string): string[] {
    const base = ui.efetiva(dados);
    if (!base) return [];
    const ids = pecasDoGesto(base, ui.pecas, id);
    if (ids.length && !ui.pecas.includes(id)) ui.escolher({ tipo: 'peca', id });
    return ids;
  }

  function abrirPeca(id: string) {
    const peca = ui.efetiva(dados)?.pecas.find((p) => p.id === id);
    if (peca?.peca === 'for-camada' && !peca.travada) ui.desenhando = id;
  }

  const mesmo = (a: Alvo, b: Alvo) => JSON.stringify(a) === JSON.stringify(b);

  function abrirMenu(alvos: Alvo[], x: number, y: number) {
    const mantida = alvos.some((alvo) => ui.selecao.some((escolhido) => mesmo(escolhido, alvo)));
    if (!mantida) ui.escolher(alvos[0] ?? null);
    ui.menu = { x, y, alvos };
  }

  // ----- Marcação -----

  function ancorar(ancora: AncoraMontagem) {
    const atual = ui.marcacao;
    if (!atual) return;
    if (atual.tipo === 'apoiar') return concluirApoio(atual.peca, ancora);
    if (atual.tipo === 'mover') return concluirMovimento(atual.marca, atual.ancora, ancora);
    const ancoras = [...atual.ancoras, ancora];
    if (ancoras.length >= ANCORAS_MAXIMAS[atual.tipo]) return concluirMarca(atual.tipo, ancoras);
    ui.marcacao = { tipo: atual.tipo, ancoras };
  }

  function concluirApoio(id: string, ancora: AncoraMontagem) {
    ui.marcacao = null;
    ui.editar(dados, atualizar, (m) => apoiarPeca(m, id, ancora));
  }

  function concluirMovimento(indice: number, posicao: number, ancora: AncoraMontagem) {
    ui.marcacao = null;
    ui.editar(dados, atualizar, (m) => trocarAncora(m, indice, posicao, ancora));
  }

  function concluirMarca(tipo: 'pin' | 'feixe' | 'fluxo', ancoras: AncoraMontagem[]) {
    const base = ui.efetiva(dados);
    if (!base) return;
    const indice = base.marcas.length;
    const texto = pt('Anotação', 'Note');
    ui.marcacao = null;
    ui.editar(dados, atualizar, (m) => adicionarMarca(m, marcaNova(tipo, ancoras, texto)).montagem);
    ui.escolher({ tipo: 'marca', indice });
    if (tipo === 'pin') void pedirFocoDaAnotacao();
  }

  /** O painel de propriedades desenha o campo depois da escolha; espera ele existir para focar. */
  async function pedirFocoDaAnotacao() {
    ui.focoPedido = 'anotacao';
    await tick();
    for (let tentativa = 0; tentativa < 10; tentativa++) {
      const campo = document.querySelector<HTMLElement>(
        'dialog[open] [data-cena3d-foco="anotacao"], dialog[open] .settings-panel textarea, dialog[open] .settings-panel input[type="text"]',
      );
      if (campo) {
        campo.focus();
        if (campo instanceof HTMLInputElement || campo instanceof HTMLTextAreaElement) campo.select();
        break;
      }
      await new Promise((resolver) => setTimeout(resolver, 50));
    }
    ui.focoPedido = '';
  }

  const concluivel = $derived(
    !!marcacao && (marcacao.tipo === 'feixe') && marcacao.ancoras.length >= ANCORAS_MINIMAS.feixe,
  );

  const instrucao = $derived.by(() => {
    if (!marcacao) return '';
    if (marcacao.tipo === 'pin') return pt('Clique no ponto que quer anotar', 'Click the point you want to note');
    if (marcacao.tipo === 'mover') return pt('Clique no novo lugar deste ponto', 'Click the new place for this point');
    if (marcacao.tipo === 'apoiar')
      return pt('Clique na superfície onde apoiar a peça', 'Click the surface to rest the part on');
    const n = marcacao.ancoras.length;
    if (marcacao.tipo === 'fluxo')
      return n
        ? pt('Clique na peça para onde o fluxo vai', 'Click the part the flow goes to')
        : pt('Clique na peça de onde o fluxo sai', 'Click the part the flow comes from');
    if (!n) return pt('Clique no ponto de onde o feixe sai', 'Click the point the beam comes from');
    return pt(
      `Clique no próximo ponto do feixe (${n} ${n === 1 ? 'ponto' : 'pontos'})`,
      `Click the next point of the beam (${n} ${n === 1 ? 'point' : 'points'})`,
    );
  });

  function concluirFeixe() {
    if (marcacao?.tipo === 'feixe' && marcacao.ancoras.length >= ANCORAS_MINIMAS.feixe)
      concluirMarca('feixe', marcacao.ancoras);
  }

  // ----- Barra, vistas e dica -----

  function mostrarVista(id: string, vista: EtapaMontagem['vista']) {
    vistaEscolhida = id;
    ui.motor?.mostrarVista(vista, DURACAO_DA_VISTA_MS);
  }

  const dica = $derived.by(() => {
    if (marcacao) return '';
    const orbitar = pt('Arraste para girar · Roda para aproximar', 'Drag to turn · Wheel to zoom');
    if (ui.selecao.length > 1)
      return pt('Setas movem todas · Shift + clique inclui ou remove', 'Arrows move them all · Shift + click adds or removes');
    const peca = ui.selecao.length === 1 ? montagem?.pecas.find((p) => p.id === ui.selecionado) : undefined;
    if (peca?.travada) return pt(`Travada · L libera · ${orbitar}`, `Locked · L unlocks · ${orbitar}`);
    if (peca)
      return pt(
        'Arraste ou use as setas para mover · Ctrl + arrastar gira · Ctrl + roda redimensiona',
        'Drag or use the arrows to move · Ctrl + drag turns · Ctrl + wheel resizes',
      );
    if (ui.marca !== null) return pt('Edite a marca nas propriedades · Del exclui', 'Edit the mark in properties · Del deletes');
    return pt(`Clique em uma peça para escolher · ${orbitar}`, `Click a part to choose it · ${orbitar}`);
  });

  onDestroy(() => clearTimeout(temporizador));
</script>

<div class="cena3d-palco" data-cena={desenhada}>
  <header class="cena3d-barra">
    <button
      type="button"
      class="cena3d-gaveta-botao"
      aria-expanded={ui.gaveta}
      aria-controls="cena3d-na-cena"
      onclick={() => (ui.gaveta = !ui.gaveta)}
    >
      <IconeSvg d={ICONES.menu} tamanho={16} />{pt('Na cena', 'In the scene')}
    </button>
    <div class="cena3d-titulo">
      <h3>{titulo}</h3>
      <p>
        {pt(`Etapa ${etapaAtual + 1} de ${nomes.length}`, `Step ${etapaAtual + 1} of ${nomes.length}`)}
        {#if nomes[etapaAtual]}· {nomes[etapaAtual]}{/if}
      </p>
    </div>
    <div class="cena3d-vistas" role="group" aria-label={pt('Vistas', 'Views')}>
      {#each VISTAS as v (v.id)}
        <button
          type="button"
          aria-pressed={vistaEscolhida === v.id}
          disabled={!ui.motor}
          onclick={() => mostrarVista(v.id, v.vista)}>{pt(v.br, v.en)}</button
        >
      {/each}
      <button
        type="button"
        class="cena3d-icone"
        title={pt('Centralizar (F)', 'Center (F)')}
        aria-label={pt('Centralizar a cena', 'Center the scene')}
        disabled={!ui.motor}
        onclick={() => ui.motor?.centralizar()}
      >
        <IconeSvg d={ICONES.alvo} tamanho={18} />
      </button>
    </div>
  </header>

  <div class="cena3d-vista">
    {#if falhou}
      <div class="cena3d-falha" role="alert">
        <img src={poster} alt="" onerror={(e) => e.currentTarget.remove()} />
        <p>
          {pt(
            'Este navegador não conseguiu abrir o 3D. A cena continua salva; a imagem é só um resumo.',
            'This browser could not open 3D. The scene is still saved; the image is only a preview.',
          )}
        </p>
      </div>
    {:else}
      <!-- A cena é girada pelo teclado (motor/teclado.ts): o leitor de tela precisa deixar as setas passarem. -->
      <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
      <canvas
        bind:this={canvas}
        class="cena3d-canvas"
        role="application"
        aria-label={`${resumoDaCena(dados.cena)?.nome ?? pt('Cena 3D', '3D scene')}. ${instrucoesDaCamera(idioma.atual === 'en-US')}`}
      ></canvas>
      <div bind:this={camadaPins} class="cena3d-pins"></div>
      {#if !montagem}<p class="cena3d-carregando" role="status">
          {pt('Carregando a cena…', 'Loading the scene…')}
        </p>{/if}
      {#if vazia && !marcacao}
        <div class="cena3d-convite">
          <strong>{pt('Adicione uma forma para começar', 'Add a shape to get started')}</strong>
          <p>
            {pt(
              'Cubos, esferas, lentes, camadas, gráficos… Depois mova, gire e crie as etapas da sua animação.',
              'Cubes, spheres, lenses, layers, charts… Then move, turn and build the steps of your animation.',
            )}
          </p>
          <Cena3dMenuAdicionar {dados} {atualizar} {projeto} />
        </div>
      {/if}
      {#if marcacao}
        <div class="cena3d-marcacao" role="status">
          <span>{instrucao}</span>
          {#if marcacao.tipo === 'feixe'}
            <button type="button" class="primary" disabled={!concluivel} onclick={concluirFeixe}>
              {pt('Concluir', 'Finish')}
            </button>
          {/if}
          <button type="button" onclick={() => (ui.marcacao = null)}>{pt('Cancelar', 'Cancel')}</button>
        </div>
      {/if}
      {#if ui.aviso}
        <div class="cena3d-aviso" role="status">
          <span>{ui.aviso}</span>
          <button type="button" class="quiet" aria-label={pt('Fechar o aviso', 'Dismiss')} onclick={() => (ui.aviso = '')}>
            <Icon name="close" />
          </button>
        </div>
      {/if}
      {#if dica}<p class="cena3d-dica">{dica}</p>{/if}
      {#if ui.desenhando}
        <div class="cena3d-desenho"><Cena3dDesenho {dados} {atualizar} {projeto} /></div>
      {/if}
    {/if}
  </div>

  <Cena3dFaixa {dados} {atualizar} bind:reproducao />
</div>

<style>
  .cena3d-palco {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    background: var(--surface-sunken);
  }
  .cena3d-barra {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 10px 14px 6px;
  }
  .cena3d-gaveta-botao {
    display: none;
    gap: 6px;
  }
  .cena3d-titulo {
    flex: 1 1 160px;
    min-width: 0;
  }
  .cena3d-titulo h3 {
    margin: 0;
    overflow: hidden;
    font-size: 16px;
    line-height: 1.25;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .cena3d-titulo p {
    margin: 0;
    overflow: hidden;
    color: var(--muted);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .cena3d-vistas {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--panel);
  }
  .cena3d-barra button {
    min-height: 30px;
    padding: 2px 10px;
    border-color: transparent;
    border-radius: 8px;
    background: transparent;
    font-size: 12.5px;
    font-weight: 600;
    gap: 6px;
  }
  .cena3d-barra button:hover:not(:disabled) {
    background: var(--surface-sunken);
  }
  .cena3d-barra button[aria-pressed='true'] {
    color: var(--accent);
    background: var(--accent-soft);
  }
  .cena3d-barra .cena3d-icone {
    width: 32px;
    padding: 0;
  }
  .cena3d-barra :global(svg) {
    width: 18px;
    height: 18px;
  }
  .cena3d-barra :global(svg.cena3d-icone) {
    width: 18px;
    height: 18px;
  }
  .cena3d-vista {
    position: relative;
    flex: 1;
    min-height: 0;
  }
  .cena3d-canvas {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
  }
  .cena3d-canvas:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .cena3d-pins {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .cena3d-carregando {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    margin: 0;
    color: var(--muted);
    pointer-events: none;
  }
  .cena3d-convite {
    position: absolute;
    top: 50%;
    left: 50%;
    display: grid;
    justify-items: center;
    gap: 8px;
    width: min(360px, calc(100% - 32px));
    padding: 20px;
    text-align: center;
    transform: translate(-50%, -50%);
    border: 1px dashed var(--line-strong);
    border-radius: 14px;
    background: color-mix(in srgb, var(--panel) 88%, transparent);
  }
  .cena3d-convite p {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
  }
  .cena3d-marcacao,
  .cena3d-aviso {
    position: absolute;
    left: 50%;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: calc(100% - 24px);
    padding: 6px 8px 6px 14px;
    transform: translateX(-50%);
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--panel);
    box-shadow: 0 6px 20px #0002;
    font-size: 13px;
  }
  .cena3d-marcacao {
    top: 10px;
    border-color: var(--accent);
  }
  .cena3d-marcacao button,
  .cena3d-aviso button {
    min-height: 28px;
    padding: 2px 12px;
    border-radius: 999px;
  }
  .cena3d-aviso {
    bottom: 36px;
  }
  .cena3d-aviso button {
    width: 28px;
    padding: 0;
  }
  .cena3d-aviso :global(svg) {
    width: 14px;
    height: 14px;
  }
  .cena3d-dica {
    position: absolute;
    right: 12px;
    bottom: 8px;
    left: 12px;
    margin: 0;
    color: var(--muted);
    font-size: 12px;
    text-align: center;
    pointer-events: none;
  }
  .cena3d-desenho {
    position: absolute;
    inset: 0;
    z-index: var(--layer-preview-transition-effect);
    overflow: auto;
    background: var(--panel);
  }
  .cena3d-falha {
    display: grid;
    place-items: center;
    align-content: center;
    gap: 12px;
    height: 100%;
    padding: 16px;
    text-align: center;
    color: var(--muted);
  }
  .cena3d-falha img {
    max-width: min(70%, 520px);
    border-radius: 8px;
  }
  @container formas (max-width: 950px) {
    .cena3d-gaveta-botao {
      display: inline-flex;
    }
  }
</style>
