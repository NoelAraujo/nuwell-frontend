// Uma pessoa dentro de uma sala. Faz a ponte entre o editor e o documento Yjs:
// o que muda no editor vira alteração no documento (só a diferença), e o que chega dos
// colegas remonta o deck. Os campos de texto do slide escrevem direto no documento.
import { salvarAssetProjeto } from '../projetos/api';
import type { Socket } from 'socket.io-client';
import * as Y from 'yjs';
import { validar, type Deck } from '../deck/ndjson';
import { clonarJson } from '../deck/clonarJson';
import {
  conflitos,
  gravarCopia,
  hashDoDeck,
  normalizar,
  type Conflito,
  type Copia,
  type RegistroDeSessao,
} from './copia';
import {
  canonico,
  escrever,
  idsAleatorios,
  lerDeck,
  lixeira,
  noDoCampo,
  restaurarDaLixeira,
  type Contexto,
  type ItemDaLixeira,
} from './documento';
import { ligarCampo, type Ambiente } from './ligacao';
import { gravarAtivo, hashDoAtivo, hashValido, lerAtivo, referenciaValida, referenciasDoDeck, lerAtivoVideo, temAtivoVideo } from './ativos';
import { Midia } from './midia';
import { colaboracao } from './registro.svelte';
import { ancorar, campoDoNo, indiceAtual, type NoDeTexto } from './modelo';
import type { SessaoNoEditor } from './registro.svelte';
import { abrirCanal, baixarImagem, enviarImagem, baixarVideo, enviarVideo, type Credencial, type InfoDaSala } from './transporte';

/** O que a sessão precisa do editor. */
export interface Adaptador {
  ler(): Deck;
  aplicar(deck: Deck): void;
  /** Blocos (`slideId/blocoId`) abertos em estúdio ou editor próprio: o remoto espera. */
  congelados(): ReadonlySet<string>;
  /** Avisa o editor de que as chaves dos campos podem ter mudado. */
  redesenhar(): void;
  /** O editor ainda mostra o projeto desta sala? Outro projeto nunca vai para ela. */
  aberto(): boolean;
}

export interface Onde {
  slideId?: number;
  blocoId?: string;
  estudio?: boolean;
  parado?: boolean;
  /** Chave do campo e posição do cursor (posição relativa Yjs, em JSON). */
  campo?: string;
  cursor?: unknown;
  /** Começo da seleção, quando há texto selecionado. */
  inicio?: unknown;
}

export interface Foto {
  quando: number;
  quem: string[];
  deck: Deck;
}

/** Imagens e modelos 3D a caminho, para o indicador do cabeçalho. */
export interface Transferencias {
  enviando: number;
  baixando: number;
  /** Concluídas e total da leva atual (zeram quando a leva termina). */
  feitos: number;
  total: number;
  /** Citadas no documento mas ainda não no servidor: quem as colocou ainda está enviando. */
  esperando: number;
}

export type Situacao = 'conectando' | 'ligada' | 'sem-conexao' | 'removida' | 'apagada' | 'recusada';

export interface EstadoDaSessao {
  situacao: Situacao;
  info: InfoDaSala | null;
  aviso: string;
  presencas: { id: string; pessoaId: string; onde: Onde }[];
  fotos: Foto[];
  lixeira: ItemDaLixeira[];
  conflitos: Conflito[];
  arquivos: Transferencias;
}

export interface Opcoes {
  credencial: Credencial;
  adaptador: Adaptador;
  projeto: string;
  /** Documento já preparado (criador ou quem volta com a própria cópia). */
  doc?: Y.Doc;
  /** Cópia anterior: histórico de sessões e, com `revisar`, a revisão do reencontro. */
  copia?: Copia;
  revisar?: boolean;
  midia?: Midia;
  aoMudar(estado: EstadoDaSessao): void;
  /** A sala terminou: hora de baixar a cópia. */
  aoTerminar?(): void;
}

