import {
  OPEN_RESPONSE_DEFAULT_MAX_LENGTH,
  OPEN_RESPONSE_MAX_LENGTH_LIMIT,
} from '../../backend/contratos/live-activity-defaults.ts';

/** Uma atividade interativa: quatro modalidades num único bloco. Estado ao vivo (respostas, sessão) nunca entra no deck. */
export type ModalidadeAtividade = 'quiz' | 'votacao' | 'resposta-aberta' | 'sequencia-grafo';

export interface DadosAtividade {
  modalidade: ModalidadeAtividade;
  titulo?: string;
  /** Texto principal da pergunta; aceita `$...$` inline. */
  pergunta: string;
  /** Ids de OUTROS blocos do mesmo slide que compõem o enunciado, na ordem em que o aluno os vê. */
  referencias?: string[];
  /** Quiz e votação. */
  opcoes?: string[];
  /** Só quiz: índice da alternativa correta. */
  indiceCorreto?: number;
  /** Só resposta aberta. */
  permiteTexto?: boolean;
  permiteImagem?: boolean;
  maxCaracteres?: number;
  /** Só sequência no grafo: ids dos vértices na ordem correta. Sem ele, o monitor não corrige. */
  gabarito?: string[];
  /** Sessão ao vivo. */
  durationSeconds?: number;
  maxStudents?: number;
}

export const MODALIDADES_ATIVIDADE: readonly ModalidadeAtividade[] = [
  'quiz',
  'votacao',
  'resposta-aberta',
  'sequencia-grafo',
];
export const LIMITES_ATIVIDADE = {
  titulo: 200,
  pergunta: 4000,
  opcao: 500,
  opcoes: { min: 2, max: 10 },
  duracao: { min: 30, max: 7200 },
  alunos: { min: 1, max: 1000 },
  gabarito: { max: 64 },
  maxCaracteres: { min: 1, max: OPEN_RESPONSE_MAX_LENGTH_LIMIT, padrao: OPEN_RESPONSE_DEFAULT_MAX_LENGTH },
} as const;
export const PADROES_ATIVIDADE = { permiteTexto: true, permiteImagem: false } as const;

const MODALIDADE_COM_OPCOES = new Set<ModalidadeAtividade>(['quiz', 'votacao']);
export const temOpcoes = (modalidade: ModalidadeAtividade) => MODALIDADE_COM_OPCOES.has(modalidade);

export function criarDadosAtividade(
  modalidade: ModalidadeAtividade = 'quiz',
  idioma: 'pt-BR' | 'en-US' = 'pt-BR',
): DadosAtividade {
  const en = idioma === 'en-US';
  if (modalidade === 'sequencia-grafo')
    return {
      modalidade,
      pergunta: en ? 'Tap the vertices in the correct order.' : 'Toque nos vértices na ordem correta.',
    };
  if (modalidade === 'resposta-aberta')
    return {
      modalidade,
      pergunta: en ? 'What did you understand about the topic?' : 'O que você entendeu sobre o tema?',
      permiteTexto: true,
      permiteImagem: false,
    };
  const opcoes = en ? ['Option A', 'Option B', 'Option C'] : ['Alternativa A', 'Alternativa B', 'Alternativa C'];
  const pergunta = en ? 'Type the question here' : 'Escreva a pergunta aqui';
  return modalidade === 'quiz' ? { modalidade, pergunta, opcoes, indiceCorreto: 0 } : { modalidade, pergunta, opcoes };
}

const objeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const campos = [
  'modalidade',
  'titulo',
  'pergunta',
  'referencias',
  'opcoes',
  'indiceCorreto',
  'permiteTexto',
  'permiteImagem',
  'maxCaracteres',
  'gabarito',
  'durationSeconds',
  'maxStudents',
];
const CHAVES_PROIBIDAS = new Set(['__proto__', 'prototype', 'constructor']);
const tamanho = (texto: string) => Array.from(texto).length;

/** Só ausências são completadas; valor inválido permanece para a validação recusar. */
export function completarDadosAtividade(dados: Record<string, unknown>): Record<string, unknown> {
  const resultado: Record<string, unknown> = { pergunta: '' };
  for (const [chave, valor] of Object.entries(dados)) {
    if (!CHAVES_PROIBIDAS.has(chave) && valor !== undefined) resultado[chave] = valor;
  }
  if (resultado.modalidade === 'resposta-aberta') {
    for (const [chave, padrao] of Object.entries(PADROES_ATIVIDADE)) {
      if (resultado[chave] === undefined) resultado[chave] = padrao;
    }
  }
  return resultado;
}

export function tirarPadroesAtividade(dados: Record<string, unknown>): Record<string, unknown> {
  const resultado: Record<string, unknown> = {};
  for (const [chave, valor] of Object.entries(dados)) {
    if (!CHAVES_PROIBIDAS.has(chave)) resultado[chave] = valor;
  }
  for (const [chave, padrao] of Object.entries(PADROES_ATIVIDADE))
    if (resultado[chave] === padrao) delete resultado[chave];
  if (resultado.titulo === '') delete resultado.titulo;
  if (Array.isArray(resultado.referencias) && !resultado.referencias.length) delete resultado.referencias;
  return resultado;
}

function inteiroEntre(valor: unknown, min: number, max: number) {
  return typeof valor === 'number' && Number.isInteger(valor) && valor >= min && valor <= max;
}

