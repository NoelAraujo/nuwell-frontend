/**
 * O estado do assistente de IA local (nuwell-harness). Mora FORA da janela: fechar
 * a janela não cancela a execução, e o botão do cabeçalho continua sabendo dela.
 * Só existe no dev, porque o caminho `/harness/api` é um proxy do Vite.
 * Sem o harness, nada aqui roda até a pessoa abrir a janela.
 */
import { SvelteMap } from 'svelte/reactivity';
import { armazenamentoDeSessao, armazenamentoLocal } from '../windows/armazenamento';
import { aplicarPreferencia } from './preferencias';
import { paraNDJSON } from '../deck/ndjson';
import { idioma } from '../state/idioma.svelte';
import { editor } from '../state/editor.svelte';
import { janela } from '../windows/janelas.svelte';
import { apresentacaoAberta, aplicarMudancas, Edicao, prepararEdicao } from './aplicar';
import { montarPedido, OPCOES_PADRAO, type Opcoes, LIMITE_DO_PEDIDO } from './opcoes';
import { lerTermometro } from './termometro';
import {
  compactarConferencia,
  conferir,
  extrair,
  instantaneo,
  lerConferenciaSalva,
  type Conferencia,
} from './conferenciaSympy';

export type Provedor = 'local' | 'strata' | 'openrouter' | 'deepseek';
export type Etapa = 'entendendo' | 'lendo' | 'preparando' | 'aplicando' | 'conferindo';
export type SituacaoDoSlide = 'analisando' | 'alterado' | 'igual' | 'falhou';
export interface Destino { provedor: Provedor; porta: number; chaves: Record<Exclude<Provedor, 'local' | 'strata'>, boolean> }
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
  etapa: Etapa | null;
  tokens: number;
  /** Só no modo "em todos os slides": a situação de cada um, na ordem. */
  slides: (SituacaoDoSlide | null)[];
  slide: number;
  /** O texto que a pessoa digitou. */
  pergunta: string;
  /** Uma por slide: no modo "em todos os slides" pode haver várias. */
  propostas: Proposta[];
  /** É uma conversa: a tela não mostra o acompanhamento de uma edição. */
  dialogo: boolean;
}

export interface Mudanca { bloco: string; campo: string; indice: number | null; antes: string; depois: string }
/** O que o harness sugere e só grava depois que a pessoa aprova. */
export interface Proposta { slide: number; mudancas: Mudanca[] }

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
const CHAVE_CONVERSAS = 'nuwell:assistente:conversas';
const MAX_CONVERSAS = 15;
const MAX_FALAS = 40;
const MAX_TEXTO = 1500;
const MAX_PROJETOS = 20;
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

interface Ajustes { modelo: string; pensar: boolean; temperatura: string; contexto: string; voltas: string; aplicarAutomatico: boolean }
const PADRAO: Ajustes = { modelo: '', pensar: true, temperatura: '0.5', contexto: '8192', voltas: '', aplicarAutomatico: true };

