import { criarDadosComparacao } from '../../blocos/comparacao/modelo.ts';
import { PADROES_TIMELINE } from '../../blocos/timeline/modelo.ts';
import { tirarPadroes } from '../../deck/ndjson.ts';
import { canonizarDocumentoAnotacoes } from '../../math/annotations/document.ts';
import {
  cercaSegura,
  converterInlineDeckParaMarkdown,
  escaparCelulaTabela,
  finalizarDiretiva,
  igualJson,
  temQuebra,
  type SerializadorBloco,
} from './comuns.ts';

export const serializarEquacao: SerializadorBloco<'equacao'> = (bloco, { modo, completo, anexarCabecalhoComum }) => {
  const d = bloco.data;
  const latex =
    d.latex ??
    (d.numerador !== undefined
      ? `\\frac{${d.numerador ?? ''}}{${d.denominador ?? ''}}${d.resultado ? ` = ${d.resultado}` : ''}`
      : '');
  if (!completo) {
    const out = ['$$', ...latex.split('\n'), '$$'];
    if (d.legenda?.trim()) out.push(`*${converterInlineDeckParaMarkdown(d.legenda.trim(), modo)}*`);
    return out;
  }
  const linhas = [`:::equacao #${bloco.id}`];
  const extras: Record<string, unknown> = {};
  anexarCabecalhoComum(linhas, extras);
  if (d.legenda) linhas.push(`legenda: ${converterInlineDeckParaMarkdown(d.legenda, modo)}`);
  if (d.modoEscrita) linhas.push(`modoEscrita: ${d.modoEscrita}`);
  if (d.tamanho !== undefined) linhas.push(`tamanho: ${d.tamanho}`);
  if (d.alinhamento) linhas.push(`alinhamento: ${d.alinhamento}`);
  if (d.alinhamentoVertical) linhas.push(`alinhamentoVertical: ${d.alinhamentoVertical}`);
  if (d.cor) linhas.push(`cor: ${d.cor}`);
  if (d.label) linhas.push(`label: ${d.label}`);
  if (d.numerada) linhas.push('numerada: true');
  if (d.anotacoes !== undefined) {
    if (temQuebra(d.anotacoes)) extras.anotacoes = d.anotacoes;
    else linhas.push(`anotacoes: ${d.anotacoes}`);
  }
  if (d.linhasVisiveis !== undefined) linhas.push(`linhasVisiveis: ${d.linhasVisiveis}`);
  if (d.matriz !== undefined) extras.matriz = d.matriz;
  if (d.vetor !== undefined) extras.vetor = d.vetor;
  if (d.funcao !== undefined) linhas.push(`funcao: ${d.funcao}`);
  if (d.chute !== undefined) linhas.push(`chute: ${d.chute}`);
  if (d.iteracoes !== undefined) linhas.push(`iteracoes: ${d.iteracoes}`);
  if (d.amortecer !== undefined) linhas.push(`amortecer: ${d.amortecer}`);
  if (d.latex === undefined) {
    if (d.numerador !== undefined) extras.numerador = d.numerador;
    if (d.denominador !== undefined) extras.denominador = d.denominador;
    if (d.resultado !== undefined) extras.resultado = d.resultado;
  }
  if (d.anotacoesEquacao) extras.anotacoesEquacao = canonizarDocumentoAnotacoes(d.anotacoesEquacao);
  if (d.grafico) extras.grafico = d.grafico;
  if (d.heatmap) extras.heatmap = d.heatmap;
  if (linhas.length > 1) linhas.push('');
  linhas.push('$$', ...latex.split('\n'), '$$');
  return finalizarDiretiva(linhas, extras);
};

