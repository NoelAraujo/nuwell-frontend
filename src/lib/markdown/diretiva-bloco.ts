/**
 * Parser das diretivas de bloco (`:::titulo`, `:::equacao`, `:::caixa`, `:::quiz` etc.),
 * com os campos, aparências e sub-blocos aceitos por cada tipo.
 */
import { completarDadosCena3d } from '../blocos/cena3d/modelo.ts';
import { completarDadosMovimento } from '../blocos/movimento/modelo.ts';
import { completarDadosArtigo } from '../blocos/artigo/modelo.ts';
import { completarDadosGrafos } from '../blocos/grafos/modelo.ts';
import { completarDadosFormas, validarDadosFormas } from '../blocos/formas/modelo.ts';
import {
  parsearDiretivaComparacao,
  parsearDiretivaDinamico,
  parsearDiretivaDispositivo,
  parsearDiretivaObjeto3d,
  parsearDiretivaVazado,
} from '../importacao/diretivasMarkdown.ts';
import { parsearBlocoAtividadeMarkdown } from '../blocos/atividade/parserMarkdown.ts';
import { lerSequencia } from '../blocos/atividade/sequenciaGrafo.ts';
import { PADROES_TIMELINE, type EventoTimeline } from '../blocos/timeline/modelo.ts';
import type { ListItem } from '../importacao/beamer-estrutura.ts';
import { lerCorpoDeDiretiva } from './diretivas.ts';
import { CAMPOS_JSON_DINAMICO } from './serializar.ts';
import {
  ABERTURA_CERCA,
  SEPARADOR_TABELA,
  converterInlineEstendido,
  dividirLinhaTabela,
  ehFechamentoCerca,
  lerBool,
  lerListaNumeros,
  lerNum,
  normalizarChave,
  parsearListaAninhada,
} from './texto.ts';
import type { BlocoParseado } from './tipos.ts';