function lerAjustes(): Ajustes {
  const ajustes = { ...PADRAO };
  const lido = (lerJson(CHAVE_AJUSTES) ?? {}) as Record<string, unknown>;
  for (const chave of ['modelo', 'temperatura', 'contexto', 'voltas'] as const) {
    const valor = lido[chave];
    if (typeof valor === 'string') ajustes[chave] = valor;
  }
  if (typeof lido.pensar === 'boolean') ajustes.pensar = lido.pensar;
  if (typeof lido.aplicarAutomatico === 'boolean') ajustes.aplicarAutomatico = lido.aplicarAutomatico;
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

/** Só o texto do que foi dito, mais o resultado local da conferência. */
export interface FalaGuardada {
  p: string;
  r: string;
  id?: number;
  c?: Conferencia;
}
export interface Conversa {
  id: string;
  data: number;
  falas: FalaGuardada[];
}
interface Guardadas {
  /** Vazio: a pessoa abriu uma conversa nova e ainda não falou nada. */
  atual: string;
  lista: Conversa[];
}
function lerConversas(): Record<string, Guardadas> {
  const lido = lerJson(CHAVE_CONVERSAS);
  if (!lido || typeof lido !== 'object') return {};
  return Object.fromEntries(
    Object.entries(lido as Record<string, Partial<Guardadas> | null>).flatMap(([projeto, g]) => {
      if (!g || !Array.isArray(g.lista)) return [];
      const lista = g.lista
        .filter((c) => typeof c?.id === 'string' && typeof c?.data === 'number' && Array.isArray(c?.falas))
        .map((c) => {
          const falas: FalaGuardada[] = [];
          for (const bruta of c.falas as unknown[]) {
            if (!bruta || typeof bruta !== 'object') continue;
            const f = bruta as Partial<FalaGuardada>;
            if (typeof f.p !== 'string' || typeof f.r !== 'string') continue;
            const id = typeof f.id === 'number' && Number.isInteger(f.id) && f.id > 0 ? f.id : undefined;
            const conferencia = lerConferenciaSalva(f.c);
            falas.push({ p: f.p, r: f.r, ...(id !== undefined ? { id } : {}), ...(conferencia ? { c: conferencia } : {}) });
          }
          return { id: c.id, data: c.data, falas };
        })
        .filter((c) => c.falas.length);
      return [[projeto, { atual: typeof g.atual === 'string' ? g.atual : '', lista }]];
    }),
  );
}

/** A resposta de um turno em texto puro. */
function respostaDe({ execucao, fala }: Turno): string {
  if (!execucao) return fala;
  const texto = execucao.passos.flatMap((p) => (p.tipo === 'resposta' ? [p.texto] : [])).join('');
  const propostos = execucao.propostas.flatMap((p) => p.mudancas.map((m) => m.depois));
  return [texto || execucao.mensagem, ...propostos].filter(Boolean).join('\n');
}

export interface Turno {
  id: number;
  pergunta: string;
  execucao: Execucao | null;
  /** Resposta dada pela própria tela, sem o modelo (desfazer, aplicar). */
  fala: string;
  /** Este turno deixou um passo de desfazer no editor. */
  mudou: boolean;
  /** Veio de uma conversa guardada: só o texto, sem desfazer nem aplicar. */
  guardado?: boolean;
  /** Resultado da conferência algébrica local, exibido e restaurado com o turno. */
  conferencia?: Conferencia;
}

/** O andamento de UMA apresentação. Cada uma tem a sua execução e a sua conexão. */
class Sessao {
  execucao = $state<Execucao | null>(null);
  /** A barra de andamento sobre o editor foi fechada pela pessoa. */
  barraFechada = $state(false);
  /** A execução mudou a apresentação (há o que desfazer com Ctrl+Z). */
  mudou = $state(false);
  falhaAoAplicar = $state('');
  /** A conversa desta apresentação: cada fala da pessoa e o que o assistente fez com ela. */
  turnos = $state<Turno[]>([]);
  /** A identidade desta conversa no que fica guardado. */
  conversa: string = crypto.randomUUID();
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

const semAcento = (texto: string) => texto.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '');

/** O que o harness recebe da conversa: o que foi pedido e o que foi respondido ou feito. */
function historicoDe(turnos: readonly Turno[]) {
  return turnos
    .filter((t) => t.execucao || t.guardado)
    .map((t) => ({ pergunta: t.pergunta, resposta: respostaDe(t) }))
    .slice(-4);
}

/** O conteúdo do arquivo em base64, como o harness recebe. */
function emBase64(arquivo: File): Promise<string> {
  return new Promise((pronto, falhou) => {
    const leitor = new FileReader();
    leitor.onload = () => pronto(String(leitor.result).split(',')[1] ?? '');
    leitor.onerror = () => falhou(new Error('Não foi possível ler o arquivo.'));
    leitor.readAsDataURL(arquivo);
  });
}

class Assistente {
  exportar?: (formato: 'html' | 'pdf') => Promise<boolean>;
  /** PDF de uma aula a converter em slides; vai junto do próximo envio. */
  pdf = $state.raw<File | null>(null);
  /** `fiel` repete a montagem do professor; `melhorado` reorganiza o slide; `guiada` reescreve a aula, um passo por clique. */
  modoPdf = $state<'fiel' | 'melhorado' | 'guiada'>('fiel');
  /** Flutua sobre o editor, sem bloquear: a pessoa vê o slide mudar. */
  readonly memoria = janela<{ opcoes: boolean }>('assistente-ia-flutuante', {
    largura: 440,
    altura: 660,
    minLargura: 360,
    minAltura: 420,
    modal: false,
    lembrarVisao: true,
  });
  aplicando = $state(false);
  destino = $state.raw<Destino | null>(null);
  estado = $state.raw<Estado | null>(null);
  verificado = $state(false);
  readonly sessoes = new SvelteMap<string, Sessao>();
  ajustes = $state<Ajustes>(lerAjustes());
  pedido = $state('');
  opcoes = $state<Opcoes>(lerOpcoes());
  #guardadas = $state.raw<Record<string, Guardadas>>(lerConversas());
  #antesDaConferencia = new WeakMap<Execucao, Map<string, string> | null>();
  #conferenciaIniciada = new WeakSet<Execucao>();
  enviando = $state(false);
  #turno = 0;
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
  get turnos(): Turno[] {
    return this.atual?.turnos ?? [];
  }
  /** A mudança mais recente que ainda dá para desfazer. */
  get ultimaMudanca(): Turno | undefined {
    return [...this.turnos].reverse().find((t) => t.mudou);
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
    if (!sessao) {
      sessao = new Sessao(id);
      const guardadas = this.#guardadas[id];
      const atual = guardadas?.lista.find((c) => c.id === guardadas.atual);
      if (atual) this.#mostrar(sessao, atual);
      this.sessoes.set(id, sessao);
    }
    return sessao;
  }

  /** As conversas guardadas da apresentação aberta, da mais recente para a mais antiga. */
  get conversas(): Conversa[] {
    return this.#guardadas[apresentacaoAberta()]?.lista ?? [];
  }
  get conversaAtual(): string {
    return this.atual?.conversa ?? '';
  }

  #mostrar(sessao: Sessao, conversa: Conversa) {
    sessao.conversa = conversa.id;
    const usados: number[] = [];
    sessao.turnos = conversa.falas.map((f) => {
      let id = f.id && f.id > 0 && !usados.includes(f.id) ? f.id : 0;
      if (!id) id = ++this.#turno;
      if (id > this.#turno) this.#turno = id;
      usados.push(id);
      return {
        id,
        pergunta: f.p,
        execucao: null,
        fala: f.r,
        mudou: false,
        guardado: true,
        ...(f.c ? { conferencia: f.c } : {}),
      };
    });
  }

  #gravarConversas(projeto: string, guardadas: Guardadas) {
    // O projeto usado por último vai para o fim; os mais antigos saem primeiro.
    const { [projeto]: _antes, ...outros } = this.#guardadas;
    this.#guardadas = Object.fromEntries([...Object.entries(outros), [projeto, guardadas]].slice(-MAX_PROJETOS));
    armazenamentoLocal().gravar(CHAVE_CONVERSAS, JSON.stringify(this.#guardadas));
  }

  #guardar(sessao: Sessao) {
    if (!sessao.turnos.length) return;
    const falas: FalaGuardada[] = sessao.turnos.slice(-MAX_FALAS).map((t) => ({
      p: t.pergunta.slice(0, MAX_TEXTO),
      r: respostaDe(t).slice(0, MAX_TEXTO),
      id: t.id,
      ...(t.conferencia && t.conferencia.fase !== 'conferindo' ? { c: compactarConferencia(t.conferencia) } : {}),
    }));
    const outras = (this.#guardadas[sessao.id]?.lista ?? []).filter((c) => c.id !== sessao.conversa);
    this.#gravarConversas(sessao.id, {
      atual: sessao.conversa,
      lista: [{ id: sessao.conversa, data: Date.now(), falas }, ...outras].slice(0, MAX_CONVERSAS),
    });
  }

  /** Começa uma conversa em branco; a anterior continua na lista. */
  novaConversa() {
    const sessao = this.#sessao(apresentacaoAberta());
    if (sessao.rodando) return;
    this.#trocarDeConversa(sessao, crypto.randomUUID(), []);
    this.#gravarConversas(sessao.id, { atual: '', lista: this.conversas });
  }

  abrirConversa(id: string) {
    const sessao = this.#sessao(apresentacaoAberta());
    const conversa = this.conversas.find((c) => c.id === id);
    if (!conversa || sessao.rodando || sessao.conversa === id) return;
    this.#trocarDeConversa(sessao, id, []);
    this.#mostrar(sessao, conversa);
    this.#gravarConversas(sessao.id, { atual: id, lista: this.conversas });
  }

  apagarConversa(id: string) {
    const sessao = this.#sessao(apresentacaoAberta());
    if (sessao.conversa === id) {
      if (sessao.rodando) return;
      this.#trocarDeConversa(sessao, crypto.randomUUID(), []);
    }
    const atual = this.#guardadas[sessao.id]?.atual;
    this.#gravarConversas(sessao.id, { atual: atual === id ? '' : (atual ?? ''), lista: this.conversas.filter((c) => c.id !== id) });
  }

  #trocarDeConversa(sessao: Sessao, id: string, turnos: Turno[]) {
    sessao.conversa = id;
    sessao.turnos = turnos;
    sessao.execucao = null;
    sessao.edicao.esquecer();
    sessao.mudou = false;
    sessao.falhaAoAplicar = '';
  }

  /** A pessoa trocou de apresentação: aplica o que ficou pendente e volta a acompanhar. */
  aoTrocarDeApresentacao() {
    const aberta = apresentacaoAberta();
    // O histórico de desfazer é o da apresentação aberta; nas outras, o passo recomeça.
    for (const sessao of this.sessoes.values()) if (sessao.id !== aberta) sessao.edicao.passoAberto = false;
    // Criar a sessão já traz de volta a conversa guardada desta apresentação.
    this.#aplicar(this.#sessao(aberta));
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
      // Retoma depois de um F5, ou quando a execução começou em outra aba. Com um envio
      // em andamento, a execução remota é a dele: retomá-la aqui descartaria a edição.
      if (!this.enviando && remota && (remota.estado === 'rodando' || remota.estado === 'na-fila') && (sessao?.execucao?.id !== remota.id || !!sessao.execucao.fim)) {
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

  async carregarDestino(): Promise<void> {
    try {
      this.destino = await chamarHarness<Destino>('/conexao');
    } catch {
      this.destino = null;
    }
  }

  /** Testa e troca onde o modelo roda. A chave vai só para o harness e não é guardada aqui. */
  async conectar(corpo: { provedor: Provedor; porta?: number; chave?: string } | { esquecer: Provedor }): Promise<number> {
    const resposta = await chamarHarness<Destino & { modelos: number }>('/conexao', corpo);
    this.destino = resposta;
    await this.consultar();
    return resposta.modelos;
  }

  /** O que a tela resolve sozinha, sem o modelo. Devolve `true` se já respondeu. */
  async #semModelo(sessao: Sessao, digitado: string): Promise<boolean> {
    const f = semAcento(digitado).replace(/[.!\s]+$/, '');
    const ultimo = sessao.turnos.at(-1)?.execucao;
    const responder = (fala: string) => {
      sessao.turnos.push({ id: ++this.#turno, pergunta: digitado, execucao: null, fala, mudou: false });
      this.#guardar(sessao);
      this.pedido = '';
      return true;
    };
    const baixar = /^(?:por favor,? )?(?:exporte|exportar|baixe|baixar|salve|salvar|gere|gerar) (?:(?:a |o |os )?(?:apresentacao|aula|slides|projeto|arquivo) )?(?:(?:em|como|para|um|o) )?(pdf|html)$/.exec(f);
    if (baixar) {
      const formato = baixar[1] === 'pdf' ? 'pdf' : 'html';
      this.enviando = true;
      try {
        if (await this.exportar?.(formato)) {
          return responder(`Iniciei a exportação em ${formato.toUpperCase()}.`);
        }
        return responder('Não consegui exportar. Verifique se há slides visíveis e tente novamente.');
      } catch {
        return responder('Falha na exportação. Tente pelo menu Arquivo.');
      } finally {
        this.enviando = false;
      }
    }
    // O idioma dos menus é preferência do editor, não da apresentação: a tela troca sozinha.
    // Só uma ordem curta e que não fale do conteúdo: "uma aula sobre um programa, em inglês" é um pedido.
    const sobreConteudo = f.length > 80 || /\b(slide|aula|apresentacao|bloco|sobre|texto|conteudo)\b/.test(f);
    const lingua = !sobreConteudo && /\b(interface|editor|menus?|site|botoes|programa)\b.*\b(ingles|portugues)\b|\b(ingles|portugues)\b.*\b(interface|editor|menus?|site|botoes|programa)\b/.exec(f);
    if (lingua) {
      const ingles = (lingua[2] ?? lingua[3]) === 'ingles';
      idioma.definir(ingles ? 'en-US' : 'pt-BR');
      return responder(ingles ? 'Os menus do editor agora estão em inglês.' : 'Os menus do editor agora estão em português.');
    }
    if (/^(desfaz|desfaca|desfazer|volta|voltar|reverte)( isso| a mudanca| o que (voce|vc) fez)?$/.test(f)) {
      if (!this.ultimaMudanca) return responder('Não há nenhuma mudança minha para desfazer.');
      this.desfazer();
      return responder('Desfiz a última mudança.');
    }
    if (/^(sim|ok|pode|pode sim|pode aplicar|aplica|aplique|aplicar|manda|faz isso|faca isso)$/.test(f) && ultimo?.propostas.length) {
      const slide = ultimo.propostas[0]!.slide;
      await this.aplicarProposta();
      return responder(sessao.falhaAoAplicar || `Apliquei a proposta no slide ${slide}.`);
    }
    if (/^(pode aplicar|aplica|aplique|aplicar)$/.test(f)) return responder('Não há nenhuma proposta esperando.');
    return false;
  }

  async enviar(): Promise<void> {
    const modelo = this.modelo;
    const pdf = this.pdf;
    let digitado = this.pedido.trim() || (pdf ? `Converta em slides: ${pdf.name}` : '');
    if (!digitado || this.enviando || this.rodando) return;
    const sessao = this.#sessao(apresentacaoAberta());
    if (!pdf && (await this.#semModelo(sessao, digitado))) return;
    if (!modelo) return;
    const falado = digitado;
    const f = semAcento(digitado.replace(/["“][^"”]*["”]/g, ' '));
    // "Faça o mesmo no próximo": repete o último pedido que mudou a apresentação, no slide citado.
    // "Igual" no meio de uma frase ("um título igual ao do livro") não repete nada.
    const repetir = /\b(faca|faz|fazer|repita|repete) (o mesmo|a mesma coisa|igual)\b(?! (a|ao|aos|as|que)\b)|^((agora|e|tambem) )*(o mesmo|a mesma coisa)\b/.test(f);
    const anterior = [...sessao.turnos].reverse().find((t) => t.execucao?.passos.some((p) => p.tipo === 'ferramenta' && p.ok))?.execucao;
    // "No slide 5", "no próximo": o editor vai até lá antes, porque o assistente só mexe no slide aberto.
    const citado = /\bslide (\d+)\b/.exec(f);
    const alvo = citado
      ? Number(citado[1]) - 1
      : /\bproximo\b/.test(f) ? editor.active + 1 : /\b(slide anterior|no anterior)\b/.test(f) ? editor.active - 1 : -1;
    if (alvo >= 0 && alvo < editor.slides.length) editor.selectSlide(alvo);
    const criarSerie = /\b(?:crie|criar|gere|gerar|monte|faca) (?:\d+|doze|todos os) slides\b/.test(f);
    const todos = !pdf && !criarSerie && editor.slides.length > 1 && /\b(todos os slides|todos os outros|nos outros slides|em todos(?! os\b)|na apresentacao (toda|inteira))\b/.test(f);
    if (repetir && anterior) {
      digitado = anterior.pergunta.replace(/\b(n[oe] )?slide \d+\b/gi, '').trim();
    }
    // Em todos os slides o harness monta o contexto de cada um; vai só o pedido.
    const pedido = todos
      ? `Pedido do professor: ${digitado}`
      : montarPedido(digitado, this.opcoes, { titulo: editor.title, slide: editor.active + 1, total: editor.slides.length });
    if (pedido.length > LIMITE_DO_PEDIDO) throw new Error('O pedido e o material juntos são grandes demais.');
    const corpo: Record<string, unknown> = {
      pedido,
      modelo: modelo.nome,
      pensar: modelo.pensa && this.ajustes.pensar,
      todos,
      // O harness só escreve o Material do aluno com esta opção ligada (ou se o pedido pedir com todas as letras).
      material_aluno: this.opcoes.materialAluno,
    };
    for (const [campo, valor] of [
      ['temperatura', this.ajustes.temperatura],
      ['contexto', this.ajustes.contexto],
      ['max_voltas', this.ajustes.voltas],
    ] as const)
      if (valor.trim() !== '') corpo[campo] = Number(valor);
    this.enviando = true;
    try {
      sessao.falhaAoAplicar = '';
      await prepararEdicao(sessao.edicao, chamarHarness);
      let conferenciaAntes: Map<string, string> | null | undefined;
      if (this.opcoes.conferirContas) {
        try {
          conferenciaAntes = sessao.edicao.base ? instantaneo(paraNDJSON(sessao.edicao.base)) : null;
        } catch {
          conferenciaAntes = null;
        }
      }
      const { id } = await chamarHarness<{ id: string }>('/execucoes', {
        ...corpo,
        ...(pdf ? { pedido: digitado.slice(0, LIMITE_DO_PEDIDO), pdf: await emBase64(pdf), modo_pdf: this.modoPdf } : {}),
        sessao: sessao.id,
        historico: historicoDe(sessao.turnos),
        termometro: lerTermometro(),
      });
      this.#acompanhar(sessao, id, conferenciaAntes);
      if (sessao.execucao) sessao.execucao.pergunta = digitado;
      sessao.turnos.push({ id: ++this.#turno, pergunta: falado, execucao: sessao.execucao, fala: '', mudou: false });
      this.pedido = '';
      this.pdf = null;
      if (todos && sessao.execucao) sessao.execucao.slides = editor.slides.map(() => null);
      sessao.barraFechada = false;
      sessao.mudou = sessao.edicao.passoAberto;
      this.#guardar(sessao);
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
        if (sessao.edicao.passoAberto) {
          sessao.mudou = true;
          const turno = sessao.turnos.find((t) => t.execucao === sessao.execucao);
          if (turno) turno.mudou = true;
        }
      } catch (erro) {
        sessao.falhaAoAplicar = (erro as Error).message || 'Não foi possível aplicar a mudança no editor.';
      }
    });
  }

  /** Grava no slide o que a conversa propôs, num passo só de desfazer. */
  async aplicarProposta(): Promise<void> {
    const sessao = this.atual;
    const execucao = sessao?.execucao;
    if (!sessao || !execucao?.fim || !execucao.propostas.length || this.aplicando) return;
    this.aplicando = true;
    sessao.falhaAoAplicar = '';
    try {
      let aplicou = false;
      for (const { slide, mudancas } of $state.snapshot(execucao.propostas)) {
        // O harness grava no slide atual: a apresentação vai de novo, já nele.
        editor.selectSlide(slide - 1);
        await prepararEdicao(sessao.edicao, chamarHarness);
        sessao.edicao.passoAberto = aplicou;
        await chamarHarness('/aula/aplicar', { sessao: sessao.id, mudancas });
        this.#aplicar(sessao);
        await sessao.fila;
        aplicou ||= sessao.edicao.passoAberto;
      }
      sessao.mudou = aplicou;
      execucao.propostas = [];
    } catch (erro) {
      sessao.falhaAoAplicar = (erro as Error).message || 'Não foi possível aplicar a proposta.';
    } finally {
      this.aplicando = false;
    }
  }

  descartarProposta() {
    if (this.execucao) this.execucao.propostas = [];
  }

  desfazer() {
    const sessao = this.atual;
    const turno = this.ultimaMudanca;
    if (!sessao || !turno) return;
    editor.desfazer();
    turno.mudou = false;
    sessao.mudou = false;
    sessao.edicao.esquecer(); // nada de reaplicar o que a pessoa acabou de desfazer
  }

  #acompanhar(sessao: Sessao, id: string, conferenciaAntes?: Map<string, string> | null) {
    sessao.fonte?.close();
    clearTimeout(sessao.religar);
    sessao.falhas = 0;
    const execucao: Execucao = {
      id, seq: 0, fim: null, mensagem: '', pedido: '', modelo: '', passos: [],
      atividade: { tipo: 'esperando' }, inicio: Date.now(), ultimo: Date.now(), duracao: 0,
      caiu: false, cancelando: false, falhaAoCancelar: false,
      etapa: null, tokens: 0, slides: [], slide: 0, pergunta: '', propostas: [], dialogo: false,
    };
    sessao.execucao = execucao;
    // `sessao.execucao` é o proxy reativo; o restante do fluxo recebe esse proxy.
    if (conferenciaAntes !== undefined && sessao.execucao) {
      this.#antesDaConferencia.set(sessao.execucao, conferenciaAntes);
    }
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
      case 'entendido':
        execucao.pergunta = String(evento.pedido ?? execucao.pergunta);
        break;
      case 'modo':
        execucao.dialogo = evento.conversa === true;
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
      case 'etapa':
        execucao.etapa = evento.nome as Etapa;
        break;
      case 'tokens':
        execucao.tokens = Number(evento.total);
        break;
      case 'etapa_plano': {
        const n = Number(evento.indice);
        const total = Number(evento.total);
        if (execucao.slides.length !== total) execucao.slides = Array<null>(total).fill(null);
        execucao.slide = n;
        if (evento.situacao === 'executando') {
          execucao.passos = [];
          execucao.slides[n - 1] = 'analisando';
          execucao.atividade = { tipo: 'carregando' };
        } else {
          execucao.slides[n - 1] = evento.situacao === 'concluido' ? 'alterado' : 'falhou';
        }
        break;
      }
      case 'slide': {
        const n = Number(evento.slide);
        if (execucao.slides.length !== Number(evento.de)) execucao.slides = Array<null>(Number(evento.de)).fill(null);
        execucao.slides[n - 1] = evento.situacao as SituacaoDoSlide;
        execucao.slide = n;
        if (evento.situacao === 'analisando') {
          execucao.passos = [];
          if (sessao.edicao.aberta) editor.selectSlide(n - 1);
        }
        break;
      }
      case 'preferencia':
        // Algumas mexem nos slides: com outra apresentação na tela, mexeriam na errada.
        if (sessao.edicao.aberta) aplicarPreferencia(String(evento.id), evento.valor);
        break;
      case 'proposta':
        execucao.propostas.push({ slide: Number(evento.slide), mudancas: evento.mudancas as Mudanca[] });
        break;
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
    // Uma execução retomada depois de um F5 não tem turno: não há o que guardar de novo.
    if (sessao.turnos.some((t) => t.execucao === execucao)) this.#guardar(sessao);
    if (!this.algumaRodando) armazenamentoDeSessao().remover(CHAVE_RODANDO);
    this.#aplicar(sessao);
    const turno = sessao.turnos.find((t) => t.execucao === execucao);
    const autoAplicar =
      fim === 'concluido' && this.ajustes.aplicarAutomatico && execucao.propostas.length > 0 && sessao.edicao.aberta;
    const aplicacao = (autoAplicar ? this.aplicarProposta() : Promise.resolve()).catch(() => {});
    if (turno && this.#antesDaConferencia.has(execucao)) {
      void this.#iniciarConferencia(sessao, execucao, turno, sessao.conversa, aplicacao);
    }
    void this.consultar();
  }

  async #iniciarConferencia(
    sessao: Sessao,
    execucao: Execucao,
    turno: Turno,
    conversaId: string,
    aplicacao: Promise<void>,
  ): Promise<void> {
    const turnoId = turno.id;
    try {
      if (this.#conferenciaIniciada.has(execucao)) return;
      this.#conferenciaIniciada.add(execucao);
      if (execucao.dialogo) return;
      const antes = this.#antesDaConferencia.get(execucao);
      if (antes === undefined) return;
      if (antes === null) {
        this.#anotarConferencia(sessao, conversaId, turnoId, { fase: 'indisponivel', itens: [] });
        return;
      }
      if (sessao.conversa === conversaId) {
        const atual = sessao.turnos.find((t) => t.id === turnoId);
        if (atual) atual.conferencia = { fase: 'conferindo', itens: [] };
      }
      await aplicacao;
      await sessao.fila;
      if (this.#outraExecucao(sessao, execucao)) {
        this.#anotarConferencia(sessao, conversaId, turnoId, {
          fase: 'indisponivel',
          itens: [],
          problema: 'outra-execucao',
        });
        return;
      }
      const { ndjson } = await chamarHarness<{ ndjson: string }>(`/aula?sessao=${encodeURIComponent(sessao.id)}`);
      if (this.#outraExecucao(sessao, execucao)) {
        this.#anotarConferencia(sessao, conversaId, turnoId, {
          fase: 'indisponivel',
          itens: [],
          problema: 'outra-execucao',
        });
        return;
      }
      const extracao = extrair(ndjson, antes);
      if (!extracao.itens.length) {
        this.#anotarConferencia(sessao, conversaId, turnoId, { fase: 'sem-itens', itens: [] });
        return;
      }
      const resultado = await conferir(extracao.itens);
      const falhou = resultado.problema === 'motor' && resultado.itens.every((item) => item.estado === 'não verificado');
      this.#anotarConferencia(sessao, conversaId, turnoId, {
        fase: falhou ? 'falhou' : 'concluida',
        itens: resultado.itens,
        ...(resultado.problema ? { problema: resultado.problema } : {}),
        ...(extracao.truncada ? { truncada: true } : {}),
      });
    } catch {
      this.#anotarConferencia(sessao, conversaId, turnoId, { fase: 'falhou', itens: [], problema: 'desconhecido' });
    }
  }

  #outraExecucao(sessao: Sessao, execucao: Execucao): boolean {
    return Boolean(sessao.execucao && sessao.execucao.id !== execucao.id);
  }

  #anotarConferencia(sessao: Sessao, conversaId: string, turnoId: number, conferencia: Conferencia): void {
    let salvou = false;
    if (sessao.conversa === conversaId) {
      const turno = sessao.turnos.find((t) => t.id === turnoId);
      if (turno) {
        turno.conferencia = conferencia;
        salvou = true;
        try {
          this.#guardar(sessao);
        } catch {
          /* memória cheia: o resultado continua na tela e na próxima gravação tenta de novo */
        }
      }
    }
    if (!salvou) {
      try {
        this.#atualizarFalaGuardada(sessao.id, conversaId, turnoId, conferencia);
      } catch {
        /* memória cheia: não há o que fazer além de manter a conversa atual */
      }
    }
  }

  #atualizarFalaGuardada(projeto: string, conversaId: string, turnoId: number, conferencia: Conferencia): void {
    const guardadas = this.#guardadas[projeto];
    if (!guardadas) return;
    let mudou = false;
    const lista = guardadas.lista.map((c) => {
      if (c.id !== conversaId) return c;
      const falas = c.falas.map((f) => {
        if (f.id !== turnoId) return f;
        mudou = true;
        return { ...f, c: compactarConferencia(conferencia) };
      });
      return { ...c, falas };
    });
    if (!mudou) return;
    this.#gravarConversas(projeto, { ...guardadas, lista });
  }
}

export const assistente = /* @__PURE__ */ new Assistente();
