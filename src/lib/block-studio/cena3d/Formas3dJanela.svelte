<script lang="ts">
  import { onMount } from 'svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { DISCIPLINAS } from '../../cenas3d/tipos.ts';
  import { urlDaImagem, nomeValido } from '../../deck/projetos.ts';
  import { carregarDisciplinas, carregarMontagem } from '../../blocos/cena3d/carga.ts';
  import type { DadosCena3d } from '../../blocos/cena3d/modelo';
  import type { CenaDoEstudio } from '../../blocos/cena3d/estudio.ts';

  /**
   * O editor de mockups/formas-3d, sem adaptação, em um iframe de tela inteira: CSS e atalhos dele não se
   * misturam com os do site. Aqui ficam só a ida e a volta da cena.
   */
  let {
    dados,
    projeto,
    bloco,
    concluir,
    opcoes,
  }: {
    dados: DadosCena3d;
    projeto: string;
    bloco: string;
    /** Grava no deck. Devolve a mensagem de erro, ou null quando gravou (e a janela é fechada por quem chamou). */
    concluir: (patch: Record<string, unknown>, unset: string[]) => string | null;
    /** Fecha o editor, deixando o que foi feito no rascunho do estúdio, onde estão as opções de apresentação. */
    opcoes: (patch: Record<string, unknown>, unset: string[]) => void;
  } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const endereco = `${import.meta.env.BASE_URL}formas3d/index.html?embutido=1`;
  const DEMORA_MS = 20_000;

  let janela = $state<HTMLDialogElement>();
  let quadro = $state<HTMLIFrameElement>();
  let aberta = $state(false);
  let falhou = $state('');

  type Conversor = Awaited<ReturnType<typeof carregar>>;
  let conversor: Conversor | null = null;
  /** A cena como o editor a devolveu logo depois de abrir: só o que mudar em relação a ela é gravado. */
  let inicial = '';
  let pendente: 'opcoes' | 'concluir' = 'concluir';
  const imagens = new Map<string, string>();

  async function carregar() {
    const [disciplinas, montagem, estudio] = await Promise.all([
      carregarDisciplinas([...DISCIPLINAS]),
      carregarMontagem(),
      import('../../blocos/cena3d/estudio.ts'),
    ]);
    return { disciplinas, ...montagem, ...estudio };
  }

  // Começa junto com o iframe: esperar o 'pronto' dele somaria as duas cargas.
  const carga = carregar();
  // A falha é tratada em abrir(); sem isto, ela apareceria como rejeição sem dono antes do 'pronto'.
  carga.catch(() => {});

  const enviar = (mensagem: Record<string, unknown>) =>
    quadro?.contentWindow?.postMessage({ fonte: 'nuwell', ...mensagem }, location.origin);

  async function abrir() {
    conversor = await carga;
    const pronta = conversor.disciplinas.flatMap((d) => d.scenes).find((c) => c.id === dados.cena);
    const cena = dados.montagem
      ? conversor.motorDeMontagem(dados.montagem)
      : pronta
        ? conversor.motorDeCena(pronta)
        : conversor.motorDeMontagem(conversor.montagemEmBranco());
    const desconhecidas = dados.montagem && !dados.estudio ? conversor.pecasDesconhecidas(dados.montagem) : [];
    if (desconhecidas.length) throw new Error(`${pt('Peças desconhecidas', 'Unknown parts')}: ${desconhecidas}`);
    const titulo = dados.titulo || pronta?.name || pt('Cena 3D', '3D scene');
    const estudio = dados.estudio
      ? (JSON.parse(JSON.stringify(dados.estudio)) as CenaDoEstudio & { diagrama?: boolean })
      : conversor.cenaDoEstudio(cena, { titulo, etapa: dados.etapa, transicao: dados.transicao });
    for (const o of estudio.layers.flatMap((l) => l.objects ?? [])) {
      if (!o.imagem || !nomeValido(projeto)) continue;
      const url = urlDaImagem(projeto, o.imagem);
      imagens.set(url, o.imagem);
      o.imagem = url;
    }
    const diagrama = 'diagrama' in estudio && !!estudio.diagrama;
    if ('diagrama' in estudio) delete estudio.diagrama;
    enviar({
      tipo: 'abrir',
      cena: JSON.stringify(estudio),
      imagens: [...imagens.keys()],
      mesa: cena.horizonteFixo,
      diagrama,
      chave: `${projeto}:${bloco}`,
      base: JSON.stringify(dados),
    });
  }

  function lerCena(texto: string) {
    const cena = JSON.parse(texto) as CenaDoEstudio;
    for (const o of cena.layers.flatMap((l) => l.objects ?? []))
      if (o.imagem) o.imagem = imagens.get(o.imagem) ?? o.imagem;
    return { cena, ...conversor!.doEstudio(cena) };
  }

  /** O que distingue duas cenas do editor: a etapa e a camada escolhidas não contam. */
  const essencia = ({ layers, steps }: CenaDoEstudio) =>
    JSON.stringify([layers, steps.frames, steps.duration], (chave, valor) => (chave === 'uid' ? undefined : valor));

  /** O que mudar no bloco. Vazio quando nada foi editado: a referência à cena pronta continua valendo. */
  function mudancas({ montagem, transicao, cena, foraDoSlide }: ReturnType<typeof lerCena>, diagrama: boolean) {
    const antes = lerCena(inicial);
    const patch: Record<string, unknown> = {};
    const unset: string[] = [];
    if (transicao !== antes.transicao) patch.transicao = transicao;
    const mudou = essencia(cena) !== essencia(antes.cena);
    if (!mudou && diagrama === !!dados.estudio?.diagrama) return { patch, unset };
    // O que o motor do slide não desenha vai inteiro em `estudio`, mostrado pelo próprio mockup.
    if (diagrama || foraDoSlide.length) {
      patch.estudio = { ...cena, ...(diagrama && { diagrama }) };
      patch.montagem = montagem;
    } else {
      if (dados.estudio) unset.push('estudio');
      // Uma cena pronta aberta sem alterações volta a ser só a referência a ela.
      const nome = cena.layers.find((l) => l.scene)?.scene;
      const pronta = conversor!.disciplinas.flatMap((d) => d.scenes).find((c) => c.name === nome);
      if (pronta && JSON.stringify(conversor!.montagemDeCena(pronta)) === JSON.stringify(montagem)) {
        patch.cena = pronta.id;
        unset.push('montagem');
      } else patch.montagem = montagem;
    }
    if (dados.etapa >= montagem.etapas.length) patch.etapa = montagem.etapas.length - 1;
    return { patch, unset };
  }

  function receber(texto: string, diagrama: boolean) {
    const { patch, unset } = mudancas(lerCena(texto), diagrama);
    if (pendente === 'opcoes') return opcoes(patch, unset);
    const erro = concluir(patch, unset);
    if (erro) enviar({ tipo: 'aviso', texto: erro });
    // Síncrono: a janela pode fechar em seguida.
    else quadro?.contentWindow?.dispatchEvent(new Event('nuwell:gravado'));
  }

  function mensagem({ source, origin, data }: MessageEvent) {
    if (source !== quadro?.contentWindow || origin !== location.origin || data?.fonte !== 'formas3d') return;
    const falha = (erro: unknown) => (falhou = erro instanceof Error ? erro.message : String(erro));
    if (data.tipo === 'pronto') void abrir().catch(falha);
    else if (data.tipo === 'aberto') {
      inicial = data.cena;
      aberta = true;
      quadro?.focus();
    } else if (data.tipo === 'concluir') {
      try {
        receber(data.cena, data.diagrama);
      } catch (erro) {
        console.error('[nuwell:formas3d]', erro);
        enviar({ tipo: 'aviso', texto: erro instanceof Error ? erro.message : String(erro) });
      }
      pendente = 'concluir';
    }
  }

  /** "Opções do slide" pede a cena ao editor pelo mesmo caminho do Concluir dele. */
  function abrirOpcoes() {
    pendente = 'opcoes';
    quadro?.contentDocument?.getElementById('doneStudio')?.click();
  }

  onMount(() => {
    // Depois do diálogo do estúdio, para ficar por cima dele.
    const espera = requestAnimationFrame(() => janela?.showModal());
    const demora = setTimeout(() => {
      if (!aberta) falhou ||= pt('O editor 3D não respondeu.', 'The 3D editor did not respond.');
    }, DEMORA_MS);
    return () => {
      cancelAnimationFrame(espera);
      clearTimeout(demora);
      janela?.close();
    };
  });
