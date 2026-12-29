import { criarDadosCena3d } from '../blocos/cena3d/modelo.ts';
import { criarDadosGrafos } from '../blocos/grafos/modelo.ts';
// CATÁLOGO DE BLOCOS — o que existe, como se chama, com que dados um bloco novo
// nasce e a descrição de uma linha que a IA lê (docs/PLANO-NDJSON-IA.md, F0/F0b/F0c).
//
// Puro: sem Svelte, sem DOM e sem asset. O que o catálogo NÃO sabe é onde a imagem
// mora — quem cria um bloco `figura` passa o caminho em `opcoes.imagem`, porque o
// mesmo catálogo serve ao deck de exemplo e, no F1, ao arquivo do usuário. Sem
// caminho, a figura nasce vazia e o palco mostra o quadro "Substituir imagem".
//
// Os nomes dos tipos são os mesmos do `T` do `deck.ndjson`: quando o codec chegar,
// `type` e `data` vão para o arquivo como estão.

import type { Block, BlockId, BlockType } from '../types.ts';
import { criarDadosAtividade, type ModalidadeAtividade } from '../blocos/atividade/modelo.ts';
import { criarDadosFormas } from '../blocos/formas/modelo.ts';
import { criarDadosMovimento } from '../blocos/movimento/modelo.ts';
import { criarDadosTimeline } from '../blocos/timeline/modelo.ts';
import { criarDadosVideo } from '../blocos/video/modelo.ts';
import { criarDadosRelogio, type ModoRelogio } from '../blocos/relogio/modelo.ts';
import { criarDadosComparacao } from '../blocos/comparacao/modelo.ts';
import { criarDadosDinamico } from '../blocos/dinamico/modelo.ts';
import { criarDadosVazado } from '../blocos/vazado/modelo.ts';
import { criarDadosObjeto3d } from '../blocos/objeto3d/modelo.ts';
import { criarDadosDispositivo, type AparelhoDispositivo } from '../blocos/dispositivo/modelo.ts';
import { criarDadosArtigo } from '../blocos/artigo/modelo.ts';

/** A ordem do menu do "+" (painel Estrutura). É a mesma ordem do plano. */
export const TIPOS: readonly BlockType[] = [
  'titulo',
  'texto',
  'indicador',
  'figura',
  'lista',
  'equacao',
  'citacao',
  'codigo',
  'tabela',
  'caixa',
  'fonte',
  'comparacao',
  'dinamico',
  'dispositivo',
  'vazado',
  'objeto3d',
  'timeline',
  'formas',
  'movimento',
  'grafos',
  'cena3d',
  'atividade',
  'video',
  'relogio',
  'artigo',
];

/** Tipos liberados na interface. */
export const TIPOS_INSERIVEIS: readonly BlockType[] = TIPOS;

/** Capacidade de um tipo ocupar a sangria do slide. O valor é uma propriedade
 * do tipo; dados do bloco só podem desligar o modo automático (`sangria: false`)
 * ou ligar o modo opcional (`sangria: true`). */
export type CapacidadeSangria = 'automatica' | 'opcional';
export const CAPACIDADE_SANGRIA = {
  vazado: 'automatica',
  dinamico: 'automatica',
  figura: 'opcional',
  dispositivo: 'opcional',
} as const satisfies Readonly<Record<string, CapacidadeSangria>>;

/** O nome do tipo na interface. */
export const NOME_DO_TIPO: Readonly<Record<BlockType, string>> = {
  timeline: 'Linha do tempo',
  grafos: 'Grafos',
  cena3d: 'Cena 3D',
  formas: 'Formas',
  movimento: 'Movimento (Física)',
  video: 'Vídeo',
  relogio: 'Cronômetro',
  artigo: 'Artigo',
  atividade: 'Atividade interativa',
  objeto3d: 'Objeto 3D',
  comparacao: 'Comparação',
  dinamico: 'Fundo dinâmico',
  vazado: 'Texto vazado',
  dispositivo: 'Dispositivo',
  titulo: 'Título',
  texto: 'Texto',
  indicador: 'Indicador',
  figura: 'Figura',
  lista: 'Lista',
  equacao: 'Equação',
  citacao: 'Citação',
  codigo: 'Código',
  tabela: 'Tabela',
  caixa: 'Caixa',
  fonte: 'Fonte preservada',
};

