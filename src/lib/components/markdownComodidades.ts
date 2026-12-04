/**
 * Comodidades puras do editor Markdown do nuwell:
 * 1. Autocomplete de diretivas (`:::` ou `/`)
 * 2. Auto-fechamento de blocos (`:::tipo`, `$$`, ```` ``` ````) ao pressionar Enter
 * 3. Busca e substituição
 * 4. Atalhos de formatação (`**`, `*`, `$`, `` ` ``) e inserção rápida de slide
 * 5. Nomeação segura de imagens coladas/arrastadas
 */
import { LAYOUTS } from '../data/layouts.ts';
import type { FaixaLinhasAtiva, FaixaSlideMarkdown } from './sintaxeFonte.ts';

export interface TemplateDiretivaMarkdown {
  id: string;
  nomePt: string;
  nomeEn: string;
  descPt: string;
  descEn: string;
  tipo: string;
  palavras: string;
  antes: string;
  depois: string;
}

export const TEMPLATES_DIRETIVAS_MARKDOWN: readonly TemplateDiretivaMarkdown[] = [
  {
    id: 'timeline',
    nomePt: 'Timeline',
    nomeEn: 'Timeline',
    descPt: 'Linha do tempo com marcos',
    descEn: 'Timeline with milestones',
    tipo: 'timeline',
    palavras: 'timeline linha do tempo cronologia marcos',
    antes: ':::timeline\n- 1961 | ',
    depois: ' | Descrição do evento.\n- 1969 | Pouso na Lua | Apollo 11 chega à Lua.\n:::',
  },
  {
    id: 'caixa',
    nomePt: 'Caixa de destaque',
    nomeEn: 'Callout box',
    descPt: 'Bloco estilo Beamer (destaque/info/alerta)',
    descEn: 'Beamer-style box (highlight/info/alert)',
    tipo: 'caixa',
    palavras: 'caixa box destaque alerta info block',
    antes: ':::caixa destaque\ntitulo: ',
    depois: '\nTexto principal da caixa.\n:::',
  },
  {
    id: 'indicador',
    nomePt: 'Indicador (KPI)',
    nomeEn: 'Metric (KPI)',
    descPt: 'Número em destaque com unidade e legenda',
    descEn: 'Highlighted figure with unit and caption',
    tipo: 'indicador',
    palavras: 'indicador kpi metrica numero valor',
    antes: ':::indicador\nvalor: ',
    depois: '\nunidade: %\nlegenda: Descrição do indicador\n:::',
  },
  {
    id: 'equacao',
    nomePt: 'Equação LaTeX',
    nomeEn: 'LaTeX equation',
    descPt: 'Bloco matemático centralizado $$',
    descEn: 'Centered math block $$',
    tipo: 'equacao',
    palavras: 'equacao equation math formula latex',
    antes: '$$\n',
    depois: '\n$$',
  },
  {
    id: 'figura',
    nomePt: 'Figura',
    nomeEn: 'Figure',
    descPt: 'Imagem com legenda e texto alternativo',
    descEn: 'Image with caption and alt text',
    tipo: 'figura',
    palavras: 'figura figure imagem image foto',
    antes: ':::figura\nimagem: ',
    depois: '\nlegenda: Legenda da figura\n:::',
  },
  {
    id: 'comparacao',
    nomePt: 'Comparação',
    nomeEn: 'Comparison',
    descPt: 'Antes e depois interativo',
    descEn: 'Interactive before/after slider',
    tipo: 'comparacao',
    palavras: 'comparacao comparison antes depois slider',
    antes: ':::comparacao\ninicial: ',
    depois: ' | Antes\nrevelada: imagens/depois.png | Depois\n:::',
  },
  {
    id: 'codigo',
    nomePt: 'Código',
    nomeEn: 'Code block',
    descPt: 'Bloco de código com destaque de sintaxe',
    descEn: 'Syntax-highlighted code block',
    tipo: 'codigo',
    palavras: 'codigo code python javascript ts',
    antes: '```python\n',
    depois: '\n```',
  },
  {
    id: 'tabela',
    nomePt: 'Tabela',
    nomeEn: 'Table',
    descPt: 'Tabela Markdown estruturada',
    descEn: 'Structured Markdown table',
    tipo: 'tabela',
    palavras: 'tabela table dados colunas',
    antes: '| ',
    depois: ' | Coluna B |\n| --- | --- |\n| Valor 1 | Valor 2 |',
  },
  {
    id: 'citacao',
    nomePt: 'Citação',
    nomeEn: 'Quote',
    descPt: 'Citação em destaque com autoria',
    descEn: 'Highlighted quote with attribution',
    tipo: 'citacao',
    palavras: 'citacao quote frase autor',
    antes: '> ',
    depois: '\n> — Autor',
  },
  {
    id: 'relogio',
    nomePt: 'Cronômetro',
    nomeEn: 'Timer',
    descPt: 'Cronômetro ou relógio no slide',
    descEn: 'Slide countdown timer or clock',
    tipo: 'indicador',
    palavras: 'relogio cronometro timer tempo',
    antes: ':::relogio\nmodo: cronometro\nduracao: ',
    depois: '\n:::',
  },
  {
    id: 'video',
    nomePt: 'Vídeo',
    nomeEn: 'Video',
    descPt: 'Vídeo incorporado com legenda',
    descEn: 'Embedded video with caption',
    tipo: 'figura',
    palavras: 'video youtube mp4',
    antes: ':::video\nurl: ',
    depois: '\nlegenda: Legenda do vídeo\n:::',
  },
  {
    id: 'slide',
    nomePt: 'Novo slide',
    nomeEn: 'New slide',
    descPt: 'Separador --- e título do próximo slide',
    descEn: 'Slide separator --- and heading',
    tipo: 'slide',
    palavras: 'slide novo separador pagina',
    antes: '---\n\n# ',
    depois: '\n',
  },
  {
    id: 'quiz',
    nomePt: 'Quiz',
    nomeEn: 'Quiz',
    descPt: 'Pergunta de múltipla escolha com alternativa correta',
    descEn: 'Multiple-choice question with a correct answer',
    tipo: 'atividade',
    palavras: 'quiz pergunta multipla escolha atividade prova',
    antes: ':::quiz\n# Quiz\n\nPergunta do quiz?\n\n- [x] Alternativa correta\n- [ ] Alternativa incorreta',
    depois: '\n:::',
  },
  {
    id: 'votacao',
    nomePt: 'Votação',
    nomeEn: 'Poll',
    descPt: 'Enquete rápida com alternativas, sem resposta certa',
    descEn: 'Quick poll with options and no correct answer',
    tipo: 'atividade',
    palavras: 'votacao poll enquete votar opiniao',
    antes: ':::poll\n# Votação\n\nQual é a sua opinião?\n\n- [ ] Opção A\n- [ ] Opção B',
    depois: '\n:::',
  },
  {
    id: 'resposta-aberta',
    nomePt: 'Resposta aberta',
    nomeEn: 'Open response',
    descPt: 'Atividade dissertativa respondida pela turma',
    descEn: 'Open-ended activity answered by the class',
    tipo: 'atividade',
    palavras: 'resposta aberta open response dissertativa texto',
    antes: ':::open-response\n# Resposta aberta\n\nDescreva sua resposta.',
    depois: '\n:::',
  },
  {
    id: 'mermaid',
    nomePt: 'Diagrama Mermaid',
    nomeEn: 'Mermaid diagram',
    descPt: 'Fluxograma ou diagrama de sequência em Mermaid',
    descEn: 'Flowchart or sequence diagram in Mermaid',
    tipo: 'figura',
    palavras: 'mermaid diagrama fluxograma sequencia grafo',
    antes: ':::mermaid\n```mermaid\ngraph TD\n  A[Início] --> B[Fim]\n```\n',
    depois: ':::',
  },
  {
    id: 'tikz',
    nomePt: 'Figura TikZ',
    nomeEn: 'TikZ figure',
    descPt: 'Desenho vetorial em TikZ/PGFPlots',
    descEn: 'TikZ/PGFPlots vector drawing',
    tipo: 'figura',
    palavras: 'tikz pgfplots desenho vetor figura diagrama',
    antes: ':::tikz\n```tikz\n\\begin{tikzpicture}\n  \\draw (0,0) -- (1,1);\n\\end{tikzpicture}\n```\n',
    depois: ':::',
  },
  {
    id: 'dispositivo',
    nomePt: 'Dispositivo',
    nomeEn: 'Device mockup',
    descPt: 'Celular ou tablet com captura de tela',
    descEn: 'Phone or tablet with a screen capture',
    tipo: 'dispositivo',
    palavras: 'dispositivo device celular tablet mockup tela',
    antes: ':::dispositivo\naparelho: celular\nimagem: ',
    depois: '\n:::',
  },
  {
    id: 'objeto3d',
    nomePt: 'Objeto 3D',
    nomeEn: '3D object',
    descPt: 'Modelo GLB interativo no slide',
    descEn: 'Interactive GLB model on the slide',
    tipo: 'objeto3d',
    palavras: 'objeto3d 3d objeto modelo glb three',
    antes: ':::objeto3d\narquivo: ',
    depois: '\n:::',
  },
  {
    id: 'dinamico',
    nomePt: 'Fundo dinâmico',
    nomeEn: 'Dynamic background',
    descPt: 'Capa com fundo animado e paleta',
    descEn: 'Cover with animated background and palette',
    tipo: 'dinamico',
    palavras: 'dinamico dynamic fundo animado aurora gradiente',
    antes: ':::dinamico\ntitulo: ',
    depois: '\nsubtitulo: Fundo animado\nestilo: aurora\npaleta: oceano\n:::',
  },
  {
    id: 'vazado',
    nomePt: 'Texto vazado',
    nomeEn: 'Cutout text',
    descPt: 'Texto recortado sobre cor, gradiente ou imagem',
    descEn: 'Text cut out of a color, gradient or image',
    tipo: 'vazado',
    palavras: 'vazado cutout texto recorte fundo',
    antes: ':::vazado\ntexto: ',
    depois: '\nfundo: gradiente\n:::',
  },
  {
    id: 'fonte',
    nomePt: 'Fonte (código)',
    nomeEn: 'Source snippet',
    descPt: 'Bloco que exibe código-fonte bruto',
    descEn: 'Block that shows raw source code',
    tipo: 'fonte',
    palavras: 'fonte source codigo latex bruto',
    antes: ':::fonte latex\n',
    depois: '\n:::',
  },
  {
    id: 'slide-diretiva',
    nomePt: 'Slide (diretiva)',
    nomeEn: 'Slide (directive)',
    descPt: 'Slide completo com layout, seção e grade',
    descEn: 'Full slide with layout, section and grid',
    tipo: 'slide',
    palavras: 'slide diretiva completo layout secao',
    antes: ':::slide\nlayout: coluna\nsecao: ',
    depois: 'Seção\n:::',
  },
];

