<script lang="ts">
  import { untrack } from 'svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { criarDadosCena3d, type DadosCena3d } from '../../blocos/cena3d/modelo';
  import type { BlockAppearance } from '../../types';
  import { sessaoEstudio } from '../sessao.svelte';
  import Cena3dAparencia from './Cena3dAparencia.svelte';
  import SettingsDisclosure from '../SettingsDisclosure.svelte';
  import Cena3dApresentacao from './Cena3dApresentacao.svelte';
  import Cena3dCopia from './Cena3dCopia.svelte';
  import Cena3dEtapas from './Cena3dEtapas.svelte';
  import Cena3dPropriedades from './Cena3dPropriedades.svelte';
  import { uiCena3d as ui } from './ui.svelte';
  import './cena3d.css';

  let {
    dados,
    aparencia = {},
    ferramenta,
    projeto,
    onferramenta,
    atualizar,
    atualizarAparencia,
  }: {
    dados: DadosCena3d;
    aparencia?: BlockAppearance;
    ferramenta: string;
    projeto: string;
    onferramenta: (id: string) => void;
    atualizar: (patch: Record<string, unknown>, unset?: string[]) => void;
    atualizarAparencia: (patch: Partial<BlockAppearance> | null) => void;
  } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);

  /** As abas curtas guardam os ids de ferramenta do catálogo: outros pontos do site abrem o estúdio por eles. */
  const ABAS = [
    { id: 'cena3dAjustar', br: 'Propriedades', en: 'Properties', painel: 'propriedades' },
    { id: 'cena3dEtapas', br: 'Etapa', en: 'Step', painel: 'etapa' },
    { id: 'cena3dApresentacao', br: 'Bloco', en: 'Block', painel: 'bloco' },
  ] as const;
  const PAINEL_DA_FERRAMENTA: Record<string, (typeof ABAS)[number]['painel']> = {
    cena3dEtapas: 'etapa',
    cena3dApresentacao: 'bloco',
    cena3dAparencia: 'bloco',
  };
  const painel = $derived(PAINEL_DA_FERRAMENTA[ferramenta] ?? 'propriedades');
  const abaAtiva = $derived(ABAS.find((aba) => aba.painel === painel)!.id);

  // Baixa só as disciplinas que a cena usa, e de novo se a pessoa trocar de cena ou trouxer peças de outra disciplina.
  $effect(() => void ui.preparar(dados));

  // Cada bloco aberto começa limpo; um bloco recém-inserido (ainda com a cena inicial) abre a folha de cenas.
  $effect(() => {
    void sessaoEstudio.endereco;
    untrack(() => {
      const novo = JSON.stringify(dados) === JSON.stringify(criarDadosCena3d());
      ui.reiniciar(dados.etapa, novo ? 'cenas' : '');
    });
  });

  // "Cenas" é a folha sobre o palco, não um painel: o catálogo a chama pelo mesmo id.
  $effect(() => {
    if (ferramenta !== 'cena3dCenas') return;
    ui.folha = 'cenas';
    onferramenta('cena3dAjustar');
  });

  function teclarNasAbas(evento: KeyboardEvent) {
    const passo = { ArrowRight: 1, ArrowLeft: -1 }[evento.key];
    if (!passo) return;
    evento.preventDefault();
    const proxima = ABAS[(ABAS.findIndex((a) => a.id === abaAtiva) + passo + ABAS.length) % ABAS.length]!;
    onferramenta(proxima.id);
    document.querySelector<HTMLElement>(`dialog[open] [data-studio-tab="${proxima.id}"]`)?.focus();
  }
</script>

<div class="cena3d-lateral">
  <div class="cena3d-abas" role="tablist" aria-label={pt('Seções', 'Sections')} tabindex="-1" onkeydown={teclarNasAbas}>
    {#each ABAS as aba (aba.id)}
      <button
        type="button"
        role="tab"
        id={`studio-tab-${aba.id}`}
        class="studio-tab"
        aria-selected={aba.id === abaAtiva}
        aria-controls="cena3d-painel"
        tabindex={aba.id === abaAtiva ? 0 : -1}
        data-studio-tab={aba.id}
        data-module-tool={aba.id}
        onclick={() => onferramenta(aba.id)}
      >
        {pt(aba.br, aba.en)}
      </button>
    {/each}
  </div>
  <div id="cena3d-painel" class="cena3d-painel" role="tabpanel" aria-labelledby={`studio-tab-${abaAtiva}`}>
    {#if painel === 'propriedades'}
      <Cena3dPropriedades {dados} {atualizar} {projeto} />
    {:else if painel === 'etapa'}
      <Cena3dEtapas {dados} {atualizar} />
    {:else}
      <div class="studio-control-stack">
        <SettingsDisclosure title={pt('Cópia da cena', 'Scene copy')}>
          <Cena3dCopia {dados} {atualizar} />
        </SettingsDisclosure>
        <SettingsDisclosure title={pt('Apresentação', 'Presentation')} open>
          <Cena3dApresentacao {dados} {atualizar} />
        </SettingsDisclosure>
        <SettingsDisclosure title={pt('Aparência do bloco', 'Block appearance')}>
          <Cena3dAparencia {aparencia} {atualizarAparencia} />
        </SettingsDisclosure>
      </div>
    {/if}
  </div>
</div>

<style>
  .cena3d-lateral {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }
  .cena3d-abas {
    display: flex;
    gap: 2px;
    padding: 8px 12px 0;
    border-bottom: 1px solid var(--line-mid);
  }
  .cena3d-abas button {
    flex: 1;
    min-height: 34px;
    padding: 4px 8px;
    border: 0;
    border-bottom: 2px solid transparent;
    border-radius: 6px 6px 0 0;
    background: transparent;
    font-size: 13px;
    font-weight: 600;
    color: var(--muted);
  }
  .cena3d-abas button[aria-selected='true'] {
    color: var(--accent);
    border-bottom-color: var(--accent);
  }
  .cena3d-painel {
    min-height: 0;
    padding: 14px 16px 20px;
  }
</style>
