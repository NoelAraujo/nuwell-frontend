<script lang="ts">
  import { tick, untrack } from 'svelte';
  import ColorControl from '../../components/ColorControl.svelte';
  import Icon from '../../components/Icon.svelte';
  import MathText from '../../components/MathText.svelte';
  import { painelAnotacoes } from './painelAnotacoes';
  import { comPreviaDeMarca } from '../../math/annotations/preview';
  import { accent as corDestaque } from '../cores';
  import { sessaoEstudio } from '../sessao.svelte';
  import { equationLatex } from '../../math/equationLatex';
  import { equationFormatting } from '../../math/equationFormatting';
  import {
    analisarEstruturaEquacao,
    offsetUnicodeParaUtf16,
    offsetUtf16ParaUnicode,
  } from '../../math/annotations/structure';
  import {
    codificarIdAnotacao,
    geometriaAlvos,
    geometriaNos,
    renderizarEquacaoAnotada,
  } from '../../math/annotations/render';
  import { medirNotas, observarGeometria, prepararPreviasNotas, type PreviaNota } from '../../math/annotations/measure';
  import { decorarMarcas } from '../../math/annotations/marks';
  import { alvosReferenciados } from '../../math/annotations/references';
  import { projetarChave, projetarSeta } from '../../math/annotations/decoration';
  import { criarDocumentoAnotacoes, LIMITES_ANOTACOES } from '../../math/annotations/document';
  import {
    posicionarAnotacoes,
    moverAnotacao,
    organizarAnotacoes,
    rotasAnotacoes,
    criarContextoRotas,
  } from '../../math/annotations/layout';
  import type { DocumentoAnotacoesEquacao, EstiloAnotacoes, SeletorEquacao } from '../../math/annotations/types';
  import type { BlockData } from '../../types';
  import 'katex/dist/katex.min.css';
  import './anotacoes.css';
  import './equacao.css';

  type Props = {
    latex?: string;
    anotacoes?: DocumentoAnotacoesEquacao | null;
    onchange?: (value: DocumentoAnotacoesEquacao) => void;
  };
  let { latex: latexProp, anotacoes: anotacoesProp, onchange }: Props = $props();
  const dados = $derived(
    sessaoEstudio.rascunho?.type === 'equacao' ? (sessaoEstudio.rascunho.data as BlockData['equacao']) : null,
  );
  const aparencia = $derived(sessaoEstudio.rascunho?.aparencia);
  const formato = $derived(equationFormatting(dados, aparencia));
  const latexAtual = $derived(latexProp ?? (dados ? (dados.latex ?? equationLatex(dados)) : ''));
  const fonte = $derived(latexAtual);
  const estrutura = $derived(analisarEstruturaEquacao(fonte));
  let documento = $state<DocumentoAnotacoesEquacao>(
    untrack(() => anotacoesProp ?? dados?.anotacoesEquacao ?? criarDocumentoAnotacoes()),
  );
  const instanceId = $props.id();
  const markerId = `${instanceId}-eq-arrow`;
  let medidas = $state<ReturnType<typeof medirNotas>>({});
  let previas = $state<Record<string, PreviaNota>>({});
  let source = $state<HTMLTextAreaElement>();
  let layout = $state<HTMLDivElement>();
  let inicio = $state(0);
  let fim = $state(0);
  let selecaoFonteCortada = $state(false);
  let titulo = $state('');
  let texto = $state('');
  let cor = $state(untrack(corDestaque));
  let tituloInput = $state<HTMLInputElement>();
  let textoInput = $state<HTMLTextAreaElement>();
  let salvarTituloInput = $state<HTMLInputElement>();
  let editTrigger = $state<HTMLButtonElement>();
  let tentouAdicionar = $state(false);
  let tentouSalvar = $state(false);
  let estilo = $derived(documento.estilo);
  let dims = $state({ width: 1, height: 1 });
  let boxes = $state<Record<string, { x: number; y: number; largura: number; altura: number }>>({});
  let nodeBoxes = $state<Record<string, { x: number; y: number; largura: number; altura: number }>>({});
  const ferramentas = [
    { tipo: 'comentario', nome: 'Comentário', icone: 'notes' },
    { tipo: 'cor', nome: 'Destaque', icone: 'highlight' },
    { tipo: 'seta', nome: 'Seta', icone: 'arrow-up' },
    { tipo: 'chave', nome: 'Chave', icone: 'brace' },
    { tipo: 'rotulo', nome: 'Rótulo', icone: 'bookmark' },
  ] as const;
  let ferramenta = $state<(typeof ferramentas)[number]['tipo']>('comentario');
  const marcaTipo = $derived(ferramenta === 'comentario' ? 'cor' : ferramenta);
  const nomeMarca = $derived(ferramentas.find((item) => item.tipo === marcaTipo)!.nome);
  let editandoMarca = $state<string | null>(null);
  let tentouMarca = $state(false);
  let marcaRotuloInput = $state<HTMLInputElement>();
  let avisoAcao = $state('');
  let composer = $state<HTMLDivElement>();
  let marcaRotulo = $state('');
  let seletorAtual = $state<SeletorEquacao | null>(null);
  let modoIntervalo = $state(false);
  let escopoSelecao = $state<'trecho' | 'celula' | 'linha' | 'coluna' | 'matriz'>('trecho');
  let cantoInicial: { matriz: string; linha: number; coluna: number } | null = $state(null);
  let editando = $state<string | null>(null);
  let tituloRascunho = $state('');
  let textoRascunho = $state('');
  let corRascunho = $state('#397b8b');
  let alvoReassociacao = $state<Record<string, string>>({});
  const composicoes = [
    { estilo: 'proximos', nome: 'Comentário', icone: 'notes' },
    { estilo: 'chamadas', nome: 'Seta', icone: 'arrow-up' },
    { estilo: 'chaves', nome: 'Chave', icone: 'brace' },
    { estilo: 'margem', nome: 'Na margem', icone: 'organize' },
  ] as const;
  let marcasAbertas = $state(false);
  const layoutBoxes = $derived({ ...nodeBoxes, ...boxes });
  const formulaBox = $derived.by(() => {
    const root = estrutura.nos.find((node) => node.tipo === 'equacao');
    return root ? nodeBoxes[root.id] : undefined;
  });
  const contextoRotas = $derived(criarContextoRotas(documento.alvos, estrutura, nodeBoxes));
  const posicoes = $derived(
    posicionarAnotacoes(documento, layoutBoxes, dims.width, dims.height, {
      formula: formulaBox,
      medidas,
      obstaculos: contextoRotas.obstaculos,
    }),
  );
  const rotas = $derived(
    rotasAnotacoes(estilo, posicoes, layoutBoxes, dims.width, dims.height, formulaBox, contextoRotas),
  );
  const temSelecao = $derived(fim > inicio);
  const erroTituloNovo = $derived(
    Array.from(titulo).length > LIMITES_ANOTACOES.titulo
      ? `O título aceita até ${LIMITES_ANOTACOES.titulo} caracteres.`
      : '',
  );
  const erroTextoNovo = $derived(
    Array.from(texto).length > LIMITES_ANOTACOES.texto
      ? `O comentário aceita até ${LIMITES_ANOTACOES.texto} caracteres.`
      : '',
  );
  const erroNovaNota = $derived(erroTituloNovo || erroTextoNovo);
  const erroTituloSalvo = $derived(
    editando
      ? Array.from(tituloRascunho).length > LIMITES_ANOTACOES.titulo
        ? `O título aceita até ${LIMITES_ANOTACOES.titulo} caracteres.`
        : ''
      : '',
  );
  const erroTextoSalvo = $derived(
    editando
      ? Array.from(textoRascunho).length > LIMITES_ANOTACOES.texto
        ? `O comentário aceita até ${LIMITES_ANOTACOES.texto} caracteres.`
        : ''
      : '',
  );
  const erroSelecao = $derived.by(() => {
    if (seletorAtual) return '';
    if (selecaoFonteCortada) return 'A seleção corta um caractere Unicode. Selecione o caractere inteiro.';
    if (!temSelecao) return '';
    const faixa = faixaSelecionada();
    if (!faixa) return 'Selecione uma parte estrutural completa da equação.';
    const trecho = Array.from(fonte)
      .slice(...faixa)
      .join('');
    return estrutura.nos.some((no) => no.inicio === faixa[0] && no.fim === faixa[1] && no.latex === trecho)
      ? ''
      : 'Selecione um símbolo ou grupo estrutural completo da equação.';
  });

  const erroMarca = $derived(
    marcaTipo === 'rotulo'
      ? !marcaRotulo.trim()
        ? 'Escreva o texto do rótulo.'
        : Array.from(marcaRotulo).length > LIMITES_ANOTACOES.rotulo
          ? `O rótulo aceita até ${LIMITES_ANOTACOES.rotulo} caracteres.`
          : ''
      : '',
  );
  const seletorDaPrevia = $derived(
    seletorAtual ??
      (temSelecao && !erroSelecao
        ? { tipo: 'trecho' as const, inicio, fim, latex: Array.from(fonte).slice(inicio, fim).join('') }
        : null),
  );
  const documentoVisual = $derived(
    comPreviaDeMarca(documento, estrutura, {
      tipo: ferramenta === 'comentario' ? null : marcaTipo,
      cor,
      rotulo: marcaRotulo,
      seletor: seletorDaPrevia,
      marcaEditando: editandoMarca,
      prefixo: `preview:${instanceId}`,
    }),
  );
  const markup = $derived(renderizarEquacaoAnotada(fonte, documentoVisual));
  const alvoEmEdicao = $derived(
    editandoMarca
      ? documento.marcas?.find((mark) => mark.id === editandoMarca)?.alvo
      : editando
        ? documento.comentarios.find((note) => note.id === editando)?.alvo
        : null,
  );
  const destaqueAtual = $derived(
    alvoEmEdicao ? documento.alvos.find((alvo) => alvo.id === alvoEmEdicao)?.seletor : seletorAtual,
  );
  const descricaoSelecao = $derived.by(() => {
    if (editandoMarca) return 'Editando marca';
    if (editando) return 'Editando comentário';
    if (!temSelecao) return 'Selecione um trecho na equação';
    if (seletorAtual?.tipo === 'regiaoMatriz') {
      const { linhas, colunas } = seletorAtual;
      return linhas[1] - linhas[0] === 1 && colunas[1] - colunas[0] === 1
        ? `Célula · linha ${linhas[0] + 1}, coluna ${colunas[0] + 1}`
        : `Região · ${linhas[1] - linhas[0]} linhas × ${colunas[1] - colunas[0]} colunas`;
    }
    const no = estrutura.nos.find((item) => item.inicio === inicio && item.fim === fim);
    return no?.tipo === 'matriz' ? 'Matriz selecionada' : 'Trecho selecionado';
  });

  $effect(() => {
    if (anotacoesProp) documento = anotacoesProp;
    else if (dados?.anotacoesEquacao) documento = dados.anotacoesEquacao;
  });
  $effect(() => {
    const host = layout,
      doc = documentoVisual,
      html = markup;
    void formato;
    if (!host || !html) return;
    return observarGeometria(host, () => {
      dims = { width: host.clientWidth || 1, height: host.clientHeight || 1 };
      boxes = geometriaAlvos(host, doc);
      nodeBoxes = geometriaNos(host);
      previas = prepararPreviasNotas(host, doc.comentarios);
      medidas = medirNotas(host);
    });
  });
  function publicar(next: DocumentoAnotacoesEquacao) {
    documento = next;
    onchange?.(next);
    const bloco = sessaoEstudio.rascunho;
    if (!onchange && bloco?.type === 'equacao') {
      const patch: Record<string, unknown> = { anotacoesEquacao: next };
      if (bloco.data.latex === undefined) patch.latex = fonte;
      sessaoEstudio.atualizarDados(patch);
    }
  }
  function faixaSelecionada(): [number, number] | null {
    if (seletorAtual)
      return seletorAtual.tipo === 'trecho' || seletorAtual.tipo === 'matriz'
        ? [seletorAtual.inicio, seletorAtual.fim]
        : null;
    if (!source || source.selectionEnd <= source.selectionStart) return null;
    const inicioCp = offsetUtf16ParaUnicode(fonte, source.selectionStart);
    const fimCp = offsetUtf16ParaUnicode(fonte, source.selectionEnd);
    if (
      offsetUnicodeParaUtf16(fonte, inicioCp) !== source.selectionStart ||
      offsetUnicodeParaUtf16(fonte, fimCp) !== source.selectionEnd ||
      fimCp <= inicioCp
    )
      return null;
    return [inicioCp, fimCp];
  }
  function atualizarSelecaoFonte() {
    if (!source) return;
    const start = source.selectionStart,
      end = source.selectionEnd;
    const startCp = offsetUtf16ParaUnicode(fonte, start),
      endCp = offsetUtf16ParaUnicode(fonte, end);
    selecaoFonteCortada =
      offsetUnicodeParaUtf16(fonte, startCp) !== start || offsetUnicodeParaUtf16(fonte, endCp) !== end;
    if (seletorAtual && startCp === inicio && endCp === fim) {
      inicio = startCp;
      fim = endCp;
      return;
    }
    seletorAtual = null;
    inicio = startCp;
    fim = endCp;
  }
  function limparSelecao(event?: KeyboardEvent) {
    const ativa = Boolean(
      editandoMarca || seletorAtual || temSelecao || selecaoFonteCortada || modoIntervalo || cantoInicial,
    );
    if (!ativa) return false;
    event?.preventDefault();
    event?.stopPropagation();
    editandoMarca = null;
    seletorAtual = null;
    inicio = 0;
    fim = 0;
    selecaoFonteCortada = false;
    modoIntervalo = false;
    cantoInicial = null;
    if (source) source.setSelectionRange(0, 0);
    layout?.querySelectorAll('.eq-node-selected').forEach((element) => element.classList.remove('eq-node-selected'));
    return true;
  }
  function teclaSelecao(event: KeyboardEvent) {
    if (event.key === 'Escape') limparSelecao(event);
  }
  const tokenNo = codificarIdAnotacao;
  function destacarSeletor(selector: SeletorEquacao) {
    layout?.querySelectorAll('.eq-node-selected').forEach((element) => element.classList.remove('eq-node-selected'));
    if (selector.tipo === 'regiaoMatriz') {
      const referencia = selector.matriz;
      const base = documento.alvos.find((item) => item.id === referencia)?.seletor;
      if (base?.tipo === 'matriz') {
        const matriz = estrutura.matrizes.find((item) => item.inicio === base.inicio && item.fim === base.fim);
        if (matriz) selector = { ...selector, matriz: matriz.id };
      }
    }
    const nodes =
      selector.tipo === 'regiaoMatriz'
        ? estrutura.nos.filter(
            (node) =>
              node.tipo === 'celula' &&
              node.matriz === selector.matriz &&
              node.linha! >= selector.linhas[0] &&
              node.linha! < selector.linhas[1] &&
              node.coluna! >= selector.colunas[0] &&
              node.coluna! < selector.colunas[1],
          )
        : selector.tipo === 'pendente'
          ? []
          : estrutura.nos.filter((node) => node.inicio === selector.inicio && node.fim === selector.fim);
    for (const node of nodes) {
      const token = tokenNo(node.id);
      layout?.querySelectorAll<HTMLElement>('[data-annotation-node]').forEach((element) => {
        if (element.dataset.annotationNode?.split(/\s+/).includes(token)) element.classList.add('eq-node-selected');
      });
    }
  }
  function adicionarComentario() {
    tentouAdicionar = true;
    if (erroSelecao) {
      source?.focus();
      return;
    }
    if (erroNovaNota) {
      if (erroTituloNovo) tituloInput?.focus();
      else if (erroTextoNovo) textoInput?.focus();
      return;
    }
    if (
      documento.comentarios.length >= LIMITES_ANOTACOES.comentarios ||
      documento.alvos.length >= LIMITES_ANOTACOES.alvos
    )
      return;
    let selector = seletorAtual;
    const faixa = faixaSelecionada();
    if (!selector && !faixa) return;
    if (!selector && faixa)
      selector = {
        tipo: 'trecho',
        inicio: faixa[0],
        fim: faixa[1],
        latex: Array.from(fonte)
          .slice(...faixa)
          .join(''),
      };
    if (!selector) return;
    const targetId = globalThis.crypto?.randomUUID?.() ?? `alvo-${Date.now()}`;
    const noteId = globalThis.crypto?.randomUUID?.() ?? `nota-${Date.now()}`;
    let alvos = [...documento.alvos];
    if (selector.tipo === 'regiaoMatriz') {
      const base = garantirAlvoMatriz(selector.matriz, alvos);
      if (!base) return;
      selector = { ...selector, matriz: base.id };
      alvos = base.alvos;
    }
    if (alvos.length >= LIMITES_ANOTACOES.alvos) return;
    const alvo = { id: targetId, seletor: selector };
    publicar({
      ...documento,
      alvos: [...alvos, alvo],
      comentarios: [
        ...documento.comentarios,
        {
          id: noteId,
          alvo: targetId,
          titulo:
            titulo.trim() ||
            ((selector.tipo === 'trecho' || selector.tipo === 'matriz') &&
            Array.from(selector.latex).length <= LIMITES_ANOTACOES.titulo
              ? selector.latex
              : 'Comentário da equação'),
          texto: texto.trim() || undefined,
          cor,
        },
      ],
    });
    titulo = '';
    texto = '';
    limparSelecao();
    avisoAcao = 'Comentário adicionado.';
  }
  function adicionarMarca() {
    tentouMarca = true;
    if (erroMarca) {
      marcaRotuloInput?.focus();
      return;
    }
    const detalhes = { tipo: marcaTipo, cor, ...(marcaTipo === 'rotulo' ? { rotulo: marcaRotulo.trim() } : {}) };
    if (editandoMarca) {
      publicar({
        ...documento,
        marcas: documento.marcas?.map((mark) => {
          if (mark.id !== editandoMarca) return mark;
          const { rotulo: _, ...base } = mark;
          return { ...base, ...detalhes };
        }),
      });
      editandoMarca = null;
      avisoAcao = 'Marca atualizada.';
      tentouMarca = false;
      return;
    }
    if (
      erroSelecao ||
      (documento.marcas?.length ?? 0) >= LIMITES_ANOTACOES.marcas ||
      documento.alvos.length >= LIMITES_ANOTACOES.alvos
    )
      return;
    const faixa = faixaSelecionada();
    if (!seletorAtual && !faixa) return;
    const id = globalThis.crypto?.randomUUID?.() ?? `alvo-${Date.now()}`;
    let seletor: SeletorEquacao = seletorAtual ?? {
      tipo: 'trecho',
      inicio: faixa![0],
      fim: faixa![1],
      latex: Array.from(fonte)
        .slice(...faixa!)
        .join(''),
    };
    let alvos = [...documento.alvos];
    if (seletor.tipo === 'regiaoMatriz') {
      const base = garantirAlvoMatriz(seletor.matriz, alvos);
      if (!base) return;
      seletor = { ...seletor, matriz: base.id };
      alvos = base.alvos;
    }
    if (alvos.length >= LIMITES_ANOTACOES.alvos) return;
    const marca = { id: globalThis.crypto?.randomUUID?.() ?? `marca-${Date.now()}`, alvo: id, ...detalhes };
    publicar({ ...documento, alvos: [...alvos, { id, seletor }], marcas: [...(documento.marcas ?? []), marca] });
    limparSelecao();
    marcaRotulo = '';
    tentouMarca = false;
    avisoAcao = `${nomeMarca} adicionad${marcaTipo === 'cor' || marcaTipo === 'rotulo' ? 'o' : 'a'}.`;
  }
  function escolherComposicao(novoEstilo: EstiloAnotacoes) {
    cancelarMarca();
    publicar({ ...documento, estilo: novoEstilo });
  }
  function escolherFerramenta(tipo: typeof ferramenta) {
    if (tipo === 'comentario') cancelarMarca();
    ferramenta = tipo;
    tentouMarca = false;
    avisoAcao = '';
  }
  function editarMarca(id: string) {
    const mark = documento.marcas?.find((item) => item.id === id);
    if (!mark) return;
    limparSelecao();
    editandoMarca = id;
    ferramenta = mark.tipo;
    cor = mark.cor;
    marcaRotulo = mark.rotulo ?? '';
    tentouMarca = false;
    avisoAcao = '';
    marcasAbertas = true;
    void tick().then(() => composer?.scrollIntoView({ block: 'start' }));
  }
  function cancelarMarca() {
    marcasAbertas = false;
    editandoMarca = null;
    tentouMarca = false;
    marcaRotulo = '';
    ferramenta = 'comentario';
    avisoAcao = '';
  }
  function ampliarSelecao() {
    const no = estrutura.nos.find((item) => item.inicio === inicio && item.fim === fim && item.pai);
    const pai = no && estrutura.nos.find((item) => item.id === no.pai);
    if (pai) escolherNo(pai);
  }
  function noNoEscopo(no: (typeof estrutura.nos)[number]) {
    if (!modoIntervalo && escopoSelecao === 'trecho') return no;
    let celula = no;
    while (celula.tipo !== 'celula' && celula.pai) {
      const pai = estrutura.nos.find((item) => item.id === celula.pai);
      if (!pai) break;
      celula = pai;
    }
    if (celula.tipo !== 'celula') return no;
    if (modoIntervalo || escopoSelecao === 'celula') return celula;
    return (
      estrutura.nos.find(
        (item) =>
          item.tipo === escopoSelecao &&
          (escopoSelecao === 'matriz'
            ? item.id === celula.matriz
            : item.matriz === celula.matriz &&
              (escopoSelecao === 'linha' ? item.linha === celula.linha : item.coluna === celula.coluna)),
      ) ?? no
    );
  }
  function escolherNo(no: (typeof estrutura.nos)[number], usarEscopo = false) {
    editandoMarca = null;
    avisoAcao = '';
    if (usarEscopo) no = noNoEscopo(no);
    selecaoFonteCortada = false;
    inicio = no.inicio;
    fim = no.fim;
    layout?.querySelectorAll('.eq-node-selected').forEach((element) => element.classList.remove('eq-node-selected'));
    const matriz = no.matriz && estrutura.matrizes.find((item) => item.id === no.matriz);
    if (matriz && (no.tipo === 'celula' || no.tipo === 'linha' || no.tipo === 'coluna')) {
      if (modoIntervalo && no.tipo === 'celula') {
        if (!cantoInicial || cantoInicial.matriz !== matriz.id) {
          cantoInicial = { matriz: matriz.id, linha: no.linha ?? 0, coluna: no.coluna ?? 0 };
          seletorAtual = {
            tipo: 'regiaoMatriz',
            matriz: matriz.id,
            linhas: [no.linha ?? 0, (no.linha ?? 0) + 1],
            colunas: [no.coluna ?? 0, (no.coluna ?? 0) + 1],
          };
        } else {
          const row = no.linha ?? 0,
            col = no.coluna ?? 0;
          seletorAtual = {
            tipo: 'regiaoMatriz',
            matriz: matriz.id,
            linhas: [Math.min(cantoInicial.linha, row), Math.max(cantoInicial.linha, row) + 1],
            colunas: [Math.min(cantoInicial.coluna, col), Math.max(cantoInicial.coluna, col) + 1],
          };
          cantoInicial = null;
          modoIntervalo = false;
        }
        inicio = no.inicio;
        fim = no.fim;
        destacarSeletor(seletorAtual);
        if (source)
          source.setSelectionRange(offsetUnicodeParaUtf16(fonte, no.inicio), offsetUnicodeParaUtf16(fonte, no.fim));
        return;
      }
      let linhas: [number, number] = no.tipo === 'linha' ? [no.linha ?? 0, (no.linha ?? 0) + 1] : [0, matriz.linhas];
      let colunas: [number, number] =
        no.tipo === 'coluna' ? [no.coluna ?? 0, (no.coluna ?? 0) + 1] : [0, matriz.colunas];
      if (no.tipo === 'celula') {
        linhas = [no.linha ?? 0, (no.linha ?? 0) + 1];
        colunas = [no.coluna ?? 0, (no.coluna ?? 0) + 1];
      }
      seletorAtual = { tipo: 'regiaoMatriz', matriz: matriz.id, linhas, colunas };
      inicio = no.inicio;
      fim = no.fim;
    } else if (no.tipo === 'matriz') seletorAtual = { tipo: 'matriz', inicio: no.inicio, fim: no.fim, latex: no.latex };
    else seletorAtual = { tipo: 'trecho', inicio: no.inicio, fim: no.fim, latex: no.latex };
    destacarSeletor(seletorAtual!);
    if (source)
      source.setSelectionRange(offsetUnicodeParaUtf16(fonte, no.inicio), offsetUnicodeParaUtf16(fonte, no.fim));
  }
  function editarComentario(id: string, trigger?: HTMLButtonElement) {
    if (editando === id) {
      salvarTituloInput?.focus();
      return;
    }
    const item = documento.comentarios.find((note) => note.id === id);
    if (!item) return;
    editandoMarca = null;
    ferramenta = 'comentario';
    editTrigger = trigger;
    tentouSalvar = false;
    editando = id;
    tituloRascunho = item.titulo;
    textoRascunho = item.texto ?? '';
    corRascunho = item.cor ?? cor;
    void tick().then(() => salvarTituloInput?.focus());
  }
  function terminarEdicao() {
    const id = editando;
    editando = null;
    tentouSalvar = false;
    void tick().then(() => {
      if (editTrigger?.isConnected) editTrigger.focus();
      else
        Array.from(layout?.querySelectorAll<HTMLButtonElement>('.eq-note') ?? [])
          .find((button) => button.dataset.annotationComment === id)
          ?.focus();
    });
  }
  function salvarComentario(id: string) {
    tentouSalvar = true;
    if (erroTituloSalvo || erroTextoSalvo) {
      if (erroTituloSalvo) salvarTituloInput?.focus();
      else textoRascunhoInput?.focus();
      return;
    }
    publicar({
      ...documento,
      comentarios: documento.comentarios.map((item) =>
        item.id === id
          ? { ...item, titulo: tituloRascunho.trim(), texto: textoRascunho.trim() || undefined, cor: corRascunho }
          : item,
      ),
    });
    terminarEdicao();
    avisoAcao = 'Comentário atualizado.';
  }
  let textoRascunhoInput = $state<HTMLTextAreaElement>();
  function moverNota(id: string, dx: number, dy: number) {
    const nota = posicoes.find((item) => item.comentario.id === id);
    if (!nota) return;
    publicar(moverAnotacao(documento, id, estilo, nota.x + dx, nota.y + dy));
  }
  function alvosUsados(
    comentarios = documento.comentarios,
    marcas = documento.marcas ?? [],
    candidatos = documento.alvos,
  ) {
    return alvosReferenciados(comentarios, marcas, candidatos);
  }
  function reassociar(id: string) {
    const selected = alvoReassociacao[id];
    if (!selected) return;
    const comentario = documento.comentarios.find((item) => item.id === id);
    if (!comentario) return;
    let novo = selected,
      alvos = [...documento.alvos];
    if (selected.startsWith('node:')) {
      const node = estrutura.nos.find((item) => item.id === selected.slice(5));
      if (!node) return;
      novo = globalThis.crypto?.randomUUID?.() ?? `alvo-${Date.now()}`;
      let seletor: SeletorEquacao = {
        tipo: node.tipo === 'matriz' ? 'matriz' : 'trecho',
        inicio: node.inicio,
        fim: node.fim,
        latex: node.latex,
      };
      const matrix = node.matriz && estrutura.matrizes.find((item) => item.id === node.matriz);
      if (matrix && ['celula', 'linha', 'coluna'].includes(node.tipo)) {
        const linhas: [number, number] =
          node.tipo === 'linha'
            ? [node.linha ?? 0, (node.linha ?? 0) + 1]
            : node.tipo === 'celula'
              ? [node.linha ?? 0, (node.linha ?? 0) + 1]
              : [0, matrix.linhas];
        const colunas: [number, number] =
          node.tipo === 'coluna'
            ? [node.coluna ?? 0, (node.coluna ?? 0) + 1]
            : node.tipo === 'celula'
              ? [node.coluna ?? 0, (node.coluna ?? 0) + 1]
              : [0, matrix.colunas];
        seletor = { tipo: 'regiaoMatriz', matriz: matrix.id, linhas, colunas };
        const base = garantirAlvoMatriz(matrix.id, alvos);
        if (!base) return;
        alvos = base.alvos;
        seletor = { ...seletor, matriz: base.id };
      }
      alvos.push({ id: novo, seletor });
    }
    const comentarios = documento.comentarios.map((item) => (item.id === id ? { ...item, alvo: novo } : item));
    const used = alvosUsados(comentarios, documento.marcas ?? [], alvos);
    publicar({ ...documento, comentarios, alvos: alvos.filter((item) => used.has(item.id)) });
  }
  function garantirAlvoMatriz(matrixId: string, targets: DocumentoAnotacoesEquacao['alvos']) {
    const matrix = estrutura.matrizes.find((item) => item.id === matrixId);
    if (!matrix) return null;
    const existing = targets.find(
      (item) =>
        item.seletor.tipo === 'matriz' &&
        item.seletor.inicio === matrix.inicio &&
        item.seletor.fim === matrix.fim &&
        item.seletor.latex === matrix.latex,
    );
    if (existing) return { id: existing.id, alvos: targets };
    const id = globalThis.crypto?.randomUUID?.() ?? `alvo-matriz-${Date.now()}`;
    return {
      id,
      alvos: [
        ...targets,
        { id, seletor: { tipo: 'matriz' as const, inicio: matrix.inicio, fim: matrix.fim, latex: matrix.latex } },
      ],
    };
  }
  function rotuloAlvo(id: string) {
    const alvo = documento.alvos.find((item) => item.id === id);
    if (!alvo) return 'Alvo';
    if (alvo.seletor.tipo === 'pendente') return 'Pendente';
    if (alvo.seletor.tipo === 'regiaoMatriz')
      return `Matriz (${alvo.seletor.linhas[0] + 1}–${alvo.seletor.linhas[1]}, ${alvo.seletor.colunas[0] + 1}–${alvo.seletor.colunas[1]})`;
    return alvo.seletor.latex;
  }
  $effect(() => {
    const host = layout;
    const rendered = markup;
    if (!host || !rendered) return;
    const listeners: Array<() => void> = [];
    const frame = requestAnimationFrame(() =>
      host.querySelectorAll<HTMLElement>('[data-annotation-node]').forEach((element) => {
        const tokens = (element.dataset.annotationNode ?? '').split(/\s+/);
        const node = estrutura.nos
          .filter((item) => tokens.includes(tokenNo(item.id)))
          .sort(
            (a, b) =>
              a.fim - a.inicio - (b.fim - b.inicio) || Number(b.tipo === 'simbolo') - Number(a.tipo === 'simbolo'),
          )[0];
        if (node) {
          element.closest('.katex-html')?.removeAttribute('aria-hidden');
          element.tabIndex = 0;
          element.setAttribute('role', 'button');
          element.setAttribute('aria-label', `${node.tipo}: ${node.latex}`);
          const click = (event: MouseEvent) => {
            event.stopPropagation();
            escolherNo(node, true);
          };
          const keydown = (event: KeyboardEvent) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              event.stopPropagation();
              escolherNo(node, true);
              return;
            }
            if (event.key.startsWith('Arrow')) event.stopPropagation();
            if (event.key === 'Escape') {
              limparSelecao(event);
              return;
            }
            const directions: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
            const direction = directions[event.key];
            if (!direction) return;
            event.preventDefault();
            const atual = noNoEscopo(node);
            let next: (typeof estrutura.nos)[number] | undefined;
            if (atual.tipo === 'celula' && atual.matriz) {
              const linha = (atual.linha ?? 0) + (event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0);
              const coluna =
                (atual.coluna ?? 0) + (event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0);
              next = estrutura.nos.find(
                (item) =>
                  item.tipo === 'celula' &&
                  item.matriz === atual.matriz &&
                  item.linha === linha &&
                  item.coluna === coluna,
              );
            } else {
              const index = estrutura.nos.findIndex((item) => item.id === atual.id);
              next = estrutura.nos[index + direction];
            }
            if (next) host.querySelector<HTMLElement>(`[data-annotation-node~="${tokenNo(next.id)}"]`)?.focus();
          };
          element.addEventListener('click', click);
          element.addEventListener('keydown', keydown);
          listeners.push(() => {
            element.removeEventListener('click', click);
            element.removeEventListener('keydown', keydown);
          });
        }
      }),
    );
    return () => {
      cancelAnimationFrame(frame);
      listeners.forEach((cleanup) => cleanup());
    };
  });
  $effect(() => {
    const host = layout,
      doc = documentoVisual;
    if (host && markup) decorarMarcas(host, doc);
  });
  $effect(() => {
    const selected = destaqueAtual,
      host = layout;
    void markup;
    if (!selected)
      host?.querySelectorAll('.eq-node-selected').forEach((element) => element.classList.remove('eq-node-selected'));
    if (selected && host)
      void tick().then(() => {
        if (host.isConnected && destaqueAtual === selected) destacarSeletor(selected);
      });
  });
  function excluirComentario(id: string) {
    const comentarios = documento.comentarios.filter((item) => item.id !== id);
    const marcas = documento.marcas ?? [];
    const usados = alvosUsados(comentarios, marcas);
    publicar({ ...documento, comentarios, alvos: documento.alvos.filter((a) => usados.has(a.id)) });
  }
  function excluirMarca(id: string) {
    const marcas = (documento.marcas ?? []).filter((item) => item.id !== id);
    const used = alvosUsados(documento.comentarios, marcas);
    publicar({ ...documento, marcas, alvos: documento.alvos.filter((item) => used.has(item.id)) });
  }
  let cliqueAposArraste: string | null = null;
  function clicarComentario(event: MouseEvent, id: string) {
    if (event.detail > 0 && cliqueAposArraste === id) {
      cliqueAposArraste = null;
      return;
    }
    editarComentario(id, event.currentTarget as HTMLButtonElement);
  }
  function arrastar(event: PointerEvent, id: string) {
    if (event.button !== 0) return;
    cliqueAposArraste = null;
    const el = event.currentTarget as HTMLElement;
    const box = layout?.getBoundingClientRect();
    if (!box || box.width <= 0 || box.height <= 0) return;
    const original = documento;
    el.setPointerCapture(event.pointerId);
    const originalLeft = el.style.left,
      originalTop = el.style.top;
    const noteRect = el.getBoundingClientRect(),
      offsetX = event.clientX - noteRect.left,
      offsetY = event.clientY - noteRect.top;
    const maxX = Math.max(0, box.width - noteRect.width) / box.width;
    const maxY = Math.max(0, box.height - noteRect.height) / box.height;
    const getPos = (e: PointerEvent) => ({
      x: Math.max(0, Math.min(maxX, (e.clientX - box.left - offsetX) / box.width)),
      y: Math.max(0, Math.min(maxY, (e.clientY - box.top - offsetY) / box.height)),
    });
    let moved = false;
    const cleanup = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', done);
      el.removeEventListener('pointercancel', cancel);
      el.removeEventListener('keydown', keydown);
    };
    const releaseCapture = () => {
      if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) < 3 && !moved) return;
      moved = true;
      cliqueAposArraste = id;
      const p = getPos(e);
      el.style.left = `${p.x * 100}%`;
      el.style.top = `${p.y * 100}%`;
    };
    const done = (e: PointerEvent) => {
      cleanup();
      releaseCapture();
      if (!moved) return;
      const p = getPos(e);
      publicar(moverAnotacao(original, id, estilo, p.x, p.y));
    };
    const cancel = () => {
      cleanup();
      releaseCapture();
      el.style.left = originalLeft;
      el.style.top = originalTop;
    };
    const keydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', done, { once: true });
    el.addEventListener('pointercancel', cancel, { once: true });
    el.addEventListener('keydown', keydown);
  }
