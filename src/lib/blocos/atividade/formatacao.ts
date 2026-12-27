import type { Block, Slide } from '../../types.ts';
import type {
  InteractiveActivityProgress,
  OpenResponseActivityProgress,
  PoolActivityProgress,
  QuizActivityProgress,
} from '../../backend/liveActivity.ts';
import {
  LIMITES_ATIVIDADE,
  criarDadosAtividade,
  temOpcoes,
  type DadosAtividade,
  type ModalidadeAtividade,
} from './modelo.ts';
import { lerMapa } from './sequenciaGrafo.ts';

export type BlocoAtividade = Extract<Block, { type: 'atividade' }>;

/** Id de alternativa aceito pelo backend (`a`…`z`). */
export const idDaAlternativa = (indice: number): string => String.fromCharCode(97 + indice);

/** Letra exibida ao usuário para a alternativa (`A`…`Z`). */
export const letraDaAlternativa = (indice: number): string => String.fromCharCode(65 + indice);

/**
 * Calcula a porcentagem `[0, 100]` de uma alternativa com proteção contra prototype pollution
 * (`Object.hasOwn` evita ler `toString`/`constructor` caso o id venha de fonte externa).
 */
export function calcularPorcentagemOpcao(
  contagens: Record<string, number> | null | undefined,
  opcaoId: string,
  totalRespondido: number,
): number {
  if (!contagens || !Number.isFinite(totalRespondido) || totalRespondido <= 0) return 0;
  const votos = Object.hasOwn(contagens, opcaoId) ? contagens[opcaoId] : 0;
  if (typeof votos !== 'number' || !Number.isFinite(votos) || votos <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((votos / totalRespondido) * 100)));
}

/** Descobre a modalidade do bloco a partir de um payload de progresso do servidor. */
export function modalidadeDoProgresso(
  progresso: InteractiveActivityProgress | null | undefined,
): ModalidadeAtividade | null {
  const kind = progresso?.activity?.kind;
  if (kind === 'quiz.multiple-choice') return 'quiz';
  if (kind === 'poll.multiple-choice') return 'votacao';
  if (progresso?.activity.kind === 'open-response.text')
    return lerMapa(progresso.activity.payload.promptHtml) ? 'sequencia-grafo' : 'resposta-aberta';
  return null;
}

const ROTULOS_MODALIDADE: Record<'pt-BR' | 'en-US', Record<ModalidadeAtividade, string>> = {
  'pt-BR': { quiz: 'Quiz', votacao: 'Votação', 'resposta-aberta': 'Resposta aberta', 'sequencia-grafo': 'Sequência no grafo' },
  'en-US': { quiz: 'Quiz', votacao: 'Poll', 'resposta-aberta': 'Open response', 'sequencia-grafo': 'Graph sequence' },
};

export function rotuloModalidadeAtividade(
  modalidade: ModalidadeAtividade | null | undefined,
  idioma: 'pt-BR' | 'en-US' = 'pt-BR',
): string {
  if (!modalidade) return '';
  return ROTULOS_MODALIDADE[idioma]?.[modalidade] ?? ROTULOS_MODALIDADE['pt-BR'][modalidade] ?? '';
}

/**
 * Decide qual índice de alternativa correta pode ser exibido no slide.
 * Durante a apresentação com atividade ativa (`revelarCorreta = false` e `status !== 'ended'`),
 * retorna `undefined` para jamais vazar o gabarito antes do encerramento.
 */
export function resolverIndiceCorretoExibido(
  dados: DadosAtividade,
  progresso: InteractiveActivityProgress | null | undefined,
  revelarCorreta: boolean,
): number | undefined {
  if (dados.modalidade !== 'quiz') return undefined;
  if (progresso?.activity?.kind === 'quiz.multiple-choice') {
    if (progresso.activity.status !== 'ended') {
      return revelarCorreta ? dados.indiceCorreto : undefined;
    }
    return progresso.activity.payload.correctIndex ?? dados.indiceCorreto;
  }
  return revelarCorreta ? dados.indiceCorreto : undefined;
}

/** Formata duração em segundos para o controle deslizante do estúdio (`10 min`, `1 min 30 s`, `45 s`). */
export function formatarDuracaoConfiguracao(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  if (s < 60) return `${s} s`;
  const min = Math.floor(s / 60);
  const resto = s % 60;
  return resto ? `${min} min ${resto} s` : `${min} min`;
}

