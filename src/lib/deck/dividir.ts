// PLANEJADOR PURO DE DIVISÃO DE SLIDE.
// Recebe medições estruturais explícitas (quantidade máxima de itens/parágrafos
// por segmento) e devolve uma prévia sem alterar o slide de entrada.

import { ordemDeLeitura, validarGrade } from './grade.ts';
import { gradeDoLayout, PRESETS } from './presets.ts';
import { planejarDuasColunas } from './duasColunas.ts';
import { padNumber, renumerar } from './editar.ts';
import { particionarUnidades, segmentarTexto, type IdiomaParticao } from './particionar.ts';
import type { Block, BlockId, Slide } from '../types';

export interface OpcoesDeDivisao {
  /** Máximo de itens em cada segmento de uma lista (padrão: 4). */
  maxItensPorSlide?: number;
  /** Máximo de parágrafos em cada segmento de texto (padrão: 2). */
  maxParagrafosPorSlide?: number;
  /** Máximo de blocos atômicos independentes por segmento (padrão: 2). */
  maxBlocosPorSlide?: number;
  /** Quantidade exata de segmentos; cortes contíguos equilibram o volume textual. */
  quantidadeSlides?: number;
  /** Idioma usado para segmentar frases e reconhecer marcadores heurísticos. */
  idioma?: IdiomaParticao;
  /** Só agrupa blocos atômicos após confirmação explícita do usuário. */
  blocosIndependentes?: boolean;
}

export type ResultadoDivisao =
  | {
      ok: true;
      slides: Slide[];
      reason: string;
      contextoDuplicado: boolean;
      blocoDividido: BlockId;
      tipoDeCorte: 'itens' | 'paragrafos' | 'frases' | 'blocos';
    }
  | { ok: false; reason: string; tipo: 'sem-divisao' | 'revisao-manual' };

export type ResultadoAplicacaoDivisao =
  { ok: true; slides: Slide[]; indice: number } | { ok: false; stale: boolean; reason: string };

/**
 * Planeja uma prévia dividindo um único bloco de lista ou texto em unidades
 * contíguas ou, com `blocosIndependentes: true`, agrupando blocos inteiros em
 * segmentos contíguos. Título é repetido intencionalmente como contexto; seu ID pode se
 * repetir porque IDs de bloco são locais a cada slide. Os outros tipos de bloco
 * são tratados como unidades indivisíveis. A opção de independência é uma
 * confirmação semântica do usuário para dividir vários blocos, inclusive texto e
 * lista como blocos inteiros; sem ela, o planejador mantém o modo conservador.
 *
 * O primeiro segmento preserva o ID original; os demais recebem IDs temporários
 * sequenciais. O chamador deve atribuir IDs finais ao aplicar a prévia no deck.
 * Conteúdo de texto é segmentado entre frases reconhecidas e parágrafos
 * explícitos. Marcadores de dependência só mudam a preferência entre cortes;
 * eles não substituem revisão humana de sentido.
 * Sem fronteira segura, com blocos ocultos/adicionais ou com mais de um candidato,
 * o resultado pede revisão manual. A função não mede ganho de legibilidade: os
 * limites de unidades são critérios estruturais, não uma promessa de legibilidade.
 */
export function planejarDivisao(slide: Slide, opcoes: OpcoesDeDivisao = {}): ResultadoDivisao {
  try {
    return planejarDivisaoInterno(slide, opcoes);
  } catch {
    return manual('Os dados do slide ou as opções estão incompletos ou inválidos; revise o conteúdo manualmente.');
  }
}