export const serializarCodigo: SerializadorBloco<'codigo'> = (bloco, { completo, anexarCabecalhoComum }) => {
  const d = bloco.data;
  const corpo = d.codigo ?? '';
  const cerca = cercaSegura(corpo, 3);
  const blocoCodigo = [`${cerca}${d.linguagem ?? ''}`, ...(corpo ? corpo.split('\n') : []), cerca];
  if (!completo) return blocoCodigo;

  const enxuto = tirarPadroes('codigo', { ...d });
  const linhas = [`:::codigo #${bloco.id}`];
  const extras: Record<string, unknown> = {};
  anexarCabecalhoComum(linhas, extras);
  if (enxuto.titulo) linhas.push(`titulo: ${String(enxuto.titulo)}`);
  if (enxuto.numeracao !== undefined) linhas.push(`numeracao: ${String(enxuto.numeracao)}`);
  if (enxuto.quebraDeLinha !== undefined) linhas.push(`quebraDeLinha: ${String(enxuto.quebraDeLinha)}`);
  if (enxuto.compacto !== undefined) linhas.push(`compacto: ${String(enxuto.compacto)}`);
  if (enxuto.executar !== undefined) linhas.push(`executar: ${String(enxuto.executar)}`);
  if (Array.isArray(enxuto.linhasDestacadas) && enxuto.linhasDestacadas.length) {
    linhas.push(`linhasDestacadas: ${enxuto.linhasDestacadas.join(', ')}`);
  }
  if (enxuto.atividades) extras.atividades = enxuto.atividades;
  if (linhas.length > 1) linhas.push('');
  linhas.push(...blocoCodigo);
  return finalizarDiretiva(linhas, extras, true, 'ndjson');
};

export const serializarTabela: SerializadorBloco<'tabela'> = (bloco, { modo, completo, anexarCabecalhoComum }) => {
  const d = bloco.data;
  const cab = (d.cabecalhos ?? []).map((c) => escaparCelulaTabela(c, modo));
  const numCols = Math.max(cab.length, ...(d.linhas ?? []).map((l) => l.length), 1);
  const cabNorm = Array.from({ length: numCols }, (_, i) => cab[i] ?? '');
  const tabelaLinhas = [
    `| ${cabNorm.join(' | ')} |`,
    `| ${cabNorm.map(() => '---').join(' | ')} |`,
    ...(d.linhas ?? []).map((linha) => {
      const cels = Array.from({ length: numCols }, (_, i) => escaparCelulaTabela(linha[i] ?? '', modo));
      return `| ${cels.join(' | ')} |`;
    }),
  ];
  if (!completo) return tabelaLinhas;

  const enxuto = tirarPadroes('tabela', { ...d });
  const linhas = [`:::tabela #${bloco.id}`];
  const extras: Record<string, unknown> = {};
  anexarCabecalhoComum(linhas, extras);
  if (Array.isArray(enxuto.destaques) && enxuto.destaques.length) {
    linhas.push(`destaques: ${enxuto.destaques.join(', ')}`);
  }
  if (enxuto.estilo) extras.estilo = enxuto.estilo;
  if (enxuto.mapaCalor) extras.mapaCalor = enxuto.mapaCalor;
  if (enxuto.grafico) extras.grafico = enxuto.grafico;
  if (linhas.length > 1) linhas.push('');
  linhas.push(...tabelaLinhas);
  return finalizarDiretiva(linhas, extras);
};

