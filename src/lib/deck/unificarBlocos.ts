import type { Block, BlockType, EstiloLegenda, Slide } from '../types.ts';
import type { ConteudoCaixa, ListItem } from '../importacao/beamer-estrutura.ts';
import { LIMITES_ATIVIDADE } from '../blocos/atividade/modelo.ts';
import { LIMITES_ANOTACOES } from '../math/annotations/document.ts';
import { equationLatex } from '../math/equationLatex.ts';
import { unirEquacoes } from './unirEquacoes.ts';

type BlocoPorTipo<T extends BlockType> = Extract<Block, { type: T }>;
type TipoAutocontidoComRotulo = 'video' | 'relogio' | 'atividade' | 'grafos' | 'cena3d' | 'dinamico';

export type ModoUnificacao =
  | 'alinhar-equacoes'
  | 'legendar-equacao'
  | 'legendar-figura'
  | 'absorver-em-titulo'
  | 'concatenar-texto'
  | 'mesclar-listas'
  | 'enriquecer-lista'
  | 'absorver-em-caixa'
  | 'concatenar-codigo'
  | 'rotular-codigo'
  | 'enriquecer-citacao'
  | 'legendar-indicador'
  | 'rotular-autocontido';

export type ResultadoPodeUnificar =
  | {
      ok: true;
      modo: ModoUnificacao;
      tipoDestino: BlockType;
      descricao: string;
    }
  | {
      ok: false;
      motivo: string;
    };

const TIPOS_PROIBIDOS: ReadonlySet<BlockType> = new Set([
  'objeto3d',
  'dispositivo',
  'timeline',
  'formas',
  'movimento',
  'comparacao',
  'vazado',
  'fonte',
]);

const TIPOS_AUTOCONTIDOS_COM_ROTULO: ReadonlySet<BlockType> = new Set([
  'video',
  'relogio',
  'atividade',
  'grafos',
  'cena3d',
  'dinamico',
]);

const TIPOS_TEXTO_SIMPLES: ReadonlySet<BlockType> = new Set(['titulo', 'texto']);
const TIPOS_ACEITOS_EM_CAIXA: ReadonlySet<BlockType> = new Set(['titulo', 'texto', 'lista', 'equacao']);
const TIPOS_ACEITOS_EM_FIGURA: ReadonlySet<BlockType> = new Set(['titulo', 'texto', 'citacao']);

function juntar(partes: readonly (string | undefined)[], separador: string): string {
  return partes
    .map((parte) => parte?.trim() ?? '')
    .filter(Boolean)
    .join(separador);
}

function partesDoTitulo(bloco: BlocoPorTipo<'titulo'>): { principal: string; extras: string[] } {
  const principal = bloco.data.titulo.trim();
  const extras = [bloco.data.semSubtitulo ? '' : bloco.data.subtitulo.trim(), bloco.data.descricao?.trim() ?? ''].filter(
    Boolean,
  );
  return { principal, extras };
}

function textoDoBlocoSimples(
  bloco: BlocoPorTipo<'titulo'> | BlocoPorTipo<'texto'>,
  separador = '\n',
): string {
  if (bloco.type === 'texto') return bloco.data.texto.trim();
  const { principal, extras } = partesDoTitulo(bloco);
  return juntar([principal, ...extras], separador);
}

function clonarItensEstrutura(itens: readonly ListItem[]): ListItem[] {
  return itens.map((item) => ({
    ...item,
    ...(item.filhos ? { filhos: clonarItensEstrutura(item.filhos) } : {}),
  }));
}

function textoDosItens(itens: readonly ListItem[]): string[] {
  const linhas: string[] = [];
  for (const item of itens) {
    if (item.texto.trim()) linhas.push(item.texto.trim());
    if (item.filhos?.length) linhas.push(...textoDosItens(item.filhos));
  }
  return linhas;
}

function resumoConteudoCaixa(conteudo: readonly ConteudoCaixa[]): string {
  return conteudo
    .map((parte) => {
      if (parte.tipo === 'texto') return parte.texto.trim();
      if (parte.tipo === 'equacao') return parte.latex.trim() ? `$$${parte.latex.trim()}$$` : '';
      return textoDosItens(parte.estrutura).join('\n');
    })
    .filter(Boolean)
    .join('\n');
}

function equacaoSimples(bloco: BlocoPorTipo<'equacao'>): boolean {
  return !bloco.data.grafico?.ativo && !bloco.data.heatmap?.ativo && !bloco.data.label;
}