/** Campos conhecidos de cada diretiva (`:::tipo`) para o autocomplete chave: valor. */
const CAMPOS_DIRETIVA: Readonly<Record<string, readonly string[]>> = {
  caixa: ['titulo', 'visual'],
  alerta: ['titulo', 'visual'],
  exemplo: ['titulo', 'visual'],
  indicador: ['valor', 'unidade', 'legenda'],
  figura: ['imagem', 'alt', 'legenda', 'fonte', 'foco', 'ajuste'],
  mermaid: ['alt', 'legenda', 'fonte', 'estiloLegenda'],
  tikz: ['legenda', 'fonte', 'motor', 'bibliotecas'],
  comparacao: [
    'inicial',
    'revelada',
    'legenda',
    'rotuloInicial',
    'rotuloRevelada',
    'modo',
    'duracao',
    'posicaoInicial',
  ],
  video: ['url', 'legenda', 'poster', 'loop', 'mudo'],
  relogio: ['modo', 'titulo', 'duracao', 'mostrarSegundos', 'mostrarData', 'formato12h'],
  timeline: ['linha', 'visualLinha', 'transicao', 'orientacao', 'escala', 'detalhe', 'marcador', 'estilo'],
  dispositivo: ['aparelho', 'orientacao', 'cor', 'fundo', 'imagem', 'alt', 'tamanho', 'rotacao', 'inclinacao'],
  objeto3d: ['arquivo', 'nome', 'escala', 'autor', 'licenca', 'fonte', 'luz', 'fundo', 'rotacao', 'eixo', 'velocidade'],
  dinamico: ['titulo', 'subtitulo', 'estilo', 'paleta', 'alinhamento', 'velocidade', 'animacao'],
  vazado: [
    'texto',
    'fundo',
    'cor',
    'gradienteInicio',
    'gradienteFim',
    'angulo',
    'imagem',
    'alinhamento',
    'tamanho',
    'maiusculas',
  ],
  fonte: ['formato', 'motivo'],
  quiz: ['titulo', 'referencias', 'permiteTexto', 'permiteImagem', 'maxCaracteres', 'durationSeconds', 'maxStudents'],
  poll: ['titulo', 'referencias', 'permiteTexto', 'permiteImagem', 'maxCaracteres', 'durationSeconds', 'maxStudents'],
  votacao: [
    'titulo',
    'referencias',
    'permiteTexto',
    'permiteImagem',
    'maxCaracteres',
    'durationSeconds',
    'maxStudents',
  ],
  'open-response': ['titulo', 'referencias', 'permiteTexto', 'permiteImagem', 'maxCaracteres'],
  'resposta-aberta': ['titulo', 'referencias', 'permiteTexto', 'permiteImagem', 'maxCaracteres'],
  slide: ['layout', 'categoria', 'rodape', 'secao', 'subsecao', 'colunas', 'linhas', 'rolagem'],
  deck: ['titulo', 'autor', 'instituicao', 'data', 'assunto', 'idioma'],
};

