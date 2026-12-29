import { ApiError } from '../../../backend/http';
import { descartarTokenRecusado } from '../../../backend/teacherSession';
import { fetchCodeDraft, patchCodeDraft } from '../../../backend/codeDraftApi';
import { socketStore } from '../../../backend/socketStore.svelte';
import type { EventoDraftCodigo } from '../../../backend/codeActivityRealtime';
import type { CodeDraftCommand, CodeDraftDocument } from '../../../backend/contratos/codeDraft.contract';
import {
  criarEstadoAutoria,
  iniciarAutoria,
  registrarDigitacaoAutoria,
  registrarDocumentoAutoria,
  registrarEditorAutoria,
  resetarAutoria,
  type AutorCodigo,
  type EstadoAutoria,
  type MarcaAutoria,
} from './autoriaCodigo';

/** Debounce curto: agrupa a digitação sem transformar cada tecla em um PATCH. */
export const DEBOUNCE_DRAFT_CODIGO_MS = 450;

export type PapelDraftCodigo = 'student' | 'teacher';

export interface OpcoesControladorDraftCodigo {
  sessionId: string;
  activityId: string;
  papel: PapelDraftCodigo;
  /** Próprio aluno (para filtrar eventos) ou aluno selecionado pelo professor. */
  studentId?: string;
  obterToken: () => string | null | Promise<string | null>;
}

type EnvioEmVoo = {
  codigo: string;
  revisaoBase: number;
};

type EstadoDraft =
  'carregando' | 'conflito' | 'entregue' | 'professor' | 'salvando' | 'pendente' | 'sincronizado' | 'erro' | 'vazio';

/**
 * Controlador único da edição livre de um aluno.
 *
 * Garantias importantes:
 * - digitação agrupada em debounce curto;
 * - no máximo um PATCH em voo, sempre com a revisão devolvida pelo servidor;
 * - conflito de revisão apenas sinaliza e recarrega o documento remoto, sem
 *   sobrescrever o texto que ainda está no textarea do usuário.
 */
export class ControladorDraftCodigo {
  documento = $state<CodeDraftDocument | null>(null);
  codigo = $state('');
  carregando = $state(false);
  salvando = $state(false);
  ocupado = $state(false);
  erro = $state<string | null>(null);
  conflito = $state(false);
  documentoRemoto = $state<CodeDraftDocument | null>(null);
  localSujo = $state(false);
  atualizadoEm = $state<number | string | null>(null);
  /**
   * Autoria observada nesta sessão, alinhada ao texto exibido. Não há
   * histórico no servidor: o GET inicial começa sem marcas.
   */
  autoria = $state<EstadoAutoria>(criarEstadoAutoria());

  private opcoes: OpcoesControladorDraftCodigo;
  private timerDebounce: ReturnType<typeof setTimeout> | null = null;
  private promessaEnvio: Promise<unknown> | null = null;
  private envioEmVoo: EnvioEmVoo | null = null;
  private desassinar: (() => void) | null = null;
  private iniciado = false;
  private geracao = 0;
  private carregandoGeracao = -1;

  constructor(opcoes: OpcoesControladorDraftCodigo) {
    this.opcoes = opcoes;
  }

  get alunoId(): string {
    return this.opcoes.studentId ?? '';
  }

  get marcasAutoria(): readonly MarcaAutoria[] {
    return this.autoria.marcas;
  }

  get professorEditando(): boolean {
    return this.opcoes.papel === 'student' && this.documento?.editor === 'teacher';
  }

  /** O professor está com o controle e ainda há o que devolver antes de trocar de aluno. */
  get precisaDevolver(): boolean {
    return Boolean(
      this.opcoes.papel === 'teacher' &&
      this.documento &&
      !this.documento.entregue &&
      this.documento.editor === 'teacher',
    );
  }

  get entregue(): boolean {
    return Boolean(this.documento?.entregue);
  }

  get podeEditar(): boolean {
    if (!this.documento || this.documento.entregue) return false;
    if (this.opcoes.papel === 'teacher') return this.documento.editor === 'teacher';
    return this.documento.editor === 'student';
  }

  get podeEntregar(): boolean {
    return Boolean(
      this.opcoes.papel === 'student' &&
      this.documento &&
      !this.documento.entregue &&
      !this.conflito &&
      this.documento.editor === 'student',
    );
  }