/** Parseia qualquer diretiva de bloco (`:::titulo`, `:::equacao`, `:::caixa`, `:::quiz`, etc.). */
export function parsearDiretivaBloco(
  abertura: { nome: string; idExplicito?: string; resto: string },
  corpo: readonly string[],
  linhaInicio: number,
  linhaFim: number,
  idioma: 'pt-BR' | 'en-US',
  erros: (msg: string, linha: number) => void,
): BlocoParseado[] {
  const { nome, idExplicito, resto } = abertura;

  // 1. titulo
  if (nome === 'titulo' || nome === 'title') {
    const {
      json,
      kv,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['titulo', 'subtitulo', 'descricao', 'formatacao', 'aparenciaTitulo'],
        tipo: ['titulo', 'subtitulo', 'semsubtitulo', 'tipovisual', 'descricao'],
      },
      erros,
    );
    const tituloStr =
      typeof json?.titulo === 'string'
        ? json.titulo
        : converterInlineEstendido(kv.titulo ?? corpoRestante.join('\n').trim());
    const subStr = typeof json?.subtitulo === 'string' ? json.subtitulo : converterInlineEstendido(kv.subtitulo ?? '');
    const data: Record<string, unknown> = { titulo: tituloStr, subtitulo: subStr };
    const semSub = lerBool(kv.semsubtitulo);
    if (semSub) data.semSubtitulo = true;
    if (kv.tipovisual) data.tipoVisual = kv.tipovisual;
    if (typeof json?.descricao === 'string') data.descricao = json.descricao;
    else if (kv.descricao !== undefined) data.descricao = kv.descricao;
    if (json?.formatacao) data.formatacao = json.formatacao;
    return [
      { idExplicito, type: 'titulo', data, aparencia: apFinal, oculto, modoDiretiva: true, linhaInicio, linhaFim },
    ];
  }

  // 2. texto
  if (nome === 'texto' || nome === 'text') {
    const {
      json,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['texto', 'negrito', 'italico', 'aparenciaTitulo'],
      },
      erros,
    );
    const texto =
      typeof json?.texto === 'string' ? json.texto : converterInlineEstendido(corpoRestante.join('\n').trim());
    return [
      {
        idExplicito,
        type: 'texto',
        data: {
          texto,
          ...(typeof json?.negrito === 'boolean' ? { negrito: json.negrito } : {}),
          ...(typeof json?.italico === 'boolean' ? { italico: json.italico } : {}),
        },
        aparencia: apFinal,
        oculto,
        modoDiretiva: true,
        linhaInicio,
        linhaFim,
      },
    ];
  }

  // 3. lista
  if (nome === 'lista' || nome === 'list') {
    const {
      json,
      kv,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['estrutura', 'aparenciaTitulo'],
        tipo: [
          'titulo',
          'ordenada',
          'tamanhotitulo',
          'estilonumero',
          'inicio',
          'marcador',
          'cormarcador',
          'espacotitulo',
          'colunas',
          'disposicao',
          'separador',
          'solucoes',
        ],
      },
      erros,
    );
    const listaParsed = parsearListaAninhada(corpoRestante);
    const temAninhamento = listaParsed.estrutura.some((item) => item.filhos?.length);
    const estrutura = Array.isArray(json?.estrutura)
      ? (json.estrutura as ListItem[])
      : temAninhamento
        ? listaParsed.estrutura
        : undefined;
    const itens = (estrutura ?? listaParsed.estrutura).map((item) => item.texto);
    const data: Record<string, unknown> = {
      titulo: converterInlineEstendido(kv.titulo ?? ''),
      itens,
      ...(estrutura?.length ? { estrutura } : {}),
    };
    const ord = lerBool(kv.ordenada);
    if (ord !== undefined ? ord : listaParsed.ordenada) data.ordenada = true;
    if (kv.tamanhotitulo) data.tamanhoTitulo = kv.tamanhotitulo;
    if (kv.estilonumero) data.estiloNumero = kv.estilonumero;
    const inicio = lerNum(kv.inicio);
    if (inicio !== undefined) data.inicio = inicio;
    if (kv.marcador) data.marcador = kv.marcador;
    if (kv.cormarcador) data.corMarcador = kv.cormarcador;
    const espTit = lerNum(kv.espacotitulo);
    if (espTit !== undefined) data.espacoTitulo = espTit;
    const cols = lerNum(kv.colunas);
    if (cols === 1 || cols === 2) data.colunas = cols;
    if (kv.disposicao) data.disposicao = kv.disposicao;
    if (kv.separador) data.separador = kv.separador;
    if (kv.solucoes) data.solucoes = kv.solucoes;
    return [
      { idExplicito, type: 'lista', data, aparencia: apFinal, oculto, modoDiretiva: true, linhaInicio, linhaFim },
    ];
  }

  // 4. equacao
  if (nome === 'equacao' || nome === 'equation') {
    const {
      json,
      kv,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: [
          'anotacoes',
          'anotacoesEquacao',
          'grafico',
          'heatmap',
          'matriz',
          'vetor',
          'numerador',
          'denominador',
          'resultado',
          'aparenciaTitulo',
        ],
        tipo: [
          'legenda',
          'modoescrita',
          'tamanho',
          'alinhamento',
          'alinhamentovertical',
          'cor',
          'label',
          'numerada',
          'anotacoes',
          'linhasvisiveis',
          'funcao',
          'chute',
          'iteracoes',
          'amortecer',
        ],
      },
      erros,
    );
    let latexBruto = corpoRestante.join('\n').trim();
    if (latexBruto.startsWith('$$') && latexBruto.endsWith('$$') && latexBruto.length >= 4) {
      latexBruto = latexBruto.slice(2, -2).trim();
    }
    const data: Record<string, unknown> = {
      legenda: converterInlineEstendido(kv.legenda ?? ''),
    };
    if (json?.numerador !== undefined) {
      const legadoEsperado = `\\frac{${String(json.numerador ?? '')}}{${String(json.denominador ?? '')}}${json.resultado ? ` = ${String(json.resultado)}` : ''}`;
      if (latexBruto && latexBruto !== legadoEsperado) {
        data.latex = latexBruto;
      } else {
        data.numerador = json.numerador;
        if (json.denominador !== undefined) data.denominador = json.denominador;
        if (json.resultado !== undefined) data.resultado = json.resultado;
      }
    } else {
      data.latex = latexBruto;
    }
    if (kv.modoescrita) data.modoEscrita = kv.modoescrita;
    const tam = lerNum(kv.tamanho);
    if (tam !== undefined) data.tamanho = tam;
    if (kv.alinhamento) data.alinhamento = kv.alinhamento;
    if (kv.alinhamentovertical) data.alinhamentoVertical = kv.alinhamentovertical;
    if (kv.cor) data.cor = kv.cor;
    if (kv.label) data.label = kv.label;
    if (lerBool(kv.numerada)) data.numerada = true;
    if (typeof json?.anotacoes === 'string') data.anotacoes = json.anotacoes;
    else if (kv.anotacoes !== undefined) data.anotacoes = kv.anotacoes;
    const lv = lerNum(kv.linhasvisiveis);
    if (lv !== undefined) data.linhasVisiveis = lv;
    if (json?.matriz !== undefined) data.matriz = json.matriz;
    if (json?.vetor !== undefined) data.vetor = json.vetor;
    if (kv.funcao !== undefined) data.funcao = kv.funcao;
    const chute = lerNum(kv.chute);
    if (chute !== undefined) data.chute = chute;
    const iter = lerNum(kv.iteracoes);
    if (iter !== undefined) data.iteracoes = iter;
    const amort = lerBool(kv.amortecer);
    if (amort !== undefined) data.amortecer = amort;
    if (json?.anotacoesEquacao !== undefined) data.anotacoesEquacao = json.anotacoesEquacao;
    if (json?.grafico !== undefined) data.grafico = json.grafico;
    if (json?.heatmap !== undefined) data.heatmap = json.heatmap;
    return [
      { idExplicito, type: 'equacao', data, aparencia: apFinal, oculto, modoDiretiva: true, linhaInicio, linhaFim },
    ];
  }

  // 5. codigo
  if (nome === 'codigo' || nome === 'code') {
    const {
      json,
      kv,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        tags: ['ndjson'],
        json: ['atividades', 'aparenciaTitulo'],
        tipo: ['titulo', 'linguagem', 'numeracao', 'quebradelinha', 'compacto', 'executar', 'linhasdestacadas'],
      },
      erros,
    );
    let linguagem = kv.linguagem ?? '';
    let codigo: string;
    const idxFence = corpoRestante.findIndex((l) => ABERTURA_CERCA.test(l.trim()));
    if (idxFence >= 0) {
      const mf = ABERTURA_CERCA.exec(corpoRestante[idxFence]!.trim())!;
      const cerca = mf[1]!;
      linguagem = mf[2] || linguagem;
      const linhasCod: string[] = [];
      let j = idxFence + 1;
      let fechou = false;
      while (j < corpoRestante.length) {
        if (ehFechamentoCerca(corpoRestante[j]!.trim(), cerca)) {
          fechou = true;
          break;
        }
        linhasCod.push(corpoRestante[j]!);
        j += 1;
      }
      if (!fechou) erros(`Bloco de código sem fechamento ${cerca}.`, linhaInicio + 1 + idxFence);
      codigo = linhasCod.join('\n');
    } else {
      codigo = corpoRestante.join('\n').trim();
    }
    const data: Record<string, unknown> = { codigo, linguagem };
    if (kv.titulo !== undefined) data.titulo = kv.titulo;
    const num = lerBool(kv.numeracao);
    if (num !== undefined) data.numeracao = num;
    const quebra = lerBool(kv.quebradelinha);
    if (quebra !== undefined) data.quebraDeLinha = quebra;
    const comp = lerBool(kv.compacto);
    if (comp !== undefined) data.compacto = comp;
    const exec = lerBool(kv.executar);
    if (exec !== undefined) data.executar = exec;
    const dest = lerListaNumeros(kv.linhasdestacadas);
    if (dest?.length) data.linhasDestacadas = dest;
    if (json?.atividades !== undefined) data.atividades = json.atividades;
    return [
      { idExplicito, type: 'codigo', data, aparencia: apFinal, oculto, modoDiretiva: true, linhaInicio, linhaFim },
    ];
  }

  // 6. tabela
  if (nome === 'tabela' || nome === 'table') {
    const {
      json,
      kv,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['estilo', 'mapaCalor', 'grafico', 'aparenciaTitulo'],
        tipo: ['destaques'],
      },
      erros,
    );
    const linhasTab = corpoRestante.map((l) => l.trim()).filter(Boolean);
    let cabecalhos: string[] = [];
    const linhasDados: string[][] = [];
    if (linhasTab.length >= 2 && SEPARADOR_TABELA.test(linhasTab[1]!)) {
      cabecalhos = dividirLinhaTabela(linhasTab[0]!);
      for (let j = 2; j < linhasTab.length; j += 1) {
        const cels = dividirLinhaTabela(linhasTab[j]!);
        while (cels.length < cabecalhos.length) cels.push('');
        linhasDados.push(cels.slice(0, cabecalhos.length));
      }
    }
    const data: Record<string, unknown> = { cabecalhos, linhas: linhasDados };
    const dest = lerListaNumeros(kv.destaques);
    if (dest?.length) data.destaques = dest;
    if (json?.estilo !== undefined) data.estilo = json.estilo;
    if (json?.mapaCalor !== undefined) data.mapaCalor = json.mapaCalor;
    if (json?.grafico !== undefined) data.grafico = json.grafico;
    return [
      { idExplicito, type: 'tabela', data, aparencia: apFinal, oculto, modoDiretiva: true, linhaInicio, linhaFim },
    ];
  }

  // 7. citacao
  if (nome === 'citacao' || nome === 'quote') {
    const {
      kv,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['aparenciaTitulo'],
        tipo: ['fonte', 'source'],
      },
      erros,
    );
    const linhasCit = corpoRestante.map((l) => l.trim().replace(/^>\s?/, ''));
    const texto = converterInlineEstendido(linhasCit.join('\n').trim());
    const fonte = converterInlineEstendido(kv.fonte ?? kv.source ?? '');
    return [
      {
        idExplicito,
        type: 'citacao',
        data: { texto, fonte },
        aparencia: apFinal,
        oculto,
        modoDiretiva: true,
        linhaInicio,
        linhaFim,
      },
    ];
  }

  // 8. figura / tikz / mermaid
  if (nome === 'mermaid') {
    const {
      kv,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['aparenciaTitulo'],
        tipo: ['alt', 'legenda', 'estilolegenda', 'fonte'],
      },
      erros,
    );
    let fonte: string;
    const idxFence = corpoRestante.findIndex((l) => ABERTURA_CERCA.test(l.trim()));
    if (idxFence >= 0) {
      const mf = ABERTURA_CERCA.exec(corpoRestante[idxFence]!.trim())!;
      const cerca = mf[1]!;
      const linhasMermaid: string[] = [];
      let j = idxFence + 1;
      while (j < corpoRestante.length && !ehFechamentoCerca(corpoRestante[j]!.trim(), cerca)) {
        linhasMermaid.push(corpoRestante[j]!);
        j += 1;
      }
      fonte = linhasMermaid.join('\n');
    } else {
      fonte = corpoRestante.join('\n');
    }
    fonte = fonte
      .trim()
      .replace(/^```+\s*mermaid\s*\n?/i, '')
      .replace(/\n?```+\s*$/i, '')
      .trim();
    if (!fonte) erros('A diretiva :::mermaid está sem a fonte do diagrama.', linhaInicio);
    const data: Record<string, unknown> = {
      tipo: 'imagem',
      imagem: '',
      alt: kv.alt ?? 'Diagrama Mermaid',
      legenda: converterInlineEstendido(kv.legenda ?? ''),
      mermaid: fonte,
    };
    if (kv.estilolegenda) data.estiloLegenda = kv.estilolegenda;
    if (kv.fonte) data.fonte = kv.fonte;
    return [
      { idExplicito, type: 'figura', data, aparencia: apFinal, oculto, modoDiretiva: true, linhaInicio, linhaFim },
    ];
  }
  if (nome === 'figura' || nome === 'figure' || nome === 'tikz' || nome === 'pgfplots') {
    if (nome === 'tikz' || nome === 'pgfplots') {
      const codigo = corpo
        .join('\n')
        .trim()
        .replace(/^```\s*(?:tikz|pgfplots)?\s*\n([\s\S]*?)\n```\s*$/i, '$1')
        .trim();
      return [
        {
          idExplicito,
          type: 'figura',
          data: { tipo: 'imagem', imagem: '', alt: 'Diagrama TikZ', legenda: '', tikz: codigo },
          modoDiretiva: true,
          linhaInicio,
          linhaFim,
        },
      ];
    }
    const {
      json,
      kv,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['focoImagem', 'figuraModelo', 'edicaoFigura', 'aparenciaTitulo'],
        tipo: [
          'imagem',
          'alt',
          'legenda',
          'estilolegenda',
          'posicaolegenda',
          'fundolegenda',
          'contrasteautomaticolegenda',
          'veulegenda',
          'rotulolegenda',
          'fonte',
          'sangria',
          'rotulossangria',
          'ampliacaoimagem',
          'escalaimagem',
          'tikzmotor',
          'tikzbibliotecas',
          'opcoeslatex',
        ],
      },
      erros,
    );
    let tikz: string | undefined;
    let mermaid: string | undefined;
    const idxFence = corpoRestante.findIndex((l) => ABERTURA_CERCA.test(l.trim()));
    if (idxFence >= 0) {
      const mf = ABERTURA_CERCA.exec(corpoRestante[idxFence]!.trim())!;
      const cerca = mf[1]!;
      const linguagemCerca = (mf[2] ?? '').toLowerCase();
      const linhasFonte: string[] = [];
      let j = idxFence + 1;
      while (j < corpoRestante.length && !ehFechamentoCerca(corpoRestante[j]!.trim(), cerca)) {
        linhasFonte.push(corpoRestante[j]!);
        j += 1;
      }
      if (linguagemCerca === 'mermaid') mermaid = linhasFonte.join('\n');
      else tikz = linhasFonte.join('\n');
    }
    const data: Record<string, unknown> = {
      tipo: 'imagem',
      imagem: kv.imagem ?? '',
      alt: kv.alt ?? '',
      legenda: converterInlineEstendido(kv.legenda ?? ''),
    };
    if (kv.estilolegenda) data.estiloLegenda = kv.estilolegenda;
    if (kv.posicaolegenda) data.posicaoLegenda = kv.posicaolegenda;
    if (kv.fundolegenda) data.fundoLegenda = kv.fundolegenda;
    const contr = lerBool(kv.contrasteautomaticolegenda);
    if (contr !== undefined) data.contrasteAutomaticoLegenda = contr;
    const veu = lerNum(kv.veulegenda);
    if (veu !== undefined) data.veuLegenda = veu;
    const rot = lerBool(kv.rotulolegenda);
    if (rot !== undefined) data.rotuloLegenda = rot;
    if (kv.fonte) data.fonte = kv.fonte;
    const sang = lerBool(kv.sangria);
    if (sang !== undefined) data.sangria = sang;
    const rotSang = lerBool(kv.rotulossangria);
    if (rotSang !== undefined) data.rotulosSangria = rotSang;
    const amp = lerNum(kv.ampliacaoimagem);
    if (amp !== undefined) data.ampliacaoImagem = amp;
    const esc = lerNum(kv.escalaimagem);
    if (esc !== undefined) data.escalaImagem = esc;
    if (kv.tikzmotor) data.tikzMotor = kv.tikzmotor;
    if (kv.tikzbibliotecas)
      data.tikzBibliotecas = kv.tikzbibliotecas
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    if (kv.opcoeslatex) data.opcoesLatex = kv.opcoeslatex;
    if (tikz) data.tikz = tikz;
    if (mermaid) data.mermaid = mermaid;
    if (json?.focoImagem !== undefined) data.focoImagem = json.focoImagem;
    if (json?.figuraModelo !== undefined) data.figuraModelo = json.figuraModelo;
    if (json?.edicaoFigura !== undefined) data.edicaoFigura = json.edicaoFigura;
    return [
      { idExplicito, type: 'figura', data, aparencia: apFinal, oculto, modoDiretiva: true, linhaInicio, linhaFim },
    ];
  }

  // 9. indicador
  if (nome === 'indicador' || nome === 'metric') {
    const {
      kv,
      aparencia: apFinal,
      oculto,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['aparenciaTitulo'],
        tipo: ['valor', 'value', 'unidade', 'unit', 'legenda', 'caption', 'label'],
      },
      erros,
    );
    const valorBruto = (kv.valor ?? kv.value ?? '0').trim();
    const valor =
      !valorBruto.includes('$') && /\\[a-zA-Z]+/.test(valorBruto)
        ? `$${valorBruto}$`
        : converterInlineEstendido(valorBruto);
    const unidadeBruta = (kv.unidade ?? kv.unit ?? '').trim();
    const unidade = !unidadeBruta ? '' : /^[%°º'"]/.test(unidadeBruta) ? unidadeBruta : ` ${unidadeBruta}`;
    const legenda = converterInlineEstendido(kv.legenda ?? kv.caption ?? kv.label ?? '');
    return [
      {
        idExplicito,
        type: 'indicador',
        data: { valor, unidade, legenda },
        aparencia: apFinal,
        oculto,
        modoDiretiva: true,
        linhaInicio,
        linhaFim,
      },
    ];
  }

  // 10. caixa / alerta / exemplo
  if (['caixa', 'box', 'alerta', 'alert', 'exemplo', 'example'].includes(nome)) {
    const estilo =
      nome === 'alerta' || nome === 'alert'
        ? 'alerta'
        : nome === 'exemplo' || nome === 'example'
          ? 'exemplo'
          : 'normal';
    const {
      json,
      kv,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['conteudo', 'aparenciaTitulo'],
        tipo: ['titulo', 'title', 'visual'],
      },
      erros,
    );
    const titulo = converterInlineEstendido(kv.titulo ?? kv.title ?? resto);
    const texto = converterInlineEstendido(corpoRestante.join('\n').trim());
    const data: Record<string, unknown> = { titulo, texto, estilo };
    if (kv.visual) data.visual = kv.visual;
    if (Array.isArray(json?.conteudo)) data.conteudo = json.conteudo;
    return [
      { idExplicito, type: 'caixa', data, aparencia: apFinal, oculto, modoDiretiva: true, linhaInicio, linhaFim },
    ];
  }

  if (nome === 'grafos' || nome === 'graphs') {
    const {
      json,
      aparencia: apFinal,
      oculto,
    } = lerCorpoDeDiretiva(corpo, linhaInicio, { json: ['cena', 'aparenciaTitulo'], tipo: [] }, erros);
    const data = { ...completarDadosGrafos((json?.cena ?? {}) as Record<string, unknown>) };
    return [
      { idExplicito, type: 'grafos', data, aparencia: apFinal, oculto, modoDiretiva: true, linhaInicio, linhaFim },
    ];
  }
  if (nome === 'artigo') {
    const {
      json,
      aparencia: apFinal,
      oculto,
    } = lerCorpoDeDiretiva(corpo, linhaInicio, { json: ['dados', 'aparenciaTitulo'], tipo: [] }, erros);
    const data = { ...completarDadosArtigo((json?.dados ?? {}) as Record<string, unknown>) };
    return [
      { idExplicito, type: 'artigo', data, aparencia: apFinal, oculto, modoDiretiva: true, linhaInicio, linhaFim },
    ];
  }
  if (nome === 'cena3d' || nome === 'scene3d') {
    const {
      json,
      aparencia: apFinal,
      oculto,
    } = lerCorpoDeDiretiva(corpo, linhaInicio, { json: ['cena', 'aparenciaTitulo'], tipo: [] }, erros);
    const data = { ...completarDadosCena3d((json?.cena ?? {}) as Record<string, unknown>) };
    return [
      { idExplicito, type: 'cena3d', data, aparencia: apFinal, oculto, modoDiretiva: true, linhaInicio, linhaFim },
    ];
  }
  if (nome === 'movimento' || nome === 'motion') {
    const {
      json,
      aparencia: apFinal,
      oculto,
    } = lerCorpoDeDiretiva(corpo, linhaInicio, { json: ['cena', 'aparenciaTitulo'], tipo: [] }, erros);
    const data = { ...completarDadosMovimento(json?.cena) };
    return [
      { idExplicito, type: 'movimento', data, aparencia: apFinal, oculto, modoDiretiva: true, linhaInicio, linhaFim },
    ];
  }
  // formas: a cena vai inteira num bloco JSON
  if (nome === 'formas' || nome === 'shapes') {
    const {
      json,
      aparencia: apFinal,
      oculto,
    } = lerCorpoDeDiretiva(corpo, linhaInicio, { json: ['cena', 'aparenciaTitulo'], tipo: [] }, erros);
    const cena = (json?.cena ?? { passos: 1 }) as Record<string, unknown>;
    // Cena inválida segue crua, para o validador apontar o campo em vez de descartá-lo.
    const data = validarDadosFormas(cena) ? cena : (completarDadosFormas(cena) as unknown as Record<string, unknown>);
    return [
      { idExplicito, type: 'formas', data, aparencia: apFinal, oculto, modoDiretiva: true, linhaInicio, linhaFim },
    ];
  }

  // 11. relogio
  if (nome === 'relogio' || nome === 'relógio' || nome === 'clock' || nome === 'cronometro' || nome === 'cronômetro') {
    const {
      kv,
      aparencia: apFinal,
      oculto,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['aparenciaTitulo'],
        tipo: ['modo', 'titulo', 'duracaosegundos', 'duracao', 'mostrarsegundos', 'mostrardata', 'formato12h'],
      },
      erros,
    );
    const modo = kv.modo === 'relogio' || nome === 'clock' ? 'relogio' : 'cronometro';
    const dur = lerNum(kv.duracaosegundos ?? kv.duracao);
    const seg = lerBool(kv.mostrarsegundos);
    const dataFlag = lerBool(kv.mostrardata);
    const f12 = lerBool(kv.formato12h);
    const data: Record<string, unknown> = {
      modo,
      ...(kv.titulo ? { titulo: kv.titulo } : {}),
      ...(dur !== undefined && dur > 0 ? { duracaoSegundos: Math.floor(dur) } : {}),
      ...(seg !== undefined ? { mostrarSegundos: seg } : {}),
      ...(dataFlag ? { mostrarData: true } : {}),
      ...(f12 ? { formato12h: true } : {}),
    };
    return [
      { idExplicito, type: 'relogio', data, aparencia: apFinal, oculto, modoDiretiva: true, linhaInicio, linhaFim },
    ];
  }

  // 12. video
  if (nome === 'video' || nome === 'vídeo') {
    const {
      kv,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['aparenciaTitulo'],
        tipo: ['url', 'src', 'legenda', 'caption', 'poster', 'loop', 'mudo', 'muted'],
      },
      erros,
    );
    const urlLinha = corpoRestante.map((l) => l.trim()).find(Boolean) ?? '';
    const url = kv.url ?? kv.src ?? urlLinha;
    const legenda = kv.legenda ?? kv.caption;
    const loop = lerBool(kv.loop);
    const mudo = lerBool(kv.mudo ?? kv.muted);
    const data: Record<string, unknown> = {
      url,
      ...(legenda ? { legenda } : {}),
      ...(kv.poster ? { poster: kv.poster } : {}),
      ...(loop ? { loop: true } : {}),
      ...(mudo ? { mudo: true } : {}),
    };
    return [
      { idExplicito, type: 'video', data, aparencia: apFinal, oculto, modoDiretiva: true, linhaInicio, linhaFim },
    ];
  }

  // 13. timeline
  if (nome === 'timeline' || nome === 'linha-do-tempo') {
    const {
      json,
      kv,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['eventos', 'aparenciaTitulo'],
        tipo: [
          'linha',
          'visaolinha',
          'transicao',
          'orientacao',
          'escala',
          'detalhe',
          'marcador',
          'estilo',
          'cor',
          'destaque',
          'revelacao',
        ],
      },
      erros,
    );
    const eventosTexto: EventoTimeline[] = corpoRestante
      .map((l) => l.trim().replace(/^[-*]\s+/, ''))
      .filter(Boolean)
      .map((item, idx) => {
        const p = item.split('|').map((s) => s.trim());
        const textoEv = converterInlineEstendido(p[2] ?? '');
        return {
          quando: p[0] || String(idx + 1),
          titulo: converterInlineEstendido(p[1] || p[0] || ''),
          ...(textoEv ? { texto: textoEv } : {}),
        };
      });
    const eventos: EventoTimeline[] = Array.isArray(json?.eventos)
      ? [...(json.eventos as EventoTimeline[]), ...eventosTexto]
      : eventosTexto;
    const data: Record<string, unknown> = { ...PADROES_TIMELINE, eventos };
    if (kv.linha) data.linha = kv.linha;
    if (kv.visaolinha) data.visaoLinha = kv.visaolinha;
    if (kv.transicao) data.transicao = kv.transicao;
    if (kv.orientacao) data.orientacao = kv.orientacao;
    if (kv.escala) data.escala = kv.escala;
    const det = lerBool(kv.detalhe);
    if (det !== undefined) data.detalhe = det;
    if (kv.marcador) data.marcador = kv.marcador;
    if (kv.estilo) data.estilo = kv.estilo;
    if (kv.cor) data.cor = kv.cor;
    const dest = lerNum(kv.destaque);
    if (dest !== undefined) data.destaque = dest;
    if (kv.revelacao) data.revelacao = kv.revelacao;
    return [
      { idExplicito, type: 'timeline', data, aparencia: apFinal, oculto, modoDiretiva: true, linhaInicio, linhaFim },
    ];
  }

  // 14. comparacao
  if (['comparacao', 'comparação', 'comparison', 'compare'].includes(nome)) {
    const {
      json,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['transformacaoInicial', 'transformacaoRevelada', 'anotacoes', 'aparenciaTitulo'],
      },
      erros,
    );
    const dados = parsearDiretivaComparacao(corpoRestante);
    // Suporta credito-inicial / credito-revelada também
    for (const l of corpoRestante) {
      const m = /^([^:]+):\s*(.*)$/.exec(l.trim());
      if (!m) continue;
      const k = normalizarChave(m[1]!);
      if (k === 'creditoinicial') dados.inicial.credito = m[2]!.trim();
      else if (k === 'creditorevelada') dados.revelada.credito = m[2]!.trim();
    }
    if (json?.transformacaoInicial)
      dados.inicial.transformacao = json.transformacaoInicial as typeof dados.inicial.transformacao;
    if (json?.transformacaoRevelada)
      dados.revelada.transformacao = json.transformacaoRevelada as typeof dados.revelada.transformacao;
    if (Array.isArray(json?.anotacoes)) dados.anotacoes = json.anotacoes as typeof dados.anotacoes;
    return [
      {
        idExplicito,
        type: 'comparacao',
        data: dados as unknown as Record<string, unknown>,
        aparencia: apFinal,
        oculto,
        modoDiretiva: true,
        linhaInicio,
        linhaFim,
      },
    ];
  }

  // 15. dinamico
  if (['dinamico', 'dinâmico', 'fundo-dinamico', 'dynamic', 'dynamic-bg', 'dynamic-background'].includes(nome)) {
    const {
      json,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: [...CAMPOS_JSON_DINAMICO, 'aparenciaTitulo'],
      },
      erros,
    );
    const dados = parsearDiretivaDinamico(corpoRestante, idioma);
    for (const l of corpoRestante) {
      const m = /^([^:]+):\s*(.*)$/.exec(l.trim());
      if (!m) continue;
      const k = normalizarChave(m[1]!);
      const v = m[2]!.trim();
      if (k === 'suavidade') {
        const n = lerNum(v);
        if (n !== undefined) dados.suavidade = n;
      } else if (k === 'grao') {
        const n = lerNum(v);
        if (n !== undefined) dados.grao = n;
      }
    }
    for (const k of CAMPOS_JSON_DINAMICO) {
      if (json?.[k] !== undefined) Object.assign(dados, { [k]: json[k] });
    }
    return [
      {
        idExplicito,
        type: 'dinamico',
        data: dados as unknown as Record<string, unknown>,
        aparencia: apFinal,
        oculto,
        modoDiretiva: true,
        linhaInicio,
        linhaFim,
      },
    ];
  }

  // 16. dispositivo
  if (['dispositivo', 'device', 'mockup'].includes(nome)) {
    const {
      json,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['telas', 'deslocamento', 'comportamento', 'poster', 'aparenciaTitulo'],
      },
      erros,
    );
    const dados = parsearDiretivaDispositivo(corpoRestante);
    for (const l of corpoRestante) {
      const m = /^([^:]+):\s*(.*)$/.exec(l.trim());
      if (!m) continue;
      const k = normalizarChave(m[1]!);
      const v = m[2]!.trim();
      if (k === 'reflexo') {
        const n = lerNum(v);
        if (n !== undefined) dados.reflexo = n;
      } else if (k === 'sombra') {
        const b = lerBool(v);
        if (b !== undefined) dados.sombra = b;
      } else if (k === 'sangria') {
        const b = lerBool(v);
        if (b !== undefined) dados.sangria = b;
      } else if (k === 'rotulossangria') {
        const b = lerBool(v);
        if (b !== undefined) dados.rotulosSangria = b;
      } else if (k === 'abertura') {
        const n = lerNum(v);
        if (n !== undefined) dados.pose.abertura = n;
      }
    }
    if (json?.telas) dados.telas = json.telas as typeof dados.telas;
    if (json?.deslocamento) dados.deslocamento = json.deslocamento as typeof dados.deslocamento;
    if (json?.comportamento) dados.comportamento = json.comportamento as typeof dados.comportamento;
    if (json?.poster) dados.poster = json.poster as typeof dados.poster;
    return [
      {
        idExplicito,
        type: 'dispositivo',
        data: dados as unknown as Record<string, unknown>,
        aparencia: apFinal,
        oculto,
        modoDiretiva: true,
        linhaInicio,
        linhaFim,
      },
    ];
  }

  // 17. vazado
  if (['vazado', 'texto-vazado', 'cutout', 'cutout-text'].includes(nome)) {
    const {
      json,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['texto', 'fundo', 'visual', 'veu', 'efeitos', 'movimento', 'tela', 'aparenciaTitulo'],
      },
      erros,
    );
    const dados = parsearDiretivaVazado(corpoRestante, idioma);
    if (typeof json?.texto === 'string') dados.texto = json.texto;
    if (json?.fundo && typeof json.fundo === 'object') Object.assign(dados.fundo, json.fundo);
    if (json?.visual && typeof json.visual === 'object') Object.assign(dados.visual, json.visual);
    if (json?.veu && typeof json.veu === 'object') Object.assign(dados.veu, json.veu);
    if (json?.efeitos && typeof json.efeitos === 'object') Object.assign(dados.efeitos, json.efeitos);
    if (json?.movimento && typeof json.movimento === 'object') Object.assign(dados.movimento, json.movimento);
    if (json?.tela && typeof json.tela === 'object') Object.assign(dados.tela, json.tela);
    return [
      {
        idExplicito,
        type: 'vazado',
        data: dados as unknown as Record<string, unknown>,
        aparencia: apFinal,
        oculto,
        modoDiretiva: true,
        linhaInicio,
        linhaFim,
      },
    ];
  }

  // 18. objeto3d
  if (['objeto3d', 'objeto-3d', 'object3d', 'object-3d', '3d'].includes(nome)) {
    const {
      json,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: [
          'modelo',
          'exigeAtribuicao',
          'camera',
          'luz',
          'fundo',
          'animacao',
          'rotacao',
          'rotulos',
          'poster',
          'aparenciaTitulo',
        ],
      },
      erros,
    );
    const dados = parsearDiretivaObjeto3d(corpoRestante);
    if (json?.modelo && typeof json.modelo === 'object') Object.assign(dados.modelo, json.modelo);
    if (typeof json?.exigeAtribuicao === 'boolean') dados.credito.exigeAtribuicao = json.exigeAtribuicao;
    if (json?.camera && typeof json.camera === 'object') Object.assign(dados.camera, json.camera);
    if (json?.luz && typeof json.luz === 'object') Object.assign(dados.luz, json.luz);
    if (json?.fundo && typeof json.fundo === 'object') Object.assign(dados.fundo, json.fundo);
    if (json?.animacao && typeof json.animacao === 'object') Object.assign(dados.animacao, json.animacao);
    if (json?.rotacao && typeof json.rotacao === 'object') Object.assign(dados.rotacao, json.rotacao);
    if (Array.isArray(json?.rotulos)) dados.rotulos = json.rotulos as typeof dados.rotulos;
    if (json?.poster) dados.poster = json.poster as typeof dados.poster;
    return [
      {
        idExplicito,
        type: 'objeto3d',
        data: dados as unknown as Record<string, unknown>,
        aparencia: apFinal,
        oculto,
        modoDiretiva: true,
        linhaInicio,
        linhaFim,
      },
    ];
  }

  // 19. atividade (quiz / poll / open-response)
  if (['quiz', 'pool', 'poll', 'enquete', 'votacao', 'open-response', 'resposta-aberta', 'graph-sequence', 'sequencia-grafo', 'atividade'].includes(nome)) {
    const {
      kv,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['aparenciaTitulo'],
        tipo: [
          'titulo',
          'referencias',
          'permitetexto',
          'permiteimagem',
          'maxcaracteres',
          'gabarito',
          'durationseconds',
          'maxstudents',
        ],
      },
      erros,
    );
    const mdAtividade = [`:::${nome}`, ...corpoRestante, ':::'].join('\n');
    const parseada = parsearBlocoAtividadeMarkdown(mdAtividade, { idioma });
    if (!parseada.ok) {
      erros(`Diretiva de atividade inválida: ${parseada.erro}`, linhaInicio);
      return [];
    }
    const dados: Record<string, unknown> = { ...parseada.dados };
    if (kv.titulo !== undefined) dados.titulo = converterInlineEstendido(kv.titulo);
    if (kv.referencias) {
      dados.referencias = kv.referencias
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
    const pTxt = lerBool(kv.permitetexto);
    if (pTxt !== undefined) dados.permiteTexto = pTxt;
    const pImg = lerBool(kv.permiteimagem);
    if (pImg !== undefined) dados.permiteImagem = pImg;
    const maxC = lerNum(kv.maxcaracteres);
    if (maxC !== undefined) dados.maxCaracteres = maxC;
    if (kv.gabarito) dados.gabarito = lerSequencia(kv.gabarito);
    const dur = lerNum(kv.durationseconds);
    if (dur !== undefined) dados.durationSeconds = dur;
    const maxS = lerNum(kv.maxstudents);
    if (maxS !== undefined) dados.maxStudents = maxS;

    const saida: BlocoParseado[] = parseada.blocosApoio.map((b) => ({
      idExplicito: b.id,
      type: b.type,
      data: b.data as unknown as Record<string, unknown>,
      modoDiretiva: false,
      linhaInicio,
      linhaFim,
    }));
    saida.push({
      idExplicito,
      type: 'atividade',
      data: dados,
      aparencia: apFinal,
      oculto,
      modoDiretiva: true,
      linhaInicio,
      linhaFim,
    });
    return saida;
  }

  // 20. fonte
  if (nome === 'fonte' || nome === 'source') {
    const {
      kv,
      aparencia: apFinal,
      oculto,
      corpoRestante,
    } = lerCorpoDeDiretiva(
      corpo,
      linhaInicio,
      {
        json: ['aparenciaTitulo'],
        tipo: ['formato', 'motivo'],
      },
      erros,
    );
    return [
      {
        idExplicito,
        type: 'fonte',
        data: { formato: 'latex', codigo: corpoRestante.join('\n'), motivo: kv.motivo ?? '' },
        aparencia: apFinal,
        oculto,
        modoDiretiva: true,
        linhaInicio,
        linhaFim,
      },
    ];
  }

  erros(`Diretiva desconhecida "::: ${nome}".`, linhaInicio);
  return [];
}