/** Valores sugeridos para chaves de diretiva (quando o campo é um enum). */
const VALORES_CAMPO: Readonly<Record<string, readonly SugestaoCampo[]>> = {
  layout: LAYOUTS.map((layout) => ({ valor: layout.key, rotulo: layout.name, detalhe: layout.detail })),
  visual: [
    { valor: 'destaque', rotulo: 'Destaque' },
    { valor: 'alerta', rotulo: 'Alerta' },
    { valor: 'info', rotulo: 'Informação' },
    { valor: 'exemplo', rotulo: 'Exemplo' },
  ],
  estilo: [
    { valor: 'aurora', rotulo: 'Aurora' },
    { valor: 'malha', rotulo: 'Malha' },
    { valor: 'conico', rotulo: 'Cônico' },
  ],
  paleta: [
    { valor: 'aurora', rotulo: 'Aurora' },
    { valor: 'entardecer', rotulo: 'Entardecer' },
    { valor: 'oceano', rotulo: 'Oceano' },
    { valor: 'papel', rotulo: 'Papel' },
    { valor: 'grafite', rotulo: 'Grafite' },
  ],
  aparelho: [
    { valor: 'celular', rotulo: 'Celular' },
    { valor: 'tablet', rotulo: 'Tablet' },
    { valor: 'notebook', rotulo: 'Notebook' },
    { valor: 'monitor', rotulo: 'Monitor' },
  ],
  orientacao: [
    { valor: 'retrato', rotulo: 'Retrato' },
    { valor: 'paisagem', rotulo: 'Paisagem' },
  ],
  modo: [
    { valor: 'cronometro', rotulo: 'Cronômetro' },
    { valor: 'relogio', rotulo: 'Relógio' },
  ],
  fundo: [
    { valor: 'cor', rotulo: 'Cor' },
    { valor: 'gradiente', rotulo: 'Gradiente' },
    { valor: 'imagem', rotulo: 'Imagem' },
    { valor: 'transparente', rotulo: 'Transparente' },
    { valor: 'tema', rotulo: 'Tema' },
  ],
  alinhamento: [
    { valor: 'esquerda', rotulo: 'Esquerda' },
    { valor: 'centro', rotulo: 'Centro' },
    { valor: 'direita', rotulo: 'Direita' },
  ],
  luz: [
    { valor: 'estudio', rotulo: 'Estúdio' },
    { valor: 'suave', rotulo: 'Suave' },
    { valor: 'contraste', rotulo: 'Contraste' },
  ],
  rotacao: [
    { valor: 'automatica', rotulo: 'Automática' },
    { valor: 'desligada', rotulo: 'Desligada' },
  ],
  eixo: [
    { valor: 'x', rotulo: 'Eixo X' },
    { valor: 'y', rotulo: 'Eixo Y' },
    { valor: 'z', rotulo: 'Eixo Z' },
  ],
  permiteTexto: [
    { valor: 'true', rotulo: 'Permitir texto' },
    { valor: 'false', rotulo: 'Não permitir texto' },
  ],
  permiteImagem: [
    { valor: 'true', rotulo: 'Permitir imagem' },
    { valor: 'false', rotulo: 'Não permitir imagem' },
  ],
  loop: [
    { valor: 'true', rotulo: 'Repetir' },
    { valor: 'false', rotulo: 'Não repetir' },
  ],
  mudo: [
    { valor: 'true', rotulo: 'Sem som' },
    { valor: 'false', rotulo: 'Com som' },
  ],
  formato: [
    { valor: 'latex', rotulo: 'LaTeX' },
    { valor: 'markdown', rotulo: 'Markdown' },
  ],
};

export interface SugestaoCampo {
  valor: string;
  rotulo: string;
  detalhe?: string;
}

function sugestoesDeChaves(diretiva: string, filtro: string): SugestaoCampo[] {
  const campos = CAMPOS_DIRETIVA[diretiva] ?? [];
  const termo = filtro.trim().toLowerCase();
  return campos
    .filter((campo) => !termo || campo.toLowerCase().includes(termo))
    .map((campo) => ({ valor: campo, rotulo: campo }));
}

/** Sugestões de chave ou de valor dentro de uma diretiva `:::tipo`. */
export function sugerirCamposDiretiva(diretiva: string, chave: string, filtro: string): SugestaoCampo[] {
  if (!chave) return sugestoesDeChaves(diretiva, filtro);
  const valores = VALORES_CAMPO[chave];
  const termo = filtro.trim().toLowerCase();
  if (valores) {
    return valores.filter(
      (item) => !termo || item.valor.toLowerCase().includes(termo) || item.rotulo.toLowerCase().includes(termo),
    );
  }
  const campos = CAMPOS_DIRETIVA[diretiva] ?? [];
  if (campos.includes(chave)) {
    if (chave.startsWith('permite') || ['loop', 'mudo', 'animacao', 'rolagem', 'maiusculas'].includes(chave)) {
      return (
        VALORES_CAMPO[chave] ?? [
          { valor: 'true', rotulo: 'Sim' },
          { valor: 'false', rotulo: 'Não' },
        ]
      ).filter((item) => !termo || item.valor.includes(termo) || item.rotulo.toLowerCase().includes(termo));
    }
  }
  return [];
}

/** Caminho relativo de mídia inserido pelo autocomplete (`imagens/...` ou `modelos/...`). */
export interface AssetMidia {
  pasta: 'imagens' | 'modelos';
  arquivo: string;
  /** URL de leitura/miniatura. */
  url: string;
  /** Slides (1-based) que já referenciam o arquivo. */
  usadoEm?: readonly number[];
}

export type TipoAssetMidia = 'imagem' | 'modelo';

export interface GatilhoMidia {
  inicioSubstituicao: number;
  fimSubstituicao: number;
  filtro: string;
  tipo: TipoAssetMidia | 'qualquer';
  formato: 'markdown' | 'campo' | 'comando';
  linha: number;
}

const CHAVES_MIDIA_IMAGEM = new Set(['img', 'imagem', 'inicial', 'revelada', 'tela', 'src']);
const CHAVES_MIDIA_MODELO = new Set(['modelo', 'arquivo']);
const CHAVES_MIDIA = new Set([...CHAVES_MIDIA_IMAGEM, ...CHAVES_MIDIA_MODELO]);

/**
 * Detecta o cursor sobre um caminho de mídia: `![](`, `![alt](`, `imagem: `, `inicial: `,
 * `revelada: `, `modelo: `, `arquivo: ` ou o comando `/img`.
 */
