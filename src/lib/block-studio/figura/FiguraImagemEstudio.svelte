<script lang="ts">
  import { onMount, tick } from 'svelte';
  import DeckSlide from '../../components/DeckSlide.svelte';
  import { editor } from '../../state/editor.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { autossave } from '../../projetos/autossave.svelte';
  import { pastaLocal } from '../../projetos/pastaLocal.svelte';
  import { salvarImagemProjeto } from '../../projetos/api';
  import { slugDoTitulo } from '../../deck/projetos';
  import { estadoEstudio } from '../../state/editorStudio.svelte';
  import { sessaoEstudio } from '../sessao.svelte';
  import { ESTILOS_LEGENDA, estiloDaLegenda } from '../../deck/figuras';
  import { amostrarLegenda } from '../../blocos/figura/amostragem';
  import { veuMinimo, contrasteComVeu } from '../../blocos/figura/contraste';
  import type { BlockData, EstiloLegenda, Slide } from '../../types';
  import { registrarFigura } from './registro';
  import { extrairCurvasDeImagem } from '../../blocos/figura/extratorCurvas/extrair';

  type Figura = BlockData['figura'];
  type PacoteDeEdicao = {
    resultado: Blob;
    pixels: Blob;
    referencia: Blob;
    original: Blob;
    modelo: Record<string, unknown>;
  };
  type RuntimeFigura = {
    openBlockStudio?: (alvo: HTMLElement, opcoes: Record<string, unknown>) => Promise<void>;
    NuwellI18n?: { setLocale: (locale: string) => void; getLocale: () => string };
  };

  let root = $state<HTMLDivElement>();
  let erro = $state('');
  const bloco = $derived(sessaoEstudio.rascunho);
  const slideOrigem = $derived(sessaoEstudio.slide);
  const slideComRascunho = $derived.by((): Slide | null => {
    const atual = bloco;
    const origem = slideOrigem;
    if (!atual || !origem) return null;
    return { ...origem, blocks: origem.blocks.map((item) => (item.id === atual.id ? { ...atual } : item)) };
  });

  function adicionarEstilo(href: string): Promise<void> {
    if (document.querySelector(`link[data-figure-studio-style="${CSS.escape(href)}"]`)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.dataset.figureStudioStyle = href;
      link.onload = () => resolve();
      link.onerror = () => {
        link.remove();
        registrarFigura('estúdio: ERRO ao carregar estilo', { href });
        reject(new Error(`Não foi possível carregar o estilo ${href}.`));
      };
      document.head.append(link);
    });
  }

  function adicionarScript(src: string, id: string): Promise<void> {
    const existente = document.querySelector<HTMLScriptElement>(`script[data-figure-studio-script="${id}"]`);
    if (existente?.dataset.loaded === 'true') return Promise.resolve();
    if (existente) {
      registrarFigura('estúdio: script anterior não terminou de carregar; baixando de novo', { id });
      existente.remove();
    }
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.dataset.figureStudioScript = id;
      script.onload = () => {
        script.dataset.loaded = 'true';
        registrarFigura('estúdio: script carregado', { id });
        resolve();
      };
      script.onerror = () => {
        script.remove();
        registrarFigura('estúdio: ERRO ao carregar script', { id, src });
        reject(new Error('Não foi possível carregar o editor de figuras.'));
      };
      document.body.append(script);
    });
  }

  async function salvarAsset(nomeProjeto: string, nomeArquivo: string, blob: Blob): Promise<string> {
    const url = await salvarImagemProjeto(nomeProjeto, nomeArquivo, blob);
    await pastaLocal.espelharImagem(nomeProjeto, nomeArquivo, blob);
    return url;
  }

  async function aplicarEdicao(pacote: PacoteDeEdicao) {
    const atual = sessaoEstudio.rascunho;
    const endereco = sessaoEstudio.endereco;
    if (!atual || atual.type !== 'figura' || !endereco) throw new Error('O bloco de figura não está mais disponível.');
    const nomeProjeto = autossave.nome || slugDoTitulo(editor.title);
    const baseNome = `s${String(endereco.slideId).padStart(7, '0')}-${atual.id}-figura`;
    aplicarLegenda(atual.data as Figura, pacote.modelo);
    // Bloco ainda sem imagem: o estúdio partiu do quadro "Substituir imagem". Sem troca
    // de arquivo, só a legenda muda — o quadro não vira um PNG no projeto.
    if (pacote.modelo.placeholder === true) {
      const resultado = sessaoEstudio.aplicar();
      if (!resultado.ok) throw new Error(resultado.erro);
      return;
    }
    // Regravar no mesmo nome mantém o endereço, e o navegador segue mostrando a imagem
    // em cache até recarregar a página. Alterna entre dois nomes a cada edição: o
    // endereço muda sempre e o projeto guarda no máximo duas versões.
    const versao = String(atual.data.imagem ?? '').includes(`${baseNome}-resultado.png`) ? '-b' : '';
    const [imagem, pixels, referencia, imagemOriginal] = await Promise.all([
      salvarAsset(nomeProjeto, `${baseNome}-resultado${versao}.png`, pacote.resultado),
      salvarAsset(nomeProjeto, `${baseNome}-pixels${versao}.png`, pacote.pixels),
      salvarAsset(nomeProjeto, `${baseNome}-referencia${versao}.png`, pacote.referencia),
      salvarAsset(nomeProjeto, `${baseNome}-original.png`, pacote.original),
    ]);

    const modeloDaReceita = { ...pacote.modelo };
    // Opções visuais pertencem ao bloco, não à receita de pixels. Evita gravar
    // defaults redundantes dentro de edicaoFigura.modelo.
    for (const campo of [
      'posicaoLegenda',
      'fundoLegenda',
      'contrasteAutomaticoLegenda',
      'veuLegenda',
      'rotuloLegenda',
      'sangria',
      'rotulosSangria',
      'focoImagem',
      'ampliacaoImagem',
      'alinhamento',
      'alinhamentoVertical',
      'escalaImagem',
    ])
      delete modeloDaReceita[campo];

    sessaoEstudio.atualizarDados({
      imagem,
      edicaoFigura: { imagemOriginal, pixels, referencia, modelo: modeloDaReceita },
    });
    const resultado = sessaoEstudio.aplicar();
    if (!resultado.ok) throw new Error(resultado.erro);
  }

  /** Legenda, descrição, estilo e fonte do modelo do estúdio → dados do bloco. */
  function aplicarLegenda(dados: Figura, modelo: Record<string, unknown>) {
    const estilo = ESTILOS_LEGENDA.includes(modelo.captionStyle as EstiloLegenda)
      ? (modelo.captionStyle as EstiloLegenda)
      : estiloDaLegenda(dados);
    const fonte = String(modelo.source ?? dados.fonte ?? '').trim();
    const sobreposta = estilo === 'sobreposta';
    const remover = [...(sobreposta ? ['estiloLegenda'] : []), ...(fonte ? [] : ['fonte'])];
    const posicaoLegenda =
      modelo.posicaoLegenda === 'inferior-esquerda' ||
      modelo.posicaoLegenda === 'inferior-direita' ||
      modelo.posicaoLegenda === 'superior-esquerda' ||
      modelo.posicaoLegenda === 'superior-direita'
        ? modelo.posicaoLegenda
        : 'faixa';
    const fundoLegenda =
      modelo.fundoLegenda === 'vidro' || modelo.fundoLegenda === 'solido' || modelo.fundoLegenda === 'sombra'
        ? modelo.fundoLegenda
        : 'padrao';
    const automatico = modelo.contrasteAutomaticoLegenda !== false;
    const veu = Math.max(0, Math.min(0.95, Number(modelo.veuLegenda ?? 0)));
    const foco =
      modelo.focoImagem && typeof modelo.focoImagem === 'object'
        ? (modelo.focoImagem as { x?: number; y?: number })
        : {};
    const focoX = Math.max(0, Math.min(1, Number(foco.x ?? 0.5)));
    const focoY = Math.max(0, Math.min(1, Number(foco.y ?? 0.5)));
    const ampliacao = Math.max(1, Math.min(3, Number(modelo.ampliacaoImagem ?? 1)));
    const elegivelTela = podeOcuparTela(dados);
    // Uma escolha já salva continua no bloco quando a grade muda (por exemplo,
    // entrou um segundo bloco); a derivação apenas deixa de ativá-la nesse slide.
    const sangria = modelo.sangria === true && (elegivelTela || dados.sangria === true);
    const veuManualSobreposto = sobreposta && fundoLegenda === 'vidro' && !automatico;
    if (!sobreposta || posicaoLegenda === 'faixa') remover.push('posicaoLegenda');
    if (!sobreposta || fundoLegenda === 'padrao') remover.push('fundoLegenda');
    if (!veuManualSobreposto) remover.push('contrasteAutomaticoLegenda', 'veuLegenda');
    if (!sobreposta || modelo.rotuloLegenda !== true) remover.push('rotuloLegenda');
    if (!sangria) remover.push('sangria');
    // `rotulosSangria` só é gravado com sangria ativa e escolha explícita.
    if (!(sangria && modelo.rotulosSangria === true)) remover.push('rotulosSangria');
    if (!sangria || (focoX === 0.5 && focoY === 0.5)) remover.push('focoImagem');
    if (!sangria || ampliacao === 1) remover.push('ampliacaoImagem');
    // Na horizontal o centro é o padrão e não vai para o deck. Na vertical, não: com a altura
    // acompanhando o conteúdo, "sem escolha" fica no topo, e "Centro" precisa ser gravado.
    const { alinhamento: x, alinhamentoVertical: y } = modelo;
    sessaoEstudio.atualizarAparencia({
      alinhamento: x === 'left' || x === 'right' ? x : undefined,
      alinhamentoVertical: y === 'top' || y === 'center' || y === 'bottom' ? y : undefined,
    });
    sessaoEstudio.atualizarDados(
      {
        alt: String(modelo.alt ?? dados.alt),
        legenda: String(modelo.caption ?? dados.legenda),
        ...(sobreposta ? {} : { estiloLegenda: estilo }),
        ...(fonte ? { fonte } : {}),
        ...(sobreposta && posicaoLegenda !== 'faixa' ? { posicaoLegenda } : {}),
        ...(sobreposta && fundoLegenda !== 'padrao' ? { fundoLegenda } : {}),
        ...(sobreposta && fundoLegenda === 'vidro' && !automatico
          ? { contrasteAutomaticoLegenda: false, veuLegenda: veu }
          : {}),
        ...(sobreposta && modelo.rotuloLegenda === true ? { rotuloLegenda: true } : {}),
        ...(sangria
          ? {
              sangria: true,
              ...(modelo.rotulosSangria === true ? { rotulosSangria: true } : {}),
              ...(focoX !== 0.5 || focoY !== 0.5 ? { focoImagem: { x: focoX, y: focoY } } : {}),
              ...(ampliacao !== 1 ? { ampliacaoImagem: ampliacao } : {}),
            }
          : {}),
      },
      remover,
    );
  }

  type RelatoCurvas = (estado: { text?: string; error?: string }) => void;

  // Ao terminar, `curvasExtraidas` no rascunho faz o FiguraEstudio abrir o estúdio de curvas.
  async function extrairCurvas(relatar: RelatoCurvas) {
    const atual = sessaoEstudio.rascunho;
    const imagem = atual?.type === 'figura' ? atual.data.imagem : undefined;
    if (!imagem) return;
    relatar({ text: 'Iniciando extração…', error: '' });
    try {
      const curvas = await extrairCurvasDeImagem(imagem, { onProgresso: (msg) => relatar({ text: msg }) });
      sessaoEstudio.atualizarDados({ curvasExtraidas: curvas });
      relatar({ text: '' });
    } catch (e) {
      relatar({ text: '', error: e instanceof Error ? e.message : 'Não foi possível extrair curvas desta imagem.' });
    }
  }

  function podeOcuparTela(dados: Figura): boolean {
    const raster = Boolean(dados.edicaoFigura?.pixels);
    return (
      slideOrigem?.blocks.length === 1 &&
      (raster || (dados.tikz === undefined && dados.mermaid === undefined && dados.figuraModelo === undefined))
    );
  }
  function calcularContrasteLegenda(legenda: HTMLElement, modelo: Record<string, unknown>) {
    const imagem = legenda.parentElement?.querySelector<HTMLImageElement>(
      'img[data-figure-contrast-source], img.coast-art',
    );
    const luminancia = imagem ? amostrarLegenda(imagem, legenda) : null;
    const automatico = modelo.contrasteAutomaticoLegenda !== false;
    const manual = Number(modelo.veuLegenda ?? 0.65);
    const veu = automatico && luminancia !== null ? veuMinimo(luminancia) : manual;
    return {
      veu,
      razao: luminancia === null ? null : contrasteComVeu(luminancia, veu),
      semAmostra: luminancia === null,
    };
  }

  function encerrar(motivo: unknown = '') {
    registrarFigura('estúdio: runtime pediu para fechar', { motivo: String(motivo) });
    estadoEstudio.fechar(`runtime: ${String(motivo)}`);
  }

  /** Estilos e scripts do runtime do estúdio (servidos de `public/figure-studio/`), na ordem de dependência. */
  async function carregarRuntime() {
    const publicBase = `${import.meta.env.BASE_URL}figure-studio/`;
    const comum = `${publicBase}comum/`;
    const figura = `${publicBase}figura/`;
    await Promise.all([
      adicionarEstilo(`${comum}block-studio.css`),
      adicionarEstilo(`${comum}controlesEstudio.css`),
      adicionarEstilo(`${comum}modalReferencia.css`),
      adicionarEstilo(`${comum}navegacaoOpcoes.css`),
      adicionarEstilo(`${figura}block-studio-figura.css`),
      adicionarEstilo(`${figura}remocao-fundo/editor.css`),
      adicionarEstilo(`${figura}perspectiva/editor.css`),
      adicionarEstilo(`${figura}anotacoes/editor.css`),
    ]);
    await adicionarScript(`${comum}i18n.js`, 'i18n');
    await adicionarScript(`${comum}cores.js`, 'cores');
    await adicionarScript(`${figura}estudioFigura.js`, 'runtime');
  }

  async function abrirEstudio() {
    const janela = window as Window & RuntimeFigura;
    janela.NuwellI18n?.setLocale(idioma.atual === 'pt-BR' ? 'pt' : 'en');
    await tick();
    const atual = sessaoEstudio.rascunho;
    const alvo = atual && root?.querySelector<HTMLElement>(`[data-block="${CSS.escape(atual.id)}"]`);
    registrarFigura('estúdio: procurando a prévia escondida', {
      blockId: atual?.id,
      temHost: Boolean(root),
      achouBloco: Boolean(alvo),
      classeDoBloco: alvo?.className,
      temImagem: Boolean(alvo?.querySelector('.coast-art')),
      temQuadroVazio: Boolean(alvo?.querySelector('[data-figure-placeholder]')),
      runtimePronto: typeof janela.openBlockStudio === 'function',
    });
    if (!alvo || !janela.openBlockStudio) throw new Error('Não foi possível localizar a prévia da figura.');
    const edicao = atual.type === 'figura' ? atual.data.edicaoFigura : undefined;
    await janela.openBlockStudio(alvo, {
      pixelsSrc: edicao?.pixels,
      referenceSrc: edicao?.referencia,
      originalSrc: edicao?.imagemOriginal,
      // Os dados do bloco valem mais que o modelo salvo na última edição: a legenda
      // pode ter sido editada no palco depois dela.
      // Cópia simples: o modelo salvo vem do `$state` (proxy), e o runtime faz
      // `structuredClone` dele a cada passo — com o proxy, Aplicar falhava em silêncio
      // em toda figura que já tinha sido editada no estúdio.
      model:
        atual.type === 'figura'
          ? {
              ...(edicao?.modelo ? $state.snapshot(edicao.modelo) : {}),
              caption: atual.data.legenda,
              alt: atual.data.alt,
              captionStyle: estiloDaLegenda(atual.data),
              source: atual.data.fonte ?? '',
              posicaoLegenda: atual.data.posicaoLegenda ?? 'faixa',
              fundoLegenda: atual.data.fundoLegenda ?? 'padrao',
              contrasteAutomaticoLegenda: atual.data.contrasteAutomaticoLegenda ?? true,
              veuLegenda: atual.data.veuLegenda ?? 0.65,
              rotuloLegenda: atual.data.rotuloLegenda ?? false,
              sangria: atual.data.sangria ?? false,
              rotulosSangria: atual.data.rotulosSangria ?? false,
              focoImagem: atual.data.focoImagem ?? { x: 0.5, y: 0.5 },
              ampliacaoImagem: atual.data.ampliacaoImagem ?? 1,
              alinhamento: atual.aparencia?.alinhamento ?? 'center',
              alinhamentoVertical: atual.aparencia?.alinhamentoVertical ?? '',
              // Só para a prévia: o tamanho base é editado na barra do bloco.
              escalaImagem: atual.data.escalaImagem ?? 1,
            }
          : edicao?.modelo && $state.snapshot(edicao.modelo),
      podeOcuparTela: atual.type === 'figura' && podeOcuparTela(atual.data),
      calcularContrasteLegenda,
      onApply: aplicarEdicao,
      onClose: encerrar,
      // Item "Extrair curvas" do menu do bloco: só com imagem de verdade.
      onExtractCurves: atual.type === 'figura' && atual.data.imagem ? extrairCurvas : undefined,
    });
    // O runtime pode voltar sem abrir a janela (ex.: não achou `.d-photo`). Sem esta
    // checagem, o estado ficaria "aberto" sem janela nenhuma na tela.
    const dialogo = document.querySelector<HTMLDialogElement>('dialog.block-studio--figure');
    registrarFigura('estúdio: runtime terminou de abrir', { janelaAberta: Boolean(dialogo?.open) });
    if (!dialogo?.open && estadoEstudio.aberto && sessaoEstudio.endereco?.blockId === atual.id) {
      throw new Error('O editor de figuras não abriu.');
    }
  }

  onMount(() => {
    let ativo = true;
    registrarFigura('estúdio: montado', {
      blockId: sessaoEstudio.endereco?.blockId,
      scriptJaCarregado: typeof (window as Window & RuntimeFigura).openBlockStudio === 'function',
    });
    void (async () => {
      try {
        await carregarRuntime();
        registrarFigura('estúdio: runtime carregado', { ativo });
        if (!ativo) return;
        await abrirEstudio();
      } catch (cause) {
        registrarFigura('estúdio: ERRO', { mensagem: cause instanceof Error ? cause.message : String(cause), ativo });
        if (ativo) erro = cause instanceof Error ? cause.message : 'Não foi possível abrir o editor de figuras.';
      }
    })();
    return () => {
      ativo = false;
      registrarFigura('estúdio: desmontado');
    };
  });