const REMOTO = Symbol('remoto');
/** Arquivos subindo ou descendo ao mesmo tempo, em cada sentido. */
const PARALELOS = 4;

/** Roda `tarefa` para cada item, no máximo `PARALELOS` de cada vez. */
async function emParalelo<T>(itens: T[], tarefa: (item: T) => Promise<void>): Promise<void> {
  let proximo = 0;
  const trabalhar = async () => {
    while (proximo < itens.length) await tarefa(itens[proximo++]!);
  };
  await Promise.all(Array.from({ length: Math.min(PARALELOS, itens.length) }, trabalhar));
}

const MAXIMO_DE_FOTOS = 30;
const MENSAGENS: Record<string, string> = {
  E_VAGA: 'Você não está mais nesta sala. Entre de novo pelo link do convite.',
  E_SALA: 'A sala não existe mais.',
  E_ABAS: 'Sua vaga já está aberta em duas abas.',
  E_TAMANHO: 'A apresentação passou do limite da sala: a última alteração não foi compartilhada.',
};

export class Sessao implements SessaoNoEditor {
  readonly doc: Y.Doc;
  readonly midia: Midia;
  readonly #ctx: Contexto;
  readonly #origem = {};
  readonly #canal: Socket;
  readonly #opcoes: Opcoes;
  #base: Deck | null = null;
  #historico: Y.UndoManager | null = null;
  #forks = new Map<string, Y.Doc>();
  #saida: Uint8Array[] = [];
  #retidas: Uint8Array[] = [];
  #retencoes = 0;
  #timers = new Map<string, ReturnType<typeof setTimeout>>();
  #nos = new Map<string, NoDeTexto>();
  #enviadas = new Set<string>();
  /** Arquivos sendo baixados agora (hash da imagem ou nome do arquivo 3D). */
  readonly #emTransito = new Set<string>();
  /** Arquivos de projeto (3D) que este navegador já tem em dia. */
  readonly #ativosEmDia = new Set<string>();
  readonly #origemAtivos = {};
  readonly #videos = new AbortController();
  #autores = new Set<string>();
  #terminou = false;
  #encerrada = false;
  readonly estado: EstadoDaSessao = {
    situacao: 'conectando',
    info: null,
    aviso: '',
    presencas: [],
    fotos: [],
    lixeira: [],
    conflitos: [],
    arquivos: { enviando: 0, baixando: 0, feitos: 0, total: 0, esperando: 0 },
  };

  constructor(opcoes: Opcoes) {
    this.#opcoes = opcoes;
    this.doc = opcoes.doc ?? new Y.Doc();
    this.midia = opcoes.midia ?? new Midia();
    this.#ctx = { midia: this.midia, quem: opcoes.credencial.pessoaId };
    this.#canal = abrirCanal(opcoes.credencial);
    this.#ligarCanal();
  }

  get credencial(): Credencial {
    return this.#opcoes.credencial;
  }

  get somenteLeitura(): boolean {
    const info = this.estado.info;
    return Boolean(info && (info.encerradaEm || info.pausada));
  }

  #avisar(parte: Partial<EstadoDaSessao> = {}) {
    Object.assign(this.estado, parte);
    if (!this.#encerrada) this.#opcoes.aoMudar({ ...this.estado });
  }

  #adiar(nome: string, ms: number, tarefa: () => void, reiniciar = false) {
    if (this.#timers.has(nome)) {
      if (!reiniciar) return;
      clearTimeout(this.#timers.get(nome));
    }
    this.#timers.set(
      nome,
      setTimeout(() => {
        this.#timers.delete(nome);
        if (!this.#encerrada) tarefa();
      }, ms),
    );
  }

  // --- canal --------------------------------------------------------------------

