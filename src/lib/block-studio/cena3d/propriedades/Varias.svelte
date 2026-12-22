<script lang="ts">
  import Icon from '../../../components/Icon.svelte';
  import { idioma } from '../../../state/idioma.svelte';
  import type { DadosCena3d } from '../../../blocos/cena3d/modelo';
  import { itemOf } from '../../../cenas3d/catalog/registro.js';
  import type { MontagemCena } from '../../../cenas3d/tipos';
  import { alinharPecas, alternarNasPecas, colarPecas, distribuirPecas, editarPeca, removerPecas } from '../edicao';
  import { uiCena3d as ui } from '../ui.svelte';
  import Cor from './Cor.svelte';
  import Grupo from './Grupo.svelte';
  import { afastarCamadas, ehCamada, travadaEfetiva } from './operacoes';

  type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;
  let {
    dados,
    atualizar,
    montagem,
    ids,
  }: { dados: DadosCena3d; atualizar: Atualizar; montagem: MontagemCena; ids: string[] } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const escolhidas = $derived(ids.flatMap((id) => montagem.pecas.filter((p) => p.id === id)));
  const ultima = $derived(escolhidas.at(-1));
  const todasCamadas = $derived(escolhidas.length > 0 && escolhidas.every(ehCamada));
  const todasTravadas = $derived(escolhidas.every((p) => travadaEfetiva(p, itemOf({ fixture: p.peca }))));
  const todasOcultas = $derived(escolhidas.every((p) => p.oculta));
  const corComum = $derived(ultima?.cor ?? itemOf({ fixture: ultima?.peca ?? '' })?.color ?? '#6842e9');
  const EIXOS = [
    ['x', 'X'],
    ['y', 'Y'],
    ['altura', pt('Altura', 'Height')],
  ] as const;

  const editar = (transformar: (m: MontagemCena) => MontagemCena, grupo = '') =>
    ui.editar(dados, atualizar, transformar, grupo);

  function duplicar() {
    const copia = colarPecas(montagem, escolhidas);
    editar(() => copia.montagem);
    ui.selecao = copia.ids.map((id) => ({ tipo: 'peca', id }));
  }
  function remover() {
    ui.selecao = [];
    editar((m) => removerPecas(m, ids));
  }
  function pintar(cor: string) {
    editar((m) => ids.reduce((acc, id) => editarPeca(acc, id, { cor }), m), 'cor-varias');
  }
</script>

<header class="c3p-cabecalho">
  <div class="c3p-nome">
    <strong>{pt(`${escolhidas.length} peças escolhidas`, `${escolhidas.length} parts selected`)}</strong>
    <small>
      {pt('Alinhar e distribuir usam a última escolhida.', 'Align and distribute use the last one selected.')}
    </small>
  </div>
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
<div class="c3p-secao">
  <Grupo id="varias-alinhar" titulo={pt('Alinhar pela última escolhida', 'Align to the last selected')}>
    <div class="c3p-linha-botoes" role="group" aria-label={pt('Alinhar', 'Align')}>
      {#each EIXOS as [eixo, nome] (eixo)}
        <button type="button" onclick={() => editar((m) => alinharPecas(m, ids, eixo))}>{nome}</button>
      {/each}
    </div>
    {#if escolhidas.length >= 3}
      <span class="c3p-rotulo">{pt('Espaços iguais', 'Equal spacing')}</span>
      <div class="c3p-linha-botoes" role="group" aria-label={pt('Distribuir', 'Distribute')}>
        {#each EIXOS as [eixo, nome] (eixo)}
          <button type="button" onclick={() => editar((m) => distribuirPecas(m, ids, eixo))}>
            {pt('Em', 'In')}
            {nome}
          </button>
        {/each}
      </div>
    {:else}
      <p class="c3p-nota">
        {pt(
          'Com três ou mais peças você também pode distribuir em espaços iguais.',
          'With three or more parts you can also space them evenly.',
        )}
      </p>
    {/if}
    {#if todasCamadas}
      <button type="button" class="c3p-largo" onclick={() => editar((m) => afastarCamadas(m, ids))}>
        {pt('Afastar camadas', 'Space the layers apart')}
      </button>
    {/if}
  </Grupo>
  <Grupo id="varias-cor" titulo={pt('Cor em comum', 'Shared color')}>
    <Cor valor={corComum} rotulo={pt('Cor das peças', 'Parts color')} aoMudar={pintar} />
  </Grupo>
  <div class="c3p-linha-botoes">
    <button
      type="button"
      aria-pressed={todasTravadas}
      onclick={() => editar((m) => ids.reduce((acc, id) => editarPeca(acc, id, { travada: !todasTravadas }), m))}
    >
      {todasTravadas ? pt('Destravar todas', 'Unlock all') : pt('Travar todas', 'Lock all')}
    </button>
    <button type="button" aria-pressed={todasOcultas} onclick={() => editar((m) => alternarNasPecas(m, ids, 'oculta'))}>
      {todasOcultas ? pt('Mostrar todas', 'Show all') : pt('Ocultar todas', 'Hide all')}
    </button>
  </div>
</div>
