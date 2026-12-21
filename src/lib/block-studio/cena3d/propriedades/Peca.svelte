<script lang="ts">
  import { idioma } from '../../../state/idioma.svelte';
  import type { DadosCena3d } from '../../../blocos/cena3d/modelo';
  import type { DefinicaoPeca, MontagemCena, PecaMontagem } from '../../../cenas3d/tipos';
  import { editarPeca } from '../edicao';
  import { uiCena3d as ui } from '../ui.svelte';
  import Cabecalho from './Cabecalho.svelte';
  import Camada from './Camada.svelte';
  import Cor from './Cor.svelte';
  import Grupo from './Grupo.svelte';
  import Lugar from './Lugar.svelte';
  import { ehCamada, travadaEfetiva } from './operacoes';
  import Parametros from './Parametros.svelte';
  import TamanhoGiro from './TamanhoGiro.svelte';

  type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;
  let {
    dados,
    atualizar,
    montagem,
    peca,
    definicao,
    projeto,
  }: {
    dados: DadosCena3d;
    atualizar: Atualizar;
    montagem: MontagemCena;
    peca: PecaMontagem;
    definicao: DefinicaoPeca;
    projeto: string;
  } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const TAMANHO_PADRAO = 80;
  const travada = $derived(travadaEfetiva(peca, definicao));
  const comParametros = $derived(Boolean(definicao.params?.length || definicao.model || definicao.readings));
</script>

<Cabecalho {dados} {atualizar} {peca} {definicao} {travada} />
<div class="c3p-secao">
  {#if ehCamada(peca)}
    <Camada {dados} {atualizar} {peca} {projeto} />
  {/if}
  {#if comParametros}
    <Grupo id="parametros" titulo={pt('Ajustes da peça', 'Part settings')}>
      <Parametros {dados} {atualizar} {montagem} {peca} {definicao} />
    </Grupo>
  {/if}
  {#if definicao.color}
    <Grupo id="cor" titulo={pt('Cor', 'Color')}>
      <Cor
        valor={peca.cor ?? definicao.color}
        original={definicao.color}
        rotulo={pt('Cor da peça', 'Part color')}
        aoMudar={(cor) => ui.editar(dados, atualizar, (m) => editarPeca(m, peca.id, { cor }), `cor-${peca.id}`)}
        aoRestaurar={() => ui.editar(dados, atualizar, (m) => editarPeca(m, peca.id, { cor: undefined }))}
      />
    </Grupo>
  {/if}
  <Lugar {dados} {atualizar} {peca} {travada} />
  <TamanhoGiro {dados} {atualizar} {peca} {travada} tamanhoPadrao={definicao.size ?? TAMANHO_PADRAO} />
</div>
