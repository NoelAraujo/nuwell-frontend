<script lang="ts">
  /**
   * Um campo do Material do aluno, com a fórmula dentro do próprio texto. O modelo é sempre a
   * fonte (Markdown + LaTeX); o que aparece é desenhado a partir dela. Fórmula com o cursor
   * dentro mostra o LaTeX; ao sair, vira fórmula. Clicar nela abre o MathLive.
   */
  import { mount, onDestroy, tick, unmount, untrack } from 'svelte';
  import type { MacroLatex } from '../components/markdownComodidades';
  import Icon from '../components/Icon.svelte';
  import LatexMath from '../components/LatexMath.svelte';
  import MathEquationEditor from '../components/MathEquationEditor.svelte';
  import MathText from '../components/MathText.svelte';
  import { editor } from '../state/editor.svelte';
  import { idioma } from '../state/idioma.svelte';
  import { registrarCampo, type ApiCampo } from './camposAtivos';
  import {
    aplicarComando,
    aplicarTroca,
    apagarPar,
    detectarComando,
    enterNoTexto,
    envolver,
    proximaLacuna,
    sugerirComandos,
    teclaDePar,
    type GatilhoComando,
    type Troca,
  } from './escrita';
  import { formulaAberta, temNotacao, temNotacaoDeSlide } from './notacao';
  import FiguraMaterial from './FiguraMaterial.svelte';
  import { escreverFigura, nomeDeFigura, type FiguraMaterial as Figura } from './figuras';
  import { figuras, guardarImagem, imagemDe, novaFigura, TIPOS_DE_IMAGEM } from './figurasVivas.svelte';
  import CodigoMaterial from './CodigoMaterial.svelte';
  import TabelaMaterial from './TabelaMaterial.svelte';
  import { segmentarMaterial, type TrechoMaterial as Segmento } from './tabelasMaterial';
  import TextoMaterial from './TextoMaterial.svelte';
  import './campo-material.css';

  let {
    texto,
    onmudar,
    onkeydown,
    oncomando,
    modo = 'material',
    lista = false,
    placeholder = '',
    rotulo = placeholder,
    class: classe = '',
    ...resto
  }: {
    texto: string;
    onmudar: (texto: string, campo: ApiCampo, cursor?: number) => void;
    oncomando?: (e: KeyboardEvent) => boolean;
    onkeydown?: (e: KeyboardEvent, campo: ApiCampo) => void;
    /** `slide`: só o que o slide desenha (fórmulas e `\\textbf{}`), sem Markdown. */
    modo?: 'material' | 'slide';
    /** Cada linha é um item (lista do slide). */
    lista?: boolean;
    placeholder?: string;
    rotulo?: string;
    class?: string;
    [atributo: `data-${string}`]: string | number | boolean | undefined;
  } = $props();

  let campo: HTMLDivElement;
  let raiz: HTMLDivElement;
  let editando = $state(false);
  let gatilho = $state<GatilhoComando | null>(null);
  let indice = $state(0);
  let posicao = $state({ x: 0, y: 0 });
  let visual = $state<{ inicio: number; abre: number; fecha: number; latex: string; valor: string; indicePronto?: number } | null>(null);
  const idLista = $props.id();

  let valor = untrack(() => texto);
  let compondo = false;
  /** Fórmula mostrada como LaTeX por ter o cursor dentro. */
  let aberta = -1;
  let desenhados: Segmento[] = [];
  let formulasVivas: Array<{ chave: string; el: HTMLElement; props: Figura; app: ReturnType<typeof mount> }> = [];

  const pt = $derived(idioma.atual === 'pt-BR');
  const formatado = $derived(modo === 'slide' ? temNotacaoDeSlide(texto) : temNotacao(texto));
  let comEmbutido = $state(false);
  const pronto = $derived(formatado && (!editando || visual?.indicePronto !== undefined) && !comEmbutido);
  let embutidos: { el: HTMLElement; app: ReturnType<typeof mount> }[] = [];

  function atualizarEmbutido(el: HTMLElement, nova: string) {
    const i = desenhados.findIndex((s) => (s.tabela || s.codigo) && s.inicio === Number(el.dataset.inicio));
    const s = desenhados[i];
    if (!s || s.fonte !== el.dataset.fonte || valor.slice(s.inicio, s.fim) !== s.fonte) return;
    const delta = nova.length - s.fonte.length;
    valor = valor.slice(0, s.inicio) + nova + valor.slice(s.fim);
    s.fonte = nova;
    el.dataset.fonte = nova;
    s.fim += delta;
    for (const seguinte of desenhados.slice(i + 1)) {
      seguinte.inicio += delta;
      seguinte.fim += delta;
    }
    for (const outro of [...embutidos, ...formulasVivas]) {
      const inicio = Number(outro.el.dataset.inicio);
      if (inicio > s.inicio) outro.el.dataset.inicio = String(inicio + delta);
    }
    onmudar(valor, api, 0);
  }

  function montarEmbutido(s: Segmento) {
    const el = document.createElement('div');
    el.contentEditable = 'false';
    el.className = 'campo-embutido';
    el.dataset.fonte = s.fonte;
    const app = mount(s.codigo ? CodigoMaterial : TabelaMaterial, {
      target: el,
      props: {
        inicial: s.fonte,
        mudar: (nova: string) => atualizarEmbutido(el, nova),
        continuar: () => {
          const fim = Number(el.dataset.inicio) + (el.dataset.fonte?.length ?? 0);
          campo.focus({ preventScroll: true });
          if (!valor.slice(fim).startsWith('\n\n')) inserir(fim, fim, '\n\n');
          else api.focar(fim + 2);
        },
      },
    });
    return { el, app };
  }

  const falta = $derived(editando && !gatilho && formulaAberta(texto));
  /** `@` ou `\ref{` no texto: escolher uma figura pelo nome ou pela legenda. */
  let gatilhoFigura = $state<{ inicio: number; fim: number; filtro: string } | null>(null);
  interface Sugestao {
    id: string;
    glifo: string;
    codigo: string;
    descricao: string;
    usar: () => void;
  }
  const sugestoes = $derived.by((): Sugestao[] => {
    if (gatilhoFigura) {
      const g = gatilhoFigura;
      const termo = nomeDeFigura(g.filtro);
      return figuras.lista
        .filter((f) => !termo || f.nome.includes(termo) || nomeDeFigura(f.legenda).includes(termo))
        .slice(0, 8)
        .map((f) => ({
          id: f.nome,
          glifo: String(f.numero),
          codigo: `@fig:${f.nome}`,
          descricao: f.legenda,
          usar: () => {
            gatilhoFigura = null;
            inserir(g.inicio, g.fim, `@fig:${f.nome} `);
          },
        }));
    }
    return gatilho
      ? sugerirComandos(gatilho, modo === 'slide').map((m) => ({
          id: m.comando,
          glifo: m.glifo,
          codigo: `\\${m.comando.replace(/^begin/, '')}`,
          descricao: pt ? (m.descricao ?? '') : '',
          usar: () => escolher(m),
        }))
      : [];
  });

  // --- Fonte ↔ página ---------------------------------------------------------
  const fonteDe = (n: Node): string =>
    n instanceof HTMLElement && n.dataset.fonte !== undefined
      ? n.dataset.fonte
      : n.nodeType === Node.TEXT_NODE
        ? (n.textContent ?? '')
        : Array.from(n.childNodes, fonteDe).join('');

  function deslocamento(no: Node, i: number): number {
    const r = document.createRange();
    r.selectNodeContents(campo);
    r.setEnd(no, i);
    return Math.min(valor.length, fonteDe(r.cloneContents()).length);
  }
  let ultima = { inicio: 0, fim: 0 };
  function selecao(): { inicio: number; fim: number } {
    const s = window.getSelection();
    if (!s?.rangeCount || !campo.contains(s.anchorNode)) return ultima;
    const r = s.getRangeAt(0);
    return (ultima = {
      inicio: deslocamento(r.startContainer, r.startOffset),
      fim: deslocamento(r.endContainer, r.endOffset),
    });
  }
  function ponto(p: number): [Node, number] {
    let falta = p;
    const andar = (no: Node): [Node, number] | null => {
      for (const [i, filho] of Array.from(no.childNodes).entries()) {
        const tamanho = fonteDe(filho).length;
        const atomico = filho instanceof HTMLElement && filho.dataset.fonte !== undefined;
        if (falta < tamanho || (falta === tamanho && !atomico)) {
          if (filho.nodeType === Node.TEXT_NODE) return [filho, falta];
          if (atomico) return [no, i];
          return andar(filho);
        }
        falta -= tamanho;
      }
      return null;
    };
    return andar(campo) ?? [campo, campo.childNodes.length];
  }
  function selecionar(inicio: number, fim = inicio) {
    ultima = { inicio, fim };
    window.getSelection()?.setBaseAndExtent(...ponto(inicio), ...ponto(fim));
  }

  function desenhar(cursor: number | null) {
    const segmentos = segmentarMaterial(valor, modo === 'material');
    comEmbutido = segmentos.some((s) => s.tabela || s.codigo);
    const antigas = embutidos;
    embutidos = [];
    aberta = -1;
    const sobras = formulasVivas;
    formulasVivas = [];
    const filhos: Node[] = [];
    for (const s of segmentos) {
      if (s.tabela || s.codigo) {
        const indice = antigas.findIndex((t) => t.el.dataset.fonte === s.fonte);
        const viva = indice < 0 ? montarEmbutido(s) : antigas.splice(indice, 1)[0]!;
        viva.el.dataset.inicio = String(s.inicio);
        embutidos.push(viva);
        filhos.push(viva.el);
        continue;
      }
      const dentro = cursor !== null && s.formula && s.inicio < cursor && cursor < s.fim;
      if (s.figura || (s.formula && !dentro)) {
        // A figura é a mesma enquanto a imagem for a mesma: digitar a legenda não recarrega a foto.
        const chave = s.figura ? `figura:${s.figura.src}` : `${s.formula!.display}:${s.fonte}`;
        const i = sobras.findIndex((f) => f.chave === chave);
        let viva = i >= 0 ? sobras.splice(i, 1)[0]! : null;
        if (!viva) {
          const el = document.createElement('span');
          el.contentEditable = 'false';
          const props = $state({ ...(s.figura ?? { src: '', legenda: '', nome: '' }) });
          viva = {
            chave,
            el,
            props,
            app: s.figura
              ? mount(FiguraMaterial, { target: el, props })
              : mount(LatexMath, { target: el, props: { latex: s.formula!.latex, display: s.formula!.display } }),
          };
        }
        viva.el.className = ['campo-formula', s.formula?.display ? 'math-display' : '', ...s.classes].join(' ').trim();
        if (s.figura) Object.assign(viva.props, s.figura);
        viva.el.dataset.fonte = s.fonte;
        if (s.formula) viva.el.dataset.materialLatex = s.formula.latex;
        viva.el.dataset.inicio = String(s.inicio);
        formulasVivas.push(viva);
        filhos.push(viva.el);
        continue;
      }
      if (dentro) aberta = s.inicio;
      const classes = dentro ? [...s.classes, 'latex-aberto'] : s.classes;
      if (!classes.length) filhos.push(document.createTextNode(s.fonte));
      else {
        const el = document.createElement('span');
        el.className = classes.join(' ');
        if (classes.includes('prefixo-titulo')) {
          // O prefixo é uma unidade de formatação, sem posições entre os #.
          el.dataset.fonte = s.fonte;
          el.contentEditable = 'false';
          el.setAttribute('aria-hidden', 'true');
          el.textContent = '\u200b';
        } else el.textContent = s.fonte;
        filhos.push(el);
      }
    }
    // Quebra no fim (ou fórmula no fim) precisa de um lugar para o cursor.
    if (
      valor &&
      (valor.endsWith('\n') ||
        segmentos.at(-1)?.formula ||
        segmentos.at(-1)?.figura ||
        segmentos.at(-1)?.tabela ||
        segmentos.at(-1)?.codigo)
    ) {
      // Embaixo da figura sobra sempre uma linha, para clicar e continuar escrevendo.
      const fim = document.createElement(
        valor.endsWith('\n') || segmentos.at(-1)?.figura || segmentos.at(-1)?.tabela || segmentos.at(-1)?.codigo
          ? 'br'
          : 'span',
      );
      fim.dataset.fonte = '';
      filhos.push(fim);
    }
    campo.replaceChildren(...filhos);
    for (const t of antigas) void unmount(t.app);
    for (const f of sobras) void unmount(f.app);
    desenhados = segmentos;
  }

  const api: ApiCampo = {
    get valor() {
      return valor;
    },
    get inicio() {
      return selecao().inicio;
    },
    get fim() {
      return selecao().fim;
    },
    focar(p = valor.length, fim = p) {
      const tabela = embutidos.find(({ el }) => {
        const inicio = Number(el.dataset.inicio);
        return inicio < p && p < inicio + (el.dataset.fonte?.length ?? 0);
      });
      if (tabela) {
        void tick().then(() => tabela.el.querySelector<HTMLElement>('textarea, input')?.focus());
        return;
      }
      editando = true;
      campo.focus({ preventScroll: true });
      desenhar(p);
      selecionar(p, fim);
      selecaoDaBusca = p !== fim ? selecao() : undefined;
      if (selecaoDaBusca) barra = null;
      if (campo.hasAttribute('data-quick-slide')) {
        const r = window.getSelection()?.getRangeAt(0).getBoundingClientRect();
        const painel = campo.closest('.material-doc-scroll, .material-split-left');
        if (r?.height && painel) {
          const caixa = painel.getBoundingClientRect();
          if (r.bottom > caixa.bottom - 24) painel.scrollTop += r.bottom - caixa.bottom + 24;
          else if (r.top < caixa.top) painel.scrollTop += r.top - caixa.top - 24;
          return;
        }
      }
      campo.scrollIntoView({ block: 'nearest' });
    },
    limpar() {
      valor = '';
      desenhar(null);
    },
  };
  function iniciar(el: HTMLDivElement) {
    campo = el;
    registrarCampo(el, api);
    desenhar(null);
  }
  onDestroy(() => {
    for (const f of formulasVivas) void unmount(f.app);
    for (const t of embutidos) void unmount(t.app);
  });

  // Mudança de fora: desfazer, outra tela, colega.
  $effect(() => {
    const novo = texto;
    untrack(() => {
      if (novo === valor || compondo) return;
      const comFoco = document.activeElement === campo;
      let igual = 0;
      while (igual < novo.length && novo.at(-1 - igual) === valor.at(-1 - igual)) igual++;
      valor = novo;
      const p = novo.length - igual;
      desenhar(comFoco ? p : null);
      if (comFoco) selecionar(p);
    });
  });

  function trocar(t: Troca) {
    const novo = aplicarTroca(valor, t);
    const mudou = novo !== valor;
    valor = novo;
    desenhar(t.selInicio === t.selFim ? t.selInicio : null);
    selecionar(t.selInicio, t.selFim);
    if (mudou) onmudar(novo, api, t.selFim);
    atualizarGatilho();
  }
  const inserir = (inicio: number, fim: number, s: string) =>
    trocar({ inicio, fim, texto: s, selInicio: inicio + s.length, selFim: inicio + s.length });

  /** Texto encostado numa figura vai para a linha de cima ou de baixo: ela precisa da linha só para si. */
  function escreverEm(inicio: number, fim: number, s: string) {
    const depoisDela =
      desenhados.some((x) => (x.figura || x.tabela || x.codigo) && x.fim === inicio) && !s.startsWith('\n');
    const antesDela =
      desenhados.some((x) => (x.figura || x.tabela || x.codigo) && x.inicio === fim) && !s.endsWith('\n');
    const texto = (depoisDela ? '\n\n' : '') + s;
    const cursor = inicio + texto.length;
    trocar({ inicio, fim, texto: texto + (antesDela ? '\n\n' : ''), selInicio: cursor, selFim: cursor });
  }

  // --- Eventos ----------------------------------------------------------------
  function antesDeMudar(e: InputEvent) {
    if (e.target !== campo) return;
    // Acentos e IME: a página muda sozinha e a fonte é relida no fim da composição.
    if (compondo || e.isComposing || e.inputType === 'insertCompositionText') return;
    e.preventDefault();
    if (e.inputType === 'historyUndo') return void editor.desfazer();
    if (e.inputType === 'historyRedo') return void editor.refazer();
    if (e.inputType.startsWith('format')) return;
    let { inicio, fim } = selecao();
    const alvo = e.getTargetRanges()[0];
    if (alvo && inicio === fim) {
      inicio = deslocamento(alvo.startContainer, alvo.startOffset);
      fim = deslocamento(alvo.endContainer, alvo.endOffset);
    }
    if (e.inputType.startsWith('delete')) {
      if (inicio !== fim) inserir(inicio, fim, '');
      return;
    }
    const s =
      e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak'
        ? '\n'
        : (e.data ?? e.dataTransfer?.getData('text/plain') ?? '');
    if (s) escreverEm(inicio, fim, s.replace(/\r\n?/g, '\n'));
  }
  function fimDaComposicao() {
    compondo = false;
    const p = selecao().inicio;
    const novo = fonteDe(campo);
    const cursor = Math.min(novo.length, Math.max(p, deslocamentoCru()));
    if (novo === valor) return;
    valor = novo;
    desenhar(cursor);
    selecionar(cursor);
    onmudar(novo, api, cursor);
  }
  /** O cursor na página, sem o limite do valor antigo. */
  function deslocamentoCru(): number {
    const s = window.getSelection();
    if (!s?.focusNode || !campo.contains(s.focusNode)) return 0;
    const r = document.createRange();
    r.selectNodeContents(campo);
    r.setEnd(s.focusNode, s.focusOffset);
    return fonteDe(r.cloneContents()).length;
  }

  let selecaoDaBusca: ReturnType<typeof selecao> | undefined;
  let barra = $state<{ inicio: number; fim: number; x: number; y: number; abaixo: boolean } | null>(null);
  function atualizarBarra(inicio: number, fim: number) {
    const sel = window.getSelection();
    if (
      modo !== 'material' ||
      inicio === fim ||
      !sel?.rangeCount ||
      !campo.contains(sel.focusNode) ||
      !valor.slice(inicio, fim).trim() ||
      visual ||
      figura
    ) {
      barra = null;
      return;
    }
    const rect = sel.getRangeAt(0).getClientRects()[0];
    if (!rect) {
      barra = null;
      return;
    }
    const base = raiz.getBoundingClientRect();
    const limite = raiz.closest('.material-doc-scroll, .material-split-left')?.getBoundingClientRect().top ?? 0;
    const abaixo = rect.top - limite < 52;
    barra = {
      inicio,
      fim,
      x: rect.left + rect.width / 2 - base.left,
      y: (abaixo ? rect.bottom + 6 : rect.top - 6) - base.top,
      abaixo,
    };
  }

  function formatar(marca: string) {
    if (!barra) return;
    const { inicio, fim } = barra;
    campo.focus({ preventScroll: true });
    if (marca === '##') {
      const de = valor.lastIndexOf('\n', inicio - 1) + 1;
      const linhas = valor.slice(de, fim).split('\n');
      const tirar = linhas.every((l) => !l.trim() || l.startsWith('## '));
      const texto = linhas
        .map((l) => (!l.trim() ? l : tirar ? l.slice(3) : '## ' + l.replace(/^#{1,6} /, '')))
        .join('\n');
      trocar({ inicio: de, fim, texto, selInicio: de, selFim: de + texto.length });
    } else {
      const trecho = valor.slice(inicio, fim);
      const de = inicio + trecho.length - trecho.trimStart().length;
      const ate = inicio + trecho.trimEnd().length;
      if (marca === '$' && trecho.trim().startsWith('$') && trecho.trim().endsWith('$')) {
        const formula = desenhados.find((s) => s.formula && s.inicio === de && s.fim === ate);
        if (formula) {
          barra = null;
          abrirVisual(formula);
          return;
        }
      }
      if (trecho.trim().includes('\n')) {
        const texto = valor
          .slice(de, ate)
          .split('\n')
          .map((l) => (l.trim() ? l.replace(/^(\s*)(.*?)(\s*)$/, (_, a, b, c) => a + marca + b + marca + c) : l))
          .join('\n');
        trocar({ inicio: de, fim: ate, texto, selInicio: de, selFim: de + texto.length });
      } else {
        const mudanca = envolver(valor, de, ate, marca);
        if (marca === '$') mudanca.selInicio = mudanca.selFim = mudanca.inicio + mudanca.texto.length;
        trocar(mudanca);
      }
    }
    barra = null;
    moverSelecao();
  }

  function moverSelecao() {
    if (!editando || compondo || document.activeElement !== campo) return;
    const { inicio, fim } = selecao();
    if (selecaoDaBusca?.inicio === inicio && selecaoDaBusca.fim === fim) return;
    selecaoDaBusca = undefined;
    atualizarBarra(inicio, fim);
    if (inicio === fim) {
      const dentro = desenhados.find((s) => s.formula && s.inicio < inicio && inicio < s.fim)?.inicio ?? -1;
      if (dentro !== aberta) {
        desenhar(inicio);
        selecionar(inicio);
      }
    }
    atualizarGatilho();
  }

  function atualizarGatilho() {
    const { inicio, fim } = selecao();
    const ref =
      modo === 'material' && inicio === fim
        ? /(?:(?<![\p{L}\d])@(?:fig:?)?|\\ref\{(?:fig:)?)([\p{L}\d_-]*)$/u.exec(valor.slice(0, inicio))
        : null;
    if (ref && figuras.lista.length) {
      const fecha = ref[0].startsWith('\\') && valor[inicio] === '}' ? 1 : 0;
      if (gatilhoFigura?.inicio !== ref.index || gatilhoFigura.filtro !== ref[1]) indice = 0;
      gatilhoFigura = { inicio: ref.index, fim: inicio + fecha, filtro: ref[1]! };
      gatilho = null;
      return posicionar(ref.index);
    }
    gatilhoFigura = null;
    const g = inicio === fim ? detectarComando(valor, inicio) : null;
    if (g?.inicio === gatilho?.inicio && g?.filtro === gatilho?.filtro) return;
    indice = 0;
    gatilho = g;
    if (g) posicionar(g.inicio);
  }
  function posicionar(p: number) {
    const r = document.createRange();
    r.setStart(...ponto(p));
    const caixa = r.getBoundingClientRect();
    const base = raiz.getBoundingClientRect();
    posicao = {
      x: Math.max(0, Math.min(caixa.left - base.left, raiz.clientWidth - 280)),
      y: caixa.bottom - base.top + 6,
    };
    void tick().then(() => raiz?.querySelector('.campo-material-sugestoes')?.scrollIntoView({ block: 'nearest' }));
  }
  function escolher(macro: MacroLatex | undefined) {
    if (!gatilho || !macro) return;
    trocar(aplicarComando(gatilho, macro));
    gatilho = null;
  }

  function aoTeclar(e: KeyboardEvent) {
    if (e.target !== campo) return;
    if (e.isComposing || compondo || oncomando?.(e)) return;
    const { inicio: ini, fim } = selecao();
    const parar = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    const usar = (t: Troca | null) => {
      if (!t) return false;
      parar();
      trocar(t);
      return true;
    };
    const irPara = (p: number) => {
      parar();
      desenhar(p);
      selecionar(p);
    };

    if (sugestoes.length) {
      const passo = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (passo) {
        parar();
        indice = (indice + passo + sugestoes.length) % sugestoes.length;
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        parar();
        return sugestoes[indice]?.usar();
      }
      if (e.key === 'Escape') {
        parar();
        gatilho = gatilhoFigura = null;
        return;
      }
    }

    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const tecla = e.key.toLowerCase();
      const md = modo === 'material';
      if (tecla === 'a' && campo.hasAttribute('data-quick-slide')) {
        parar();
        selecionar(0, valor.length);
        return;
      }
      if (tecla === 'z' || tecla === 'y') {
        parar();
        if (tecla === 'y' || e.shiftKey) editor.refazer();
        else editor.desfazer();
        return;
      }
      if (tecla === 'b') return void usar(envolver(valor, ini, fim, md ? '**' : '\\textbf{', md ? '**' : '}'));
      if (tecla === 'i') return void usar(envolver(valor, ini, fim, md ? '*' : '\\emph{', md ? '*' : '}'));
      if (tecla === 'm') return void usar(envolver(valor, ini, fim, e.shiftKey ? '$$' : '$'));
    } else if (!e.altKey) {
      if (e.key.length === 1 && usar(teclaDePar(valor, ini, fim, e.key))) return;
      if (ini === fim && !e.shiftKey) {
        if (e.key === 'Backspace' || e.key === 'Enter') {
          const prefixo = desenhados.find(
            (s) => s.classes.includes('prefixo-titulo') && ini >= s.inicio && ini <= s.fim,
          );
          if (prefixo && (e.key === 'Backspace' || prefixo.fim === valor.length || valor[prefixo.fim] === '\n')) {
            parar();
            return inserir(prefixo.inicio, prefixo.fim, '');
          }
        }
        // Encostar numa fórmula pelo teclado entra nela, em vez de pular ou apagar inteira.
        const antes = desenhados.find((s) => s.formula && s.fim === ini && s.inicio !== aberta);
        const depois = desenhados.find((s) => s.formula && s.inicio === ini);
        if ((e.key === 'ArrowLeft' || e.key === 'Backspace') && antes)
          return irPara(
            antes.inicio + antes.formula!.abre + antes.formula!.latex.length - (antes.formula!.abre ? 0 : 1),
          );
        if ((e.key === 'ArrowRight' || e.key === 'Delete') && depois) return irPara(ini + (depois.formula!.abre || 1));
        const figuraAoLado = desenhados.find(
          (s) => s.figura && ((e.key === 'Backspace' && s.fim === ini) || (e.key === 'Delete' && s.inicio === ini)),
        );
        if (figuraAoLado) {
          parar();
          return apagarFigura(figuraAoLado);
        }
        if (e.key === 'Backspace' && usar(apagarPar(valor, ini))) return;
      }
      if (e.key === 'Tab' && !e.shiftKey && usar(proximaLacuna(valor, fim))) return;
      if (e.key === 'Enter' && !e.shiftKey && modo === 'material' && ini === fim && usar(enterNoTexto(valor, ini)))
        return;
    }
    onkeydown?.(e, api);
    if (e.key === 'Escape' && !e.defaultPrevented) {
      parar();
      campo.blur();
      encerrar();
    }
  }

  // --- Clique -----------------------------------------------------------------
  function abrirVisual(s: Segmento, indicePronto?: number) {
    const { abre, latex } = s.formula!;
    visual = { indicePronto, inicio: s.inicio, abre, fecha: s.fonte.length - abre - latex.length, latex, valor: latex };
    gatilho = null;
  }
  function mudarVisual(latex: string) {
    if (!visual || latex === visual.valor) return;
    const i = visual.inicio + visual.abre;
    // O texto mudou por baixo (desfazer, colega): não escreve por cima.
    if (valor.slice(i, i + visual.valor.length) !== visual.valor) {
      visual = null;
      return;
    }
    valor = valor.slice(0, i) + latex + valor.slice(i + visual.valor.length);
    visual.valor = latex;
    desenhar(null);
    onmudar(valor, api);
  }
  async function fecharVisual() {
    if (!visual) return;
    // O MathLive entrega as últimas teclas com atraso; quem digita e aperta Enter não pode perdê-las.
    await new Promise((pronto) => setTimeout(pronto, 40));
    const campoVisual = raiz.querySelector<HTMLElement & { value: string }>('math-field');
    if (campoVisual) mudarVisual(campoVisual.value);
    if (!visual) return;
    const { inicio, abre, fecha, valor: latex } = visual;
    let p = inicio + abre + latex.length + fecha;
    if (!latex.trim()) {
      valor = valor.slice(0, inicio) + valor.slice(p);
      p = inicio;
      onmudar(valor, api);
    }
    if (visual.indicePronto !== undefined) {
      encerrar();
      return;
    }
    // O foco sai do MathLive antes de ele sair da página: o `blur` dele ainda grava estado.
    api.focar(p);
    await tick();
    visual = null;
  }
  function teclaVisual(e: KeyboardEvent) {
    if (e.key !== 'Escape' && e.key !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    void fecharVisual();
  }

  /** O ponto clicado no texto pronto, de volta na fonte. */
  function pontoNaFonte(e: PointerEvent): number {
    const r = document.caretRangeFromPoint?.(e.clientX, e.clientY);
    const trecho = r?.startContainer.nodeType === Node.TEXT_NODE ? (r.startContainer.textContent ?? '') : '';
    const i = trecho.trim() ? valor.indexOf(trecho) : -1;
    return r && i >= 0 ? i + r.startOffset : valor.length;
  }
  async function clicarPronto(e: PointerEvent) {
    const alvo = e.target as Element;
    if (e.button !== 0 || alvo.closest('a')) return;
    e.preventDefault();
    const imagem = alvo.closest('.figura-material');
    if (imagem) {
      const todas = Array.from((e.currentTarget as Element).querySelectorAll('.figura-material'));
      const s = desenhados.filter((x) => x.figura)[todas.indexOf(imagem)];
      if (s) return void abrirFigura(s);
    }
    const formula = alvo.closest('[data-equacao-latex]');
    if (formula) {
      const todas = Array.from((e.currentTarget as Element).querySelectorAll('[data-equacao-latex]'));
      const s = desenhados.filter((x) => x.formula)[todas.indexOf(formula)];
      if (s) {
        editando = true;
        abrirVisual(s, todas.indexOf(formula));
        return;
      }
    }
    const p = pontoNaFonte(e);
    editando = true;
    await tick();
    api.focar(p);
  }
  /** A figura reserva espaço. O editor de fórmulas flutua na camada superior do navegador. */
  function ancorar(painel: HTMLElement, alvo: { inicio: number; abrirEspaco: boolean; indicePronto?: number; latex?: string }) {
    let atual = alvo;
    let ancora: HTMLElement | undefined;
    const coluna = raiz.closest<HTMLElement>('.material-split-left, .material-recurso, .material-doc-scroll');
    const posicionarPainel = () => {
      const nova = atual.indicePronto === undefined
        ? campo.querySelector<HTMLElement>(`.campo-formula[data-inicio="${atual.inicio}"]`)
        : raiz.querySelectorAll<HTMLElement>('.campo-material-pronto [data-equacao-latex]')[atual.indicePronto];
      if (!nova) return;
      if (atual.abrirEspaco) {
        if (ancora && ancora !== nova) ancora.style.marginBottom = '';
        ancora = nova;
        painel.style.top = `${nova.getBoundingClientRect().bottom - raiz.getBoundingClientRect().top + 8}px`;
        nova.style.marginBottom = `${painel.offsetHeight + 20}px`;
        return;
      }
      // A linha de uma equação em destaque ocupa a coluna inteira. Só a expressão mede o conteúdo.
      const formula = nova.querySelector<HTMLElement>('.latex-math') ?? nova;
      if (ancora !== formula) {
        if (ancora) observador.unobserve(ancora);
        ancora = formula;
        observador.observe(formula);
      }
      const caixa = formula.getBoundingClientRect();
      const limites = coluna?.getBoundingClientRect();
      const esquerda = Math.max(0, limites?.left ?? 0) + 12;
      const direita = Math.min(window.innerWidth, limites?.right ?? window.innerWidth) - 12;
      // Reserva para teclado, menu, cursor e margens. O rodapé trunca o LaTeX longo.
      const largura = Math.min(direita - esquerda, Math.max(300, Math.ceil(caixa.width) + 144));
      const centro = caixa.left + caixa.width / 2;
      painel.style.width = `${largura}px`;
      painel.style.left = `${Math.max(esquerda, Math.min(centro - largura / 2, direita - largura))}px`;
      const altura = painel.offsetHeight;
      const acima = caixa.top - altura - 8;
      const abaixo = caixa.bottom + 8;
      const topo = acima >= (limites?.top ?? 0) + 8 ? acima : abaixo;
      painel.style.top = `${Math.max(12, Math.min(topo, window.innerHeight - altura - 12))}px`;
    };
    const observador = new ResizeObserver(posicionarPainel);
    observador.observe(painel);
    observador.observe(raiz);
    if (!atual.abrirEspaco) {
      painel.showPopover();
      window.addEventListener('scroll', posicionarPainel, true);
      window.addEventListener('resize', posicionarPainel);
    }
    posicionarPainel();
    return {
      update(novo: typeof alvo) {
        atual = novo;
        posicionarPainel();
      },
      destroy() {
        observador.disconnect();
        window.removeEventListener('scroll', posicionarPainel, true);
        window.removeEventListener('resize', posicionarPainel);
        if (atual.abrirEspaco && ancora) ancora.style.marginBottom = '';
      },
    };
  }

  // --- Figuras ----------------------------------------------------------------
  let figura = $state<(Figura & { inicio: number; fonte: string }) | null>(null);
  let painelFigura = $state<HTMLDivElement>();
  let nomeDigitado = $state('');
  const nomeOriginal = $derived(figura?.nome ?? '');
  const nomeNovo = $derived(nomeDeFigura(nomeDigitado));
  const nomeRepetido = $derived(
    Boolean(figura) && nomeNovo !== nomeOriginal && figuras.lista.some((f) => f.nome === nomeNovo),
  );
  async function abrirFigura(s: Segmento) {
    editando = true;
    visual = null;
    gatilho = gatilhoFigura = null;
    figura = { ...s.figura!, inicio: s.inicio, fonte: s.fonte };
    nomeDigitado = s.figura!.nome;
    await tick();
    painelFigura?.querySelector<HTMLElement>('textarea, input')?.focus();
    painelFigura?.scrollIntoView({ block: 'nearest' });
  }
  function mudarFigura(patch: Partial<Figura>) {
    if (!figura) return;
    const { inicio, fonte } = figura;
    // O texto mudou por baixo (desfazer, colega): não escreve por cima.
    if (valor.slice(inicio, inicio + fonte.length) !== fonte) {
      figura = null;
      return;
    }
    const nova = { legenda: figura.legenda, src: figura.src, nome: figura.nome, ...patch };
    const linha = escreverFigura(nova);
    valor = valor.slice(0, inicio) + linha + valor.slice(inicio + fonte.length);
    figura = { ...nova, inicio, fonte: linha };
    desenhar(null);
    onmudar(valor, api);
  }
  function gravarNome() {
    if (!figura || nomeRepetido || nomeNovo === figura.nome) return;
    const antigo = figura.nome;
    mudarFigura({ nome: nomeNovo });
    // Quem já citava a figura continua citando.
    if (antigo && nomeNovo) editor.renomearFiguraMaterial(antigo, nomeNovo);
  }
  /** Tira a figura e a linha em branco que sobraria no lugar. */
  function apagarFigura({ inicio, fim }: { inicio: number; fim: number }) {
    const sobra = /^\n{1,2}/.exec(valor.slice(fim))?.[0].length ?? 0;
    const antes = sobra ? 0 : (/\n{1,2}$/.exec(valor.slice(0, inicio))?.[0].length ?? 0);
    campo.focus({ preventScroll: true });
    editor.separarDigitacaoMaterial();
    inserir(inicio - antes, fim + sobra, '');
    editor.separarDigitacaoMaterial();
  }
  async function excluirFigura() {
    if (!figura) return;
    const { inicio, fonte } = figura;
    figura = null;
    await tick();
    if (valor.slice(inicio, inicio + fonte.length) === fonte) apagarFigura({ inicio, fim: inicio + fonte.length });
  }
  async function trocarImagem(e: Event) {
    const entrada = e.currentTarget as HTMLInputElement;
    const arquivo = entrada.files?.[0];
    entrada.value = '';
    const src = arquivo && (await guardarImagem(arquivo));
    if (src) mudarFigura({ src });
  }
  async function fecharFigura() {
    if (!figura) return;
    gravarNome();
    const p = figura.inicio + figura.fonte.length;
    api.focar(p);
    await tick();
    figura = null;
  }
  function teclaFigura(e: KeyboardEvent) {
    e.stopPropagation();
    const noNome = (e.target as HTMLElement).dataset.nomeFigura !== undefined;
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT')) {
      e.preventDefault();
      if (noNome && nomeRepetido && e.key === 'Enter') return;
      void fecharFigura();
    }
  }
  /** Colar ou soltar uma imagem põe a figura numa linha própria e já pede a legenda. */
  async function receberImagem(e: ClipboardEvent | DragEvent, dados: DataTransfer | null) {
    if (e.target instanceof Element && e.target.closest('.campo-embutido')) return;
    const arquivo = modo === 'material' ? imagemDe(dados) : undefined;
    if (!arquivo) return;
    e.preventDefault();
    e.stopPropagation();
    const linha = await novaFigura(arquivo);
    if (!linha) return;
    const { inicio, fim } = editando ? selecao() : { inicio: valor.length, fim: valor.length };
    const antes = inicio > 0 && valor[inicio - 1] !== '\n' ? '\n\n' : '';
    const depois = fim < valor.length && valor[fim] !== '\n' ? '\n\n' : '';
    const comeco = inicio + antes.length;
    const eraVazio = !valor;
    editando = true;
    inserir(inicio, fim, antes + linha + depois);
    // A linha rápida do fim vira uma nota nova: quem abre a legenda é o campo dela.
    if (eraVazio) return void editor.pedirLegenda(linha);
    const s = desenhados.find((x) => (x.figura || x.tabela || x.codigo) && x.inicio === comeco);
    if (s) await abrirFigura(s);
  }
  $effect(() => {
    const pedida = editor.legendaPedida;
    if (!pedida || modo !== 'material' || !texto.includes(pedida)) return;
    untrack(() => {
      const s = desenhados.find((x) => (x.figura || x.tabela || x.codigo) && x.fonte === pedida);
      if (!s) return;
      editor.pedirLegenda('');
      void abrirFigura(s);
    });
  });

  function clicarCampo(e: PointerEvent) {
    selecaoDaBusca = undefined;
    const el = (e.target as Element).closest<HTMLElement>('.campo-formula');
    if (!el || e.button !== 0) return;
    e.preventDefault();
    const s = desenhados.find((x) => (x.formula || x.figura) && x.inicio === Number(el.dataset.inicio));
    if (s?.figura) void abrirFigura(s);
    else if (s) abrirVisual(s);
  }

  function aoEntrar(e: FocusEvent) {
    if (e.target !== campo) barra = null;
    editando = true;
  }
  function recuperarFoco(e: FocusEvent) {
    if (e.target !== campo) return;
    if (e.target !== campo || e.relatedTarget || !editando || visual || figura) return;
    const { inicio, fim } = selecao();
    requestAnimationFrame(() => {
      if (!editando || visual || figura || !campo.isConnected || !document.hasFocus()) return;
      if (document.activeElement !== document.body) return;
      campo.focus({ preventScroll: true });
      selecionar(Math.min(inicio, valor.length), Math.min(fim, valor.length));
    });
  }

  function encerrar() {
    selecaoDaBusca = undefined;
    if (!editando) return;
    gatilho = gatilhoFigura = null;
    if (figura) gravarNome();
    visual = null;
    figura = null;
    editando = false;
    barra = null;
    if (aberta !== -1) desenhar(null);
  }

  // Um blur transitório (janela, teclado virtual ou redesenho) não encerra a escrita.
  $effect(() => {
    if (!editando) return;
    function sairSeExterno(e: Event) {
      const alvo = e.target;
      if (!(alvo instanceof Element) || raiz.contains(alvo)) return;
      if (alvo.closest('.material-slash-menu, math-virtual-keyboard, .ML__keyboard, .ML__menu')) return;
      encerrar();
    }
    document.addEventListener('pointerdown', sairSeExterno, true);
    document.addEventListener('focusin', sairSeExterno, true);
    return () => {
      document.removeEventListener('pointerdown', sairSeExterno, true);
      document.removeEventListener('focusin', sairSeExterno, true);
    };
  });
  function copiar(e: ClipboardEvent) {
    if (e.target !== campo) return;
    const { inicio, fim } = selecao();
    if (inicio === fim) return;
    e.preventDefault();
    e.clipboardData?.setData('text/plain', valor.slice(inicio, fim));
    if (e.type === 'cut') inserir(inicio, fim, '');
  }
</script>

<svelte:document onselectionchange={moverSelecao} />

<div
  class="campo-material"
  class:is-slide={modo === 'slide'}
  class:is-pronto={pronto}
  class:com-embutido={comEmbutido}
  bind:this={raiz}
  onfocusin={aoEntrar}
  onfocusout={recuperarFoco}
  ondropcapture={(e) => void receberImagem(e, e.dataTransfer)}
  role="presentation"
>
  <div
    {...resto}
    class="campo-material-fonte {classe}"
    use:iniciar
    data-campo-material
    data-placeholder={placeholder}
    contenteditable="true"
    role="textbox"
    tabindex="0"
    aria-multiline="true"
    aria-label={rotulo}
    aria-controls={sugestoes.length ? idLista : undefined}
    aria-activedescendant={sugestoes.length ? `${idLista}-${indice}` : undefined}
    onbeforeinput={antesDeMudar}
    oncompositionstart={(e) => {
      if (e.target === campo) compondo = true;
    }}
    oncompositionend={(e) => {
      if (e.target === campo) fimDaComposicao();
    }}
    onkeydown={aoTeclar}
    onpointerdown={clicarCampo}
    oncopy={copiar}
    oncut={copiar}
    onpaste={(e) => void receberImagem(e, e.clipboardData)}
  ></div>

  {#if barra && editando && !visual && !figura}
    <div
      class="material-formatar"
      role="group"
      aria-label={pt ? 'Formatar seleção' : 'Format selection'}
      class:abaixo={barra.abaixo}
      style:--centro={barra.x + 'px'}
      style:top={barra.y + 'px'}
    >
      {#each [['**', pt ? 'Negrito' : 'Bold', 'B'], ['*', pt ? 'Itálico' : 'Italic', 'I'], ['==', pt ? 'Destaque' : 'Highlight', 'A'], ['##', pt ? 'Título' : 'Heading', 'H'], ['$', pt ? 'Fórmula' : 'Formula', 'ƒ𝑥']] as item (item[0])}
        <button
          type="button"
          title={item[1]}
          aria-label={item[1]}
          data-formatar={item[0]}
          onpointerdown={(e) => e.preventDefault()}
          onclick={() => formatar(item[0]!)}
        >
          {item[2]}
        </button>
      {/each}
    </div>
  {/if}
  {#if pronto}
    <!-- Atalho de mouse: pelo teclado o próprio campo recebe o foco. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="campo-material-pronto {classe}" onpointerdown={(e) => void clicarPronto(e)}>
      {#if modo === 'material'}
        <TextoMaterial {texto} />
      {:else if lista}
        <ul>
          {#each texto.split('\n') as item, i (i)}<li><MathText text={item} /></li>{/each}
        </ul>
      {:else}
        <MathText text={texto} preserveLineBreaks />
      {/if}
    </div>
  {/if}

  {#if visual}
    <div
      class="campo-material-visual material-math-editor"
      popover="manual"
      use:ancorar={{ inicio: visual.inicio, abrirEspaco: false, indicePronto: visual.indicePronto, latex: visual.valor }}
      role="group"
      aria-label={pt ? 'Editar fórmula' : 'Edit formula'}
    >
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div onkeydowncapture={teclaVisual}>
        <MathEquationEditor value={visual.latex} label={pt ? 'Fórmula' : 'Formula'} oninput={mudarVisual} focar />
      </div>
      <div class="campo-material-visual-pe">
        <code>{visual.valor}</code>
        <button type="button" onclick={() => void fecharVisual()}>{pt ? 'Concluir' : 'Done'}</button>
      </div>
    </div>
  {/if}

  {#if figura}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="campo-material-visual campo-material-figura"
      bind:this={painelFigura}
      use:ancorar={{ inicio: figura.inicio, abrirEspaco: true }}
      onkeydown={teclaFigura}
    >
      <label>
        <span>{pt ? 'Legenda' : 'Caption'}</span>
        <input
          value={figura.legenda}
          placeholder={pt ? 'O que a figura mostra; aceita $x^2$' : 'What the figure shows; $x^2$ works'}
          oninput={(e) => mudarFigura({ legenda: e.currentTarget.value })}
        />
      </label>
      <label>
        <span>{pt ? 'Nome para citar' : 'Label'}</span>
        <input
          data-nome-figura
          spellcheck="false"
          bind:value={nomeDigitado}
          aria-invalid={nomeRepetido}
          placeholder="plano-inclinado"
          onblur={gravarNome}
        />
      </label>
      <div class="campo-material-visual-pe">
        {#if nomeRepetido}
          <span role="alert">{pt ? 'Outra figura já tem esse nome' : 'Another figure has this label'}</span>
        {:else}
          <code>{nomeNovo ? `@fig:${nomeNovo}` : pt ? 'sem nome, sem número' : 'no label, no number'}</code>
        {/if}
        <label class="campo-material-trocar">
          {pt ? 'Trocar imagem' : 'Replace image'}
          <input type="file" class="visually-hidden" accept={TIPOS_DE_IMAGEM} onchange={trocarImagem} />
        </label>
        <button type="button" class="campo-material-excluir" onclick={() => void excluirFigura()}>
          <Icon name="trash" />{pt ? 'Excluir' : 'Delete'}
        </button>
        <button type="button" onclick={() => void fecharFigura()}>{pt ? 'Concluir' : 'Done'}</button>
      </div>
    </div>
  {/if}

  {#if falta}
    <p class="campo-material-aviso" role="status">
      {pt ? 'Fórmula aberta: falta fechar com $ ou \\end{…}' : 'Open formula: close it with $ or \\end{…}'}
    </p>
  {/if}

  {#if sugestoes.length}
    <div
      class="campo-material-sugestoes"
      id={idLista}
      role="listbox"
      aria-label={pt ? 'Sugestões' : 'Suggestions'}
      style:left={`${posicao.x}px`}
      style:top={`${posicao.y}px`}
    >
      {#each sugestoes as s, i (s.id)}
        <div
          id={`${idLista}-${i}`}
          role="option"
          tabindex="-1"
          aria-selected={i === indice}
          class:is-ativo={i === indice}
          onpointerdown={(e) => {
            e.preventDefault();
            s.usar();
          }}
        >
          <span class="campo-material-glifo" aria-hidden="true">{s.glifo}</span>
          <code>{s.codigo}</code>
          {#if s.descricao}<small>{s.descricao}</small>{/if}
        </div>
      {/each}
    </div>
  {/if}
</div>
