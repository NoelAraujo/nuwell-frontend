/**
 * O estado do assistente de IA local (nuwell-harness). Mora FORA da janela: fechar
 * a janela não cancela a execução, e o botão do cabeçalho continua sabendo dela.
 * Só existe no dev, porque o caminho `/harness/api` é um proxy do Vite.
 * Sem o harness, nada aqui roda até a pessoa abrir a janela.
 */
import { SvelteMap } from 'svelte/reactivity';
import { armazenamentoDeSessao, armazenamentoLocal } from '../windows/armazenamento';
import { editor } from '../state/editor.svelte';
import { janela } from '../windows/janelas.svelte';
import { apresentacaoAberta, aplicarMudancas, Edicao, prepararEdicao } from './aplicar';
import { montarPedido, OPCOES_PADRAO, type Opcoes } from './opcoes';

export type SecaoDoAssistente = 'pedido' | 'conteudo' | 'blocos' | 'aparencia' | 'modelo' | 'andamento';
export type Conexao = 'verificando' | 'sem-harness' | 'sem-ollama' | 'sem-modelo' | 'pronto';
export interface Modelo { nome: string; tamanho?: number; ferramentas: boolean; pensa: boolean }
export interface ResumoDaAula {
  titulo?: string;
  slides: { id: string; categoria?: string; blocos: { id: string; tipo: string; rotulo?: string }[] }[];
}
interface Estado {
  ollama: { ok: boolean; url: string; versao: string | null; erro: string | null };
  modelos: Modelo[];
  execucao: { id: string; estado: string } | null;
  aula: ResumoDaAula;
  fila?: { simultaneas: number; rodando: number; esperando: number };
}
export type Passo =
  | { tipo: 'pensando'; texto: string }
  | { tipo: 'resposta'; texto: string }
  | { tipo: 'ferramenta'; nome: string; args: string; pronta: boolean; ok: boolean; retorno: string };
export type Atividade =
  | { tipo: 'carregando' | 'pensando' | 'respondendo' | 'aguardando' | 'esperando' }
  | { tipo: 'ferramenta'; nome: string }
  | { tipo: 'fila'; posicao: number };
export interface Execucao {
  id: string;
  seq: number;
  fim: 'concluido' | 'cancelado' | 'erro' | 'limite' | 'reiniciado' | null;
  mensagem: string;
  pedido: string;
  modelo: string;
  passos: Passo[];
  atividade: Atividade;
  inicio: number;
  ultimo: number;
  duracao: number;
  caiu: boolean;
  cancelando: boolean;
  falhaAoCancelar: boolean;
}

export class ErroDoHarness extends Error {
  status: number;
  constructor(mensagem: string, status: number) {
    super(mensagem);
    this.status = status;
  }
}

const BASE = '/harness/api';
const CHAVE_AJUSTES = 'nuwell:assistente:ajustes';
const CHAVE_OPCOES = 'nuwell:assistente:opcoes';
const CHAVE_HISTORICO = 'nuwell:assistente:historico';
const CHAVE_RODANDO = 'nuwell:assistente:rodando';
/** Usado quando está instalado e a pessoa ainda não escolheu outro. */
const MODELO_PREFERIDO = 'qwen3:8b';

export async function chamarHarness<T>(caminho: string, corpo?: unknown): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(BASE + caminho, {
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
      ...(corpo !== undefined && {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corpo),
      }),
    });
  } catch {
    throw new ErroDoHarness('', 0);
  }
  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok || !dados) {
    // Sem a frase do harness, quem respondeu foi o proxy: o harness está desligado.
    throw new ErroDoHarness(dados?.erro ?? '', dados?.erro ? resposta.status : 0);
  }
  return dados as T;
}

interface Ajustes { modelo: string; pensar: boolean; temperatura: string; contexto: string; voltas: string }
const PADRAO: Ajustes = { modelo: '', pensar: true, temperatura: '0.5', contexto: '8192', voltas: '' };