function limitesAnotacoesEquacaoOk(equacoes: readonly BlocoPorTipo<'equacao'>[]): boolean {
  let comentarios = 0;
  let alvos = 0;
  let marcas = 0;
  for (const eq of equacoes) {
    const doc = eq.data.anotacoesEquacao;
    if (!doc) continue;
    comentarios += doc.comentarios.length;
    alvos += doc.alvos.length;
    marcas += doc.marcas?.length ?? 0;
  }
  return (
    comentarios <= LIMITES_ANOTACOES.comentarios &&
    alvos <= LIMITES_ANOTACOES.alvos &&
    marcas <= LIMITES_ANOTACOES.marcas
  );
}

function linguagemNormalizada(bloco: BlocoPorTipo<'codigo'>): string {
  return (bloco.data.linguagem ?? '').trim().toLowerCase();
}

function avaliarHomogeneos(blocos: readonly Block[]): ResultadoPodeUnificar {
  const tipo = blocos[0]!.type;

  if (tipo === 'equacao') {
    const equacoes = blocos as readonly BlocoPorTipo<'equacao'>[];
    if (equacoes.some((eq) => !equacaoSimples(eq))) {
      return { ok: false, motivo: 'Equações com gráfico, mapa de calor ou rótulo não podem ser unificadas.' };
    }
    if (!limitesAnotacoesEquacaoOk(equacoes)) {
      return { ok: false, motivo: 'As anotações combinadas excedem o limite permitido para uma equação.' };
    }
    return {
      ok: true,
      modo: 'alinhar-equacoes',
      tipoDestino: 'equacao',
      descricao: 'Unir equações em um único ambiente alinhado.',
    };
  }

  if (tipo === 'texto') {
    return {
      ok: true,
      modo: 'concatenar-texto',
      tipoDestino: 'texto',
      descricao: 'Concatenar blocos de texto.',
    };
  }

  if (tipo === 'lista') {
    return {
      ok: true,
      modo: 'mesclar-listas',
      tipoDestino: 'lista',
      descricao: 'Mesclar itens das listas em uma única lista.',
    };
  }

  if (tipo === 'titulo') {
    return {
      ok: true,
      modo: 'absorver-em-titulo',
      tipoDestino: 'titulo',
      descricao: 'Combinar títulos em subtítulo ou descrição.',
    };
  }

  if (tipo === 'codigo') {
    const codigos = blocos as readonly BlocoPorTipo<'codigo'>[];
    const base = linguagemNormalizada(codigos[0]!);
    if (codigos.some((bloco) => linguagemNormalizada(bloco) !== base)) {
      return { ok: false, motivo: 'Blocos de código com linguagens diferentes não podem ser unificados.' };
    }
    return {
      ok: true,
      modo: 'concatenar-codigo',
      tipoDestino: 'codigo',
      descricao: 'Concatenar blocos de código da mesma linguagem.',
    };
  }

  return { ok: false, motivo: `Blocos do tipo "${tipo}" não podem ser unificados entre si.` };
}