export function detectarGatilhoMidia(texto: string, cursor: number): GatilhoMidia | null {
  const pos = Math.max(0, Math.min(cursor, texto.length));
  const inicioLinha = texto.lastIndexOf('\n', pos - 1) + 1;
  const antes = texto.slice(inicioLinha, pos);
  const linha = texto.slice(0, inicioLinha).split('\n').length;
  const indent = /^\s*/.exec(antes)?.[0].length ?? 0;
  const conteudo = antes.slice(indent);
  const baseInicio = inicioLinha + indent;

  // A imagem pode começar no meio da linha: `Veja ![foto](` também completa.
  const mImagem = /!\[[^\]\n]*\]\(([^)\n]*)$/.exec(antes);
  if (mImagem) {
    const valor = mImagem[1]!;
    return {
      inicioSubstituicao: inicioLinha + mImagem.index + mImagem[0].length - valor.length,
      fimSubstituicao: pos,
      filtro: valor,
      tipo: 'imagem',
      formato: 'markdown',
      linha,
    };
  }

  const mCampo = /^(?:img|imagem|inicial|revelada|modelo|arquivo|src|tela)\s*:\s*(.*)$/i.exec(conteudo);
  if (mCampo) {
    const chave = /^(img|imagem|inicial|revelada|modelo|arquivo|src|tela)/i.exec(conteudo)![1]!.toLowerCase();
    if (CHAVES_MIDIA.has(chave)) {
      const valor = mCampo[1]!;
      return {
        inicioSubstituicao: baseInicio + conteudo.length - valor.length,
        fimSubstituicao: pos,
        filtro: valor,
        tipo: CHAVES_MIDIA_MODELO.has(chave) ? 'modelo' : 'imagem',
        formato: 'campo',
        linha,
      };
    }
  }

  const mComando = /^\/img(?:\s+(.*))?$/i.exec(conteudo);
  if (mComando) {
    return {
      inicioSubstituicao: baseInicio,
      fimSubstituicao: pos,
      filtro: mComando[1] ?? '',
      tipo: 'imagem',
      formato: 'comando',
      linha,
    };
  }
  return null;
}

/** Filtra os assets pelo texto digitado, priorizando o nome do arquivo. */
export function filtrarAssetsMidia<T extends AssetMidia>(assets: readonly T[], filtro: string): T[] {
  const termo = filtro.replaceAll('\\', '/').split('/').pop()?.trim().toLowerCase() ?? '';
  if (!termo) return [...assets];
  return assets
    .filter((asset) => asset.arquivo.toLowerCase().includes(termo))
    .sort((a, b) => {
      const aComeca = a.arquivo.toLowerCase().startsWith(termo) ? 0 : 1;
      const bComeca = b.arquivo.toLowerCase().startsWith(termo) ? 0 : 1;
      return aComeca - bComeca || a.arquivo.localeCompare(b.arquivo, undefined, { numeric: true });
    });
}

/** Aplica a escolha de um asset no lugar do caminho que estava sendo digitado. */
export function aplicarAssetMidia(
  texto: string,
  gatilho: GatilhoMidia,
  asset: Pick<AssetMidia, 'pasta' | 'arquivo'>,
): { texto: string; cursor: number } {
  const caminho = `${asset.pasta}/${asset.arquivo}`;
  const fechamento = gatilho.formato === 'markdown' ? ')' : '';
  const inserido = `${caminho}${fechamento}`;
  return {
    texto: `${texto.slice(0, gatilho.inicioSubstituicao)}${inserido}${texto.slice(gatilho.fimSubstituicao)}`,
    cursor: gatilho.inicioSubstituicao + inserido.length,
  };
}

/** Marca em quais slides (1-based) cada asset aparece, para o selo "Slide N" do autocomplete. */
export function mapearAssetsUsados(
  assets: readonly AssetMidia[],
  texto: string,
  faixas: readonly FaixaSlideMarkdown[],
): AssetMidia[] {
  const linhas = texto.split('\n');
  return assets.map((asset) => {
    const usados: number[] = [];
    faixas.forEach((faixa, indice) => {
      for (let linha = faixa.brutoInicio; linha <= faixa.brutoFim; linha += 1) {
        if (linhas[linha - 1]?.includes(asset.arquivo)) {
          usados.push(indice + 1);
          return;
        }
      }
    });
    return { ...asset, usadoEm: usados };
  });
}

export interface GatilhoCampo {
  diretiva: string;
  chave: string;
  modo: 'chave' | 'valor';
  inicioSubstituicao: number;
  fimSubstituicao: number;
  filtro: string;
  linha: number;
}

function diretivaAbertaNaLinha(linhas: readonly string[], indice: number): string | null {
  for (let i = indice; i >= 0; i -= 1) {
    const t = linhas[i]!.trim();
    if (i < indice && /^:::\s*(?:end)?\s*$/i.test(t)) return null;
    const m = /^:::\s*([a-zA-ZÀ-ÿ0-9_-]+)/.exec(t);
    if (m && !/^:::\s*(?:end)?\s*$/i.test(t)) return m[1]!.toLowerCase();
  }
  return null;
}

/** Detecta a chave/valor de uma diretiva na linha do cursor, para sugerir campos e enums. */
export function detectarGatilhoCampo(texto: string, cursor: number): GatilhoCampo | null {
  const pos = Math.max(0, Math.min(cursor, texto.length));
  const inicioLinha = texto.lastIndexOf('\n', pos - 1) + 1;
  const antes = texto.slice(inicioLinha, pos);
  const linhas = texto.slice(0, inicioLinha).split('\n');
  const indiceLinha = linhas.length - 1;
  const diretiva = diretivaAbertaNaLinha(linhas, indiceLinha);
  if (!diretiva) return null;
  const linha = indiceLinha + 1;

  const mValor = /^(\s*)([a-zA-ZÀ-ÿ0-9_-]+)\s*:\s*(.*)$/.exec(antes);
  if (mValor) {
    const chave = mValor[2]!.toLowerCase();
    if (!(CAMPOS_DIRETIVA[diretiva] ?? []).includes(chave)) return null;
    const valor = mValor[3]!;
    return {
      diretiva,
      chave,
      modo: 'valor',
      inicioSubstituicao: inicioLinha + antes.length - valor.length,
      fimSubstituicao: pos,
      filtro: valor,
      linha,
    };
  }

  const mChave = /^(\s*)([a-zA-ZÀ-ÿ0-9_-]*)$/.exec(antes);
  if (mChave) {
    const chave = mChave[2]!.toLowerCase();
    if (chave.length < 2) return null;
    return {
      diretiva,
      chave: '',
      modo: 'chave',
      inicioSubstituicao: inicioLinha + mChave[1]!.length,
      fimSubstituicao: pos,
      filtro: chave,
      linha,
    };
  }
  return null;
}

/** Aplica uma sugestão de campo substituindo a chave/valor em edição. */
export function aplicarSugestaoCampo(
  texto: string,
  gatilho: GatilhoCampo,
  sugestao: SugestaoCampo,
): { texto: string; cursor: number } {
  const inserido = sugestao.valor;
  return {
    texto: `${texto.slice(0, gatilho.inicioSubstituicao)}${inserido}${texto.slice(gatilho.fimSubstituicao)}`,
    cursor: gatilho.inicioSubstituicao + inserido.length,
  };
}

