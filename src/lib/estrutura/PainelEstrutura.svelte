<script lang="ts">
  /*
   * PAINEL ESTRUTURA: a árvore do deck (slides → blocos), com arrastar para mudar
   * a ordem. Segue o painel de estrutura do meutemplate (`frontend/src/ui/listas.ts`):
   * SortableJS em modo fallback (o fantasma tem a cara do app), a prévia acompanha
   * o arrasto no palco, e o bloco que acabou de mudar pisca.
   *
   * Arrastar bloco dentro do slide = trocar quem ocupa cada área da grade.
   * Arrastar bloco para OUTRO slide = tirar de um e pôr no outro, na posição em que
   * foi solto (`deck/mover.ts`). Arrastar slide = mudar a ordem do deck.
   *
   * Svelte e Sortable disputam o mesmo DOM: o Sortable move a linha de verdade, e
   * a lista é de um `{#each}` com chave. Por isso, durante o arrasto, a árvore
   * desenha uma fotografia congelada (nada que o Svelte refaça), e ao soltar a
   * linha volta ao lugar original ANTES de o estado mudar: quem a põe no lugar novo
   * é o Svelte.
   */
  import { ligarSortable } from './sortable';
  import { animarTrocaDeSlide, cancelarTransicaoSlide, capturarSlideDoPalco } from './transicaoSlide';
  import { flushSync, tick, untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { SvelteSet } from 'svelte/reactivity';
  import Icon from '../components/Icon.svelte';
  import {
    CHAVE_I18N_DO_TIPO,
    DESCRICAO_DO_TIPO,
    DESCRICAO_EN_DO_TIPO,
    NOME_DO_TIPO,
    TIPOS_INSERIVEIS,
    prepararMermaidColado,
    prepararTikzColado,
    type OpcoesDeBloco,
  } from '../deck/catalogo';
  import { TIPOS_DE_IMAGEM, slugDoTitulo } from '../deck/projetos';
  import { autossave } from '../projetos/autossave.svelte';
  import { pastaLocal } from '../projetos/pastaLocal.svelte';
  import { baixarImagemProjeto, salvarImagemProjeto } from '../projetos/api';
  import { ordemDeLeitura, type DirecaoInsercao } from '../deck/grade';
  import { titleText } from '../data/slides';
  import { moverEntreSlides, reordenar } from '../deck/mover';
  import { editor } from '../state/editor.svelte';
  import { estadoEstudio } from '../state/editorStudio.svelte';
  import { preaquecerEstudioDeBloco } from '../block-studio/carregamento';
  import { abrirEstudioTitulo } from '../state/editorTitulo.svelte';
  import { slideNotes } from '../state/slideNotes.svelte';
  import { idioma, t } from '../state/idioma.svelte';
  import { contentScale } from '../zoom/contentScale.svelte';
  import type { BlockId, BlockType, Slide } from '../types';

  import { mover, noDoSlide, teclaAltVertical, type NoDeSlide } from './estrutura';
  import {
    ATALHOS_DE_INSERCAO,
    CATEGORIAS_DE_INSERCAO,
    ENTRADAS_DE_INSERCAO,
    type CategoriaDeInsercao,
  } from './insercao';
  import IconeBloco from './IconeBloco.svelte';
  import { armazenamentoLocal } from '../windows/armazenamento';
  import { janela } from '../windows/janelas.svelte';
  import { encaixar, type Retangulo } from '../windows/retangulo';
  import '../windows/janelas.css';
  import {
    ASSENTAR_MS,
    LARGURA_CONFORTAVEL,
    LARGURA_MINIMA,
    LARGURA_PAINEL,
    MARGEM_VIEWPORT,
    PISCADA_MS,
    TRAVA_CLIQUE_POS_ARRASTO_MS,
    prenderNaJanela,
  } from './painelEstruturaMedidas';
  import { EXEMPLO_MERMAID, FORMATOS_ACEITOS, baseDeArquivo } from './painelEstruturaFigura';
  import { COMUM, devolver, ordemDoDom } from './painelEstruturaArrasto';
  import { chaveDoBloco, chaveDoSlide, nomeDoLayout } from './painelEstruturaLinhas';
  import type { AlvoDaArvore, DestinoDeBloco, Props } from './painelEstruturaTipos';
  import './estrutura.css';

  let { aberta = $bindable(true) }: Props = $props();

  // --- A casca flutuante -----------------------------------------------------
  /**
   * Geometria escolhida pelo autor (arrastar o cabeçalho ou redimensionar pelas
   * bordas), lembrada no navegador como as janelas flutuantes. `null` = ancorado
   * ao slide. A altura só manda depois de um redimensionamento vertical
   * (`alturaFixa`); antes disso o painel cresce com o conteúdo até o teto.
   */
  const memoriaDoPainel = janela<{ alturaFixa: boolean }>('estrutura-painel', {
    largura: LARGURA_PAINEL,
    altura: 420,
    minLargura: LARGURA_MINIMA,
    minAltura: 160,
    lembrarVisao: true,
  });
  let geometria = $state<Retangulo | null>(untrack(() => memoriaDoPainel.geometria));
  let alturaFixa = $state(untrack(() => memoriaDoPainel.visao.alturaFixa === true));
  let raiz = $state<HTMLElement>();
  type BordaDoPainel = 's' | 'e' | 'w' | 'se' | 'sw';
  const BORDAS_DO_PAINEL: BordaDoPainel[] = ['s', 'e', 'w', 'se', 'sw'];
  const NOME_DA_BORDA: Record<BordaDoPainel, string> = {
    s: 'pela borda inferior',
    e: 'pela borda direita',
    w: 'pela borda esquerda',
    se: 'pelo canto inferior direito',
    sw: 'pelo canto inferior esquerdo',
  };
  let arrastoPainel: {
    x: number;
    y: number;
    base: Retangulo;
    borda: BordaDoPainel | null;
  } | null = null;
  /**
   * O menu flutuante do botão "Inserir bloco" do trilho: a caixa do botão
   * congelada no clique, depois de qual bloco o bloco entra, e o lado preferido.
   */
  let paleta = $state<{
    base: { left: number; top: number; right: number };
    depois: BlockId | null;
    lado: 'esquerda' | 'direita';
    /** Área reservada da composição que recebe o bloco. */ vaga?: number;
    /** Borda do bloco em que o usuário clicou (inserção direcional). */ direcao?: DirecaoInsercao;
  } | null>(null);
  let paletaElemento = $state<HTMLElement>();
  let paletaInline = $state(false);
  let conectores = $state<{ estrutura: string; inserir: string }>({ estrutura: '', inserir: '' });

  function atualizarConectores() {
    const curva = (origem: Element | null, destino: Element | null, ancora: Element | null = destino) => {
      if (!origem || !destino || !ancora) return '';
      const a = origem.getBoundingClientRect();
      const b = destino.getBoundingClientRect();
      const ponto = ancora.getBoundingClientRect();
      if (!a.width || !b.width) return '';
      const acx = a.left + a.width / 2;
      const acy = a.top + a.height / 2;
      const bcx = b.left + b.width / 2;
      const bcy = ponto.top + ponto.height / 2;
      const borda = (rect: DOMRect, cx: number, cy: number, tx: number, ty: number) => {
        const dx = tx - cx;
        const dy = ty - cy;
        const escala = Math.min(
          rect.width / 2 / Math.max(Math.abs(dx), 0.001),
          rect.height / 2 / Math.max(Math.abs(dy), 0.001),
        );
        return { x: cx + dx * escala, y: cy + dy * escala };
      };
      const inicio = borda(a, acx, acy, bcx, bcy);
      const fim = borda(b, bcx, bcy, acx, acy);
      const { x: ax, y: ay } = inicio;
      const { x: bx, y: by } = fim;
      const direcao = bx >= ax ? 1 : -1;
      const folga = Math.max(10, Math.min(54, Math.abs(bx - ax) * 0.45));
      return `M ${ax} ${ay} C ${ax + direcao * folga} ${ay}, ${bx - direcao * folga} ${by}, ${bx} ${by}`;
    };
    const naPilula = !!document.querySelector('.stage-floating-pill');
    conectores = {
      estrutura:
        aberta && !naPilula
          ? curva(
              document.getElementById('slide-estrutura-trigger'),
              raiz?.querySelector('.estrutura-cabecalho') ?? null,
            )
          : '',
      inserir:
        paleta && !paletaInline && !naPilula
          ? curva(
              document.getElementById('slide-inserir-trigger'),
              paletaElemento ?? null,
              paletaElemento?.querySelector('.estrutura-paleta-titulo') ?? null,
            )
          : '',
    };
  }

  /** Abaixo da largura confortável a linha vira compacta (ver `estrutura.css`). */
  let estreito = $state(false);

  // --- O estado do abrir/fechar (o mesmo do meutemplate, `ui/listas.ts`) ---
  // Quatro motivos para um slide estar aberto, e só a seta pinta:
  //   fixados — o autor fixou pela seta. A seta fica no acento.
  //   hover   — o cursor está em cima; sair de cima fecha.
  //   atual   — o slide do palco fica sempre aberto (o "caminho até o selecionado").
  //   pousando — a árvore INTEIRA aberta: um bloco está na mão (ou acabou de ser
  //              solto, até o mouse sair do painel).
  const fixados = new SvelteSet<number>();
  const hover = new SvelteSet<number>();
  const pousando = new SvelteSet<number>();
  /** Expansão instantânea (para medir e compensar no mesmo quadro). */
  let semAnimacao = $state(false);
  /**
   * Espaço reservado embaixo da árvore enquanto ela está aberta pelo arrasto. A
   * âncora só fica parada se o painel puder rolar o tanto que o conteúdo cresceu
   * ACIMA dela; com poucos slides embaixo não há para onde rolar, e a linha
   * pressionada pulava. Some quando a árvore fecha.
   */
  let reserva = $state(0);
  /** Fechamento lento do que o arrasto abriu: muitos grupos fechando juntos leem como solavanco. */
  let assentando = $state(false);
  let assentandoTimer: ReturnType<typeof setTimeout> | undefined;
  // Toque não tem hover: com o dedo, um slide só abre e fecha pela seta, e o
  // mouse emulado depois do toque não pode mexer na árvore.
  let ultimoPonteiro = 'mouse';
  const porToque = () => ultimoPonteiro === 'touch';
  /** Um arrasto em andamento: a árvore não se redesenha até soltar. */
  let arrastando = $state<'bloco' | 'slide' | null>(null);
  /** A linha que acabou de mudar de lugar (pisca). */
  let destacado = $state<string | null>(null);
  let destacadoTimer: ReturnType<typeof setTimeout> | undefined;
  /** Um arrasto acaba com um clique; sem esta trava a linha seria clicada ao soltar. */
  let arrastouAgora = false;

  // --- Submenu da Figura: do computador, de um endereço, TikZ ou Mermaid ------
  //
  // "Figura" não cria o bloco direto: abre as origens, no card do trilho e no
  // menu da árvore. O destino (slide + bloco anterior) é guardado NO CLIQUE,
  // porque escolher o arquivo e baixar do endereço terminam depois de o menu fechar.

  const pt = (portugues: string, ingles: string) => (idioma.atual === 'pt-BR' ? portugues : ingles);
  /** Submenu aberto; cada passo troca a opção pelo campo de digitar/colar. */
  let figura = $state<{
    passo: 'origens' | 'url' | 'tikz' | 'mermaid';
    endereco: string;
    codigo: string;
    ocupado: boolean;
    erro: string;
  } | null>(null);
  let campoArquivo = $state<HTMLInputElement>();
  let destinoDoArquivo: DestinoDeBloco | null = null;

  $effect(() => {
    if (!paleta && !menu) {
      figura = null;
      categoriaAberta = null;
    }
  });

  let categoriaAberta = $state<CategoriaDeInsercao | null>(null);

  // "Usados recentemente": os últimos tipos escolhidos no card, persistidos como
  // as preferências da mesa. Os atalhos fixos não se repetem na lista.
  const RECENTES_KEY = 'nuwell:insert-recent-types';
  const armazenamentoDaPaleta = armazenamentoLocal();
  function lerRecentes(): BlockType[] {
    try {
      const bruto: unknown = JSON.parse(armazenamentoDaPaleta.ler(RECENTES_KEY) ?? '[]');
      return Array.isArray(bruto)
        ? bruto.filter((tipo): tipo is BlockType => TIPOS_INSERIVEIS.includes(tipo as BlockType)).slice(0, 3)
        : [];
    } catch {
      return [];
    }
  }
  let recentes = $state<BlockType[]>(lerRecentes());
  const recentesVisiveis = $derived(recentes.filter((tipo) => !ATALHOS_DE_INSERCAO.includes(tipo)));
  function registrarRecente(tipo: BlockType) {
    recentes = [tipo, ...recentes.filter((outro) => outro !== tipo)].slice(0, 3);
    armazenamentoDaPaleta.gravar(RECENTES_KEY, JSON.stringify(recentes));
  }

  function alternarFigura() {
    categoriaAberta = null;
    figura = figura ? null : { passo: 'origens', endereco: '', codigo: '', ocupado: false, erro: '' };
  }
  function alternarCategoria(id: CategoriaDeInsercao) {
    figura = null;
    categoriaAberta = categoriaAberta === id ? null : id;
  }

  const nomeDoProjeto = () => autossave.nome || slugDoTitulo(editor.title);

  /** Cria a figura no destino guardado e mostra a linha nova na árvore. */
  function inserirFigura(destino: DestinoDeBloco, opcoes: OpcoesDeBloco): BlockId | null {
    const slide = editor.slides.find((item) => item.id === destino.slideId);
    if (!slide) return null;
    fecharMenus();
    paleta = null;
    figura = null;
    const indice = indiceDe(slide.id);
    if (indice !== editor.active) editor.selectSlide(indice);
    const depois = destino.depois && slide.blocks.some((bloco) => bloco.id === destino.depois) ? destino.depois : null;
    const id = editor.addBlock('figura', depois, opcoes, destino.vaga, destino.direcao);
    preaquecerEstudioDeBloco();
    fixados.add(slide.id);
    if (destino.origem === 'paleta') aberta = true;
    destacarBlocoNovo(slide.id, id);
    return id;
  }

  function escolherArquivo(destino: DestinoDeBloco) {
    destinoDoArquivo = destino;
    fecharMenus();
    paleta = null;
    campoArquivo?.click();
  }

  async function arquivoEscolhido() {
    const arquivo = campoArquivo?.files?.[0];
    const destino = destinoDoArquivo;
    destinoDoArquivo = null;
    if (campoArquivo) campoArquivo.value = '';
    if (!arquivo || !destino) return;
    const extensao = Object.entries(TIPOS_DE_IMAGEM).find(([, tipo]) => tipo === arquivo.type)?.[0];
    if (!extensao) {
      editor.announcement = pt(
        'Formato não aceito. Use PNG, JPG, GIF, WebP, AVIF ou SVG.',
        'Unsupported format. Use PNG, JPG, GIF, WebP, AVIF or SVG.',
      );
      return;
    }
    try {
      const projeto = nomeDoProjeto();
      const nome = `${baseDeArquivo()}.${extensao}`;
      const imagem = await salvarImagemProjeto(projeto, nome, arquivo);
      await pastaLocal.espelharImagem(projeto, nome, arquivo);
      inserirFigura(destino, { imagem });
    } catch (erro) {
      editor.announcement =
        (erro as Error).message || pt('Não foi possível enviar a imagem.', 'Could not upload the image.');
    }
  }

  async function baixarDoEndereco(event: SubmitEvent, destino: DestinoDeBloco) {
    event.preventDefault();
    const estado = figura;
    const endereco = estado?.endereco.trim();
    if (!estado || estado.ocupado || !endereco) return;
    estado.ocupado = true;
    estado.erro = '';
    try {
      const projeto = nomeDoProjeto();
      const { url, arquivo } = await baixarImagemProjeto(projeto, endereco, baseDeArquivo());
      // A pasta local espelhada (quando há) recebe a mesma imagem que o servidor gravou.
      void fetch(url)
        .then((resposta) => (resposta.ok ? resposta.blob() : null))
        .then((blob) => (blob ? pastaLocal.espelharImagem(projeto, arquivo, blob) : undefined))
        .catch(() => {});
      inserirFigura(destino, { imagem: url });
    } catch (erro) {
      estado.ocupado = false;
      estado.erro = (erro as Error).message || pt('Não foi possível baixar a imagem.', 'Could not download the image.');
    }
  }

  /** Insere a figura com o código TikZ colado; o desenho aparece direto no slide. */
  function inserirTikz(event: SubmitEvent, destino: DestinoDeBloco) {
    event.preventDefault();
    if (!figura) return;
    const pronto = prepararTikzColado(figura.codigo);
    if (!pronto) {
      figura.erro = pt('Cole o código TikZ da figura.', 'Paste the figure TikZ code.');
      return;
    }
    inserirFigura(destino, { tikz: pronto.tikz, tikzBibliotecas: pronto.bibliotecas });
  }

  /** Insere a figura com a fonte Mermaid colada; o diagrama é renderizado no navegador. */
  function inserirMermaid(event: SubmitEvent, destino: DestinoDeBloco) {
    event.preventDefault();
    if (!figura) return;
    const pronto = prepararMermaidColado(figura.codigo);
    if (!pronto) {
      figura.erro = pt('Cole a fonte Mermaid do diagrama.', 'Paste the Mermaid diagram source.');
      return;
    }
    inserirFigura(destino, { mermaid: pronto.mermaid });
  }

  // --- Menu de tipos e confirmação de apagar ---------------------------------
  /** Onde o menu de tipos está aberto: no slide, DEPOIS de qual bloco (`null` = no fim). */
  let menu = $state<{ slide: number; depois: BlockId | null } | null>(null);
  /** O menu `⋯` da linha do slide (ações de organização, dividir e notas). */
  let menuDoSlide = $state<number | null>(null);
  /** O que espera confirmação: apagar o último bloco do slide, ou apagar o slide. */
  let confirmar = $state<{ tipo: 'bloco' | 'slide'; slide: number; bloco: BlockId | null } | null>(null);

  let painel = $state<HTMLElement>();

  const descricaoDoTipo = (tipo: BlockType) =>
    idioma.atual === 'pt-BR' ? DESCRICAO_DO_TIPO[tipo] : DESCRICAO_EN_DO_TIPO[tipo];
  const nomeDaCategoria = (id: CategoriaDeInsercao) =>
    pt(CATEGORIAS_DE_INSERCAO[id].nome.pt, CATEGORIAS_DE_INSERCAO[id].nome.en);
  const descricaoDaCategoria = (id: CategoriaDeInsercao) =>
    pt(CATEGORIAS_DE_INSERCAO[id].descricao.pt, CATEGORIAS_DE_INSERCAO[id].descricao.en);
  const nomeDoTipo = (tipo: BlockType) =>
    idioma.atual === 'pt-BR' ? NOME_DO_TIPO[tipo] : t(`structure.type.${CHAVE_I18N_DO_TIPO[tipo]}`);
  const indiceDe = (id: number) => editor.slides.findIndex((slide) => slide.id === id);
  const fotografia = () => $state.snapshot(editor.slides) as Slide[];

  /** Fotografia congelada apenas durante o arrasto (ver o comentário do topo).
   * Fora do arrasto cada slide calcula o próprio resumo sob demanda: slides fechados
   * não percorrem a grade nem todos os blocos do deck a cada tecla digitada. */
  let arvoreCongelada = $state.raw<Map<number, NoDeSlide> | null>(null);
  function congelarArvore() {
    arvoreCongelada = new Map(editor.slides.map((slide) => [slide.id, noDoSlide(slide, nomeDoTipo)]));
  }

  // --- Abrir e fechar --------------------------------------------------------

  const aberto = (slide: Slide) =>
    slide.id === editor.slide.id || fixados.has(slide.id) || hover.has(slide.id) || pousando.has(slide.id);

  /** A seta fixa o slide aberto (desfaz no segundo clique). No toque ela é o abrir/fechar inteiro. */
  function alternar(slide: Slide) {
    if (porToque()) {
      if (aberto(slide)) {
        fixados.delete(slide.id);
        hover.delete(slide.id);
        pousando.delete(slide.id);
      } else fixados.add(slide.id);
    } else if (fixados.has(slide.id)) fixados.delete(slide.id);
    else fixados.add(slide.id);
  }

  // O HOVER abre o slide sob o cursor; sair de cima fecha. Como cada `li` contém
  // os próprios blocos, descer o cursor PARA DENTRO do que abriu mantém aberto.
  // Durante um arrasto o conteúdo cresce embaixo do ponteiro e os eventos
  // disparam à vontade: sem a guarda, o próprio gesto desfaria a expansão.
  function entrar(slide: Slide) {
    if (arrastando || porToque()) return;
    hover.add(slide.id);
  }
  function sair(slide: Slide) {
    if (arrastando || porToque()) return;
    hover.delete(slide.id);
  }
  function focoSaiu(event: FocusEvent, slide: Slide) {
    const li = event.currentTarget as HTMLElement;
    if (li.contains(event.relatedTarget as Node | null)) return;
    sair(slide);
  }

  /**
   * Abre a árvore INTEIRA de uma vez: segurar um bloco ou começar o arrasto.
   * Abrir tudo empurraria a linha que está na mão para longe do cursor; por isso a
   * expansão é instantânea e o `scrollTop` é corrigido na medida exata em que o
   * conteúdo cresceu acima dela. A linha fica PARADA na tela.
   */
  function abrirTudoAte(ancora: HTMLElement | null) {
    if (pousando.size >= editor.slides.length) return;
    const antes = ancora?.getBoundingClientRect().top;
    flushSync(() => {
      semAnimacao = true;
      for (const slide of editor.slides) pousando.add(slide.id);
    });
    if (ancora && antes !== undefined && painel) {
      const cresceu = ancora.getBoundingClientRect().top - antes;
      const falta = painel.scrollTop + cresceu - (painel.scrollHeight - painel.clientHeight);
      if (falta > 0)
        flushSync(() => {
          reserva = Math.ceil(falta);
        });
      painel.scrollTop += cresceu;
    }
    requestAnimationFrame(() => {
      semAnimacao = false;
    });
  }

  function fecharPousando() {
    if (!pousando.size) return;
    clearTimeout(assentandoTimer);
    assentando = true;
    pousando.clear();
    assentandoTimer = setTimeout(() => {
      assentando = false;
      reserva = 0;
    }, ASSENTAR_MS);
  }

  /** Tirar o mouse do painel fecha o que o hover, a seta e o arrasto abriram. */
  function saiuDoPainel() {
    if (arrastando || porToque()) return;
    hover.clear();
    fixados.clear();
    fecharPousando();
  }

  /**
   * SEGURAR já basta: o `pointerdown` num bloco abre a árvore toda na hora, com a
   * MESMA âncora do arrasto, e a linha ganha a cara de "pegada" enquanto o botão
   * estiver pressionado. No toque, encostar o dedo também começa uma rolagem: lá
   * quem abre é o arrasto (segurar 300 ms).
   */
  function pressionou(event: PointerEvent) {
    ultimoPonteiro = event.pointerType;
    if (event.button !== 0 || arrastando || event.pointerType === 'touch') return;
    const alvo = event.target as Element | null;
    if (alvo?.closest('.chev')) return;
    // Os botões de ação (F0c) e os menus não seguram o bloco: eles só recebem o clique.
    if (alvo?.closest('.estrutura-acoes, .estrutura-rodape, .estrutura-menu, .estrutura-confirmar')) return;
    const li = alvo?.closest<HTMLElement>('[data-bloco]');
    if (!li) return;
    li.classList.add('segurando');
    abrirTudoAte(li);
  }

  function soltou() {
    for (const el of painel?.querySelectorAll('.segurando') ?? []) el.classList.remove('segurando');
  }

  // --- Seleção e realce no palco --------------------------------------------

  function selecionarSlide(slide: Slide) {
    if (arrastouAgora) return;
    const indice = indiceDe(slide.id);
    if (indice !== editor.active) editor.selectSlide(indice);
  }

  async function selecionarBloco(slide: Slide, id: BlockId) {
    if (arrastouAgora) return;
    selecionarSlide(slide);
    await tick();
    editor.selectedBlock = { slideId: slide.id, blockId: id };
    editor.highlight = id;
    piscar({ slide: slide.id, bloco: id });
  }

  /** Abre o estúdio do bloco (título segue o editor dedicado de produção). */
  function abrirEstudioDoBloco(slideId: number, id: BlockId) {
    fecharMenus();
    paleta = null;
    const slide = editor.slides.find((item) => item.id === slideId);
    const bloco = slide?.blocks.find((item) => item.id === id);
    if (!slide || !bloco) return;
    if (bloco.type === 'titulo') {
      abrirEstudioTitulo(slideId, id);
      return;
    }
    if (!estadoEstudio.abrir(slideId, id)) {
      editor.announcement =
        idioma.atual === 'pt-BR'
          ? 'Não foi possível abrir o estúdio deste bloco.'
          : 'Could not open this block studio.';
    }
  }

  /** Seleção feita no palco: atualiza a árvore apenas quando ela já está aberta. */
  export async function selecionarDoPalco(slideId: number, id: BlockId) {
    const indice = indiceDe(slideId);
    const slide = editor.slides[indice];
    if (!slide || !slide.blocks.some((bloco) => bloco.id === id)) return;
    const estruturaEstavaAberta = aberta;
    clearTimeout(destacadoTimer);
    destacadoTimer = undefined;
    destacado = null;
    editor.flash = null;
    paleta = null;
    if (indice !== editor.active) editor.selectSlide(indice);
    editor.selectedBlock = { slideId, blockId: id };
    editor.highlight = id;
    if (!estruturaEstavaAberta) return;
    fixados.add(slideId);
    await tick();
    const item = [...(painel?.querySelectorAll<HTMLElement>('[data-chave]') ?? [])].find(
      (elemento) => elemento.dataset.chave === chaveDoBloco(slideId, id),
    );
    const linha = item?.querySelector<HTMLButtonElement>('.estrutura-linha');
    if (!linha) return;
    linha.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    linha.focus({ preventScroll: true });
  }

  function realcar(slide: Slide, id: BlockId | null) {
    if (arrastando) return;
    editor.highlight = id && slide.id === editor.slide.id ? id : null;
  }

  /**
   * O "olhe aqui" depois de uma mexida: a linha pisca na árvore e o bloco pisca no
   * PALCO, na posição final (duas piscadas, como a folha do meutemplate). Sem isso,
   * depois de soltar, o autor não sabe para onde olhar.
   */
  function piscar(alvo: AlvoDaArvore) {
    const chave = alvo.bloco === null ? chaveDoSlide(alvo.slide) : chaveDoBloco(alvo.slide, alvo.bloco);
    clearTimeout(destacadoTimer);
    destacado = null;
    editor.flash = null;
    void tick().then(() => {
      destacado = chave;
      if (alvo.bloco !== null) editor.flash = { slide: alvo.slide, block: alvo.bloco };
      destacadoTimer = setTimeout(() => {
        destacado = null;
        editor.flash = null;
      }, PISCADA_MS);
    });
  }

  const focar = (seletor: string) => void tick().then(() => document.querySelector<HTMLElement>(seletor)?.focus());
  const focarLinhaDoBloco = (slideId: number, id: BlockId) =>
    focar(`[data-chave="${chaveDoBloco(slideId, id)}"] .estrutura-linha`);
  const focarLinhaDoSlide = (slideId: number) => focar(`[data-chave="${chaveDoSlide(slideId)}"] > .estrutura-linha`);

  /** Bloco recém-criado: seleciona, acende no palco, pisca a linha e leva o foco até ela. */
  function destacarBlocoNovo(slideId: number, id: BlockId) {
    editor.selectedBlock = { slideId, blockId: id };
    editor.highlight = id;
    piscar({ slide: slideId, bloco: id });
    focarLinhaDoBloco(slideId, id);
  }

  // --- Abrir, fechar, ancorar e arrastar a casca ------------------------------

  const trilho = () => document.getElementById('slide-estrutura-trigger');

  export function isOpen() {
    return aberta;
  }

  export function open() {
    // A Estrutura e o card de inserir nunca ficam abertos juntos: abrir uma
    // janela fecha o menu da outra.
    paleta = null;
    aberta = true;
    void tick().then(() => posicionar());
  }

  /** Fechar devolve o foco ao gatilho — menos quando o motivo foi um clique fora. */
  function close(devolverFoco = true) {
    paleta = null;
    fecharMenus();
    aberta = false;
    if (devolverFoco) (trilho() as HTMLElement | null)?.focus();
  }

  export function toggle() {
    if (aberta) close();
    else open();
  }

  /**
   * Onde o painel mora. O vão à esquerda do trilho manda: se couber, o painel
   * ENCOLHE até caber ali (o piso é o que ainda é legível); abaixo do piso ele
   * flutua sobre a borda do slide — o palco nunca se mexe. Depois de arrastado,
   * a posição do autor manda, presa só ao viewport.
   */
  function posicionar() {
    if (!aberta || !raiz) return;
    const margin = MARGEM_VIEWPORT;
    const pill = document.querySelector('.stage-floating-pill')?.getBoundingClientRect();
    const frame = document.querySelector('.composition-stage .slide-frame')?.getBoundingClientRect();
    const larguraMax = Math.min(LARGURA_PAINEL, window.innerWidth - margin * 2);
    let largura = larguraMax;
    let left = margin;
    let top = frame ? frame.top : 70;

    if (geometria) {
      // Geometria escolhida pelo autor: só o viewport prende (mesma conta das janelas).
      const caixa = encaixar(
        geometria,
        { largura: window.innerWidth, altura: window.innerHeight },
        memoriaDoPainel.minima,
        margin,
      );
      raiz.style.width = `${caixa.largura}px`;
      raiz.style.left = `${caixa.x}px`;
      raiz.style.top = `${caixa.y}px`;
      raiz.style.height = alturaFixa ? `${caixa.altura}px` : '';
      raiz.style.maxHeight = alturaFixa ? 'none' : '';
      estreito = caixa.largura < LARGURA_CONFORTAVEL;
      atualizarConectores();
      return;
    } else if (pill) {
      // S1 Híbrido: Estrutura abre na margem lateral esquerda fora do slide (abaixo da pílula do topo).
      const vao = frame ? frame.left - margin - 16 : 0;
      if (frame && vao >= LARGURA_MINIMA) {
        largura = Math.min(larguraMax, vao);
        left = margin;
      } else {
        largura = Math.min(268, window.innerWidth - margin * 2);
        left = margin;
      }
      const topoMinimo = pill.top < window.innerHeight / 2 ? pill.bottom + 10 : 70;
      top = frame ? Math.max(topoMinimo, frame.top) : topoMinimo;
    } else {
      // O trilho ocupa 28px a partir de `frame.left - 36`; o painel para 8px antes dele.
      const vao = frame ? frame.left - 44 - margin : 0;
      if (frame && vao >= LARGURA_MINIMA) {
        largura = Math.min(larguraMax, vao);
        left = frame.left - 44 - largura;
      } else {
        left = prenderNaJanela(left, larguraMax, window.innerWidth);
      }
    }

    raiz.style.width = `${Math.round(largura)}px`;
    raiz.style.left = `${Math.round(Math.max(margin, left))}px`;
    const pilulaEmbaixo = pill && pill.top >= window.innerHeight / 2;
    const limiteInferior = pilulaEmbaixo ? pill.top - 12 : window.innerHeight - margin;
    const alturaMax = Math.max(220, limiteInferior - top);
    const altura = Math.min(raiz.offsetHeight || 420, alturaMax);
    raiz.style.top = `${Math.round(prenderNaJanela(top, altura, limiteInferior + margin))}px`;
    // Abaixo deste ponto as ações da linha saem do fluxo e o resumo some: a
    // largura toda fica para o nome do bloco.
    estreito = largura < LARGURA_CONFORTAVEL;
    atualizarConectores();
  }

  $effect(() => {
    if (aberta) void tick().then(() => posicionar());
  });

  $effect(() => {
    if (!aberta && !paleta) return;
    const aoRolar = () => atualizarConectores();
    window.addEventListener('scroll', aoRolar, true);
    return () => window.removeEventListener('scroll', aoRolar, true);
  });

  /** Arrastar pelo cabeçalho (`borda` nula) ou redimensionar por uma borda/canto. */
  function pegarPainel(event: PointerEvent, borda: BordaDoPainel | null = null) {
    if (event.button !== 0 || !raiz) return;
    if (borda === null && (event.target as Element | null)?.closest('button')) return;
    const caixa = raiz.getBoundingClientRect();
    event.preventDefault();
    try {
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    } catch {
      return;
    }
    arrastoPainel = {
      x: event.clientX,
      y: event.clientY,
      base: { x: caixa.left, y: caixa.top, largura: caixa.width, altura: caixa.height },
      borda,
    };
  }

  function moverPainel(event: PointerEvent) {
    if (!arrastoPainel) return;
    const { base, borda } = arrastoPainel;
    const dx = event.clientX - arrastoPainel.x;
    const dy = event.clientY - arrastoPainel.y;
    if (borda === null) {
      geometria = { ...base, x: base.x + dx, y: base.y + dy };
    } else {
      const oeste = borda.includes('w');
      const larguraBruta = base.largura + (borda.includes('e') ? dx : oeste ? -dx : 0);
      const largura = oeste ? Math.max(memoriaDoPainel.minima.largura, larguraBruta) : larguraBruta;
      if (borda.includes('s')) alturaFixa = true;
      geometria = {
        ...base,
        x: oeste ? base.x + base.largura - largura : base.x,
        largura,
        altura: base.altura + (borda.includes('s') ? dy : 0),
      };
    }
    posicionar();
  }

  function soltarPainel(event: PointerEvent) {
    if (!arrastoPainel) return;
    const alca = event.currentTarget as HTMLElement;
    if (alca.hasPointerCapture(event.pointerId)) alca.releasePointerCapture(event.pointerId);
    arrastoPainel = null;
    if (!geometria) return;
    memoriaDoPainel.lembrarGeometria(
      encaixar(geometria, { largura: window.innerWidth, altura: window.innerHeight }, memoriaDoPainel.minima),
    );
    memoriaDoPainel.definirVisao({ alturaFixa });
  }

  // A paleta sobrevive ao fechamento do painel passageiro; por isso tem seu
  // próprio dismiss e fecha ao apontar fora da caixa.
  $effect(() => {
    if (!paleta) return;
    const aoApontarFora = (event: PointerEvent) => {
      const alvo = event.target as Element | null;
      if (alvo?.closest('.estrutura-paleta, #slide-inserir-trigger')) return;
      paleta = null;
    };
    document.addEventListener('pointerdown', aoApontarFora, true);
    return () => document.removeEventListener('pointerdown', aoApontarFora, true);
  });

  // O menu `⋯` do slide fecha ao apontar fora dele (a linha que o abriu tem o
  // próprio estado no `aria-expanded`).
  $effect(() => {
    if (menuDoSlide === null) return;
    const aoApontarFora = (event: PointerEvent) => {
      const alvo = event.target as Element | null;
      if (alvo?.closest('.estrutura-menu-slide, .estrutura-slide-mais')) return;
      menuDoSlide = null;
    };
    document.addEventListener('pointerdown', aoApontarFora, true);
    return () => document.removeEventListener('pointerdown', aoApontarFora, true);
  });

  // --- Inserir bloco pelo trilho ----------------------------------------------

  /** Depois do bloco selecionado (ou realçado); sem referência, entra no fim. */
  function depoisPadrao(): BlockId | null {
    const ordem = ordemDeLeitura(editor.slide.grid);
    const selecionado = editor.selectedBlock?.slideId === editor.slide.id ? editor.selectedBlock.blockId : null;
    if (selecionado && ordem.includes(selecionado)) return selecionado;
    const realcado = editor.highlight;
    return realcado && ordem.includes(realcado) ? realcado : null;
  }

  /**
   * Card de tipos ancorado ao botão do trilho. Abre à ESQUERDA (mesma coluna do
   * painel) e só à direita quando a estrutura está fixada, porque aí a esquerda
   * está ocupada. Com a estrutura aberta e sem pino, ela sai para o card caber.
   */
  export function abrirPaleta(ancora?: HTMLElement, depois?: BlockId | null, vaga?: number, direcao?: DirecaoInsercao) {
    if (paleta && !paletaInline && ancora?.id === 'slide-inserir-trigger') {
      paleta = null;
      return;
    }
    const botao = ancora ?? trilho();
    const caixa = botao?.getBoundingClientRect();
    if (!caixa) return;
    paletaInline = !!ancora?.closest('.slide-block-inserter, .deck-vaga');
    // O painel fica aberto (como o de layouts): o card abre do outro lado do trilho.
    const painelAberto = aberta;
    fecharMenus();
    paleta = {
      base: { left: caixa.left, top: caixa.top, right: caixa.right },
      depois: depois === undefined ? depoisPadrao() : depois,
      lado: painelAberto ? 'direita' : 'esquerda',
      ...(vaga !== undefined && { vaga }),
      ...(direcao !== undefined && { direcao }),
    };
    void tick().then(() => {
      posicionarPaleta();
      if (paletaInline) paletaElemento?.querySelector<HTMLButtonElement>('button')?.focus();
    });
  }

  function posicionarPaleta() {
    if (!paleta || !paletaElemento) return;
    const margem = MARGEM_VIEWPORT;
    const alturaMaxJanela = Math.max(160, window.innerHeight - margem * 2);
    paletaElemento.style.maxHeight = `${Math.round(alturaMaxJanela)}px`;
    const largura = paletaElemento.offsetWidth || 238;
    const altura = Math.min(paletaElemento.offsetHeight || 300, alturaMaxJanela);
    const pill = !paletaInline ? document.querySelector('.stage-floating-pill')?.getBoundingClientRect() : null;
    if (pill) {
      // Popover de Inserir: abre logo abaixo da pílula (quando no topo) ou acima (quando embaixo),
      // limitando a altura ao espaço livre para manter a rolagem acessível em telas menores.
      const centro = (paleta.base.left + paleta.base.right) / 2;
      const left = prenderNaJanela(centro - largura / 2, largura, window.innerWidth);
      const noTopo = pill.top < window.innerHeight / 2;
      const espacoDisponivel = noTopo ? window.innerHeight - pill.bottom - 8 - margem : pill.top - 10 - margem;
      const limiteAltura = Math.max(160, Math.min(alturaMaxJanela, espacoDisponivel));
      paletaElemento.style.maxHeight = `${Math.round(limiteAltura)}px`;
      const alturaFinal = Math.min(paletaElemento.offsetHeight || altura, limiteAltura);
      const top = noTopo ? pill.bottom + 8 : Math.max(margem, pill.top - alturaFinal - 10);
      paletaElemento.style.left = `${Math.round(left)}px`;
      paletaElemento.style.top = `${Math.round(prenderNaJanela(top, alturaFinal, window.innerHeight))}px`;
      atualizarConectores();
      return;
    }
    const prefereEsquerda = paleta.lado === 'esquerda';
    const esquerda = paleta.base.left - largura - 8;
    const direita = paleta.base.right + 8;
    const cabe = (left: number) => left >= margem && left + largura <= window.innerWidth - margem;
    const preferido = prefereEsquerda ? esquerda : direita;
    const alternativo = prefereEsquerda ? direita : esquerda;
    const left = cabe(preferido)
      ? preferido
      : cabe(alternativo)
        ? alternativo
        : prenderNaJanela(preferido, largura, window.innerWidth);
    paletaElemento.style.left = `${Math.round(left)}px`;
    paletaElemento.style.top = `${Math.round(prenderNaJanela(paleta.base.top, altura, window.innerHeight))}px`;
    atualizarConectores();
  }

  $effect(() => {
    // O submenu da Figura ou uma categoria muda a altura do card: reposiciona depois de desenhar
    // e traz o submenu aberto para dentro da área rolável da paleta.
    const abriuSubmenu = Boolean(figura || categoriaAberta);
    Array.of(figura?.passo, categoriaAberta);
    if (paleta && paletaElemento) {
      void tick().then(() => {
        posicionarPaleta();
        if (abriuSubmenu) {
          paletaElemento?.querySelector<HTMLElement>('.estrutura-submenu')?.scrollIntoView({
            block: 'nearest',
          });
        }
      });
    }
  });

  /**
   * Escolheu um tipo no card do trilho: cria no slide ativo. Inserir pelo palco
   * NÃO abre a Estrutura sozinha; se ela já estava aberta, o bloco novo é
   * selecionado e a linha dele pisca.
   */
  function criarBlocoPelaPaleta(tipo: BlockType) {
    const depois = paleta?.depois ?? null;
    const vaga = paleta?.vaga;
    const direcao = paleta?.direcao;
    const slideId = editor.slide.id;
    paleta = null;
    registrarRecente(tipo);
    const id = editor.addBlock(tipo, depois, {}, vaga, direcao);
    preaquecerEstudioDeBloco();
    if (!aberta) {
      editor.selectedBlock = { slideId, blockId: id };
      editor.highlight = id;
      piscar({ slide: slideId, bloco: id });
      return;
    }
    fixados.add(slideId);
    destacarBlocoNovo(slideId, id);
  }

  // --- Criar, duplicar e apagar (F0c) ----------------------------------------
  //
  // Quem mexe no deck é o `editor` (`criarBloco`/`duplicarBloco`/`apagarBloco` do
  // `deck/editar.ts`); aqui só se diz ONDE, e depois a linha nova pisca para o autor
  // achar. O bloco novo nasce pelos defaults do catálogo (`deck/catalogo.ts`).

  const fecharMenus = () => {
    menu = null;
    confirmar = null;
    menuDoSlide = null;
  };
  const menuAbertoEm = (slide: Slide, depois: BlockId | null) => menu?.slide === slide.id && menu.depois === depois;
  const menuDoSlideAberto = (slide: Slide) => menuDoSlide === slide.id;

  function abrirMenuDoSlide(slide: Slide) {
    const jaAberto = menuDoSlideAberto(slide);
    fecharMenus();
    menuDoSlide = jaAberto ? null : slide.id;
  }

  function alternarOcultoDoSlide(slide: Slide) {
    fecharMenus();
    editor.setSlidesHidden([slide.id], !slide.hidden);
    piscar({ slide: slide.id, bloco: null });
  }

  function alternarMarcadoDoSlide(slide: Slide) {
    fecharMenus();
    editor.setSlidesMarked([slide.id], !slide.marked);
    piscar({ slide: slide.id, bloco: null });
  }

  function alternarSubslideDoSlide(slide: Slide) {
    if (indiceDe(slide.id) === 0) return;
    fecharMenus();
    editor.setSlidesSubslide([slide.id], !slide.subslide);
    piscar({ slide: slide.id, bloco: null });
  }

  function dividirOSlide(slide: Slide) {
    fecharMenus();
    selecionarSlide(slide);
    editor.splitSlide(slide.id);
    piscar({ slide: slide.id, bloco: null });
  }

  function abrirNotasDoSlide(slide: Slide) {
    fecharMenus();
    selecionarSlide(slide);
    slideNotes.open();
  }

  /** Bloco fora da grade: vira um slide novo logo depois deste. */
  function enviarOcultoParaNovoSlide(slide: Slide, id: BlockId) {
    fecharMenus();
    editor.moveBlockToNewSlide(slide.id, id);
    piscar({ slide: editor.slide.id, bloco: id });
  }

  /** Bloco fora da grade: volta para a composição, numa área vazia ou linha nova. */
  function reinserirOcultoNaGrade(slide: Slide, id: BlockId) {
    fecharMenus();
    editor.reinstateHiddenBlock(slide.id, id);
    piscar({ slide: slide.id, bloco: id });
  }

  function abrirMenu(slide: Slide, depois: BlockId | null) {
    confirmar = null;
    menu = menuAbertoEm(slide, depois) ? null : { slide: slide.id, depois };
  }

  function escolherTipo(slide: Slide, tipo: BlockType) {
    const depois = menu?.depois ?? null;
    fecharMenus();
    selecionarSlide(slide);
    fixados.add(slide.id);
    registrarRecente(tipo);
    const id = editor.addBlock(tipo, depois);
    preaquecerEstudioDeBloco();
    destacarBlocoNovo(slide.id, id);
  }

  function duplicarOBloco(slide: Slide, id: BlockId) {
    fecharMenus();
    selecionarSlide(slide);
    const novo = editor.duplicateBlock(id);
    if (!novo) return;
    editor.highlight = novo;
    piscar({ slide: slide.id, bloco: novo });
    focarLinhaDoBloco(slide.id, novo);
  }

  /** Apagar o ÚLTIMO bloco do slide é permitido, mas com aviso — e o aviso pede confirmação. */
  function pedirApagarBloco(slide: Slide, id: BlockId) {
    if (slide.blocks.length <= 1) {
      menu = null;
      confirmar = { tipo: 'bloco', slide: slide.id, bloco: id };
      return;
    }
    fecharMenus();
    selecionarSlide(slide);
    editor.removeBlock(id);
  }

  function duplicarOSlide(slide: Slide) {
    const indice = editor.duplicateSlide(indiceDe(slide.id));
    if (indice === null) return;
    fecharMenus();
    fixados.add(editor.slide.id);
    piscar({ slide: editor.slide.id, bloco: null });
  }

  function pedirApagarSlide(slide: Slide) {
    menu = null;
    confirmar = { tipo: 'slide', slide: slide.id, bloco: null };
  }

  function confirmarApagar() {
    const pedido = confirmar;
    fecharMenus();
    if (!pedido) return;
    const indice = indiceDe(pedido.slide);
    if (indice < 0) return;
    if (pedido.tipo === 'bloco' && pedido.bloco) {
      editor.selectSlide(indice);
      editor.removeBlock(pedido.bloco);
    } else editor.removeSlide(indice);
    // O foco volta para a árvore: o gesto aconteceu ali e a linha que o recebeu sumiu.
    focarLinhaDoSlide(editor.slide.id);
  }

  /**
   * Atalhos globais do painel: Ctrl+Z desfaz o último gesto estrutural (um passo) e
   * Esc fecha o menu ou a confirmação. Fora de campo de texto e de janela aberta,
   * para não roubar o Ctrl+Z de quem está digitando.
   */
  function teclaGlobal(event: KeyboardEvent) {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape') {
      // A ordem é do mais raso para o mais fundo: card do trilho, menu inline ou
      // confirmação, e por último o próprio painel. Com uma janela modal aberta o
      // Esc é dela — o painel fica onde está.
      if (figura) {
        event.preventDefault();
        figura = null;
        return;
      }
      if (paleta) {
        event.preventDefault();
        paleta = null;
        return;
      }
      if (menu || confirmar || menuDoSlide !== null) {
        event.preventDefault();
        fecharMenus();
        return;
      }
      if (aberta && !document.querySelector('dialog:modal')) {
        event.preventDefault();
        close();
      }
      return;
    }
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.key.toLowerCase() !== 'z') return;
    const alvo = event.target as HTMLElement | null;
    if (alvo?.isContentEditable || (alvo && ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName))) return;
    if (document.querySelector('dialog[open]')) return;
    event.preventDefault();
    if (editor.desfazer()) {
      fecharMenus();
      piscar({ slide: editor.slide.id, bloco: null });
    }
  }

  /**
   * Teclado: Alt+↑/↓ move o bloco uma posição. No começo ou no fim do slide, ele
   * passa para o slide vizinho (o fim do anterior, o começo do seguinte): é a
   * alternativa ao arrasto entre slides.
   */
  function teclaNoBloco(event: KeyboardEvent, slide: Slide, id: BlockId) {
    const passo = teclaAltVertical(event);
    if (passo === null) return;
    event.preventDefault();
    const sobe = passo < 0;
    const ordem = ordemDeLeitura(slide.grid);
    const de = ordem.indexOf(id);
    const para = de + (sobe ? -1 : 1);
    if (de < 0) return;
    if (para >= 0 && para < ordem.length) {
      editor.registrarGesto();
      editor.replaceSlides([reordenar(slide, mover(ordem, de, para))]);
      selecionarSlide(slide);
      editor.announcement = `Bloco na posição ${para + 1} de ${ordem.length}.`;
      piscar({ slide: slide.id, bloco: id });
      focarLinhaDoBloco(slide.id, id);
      return;
    }
    const vizinho = editor.slides[indiceDe(slide.id) + (sobe ? -1 : 1)];
    if (!vizinho) return;
    editor.registrarGesto();
    const [origem, destino] = [$state.snapshot(slide) as Slide, $state.snapshot(vizinho) as Slide];
    const posicao = sobe ? ordemDeLeitura(destino.grid).length : 0;
    const feito = moverEntreSlides(origem, destino, id, posicao);
    editor.replaceSlides([feito.origem, feito.destino]);
    selecionarSlide(vizinho);
    editor.announcement = `Bloco movido para o slide ${indiceDe(vizinho.id) + 1}.`;
    piscar({ slide: vizinho.id, bloco: feito.id });
    focarLinhaDoBloco(vizinho.id, feito.id);
  }

  function teclaNoSlide(event: KeyboardEvent, slide: Slide) {
    const passo = teclaAltVertical(event);
    if (passo === null) return;
    event.preventDefault();
    const de = indiceDe(slide.id);
    const para = de + passo;
    if (para < 0 || para >= editor.slides.length) return;
    editor.moveSlide(de, para);
    editor.announcement = `Slide movido para a posição ${para + 1} de ${editor.slides.length}.`;
    piscar({ slide: slide.id, bloco: null });
    focarLinhaDoSlide(slide.id);
  }

  // --- Arrastar (SortableJS) -------------------------------------------------

  function terminar() {
    arrastouAgora = true;
    setTimeout(() => {
      arrastouAgora = false;
    }, TRAVA_CLIQUE_POS_ARRASTO_MS);
  }

  /**
   * O arrasto de um bloco. `base` é a fotografia do deck no começo do gesto: cada
   * passo recalcula o deck a partir dela (nunca do passo anterior), então voltar a
   * linha ao lugar de origem devolve o deck exatamente como era.
   */
  let gesto: {
    base: Slide[];
    origem: number;
    bloco: BlockId;
    tocados: Set<number>;
    resultado: { slide: number; id: BlockId } | null;
  } | null = null;
  /** Navegação do palco com a mesma transição usada ao arrastar blocos entre slides. */
  export function navegarParaSlide(indice: number) {
    if (indice < 0 || indice >= editor.slides.length || indice === editor.active) return;
    cancelarTransicaoSlide();
    const origem = capturarSlideDoPalco();
    const indoParaSlideSeguinte = indice > editor.active;
    editor.selectSlide(indice);
    void tick().then(() => animarTrocaDeSlide(origem, indoParaSlideSeguinte));
  }

  /** Mantém visível a posição proposta no slide de destino quando o conteúdo rola. */
  function rolarAteBlocoArrastado(slideId: number, blocoId: BlockId) {
    if (!contentScale.alturaAcompanha) return;
    void tick().then(() => {
      if (editor.slide.id !== slideId || editor.dragBlock !== blocoId || gesto?.resultado?.id !== blocoId) return;
      const area = document.querySelector<HTMLElement>('.composition-stage .main-preview .deck-content[data-rolagem]');
      if (!area) return;
      const bloco = [...area.querySelectorAll<HTMLElement>('[data-block]')].find(
        (elemento) => elemento.dataset.block === blocoId,
      );
      if (!bloco) return;

      const caixaArea = area.getBoundingClientRect();
      const caixaBloco = bloco.getBoundingClientRect();
      const escala = area.offsetHeight / Math.max(caixaArea.height, 1);
      const margem = 10;
      let deslocamento = 0;
      if (caixaBloco.top < caixaArea.top + margem) deslocamento = (caixaBloco.top - caixaArea.top - margem) * escala;
      else if (caixaBloco.bottom > caixaArea.bottom - margem)
        deslocamento = (caixaBloco.bottom - caixaArea.bottom + margem) * escala;
      if (deslocamento) area.scrollTop += deslocamento;
    });
  }

  /** Aplica no deck o que a árvore mostra AGORA (a prévia do arrasto). */
  function previa(item: HTMLElement) {
    if (!gesto) return;
    const lista = item.closest<HTMLElement>('.estrutura-blocos');
    if (!lista) return;
    const destinoId = Number(lista.dataset.slide);
    const base = new Map(gesto.base.map((slide) => [slide.id, slide]));
    const origem = base.get(gesto.origem)!;
    const novos: Slide[] = [];
    if (destinoId === gesto.origem) {
      novos.push(reordenar(origem, ordemDoDom(lista)));
      gesto.resultado = { slide: destinoId, id: gesto.bloco };
    } else {
      const posicao = ordemDoDom(lista).indexOf(gesto.bloco);
      const feito = moverEntreSlides(origem, base.get(destinoId)!, gesto.bloco, posicao);
      novos.push(feito.origem, feito.destino);
      gesto.resultado = { slide: destinoId, id: feito.id };
    }
    // Captura o palco antes da troca para animar a saída enquanto o destino entra.
    const destino = indiceDe(destinoId);
    const trocaSlide = destino !== editor.active;
    const vaiParaDireita = destino > editor.active;
    if (trocaSlide) cancelarTransicaoSlide();
    const slideSaindo = trocaSlide ? capturarSlideDoPalco() : null;
    // O que a prévia anterior mexeu e esta não mexe volta à fotografia.
    const ids = new Set(novos.map((slide) => slide.id));
    for (const id of gesto.tocados) if (!ids.has(id)) novos.push(base.get(id)!);
    gesto.tocados = ids;
    editor.replaceSlides(novos);
    editor.dragBlock = gesto.resultado.id;
    marcarAlvo(lista);
    rolarAteBlocoArrastado(destinoId, gesto.resultado.id);
    // O palco acompanha o slide sob o ponteiro, com a transição na direção da ordem.
    if (trocaSlide) {
      editor.selectSlide(destino);
      void tick().then(() => animarTrocaDeSlide(slideSaindo, vaiParaDireita));
    }
  }

  /** Destaca, na árvore, o slide onde o bloco vai cair (a "página-alvo" do meutemplate). */
  function marcarAlvo(lista: Element | null) {
    const alvo = lista?.closest('.estrutura-slide') ?? null;
    for (const el of painel?.querySelectorAll('.estrutura-slide.alvo') ?? [])
      if (el !== alvo) el.classList.remove('alvo');
    alvo?.classList.add('alvo');
  }

  /**
   * A lista de blocos de um slide. Todas as listas são do mesmo grupo: o bloco passa
   * de um slide para outro.
   *
   * Uma ligação por id, sempre a MESMA função: o Svelte refaz um `{@attach}` quando a
   * função muda, e a prévia troca o objeto do slide a cada passo. Refazer destruiria
   * o Sortable no meio do arrasto (era o que travava o arrasto entre slides).
   */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- cache de anexos por slide; não é estado reativo.
  const ligacoes = new Map<number, Attachment<HTMLElement>>();
  function arrastarBlocos(slideId: number): Attachment<HTMLElement> {
    const pronta = ligacoes.get(slideId);
    if (pronta) return pronta;
    const ligacao: Attachment<HTMLElement> = (lista) => {
      // O Sortable chega sob demanda (`sortable.ts`): a lista liga quando ele chegar.
      return ligarSortable(lista, {
        ...COMUM,
        group: 'blocos',
        draggable: '[data-bloco]',
        onChoose: () => {
          const slide = editor.slides[indiceDe(slideId)];
          if (slide) selecionarSlide(slide);
        },
        onStart: (event) => {
          fecharMenus();
          // O arrasto se desfaz num passo: a fotografia é do deck ANTES da prévia mexer.
          editor.registrarGesto();
          gesto = {
            base: fotografia(),
            origem: slideId,
            bloco: event.item.dataset.bloco as BlockId,
            tocados: new Set(),
            resultado: null,
          };
          congelarArvore();
          abrirTudoAte(event.item);
          arrastando = 'bloco';
          editor.highlight = null;
          editor.flash = null;
          editor.dragBlock = gesto.bloco;
          marcarAlvo(lista);
        },
        // O Sortable já moveu a linha quando emite `change`: o palco acompanha a
        // árvore como ela está AGORA. A árvore em si não é redesenhada.
        onChange: (event) => previa(event.item),
        onEnd: (event) => {
          previa(event.item);
          const resultado = gesto?.resultado ?? null;
          const mudou = event.from !== event.to || event.oldIndex !== event.newIndex;
          devolver(event.item, event.from, event.oldDraggableIndex ?? event.oldIndex ?? 0);
          terminar();
          marcarAlvo(null);
          editor.dragBlock = null;
          gesto = null;
          arvoreCongelada = null;
          arrastando = null;
          soltou();
          // Soltou DE VERDADE: a árvore fica aberta e o bloco pisca; quem fecha é o
          // mouse saindo do painel. Cancelou (mesma posição): fecha na hora.
          if (mudou && resultado) {
            editor.announcement =
              event.from !== event.to ? `Bloco movido para o slide ${indiceDe(resultado.slide) + 1}.` : 'Bloco movido.';
            piscar({ slide: resultado.slide, bloco: resultado.id });
          } else {
            // Soltou onde estava: não houve gesto, então não há o que desfazer.
            editor.esquecerGesto();
            fecharPousando();
          }
        },
      });
    };
    ligacoes.set(slideId, ligacao);
    return ligacao;
  }

  const arrastarSlides: Attachment<HTMLElement> = (lista) => {
    return ligarSortable(lista, {
      ...COMUM,
      group: { name: 'slides', pull: false, put: false },
      draggable: '.estrutura-slide',
      handle: '.estrutura-slide-topo > .estrutura-linha',
      onStart: () => {
        congelarArvore();
        arrastando = 'slide';
        hover.clear();
        editor.highlight = null;
      },
      onEnd: (event) => {
        const de = event.oldDraggableIndex ?? event.oldIndex ?? 0;
        const para = event.newDraggableIndex ?? event.newIndex ?? 0;
        devolver(event.item, lista, de);
        terminar();
        arvoreCongelada = null;
        arrastando = null;
        if (de === para) return;
        const id = Number(event.item.dataset.slide);
        editor.moveSlide(de, para);
        editor.announcement = `Slide movido para a posição ${para + 1} de ${editor.slides.length}.`;
        piscar({ slide: id, bloco: null });
      },
    });
  };