function planejarDivisaoInterno(slide: Slide, opcoes: OpcoesDeDivisao): ResultadoDivisao {
  if (
    !slide ||
    typeof slide !== 'object' ||
    !Number.isSafeInteger(slide.id) ||
    slide.id <= 0 ||
    typeof slide.layout !== 'string' ||
    typeof slide.number !== 'string' ||
    typeof slide.category !== 'string' ||
    typeof slide.footer !== 'string' ||
    typeof slide.square !== 'boolean' ||
    !Array.isArray(slide.blocks) ||
    !slide.grid ||
    !Array.isArray(slide.grid.colunas) ||
    !Array.isArray(slide.grid.linhas) ||
    !Array.isArray(slide.grid.areas)
  )
    return manual('Os dados obrigatórios do slide estão incompletos; revise o conteúdo manualmente.');
  if (
    slide.blocks.some(
      (bloco) =>
        !bloco ||
        typeof bloco !== 'object' ||
        typeof bloco.id !== 'string' ||
        !['titulo', 'texto', 'indicador', 'figura', 'lista', 'equacao', 'citacao', 'timeline'].includes(bloco.type) ||
        !bloco.data ||
        typeof bloco.data !== 'object',
    )
  )
    return manual('Há bloco com estrutura incompleta; revise o conteúdo manualmente.');
  if (new Set(slide.blocks.map((bloco) => bloco.id)).size !== slide.blocks.length) {
    return manual('Há IDs de bloco repetidos no slide; revise a estrutura manualmente.');
  }

  const maxItens = opcoes.maxItensPorSlide ?? 4;
  const maxParagrafos = opcoes.maxParagrafosPorSlide ?? 2;
  const maxBlocos = opcoes.maxBlocosPorSlide ?? 2;
  const idioma = opcoes.idioma ?? 'pt-BR';
  const quantidadeSlides = opcoes.quantidadeSlides;
  if (
    !Number.isInteger(maxItens) ||
    maxItens < 1 ||
    !Number.isInteger(maxParagrafos) ||
    maxParagrafos < 1 ||
    !Number.isInteger(maxBlocos) ||
    maxBlocos < 1 ||
    (quantidadeSlides !== undefined &&
      (!Number.isInteger(quantidadeSlides) || quantidadeSlides < 2 || quantidadeSlides > 12)) ||
    (opcoes.blocosIndependentes !== undefined && typeof opcoes.blocosIndependentes !== 'boolean')
  ) {
    return manual('Os limites por segmento precisam ser inteiros positivos.');
  }

  const idsVisiveis = new Set(ordemDeLeitura(slide.grid));
  if (slide.blocks.some((bloco) => !idsVisiveis.has(bloco.id))) {
    return manual('O slide contém blocos fora da grade; a associação deles ao conteúdo não é conhecida.');
  }
  const titulos = slide.blocks.filter((bloco): bloco is Extract<Block, { type: 'titulo' }> => bloco.type === 'titulo');
  if (titulos.length > 1) {
    return manual('Há mais de um bloco de título e não é possível identificar qual deve ser repetido como contexto.');
  }

  const candidatos = slide.blocks.filter((bloco) => bloco.type === 'lista' || bloco.type === 'texto');
  const blocosConteudo = ordemDeLeitura(slide.grid)
    .map((id) => slide.blocks.find((bloco) => bloco.id === id)!)
    .filter((bloco) => bloco.type !== 'titulo');
  if (opcoes.blocosIndependentes === true && blocosConteudo.length >= 2) {
    return planejarBlocosIndependentes(slide, titulos, blocosConteudo, maxBlocos);
  }
  if (candidatos.length !== 1) {
    return manual('A divisão automática exige exatamente um bloco de lista ou texto para segmentar.');
  }
  const alvo = candidatos[0]!;
  const outros = slide.blocks.filter((bloco) => bloco.id !== alvo.id && bloco.type !== 'titulo');
  if (outros.length) {
    return manual('Há outros blocos sem relação semântica explícita com os segmentos; associe-os manualmente.');
  }

  const planoDeUnidades = unidadesDoAlvo(alvo, maxItens, maxParagrafos, idioma);
  if (!planoDeUnidades.ok) return manual(planoDeUnidades.reason);
  const { unidades, maximo, tipoDeCorte } = planoDeUnidades;

  if (quantidadeSlides === undefined && unidades.length <= maximo) {
    return {
      ok: false,
      tipo: 'sem-divisao',
      reason: `O bloco tem ${unidades.length} ${tipoDeCorte} e cabe no limite configurado de ${maximo}.`,
    };
  }

  const quantidadeSegmentos = quantidadeSlides ?? Math.ceil(unidades.length / maximo);
  if (quantidadeSlides !== undefined && quantidadeSlides > unidades.length) {
    return manual('A quantidade de slides precisa ser menor ou igual à quantidade de unidades completas.');
  }
  if (!Number.isSafeInteger(slide.id + (quantidadeSegmentos - 1))) {
    return manual('Não há IDs temporários seguros para todos os segmentos.');
  }
  const particao = particionarUnidades(
    unidades,
    quantidadeSegmentos,
    idioma,
    quantidadeSlides === undefined ? maximo : Number.POSITIVE_INFINITY,
  );
  if (!particao)
    return manual('Não foi possível formar grupos contíguos sem perder unidades; revise a divisão manualmente.');
  const grupos = particao.grupos;

  const idsTitulos = new Set(titulos.map((titulo) => titulo.id));
  const ordemOriginal = ordemDeLeitura(slide.grid);
  let inicioGrupoLista = 0;
  const slides = grupos.map((grupo, indice): Slide => {
    const estruturaGrupo =
      alvo.type === 'lista' && alvo.data.estrutura !== undefined
        ? alvo.data.estrutura.slice(inicioGrupoLista, inicioGrupoLista + grupo.length)
        : undefined;
    // Lista numerada: a parte seguinte continua a contagem (3 itens antes → começa em 4).
    const inicioNumeracao =
      alvo.type === 'lista' && alvo.data.ordenada && inicioGrupoLista > 0
        ? (alvo.data.inicio ?? 1) + inicioGrupoLista
        : undefined;
    inicioGrupoLista += grupo.length;
    const alvoSegmento: Block =
      alvo.type === 'lista'
        ? {
            ...copiar(alvo),
            data: {
              ...copiar(alvo.data),
              itens: grupo,
              ...(estruturaGrupo && { estrutura: estruturaGrupo }),
              ...(inicioNumeracao !== undefined && { inicio: inicioNumeracao }),
            },
          }
        : { ...copiar(alvo), data: { texto: grupo.join(tipoDeCorte === 'paragrafos' ? '\n\n' : '') } };
    const blocos = slide.blocks
      .filter((bloco) => bloco.id === alvo.id || idsTitulos.has(bloco.id))
      .map((bloco) => (bloco.id === alvo.id ? alvoSegmento : copiar(bloco)));
    const ordem = ordemOriginal.filter((id) => idsTitulos.has(id) || id === alvo.id);
    const grade = gradeDoLayout(slide.layout, blocos, ordem);
    return {
      ...slide,
      id: indice === 0 ? slide.id : slide.id + indice,
      number: padNumber(numeroDoSlide(slide.number) + indice),
      blocks: blocos,
      grid: grade,
    };
  });

  if (
    slides.some(
      (item) =>
        validarGrade(item.grid).length > 0 ||
        item.blocks.some((bloco) => !ordemDeLeitura(item.grid).includes(bloco.id)),
    )
  ) {
    return manual('Não foi possível gerar uma grade válida para cada segmento.');
  }
  return {
    ok: true,
    slides,
    reason: `Dividir ${unidades.length} ${tipoDeCorte} em ${slides.length} slides equilibra volume visual e complexidade textual estimada, reduz sinais de dependência entre segmentos e preserva conteúdo e ordem.`,
    contextoDuplicado: titulos.length === 1,
    blocoDividido: alvo.id,
    tipoDeCorte,
  };
}

