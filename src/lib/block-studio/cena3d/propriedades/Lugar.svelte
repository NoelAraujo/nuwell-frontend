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
  }: { dados: DadosCena3d; atualizar: Atualizar; peca: PecaMontagem; travada: boolean } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const apoiando = $derived(ui.marcacao?.tipo === 'apoiar' && ui.marcacao.peca === peca.id);
  const metros = (v: number) => String(v);

  function mudar(campo: 'x' | 'y' | 'altura', valor: number) {
    ui.motor?.transformar({ [peca.id]: { [campo]: valor } });
    ui.editar(
      dados,
      atualizar,
      (m) => editarPeca(m, peca.id, { [campo]: campo === 'altura' && !valor ? undefined : valor }),
      `lugar-${peca.id}-${campo}`,
    );
  }
</script>

<Grupo id="lugar" titulo={pt('Lugar', 'Position')}>
  <fieldset class="c3p-campos" disabled={travada}>
    <Deslizante
      id="c3p-x"
      rotulo={pt('Esquerda ↔ direita (x)', 'Left ↔ right (x)')}
      valor={peca.x}
      min={-600}
      max={600}
      passo={5}
      padrao={0}
      formato={metros}
      aoMudar={(v) => mudar('x', v)}
    />
    <Deslizante
      id="c3p-y"
      rotulo={pt('Frente ↔ fundo (y)', 'Front ↔ back (y)')}
      valor={peca.y}
      min={-600}
      max={600}
      passo={5}
      padrao={0}
      formato={metros}
      aoMudar={(v) => mudar('y', v)}
    />
    <Deslizante
      id="c3p-altura"
      rotulo={pt('Altura', 'Height')}
      valor={peca.altura ?? 0}
      min={-250}
      max={500}
      passo={5}
      padrao={0}
      formato={metros}
      aoMudar={(v) => mudar('altura', v)}
    />
    {#if apoiando}
      <div class="c3p-aviso" role="status">
        <span>
          {pt(
            'Clique no ponto de outra peça em que esta vai pousar.',
            'Click the point on another part where this one will rest.',
          )}
        </span>
        <button type="button" onclick={() => (ui.marcacao = null)}>{pt('Cancelar', 'Cancel')}</button>
      </div>
    {:else}
      <button type="button" class="c3p-largo" onclick={() => (ui.marcacao = { tipo: 'apoiar', peca: peca.id })}>
        {pt('Apoiar em uma superfície', 'Rest on a surface')}
      </button>
    {/if}
  </fieldset>
</Grupo>