/** Verifica se a seleção de blocos possui uma unificação semântica válida. */
export function podeUnificarBlocos(blocos: Block[]): ResultadoPodeUnificar {
  if (blocos.length < 2) {
    return { ok: false, motivo: 'Selecione pelo menos dois blocos para unificar.' };
  }

  const proibido = blocos.find((bloco) => TIPOS_PROIBIDOS.has(bloco.type));
  if (proibido) {
    return { ok: false, motivo: `Blocos do tipo "${proibido.type}" não podem ser unificados.` };
  }

  const tiposDistintos = new Set(blocos.map((bloco) => bloco.type));
  if (tiposDistintos.size === 1) {
    return avaliarHomogeneos(blocos);
  }

  if (blocos.some((bloco) => bloco.type === 'tabela')) {
    return { ok: false, motivo: 'Blocos de tabela não possuem campo de título ou legenda para unificação.' };
  }

  // Apenas titulo + texto
  if ([...tiposDistintos].every((tipo) => TIPOS_TEXTO_SIMPLES.has(tipo))) {
    return {
      ok: true,
      modo: 'absorver-em-titulo',
      tipoDestino: 'titulo',
      descricao: 'Absorver texto no subtítulo ou descrição do título.',
    };
  }

  // Caixa + titulo/texto/lista/equacao
  const caixas = blocos.filter((bloco) => bloco.type === 'caixa');
  if (caixas.length > 0) {
    if (caixas.length > 1) {
      return { ok: false, motivo: 'Não é possível unificar múltiplas caixas.' };
    }
    const outros = blocos.filter((bloco) => bloco.type !== 'caixa');
    if (outros.every((bloco) => TIPOS_ACEITOS_EM_CAIXA.has(bloco.type))) {
      return {
        ok: true,
        modo: 'absorver-em-caixa',
        tipoDestino: 'caixa',
        descricao: 'Incorporar blocos ao conteúdo da caixa.',
      };
    }
    return { ok: false, motivo: 'A caixa aceita apenas título, texto, lista ou equação na unificação.' };
  }

  // Figura + titulo/texto/citacao
  const figuras = blocos.filter((bloco) => bloco.type === 'figura');
  if (figuras.length > 0) {
    if (figuras.length > 1) {
      return { ok: false, motivo: 'Não é possível unificar múltiplas figuras.' };
    }
    const outros = blocos.filter((bloco) => bloco.type !== 'figura');
    if (outros.every((bloco) => TIPOS_ACEITOS_EM_FIGURA.has(bloco.type))) {
      return {
        ok: true,
        modo: 'legendar-figura',
        tipoDestino: 'figura',
        descricao: 'Incorporar texto ou citação como legenda da figura.',
      };
    }
    return { ok: false, motivo: 'A figura aceita apenas título, texto ou citação como legenda.' };
  }

  // Para os demais hospedeiros, exige exatamente 1 bloco não-(titulo/texto)
  const hospedeiros = blocos.filter((bloco) => !TIPOS_TEXTO_SIMPLES.has(bloco.type));
  if (hospedeiros.length !== 1) {
    return { ok: false, motivo: 'Combinação de tipos incompatível para unificação semântica.' };
  }

  const hospedeiro = hospedeiros[0]!;
  const secundarios = blocos.filter((bloco) => bloco !== hospedeiro);

  if (hospedeiro.type === 'equacao') {
    return {
      ok: true,
      modo: 'legendar-equacao',
      tipoDestino: 'equacao',
      descricao: 'Incorporar texto à legenda ou anotações da equação.',
    };
  }

  if (hospedeiro.type === 'lista') {
    return {
      ok: true,
      modo: 'enriquecer-lista',
      tipoDestino: 'lista',
      descricao: 'Incorporar título ou itens de texto à lista.',
    };
  }

  if (hospedeiro.type === 'codigo') {
    if (secundarios.every((bloco) => bloco.type === 'titulo')) {
      return {
        ok: true,
        modo: 'rotular-codigo',
        tipoDestino: 'codigo',
        descricao: 'Aplicar título ao bloco de código.',
      };
    }
    return { ok: false, motivo: 'Blocos de código aceitam apenas título ou outro código da mesma linguagem.' };
  }

  if (hospedeiro.type === 'citacao') {
    return {
      ok: true,
      modo: 'enriquecer-citacao',
      tipoDestino: 'citacao',
      descricao: 'Incorporar fonte ou texto à citação.',
    };
  }

  if (hospedeiro.type === 'indicador') {
    return {
      ok: true,
      modo: 'legendar-indicador',
      tipoDestino: 'indicador',
      descricao: 'Incorporar texto à legenda do indicador.',
    };
  }

  if (TIPOS_AUTOCONTIDOS_COM_ROTULO.has(hospedeiro.type)) {
    return {
      ok: true,
      modo: 'rotular-autocontido',
      tipoDestino: hospedeiro.type,
      descricao: `Incorporar rótulo ou legenda ao bloco "${hospedeiro.type}".`,
    };
  }

  return { ok: false, motivo: 'Combinação de blocos não suportada para unificação.' };
}

function criarSlideSintetico(a: BlocoPorTipo<'equacao'>, b: BlocoPorTipo<'equacao'>): Slide {
  return {
    id: 0,
    layout: 'coluna',
    square: false,
    category: '',
    number: '01',
    footer: '',
    blocks: [
      { ...a, id: 'eq-a' },
      { ...b, id: 'eq-b' },
    ],
    grid: {
      colunas: [1],
      linhas: [1, 1],
      areas: [['eq-a'], ['eq-b']],
    },
  };
}

