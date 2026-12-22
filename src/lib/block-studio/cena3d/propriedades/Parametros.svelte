<script lang="ts">
  import { idioma } from '../../../state/idioma.svelte';
  import { prepararTikz } from '../../../blocos/cena3d/tikz';
  import type { DadosCena3d } from '../../../blocos/cena3d/modelo';
  import { defaultsOf } from '../../../cenas3d/catalog/registro.js';
  import type {
    DefinicaoPeca,
    MontagemCena,
    ParametroPeca,
    PecaMontagem,
    ValorParametro,
  } from '../../../cenas3d/tipos';
  import { definirParametro, valoresDaPeca } from '../edicao';
  import { uiCena3d as ui } from '../ui.svelte';
  import Deslizante from './Deslizante.svelte';

  type Atualizar = (patch: Record<string, unknown>, unset?: string[]) => void;
  let {
    dados,
    atualizar,
    montagem,
    peca,
    definicao,
  }: {
    dados: DadosCena3d;
    atualizar: Atualizar;
    montagem: MontagemCena;
    peca: PecaMontagem;
    definicao: DefinicaoPeca;
  } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
  const valores = $derived(valoresDaPeca(montagem, peca.id, ui.etapa, defaultsOf(definicao)));
  const visiveis = $derived((definicao.params ?? []).filter((p) => p.when?.(valores) ?? true));
  const nota = $derived(typeof definicao.model === 'function' ? definicao.model(valores) : definicao.model);
  const leituras = $derived.by(() => {
    void ui.revisao;
    return ui.motor ? ui.motor.leituras(peca.id) : [];
  });
  const porEtapa = $derived(ui.escopo === 'etapa' && montagem.etapas.length > 1);
  const nomeDaEtapa = $derived(montagem.etapas[ui.etapa]?.nome ?? '');
  const ehNumero = (p: ParametroPeca) => typeof p.value === 'number';
  const formatar = (p: ParametroPeca) => (v: number) =>
    `${Number(v.toFixed(3)).toLocaleString('pt-BR')}${p.unit ? ` ${p.unit}` : ''}`;

  function mudar(chave: string, valor: ValorParametro, continuo = false) {
    const id = peca.id;
    const novos = { ...valores, [chave]: valor };
    ui.motor?.definirParametros(id, novos);
    // Um desenho em TikZ é lido em segundo plano; depois a peça se refaz com os valores que tiver então.
    const preparo = prepararTikz({ objetos: [{ id, fixture: peca.peca, params: novos }], etapas: [] });
    void preparo?.then(() => {
      ui.motor?.definirParametros(id, {});
      ui.revisao++;
    });
    ui.editar(
      dados,
      atualizar,
      (m) => definirParametro(m, id, chave, valor, porEtapa ? ui.etapa : 'cena'),
      continuo ? `param-${id}-${chave}` : '',
    );
    ui.revisao++;
  }
</script>

{#if visiveis.length && montagem.etapas.length > 1}
  <div class="c3p-campo">
    <span class="c3p-rotulo">{pt('Quando eu mudar um valor, ele vale', 'When I change a value, it applies')}</span>
    <div class="c3p-opcoes" role="group" aria-label={pt('Alcance da mudança', 'Scope of the change')}>
      <button type="button" aria-pressed={!porEtapa} onclick={() => (ui.escopo = 'cena')}>
        {pt('Na cena toda', 'To the whole scene')}
      </button>
      <button type="button" aria-pressed={porEtapa} onclick={() => (ui.escopo = 'etapa')}>
        {pt('Só nesta etapa', 'Only in this step')}
      </button>
    </div>
    <p class="c3p-nota">
      {porEtapa
        ? pt(
            `Só na etapa «${nomeDaEtapa}». As outras etapas ficam como estão.`,
            `Only in step “${nomeDaEtapa}”. Other steps stay as they are.`,
          )
        : pt('Todas as etapas passam a usar este valor.', 'Every step uses this value.')}
    </p>
  </div>
{/if}

{#each visiveis as p (p.key)}
  {@const id = `c3p-${peca.id}-${p.key}`}
  {@const valor = valores[p.key] ?? p.value}
  {#if p.options?.length}
    <label class="c3p-campo">
      <span class="c3p-rotulo">{p.label}</span>
      <select value={String(valor)} onchange={(e) => mudar(p.key, e.currentTarget.value)}>
        {#each p.options as [opcao, texto] (opcao)}<option value={opcao}>{texto}</option>{/each}
      </select>
    </label>
  {:else if typeof p.value === 'boolean'}
    <label class="c3p-chave">
      <span>{p.label}</span>
      <input
        type="checkbox"
        role="switch"
        class="studio-switch-input"
        checked={Boolean(valor)}
        onchange={(e) => mudar(p.key, e.currentTarget.checked)}
      />
    </label>
  {:else if ehNumero(p) && p.min !== undefined && p.max !== undefined}
    <Deslizante
      {id}
      rotulo={p.label}
      valor={Number(valor)}
      min={p.min}
      max={p.max}
      passo={p.step ?? 1}
      padrao={Number(p.value)}
      formato={formatar(p)}
      aoMudar={(v) => mudar(p.key, v, true)}
    />
  {:else if p.lines}
    <label class="c3p-campo">
      <span class="c3p-rotulo">{p.label}</span>
      <textarea
        class="c3p-codigo"
        rows={p.lines}
        maxlength={p.max}
        spellcheck="false"
        autocapitalize="off"
        value={String(valor)}
        onchange={(e) => mudar(p.key, e.currentTarget.value)}></textarea>
    </label>
  {:else}
    <label class="c3p-campo">
      <span class="c3p-rotulo">{p.label}</span>
      <input
        type={ehNumero(p) ? 'number' : 'text'}
        maxlength={ehNumero(p) ? undefined : p.max}
        value={String(valor)}
        onchange={(e) => mudar(p.key, ehNumero(p) ? Number(e.currentTarget.value) : e.currentTarget.value)}
      />
    </label>
  {/if}
{/each}

{#if leituras.length}
  <dl class="c3p-leituras" aria-label={pt('Resultados', 'Results')}>
    {#each leituras as [rotulo, valor] (rotulo)}
      <div>
        <dt>{rotulo}</dt>
        <dd>{valor}</dd>
      </div>
    {/each}
  </dl>
{/if}
{#if nota}<p class="c3p-nota">{nota}</p>{/if}