</script>

<svelte:window onmessage={mensagem} />

<dialog
  bind:this={janela}
  class="formas3d-janela"
  aria-label={pt('Editor de formas 3D', '3D shapes editor')}
  oncancel={(e) => e.preventDefault()}
  onclose={(e) => e.stopPropagation()}
  onkeydown={(e) => e.stopPropagation()}
>
  <iframe bind:this={quadro} src={endereco} title={pt('Editor de formas 3D', '3D shapes editor')}></iframe>
  {#if aberta}
    <button type="button" class="opcoes" onclick={abrirOpcoes}>
      {pt('Opções do slide', 'Slide options')}
    </button>
  {/if}
  {#if !aberta && !falhou}
    <div class="carregando" role="status">{pt('Abrindo o editor 3D…', 'Opening the 3D editor…')}</div>
  {/if}
  {#if falhou}
    <div class="falha" role="alert">
      <span>{falhou}</span>
      <button type="button" onclick={() => opcoes({}, [])}>{pt('Fechar', 'Close')}</button>
    </div>
  {/if}
</dialog>

<style>
  .formas3d-janela {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100dvh;
    max-width: none;
    max-height: none;
    margin: 0;
    padding: 0;
    border: 0;
    overflow: hidden;
    background: transparent;
    visibility: visible;
  }
  /* O fundo escurecido é o do próprio mockup, dentro do iframe. */
  .formas3d-janela::backdrop {
    background: transparent;
  }
  iframe {
    display: block;
    width: 100%;
    height: 100%;
    border: 0;
    color-scheme: normal;
  }
  /* Cabe na margem de 24 px que sobra em volta da janela do mockup. */
  .opcoes {
    position: absolute;
    bottom: 2px;
    left: 24px;
    min-height: 0;
    height: 20px;
    padding: 0 10px;
    font-size: 11px;
    border-radius: 6px;
  }
  /* Cobre o site enquanto o editor carrega. */
  .carregando {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    color: var(--ink);
    background: var(--panel);
    font-size: 14px;
  }
  .falha {
    position: absolute;
    top: 50%;
    left: 50%;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 18px;
    transform: translate(-50%, -50%);
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 10px;
  }
</style>