/** Modo confirmado pelo usuário: cada bloco é indivisível e os blocos são agrupados em segmentos contíguos. */
function planejarBlocosIndependentes(
  slide: Slide,
  titulos: readonly Extract<Block, { type: 'titulo' }>[],
  blocosConteudo: readonly Block[],
  maxBlocos: number,
): ResultadoDivisao {
  // Com confirmação explícita, cada bloco é unidade indivisível, inclusive texto e lista.
  const atomicos = blocosConteudo;
  if (atomicos.length <= maxBlocos) {
    return {
      ok: false,
      tipo: 'sem-divisao',
      reason: `O slide tem ${atomicos.length} blocos independentes e cabe no limite configurado de ${maxBlocos}.`,
    };
  }
  const gruposIds = gruposEquilibrados(
    atomicos.map((bloco) => bloco.id),
    maxBlocos,
  );
  if (!Number.isSafeInteger(slide.id + (gruposIds.length - 1)))
    return manual('Não há IDs temporários seguros para todos os segmentos.');
  const idsTitulos = new Set(titulos.map((titulo) => titulo.id));
  const ordemOriginal = ordemDeLeitura(slide.grid);
  const slides = gruposIds.map((grupo, indice): Slide => {
    const ids = new Set([...idsTitulos, ...grupo]);
    const blocos = slide.blocks.filter((bloco) => ids.has(bloco.id)).map(copiar);
    return {
      ...copiar(slide),
      id: indice === 0 ? slide.id : slide.id + indice,
      number: padNumber(numeroDoSlide(slide.number) + indice),
      blocks: blocos,
      grid: {
        colunas: [1],
        linhas: ordemOriginal.filter((id) => ids.has(id)).map(() => 1),
        areas: ordemOriginal.filter((id) => ids.has(id)).map((id) => [id]),
        rolagem: true,
      },
    };
  });
  if (
    slides.some(
      (item) =>
        validarGrade(item.grid).length > 0 ||
        item.blocks.some((bloco) => !ordemDeLeitura(item.grid).includes(bloco.id)),
    )
  ) {
    return manual('Não foi possível gerar uma grade válida para cada segmento.');
  }
  return {
    ok: true,
    slides,
    reason: `Agrupar ${atomicos.length} blocos independentes em ${slides.length} slides mantém cada bloco inteiro e sua ordem de leitura.`,
    contextoDuplicado: titulos.length === 1,
    blocoDividido: atomicos[0]!.id,
    tipoDeCorte: 'blocos',
  };
}

