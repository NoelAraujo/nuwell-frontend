import type {
  InteractiveActivityProgress,
  OpenResponseActivityProgress,
  PoolActivityProgress,
  QuizActivityProgress,
} from '../../backend/liveActivity.ts';
import { formatarCodigoAcesso } from '../../backend/codigoAcesso.ts';
import { armazenamentoLocal } from '../../windows/armazenamento.ts';
import { letraDaAlternativa, modalidadeDoProgresso } from './formatacao.ts';

const isQuiz = (p: InteractiveActivityProgress): p is QuizActivityProgress =>
  p.activity.kind === 'quiz.multiple-choice';
const isPoll = (p: InteractiveActivityProgress): p is PoolActivityProgress =>
  p.activity.kind === 'poll.multiple-choice';
const isOpen = (p: InteractiveActivityProgress): p is OpenResponseActivityProgress =>
  p.activity.kind === 'open-response.text';

const PREFIXO_CHAVE = 'nuwell:atividade-historico:';
const LIMITE_RODADAS_POR_BLOCO = 50;

export interface RegistroRespostaRodada {
  studentId: string;
  nome: string;
  alternativaLetra?: string;
  resposta: string;
  resultado: 'acertou' | 'errou' | 'enviada' | 'sem_resposta';
  pontuacao?: number;
  temImagem?: boolean;
  respondidoEm?: number;
}

export interface RodadaAtividade {
  id: string;
  chaveBloco: string;
  numero: number;
  modalidade: 'quiz' | 'votacao' | 'resposta-aberta' | 'sequencia-grafo';
  sessao: string;
  titulo: string;
  enunciado: string;
  iniciadaEm: number;
  encerradaEm: number;
  corretaLetra?: string;
  corretaTexto?: string;
  totalParticipantes: number;
  totalRespondidos: number;
  totalAcertos?: number;
  respostas: RegistroRespostaRodada[];
}

const store = armazenamentoLocal();

function chaveArmazenamento(projeto: string, chaveBloco: string): string {
  const proj = (projeto || 'padrao').trim() || 'padrao';
  return `${PREFIXO_CHAVE}${proj}:${chaveBloco}`;
}

export function listarRodadasDoBloco(projeto: string, chaveBloco: string): RodadaAtividade[] {
  if (!chaveBloco) return [];
  const bruto = store.ler(chaveArmazenamento(projeto, chaveBloco));
  if (!bruto) return [];
  try {
    const lista = JSON.parse(bruto);
    return Array.isArray(lista) ? (lista as RodadaAtividade[]) : [];
  } catch {
    return [];
  }
}

function gravarRodadas(projeto: string, chaveBloco: string, rodadas: RodadaAtividade[]): void {
  store.gravar(chaveArmazenamento(projeto, chaveBloco), JSON.stringify(rodadas.slice(-LIMITE_RODADAS_POR_BLOCO)));
}

