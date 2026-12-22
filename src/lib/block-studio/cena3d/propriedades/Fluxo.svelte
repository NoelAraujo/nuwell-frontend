<script lang="ts">
  import { idioma } from '../../../state/idioma.svelte';
  import type { DadosCena3d } from '../../../blocos/cena3d/modelo';
  import type { EfeitoDeFluxo, MarcaMontagem, MontagemCena } from '../../../cenas3d/tipos';
  import { EFEITOS_DE_FLUXO } from '../../../cenas3d/tipos';
  import { editarMarca } from '../edicao';
  import { uiCena3d as ui } from '../ui.svelte';
  import Deslizante from './Deslizante.svelte';
  import { inverterAncoras } from './operacoes';
  import Pontos from './Pontos.svelte';

  type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;
  type Fluxo = Extract<MarcaMontagem, { tipo: 'fluxo' }>;
  let {
    dados,
    atualizar,
    montagem,
    indice,
    marca,
  }: { dados: DadosCena3d; atualizar: Atualizar; montagem: MontagemCena; indice: number; marca: Fluxo } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const EFEITOS: Record<EfeitoDeFluxo, [string, string]> = {
    caminho: ['Caminho com setas', 'Path with arrows'],
    cachoeira: ['Cachoeira', 'Waterfall'],
    chuva: ['Chuva', 'Rain'],
    bolhas: ['Bolhas', 'Bubbles'],
    brasas: ['Brasas', 'Embers'],
    cometas: ['Cometas', 'Comets'],
    vortice: ['Vórtice', 'Vortex'],
    particulas: ['Partículas', 'Particles'],
    pulsos: ['Pulsos', 'Pulses'],
  };
  const editar = (campos: Partial<Fluxo>, grupo = '') =>
    ui.editar(dados, atualizar, (m) => editarMarca(m, indice, campos), grupo);
</script>

<label class="c3p-campo">
  <span class="c3p-rotulo">{pt('Efeito', 'Effect')}</span>
  <select value={marca.efeito} onchange={(e) => editar({ efeito: e.currentTarget.value as EfeitoDeFluxo })}>
    {#each EFEITOS_DE_FLUXO as efeito (efeito)}<option value={efeito}>{pt(...EFEITOS[efeito])}</option>{/each}
  </select>
</label>
<Deslizante
  id="c3p-fluxo-largura"
  rotulo={pt('Largura', 'Width')}
  valor={marca.largura}
  min={4}
  max={400}
  passo={2}
  padrao={60}
  aoMudar={(v) => editar({ largura: v }, `fluxo-largura-${indice}`)}
/>
<Deslizante
  id="c3p-fluxo-densidade"
  rotulo={pt('Densidade', 'Density')}
  valor={marca.densidade}
  min={10}
  max={150}
  passo={5}
  padrao={60}
  aoMudar={(v) => editar({ densidade: v }, `fluxo-densidade-${indice}`)}
/>
<Deslizante
  id="c3p-fluxo-velocidade"
  rotulo={pt('Velocidade', 'Speed')}
  valor={marca.velocidade}
  min={1}
  max={10}
  passo={1}
  padrao={4}
  aoMudar={(v) => editar({ velocidade: v }, `fluxo-velocidade-${indice}`)}
/>
<label class="c3p-chave">
  <span>{pt('Ida e volta', 'Back and forth')}</span>
  <input
    type="checkbox"
    role="switch"
    class="studio-switch-input"
    checked={marca.idaEVolta}
    onchange={(e) => editar({ idaEVolta: e.currentTarget.checked })}
  />
</label>
<Pontos {dados} {atualizar} {montagem} {indice} {marca} nomes={[pt('Origem', 'From'), pt('Destino', 'To')]} />
<button type="button" class="c3p-largo" onclick={() => ui.editar(dados, atualizar, (m) => inverterAncoras(m, indice))}>
  {pt('Inverter origem e destino', 'Swap source and destination')}
</button>