type UnidadesDoAlvo =
  | { ok: true; unidades: string[]; maximo: number; tipoDeCorte: 'itens' | 'paragrafos' | 'frases' }
  | { ok: false; reason: string };

/** Unidades contíguas do bloco-alvo (itens de lista, parágrafos ou frases) e o limite configurado. */
function unidadesDoAlvo(alvo: Block, maxItens: number, maxParagrafos: number, idioma: IdiomaParticao): UnidadesDoAlvo {
  if (alvo.type === 'lista') {
    if (
      !Array.isArray(alvo.data.itens) ||
      typeof alvo.data.titulo !== 'string' ||
      alvo.data.itens.some((item) => typeof item !== 'string')
    ) {
      return { ok: false, reason: 'A lista está incompleta; revise o conteúdo manualmente.' };
    }
    if (!estruturaDaListaValida(alvo.data.itens, alvo.data.estrutura)) {
      return {
        ok: false,
        reason:
          'A estrutura hierárquica da lista não corresponde aos itens; revise a relação entre itens e subitens manualmente.',
      };
    }
    const unidades = alvo.data.itens;
    if (unidades.some((item) => !item.trim())) {
      return { ok: false, reason: 'A lista contém item vazio e não pode ser agrupada com segurança.' };
    }
    if (unidades.some((item) => /^[ \t]+\S/m.test(item))) {
      return {
        ok: false,
        reason:
          'A lista parece ter níveis ou subitens por indentação; mantenha os grupos hierárquicos juntos manualmente.',
      };
    }
    return { ok: true, unidades, maximo: maxItens, tipoDeCorte: 'itens' };
  }
  if (alvo.type !== 'texto')
    return { ok: false, reason: 'O bloco de texto está incompleto; revise o conteúdo manualmente.' };
  // O deck pode chegar de NDJSON não confiável: valida em runtime, não só pelo tipo.
  const texto: unknown = alvo.data.texto;
  if (typeof texto !== 'string')
    return { ok: false, reason: 'O bloco de texto está incompleto; revise o conteúdo manualmente.' };
  if (/(?:\r\n|\n){3,}|\r\n\n|\n\r\n|\r?\n[ \t]+\r?\n/.test(texto)) {
    return { ok: false, reason: 'Há sequências ambíguas de linhas vazias; ajuste os parágrafos manualmente.' };
  }
  const paragrafos = texto.split(/\r\n\r\n|\n\n/);
  if (paragrafos.some((paragrafo) => !paragrafo.trim()))
    return { ok: false, reason: 'Há parágrafo vazio ou delimitador ambíguo no texto.' };
  if (paragrafos.length > 1)
    return { ok: true, unidades: paragrafos, maximo: maxParagrafos, tipoDeCorte: 'paragrafos' };
  const frases = segmentarTexto(texto, idioma);
  if (!frases)
    return { ok: false, reason: 'Não foi possível reconhecer duas frases completas para dividir sem cortar o texto.' };
  return { ok: true, unidades: frases, maximo: maxParagrafos, tipoDeCorte: 'frases' };
}