/** O valor desconhecido é uma das modalidades aceitas? (estreita em vez de afirmar o tipo.) */
const ehModalidadeAtividade = (valor: unknown): valor is ModalidadeAtividade =>
  MODALIDADES_ATIVIDADE.some((modalidade) => modalidade === valor);

/** Valida dados esparsos do arquivo e dados internos, sem truncar conteúdo. */
export function validarDadosAtividade(valor: unknown): string | null {
  if (!objeto(valor)) return 'atividade precisa ser objeto.';
  const extra = Object.keys(valor).find((chave) => !campos.includes(chave));
  if (extra) return `atividade: campo desconhecido "${extra}".`;
  const modalidade = valor.modalidade;
  if (!ehModalidadeAtividade(modalidade)) return 'atividade.modalidade precisa ser quiz, votacao, resposta-aberta ou sequencia-grafo.';
  if (
    valor.titulo !== undefined &&
    (typeof valor.titulo !== 'string' || tamanho(valor.titulo) > LIMITES_ATIVIDADE.titulo)
  )
    return `atividade.titulo precisa ser texto com no máximo ${LIMITES_ATIVIDADE.titulo} caracteres.`;
  if (typeof valor.pergunta !== 'string' || tamanho(valor.pergunta) > LIMITES_ATIVIDADE.pergunta)
    return `atividade.pergunta precisa ser texto com no máximo ${LIMITES_ATIVIDADE.pergunta} caracteres.`;
  if (valor.referencias !== undefined) {
    if (
      !Array.isArray(valor.referencias) ||
      valor.referencias.some((id) => typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id))
    )
      return 'atividade.referencias precisa ser lista de ids de bloco.';
    if (new Set(valor.referencias).size !== valor.referencias.length)
      return 'atividade.referencias não pode repetir bloco.';
  }
  if (modalidade !== 'sequencia-grafo' && valor.gabarito !== undefined)
    return 'atividade.gabarito só existe na sequência no grafo.';
  if (modalidade === 'sequencia-grafo') {
    for (const chave of ['opcoes', 'indiceCorreto', 'permiteTexto', 'permiteImagem', 'maxCaracteres'])
      if (valor[chave] !== undefined) return `atividade.${chave} não existe na sequência no grafo.`;
    const gabarito = valor.gabarito;
    if (
      gabarito !== undefined &&
      (!Array.isArray(gabarito) ||
        gabarito.length > LIMITES_ATIVIDADE.gabarito.max ||
        gabarito.some((id) => typeof id !== 'string' || !id.trim() || tamanho(id) > 64))
    )
      return `atividade.gabarito precisa ser lista com até ${LIMITES_ATIVIDADE.gabarito.max} ids de vértice.`;
  } else if (temOpcoes(modalidade)) {
    const opcoes = valor.opcoes;
    const { min, max } = LIMITES_ATIVIDADE.opcoes;
    if (!Array.isArray(opcoes) || opcoes.length < min || opcoes.length > max)
      return `atividade.opcoes precisa ter de ${min} a ${max} alternativas.`;
    if (opcoes.some((o) => typeof o !== 'string' || !o.trim() || tamanho(o) > LIMITES_ATIVIDADE.opcao))
      return `atividade.opcoes: cada alternativa precisa ser texto não vazio, com no máximo ${LIMITES_ATIVIDADE.opcao} caracteres.`;
    if (modalidade === 'quiz' && !inteiroEntre(valor.indiceCorreto, 0, opcoes.length - 1))
      return `atividade.indiceCorreto precisa ser índice inteiro entre 0 e ${opcoes.length - 1}.`;
    if (modalidade === 'votacao' && valor.indiceCorreto !== undefined)
      return 'atividade.indiceCorreto só existe no quiz.';
    for (const chave of ['permiteTexto', 'permiteImagem', 'maxCaracteres'])
      if (valor[chave] !== undefined) return `atividade.${chave} só existe na resposta aberta.`;
  } else {
    for (const chave of ['opcoes', 'indiceCorreto'])
      if (valor[chave] !== undefined) return `atividade.${chave} não existe na resposta aberta.`;
    for (const chave of ['permiteTexto', 'permiteImagem'])
      if (valor[chave] !== undefined && typeof valor[chave] !== 'boolean')
        return `atividade.${chave} precisa ser booleano.`;
    if (valor.permiteTexto === false && valor.permiteImagem !== true)
      return 'atividade precisa permitir texto ou imagem.';
    const { min, max } = LIMITES_ATIVIDADE.maxCaracteres;
    if (valor.maxCaracteres !== undefined && !inteiroEntre(valor.maxCaracteres, min, max))
      return `atividade.maxCaracteres precisa ser inteiro entre ${min} e ${max}.`;
  }
  const { duracao, alunos } = LIMITES_ATIVIDADE;
  if (valor.durationSeconds !== undefined && !inteiroEntre(valor.durationSeconds, duracao.min, duracao.max))
    return `atividade.durationSeconds precisa ser inteiro entre ${duracao.min} e ${duracao.max}.`;
  if (valor.maxStudents !== undefined && !inteiroEntre(valor.maxStudents, alunos.min, alunos.max))
    return `atividade.maxStudents precisa ser inteiro entre ${alunos.min} e ${alunos.max}.`;
  return null;
}