/** Uma linha sobre o tipo, para quem escolhe no menu (e, no F1, para a IA). */
export const DESCRICAO_DO_TIPO: Readonly<Record<BlockType, string>> = {
  timeline: 'Eventos em ordem, com datas, títulos e destaque progressivo',
  grafos: 'Redes de vértices e arestas com algoritmos passo a passo',
  cena3d: 'Cena 3D didática de física, química, óptica e engenharia, com etapas',
  formas: 'Diagramas e formas que se transformam passo a passo',
  movimento: 'Animações de física básica (MRU, MRUV, oblíquo, circular, pêndulo e plano inclinado)',
  video: 'Vídeo local (.mp4/.webm) ou incorporado (YouTube, Vimeo, Dailymotion)',
  relogio: 'Relógio ao vivo ou cronômetro regressivo para intervalos e provas',
  atividade: 'Quiz, votação ou resposta aberta, respondida pelos alunos ao vivo',
  objeto3d: 'Modelo GLB com câmera, iluminação, animação e rótulos presos ao objeto',
  comparacao: 'Duas imagens alinhadas com revelação e anotações por camada',
  dinamico: 'Fundo de gradientes animados, com título e subtítulo opcionais',
  vazado: 'Texto e fórmulas recortados em um véu sobre imagem, cor ou gradiente',
  dispositivo: 'Celular, tablet ou notebook com imagens nas telas e enquadramento ajustável',
  artigo: 'Artigo com múltiplas páginas e destaques ordenados por etapa',
  titulo: 'Título e subtítulo do assunto',
  texto: 'Um parágrafo corrido',
  indicador: 'Um número em destaque, com legenda',
  figura: 'Imagem com legenda',
  lista: 'Itens em lista, com título',
  equacao: 'Fórmula em LaTeX e legenda',
  citacao: 'Uma frase com a fonte',
  codigo: 'Código literal e linguagem',
  tabela: 'Cabeçalhos e linhas de células',
  caixa: 'Conteúdo em caixa Beamer',
  fonte: 'LaTeX preservado com diagnóstico',
};

/** Tipo de bloco -> sufixo da chave i18n `structure.type.*` (nomes em inglês). */
export const CHAVE_I18N_DO_TIPO = {
  timeline: 'timeline',
  grafos: 'graphs',
  cena3d: 'scene3d',
  formas: 'shapes',
  movimento: 'motion',
  video: 'video',
  relogio: 'clock',
  atividade: 'activity',
  objeto3d: 'object3d',
  vazado: 'cutoutText',
  dispositivo: 'device',
  artigo: 'article',
  dinamico: 'dynamic',
  comparacao: 'comparison',
  titulo: 'title',
  texto: 'text',
  indicador: 'metric',
  figura: 'image',
  lista: 'list',
  equacao: 'equation',
  citacao: 'quote',
  codigo: 'code',
  tabela: 'table',
  caixa: 'box',
  fonte: 'source',
} as const satisfies Record<BlockType, string>;

/** `DESCRICAO_DO_TIPO` em inglês. */
export const DESCRICAO_EN_DO_TIPO: Readonly<Record<BlockType, string>> = {
  timeline: 'Ordered events with dates, titles and progressive focus',
  grafos: 'Networks of vertices and edges with step-by-step algorithms',
  cena3d: 'Teaching 3D scene for physics, chemistry, optics and engineering, with steps',
  formas: 'Diagrams and shapes that transform step by step',
  movimento: 'Basic physics motion animations (MRU, MRUV, projectile, circular, pendulum, inclined plane)',
  video: 'Local video (.mp4/.webm) or privacy-preserving embed (YouTube, Vimeo, Dailymotion)',
  relogio: 'Live clock or countdown timer for breaks and exams',
  atividade: 'Quiz, poll or open response answered live by students',
  objeto3d: 'GLB model with camera, lighting, animation and anchored labels',
  titulo: 'Title and subtitle for a topic',
  texto: 'A paragraph of text',
  indicador: 'A highlighted number with a caption',
  figura: 'Image with caption',
  lista: 'List items with a title',
  equacao: 'LaTeX formula and caption',
  citacao: 'A quote with its source',
  codigo: 'Code with its language',
  tabela: 'Rows and columns',
  caixa: 'A titled content box',
  fonte: 'Preserved LaTeX source',
  vazado: 'Text cutouts over an image, color or gradient',
  dispositivo: 'Phone, tablet or laptop with screen images',
  artigo: 'Multi-page article with ordered highlight steps',
  dinamico: 'Animated gradients with optional title and subtitle',
  comparacao: 'Two aligned images with reveal and annotations',
};