/** Parte `unidades` em ceil(n/maximo) grupos contíguos de tamanhos o mais iguais possível
 * (os primeiros grupos recebem o resto). */
function gruposEquilibrados<T>(unidades: readonly T[], maximo: number): T[][] {
  const quantidade = Math.ceil(unidades.length / maximo);
  const base = Math.floor(unidades.length / quantidade);
  const extras = unidades.length % quantidade;
  const grupos: T[][] = [];
  let cursor = 0;
  for (let indice = 0; indice < quantidade; indice++) {
    const tamanho = base + (indice < extras ? 1 : 0);
    grupos.push(unidades.slice(cursor, cursor + tamanho));
    cursor += tamanho;
  }
  return grupos;
}

const manual = (reason: string): ResultadoDivisao => ({ ok: false, tipo: 'revisao-manual', reason });

const numeroDoSlide = (numero: string): number => {
  const valor = Number.parseInt(numero, 10);
  return Number.isFinite(valor) ? valor : 1;
};

const copiar = <T>(valor: T): T => JSON.parse(JSON.stringify(valor)) as T;

/**
 * Confere que a prévia conserva o conteúdo e a ordem do slide. A única repetição
 * permitida é uma cópia idêntica do título contextual; o único bloco que pode
 * ter partes em vários segmentos é o bloco-alvo `lista` ou `texto`.
 */