/** Calcula `patch` e `unset` ao alternar entre `quiz`, `votacao` e `resposta-aberta` no estúdio. */
export function transicionarModalidadeAtividade(
  dadosAtuais: DadosAtividade,
  novaModalidade: ModalidadeAtividade,
  idioma: 'pt-BR' | 'en-US' = 'pt-BR',
): { patch: Record<string, unknown>; unset: string[] } | null {
  if (novaModalidade === dadosAtuais.modalidade) return null;
  const base = criarDadosAtividade(novaModalidade, idioma);
  if (temOpcoes(novaModalidade)) {
    const atuais = dadosAtuais.opcoes ?? [];
    const mantidas =
      temOpcoes(dadosAtuais.modalidade) && atuais.length >= LIMITES_ATIVIDADE.opcoes.min ? atuais : (base.opcoes ?? []);
    const patch: Record<string, unknown> = { modalidade: novaModalidade, opcoes: mantidas };
    if (novaModalidade === 'quiz') {
      patch.indiceCorreto = Math.max(0, Math.min(dadosAtuais.indiceCorreto ?? 0, mantidas.length - 1));
    }
    return {
      patch,
      unset: [
        'permiteTexto',
        'permiteImagem',
        'maxCaracteres',
        ...(dadosAtuais.gabarito ? ['gabarito'] : []),
        ...(novaModalidade === 'votacao' ? ['indiceCorreto'] : []),
      ],
    };
  }
  if (novaModalidade === 'sequencia-grafo')
    return {
      patch: { modalidade: novaModalidade },
      unset: ['opcoes', 'indiceCorreto', 'permiteTexto', 'permiteImagem', 'maxCaracteres'],
    };
  return {
    patch: { modalidade: novaModalidade, permiteTexto: true, permiteImagem: false },
    unset: ['opcoes', 'indiceCorreto', ...(dadosAtuais.gabarito ? ['gabarito'] : [])],
  };
}

/** Remove uma alternativa respeitando o mínimo de opções e reajustando `indiceCorreto` no quiz. */
export function removerOpcaoAtividade(
  opcoes: readonly string[],
  indiceRemover: number,
  modalidade: ModalidadeAtividade,
  indiceCorretoAtual?: number,
): Record<string, unknown> | null {
  if (opcoes.length <= LIMITES_ATIVIDADE.opcoes.min || indiceRemover < 0 || indiceRemover >= opcoes.length) return null;
  const novas = opcoes.filter((_, i) => i !== indiceRemover);
  const patch: Record<string, unknown> = { opcoes: novas };
  if (modalidade === 'quiz') {
    const atual = indiceCorretoAtual ?? 0;
    patch.indiceCorreto = atual === indiceRemover ? 0 : atual > indiceRemover ? atual - 1 : atual;
  }
  return patch;
}

/** Move uma alternativa para cima (`-1`) ou para baixo (`1`), acompanhando `indiceCorreto` no quiz. */
export function moverOpcaoAtividade(
  opcoes: readonly string[],
  indice: number,
  delta: -1 | 1,
  modalidade: ModalidadeAtividade,
  indiceCorretoAtual?: number,
): Record<string, unknown> | null {
  const alvo = indice + delta;
  if (indice < 0 || indice >= opcoes.length || alvo < 0 || alvo >= opcoes.length) return null;
  const novas = [...opcoes];
  [novas[indice], novas[alvo]] = [novas[alvo]!, novas[indice]!];
  const patch: Record<string, unknown> = { opcoes: novas };
  if (modalidade === 'quiz') {
    const atual = indiceCorretoAtual ?? 0;
    patch.indiceCorreto = atual === indice ? alvo : atual === alvo ? indice : atual;
  }
  return patch;
}

export const TIPOS_IMAGEM_RESPOSTA_ABERTA = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export const LIMITE_IMAGEM_RESPOSTA_ABERTA_BYTES = 10 * 1024 * 1024;
/** Maior dimensão (px) e teto de pixels (25 MP) da foto do aluno antes de recodificar para WebP. */
export const LIMITE_LADO_FOTO_ALUNO = 1600;
export const LIMITE_PIXELS_FOTO_ALUNO = 25_000_000;
export const QUALIDADE_WEBP_FOTO_ALUNO = 0.82;

/**
 * Confere os magic bytes reais do arquivo (PNG, JPEG, GIF87a/GIF89a ou RIFF....WEBP)
 * para impedir que um arquivo executável/HTML renomeado para `.png` passe pela validação.
 */
