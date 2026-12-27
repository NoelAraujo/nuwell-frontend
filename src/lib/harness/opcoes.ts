/**
 * As opções do assistente de IA. O conteúdo vira texto junto do pedido; a aparência
 * NÃO passa pelo modelo: o editor a aplica ao salvar a aula, sem chance de erro.
 */
import type { Deck } from '../deck/ndjson';

/** Limite do harness para o pedido completo (CONTRATO.md). */
export const LIMITE_DO_PEDIDO = 6000;

export interface Opcoes {
  slides: string;
  duracao: string;
  publico: string;
  estilo: string;
  idioma: string;
  interacoes: string;
  /** Guardam o que foi DESLIGADO: o padrão é tudo permitido, inclusive o que surgir depois. */
  atividadesDesligadas: string[];
  blocosDesligados: string[];
  material: string;
  instrucoes: string;
  tema: string;
  acento: string;
  transicao: string;
  autor: string;
  instituicao: string;
  assunto: string;
}

export const OPCOES_PADRAO: Opcoes = {
  slides: '', duracao: '', publico: '', estilo: '', idioma: '', interacoes: '', atividadesDesligadas: [], blocosDesligados: [],
  material: '', instrucoes: '', tema: '', acento: '', transicao: '', autor: '',
  instituicao: '', assunto: '',
};

type Escolha = readonly [valor: string, pt: string, en: string];

export const PUBLICOS: readonly Escolha[] = [
  ['alunos do ensino fundamental', 'Ensino fundamental', 'Primary school'],
  ['alunos do ensino médio', 'Ensino médio', 'High school'],
  ['alunos de graduação', 'Graduação', 'Undergraduate'],
  ['alunos de pós-graduação', 'Pós-graduação', 'Graduate school'],
  ['um público geral, sem conhecimento prévio', 'Público geral', 'General audience'],
];
export const ESTILOS: readonly Escolha[] = [
  ['direto, com frases curtas e completas', 'Direto e curto', 'Short and direct'],
  ['didático, com um exemplo concreto para cada conceito', 'Didático, com exemplos', 'Teaching with examples'],
  ['investigativo, abrindo cada parte com uma pergunta', 'Guiado por perguntas', 'Led by questions'],
  ['técnico e rigoroso, com definições precisas', 'Técnico e rigoroso', 'Technical and rigorous'],
];
export const ATIVIDADES: readonly Escolha[] = [
  ['quiz', 'Quiz com resposta certa', 'Quiz with a correct answer'],
  ['votacao', 'Votação', 'Poll'],
  ['resposta-aberta', 'Resposta aberta', 'Open answer'],
  ['sequencia-grafo', 'Sequência no grafo', 'Sequence on a graph'],
];
export const BLOCOS: readonly Escolha[] = [
  ['titulo', 'Título ou capa', 'Title or cover'],
  ['texto', 'Parágrafo', 'Paragraph'],
  ['lista', 'Lista de tópicos ou passos', 'List'],
  ['caixa', 'Caixa de destaque', 'Highlight box'],
  ['citacao', 'Citação', 'Quote'],
  ['indicador', 'Número grande', 'Big number'],
  ['equacao', 'Fórmula', 'Equation'],
  ['codigo', 'Código', 'Code'],
  ['tabela', 'Tabela ou gráfico de dados', 'Table or data chart'],
  ['timeline', 'Linha do tempo', 'Timeline'],
  ['comparacao', 'Antes e depois', 'Before and after'],
  ['grafos', 'Grafo interativo', 'Interactive graph'],
  ['atividade', 'Atividade com a turma', 'Class activity'],
  ['figura', 'Figura ou diagrama Mermaid', 'Figure or Mermaid diagram'],
  ['formas', 'Diagrama de formas animado', 'Animated shape diagram'],
  ['cena3d', 'Simulação 3D', '3D simulation'],
  ['objeto3d', 'Modelo 3D de arquivo', '3D model file'],
  ['video', 'Vídeo', 'Video'],
  ['relogio', 'Relógio ou cronômetro', 'Clock or timer'],
  ['dispositivo', 'Tela em celular ou notebook', 'Device screen'],
  ['vazado', 'Palavra gigante recortada', 'Cut-out giant word'],
  ['dinamico', 'Fundo animado com título', 'Animated background'],
  ['fonte', 'Código LaTeX cru', 'Raw LaTeX'],
];
export const TRANSICOES = ['none', 'fade', 'slide', 'editorial', 'morph', 'proof-scroll', 'parallax', 'burn', 'cube', 'flip'];

/** Desliga tudo o que não está na lista. */
const somente = (todos: readonly Escolha[], ligados: string[]) => todos.map(([v]) => v).filter((v) => !ligados.includes(v));