export function validarPreviaDivisao(origem: Slide, previa: readonly Slide[]): boolean {
  try {
    if (!validaSlide(origem) || previa.length < 1 || previa[0]?.id !== origem.id) return false;
    if (!escalaValida(origem)) return false;
    const ordemOrigem = ordemDeLeitura(origem.grid);
    if (ordemOrigem.length !== origem.blocks.length || origem.blocks.some((bloco) => !ordemOrigem.includes(bloco.id)))
      return false;
    const idsPreview = new Set<number>();
    for (const [indice, segmento] of previa.entries()) {
      if (
        !validaSlide(segmento) ||
        segmento.id !== origem.id + indice ||
        idsPreview.has(segmento.id) ||
        !mesmoSlideSemConteudo(origem, segmento)
      )
        return false;
      idsPreview.add(segmento.id);
      if (!escalaValida(segmento)) return false;
    }

    // Uma prévia de otimização pode manter todos os blocos e trocar layout/grade/escala.
    if (previa.length === 1) {
      const unico = previa[0]!;
      if (validarPreviaDuasColunas(origem, previa)) return true;
      return igual(unico.blocks, origem.blocks) && igual(ordemDeLeitura(unico.grid), ordemOrigem);
    }

    const titulos = origem.blocks.filter((bloco) => bloco.type === 'titulo');
    if (titulos.length > 1) return false;
    const titulo = titulos[0];
    const candidatos = origem.blocks.filter((bloco) => bloco.type === 'lista' || bloco.type === 'texto');
    if (
      candidatos.length === 1 &&
      origem.blocks.every((bloco) => bloco.id === titulo?.id || bloco.id === candidatos[0]!.id)
    ) {
      const alvo = candidatos[0]!;
      if (
        alvo.type === 'lista' &&
        (!Array.isArray(alvo.data.itens) ||
          alvo.data.itens.some((item) => typeof item !== 'string' || !item.trim() || /^[ \t]+\S/m.test(item)) ||
          !estruturaDaListaValida(alvo.data.itens, alvo.data.estrutura))
      )
        return false;
      if (alvo.type === 'texto' && typeof alvo.data.texto !== 'string') return false;
      const reunidos: string[] = [];
      const reunidosEstrutura: NonNullable<Extract<Block, { type: 'lista' }>['data']['estrutura']> = [];
      for (const segmento of previa) {
        const expectedIds = origem.blocks.map((bloco) => bloco.id);
        if (
          !igual(
            segmento.blocks.map((bloco) => bloco.id),
            expectedIds,
          )
        )
          return false;
        if (!igual(ordemDeLeitura(segmento.grid), ordemOrigem)) return false;
        const copiaAlvo = segmento.blocks.find((bloco) => bloco.id === alvo.id);
        const copiaTitulo = titulo && segmento.blocks.find((bloco) => bloco.id === titulo.id);
        if (titulo && !igual(copiaTitulo, titulo)) return false;
        if (!copiaAlvo || copiaAlvo.type !== alvo.type) return false;
        if (alvo.type === 'lista' && copiaAlvo.type === 'lista') {
          const estruturaPresente = alvo.data.estrutura !== undefined;
          // `inicio` muda de parte para parte (a numeração continua); o resto é igual.
          const chavesDeConteudo = estruturaPresente ? ['itens', 'estrutura', 'inicio'] : ['itens', 'inicio'];
          if (
            !mesmaDataExcetoCampos(alvo.data, copiaAlvo.data, chavesDeConteudo) ||
            !Array.isArray(copiaAlvo.data.itens) ||
            !copiaAlvo.data.itens.length ||
            copiaAlvo.data.itens.some((item) => typeof item !== 'string') ||
            !estruturaDaListaValida(copiaAlvo.data.itens, copiaAlvo.data.estrutura) ||
            estruturaPresente !== (copiaAlvo.data.estrutura !== undefined)
          )
            return false;
          reunidos.push(...copiaAlvo.data.itens);
          if (estruturaPresente) reunidosEstrutura.push(...copiaAlvo.data.estrutura!);
        } else if (alvo.type === 'texto' && copiaAlvo.type === 'texto') {
          if (
            !mesmaDataExcetoCampos(alvo.data, copiaAlvo.data, ['texto']) ||
            typeof copiaAlvo.data.texto !== 'string' ||
            !copiaAlvo.data.texto.trim()
          )
            return false;
          reunidos.push(copiaAlvo.data.texto);
        } else return false;
      }
      if (alvo.type === 'lista') {
        return (
          igual(reunidos, alvo.data.itens) &&
          (alvo.data.estrutura === undefined || igual(reunidosEstrutura, alvo.data.estrutura))
        );
      }
      const junto = reunidos.join('');
      const comParagrafos = reunidos.join('\n\n');
      const originalNormalizado = alvo.data.texto.replace(/\r\n/g, '\n');
      return junto === alvo.data.texto || comParagrafos === originalNormalizado;
    }

    // No modo confirmado, blocos de qualquer tipo são unidades inteiras distribuídas em grupos contíguos.
    const atomicos = ordemOrigem
      .map((id) => origem.blocks.find((bloco) => bloco.id === id)!)
      .filter((bloco) => bloco.type !== 'titulo');
    if (atomicos.length < 2) return false;
    const reunidos: string[] = [];
    for (const segmento of previa) {
      const ids = segmento.blocks.map((bloco) => bloco.id);
      if (titulo) {
        const copiaTitulo = segmento.blocks.find((bloco) => bloco.id === titulo.id);
        if (!igual(copiaTitulo, titulo)) return false;
      }
      const ordemSegmento = ordemDeLeitura(segmento.grid);
      if (
        !igual(
          ordemSegmento,
          ordemOrigem.filter((id) => ids.includes(id)),
        )
      )
        return false;
      const expectedArrayIds = origem.blocks.filter((bloco) => ids.includes(bloco.id)).map((bloco) => bloco.id);
      if (!igual(ids, expectedArrayIds)) return false;
      const grupo = ordemSegmento.filter((id) => id !== titulo?.id);
      if (!grupo.length) return false;
      for (const id of grupo) {
        const original = origem.blocks.find((bloco) => bloco.id === id);
        const atual = segmento.blocks.find((bloco) => bloco.id === id);
        if (!original || !igual(original, atual)) return false;
      }
      reunidos.push(...grupo);
    }
    return igual(
      reunidos,
      atomicos.map((bloco) => bloco.id),
    );
  } catch {
    return false;
  }
}

