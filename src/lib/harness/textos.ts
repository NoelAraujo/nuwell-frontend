import { idioma } from '../state/idioma.svelte';
import type { Execucao } from './assistente.svelte';

export const txt = (pt: string, ingles: string) => (idioma.atual === 'en-US' ? ingles : pt);

const FERRAMENTAS: Record<string, [string, string]> = {
  descrever_bloco: ['consultar um tipo de bloco', 'look up a block type'],
  adicionar_bloco: ['adicionar um bloco', 'add a block'],
  alterar_bloco: ['alterar um bloco', 'change a block'],
  remover_bloco: ['remover um bloco', 'remove a block'],
  novo_slide: ['criar um slide', 'create a slide'],
  configurar_slide: ['configurar o slide', 'configure the slide'],
  configurar_aula: ['configurar a aula', 'configure the lesson'],
  ver_aula: ['rever a aula', 'review the lesson'],
  trocar_item: ['trocar um item da lista', 'change a list item'],
  remover_item: ['remover um item da lista', 'remove a list item'],
  adicionar_item: ['acrescentar um item na lista', 'add a list item'],
  trocar_trecho: ['trocar um trecho do texto', 'replace part of the text'],
  mudar_titulo: ['mudar um título', 'change a title'],
  numerar_lista: ['numerar a lista', 'number the list'],
  alinhar: ['alinhar o texto', 'align the text'],
  cor_da_borda: ['colorir a borda', 'color the border'],
  cor_do_titulo: ['colorir o título', 'color the title'],
  tamanho_da_letra: ['mudar o tamanho das letras', 'change the text size'],
};
export const nomeDaFerramenta = (nome: string) => {
  if (FERRAMENTAS[nome]) return txt(...FERRAMENTAS[nome]);
  return nome.startsWith('adicionar_') ? txt('adicionar um bloco', 'add a block') : nome;
};

export function descreverAtividade(execucao: Execucao): string {
  if (execucao.caiu) return txt('A conexão caiu, e o editor está tentando reconectar.', 'The connection dropped, and the editor is trying to reconnect.');
  if (execucao.cancelando) return txt('Aguardando a confirmação do cancelamento.', 'Waiting for the cancellation to be confirmed.');
  const a = execucao.atividade;
  if (a.tipo === 'fila') {
    return a.posicao === 1
      ? txt('Aguardando a vez: o seu pedido é o próximo da fila.', 'Waiting: your request is next in the queue.')
      : txt(`Aguardando a vez: há ${a.posicao - 1} pedido(s) na frente.`, `Waiting: ${a.posicao - 1} request(s) ahead of yours.`);
  }
  if (a.tipo === 'carregando') return txt('O modelo está sendo carregado.', 'The model is loading.');
  if (a.tipo === 'pensando') return txt('O modelo está pensando.', 'The model is thinking.');
  if (a.tipo === 'respondendo') return txt('O modelo está escrevendo a resposta.', 'The model is writing its answer.');
  if (a.tipo === 'ferramenta') return txt(`O modelo pediu para ${nomeDaFerramenta(a.nome)}.`, `The model asked to ${nomeDaFerramenta(a.nome)}.`);
  if (a.tipo === 'aguardando') return txt('Aguardando a próxima ação do modelo.', 'Waiting for the next action of the model.');
  return txt('Aguardando a resposta do modelo.', 'Waiting for the model to answer.');
}

/** A etapa em que o harness disse estar. */
export function descreverEtapa(execucao: Execucao): string {
  if (execucao.caiu || execucao.cancelando || execucao.atividade.tipo === 'fila') return descreverAtividade(execucao);
  if (!execucao.etapa) return descreverAtividade(execucao);
  return {
    entendendo: txt('Entendendo o pedido.', 'Understanding the request.'),
    lendo: txt('Lendo o slide.', 'Reading the slide.'),
    preparando: txt('Preparando a mudança.', 'Preparing the change.'),
    aplicando: txt('Aplicando no slide.', 'Applying to the slide.'),
    conferindo: txt('Conferindo o resultado.', 'Checking the result.'),
  }[execucao.etapa];
}

export function descreverFim(fim: NonNullable<Execucao['fim']>): string {
  return {
    concluido: txt('O assistente terminou.', 'The assistant has finished.'),
    cancelado: txt('A execução foi cancelada.', 'The run was cancelled.'),
    erro: txt('O assistente parou por causa de um erro.', 'The assistant stopped because of an error.'),
    limite: txt('O assistente parou antes de terminar.', 'The assistant stopped before finishing.'),
    reiniciado: txt('O assistente foi reiniciado e esta execução se perdeu.', 'The assistant was restarted and this run was lost.'),
  }[fim];
}
