// Estado de interface do estúdio de formas: passo, seleção e histórico do rascunho.
// Nada disto é gravado no deck.
import { sessaoEstudio } from '../sessao.svelte';
import { fotos, suavizar, transicao, type Quadro } from '../../blocos/formas/desenho';
import {
  adicionar,
  apagarPasso,
  colar,
  copiar,
  ehLigacao,
  estado,
  gravar,
  inserirPasso,
  ligar,
  novaForma,
  remover,
  todos,
  CORES,
  type DadosFormas,
  type Elemento,
  type EstadoForma,
  type Forma,
  type Recorte,
} from '../../blocos/formas/modelo';

const clonar = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

class UiFormas {
  passo = $state(0);
  selecao = $state.raw<ReadonlySet<string>>(new Set<string>());
  conectando = $state<{ de: string | null } | null>(null);
  desenhando = $state(false);
  editandoPontos = $state(false);
  /** Pede ao painel que foque o campo de texto. */
  focarRotulo = $state(0);
  aviso = $state('');
  quadroAnimado = $state.raw<Quadro | null>(null);
  tocando = $state(false);
  passado = $state.raw<string[]>([]);
  futuro = $state.raw<string[]>([]);
  private recorte: Recorte | null = null;
  private pedido = 0;
  private espera: ReturnType<typeof setTimeout> | undefined;

  get dados(): DadosFormas | null {
    const bloco = sessaoEstudio.rascunho;
    return bloco?.type === 'formas' ? bloco.data : null;
  }

  /** Passo corrente já limitado ao que o rascunho tem (Restaurar pode encurtar). */
  get atual(): number {
    return Math.min(this.passo, (this.dados?.passos ?? 1) - 1);
  }

  get elementos(): Elemento[] {
    const d = this.dados;
    return d ? todos(d).filter((e) => this.selecao.has(e.id) && e.nasce <= this.atual) : [];
  }
  get formas() {
    return this.elementos.filter((e): e is Forma => !ehLigacao(e));
  }
  get ligacoes() {
    return this.elementos.filter(ehLigacao);
  }

  reiniciar() {
    this.parar();
    this.passo = 0;
    this.selecao = new Set();
    this.conectando = null;
    this.desenhando = this.editandoPontos = false;
    this.aviso = '';
    this.passado = [];
    this.futuro = [];
  }

  selecionar(ids: Iterable<string>) {
    this.selecao = new Set(ids);
    if (this.selecao.size !== 1) this.editandoPontos = false;
  }
  alternar(id: string) {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- cópia local; `selecao` é trocada inteira
    const nova = new Set(this.selecao);
    if (!nova.delete(id)) nova.add(id);
    this.selecionar(nova);
  }

  /** Guarda o estado atual para o Desfazer. Gestos contínuos chamam uma vez no começo. */
  marcar() {
    if (!this.dados) return;
    const s = JSON.stringify(this.dados);
    if (this.passado.at(-1) !== s) this.passado = [...this.passado.slice(-79), s];
    this.futuro = [];
    this.aviso = '';
  }

  /** Aplica uma mudança a uma cópia dos dados e devolve o rascunho atualizado. */
  mudar(fn: (d: DadosFormas) => void) {
    if (!this.dados) return;
    const d = clonar(this.dados);
    fn(d);
    sessaoEstudio.atualizarDados(d as unknown as Record<string, unknown>);
  }
  editar(fn: (d: DadosFormas) => void) {
    this.parar();
    this.marcar();
    this.mudar(fn);
  }

  /** Grava uma propriedade nos elementos selecionados, no passo corrente. */
  definir(prop: string, valor: unknown, quais: (e: Elemento) => boolean) {
    const ids = new Set(this.elementos.filter(quais).map((e) => e.id));
    const k = this.atual;
    this.mudar((d) => {
      for (const e of todos(d)) if (ids.has(e.id)) gravar(e, k, prop, valor);
    });
  }

  private voltar(de: 'passado' | 'futuro', para: 'passado' | 'futuro') {
    const anterior = this[de].at(-1);
    if (!anterior || !this.dados) return;
    this.parar();
    this[para] = [...this[para], JSON.stringify(this.dados)];
    this[de] = this[de].slice(0, -1);
    sessaoEstudio.atualizarDados(JSON.parse(anterior) as Record<string, unknown>);
    this.conectando = null;
    this.aviso = '';
  }
  desfazer = () => this.voltar('passado', 'futuro');
  refazer = () => this.voltar('futuro', 'passado');

  adicionar(base: EstadoForma) {
    let id = '';
    const k = this.atual;
    this.editar((d) => (id = adicionar(d, k, base)));
    this.selecionar([id]);
  }
  adicionarForma(tipo: string, x?: number, y?: number) {
    const n = this.dados?.formas.length ?? 0;
    const desvio = (n % 5) * 28;
    this.desenhando = false;
    this.conectando = null;
    this.adicionar(
      novaForma(tipo, {
        x: x ?? 420 + desvio,
        y: y ?? 240 + desvio,
        ...(tipo === 'texto' ? {} : { cor: CORES[n % CORES.length]! }),
      }),
    );
    if (tipo === 'texto') this.focarRotulo++;
  }