function unificarEquacoes(equacoes: readonly BlocoPorTipo<'equacao'>[]): BlocoPorTipo<'equacao'> | null {
  let atual = equacoes[0]!;
  for (let i = 1; i < equacoes.length; i++) {
    const proximo = equacoes[i]!;
    const slideUnido = unirEquacoes(criarSlideSintetico(atual, proximo), 'eq-a', 'eq-b');
    if (!slideUnido || slideUnido.blocks.length !== 1 || slideUnido.blocks[0]!.type !== 'equacao') {
      return null;
    }
    atual = slideUnido.blocks[0]!;
  }
  return {
    ...equacoes[0]!,
    data: atual.data,
  };
}

function unificarLegendarEquacao(
  hospedeiro: BlocoPorTipo<'equacao'>,
  secundarios: readonly (BlocoPorTipo<'titulo'> | BlocoPorTipo<'texto'>)[],
): BlocoPorTipo<'equacao'> {
  let legenda = hospedeiro.data.legenda.trim();
  let anotacoes = hospedeiro.data.anotacoes?.trim() ?? '';

  for (const bloco of secundarios) {
    const trecho = textoDoBlocoSimples(bloco, '\n');
    if (!trecho) continue;
    if (!legenda) {
      legenda = trecho;
    } else {
      anotacoes = juntar([anotacoes, trecho], '\n');
    }
  }

  return {
    ...hospedeiro,
    data: {
      ...hospedeiro.data,
      legenda,
      ...(anotacoes ? { anotacoes } : {}),
    },
  };
}

const LEGENDAS_PLACEHOLDER_FIGURA = new Set([
  'legenda da figura.',
  'legenda da figura',
  'image caption.',
  'image caption',
]);

function legendaFiguraEhPlaceholder(legenda: string, estilo?: EstiloLegenda): boolean {
  const limpa = legenda.trim();
  if (!limpa) return true;
  if (estilo === 'nenhuma') return true;
  return LEGENDAS_PLACEHOLDER_FIGURA.has(limpa.toLowerCase());
}

function unificarLegendarFigura(
  hospedeiro: BlocoPorTipo<'figura'>,
  secundarios: readonly (BlocoPorTipo<'titulo'> | BlocoPorTipo<'texto'> | BlocoPorTipo<'citacao'>)[],
): BlocoPorTipo<'figura'> {
  let legenda = legendaFiguraEhPlaceholder(hospedeiro.data.legenda, hospedeiro.data.estiloLegenda)
    ? ''
    : hospedeiro.data.legenda.trim();
  let fonte = hospedeiro.data.fonte?.trim() ?? '';

  for (const bloco of secundarios) {
    if (bloco.type === 'citacao') {
      legenda = juntar([legenda, bloco.data.texto], '\n');
      if (bloco.data.fonte.trim()) {
        fonte = juntar([fonte, bloco.data.fonte], '; ');
      }
    } else {
      legenda = juntar([legenda, textoDoBlocoSimples(bloco, '\n')], '\n');
    }
  }

  let estiloLegenda: EstiloLegenda | undefined = hospedeiro.data.estiloLegenda;
  if (!estiloLegenda || estiloLegenda === 'nenhuma') {
    estiloLegenda = fonte ? 'academica' : 'simples';
  }

  return {
    ...hospedeiro,
    data: {
      ...hospedeiro.data,
      legenda,
      ...(fonte ? { fonte } : {}),
      estiloLegenda,
    },
  };
}

function unificarAbsorverEmTitulo(
  hospedeiro: BlocoPorTipo<'titulo'>,
  secundarios: readonly (BlocoPorTipo<'titulo'> | BlocoPorTipo<'texto'>)[],
): BlocoPorTipo<'titulo'> {
  let subtitulo = hospedeiro.data.semSubtitulo ? '' : hospedeiro.data.subtitulo.trim();
  let descricao = hospedeiro.data.descricao?.trim() ?? '';
  let preencheuSubtitulo = false;

  for (const bloco of secundarios) {
    if (bloco.type === 'titulo') {
      const { principal, extras } = partesDoTitulo(bloco);
      if (principal) {
        if (!subtitulo) {
          subtitulo = principal;
          preencheuSubtitulo = true;
        } else {
          descricao = juntar([descricao, principal], '\n\n');
        }
      }
      for (const extra of extras) {
        if (!subtitulo) {
          subtitulo = extra;
          preencheuSubtitulo = true;
        } else {
          descricao = juntar([descricao, extra], '\n\n');
        }
      }
    } else {
      const trecho = bloco.data.texto.trim();
      if (!trecho) continue;
      if (!subtitulo) {
        subtitulo = trecho;
        preencheuSubtitulo = true;
      } else {
        descricao = juntar([descricao, trecho], '\n\n');
      }
    }
  }

  const nextData: BlocoPorTipo<'titulo'>['data'] = {
    ...hospedeiro.data,
    subtitulo,
    ...(descricao ? { descricao } : {}),
  };
  if (preencheuSubtitulo && nextData.semSubtitulo) {
    delete nextData.semSubtitulo;
  }

  return {
    ...hospedeiro,
    data: nextData,
  };
}

