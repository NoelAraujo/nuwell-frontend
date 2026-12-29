<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { estadoEstudio } from '../../../state/editorStudio.svelte';
  import { sessaoEstudio } from '../../sessao.svelte';
  import { compilarFiguraTikz } from '../../../tikz/coordenador';
  import { resolverPrioridadeFigura } from '../../../tikz/proprio/prioridade';
  import type { Camera, Elemento, Figura, TikzMotor, Vetor3 } from '../../../tikz/proprio/modelo';
  import { criarEstadoFigura } from './estado';
  import FiguraTikzCanvas from './FiguraTikzCanvas.svelte';
  import './estudio.css';

  const bloco = $derived(sessaoEstudio.rascunho?.type === 'figura' ? sessaoEstudio.rascunho : null);
  const dados = $derived(bloco?.data ?? null);
  let dialogo = $state<HTMLDialogElement>();
  let status = $state('');
  let erro = $state('');
  let resultadoTex = $state('');
  let motivoTex = $state('');
  let compilando = $state(false);
  let fonteAberta = $state(false);
  let fonte = $state('');
  let motor = $state<TikzMotor>('auto');
  let bibliotecas = $state('');
  let opcoesLatex = $state('');
  let historico = $state(0);
  let controle = $state<ReturnType<typeof criarEstadoFigura> | null>(null);
  let figura = $state<Figura | null>(null);
  let selecionados = $state<string[]>([]);
  let alvoFoco: HTMLElement | null = null;
  let alerta: HTMLParagraphElement | undefined = $state();
  let abortador: AbortController | null = null;
  let chaveSessao = '';
  let sequenciaCompilacao = 0;
  let compilacao: AbortController | null = null;
  interface ModoFigura {
    figura: Figura | null;
    persistido: boolean;
    controle: ReturnType<typeof criarEstadoFigura> | null;
    codigoAberto: boolean;
    modeloInicial: boolean;
    fonte: string;
    motor: TikzMotor;
    bibliotecas: string[];
    opcoes: string;
  }
  let modosAnteriores = $state<ModoFigura[]>([]);
  let modosPosteriores = $state<ModoFigura[]>([]);
  function capturarModo(): ModoFigura {
    return {
      figura,
      persistido: Boolean(dados?.figuraModelo),
      controle,
      codigoAberto: fonteAberta,
      modeloInicial,
      fonte: dados?.tikz ?? '',
      motor: dados?.tikzMotor ?? 'auto',
      bibliotecas: [...(dados?.tikzBibliotecas ?? [])],
      opcoes: dados?.opcoesLatex ?? '',
    };
  }
  let modeloInicial = false;
  const podeDesfazer = $derived.by(() => {
    // `historico` é a versão que invalida o cache quando o controle muda internamente.
    return historico >= 0 && (controle?.podeDesfazer ?? false);
  });
  const podeRefazer = $derived.by(() => {
    // `historico` é a versão que invalida o cache quando o controle muda internamente.
    return historico >= 0 && (controle?.podeRefazer ?? false);
  });

  function sincronizar() {
    if (!controle) return;
    figura = controle.figura;
    selecionados = [...controle.selecionados];
    erro = controle.erro ?? '';
    historico += 1;
  }
  function gravarModelo() {
    if (!figura) return;
    sessaoEstudio.atualizarDados({ figuraModelo: JSON.parse(JSON.stringify(figura)) as Figura }, ['edicaoFigura']);
  }
  function novaAcao() {
    modosPosteriores = [];
  }
  function mudarCamera(camera: Camera) {
    novaAcao();
    if (!controle?.camera(camera)) {
      sincronizar();
      return;
    }
    sincronizar();
    gravarModelo();
  }
  function selecionar(id: string | null, aditivo = false) {
    controle?.selecionar(id, aditivo);
    sincronizar();
  }
  function iniciarGesto() {
    controle?.iniciarGesto();
  }
  function mover(delta: Vetor3) {
    novaAcao();
    if (controle?.mover(delta)) {
      sincronizar();
      gravarModelo();
    } else sincronizar();
  }
  function finalizarGesto() {
    controle?.finalizarGesto();
    sincronizar();
  }

  async function compilar(
    motorForcado?: TikzMotor,
    fonteAtual = dados?.tikz,
    bibliotecasAtuais = dados?.tikzBibliotecas ?? [],
    opcoesAtuais = dados?.opcoesLatex,
    signal?: AbortSignal,
  ) {
    const dadosAtual = dados;
    if (!dadosAtual || typeof fonteAtual !== 'string') return;
    const sequencia = ++sequenciaCompilacao;
    compilacao?.abort();
    compilacao = new AbortController();
    const sinalCompilacao = compilacao.signal;
    compilando = true;
    erro = '';
    status = 'Compilando figura…';
    resultadoTex = '';
    try {
      const resultado = await compilarFiguraTikz(fonteAtual, {
        motor: motorForcado ?? dadosAtual.tikzMotor ?? 'auto',
        libraries: bibliotecasAtuais,
        opcoesLatex: opcoesAtuais,
        signal: sinalCompilacao,
      });
      if (signal?.aborted || sinalCompilacao.aborted || sequencia !== sequenciaCompilacao || !estaSessao()) return;
      if (resultado.motor === 'proprio') {
        const novo = criarEstadoFigura(resultado.figura);
        controle = novo;
        modeloInicial = false;
        sincronizar();
        status = 'Figura pronta para edição.';
      } else {
        controle = null;
        figura = null;
        resultadoTex = resultado.svg;
        motivoTex = resultado.motivo.mensagem;
        status =
          (motorForcado ?? dadosAtual.tikzMotor) === 'tex'
            ? 'Figura compilada com o motor TeX. A geometria não pode ser editada.'
            : 'Esta figura exige o motor TeX. A geometria não pode ser editada.';
      }
    } catch (cause) {
      if (signal?.aborted || sinalCompilacao.aborted || sequencia !== sequenciaCompilacao || !estaSessao()) return;
      erro = cause instanceof Error ? cause.message : 'Não foi possível compilar a figura.';
      status = 'Falha ao compilar a figura.';
    } finally {
      if (sequencia === sequenciaCompilacao) compilando = false;
    }
  }

  function historicoAcao(acao: 'desfazer' | 'refazer') {
    if (acao === 'desfazer' && !controle?.podeDesfazer && modosAnteriores.length) {
      modosPosteriores.push(capturarModo());
      const anterior = modosAnteriores.pop()!;
      restaurarModo(anterior);
      return;
    }
    if (acao === 'refazer' && !controle?.podeRefazer && modosPosteriores.length) {
      modosAnteriores.push(capturarModo());
      restaurarModo(modosPosteriores.pop()!);
      return;
    }
    if (acao === 'desfazer') controle?.desfazer();
    else controle?.refazer();
    sincronizar();
    if (acao === 'desfazer' && !modeloInicial && !controle?.podeDesfazer)
      sessaoEstudio.atualizarDados({}, ['figuraModelo']);
    else gravarModelo();
  }
  function tecla(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      const el = event.target as HTMLElement;
      if (el.matches('input,textarea,[contenteditable="true"]')) return;
      event.preventDefault();
      event.stopPropagation();
      historicoAcao(event.shiftKey ? 'refazer' : 'desfazer');
    }
    if (event.key === 'Escape') {
      if (selecionados.length) {
        event.preventDefault();
        event.stopPropagation();
        selecionar(null);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      cancelar();
    }
  }
  function estaSessao() {
    return Boolean(
      sessaoEstudio.endereco && JSON.stringify(sessaoEstudio.endereco) === chaveSessao && estadoEstudio.aberto,
    );
  }
  function cancelar() {
    if (estaSessao()) estadoEstudio.fechar('cancelar estúdio TikZ');
  }
  function aplicar() {
    if (codigoAlterado) {
      aba = 'codigo';
      erro = 'O código foi alterado e ainda não foi compilado. Compile-o ou desfaça a alteração antes de aplicar.';
      return;
    }
    if ((fonteAberta || !figura) && !gravarFonte()) return;
    const resultado = sessaoEstudio.aplicar();
    if (!resultado.ok) {
      erro = resultado.erro;
      return;
    }
    estadoEstudio.fechar('aplicar estúdio TikZ');
  }
  function voltarFonte() {
    if (!dados?.tikz?.trim()) return;
    ++sequenciaCompilacao;
    compilacao?.abort();
    compilando = false;
    modosAnteriores.push(capturarModo());
    modosPosteriores = [];
    if (figura) {
      sessaoEstudio.atualizarDados({}, ['figuraModelo']);
      controle = null;
      figura = null;
    }
    fonteAberta = true;
    fonte = String(dados?.tikz ?? '');
    motor = dados?.tikzMotor ?? 'auto';
    bibliotecas = (dados?.tikzBibliotecas ?? []).join(', ');
    opcoesLatex = dados?.opcoesLatex ?? '';
  }
  /** Aba do painel direito. Sem figura editável, o painel mostra sempre o código. */
  let aba = $state<'elementos' | 'codigo'>('elementos');
  const abaAtiva = $derived(figura ? aba : 'codigo');
  const listaDeBibliotecas = () =>
    bibliotecas
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
  /** Com a figura editável aberta: o código do painel difere do que o bloco guarda? */
  const codigoAlterado = $derived(
    Boolean(figura) &&
      (fonte !== (dados?.tikz ?? '') ||
        opcoesLatex !== (dados?.opcoesLatex ?? '') ||
        listaDeBibliotecas().join(',') !== (dados?.tikzBibliotecas ?? []).join(',')),
  );

  /**
   * Compila o que está no painel de código, em qualquer estado. Com a figura
   * editável aberta, volta primeiro ao código: o modelo de geometria sai e o
   * Desfazer devolve a figura (e os ajustes) de antes.
   */
  function compilarDoPainel() {
    if (figura) {
      const [codigo, libs, opcoes, escolhido] = [fonte, bibliotecas, opcoesLatex, motor];
      voltarFonte();
      fonte = codigo;
      bibliotecas = libs;
      opcoesLatex = opcoes;
      motor = escolhido;
    }
    if (fonteAberta) salvarFonte();
    else compilarFonteAtual();
  }
  /** Trocar o motor recompila na hora, com o código que está no painel. */
  function trocarMotor(novo: TikzMotor) {
    if (novo === motor) return;
    motor = novo;
    if (fonte.trim()) compilarDoPainel();
  }
  function gravarFonte(): boolean {
    if ([...fonte].length > 50000) {
      erro = 'O código excede o limite de 50 mil caracteres.';
      return false;
    }
    sessaoEstudio.atualizarDados({ tikz: fonte, tikzMotor: motor, tikzBibliotecas: listaDeBibliotecas(), opcoesLatex });
    return true;
  }
  function salvarFonte() {
    if (!gravarFonte()) return;
    fonteAberta = false;
    void compilar(motor, fonte, listaDeBibliotecas(), opcoesLatex, abortador?.signal);
  }
  function compilarFonteAtual() {
    const libs = listaDeBibliotecas();
    sessaoEstudio.atualizarDados({ tikz: fonte, tikzMotor: motor, tikzBibliotecas: libs, opcoesLatex });
    void compilar(motor, fonte, libs, opcoesLatex, abortador?.signal);
  }
  function alterar(patch: Record<string, unknown>) {
    novaAcao();
    if (controle?.alterar(patch)) {
      sincronizar();
      gravarModelo();
    } else sincronizar();
  }
  function nome(e: Elemento) {
    return e.nome?.trim() || `${e.tipo} ${e.id}`;
  }
  /** O nome como aparece na lista: sem os cifrões do modo matemático. */
  function rotulo(e: Elemento) {
    return nome(e).replaceAll('$', '') || nome(e);
  }
  const PAPEIS = [
    'tinta',
    'cinza',
    'vermelho',
    'laranja',
    'amarelo',
    'verde',
    'ciano',
    'azul',
    'roxo',
    'rosa',
  ] as const;
  const maiuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);
  /** Glifo de cada tipo de elemento na lista (traço 24×24, mesma espessura dos outros estúdios). */
  const GLIFO: Record<Elemento['tipo'], string> = {
    traco: 'M4 18c4-1 6-11 16-12',
    texto: 'M6 6h12M12 6v13M9.5 19h5',
    ponto: 'M12 12h.01M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
    esfera: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM4 12c2.5 2.6 13.5 2.6 16 0',
  };

  function restaurarModo(modo: ModoFigura) {
    ++sequenciaCompilacao;
    compilacao?.abort();
    compilando = false;
    fonteAberta = modo.codigoAberto;
    fonte = modo.fonte;
    motor = modo.motor;
    bibliotecas = modo.bibliotecas.join(', ');
    opcoesLatex = modo.opcoes;
    modeloInicial = modo.modeloInicial;
    sessaoEstudio.atualizarDados({
      tikz: modo.fonte,
      tikzMotor: modo.motor,
      tikzBibliotecas: [...modo.bibliotecas],
      opcoesLatex: modo.opcoes,
    });
    if (!modo.figura) {
      controle = null;
      figura = null;
      sessaoEstudio.atualizarDados({}, ['figuraModelo']);
    }
    if (modo.figura) {
      controle = modo.controle ?? criarEstadoFigura(modo.figura);
      sincronizar();
      if (modo.persistido) gravarModelo();
      else sessaoEstudio.atualizarDados({}, ['figuraModelo']);
    }
  }

  $effect(() => {
    if (erro && alerta) void tick().then(() => alerta?.focus());
  });

  onMount(() => {
    alvoFoco = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    chaveSessao = JSON.stringify(sessaoEstudio.endereco);
    modeloInicial = Boolean(dados?.figuraModelo);
    abortador = new AbortController();
    void (async () => {
      await tick();
      if (abortador?.signal.aborted || !estaSessao()) return;
      if (dialogo && !dialogo.open) dialogo.showModal();
      motor = dados?.tikzMotor ?? 'auto';
      const prioridade = resolverPrioridadeFigura(dados);
      fonte = dados?.tikz ?? '';
      bibliotecas = (dados?.tikzBibliotecas ?? []).join(', ');
      opcoesLatex = dados?.opcoesLatex ?? '';
      if (prioridade.tipo === 'modelo') {
        controle = criarEstadoFigura(prioridade.figura);
        sincronizar();
        status = 'Modelo carregado.';
      } else if (prioridade.tipo === 'tikz') {
        motor = prioridade.motor;
        fonte = dados?.tikz ?? '';
        bibliotecas = (dados?.tikzBibliotecas ?? []).join(', ');
        opcoesLatex = dados?.opcoesLatex ?? '';
        void compilar(
          prioridade.motor,
          dados?.tikz,
          dados?.tikzBibliotecas ?? [],
          dados?.opcoesLatex,
          abortador?.signal,
        );
      } else if ('mensagem' in prioridade) erro = prioridade.mensagem;
    })();
    return () => {
      abortador?.abort();
      compilacao?.abort();
      ++sequenciaCompilacao;
      if (alvoFoco?.isConnected) alvoFoco.focus({ preventScroll: true });
    };
  });
