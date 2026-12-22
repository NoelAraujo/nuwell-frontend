import terra from '../../assets/img/terra-nasa.webp';
import { retangulos } from '../deck/grade';
import { ordenarBlocosVisualmente } from '../deck/layoutLivre';
import { gradeDoLayout } from '../deck/presets';
import { idLivre, padNumber } from '../deck/editar';
import { abrir } from '../deck/ndjson';
import type { Block, BlockId, LayoutKey, Slide } from '../types';

export { padNumber };

// A demo pública é o deck APROVADO em `examples/tour-nuwell/` (referência explícita,
// não um glob de `projetos/`): projetos locais nunca entram no bundle. Sem o arquivo
// (ou no Node, que não tem `import.meta.glob`), volta o deck embutido abaixo, que
// exercita os oito blocos dos presets.
function deckDaDemo(): { titulo: string; slides: Slide[] } | null {
  let decks: Record<string, string>;
  try {
    decks = import.meta.glob('/examples/tour-nuwell/deck.ndjson', { query: '?raw', import: 'default', eager: true });
  } catch {
    return null;
  }
  const demo = decks['/examples/tour-nuwell/deck.ndjson'];
  if (!demo) return null;
  const lido = abrir(demo);
  return lido.ok ? { titulo: lido.deck.titulo, slides: comImagensEmpacotadas(lido.deck.slides) } : null;
}

function slidesDoProjeto(): Slide[] | null {
  return deckDaDemo()?.slides ?? null;
}

/** O título do deck que o app abre: o da demo empacotada, ou o do deck de reserva. */
export function tituloInicial(): string {
  return deckDaDemo()?.titulo ?? 'Apresentação de exemplo';
}

/**
 * As imagens da demo (`imagens/x.jpg` no deck) viajam EMPACOTADAS com o app: o site oficial é
 * estático e não tem a rota `/api/projetos/<nome>/imagens/`. O Vite as emite com hash e esta
 * função troca cada referência `imagens/<arquivo>` pela URL final.
 */
function comImagensEmpacotadas(slides: Slide[]): Slide[] {
  let urls: Record<string, string>;
  try {
    urls = import.meta.glob('/examples/tour-nuwell/imagens/*', { query: '?url', import: 'default', eager: true });
  } catch {
    return slides;
  }
  const porNome = new Map(Object.entries(urls).map(([caminho, url]) => [caminho.split('/').pop()!, url]));
  return slides.map((slide) => ({
    ...slide,
    blocks: slide.blocks.map((bloco) => {
      const data = bloco.data as { imagem?: unknown };
      if (bloco.type !== 'figura' || typeof data.imagem !== 'string' || !data.imagem.startsWith('imagens/'))
        return bloco;
      const url = porNome.get(data.imagem.slice('imagens/'.length));
      return url ? ({ ...bloco, data: { ...bloco.data, imagem: url } } as typeof bloco) : bloco;
    }),
  }));
}

/** O conteúdo de um slide de exemplo, nos 8 blocos que os presets conhecem. */
interface ExampleData {
  layout: LayoutKey;
  category: string;
  title: string;
  subtitle: string;
  intro: string;
  first: [valor: string, unidade: string, legenda: string];
  second: [valor: string, unidade: string, legenda: string];
  photoCaption: string;
  listTitle: string;
  items: string[];
  equation: [numerador: string, denominador: string, resultado: string];
  equationLabel: string;
  quote: string;
  quoteCaption: string;
  footer: string;
}

function exampleSlide(number: number, data: ExampleData): Slide {
  const blocks: Block[] = [
    { id: 'title', type: 'titulo', data: { titulo: data.title, subtitulo: data.subtitle } },
    { id: 'intro', type: 'texto', data: { texto: data.intro } },
    {
      id: 'percent',
      type: 'indicador',
      data: { valor: data.first[0], unidade: data.first[1], legenda: data.first[2] },
    },
    {
      id: 'time',
      type: 'indicador',
      data: { valor: data.second[0], unidade: data.second[1], legenda: data.second[2] },
    },
    {
      id: 'photo',
      type: 'figura',
      data: {
        tipo: 'imagem',
        imagem: terra,
        alt: 'O planeta Terra visto do espaço (NASA)',
        legenda: data.photoCaption,
      },
    },
    { id: 'list', type: 'lista', data: { titulo: data.listTitle, itens: data.items } },
    {
      id: 'equation',
      type: 'equacao',
      data: {
        numerador: data.equation[0],
        denominador: data.equation[1],
        resultado: data.equation[2],
        legenda: data.equationLabel,
      },
    },
    { id: 'quote', type: 'citacao', data: { texto: data.quote, fonte: data.quoteCaption } },
  ];
  return {
    id: number,
    layout: data.layout,
    square: false,
    category: data.category,
    number: padNumber(number),
    footer: data.footer,
    blocks,
    grid: gradeDoLayout(
      data.layout,
      blocks,
      blocks.map((block) => block.id),
    ),
  };
}

