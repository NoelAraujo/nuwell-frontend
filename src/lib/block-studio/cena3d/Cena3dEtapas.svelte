<script lang="ts">
  import { idioma } from '../../state/idioma.svelte';
  import type { DadosCena3d } from '../../blocos/cena3d/modelo';
  import { itemOf } from '../../cenas3d/catalog/registro.js';
  import { definirVista, mudarEtapa, rotulosDasPecas } from './edicao';
  import { uiCena3d as ui } from './ui.svelte';

  let {
    dados,
    atualizar,
  }: { dados: DadosCena3d; atualizar: (patch: Record<string, unknown>, unset?: string[]) => void } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const montagem = $derived(ui.efetiva(dados));
  const total = $derived(montagem?.etapas.length ?? 0);
  const indice = $derived(Math.min(ui.etapa, Math.max(0, total - 1)));
  const etapa = $derived(montagem?.etapas[indice]);
  const rotulos = $derived(rotulosDasPecas(montagem?.pecas ?? [], (tipo) => itemOf({ fixture: tipo })?.name ?? tipo));

  function editarEtapa(campos: Parameters<typeof mudarEtapa>[2]) {
    ui.editar(dados, atualizar, (m) => mudarEtapa(m, indice, campos));
  }

  function alternarFoco(id: string, ligado: boolean) {
    const atual = etapa?.foco ?? [];
    editarEtapa({ foco: ligado ? [...atual, id] : atual.filter((f) => f !== id) });
  }

  function usarVistaAtual() {
    const vista = ui.motor?.vista();
    if (vista) ui.editar(dados, atualizar, (m) => definirVista(m, indice, vista));
  }
</script>

<div class="studio-control-stack cena3d-etapas-painel">
  {#if !montagem}
    <p class="studio-control-note" role="status">
      {ui.erro || pt('Carregando as etapas…', 'Loading the steps…')}
    </p>
  {:else if etapa}
    <p class="studio-control-note">
      {pt(
        'Cada etapa é um momento da animação: a câmera, a explicação e as peças em foco. Crie e reordene as etapas na faixa abaixo do palco.',
        'Each step is a moment of the animation: the camera, the explanation and the parts in focus. Create and reorder steps in the strip below the stage.',
      )}
    </p>
    <section class="studio-control-stack" aria-label={pt('Etapa escolhida', 'Chosen step')}>
      <h4>{pt(`Etapa ${indice + 1} de ${total}`, `Step ${indice + 1} of ${total}`)}</h4>
      <label class="studio-control-field">
        <span>{pt('Nome da etapa', 'Step name')}</span>
        <input
          maxlength="60"
          value={etapa.nome}
          onchange={(ev) => editarEtapa({ nome: ev.currentTarget.value.trim() || etapa.nome })}
        />
      </label>
      <div class="studio-control-field">
        <span>{pt('Câmera', 'Camera')}</span>
        <p class="studio-control-note">
          {pt(
            'Gire e aproxime a cena no palco até ficar como você quer mostrar.',
            'Turn and zoom the scene on the stage until it looks the way you want to show it.',
          )}
        </p>
        <div class="studio-control-actions">
          <button type="button" disabled={!ui.motor} onclick={usarVistaAtual}>
            {pt('Usar a vista atual', 'Use the current view')}
          </button>
        </div>
      </div>
      <label class="studio-control-field">
        <span>{pt('Explicação para os alunos', 'Explanation for students')}</span>
        <textarea
          rows="3"
          value={etapa.nota ?? ''}
          onchange={(ev) => editarEtapa({ nota: ev.currentTarget.value.trim() || undefined })}></textarea>
      </label>
      <label class="studio-control-field">
        <span>{pt('Destaque curto (opcional)', 'Short highlight (optional)')}</span>
        <input
          maxlength="60"
          value={etapa.destaque ?? ''}
          onchange={(ev) => editarEtapa({ destaque: ev.currentTarget.value.trim() || undefined })}
        />
      </label>
      <label class="studio-control-field">
        <span>{pt('Ondas no cartão (óptica)', 'Waves on the card (optics)')}</span>
        <select
          value={etapa.fase ?? ''}
          onchange={(ev) => {
            const fase = ev.currentTarget.value;
            editarEtapa({ fase: fase === 'in' || fase === 'out' ? fase : undefined });
          }}
        >
          <option value="">{pt('Não mostrar', 'Do not show')}</option>
          <option value="in">{pt('Em fase (soma)', 'In phase (adds up)')}</option>
          <option value="out">{pt('Fora de fase (π)', 'Out of phase (π)')}</option>
        </select>
      </label>
      <fieldset class="studio-control-field cena3d-foco">
        <legend>{pt('Peças em foco', 'Parts in focus')}</legend>
        <p class="studio-control-note">
          {pt('As outras peças ficam esmaecidas nesta etapa.', 'The other parts are dimmed in this step.')}
        </p>
        {#each montagem.pecas as p (p.id)}
          <label class="studio-control-check">
            <input
              type="checkbox"
              checked={etapa.foco?.includes(p.id) ?? false}
              onchange={(ev) => alternarFoco(p.id, ev.currentTarget.checked)}
            />
            <span>{rotulos.get(p.id)}</span>
          </label>
        {:else}
          <p class="studio-control-note">{pt('Adicione peças para escolher o foco.', 'Add parts to choose the focus.')}</p>
        {/each}
      </fieldset>
    </section>
  {/if}
</div>

<style>
  h4 {
    margin: 0;
    font-size: 14px;
  }
  .cena3d-foco {
    margin: 0;
    padding: 0;
    border: 0;
  }
  .cena3d-foco legend {
    padding: 0;
    margin-bottom: 4px;
  }
</style>