/** O que um bloco novo precisa de fora do catálogo. */
export interface OpcoesDeBloco {
  /** Caminho da imagem do bloco `figura` (o catálogo não conhece asset nenhum). */
  imagem?: string;
  /** Código TikZ do bloco `figura` (a figura nasce como desenho, sem imagem). */
  tikz?: string;
  /** Bibliotecas TikZ que o código pede (`\\usetikzlibrary`). */
  tikzBibliotecas?: string[];
  /** Fonte Mermaid do bloco `figura` (diagrama renderizado no navegador). */
  mermaid?: string;
  /** Modalidade inicial do bloco `atividade` (padrão `'quiz'`). */
  modalidade?: ModalidadeAtividade;
  /** Modo inicial do bloco `relogio` (padrão `'cronometro'`). */
  modoRelogio?: ModoRelogio;
  /** Aparelho inicial do bloco `dispositivo` (padrão `'celular'`). */
  aparelho?: AparelhoDispositivo;
}

/**
 * Fonte Mermaid COLADA pelo autor → o que o bloco guarda. Aceita só o diagrama
 * ou a cerca ```mermaid já pronta (a cerca é removida). `null` quando não há
 * nada para desenhar. Mantém o mesmo limite da fonte TikZ (50 mil caracteres).
 */
export function prepararMermaidColado(texto: string): { mermaid: string } | null {
  const fonte = texto.replace(/\r\n?/g, '\n').trim();
  if (!fonte) return null;
  const semCerca = fonte
    .replace(/^```+\s*mermaid\s*\n?/i, '')
    .replace(/\n?```+\s*$/i, '')
    .trim();
  if (!semCerca || semCerca.length > 50_000) return null;
  return { mermaid: semCerca };
}

/**
 * Código TikZ COLADO pelo autor → o que o bloco guarda. Aceita o documento
 * inteiro (fica só o `tikzpicture`, e as `\\usetikzlibrary` do preâmbulo viram
 * `bibliotecas`), o ambiente sozinho, ou só os comandos (ganham o ambiente).
 * `null` quando não há nada para desenhar.
 */
export function prepararTikzColado(texto: string): { tikz: string; bibliotecas: string[] } | null {
  const fonte = texto.replace(/\r\n?/g, '\n').trim();
  if (!fonte) return null;
  const bibliotecas = [
    ...new Set(
      [...fonte.matchAll(/\\usetikzlibrary\s*\{([^}]*)\}/g)].flatMap((achado) =>
        achado[1]!
          .split(',')
          .map((nome) => nome.trim())
          .filter(Boolean),
      ),
    ),
  ];
  const inicio = fonte.indexOf('\\begin{tikzpicture}');
  const fim = fonte.lastIndexOf('\\end{tikzpicture}');
  if (inicio >= 0 && fim > inicio) return { tikz: fonte.slice(inicio, fim + '\\end{tikzpicture}'.length), bibliotecas };
  const corpo = fonte.replace(/\\usetikzlibrary\s*\{[^}]*\}\s*/g, '').trim();
  if (!corpo) return null;
  // Outro ambiente (circuitikz, por exemplo) segue como veio; comandos soltos ganham o ambiente.
  return {
    tikz: /\\begin\s*\{/.test(corpo) ? corpo : `\\begin{tikzpicture}\n${corpo}\n\\end{tikzpicture}`,
    bibliotecas,
  };
}