  duplicar() {
    const d = this.dados;
    if (!d || !this.formas.length) return;
    const recorte = copiar(d, this.atual, this.selecao);
    this.inserir(recorte);
  }
  copiar() {
    if (this.dados && this.formas.length) this.recorte = copiar(this.dados, this.atual, this.selecao);
  }
  colar() {
    if (!this.recorte) return;
    for (const { s } of this.recorte.formas) {
      s.x += 30;
      s.y += 30;
    }
    this.inserir(this.recorte, 0);
  }
  private inserir(recorte: Recorte, desvio = 30) {
    let ids: string[] = [];
    const k = this.atual;
    this.editar((d) => (ids = colar(d, k, recorte, desvio)));
    this.selecionar(ids);
  }

  remover(deTodos: boolean, ids: ReadonlySet<string> = new Set(this.elementos.map((e) => e.id))) {
    if (!ids.size) return;
    const k = this.atual;
    let apagou = false;
    this.editar((d) => {
      apagou = deTodos || todos(d).every((e) => !ids.has(e.id) || e.nasce === k);
      remover(d, k, ids, deTodos);
    });
    if (apagou) this.selecionar([...this.selecao].filter((id) => !ids.has(id)));
    this.aviso = apagou ? 'excluido' : 'escondido';
  }

  alternarVisao() {
    const k = this.atual;
    const ids = new Set(this.elementos.map((e) => e.id));
    this.editar((d) => {
      for (const e of todos(d)) if (ids.has(e.id)) gravar(e, k, 'oculto', !estado(e, k).oculto);
    });
  }
  reverter() {
    const k = this.atual;
    const ids = new Set(this.elementos.map((e) => e.id));
    this.editar((d) => {
      for (const e of todos(d)) if (ids.has(e.id) && k > e.nasce) delete e.mud[k];
    });
  }
  camada(frente: boolean) {
    const ids = this.selecao;
    this.editar((d) => d.formas.sort((a, b) => (frente ? 1 : -1) * (Number(ids.has(a.id)) - Number(ids.has(b.id)))));
  }

  ligar(de: string, para: string) {
    let id = '';
    const k = this.atual;
    this.editar((d) => (id = ligar(d, k, de, para)));
    this.conectando = null;
    this.selecionar([id]);
  }
  conectar() {
    this.parar();
    this.desenhando = this.editandoPontos = false;
    const duas = this.formas.map((f) => f.id);
    if (duas.length === 2) return this.ligar(duas[0]!, duas[1]!);
    this.conectando = this.conectando ? null : { de: duas.length === 1 ? duas[0]! : null };
  }

  novoPasso(depoisDe = this.atual) {
    let k = depoisDe;
    this.editar((d) => (k = inserirPasso(d, depoisDe)));
    this.passo = k;
  }
  excluirPasso(qual = this.atual) {
    if ((this.dados?.passos ?? 1) < 2) return;
    let k = qual;
    this.editar((d) => (k = apagarPasso(d, qual)));
    this.passo = k;
    this.aviso = 'passo';
  }

  /* ---------- animação da prévia ---------- */
  parar() {
    this.tocando = false;
    clearTimeout(this.espera);
    cancelAnimationFrame(this.pedido);
    this.quadroAnimado = null;
  }
  ir(k: number, aoFim?: () => void) {
    const d = this.dados;
    if (!d) return;
    k = Math.max(0, Math.min(d.passos - 1, k));
    const origem = this.quadroAnimado ?? fotos(d, this.atual);
    cancelAnimationFrame(this.pedido);
    this.passo = k;
    const destino = fotos(d, k);
    const inicio = performance.now();
    const tique = (agora: number) => {
      const u = Math.min(1, Math.max(0, (agora - inicio) / d.duracao));
      if (u < 1) {
        this.quadroAnimado = transicao(origem, destino, suavizar(u));
        this.pedido = requestAnimationFrame(tique);
      } else {
        this.quadroAnimado = null;
        aoFim?.();
      }
    };
    this.pedido = requestAnimationFrame(tique);
  }
  tocar() {
    if (this.tocando) return this.parar();
    const d = this.dados;
    if (!d || d.passos < 2) return;
    this.tocando = true;
    this.selecionar([]);
    if (this.atual === d.passos - 1) this.passo = 0;
    const seguir = () => {
      if (!this.tocando) return;
      if (this.atual >= d.passos - 1) this.tocando = false;
      else this.espera = setTimeout(() => this.ir(this.atual + 1, seguir), 500);
    };
    seguir();
  }
}

export const uiFormas = new UiFormas();
