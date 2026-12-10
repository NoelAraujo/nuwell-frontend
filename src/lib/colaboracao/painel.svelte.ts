// Estado do painel de edição em grupo e a ligação da sessão com o editor.
import { tick } from 'svelte';
import * as Y from 'yjs';
import { clonarJson } from '../deck/clonarJson';
import { abrir as abrirNDJSON, type Deck } from '../deck/ndjson';
import { slugDoTitulo } from '../deck/projetos';
import { sessaoEstudio } from '../block-studio/sessao.svelte';
import { editor } from '../state/editor.svelte';
import { autossave } from '../projetos/autossave.svelte';
import { embutirUrlsLocais } from '../projetos/imagensExternas';
import { exportarPacoteNuwellBlob, lerPacoteNuwellBytes } from '../projetos/pacoteNuwell';
import { unzipSync } from 'fflate';
import {
  comEscolha,
  conflitos,
  copiaDosArquivos,
  gravarCopia,
  hashDoDeck,
  lerCopia,
  normalizar,
  prepararDocumento,
  type Conflito,
  type Copia,
} from './copia';
import { armazenamentoLocal } from '../windows/armazenamento';
import { escrever, lerDeck } from './documento';
import { idsDeSala } from './ids';
import { lerSelecao } from './marcacao';
import { Midia } from './midia';
import { colaboracao } from './registro.svelte';
import { Sessao, type Adaptador, type EstadoDaSessao, type Onde, type Opcoes } from './sessao';
import { criarSala, entrarPorCodigo, ErroDaSala, type Credencial } from './transporte';

const memoria = armazenamentoLocal();
const CHAVE_CREDENCIAIS = 'nuwell:colab:salas';
const CHAVE_APELIDO = 'nuwell:colab:apelido';
const PARADO_APOS_MS = 5 * 60 * 1000;

type Salvas = Record<string, Credencial & { codigo?: string; nome?: string; fimEm?: number }>;

const salvas = (): Salvas => {
  try {
    return JSON.parse(memoria.ler(CHAVE_CREDENCIAIS) ?? '{}') as Salvas;
  } catch {
    return {};
  }
};
const guardar = (projeto: string, credencial: Salvas[string] | null) => {
  const todas = salvas();
  if (credencial) todas[projeto] = credencial;
  else delete todas[projeto];
  memoria.gravar(CHAVE_CREDENCIAIS, JSON.stringify(todas));
};

export const projetoAtual = () => autossave.nome || slugDoTitulo(editor.title);
const documentoDoEditor = (): Deck => clonarJson(editor.documentoAtual());

const adaptador: Omit<Adaptador, 'aberto'> = {
  ler: () => editor.documentoAtual(),
  aplicar: (deck) => editor.aplicarDaSala(deck),
  congelados() {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- valor descartável, ninguém observa
    const chaves = new Set<string>();
    const estudio = sessaoEstudio.endereco;
    if (sessaoEstudio.aberto && estudio) chaves.add(`${estudio.slideId}/${estudio.blockId}`);
    // Campos que o Svelte ainda redesenha (código, fórmula): o remoto espera o foco sair.
    const foco = document.activeElement?.closest<HTMLElement>('[data-inline-field]:not([data-colab]), math-field');
    const bloco = foco?.dataset.inlineBlock ?? foco?.closest<HTMLElement>('[data-block-id]')?.dataset.blockId;
    if (bloco && editor.slide) chaves.add(`${editor.slide.id}/${bloco}`);
    return chaves;
  },
  redesenhar: () => void colaboracao.versao++,
};

class Painel {
  ocupado = $state(false);
  erro = $state('');
  estado = $state.raw<EstadoDaSessao | null>(null);
  /** Revisão ao juntar um arquivo fora de qualquer sala. */
  conflitosDoArquivo = $state.raw<Conflito[]>([]);
  copia = $state.raw<Copia | null>(null);
  apelido = $state(memoria.ler(CHAVE_APELIDO) ?? '');
  sessao = $state.raw<Sessao | null>(null);
  #limpar: (() => void) | null = null;
  #ultimaAtividade = Date.now();

  get conflitos(): Conflito[] {
    return this.sessao ? (this.estado?.conflitos ?? []) : this.conflitosDoArquivo;
  }

  get hash(): string {
    return this.copia ? hashDoDeck(this.copia.base).slice(0, 6) : '';
  }