export interface MacroLatex {
  comando: string;
  insercao: string;
  glifo: string;
  /** Deslocamento do cursor a partir do início da inserção. */
  cursor: number;
  descricao?: string;
}

const MACRO = (
  comando: string,
  insercao: string,
  glifo: string,
  cursor = insercao.length,
  descricao?: string,
): MacroLatex => ({
  comando,
  insercao,
  glifo,
  cursor,
  ...(descricao ? { descricao } : {}),
});

/** Macros pedagógicas mais usadas em fórmulas, com glifo Unicode de prévia. */
export const MACROS_LATEX: readonly MacroLatex[] = [
  MACRO('textcolor', '\\textcolor{#dc2626}{}', 'A', 20, 'Cor da letra no texto'),
  MACRO('colorbox', '\\colorbox{#fde04788}{}', 'A', 21, 'Marca-texto (fundo da palavra)'),
  MACRO('frac', '\\frac{}{}', '½', 6, 'Fração'),
  MACRO('dfrac', '\\dfrac{}{}', '½', 7, 'Fração em display'),
  MACRO('sum', '\\sum_{}^{}', '∑', 6, 'Somatório'),
  MACRO('prod', '\\prod_{}^{}', '∏', 7, 'Produtório'),
  MACRO('int', '\\int_{}^{}', '∫', 6, 'Integral'),
  MACRO('iint', '\\iint_{}^{}', '∬', 7, 'Integral dupla'),
  MACRO('oint', '\\oint_{}^{}', '∮', 7, 'Integral de linha'),
  MACRO('lim', '\\lim_{}', 'lim', 6, 'Limite'),
  MACRO('sqrt', '\\sqrt{}', '√', 6, 'Raiz quadrada'),
  MACRO('binom', '\\binom{}{}', 'C', 7, 'Coeficiente binomial'),
  MACRO('partial', '\\partial', '∂', undefined, 'Derivada parcial'),
  MACRO('nabla', '\\nabla', '∇', undefined, 'Gradiente'),
  MACRO('infty', '\\infty', '∞'),
  MACRO('alpha', '\\alpha', 'α'),
  MACRO('beta', '\\beta', 'β'),
  MACRO('gamma', '\\gamma', 'γ'),
  MACRO('delta', '\\delta', 'δ'),
  MACRO('Delta', '\\Delta', 'Δ'),
  MACRO('epsilon', '\\epsilon', 'ε'),
  MACRO('varepsilon', '\\varepsilon', 'ε'),
  MACRO('zeta', '\\zeta', 'ζ'),
  MACRO('eta', '\\eta', 'η'),
  MACRO('theta', '\\theta', 'θ'),
  MACRO('Theta', '\\Theta', 'Θ'),
  MACRO('lambda', '\\lambda', 'λ'),
  MACRO('Lambda', '\\Lambda', 'Λ'),
  MACRO('mu', '\\mu', 'μ'),
  MACRO('nu', '\\nu', 'ν'),
  MACRO('pi', '\\pi', 'π'),
  MACRO('Pi', '\\Pi', 'Π'),
  MACRO('rho', '\\rho', 'ρ'),
  MACRO('sigma', '\\sigma', 'σ'),
  MACRO('Sigma', '\\Sigma', 'Σ'),
  MACRO('tau', '\\tau', 'τ'),
  MACRO('phi', '\\phi', 'φ'),
  MACRO('varphi', '\\varphi', 'φ'),
  MACRO('omega', '\\omega', 'ω'),
  MACRO('Omega', '\\Omega', 'Ω'),
  MACRO('to', '\\to', '→', undefined, 'Seta para a direita'),
  MACRO('rightarrow', '\\rightarrow', '→'),
  MACRO('leftarrow', '\\leftarrow', '←'),
  MACRO('Rightarrow', '\\Rightarrow', '⇒'),
  MACRO('Leftarrow', '\\Leftarrow', '⇐'),
  MACRO('leftrightarrow', '\\leftrightarrow', '↔'),
  MACRO('leq', '\\leq', '≤'),
  MACRO('geq', '\\geq', '≥'),
  MACRO('neq', '\\neq', '≠'),
  MACRO('approx', '\\approx', '≈'),
  MACRO('equiv', '\\equiv', '≡'),
  MACRO('in', '\\in', '∈'),
  MACRO('notin', '\\notin', '∉'),
  MACRO('subset', '\\subset', '⊂'),
  MACRO('subseteq', '\\subseteq', '⊆'),
  MACRO('cup', '\\cup', '∪'),
  MACRO('cap', '\\cap', '∩'),
  MACRO('forall', '\\forall', '∀'),
  MACRO('exists', '\\exists', '∃'),
  MACRO('therefore', '\\therefore', '∴'),
  MACRO('because', '\\because', '∵'),
  MACRO('pm', '\\pm', '±'),
  MACRO('times', '\\times', '×'),
  MACRO('cdot', '\\cdot', '·'),
  MACRO('div', '\\div', '÷'),
  MACRO('cdots', '\\cdots', '⋯'),
  MACRO('ldots', '\\ldots', '…'),
  MACRO('quad', '\\quad', '␣', undefined, 'Espaço largo'),
  MACRO('mathbbR', '\\mathbb{R}', 'ℝ', undefined, 'Reais'),
  MACRO('mathbbN', '\\mathbb{N}', 'ℕ', undefined, 'Naturais'),
  MACRO('mathbbZ', '\\mathbb{Z}', 'ℤ', undefined, 'Inteiros'),
  MACRO('mathbbQ', '\\mathbb{Q}', 'ℚ', undefined, 'Racionais'),
  MACRO('mathbbC', '\\mathbb{C}', 'ℂ', undefined, 'Complexos'),
  MACRO('label', '\\label{}', '§', 7, 'Rótulo para referência'),
  MACRO('text', '\\text{}', 'T', 6, 'Texto dentro da fórmula'),
  MACRO('vec', '\\vec{}', 'v⃗', 5, 'Vetor'),
  MACRO('hat', '\\hat{}', 'x̂', 5, 'Chapéu'),
  MACRO('bar', '\\bar{}', 'x̄', 5, 'Barra'),
  MACRO('overline', '\\overline{}', 'x̄', 10, 'Sobrelinha'),
  MACRO('sin', '\\sin', 'sen'),
  MACRO('cos', '\\cos', 'cos'),
  MACRO('tan', '\\tan', 'tan'),
  MACRO('log', '\\log', 'log'),
  MACRO('ln', '\\ln', 'ln'),
  MACRO('exp', '\\exp', 'exp'),
  MACRO('beginpmatrix', '\\begin{pmatrix} & \\\\ & \\end{pmatrix}', '▦', 16, 'Matriz 2×2'),
  MACRO('beginbmatrix', '\\begin{bmatrix} & \\\\ & \\end{bmatrix}', '▦', 16, 'Matriz entre colchetes'),
  MACRO('beginvmatrix', '\\begin{vmatrix} & \\\\ & \\end{vmatrix}', '▦', 16, 'Determinante'),
  MACRO('left', '\\left( \\right)', '( )', 6, 'Parênteses que acompanham a altura'),
];