function lerAjustes(): Ajustes {
  const ajustes = { ...PADRAO };
  try {
    const lido = JSON.parse(armazenamentoLocal().ler(CHAVE_AJUSTES) ?? '{}') as Record<string, unknown>;
    for (const chave of ['modelo', 'temperatura', 'contexto', 'voltas'] as const) {
      const valor = lido[chave];
      if (typeof valor === 'string') ajustes[chave] = valor;
    }
    if (typeof lido.pensar === 'boolean') ajustes.pensar = lido.pensar;
  } catch {
    /* preferência ilegível: valem os padrões */
  }
  return ajustes;
}

function lerJson(chave: string): unknown {
  try {
    return JSON.parse(armazenamentoLocal().ler(chave) ?? 'null');
  } catch {
    return null;
  }
}

/** Só aceita do armazenamento os campos conhecidos e com o tipo certo. */
function lerOpcoes(): Opcoes {
  const lido = (lerJson(CHAVE_OPCOES) ?? {}) as Record<string, unknown>;
  const opcoes = { ...OPCOES_PADRAO } as unknown as Record<string, unknown>;
  for (const [chave, padrao] of Object.entries(OPCOES_PADRAO)) {
    const valor = lido[chave];
    if (Array.isArray(padrao)) opcoes[chave] = Array.isArray(valor) ? valor.filter((v) => typeof v === 'string') : [];
    else if (typeof valor === typeof padrao) opcoes[chave] = valor;
  }
  return opcoes as unknown as Opcoes;
}

function lerHistorico(): string[] {
  const lido = lerJson(CHAVE_HISTORICO);
  return Array.isArray(lido) ? lido.filter((v): v is string => typeof v === 'string').slice(0, 10) : [];
}

/** O andamento de UMA apresentação. Cada uma tem a sua execução e a sua conexão. */
class Sessao {
  execucao = $state<Execucao | null>(null);
  /** A barra de andamento sobre o editor foi fechada pela pessoa. */
  barraFechada = $state(false);
  /** A execução mudou a apresentação (há o que desfazer com Ctrl+Z). */
  mudou = $state(false);
  falhaAoAplicar = $state('');
  readonly edicao: Edicao;
  fila: Promise<void> = Promise.resolve();
  fonte: EventSource | null = null;
  religar: ReturnType<typeof setTimeout> | undefined;
  falhas = 0;

  constructor(readonly id: string) {
    this.edicao = new Edicao(id);
  }

  get rodando(): boolean {
    return !!this.execucao && !this.execucao.fim;
  }
}

class Assistente {
  readonly memoria = janela<{ secao: SecaoDoAssistente }>('assistente-ia', {
    largura: 1040,
    altura: 680,
    minLargura: 760,
    minAltura: 480,
    modal: true,
    lembrarVisao: true,
  });
  estado = $state.raw<Estado | null>(null);
  verificado = $state(false);
  readonly sessoes = new SvelteMap<string, Sessao>();
  ajustes = $state<Ajustes>(lerAjustes());
  pedido = $state('');
  opcoes = $state<Opcoes>(lerOpcoes());
  historico = $state.raw<string[]>(lerHistorico());
  enviando = $state(false);
  #temporizador: ReturnType<typeof setTimeout> | undefined;
  #consultando = false;
  constructor() {
    // Depois de um F5 no meio de uma execução, o botão volta a acompanhá-la.
    if (armazenamentoDeSessao().ler(CHAVE_RODANDO)) queueMicrotask(() => void this.consultar());
  }

  /** A sessão da apresentação na tela. Só lê: quem cria é o envio ou a retomada. */
  get atual(): Sessao | undefined {
    return this.sessoes.get(apresentacaoAberta());
  }
  get execucao(): Execucao | null {
    return this.atual?.execucao ?? null;
  }
  /** Há execução (ou espera) na apresentação aberta. */
  get rodando(): boolean {
    return this.atual?.rodando ?? false;
  }
  get algumaRodando(): boolean {
    return [...this.sessoes.values()].some((s) => s.rodando);
  }
  /** As outras apresentações com pedido em andamento ou na fila. */
  get outras(): string[] {
    const aberta = apresentacaoAberta();
    return [...this.sessoes.values()].filter((s) => s.rodando && s.id !== aberta).map((s) => s.id);
  }
  get mudou(): boolean {
    return this.atual?.mudou ?? false;
  }
  get falhaAoAplicar(): string {
    return this.atual?.falhaAoAplicar ?? '';
  }
  get barraFechada(): boolean {
    return this.atual?.barraFechada ?? false;
  }
  set barraFechada(fechada: boolean) {
    if (this.atual) this.atual.barraFechada = fechada;
  }