export const serializarFigura: SerializadorBloco<'figura'> = (bloco, { modo, completo, anexarCabecalhoComum }) => {
  const d = bloco.data;
  if (!completo) {
    if (d.mermaid) {
      const cerca = cercaSegura(d.mermaid, 3);
      return [`${cerca}mermaid`, ...d.mermaid.split('\n'), cerca];
    }
    if (d.tikz) return [':::tikz', ...d.tikz.split('\n'), ':::'];
    const alt = (d.alt ?? '').replace(/\]/g, '\\]');
    const img = d.imagem ?? '';
    const leg = converterInlineDeckParaMarkdown(d.legenda ?? '', modo).replace(/"/g, '\\"');
    const linhas = [leg && leg !== alt ? `![${alt}](${img} "${leg}")` : `![${alt}](${img})`];
    const fonte = converterInlineDeckParaMarkdown(d.fonte ?? '', modo).trim();
    if (fonte) linhas.push(`Fonte: ${fonte}`);
    return linhas;
  }
  const enxuto = tirarPadroes('figura', { ...d });
  const linhas = [`:::figura #${bloco.id}`];
  const extras: Record<string, unknown> = {};
  anexarCabecalhoComum(linhas, extras);
  if (enxuto.imagem) linhas.push(`imagem: ${String(enxuto.imagem)}`);
  if (enxuto.alt) linhas.push(`alt: ${String(enxuto.alt)}`);
  if (enxuto.legenda) linhas.push(`legenda: ${converterInlineDeckParaMarkdown(String(enxuto.legenda), modo)}`);
  if (enxuto.estiloLegenda) linhas.push(`estiloLegenda: ${String(enxuto.estiloLegenda)}`);
  if (enxuto.posicaoLegenda) linhas.push(`posicaoLegenda: ${String(enxuto.posicaoLegenda)}`);
  if (enxuto.fundoLegenda) linhas.push(`fundoLegenda: ${String(enxuto.fundoLegenda)}`);
  if (enxuto.contrasteAutomaticoLegenda !== undefined)
    linhas.push(`contrasteAutomaticoLegenda: ${String(enxuto.contrasteAutomaticoLegenda)}`);
  if (enxuto.veuLegenda !== undefined) linhas.push(`veuLegenda: ${String(enxuto.veuLegenda)}`);
  if (enxuto.rotuloLegenda !== undefined) linhas.push(`rotuloLegenda: ${String(enxuto.rotuloLegenda)}`);
  if (enxuto.fonte) linhas.push(`fonte: ${String(enxuto.fonte)}`);
  if (enxuto.sangria !== undefined) linhas.push(`sangria: ${String(enxuto.sangria)}`);
  if (enxuto.rotulosSangria !== undefined) linhas.push(`rotulosSangria: ${String(enxuto.rotulosSangria)}`);
  if (enxuto.ampliacaoImagem !== undefined) linhas.push(`ampliacaoImagem: ${String(enxuto.ampliacaoImagem)}`);
  if (enxuto.escalaImagem !== undefined) linhas.push(`escalaImagem: ${String(enxuto.escalaImagem)}`);
  if (enxuto.tikzMotor) linhas.push(`tikzMotor: ${String(enxuto.tikzMotor)}`);
  if (Array.isArray(enxuto.tikzBibliotecas) && enxuto.tikzBibliotecas.length) {
    linhas.push(`tikzBibliotecas: ${enxuto.tikzBibliotecas.join(', ')}`);
  }
  if (enxuto.opcoesLatex) linhas.push(`opcoesLatex: ${String(enxuto.opcoesLatex)}`);
  if (enxuto.focoImagem) extras.focoImagem = enxuto.focoImagem;
  if (enxuto.figuraModelo) extras.figuraModelo = enxuto.figuraModelo;
  if (enxuto.edicaoFigura) extras.edicaoFigura = enxuto.edicaoFigura;
  if (d.tikz) {
    const cerca = cercaSegura(d.tikz, 3);
    linhas.push('', `${cerca}tikz`, ...d.tikz.split('\n'), cerca);
  }
  if (d.mermaid) {
    const cerca = cercaSegura(d.mermaid, 3);
    linhas.push('', `${cerca}mermaid`, ...d.mermaid.split('\n'), cerca);
  }
  return finalizarDiretiva(linhas, extras);
};

export const serializarRelogio: SerializadorBloco<'relogio'> = (bloco, { completo, anexarCabecalhoComum }) => {
  const d = bloco.data;
  const linhas = [completo ? `:::relogio #${bloco.id}` : ':::relogio'];
  const extras: Record<string, unknown> = {};
  if (completo) anexarCabecalhoComum(linhas, extras);
  linhas.push(`modo: ${d.modo}`);
  if (d.titulo?.trim()) linhas.push(`titulo: ${d.titulo.trim()}`);
  if (d.modo === 'cronometro' && d.duracaoSegundos) linhas.push(`duracaoSegundos: ${d.duracaoSegundos}`);
  if (d.mostrarSegundos === false) linhas.push('mostrarSegundos: false');
  if (d.mostrarData) linhas.push('mostrarData: true');
  if (d.formato12h) linhas.push('formato12h: true');
  return finalizarDiretiva(linhas, extras);
};