function unificarConcatenarTexto(textos: readonly BlocoPorTipo<'texto'>[]): BlocoPorTipo<'texto'> {
  const primeiro = textos[0]!;
  return {
    ...primeiro,
    data: {
      ...primeiro.data,
      texto: juntar(
        textos.map((bloco) => bloco.data.texto),
        '\n\n',
      ),
    },
  };
}

function unificarMesclarListas(listas: readonly BlocoPorTipo<'lista'>[]): BlocoPorTipo<'lista'> {
  const primeira = listas[0]!;
  const itens = listas.flatMap((lista) => [...lista.data.itens]);
  const temEstrutura = listas.some((lista) => Array.isArray(lista.data.estrutura) && lista.data.estrutura.length > 0);
  const estrutura = temEstrutura
    ? listas.flatMap((lista) =>
        lista.data.estrutura?.length
          ? clonarItensEstrutura(lista.data.estrutura)
          : lista.data.itens.map((texto) => ({ texto })),
      )
    : undefined;
  const titulo = primeira.data.titulo.trim()
    ? primeira.data.titulo
    : (listas.find((lista) => lista.data.titulo.trim())?.data.titulo ?? '');

  return {
    ...primeira,
    data: {
      ...primeira.data,
      titulo,
      itens,
      ...(estrutura ? { estrutura } : {}),
    },
  };
}

function unificarEnriquecerLista(
  hospedeiro: BlocoPorTipo<'lista'>,
  secundarios: readonly (BlocoPorTipo<'titulo'> | BlocoPorTipo<'texto'>)[],
): BlocoPorTipo<'lista'> {
  let titulo = hospedeiro.data.titulo.trim();
  const itens = [...hospedeiro.data.itens];
  const estrutura = hospedeiro.data.estrutura ? clonarItensEstrutura(hospedeiro.data.estrutura) : undefined;

  const adicionarItem = (linha: string) => {
    const limpa = linha.trim();
    if (!limpa) return;
    itens.push(limpa);
    estrutura?.push({ texto: limpa });
  };

  for (const bloco of secundarios) {
    if (bloco.type === 'titulo') {
      const { principal, extras } = partesDoTitulo(bloco);
      if (!titulo && principal) {
        titulo = principal;
      } else if (principal) {
        adicionarItem(principal);
      }
      for (const extra of extras) {
        adicionarItem(extra);
      }
    } else {
      for (const linha of bloco.data.texto.split(/\r?\n/)) {
        adicionarItem(linha);
      }
    }
  }

  return {
    ...hospedeiro,
    data: {
      ...hospedeiro.data,
      titulo,
      itens,
      ...(estrutura ? { estrutura } : {}),
    },
  };
}