</script>

{#if slideComRascunho}
  <div class="figure-studio-host" bind:this={root} aria-hidden="true">
    <DeckSlide
      projeto={autossave.nome || ''}
      slide={slideComRascunho}
      ariaHidden
      unlabelled
      skeleton={false}
      imageLoading="eager"
    />
  </div>
{/if}
{#if erro}
  <div class="figure-studio-error" role="alert">
    <p>{erro}</p>
    <button type="button" onclick={encerrar}>{idioma.atual === 'pt-BR' ? 'Fechar' : 'Close'}</button>
  </div>
{/if}

<style>
  .figure-studio-host {
    position: fixed;
    inset-inline-start: -200vw;
    top: 0;
    width: min(1280px, 90vw);
    height: min(720px, 90vh);
    opacity: 0;
    pointer-events: none;
    overflow: hidden;
  }
  .figure-studio-error {
    position: fixed;
    z-index: var(--layer-window);
    inset: 50% auto auto 50%;
    transform: translate(-50%, -50%);
    width: min(420px, calc(100vw - 32px));
    padding: 20px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    box-shadow: var(--shadow-dialog);
  }
  .figure-studio-error p {
    margin: 0 0 16px;
  }
  .figure-studio-error button {
    min-height: 36px;
    padding: 7px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: inherit;
  }
</style>