  get podeAssumir(): boolean {
    return Boolean(
      this.opcoes.papel === 'teacher' &&
      this.documento &&
      !this.documento.entregue &&
      !this.conflito &&
      this.documento.editor === 'student',
    );
  }

  get podeDevolver(): boolean {
    return Boolean(
      this.opcoes.papel === 'teacher' &&
      this.documento &&
      !this.documento.entregue &&
      !this.conflito &&
      this.documento.editor === 'teacher',
    );
  }

  get estado(): EstadoDraft {
    if (this.carregando) return 'carregando';
    if (this.conflito) return 'conflito';
    if (this.erro) return 'erro';
    if (this.entregue) return 'entregue';
    if (this.professorEditando) return 'professor';
    if (this.salvando) return 'salvando';
    if (this.localSujo) return 'pendente';
    if (this.documento) return 'sincronizado';
    return 'vazio';
  }

  get rotuloEstado(): string {
    switch (this.estado) {
      case 'carregando':
        return 'Carregando…';
      case 'conflito':
        return 'Conflito de revisão';
      case 'entregue':
        return 'Entregue';
      case 'professor':
        return 'Professor editando';
      case 'salvando':
        return 'Salvando…';
      case 'pendente':
        return 'Alterações não salvas';
      case 'sincronizado':
        return 'Sincronizado';
      case 'erro':
        return 'Falha na sincronização';
      default:
        return 'Sem rascunho';
    }
  }

  async iniciar(): Promise<void> {
    if (this.iniciado) return;
    this.iniciado = true;
    const geracao = this.geracao;
    await this.carregar();
    if (geracao !== this.geracao || !this.iniciado) return;
    this.assinar();
  }

  async carregar(options?: { preservarLocal?: boolean }): Promise<CodeDraftDocument | null> {
    if (!this.opcoes.sessionId || !this.opcoes.activityId) return null;
    if (this.carregando && this.carregandoGeracao === this.geracao) return null;
    const geracao = this.geracao;
    this.carregandoGeracao = geracao;
    this.carregando = true;
    this.erro = null;
    try {
      const remoto = await this.buscar();
      if (!remoto || geracao !== this.geracao) return null;
      if (options?.preservarLocal && (this.localSujo || this.salvando || this.conflito)) {
        // Uma leitura iniciada antes da digitação não é uma edição concorrente.
        if (this.documento && remoto.revisao <= this.documento.revisao) return remoto;
        this.documentoRemoto = remoto;
        this.conflito = true;
        this.cancelarDebounce();
        return remoto;
      }
      // Uma recarga trouxe texto que não foi observado por evento nesta
      // sessão (reconexão/reabertura). Não invente autor: reinicia sem marcas.
      const mudouForaDaSessao = Boolean(this.documento) && remoto.codigo !== this.codigo;
      this.aplicarDocumentoLimpo(remoto, undefined, mudouForaDaSessao);
      return remoto;
    } catch (erro) {
      if (geracao === this.geracao) this.registrarErro(erro, 'Não foi possível buscar o rascunho de código.');
      return null;
    } finally {
      if (geracao === this.geracao) this.carregando = false;
    }
  }

  /** Recarrega ao reconectar somente quando não há texto local esperando envio. */
  async recarregarSeLimpo(): Promise<void> {
    if (this.salvando || this.localSujo || this.conflito) return;
    // O aluno pode começar a digitar enquanto o GET está em voo. Nesse caso,
    // preserve o texto local e sinalize o conflito em vez de aplicar uma
    // resposta que ficou velha durante a retomada/reconexão.
    await this.carregar({ preservarLocal: true });
  }

  aoDigitar(valor: string): void {
    if (!this.podeEditar || this.ocupado) return;
    registrarDigitacaoAutoria(this.autoria, valor, this.opcoes.papel);
    this.codigo = valor;
    this.localSujo = valor !== (this.documento?.codigo ?? '');
    if (!this.localSujo) {
      this.cancelarDebounce();
      return;
    }
    this.agendarSalvamento();
  }