function unificarAbsorverEmCaixa(
  hospedeiro: BlocoPorTipo<'caixa'>,
  secundarios: readonly (
    | BlocoPorTipo<'titulo'>
    | BlocoPorTipo<'texto'>
    | BlocoPorTipo<'lista'>
    | BlocoPorTipo<'equacao'>
  )[],
): BlocoPorTipo<'caixa'> {
  let titulo = hospedeiro.data.titulo.trim();
  const novasPartes: ConteudoCaixa[] = [];

  for (const bloco of secundarios) {
    if (bloco.type === 'titulo') {
      const { principal, extras } = partesDoTitulo(bloco);
      if (!titulo && principal) {
        titulo = principal;
        for (const extra of extras) {
          novasPartes.push({ tipo: 'texto', texto: extra });
        }
      } else {
        const completo = juntar([principal, ...extras], '\n');
        if (completo) novasPartes.push({ tipo: 'texto', texto: completo });
      }
    } else if (bloco.type === 'texto') {
      const trecho = bloco.data.texto.trim();
      if (trecho) novasPartes.push({ tipo: 'texto', texto: trecho });
    } else if (bloco.type === 'lista') {
      if (bloco.data.titulo.trim()) {
        novasPartes.push({ tipo: 'texto', texto: bloco.data.titulo.trim() });
      }
      const estrutura = bloco.data.estrutura?.length
        ? clonarItensEstrutura(bloco.data.estrutura)
        : bloco.data.itens.map((texto) => ({ texto }));
      novasPartes.push({ tipo: 'lista', estrutura, ordenada: Boolean(bloco.data.ordenada) });
    } else if (bloco.type === 'equacao') {
      const latex = bloco.data.latex !== undefined ? bloco.data.latex : equationLatex(bloco.data);
      novasPartes.push({ tipo: 'equacao', latex });
      if (bloco.data.legenda.trim()) {
        novasPartes.push({ tipo: 'texto', texto: bloco.data.legenda.trim() });
      }
    }
  }

  if (novasPartes.length === 0) {
    return {
      ...hospedeiro,
      data: {
        ...hospedeiro.data,
        titulo,
      },
    };
  }

  const baseConteudo: ConteudoCaixa[] = hospedeiro.data.conteudo?.length
    ? hospedeiro.data.conteudo.map((parte) =>
        parte.tipo === 'lista' ? { ...parte, estrutura: clonarItensEstrutura(parte.estrutura) } : { ...parte },
      )
    : hospedeiro.data.texto.trim()
      ? [{ tipo: 'texto', texto: hospedeiro.data.texto.trim() }]
      : [];

  const conteudo = [...baseConteudo, ...novasPartes];

  return {
    ...hospedeiro,
    data: {
      ...hospedeiro.data,
      titulo,
      texto: resumoConteudoCaixa(conteudo),
      conteudo,
    },
  };
}

function unificarConcatenarCodigo(codigos: readonly BlocoPorTipo<'codigo'>[]): BlocoPorTipo<'codigo'> {
  const primeiro = codigos[0]!;
  const partesCodigo: string[] = [];
  const linhasDestacadas = new Set<number>();
  let deslocamentoLinhas = 0;

  for (const bloco of codigos) {
    const fonte = bloco.data.codigo;
    if (bloco.data.linhasDestacadas?.length) {
      for (const linha of bloco.data.linhasDestacadas) {
        linhasDestacadas.add(linha + deslocamentoLinhas);
      }
    }
    partesCodigo.push(fonte);
    // Cada junção com '\n\n' acrescenta 1 linha em branco além das linhas do trecho atual.
    deslocamentoLinhas += fonte.split('\n').length + 1;
  }

  const titulo = primeiro.data.titulo?.trim()
    ? primeiro.data.titulo
    : codigos.find((bloco) => bloco.data.titulo?.trim())?.data.titulo;
  const destaquesOrdenados = [...linhasDestacadas].sort((a, b) => a - b);

  const nextData: BlocoPorTipo<'codigo'>['data'] = {
    ...primeiro.data,
    codigo: partesCodigo.join('\n\n'),
    ...(titulo ? { titulo } : {}),
  };
  if (destaquesOrdenados.length > 0) {
    nextData.linhasDestacadas = destaquesOrdenados;
  } else {
    delete nextData.linhasDestacadas;
  }

  return {
    ...primeiro,
    data: nextData,
  };
}

function unificarRotularCodigo(
  hospedeiro: BlocoPorTipo<'codigo'>,
  titulos: readonly BlocoPorTipo<'titulo'>[],
): BlocoPorTipo<'codigo'> {
  const titulo = juntar([hospedeiro.data.titulo, ...titulos.map((bloco) => textoDoBlocoSimples(bloco, ' — '))], ' — ');
  return {
    ...hospedeiro,
    data: {
      ...hospedeiro.data,
      ...(titulo ? { titulo } : {}),
    },
  };
}

function unificarEnriquecerCitacao(
  hospedeiro: BlocoPorTipo<'citacao'>,
  secundarios: readonly (BlocoPorTipo<'titulo'> | BlocoPorTipo<'texto'>)[],
): BlocoPorTipo<'citacao'> {
  let fonte = hospedeiro.data.fonte.trim();
  let texto = hospedeiro.data.texto.trim();

  for (const bloco of secundarios) {
    const trecho = textoDoBlocoSimples(bloco, ' — ');
    if (!trecho) continue;
    if (!fonte) {
      fonte = trecho;
    } else {
      texto = juntar([texto, textoDoBlocoSimples(bloco, '\n')], '\n\n');
    }
  }

  return {
    ...hospedeiro,
    data: {
      ...hospedeiro.data,
      texto,
      fonte,
    },
  };
}