export function temAssinaturaDeImagemValida(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < 4) return false;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return true;
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return true;
  }
  // GIF: "GIF87a" ou "GIF89a"
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return true;
  }
  // WebP: "RIFF" .... "WEBP"
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true;
  }
  return false;
}

/** Valida tipo MIME, tamanho (máx. 10 MB) e não-vacuidade de foto anexada na resposta aberta. */
export function validarImagemRespostaAberta(
  arquivo: { type?: string; size?: number; name?: string } | null | undefined,
): string | null {
  if (!arquivo) return 'Nenhum arquivo de imagem selecionado.';
  const tipo = String(arquivo.type || '').toLowerCase();
  if (!(TIPOS_IMAGEM_RESPOSTA_ABERTA as readonly string[]).includes(tipo)) {
    return 'Use uma imagem PNG, JPEG, WebP ou GIF.';
  }
  const tamanho = typeof arquivo.size === 'number' ? arquivo.size : NaN;
  if (!Number.isFinite(tamanho) || tamanho <= 0) {
    return 'O arquivo de imagem está vazio.';
  }
  if (tamanho > LIMITE_IMAGEM_RESPOSTA_ABERTA_BYTES) {
    return 'A foto passa de 10 MB. Escolha uma menor.';
  }
  return null;
}

/** Monta um snapshot sintético de `InteractiveActivityProgress` para a prévia local do aluno no estúdio. */
export function montarProgressoPreviaAtividade({
  slide,
  bloco,
  html,
  texto,
  escolhida,
  encerrada,
  textoSemPergunta = '(Sem pergunta definida)',
}: {
  slide: Pick<Slide, 'id'>;
  bloco: BlocoAtividade;
  html: string;
  texto: string;
  escolhida?: string;
  encerrada: boolean;
  textoSemPergunta?: string;
}): InteractiveActivityProgress {
  const base = {
    id: 'previa',
    sessionId: 'previa',
    sessionCode: 'PRÉVIA',
    title: bloco.data.titulo ?? '',
    lessonId: null,
    slideId: `${slide.id}:${bloco.id}`,
    slideTitle: '',
    activityKey: 'previa',
    durationSeconds: bloco.data.durationSeconds ?? 600,
    startedAt: 0,
    endsAt: 0,
    status: encerrada ? ('ended' as const) : ('active' as const),
  };
  const modalidade = bloco.data.modalidade;
  if (modalidade === 'resposta-aberta') {
    return {
      activity: {
        ...base,
        activityType: 'open-response',
        kind: 'open-response.text',
        payload: {
          activityKey: 'previa',
          prompt: texto || textoSemPergunta,
          promptHtml: html,
          maxLength: bloco.data.maxCaracteres ?? LIMITES_ATIVIDADE.maxCaracteres.padrao,
          allowImage: bloco.data.permiteImagem === true,
          allowText: bloco.data.permiteTexto !== false,
        },
      },
      responses: [],
      summary: { totalResponses: 0, typingStudents: 0, connectedStudents: 0, totalStudents: 0 },
    } satisfies OpenResponseActivityProgress;
  }

  const opcoes = (bloco.data.opcoes ?? []).map((opcao, indice) => ({
    id: idDaAlternativa(indice),
    text: opcao,
  }));
  const contagens = Object.fromEntries(
    opcoes.map((opcao, indice) => [opcao.id, Math.max(0, 6 - indice * 2) + (escolhida === opcao.id ? 1 : 0)]),
  );
  const total = Object.values(contagens).reduce((soma, valor) => soma + valor, 0);
  const resumo = {
    optionCounts: encerrada ? contagens : {},
    totalAnswered: encerrada ? total : 0,
    totalStudents: encerrada ? total : 0,
  };
  const payload = {
    activityKey: 'previa',
    question: texto || textoSemPergunta,
    questionHtml: html,
    options: opcoes,
  };
  if (modalidade === 'votacao') {
    return {
      activity: { ...base, activityType: 'pool', kind: 'poll.multiple-choice', payload },
      students: [],
      summary: resumo,
    } satisfies PoolActivityProgress;
  }
  const indiceCorreto = bloco.data.indiceCorreto ?? 0;
  const correta = opcoes[indiceCorreto];
  return {
    activity: {
      ...base,
      activityType: 'quiz',
      kind: 'quiz.multiple-choice',
      payload: {
        ...payload,
        ...(encerrada && correta ? { correctIndex: indiceCorreto, correctOptionId: correta.id } : {}),
      },
    },
    students: [],
    summary: resumo,
  } satisfies QuizActivityProgress;
}
