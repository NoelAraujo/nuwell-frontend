<script lang="ts">
  import { idioma } from '../../../state/idioma.svelte';
  import type { DadosCena3d } from '../../../blocos/cena3d/modelo';
  import type { PecaMontagem } from '../../../cenas3d/tipos';
  import { editarPeca } from '../edicao';
  import { uiCena3d as ui } from '../ui.svelte';
  import Deslizante from './Deslizante.svelte';
  import Grupo from './Grupo.svelte';

  type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;
  let {
    dados,
    atualizar,
    peca,
    travada,
    tamanhoPadrao,
  }: { dados: DadosCena3d; atualizar: Atualizar; peca: PecaMontagem; travada: boolean; tamanhoPadrao: number } =
    $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const TAMANHO_MAXIMO = 500;
  const graus = (v: number) => `${v}°`;
  const percentual = $derived(Math.round(((peca.tamanho ?? tamanhoPadrao) / tamanhoPadrao) * 100));

  function mudarTamanho(percentual: number) {
    const tamanho = Math.min(TAMANHO_MAXIMO, (tamanhoPadrao * percentual) / 100);
    ui.motor?.transformar({ [peca.id]: { tamanho } });
    ui.editar(
      dados,
      atualizar,
      (m) => editarPeca(m, peca.id, { tamanho: percentual === 100 ? undefined : tamanho }),
      `tamanho-${peca.id}`,
    );
  }
  function mudarAngulo(campo: 'giro' | 'inclinaX' | 'inclinaY', valor: number) {
    ui.motor?.transformar({ [peca.id]: { [campo]: valor } });
    ui.editar(dados, atualizar, (m) => editarPeca(m, peca.id, { [campo]: valor || undefined }), `${campo}-${peca.id}`);
  }
</script>

<Grupo id="tamanho-giro" titulo={pt('Tamanho e giro', 'Size and turn')}>
  <fieldset class="c3p-campos" disabled={travada}>
    <Deslizante
      id="c3p-tamanho"
      rotulo={pt('Tamanho', 'Size')}
      valor={percentual}
      min={25}
      max={300}
      passo={5}
      padrao={100}
      formato={(v) => `${v}%`}
      aoMudar={mudarTamanho}
    />
    <Deslizante
      id="c3p-giro"
      rotulo={pt('Giro', 'Turn')}
      valor={peca.giro ?? 0}
      min={-180}
      max={180}
      passo={5}
      padrao={0}
      formato={graus}
      aoMudar={(v) => mudarAngulo('giro', v)}
    />
    <Deslizante
      id="c3p-tombo-frente"
      rotulo={pt('Tombo para a frente', 'Tilt forward')}
      valor={peca.inclinaX ?? 0}
      min={-180}
      max={180}
      passo={5}
      padrao={0}
      formato={graus}
      aoMudar={(v) => mudarAngulo('inclinaX', v)}
    />
    <Deslizante
      id="c3p-tombo-lado"
      rotulo={pt('Tombo para o lado', 'Tilt sideways')}
      valor={peca.inclinaY ?? 0}
      min={-180}
      max={180}
      passo={5}
      padrao={0}
      formato={graus}
      aoMudar={(v) => mudarAngulo('inclinaY', v)}
    />
    <label class="c3p-chave">
      <span>{pt('Girar sozinha', 'Spin on its own')}</span>
      <input
        type="checkbox"
        role="switch"
        class="studio-switch-input"
        checked={Boolean(peca.girando)}
        onchange={(e) =>
          ui.editar(dados, atualizar, (m) => editarPeca(m, peca.id, { girando: e.currentTarget.checked || undefined }))}
      />
    </label>
  </fieldset>
</Grupo>