</script>

<section
  class="eq-annotations eq-live"
  aria-labelledby="eq-annotations-title"
  style:--equation-size={`${formato.tamanho}px`}
>
  <header class="eq-annotations-head">
    <div>
      <h3 id="eq-annotations-title">Anotações na equação</h3>
      <p>Clique ou toque em um termo para selecioná-lo.</p>
    </div>
  </header>

  <div class="eq-annotations-stage" bind:this={layout} role="group" aria-label="Prévia e seleção estrutural da equação">
    <div
      class="eq-annotations-equation"
      style:font-size={`${formato.tamanho}px`}
      style:color={formato.cor}
      style:text-align={formato.alinhamento}
      style:justify-content={formato.posicao}
      style:align-items={formato.posicaoVertical}
    >
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- HTML do KaTeX sanitizado por renderizarEquacaoAnotada (trust restrito a anotações) -->
      <div class="eq-formula-fit">{@html markup}</div>
    </div>
    <svg class="eq-leaders" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        {#each documentoVisual.marcas ?? [] as mark (mark.id)}
          {@const box = boxes[mark.alvo]}
          {#if mark.tipo === 'seta' && box}
            {@const seta = projetarSeta(box, dims.width, dims.height)}
            <marker
              id={`${markerId}-${mark.id}`}
              markerUnits="userSpaceOnUse"
              viewBox="0 0 8 8"
              preserveAspectRatio="none"
              markerWidth={10000 / (seta.vertical ? dims.height : dims.width)}
              markerHeight={10000 / (seta.vertical ? dims.width : dims.height)}
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M0,0 L0,8 L8,4 z" fill={mark.cor} />
            </marker>
          {/if}
        {/each}
      </defs>
      {#each rotas as route (route.id)}
        {@const nota = posicoes.find((item) => item.comentario.id === route.id)}
        {@const alvo = boxes[route.comentario.alvo]}
        {#if estilo === 'chaves'}
          {#if nota && alvo}
            {@const projecao = projetarChave(alvo, nota, dims.width, dims.height)}
            <path
              class="eq-annotation-key"
              data-annotation-comment={route.id}
              d={projecao.chave}
              fill="none"
              stroke={route.comentario.cor ?? cor}
              stroke-width="2.4"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
            <polyline
              class="eq-annotation-connector"
              data-annotation-comment={route.id}
              points={route.pontos.map((p) => `${p.x * 1000},${p.y * 1000}`).join(' ')}
              fill="none"
              stroke={route.comentario.cor ?? cor}
              stroke-width="2.4"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          {/if}
        {:else}
          <polyline
            class="eq-annotation-connector"
            data-annotation-comment={route.id}
            points={route.pontos.map((p) => `${p.x * 1000},${p.y * 1000}`).join(' ')}
            fill="none"
            stroke={route.comentario.cor ?? cor}
            stroke-width="2.4"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        {/if}
      {/each}
      {#each documentoVisual.marcas ?? [] as mark (mark.id)}
        {@const box = boxes[mark.alvo]}
        {#if box}<g class="eq-mark-svg" stroke={mark.cor} fill="none" stroke-width="2.5">
            <rect
              x={(box.x - 0.01) * 1000}
              y={(box.y - 0.015) * 1000}
              width={(box.largura + 0.02) * 1000}
              height={(box.altura + 0.03) * 1000}
              rx="5"
              fill={mark.tipo === 'cor' ? mark.cor : 'none'}
              fill-opacity={mark.tipo === 'cor' ? '.14' : '0'}
            />{#if mark.tipo === 'seta'}<path
                class="eq-mark-arrow"
                d={projetarSeta(box, dims.width, dims.height).caminho}
                fill="none"
                stroke-width="2"
                vector-effect="non-scaling-stroke"
                marker-end={`url(#${markerId}-${mark.id})`}
              />{/if}{#if mark.tipo === 'chave'}<path
                d={`M ${box.x * 1000} ${(box.y + box.altura + 0.02) * 1000} Q ${box.x * 1000} ${(box.y + box.altura + 0.07) * 1000} ${(box.x + box.largura / 2) * 1000} ${(box.y + box.altura + 0.07) * 1000} Q ${(box.x + box.largura) * 1000} ${(box.y + box.altura + 0.07) * 1000} ${(box.x + box.largura) * 1000} ${(box.y + box.altura + 0.02) * 1000}`}
              />{/if}
          </g>{/if}
      {/each}
    </svg>
    {#each documentoVisual.marcas ?? [] as mark (mark.id)}
      {@const box = boxes[mark.alvo]}
      {#if mark.tipo === 'rotulo' && box}
        <span
          class="eq-mark-label"
          style:left={`${Math.max(0.2, Math.min(0.8, box.x + box.largura / 2)) * 100}%`}
          style:top={`${Math.min(0.75, box.y + box.altura + 0.025) * 100}%`}
          style:color={mark.cor}
        >
          {mark.rotulo}
        </span>
      {/if}
    {/each}
    {#each posicoes as item (item.comentario.id)}
      <button
        class="eq-note"
        data-annotation-comment={item.comentario.id}
        class:eq-note-pending={item.pendente}
        style:left={`${item.x * 100}%`}
        style:top={`${item.y * 100}%`}
        style:--note-color={item.comentario.cor ?? cor}
        type="button"
        aria-describedby="eq-note-interaction-help"
        aria-label={`${item.comentario.titulo}${item.comentario.texto ? ': ' + item.comentario.texto : ''}${item.pendente ? ', alvo pendente' : ''}`}
        onpointerdown={(event) => arrastar(event, item.comentario.id)}
        onclick={(event) => clicarComentario(event, item.comentario.id)}
      >
        <span class="eq-note-grip"><Icon name="grip" /></span><b>
          {previas[item.comentario.id]?.titulo ?? item.comentario.titulo}
        </b>{#if item.comentario.texto}<span class="eq-note-body">
            {previas[item.comentario.id]?.texto ?? item.comentario.texto}
          </span>{/if}{#if previas[item.comentario.id]?.resumida}<small>
            Prévia resumida
          </small>{/if}{#if item.pendente}<small>Alvo pendente</small>{/if}
      </button>
    {/each}
  </div>
  <span class="eq-layout-status" role="status">
    {Object.values(previas).some((item) => item.resumida)
      ? 'Prévia resumida por falta de espaço. O texto completo está preservado em Editar.'
      : posicoes.some((item) => item.composicao)
        ? 'Há pouco espaço entre as anotações. Reduza o texto, arraste as notas ou organize automaticamente.'
        : ''}
  </span>
  {#if dados?.legenda}<p class="eq-caption"><MathText text={dados.legenda} /></p>{/if}
  <p id="eq-note-interaction-help" class="eq-annotations-help">Clique no comentário para editar. Arraste para mover.</p>
  <div class="eq-annotations eq-annotation-controls" use:painelAnotacoes bind:this={composer}>
    <div class="eq-selection-context" class:has-selection={temSelecao || Boolean(alvoEmEdicao)} role="status">
      <Icon name="select" />
      <div>
        <strong>{descricaoSelecao}</strong><span>
          {avisoAcao ||
            (editandoMarca
              ? 'Experimente o tipo e a cor. Salve para confirmar.'
              : editando
                ? 'Altere os campos abaixo e salve.'
                : !temSelecao
                  ? 'Clique na prévia ao lado para começar.'
                  : ferramenta === 'comentario'
                    ? 'Escreva o comentário para este trecho.'
                    : 'Prévia da marca. Adicione para confirmar.')}
        </span>
      </div>
      {#if temSelecao && !alvoEmEdicao}<button
          type="button"
          class="eq-selection-clear"
          aria-label="Limpar seleção"
          onclick={() => limparSelecao()}
        >
          <Icon name="close" />
        </button>{/if}
    </div>
    {#if estrutura.matrizes.length}
      <div class="eq-selection-options">
        <label class="eq-selection-scope">
          <span>Selecionar na fórmula</span><select bind:value={escopoSelecao}>
            <option value="trecho">Trecho</option><option value="celula">Célula</option><option value="linha">
              Linha
            </option><option value="coluna">Coluna</option><option value="matriz">Matriz inteira</option>
          </select>
        </label>
        <button
          type="button"
          aria-pressed={modoIntervalo}
          onclick={() => {
            modoIntervalo = !modoIntervalo;
            cantoInicial = null;
          }}
        >
          Selecionar região por dois cantos
        </button>
        {#if modoIntervalo}<p class="eq-annotations-help">
            {cantoInicial ? 'Agora escolha o canto oposto.' : 'Escolha a primeira célula da região.'}
          </p>{/if}
      </div>
    {/if}
    {#if temSelecao && seletorAtual?.tipo !== 'regiaoMatriz' && estrutura.nos.some((item) => item.inicio === inicio && item.fim === fim && item.pai)}
      <button type="button" class="eq-expand-selection" onclick={ampliarSelecao}>
        <Icon name="fit" />Selecionar expressão maior
      </button>
    {/if}
    <div class="eq-annotation-tools eq-composition-tools" role="group" aria-label="Composição da anotação">
      {#each composicoes as item (item.estilo)}<button
          type="button"
          aria-pressed={estilo === item.estilo}
          onclick={() => escolherComposicao(item.estilo)}
        >
          <Icon name={item.icone} />{item.nome}
        </button>{/each}
    </div>
    {#if !editando}
      <details
        class="eq-term-marks"
        bind:open={marcasAbertas}
        ontoggle={() => {
          if (!marcasAbertas && !editandoMarca) ferramenta = 'comentario';
        }}
      >
        <summary>Marcar um termo sem comentário</summary>
        <div class="eq-annotation-tools" role="group" aria-label="Marca no termo">
          {#each ferramentas.filter((item) => item.tipo !== 'comentario') as item (item.tipo)}<button
              type="button"
              aria-pressed={ferramenta === item.tipo}
              onclick={() => escolherFerramenta(item.tipo)}
            >
              <Icon name={item.icone} />{item.nome}
            </button>{/each}
        </div>
      </details>
      <div class="eq-annotation-form">
        {#if ferramenta === 'comentario'}
          <label>
            <span>Título</span><input
              id="eq-note-title"
              bind:this={tituloInput}
              bind:value={titulo}
              aria-invalid={tentouAdicionar && erroTituloNovo ? 'true' : undefined}
              aria-describedby={tentouAdicionar && erroTituloNovo ? 'eq-note-form-error' : undefined}
              placeholder="Nome do termo ou da ideia"
            />
          </label>
          <label>
            <span>Comentário</span><textarea
              id="eq-note-text"
              rows="2"
              bind:this={textoInput}
              bind:value={texto}
              aria-invalid={tentouAdicionar && erroTextoNovo ? 'true' : undefined}
              aria-describedby={tentouAdicionar && erroTextoNovo ? 'eq-note-form-error' : undefined}
              placeholder="Detalhe opcional"></textarea>
          </label>
        {:else if marcaTipo === 'rotulo'}
          <label>
            <span>Rótulo</span><input
              bind:this={marcaRotuloInput}
              bind:value={marcaRotulo}
              aria-invalid={tentouMarca && erroMarca ? 'true' : undefined}
              aria-describedby={tentouMarca && erroMarca ? 'eq-note-form-error' : undefined}
              placeholder="Texto junto ao trecho"
            />
          </label>
        {/if}
        <div class="eq-annotation-color">
          <span>Cor</span><ColorControl
            label={ferramenta === 'comentario' ? 'Cor do comentário' : 'Cor da marca'}
            value={cor}
            kind="annotation"
            allowAlpha={false}
            oninput={(value) => (cor = value)}
          />
        </div>
        <div class="eq-annotation-submit">
          {#if ferramenta === 'comentario'}<button
              class="eq-annotation-primary"
              type="button"
              disabled={documento.comentarios.length >= LIMITES_ANOTACOES.comentarios || !temSelecao}
              onclick={adicionarComentario}
            >
              Adicionar comentário
            </button>
          {:else}<button
              class="eq-annotation-primary"
              type="button"
              disabled={!editandoMarca && (!temSelecao || (documento.marcas?.length ?? 0) >= LIMITES_ANOTACOES.marcas)}
              onclick={adicionarMarca}
            >
              {editandoMarca ? 'Salvar marca' : `Adicionar ${nomeMarca.toLocaleLowerCase('pt-BR')}`}
            </button>{/if}
          {#if editandoMarca}<button type="button" onclick={cancelarMarca}>Cancelar edição da marca</button>{/if}
        </div>
      </div>
    {/if}
    <p id="eq-note-form-error" role="status" aria-live="polite" class="eq-annotations-help">
      {ferramenta === 'comentario'
        ? tentouAdicionar
          ? erroSelecao || erroNovaNota
          : erroSelecao
        : tentouMarca
          ? erroSelecao || erroMarca
          : erroSelecao}
    </p>
    {#if documento.comentarios.length >= LIMITES_ANOTACOES.comentarios}<p class="eq-annotations-help">
        Você já tem seis comentários. Edite ou remova um para adicionar outro.
      </p>{/if}
    <ul class="eq-annotations-list" aria-label="Comentários na equação">
      {#each documento.comentarios as comentario (comentario.id)}
        <li>
          {#if editando === comentario.id}
            <div class="eq-comment-edit">
              <label>
                <span>Título</span><input
                  aria-label="Título"
                  bind:this={salvarTituloInput}
                  bind:value={tituloRascunho}
                  aria-invalid={tentouSalvar && erroTituloSalvo ? 'true' : undefined}
                  aria-describedby={tentouSalvar && erroTituloSalvo ? 'eq-note-edit-error' : undefined}
                />
              </label><label>
                <span>Comentário</span><textarea
                  rows="2"
                  aria-label="Comentário"
                  bind:this={textoRascunhoInput}
                  bind:value={textoRascunho}
                  aria-invalid={tentouSalvar && erroTextoSalvo ? 'true' : undefined}
                  aria-describedby={tentouSalvar && erroTextoSalvo ? 'eq-note-edit-error' : undefined}></textarea>
              </label>
              <div class="eq-annotation-color">
                <span>Cor</span><ColorControl
                  label="Cor"
                  value={corRascunho}
                  kind="annotation"
                  allowAlpha={false}
                  oninput={(value) => (corRascunho = value)}
                />
              </div>
              <button type="button" onclick={() => salvarComentario(comentario.id)}>Salvar</button><button
                type="button"
                onclick={terminarEdicao}
              >
                Cancelar
              </button>
            </div>
            <p id="eq-note-edit-error" role="status" aria-live="polite" class="eq-annotations-help">
              {tentouSalvar ? erroTituloSalvo || erroTextoSalvo : ''}
            </p>
          {:else}
            <span>
              {comentario.titulo}{#if documento.alvos.find((a) => a.id === comentario.alvo)?.seletor.tipo === 'pendente'}
                · Precisa reassociar{/if}
            </span>
            <div class="eq-reassign">
              {#if documento.alvos.find((a) => a.id === comentario.alvo)?.seletor.tipo === 'pendente'}
                <select aria-label="Novo alvo para reassociar" bind:value={alvoReassociacao[comentario.id]}>
                  <option value="">Escolha novo trecho</option><optgroup label="Alvos existentes">
                    {#each documento.alvos.filter((a) => a.seletor.tipo !== 'pendente') as alvo (alvo.id)}<option
                        value={alvo.id}
                      >
                        {rotuloAlvo(alvo.id)}
                      </option>{/each}
                  </optgroup><optgroup label="Estrutura atual">
                    {#each estrutura.nos as node (node.id)}<option value={`node:${node.id}`}>
                        {node.tipo}: {node.latex}
                      </option>{/each}
                  </optgroup>
                </select><button
                  type="button"
                  disabled={!alvoReassociacao[comentario.id]}
                  onclick={() => reassociar(comentario.id)}
                >
                  Reassociar
                </button>
              {/if}
              <button type="button" onclick={(event) => editarComentario(comentario.id, event.currentTarget)}>
                Editar
              </button>
              <details class="eq-note-position">
                <summary>Posição</summary>
                <div>
                  <button
                    type="button"
                    aria-label={`Mover ${comentario.titulo} para cima`}
                    onclick={() => moverNota(comentario.id, 0, -0.025)}
                  >
                    ↑
                  </button><button
                    type="button"
                    aria-label={`Mover ${comentario.titulo} para baixo`}
                    onclick={() => moverNota(comentario.id, 0, 0.025)}
                  >
                    ↓
                  </button><button
                    type="button"
                    aria-label={`Mover ${comentario.titulo} para a esquerda`}
                    onclick={() => moverNota(comentario.id, -0.025, 0)}
                  >
                    ←
                  </button><button
                    type="button"
                    aria-label={`Mover ${comentario.titulo} para a direita`}
                    onclick={() => moverNota(comentario.id, 0.025, 0)}
                  >
                    →
                  </button>
                </div>
              </details>
              <button type="button" class="eq-annotations-remove" onclick={() => excluirComentario(comentario.id)}>
                Remover
              </button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
    {#if documento.marcas?.length}
      <ul class="eq-annotations-list" aria-label="Marcas visuais">
        {#each documento.marcas as mark (mark.id)}
          <li class:is-editing={editandoMarca === mark.id}>
            <span>
              {editandoMarca === mark.id
                ? `${nomeMarca} · em edição`
                : ferramentas.find((item) => item.tipo === mark.tipo)?.nome}{#if mark.rotulo}: {mark.rotulo}{/if}
            </span>
            <div class="eq-reassign">
              <button type="button" onclick={() => editarMarca(mark.id)}>Editar marca</button><button
                type="button"
                class="eq-annotations-remove"
                onclick={() => {
                  if (editandoMarca === mark.id) cancelarMarca();
                  excluirMarca(mark.id);
                }}
              >
                Remover marca
              </button>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
    <div class="eq-composition-row">
      <button
        type="button"
        disabled={!documento.comentarios.length}
        onclick={() => publicar(organizarAnotacoes(documento, estilo))}
      >
        <Icon name="organize" />Organizar automaticamente
      </button>
    </div>
    <details class="eq-selection-advanced">
      <summary>Selecionar pela fonte ou estrutura</summary>
      <label class="eq-annotations-source">
        <span>Fonte LaTeX</span><textarea
          bind:this={source}
          readonly
          value={fonte}
          rows="3"
          onselect={() => {
            if (document.activeElement === source) atualizarSelecaoFonte();
          }}
          onclick={atualizarSelecaoFonte}
          onkeyup={atualizarSelecaoFonte}
          onkeydown={teclaSelecao}></textarea>
      </label>
      <nav class="eq-structure" aria-label="Estrutura da equação">
        {#each estrutura.nos as node (node.id)}<button
            type="button"
            aria-pressed={seletorAtual?.tipo !== 'pendente' && seletorAtual && 'inicio' in seletorAtual
              ? seletorAtual.inicio === node.inicio && seletorAtual.fim === node.fim
              : false}
            onclick={() => escolherNo(node)}
          >
            {node.tipo}: {node.latex}
          </button>{/each}
      </nav>
    </details>
  </div>
</section>