</script>

{#snippet papeis()}
  {#each PAPEIS as papel (papel)}<option value={papel}>{maiuscula(papel)}</option>{/each}
{/snippet}

{#if dados}
  <dialog
    class="generic-studio block-studio-reference tikz-studio"
    bind:this={dialogo}
    aria-labelledby="tikz-title"
    onkeydown={tecla}
    onclose={() => {
      if (estaSessao()) cancelar();
    }}
  >
    <div class="titulo-editor">
      <div class="q-studio" data-open="true">
        <header class="studio-header">
          <div class="identity">
            <span class="type-symbol" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9h.01" />
              </svg>
            </span>
            <div>
              <h2 id="tikz-title">Estúdio de figura</h2>
              <p>Edite os elementos da figura TikZ</p>
            </div>
          </div>
          <div class="header-actions">
            <button type="button" class="icon-button" aria-label="Fechar estúdio" onclick={cancelar}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                aria-hidden="true"
              >
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
        </header>

        <div class="studio-body">
          <section class="preview tikz-workspace" aria-label="Área de edição">
            <header class="preview-toolbar">
              <div class="tikz-engine">
                <label for="tikz-engine">Motor de compilação</label>
                <select
                  id="tikz-engine"
                  value={motor}
                  disabled={!fonte.trim() || compilando}
                  title={fonte.trim()
                    ? 'Trocar o motor recompila a figura a partir do código'
                    : 'Esta figura não tem código TikZ para recompilar'}
                  onchange={(e) => trocarMotor(e.currentTarget.value as TikzMotor)}
                >
                  <option value="auto">Automático</option><option value="proprio">Próprio</option><option value="tex">
                    TeX
                  </option>
                </select>
              </div>
              {#if figura}<p class="tikz-canvas-hint">
                  {figura.dimensao === 3
                    ? 'Arraste um elemento para mover · arraste o fundo para girar a vista · Shift soma à seleção'
                    : 'Clique para selecionar · Shift soma à seleção · arraste ou use as setas para mover'}
                </p>
              {:else if resultadoTex}<p class="tikz-canvas-hint">Compilada pelo TeX: sem edição de elementos</p>{/if}
            </header>
            <div class="preview-canvas">
              {#if figura}
                <FiguraTikzCanvas
                  {figura}
                  {selecionados}
                  onselecionar={selecionar}
                  oniniciargesto={iniciarGesto}
                  onmover={mover}
                  onfinalizargesto={finalizarGesto}
                  oncamera={mudarCamera}
                  label="Visualização da figura"
                  interactive
                />
              {:else if compilando}
                <div class="tikz-paper tikz-empty"><p role="status">Compilando figura…</p></div>
              {:else if resultadoTex}
                <div class="tikz-paper tikz-tex-result">
                  <!-- Em linha, como no slide: dentro de <img> o SVG não alcança as fontes da página e os rótulos viram quadrados. -->
                  <div class="tikz-tex-svg" role="img" aria-label="Prévia da figura compilada com TeX">
                    <!-- eslint-disable-next-line svelte/no-at-html-tags -- SVG compilado pelo TikZ e sanitizado por sanitizarSvgTikz (compiler.ts) -->
                    {@html resultadoTex}
                  </div>
                  {#if motivoTex}<p class="tikz-notice">{motivoTex}</p>{/if}
                </div>
              {:else if fonteAberta}
                <div class="tikz-paper tikz-empty">
                  <p>A prévia volta a aparecer aqui depois de compilar o código ao lado.</p>
                </div>
              {:else}
                <div class="tikz-paper tikz-empty">
                  <p>{erro || 'Não há geometria editável.'}</p>
                  <button type="button" onclick={() => compilar()}>Tentar compilar</button>
                </div>
              {/if}
            </div>
          </section>

          <aside class="settings-panel tikz-panel">
            <div class="panel-top">
              <div class="panel-tabs" role="group" aria-label="Painel da figura">
                <button
                  type="button"
                  aria-pressed={abaAtiva === 'elementos'}
                  disabled={!figura}
                  title={figura ? undefined : 'Disponível quando a figura é compilada com o motor próprio'}
                  onclick={() => (aba = 'elementos')}
                >
                  Elementos{#if figura}<span class="studio-pin-count">{figura.elementos.length}</span>{/if}
                </button>
                <button type="button" aria-pressed={abaAtiva === 'codigo'} onclick={() => (aba = 'codigo')}>
                  Código{#if codigoAlterado}<span class="tikz-dirty" title="Código alterado, ainda não compilado"
                    ></span>{/if}
                </button>
              </div>
            </div>

            {#if abaAtiva === 'codigo'}
              <div class="tikz-source-editor studio-controls">
                <div class="studio-control-field tikz-code-field">
                  <label for="tikz-source">Código TikZ</label>
                  <textarea
                    id="tikz-source"
                    maxlength="50000"
                    spellcheck="false"
                    autocapitalize="off"
                    bind:value={fonte}></textarea>
                  <small>
                    Para revelar por clique: <code>{'\\etapa{1}{…}'}</code> surge no 1º clique e esmaece no seguinte;
                    <code>{'\\etapa{1-2}{…}'}</code> fica aceso até o 2º e sai. Dentro vale qualquer desenho, equação ou texto.
                  </small>
                </div>
                <div class="studio-control-field">
                  <label for="tikz-libraries">Bibliotecas TikZ, separadas por vírgula</label><input
                    id="tikz-libraries"
                    spellcheck="false"
                    bind:value={bibliotecas}
                  />
                </div>
                <div class="studio-control-field">
                  <label for="tikz-options">Opções LaTeX</label><input
                    id="tikz-options"
                    spellcheck="false"
                    bind:value={opcoesLatex}
                  />
                </div>
                {#if figura}<p class="studio-control-note">
                    Compilar refaz a figura a partir do código e descarta os ajustes feitos nos elementos. O Desfazer
                    devolve a figura de antes.
                  </p>{/if}
                <div class="studio-control-actions tikz-form-actions">
                  <button
                    type="button"
                    class="primary"
                    disabled={!fonte.trim() || compilando}
                    onclick={compilarDoPainel}
                  >
                    {compilando ? 'Compilando…' : 'Salvar código e compilar'}
                  </button>
                </div>
              </div>
            {:else if figura}
              <section class="tikz-elements" aria-label="Elementos da figura">
                <ul>
                  {#each figura.elementos as elemento (elemento.id)}
                    <li>
                      <button
                        type="button"
                        class:is-hidden={elemento.oculto}
                        aria-label={`Selecionar ${nome(elemento)}`}
                        aria-pressed={selecionados.includes(elemento.id)}
                        onclick={(event) => selecionar(elemento.id, event.shiftKey)}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="1.7"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          aria-hidden="true"
                        >
                          <path d={GLIFO[elemento.tipo]} />
                        </svg>
                        <span>{rotulo(elemento)}</span>
                        {#if elemento.oculto}<small>oculto</small>{/if}
                      </button>
                    </li>
                  {/each}
                </ul>
              </section>
              {#if selecionados.length}
                {@const selecionado = figura.elementos.find((e) => e.id === selecionados[0])}
                <section class="tikz-selection" aria-label="Seleção">
                  <header class="tikz-panel-head">
                    <h3>
                      {selecionados.length === 1 && selecionado
                        ? rotulo(selecionado)
                        : `${selecionados.length} elementos selecionados`}
                    </h3>
                  </header>
                  <div class="tikz-selection-actions">
                    <button
                      type="button"
                      onclick={() => {
                        controle?.parecidos();
                        sincronizar();
                      }}
                    >
                      Selecionar semelhantes
                    </button>
                    <button
                      type="button"
                      class="tikz-danger"
                      onclick={() => {
                        if (controle?.excluir()) {
                          sincronizar();
                          gravarModelo();
                        }
                      }}
                    >
                      Excluir seleção
                    </button>
                  </div>
                  {#if selecionado && selecionados.every((id) => figura!.elementos.find((e) => e.id === id)?.tipo === selecionado.tipo)}
                    <div
                      class="tikz-properties studio-controls studio-control-stack"
                      role="group"
                      aria-label="Propriedades do elemento selecionado"
                    >
                      <div class="studio-control-row">
                        <div class="studio-control-field">
                          <label for="tikz-role">Cor</label><select
                            id="tikz-role"
                            value={selecionado.papel}
                            onchange={(e) => alterar({ papel: e.currentTarget.value })}
                          >
                            {@render papeis()}
                          </select>
                        </div>
                        <div class="studio-control-field">
                          <label for="tikz-color">Cor personalizada</label>
                          <div class="tikz-color-control">
                            <input
                              id="tikz-color"
                              type="color"
                              value={selecionado.cor ?? '#222222'}
                              onchange={(e) => alterar({ cor: e.currentTarget.value })}
                            /><button type="button" disabled={!selecionado.cor} onclick={() => alterar({ cor: null })}>
                              Usar cor do tema
                            </button>
                          </div>
                        </div>
                      </div>
                      <div class="studio-control-row">
                        <div class="studio-control-field">
                          <label for="tikz-offset-x">Deslocamento X (cm)</label><input
                            id="tikz-offset-x"
                            type="number"
                            step="0.1"
                            value={selecionado.desloc?.[0] ?? 0}
                            onchange={(e) =>
                              alterar({
                                desloc: [
                                  Number(e.currentTarget.value),
                                  selecionado.desloc?.[1] ?? 0,
                                  selecionado.desloc?.[2] ?? 0,
                                ],
                              })}
                          />
                        </div>
                        <div class="studio-control-field">
                          <label for="tikz-offset-y">Deslocamento Y (cm)</label><input
                            id="tikz-offset-y"
                            type="number"
                            step="0.1"
                            value={selecionado.desloc?.[1] ?? 0}
                            onchange={(e) =>
                              alterar({
                                desloc: [
                                  selecionado.desloc?.[0] ?? 0,
                                  Number(e.currentTarget.value),
                                  selecionado.desloc?.[2] ?? 0,
                                ],
                              })}
                          />
                        </div>
                        {#if figura.dimensao === 3}<div class="studio-control-field">
                            <label for="tikz-offset-z">Deslocamento Z (cm)</label><input
                              id="tikz-offset-z"
                              type="number"
                              step="0.1"
                              value={selecionado.desloc?.[2] ?? 0}
                              onchange={(e) =>
                                alterar({
                                  desloc: [
                                    selecionado.desloc?.[0] ?? 0,
                                    selecionado.desloc?.[1] ?? 0,
                                    Number(e.currentTarget.value),
                                  ],
                                })}
                            />
                          </div>{/if}
                      </div>
                      {#if selecionado.tipo === 'texto'}
                        <div class="studio-control-field">
                          <label for="tikz-text">Texto</label><textarea
                            id="tikz-text"
                            maxlength="2000"
                            spellcheck="false"
                            value={selecionado.tex}
                            onchange={(e) => alterar({ tex: e.currentTarget.value })}></textarea>
                        </div>
                        <div class="studio-control-row">
                          <div class="studio-control-field">
                            <label for="tikz-scale">Escala</label><input
                              id="tikz-scale"
                              type="number"
                              min="0.01"
                              max="100"
                              step="0.01"
                              value={selecionado.escala}
                              onchange={(e) => alterar({ escala: Number(e.currentTarget.value) })}
                            />
                          </div>
                        </div>
                      {/if}
                      {#if selecionado.tipo === 'ponto'}
                        <div class="studio-control-row">
                          <div class="studio-control-field">
                            <label for="tikz-size">Tamanho</label><input
                              id="tikz-size"
                              type="number"
                              min="0.01"
                              max="100"
                              step="0.01"
                              value={selecionado.tamanho}
                              onchange={(e) => alterar({ tamanho: Number(e.currentTarget.value) })}
                            />
                          </div>
                        </div>
                      {/if}
                      {#if selecionado.tipo === 'esfera'}
                        <div class="studio-control-row">
                          <div class="studio-control-field">
                            <label for="tikz-radius">Raio (cm)</label><input
                              id="tikz-radius"
                              type="number"
                              min="0.000001"
                              max="10000"
                              step="0.1"
                              value={selecionado.raio}
                              onchange={(e) => alterar({ raio: Number(e.currentTarget.value) })}
                            />
                          </div>
                          <div class="studio-control-field">
                            <label for="tikz-opacity">Opacidade</label><input
                              id="tikz-opacity"
                              type="number"
                              min="0"
                              max="1"
                              step="0.05"
                              value={selecionado.opacidade}
                              onchange={(e) => alterar({ opacidade: Number(e.currentTarget.value) })}
                            />
                          </div>
                        </div>
                      {/if}
                      {#if selecionado.tipo === 'traco'}
                        <div class="studio-control-row">
                          <div class="studio-control-field">
                            <label for="tikz-weight">Peso</label><select
                              id="tikz-weight"
                              value={String(selecionado.peso)}
                              onchange={(e) => alterar({ peso: Number(e.currentTarget.value) })}
                            >
                              <option value="0">Muito fino</option><option value="1">Fino</option><option value="2">
                                Normal
                              </option><option value="3">Espesso</option>
                            </select>
                          </div>
                          <div class="studio-control-field">
                            <label for="tikz-dash">Traçado</label><select
                              id="tikz-dash"
                              value={selecionado.tracejado}
                              onchange={(e) => alterar({ tracejado: e.currentTarget.value })}
                            >
                              <option value="solido">Sólido</option><option value="tracejado">Tracejado</option><option
                                value="pontilhado"
                              >
                                Pontilhado
                              </option>
                            </select>
                          </div>
                        </div>
                        <div class="studio-control-row">
                          <div class="studio-control-field">
                            <label for="tikz-fill">Preenchimento</label><select
                              id="tikz-fill"
                              value={selecionado.preenchimento?.papel ?? ''}
                              onchange={(e) =>
                                alterar({
                                  preenchimento: e.currentTarget.value ? { papel: e.currentTarget.value } : null,
                                })}
                            >
                              <option value="">Sem preenchimento</option>{@render papeis()}
                            </select>
                          </div>
                          <div class="studio-control-field">
                            <label for="tikz-opacity">Opacidade</label><input
                              id="tikz-opacity"
                              type="number"
                              min="0"
                              max="1"
                              step="0.05"
                              value={selecionado.opacidade}
                              onchange={(e) => alterar({ opacidade: Number(e.currentTarget.value) })}
                            />
                          </div>
                        </div>
                        <div class="tikz-checks">
                          <label class="studio-control-check studio-control-switch">
                            <span>Exibir traço</span>
                            <input
                              type="checkbox"
                              role="switch"
                              class="studio-switch-input"
                              checked={selecionado.traco}
                              onchange={(e) => alterar({ traco: e.currentTarget.checked })}
                            />
                          </label>
                          <label class="studio-control-check studio-control-switch">
                            <span>Seta no início</span>
                            <input
                              type="checkbox"
                              role="switch"
                              class="studio-switch-input"
                              checked={selecionado.setaInicio}
                              onchange={(e) => alterar({ setaInicio: e.currentTarget.checked })}
                            />
                          </label>
                          <label class="studio-control-check studio-control-switch">
                            <span>Seta no fim</span>
                            <input
                              type="checkbox"
                              role="switch"
                              class="studio-switch-input"
                              checked={selecionado.setaFim}
                              onchange={(e) => alterar({ setaFim: e.currentTarget.checked })}
                            />
                          </label>
                        </div>
                      {/if}
                      <label class="studio-control-check studio-control-switch">
                        <span>Ocultar elemento</span>
                        <input
                          type="checkbox"
                          role="switch"
                          class="studio-switch-input"
                          checked={Boolean(selecionado.oculto)}
                          onchange={(e) => alterar({ oculto: e.currentTarget.checked })}
                        />
                      </label>
                    </div>
                  {:else}
                    <p class="studio-empty">Selecione elementos do mesmo tipo para editar as propriedades em grupo.</p>
                  {/if}
                </section>
              {:else}
                <p class="studio-empty tikz-selection-hint">
                  Selecione um elemento na lista ou na figura para editar cor, posição e traço.
                </p>
              {/if}
            {/if}
          </aside>
        </div>

        <footer class="studio-footer">
          <div class="tikz-actions-left">
            <button
              type="button"
              aria-label="Desfazer"
              title="Desfazer (Ctrl+Z)"
              disabled={!podeDesfazer && !modosAnteriores.length}
              onclick={() => historicoAcao('desfazer')}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />
              </svg>Desfazer
            </button>
            <button
              type="button"
              aria-label="Refazer"
              title="Refazer (Ctrl+Shift+Z)"
              disabled={!podeRefazer && !modosPosteriores.length}
              onclick={() => historicoAcao('refazer')}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3" />
              </svg>Refazer
            </button>
          </div>
          <span class="block-studio-state" role="status" aria-live="polite">{status}</span>
          <div>
            <button type="button" aria-label="Cancelar" onclick={cancelar}>Cancelar</button>
            <button type="button" class="primary" aria-label="Aplicar" onclick={aplicar}>Aplicar</button>
          </div>
        </footer>
        {#if erro}<p class="tikz-error" bind:this={alerta} role="alert" tabindex="-1">{erro}</p>{/if}
      </div>
    </div>
  </dialog>
{/if}
