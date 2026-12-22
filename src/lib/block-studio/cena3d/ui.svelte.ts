import { disciplinasDe, nomesDasEtapas, type DadosCena3d } from '../../blocos/cena3d/modelo';
import type { AncoraMontagem, IdDisciplina, MontagemCena, PecaMontagem } from '../../cenas3d/tipos';
import type { Alvo, MotorCena3d } from '../../cenas3d/motor/contrato';

type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;

type Conteudo = Pick<DadosCena3d, 'cena' | 'etapa' | 'montagem'>;

/** O que o próximo clique na cena faz, além de escolher. */
export type Marcacao =
  /** Marca nova: junta âncoras até completar. O feixe aceita quantas a pessoa quiser. */
  | { tipo: 'pin' | 'feixe' | 'fluxo'; ancoras: AncoraMontagem[] }
  /** Muda uma âncora de uma marca que já existe. */
  | { tipo: 'mover'; marca: number; ancora: number }
  /** Pousa a peça no ponto clicado de outra. */
  | { tipo: 'apoiar'; peca: string };

const PASSOS_GUARDADOS = 60;
/** Mudanças seguidas do mesmo controle dentro deste tempo viram um passo só do histórico. */
const JANELA_DE_AGRUPAMENTO_MS = 900;
const mesmoAlvo = (a: Alvo, b: Alvo) => JSON.stringify(a) === JSON.stringify(b);

/** Estado da janela da cena 3D, compartilhado entre a prévia e os painéis. Nunca vai para o bloco. */
class UiCena3d {
  motor = $state.raw<MotorCena3d | null>(null);
  /** Cópia editável da cena pronta, só na memória até a primeira edição. */
  private provisoria = $state.raw<{ cena: string; montagem: MontagemCena } | null>(null);
  private carregadas = $state.raw<ReadonlySet<IdDisciplina>>(new Set());
  /** Peças e marcas escolhidas; a última é a principal. */
  selecao = $state.raw<Alvo[]>([]);
  marcacao = $state.raw<Marcacao | null>(null);
  /** Id da camada em desenho 2D. */
  desenhando = $state('');
  copiadas = $state.raw<PecaMontagem[]>([]);
  /** Etapa mostrada na prévia (não é a etapa inicial do slide). */
  etapa = $state(0);
  escopo = $state<'cena' | 'etapa'>('cena');
  private passado = $state.raw<Conteudo[]>([]);
  private futuro = $state.raw<Conteudo[]>([]);
  private ultimoGrupo = { chave: '', quando: 0 };
  erro = $state('');
  /** Folha aberta sobre o palco: as cenas prontas ou a lista de atalhos. */
  folha = $state<'' | 'cenas' | 'atalhos'>('');
  /** Em janelas estreitas, "Na cena" vira uma gaveta. */
  gaveta = $state(false);
  /** Menu de contexto aberto no palco ou na lista; `alvos` é tudo o que estava sob o cursor. */
  menu = $state.raw<{ x: number; y: number; alvos: Alvo[] } | null>(null);
  /** Frase curta sobre o que acabou de acontecer ("Cena trocada"), com o desfazer à mão. */
  aviso = $state('');
  /** Linha de "Na cena" em renomeação: `peca:p1` ou `marca:2`. */
  renomeando = $state('');
  /** Campo que quem desenha as propriedades deve focar quando aparecer (ex.: 'anotacao'). */
  focoPedido = $state('');
  /** Sobe a cada cena refeita no motor e a cada ajuste ao vivo: quem lê o motor (resultados) acompanha. */
  revisao = $state(0);
  private pedido = '';

  reiniciar(etapa: number, folha: '' | 'cenas' = '') {
    this.soltarTudo();
    this.folha = folha;
    this.gaveta = false;
    this.menu = null;
    this.aviso = '';
    this.focoPedido = '';
    this.renomeando = '';
    this.etapa = etapa;
    this.escopo = 'cena';
    this.passado = [];
    this.futuro = [];
    this.ultimoGrupo = { chave: '', quando: 0 };
    this.erro = '';
  }

  // ----- Seleção -----

  /** Ids das peças escolhidas, na ordem em que foram escolhidas. */
  get pecas(): string[] {
    return this.selecao.flatMap((a) => (a.tipo === 'peca' ? [a.id] : []));
  }
  /** Peça principal: a última escolhida ('' se nenhuma). */
  get selecionado(): string {
    return this.pecas.at(-1) ?? '';
  }
  set selecionado(id: string) {
    this.escolher(id ? { tipo: 'peca', id } : null);
  }
  /** Posição da marca escolhida em `montagem.marcas`, ou null. */
  get marca(): number | null {
    const ultima = this.selecao.at(-1);
    return ultima?.tipo === 'marca' ? ultima.indice : null;
  }
  /** `somar` só junta peças: marcas são escolhidas uma por vez. */
  escolher(alvo: Alvo | null, somar = false) {
    if (!alvo) {
      if (!somar) this.selecao = [];
      return;
    }
    if (!somar || alvo.tipo === 'marca') {
      this.selecao = [alvo];
      return;
    }
    const outras = this.selecao.filter((a) => a.tipo === 'peca');
    const jaEstava = outras.some((a) => mesmoAlvo(a, alvo));
    this.selecao = jaEstava ? outras.filter((a) => !mesmoAlvo(a, alvo)) : [...outras, alvo];
  }
  soltarTudo() {
    this.selecao = [];
    this.marcacao = null;
    this.desenhando = '';
  }
  /** Esc: fecha a folha, depois a marcação, o desenho, o menu e a seleção, um por vez. Devolve false se não havia nada. */
  soltarUmNivel(): boolean {
    if (this.folha) this.folha = '';
    else if (this.marcacao) this.marcacao = null;
    else if (this.desenhando) this.desenhando = '';
    else if (this.menu) this.menu = null;
    else if (this.gaveta) this.gaveta = false;
    else if (this.selecao.length) this.selecao = [];
    else return false;
    return true;
  }

