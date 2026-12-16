import { detectarColunasNumericas } from '../../blocos/tabela/dados.ts';
import type { BlockId, Slide } from '../../types.ts';
import type { ContribuicaoBloco, NivelAlertaEntropia, SugestaoEntropia } from './modelo.ts';

export interface OpcoesSugestoesEntropia {
  diagnosticos?: readonly SugestaoEntropia[];
  alertaEditorial?: boolean;
  idioma?: 'pt-BR' | 'en-US';
  /** Quando true (Modo Fonte ao Vivo), gera dicas concretas de Markdown/LaTeX para edição direta na fonte. */
  somenteLeitura?: boolean;
  /** Ids dos blocos densos espremidos em áreas estreitas da grade. */
  blocosEspremidos?: readonly BlockId[];
  /** Score atual do slide (escala aberta). */
  score?: number;
  /** Quando true, indica que o slide virou slidument/teleprompter e deve sugerir mover o roteiro para anotações. */
  sugerirMoverParaNotas?: boolean;
  /** Estimativa do Teste do Relance (Glance Test) em segundos. */
  tempoVarreduraSeg?: number;
  /** Contagem de objetos cognitivos simultâneos (regra dos 4–6 objetos). */
  objetosSimultaneos?: number;
  /** Ids dos blocos visualmente dominantes (protagonistas) presentes no slide. */
  protagonistas?: readonly BlockId[];
  /** Penalidade de desequilíbrio espacial KL na grade (nuwell-bits). */
  bitsDesequilibrio?: number;
  /** Ids dos blocos com contraste texto/fundo abaixo do padrão WCAG AA (4,5:1). */
  blocosBaixoContraste?: readonly BlockId[];
}

/**
 * Gera de 1 a 3 sugestões acionáveis (em PT-BR ou EN-US) a partir dos maiores contribuintes
 * de entropia do slide, adaptando o texto para edição visual ou Modo Fonte ao Vivo (`somenteLeitura`).
 */
