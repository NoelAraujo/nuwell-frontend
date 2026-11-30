import { sessaoEstudio, type EnderecoEstudio } from '../sessao.svelte';
import { estadoEstudio } from '../../state/editorStudio.svelte';
import { editor } from '../../state/editor.svelte';
import { autossave } from '../../projetos/autossave.svelte';
import { slugDoTitulo } from '../../deck/projetos';
import { lerProjeto } from '../../projetos/api';
import {
  persistirTrocasComparacao,
  prepararImagemComparacao,
  type DecisaoAnotacoesComparacao,
  type ImagemComparacaoPreparada,
  type TrocaImagemComparacao,
} from '../../blocos/comparacao/arquivos';
import {
  criarDadosComparacao,
  validarDadosComparacao,
  type AnotacaoComparacao,
  type CamadaComparacao,
  type DadosComparacao,
  type LadoComparacao,
  type PontoComparacao,
} from '../../blocos/comparacao/modelo';

type Decisoes = Partial<Record<LadoComparacao, DecisaoAnotacoesComparacao>>;
type Pendentes = Partial<Record<LadoComparacao, ImagemComparacaoPreparada>>;
type ResultadoAplicacao = { ok: true } | { ok: false; erro: string };

const clonar = <T>(valor: T): T => JSON.parse(JSON.stringify(valor)) as T;
const limitar = (valor: number) => Math.max(0, Math.min(1, valor));
const novoId = () =>
  crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

function dadosDaSessao(): DadosComparacao | null {
  const bloco = sessaoEstudio.rascunho;
  return bloco?.type === 'comparacao' ? bloco.data : null;
}

function mesmoEndereco(a: EnderecoEstudio | null, b: EnderecoEstudio | null): boolean {
  return Boolean(a && b && a.slideId === b.slideId && a.blockId === b.blockId);
}

/** Estado transitório do estúdio; Blobs e URLs ficam fora do modelo persistente. */
class UiComparacao {
  lado = $state<LadoComparacao>('inicial');
  notaId = $state('');
  ocupado = $state(false);
  erro = $state('');
  alinhando = $state(false);
  adicionando = $state(false);
  posicao = $state<number | undefined>(undefined);
  isolada = $state(false);
  teste = $state(0);
  pendentes = $state.raw<Pendentes>({});
  previas = $state<Partial<Record<LadoComparacao, string>>>({});
  decisoes = $state<Decisoes>({});

  #projeto = '';
  #endereco: EnderecoEstudio | null = null;
  #referenciaSessao: EnderecoEstudio | null = null;
  #geracao = 0;
  #sequencias: Record<LadoComparacao, number> = { inicial: 0, revelada: 0 };
  #preparando = new Set<LadoComparacao>();
  #aplicacao: AbortController | null = null;