export function construirRodadaDoProgresso(
  progresso: InteractiveActivityProgress,
  numero: number,
  sessaoFallback = '',
): RodadaAtividade {
  const atividade = progresso.activity;
  const modalidade = modalidadeDoProgresso(progresso) ?? 'quiz';
  const sessao = formatarCodigoAcesso(atividade.sessionCode || sessaoFallback || '');
  const iniciadaEm = atividade.startedAt || Date.now();
  const encerradaEm = atividade.endedAt || Date.now();
  const titulo = (atividade.slideTitle || atividade.title || '').trim();

  if (isQuiz(progresso) || isPoll(progresso)) {
    const opcoes = progresso.activity.payload.options;
    const corretaId = isQuiz(progresso) ? progresso.activity.payload.correctOptionId : undefined;
    const indiceCorreta = corretaId ? opcoes.findIndex((o) => o.id === corretaId) : -1;
    const corretaLetra = indiceCorreta >= 0 ? letraDaAlternativa(indiceCorreta) : undefined;
    const corretaTexto = indiceCorreta >= 0 ? opcoes[indiceCorreta]!.text : undefined;

    const respostas: RegistroRespostaRodada[] = progresso.students.map((aluno) => {
      const idx = aluno.optionId ? opcoes.findIndex((o) => o.id === aluno.optionId) : -1;
      const alternativaLetra = idx >= 0 ? letraDaAlternativa(idx) : undefined;
      const texto = idx >= 0 ? opcoes[idx]!.text : '';
      const respondeu = Boolean(aluno.optionId);

      if (modalidade === 'quiz') {
        const acertou = Boolean(respondeu && corretaId && aluno.optionId === corretaId);
        return {
          studentId: aluno.studentId,
          nome: aluno.studentName || 'Aluno',
          alternativaLetra,
          resposta: texto,
          resultado: !respondeu ? 'sem_resposta' : corretaId ? (acertou ? 'acertou' : 'errou') : 'enviada',
          pontuacao: corretaId ? (acertou ? 1 : 0) : undefined,
          respondidoEm: aluno.answeredAt ?? aluno.updatedAt,
        };
      }

      return {
        studentId: aluno.studentId,
        nome: aluno.studentName || 'Aluno',
        alternativaLetra,
        resposta: texto,
        resultado: respondeu ? 'enviada' : 'sem_resposta',
        respondidoEm: aluno.answeredAt ?? aluno.updatedAt,
      };
    });

    const totalRespondidos = respostas.filter((r) => r.resultado !== 'sem_resposta').length;
    const totalAcertos =
      modalidade === 'quiz' && corretaId ? respostas.filter((r) => r.resultado === 'acertou').length : undefined;

    return {
      id: atividade.id,
      chaveBloco: atividade.slideId || '',
      numero,
      modalidade,
      sessao,
      titulo,
      enunciado: progresso.activity.payload.question,
      iniciadaEm,
      encerradaEm,
      corretaLetra,
      corretaTexto,
      totalParticipantes: respostas.length,
      totalRespondidos,
      totalAcertos,
      respostas,
    };
  }

  if (isOpen(progresso)) {
    const respostas: RegistroRespostaRodada[] = progresso.responses.map((item) => {
      const enviou = item.status === 'submitted';
      return {
        studentId: item.studentId,
        nome: item.studentName || 'Aluno',
        resposta: (item.text ?? '').trim(),
        resultado: enviou ? 'enviada' : 'sem_resposta',
        temImagem: Boolean(item.image),
        respondidoEm: item.submittedAt ?? item.updatedAt,
      };
    });

    return {
      id: atividade.id,
      chaveBloco: atividade.slideId || '',
      numero,
      modalidade: modalidade === 'sequencia-grafo' ? modalidade : 'resposta-aberta',
      sessao,
      titulo,
      enunciado: progresso.activity.payload.prompt,
      iniciadaEm,
      encerradaEm,
      totalParticipantes: respostas.length,
      totalRespondidos: respostas.filter((r) => r.resultado === 'enviada').length,
      respostas,
    };
  }

  return {
    id: atividade.id,
    chaveBloco: atividade.slideId || '',
    numero,
    modalidade,
    sessao,
    titulo,
    enunciado: '',
    iniciadaEm,
    encerradaEm,
    totalParticipantes: 0,
    totalRespondidos: 0,
    respostas: [],
  };
}

/** Salva (ou atualiza pelo `activity.id`) uma rodada encerrada no histórico do bloco. */
export function salvarRodadaNoHistorico(
  projeto: string,
  progresso: InteractiveActivityProgress,
  sessaoFallback = '',
): RodadaAtividade | null {
  const chaveBloco = progresso.activity.slideId?.trim();
  if (!chaveBloco) return null;
  const existentes = listarRodadasDoBloco(projeto, chaveBloco);
  const idx = existentes.findIndex((r) => r.id === progresso.activity.id);
  const numero = idx >= 0 ? existentes[idx]!.numero : (existentes.at(-1)?.numero ?? 0) + 1;
  const rodada = construirRodadaDoProgresso(progresso, numero, sessaoFallback);
  const proximas = idx >= 0 ? existentes.map((r, i) => (i === idx ? rodada : r)) : [...existentes, rodada];
  gravarRodadas(projeto, chaveBloco, proximas);
  return rodada;
}

export function removerRodadaDoHistorico(projeto: string, chaveBloco: string, rodadaId: string): RodadaAtividade[] {
  const restantes = listarRodadasDoBloco(projeto, chaveBloco).filter((r) => r.id !== rodadaId);
  gravarRodadas(projeto, chaveBloco, restantes);
  return restantes;
}

export function limparHistoricoDoBloco(projeto: string, chaveBloco: string): void {
  store.remover(chaveArmazenamento(projeto, chaveBloco));
}