  #ligarCanal() {
    const canal = this.#canal;
    canal.on('connect', () => {
      if (this.estado.aviso === MENSAGENS.E_ABAS) this.#avisar({ aviso: '' });
      void this.#sincronizar();
    });
    canal.on('disconnect', () => {
      if (this.estado.situacao === 'ligada') this.#avisar({ situacao: 'sem-conexao', presencas: [] });
    });
    canal.on('connect_error', (erro) => {
      // Duas abas é passageiro (a conexão antiga ainda não caiu): a vaga continua sendo desta pessoa.
      const passageiro = erro.message === 'E_ABAS' || !(erro.message in MENSAGENS);
      if (!passageiro) {
        this.#avisar({ situacao: 'recusada', aviso: MENSAGENS[erro.message]! });
        return void canal.disconnect();
      }
      this.#avisar({ situacao: 'sem-conexao', aviso: MENSAGENS[erro.message] ?? '' });
      // Recusa do servidor não é refeita sozinha pelo Socket.IO (queda de rede é).
      if (!canal.active) this.#adiar('reconectar', 3000, () => canal.connect());
    });
    canal.on('mudanca', ({ dados, pessoaId }: { dados: ArrayBuffer; pessoaId: string }) => {
      this.#autores.add(pessoaId);
      this.#receber(new Uint8Array(dados));
    });
    canal.on('sala', (info: InfoDaSala) => this.#adotarInfo(info));
    canal.on('presenca', ({ id, pessoaId, estado }: { id: string; pessoaId: string; estado: Onde }) => {
      this.#avisar({
        presencas: [...this.estado.presencas.filter((p) => p.id !== id), { id, pessoaId, onde: estado ?? {} }],
      });
    });
    canal.on('saiu', (id: string) => this.#avisar({ presencas: this.estado.presencas.filter((p) => p.id !== id) }));
    canal.on('removido', () => this.#parar('removida', 'Você foi removido da sala. Sua cópia continua aqui.'));
    canal.on('apagada', () => this.#parar('apagada', 'A sala foi apagada do servidor.'));
    // Um arquivo acabou de chegar ao servidor: quem espera por ele baixa na hora.
    canal.on('arquivo', () => this.#adiar('arquivo', 100, () => void this.#enviarArquivos()));
  }

  #parar(situacao: Situacao, aviso: string) {
    this.guardarCopia();
    this.#canal.disconnect();
    this.#avisar({ situacao, aviso, presencas: [] });
  }

  #adotarInfo(info: InfoDaSala) {
    const antes = this.estado.info;
    this.#avisar({ info });
    if (antes && !antes.imagens && info.imagens) {
      void this.#enviarArquivos();
    }
    if (antes?.pausada && !info.pausada) void this.#sincronizar();
    if (info.encerradaEm && !this.#terminou && this.#base) {
      this.#terminou = true;
      this.guardarCopia();
      this.#opcoes.aoTerminar?.();
    }
  }

  async #pedir<T extends object>(evento: string, carga: unknown): Promise<T & { ok: boolean; erro?: string }> {
    try {
      return (await this.#canal.timeout(10000).emitWithAck(evento, carga)) as T & { ok: boolean; erro?: string };
    } catch {
      return { ok: false, erro: 'E_REDE' } as T & { ok: boolean; erro?: string };
    }
  }

  /** Troca com o servidor só o que falta a cada lado. */
  async #sincronizar() {
    type Resposta = { dados: ArrayBuffer; vetor: ArrayBuffer; sala: InfoDaSala };
    const primeira = !this.#base;
    const resposta = await this.#pedir<Resposta>('sync', {
      vetor: primeira && this.#opcoes.revisar ? null : Y.encodeStateVector(this.doc),
    });
    if (!resposta.ok) return this.#adiar('sincronizar', 1000, () => void this.#sincronizar());
    if (!this.#opcoes.adaptador.aberto()) return;
    this.estado.info = resposta.sala;
    const dados = new Uint8Array(resposta.dados);
    if (primeira) this.#entrar(dados);
    else this.#receber(dados);
    const falta = Y.encodeStateAsUpdate(this.doc, new Uint8Array(resposta.vetor));
    // 2 bytes = atualização vazia.
    if (falta.length > 2 && !this.somenteLeitura) await this.#enviar(falta);
    this.#avisar({ situacao: 'ligada' });
    this.#adotarInfo(resposta.sala);
    void this.#enviarArquivos();
  }

  /** Imagens antes dos modelos 3D: um modelo grande não pode tomar a cota das imagens. */
  async #enviarArquivos() {
    await this.#midiaPendente();
    await this.#ativos();
  }

  #contarArquivos(parte: Partial<Transferencias>) {
    const arquivos = { ...this.estado.arquivos, ...parte };
    if (!arquivos.enviando && !arquivos.baixando) Object.assign(arquivos, { feitos: 0, total: 0 });
    this.#avisar({ arquivos });
  }

  /** Conta a transferência no indicador do cabeçalho enquanto ela dura. */
  async #transferir(sentido: 'enviando' | 'baixando', tarefa: () => Promise<void>): Promise<void> {
    const { arquivos } = this.estado;
    this.#contarArquivos({ [sentido]: arquivos[sentido] + 1, total: arquivos.total + 1 });
    try {
      await tarefa();
    } finally {
      const agora = this.estado.arquivos;
      this.#contarArquivos({ [sentido]: agora[sentido] - 1, feitos: agora.feitos + 1 });
    }
  }

  /** Primeira sincronização: o editor passa a mostrar o documento da sala. */
  #entrar(daSala: Uint8Array) {
    const atual = clonarJson(this.#opcoes.adaptador.ler());
    const { copia, revisar } = this.#opcoes;
    let revisao: Conflito[] = [];
    if (copia && revisar) {
      const sala = new Y.Doc();
      Y.applyUpdate(sala, daSala);
      if (sala.getMap('slides').size) revisao = conflitos(copia.base, atual, lerDeck(sala, atual, this.#ctx));
      sala.destroy();
    }
    Y.applyUpdate(this.doc, daSala, REMOTO);
    this.#historico = new Y.UndoManager([this.doc.getMap('slides'), this.doc.getMap('deck')], {
      trackedOrigins: new Set([this.#origem]),
    });
    this.#base = atual;
    this.doc.getMap('ativos').observe(() => this.#adiar('ativos', 300, () => void this.#ativos()));
    this.doc.on('update', (dados: Uint8Array, origem: unknown) => {
      if (origem !== REMOTO) {
        this.#saida.push(dados);
        this.#adiar('enviar', 50, () => void this.#descarregar());
        // Escrita direta dos campos: o deck acompanha logo depois.
        if (origem === this.#origem) this.#adiar('puxar', 250, () => this.#puxar());
      }
      this.#adiar('foto', 3000, () => this.#fotografar(), true);
      // Antes do autosave do projeto: reabrir não reaplica o que a sala já tem.
      this.#adiar('copia', 100, () => this.guardarCopia());
    });
    this.estado.conflitos = revisao;
    this.#puxar();
    this.#fotografar();
    this.guardarCopia();
  }

  async #enviar(dados: Uint8Array) {
    const resposta = await this.#pedir('mudanca', { dados });
    if (resposta.ok) return;
    if (resposta.erro === 'E_TAMANHO') this.#avisar({ aviso: MENSAGENS.E_TAMANHO! });
    // Pausada ou terminada: o que ficou volta na próxima sincronização.
    else if (resposta.erro !== 'E_PAUSADA' && resposta.erro !== 'E_FIM')
      this.#adiar('sincronizar', 1000, () => void this.#sincronizar());
  }

  async #descarregar() {
    if (!this.#canal.connected) {
      this.#saida = [];
      return;
    }
    const lote = this.#saida.splice(0);
    if (!lote.length) return;
    await this.#enviar(Y.mergeUpdates(lote));
    await this.#midiaPendente();
    await this.#ativos();
  }

  /** Arquivos de projeto sobem de quem os tem e descem para quem ainda não os tem. */
  async #ativos() {
    if (!this.estado.info?.imagens || this.#encerrada) return;
    const { projeto, adaptador } = this.#opcoes;
    const mapa = this.doc.getMap<string>('ativos');
    const livre = (ref: string) => !this.#ativosEmDia.has(ref) && !this.#emTransito.has(ref);
    const subir = this.somenteLeitura ? [] : referenciasDoDeck(adaptador.ler()).filter((r) => livre(r) && !mapa.has(r));
    const descer = [...mapa].filter(([ref, hash]) =>
      livre(ref) && referenciaValida(ref) && (ref.startsWith('videos/') ? hash === ref : hashValido(hash)),
    );
    const signal = this.#videos.signal;
    for (const ref of [...subir, ...descer.map(([ref]) => ref)]) this.#emTransito.add(ref);
    let pendente = false;
    let chegou = false;
    await Promise.all([
      emParalelo(subir, async (ref) => {
        try {
          if (ref.startsWith('videos/')) {
            const blob = await lerAtivoVideo(ref, projeto, signal);
            if (!blob) return;
            await this.#transferir('enviando', () => enviarVideo(this.credencial, ref.slice(7), blob, signal));
            signal.throwIfAborted();
            this.#ativosEmDia.add(ref);
            this.doc.transact(() => mapa.set(ref, ref), this.#origemAtivos);
            return;
          }
          const arquivo = await lerAtivo(ref, projeto);
          if (!arquivo) return;
          const hash = hashDoAtivo(arquivo);
          await this.#transferir('enviando', () => enviarImagem(this.credencial, hash, arquivo));
          this.#ativosEmDia.add(ref);
          this.doc.transact(() => mapa.set(ref, hash), this.#origemAtivos);
        } catch (erro) {
          if (!signal.aborted) {
            this.#avisar({ aviso: (erro as Error).message });
            if (ref.startsWith('videos/')) pendente = true;
          }
        } finally {
          this.#emTransito.delete(ref);
        }
      }),
      emParalelo(descer, async ([ref, hash]) => {
        try {
          if (ref.startsWith('videos/')) {
            if (await temAtivoVideo(ref, projeto, signal)) {
              this.#ativosEmDia.add(ref);
              return;
            }
            await this.#transferir('baixando', async () => {
              const arquivo = ref.slice(7);
              const video = await baixarVideo(this.credencial, arquivo, signal);
              if (!video) {
                pendente = true;
                return;
              }
              await salvarAssetProjeto(projeto, 'videos', arquivo, video, signal);
              signal.throwIfAborted();
              this.#ativosEmDia.add(ref);
              const chave = `${projeto}/${arquivo}`;
              colaboracao.videos[chave] = (colaboracao.videos[chave] ?? 0) + 1;
            });
            return;
          }
          if (await lerAtivo(ref, projeto)) return void this.#ativosEmDia.add(ref);
          await this.#transferir('baixando', async () => {
            const arquivo = await baixarImagem(this.credencial, hash).catch(() => null);
            if (!arquivo || hashDoAtivo(arquivo) !== hash) return void (pendente = true);
            await gravarAtivo(ref, projeto, arquivo).catch((erro: Error) => this.#avisar({ aviso: erro.message }));
            this.#ativosEmDia.add(ref);
            chegou = true;
          });
        } catch (erro) {
          if (!signal.aborted) {
            this.#avisar({ aviso: (erro as Error).message });
            if (!(erro instanceof DOMException && erro.name === 'QuotaExceededError')) pendente = true;
          }
        } finally {
          this.#emTransito.delete(ref);
        }
      }),
    ]);
    if (chegou) {
      colaboracao.ativos++;
      this.#opcoes.adaptador.redesenhar();
    }
    if (pendente && !signal.aborted) this.#adiar('ativos', 5000, () => void this.#ativos());
  }

  async #midiaPendente() {
    if (!this.estado.info?.imagens || this.#encerrada) return;
    const subir = [...this.midia.conhecidas.keys()].filter((hash) => !this.#enviadas.has(hash));
    // Marcadas antes de começar: outra passada não envia de novo o que já está subindo.
    for (const hash of subir) this.#enviadas.add(hash);
    const descer = [...this.midia.faltando].filter((hash) => !this.#emTransito.has(hash));
    for (const hash of descer) this.#emTransito.add(hash);
    let chegou = false;
    await Promise.all([
      emParalelo(subir, async (hash) => {
        const imagem = this.midia.arquivo(hash);
        if (!imagem) return void this.#enviadas.delete(hash);
        await this.#transferir('enviando', () => enviarImagem(this.credencial, hash, imagem)).catch((erro: Error) => {
          // Falhou: tenta de novo na próxima passada.
          this.#enviadas.delete(hash);
          this.#avisar({ aviso: erro.message });
        });
      }),
      emParalelo(descer, (hash) =>
        this.#transferir('baixando', async () => {
          const imagem = await baixarImagem(this.credencial, hash).catch(() => null);
          this.#emTransito.delete(hash);
          if (!imagem) return;
          this.midia.receber(hash, imagem);
          this.#enviadas.add(hash);
          chegou = true;
          // As imagens aparecem conforme chegam, sem esperar a leva inteira.
          this.#adiar('puxar', 300, () => this.#puxar());
        }),
      ),
    ]);
    this.#contarArquivos({ esperando: this.midia.faltando.size });
    // A imagem pode ainda estar subindo no navegador de quem a colocou; o aviso "arquivo"
    // do servidor costuma chegar antes desta nova tentativa.
    if (this.midia.faltando.size) this.#adiar('midia', chegou ? 500 : 3000, () => void this.#midiaPendente());
  }

  #receber(dados: Uint8Array) {
    if (this.#retencoes) {
      this.#retidas.push(dados);
      return;
    }
    if (!this.#base) return;
    this.#empurrar();
    Y.applyUpdate(this.doc, dados, REMOTO);
    this.#adiar('puxar', 40, () => this.#puxar());
  }

  // --- editor <-> documento -----------------------------------------------------

  mudouLocal(): void {
    if (this.#base) this.#adiar('empurrar', 150, () => this.#empurrar());
  }

  /** Grava no documento o que o editor mudou desde a última vez. */
  #empurrar() {
    const base = this.#base;
    const { adaptador } = this.#opcoes;
    if (!base || !adaptador.aberto()) return;
    const congelados = adaptador.congelados();
    for (const chave of congelados) {
      if (this.#forks.has(chave)) continue;
      const fork = new Y.Doc();
      Y.applyUpdate(fork, Y.encodeStateAsUpdate(this.doc));
      this.#forks.set(chave, fork);
    }
    const liberados = [...this.#forks.keys()].filter((chave) => !congelados.has(chave));

    let atual = clonarJson(adaptador.ler());
    if (canonico(atual) !== canonico(base)) {
      const antes = normalizar(base);
      let depois = normalizar(atual);
      const renomeado = idsAleatorios(this.doc, antes, depois);
      if (renomeado) {
        depois = renomeado;
        atual = renomeado;
        adaptador.aplicar(clonarJson(renomeado));
      }
      // Bloco congelado ou recém-fechado no estúdio: a mudança é calculada sobre a
      // versão que a pessoa abriu e só os campos alterados chegam ao documento.
      let semForks = depois;
      for (const [chave, fork] of this.#forks) {
        const [slideId, blocoId] = chave.split('/') as [string, string];
        const novo = blocoDe(depois, Number(slideId), blocoId);
        const velho = blocoDe(antes, Number(slideId), blocoId);
        if (!novo || !velho) continue;
        semForks = trocarBloco(semForks, Number(slideId), velho);
        if (canonico(novo) === canonico(velho)) continue;
        fork.transact(() => escrever(fork, antes, trocarBloco(antes, Number(slideId), novo), this.#ctx));
        Y.applyUpdate(this.doc, Y.encodeStateAsUpdate(fork, Y.encodeStateVector(this.doc)), this.#origem);
        this.#adiar('puxar', 40, () => this.#puxar());
      }
      this.doc.transact(() => escrever(this.doc, antes, semForks, this.#ctx), this.#origem);
      this.#base = atual;
    }
    if (liberados.length) {
      for (const chave of liberados) {
        this.#forks.get(chave)!.destroy();
        this.#forks.delete(chave);
      }
      this.#adiar('puxar', 40, () => this.#puxar());
    }
  }

  /** Remonta o deck a partir do documento. */
  #puxar() {
    const base = this.#base;
    const { adaptador } = this.#opcoes;
    if (!base || !adaptador.aberto()) return;
    this.#empurrar();
    let deck = lerDeck(this.doc, this.#base, this.#ctx);
    for (const chave of this.#forks.keys()) {
      const [slideId, blocoId] = chave.split('/') as [string, string];
      const meu = blocoDe(this.#base!, Number(slideId), blocoId);
      if (meu) deck = trocarBloco(deck, Number(slideId), meu);
    }
    // Uma sala vazia ou um deck que não abriria não substituem o que está na tela.
    if (!deck.slides.length) return;
    const verificado = validar(deck);
    if (!verificado.ok) {
      this.#avisar({ aviso: `Alteração recebida deixou a apresentação inválida: ${verificado.erros[0]}` });
      return;
    }
    if (canonico(deck) !== canonico(this.#base)) {
      this.#base = clonarJson(deck);
      adaptador.aplicar(deck);
      // O editor pode escrever o mesmo conteúdo de outro jeito: parte do que ele tem.
      this.#base = clonarJson(adaptador.ler());
    }
    adaptador.redesenhar();
    this.#avisar({ lixeira: lixeira(this.doc) });
    if (this.midia.faltando.size) this.#adiar('midia', 500, () => void this.#midiaPendente());
  }

  // --- campos do slide ----------------------------------------------------------

  chave(slideId: number, blockId: string, field: string): string | null {
    const no = this.#base && noDoCampo(this.doc, slideId, blockId, field);
    if (!no) return null;
    const chave = `${slideId}/${blockId}/${field}/${no.get('n') as string}`;
    this.#nos.set(chave, no);
    return chave;
  }

  ligar(elemento: HTMLElement, chave: string): { destroy(): void } {
    const ambiente: Ambiente = {
      origem: this.#origem,
      segurar: () => {
        this.#retencoes++;
        return () => {
          if (--this.#retencoes) return;
          const pendentes = this.#retidas.splice(0);
          pendentes.forEach((dados) => this.#receber(dados));
        };
      },
      desfazer: () => this.desfazer(),
      refazer: () => this.refazer(),
    };
    return ligarCampo(elemento, campoDoNo(this.#nos.get(chave)!), ambiente);
  }

  /** Posição do cursor em um campo, presa à letra. */
  posicao(chave: string, indice: number): unknown {
    const no = this.#nos.get(chave);
    return no ? Y.relativePositionToJSON(ancorar(campoDoNo(no).texto, indice)) : undefined;
  }

  indiceDe(posicao: unknown): number | null {
    // Vem do navegador de outra pessoa: pode não ter a forma esperada.
    try {
      return posicao ? indiceAtual(this.doc, Y.createRelativePositionFromJSON(posicao)) : null;
    } catch {
      return null;
    }
  }

  gravar(): void {
    this.#puxar();
  }

  presenca(onde: Onde): void {
    if (this.#canal.connected) this.#canal.volatile.emit('presenca', onde);
  }

  // --- desfazer, histórico, lixeira --------------------------------------------

  desfazer(): void {
    this.#empurrar();
    this.#historico?.undo();
    this.#puxar();
  }

  refazer(): void {
    this.#empurrar();
    this.#historico?.redo();
    this.#puxar();
  }

  #fotografar() {
    if (!this.#base) return;
    const deck = lerDeck(this.doc, this.#base, this.#ctx);
    const ultima = this.estado.fotos[0];
    if (ultima && canonico(ultima.deck) === canonico(deck)) return;
    const apelidos = new Map(this.estado.info?.pessoas.map((p) => [p.id, p.apelido]));
    const quem = [...this.#autores].map((id) => apelidos.get(id) ?? 'alguém');
    this.#autores.clear();
    const eu = apelidos.get(this.credencial.pessoaId);
    if (this.#historico?.canUndo() && eu && !quem.includes(eu)) quem.push(eu);
    this.#avisar({ fotos: [{ quando: Date.now(), quem, deck }, ...this.estado.fotos].slice(0, MAXIMO_DE_FOTOS) });
  }

  /** Aplica um deck como alteração nova (restaurar foto, escolha da revisão). */
  alterar(deck: Deck): void {
    this.#empurrar();
    const atual = lerDeck(this.doc, this.#base, this.#ctx);
    this.doc.transact(() => escrever(this.doc, normalizar(atual), normalizar(deck), this.#ctx), this.#origem);
    this.#puxar();
  }

  restaurar(item: ItemDaLixeira): void {
    this.#empurrar();
    this.doc.transact(() => restaurarDaLixeira(this.doc, item), this.#origem);
    this.#puxar();
  }

  resolver(conflito: Conflito): void {
    this.#avisar({ conflitos: this.estado.conflitos.filter((c) => c !== conflito) });
  }

  async acao(tipo: string, pessoaId?: string): Promise<boolean> {
    const resposta = await this.#pedir<{ mensagem?: string }>('acao', { tipo, pessoaId });
    if (!resposta.ok) this.#avisar({ aviso: resposta.mensagem ?? 'Não foi possível.' });
    return resposta.ok;
  }

  // --- cópia ---------------------------------------------------------------------

  copia(): Copia {
    const base = lerDeck(this.doc, this.#base, this.#ctx);
    const info = this.estado.info;
    const data = new Date(info?.criadaEm ?? Date.now()).toISOString();
    const anteriores = (this.#opcoes.copia?.sessoes ?? []).filter((s) => s.data !== data);
    const sessao: RegistroDeSessao = {
      numero: (anteriores.at(-1)?.numero ?? 0) + 1,
      data,
      hash: hashDoDeck(base),
      apelidos: info?.pessoas.map((p) => p.apelido) ?? [],
    };
    return {
      grupoId: this.credencial.grupoId,
      estado: Y.encodeStateAsUpdate(this.doc),
      base,
      sessoes: [...anteriores, sessao],
    };
  }

  guardarCopia(): void {
    if (!this.#base) return;
    this.#empurrar();
    void gravarCopia(this.#opcoes.projeto, this.copia()).catch(() =>
      this.#avisar({ aviso: 'Não foi possível guardar sua cópia neste navegador. Baixe o arquivo.' }),
    );
  }

  encerrar(): void {
    this.guardarCopia();
    this.#encerrada = true;
    this.#videos.abort();
    this.#timers.forEach(clearTimeout);
    this.#canal.disconnect();
    this.#historico?.destroy();
    this.#forks.forEach((fork) => fork.destroy());
  }
}

const blocoDe = (deck: Deck, slideId: number, blocoId: string) =>
  deck.slides.find((s) => s.id === slideId)?.blocks.find((b) => b.id === blocoId);

const trocarBloco = (deck: Deck, slideId: number, bloco: Deck['slides'][number]['blocks'][number]): Deck => ({
  ...deck,
  slides: deck.slides.map((s) =>
    s.id === slideId ? { ...s, blocks: s.blocks.map((b) => (b.id === bloco.id ? bloco : b)) } : s,
  ),
});