export const MODELOS_DE_PEDIDO: readonly { pt: string; en: string; pedido: string; opcoes: Partial<Opcoes> }[] = [
  {
    pt: 'Aula de 30 minutos com duas interações', en: '30-minute lesson with two activities',
    pedido: 'Monte uma aula sobre [tema da aula].',
    opcoes: { duracao: '30', slides: '8', interacoes: '2' },
  },
  {
    pt: 'Revisão rápida com perguntas', en: 'Quick review with questions',
    pedido: 'Monte uma revisão sobre [tema da aula] antes da prova.',
    opcoes: { slides: '5', interacoes: '3', atividadesDesligadas: somente(ATIVIDADES, ['quiz']) },
  },
  {
    pt: 'Aula de algoritmo em grafos', en: 'Graph algorithm lesson',
    pedido: 'Monte uma aula sobre [algoritmo] em grafos, com um grafo de exemplo e os passos do algoritmo.',
    opcoes: { slides: '6', interacoes: '2', atividadesDesligadas: somente(ATIVIDADES, ['sequencia-grafo', 'quiz']), blocosDesligados: somente(BLOCOS, ['titulo', 'texto', 'lista', 'grafos', 'atividade', 'codigo']) },
  },
  {
    pt: 'Um único slide para a aula atual', en: 'One slide for the current lesson',
    pedido: 'Acrescente um slide sobre [assunto] à aula.',
    opcoes: { slides: '1', interacoes: '0' },
  },
];

/** Onde o professor está: a apresentação aberta e o slide na tela. */
export interface Onde {
  titulo: string;
  slide: number;
  total: number;
}

/** O texto que o modelo recebe: o pedido da pessoa e, abaixo, só o que ela escolheu. */
export function montarPedido(pedido: string, o: Opcoes, onde?: Onde): string {
  const linhas: string[] = [];
  if (o.slides) linhas.push(`Crie exatamente ${o.slides} slides novos.`);
  if (o.duracao) linhas.push(`Duração da aula: ${o.duracao} minutos.`);
  if (o.publico) linhas.push(`Público: ${o.publico}.`);
  if (o.estilo) linhas.push(`Estilo do texto: ${o.estilo}.`);
  if (o.idioma) linhas.push(`Escreva o conteúdo em ${o.idioma}.`);
  const modalidades = ATIVIDADES.map(([v]) => v).filter((v) => !o.atividadesDesligadas.includes(v));
  const semAtividades = o.interacoes === '0' || o.blocosDesligados.includes('atividade') || !modalidades.length;
  if (semAtividades) linhas.push('Não crie atividades com a turma.');
  else {
    if (o.interacoes) linhas.push(`Momentos de interação com a turma: ${o.interacoes}.`);
    if (modalidades.length < ATIVIDADES.length) linhas.push(`Use somente atividades destas modalidades: ${modalidades.join(', ')}.`);
  }
  if (o.blocosDesligados.length) {
    // Escreve a lista mais curta, para o modelo não se perder em vinte nomes.
    const ligados = BLOCOS.map(([v]) => v).filter((v) => !o.blocosDesligados.includes(v));
    linhas.push(
      ligados.length <= o.blocosDesligados.length
        ? `Use somente blocos destes tipos: ${ligados.join(', ')}.`
        : `Não use blocos destes tipos: ${o.blocosDesligados.join(', ')}.`,
    );
  }
  if (o.instrucoes.trim()) linhas.push(o.instrucoes.trim());
  let texto = pedido.trim();
  if (onde) {
    const alvo = o.slides
      ? 'Crie os slides novos depois dos que já existem, sem apagar nem refazer os atuais.'
      : `A não ser que o pedido diga outra coisa, faça as mudanças no slide ${onde.slide}: adicione ou altere blocos nele, sem chamar novo_slide.`;
    texto = `Você está editando a apresentação "${onde.titulo}", aberta no editor. O professor está no slide ${onde.slide} de ${onde.total}. ${alvo}\n\nPedido do professor: ${texto}`;
  }
  if (linhas.length) texto += `\n\nSiga estas preferências:\n${linhas.map((l) => `- ${l}`).join('\n')}`;
  if (o.material.trim()) texto += `\n\nBaseie o conteúdo neste material de apoio:\n"""\n${o.material.trim()}\n"""`;
  return texto;
}

/** Aplica ao deck a aparência e os dados escolhidos. O que ficou vazio não muda. */
export function aplicarAparencia(deck: Deck, o: Opcoes): void {
  const config = { ...(o.tema && { tema: o.tema }), ...(o.acento && { acento: o.acento }), ...(o.transicao && { transicao: o.transicao }) };
  if (Object.keys(config).length) deck.config = { ...deck.config, ...config } as Deck['config'];
  const dados = Object.fromEntries(
    (['autor', 'instituicao', 'assunto'] as const).flatMap((c) => (o[c].trim() ? [[c, o[c].trim()]] : [])),
  );
  if (Object.keys(dados).length) deck.metadados = { ...deck.metadados, ...dados };
}
