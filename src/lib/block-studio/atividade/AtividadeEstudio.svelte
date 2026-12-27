<script lang="ts">
  import SettingsDisclosure from '../SettingsDisclosure.svelte';
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import {
    formatarDuracaoConfiguracao,
    letraDaAlternativa,
    moverOpcaoAtividade,
    removerOpcaoAtividade,
    rotuloModalidadeAtividade,
    transicionarModalidadeAtividade,
  } from '../../blocos/atividade/formatacao';
  import {
    LIMITES_ATIVIDADE,
    MODALIDADES_ATIVIDADE,
    temOpcoes,
    type DadosAtividade,
    type ModalidadeAtividade,
  } from '../../blocos/atividade/modelo';
  import { parsearBlocoAtividadeMarkdown } from '../../blocos/atividade/parserMarkdown';
  import { blocoNovo, NOME_DO_TIPO } from '../../deck/catalogo';
  import { resumoDoBloco } from '../../estrutura/estrutura';
  import { idLivre } from '../../deck/editar';
  import { idioma } from '../../state/idioma.svelte';
  import {
    escreverSequencia,
    gabaritoDoAlgoritmo,
    lerSequencia,
    type TipoGabarito,
  } from '../../blocos/atividade/sequenciaGrafo';
  import { completarDadosGrafos } from '../../blocos/grafos/modelo';
  import type { AlgoritmoGrafo } from '../../grafos/tipos';
  import { lerPreferenciasAtividade, salvarPreferenciasAtividade } from '../../state/preferenciasAtividade';
  import { autossave } from '../../projetos/autossave.svelte';
  import { liveActivityStore } from '../../backend/liveActivityStore.svelte';
  import {
    baixarCsv,
    gerarCsvRodada,
    gerarCsvRodadas,
    limparHistoricoDoBloco,
    listarRodadasDoBloco,
    nomeArquivoCsv,
    removerRodadaDoHistorico,
    type RodadaAtividade,
  } from '../../blocos/atividade/historicoRodadas';
  import type { Block, BlockAppearance, BlockType } from '../../types';
  import { colorsMatch, contrastText, palette } from '../cores';
  import { t } from '../i18n';

  let {
    dados,
    aparencia = {},
    ferramenta,
    chaveBloco = '',
    atualizar,
    atualizarAparencia,
    irmaos,
    novos,
    criarApoio,
    removerApoio,
  }: {
    dados: DadosAtividade;
    aparencia?: BlockAppearance;
    ferramenta: string;
    /** Identificador `${slideId}:${blockId}` usado para listar rodadas salvas desta atividade. */
    chaveBloco?: string;
    atualizar: (patch: Record<string, unknown>, unset?: string[]) => void;
    atualizarAparencia?: (patch: Partial<BlockAppearance> | null) => void;
    /** Os outros blocos do slide (já existentes), na ordem de leitura. */
    irmaos: readonly Block[];
    /** Blocos criados nesta sessão do estúdio, ainda não aplicados. */
    novos: readonly Block[];
    /** Cria um bloco de apoio e devolve o id dele. */
    criarApoio: (bloco: Block) => void;
    removerApoio: (id: string) => void;
  } = $props();

  const en = $derived(idioma.atual === 'en-US');
  /** Rótulos de cor compartilhados pelos dois idiomas (vêm do mapa i18n, não daqui). */
  const rotulosDeCor = () => ({
    corFundo: t('field.background'),
    corTexto: t('field.textColor'),
    corDestaque: t('field.highlight'),
    corBorda: t('field.borderColor'),
    espaco: t('field.spacing'),
    tema: t('color.useTheme'),
    usandoTema: t('color.usingTheme'),
  });
  const palavras = $derived(
    en
      ? {
          modalidade: 'Activity type',
          pergunta: 'Question',
          perguntaDica: 'Accepts LaTeX between $ signs, like $x^2$.',
          titulo: 'Title (optional)',
          enunciado: 'Slide blocks in the statement',
          enunciadoDica: 'The students see the linked blocks, in this order, before the question.',
          semBlocos: 'This slide has no other blocks yet. Create one below.',
          ordem: 'Order',
          subir: 'Move up',
          descer: 'Move down',
          vincular: 'Link to the statement',
          novo: 'new',
          remover: 'Remove new block',
          criar: '+ Create support block',
          criarTexto: 'Text',
          criarEquacao: 'Equation',
          criarFigura: 'Figure',
          importarMd: 'Import Markdown (:::quiz / :::open-response)',
          importarMdDica:
            'Paste a :::quiz, :::pool or :::open-response block. Figures, TikZ, equations, tables and context text become linked blocks on the slide.',
          importarMdAcao: 'Convert Markdown into blocks',
          fecharMd: 'Close',
          alternativas: 'Options',
          alternativa: (n: number) => `Option ${n}`,
          correta: 'Correct answer',
          adicionar: '+ Add option',
          removerOpcao: 'Remove option',
          moverCima: 'Move option up',
          moverBaixo: 'Move option down',
          permiteTexto: 'Allow text',
          permiteTextoDica: 'Students type an answer.',
          permiteImagem: 'Allow photo',
          permiteImagemDica: 'Students can attach a photo of their work.',
          maxCaracteres: 'Maximum characters',
          duracao: 'Duration',
          alunos: 'Maximum students',
          alunosUn: (n: number) => `${n} students`,
          aoVivoDica: 'Applies when you start the activity during the presentation.',
          ultimaEscolha: (duracao: string, alunos: string) => `Last choice: ${duracao} · ${alunos}.`,
          ...rotulosDeCor(),
        }
      : {
          modalidade: 'Tipo de atividade',
          pergunta: 'Pergunta',
          perguntaDica: 'Aceita LaTeX entre cifrões, como $x^2$.',
          titulo: 'Título (opcional)',
          enunciado: 'Blocos do slide no enunciado',
          enunciadoDica: 'Os alunos veem os blocos vinculados, nesta ordem, antes da pergunta.',
          semBlocos: 'Este slide ainda não tem outros blocos. Crie um abaixo.',
          ordem: 'Ordem',
          subir: 'Subir',
          descer: 'Descer',
          vincular: 'Vincular ao enunciado',
          novo: 'novo',
          remover: 'Remover bloco novo',
          criar: '+ Criar bloco de apoio no slide',
          criarTexto: 'Texto',
          criarEquacao: 'Equação',
          criarFigura: 'Figura',
          importarMd: 'Importar Markdown (:::quiz / :::open-response)',
          importarMdDica:
            'Cole um bloco :::quiz, :::pool ou :::open-response. Figuras, TikZ, equações, tabelas e textos de apoio viram blocos do slide vinculados automaticamente.',
          importarMdAcao: 'Converter em blocos vinculados',
          fecharMd: 'Fechar',
          alternativas: 'Alternativas',
          alternativa: (n: number) => `Alternativa ${n}`,
          correta: 'Resposta correta',
          adicionar: '+ Adicionar alternativa',
          removerOpcao: 'Remover alternativa',
          moverCima: 'Subir alternativa',
          moverBaixo: 'Descer alternativa',
          permiteTexto: 'Permitir texto',
          permiteTextoDica: 'O aluno digita uma resposta.',
          permiteImagem: 'Permitir foto',
          permiteImagemDica: 'O aluno pode anexar uma foto do caderno ou da resolução.',
          maxCaracteres: 'Máximo de caracteres',
          duracao: 'Duração',
          alunos: 'Máximo de alunos',
          alunosUn: (n: number) => `${n} alunos`,
          aoVivoDica: 'Vale ao iniciar a atividade durante a apresentação.',
          ultimaEscolha: (duracao: string, alunos: string) => `Última escolha: ${duracao} · ${alunos}.`,
          ...rotulosDeCor(),
        },
  );

  const PADRAO_DURACAO = 600;
  const PADRAO_ALUNOS = 45;
  const PADRAO_ESPACO = 0.6;

  // O campo ativo não é sobrescrito pelo valor que volta do rascunho (perderia o cursor).
  let perguntaRascunho = $state('');
  let tituloRascunho = $state('');
  let mostrarImportarMd = $state(false);
  let markdownColado = $state('');
  let erroMarkdown = $state<string | null>(null);
  $effect(() => {
    if (document.activeElement?.getAttribute('data-k') !== 'pergunta') perguntaRascunho = dados.pergunta ?? '';
    if (document.activeElement?.getAttribute('data-k') !== 'titulo') tituloRascunho = dados.titulo ?? '';
  });

  const opcoes = $derived(dados.opcoes ?? []);
  const referencias = $derived(dados.referencias ?? []);
  const candidatos = $derived([...irmaos, ...novos]);
  const idsDosNovos = $derived(new Set(novos.map((bloco) => bloco.id)));
  /** Vinculados primeiro, na ordem de `referencias`; depois os que ainda não entram no enunciado. */
  const listaOrdenada = $derived([
    ...referencias.flatMap((id) => candidatos.find((bloco) => bloco.id === id) ?? []),
    ...candidatos.filter((bloco) => !referencias.includes(bloco.id)),
  ]);

  function trocarModalidade(modalidade: ModalidadeAtividade) {
    const transicao = transicionarModalidadeAtividade(dados, modalidade, idioma.atual);
    if (transicao) atualizar(transicao.patch, transicao.unset);
  }

  const grafoVinculado = $derived(
    referencias.flatMap((id) => candidatos.find((item) => item.id === id && item.type === 'grafos') ?? [])[0],
  );
  const OPCOES_DE_GABARITO = [
    {
      id: 'bfs-ordem',
      algoritmo: 'BFS',
      tipo: 'ordem',
      pt: 'Busca em largura (BFS): ordem de visita',
      en: 'Breadth-first search (BFS): visit order',
    },
    {
      id: 'bfs-caminho',
      algoritmo: 'BFS',
      tipo: 'caminho',
      pt: 'Busca em largura (BFS): caminho até o destino',
      en: 'Breadth-first search (BFS): path to target',
    },
    {
      id: 'dfs-ordem',
      algoritmo: 'DFS',
      tipo: 'ordem',
      pt: 'Busca em profundidade (DFS): ordem de visita',
      en: 'Depth-first search (DFS): visit order',
    },
    {
      id: 'dfs-caminho',
      algoritmo: 'DFS',
      tipo: 'caminho',
      pt: 'Busca em profundidade (DFS): caminho até o destino',
      en: 'Depth-first search (DFS): path to target',
    },
    {
      id: 'dijkstra-caminho',
      algoritmo: 'Dijkstra',
      tipo: 'caminho',
      pt: 'Dijkstra: caminho de menor custo',
      en: 'Dijkstra: lowest-cost path',
    },
  ] as const;
  let erroGabarito = $state('');

  // A lista só mostra o algoritmo enquanto o gabarito for o que ele calculou (editar à mão limpa a escolha).
  let ultimoCalculo = $state({ id: '', texto: '' });
  const algoritmoEscolhido = $derived(
    ultimoCalculo.texto === escreverSequencia(dados.gabarito ?? []) ? ultimoCalculo.id : '',
  );

  function escolherAlgoritmo(id: string) {
    const opcao = OPCOES_DE_GABARITO.find((item) => item.id === id);
    if (opcao) calcularGabarito(opcao.id, opcao.algoritmo, opcao.tipo);
  }

  function definirGabarito(ids: string[]) {
    erroGabarito = '';
    atualizar({ gabarito: ids }, ids.length ? [] : ['gabarito']);
  }

  function calcularGabarito(id: string, algoritmo: AlgoritmoGrafo, tipo: TipoGabarito) {
    if (grafoVinculado?.type !== 'grafos') return;
    const grafo = completarDadosGrafos(grafoVinculado.data as unknown as Record<string, unknown>);
    const ids = gabaritoDoAlgoritmo(grafo, algoritmo, tipo);
    ultimoCalculo = { id, texto: escreverSequencia(ids) };
    if (ids.length) definirGabarito(ids);
    else erroGabarito = en ? 'There is no path to the destination.' : 'Não há caminho até o destino do grafo.';
  }

  function vincular(id: string, ligado: boolean) {
    const novo = ligado ? [...referencias, id] : referencias.filter((item) => item !== id);
    atualizar({ referencias: novo }, novo.length ? [] : ['referencias']);
  }
  function mover(id: string, delta: -1 | 1) {
    const indice = referencias.indexOf(id);
    const alvo = indice + delta;
    if (indice < 0 || alvo < 0 || alvo >= referencias.length) return;
    const novo = [...referencias];
    [novo[indice], novo[alvo]] = [novo[alvo]!, novo[indice]!];
    atualizar({ referencias: novo });
  }
  function criar(tipo: Extract<BlockType, 'texto' | 'equacao' | 'figura'>) {
    const usados = [...irmaos, ...novos].map((bloco) => bloco.id);
    const id = idLivre(usados, tipo === 'texto' ? 'apoio' : tipo === 'equacao' ? 'equacao' : 'figura');
    criarApoio(blocoNovo(tipo, id, {}, idioma.atual));
    atualizar({ referencias: [...referencias, id] });
  }
  function removerNovo(id: string) {
    removerApoio(id);
    if (referencias.includes(id)) vincular(id, false);
  }
  function importarMarkdown() {
    erroMarkdown = null;
    const usados = [...irmaos, ...novos].map((bloco) => bloco.id);
    const resultado = parsearBlocoAtividadeMarkdown(markdownColado, { idsUsados: usados, idioma: idioma.atual });
    if (!resultado.ok) {
      erroMarkdown = resultado.erro;
      return;
    }
    for (const bloco of resultado.blocosApoio) {
      criarApoio(bloco);
    }
    const novasRefs = [...referencias, ...resultado.blocosApoio.map((b) => b.id)];
    const patch: Record<string, unknown> = {
      ...resultado.dados,
      ...(novasRefs.length ? { referencias: novasRefs } : {}),
    };
    const unset: string[] = [];
    if (!patch.titulo) unset.push('titulo');
    if (!novasRefs.length) unset.push('referencias');
    if (resultado.dados.modalidade === 'resposta-aberta') {
      unset.push('opcoes', 'indiceCorreto');
    } else {
      unset.push('permiteTexto', 'permiteImagem', 'maxCaracteres');
      if (resultado.dados.modalidade === 'votacao') unset.push('indiceCorreto');
    }
    perguntaRascunho = resultado.dados.pergunta;
    tituloRascunho = resultado.dados.titulo ?? '';
    atualizar(patch, unset);
    markdownColado = '';
    mostrarImportarMd = false;
  }

  function editarOpcao(indice: number, valor: string) {
    atualizar({ opcoes: opcoes.map((opcao, i) => (i === indice ? valor : opcao)) });
  }
  function adicionarOpcao() {
    if (opcoes.length >= LIMITES_ATIVIDADE.opcoes.max) return;
    atualizar({ opcoes: [...opcoes, palavras.alternativa(opcoes.length + 1)] });
  }
  function removerOpcao(indice: number) {
    const patch = removerOpcaoAtividade(opcoes, indice, dados.modalidade, dados.indiceCorreto);
    if (patch) atualizar(patch);
  }
  function moverOpcao(indice: number, delta: -1 | 1) {
    const patch = moverOpcaoAtividade(opcoes, indice, delta, dados.modalidade, dados.indiceCorreto);
    if (patch) atualizar(patch);
  }

  let ultimaEscolha = $state(lerPreferenciasAtividade());
  // O estúdio troca de bloco sem remontar: relê a preferência quando `dados` muda.
  $effect(() => {
    void dados;
    ultimaEscolha = lerPreferenciasAtividade();
  });
  const duracao = $derived(dados.durationSeconds ?? ultimaEscolha.durationSeconds ?? PADRAO_DURACAO);
  const alunos = $derived(dados.maxStudents ?? ultimaEscolha.maxStudents ?? PADRAO_ALUNOS);

  function alterarDuracao(valor: number) {
    salvarPreferenciasAtividade({ durationSeconds: valor });
    if (valor === PADRAO_DURACAO) atualizar({}, ['durationSeconds']);
    else atualizar({ durationSeconds: valor });
  }
  function alterarAlunos(valor: number) {
    salvarPreferenciasAtividade({ maxStudents: valor });
    if (valor === PADRAO_ALUNOS) atualizar({}, ['maxStudents']);
    else atualizar({ maxStudents: valor });
  }

  let revisaoHistorico = $state(0);
  const rodadasHistorico = $derived.by(() => {
    void revisaoHistorico;
    void liveActivityStore.historicoVersao;
    return listarRodadasDoBloco(autossave.nome || 'padrao', chaveBloco);
  });

  function formatarDataRodada(ms: number): string {
    return new Date(ms).toLocaleString(en ? 'en-US' : 'pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function baixarRodada(rodada: RodadaAtividade) {
    baixarCsv(gerarCsvRodada(rodada), nomeArquivoCsv(rodada.modalidade, rodada.numero));
  }

  function baixarTodasRodadas() {
    if (!rodadasHistorico.length) return;
    baixarCsv(gerarCsvRodadas(rodadasHistorico), nomeArquivoCsv(rodadasHistorico[0]!.modalidade));
  }

  function apagarRodada(id: string) {
    removerRodadaDoHistorico(autossave.nome || 'padrao', chaveBloco, id);
    revisaoHistorico += 1;
  }

  function limparHistorico() {
    limparHistoricoDoBloco(autossave.nome || 'padrao', chaveBloco);
    revisaoHistorico += 1;
  }

  const CAMPOS_COR = $derived([
    { chave: 'corFundo', rotulo: palavras.corFundo, tipo: 'background', padrao: '#ffffff' },
    { chave: 'corTexto', rotulo: palavras.corTexto, tipo: 'text', padrao: '#111827' },
    { chave: 'corSecundaria', rotulo: palavras.corDestaque, tipo: 'annotation', padrao: '#64748b' },
    { chave: 'borda', rotulo: palavras.corBorda, tipo: 'annotation', padrao: '#cbd5e1' },
  ] as const);
</script>

<div class="atividade-estudio">
  {#if ferramenta === 'activityContent'}
    <div class="settings-subsection">
      <div class="atv-campo">
        <label for="atv-modalidade"><b>{palavras.modalidade}</b></label>
        <select
          id="atv-modalidade"
          data-k="modalidade"
          value={dados.modalidade}
          onchange={(evento) => trocarModalidade(evento.currentTarget.value as ModalidadeAtividade)}
        >
          {#each MODALIDADES_ATIVIDADE as modalidade (modalidade)}
            <option value={modalidade}>{rotuloModalidadeAtividade(modalidade, idioma.atual)}</option>
          {/each}
        </select>
      </div>

      <div class="atv-campo">
        <label for="atv-titulo"><b>{palavras.titulo}</b></label>
        <input
          id="atv-titulo"
          type="text"
          data-k="titulo"
          value={tituloRascunho}
          maxlength={LIMITES_ATIVIDADE.titulo}
          oninput={(evento) => {
            tituloRascunho = evento.currentTarget.value;
            atualizar({ titulo: tituloRascunho }, tituloRascunho ? [] : ['titulo']);
          }}
        />
      </div>

      <div class="atv-campo">
        <label for="atv-pergunta"><b>{palavras.pergunta}</b></label>
        <textarea
          id="atv-pergunta"
          rows="4"
          data-k="pergunta"
          value={perguntaRascunho}
          maxlength={LIMITES_ATIVIDADE.pergunta}
          spellcheck="true"
          oninput={(evento) => {
            perguntaRascunho = evento.currentTarget.value;
            atualizar({ pergunta: perguntaRascunho });
          }}></textarea>
        <p class="atv-dica">{palavras.perguntaDica}</p>
      </div>
    </div>

    <div class="settings-subsection">
      <div class="atv-campo">
        <span class="atv-rotulo">
          {palavras.enunciado}
          <span class="atv-contador" aria-label={`${referencias.length}`}>{referencias.length}</span>
        </span>
        <p class="atv-dica">{palavras.enunciadoDica}</p>
        {#if listaOrdenada.length === 0}<p class="atv-dica">{palavras.semBlocos}</p>{/if}
        <SettingsDisclosure
          title={en ? 'Blocks in the prompt' : 'Blocos no enunciado'}
          summary={`${referencias.length} ${en ? 'linked' : 'vinculados'}`}
        >
          <ul class="atv-refs">
            {#each listaOrdenada as item (item.id)}
              {@const ligado = referencias.includes(item.id)}
              {@const posicao = referencias.indexOf(item.id)}
              <li class:is-ligado={ligado}>
                <label class="atv-ref-info">
                  <input
                    type="checkbox"
                    role="switch"
                    class="studio-switch-input"
                    data-ref={item.id}
                    checked={ligado}
                    aria-label={`${palavras.vincular}: ${NOME_DO_TIPO[item.type]}`}
                    onchange={(evento) => vincular(item.id, evento.currentTarget.checked)}
                  />
                  <span>
                    <strong>
                      {NOME_DO_TIPO[item.type]}{#if idsDosNovos.has(item.id)}
                        <em>({palavras.novo})</em>{/if}
                    </strong><small>{resumoDoBloco(item) || '—'}</small>
                  </span>
                </label>
                <span class="atv-ref-botoes">
                  {#if ligado}
                    <button
                      type="button"
                      aria-label={`${palavras.subir}: ${NOME_DO_TIPO[item.type]}`}
                      title={palavras.subir}
                      disabled={posicao === 0}
                      onclick={() => mover(item.id, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label={`${palavras.descer}: ${NOME_DO_TIPO[item.type]}`}
                      title={palavras.descer}
                      disabled={posicao === referencias.length - 1}
                      onclick={() => mover(item.id, 1)}
                    >
                      ↓
                    </button>
                  {/if}
                  {#if idsDosNovos.has(item.id)}<button
                      type="button"
                      aria-label={palavras.remover}
                      title={palavras.remover}
                      onclick={() => removerNovo(item.id)}
                    >
                      ✕
                    </button>{/if}
                </span>
              </li>
            {/each}
          </ul>
        </SettingsDisclosure>
        <div class="atv-criar" role="group" aria-label={palavras.criar}>
          <span class="atv-dica">{palavras.criar}</span>
          <button type="button" data-criar="texto" onclick={() => criar('texto')}>{palavras.criarTexto}</button>
          <button type="button" data-criar="equacao" onclick={() => criar('equacao')}>{palavras.criarEquacao}</button>
          <button type="button" data-criar="figura" onclick={() => criar('figura')}>{palavras.criarFigura}</button>
          <button
            type="button"
            data-toggle-importar-md
            aria-expanded={mostrarImportarMd}
            onclick={() => {
              mostrarImportarMd = !mostrarImportarMd;
              erroMarkdown = null;
            }}
          >
            {palavras.importarMd}
          </button>
        </div>
        {#if mostrarImportarMd}
          <div class="atv-importar-md" data-painel-importar-md>
            <p class="atv-dica">{palavras.importarMdDica}</p>
            <textarea
              rows="6"
              data-input-importar-md
              bind:value={markdownColado}
              placeholder=":::quiz
Observe a equação:
$$\int_0^1 x^2\,dx$$
Qual é o valor da integral?
- [x] 1/3
- [ ] 1/2
:::"></textarea>
            {#if erroMarkdown}<p class="atv-erro-md" role="alert">{erroMarkdown}</p>{/if}
            <div class="atv-criar">
              <button type="button" data-confirmar-importar-md onclick={importarMarkdown}>
                {palavras.importarMdAcao}
              </button>
              <button
                type="button"
                onclick={() => {
                  mostrarImportarMd = false;
                  erroMarkdown = null;
                }}
              >
                {palavras.fecharMd}
              </button>
            </div>
          </div>
        {/if}
      </div>
    </div>
  {:else if ferramenta === 'activityOptions'}
    {#if temOpcoes(dados.modalidade)}
      <div class="settings-subsection">
        <span class="atv-rotulo">
          {palavras.alternativas} <span class="atv-contador">{opcoes.length}/{LIMITES_ATIVIDADE.opcoes.max}</span>
        </span>
        <ol class="atv-opcoes">
          {#each opcoes as opcao, indice (indice)}
            <li>
              {#if dados.modalidade === 'quiz'}
                <input
                  type="radio"
                  name="atv-correta"
                  data-correta={indice}
                  checked={dados.indiceCorreto === indice}
                  aria-label={`${palavras.correta}: ${letraDaAlternativa(indice)}`}
                  title={palavras.correta}
                  onchange={() => atualizar({ indiceCorreto: indice })}
                />
              {/if}
              <span class="atv-letra" aria-hidden="true">{letraDaAlternativa(indice)}</span>
              <input
                type="text"
                data-opcao={indice}
                value={opcao}
                maxlength={LIMITES_ATIVIDADE.opcao}
                aria-label={`${palavras.alternativa(indice + 1)}`}
                oninput={(evento) => editarOpcao(indice, evento.currentTarget.value)}
              />
              <span class="atv-ref-botoes">
                <button
                  type="button"
                  aria-label={palavras.moverCima}
                  title={palavras.moverCima}
                  disabled={indice === 0}
                  onclick={() => moverOpcao(indice, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={palavras.moverBaixo}
                  title={palavras.moverBaixo}
                  disabled={indice === opcoes.length - 1}
                  onclick={() => moverOpcao(indice, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  aria-label={palavras.removerOpcao}
                  title={palavras.removerOpcao}
                  disabled={opcoes.length <= LIMITES_ATIVIDADE.opcoes.min}
                  onclick={() => removerOpcao(indice)}
                >
                  ✕
                </button>
              </span>
            </li>
          {/each}
        </ol>
        <button
          type="button"
          class="atv-adicionar"
          data-adicionar-opcao
          disabled={opcoes.length >= LIMITES_ATIVIDADE.opcoes.max}
          onclick={adicionarOpcao}
        >
          {palavras.adicionar}
        </button>
      </div>
    {:else if dados.modalidade === 'sequencia-grafo'}
      <div class="settings-subsection">
        {#if !grafoVinculado}
          <p class="atv-dica">
            {en ? 'Link a graph block to the prompt first.' : 'Primeiro vincule um bloco de grafo ao enunciado.'}
          </p>
        {:else}
          <div class="atv-campo">
            <label for="atv-gabarito-auto"><b>{en ? 'Fill from algorithm' : 'Calcular gabarito'}</b></label>
            <select
              id="atv-gabarito-auto"
              data-gabarito-auto
              value={algoritmoEscolhido}
              onchange={(evento) => escolherAlgoritmo(evento.currentTarget.value)}
            >
              <option value="" disabled>{en ? 'Choose an algorithm…' : 'Escolha um algoritmo…'}</option>
              {#each OPCOES_DE_GABARITO as opcao (opcao.id)}
                <option value={opcao.id}>{en ? opcao.en : opcao.pt}</option>
              {/each}
            </select>
          </div>
        {/if}
        <div class="atv-campo">
          <label for="atv-gabarito"><b>{en ? 'Correct order' : 'Ordem correta'}</b></label>
          <input
            id="atv-gabarito"
            type="text"
            data-k="gabarito"
            placeholder="A, B, C"
            value={escreverSequencia(dados.gabarito ?? [])}
            onchange={(evento) => definirGabarito(lerSequencia(evento.currentTarget.value))}
          />
          <p class="atv-dica">
            {en
              ? 'Students never receive the answer key.'
              : 'Os alunos não recebem o gabarito. Os vizinhos são visitados na ordem em que as arestas foram criadas.'}
          </p>
          {#if erroGabarito}<p class="atv-erro-md" role="alert">{erroGabarito}</p>{/if}
        </div>
      </div>
    {:else}
      <div class="settings-subsection">
        <div class="settings-row atv-interruptor">
          <div>
            <label for="atv-sw-texto"><b>{palavras.permiteTexto}</b></label>
            <p>{palavras.permiteTextoDica}</p>
          </div>
          <button
            id="atv-sw-texto"
            type="button"
            role="switch"
            class="settings-switch studio-settings-switch"
            data-k="permiteTexto"
            aria-label={palavras.permiteTexto}
            aria-checked={dados.permiteTexto !== false}
            disabled={dados.permiteTexto !== false && dados.permiteImagem !== true}
            onclick={() => atualizar({ permiteTexto: dados.permiteTexto === false })}
          >
            <span></span>
          </button>
        </div>
        <div class="settings-row atv-interruptor">
          <div>
            <label for="atv-sw-imagem"><b>{palavras.permiteImagem}</b></label>
            <p>{palavras.permiteImagemDica}</p>
          </div>
          <button
            id="atv-sw-imagem"
            type="button"
            role="switch"
            class="settings-switch studio-settings-switch"
            data-k="permiteImagem"
            aria-label={palavras.permiteImagem}
            aria-checked={dados.permiteImagem === true}
            disabled={dados.permiteImagem === true && dados.permiteTexto === false}
            onclick={() => atualizar({ permiteImagem: dados.permiteImagem !== true })}
          >
            <span></span>
          </button>
        </div>
        <SettingsSlider
          id="atv-max-caracteres"
          label={palavras.maxCaracteres}
          min={50}
          max={LIMITES_ATIVIDADE.maxCaracteres.max}
          step={50}
          value={dados.maxCaracteres ?? LIMITES_ATIVIDADE.maxCaracteres.padrao}
          format={(v) => `${v}`}
          oninput={(v) => atualizar({ maxCaracteres: v })}
          onreset={dados.maxCaracteres !== undefined ? () => atualizar({}, ['maxCaracteres']) : undefined}
        />
      </div>
    {/if}
  {:else if ferramenta === 'activityLive'}
    <div class="settings-subsection">
      <SettingsSlider
        id="atv-duracao"
        label={palavras.duracao}
        min={LIMITES_ATIVIDADE.duracao.min}
        max={LIMITES_ATIVIDADE.duracao.max}
        step={30}
        value={duracao}
        format={formatarDuracaoConfiguracao}
        oninput={alterarDuracao}
      />
      <SettingsSlider
        id="atv-alunos"
        label={palavras.alunos}
        min={LIMITES_ATIVIDADE.alunos.min}
        max={LIMITES_ATIVIDADE.alunos.max}
        step={1}
        value={alunos}
        format={palavras.alunosUn}
        oninput={alterarAlunos}
      />
      <p class="atv-dica">{palavras.aoVivoDica}</p>
      {#if dados.durationSeconds === undefined && dados.maxStudents === undefined && (ultimaEscolha.durationSeconds !== undefined || ultimaEscolha.maxStudents !== undefined)}
        <p class="atv-dica" data-ultima-escolha>
          {palavras.ultimaEscolha(
            formatarDuracaoConfiguracao(ultimaEscolha.durationSeconds ?? PADRAO_DURACAO),
            palavras.alunosUn(ultimaEscolha.maxStudents ?? PADRAO_ALUNOS),
          )}
        </p>
      {/if}
    </div>

    <div class="settings-subsection atv-historico" data-historico-rodadas>
      <div class="atv-historico-topo">
        <span class="studio-field-label">{en ? 'Round history (CSV)' : 'Histórico de rodadas (CSV)'}</span>
        {#if rodadasHistorico.length > 0}
          <div class="atv-historico-acoes">
            <button type="button" class="atv-hist-btn" onclick={baixarTodasRodadas}>
              {en ? 'Download all (CSV)' : 'Baixar todas (CSV)'}
            </button>
            <button type="button" class="atv-hist-btn is-sutil" onclick={limparHistorico}>
              {en ? 'Clear' : 'Limpar'}
            </button>
          </div>
        {/if}
      </div>
      {#if rodadasHistorico.length === 0}
        <p class="atv-dica">
          {en
            ? 'Each ended round of this activity is saved here so you can export student answers as CSV.'
            : 'Cada rodada encerrada desta atividade fica salva aqui para baixar as respostas em CSV.'}
        </p>
      {:else}
        <ul class="atv-historico-lista">
          {#each [...rodadasHistorico].reverse() as rodada (rodada.id)}
            <li class="atv-historico-item">
              <div class="atv-historico-info">
                <strong>
                  {en ? `Round ${rodada.numero}` : `Rodada ${rodada.numero}`}
                  {#if rodada.sessao}· {rodada.sessao}{/if}
                </strong>
                <span>
                  {formatarDataRodada(rodada.encerradaEm || rodada.iniciadaEm)}
                  · {rodada.totalRespondidos}/{rodada.totalParticipantes}
                  {en ? 'answered' : 'responderam'}
                  {#if typeof rodada.totalAcertos === 'number' && rodada.totalRespondidos > 0}
                    · {rodada.totalAcertos}
                    {en ? 'correct' : 'acertos'} ({Math.round((rodada.totalAcertos / rodada.totalRespondidos) * 100)}%)
                  {/if}
                </span>
              </div>
              <div class="atv-historico-acoes">
                <button type="button" class="atv-hist-btn" onclick={() => baixarRodada(rodada)}>CSV</button>
                <button
                  type="button"
                  class="atv-hist-btn is-sutil"
                  aria-label={en ? `Delete round ${rodada.numero}` : `Remover rodada ${rodada.numero}`}
                  onclick={() => apagarRodada(rodada.id)}
                >
                  ✕
                </button>
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {:else if ferramenta === 'activityAppearance'}
    <div class="settings-subsection">
      <SettingsDisclosure
        title={en ? 'Colours and spacing' : 'Cores e espaçamento'}
        summary={`${Object.keys(aparencia).length} ${en ? 'custom' : 'personalizados'}`}
      >
        {#each CAMPOS_COR as campo (campo.chave)}
          {@const atual = aparencia[campo.chave]}
          {@const exibida = atual ?? campo.padrao}
          <section class="studio-color-field">
            <span class="studio-field-label">{campo.rotulo}</span>
            <div class="studio-color-line">
              <label class="studio-color-custom studio-color-custom--trigger" style="--custom-color-preview: {exibida}">
                <input
                  type="color"
                  value={exibida}
                  aria-label={campo.rotulo}
                  data-ak={campo.chave}
                  oninput={(evento) => atualizarAparencia?.({ [campo.chave]: evento.currentTarget.value })}
                />
                <span class="studio-color-preview" aria-hidden="true"></span>
              </label>
              <div class="studio-swatches" role="group" aria-label={campo.rotulo}>
                {#each palette(campo.tipo) as item (item.label)}
                  <button
                    type="button"
                    class="studio-swatch"
                    style="--studio-swatch-color: {item.color}; --studio-swatch-ink: {contrastText(item.color)}"
                    aria-label={item.label}
                    title={item.label}
                    aria-pressed={Boolean(atual && colorsMatch(atual, item.color))}
                    onclick={() => atualizarAparencia?.({ [campo.chave]: item.color })}
                  ></button>
                {/each}
              </div>
              <output class="studio-color-hex">{exibida.toUpperCase()}</output>
            </div>
            {#if atual}<button
                type="button"
                class="quiet studio-color-reset"
                onclick={() => atualizarAparencia?.({ [campo.chave]: undefined })}
              >
                {palavras.tema}
              </button>
            {:else}<button type="button" class="quiet studio-color-reset" disabled>{palavras.usandoTema}</button>{/if}
          </section>
        {/each}
        <SettingsSlider
          id="atv-espaco"
          label={palavras.espaco}
          min={0}
          max={2}
          step={0.1}
          value={aparencia.espaco ?? PADRAO_ESPACO}
          format={(v) => `${v.toFixed(1)} em`}
          oninput={(v) => atualizarAparencia?.({ espaco: Math.abs(v - PADRAO_ESPACO) < 0.05 ? undefined : v })}
        />
      </SettingsDisclosure>
    </div>
  {/if}
</div>

<style>
  .atividade-estudio {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .atv-campo {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 0;
  }
  .atv-rotulo,
  .atv-campo label b {
    font-size: var(--font-size-md);
    font-weight: 650;
    color: var(--ink);
  }
  .atv-contador {
    margin-inline-start: 6px;
    padding: 1px 7px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent);
    font-size: 0.85em;
    font-weight: 700;
  }
  .atv-dica {
    margin: 0;
    font-size: 0.88em;
    color: var(--muted);
  }
  .atv-campo input[type='text'],
  .atv-campo select,
  .atv-campo textarea,
  .atv-opcoes input[type='text'] {
    width: 100%;
    max-width: none;
    padding: 9px 11px;
    box-sizing: border-box;
    font: inherit;
  }
  .atv-campo textarea {
    resize: vertical;
    min-height: 5em;
  }
  .atv-refs,
  .atv-opcoes {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .atv-refs li,
  .atv-opcoes li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 8px;
    border: 1px solid var(--line);
    border-radius: 4px;
  }
  .atv-refs li.is-ligado {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
  .atv-ref-info {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1;
    cursor: pointer;
  }
  .atv-ref-info span {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .atv-ref-info small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--muted);
  }
  .atv-ref-botoes {
    display: inline-flex;
    gap: 4px;
    flex-shrink: 0;
  }
  .atv-ref-botoes button,
  .atv-criar button,
  .atv-adicionar {
    min-width: 30px;
    min-height: 30px;
    padding: 2px 10px;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--panel);
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }
  .atv-ref-botoes button:disabled,
  .atv-adicionar:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .atv-criar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding-top: 4px;
  }
  .atv-importar-md {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: color-mix(in srgb, var(--ink) 3%, transparent);
  }
  .atv-erro-md {
    margin: 0;
    color: var(--danger);
    font-size: 0.88em;
    font-weight: 600;
  }
  .atv-letra {
    flex: none;
    display: inline-grid;
    place-items: center;
    width: 1.7em;
    height: 1.7em;
    border-radius: 50%;
    font-weight: 800;
    font-size: 0.85em;
    background: color-mix(in srgb, var(--ink) 10%, transparent);
  }
  .atv-opcoes li > input[type='text'] {
    flex: 1;
    min-width: 0;
  }
  .atv-adicionar {
    align-self: flex-start;
    margin-top: 6px;
  }
  .atv-interruptor {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .atv-interruptor p {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 0.88em;
  }
  .atv-historico {
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .atv-historico-topo {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .atv-historico-acoes {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .atv-historico-lista {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .atv-historico-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: color-mix(in srgb, var(--ink) 2.5%, transparent);
  }
  .atv-historico-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    font-size: 0.86em;
  }
  .atv-historico-info span {
    color: var(--muted);
    font-size: 0.92em;
  }
  .atv-hist-btn {
    padding: 4px 9px;
    border: 1px solid var(--line-strong, var(--line));
    border-radius: 5px;
    background: var(--panel);
    color: var(--ink);
    font: inherit;
    font-size: 0.82em;
    font-weight: 600;
    cursor: pointer;
  }
  .atv-hist-btn:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  .atv-hist-btn.is-sutil {
    color: var(--muted);
  }
</style>