function escaparCelulaCsv(valor: string | number | boolean | undefined | null): string {
  if (valor === undefined || valor === null) return '';
  let texto = String(valor);
  // Evita CSV Injection quando aberto em planilhas (Excel/LibreOffice).
  if (/^[=+\-@\t\r]/.test(texto)) {
    texto = `'${texto}`;
  }
  if (/[",\n\r]/.test(texto)) {
    return `"${texto.replace(/"/g, '""')}"`;
  }
  return texto;
}

function linhaCsv(colunas: readonly (string | number | boolean | undefined | null)[]): string {
  return colunas.map(escaparCelulaCsv).join(',');
}

function formatarDataHoraIsoLocal(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function gerarCsvRodadas(rodadas: readonly RodadaAtividade[]): string {
  if (!rodadas.length) return '';
  const modalidade = rodadas[0]!.modalidade;
  const linhas: string[] = [];

  if (modalidade === 'quiz') {
    linhas.push(
      linhaCsv([
        'rodada',
        'data_hora',
        'sessao',
        'aluno',
        'alternativa',
        'resposta',
        'gabarito',
        'resultado',
        'pontuacao',
        'nota_10',
      ]),
    );
    for (const rodada of rodadas) {
      const dataHora = formatarDataHoraIsoLocal(rodada.encerradaEm || rodada.iniciadaEm);
      const gabarito = rodada.corretaLetra
        ? `${rodada.corretaLetra}${rodada.corretaTexto ? ` - ${rodada.corretaTexto}` : ''}`
        : '';
      if (!rodada.respostas.length) {
        linhas.push(linhaCsv([rodada.numero, dataHora, rodada.sessao, '', '', '', gabarito, 'sem_respostas', '', '']));
        continue;
      }
      for (const r of rodada.respostas) {
        const nota = typeof r.pontuacao === 'number' ? r.pontuacao * 10 : '';
        linhas.push(
          linhaCsv([
            rodada.numero,
            dataHora,
            rodada.sessao,
            r.nome,
            r.alternativaLetra ?? '',
            r.resposta,
            gabarito,
            r.resultado,
            r.pontuacao ?? '',
            nota,
          ]),
        );
      }
    }
  } else if (modalidade === 'votacao') {
    linhas.push(linhaCsv(['rodada', 'data_hora', 'sessao', 'aluno', 'alternativa', 'resposta', 'status']));
    for (const rodada of rodadas) {
      const dataHora = formatarDataHoraIsoLocal(rodada.encerradaEm || rodada.iniciadaEm);
      if (!rodada.respostas.length) {
        linhas.push(linhaCsv([rodada.numero, dataHora, rodada.sessao, '', '', '', 'sem_respostas']));
        continue;
      }
      for (const r of rodada.respostas) {
        linhas.push(
          linhaCsv([rodada.numero, dataHora, rodada.sessao, r.nome, r.alternativaLetra ?? '', r.resposta, r.resultado]),
        );
      }
    }
  } else {
    linhas.push(linhaCsv(['rodada', 'data_hora', 'sessao', 'aluno', 'resposta', 'tem_imagem', 'status']));
    for (const rodada of rodadas) {
      const dataHora = formatarDataHoraIsoLocal(rodada.encerradaEm || rodada.iniciadaEm);
      if (!rodada.respostas.length) {
        linhas.push(linhaCsv([rodada.numero, dataHora, rodada.sessao, '', '', '', 'sem_respostas']));
        continue;
      }
      for (const r of rodada.respostas) {
        linhas.push(
          linhaCsv([
            rodada.numero,
            dataHora,
            rodada.sessao,
            r.nome,
            r.resposta,
            r.temImagem ? 'sim' : 'nao',
            r.resultado,
          ]),
        );
      }
    }
  }

  // BOM UTF-8 para abrir com acentos corretos no Excel e LibreOffice.
  return `\uFEFF${linhas.join('\r\n')}\r\n`;
}

export function gerarCsvRodada(rodada: RodadaAtividade): string {
  return gerarCsvRodadas([rodada]);
}

export function nomeArquivoCsv(modalidade: string, rodadaNumero?: number): string {
  const sufixo = rodadaNumero ? `-rodada-${rodadaNumero}` : '-historico';
  const hoje = new Date();
  const data = `${hoje.getFullYear()}${String(hoje.getMonth() + 1).padStart(2, '0')}${String(hoje.getDate()).padStart(2, '0')}`;
  return `nuwell-${modalidade}${sufixo}-${data}.csv`;
}

export function baixarCsv(conteudo: string, nomeArquivo: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([conteudo], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
