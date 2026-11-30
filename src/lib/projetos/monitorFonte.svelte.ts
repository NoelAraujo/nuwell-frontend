import { editor } from '../state/editor.svelte';
import type {
  ArquivoOrigemResumo,
  DiagnosticoFonte,
  EstadoCompilacaoFonte,
  EstadoMonitorFonte,
  FormatoFonte,
  ModoVinculoFonte,
} from '../importacao/vinculoFonte';

export type ResultadoLeituraOrigem =
  | { ok: true; caminho: string; conteudo: string; revisao: string | null }
  | { ok: false; erro: string };

export type ResultadoSalvamentoOrigem =
  | { ok: true; revisao: string | null }
  | { ok: false; conflito?: boolean; erro: string };

export type ResultadoAcaoMonitor =
  | { ok: true }
  | { ok: false; erro: string };

function urlMonitor(nome: string): string {
  return `/api/projetos/${encodeURIComponent(nome)}/monitor`;
}

function urlOrigemLista(nome: string): string {
  return `/api/projetos/${encodeURIComponent(nome)}/origem`;
}

function urlOrigemArquivo(nome: string, caminhoRel: string): string {
  const segmentos = caminhoRel.split('/').map(encodeURIComponent).join('/');
  return `/api/projetos/${encodeURIComponent(nome)}/origem/${segmentos}`;
}

function mensagemErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro);
}

function isModoValido(v: unknown): v is ModoVinculoFonte | 'nenhum' {
  return v === 'ao-vivo' || v === 'convertido' || v === 'nenhum';
}

function isEstadoValido(v: unknown): v is EstadoCompilacaoFonte {
  return v === 'ao-vivo' || v === 'pausado' || v === 'compilando' || v === 'erro' || v === 'convertido' || v === 'inativo';
}

function isFormatoValido(v: unknown): v is FormatoFonte | null {
  return v === 'markdown' || v === 'latex' || v === null;
}

class MonitorFonte {
  nomeProjeto = $state('');
  modo = $state<ModoVinculoFonte | 'nenhum'>('nenhum');
  estado = $state<EstadoCompilacaoFonte>('inativo');
  pausado = $state(false);
  formato = $state<FormatoFonte | null>(null);
  principal = $state('');
  caminhoOrigem = $state('');
  seguirSlideEditado = $state(true);
  ultimaAtualizacaoEm = $state('');
  dependencias = $state<string[]>([]);
  diagnosticos = $state<DiagnosticoFonte[]>([]);
  arquivosOrigem = $state<ArquivoOrigemResumo[]>([]);
  ultimoArquivoAlterado = $state<{ caminho: string; token: number } | null>(null);

  #geracao = 0;
  #tokenArquivo = 0;

  get ativo(): boolean {
    return this.modo === 'ao-vivo';
  }