/** O bloco novo de cada tipo, com o conteúdo de exemplo que faz ele desenhar. */
export function blocoNovo(
  tipo: BlockType,
  id: BlockId,
  opcoes: OpcoesDeBloco = {},
  idioma: 'pt-BR' | 'en-US' = 'pt-BR',
): Block {
  const ingles = idioma === 'en-US';
  switch (tipo) {
    case 'atividade':
      return { id, type: 'atividade', data: criarDadosAtividade(opcoes.modalidade ?? 'quiz', idioma) };
    case 'grafos':
      return { id, type: 'grafos', data: criarDadosGrafos() };
    case 'cena3d':
      return { id, type: 'cena3d', data: criarDadosCena3d() };
    case 'formas':
      return { id, type: 'formas', data: criarDadosFormas(idioma) };
    case 'movimento':
      return { id, type: 'movimento', data: criarDadosMovimento(idioma) };
    case 'timeline':
      return { id, type: 'timeline', data: criarDadosTimeline(idioma) };
    case 'video':
      return { id, type: 'video', data: criarDadosVideo(idioma) };
    case 'relogio': {
      const dados = criarDadosRelogio(idioma);
      if (opcoes.modoRelogio === 'relogio') {
        dados.modo = 'relogio';
        dados.titulo = ingles ? 'Clock' : 'Relógio';
      }
      return { id, type: 'relogio', data: dados };
    }
    case 'objeto3d':
      return { id, type: 'objeto3d', data: criarDadosObjeto3d() };
    case 'comparacao':
      return { id, type: 'comparacao', data: criarDadosComparacao() };
    case 'dinamico':
      return { id, type: 'dinamico', data: criarDadosDinamico(idioma) };
    case 'vazado':
      return { id, type: 'vazado', data: criarDadosVazado(idioma) };
    case 'dispositivo': {
      const dados = criarDadosDispositivo();
      if (opcoes.aparelho) {
        dados.aparelho = opcoes.aparelho;
        if (opcoes.aparelho === 'conjunto') {
          dados.telas.secundaria = { imagem: '', alt: '', ajuste: dados.telas.principal.ajuste };
        }
      }
      return { id, type: 'dispositivo', data: dados };
    }
    case 'artigo':
      return { id, type: 'artigo', data: criarDadosArtigo() };
    case 'titulo':
      return { id, type: 'titulo', data: { titulo: ingles ? 'Block title' : 'Título do bloco', subtitulo: '' } };
    case 'texto':
      return { id, type: 'texto', data: { texto: ingles ? 'Write the block text.' : 'Escreva o texto do bloco.' } };
    case 'indicador':
      return {
        id,
        type: 'indicador',
        data: { valor: '00', unidade: '%', legenda: ingles ? 'what this number measures' : 'o que este número mede' },
      };
    case 'figura':
      if (opcoes.mermaid)
        return {
          id,
          type: 'figura',
          data: {
            tipo: 'imagem',
            imagem: '',
            alt: ingles ? 'Mermaid diagram' : 'Diagrama Mermaid',
            legenda: '',
            estiloLegenda: 'nenhuma',
            mermaid: opcoes.mermaid,
          },
        };
      if (opcoes.tikz)
        return {
          id,
          type: 'figura',
          data: {
            tipo: 'imagem',
            imagem: '',
            alt: ingles ? 'TikZ diagram' : 'Diagrama TikZ',
            legenda: '',
            estiloLegenda: 'nenhuma',
            tikz: opcoes.tikz,
            ...(opcoes.tikzBibliotecas?.length ? { tikzBibliotecas: opcoes.tikzBibliotecas } : {}),
          },
        };
      return {
        id,
        type: 'figura',
        data: {
          tipo: 'imagem',
          imagem: opcoes.imagem ?? '',
          alt: ingles ? 'Image description' : 'Descrição da imagem',
          legenda: ingles ? 'Image caption.' : 'Legenda da figura.',
          estiloLegenda: 'nenhuma',
        },
      };
    case 'lista':
      return {
        id,
        type: 'lista',
        data: {
          titulo: ingles ? 'A list' : 'Uma lista',
          itens: ingles ? ['First item', 'Second item'] : ['Primeiro item', 'Segundo item'],
        },
      };
    case 'equacao':
      return {
        id,
        type: 'equacao',
        data: { latex: '\\frac{a}{b} = c', legenda: ingles ? 'Equation caption.' : 'Legenda da equação.' },
      };
    case 'codigo':
      return { id, type: 'codigo', data: { codigo: '', linguagem: '' } };
    case 'tabela':
      return {
        id,
        type: 'tabela',
        data: {
          cabecalhos: ['Item', 'Q1', 'Q2'],
          linhas: ingles
            ? [
                ['Category A', '120', '165'],
                ['Category B', '95', '140'],
                ['Category C', '150', '190'],
              ]
            : [
                ['Categoria A', '120', '165'],
                ['Categoria B', '95', '140'],
                ['Categoria C', '150', '190'],
              ],
        },
      };
    case 'caixa':
      return { id, type: 'caixa', data: { titulo: '', texto: '', estilo: 'normal' } };
    case 'fonte':
      return { id, type: 'fonte', data: { formato: 'latex', codigo: '', motivo: '' } };
    case 'citacao':
      return {
        id,
        type: 'citacao',
        data: {
          texto: ingles ? 'A quote worth highlighting.' : 'Uma frase que merece destaque.',
          fonte: ingles ? 'Source' : 'Fonte',
        },
      };
  }
}
