// AUTOSAVE DO DECK (F1) E O ARQUIVO QUE MUDA POR FORA (F5).
//
// O plano (§4) pede as duas pontas: "Salvar é automático (com atraso)" e um evento
// `deck:mudou` do watcher quando o `deck.ndjson` muda POR FORA (uma IA editando o
// arquivo). Este singleton é as duas:
//
// - `#gravarComAtraso`: a cada mudança do deck, grava depois de 800 ms;
// - `#abrirOQueJaExiste`: ao abrir a página, carrega o que já está no disco;
// - `#ouvirOArquivo`: no evento do watcher, LÊ e PÕE NA TELA — é isto que faz
//   "escrever no ndjson" aparecer sem recarga. Arquivo que não abre NÃO substitui a
//   tela, e o aviso diz por quê (o plano: "arquivo ilegível não substitui o deck").
// - `#monitorarPastaLocal`: no modo navegador, verifica a pasta conectada e resolve
//   divergências por revisão antes de espelhar qualquer lado.
//
// Regra de quem manda: o ARQUIVO. Quando ele muda por fora, a gravação pendente é
// cancelada e a tela se dobra ao disco — a mesma regra do 409 no `PUT`.
//
// `$effect.root` porque isto não é componente: o autosave vive enquanto a página
// viver (por isso é iniciado no `main.ts`, não montado como tag). Só no dev: a API é
// um plugin do Vite (`apply: 'serve'`), então quem inicia confere `import.meta.env.DEV`.
import { idioma, t } from '../state/idioma.svelte';
import { slugDoTitulo } from '../deck/projetos';
import { abrir, paraNDJSON } from '../deck/ndjson';
import { clonarJson } from '../deck/clonarJson';
import { copiarImagensComparacaoNoDeck } from '../blocos/comparacao/arquivos';
import { copiarImagensVazadoNoDeck } from '../blocos/vazado/copia';
import { copiarAssetsObjeto3dNoDeck } from '../blocos/objeto3d/arquivos';
import { copiarImagensDispositivoNoDeck } from '../blocos/dispositivo/copia';
import { editor } from '../state/editor.svelte';
import { excluirProjeto, lerProjeto, renomearProjeto, salvarProjeto } from './api';
import { modoArmazenamento } from './modoArmazenamento.svelte';
import { pastaLocal } from './pastaLocal.svelte';
import { monitorFonte } from './monitorFonte.svelte';
import { Sincronizacao } from './sincronizacao';
import { armazenamentoLocal } from '../windows/armazenamento';
import { debugSync } from '../debugSync';

export type EstadoDoSalvamento = 'inicial' | 'salvando' | 'salvo' | 'conflito' | 'sem-servidor';

/** De onde veio a leitura do disco. Muda só o que o aviso diz. */
type Origem = 'inicial' | 'evento' | 'conflito';
type Conflito = {
  nome: string;
  texto: string;
  revisao: string;
  origem: 'armazenamento' | 'pasta-local';
  revisaoPasta?: string | null;
};

/** O atraso do autosave: o bastante para não gravar a cada tecla. */
const ATRASO = 800;
/** Quanto tempo o aviso de sucesso fica na tela (o de erro fica até fechar). */
const DURACAO_DO_AVISO = 6000;
const CHAVE_PROJETO_ATIVO = 'nuwell-novo-frontend:active-project';
const armazenamento = armazenamentoLocal();

function lerProjetoAtivo(): string | null {
  const nome = armazenamento.ler(CHAVE_PROJETO_ATIVO)?.trim();
  return nome && !nome.includes('/') && !nome.includes('\\') ? nome : null;
}

function mensagemDoErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro);
}

class Autossave {
  estado = $state<EstadoDoSalvamento>('inicial');
  /** O nome da pasta do projeto. Vazio enquanto nenhum projeto foi aberto ou criado. */
  nome = $state('');
  /** Quando foi o último salvamento. */
  em = $state<number | null>(null);
  /** O último problema, para o `title` do indicador do cabeçalho. */
  problema = $state('');
  /** A primeira leitura terminou (até lá não se grava: o deck da tela é o de exemplo). */
  pronto = $state(false);
  /** O aviso VISÍVEL de que a tela mudou por causa do arquivo (ou de que ele foi recusado). */
  aviso = $state<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  conflito = $state<Conflito | null>(null);

  #revisao: string | null = null;
  #sync: Sincronizacao | null = null;
  #gravando = false;
  #bloqueadoPorConflito = false;
  #pausadoParaDashboard = $state(false);
  #geracao = 0;
  #ultimoSalvo = '';
  #timer: ReturnType<typeof setTimeout> | undefined;
  #iniciado = false;
  #tokenDoAviso = 0;
  #ultimaRevisaoPasta = new Map<string, string | null>();
  #avisouPermissaoPasta = false;
  #avisarPrimeiraLeitura!: () => void;
  /**
   * Resolve quando a primeira leitura do disco termina — achando projeto ou não.
   * O `main.ts` espera por ela antes de montar: assim a tela já nasce no deck (e no
   * slide) do projeto, sem mostrar o deck de exemplo e pular.
   */
  readonly primeiraLeitura = new Promise<void>(resolve => { this.#avisarPrimeiraLeitura = resolve; });

  /** Texto do indicador no idioma atual: literal em pt-BR, catálogo de i18n nos outros. */
  #rotulo(ptBR: string, chave: string): string {
    return idioma.atual === 'pt-BR' ? ptBR : t(chave);
  }

  /** O que o cabeçalho escreve. */
  get mensagem(): string {
    switch (this.estado) {
      case 'salvando': return this.#rotulo('Salvando…', 'save.saving');
      case 'salvo': return this.#rotulo('Salvo', 'save.saved');
      case 'conflito': return this.#rotulo('Mudou no disco', 'save.conflict');
      case 'sem-servidor': return this.#rotulo('Sem servidor', 'save.offline');
      default: return '';
    }
  }

  /** O caminho do arquivo, como o usuário o vê. */
  get caminho(): string {
    const base = pastaLocal.ativa ? pastaLocal.nome : (modoArmazenamento.ehNavegador ? 'navegador/' : 'projetos/');
    return this.nome ? `${base}${this.nome}/deck.ndjson` : '';
  }

  /** Liga o autosave e o ouvinte do arquivo. Chamado uma vez, no `main.ts`, só no dev. */
  iniciar() {
    if (this.#iniciado) return;
    this.#iniciado = true;
    void pastaLocal.restaurar();
    this.#ouvirOArquivo();
    this.#gravarAoSair();
    $effect.root(() => {
      this.#abrirOQueJaExiste();
      this.#gravarComAtraso();
      this.#monitorarPastaLocal();
    });
  }

  /**
   * O deck só é gravado 800 ms depois da última edição. Ao fechar, recarregar ou esconder a aba nesse
   * intervalo, a edição se perderia: grava a pendência na saída (o PUT usa `keepalive`).
   */
  #gravarAoSair() {
    if (typeof window === 'undefined') return;
    const sair = () => {
      if (!this.pronto) return;
      const texto = this.#textoAtual();
      if (texto !== null && texto !== this.#ultimoSalvo) void this.flush();
    };
    window.addEventListener('pagehide', sair);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') sair();
    });
  }