export function initialSlides(): Slide[] {
  return (
    slidesDoProjeto() ?? [
      exampleSlide(1, {
        layout: 'bento',
        category: 'CIDADES / MOBILIDADE',
        title: 'A cidade de\n15 minutos\ncomeça na rua.',
        subtitle: 'Mais perto do que importa.',
        intro:
          'Bairros completos aproximam moradia, trabalho e serviços. Quando o cotidiano cabe em caminhadas curtas, a rua volta a ser um espaço de encontro.',
        first: ['68', '%', 'dos trajetos podem\nacontecer no bairro'],
        second: ['12', ' min', 'para chegar ao\nque você precisa'],
        photoCaption: 'A Terra: nosso ponto de partida (NASA).',
        listTitle: 'Uma rua para todos',
        items: ['Calçadas acessíveis', 'Travessias seguras', 'Comércio a poucos minutos'],
        equation: ['A · P', 'T', '= V'],
        equationLabel: 'Proximidade gera valor.',
        quote: '“A melhor cidade é aquela em que as pessoas conseguem chegar onde precisam com autonomia.”',
        quoteCaption: 'Princípio de planejamento urbano',
        footer: 'Design que aproxima',
      }),
      exampleSlide(2, {
        layout: 'split',
        category: 'PLANEJAMENTO / PROJETO',
        title: 'Do plano à prática.',
        subtitle: 'Uma direção clara para começar.',
        intro:
          'Todo projeto começa com uma ideia. Definir prioridades, dividir o trabalho em etapas e revisar o caminho ajuda a transformar intenção em uma entrega concreta.',
        first: ['3', ' etapas', 'para organizar o trabalho'],
        second: ['4', ' semanas', 'de um cronograma de exemplo'],
        photoCaption: 'Um novo olhar para o cotidiano.',
        listTitle: 'Um passo de cada vez',
        items: ['Definir o objetivo', 'Preparar a primeira versão', 'Revisar e melhorar'],
        equation: ['E · F', 'T', '= R'],
        equationLabel: 'Esforço e foco geram resultado.',
        quote: '“Começar pequeno permite aprender antes de dar o próximo passo.”',
        quoteCaption: 'Mensagem de exemplo',
        footer: 'Da ideia à primeira entrega',
      }),
      exampleSlide(3, {
        layout: 'center',
        category: 'IDEIAS / PRÓXIMOS PASSOS',
        title: 'Pequenas ações, grandes resultados.',
        subtitle: 'O próximo passo pode ser simples.',
        intro:
          'Mudanças consistentes nascem de ações possíveis. Escolha uma prioridade, coloque uma ideia em prática e observe o que pode ser ajustado na próxima rodada.',
        first: ['5', ' ações', 'para testar novas possibilidades'],
        second: ['1', ' objetivo', 'para manter o foco da equipe'],
        photoCaption: 'Novas possibilidades a cada dia.',
        listTitle: 'Para seguir em frente',
        items: ['Escolher uma prioridade', 'Testar com pessoas', 'Compartilhar o aprendizado'],
        equation: ['A · C', 'T', '= I'],
        equationLabel: 'Ação e constância criam impacto.',
        quote: '“A próxima versão começa com aquilo que aprendemos hoje.”',
        quoteCaption: 'Mensagem de exemplo',
        footer: 'Aprender, ajustar, continuar',
      }),
    ]
  );
}

/** A ordem de leitura do slide, com os blocos ocultos (fora da grade e sem `pos`) no fim. */
export function readingOrder(slide: Slide): BlockId[] {
  const { visiveis, ocultos } = ordenarBlocosVisualmente(slide);
  return [...visiveis.map((block) => block.id), ...ocultos.map((block) => block.id)];
}

/** Os blocos que a grade não mostra. */
export function hiddenBlocks(slide: Slide): Block[] {
  const naGrade = retangulos(slide.grid);
  return slide.blocks.filter((block) => !naGrade.has(block.id));
}

/** O slide como ficaria no layout `layout` (prévia do seletor e medição). */
export function slideAs(slide: Slide, layout: LayoutKey): Slide {
  return {
    ...slide,
    layout,
    grid: gradeDoLayout(layout, slide.blocks, readingOrder(slide), slide.grid.vagas !== undefined),
  };
}

/** Texto do título como o navegador lê (`textContent`): as quebras viram espaço. */
export function titleText(slide: Slide): string {
  const title = slide.blocks.find((block) => block.type === 'titulo');
  return title?.type === 'titulo' ? title.data.titulo.replace(/\n/g, ' ') : slide.category || 'Slide sem título';
}

/** Um id livre no slide, a partir do id que o bloco já tinha (`percent` → `percent-2`). */
export function freeBlockId(slide: Slide, base: BlockId): BlockId {
  return idLivre(
    slide.blocks.map((block) => block.id),
    base,
  );
}