function unificarLegendarIndicador(
  hospedeiro: BlocoPorTipo<'indicador'>,
  secundarios: readonly (BlocoPorTipo<'titulo'> | BlocoPorTipo<'texto'>)[],
): BlocoPorTipo<'indicador'> {
  const legenda = juntar(
    [hospedeiro.data.legenda, ...secundarios.map((bloco) => textoDoBlocoSimples(bloco, ' — '))],
    ' — ',
  );
  return {
    ...hospedeiro,
    data: {
      ...hospedeiro.data,
      legenda,
    },
  };
}

function unificarRotularAutocontido(
  hospedeiro: BlocoPorTipo<TipoAutocontidoComRotulo>,
  secundarios: readonly (BlocoPorTipo<'titulo'> | BlocoPorTipo<'texto'>)[],
): BlocoPorTipo<TipoAutocontidoComRotulo> {
  if (hospedeiro.type === 'video') {
    const legenda = juntar(
      [hospedeiro.data.legenda, ...secundarios.map((bloco) => textoDoBlocoSimples(bloco, '\n'))],
      '\n',
    );
    return {
      ...hospedeiro,
      data: {
        ...hospedeiro.data,
        ...(legenda ? { legenda } : {}),
      },
    };
  }

  if (hospedeiro.type === 'relogio') {
    const titulo = juntar(
      [hospedeiro.data.titulo, ...secundarios.map((bloco) => textoDoBlocoSimples(bloco, ' — '))],
      ' — ',
    );
    return {
      ...hospedeiro,
      data: {
        ...hospedeiro.data,
        ...(titulo ? { titulo } : {}),
      },
    };
  }

  if (hospedeiro.type === 'grafos') {
    const titulo = juntar(
      [hospedeiro.data.titulo, ...secundarios.map((bloco) => textoDoBlocoSimples(bloco, ' — '))],
      ' — ',
    );
    return {
      ...hospedeiro,
      data: {
        ...hospedeiro.data,
        titulo,
      },
    };
  }

  if (hospedeiro.type === 'cena3d') {
    const titulo = juntar(
      [hospedeiro.data.titulo, ...secundarios.map((bloco) => textoDoBlocoSimples(bloco, ' — '))],
      ' — ',
    );
    return {
      ...hospedeiro,
      data: {
        ...hospedeiro.data,
        titulo,
      },
    };
  }

  if (hospedeiro.type === 'dinamico') {
    let titulo = hospedeiro.data.titulo.trim();
    let subtitulo = hospedeiro.data.subtitulo.trim();

    for (const bloco of secundarios) {
      if (bloco.type === 'titulo') {
        const { principal, extras } = partesDoTitulo(bloco);
        if (!titulo && principal) {
          titulo = principal;
        } else if (principal) {
          subtitulo = juntar([subtitulo, principal], '\n');
        }
        if (extras.length) {
          subtitulo = juntar([subtitulo, ...extras], '\n');
        }
      } else {
        subtitulo = juntar([subtitulo, bloco.data.texto], '\n');
      }
    }

    return {
      ...hospedeiro,
      data: {
        ...hospedeiro.data,
        titulo,
        subtitulo,
      },
    };
  }

  // atividade
  let titulo = hospedeiro.data.titulo?.trim() ?? '';
  let pergunta = hospedeiro.data.pergunta.trim();

  for (const bloco of secundarios) {
    if (bloco.type === 'titulo') {
      const { principal, extras } = partesDoTitulo(bloco);
      if (!titulo && principal) {
        titulo = Array.from(principal).slice(0, LIMITES_ATIVIDADE.titulo).join('');
      } else if (principal) {
        pergunta = juntar([pergunta, principal], '\n\n');
      }
      if (extras.length) {
        pergunta = juntar([pergunta, ...extras], '\n\n');
      }
    } else {
      pergunta = juntar([pergunta, bloco.data.texto], '\n\n');
    }
  }

  return {
    ...hospedeiro,
    data: {
      ...hospedeiro.data,
      ...(titulo ? { titulo } : {}),
      pergunta,
    },
  };
}