/**
 * Aceita a conversão para duas colunas somente se os blocos/dados forem os
 * produzidos novamente pelo planner. Layout, grade e escala local podem mudar
 * após otimização, desde que a ordem de leitura continue igual à proposta.
 */
export function validarPreviaDuasColunas(origem: Slide, previa: readonly Slide[]): boolean {
  try {
    if (!validaSlide(origem) || !Array.isArray(previa) || previa.length !== 1) return false;
    const planejado = planejarDuasColunas(origem);
    if (!planejado.ok) return false;
    const candidato = previa[0]!;
    if (
      !validaSlide(candidato) ||
      candidato.id !== origem.id ||
      candidato.number !== origem.number ||
      !mesmoSlideSemConteudo(origem, candidato) ||
      !escalaValida(candidato)
    )
      return false;
    if (!igual(candidato.blocks, planejado.slide.blocks)) return false;
    return !candidato.grid.rolagem && igual(ordemDeLeitura(candidato.grid), ordemDeLeitura(planejado.slide.grid));
  } catch {
    return false;
  }
}

/** Valida prévias de um slide (otimização) ou de vários (divisão). */
export const validarPreviaOtimizacao = validarPreviaDivisao;

/** Prepara a substituição sem mutar o deck; o editor só registra undo se `ok`. */
export function prepararAplicacaoDivisao(
  deck: readonly Slide[],
  slideId: number,
  origem: Slide,
  previa: readonly Slide[],
): ResultadoAplicacaoDivisao {
  try {
    if (!Array.isArray(deck) || !Array.isArray(previa))
      return { ok: false, stale: false, reason: 'Deck ou prévia inválidos.' };
    if (
      deck.some((slide) => !slide || !Number.isSafeInteger(slide.id) || slide.id <= 0) ||
      new Set(deck.map((slide) => slide.id)).size !== deck.length
    ) {
      return { ok: false, stale: false, reason: 'O deck tem IDs de slide inválidos ou repetidos.' };
    }
    const indice = deck.findIndex((slide) => slide.id === slideId);
    if (indice < 0 || origem?.id !== slideId || !igual(deck[indice], origem)) {
      return { ok: false, stale: true, reason: 'O slide mudou desde a análise.' };
    }
    if (!validarPreviaDivisao(origem, previa)) {
      return {
        ok: false,
        stale: false,
        reason: 'A prévia não conserva conteúdo, ordem ou relações do slide original.',
      };
    }

    const segmentos = copiar(previa);
    const proximoId = Math.max(...deck.map((slide) => slide.id)) + 1;
    if (!Number.isSafeInteger(proximoId + (segmentos.length - 2))) {
      return { ok: false, stale: false, reason: 'Não há IDs de slide seguros disponíveis para todos os segmentos.' };
    }
    const inseridos = segmentos.map((segmento, posicao) => ({
      ...segmento,
      id: posicao === 0 ? slideId : proximoId + posicao - 1,
    }));
    const novos = [...deck];
    novos.splice(indice, 1, ...inseridos);
    return { ok: true, slides: renumerar(novos), indice };
  } catch {
    return { ok: false, stale: false, reason: 'Não foi possível validar ou preparar a prévia.' };
  }
}