export interface GatilhoLatex {
  inicioSubstituicao: number;
  fimSubstituicao: number;
  filtro: string;
  tipo: 'macro' | 'referencia';
  /** Comando de referência detectado (`\ref{` ou `\eqref{`). */
  referencia?: 'ref' | 'eqref';
  linha: number;
}

/** `true` quando o cursor está dentro de `$...$` ou `$$...$$`. */
export function dentroDeMatematica(texto: string, cursor: number): boolean {
  let bloco = false;
  let inline = false;
  const limite = Math.max(0, Math.min(cursor, texto.length));
  for (let i = 0; i < limite; i += 1) {
    const char = texto[i]!;
    if (char === '\\') {
      i += 1;
      continue;
    }
    if (char !== '$') continue;
    if (texto[i + 1] === '$' && i + 1 < limite) {
      bloco = !bloco;
      i += 1;
      continue;
    }
    if (!bloco) inline = !inline;
  }
  return bloco || inline;
}

/** Detecta `\` de macro ou `\ref{`/`\eqref{` dentro de matemática. */
export function detectarGatilhoLatex(texto: string, cursor: number): GatilhoLatex | null {
  const pos = Math.max(0, Math.min(cursor, texto.length));
  if (!dentroDeMatematica(texto, pos)) return null;
  const inicioLinha = texto.lastIndexOf('\n', pos - 1) + 1;
  const antes = texto.slice(0, pos);
  const linha = texto.slice(0, inicioLinha).split('\n').length;

  const mRef = /\\(eq)?ref\{([^}\n]*)$/.exec(antes);
  if (mRef) {
    return {
      inicioSubstituicao: pos - mRef[0].length,
      fimSubstituicao: pos,
      filtro: mRef[2]!,
      tipo: 'referencia',
      referencia: mRef[1] ? 'eqref' : 'ref',
      linha,
    };
  }

  const mMacro = /(\\[a-zA-Z]*)$/.exec(antes);
  if (!mMacro) return null;
  if (mMacro.index > 0 && antes[mMacro.index - 1] === '\\') return null;
  return {
    inicioSubstituicao: pos - mMacro[1]!.length,
    fimSubstituicao: pos,
    filtro: mMacro[1]!,
    tipo: 'macro',
    linha,
  };
}

/** Filtra macros pelo que foi digitado depois da barra invertida. */
export function filtrarMacrosLatex(filtro: string): MacroLatex[] {
  const termo = filtro.replace(/^\\/, '').toLowerCase();
  if (!termo) return [...MACROS_LATEX];
  return MACROS_LATEX.filter(
    (macro) => macro.comando.toLowerCase().includes(termo) || (macro.descricao ?? '').toLowerCase().includes(termo),
  );
}

/** Extrai os nomes de `\label{...}` do documento para o autocomplete de `\ref{`. */
export function extrairLabelsMarkdown(texto: string): string[] {
  const vistos = new Set<string>();
  for (const m of texto.matchAll(/\\label\{([^}\n]+)\}/g)) vistos.add(m[1]!.trim());
  return [...vistos];
}

/** Substitui o comando em edição pela macro escolhida. */
export function aplicarMacroLatex(
  texto: string,
  gatilho: GatilhoLatex,
  macro: Pick<MacroLatex, 'insercao' | 'cursor'>,
): { texto: string; cursor: number } {
  return {
    texto: `${texto.slice(0, gatilho.inicioSubstituicao)}${macro.insercao}${texto.slice(gatilho.fimSubstituicao)}`,
    cursor: gatilho.inicioSubstituicao + macro.cursor,
  };
}

/** Substitui `\ref{`/`\eqref{` pelo rótulo escolhido. */
export function aplicarReferenciaLatex(
  texto: string,
  gatilho: GatilhoLatex,
  label: string,
): { texto: string; cursor: number } {
  const prefixo = gatilho.referencia === 'eqref' ? '\\eqref{' : '\\ref{';
  const inserido = `${prefixo}${label}}`;
  return {
    texto: `${texto.slice(0, gatilho.inicioSubstituicao)}${inserido}${texto.slice(gatilho.fimSubstituicao)}`,
    cursor: gatilho.inicioSubstituicao + inserido.length,
  };
}

export interface CalloutRapido {
  id: 'destaque' | 'alerta' | 'exemplo';
  rotuloPt: string;
  rotuloEn: string;
  antes: string;
}

/** Callouts rápidos no estilo Obsidian (`> [!destaque]`), expandidos para `:::caixa`. */
export const CALLOUTS_RAPIDOS: readonly CalloutRapido[] = [
  { id: 'destaque', rotuloPt: 'Destaque', rotuloEn: 'Highlight', antes: ':::caixa destaque\n' },
  { id: 'alerta', rotuloPt: 'Alerta', rotuloEn: 'Warning', antes: ':::alerta\n' },
  { id: 'exemplo', rotuloPt: 'Exemplo', rotuloEn: 'Example', antes: ':::exemplo\n' },
];

export interface GatilhoCallout {
  inicioSubstituicao: number;
  fimSubstituicao: number;
  filtro: string;
  linha: number;
}