export function gerarSugestoes(
  slide: Slide,
  contribuintes: readonly ContribuicaoBloco[],
  nivel: NivelAlertaEntropia,
  bitsEstrutura: number,
  bitsConflito: number,
  opcoes: OpcoesSugestoesEntropia = {},
): SugestaoEntropia[] {
  if (nivel === 'ok') return [];

  const en = opcoes.idioma === 'en-US';
  const fonte = Boolean(opcoes.somenteLeitura);

  if (nivel === 'simples') {
    if (
      slide.blocks.some((b) => b.type === 'fonte') &&
      slide.blocks.every((b) => b.type === 'titulo' || b.type === 'fonte')
    ) {
      return [
        {
          codigo: 'revisar-fonte',
          titulo: en ? 'Review imported content' : 'Revisar o conteúdo importado',
          descricao: en
            ? 'Check that the source was rendered as intended before adding more elements.'
            : 'Confira se o conteúdo da fonte foi exibido como esperado antes de acrescentar elementos.',
        },
      ];
    }
    return [
      {
        codigo: 'adicionar-ancora-visual',
        titulo: en ? 'Add a visual anchor' : 'Adicionar foco visual',
        descricao: fonte
          ? en
            ? 'This slide has very low visual stimulus (plain text on blank canvas). Consider adding a figure, chart, KPI, quote, or dynamic background.'
            : 'Este slide está visualmente plano (só texto em fundo liso). Considere incluir uma figura, gráfico, indicador, citação ou fundo dinâmico para chamar mais atenção.'
          : en
            ? 'Plain text on a blank canvas loses engagement. Add a figure, chart, KPI, quote, or animated background.'
            : 'Slide com pouco estímulo visual (texto em fundo liso). Adicione uma imagem, gráfico, indicador ou fundo dinâmico para engajar a plateia.',
      },
    ];
  }
  const blocosEspremidos = opcoes.blocosEspremidos ?? [];
  const blocosBaixoContraste = opcoes.blocosBaixoContraste ?? [];
  const sugestoes: SugestaoEntropia[] = [];
  const codigosUsados = new Set<SugestaoEntropia['codigo']>();

  const adicionar = (sug: SugestaoEntropia) => {
    if (codigosUsados.has(sug.codigo)) return;
    codigosUsados.add(sug.codigo);
    sugestoes.push(sug);
  };

  if (blocosBaixoContraste.length > 0) {
    const alvoContraste = blocosBaixoContraste[0]!;
    const contribContraste = contribuintes.find((c) => c.blockId === alvoContraste);
    adicionar({
      codigo: 'corrigir-contraste',
      titulo: en ? 'Improve color contrast' : 'Melhorar contraste das cores',
      descricao: fonte
        ? en
          ? `Low text/background contrast (${contribContraste?.detalhe ?? 'WCAG < 4.5:1'}) makes this block hard to read in projection. Use darker text or a lighter background.`
          : `Contraste baixo entre texto e fundo (${contribContraste?.detalhe ?? 'WCAG < 4,5:1'}) prejudica a leitura em projeção. Ajuste a cor do texto ou do fundo.`
        : en
          ? `Text and background colors have low contrast (${contribContraste?.detalhe ?? 'WCAG < 4.5:1'}). Restore theme colors or choose a higher-contrast pair.`
          : `As cores de texto e fundo têm baixo contraste (${contribContraste?.detalhe ?? 'WCAG < 4,5:1'}). Restaure as cores do tema ou escolha um par com maior contraste.`,
      blocoAlvo: alvoContraste,
    });
  }

  for (const dica of opcoes.diagnosticos ?? []) adicionar(dica);
  // Um problema editorial isolado não justifica cortar conteúdo.
  if (opcoes.alertaEditorial) return sugestoes.slice(0, 3);

  // Maior contribuinte geral e maior contribuinte associado a um bloco concreto
  const principal = contribuintes[0];
  const principalBloco = contribuintes.find((c) => c.blockId && c.tipo !== 'estrutura' && c.tipo !== 'conflito');
  const alvo = principalBloco ?? principal;

  if (alvo) {
    const blocoAlvo = alvo.blockId || undefined;
    const problemaEhContraste = Boolean(blocoAlvo && blocosBaixoContraste.includes(blocoAlvo));

    if ((alvo.tipo === 'texto' || alvo.tipo === 'lista') && !problemaEhContraste) {
      adicionar({
        codigo: 'dividir-slide',
        titulo: en ? 'Split into 2 slides' : 'Dividir em 2 slides',
        descricao: fonte
          ? en
            ? `This ${alvo.tipo} block accounts for ${alvo.percentual}% of the load (${alvo.detalhe}). Insert \`---\` in Markdown (or start a new \`\\begin{frame}\` in LaTeX) to split it.`
            : `Este bloco concentra ${alvo.percentual}% da carga (${alvo.detalhe}). Divida o slide inserindo \`---\` no Markdown (ou um novo \`\\begin{frame}\` no LaTeX).`
          : en
            ? `The ${alvo.tipo} block accounts for ${alvo.percentual}% of the visual load (${alvo.detalhe}).`
            : `Este bloco concentra ${alvo.percentual}% da carga informacional (${alvo.detalhe}).`,
        blocoAlvo,
      });

      if (
        slide.autoFragment !== true &&
        alvo.tipo === 'lista' &&
        slide.blocks.some((b) => b.id === blocoAlvo && b.type === 'lista' && (b.data.itens?.length ?? 0) > 1)
      ) {
        adicionar({
          codigo: 'ativar-fragmentacao',
          titulo: en ? 'Enable progressive reveal' : 'Ativar revelação progressiva',
          descricao: fonte
            ? en
              ? 'Reveal list items step-by-step (e.g. `\\pause` in LaTeX or progressive fragments) to lower peak load.'
              : 'Revele os itens aos poucos (ex.: `\\pause` no LaTeX ou revelação progressiva) para reduzir o pico instantâneo.'
            : en
              ? 'Reveal list items step-by-step so the audience processes one idea at a time.'
              : 'Revelar os itens aos poucos reduz a carga instantânea na tela.',
          blocoAlvo,
        });
      }
    } else if ((alvo.tipo === 'figura' && alvo.dimensao === 'imagem') || alvo.tipo === 'comparacao') {
      adicionar({
        codigo: 'separar-imagem',
        titulo: en ? 'Give this visual its own slide' : 'Dedicar um slide à imagem',
        descricao: fonte
          ? en
            ? `High visual detail (${alvo.detalhe}) competes with text. Move it after a \`---\` separator onto a dedicated slide.`
            : `Alta densidade visual (${alvo.detalhe}) compete com os demais blocos. Separe-a com \`---\` em um slide dedicado.`
          : en
            ? `High visual detail (${alvo.detalhe}) competes with surrounding blocks.`
            : `Alta densidade de detalhes (${alvo.detalhe}) compete com os demais blocos.`,
        blocoAlvo,
      });
    } else if (alvo.tipo === 'tabela') {
      const blocoTabela = slide.blocks.find((b) => b.id === alvo.blockId && b.type === 'tabela');
      const jaEhGrafico = Boolean(
        blocoTabela &&
        blocoTabela.type === 'tabela' &&
        blocoTabela.data.grafico?.ativo &&
        (blocoTabela.data.grafico.visao ?? 'grafico') === 'grafico',
      );
      const temSerie =
        blocoTabela?.type === 'tabela' &&
        detectarColunasNumericas(blocoTabela.data.cabecalhos ?? [], blocoTabela.data.linhas ?? []).some(
          (coluna) => coluna !== (blocoTabela.data.grafico?.colunaX ?? 0),
        );
      if (!jaEhGrafico && temSerie) {
        adicionar({
          codigo: 'converter-tabela-grafico',
          titulo: en ? 'Convert table to chart or heatmap' : 'Converter tabela em gráfico ou mapa de calor',
          descricao: fonte
            ? en
              ? `Dense table (${alvo.detalhe}). Convert it to a chart with \`grafico: barras\` (or enable \`mapaCalor: true\`) for faster scanning.`
              : `Tabela densa (${alvo.detalhe}). Converta em gráfico com \`grafico: barras\` (ou ative \`mapaCalor: true\`) para facilitar a leitura.`
            : en
              ? `Dense tabular data (${alvo.detalhe}) becomes much easier to scan as a chart or heatmap.`
              : `Tabela densa (${alvo.detalhe}) fica muito mais legível em projeção como gráfico ou mapa de calor.`,
          blocoAlvo,
        });
      }
      adicionar({
        codigo: 'simplificar-tabela',
        titulo: en ? 'Simplify or split the table' : 'Simplificar ou dividir a tabela',
        descricao: fonte
          ? en
            ? `Keep only key columns/rows or split this table across two slides using \`---\`.`
            : `Mantenha apenas colunas essenciais ou divida esta tabela em dois slides usando \`---\`.`
          : en
            ? `Dense tabular data (${alvo.detalhe}) is hard to scan during projection.`
            : `Tabela densa (${alvo.detalhe}) dificulta a leitura em projeção.`,
        blocoAlvo,
      });
    } else if (alvo.tipo === 'codigo') {
      adicionar({
        codigo: 'simplificar-codigo',
        titulo: en ? 'Trim or highlight key lines' : 'Enxugar ou destacar linhas-chave',
        descricao: fonte
          ? en
            ? `Long code listing (${alvo.detalhe}). Trim boilerplate, keep lines under 65 chars, or highlight focus lines.`
            : `Listagem longa (${alvo.detalhe}). Remova trechos auxiliares, mantenha linhas abaixo de 65 colunas ou destaque as linhas-chave.`
          : en
            ? `Long code listing (${alvo.detalhe}) increases cognitive load.`
            : `Listagem longa (${alvo.detalhe}) aumenta a fadiga visual.`,
        blocoAlvo,
      });
    } else if (alvo.tipo === 'equacao') {
      adicionar({
        codigo: 'quebrar-derivacao',
        titulo: en ? 'Split derivation across slides' : 'Separar derivação em passos',
        descricao: fonte
          ? en
            ? 'Keep one core formula per slide and move intermediate steps after `---` (or a new `\\begin{frame}`).'
            : 'Mantenha a equação principal em destaque e mova os passos intermediários após `---` (ou um novo `\\begin{frame}`).'
          : en
            ? 'Keep one core formula per slide and use equation morph for intermediate steps.'
            : 'Mantenha a equação principal em destaque e leve os passos intermediários para o próximo slide.',
        blocoAlvo,
      });
    }
  }

  // Slidument / teleprompter: mover o texto de fala para as Anotações do slide
  if (opcoes.sugerirMoverParaNotas === true) {
    const tempoSeg = opcoes.tempoVarreduraSeg;
    const tempoPt = tempoSeg !== undefined ? ` (~${Math.round(tempoSeg)}s de leitura)` : '';
    const tempoEn = tempoSeg !== undefined ? ` (~${Math.round(tempoSeg)}s reading time)` : '';
    const blocoAlvoNotas =
      alvo && (alvo.tipo === 'texto' || alvo.tipo === 'lista')
        ? alvo.blockId || undefined
        : principalBloco?.blockId || undefined;

    adicionar({
      codigo: 'mover-para-notas',
      titulo: en ? 'Move script to speaker notes' : 'Mover roteiro para as anotações',
      descricao: fonte
        ? en
          ? `This slide became a slidument/teleprompter${tempoEn}. Move the spoken script into a speaker notes block in Markdown/LaTeX (e.g. \`<!-- nota: ... -->\` or \`\\note{...}\`).`
          : `Este slide virou um slidument/teleprompter${tempoPt}. Mova o texto de fala para um bloco de notas no Markdown/LaTeX (ex.: \`<!-- nota: ... -->\` ou \`\\note{...}\`).`
        : en
          ? `This slide became a slidument/teleprompter${tempoEn}. Keep only key points on screen and move the spoken script to the slide's Speaker Notes.`
          : `Este slide virou um slidument/teleprompter${tempoPt}. Mantenha apenas ideias-chave na tela e mova o texto de fala para as Anotações do slide.`,
      blocoAlvo: blocoAlvoNotas,
    });
  }

  // Desequilíbrio espacial na grade (ex.: texto em coluna estreita 25% ao lado de bloco 75% quase vazio)
  if ((opcoes.bitsDesequilibrio ?? 0) >= 15 && (slide.grid?.colunas?.length ?? 1) >= 2) {
    adicionar({
      codigo: 'reequilibrar-grade',
      titulo: en ? 'Rebalance grid columns' : 'Reequilibrar colunas da grade',
      descricao: fonte
        ? en
          ? 'Information is concentrated in a narrow column while another area sits sparse. Adjust column widths (e.g. 50/50) for balanced reading.'
          : 'Muita informação está espremida numa coluna estreita enquanto outra área sobra vazia. Ajuste as larguras das colunas (ex.: 50/50).'
        : en
          ? 'Information is squeezed into a narrow column while another area sits sparse. Equalize column widths for balanced reading.'
          : 'Muita informação está concentrada numa coluna estreita enquanto outra área sobra vazia. Equilibrar as larguras melhora a leitura.',
      blocoAlvo: blocosEspremidos[0],
    });
  }

  // Guerra de protagonistas: 2+ blocos visualmente dominantes disputando foco (Assertion-Evidence)
  const protagonistas = opcoes.protagonistas ?? [];
  if (protagonistas.length >= 2) {
    const nProtagonistas = protagonistas.length;
    adicionar({
      codigo: 'separar-protagonistas',
      titulo: en ? 'Separate visual protagonists' : 'Separar protagonistas visuais',
      descricao: fonte
        ? en
          ? `${nProtagonistas} dominant visual elements compete for focus. Keep 1 visual protagonist per slide (Assertion-Evidence) by separating the others with \`---\` in Markdown (or a new \`\\begin{frame}\` in LaTeX).`
          : `${nProtagonistas} elementos visuais dominantes disputam o foco. Mantenha 1 protagonista visual por slide (Assertion-Evidence) separando os demais com \`---\` no Markdown (ou um novo \`\\begin{frame}\` no LaTeX).`
        : en
          ? `${nProtagonistas} dominant visual elements compete for focus at once. Keep 1 visual protagonist per slide (Assertion-Evidence) and move the others to the next slide.`
          : `${nProtagonistas} elementos visuais dominantes disputam o foco ao mesmo tempo. Mantenha 1 protagonista visual por slide (Assertion-Evidence) e leve os demais para o slide seguinte.`,
      blocoAlvo: protagonistas[0],
    });
  }

  // Estrutura ou conflito dominante / muitos blocos ou objetos simultâneos
  const objetosSimultaneos = opcoes.objetosSimultaneos;
  const muitosObjetos = objetosSimultaneos !== undefined && objetosSimultaneos > 6;
  if (
    principal?.tipo === 'estrutura' ||
    principal?.tipo === 'conflito' ||
    muitosObjetos ||
    ((bitsEstrutura >= 55 || bitsConflito >= 30) && slide.blocks.length >= 4)
  ) {
    const contagemPt = muitosObjetos ? `${objetosSimultaneos} objetos simultâneos` : `${slide.blocks.length} elementos`;
    const contagemEn = muitosObjetos ? `${objetosSimultaneos} simultaneous objects` : `${slide.blocks.length} elements`;

    adicionar({
      codigo: 'reduzir-blocos',
      titulo: en ? 'Reduce simultaneous blocks' : 'Reduzir blocos simultâneos',
      descricao: fonte
        ? en
          ? `${contagemEn} compete for attention. Split secondary blocks into a new slide with \`---\`.`
          : `${contagemPt} disputam atenção no mesmo quadro. Mova parte deles para outro slide com \`---\`.`
        : en
          ? `${contagemEn} are competing for attention on the same slide.`
          : `${contagemPt} disputam atenção no mesmo quadro; priorize 1 ideia central.`,
    });
  }

  // Sugestão de rolagem vertical quando há blocos espremidos ou excesso alto sem rolagem ativa
  if (!slide.grid?.rolagem && (blocosEspremidos.length > 0 || (opcoes.score ?? 0) >= 90) && sugestoes.length < 3) {
    adicionar({
      codigo: 'ativar-rolagem',
      titulo: en ? 'Enable vertical scrolling' : 'Ativar rolagem vertical',
      descricao: fonte
        ? en
          ? 'Dense blocks are squeezed into narrow areas. Split with `---` or enable vertical scrolling for breathing room.'
          : 'Blocos densos estão espremidos na grade. Divida com `---` ou ative a rolagem vertical para ganhar respiro.'
        : en
          ? 'Dense blocks are squeezed into narrow grid areas; vertical scrolling prevents visual cramping.'
          : 'Blocos densos estão espremidos na grade; ativar rolagem vertical evita compressão visual.',
      blocoAlvo: blocosEspremidos[0],
    });
  }

  return sugestoes.slice(0, 3);
}