</script>

<svelte:window
  onpointerup={soltou}
  onpointercancel={soltou}
  onblur={soltou}
  onkeydown={teclaGlobal}
  onresize={() => {
    posicionar();
    posicionarPaleta();
  }}
/>

{#if (aberta && conectores.estrutura) || (paleta && conectores.inserir)}
  <svg class="estrutura-conectores" aria-hidden="true" focusable="false">
    {#if aberta && conectores.estrutura}<path d={conectores.estrutura} />{/if}
    {#if paleta && conectores.inserir}<path d={conectores.inserir} />{/if}
  </svg>
{/if}

{#snippet origensDaFigura(destino: DestinoDeBloco)}
  <ul class="estrutura-submenu" role="menu" aria-label={pt('Origem da figura', 'Figure source')}>
    <li>
      <button type="button" role="menuitem" onclick={() => escolherArquivo(destino)}>
        <IconeBloco tipo="figura-arquivo" /><span class="estrutura-submenu-texto">
          <b>{pt('Do computador', 'From this computer')}</b><small>
            {pt('Escolher um arquivo de imagem', 'Choose an image file')}
          </small>
        </span>
      </button>
    </li>
    <li>
      {#if figura?.passo === 'url'}
        <form class="estrutura-submenu-url" onsubmit={(event) => baixarDoEndereco(event, destino)}>
          <label for="estrutura-figura-url">{pt('Endereço da imagem ou do GIF', 'Image or GIF address')}</label>
          <div>
            <!-- svelte-ignore a11y_autofocus -->
            <input
              id="estrutura-figura-url"
              type="url"
              inputmode="url"
              placeholder="https://…"
              required
              autofocus
              autocomplete="off"
              spellcheck="false"
              bind:value={figura.endereco}
              disabled={figura.ocupado}
              aria-invalid={figura.erro ? 'true' : undefined}
              aria-describedby={figura.erro ? 'estrutura-figura-url-erro' : undefined}
            />
            <button type="submit" disabled={figura.ocupado || !figura.endereco.trim()}>
              {figura.ocupado ? pt('Baixando…', 'Downloading…') : pt('Baixar', 'Download')}
            </button>
          </div>
          {#if figura.erro}<p id="estrutura-figura-url-erro" role="alert">{figura.erro}</p>{/if}
        </form>
      {:else}
        <button
          type="button"
          role="menuitem"
          onclick={() => {
            if (figura) {
              figura.passo = 'url';
              figura.erro = '';
            }
          }}
        >
          <IconeBloco tipo="figura-url" /><span class="estrutura-submenu-texto">
            <b>{pt('De um endereço (URL)', 'From an address (URL)')}</b><small>
              {pt('Baixa a imagem ou o GIF animado', 'Downloads the image or animated GIF')}
            </small>
          </span>
        </button>
      {/if}
    </li>
    <li>
      {#if figura?.passo === 'tikz'}
        <form class="estrutura-submenu-url estrutura-submenu-tikz" onsubmit={(event) => inserirTikz(event, destino)}>
          <label for="estrutura-figura-tikz">{pt('Código TikZ', 'TikZ code')}</label>
          <!-- svelte-ignore a11y_autofocus -->
          <textarea
            id="estrutura-figura-tikz"
            rows="7"
            autofocus
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
            placeholder={'\\begin{tikzpicture}\n  \\draw (0,0) -- (2,1);\n\\end{tikzpicture}'}
            bind:value={figura.codigo}
            oninput={() => {
              if (figura) figura.erro = '';
            }}
            onkeydown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            aria-invalid={figura.erro ? 'true' : undefined}
            aria-describedby={figura.erro ? 'estrutura-figura-tikz-erro' : 'estrutura-figura-tikz-dica'}></textarea>
          {#if figura.erro}<p id="estrutura-figura-tikz-erro" role="alert">{figura.erro}</p>
          {:else}<small id="estrutura-figura-tikz-dica">
              {pt(
                'Aceita o documento inteiro, o tikzpicture ou só os comandos.',
                'Accepts a full document, the tikzpicture, or just the commands.',
              )}
            </small>{/if}
          <button type="submit" disabled={!figura.codigo.trim()}>{pt('Inserir figura', 'Insert figure')}</button>
        </form>
      {:else}
        <button
          type="button"
          role="menuitem"
          onclick={() => {
            if (figura) {
              figura.passo = 'tikz';
              figura.erro = '';
            }
          }}
        >
          <IconeBloco tipo="figura-tikz" /><span class="estrutura-submenu-texto">
            <b>TikZ</b><small>{pt('Colar o código do desenho', 'Paste the drawing code')}</small>
          </span>
        </button>
      {/if}
    </li>
    <li>
      {#if figura?.passo === 'mermaid'}
        <form class="estrutura-submenu-url estrutura-submenu-tikz" onsubmit={(event) => inserirMermaid(event, destino)}>
          <label for="estrutura-figura-mermaid">{pt('Fonte Mermaid', 'Mermaid source')}</label>
          <!-- svelte-ignore a11y_autofocus -->
          <textarea
            id="estrutura-figura-mermaid"
            rows="7"
            autofocus
            spellcheck="false"
            autocomplete="off"
            autocapitalize="off"
            placeholder={EXEMPLO_MERMAID}
            bind:value={figura.codigo}
            oninput={() => {
              if (figura) figura.erro = '';
            }}
            onkeydown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            aria-invalid={figura.erro ? 'true' : undefined}
            aria-describedby={figura.erro ? 'estrutura-figura-mermaid-erro' : 'estrutura-figura-mermaid-dica'}
          ></textarea>
          {#if figura.erro}<p id="estrutura-figura-mermaid-erro" role="alert">{figura.erro}</p>
          {:else}<small id="estrutura-figura-mermaid-dica">
              {pt(
                'Aceita a fonte ou a cerca ```mermaid; renderiza no navegador.',
                'Accepts the source or a ```mermaid fence; rendered in the browser.',
              )}
            </small>{/if}
          <button type="submit" disabled={!figura.codigo.trim()}>{pt('Inserir figura', 'Insert figure')}</button>
        </form>
      {:else}
        <button
          type="button"
          role="menuitem"
          onclick={() => {
            if (figura) {
              figura.passo = 'mermaid';
              figura.erro = '';
            }
          }}
        >
          <IconeBloco tipo="figura-mermaid" /><span class="estrutura-submenu-texto">
            <b>Mermaid</b><small>{pt('Colar o diagrama', 'Paste the diagram')}</small>
          </span>
        </button>
      {/if}
    </li>
  </ul>
{/snippet}

{#snippet rotuloDeEntrada(variante: 'paleta' | 'menu', icone: BlockType, nome: string, descricao: string)}
  {#if variante === 'paleta'}<span class="estrutura-paleta-icone"><IconeBloco tipo={icone} /></span><span
      class="estrutura-paleta-texto"
    >
      <b>{nome}</b><small>{descricao}</small>
    </span>
  {:else}<b>{nome}</b><span>{descricao}</span>{/if}
{/snippet}

{#snippet entradasDeInsercao(
  variante: 'paleta' | 'menu',
  escolher: (tipo: BlockType) => void,
  destinoFigura: DestinoDeBloco,
)}
  {#each ENTRADAS_DE_INSERCAO as entrada (entrada.id)}
    {#if entrada.id === 'figura' ? TIPOS_INSERIVEIS.includes('figura') : CATEGORIAS_DE_INSERCAO[entrada.id].tipos.some( (tipo) => TIPOS_INSERIVEIS.includes(tipo) )}
      <li>
        {#if entrada.id === 'figura'}
          <button
            type="button"
            role={variante === 'paleta' ? 'menuitem' : undefined}
            class="tem-submenu"
            aria-haspopup="menu"
            aria-expanded={figura !== null}
            onclick={alternarFigura}
          >
            {@render rotuloDeEntrada(variante, 'figura', nomeDoTipo('figura'), descricaoDoTipo('figura'))}
            <i class="estrutura-submenu-seta" class:aberto={figura !== null}><Icon name="chevron-right" /></i>
          </button>
          {#if figura}{@render origensDaFigura(destinoFigura)}{/if}
        {:else}
          {@const categoria = CATEGORIAS_DE_INSERCAO[entrada.id]}
          <button
            type="button"
            role={variante === 'paleta' ? 'menuitem' : undefined}
            class="tem-submenu"
            aria-haspopup="menu"
            aria-expanded={categoriaAberta === entrada.id}
            onclick={() => alternarCategoria(entrada.id)}
          >
            {@render rotuloDeEntrada(
              variante,
              categoria.icone,
              nomeDaCategoria(entrada.id),
              descricaoDaCategoria(entrada.id),
            )}
            <i class="estrutura-submenu-seta" class:aberto={categoriaAberta === entrada.id}>
              <Icon name="chevron-right" />
            </i>
          </button>
          {#if categoriaAberta === entrada.id}
            <ul class="estrutura-submenu" role="menu" aria-label={nomeDaCategoria(entrada.id)}>
              {#each categoria.tipos.filter((tipo) => TIPOS_INSERIVEIS.includes(tipo)) as tipo (tipo)}
                <li>
                  <button type="button" role="menuitem" onclick={() => escolher(tipo)}>
                    <IconeBloco {tipo} /><span class="estrutura-submenu-texto">
                      <b>{nomeDoTipo(tipo)}</b><small>{descricaoDoTipo(tipo)}</small>
                    </span>
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
        {/if}
      </li>
    {/if}
  {/each}
{/snippet}

{#snippet menuDeTipos(slide: Slide, _depois: BlockId | null)}
  <ul class="estrutura-menu" aria-label={idioma.atual === 'pt-BR' ? 'Tipos de bloco' : 'Block types'}>
    {@render entradasDeInsercao('menu', (tipo) => escolherTipo(slide, tipo), {
      slideId: slide.id,
      depois: _depois,
      origem: 'menu',
    })}
  </ul>
{/snippet}

{#snippet confirmacao(pedido: { tipo: 'bloco' | 'slide'; slide: number; bloco: BlockId | null })}
  <div class="estrutura-confirmar" role="group" aria-label="Confirmar">
    <p>{pedido.tipo === 'bloco' ? t('structure.confirmLastBlock') : t('structure.confirmDeleteSlide')}</p>
    <div>
      <button type="button" class="estrutura-perigo" onclick={confirmarApagar}>{t('common.delete')}</button>
      <button type="button" onclick={fecharMenus}>{t('common.cancel')}</button>
    </div>
  </div>
{/snippet}

<aside
  class="estrutura estrutura-flutuante"
  class:estreito
  aria-label={t('stage.structure')}
  bind:this={raiz}
  hidden={!aberta}
  onmouseleave={saiuDoPainel}
  onpointerdowncapture={pressionou}
>
  <!-- A alça de arrastar é o cabeçalho inteiro: o gesto é do ponteiro e não tem
       equivalente de teclado (a posição é lembrada; a árvore continua navegável). -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header
    class="estrutura-cabecalho"
    onpointerdown={pegarPainel}
    onpointermove={moverPainel}
    onpointerup={soltarPainel}
    onpointercancel={soltarPainel}
  >
    <h2><Icon name="tree" />{t('structure.title')}</h2>
    <button
      type="button"
      class="icon-control"
      aria-label={t('structure.close')}
      title={t('common.close')}
      onclick={() => close()}
    >
      <Icon name="close" />
    </button>
  </header>
  {#if aberta}
    <div class="estrutura-corpo" bind:this={painel}>
    <p class="estrutura-dica">{t('structure.dragHint')}</p>
    <ol
      class="estrutura-slides"
      class:arrastando-slides={arrastando === 'slide'}
      class:arrastando-blocos={arrastando === 'bloco'}
      class:sem-animacao={semAnimacao}
      class:assentando
      style:padding-bottom={reserva ? `${reserva + 16}px` : undefined}
      aria-label={t('structure.slides')}
      {@attach arrastarSlides}
    >
      {#each editor.slides as slide, i (slide.id)}
        {@const noCongelado = arvoreCongelada?.get(slide.id)}
        {@const tituloSlide = noCongelado ? noCongelado.titulo : titleText(slide)}
        <li
          class="estrutura-slide"
          class:aberto={aberto(slide)}
          class:atual={slide.id === editor.slide.id}
          class:fixado={fixados.has(slide.id)}
          class:pousando={pousando.has(slide.id)}
          class:destacado={destacado === chaveDoSlide(slide.id)}
          data-slide={slide.id}
          data-chave={chaveDoSlide(slide.id)}
          onmouseenter={() => entrar(slide)}
          onmouseleave={() => sair(slide)}
          onfocusin={() => entrar(slide)}
          onfocusout={(event) => focoSaiu(event, slide)}
        >
          <button
            type="button"
            class="chev"
            aria-expanded={aberto(slide)}
            aria-label={aberto(slide) ? t('structure.closeSlide') : t('structure.openSlide')}
            onclick={() => alternar(slide)}
          ></button>
          <div class="estrutura-slide-topo">
            <button
              type="button"
              class="estrutura-linha"
              aria-current={slide.id === editor.slide.id ? 'true' : undefined}
              onclick={() => selecionarSlide(slide)}
              onkeydown={(event) => teclaNoSlide(event, slide)}
            >
              <span class="ord">{String(i + 1).padStart(2, '0')}</span>
              <span class="rot"><b>{tituloSlide}</b> <span>{nomeDoLayout(slide)}</span></span>
            </button>
            <button
              type="button"
              class="icon-control estrutura-slide-mais"
              aria-label={pt(`Ações do slide ${i + 1}`, `Slide ${i + 1} actions`)}
              title={pt('Ações do slide', 'Slide actions')}
              aria-haspopup="menu"
              aria-expanded={menuDoSlideAberto(slide)}
              onclick={() => abrirMenuDoSlide(slide)}
            >
              <span aria-hidden="true">⋯</span>
            </button>
          </div>
          {#if menuDoSlideAberto(slide)}
            <ul
              class="estrutura-menu estrutura-menu-slide"
              role="menu"
              aria-label={pt('Ações do slide', 'Slide actions')}
            >
              <li>
                <button type="button" role="menuitem" onclick={() => alternarOcultoDoSlide(slide)}>
                  <Icon name={slide.hidden ? 'eye' : 'eye-off'} /><span>
                    {slide.hidden
                      ? pt('Exibir na apresentação', 'Show in presentation')
                      : pt('Ocultar do deck', 'Hide from deck')}
                  </span>
                </button>
              </li>
              <li>
                <button type="button" role="menuitem" onclick={() => alternarMarcadoDoSlide(slide)}>
                  <Icon name="bookmark" /><span>
                    {slide.marked ? pt('Remover marcação', 'Remove mark') : pt('Marcar slide', 'Mark slide')}
                  </span>
                </button>
              </li>
              <li>
                <button type="button" role="menuitem" disabled={i === 0} onclick={() => alternarSubslideDoSlide(slide)}>
                  <Icon name="steps" /><span>
                    {slide.subslide
                      ? pt('Promover a slide principal', 'Promote to main slide')
                      : pt('Tornar sub-slide', 'Make sub-slide')}
                  </span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  role="menuitem"
                  disabled={slide.blocks.length < 2}
                  onclick={() => dividirOSlide(slide)}
                >
                  <Icon name="swap" /><span>{pt('Dividir slide', 'Split slide')}</span>
                </button>
              </li>
              <li>
                <button type="button" role="menuitem" onclick={() => abrirNotasDoSlide(slide)}>
                  <Icon name="notes" /><span>{pt('Notas do slide', 'Slide notes')}</span>
                </button>
              </li>
            </ul>
          {/if}
          <div class="filhos">
            <div>
              {#if aberto(slide) || assentando}
              {@const no = noCongelado ?? noDoSlide(slide, nomeDoTipo)}
              <ol
                class="estrutura-blocos"
                data-slide={slide.id}
                aria-label={t('structure.blocks', { index: i + 1 })}
                {@attach arrastarBlocos(slide.id)}
              >
                {#each no?.visiveis ?? [] as bloco, posicao (bloco.id)}
                  <li
                    data-bloco={bloco.id}
                    data-chave={chaveDoBloco(slide.id, bloco.id)}
                    class:destacado={destacado === chaveDoBloco(slide.id, bloco.id)}
                  >
                    <button
                      type="button"
                      class="estrutura-linha"
                      title={t('structure.dragMove')}
                      aria-pressed={editor.selectedBlock?.slideId === slide.id &&
                        editor.selectedBlock.blockId === bloco.id}
                      onclick={() => selecionarBloco(slide, bloco.id)}
                      onkeydown={(event) => teclaNoBloco(event, slide, bloco.id)}
                      onpointerenter={() => realcar(slide, bloco.id)}
                      onpointerleave={() => realcar(slide, null)}
                      onfocus={() => realcar(slide, bloco.id)}
                      onblur={() => realcar(slide, null)}
                    >
                      <span class="ord">{posicao + 1}</span>
                      <span class="rot"><b>{bloco.nome}</b> <span>{bloco.resumo}</span></span>
                    </button>
                    <div class="estrutura-acoes">
                      <button
                        type="button"
                        class="icon-control"
                        title={idioma.atual === 'pt-BR' ? 'Ferramentas do bloco' : 'Block tools'}
                        aria-label={`${idioma.atual === 'pt-BR' ? 'Ferramentas do bloco' : 'Block tools'} ${bloco.nome}`}
                        onclick={() => abrirEstudioDoBloco(slide.id, bloco.id)}
                      >
                        <Icon name="sliders" />
                      </button>
                      <button
                        type="button"
                        class="icon-control"
                        title={t('structure.insertAfter')}
                        aria-label={`${t('structure.insertAfter')} ${bloco.nome}`}
                        aria-expanded={menuAbertoEm(slide, bloco.id)}
                        onclick={() => abrirMenu(slide, bloco.id)}
                      >
                        <Icon name="plus" />
                      </button>
                      <button
                        type="button"
                        class="icon-control"
                        title={t('structure.duplicateBlock')}
                        aria-label={`${t('structure.duplicateBlock')} ${bloco.nome}`}
                        onclick={() => duplicarOBloco(slide, bloco.id)}
                      >
                        <Icon name="copy" />
                      </button>
                      <button
                        type="button"
                        class="icon-control"
                        title={t('structure.deleteBlock')}
                        aria-label={`${t('structure.deleteBlock')} ${bloco.nome}`}
                        onclick={() => pedirApagarBloco(slide, bloco.id)}
                      >
                        <Icon name="trash" />
                      </button>
                    </div>
                    {#if menuAbertoEm(slide, bloco.id)}{@render menuDeTipos(slide, bloco.id)}{/if}
                    {#if confirmar?.tipo === 'bloco' && confirmar.slide === slide.id && confirmar.bloco === bloco.id}{@render confirmacao(
                        confirmar,
                      )}{/if}
                  </li>
                {/each}
              </ol>
              {#if no?.ocultos.length}
                <p class="estrutura-ocultos-titulo">{t('structure.outsideGrid')}</p>
                <ul class="estrutura-ocultos">
                  {#each no.ocultos as bloco (bloco.id)}
                    <li class="estrutura-oculto" title={t('structure.gridHides')}>
                      <span class="ord" aria-hidden="true">·</span>
                      <span class="rot"><b>{bloco.nome}</b> <span>{bloco.resumo}</span></span>
                      <span class="estrutura-oculto-acoes">
                        <button
                          type="button"
                          class="icon-control"
                          title={pt('Enviar para novo slide', 'Send to a new slide')}
                          aria-label={pt(
                            `Enviar ${bloco.nome} para um slide novo`,
                            `Send ${bloco.nome} to a new slide`,
                          )}
                          onclick={() => enviarOcultoParaNovoSlide(slide, bloco.id)}
                        >
                          <Icon name="presentation-plus" />
                        </button>
                        <button
                          type="button"
                          class="icon-control"
                          title={pt('Reinserir na grade', 'Restore to the grid')}
                          aria-label={pt(`Reinserir ${bloco.nome} na grade`, `Restore ${bloco.nome} to the grid`)}
                          onclick={() => reinserirOcultoNaGrade(slide, bloco.id)}
                        >
                          <Icon name="grid" />
                        </button>
                      </span>
                    </li>
                  {/each}
                </ul>
              {/if}
              <div class="estrutura-rodape">
                <button
                  type="button"
                  class="estrutura-add"
                  aria-expanded={menuAbertoEm(slide, null)}
                  onclick={() => abrirMenu(slide, null)}
                >
                  <Icon name="plus" />
                  {t('structure.block')}
                </button>
                <button
                  type="button"
                  class="icon-control"
                  title={t('structure.duplicateSlide')}
                  aria-label={`${t('structure.duplicateSlide')} ${i + 1}`}
                  onclick={() => duplicarOSlide(slide)}
                >
                  <Icon name="copy" />
                </button>
                <button
                  type="button"
                  class="icon-control"
                  disabled={editor.slides.length <= 1}
                  title={t('structure.deleteSlide')}
                  aria-label={`${t('structure.deleteSlide')} ${i + 1}`}
                  onclick={() => pedirApagarSlide(slide)}
                >
                  <Icon name="trash" />
                </button>
              </div>
              {#if menuAbertoEm(slide, null)}{@render menuDeTipos(slide, null)}{/if}
              {#if confirmar?.tipo === 'slide' && confirmar.slide === slide.id}{@render confirmacao(confirmar)}{/if}
              {/if}
            </div>
          </div>
        </li>
      {/each}
    </ol>
  </div>
  {/if}
  {#each BORDAS_DO_PAINEL as borda (borda)}
    <button
      type="button"
      class={`janela-redimensionar borda-${borda}`}
      aria-label={`Redimensionar a estrutura ${NOME_DA_BORDA[borda]}`}
      title="Arraste para redimensionar"
      tabindex="-1"
      onpointerdown={(evento) => pegarPainel(evento, borda)}
      onpointermove={moverPainel}
      onpointerup={soltarPainel}
      onpointercancel={soltarPainel}
    ></button>
  {/each}
</aside>

<input
  bind:this={campoArquivo}
  type="file"
  accept={FORMATOS_ACEITOS}
  hidden
  onchange={() => {
    void arquivoEscolhido();
  }}
/>

{#if paleta}
  <div class="estrutura-paleta" bind:this={paletaElemento} role="menu" aria-label={t('structure.insert')}>
    <p class="estrutura-paleta-titulo"><Icon name="plus" />{t('structure.insert')}</p>
    <div class="estrutura-paleta-atalhos" role="group" aria-label={pt('Inserção rápida', 'Quick insert')}>
      {#each ATALHOS_DE_INSERCAO as tipo (tipo)}
        <button type="button" role="menuitem" data-atalho={tipo} onclick={() => criarBlocoPelaPaleta(tipo)}>
          <IconeBloco {tipo} /><span>{nomeDoTipo(tipo)}</span>
        </button>
      {/each}
    </div>
    {#if recentesVisiveis.length}
      <div class="estrutura-paleta-recentes" role="group" aria-label={pt('Usados recentemente', 'Recently used')}>
        <p>{pt('Usados recentemente', 'Recently used')}</p>
        <div>
          {#each recentesVisiveis as tipo (tipo)}
            <button type="button" role="menuitem" data-recente={tipo} onclick={() => criarBlocoPelaPaleta(tipo)}>
              <IconeBloco {tipo} /><span>{nomeDoTipo(tipo)}</span>
            </button>
          {/each}
        </div>
      </div>
    {/if}
    <ul>
      {@render entradasDeInsercao('paleta', criarBlocoPelaPaleta, {
        slideId: editor.slide.id,
        depois: paleta.depois,
        origem: 'paleta',
        vaga: paleta.vaga,
        direcao: paleta.direcao,
      })}
    </ul>
    {#if paleta.vaga !== undefined || paleta.direcao || paletaInline}
      <p class="estrutura-paleta-pe">
        {paleta.vaga !== undefined
          ? pt('O bloco entra na área vazia escolhida.', 'The block goes into the chosen empty area.')
          : paleta.direcao
            ? pt(
                'O bloco entra na borda indicada do bloco no slide, abrindo coluna ou linha.',
                'The block goes to the indicated edge of the block on the slide, opening a column or row.',
              )
            : idioma.atual === 'pt-BR'
              ? 'Insere depois do bloco indicado pela linha no slide.'
              : 'Inserts after the block indicated by the line on the slide.'}
      </p>
    {/if}
  </div>
{/if}