function validaSlide(slide: Slide): boolean {
  if (
    !slide ||
    typeof slide !== 'object' ||
    !Number.isSafeInteger(slide.id) ||
    slide.id <= 0 ||
    !Object.hasOwn(PRESETS, slide.layout) ||
    !Array.isArray(slide.blocks) ||
    !slide.grid
  )
    return false;
  if (validarGrade(slide.grid).length > 0) return false;
  const ids = slide.blocks.map((bloco) => bloco?.id);
  return (
    ids.every((id) => typeof id === 'string') &&
    new Set(ids).size === ids.length &&
    slide.blocks.every((bloco) => !!bloco && typeof bloco.type === 'string' && !!bloco.data) &&
    slide.blocks.length === ordemDeLeitura(slide.grid).length &&
    slide.blocks.every((bloco) => ordemDeLeitura(slide.grid).includes(bloco.id))
  );
}

function mesmoSlideSemConteudo(origem: Slide, segmento: Slide): boolean {
  const copiarCampos = (slide: Slide) => {
    const {
      id: _id,
      number: _number,
      blocks: _blocks,
      grid: _grid,
      layout: _layout,
      contentScale: _contentScale,
      ...campos
    } = slide;
    return campos;
  };
  return igual(copiarCampos(origem), copiarCampos(segmento));
}

function escalaValida(slide: Slide): boolean {
  const escala = slide.contentScale;
  return (
    escala === undefined || (typeof escala === 'number' && Number.isFinite(escala) && escala >= 0.5 && escala <= 5)
  );
}

function mesmaDataExcetoCampos(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
  chaves: readonly string[],
): boolean {
  const excluidas = new Set(chaves);
  const semChaves = (data: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(data).filter(([nome]) => !excluidas.has(nome)));
  return igual(semChaves(a), semChaves(b));
}

function estruturaDaListaValida(itens: readonly string[], estrutura: unknown): boolean {
  if (estrutura === undefined) return true;
  if (!Array.isArray(estrutura) || estrutura.length !== itens.length) return false;
  return estrutura.every((item, indice) => itemDeListaValido(item) && item.texto === itens[indice]);
}

function itemDeListaValido(
  value: unknown,
): value is { texto: string; filhos?: unknown[]; rotulo?: string; ordenadaFilhos?: boolean; solucao?: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  if (
    typeof item.texto !== 'string' ||
    (item.rotulo !== undefined && typeof item.rotulo !== 'string') ||
    (item.solucao !== undefined && typeof item.solucao !== 'string') ||
    (item.ordenadaFilhos !== undefined && typeof item.ordenadaFilhos !== 'boolean') ||
    (item.filhos !== undefined && (!Array.isArray(item.filhos) || !item.filhos.every(itemDeListaValido)))
  )
    return false;
  return true;
}

function igual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((valor, indice) => igual(valor, b[indice]))
    );
  }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  const aRecord = a as Record<string, unknown>;
  const bRecord = b as Record<string, unknown>;
  const chavesA = Object.keys(aRecord).sort();
  const chavesB = Object.keys(bRecord).sort();
  return (
    chavesA.length === chavesB.length &&
    chavesA.every((chave, indice) => chave === chavesB[indice] && igual(aRecord[chave], bRecord[chave]))
  );
}