  // ----- Conteúdo -----

  registrarDisciplinas(ids: IdDisciplina[]) {
    if (ids.some((id) => !this.carregadas.has(id))) this.carregadas = new Set([...this.carregadas, ...ids]);
  }

  /** Tudo que a montagem usa já está baixado e registrado. */
  pronto(dados: DadosCena3d) {
    return disciplinasDe(dados).every((id) => this.carregadas.has(id));
  }

  /** A montagem que vale agora: a salva no bloco ou a cópia provisória da cena pronta. */
  efetiva(dados: DadosCena3d): MontagemCena | null {
    if (!this.pronto(dados)) return null;
    if (dados.montagem) return dados.montagem;
    return this.provisoria?.cena === dados.cena ? this.provisoria.montagem : null;
  }

  /** Baixa só as disciplinas que o bloco usa e, se ainda não há montagem própria, prepara a cópia provisória. */
  async preparar(dados: DadosCena3d) {
    const chave = `${dados.cena}|${dados.montagem ? 'm' : 'c'}|${disciplinasDe(dados)}`;
    if (chave === this.pedido) return;
    this.pedido = chave;
    try {
      const { carregarDisciplinas } = await import('../../cenas3d/carregar.js');
      const disciplinas = await carregarDisciplinas(disciplinasDe(dados));
      if (chave !== this.pedido) return;
      if (!dados.montagem) {
        const definicao = disciplinas.flatMap((d) => d.scenes).find((c) => c.id === dados.cena);
        const { montagemDeCena } = await import('../../cenas3d/montagem');
        if (chave !== this.pedido) return;
        this.provisoria = definicao ? { cena: dados.cena, montagem: montagemDeCena(definicao) } : null;
      }
      this.registrarDisciplinas(disciplinas.map((d) => d.id));
      this.erro = '';
    } catch (erro) {
      this.pedido = '';
      this.erro = erro instanceof Error ? erro.message : String(erro);
    }
  }

  /**
   * Aplica uma transformação à montagem efetiva e a grava no bloco, o que cria `montagem` na primeira edição.
   * Com `grupo` (o nome do controle), um arraste inteiro vira um só passo do desfazer.
   */
  editar(dados: DadosCena3d, atualizar: Atualizar, transformar: (montagem: MontagemCena) => MontagemCena, grupo = '') {
    const base = this.efetiva(dados);
    if (!base) return;
    const montagem = transformar(base);
    if (montagem === base) return;
    this.guardar(dados, grupo);
    atualizar({ montagem });
  }

  /** Troca a cena inteira: uma pronta (`montagem` ausente) ou uma montagem própria, como a cena em branco. */
  trocar(dados: DadosCena3d, atualizar: Atualizar, nova: Conteudo) {
    this.guardar(dados);
    this.aplicar(atualizar, nova);
  }

  /** Mexe nas etapas (criar, duplicar, reordenar, remover) como um passo só do desfazer, levando a etapa inicial junto. */
  editarEtapas(
    dados: DadosCena3d,
    atualizar: Atualizar,
    { montagem, mapa }: { montagem: MontagemCena; mapa: (indice: number) => number },
    selecionar: number,
  ) {
    if (!this.efetiva(dados)) return;
    this.guardar(dados);
    this.etapa = selecionar;
    const inicial = Math.min(Math.max(0, mapa(dados.etapa)), montagem.etapas.length - 1);
    atualizar({ montagem, etapa: inicial });
  }

  get podeDesfazer() {
    return this.passado.length > 0;
  }
  get podeRefazer() {
    return this.futuro.length > 0;
  }
  desfazer(dados: DadosCena3d, atualizar: Atualizar) {
    const anterior = this.passado.at(-1);
    if (!anterior) return;
    this.passado = this.passado.slice(0, -1);
    this.futuro = [...this.futuro, this.conteudo(dados)];
    this.aplicar(atualizar, anterior);
  }
  refazer(dados: DadosCena3d, atualizar: Atualizar) {
    const proximo = this.futuro.at(-1);
    if (!proximo) return;
    this.futuro = this.futuro.slice(0, -1);
    this.passado = [...this.passado, this.conteudo(dados)];
    this.aplicar(atualizar, proximo);
  }

  private conteudo({ cena, etapa, montagem }: DadosCena3d): Conteudo {
    return { cena, etapa, montagem };
  }
  private guardar(dados: DadosCena3d, chave = '') {
    const quando = performance.now();
    const continua =
      chave && chave === this.ultimoGrupo.chave && quando - this.ultimoGrupo.quando < JANELA_DE_AGRUPAMENTO_MS;
    this.ultimoGrupo = { chave, quando };
    if (continua) return;
    this.passado = [...this.passado, this.conteudo(dados)].slice(-PASSOS_GUARDADOS);
    this.futuro = [];
  }
  private aplicar(atualizar: Atualizar, { cena, etapa, montagem }: Conteudo) {
    this.ultimoGrupo = { chave: '', quando: 0 };
    this.soltarTudo();
    const total = montagem ? montagem.etapas.length : nomesDasEtapas({ cena }).length;
    this.etapa = Math.min(this.etapa, Math.max(0, total - 1));
    atualizar({ cena, etapa, ...(montagem && { montagem }) }, montagem ? [] : ['montagem']);
  }
}

export const uiCena3d = new UiCena3d();