  async atualizarCopia(): Promise<void> {
    this.copia = (await lerCopia(projetoAtual()).catch(() => undefined)) ?? null;
  }

  async #tentar(tarefa: () => Promise<void>) {
    this.erro = '';
    this.ocupado = true;
    try {
      memoria.gravar(CHAVE_APELIDO, this.apelido);
      await tarefa();
    } catch (erro) {
      this.erro = erro instanceof ErroDaSala || erro instanceof Error ? erro.message : String(erro);
    } finally {
      this.ocupado = false;
    }
  }

  #contexto(midia: Midia) {
    return { midia, quem: 'eu' };
  }

  /** Cria a sala a partir do que está aberto; com cópia anterior, é o "Reunir grupo". */
  criar(nome: string, vagas: number) {
    return this.#tentar(async () => {
      const midia = new Midia();
      await this.atualizarCopia();
      const copia = this.copia;
      let doc: Y.Doc;
      if (copia) doc = prepararDocumento(copia, documentoDoEditor(), this.#contexto(midia)).doc;
      else {
        doc = new Y.Doc();
        const deck = normalizar(documentoDoEditor());
        doc.transact(() => escrever(doc, null, deck, this.#contexto(midia)));
      }
      const credencial = await criarSala({
        nome,
        vagas,
        imagens: true,
        apelido: this.apelido,
        grupoId: copia?.grupoId,
        estado: Y.encodeStateAsUpdate(doc),
      });
      this.#ligar({ credencial, doc, midia, copia: copia ?? undefined });
    });
  }

  entrar(codigo: string) {
    return this.#tentar(async () => {
      // Quem já esteve nesta sala volta ao projeto que usou, em vez de ganhar outro "-grupo".
      const anterior = this.projetoDoConvite(codigo);
      if (anterior && anterior !== projetoAtual()) {
        await autossave.abrirProjetoExistente(anterior);
        await tick();
      }
      await this.atualizarCopia();
      let copia = this.copia;
      const projeto = projetoAtual();
      // Se o dono trocou o convite, o código não bate: a chave deste projeto ainda garante a vaga.
      const chave = (Object.values(salvas()).find((s) => s.codigo === codigo) ?? salvas()[projeto])?.chave;
      let credencial: Credencial & { nome?: string };
      try {
        credencial = await entrarPorCodigo({ codigo, apelido: this.apelido, chave, grupoId: copia?.grupoId });
      } catch (erro) {
        // A apresentação aberta é de outro grupo: a sala vai para um projeto novo.
        if (!(erro instanceof ErroDaSala) || erro.codigo !== 'E_GRUPO') throw erro;
        copia = null;
        credencial = await entrarPorCodigo({ codigo, apelido: this.apelido, chave });
      }
      const midia = new Midia();
      if (copia) {
        const { doc } = prepararDocumento(copia, documentoDoEditor(), this.#contexto(midia));
        this.#ligar({ credencial, doc, midia, copia, revisar: true }, codigo);
        return;
      }
      // Sem cópia: nada do que está aberto é sobrescrito.
      // O projeto novo leva o nome do grupo. Já existe? Procura o próximo livre ("-grupo-2", …).
      const base = (credencial.nome ? slugDoTitulo(credencial.nome) : '') || projeto;
      let novo = await autossave.criarNovoProjeto(`${base.slice(0, 40)}-grupo`);
      for (let n = 2; !novo.ok && novo.erro.startsWith('Já existe') && n <= 50; n++)
        novo = await autossave.criarNovoProjeto(`${base.slice(0, 40)}-grupo-${n}`);
      if (!novo.ok) throw new Error(novo.erro);
      await tick();
      this.#ligar({ credencial, midia }, codigo);
    });
  }

  /** Salas em que este navegador ainda tem vaga, para voltar a elas de qualquer projeto. */
  grupos(): { projeto: string; nome: string; fimEm?: number }[] {
    return Object.entries(salvas())
      .filter(([, s]) => !s.fimEm || s.fimEm > Date.now())
      .map(([projeto, s]) => ({ projeto, nome: s.nome ?? projeto, fimEm: s.fimEm }));
  }

  /** O projeto em que este navegador usa o convite, se já esteve na sala. */
  projetoDoConvite(codigo: string): string | undefined {
    return Object.entries(salvas()).find(([, s]) => s.codigo === codigo)?.[0];
  }

  async voltar(projeto: string) {
    await this.#tentar(async () => {
      if (projeto === projetoAtual()) return;
      if (!(await autossave.abrirProjetoExistente(projeto)))
        throw new Error('O projeto deste grupo não está mais neste navegador. Peça o link do convite.');
      await tick();
    });
    if (!this.erro) await this.retomar();
  }

  /** Ao abrir um projeto que está numa sala, volta à mesma vaga. */
  async retomar() {
    const projeto = projetoAtual();
    await this.atualizarCopia();
    const credencial = salvas()[projeto];
    // Enquanto a cópia era lida, a pessoa pode ter trocado de projeto ou começado a entrar numa sala.
    if (!credencial || !this.copia || this.sessao || this.ocupado || projeto !== projetoAtual()) return;
    const midia = new Midia();
    const { doc } = prepararDocumento(this.copia, documentoDoEditor(), this.#contexto(midia));
    this.#ligar({ credencial, doc, midia, copia: this.copia }, credencial.codigo);
  }

  #ligar(opcoes: Pick<Opcoes, 'credencial' | 'doc' | 'midia' | 'copia' | 'revisar'>, codigo?: string) {
    this.sair(false);
    const projeto = projetoAtual();
    guardar(projeto, { ...opcoes.credencial, codigo });
    const sessao = new Sessao({
      ...opcoes,
      adaptador: { ...adaptador, aberto: () => !autossave.nome || autossave.nome === projeto },
      projeto,
      aoMudar: (estado) => {
        this.estado = estado;
        const { info } = estado;
        if (info)
          guardar(projeto, {
            ...opcoes.credencial,
            codigo: info.codigo,
            nome: info.nome,
            // Relógio do servidor convertido para o daqui.
            fimEm: (info.encerradaEm || info.fimEm) - info.agora + Date.now(),
          });
        if (estado.situacao === 'removida' || estado.situacao === 'recusada' || estado.situacao === 'apagada') {
          guardar(projeto, null);
          // Volta ao formulário: presa à sala recusada, a pessoa não conseguiria entrar de novo.
          queueMicrotask(() => {
            if (this.sessao !== sessao) return;
            this.sair(false);
            this.erro = estado.aviso;
          });
        }
        if (estado.situacao === 'ligada' && colaboracao.sessao !== sessao) {
          colaboracao.sessao = sessao;
          idsDeSala.ativo = true;
          editor.historicoDaSala = sessao;
        }
        if (estado.situacao === 'removida' || estado.situacao === 'apagada') this.#desligarDoEditor();
      },
      aoTerminar: () => void this.baixar(),
    });
    this.sessao = sessao;
    this.#limpar = this.#observar(sessao, projeto);
  }

  #desligarDoEditor() {
    colaboracao.sessao = null;
    idsDeSala.ativo = false;
    editor.historicoDaSala = null;
  }

  /** O que o editor muda vai para a sala; onde estou vai para os colegas. */
  #observar(sessao: Sessao, projeto: string): () => void {
    const parar = $effect.root(() => {
      // Trocou de projeto (importar, voltar no navegador): esta sala fica para trás.
      $effect(() => {
        if (!autossave.nome || autossave.nome === projeto) return;
        queueMicrotask(() => {
          if (this.sessao !== sessao) return;
          this.sair(false);
          void this.retomar();
        });
      });
      $effect(() => {
        JSON.stringify(editor.documentoAtual());
        void sessaoEstudio.aberto;
        sessao.mudouLocal();
      });
    });
    const anunciar = () => {
      const campo = document.activeElement?.closest<HTMLElement>('[data-colab]');
      const selecao = campo ? lerSelecao(campo) : null;
      const estudio = sessaoEstudio.aberto ? sessaoEstudio.endereco : null;
      const onde: Onde = {
        slideId: estudio?.slideId ?? editor.slide?.id,
        blocoId: estudio?.blockId ?? campo?.dataset.inlineBlock,
        estudio: Boolean(estudio),
        parado: Date.now() - this.#ultimaAtividade > PARADO_APOS_MS,
        ...(campo &&
          selecao && {
            campo: campo.dataset.colab,
            cursor: sessao.posicao(campo.dataset.colab!, selecao[1]),
            ...(selecao[0] !== selecao[1] && { inicio: sessao.posicao(campo.dataset.colab!, selecao[0]) }),
          }),
      };
      sessao.presenca(onde);
    };
    const atividade = () => (this.#ultimaAtividade = Date.now());
    let pendente: ReturnType<typeof setTimeout> | undefined;
    const aoSelecionar = () => {
      atividade();
      pendente ??= setTimeout(() => {
        pendente = undefined;
        anunciar();
      }, 120);
    };
    const aoFocar = () => sessao.mudouLocal();
    const aoSair = () => sessao.guardarCopia();
    document.addEventListener('selectionchange', aoSelecionar);
    document.addEventListener('pointerdown', atividade, true);
    document.addEventListener('keydown', atividade, true);
    document.addEventListener('focusout', aoFocar, true);
    window.addEventListener('pagehide', aoSair);
    const pulso = setInterval(anunciar, 3000);
    return () => {
      parar();
      clearInterval(pulso);
      clearTimeout(pendente);
      document.removeEventListener('selectionchange', aoSelecionar);
      document.removeEventListener('pointerdown', atividade, true);
      document.removeEventListener('keydown', atividade, true);
      document.removeEventListener('focusout', aoFocar, true);
      window.removeEventListener('pagehide', aoSair);
    };
  }

  /** Desliga a sessão desta aba; com `liberarVaga`, sai de vez da sala. */
  sair(liberarVaga: boolean) {
    const sessao = this.sessao;
    if (!sessao) return;
    const projeto = projetoAtual();
    const fim = () => {
      this.#limpar?.();
      this.#limpar = null;
      sessao.encerrar();
      this.#desligarDoEditor();
      this.sessao = null;
      this.estado = null;
      void this.atualizarCopia();
    };
    if (!liberarVaga) return fim();
    guardar(projeto, null);
    sessao.guardarCopia();
    void sessao.acao('sair').then(fim);
  }

  async baixar() {
    const projeto = projetoAtual();
    if (this.sessao) await gravarCopia(projeto, this.sessao.copia()).catch(() => {});
    const { blob } = await exportarPacoteNuwellBlob({
      ndjson: await embutirUrlsLocais(editor.paraNDJSON()),
      titulo: editor.title,
      projeto,
    });
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement('a'), { href: url, download: `${projeto}.nuwell.zip` });
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  /** Mescla o `.nuwell.zip` de um colega, sem sala. */
  juntarArquivo(arquivo: File) {
    return this.#tentar(async () => {
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      const pacote = lerPacoteNuwellBytes(bytes);
      if (!pacote.ok) throw new Error(pacote.erro);
      const deles = copiaDosArquivos(unzipSync(bytes));
      const lido = abrirNDJSON(pacote.ndjson);
      await this.atualizarCopia();
      const minha = this.copia;
      if (!deles || !lido.ok) throw new Error('O arquivo não é uma cópia de edição em grupo.');
      if (!minha) throw new Error('Esta apresentação ainda não participou de uma sala.');
      if (deles.grupoId !== minha.grupoId) throw new Error('É outra apresentação: não dá para juntar.');
      const midia = new Midia();
      const ctx = this.#contexto(midia);
      const eu = prepararDocumento(minha, documentoDoEditor(), ctx);
      const outro = prepararDocumento(deles, lido.deck, ctx);
      const revisao = conflitos(minha.base, eu.deck, outro.deck);
      Y.applyUpdate(eu.doc, Y.encodeStateAsUpdate(outro.doc));
      const junto = lerDeck(eu.doc, eu.deck, ctx);
      editor.registrarGesto();
      editor.aplicarDaSala(junto);
      const sessoes = new Map([...deles.sessoes, ...minha.sessoes].map((s) => [s.data, s]));
      const nova = {
        grupoId: minha.grupoId,
        estado: Y.encodeStateAsUpdate(eu.doc),
        base: junto,
        sessoes: [...sessoes.values()].sort((a, b) => a.data.localeCompare(b.data)),
      };
      await gravarCopia(projetoAtual(), nova);
      this.copia = nova;
      this.conflitosDoArquivo = revisao;
    });
  }

  escolher(conflito: Conflito, lado: 'junto' | 'meu' | 'sala') {
    if (lado !== 'junto') {
      const deck = comEscolha(documentoDoEditor(), conflito, lado);
      if (this.sessao) this.sessao.alterar(deck);
      else {
        editor.registrarGesto();
        editor.aplicarDaSala(deck);
      }
    }
    if (this.sessao) this.sessao.resolver(conflito);
    else this.conflitosDoArquivo = this.conflitosDoArquivo.filter((c) => c !== conflito);
  }
}

export const painel = new Painel();
