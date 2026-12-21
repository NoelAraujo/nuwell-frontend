<script lang="ts">
  import { idioma } from '../../../state/idioma.svelte';
  import type { DadosCena3d } from '../../../blocos/cena3d/modelo';
  import type { MarcaMontagem, MontagemCena } from '../../../cenas3d/tipos';
  import { editarMarca } from '../edicao';
  import { uiCena3d as ui } from '../ui.svelte';
  import Deslizante from './Deslizante.svelte';
  import { alternarEtapaDaAnotacao } from './operacoes';

  type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;
  type Anotacao = Extract<MarcaMontagem, { tipo: 'pin' }>;
  let {
    dados,
    atualizar,
    montagem,
    indice,
    marca,
  }: { dados: DadosCena3d; atualizar: Atualizar; montagem: MontagemCena; indice: number; marca: Anotacao } = $props();

  let campo = $state<HTMLTextAreaElement>();
  $effect(() => {
    if (ui.focoPedido !== 'anotacao' || !campo) return;
    campo.focus();
    campo.select();
  });
  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const aparece = (etapa: number) => !marca.etapas || marca.etapas.includes(etapa);
  const unica = (etapa: number) => aparece(etapa) && (marca.etapas ?? montagem.etapas.map((_, i) => i)).length === 1;
  const mudando = $derived(ui.marcacao?.tipo === 'mover' && ui.marcacao.marca === indice);
  const editar = (campos: Partial<Anotacao>, grupo = '') =>
    ui.editar(dados, atualizar, (m) => editarMarca(m, indice, campos), grupo);
</script>

<label class="c3p-campo">
  <span class="c3p-rotulo">{pt('Texto', 'Text')}</span>
  <textarea
    bind:this={campo}
    data-cena3d-foco="anotacao"
    rows="3"
    maxlength="160"
    value={marca.texto}
    oninput={(e) => editar({ texto: e.currentTarget.value }, `marca-texto-${indice}`)}></textarea>
</label>

{#if montagem.etapas.length > 1}
  <fieldset class="c3p-campo c3p-etapas">
    <legend class="c3p-rotulo">{pt('Aparece em', 'Shown in')}</legend>
    {#each montagem.etapas as etapa, i (i)}
      <label class="c3p-marcar">
        <input
          type="checkbox"
          checked={aparece(i)}
          disabled={unica(i)}
          onchange={() => ui.editar(dados, atualizar, (m) => alternarEtapaDaAnotacao(m, indice, i))}
        />
        <span>{etapa.nome || pt(`Etapa ${i + 1}`, `Step ${i + 1}`)}</span>
      </label>
    {/each}
  </fieldset>
{/if}

<button
  type="button"
  class="c3p-largo"
  aria-pressed={mudando}
  onclick={() => (ui.marcacao = mudando ? null : { tipo: 'mover', marca: indice, ancora: 0 })}
>
  {mudando ? pt('Cancelar', 'Cancel') : pt('Mudar a posição', 'Change the position')}
</button>
{#if mudando}<p class="c3p-aviso" role="status">
    {pt('Clique na cena no ponto novo.', 'Click the new point in the scene.')}
  </p>{/if}

<Deslizante
  id="c3p-dx"
  rotulo={pt('Rótulo: para a direita', 'Label: to the right')}
  valor={marca.dx}
  min={-300}
  max={300}
  passo={5}
  padrao={0}
  aoMudar={(v) => editar({ dx: v }, `marca-dx-${indice}`)}
/>
<Deslizante
  id="c3p-dy"
  rotulo={pt('Rótulo: para baixo', 'Label: downward')}
  valor={marca.dy}
  min={-300}
  max={300}
  passo={5}
  padrao={0}
  aoMudar={(v) => editar({ dy: v }, `marca-dy-${indice}`)}
/>
