<script lang="ts">
  import Icon from '../../../components/Icon.svelte';
  import { idioma } from '../../../state/idioma.svelte';
  import type { DadosCena3d } from '../../../blocos/cena3d/modelo';
  import type { DefinicaoPeca, PecaMontagem } from '../../../cenas3d/tipos';
  import IconeSvg from '../IconeSvg.svelte';
  import { duplicarPeca, editarPeca, removerPeca } from '../edicao';
  import { uiCena3d as ui } from '../ui.svelte';
  import { ICONE_CADEADO, ICONE_CADEADO_ABERTO } from './icones';

  type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;
  let {
    dados,
    atualizar,
    peca,
    definicao,
    travada,
  }: {
    dados: DadosCena3d;
    atualizar: Atualizar;
    peca: PecaMontagem;
    definicao: DefinicaoPeca;
    travada: boolean;
  } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);

  function renomear(nome: string) {
    const limpo = nome.trim();
    ui.editar(dados, atualizar, (m) =>
      editarPeca(m, peca.id, { nome: limpo && limpo !== definicao.name ? limpo : undefined }),
    );
  }
  function alternarTrava() {
    const nova = !travada;
    ui.editar(dados, atualizar, (m) =>
      editarPeca(m, peca.id, { travada: nova === Boolean(definicao.locked) ? undefined : nova }),
    );
  }
  function duplicar() {
    const base = ui.efetiva(dados);
    if (!base) return;
    const copia = duplicarPeca(base, peca.id);
    ui.editar(dados, atualizar, () => copia.montagem);
    ui.selecionado = copia.id;
  }
  function remover() {
    const id = peca.id;
    ui.selecionado = '';
    ui.editar(dados, atualizar, (m) => removerPeca(m, id));
  }
</script>

<header class="c3p-cabecalho">
  <svg
    class="c3p-icone-peca"
    viewBox="0 0 24 24"
    width="22"
    height="22"
    fill="none"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linejoin="round"
    aria-hidden="true"
    style="width:22px;height:22px"
  >
    <path d={definicao.icon} />
  </svg>
  <div class="c3p-nome">
    <input
      aria-label={pt('Nome da peça', 'Part name')}
      maxlength="60"
      placeholder={definicao.name}
      value={peca.nome ?? ''}
      onchange={(e) => renomear(e.currentTarget.value)}
    />
    <small>{definicao.name}</small>
  </div>
  <button
    type="button"
    class="c3p-quadrado"
    aria-pressed={travada}
    title={travada ? pt('Destravar', 'Unlock') : pt('Travar', 'Lock')}
    aria-label={travada ? pt('Destravar', 'Unlock') : pt('Travar', 'Lock')}
    onclick={alternarTrava}
  >
    <IconeSvg d={travada ? ICONE_CADEADO : ICONE_CADEADO_ABERTO} />
  </button>
  <button
    type="button"
    class="c3p-quadrado"
    aria-pressed={Boolean(peca.oculta)}
    title={peca.oculta ? pt('Mostrar', 'Show') : pt('Ocultar', 'Hide')}
    aria-label={peca.oculta ? pt('Mostrar', 'Show') : pt('Ocultar', 'Hide')}
    onclick={() =>
      ui.editar(dados, atualizar, (m) => editarPeca(m, peca.id, { oculta: peca.oculta ? undefined : true }))}
  >
    <Icon name={peca.oculta ? 'eye-off' : 'eye'} />
  </button>
  <button
    type="button"
    class="c3p-quadrado"
    title={pt('Duplicar', 'Duplicate')}
    aria-label={pt('Duplicar', 'Duplicate')}
    onclick={duplicar}
  >
    <Icon name="copy" />
  </button>
  <button
    type="button"
    class="c3p-quadrado c3p-perigo"
    title={pt('Remover', 'Remove')}
    aria-label={pt('Remover', 'Remove')}
    onclick={remover}
  >
    <Icon name="trash" />
  </button>
</header>

{#if travada}
  <div class="c3p-aviso" role="status">
    <IconeSvg d={ICONE_CADEADO} tamanho={16} />
    <span>{pt('Travada: não sai do lugar nem muda de tamanho.', 'Locked: it will not move or resize.')}</span>
    <button type="button" onclick={alternarTrava}>{pt('Destravar', 'Unlock')}</button>
  </div>
{/if}