  iniciar(projeto: string, endereco: EnderecoEstudio) {
    if (
      this.#projeto === projeto &&
      this.#referenciaSessao === sessaoEstudio.endereco &&
      mesmoEndereco(this.#endereco, endereco) &&
      mesmoEndereco(sessaoEstudio.endereco, endereco)
    )
      return;
    this.limpar();
    this.#projeto = projeto;
    this.#endereco = { ...endereco };
    this.#referenciaSessao = mesmoEndereco(sessaoEstudio.endereco, endereco) ? sessaoEstudio.endereco : null;
  }

  limpar() {
    this.#geracao++;
    this.#aplicacao?.abort(new DOMException('Operação cancelada.', 'AbortError'));
    this.#aplicacao = null;
    for (const lado of ['inicial', 'revelada'] as const) this.#sequencias[lado]++;
    for (const url of Object.values(this.previas)) if (url) URL.revokeObjectURL(url);
    this.#preparando.clear();
    this.#projeto = '';
    this.#endereco = null;
    this.#referenciaSessao = null;
    this.lado = 'inicial';
    this.notaId = '';
    this.ocupado = false;
    this.erro = '';
    this.alinhando = false;
    this.adicionando = false;
    this.posicao = undefined;
    this.isolada = false;
    this.teste = 0;
    this.pendentes = {};
    this.previas = {};
    this.decisoes = {};
  }

  async selecionarArquivo(lado: LadoComparacao, arquivo: File): Promise<boolean> {
    if (!this.#contextoValido() || this.#aplicacao) {
      this.erro = 'O bloco de comparação não está disponível para receber outra imagem agora.';
      return false;
    }
    const seq = ++this.#sequencias[lado];
    const geracao = this.#geracao;
    this.erro = '';
    this.#preparando.add(lado);
    this.#atualizarOcupado();
    try {
      const preparada = await prepararImagemComparacao(arquivo);
      if (geracao !== this.#geracao || seq !== this.#sequencias[lado] || !this.#contextoValido()) return false;
      const url = URL.createObjectURL(preparada.blob);
      const anterior = this.previas[lado];
      if (anterior) URL.revokeObjectURL(anterior);
      this.pendentes = { ...this.pendentes, [lado]: preparada };
      this.previas = { ...this.previas, [lado]: url };
      this.decisoes = { ...this.decisoes, [lado]: undefined };
      this.lado = lado;
      return true;
    } catch (erro) {
      if (geracao === this.#geracao && seq === this.#sequencias[lado])
        this.erro = erro instanceof Error ? erro.message : String(erro);
      return false;
    } finally {
      if (geracao === this.#geracao && seq === this.#sequencias[lado]) this.#preparando.delete(lado);
      this.#atualizarOcupado();
    }
  }

  alterarCamada(patch: Partial<CamadaComparacao>) {
    const dados = dadosDaSessao();
    if (!dados || !this.#contextoValido()) return;
    const atual = dados[this.lado];
    sessaoEstudio.atualizarDados({
      [this.lado]: {
        ...clonar(atual),
        ...patch,
        transformacao: patch.transformacao
          ? { ...atual.transformacao, ...patch.transformacao }
          : clonar(atual.transformacao),
      },
    });
  }

  alterarTransformacao(patch: Partial<CamadaComparacao['transformacao']>) {
    const dados = dadosDaSessao();
    if (!dados || !this.#contextoValido()) return;
    const camada = clonar(dados[this.lado]);
    camada.transformacao = {
      ...camada.transformacao,
      ...patch,
      deslocamento: patch.deslocamento
        ? { ...camada.transformacao.deslocamento, ...patch.deslocamento }
        : camada.transformacao.deslocamento,
    };
    sessaoEstudio.atualizarDados({ [this.lado]: camada });
  }

  adicionarAnotacao(ponto: PontoComparacao): string | null {
    const dados = dadosDaSessao();
    if (
      !dados ||
      !this.#contextoValido() ||
      dados.anotacoes.length >= 50 ||
      !Number.isFinite(ponto.x) ||
      !Number.isFinite(ponto.y)
    )
      return null;
    const id = novoId();
    const x = limitar(ponto.x);
    const y = limitar(ponto.y);
    const anotacao: AnotacaoComparacao = {
      id,
      camada: this.lado,
      texto: 'Nova anotação',
      ponto: { x, y },
      caixa: { x: limitar(x + 0.08), y: limitar(y + 0.08) },
    };
    sessaoEstudio.atualizarDados({ anotacoes: [...clonar(dados.anotacoes), anotacao] });
    this.notaId = id;
    this.adicionando = false;
    return id;
  }

  alterarAnotacao(patch: Partial<Omit<AnotacaoComparacao, 'id'>>) {
    const dados = dadosDaSessao();
    if (!dados || !this.#contextoValido() || !this.notaId) return;
    const anotacoes = clonar(dados.anotacoes).map((nota) =>
      nota.id === this.notaId ? { ...nota, ...patch, id: nota.id } : nota,
    );
    if (anotacoes.some((nota) => nota.id === this.notaId)) sessaoEstudio.atualizarDados({ anotacoes });
  }

  removerAnotacao() {
    const dados = dadosDaSessao();
    if (!dados || !this.#contextoValido() || !this.notaId) return;
    sessaoEstudio.atualizarDados({ anotacoes: dados.anotacoes.filter((nota) => nota.id !== this.notaId) });
    this.notaId = '';
  }

  redefinirEnquadramento() {
    const dados = dadosDaSessao();
    if (!dados || !this.#contextoValido()) return;
    const padrao = criarDadosComparacao()[this.lado].transformacao;
    const camada = clonar(dados[this.lado]);
    camada.transformacao = clonar(padrao);
    sessaoEstudio.atualizarDados({ [this.lado]: camada });
  }

  restaurar() {
    if (!this.#contextoValido()) return;
    this.#geracao++;
    this.#aplicacao?.abort(new DOMException('Rascunho restaurado.', 'AbortError'));
    this.#aplicacao = null;
    sessaoEstudio.restaurar();
    this.#descartarPendentes();
    this.notaId = '';
    this.erro = '';
    this.alinhando = false;
    this.adicionando = false;
    this.posicao = undefined;
    this.isolada = false;
    this.teste = 0;
  }

  async aplicar(): Promise<ResultadoAplicacao> {
    if (this.ocupado) return { ok: false, erro: 'Aguarde o processamento atual antes de aplicar.' };
    if (!this.#contextoValido()) return { ok: false, erro: 'A sessão do bloco mudou. Reabra o estúdio para aplicar.' };
    const dados = dadosDaSessao();
    if (!dados) return { ok: false, erro: 'O rascunho de comparação não está disponível.' };
    const snapshotDados = clonar(dados);
    const erroModelo = validarDadosComparacao(snapshotDados);
    if (erroModelo) {
      this.erro = erroModelo;
      return { ok: false, erro: erroModelo };
    }

    const trocas: TrocaImagemComparacao[] = [];
    for (const lado of ['inicial', 'revelada'] as const) {
      const imagem = this.pendentes[lado];
      if (!imagem) continue;
      const idsOriginais = new Set(
        sessaoEstudio.base?.type === 'comparacao'
          ? sessaoEstudio.base.data.anotacoes.filter((nota) => nota.camada === lado).map((nota) => nota.id)
          : [],
      );
      const precisaDecisao = snapshotDados.anotacoes.some((nota) => nota.camada === lado && idsOriginais.has(nota.id));
      // Notas criadas sobre a nova prévia já pertencem à imagem escolhida, não a uma imagem anterior.
      const anotacoes = this.decisoes[lado] ?? (precisaDecisao ? undefined : 'preservar');
      if (precisaDecisao && !anotacoes) {
        const mensagem = `Escolha preservar ou remover as anotações da camada ${snapshotDados[lado].nome} antes de aplicar.`;
        this.erro = mensagem;
        return { ok: false, erro: mensagem };
      }
      trocas.push({ lado, imagem, ...(anotacoes ? { anotacoes } : {}) });
    }

    const projeto = this.#projeto;
    const endereco = { ...this.#endereco! };
    const geracao = this.#geracao;
    const rascunhoAntes = clonar(sessaoEstudio.rascunho!);
    const dadosAntes = clonar(snapshotDados);
    const controller = new AbortController();
    this.#aplicacao = controller;
    this.ocupado = true;
    this.erro = '';
    let revisao: string | null = null;
    try {
      if (trocas.length) {
        if (!this.#projetoAtualIgual(projeto))
          throw new Error('O projeto ativo mudou antes do upload. Reabra o estúdio e tente novamente.');
        if (!autossave.pronto || !(await autossave.flush()))
          throw new Error('Não foi possível salvar as alterações atuais antes do envio das imagens.');
        this.#conferirOperacao(controller, geracao, projeto, endereco, snapshotDados);
        const anterior = await lerProjeto(projeto);
        if (!anterior || typeof anterior.revisao !== 'string')
          throw new Error('Não foi possível confirmar a revisão do projeto antes do upload.');
        revisao = anterior.revisao;
        this.#conferirOperacao(controller, geracao, projeto, endereco, snapshotDados);
      }

      let dadosAplicar = snapshotDados;
      if (trocas.length) {
        const resultado = await persistirTrocasComparacao(projeto, snapshotDados, trocas, {
          signal: controller.signal,
        });
        dadosAplicar = resultado.dados;
        this.#conferirOperacao(controller, geracao, projeto, endereco, snapshotDados);
        const atual = await lerProjeto(projeto);
        if (!atual || atual.revisao !== revisao)
          throw new Error(
            'O projeto mudou durante o envio das imagens. As referências anteriores foram mantidas; revise o projeto e tente novamente.',
          );
        this.#conferirOperacao(controller, geracao, projeto, endereco, snapshotDados);
      }

      if (JSON.stringify(dadosAplicar) !== JSON.stringify(snapshotDados)) {
        sessaoEstudio.atualizarDados(dadosAplicar as unknown as Record<string, unknown>);
      }
      const aplicado = sessaoEstudio.aplicar();
      if (!aplicado.ok) {
        this.#reverterRascunho(rascunhoAntes, dadosAntes);
        throw new Error(aplicado.erro);
      }
      if (geracao !== this.#geracao || !mesmoEndereco(sessaoEstudio.endereco, endereco))
        throw new Error('A sessão mudou ao concluir Aplicar.');
      this.#descartarPendentes();
      this.notaId = '';
      this.posicao = undefined;
      this.erro = '';
      return { ok: true };
    } catch (erro) {
      const mensagem = erro instanceof Error ? erro.message : String(erro);
      if (geracao === this.#geracao) this.erro = mensagem;
      return { ok: false, erro: mensagem };
    } finally {
      if (this.#aplicacao === controller) this.#aplicacao = null;
      if (geracao === this.#geracao) this.#atualizarOcupado();
    }
  }

  #contextoValido(): boolean {
    return Boolean(
      this.#endereco &&
      this.#projeto &&
      this.#referenciaSessao &&
      estadoEstudio.aberto &&
      sessaoEstudio.endereco === this.#referenciaSessao &&
      mesmoEndereco(sessaoEstudio.endereco, this.#endereco) &&
      dadosDaSessao(),
    );
  }

  #projetoAtualIgual(projeto: string): boolean {
    const atual = autossave.nome || slugDoTitulo(editor.title);
    return this.#projeto === projeto && atual === projeto && autossave.estado !== 'conflito';
  }

  #conferirOperacao(
    controller: AbortController,
    geracao: number,
    projeto: string,
    endereco: EnderecoEstudio,
    dados: DadosComparacao,
  ) {
    controller.signal.throwIfAborted();
    if (
      geracao !== this.#geracao ||
      !this.#contextoValido() ||
      !this.#projetoAtualIgual(projeto) ||
      !mesmoEndereco(this.#endereco, endereco) ||
      JSON.stringify(dadosDaSessao()) !== JSON.stringify(dados)
    ) {
      throw new Error('O projeto, bloco ou rascunho mudou durante Aplicar. As referências anteriores foram mantidas.');
    }
  }

  #reverterRascunho(bloco: NonNullable<typeof sessaoEstudio.rascunho>, dados: DadosComparacao) {
    if (!this.#contextoValido() || sessaoEstudio.rascunho?.id !== bloco.id) return;
    const dadosAtuais = sessaoEstudio.rascunho.data as Record<string, unknown>;
    const dadosAntigos = dados as unknown as Record<string, unknown>;
    const unset = Object.keys(dadosAtuais).filter((chave) => !Object.hasOwn(dadosAntigos, chave));
    sessaoEstudio.atualizarDados(clonar(dadosAntigos), unset);
  }

  #descartarPendentes() {
    for (const url of Object.values(this.previas)) if (url) URL.revokeObjectURL(url);
    for (const lado of ['inicial', 'revelada'] as const) this.#sequencias[lado]++;
    this.#preparando.clear();
    this.pendentes = {};
    this.previas = {};
    this.decisoes = {};
    this.#atualizarOcupado();
  }

  #atualizarOcupado() {
    this.ocupado = Boolean(this.#aplicacao || this.#preparando.size);
  }
}

export const uiComparacao = new UiComparacao();