/** Detecta `> [!` no início da linha do cursor. */
export function detectarGatilhoCallout(texto: string, cursor: number): GatilhoCallout | null {
  const pos = Math.max(0, Math.min(cursor, texto.length));
  const inicioLinha = texto.lastIndexOf('\n', pos - 1) + 1;
  const antes = texto.slice(inicioLinha, pos);
  const m = /^(\s*)>\s*\[!([a-zA-ZÀ-ÿ]*)$/.exec(antes);
  if (!m) return null;
  return {
    inicioSubstituicao: inicioLinha + m[1]!.length,
    fimSubstituicao: pos,
    filtro: m[2]!.toLowerCase(),
    linha: texto.slice(0, inicioLinha).split('\n').length,
  };
}

/** Filtra os callouts pelo texto digitado depois de `> [!`. */
export function filtrarCalloutsRapidos(filtro: string): CalloutRapido[] {
  const termo = filtro.trim().toLowerCase();
  if (!termo) return [...CALLOUTS_RAPIDOS];
  return CALLOUTS_RAPIDOS.filter(
    (callout) =>
      callout.id.includes(termo) ||
      callout.rotuloPt.toLowerCase().includes(termo) ||
      callout.rotuloEn.toLowerCase().includes(termo),
  );
}

/** Expande o callout escolhido para a diretiva `:::caixa` com o cursor em `titulo: `. */
export function aplicarCalloutRapido(
  texto: string,
  gatilho: GatilhoCallout,
  callout: CalloutRapido,
): { texto: string; cursor: number } {
  const inserido = `${callout.antes}titulo: \n\n:::`;
  return {
    texto: `${texto.slice(0, gatilho.inicioSubstituicao)}${inserido}${texto.slice(gatilho.fimSubstituicao)}`,
    cursor: gatilho.inicioSubstituicao + callout.antes.length + 'titulo: '.length,
  };
}

export interface GatilhoDiretiva {
  inicioSubstituicao: number;
  fimSubstituicao: number;
  filtro: string;
  gatilho: ':::' | '/';
  linha: number;
}

/** Detecta se o cursor está digitando um comando `:::` ou `/` no início de uma linha. */
export function detectarGatilhoDiretiva(texto: string, cursor: number): GatilhoDiretiva | null {
  const pos = Math.max(0, Math.min(cursor, texto.length));
  const inicioLinha = texto.lastIndexOf('\n', pos - 1) + 1;
  const antesCursor = texto.slice(inicioLinha, pos);
  const m = /^(\s*)(:::|\/)([a-zA-ZÀ-ÿ0-9_-]*)$/.exec(antesCursor);
  if (!m) return null;
  const linha = texto.slice(0, inicioLinha).split('\n').length;
  return {
    inicioSubstituicao: inicioLinha + m[1]!.length,
    fimSubstituicao: pos,
    filtro: m[3]!.toLowerCase(),
    gatilho: m[2]! as ':::' | '/',
    linha,
  };
}

export function filtrarTemplatesDiretiva(filtro: string): TemplateDiretivaMarkdown[] {
  const termo = filtro.trim().toLowerCase();
  if (!termo) return [...TEMPLATES_DIRETIVAS_MARKDOWN];
  return TEMPLATES_DIRETIVAS_MARKDOWN.filter(
    (item) =>
      item.id.includes(termo) ||
      item.nomePt.toLowerCase().includes(termo) ||
      item.nomeEn.toLowerCase().includes(termo) ||
      item.palavras.includes(termo),
  );
}

export function aplicarTemplateDiretiva(
  texto: string,
  gatilho: GatilhoDiretiva,
  template: TemplateDiretivaMarkdown,
): { texto: string; cursor: number } {
  const inserido = `${template.antes}${template.depois}`;
  const proximo = `${texto.slice(0, gatilho.inicioSubstituicao)}${inserido}${texto.slice(gatilho.fimSubstituicao)}`;
  return {
    texto: proximo,
    cursor: gatilho.inicioSubstituicao + template.antes.length,
  };
}

/**
 * Auto-fechamento ao pressionar Enter em linhas que abrem `:::tipo`, `$$` ou ```` ```lang ````.
 * Retorna `null` se o bloco já estiver fechado abaixo ou se a linha não for abertura.
 */
export function autoFecharAoEnter(texto: string, cursor: number): { texto: string; cursor: number } | null {
  const pos = Math.max(0, Math.min(cursor, texto.length));
  const inicioLinha = texto.lastIndexOf('\n', pos - 1) + 1;
  const fimLinhaBruto = texto.indexOf('\n', pos);
  const fimLinha = fimLinhaBruto < 0 ? texto.length : fimLinhaBruto;
  // Só auto-fecha se o cursor estiver no fim da linha de abertura
  if (pos !== fimLinha) return null;

  const linhaAtual = texto.slice(inicioLinha, fimLinha);
  const t = linhaAtual.trim();
  const indent = /^(\s*)/.exec(linhaAtual)?.[1] ?? '';
  const restoDepois = texto.slice(fimLinha + 1);
  const linhasDepois = restoDepois.split('\n');

  // 1. Diretiva :::tipo
  if (/^:::\s*(?:(?:bloco|block)\s+)?[a-zA-ZÀ-ÿ0-9_-]+/i.test(t) && !/^:::\s*(?:end)?\s*$/i.test(t)) {
    // Verifica se já existe um ::: fechando antes de outro ::: ou ---
    let jaFechada = false;
    for (const l of linhasDepois) {
      const lt = l.trim();
      if (/^:::\s*(?:end)?\s*$/i.test(lt)) {
        jaFechada = true;
        break;
      }
      if (/^(?:---|--)\s*$/.test(lt) || lt.startsWith(':::')) break;
    }
    if (jaFechada) return null;
    const inserido = `\n${indent}\n${indent}:::`;
    return {
      texto: `${texto.slice(0, pos)}${inserido}${texto.slice(pos)}`,
      cursor: pos + 1 + indent.length,
    };
  }

  // 2. Bloco matemático $$
  if (t === '$$') {
    let jaFechada = false;
    for (const l of linhasDepois) {
      const lt = l.trim();
      if (lt === '$$') {
        jaFechada = true;
        break;
      }
      if (/^(?:---|--)\s*$/.test(lt)) break;
    }
    if (jaFechada) return null;
    const inserido = `\n${indent}\n${indent}$$`;
    return {
      texto: `${texto.slice(0, pos)}${inserido}${texto.slice(pos)}`,
      cursor: pos + 1 + indent.length,
    };
  }

  // 3. Bloco cercado ``` ou ~~~
  const mCerca = /^(`{3,}|~{3,})/.exec(t);
  if (mCerca) {
    const marca = mCerca[1]!;
    let jaFechada = false;
    for (const l of linhasDepois) {
      if (l.trim() === marca) {
        jaFechada = true;
        break;
      }
    }
    if (jaFechada) return null;
    const inserido = `\n${indent}\n${indent}${marca}`;
    return {
      texto: `${texto.slice(0, pos)}${inserido}${texto.slice(pos)}`,
      cursor: pos + 1 + indent.length,
    };
  }

  return null;
}

/** Envolve a seleção com delimitadores inline (`**`, `*`, `$`, `` ` ``). */
export function envolverSelecaoMarkdown(
  texto: string,
  inicio: number,
  fim: number,
  antes: string,
  depois = antes,
): { texto: string; selecaoInicio: number; selecaoFim: number } {
  const selecionado = texto.slice(inicio, fim);
  const proximo = `${texto.slice(0, inicio)}${antes}${selecionado}${depois}${texto.slice(fim)}`;
  return {
    texto: proximo,
    selecaoInicio: inicio + antes.length,
    selecaoFim: inicio + antes.length + selecionado.length,
  };
}

/** Insere um novo slide (`---` + `# `) logo abaixo do slide onde está o cursor. */
export function inserirNovoSlideAbaixo(
  texto: string,
  cursor: number,
  faixas: readonly FaixaLinhasAtiva[],
): { texto: string; cursor: number } {
  const linhas = texto.split('\n');
  const linhaCursor = texto.slice(0, cursor).split('\n').length;
  const faixaAtual = faixas.find((f) => linhaCursor >= f.inicio && linhaCursor <= f.fim);
  const linhaFim = faixaAtual ? faixaAtual.fim : linhas.length;

  let posInsercao = 0;
  for (let i = 0; i < linhaFim && i < linhas.length; i += 1) {
    posInsercao += linhas[i]!.length + (i < linhaFim - 1 ? 1 : 0);
  }
  const bloco = '\n\n---\n\n# ';
  const proximo = `${texto.slice(0, posInsercao)}${bloco}${texto.slice(posInsercao)}`;
  return {
    texto: proximo,
    cursor: posInsercao + bloco.length,
  };
}

/** Gera um nome de arquivo seguro para imagem colada ou arrastada no editor Markdown. */
export function nomeArquivoImagemColada(mimeType: string, nomeOriginal?: string): string {
  const extDeMime: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/svg+xml': 'svg',
    'image/avif': 'avif',
  };
  const extOriginal = nomeOriginal?.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  const ext = extDeMime[mimeType.toLowerCase()] ?? extOriginal ?? 'png';
  const base =
    (nomeOriginal ?? 'imagem')
      .replace(/\.[^.]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28) || 'imagem';
  const sufixo = Date.now().toString(36).slice(-5);
  return `${base}-${sufixo}.${ext}`;
}

/** Conta cercas de código abertas até a linha; `true` quando a linha está dentro de ``` / ~~~. */
function dentroDeCerca(texto: string, linhaIndice: number): boolean {
  const linhas = texto.split('\n');
  let cerca: string | null = null;
  for (let i = 0; i < linhaIndice && i < linhas.length; i += 1) {
    const t = linhas[i]!.trim();
    const m = /^(`{3,}|~{3,})/.exec(t);
    if (!m) continue;
    if (!cerca) cerca = m[1]![0]!;
    else if (t[0] === cerca && t.replace(new RegExp(`^\\${cerca}+`), '').trim() === '') cerca = null;
  }
  return cerca !== null;
}

/** `true` quando `marca` envolve exatamente a faixa `[inicio, fim)`. */
function marcadorEnvolve(texto: string, inicio: number, fim: number, marca: string): boolean {
  if (inicio < marca.length || fim > texto.length - marca.length) return false;
  if (!texto.startsWith(marca, inicio - marca.length) || !texto.startsWith(marca, fim)) return false;
  // `*` não pode casar com um `**` de negrito.
  if (marca === '*' && (texto[inicio - 2] === '*' || texto[fim + 1] === '*')) return false;
  return true;
}

/** `true` quando a própria seleção já está cercada por `marca` nas pontas. */
function selecaoJaEnvolvida(texto: string, inicio: number, fim: number, marca: string): boolean {
  const selecionado = texto.slice(inicio, fim);
  if (selecionado.length < marca.length * 2) return false;
  if (!selecionado.startsWith(marca) || !selecionado.endsWith(marca)) return false;
  if (marca === '*' && (selecionado.startsWith('**') || selecionado.endsWith('**'))) return false;
  return true;
}

/**
 * Alterna a formatação inline de uma seleção (ou do cursor):
 * envolver de novo remove os marcadores em vez de duplicá-los (`**texto**` → `texto`).
 */
export function alternarEnvolucaoMarkdown(
  texto: string,
  inicio: number,
  fim: number,
  marca: string,
): { texto: string; selecaoInicio: number; selecaoFim: number } {
  const ini = Math.max(0, Math.min(inicio, texto.length));
  const f = Math.max(ini, Math.min(fim, texto.length));

  // Marcadores imediatamente ao redor da seleção/cursor.
  if (marcadorEnvolve(texto, ini, f, marca)) {
    return {
      texto: `${texto.slice(0, ini - marca.length)}${texto.slice(ini, f)}${texto.slice(f + marca.length)}`,
      selecaoInicio: ini - marca.length,
      selecaoFim: f - marca.length,
    };
  }

  // Seleção que já inclui os marcadores.
  if (selecaoJaEnvolvida(texto, ini, f, marca)) {
    return {
      texto: `${texto.slice(0, ini)}${texto.slice(ini + marca.length, f - marca.length)}${texto.slice(f)}`,
      selecaoInicio: ini,
      selecaoFim: f - marca.length * 2,
    };
  }

  // Cursor dentro de um par de marcadores (`**tex|to**`).
  if (ini === f) {
    const antes = texto.lastIndexOf(marca, ini - 1);
    const depois = texto.indexOf(marca, ini);
    if (antes >= 0 && depois >= ini) {
      if (marca !== '*' || (texto[antes - 1] !== '*' && texto[depois + 1] !== '*')) {
        return {
          texto: `${texto.slice(0, antes)}${texto.slice(antes + marca.length, depois)}${texto.slice(depois + marca.length)}`,
          selecaoInicio: ini - marca.length,
          selecaoFim: ini - marca.length,
        };
      }
    }
  }

  const selecionado = texto.slice(ini, f);
  const proximo = `${texto.slice(0, ini)}${marca}${selecionado}${marca}${texto.slice(f)}`;
  return {
    texto: proximo,
    selecaoInicio: ini + marca.length,
    selecaoFim: ini + marca.length + selecionado.length,
  };
}

/**
 * Continua uma lista Markdown ao pressionar Enter:
 * `- item` → `- `, `1. item` → `2. `. Item vazio remove o marcador.
 */
export function continuarListaAoEnter(texto: string, cursor: number): { texto: string; cursor: number } | null {
  const pos = Math.max(0, Math.min(cursor, texto.length));
  const inicioLinha = texto.lastIndexOf('\n', pos - 1) + 1;
  const fimLinhaBruto = texto.indexOf('\n', pos);
  const fimLinha = fimLinhaBruto < 0 ? texto.length : fimLinhaBruto;
  if (pos !== fimLinha) return null;

  const linha = texto.slice(inicioLinha, fimLinha);
  const m = /^([ \t]*)([-*+]|\d+([.)]))([ \t]+)(.*)$/.exec(linha);
  if (!m) return null;
  const indiceLinha = texto.slice(0, inicioLinha).split('\n').length - 1;
  if (dentroDeCerca(texto, indiceLinha)) return null;

  const indent = m[1]!;
  const marcador = m[2]!;
  const separador = m[4]!;
  const conteudo = m[5]!;

  if (!conteudo.trim()) {
    const linhaSemMarcador = `${indent}`;
    return {
      texto: `${texto.slice(0, inicioLinha)}${linhaSemMarcador}${texto.slice(fimLinha)}`,
      cursor: inicioLinha + linhaSemMarcador.length,
    };
  }

  let proximoMarcador = marcador;
  const numerico = /^(\d+)([.)])$/.exec(marcador);
  if (numerico) proximoMarcador = `${Number(numerico[1]) + 1}${numerico[2]}`;
  const inserido = `\n${indent}${proximoMarcador}${separador}`;
  return {
    texto: `${texto.slice(0, pos)}${inserido}${texto.slice(pos)}`,
    cursor: pos + inserido.length,
  };
}