  async salvarEdicao(): Promise<void> {
    this.cancelarDebounce();
    if (!this.podeEditar || !this.documento || this.salvando || this.conflito) return;
    if (!this.localSujo) return;

    const geracao = this.geracao;
    const base = this.documento;
    const codigoEnviado = this.codigo;
    if (codigoEnviado === base.codigo) {
      this.localSujo = false;
      return;
    }

    this.salvando = true;
    this.erro = null;
    this.envioEmVoo = { codigo: codigoEnviado, revisaoBase: base.revisao };
    const promessa = this.enviar({ tipo: 'editar', revisao: base.revisao, codigo: codigoEnviado });
    this.promessaEnvio = promessa.then(
      () => undefined,
      () => undefined,
    );

    try {
      const documento = await promessa;
      if (geracao !== this.geracao) return;
      this.documento = documento;
      this.atualizadoEm = documento.atualizadoEm;
      if (this.codigo === codigoEnviado) {
        registrarDocumentoAutoria(this.autoria, documento, this.opcoes.papel);
        this.codigo = documento.codigo;
        this.localSujo = false;
      } else {
        // O aluno continuou digitando enquanto o PATCH estava em voo. Mantém o
        // texto local e agenda o próximo envio com a revisão recém-recebida.
        this.localSujo = true;
        this.agendarSalvamento();
      }
    } catch (erro) {
      if (geracao === this.geracao) await this.tratarErro(erro);
    } finally {
      this.salvando = false;
      this.envioEmVoo = null;
      this.promessaEnvio = null;
    }
  }

  async entregar(): Promise<void> {
    if (this.ocupado || !this.documento) return;
    this.ocupado = true;
    this.cancelarDebounce();
    const geracao = this.geracao;
    try {
      if (this.conflito) {
        this.erro = 'Resolva o conflito antes de entregar.';
        return;
      }
      this.erro = null;
      if (!(await this.aguardarEnvioEmVoo())) return;
      if (this.localSujo) await this.salvarEdicao();
      if (this.conflito || this.localSujo || this.erro || !this.documento || !this.podeEntregar) return;

      const documento = await this.enviar({
        tipo: 'entregar',
        revisao: this.documento.revisao,
        codigo: this.codigo,
      });
      if (geracao === this.geracao) this.aplicarDocumentoLimpo(documento, this.opcoes.papel);
    } catch (erro) {
      if (geracao === this.geracao) await this.tratarErro(erro);
    } finally {
      this.ocupado = false;
    }
  }

  async assumir(): Promise<void> {
    if (this.ocupado || this.opcoes.papel !== 'teacher' || !this.documento) return;
    this.ocupado = true;
    this.cancelarDebounce();
    const geracao = this.geracao;
    try {
      if (this.conflito) return;
      this.erro = null;
      if (!(await this.aguardarEnvioEmVoo())) return;
      const documento = await this.enviar({
        tipo: 'assumir',
        revisao: this.documento.revisao,
      });
      if (geracao === this.geracao) this.aplicarDocumentoLimpo(documento);
    } catch (erro) {
      if (geracao === this.geracao) await this.tratarErro(erro);
    } finally {
      this.ocupado = false;
    }
  }

  /**
   * Salva o texto local e devolve o controle ao aluno.
   *
   * Devolve `true` somente quando o servidor confirmou que o aluno voltou a ser
   * o editor. Em qualquer falha o documento e o texto local continuam intactos
   * e `erro`/`conflito` ficam preenchidos para a interface indicar o motivo.
   * É essa confirmação que permite ao painel trocar de aluno sem deixar o
   * rascunho anterior preso com o professor.
   */
  async devolver(): Promise<boolean> {
    if (this.ocupado || this.opcoes.papel !== 'teacher' || !this.documento) return false;
    this.ocupado = true;
    this.cancelarDebounce();
    const geracao = this.geracao;
    try {
      if (this.conflito) {
        this.erro = 'Resolva o conflito antes de devolver o controle ao aluno.';
        return false;
      }
      this.erro = null;
      if (!(await this.aguardarEnvioEmVoo())) return false;
      if (this.localSujo) await this.salvarEdicao();
      if (this.conflito || this.localSujo || this.erro || !this.documento) return false;
      if (this.documento.entregue || this.documento.editor === 'student') return true;

      const documento = await this.enviar({
        tipo: 'devolver',
        revisao: this.documento.revisao,
        codigo: this.codigo,
      });
      if (geracao !== this.geracao) return false;
      if (documento.editor === 'student' || documento.entregue) {
        // O professor pode ter enviado a última correção junto da devolução;
        // essas diferenças são dele, mesmo com o editor final sendo o aluno.
        this.aplicarDocumentoLimpo(documento, 'teacher');
        return true;
      }

      // O servidor respondeu, mas o professor continua como editor. Mantém o
      // texto local intacto e sinaliza a falha para o painel não trocar de aluno.
      this.documento = documento;
      this.atualizadoEm = documento.atualizadoEm;
      this.localSujo = this.codigo !== documento.codigo;
      this.erro = 'O servidor não confirmou a devolução do controle. A seleção foi mantida; tente novamente.';
      return false;
    } catch (erro) {
      if (geracao === this.geracao) await this.tratarErro(erro);
      return false;
    } finally {
      this.ocupado = false;
    }
  }