  /** Há edição ainda não gravada (o texto do deck difere do último salvo). Usado pelos testes de navegador. */
  get pendente(): boolean {
    if (!this.pronto) return false;
    const texto = this.#textoAtual();
    return texto !== null && texto !== this.#ultimoSalvo;
  }

  fecharAviso() {
    this.#tokenDoAviso++;
    this.aviso = null;
  }

  /** Serializa o deck da tela; se nem isso funciona, o estado vira `sem-servidor`. */
  #textoAtual(): string | null {
    try {
      return editor.paraNDJSON();
    } catch (erro) {
      this.#semServidor(erro);
      return null;
    }
  }

  /** Grava qualquer edição pendente antes de uma operação externa trocar o deck. */
  async flush(motivo = 'manual'): Promise<boolean> {
    clearTimeout(this.#timer);
    if (!this.pronto || this.#bloqueadoPorConflito) return false;
    const texto = this.#textoAtual();
    if (texto === null) return false;
    debugSync('editor:flush', {
      motivo,
      nome: this.nome,
      storage: modoArmazenamento.ehNavegador ? 'indexeddb' : 'api-local',
      revisao: this.#revisao,
      pendente: texto !== this.#ultimoSalvo,
      bytes: texto.length,
    });
    while (this.#gravando) await new Promise(resolve => setTimeout(resolve, 25));
    await this.#salvar(texto);
    return this.estado !== 'sem-servidor' && this.estado !== 'conflito';
  }

  #nomeDoProjeto(): string {
    return this.nome || slugDoTitulo(editor.title);
  }

  #definirProjetoAtivo(nome: string | null) {
    if (nome) armazenamento.gravar(CHAVE_PROJETO_ATIVO, nome);
    else armazenamento.remover(CHAVE_PROJETO_ATIVO);
  }

  #interromperSessaoAtiva(fecharSocket = true) {
    clearTimeout(this.#timer);
    this.#geracao++;
    this.#bloqueadoPorConflito = false;
    this.conflito = null;
    if (fecharSocket) {
      this.#sync?.fechar();
      this.#sync = null;
    }
  }

  #sincronizarUrlProjeto(nome: string | null) {
    const url = new URL(location.href);
    if (nome) url.searchParams.set('projeto', nome);
    else url.searchParams.delete('projeto');
    history.replaceState(history.state, '', url);
  }

  /**
   * Lê o arquivo e põe na tela. É a PORTA ÚNICA: a abertura da página, o evento do
   * watcher e o conflito do 409 passam todos por aqui, então a regra de "o arquivo
   * manda" e a de "arquivo ilegível não substitui a tela" valem para os três.
   */
  async aplicarDoDisco(nome: string, origem: Origem): Promise<boolean> {
    debugSync('editor:load-start', {
      nome,
      origem,
      storage: modoArmazenamento.ehNavegador ? 'indexeddb' : 'api-local',
    });
    const projeto = await lerProjeto(nome, { paraEditor: true });
    if (!projeto) {
      debugSync('editor:load-missing', { nome, origem });
      return false;
    }
    const resultado = editor.abrirNDJSON(projeto.texto);
    if (!resultado.ok) {
      this.problema = resultado.erro;
      this.#avisar('erro', `O arquivo não abre e a tela ficou como estava — ${resultado.erro}`);
      return false;
    }
    this.nome = nome;
    this.#definirProjetoAtivo(nome);
    // "Salvo" ao LER do disco: a base é o texto RE-SERIALIZADO pelo editor (não o
    // do disco, que pode diferir em formatação) e `em` não muda, pois nada foi gravado.
    this.#revisao = projeto.revisao;
    this.#conectar(nome, projeto.texto, projeto.revisao);
    if (modoArmazenamento.ehServidor) void monitorFonte.carregar(nome);
    this.#ultimoSalvo = editor.paraNDJSON();
    this.estado = 'salvo';
    this.problema = '';
    debugSync('editor:load-done', {
      nome,
      origem,
      revisao: projeto.revisao,
      bytes: projeto.texto.length,
      slides: editor.slides.length,
    });
    if (origem !== 'inicial') {
      this.#avisar('ok', origem === 'evento'
        ? `O arquivo mudou: a tela mostra o que está em ${this.caminho}.`
        : `Outra sessão gravou antes: a tela mostra o que está em ${this.caminho}.`);
    }
    return true;
  }

  /** Troca de projeto só depois da gravação atômica da importação. */
  adotarImportacao(projeto: { nome: string; texto: string; revisao: string }) {
    this.#interromperSessaoAtiva(false);
    const result = editor.abrirNDJSON(projeto.texto);
    if (!result.ok) throw new Error(result.erro);
    editor.active = 0;
    this.nome = projeto.nome;
    this.#definirProjetoAtivo(projeto.nome);
    // "Salvo" ao ADOTAR uma importação já gravada: além do básico, libera o autosave
    // (`pronto`), espelha na pasta local e põe o projeto na URL. Não zera `em`.
    this.#revisao = projeto.revisao;
    this.#ultimoSalvo = editor.paraNDJSON();
    this.pronto = true;
    this.estado = 'salvo';
    this.problema = '';
    this.fecharAviso();
    this.#conectar(projeto.nome, projeto.texto, projeto.revisao);
    if (modoArmazenamento.ehServidor) void monitorFonte.carregar(projeto.nome);
    void this.#sincronizarPastaAposSalvar(projeto.nome, this.#ultimoSalvo, projeto.revisao);
    this.#sincronizarUrlProjeto(projeto.nome);
  }

  /** Suspende autosave e fecha o WebSocket ao entrar no Dashboard dedicado. */
  async pausarParaDashboard(): Promise<void> {
    if (this.pronto && !this.#pausadoParaDashboard && !this.#bloqueadoPorConflito && this.nome) {
      await this.flush('dashboard-exit');
    }
    this.#pausadoParaDashboard = true;
    clearTimeout(this.#timer);
    this.#sync?.fechar();
    this.#sync = null;
    monitorFonte.limpar();
  }

  /** Retoma a sessão do editor ao sair do Dashboard sem trocar de projeto. */
  retomarDoDashboard() {
    this.#pausadoParaDashboard = false;
    if (this.nome && this.#revisao) {
      try {
        this.#conectar(this.nome, editor.paraNDJSON(), this.#revisao);
      } catch { /* fallback HTTP */ }
    }
  }

  /** Abre outro projeto já salvo no disco e atualiza a URL. */
  async abrirProjetoExistente(nome: string): Promise<boolean> {
    this.#pausadoParaDashboard = false;
    this.#interromperSessaoAtiva();
    try {
      const ok = await this.aplicarDoDisco(nome, 'inicial');
      if (ok) this.#sincronizarUrlProjeto(nome);
      return ok;
    } catch (erro) {
      this.#semServidor(erro);
      return false;
    }
  }

  /** Cria um novo projeto (em branco ou copiando os slides atuais) e o define como projeto ativo. */
  async criarNovoProjeto(nomeOuTitulo: string, copiarSlidesAtuais = false): Promise<{ ok: true; nome: string } | { ok: false; erro: string }> {
    const slug = slugDoTitulo(nomeOuTitulo);
    try {
      const existente = await lerProjeto(slug).catch(() => null);
      if (existente) {
        return { ok: false, erro: `Já existe um projeto em "projetos/${slug}". Escolha outro nome.` };
      }
      let texto: string;
      let revisao: string;
      if (copiarSlidesAtuais) {
        const original = editor.paraNDJSON();
        const origemAtiva = this.nome;
        const aberto = abrir(original);
        if (!aberto.ok) return { ok: false, erro: aberto.erro };
        let copia: typeof aberto.deck;
        try {
          copia = await copiarImagensComparacaoNoDeck(aberto.deck, this.#nomeDoProjeto(), slug);
          copia = await copiarImagensDispositivoNoDeck(copia, this.#nomeDoProjeto(), slug);
          copia = await copiarImagensVazadoNoDeck(copia, this.#nomeDoProjeto(), slug);
          copia = await copiarAssetsObjeto3dNoDeck(copia, this.#nomeDoProjeto(), slug);
        }
        catch (erro) { return { ok: false, erro: mensagemDoErro(erro) }; }
        if (this.nome !== origemAtiva || editor.paraNDJSON() !== original) return { ok: false, erro: 'A apresentação mudou durante a cópia. Tente novamente.' };
        copia.titulo = nomeOuTitulo.trim() || slug;
        texto = paraNDJSON(copia);
        const salvo = await salvarProjeto(slug, texto, null);
        if (!salvo.ok) return { ok: false, erro: salvo.erro };
        revisao = salvo.revisao;
        if (this.nome !== origemAtiva || editor.paraNDJSON() !== original) return { ok: false, erro: 'A cópia foi salva, mas a apresentação aberta mudou. Abra a cópia pelo espaço de trabalho.' };
        this.#interromperSessaoAtiva();
        editor.replaceSlides(copia.slides);
        editor.title = copia.titulo;
      } else {
        this.#interromperSessaoAtiva();
        editor.newBlankDeck(nomeOuTitulo.trim() || slug);
        texto = editor.paraNDJSON();
        const salvo = await salvarProjeto(slug, texto, null);
        if (!salvo.ok) return { ok: false, erro: salvo.erro };
        revisao = salvo.revisao;
      }
      this.nome = slug;
      this.#definirProjetoAtivo(slug);
      // "Salvo" ao CRIAR: a base é o `texto` enviado (acabou de ser gravado) e `em` é
      // atualizado; conecta o socket e espelha na pasta local.
      this.#revisao = revisao;
      this.#ultimoSalvo = texto;
      this.pronto = true;
      this.estado = 'salvo';
      this.problema = '';
      this.em = Date.now();
      this.fecharAviso();
      this.#conectar(slug, texto, revisao);
      void this.#sincronizarPastaAposSalvar(slug, texto, revisao);
      this.#sincronizarUrlProjeto(slug);
      return { ok: true, nome: slug };
    } catch (erro) {
      this.#semServidor(erro);
      return { ok: false, erro: mensagemDoErro(erro) };
    }
  }

  /** Renomeia a pasta do projeto no disco e atualiza referências de imagem e URL. */
  async renomearProjetoNoDisco(origem: string, novoNome: string): Promise<{ ok: true; nome: string } | { ok: false; erro: string }> {
    const slug = slugDoTitulo(novoNome);
    try {
      const resultado = await renomearProjeto(origem, slug);
      if (!resultado.ok) return resultado;
      if (this.nome === origem) {
        this.#interromperSessaoAtiva();
        if (resultado.texto !== this.#ultimoSalvo) {
          const aplicado = editor.aplicarDocumentoRemoto(resultado.texto);
          if (!aplicado.ok) {
            this.#marcarConflito(`O arquivo renomeado não abre: ${aplicado.erro}`, { nome: resultado.nome, texto: resultado.texto, revisao: resultado.revisao });
            return { ok: false, erro: aplicado.erro };
          }
        }
        // "Salvo" ao RENOMEAR: o disco já tem o conteúdo; a base é re-serializada e
        // só o nome, a revisão e a URL mudam (sem `em`, sem espelho na pasta local).
        this.nome = resultado.nome;
        this.#definirProjetoAtivo(resultado.nome);
        this.#revisao = resultado.revisao;
        this.#ultimoSalvo = editor.paraNDJSON();
        this.#conectar(resultado.nome, resultado.texto, resultado.revisao);
        this.#sincronizarUrlProjeto(resultado.nome);
      }
      return { ok: true, nome: resultado.nome };
    } catch (erro) {
      this.#semServidor(erro);
      return { ok: false, erro: mensagemDoErro(erro) };
    }
  }

  /** Exclui um projeto do disco. Se era o projeto aberto, limpa o editor para um estado novo. */
  async excluirProjetoDoDisco(nome: string): Promise<{ ok: true } | { ok: false; erro: string }> {
    const eraAtual = this.nome === nome;
    if (eraAtual) this.#interromperSessaoAtiva();
    try {
      const res = await excluirProjeto(nome);
      if (!res.ok) return res;
      void pastaLocal.removerProjetoLocal(nome);
      if (eraAtual) {
        this.nome = '';
        this.#definirProjetoAtivo(null);
        this.#revisao = null;
        editor.clearSlides();
        this.#ultimoSalvo = editor.paraNDJSON();
        this.estado = 'inicial';
        this.problema = '';
        this.#sincronizarUrlProjeto(null);
        this.#avisar('ok', `Projeto "${nome}" excluído do disco.`);
      }
      return { ok: true };
    } catch (erro) {
      this.#semServidor(erro);
      return { ok: false, erro: mensagemDoErro(erro) };
    }
  }

  /** Desvincula uma apresentação já excluída sem recriá-la pelo autosave. */
  desvincularApresentacao(nome: string) {
    if (this.nome !== nome) return;
    this.#interromperSessaoAtiva();
    this.nome = '';
    this.#definirProjetoAtivo(null);
    this.#revisao = null;
    editor.newBlankDeck(idioma.atual === 'pt-BR' ? 'Nova apresentação' : 'New presentation');
    this.#ultimoSalvo = editor.paraNDJSON();
    this.estado = 'inicial';
    this.problema = '';
    this.#sincronizarUrlProjeto(null);
  }

  /** Força a gravação imediata do estado atual no disco. */
  async forcarSalvar(): Promise<boolean> {
    clearTimeout(this.#timer);
    const texto = this.#textoAtual();
    if (texto === null) return false;
    await this.#salvar(texto);
    return this.estado === 'salvo';
  }

  #conectar(nome: string, texto: string, revisao: string) {
    if (modoArmazenamento.ehNavegador) return;
    if (this.#sync?.nome === nome) {
      this.#sync.sincronizarLocal(texto, revisao);
      return;
    }
    try {
      this.#sync?.fechar();
      this.#sync = new Sincronizacao(nome, texto, revisao, (remote, revision) => {
        if (this.nome !== nome || revision === this.#revisao) return;
        this.#revisao = revision;
        const localCanonico = editor.paraNDJSON();
        // "Salvo" ao receber eco idêntico do servidor: só a base e o estado mudam;
        // não há gravação, então nada de `em`, aviso ou espelho.
        if (remote.trim() === localCanonico.trim()) {
          this.#ultimoSalvo = localCanonico;
          this.estado = 'salvo';
          return;
        }
        if (localCanonico !== this.#ultimoSalvo) {
          this.#marcarConflito('O projeto mudou enquanto havia uma edição local pendente. Escolha qual versão manter.', { nome, texto: remote, revisao: revision });
          return;
        }
        clearTimeout(this.#timer);
        const result = editor.aplicarDocumentoRemoto(remote);
        if (!result.ok) { this.#avisar('erro', result.erro); return; }
        // "Salvo" ao absorver mudança remota: a base é o que a tela passou a mostrar
        // (re-serializado), com aviso ao usuário; `#revisao` já foi atualizada acima.
        this.#ultimoSalvo = editor.paraNDJSON();
        this.estado = 'salvo';
        this.#avisar('ok', 'O projeto foi atualizado por outra sessão ou pelo arquivo.');
      }, error => this.#avisar('erro', error), () => {
        if (this.nome !== nome || !this.pronto || this.#bloqueadoPorConflito) return;
        if (editor.paraNDJSON() === this.#ultimoSalvo) return;
        clearTimeout(this.#timer);
        this.estado = 'salvando';
        this.#timer = setTimeout(() => { void this.#salvar(editor.paraNDJSON()); }, ATRASO);
      }, evento => monitorFonte.receberEventoWs(evento));
    } catch (erro) {
      this.#sync = null;
      this.#semServidor(erro);
    }
  }

  /** O `deck:mudou` do plugin: o arquivo mudou POR FORA. */
  #ouvirOArquivo() {
    if (!import.meta.hot) return;
    import.meta.hot.on('deck:mudou', (dados: unknown) => {
      if (this.#sync?.pronta) return;
      const evento = dados as { nome?: unknown; revisao?: unknown; existe?: unknown } | null;
      if (!evento || typeof evento.nome !== 'string') return;
      const nomeEvento = evento.nome;
      if (nomeEvento !== this.#nomeDoProjeto()) return;
      if (evento.existe !== true) return;
      if (typeof evento.revisao === 'string' && evento.revisao === this.#revisao) return;
      if (!this.pronto) return;
      if (editor.paraNDJSON() !== this.#ultimoSalvo) {
        void lerProjeto(nomeEvento, { paraEditor: true }).then(projeto => {
          if (projeto) this.#marcarConflito('O arquivo mudou enquanto havia uma edição local pendente. Escolha qual versão manter.', { nome: nomeEvento, texto: projeto.texto, revisao: projeto.revisao });
        }).catch(erro => this.#avisar('erro', String(erro)));
        return;
      }
      clearTimeout(this.#timer);
      void this.aplicarDoDisco(nomeEvento, 'evento').catch(erro => this.#semServidor(erro));
    });
  }

  /** Ao abrir a página: o que já está no disco vira o deck da tela. */
  #abrirOQueJaExiste() {
    $effect(() => {
      if (this.pronto) return;
      const urlAtual = new URL(location.href);
      const emDashboard =
        urlAtual.pathname === '/projetos' ||
        urlAtual.pathname === '/projetos/' ||
        urlAtual.searchParams.get('tela') === 'projetos';
      const nomePedido = urlAtual.searchParams.get('projeto');
      const nomeSalvo = lerProjetoAtivo();
      const nome = nomePedido || nomeSalvo || this.#nomeDoProjeto();
      let vivo = true;
      void (async () => {
        try {
          if (emDashboard) {
            this.#pausadoParaDashboard = true;
            return;
          }
          const abriu = await this.aplicarDoDisco(nome, 'inicial');
          if (abriu && !nomePedido) this.#sincronizarUrlProjeto(nome);
          if (!abriu && !nomePedido && nomeSalvo) {
            this.#definirProjetoAtivo(null);
            await this.aplicarDoDisco(this.#nomeDoProjeto(), 'inicial');
          }
        } catch (erro) {
          this.#semServidor(erro);
        } finally {
          if (vivo) this.pronto = true;
          this.#avisarPrimeiraLeitura();
        }
      })();
      return () => { vivo = false; };
    });
  }

  /** Persiste alterações explícitas de cabeçalho (ex.: dimensões do slide) mesmo em Modo Fonte ao Vivo. */
  salvarPreferenciasDoDeck() {
    if (!this.pronto || this.#bloqueadoPorConflito || this.#pausadoParaDashboard) return;
    let texto: string;
    try { texto = editor.paraNDJSON(); }
    catch { return; }
    if (texto === this.#ultimoSalvo) return;
    clearTimeout(this.#timer);
    this.estado = 'salvando';
    this.#timer = setTimeout(() => { void this.#salvar(texto); }, ATRASO);
  }

  /** A cada mudança do deck, agenda uma gravação. */
  #gravarComAtraso() {
    $effect(() => {
      let documento: ReturnType<typeof editor.documentoAtual>;
      try {
        documento = clonarJson(editor.documentoAtual());
      } catch (erro) {
        clearTimeout(this.#timer);
        this.#semServidor(erro);
        return;
      }

      if (!this.pronto || this.#bloqueadoPorConflito || this.#pausadoParaDashboard || monitorFonte.ativo) return;
      clearTimeout(this.#timer);
      this.#timer = setTimeout(() => {
        if (!this.pronto || this.#bloqueadoPorConflito || this.#pausadoParaDashboard || monitorFonte.ativo) return;
        let texto: string;
        try {
          texto = paraNDJSON(documento);
        } catch (erro) {
          this.#semServidor(erro);
          return;
        }
        if (texto === this.#ultimoSalvo) return;
        this.estado = 'salvando';
        void this.#salvar(texto);
      }, ATRASO);
      return () => clearTimeout(this.#timer);
    });
  }

      #monitorarPastaLocal() {
        $effect(() => {
          const nome = this.nome;
          const pronto = this.pronto;
          const navegador = modoArmazenamento.ehNavegador;
          const pastaAtiva = pastaLocal.ativa;
          const permissao = pastaLocal.permissaoConcedida;
          const pausado = this.#pausadoParaDashboard;
          if (!navegador || !pronto || !nome || !pastaAtiva || pausado) return;

          this.#ultimaRevisaoPasta.delete(nome);
          let vivo = true;
          let timer: ReturnType<typeof setTimeout> | undefined;
          const verificar = async () => {
            if (!vivo) return;
            if (!permissao) {
              if (!this.#avisouPermissaoPasta) {
                this.#avisouPermissaoPasta = true;
                this.#avisar('erro', 'A permissão da pasta local expirou. Reconecte a pasta para retomar a sincronização.');
              }
            } else {
              this.#avisouPermissaoPasta = false;
              if (!pastaLocal.escrevendo && !this.#gravando) {
                try {
                  await this.#verificarPastaLocal(nome);
                } catch (erro) {
                  this.#avisar(
                    'erro',
                    `Não foi possível verificar ${pastaLocal.nome}${nome}/deck.ndjson: ${mensagemDoErro(erro)}`,
                  );
                }
              }
            }
            if (vivo) timer = setTimeout(() => { void verificar(); }, 1200);
          };
          void verificar();
          return () => {
            vivo = false;
            if (timer) clearTimeout(timer);
          };
        });
      }

      async #verificarPastaLocal(nome: string) {
        if (!this.pronto || this.#pausadoParaDashboard || this.#gravando || !this.#revisao) return;
        const [deck, sincronizado] = await Promise.all([
          pastaLocal.lerDeck(nome),
          pastaLocal.lerSincronizacaoDeck(nome),
        ]);
        const revisaoArquivo = deck?.revisao ?? null;
        const anterior = this.#ultimaRevisaoPasta.get(nome);
        if (this.#ultimaRevisaoPasta.has(nome) && anterior === revisaoArquivo) return;
        if (this.#bloqueadoPorConflito && this.conflito?.origem !== 'pasta-local') return;

        this.#ultimaRevisaoPasta.set(nome, revisaoArquivo);
        debugSync('folder:change-detected', {
          nome,
          revisaoArquivo,
          revisaoArmazenamento: this.#revisao,
          revisaoArquivoBase: sincronizado?.revisaoArquivo ?? null,
          revisaoArmazenamentoBase: sincronizado?.revisaoArmazenamento ?? null,
        });
        if (this.#bloqueadoPorConflito) {
          this.#conflitarComPasta(
            this.#rotulo(
              'O arquivo mudou novamente enquanto o conflito aguardava resolução. Escolha de novo qual versão manter.',
              'The file changed again while the conflict was awaiting resolution. Choose again which version to keep.',
            ),
            nome,
            deck,
            this.#revisao,
          );
          return;
        }
        const textoAtual = editor.paraNDJSON();
        const edicaoPendente = textoAtual !== this.#ultimoSalvo;

        if (!deck) {
          if (sincronizado) {
            this.#conflitarComPasta(
              this.#rotulo(
                'O deck foi removido da pasta local. Escolha se quer recriá-lo com a versão do editor.',
                'The deck was removed from the connected folder. Choose whether to recreate it from the editor version.',
              ),
              nome,
              null,
              this.#revisao,
            );
          } else {
              await this.#sincronizarPastaAposSalvar(nome, this.#ultimoSalvo, this.#revisao);
          }
          return;
        }

        const arquivoMudou = !sincronizado || revisaoArquivo !== sincronizado.revisaoArquivo;
        const armazenamentoMudou = !sincronizado || this.#revisao !== sincronizado.revisaoArmazenamento;
        if (!sincronizado && deck.texto === this.#ultimoSalvo) {
          await pastaLocal.registrarSincronizacaoDeck(nome, this.#revisao, deck.revisao);
          return;
        }
        if (!arquivoMudou && !armazenamentoMudou) return;
        if (!arquivoMudou && armazenamentoMudou && !edicaoPendente) {
          await this.#sincronizarPastaAposSalvar(nome, textoAtual, this.#revisao);
          return;
        }
        if (arquivoMudou && sincronizado && !armazenamentoMudou && !edicaoPendente) {
          const aberto = abrir(deck.texto);
          if (aberto.ok) {
            await this.#adotarDeckDaPasta(nome, deck, this.#revisao);
            return;
          }
          this.#conflitarComPasta(
            this.#rotulo(
              `O deck da pasta local não é válido: ${aberto.erro}`,
              `The deck in the connected folder is invalid: ${aberto.erro}`,
            ),
            nome,
            deck,
            this.#revisao,
          );
          return;
        }

        this.#conflitarComPasta(
          this.#rotulo(
            'O deck da pasta local e a versão do navegador mudaram. Escolha qual versão manter.',
            'The connected-folder deck and browser version both changed. Choose which version to keep.',
          ),
          nome,
          deck,
          this.#revisao,
        );
      }

      #conflitarComPasta(
        mensagem: string,
        nome: string,
        deck: { texto: string; revisao: string } | null,
        revisaoArmazenamento: string,
      ) {
        debugSync('folder:conflict', {
          nome,
          revisaoArquivo: deck?.revisao ?? null,
          revisaoArmazenamento,
        });
        this.#marcarConflito(mensagem, {
          nome,
          texto: deck?.texto ?? '',
          revisao: revisaoArmazenamento,
          origem: 'pasta-local',
          revisaoPasta: deck?.revisao ?? null,
        });
      }

      async #sincronizarPastaAposSalvar(nome: string, texto: string, revisaoArmazenamento: string) {
        if (!pastaLocal.ativa) return;
        debugSync('folder:mirror-check', { nome, revisaoArmazenamento, bytes: texto.length });
        if (!modoArmazenamento.ehNavegador) {
          const resultado = await pastaLocal.espelharDeck(nome, texto);
          if (!resultado.ok) this.#avisar('erro', `Salvo no servidor, mas não foi possível espelhar a pasta local: ${resultado.erro}`);
          return;
        }
        try {
          const sincronizado = await pastaLocal.lerSincronizacaoDeck(nome);
          const atual = await pastaLocal.lerDeck(nome);
          if (sincronizado && (atual?.revisao ?? null) !== sincronizado.revisaoArquivo) {
            this.#conflitarComPasta(
              this.#rotulo(
                'A pasta local mudou antes de receber o salvamento. Nenhuma versão foi sobrescrita.',
                'The connected folder changed before this save could be mirrored. Neither version was overwritten.',
              ),
              nome,
              atual,
              revisaoArmazenamento,
            );
            return;
          }
          if (!sincronizado && atual) {
            if (atual.texto === texto) {
              await pastaLocal.registrarSincronizacaoDeck(nome, revisaoArmazenamento, atual.revisao);
              this.#ultimaRevisaoPasta.set(nome, atual.revisao);
              return;
            }
            this.#conflitarComPasta(
              this.#rotulo(
                'Já existe um deck diferente na pasta conectada. Escolha qual versão manter.',
                'A different deck already exists in the connected folder. Choose which version to keep.',
              ),
              nome,
              atual,
              revisaoArmazenamento,
            );
            return;
          }

          const resultado = await pastaLocal.espelharDeck(
            nome,
            texto,
            revisaoArmazenamento,
            sincronizado?.revisaoArquivo ?? null,
          );
          if (!resultado.ok) {
            const atualizado = await pastaLocal.lerDeck(nome);
            this.#conflitarComPasta(resultado.erro, nome, atualizado, revisaoArmazenamento);
            return;
          }
          debugSync('folder:mirror-accepted', { nome, revisaoArmazenamento, revisaoArquivo: resultado.revisao });
          this.#ultimaRevisaoPasta.set(nome, resultado.revisao);
        } catch (erro) {
          this.#avisar(
            'erro',
            this.#rotulo(
              `Salvo no navegador, mas não foi possível sincronizar a pasta local: ${mensagemDoErro(erro)}`,
              `Saved in the browser, but could not sync the connected folder: ${mensagemDoErro(erro)}`,
            ),
          );
        }
      }

      async #adotarDeckDaPasta(
        nome: string,
        deck: { texto: string; revisao: string },
        revisaoBase: string,
      ) {
        const textoEditorInicial = editor.paraNDJSON();
        clearTimeout(this.#timer);
        this.#gravando = true;
        try {
          const salvo = await salvarProjeto(nome, deck.texto, revisaoBase);
          if (!salvo.ok) {
            const atual = await lerProjeto(nome, { paraEditor: true });
            this.#conflitarComPasta(
              `${salvo.erro} ${this.#rotulo('Escolha novamente qual versão manter.', 'Choose again which version to keep.')}`,
              nome,
              await pastaLocal.lerDeck(nome),
              atual?.revisao ?? revisaoBase,
            );
            return;
          }

          this.#revisao = salvo.revisao;
          const arquivoAtual = await pastaLocal.lerDeck(nome);
          if (!arquivoAtual || arquivoAtual.revisao !== deck.revisao) {
            this.#conflitarComPasta(
              this.#rotulo(
                'O arquivo mudou novamente durante a sincronização. Escolha qual versão manter.',
                'The file changed again during synchronization. Choose which version to keep.',
              ),
              nome,
              arquivoAtual,
              salvo.revisao,
            );
            return;
          }
          if (editor.paraNDJSON() !== textoEditorInicial) {
            this.#conflitarComPasta(
              this.#rotulo(
                'O editor mudou durante a sincronização. Escolha qual versão manter.',
                'The editor changed during synchronization. Choose which version to keep.',
              ),
              nome,
              arquivoAtual,
              salvo.revisao,
            );
            return;
          }

          const aplicado = editor.aplicarDocumentoRemoto(deck.texto);
          if (!aplicado.ok) {
            this.#conflitarComPasta(aplicado.erro, nome, arquivoAtual, salvo.revisao);
            return;
          }
          this.#revisao = salvo.revisao;
          this.#ultimoSalvo = editor.paraNDJSON();
          this.#conectar(nome, deck.texto, salvo.revisao);
          await pastaLocal.registrarSincronizacaoDeck(nome, salvo.revisao, deck.revisao);
          this.estado = 'salvo';
          this.problema = '';
          this.#avisar('ok', this.#rotulo(
            'O deck da pasta conectada foi atualizado no navegador.',
            'The connected-folder deck was updated in the browser.',
          ));
        } catch (erro) {
          this.#conflitarComPasta(
            this.#rotulo(
              `Não foi possível aplicar a alteração da pasta local: ${mensagemDoErro(erro)}`,
              `Could not apply the connected-folder change: ${mensagemDoErro(erro)}`,
            ),
            nome,
            deck,
            this.#revisao || revisaoBase,
          );
        } finally {
          this.#gravando = false;
        }
      }
  async #salvar(texto: string) {
    if (this.#bloqueadoPorConflito) return;
    if (this.#gravando) {
      this.#timer = setTimeout(() => { void this.#salvar(editor.paraNDJSON()); }, ATRASO);
      return;
    }
    this.#gravando = true;
    const geracao = this.#geracao;
    const nome = this.#nomeDoProjeto();
    debugSync('editor:save-start', {
      nome,
      storage: modoArmazenamento.ehNavegador ? 'indexeddb' : this.#sync?.pronta ? 'websocket-local' : 'api-local',
      revisaoBase: this.#revisao,
      pendente: texto !== this.#ultimoSalvo,
      bytes: texto.length,
    });
    try {
      const saida = this.#sync?.pronta ? await this.#sync.salvar(texto) : await salvarProjeto(nome, texto, this.#revisao);
      if (geracao !== this.#geracao) return;
      // "Salvo" após PUT/transação aceitos: a base é o `texto` enviado e é o único
      // ponto que espelha na pasta local.
      if (saida.ok) {
        this.#revisao = saida.revisao;
        this.#ultimoSalvo = texto;
        this.nome = nome;
        this.#definirProjetoAtivo(nome);
        this.#conectar(nome, texto, saida.revisao);
        debugSync('editor:save-accepted', { nome, revisao: saida.revisao, bytes: texto.length });
        this.em = Date.now();
        this.problema = '';
        this.estado = 'salvo';
        await this.#sincronizarPastaAposSalvar(nome, texto, saida.revisao);
        return;
      }
      if (saida.conflito) {
        debugSync('editor:save-conflict', { nome, revisaoBase: this.#revisao, error: saida.erro });
        const atual = await lerProjeto(nome, { paraEditor: true });
        // "Salvo" após 409 cujo conteúdo do disco é igual ao nosso (outra sessão
        // gravou o mesmo): usa a revisão do DISCO e não espelha, pois nada novo foi escrito.
        if (atual && atual.texto.trim() === texto.trim()) {
          this.#revisao = atual.revisao;
          this.#ultimoSalvo = texto;
          this.nome = nome;
          this.#definirProjetoAtivo(nome);
          this.#conectar(nome, texto, atual.revisao);
          this.em = Date.now();
          this.problema = '';
          this.estado = 'salvo';
          return;
        }
        if (atual) this.#marcarConflito(`${saida.erro} Escolha qual versão manter.`, { nome, texto: atual.texto, revisao: atual.revisao });
        else this.#marcarConflito(saida.erro);
        return;
      }
      this.#semServidor(new Error(saida.erro));
    } catch (erro) {
      this.#semServidor(erro);
    } finally {
      this.#gravando = false;
    }
  }

  #avisar(tipo: 'ok' | 'erro', texto: string) {
    this.aviso = { tipo, texto };
    const token = ++this.#tokenDoAviso;
    if (tipo === 'ok') {
      setTimeout(() => { if (this.#tokenDoAviso === token) this.aviso = null; }, DURACAO_DO_AVISO);
    }
  }

  #marcarConflito(mensagem: string, conflito?: Omit<Conflito, 'origem'> & { origem?: Conflito['origem'] }) {
    clearTimeout(this.#timer);
    this.#bloqueadoPorConflito = true;
    this.conflito = conflito ? { ...conflito, origem: conflito.origem ?? 'armazenamento' } : null;
    this.estado = 'conflito';
    this.problema = mensagem;
    this.#avisar('erro', mensagem);
  }

  async #resolverConflitoPasta(conflito: Conflito, escolha: 'disco' | 'local') {
    const textoEditorInicial = editor.paraNDJSON();
    debugSync('folder:conflict-resolution-start', {
      nome: conflito.nome,
      escolha,
      revisaoArquivo: conflito.revisaoPasta ?? null,
      revisaoArmazenamento: conflito.revisao,
    });
    const arquivo = await pastaLocal.lerDeck(conflito.nome);
    if ((arquivo?.revisao ?? null) !== conflito.revisaoPasta) {
      this.#conflitarComPasta(
        this.#rotulo(
          'O arquivo mudou novamente. Confira a versão atual e escolha de novo.',
          'The file changed again. Review the current version and choose again.',
        ),
        conflito.nome,
        arquivo,
        conflito.revisao,
      );
      return;
    }

    if (escolha === 'disco') {
      if (!arquivo) {
        this.#marcarConflito(
          this.#rotulo(
            'O arquivo não existe na pasta. Escolha “Salvar minha versão” para recriá-lo.',
            'The file is missing from the folder. Choose “Save my version” to recreate it.',
          ),
          conflito,
        );
        return;
      }
      const aberto = abrir(arquivo.texto);
      if (!aberto.ok) {
        this.#marcarConflito(
          this.#rotulo(
            `A versão da pasta não é válida: ${aberto.erro}`,
            `The folder version is invalid: ${aberto.erro}`,
          ),
          conflito,
        );
        return;
      }

      const salvo = await salvarProjeto(conflito.nome, arquivo.texto, conflito.revisao);
      if (!salvo.ok) {
        const [atual, arquivoAtual] = await Promise.all([
          lerProjeto(conflito.nome, { paraEditor: true }),
          pastaLocal.lerDeck(conflito.nome),
        ]);
        this.#conflitarComPasta(
          `${salvo.erro} ${this.#rotulo('Escolha novamente qual versão manter.', 'Choose again which version to keep.')}`,
          conflito.nome,
          arquivoAtual,
          atual?.revisao ?? conflito.revisao,
        );
        return;
      }

      this.#revisao = salvo.revisao;
      const arquivoAtual = await pastaLocal.lerDeck(conflito.nome);
      if (!arquivoAtual || arquivoAtual.revisao !== arquivo.revisao) {
        this.#conflitarComPasta(
          this.#rotulo(
            'O arquivo mudou durante a resolução. Escolha novamente qual versão manter.',
            'The file changed during conflict resolution. Choose again which version to keep.',
          ),
          conflito.nome,
          arquivoAtual,
          salvo.revisao,
        );
        return;
      }
      if (editor.paraNDJSON() !== textoEditorInicial) {
        this.#conflitarComPasta(
          this.#rotulo(
            'O editor mudou durante a resolução. Escolha novamente qual versão manter.',
            'The editor changed during resolution. Choose again which version to keep.',
          ),
          conflito.nome,
          arquivoAtual,
          salvo.revisao,
        );
        return;
      }

      const aplicado = editor.aplicarDocumentoRemoto(arquivo.texto);
      if (!aplicado.ok) {
        this.#conflitarComPasta(aplicado.erro, conflito.nome, arquivoAtual, salvo.revisao);
        return;
      }
      this.#ultimoSalvo = editor.paraNDJSON();
      this.#conectar(conflito.nome, arquivo.texto, salvo.revisao);
      try {
        await pastaLocal.registrarSincronizacaoDeck(conflito.nome, salvo.revisao, arquivo.revisao);
      } catch (erro) {
        this.#avisar(
          'erro',
          this.#rotulo(
            `Versão aplicada, mas não foi possível registrar a revisão da pasta: ${mensagemDoErro(erro)}`,
            `Version applied, but could not record the folder revision: ${mensagemDoErro(erro)}`,
          ),
        );
      }
      this.#ultimaRevisaoPasta.set(conflito.nome, arquivo.revisao);
      this.#bloqueadoPorConflito = false;
      this.conflito = null;
      this.estado = 'salvo';
      this.problema = '';
      this.fecharAviso();
      return;
    }

    const textoLocal = textoEditorInicial;
    const salvo = await salvarProjeto(conflito.nome, textoLocal, conflito.revisao);
    if (!salvo.ok) {
      const [atual, arquivoAtual] = await Promise.all([
        lerProjeto(conflito.nome, { paraEditor: true }),
        pastaLocal.lerDeck(conflito.nome),
      ]);
      this.#conflitarComPasta(
        `${salvo.erro} ${this.#rotulo('Escolha novamente qual versão manter.', 'Choose again which version to keep.')}`,
        conflito.nome,
        arquivoAtual,
        atual?.revisao ?? conflito.revisao,
      );
      return;
    }

    this.#revisao = salvo.revisao;
    this.#ultimoSalvo = textoLocal;
    this.nome = conflito.nome;
    this.#definirProjetoAtivo(conflito.nome);
    this.em = Date.now();
    const espelhado = await pastaLocal.espelharDeck(
      conflito.nome,
      textoLocal,
      salvo.revisao,
      conflito.revisaoPasta ?? null,
    );
    if (!espelhado.ok) {
      const arquivoAtual = await pastaLocal.lerDeck(conflito.nome);
      this.#conflitarComPasta(espelhado.erro, conflito.nome, arquivoAtual, salvo.revisao);
      return;
    }
    this.#ultimaRevisaoPasta.set(conflito.nome, espelhado.revisao);
    this.#conectar(conflito.nome, textoLocal, salvo.revisao);
    this.#bloqueadoPorConflito = false;
    this.conflito = null;
    this.estado = 'salvo';
    this.problema = '';
    this.fecharAviso();
  }

  async resolverConflito(escolha: 'disco' | 'local') {
    const conflito = this.conflito;
    if (!conflito) return;
    try {
      clearTimeout(this.#timer);
      if (conflito.origem === 'pasta-local') {
        await this.#resolverConflitoPasta(conflito, escolha);
        return;
      }
      const textoLocal = editor.paraNDJSON();
      if (escolha === 'disco') {
        const aberto = abrir(conflito.texto);
        if (!aberto.ok) {
          this.#marcarConflito(`A versão do disco não é válida: ${aberto.erro}`, conflito);
          return;
        }
        this.#sync?.fechar();
        this.#sync = null;
        const result = editor.aplicarDocumentoRemoto(conflito.texto);
        if (!result.ok) {
          this.#marcarConflito(result.erro, conflito);
          return;
        }
        // "Salvo" ao resolver pelo DISCO: a tela já foi dobrada ao arquivo, então a
        // base é re-serializada e `em` não muda; o socket é recriado antes de liberar.
        this.#revisao = conflito.revisao;
        this.#ultimoSalvo = editor.paraNDJSON();
        this.#bloqueadoPorConflito = false;
        this.conflito = null;
        this.#conectar(conflito.nome, conflito.texto, conflito.revisao);
        this.estado = 'salvo';
        this.problema = '';
        this.fecharAviso();
        return;
      }
      const salvo = await salvarProjeto(conflito.nome, textoLocal, conflito.revisao);
      if (!salvo.ok) {
        const atual = await lerProjeto(conflito.nome, { paraEditor: true });
        if (atual) this.#marcarConflito(`${salvo.erro} O arquivo mudou de novo; escolha novamente qual versão manter.`, { nome: conflito.nome, texto: atual.texto, revisao: atual.revisao });
        else this.#marcarConflito(salvo.erro);
        return;
      }
      // "Salvo" ao resolver pela versão LOCAL: gravou-se o `textoLocal` sobre a
      // revisão do conflito; `em` é atualizado e o socket é recriado.
      this.#sync?.fechar();
      this.#sync = null;
      this.#revisao = salvo.revisao;
      this.#ultimoSalvo = textoLocal;
      this.#bloqueadoPorConflito = false;
      this.conflito = null;
      this.#conectar(conflito.nome, textoLocal, salvo.revisao);
      this.nome = conflito.nome;
      this.#definirProjetoAtivo(conflito.nome);
      this.estado = 'salvo';
      this.problema = '';
      this.em = Date.now();
      this.fecharAviso();
    } catch (erro) {
      this.#marcarConflito(`Não foi possível resolver agora: ${mensagemDoErro(erro)}`, conflito);
    }
  }

  #semServidor(erro: unknown) {
    this.estado = 'sem-servidor';
    this.problema = mensagemDoErro(erro);
  }
}

export const autossave = new Autossave();

/** Atalho para o `main.ts`. */
export const iniciarAutossave = () => autossave.iniciar();
