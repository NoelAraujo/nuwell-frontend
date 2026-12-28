<script lang="ts">
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { nomesDasEtapas, tituloDaCena3d, type DadosCena3d } from '../../blocos/cena3d/modelo';

  /** Como a cena aparece no slide. A cena em si é editada no editor de formas 3D. */
  let {
    dados,
    atualizar,
    abrirEditor,
  }: {
    dados: DadosCena3d;
    atualizar: (patch: Record<string, unknown>) => void;
    abrirEditor: () => void;
  } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const nomes = $derived(nomesDasEtapas(dados));
  const interruptores = $derived<{ campo: 'porEtapas' | 'notas' | 'girar'; rotulo: string; ajuda?: string }[]>([
    {
      campo: 'porEtapas',
      rotulo: pt('Avançar etapa a cada clique', 'Advance one step per click'),
      ajuda: pt('Desligado, o slide mostra só a etapa inicial.', 'When off, the slide shows only the starting step.'),
    },
    { campo: 'notas', rotulo: pt('Mostrar as explicações', 'Show the explanations') },
    {
      campo: 'girar',
      rotulo: pt('Deixar girar a cena', 'Let people turn the scene'),
      ajuda: pt(
        'Arrastar gira e a roda aproxima, também na apresentação.',
        'Dragging turns it and the wheel zooms, also while presenting.',
      ),
    },
  ]);
</script>

<div class="studio-control-stack">
  <button type="button" onclick={abrirEditor}>{pt('Editar formas 3D', 'Edit 3D shapes')}</button>

  <label class="studio-control-field">
    <span>{pt('Título', 'Title')}</span>
    <input
      value={dados.titulo}
      maxlength="120"
      placeholder={tituloDaCena3d({ ...dados, titulo: '' })}
      onchange={(e) => atualizar({ titulo: e.currentTarget.value.trim() })}
    />
  </label>

  {#if nomes.length > 1}
    <label class="studio-control-field">
      <span>{pt('Começar na etapa', 'Start at step')}</span>
      <select
        value={String(Math.max(0, Math.min(nomes.length - 1, dados.etapa)))}
        onchange={(e) => atualizar({ etapa: Number(e.currentTarget.value) })}
      >
        {#each nomes as nome, i (i)}<option value={String(i)}>{i + 1}. {nome}</option>{/each}
      </select>
    </label>
  {/if}

  {#each interruptores as { campo, rotulo, ajuda } (campo)}
    <div class="studio-control-field">
      <label class="studio-control-check studio-control-switch">
        <span>{rotulo}</span>
        <input
          type="checkbox"
          role="switch"
          class="studio-switch-input"
          checked={dados[campo]}
          onchange={(e) => atualizar({ [campo]: e.currentTarget.checked })}
        />
      </label>
      {#if ajuda}<p class="studio-control-note">{ajuda}</p>{/if}
    </div>
  {/each}

  <SettingsSlider
    id="cena3d-transicao"
    label={pt('Duração da passagem entre etapas', 'Time between steps')}
    min={0}
    max={3000}
    step={50}
    value={dados.transicao}
    format={(v) => (v ? `${(v / 1000).toLocaleString(idioma.atual)} s` : pt('Sem animação', 'No animation'))}
    oninput={(v) => atualizar({ transicao: v })}
    onreset={() => atualizar({ transicao: 1050 })}
  />
</div>