/** Unifica semanticamente dois ou mais blocos em um único bloco resultante, ou retorna `null` se incompatíveis. */
export function unificarBlocos(blocos: Block[]): Block | null {
  const avaliacao = podeUnificarBlocos(blocos);
  if (!avaliacao.ok) return null;

  switch (avaliacao.modo) {
    case 'alinhar-equacoes':
      return unificarEquacoes(blocos as BlocoPorTipo<'equacao'>[]);

    case 'legendar-equacao': {
      const hospedeiro = blocos.find((bloco): bloco is BlocoPorTipo<'equacao'> => bloco.type === 'equacao')!;
      const secundarios = blocos.filter(
        (bloco): bloco is BlocoPorTipo<'titulo'> | BlocoPorTipo<'texto'> => bloco !== hospedeiro,
      );
      return unificarLegendarEquacao(hospedeiro, secundarios);
    }

    case 'legendar-figura': {
      const hospedeiro = blocos.find((bloco): bloco is BlocoPorTipo<'figura'> => bloco.type === 'figura')!;
      const secundarios = blocos.filter(
        (bloco): bloco is BlocoPorTipo<'titulo'> | BlocoPorTipo<'texto'> | BlocoPorTipo<'citacao'> =>
          bloco !== hospedeiro,
      );
      return unificarLegendarFigura(hospedeiro, secundarios);
    }

    case 'absorver-em-titulo': {
      const hospedeiro = blocos.find((bloco): bloco is BlocoPorTipo<'titulo'> => bloco.type === 'titulo')!;
      const secundarios = blocos.filter(
        (bloco): bloco is BlocoPorTipo<'titulo'> | BlocoPorTipo<'texto'> => bloco !== hospedeiro,
      );
      return unificarAbsorverEmTitulo(hospedeiro, secundarios);
    }

    case 'concatenar-texto':
      return unificarConcatenarTexto(blocos as BlocoPorTipo<'texto'>[]);

    case 'mesclar-listas':
      return unificarMesclarListas(blocos as BlocoPorTipo<'lista'>[]);

    case 'enriquecer-lista': {
      const hospedeiro = blocos.find((bloco): bloco is BlocoPorTipo<'lista'> => bloco.type === 'lista')!;
      const secundarios = blocos.filter(
        (bloco): bloco is BlocoPorTipo<'titulo'> | BlocoPorTipo<'texto'> => bloco !== hospedeiro,
      );
      return unificarEnriquecerLista(hospedeiro, secundarios);
    }

    case 'absorver-em-caixa': {
      const hospedeiro = blocos.find((bloco): bloco is BlocoPorTipo<'caixa'> => bloco.type === 'caixa')!;
      const secundarios = blocos.filter(
        (
          bloco,
        ): bloco is
          | BlocoPorTipo<'titulo'>
          | BlocoPorTipo<'texto'>
          | BlocoPorTipo<'lista'>
          | BlocoPorTipo<'equacao'> => bloco !== hospedeiro,
      );
      return unificarAbsorverEmCaixa(hospedeiro, secundarios);
    }

    case 'concatenar-codigo':
      return unificarConcatenarCodigo(blocos as BlocoPorTipo<'codigo'>[]);

    case 'rotular-codigo': {
      const hospedeiro = blocos.find((bloco): bloco is BlocoPorTipo<'codigo'> => bloco.type === 'codigo')!;
      const titulos = blocos.filter((bloco): bloco is BlocoPorTipo<'titulo'> => bloco !== hospedeiro);
      return unificarRotularCodigo(hospedeiro, titulos);
    }

    case 'enriquecer-citacao': {
      const hospedeiro = blocos.find((bloco): bloco is BlocoPorTipo<'citacao'> => bloco.type === 'citacao')!;
      const secundarios = blocos.filter(
        (bloco): bloco is BlocoPorTipo<'titulo'> | BlocoPorTipo<'texto'> => bloco !== hospedeiro,
      );
      return unificarEnriquecerCitacao(hospedeiro, secundarios);
    }

    case 'legendar-indicador': {
      const hospedeiro = blocos.find((bloco): bloco is BlocoPorTipo<'indicador'> => bloco.type === 'indicador')!;
      const secundarios = blocos.filter(
        (bloco): bloco is BlocoPorTipo<'titulo'> | BlocoPorTipo<'texto'> => bloco !== hospedeiro,
      );
      return unificarLegendarIndicador(hospedeiro, secundarios);
    }

    case 'rotular-autocontido': {
      const hospedeiro = blocos.find((bloco): bloco is BlocoPorTipo<TipoAutocontidoComRotulo> =>
        TIPOS_AUTOCONTIDOS_COM_ROTULO.has(bloco.type),
      )!;
      const secundarios = blocos.filter(
        (bloco): bloco is BlocoPorTipo<'titulo'> | BlocoPorTipo<'texto'> => bloco !== hospedeiro,
      );
      return unificarRotularAutocontido(hospedeiro, secundarios);
    }
  }
}