  #aplicarEstado(nome: string, dados: Partial<EstadoMonitorFonte>) {
    this.nomeProjeto = nome;
    if (isModoValido(dados.modo)) this.modo = dados.modo;
    if (isEstadoValido(dados.estado)) this.estado = dados.estado;
    if (typeof dados.pausado === 'boolean') this.pausado = dados.pausado;
    if (isFormatoValido(dados.formato)) this.formato = dados.formato;
    if (typeof dados.principal === 'string') this.principal = dados.principal;
    if (typeof dados.caminhoOrigem === 'string') this.caminhoOrigem = dados.caminhoOrigem;
    if (typeof dados.seguirSlideEditado === 'boolean') this.seguirSlideEditado = dados.seguirSlideEditado;
    if (typeof dados.ultimaAtualizacaoEm === 'string') this.ultimaAtualizacaoEm = dados.ultimaAtualizacaoEm;
    if (Array.isArray(dados.dependencias)) this.dependencias = dados.dependencias;
    if (Array.isArray(dados.diagnosticos)) this.diagnosticos = dados.diagnosticos;
  }

  /** O estado como o servidor o define, lido das runes (sem os campos só de tela). */
  #instantaneo(): EstadoMonitorFonte {
    return {
      modo: this.modo,
      estado: this.estado,
      pausado: this.pausado,
      formato: this.formato,
      principal: this.principal,
      caminhoOrigem: this.caminhoOrigem,
      seguirSlideEditado: this.seguirSlideEditado,
      ultimaAtualizacaoEm: this.ultimaAtualizacaoEm,
      dependencias: this.dependencias,
      diagnosticos: this.diagnosticos,
    };
  }

  /** `fetch` do monitor: devolve status e corpo já lido (JSON inválido vira `{}`). */
  async #chamar(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; corpo: Partial<EstadoMonitorFonte> & { erro?: string } }> {
    const resposta = await fetch(url, init);
    const corpo = await resposta.json().catch(() => ({})) as Partial<EstadoMonitorFonte> & { erro?: string };
    return { ok: resposta.ok, status: resposta.status, corpo };
  }

  async carregar(nome: string): Promise<EstadoMonitorFonte | null> {
    const alvo = nome.trim();
    if (!alvo) {
      this.limpar();
      return null;
    }
    const geracao = ++this.#geracao;
    try {
      const resposta = await fetch(urlMonitor(alvo));
      if (geracao !== this.#geracao) return null;
      if (!resposta.ok) {
        this.#resetarCampos();
        this.nomeProjeto = alvo;
        return null;
      }
      const corpo = await resposta.json() as Partial<EstadoMonitorFonte>;
      if (geracao !== this.#geracao) return null;
      this.#aplicarEstado(alvo, corpo);
      if (this.modo === 'ao-vivo') {
        await this.listarOrigem(alvo);
      } else {
        this.arquivosOrigem = [];
      }
      return this.#instantaneo();
    } catch {
      if (geracao === this.#geracao) {
        this.#resetarCampos();
        this.nomeProjeto = alvo;
      }
      return null;
    }
  }

  async ativar(
    nome: string,
    opcoes?: { principal?: string; seguirSlideEditado?: boolean },
  ): Promise<ResultadoAcaoMonitor> {
    const alvo = nome.trim();
    if (!alvo) return { ok: false, erro: 'Projeto não informado.' };
    const geracao = ++this.#geracao;
    try {
      const { ok, status, corpo } = await this.#chamar(urlMonitor(alvo), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(opcoes ?? {}),
      });
      if (geracao !== this.#geracao) return { ok: false, erro: 'Operação cancelada.' };
      if (!ok) {
        return { ok: false, erro: corpo.erro ?? `Falha ao ativar monitor (${status}).` };
      }
      this.#aplicarEstado(alvo, corpo);
      if (this.modo === 'ao-vivo') {
        await this.listarOrigem(alvo);
      }
      return { ok: true };
    } catch (erro) {
      return { ok: false, erro: mensagemErro(erro) };
    }
  }

  async atualizar(
    patch: { pausado?: boolean; seguirSlideEditado?: boolean; recompilar?: boolean },
  ): Promise<ResultadoAcaoMonitor> {
    const alvo = this.nomeProjeto.trim();
    if (!alvo) return { ok: false, erro: 'Nenhum projeto ativo.' };
    try {
      const { ok, status, corpo } = await this.#chamar(urlMonitor(alvo), {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!ok) {
        return { ok: false, erro: corpo.erro ?? `Falha ao atualizar monitor (${status}).` };
      }
      if (this.nomeProjeto === alvo) {
        this.#aplicarEstado(alvo, corpo);
      }
      return { ok: true };
    } catch (erro) {
      return { ok: false, erro: mensagemErro(erro) };
    }
  }

  async converterParaEditavel(): Promise<ResultadoAcaoMonitor> {
    const alvo = this.nomeProjeto.trim();
    if (!alvo) return { ok: false, erro: 'Nenhum projeto ativo.' };
    try {
      const { ok, status, corpo } = await this.#chamar(`${urlMonitor(alvo)}/converter`, { method: 'POST' });
      if (!ok) {
        return { ok: false, erro: corpo.erro ?? `Falha ao converter projeto (${status}).` };
      }
      if (this.nomeProjeto === alvo) {
        this.#aplicarEstado(alvo, {
          modo: 'convertido',
          estado: 'convertido',
          pausado: false,
          diagnosticos: [],
          ...corpo,
        });
        this.arquivosOrigem = [];
        this.ultimoArquivoAlterado = null;
      }
      return { ok: true };
    } catch (erro) {
      return { ok: false, erro: mensagemErro(erro) };
    }
  }

  async listarOrigem(nome?: string): Promise<ArquivoOrigemResumo[]> {
    const alvo = (nome ?? this.nomeProjeto).trim();
    if (!alvo) return [];
    try {
      const resposta = await fetch(urlOrigemLista(alvo));
      if (!resposta.ok) return [];
      const corpo = await resposta.json() as { arquivos?: ArquivoOrigemResumo[] } | ArquivoOrigemResumo[];
      const lista = Array.isArray(corpo) ? corpo : (Array.isArray(corpo.arquivos) ? corpo.arquivos : []);
      if (this.nomeProjeto === alvo || !this.nomeProjeto) {
        this.arquivosOrigem = lista;
      }
      return lista;
    } catch {
      return [];
    }
  }

  urlArquivoBruto(caminhoRel: string): string {
    const alvo = this.nomeProjeto.trim();
    if (!alvo || !caminhoRel) return '';
    return `${urlOrigemArquivo(alvo, caminhoRel)}?raw=1`;
  }

  async lerArquivo(caminhoRel: string): Promise<ResultadoLeituraOrigem> {
    const alvo = this.nomeProjeto.trim();
    if (!alvo) return { ok: false, erro: 'Nenhum projeto ativo.' };
    try {
      const resposta = await fetch(urlOrigemArquivo(alvo, caminhoRel));
      const contentType = resposta.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        const corpo = await resposta.json().catch(() => ({})) as {
          caminho?: string;
          conteudo?: string;
          revisao?: string | null;
          erro?: string;
        };
        if (!resposta.ok || typeof corpo.conteudo !== 'string') {
          return { ok: false, erro: corpo.erro ?? `Falha ao ler "${caminhoRel}" (${resposta.status}).` };
        }
        return {
          ok: true,
          caminho: corpo.caminho ?? caminhoRel,
          conteudo: corpo.conteudo,
          revisao: typeof corpo.revisao === 'string' ? corpo.revisao : null,
        };
      }
      const texto = await resposta.text();
      if (!resposta.ok) {
        return { ok: false, erro: texto || `Falha ao ler "${caminhoRel}" (${resposta.status}).` };
      }
      return { ok: true, caminho: caminhoRel, conteudo: texto, revisao: null };
    } catch (erro) {
      return { ok: false, erro: mensagemErro(erro) };
    }
  }

  async salvarArquivo(
    caminhoRel: string,
    conteudo: string,
    revisao?: string | null,
  ): Promise<ResultadoSalvamentoOrigem> {
    const alvo = this.nomeProjeto.trim();
    if (!alvo) return { ok: false, erro: 'Nenhum projeto ativo.' };
    try {
      const resposta = await fetch(urlOrigemArquivo(alvo, caminhoRel), {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ conteudo, revisao: revisao ?? null }),
      });
      const corpo = await resposta.json().catch(() => ({})) as { revisao?: string | null; erro?: string };
      if (!resposta.ok) {
        return {
          ok: false,
          conflito: resposta.status === 409,
          erro: corpo.erro ?? `Falha ao salvar "${caminhoRel}" (${resposta.status}).`,
        };
      }
      return {
        ok: true,
        revisao: typeof corpo.revisao === 'string' ? corpo.revisao : null,
      };
    } catch (erro) {
      return { ok: false, erro: mensagemErro(erro) };
    }
  }

  receberEventoWs(msg: Record<string, unknown>) {
    if (typeof msg.nome === 'string' && this.nomeProjeto && msg.nome !== this.nomeProjeto) return;
    const tipo = msg.type;
    if (tipo === 'source:status') {
      const nome = typeof msg.nome === 'string' ? msg.nome : this.nomeProjeto;
      const payload = (typeof msg.status === 'object' && msg.status !== null
        ? msg.status
        : msg) as Partial<EstadoMonitorFonte>;
      this.#aplicarEstado(nome, payload);
      if (this.modo === 'ao-vivo' && this.arquivosOrigem.length === 0 && nome) {
        void this.listarOrigem(nome);
      }
      return;
    }
    if (tipo === 'source:diagnostics') {
      if (Array.isArray(msg.diagnosticos)) {
        this.diagnosticos = msg.diagnosticos as DiagnosticoFonte[];
      }
      if (isEstadoValido(msg.estado)) {
        this.estado = msg.estado;
      }
      return;
    }
    if (tipo === 'source:focus') {
      if (this.seguirSlideEditado && typeof msg.slideIndex === 'number' && Number.isInteger(msg.slideIndex)) {
        const total = editor.slides.length;
        if (total > 0) {
          const indice = Math.max(0, Math.min(msg.slideIndex, total - 1));
          editor.selectSlide(indice);
        }
      }
      return;
    }
    if (tipo === 'source:file-changed') {
      const caminho = typeof msg.caminho === 'string'
        ? msg.caminho
        : (typeof msg.arquivo === 'string' ? msg.arquivo : '');
      if (caminho) {
        this.ultimoArquivoAlterado = { caminho, token: ++this.#tokenArquivo };
        if (this.nomeProjeto && !this.arquivosOrigem.some(a => a.caminho === caminho)) {
          void this.listarOrigem(this.nomeProjeto);
        }
      } else if (this.nomeProjeto) {
        void this.listarOrigem(this.nomeProjeto);
      }
    }
  }

  limpar() {
    this.#geracao++;
    this.#resetarCampos();
    this.nomeProjeto = '';
  }

  #resetarCampos() {
    this.modo = 'nenhum';
    this.estado = 'inativo';
    this.pausado = false;
    this.formato = null;
    this.principal = '';
    this.caminhoOrigem = '';
    this.seguirSlideEditado = true;
    this.ultimaAtualizacaoEm = '';
    this.dependencias = [];
    this.diagnosticos = [];
    this.arquivosOrigem = [];
    this.ultimoArquivoAlterado = null;
  }
}

export const monitorFonte = new MonitorFonte();