  /** Conflito: aplica a versão remota somente por escolha explícita do usuário. */
  usarVersaoRemota(): void {
    const remoto = this.documentoRemoto;
    if (!remoto) return;
    this.aplicarDocumentoLimpo(remoto);
  }

  /** Conflito: reenvia o texto local usando a revisão remota como base. */
  async enviarTextoLocal(): Promise<void> {
    const remoto = this.documentoRemoto;
    if (!remoto) return;
    this.documento = remoto;
    this.documentoRemoto = null;
    this.conflito = false;
    this.erro = null;
    this.localSujo = this.codigo !== remoto.codigo;
    if (this.localSujo && this.podeEditar) await this.salvarEdicao();
  }

  async tentarNovamente(): Promise<void> {
    this.erro = null;
    if (this.localSujo) await this.salvarEdicao();
    else await this.carregar();
  }

  async trocarAluno(studentId: string): Promise<void> {
    if (this.opcoes.papel !== 'teacher' || this.opcoes.studentId === studentId) return;
    this.geracao += 1;
    this.cancelarDebounce();
    this.desassinarTempoReal();
    this.opcoes = { ...this.opcoes, studentId };
    this.documento = null;
    this.codigo = '';
    resetarAutoria(this.autoria);
    this.documentoRemoto = null;
    this.conflito = false;
    this.localSujo = false;
    this.erro = null;
    this.atualizadoEm = null;
    this.iniciado = false;
    await this.iniciar();
  }

  aplicarEvento(evento: EventoDraftCodigo): void {
    if (evento.activityId !== this.opcoes.activityId) return;
    if (this.opcoes.studentId && evento.studentId !== this.opcoes.studentId) return;
    this.aplicarDocumentoRemoto(evento.documento);
  }

  destroy(): void {
    this.iniciado = false;
    this.geracao += 1;
    this.cancelarDebounce();
    this.desassinarTempoReal();
  }

  private assinar(): void {
    this.desassinarTempoReal();
    this.desassinar = socketStore.subscribeDraft(
      this.opcoes.activityId,
      this.opcoes.papel === 'teacher' ? this.opcoes.studentId : undefined,
      (evento) => this.aplicarEvento(evento),
      () => {
        void this.recarregarSeLimpo();
      },
    );
  }

  private desassinarTempoReal(): void {
    this.desassinar?.();
    this.desassinar = null;
  }

  private agendarSalvamento(): void {
    this.cancelarDebounce();
    if (!this.podeEditar || this.conflito) return;
    this.timerDebounce = setTimeout(() => {
      this.timerDebounce = null;
      void this.salvarEdicao();
    }, DEBOUNCE_DRAFT_CODIGO_MS);
  }

  private cancelarDebounce(): void {
    if (!this.timerDebounce) return;
    clearTimeout(this.timerDebounce);
    this.timerDebounce = null;
  }

  private async aguardarEnvioEmVoo(): Promise<boolean> {
    if (this.salvando && this.promessaEnvio) {
      await this.promessaEnvio;
    }
    return !this.conflito;
  }

  private async buscar(): Promise<CodeDraftDocument> {
    const token = await this.obterToken();
    return fetchCodeDraft(
      this.opcoes.sessionId,
      this.opcoes.activityId,
      this.opcoes.papel === 'teacher' ? this.opcoes.studentId : undefined,
      token ?? undefined,
    );
  }

