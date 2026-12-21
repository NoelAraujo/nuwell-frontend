<script lang="ts">
  import { idioma } from '../../../state/idioma.svelte';
  import type { DadosCena3d } from '../../../blocos/cena3d/modelo';
  import type { MarcaMontagem, MontagemCena } from '../../../cenas3d/tipos';
  import { editarMarca } from '../edicao';
  import { uiCena3d as ui } from '../ui.svelte';
  import { inverterAncoras } from './operacoes';
  import Pontos from './Pontos.svelte';

  type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;
  type Feixe = Extract<MarcaMontagem, { tipo: 'feixe' }>;
  let {
    dados,
    atualizar,
    montagem,
    indice,
    marca,
  }: { dados: DadosCena3d; atualizar: Atualizar; montagem: MontagemCena; indice: number; marca: Feixe } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
</script>

<label class="c3p-chave">
  <span>{pt('Pulso animado', 'Animated pulse')}</span>
  <input
    type="checkbox"
    role="switch"
    class="studio-switch-input"
    checked={marca.animado}
    onchange={(e) => ui.editar(dados, atualizar, (m) => editarMarca(m, indice, { animado: e.currentTarget.checked }))}
  />
</label>
<Pontos {dados} {atualizar} {montagem} {indice} {marca} acrescentar />
<button type="button" class="c3p-largo" onclick={() => ui.editar(dados, atualizar, (m) => inverterAncoras(m, indice))}>
  {pt('Inverter o sentido', 'Reverse direction')}
</button>