  #sessao(id: string): Sessao {
    let sessao = this.sessoes.get(id);
    if (!sessao) this.sessoes.set(id, (sessao = new Sessao(id)));
    return sessao;
  }

  /** A pessoa trocou de apresentação: aplica o que ficou pendente e volta a acompanhar. */
  aoTrocarDeApresentacao() {
    const aberta = apresentacaoAberta();
    // O histórico de desfazer é o da apresentação aberta; nas outras, o passo recomeça.
    for (const sessao of this.sessoes.values()) if (sessao.id !== aberta) sessao.edicao.passoAberto = false;
    const sessao = this.sessoes.get(aberta);
    if (sessao) this.#aplicar(sessao);
    if (this.memoria.aberta || this.algumaRodando) void this.consultar();
  }

  get conexao(): Conexao {
    if (!this.estado) return this.verificado ? 'sem-harness' : 'verificando';
    if (!this.estado.ollama.ok) return 'sem-ollama';
    return this.estado.modelos.some((m) => m.ferramentas) ? 'pronto' : 'sem-modelo';
  }

  /** O modelo que o `<select>` mostra: o escolhido antes, o preferido, ou o primeiro que usa ferramentas. */
  get modelo(): Modelo | undefined {
    const usaveis = this.estado?.modelos.filter((m) => m.ferramentas) ?? [];
    return (
      usaveis.find((m) => m.nome === this.ajustes.modelo) ??
      usaveis.find((m) => m.nome === MODELO_PREFERIDO) ??
      usaveis[0]
    );
  }

  gravarAjustes() {
    armazenamentoLocal().gravar(CHAVE_AJUSTES, JSON.stringify($state.snapshot(this.ajustes)));
  }

  gravarOpcoes() {
    armazenamentoLocal().gravar(CHAVE_OPCOES, JSON.stringify($state.snapshot(this.opcoes)));
  }

  /** O pedido como o modelo vai recebê-lo, já com as preferências. */
  get pedidoCompleto(): string {
    return montarPedido(this.pedido, this.opcoes, {
      titulo: editor.title,
      slide: editor.active + 1,
      total: editor.slides.length,
    });
  }

  /** Consulta o estado e se reagenda enquanto a janela está aberta ou há execução. */
  async consultar(): Promise<void> {
    if (this.#consultando) return;
    this.#consultando = true;
    clearTimeout(this.#temporizador);
    try {
      const aberta = apresentacaoAberta();
      const estado = await chamarHarness<Estado>(`/estado?sessao=${encodeURIComponent(aberta)}`);
      if (!estado.ollama || !Array.isArray(estado.modelos)) throw new ErroDoHarness('', 0);
      this.estado = estado;
      const remota = estado.execucao;
      const sessao = this.sessoes.get(aberta);
      // Retoma depois de um F5, ou quando a execução começou em outra aba.
      if (remota && (remota.estado === 'rodando' || remota.estado === 'na-fila') && (sessao?.execucao?.id !== remota.id || !!sessao.execucao.fim)) {
        const nova = this.#sessao(aberta);
        nova.edicao.esquecer(); // este editor não começou a execução: não há onde aplicar
        this.#acompanhar(nova, remota.id);
      } else if (!this.algumaRodando) armazenamentoDeSessao().remover(CHAVE_RODANDO);
    } catch {
      this.estado = null;
    }
    this.verificado = true;
    this.#consultando = false;
    if (this.memoria.aberta || this.algumaRodando)
      this.#temporizador = setTimeout(() => void this.consultar(), this.conexao === 'pronto' ? 10000 : 4000);
  }

  async enviar(): Promise<void> {
    const modelo = this.modelo;
    const pedido = this.pedidoCompleto;
    if (!modelo || !this.pedido.trim() || this.enviando || this.rodando) return;
    const corpo: Record<string, unknown> = {
      pedido,
      modelo: modelo.nome,
      pensar: modelo.pensa && this.ajustes.pensar,
    };
    for (const [campo, valor] of [
      ['temperatura', this.ajustes.temperatura],
      ['contexto', this.ajustes.contexto],
      ['max_voltas', this.ajustes.voltas],
    ] as const)
      if (valor.trim() !== '') corpo[campo] = Number(valor);
    this.enviando = true;
    try {
      const sessao = this.#sessao(apresentacaoAberta());
      sessao.falhaAoAplicar = '';
      await prepararEdicao(sessao.edicao, chamarHarness, this.opcoes);
      const { id } = await chamarHarness<{ id: string }>('/execucoes', { ...corpo, sessao: sessao.id });
      this.#acompanhar(sessao, id);
      sessao.barraFechada = false;
      sessao.mudou = sessao.edicao.passoAberto;
      const curto = this.pedido.trim();
      this.historico = [curto, ...this.historico.filter((h) => h !== curto)].slice(0, 10);
      armazenamentoLocal().gravar(CHAVE_HISTORICO, JSON.stringify(this.historico));
      void this.consultar();
    } catch (erro) {
      // 409: já há uma execução (outra aba). Passa a acompanhá-la; o pedido fica no campo.
      void this.consultar();
      throw erro;
    } finally {
      this.enviando = false;
    }
  }

  async cancelar(): Promise<void> {
    const execucao = this.execucao;
    if (!execucao || execucao.fim) return;
    execucao.cancelando = true;
    execucao.falhaAoCancelar = false;
    try {
      await chamarHarness(`/execucoes/${encodeURIComponent(execucao.id)}/cancelar`, {});
    } catch {
      if (execucao.fim) return;
      execucao.cancelando = false;
      execucao.falhaAoCancelar = true;
    }
  }

  /** Uma aplicação por vez, na ordem em que o assistente mudou a apresentação. */
  #aplicar(sessao: Sessao) {
    sessao.fila = sessao.fila.then(async () => {
      try {
        await aplicarMudancas(sessao.edicao, chamarHarness);
        if (sessao.edicao.passoAberto) sessao.mudou = true;
      } catch (erro) {
        sessao.falhaAoAplicar = (erro as Error).message || 'Não foi possível aplicar a mudança no editor.';
      }
    });
  }

  desfazer() {
    const sessao = this.atual;
    if (!sessao) return;
    editor.desfazer();
    sessao.mudou = false;
    sessao.edicao.esquecer(); // nada de reaplicar o que a pessoa acabou de desfazer
  }

  #acompanhar(sessao: Sessao, id: string) {
    sessao.fonte?.close();
    clearTimeout(sessao.religar);
    sessao.falhas = 0;
    sessao.execucao = {
      id, seq: 0, fim: null, mensagem: '', pedido: '', modelo: '', passos: [],
      atividade: { tipo: 'esperando' }, inicio: Date.now(), ultimo: Date.now(), duracao: 0,
      caiu: false, cancelando: false, falhaAoCancelar: false,
    };
    armazenamentoDeSessao().gravar(CHAVE_RODANDO, id);
    this.#conectar(sessao, id);
  }

  #conectar(sessao: Sessao, id: string) {
    const execucao = sessao.execucao;
    if (!execucao || execucao.id !== id) return;
    const fonte = new EventSource(`${BASE}/execucoes/${encodeURIComponent(id)}/eventos?desde=${execucao.seq + 1}`);
    sessao.fonte = fonte;
    fonte.onmessage = (mensagem) => {
      if (sessao.execucao?.id !== id || sessao.execucao.fim) return;
      try {
        this.#tratar(sessao, sessao.execucao, JSON.parse(mensagem.data));
      } catch {
        /* evento ilegível: os próximos continuam valendo */
      }
    };
    // A reconexão automática do EventSource reenviaria tudo, por isso é feita aqui com `?desde=`.
    fonte.onerror = () => {
      fonte.close();
      if (sessao.execucao?.id !== id || sessao.execucao.fim) return;
      sessao.execucao.caiu = true;
      this.#religarDepois(sessao, id);
    };
  }

  #religarDepois(sessao: Sessao, id: string) {
    sessao.religar = setTimeout(() => void this.#reconectar(sessao, id), Math.min(1000 * 2 ** sessao.falhas++, 8000));
  }

  async #reconectar(sessao: Sessao, id: string) {
    let estado: Estado | null = null;
    try {
      estado = await chamarHarness<Estado>(`/estado?sessao=${encodeURIComponent(sessao.id)}`);
    } catch {
      /* ainda fora do ar */
    }
    if (sessao.execucao?.id !== id || sessao.execucao.fim) return;
    if (!estado) return this.#religarDepois(sessao, id);
    if (estado.execucao?.id !== id) return this.#encerrar(sessao, sessao.execucao, 'reiniciado', '');
    this.#conectar(sessao, id);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- o formato de cada evento está no CONTRATO.md do harness.
  #tratar(sessao: Sessao, execucao: Execucao, evento: any) {
    if (typeof evento.seq === 'number') {
      if (evento.seq <= execucao.seq) return;
      execucao.seq = evento.seq;
    }
    sessao.falhas = 0;
    execucao.caiu = false;
    execucao.ultimo = Date.now();
    if (typeof evento.t === 'number') execucao.inicio = Math.min(execucao.inicio, Date.now() - evento.t * 1000);
    const ultimo = execucao.passos.at(-1);
    switch (evento.tipo) {
      case 'fila':
        execucao.atividade = { tipo: 'fila', posicao: Number(evento.posicao) };
        break;
      case 'inicio':
        execucao.pedido = String(evento.pedido ?? '');
        execucao.modelo = String(evento.modelo ?? '');
        execucao.atividade = { tipo: 'carregando' };
        break;
      case 'pensando':
      case 'resposta':
        if (ultimo && ultimo.tipo !== 'ferramenta' && ultimo.tipo === evento.tipo) ultimo.texto += String(evento.texto ?? '');
        else execucao.passos.push({ tipo: evento.tipo as 'pensando' | 'resposta', texto: String(evento.texto ?? '') });
        execucao.atividade = { tipo: evento.tipo === 'pensando' ? 'pensando' : 'respondendo' };
        break;
      case 'ferramenta':
        execucao.passos.push({
          tipo: 'ferramenta', nome: String(evento.nome), args: JSON.stringify(evento.args, null, 2),
          pronta: false, ok: false, retorno: '',
        });
        execucao.atividade = { tipo: 'ferramenta', nome: String(evento.nome) };
        break;
      case 'resultado': {
        const chamada = execucao.passos.find(
          (p) => p.tipo === 'ferramenta' && !p.pronta && p.nome === evento.nome,
        );
        if (chamada?.tipo === 'ferramenta') {
          chamada.pronta = true;
          chamada.ok = !!evento.ok;
          chamada.retorno = String(evento.texto ?? '');
        }
        execucao.atividade = { tipo: 'aguardando' };
        break;
      }
      case 'aula':
        this.#aplicar(sessao);
        break;
      case 'fim':
        this.#encerrar(sessao, execucao, evento.estado, String(evento.mensagem ?? ''), evento.t);
        break;
    }
  }

  #encerrar(sessao: Sessao, execucao: Execucao, fim: NonNullable<Execucao['fim']>, mensagem: string, t?: number) {
    execucao.fim = fim;
    execucao.mensagem = mensagem;
    execucao.duracao = typeof t === 'number' ? t : (Date.now() - execucao.inicio) / 1000;
    sessao.fonte?.close();
    clearTimeout(sessao.religar);
    if (!this.algumaRodando) armazenamentoDeSessao().remover(CHAVE_RODANDO);
    this.#aplicar(sessao);
    void this.consultar();
  }
}

export const assistente = /* @__PURE__ */ new Assistente();