export const serializarVideo: SerializadorBloco<'video'> = (bloco, { completo, anexarCabecalhoComum }) => {
  const d = bloco.data;
  const linhas = [completo ? `:::video #${bloco.id}` : ':::video'];
  const extras: Record<string, unknown> = {};
  if (completo) anexarCabecalhoComum(linhas, extras);
  if (d.url?.trim()) linhas.push(`url: ${d.url.trim()}`);
  if (d.legenda?.trim()) linhas.push(`legenda: ${d.legenda.trim()}`);
  if (d.poster?.trim()) linhas.push(`poster: ${d.poster.trim()}`);
  if (d.loop) linhas.push('loop: true');
  if (d.mudo) linhas.push('mudo: true');
  return finalizarDiretiva(linhas, extras);
};

export const serializarTimeline: SerializadorBloco<'timeline'> = (bloco, { modo, completo, anexarCabecalhoComum }) => {
  const d = bloco.data;
  const linhas = [completo ? `:::timeline #${bloco.id}` : ':::timeline'];
  const extras: Record<string, unknown> = {};
  if (completo) {
    anexarCabecalhoComum(linhas, extras);
    if (d.linha) linhas.push(`linha: ${d.linha}`);
    if (d.visaoLinha && d.visaoLinha !== 'trechos') linhas.push(`visaoLinha: ${d.visaoLinha}`);
    if (d.transicao && d.transicao !== 'deslizar') linhas.push(`transicao: ${d.transicao}`);
    for (const campo of [
      'orientacao',
      'escala',
      'detalhe',
      'marcador',
      'estilo',
      'cor',
      'destaque',
      'revelacao',
    ] as const) {
      if (d[campo] !== undefined && d[campo] !== PADROES_TIMELINE[campo]) {
        linhas.push(`${campo}: ${String(d[campo])}`);
      }
    }
  }
  const eventos = d.eventos ?? [];
  const precisaJsonEventos =
    completo &&
    eventos.some(
      (ev) =>
        ev.imagem !== undefined ||
        ev.alt !== undefined ||
        ev.valor !== undefined ||
        (ev.quando ?? '').includes('|') ||
        (ev.titulo ?? '').includes('|') ||
        (ev.texto ?? '').includes('|') ||
        temQuebra(ev.quando ?? '') ||
        temQuebra(ev.titulo ?? '') ||
        temQuebra(ev.texto ?? ''),
    );
  if (precisaJsonEventos) {
    extras.eventos = eventos;
  } else {
    if (completo && linhas.length > 1 && eventos.length) linhas.push('');
    for (const ev of eventos) {
      const partes = [ev.quando ?? '', converterInlineDeckParaMarkdown(ev.titulo ?? '', modo)];
      if (ev.texto) partes.push(converterInlineDeckParaMarkdown(ev.texto, modo));
      linhas.push(`- ${partes.join(' | ')}`);
    }
  }
  return finalizarDiretiva(linhas, extras, completo);
};