  private async enviar(comando: CodeDraftCommand): Promise<CodeDraftDocument> {
    if (this.opcoes.papel === 'teacher' && !this.opcoes.studentId) {
      throw new ApiError(400, 'Selecione um aluno para editar o rascunho.');
    }
    const token = await this.obterToken();
    if (!token) throw new ApiError(401, 'Sessão expirada ou inválida. Entre novamente.');
    return patchCodeDraft(
      this.opcoes.sessionId,
      {
        activityId: this.opcoes.activityId,
        studentId: this.opcoes.papel === 'teacher' ? this.opcoes.studentId : undefined,
        comando,
      },
      token,
    );
  }

  private async obterToken(): Promise<string | null> {
    try {
      return await this.opcoes.obterToken();
    } catch (erro) {
      throw erro instanceof Error ? erro : new Error('Não foi possível autenticar a sessão.');
    }
  }

  private aplicarDocumentoLimpo(documento: CodeDraftDocument, autor?: AutorCodigo, reiniciarAutoria = false): void {
    this.documento = documento;
    if (reiniciarAutoria) {
      iniciarAutoria(this.autoria, documento.codigo, documento.editor);
    } else {
      registrarDocumentoAutoria(this.autoria, documento, autor);
    }
    this.codigo = documento.codigo;
    this.atualizadoEm = documento.atualizadoEm;
    this.localSujo = false;
    this.conflito = false;
    this.documentoRemoto = null;
    this.erro = null;
  }

  private aplicarDocumentoRemoto(documento: CodeDraftDocument): void {
    if (this.documento && documento.revisao < this.documento.revisao) return;
    this.atualizadoEm = documento.atualizadoEm;

    if (!this.documento) {
      this.aplicarDocumentoLimpo(documento);
      return;
    }

    // Eco do nosso próprio PATCH: a revisão avançou, mas o texto local pode
    // continuar mais novo. Adota a revisão sem tratar como conflito.
    if (
      this.envioEmVoo &&
      documento.codigo === this.envioEmVoo.codigo &&
      documento.revisao >= this.envioEmVoo.revisaoBase
    ) {
      this.documento = documento;
      this.localSujo = this.codigo !== documento.codigo;
      if (!this.localSujo) {
        registrarDocumentoAutoria(this.autoria, documento);
        this.conflito = false;
        this.documentoRemoto = null;
      } else {
        registrarEditorAutoria(this.autoria, documento.editor);
      }
      return;
    }

    // Recebemos exatamente o texto local (inclusive depois de um PATCH):
    // podemos sincronizar a base sem tocar no textarea.
    if (documento.codigo === this.codigo) {
      this.documento = documento;
      registrarDocumentoAutoria(this.autoria, documento);
      this.localSujo = false;
      this.conflito = false;
      this.documentoRemoto = null;
      return;
    }

    // Apenas metadados (editor/entrega) mudaram; preserva o texto local.
    if (documento.revisao === this.documento.revisao && documento.codigo === this.documento.codigo) {
      this.documento = documento;
      // Metadados de lock/entrega: atualiza só o editor, sem tocar no texto
      // local nem reatribuir as marcas.
      registrarEditorAutoria(this.autoria, documento.editor);
      return;
    }

    if (this.salvando || this.localSujo || this.conflito) {
      this.documentoRemoto = documento;
      this.conflito = true;
      this.cancelarDebounce();
      return;
    }

    this.aplicarDocumentoLimpo(documento);
  }

  private registrarErro(erro: unknown, padrao: string): void {
    descartarTokenRecusado(erro);
    this.erro = erro instanceof Error && erro.message ? erro.message : padrao;
  }

  private async tratarErro(erro: unknown): Promise<void> {
    descartarTokenRecusado(erro);
    if (ehConflitoDeRevisao(erro)) {
      this.conflito = true;
      this.erro = 'O documento mudou no servidor. Seu texto local foi mantido.';
      this.cancelarDebounce();
      try {
        this.documentoRemoto = await this.buscar();
      } catch (erroBusca) {
        this.registrarErro(erroBusca, 'Não foi possível recarregar a versão do servidor.');
      }
      return;
    }
    this.registrarErro(erro, 'Não foi possível sincronizar o rascunho de código.');
  }
}

export function ehConflitoDeRevisao(erro: unknown): boolean {
  if (!(erro instanceof ApiError)) return false;
  if (erro.status === 409 || erro.status === 412) return true;
  return /CONFLICT|REVISION|REVISAO|STALE/i.test(erro.code ?? '');
}