export const serializarComparacao: SerializadorBloco<'comparacao'> = (bloco, { completo, anexarCabecalhoComum }) => {
  const d = bloco.data;
  const padrao = criarDadosComparacao();
  const linhas = [completo ? `:::comparacao #${bloco.id}` : ':::comparacao'];
  const extras: Record<string, unknown> = {};
  if (completo) anexarCabecalhoComum(linhas, extras);
  if (d.inicial.imagem) linhas.push(`inicial: ${d.inicial.imagem}`);
  if (d.revelada.imagem) linhas.push(`revelada: ${d.revelada.imagem}`);
  if (d.inicial.nome && (!completo || d.inicial.nome !== padrao.inicial.nome))
    linhas.push(`nome-inicial: ${d.inicial.nome}`);
  if (d.revelada.nome && (!completo || d.revelada.nome !== padrao.revelada.nome))
    linhas.push(`nome-revelada: ${d.revelada.nome}`);
  if (d.inicial.descricao) linhas.push(`descricao-inicial: ${d.inicial.descricao}`);
  if (d.revelada.descricao) linhas.push(`descricao-revelada: ${d.revelada.descricao}`);
  if (completo && d.inicial.credito) linhas.push(`credito-inicial: ${d.inicial.credito}`);
  if (completo && d.revelada.credito) linhas.push(`credito-revelada: ${d.revelada.credito}`);
  if (d.revelacao.direcao !== padrao.revelacao.direcao) linhas.push(`direcao: ${d.revelacao.direcao}`);
  if (d.revelacao.posicaoInicial !== padrao.revelacao.posicaoInicial)
    linhas.push(`posicao: ${d.revelacao.posicaoInicial}`);
  if (d.revelacao.modo !== padrao.revelacao.modo) linhas.push(`modo: ${d.revelacao.modo}`);
  if (d.revelacao.duracao !== padrao.revelacao.duracao) linhas.push(`duracao: ${d.revelacao.duracao}`);
  if (completo) {
    if (!igualJson(d.inicial.transformacao, padrao.inicial.transformacao))
      extras.transformacaoInicial = d.inicial.transformacao;
    if (!igualJson(d.revelada.transformacao, padrao.revelada.transformacao))
      extras.transformacaoRevelada = d.revelada.transformacao;
    if (d.anotacoes?.length) extras.anotacoes = d.anotacoes;
  }
  return finalizarDiretiva(linhas, extras, completo);
};

export const serializarAtividade: SerializadorBloco<'atividade'> = (bloco, { modo, completo, anexarCabecalhoComum }) => {
  const d = bloco.data;
  const tag = {
    quiz: 'quiz',
    votacao: 'poll',
    'resposta-aberta': 'open-response',
    'sequencia-grafo': 'graph-sequence',
  }[d.modalidade];
  const linhas = [completo ? `:::${tag} #${bloco.id}` : `:::${tag}`];
  const extras: Record<string, unknown> = {};
  if (completo) {
    anexarCabecalhoComum(linhas, extras);
    if (d.titulo) linhas.push(`titulo: ${converterInlineDeckParaMarkdown(d.titulo, modo)}`);
    if (d.referencias?.length) linhas.push(`referencias: ${d.referencias.join(', ')}`);
    if (d.gabarito?.length) linhas.push(`gabarito: ${d.gabarito.join(', ')}`);
    if (d.permiteTexto === false) linhas.push('permiteTexto: false');
    if (d.permiteImagem === true) linhas.push('permiteImagem: true');
    if (d.maxCaracteres !== undefined) linhas.push(`maxCaracteres: ${d.maxCaracteres}`);
    if (d.durationSeconds !== undefined) linhas.push(`durationSeconds: ${d.durationSeconds}`);
    if (d.maxStudents !== undefined) linhas.push(`maxStudents: ${d.maxStudents}`);
    if (linhas.length > 1) linhas.push('');
  } else if (d.titulo) {
    linhas.push(`# ${converterInlineDeckParaMarkdown(d.titulo, modo)}`, '');
  }
  if (d.pergunta) linhas.push(...converterInlineDeckParaMarkdown(d.pergunta, modo).split('\n'));
  if (d.opcoes?.length) {
    if (d.pergunta) linhas.push('');
    d.opcoes.forEach((op, idx) => {
      const marcada = d.modalidade === 'quiz' && d.indiceCorreto === idx ? 'x' : ' ';
      linhas.push(`- [${marcada}] ${converterInlineDeckParaMarkdown(op, modo)}`);
    });
  }
  return finalizarDiretiva(linhas, extras, completo);
};
