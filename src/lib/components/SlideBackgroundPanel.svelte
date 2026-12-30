<script lang="ts">
  import type { FundoSlide, Slide } from '../types';
  import { editor } from '../state/editor.svelte';
  import { idioma } from '../state/idioma.svelte';
  import { accent } from '../state/accent.svelte';
  import { INK_CLARO, INK_ESCURO, superficiesHarmonicas } from '../block-studio/cores';
  import { referenciaCorHarmonica } from '../coresHarmonicas';
  import { autossave } from '../projetos/autossave.svelte';
  import { pastaLocal } from '../projetos/pastaLocal.svelte';
  import { salvarImagemProjeto } from '../projetos/api';
  import { slugDoTitulo } from '../deck/projetos';
  import DinamicoEstudio from '../block-studio/dinamico/DinamicoEstudio.svelte';
  import { completarDadosDinamico, dadosDeFundoDinamico, type DadosDinamico } from '../blocos/dinamico/modelo';
  import ColorControl from './ColorControl.svelte';
  import SettingsSlider from './SettingsSlider.svelte';
  import Icon from './Icon.svelte';

  let { slide }: { slide: Slide } = $props();

  const pt = $derived(idioma.atual === 'pt-BR');
  const txt = (p: string, e: string) => (pt ? p : e);

  let uploading = $state(false);
  let erroUpload = $state('');
  let fileInput = $state<HTMLInputElement>();

  type Modo = 'padrao' | FundoSlide['tipo'];
  const modo = $derived<Modo>(!slide.fundo ? 'padrao' : slide.fundo.tipo);

  const presetsCor = $derived.by(() => {
    void accent.value;
    return [
      ...superficiesHarmonicas().map((item) => ({
        id: item.id,
        label: txt(item.labelPt, item.labelEn),
        preview: item.color,
        ink: item.ink,
        value: item.value,
      })),
      { id: 'papel', label: txt('Papel', 'Paper'), preview: '#f7f4ee', ink: INK_ESCURO, value: '#f7f4ee' },
      { id: 'escuro', label: txt('Grafite', 'Graphite'), preview: '#151a1e', ink: INK_CLARO, value: '#151a1e' },
    ];
  });

  function atualizarFundo(proximo: FundoSlide | undefined) {
    editor.setSlideFundo(slide.id, proximo);
  }

  function escolherModo(proximoModo: Modo) {
    erroUpload = '';
    if (proximoModo === 'padrao') {
      atualizarFundo(undefined);
      return;
    }
    if (proximoModo === 'cor') {
      atualizarFundo({
        tipo: 'cor',
        cor: slide.fundo?.cor || referenciaCorHarmonica('background', 0),
        texto: 'auto',
      });
      return;
    }
    if (proximoModo === 'dinamico') {
      if (modo === 'dinamico') return;
      // O slide já tem o bloco: ele passa para trás em vez de surgir um segundo fundo.
      const bloco = slide.blocks.find((item) => item.type === 'dinamico');
      if (bloco) editor.usarDinamicoComoFundo(slide.id, bloco.id);
      else atualizarFundo({ tipo: 'dinamico', dinamico: { estilo: 'vetores', paleta: 'grafite' } });
      return;
    }
    if (slide.fundo?.imagem) {
      atualizarFundo({
        ...slide.fundo,
        tipo: 'imagem',
        veu: slide.fundo.veu ?? { cor: 'escuro', intensidade: 0.4 },
      });
    } else {
      fileInput?.click();
    }
  }

  const dadosDinamico = $derived(
    completarDadosDinamico({ ...slide.fundo?.dinamico, titulo: '', subtitulo: '' }) as unknown as DadosDinamico,
  );
  function atualizarDinamico(patch: Record<string, unknown>, unset: string[] = []) {
    if (slide.fundo?.tipo !== 'dinamico') return;
    const dados: Record<string, unknown> = { ...dadosDinamico, ...patch };
    for (const campo of unset) delete dados[campo];
    atualizarFundo({ ...slide.fundo, dinamico: dadosDeFundoDinamico(dados) });
  }
  function escolherAreaTexto(valor: string) {
    if (slide.fundo?.tipo !== 'dinamico') return;
    const { areaTexto: _atual, ...fundo } = slide.fundo;
    atualizarFundo(valor ? { ...fundo, areaTexto: valor as DadosDinamico['alinhamento'] } : fundo);
  }

  function atualizarCampoImagem(patch: Partial<FundoSlide>) {
    if (!slide.fundo || slide.fundo.tipo !== 'imagem') return;
    atualizarFundo({ ...slide.fundo, ...patch });
  }

  async function aoEscolherArquivo(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      erroUpload = txt(
        'Escolha um arquivo de imagem (PNG, JPEG, WebP, SVG ou AVIF).',
        'Choose an image file (PNG, JPEG, WebP, SVG, or AVIF).',
      );
      return;
    }
    erroUpload = '';
    uploading = true;
    try {
      const nomeProjeto = autossave.nome || slugDoTitulo(editor.title);
      const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
      const nomeArquivo = `s${String(slide.id).padStart(7, '0')}-fundo-${Date.now().toString(36)}.${ext}`;
      const url = await salvarImagemProjeto(nomeProjeto, nomeArquivo, file);
      await pastaLocal.espelharImagem(nomeProjeto, nomeArquivo, file);
      atualizarFundo({
        tipo: 'imagem',
        imagem: url,
        ajuste: slide.fundo?.ajuste ?? 'cover',
        foco: slide.fundo?.foco ?? { x: 0.5, y: 0.5 },
        opacidade: slide.fundo?.opacidade ?? 1,
        veu: slide.fundo?.veu ?? { cor: 'escuro', intensidade: 0.4 },
        desfoque: slide.fundo?.desfoque ?? 0,
        texto: slide.fundo?.texto ?? 'auto',
      });
    } catch (err) {
      erroUpload =
        err instanceof Error ? err.message : txt('Não foi possível salvar a imagem.', 'Could not save image.');
    } finally {
      uploading = false;
    }
  }
</script>

<div class="slide-bg-panel">
  <input
    bind:this={fileInput}
    type="file"
    accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/svg+xml"
    hidden
    onchange={aoEscolherArquivo}
  />

  <section class="slide-bg-card">
    <h4>{txt('Tipo de fundo', 'Background type')}</h4>
    <div class="slide-bg-modes" role="tablist" aria-label={txt('Tipo de fundo do slide', 'Slide background type')}>
      <button
        type="button"
        role="tab"
        aria-selected={modo === 'padrao'}
        class:is-active={modo === 'padrao'}
        onclick={() => escolherModo('padrao')}
      >
        {txt('Padrão', 'Default')}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={modo === 'cor'}
        class:is-active={modo === 'cor'}
        onclick={() => escolherModo('cor')}
      >
        {txt('Cor', 'Color')}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={modo === 'imagem'}
        class:is-active={modo === 'imagem'}
        onclick={() => escolherModo('imagem')}
      >
        <Icon name="image" />
        {txt('Imagem', 'Image')}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={modo === 'dinamico'}
        class:is-active={modo === 'dinamico'}
        onclick={() => escolherModo('dinamico')}
      >
        {txt('Animado', 'Animated')}
      </button>
    </div>
  </section>

  {#if erroUpload}
    <p class="slide-bg-error" role="alert">{erroUpload}</p>
  {/if}

  {#if modo === 'cor' && slide.fundo}
    <section class="slide-bg-card">
      <h4>{txt('Cores harmônicas do destaque', 'Harmonic accent colors')}</h4>
      <div class="slide-bg-swatches">
        {#each presetsCor as item (item.id)}
          {@const ativo = slide.fundo.cor?.toLowerCase() === item.value.toLowerCase()}
          <button
            type="button"
            class="slide-bg-swatch"
            class:is-active={ativo}
            aria-pressed={ativo}
            onclick={() => atualizarFundo({ ...slide.fundo!, tipo: 'cor', cor: item.value, texto: 'auto' })}
          >
            <span class="slide-bg-dot" style:background={item.preview} style:color={item.ink}>Aa</span>
            <span>{item.label}</span>
          </button>
        {/each}
      </div>

      <ColorControl
        label={txt('Cor livre (com opacidade)', 'Custom color (with opacity)')}
        value={slide.fundo.cor ?? '#ffffff'}
        kind="background"
        allowAlpha={true}
        linkHarmony={true}
        oninput={(cor) => atualizarFundo({ ...slide.fundo!, tipo: 'cor', cor, texto: 'auto' })}
      />
    </section>
  {:else if modo === 'imagem' && slide.fundo?.imagem}
    <section class="slide-bg-card">
      <div class="slide-bg-preview-row">
        <div class="slide-bg-thumb">
          <img
            src={slide.fundo.imagem}
            alt=""
            style:object-fit={slide.fundo.ajuste ?? 'cover'}
            style:object-position={`${(slide.fundo.foco?.x ?? 0.5) * 100}% ${(slide.fundo.foco?.y ?? 0.5) * 100}%`}
            style:opacity={slide.fundo.opacidade ?? 1}
            style:filter={(slide.fundo.desfoque ?? 0) > 0 ? `blur(${slide.fundo.desfoque}px)` : undefined}
          />
          {#if (slide.fundo.veu?.intensidade ?? 0) > 0}
            <div
              class="slide-bg-thumb-scrim"
              style:background={slide.fundo.veu?.cor === 'claro'
                ? `rgba(255,255,255,${slide.fundo.veu.intensidade})`
                : `rgba(10,18,24,${slide.fundo.veu?.intensidade ?? 0})`}
            ></div>
          {/if}
        </div>
        <div class="slide-bg-image-actions">
          <button type="button" disabled={uploading} onclick={() => fileInput?.click()}>
            <Icon name="upload" />
            {uploading ? txt('Enviando…', 'Uploading…') : txt('Trocar imagem', 'Replace image')}
          </button>
          <div class="slide-bg-inline-group" role="group" aria-label={txt('Enquadramento', 'Fit')}>
            <button
              type="button"
              class:is-active={(slide.fundo.ajuste ?? 'cover') === 'cover'}
              onclick={() => atualizarCampoImagem({ ajuste: 'cover' })}
            >
              {txt('Preencher', 'Cover')}
            </button>
            <button
              type="button"
              class:is-active={slide.fundo.ajuste === 'contain'}
              onclick={() => atualizarCampoImagem({ ajuste: 'contain' })}
            >
              {txt('Conter', 'Contain')}
            </button>
          </div>
        </div>
      </div>

      <div class="slide-bg-scrim-row">
        <span>{txt('Véu de legibilidade', 'Readability scrim')}</span>
        <div class="slide-bg-inline-group" role="group" aria-label={txt('Cor do véu', 'Scrim tone')}>
          <button
            type="button"
            class:is-active={(slide.fundo.veu?.cor ?? 'escuro') === 'escuro'}
            onclick={() =>
              atualizarCampoImagem({
                veu: { cor: 'escuro', intensidade: slide.fundo?.veu?.intensidade ?? 0.4 },
                ...(slide.fundo?.texto === 'escuro' ? { texto: 'auto' } : {}),
              })}
          >
            {txt('Escuro', 'Dark')}
          </button>
          <button
            type="button"
            class:is-active={slide.fundo.veu?.cor === 'claro'}
            onclick={() =>
              atualizarCampoImagem({
                veu: { cor: 'claro', intensidade: slide.fundo?.veu?.intensidade ?? 0.4 },
                ...(slide.fundo?.texto === 'claro' ? { texto: 'auto' } : {}),
              })}
          >
            {txt('Claro', 'Light')}
          </button>
        </div>
      </div>

      <SettingsSlider
        id="slide-bg-scrim"
        label={txt('Intensidade do véu', 'Scrim intensity')}
        value={Math.round((slide.fundo.veu?.intensidade ?? 0) * 100)}
        min={0}
        max={90}
        step={5}
        format={(v) => `${v}%`}
        minLabel="0%"
        maxLabel="90%"
        oninput={(v) =>
          atualizarCampoImagem({ veu: { cor: slide.fundo?.veu?.cor ?? 'escuro', intensidade: Math.round(v) / 100 } })}
      />

      <SettingsSlider
        id="slide-bg-blur"
        label={txt('Desfoque', 'Blur')}
        value={slide.fundo.desfoque ?? 0}
        min={0}
        max={16}
        step={1}
        format={(v) => `${v}px`}
        minLabel="0px"
        maxLabel="16px"
        oninput={(v) => atualizarCampoImagem({ desfoque: v })}
      />

      <SettingsSlider
        id="slide-bg-opacity"
        label={txt('Opacidade da imagem', 'Image opacity')}
        value={Math.round((slide.fundo.opacidade ?? 1) * 100)}
        min={10}
        max={100}
        step={5}
        format={(v) => `${v}%`}
        minLabel="10%"
        maxLabel="100%"
        oninput={(v) => atualizarCampoImagem({ opacidade: Math.round(v) / 100 })}
      />

      <div class="slide-bg-focus-grid">
        <SettingsSlider
          id="slide-bg-focus-x"
          label={txt('Foco horizontal', 'Horizontal focus')}
          value={Math.round((slide.fundo.foco?.x ?? 0.5) * 100)}
          min={0}
          max={100}
          step={5}
          format={(v) => `${v}%`}
          minLabel="0%"
          maxLabel="100%"
          oninput={(v) => atualizarCampoImagem({ foco: { x: v / 100, y: slide.fundo?.foco?.y ?? 0.5 } })}
        />
        <SettingsSlider
          id="slide-bg-focus-y"
          label={txt('Foco vertical', 'Vertical focus')}
          value={Math.round((slide.fundo.foco?.y ?? 0.5) * 100)}
          min={0}
          max={100}
          step={5}
          format={(v) => `${v}%`}
          minLabel="0%"
          maxLabel="100%"
          oninput={(v) => atualizarCampoImagem({ foco: { x: slide.fundo?.foco?.x ?? 0.5, y: v / 100 } })}
        />
      </div>
    </section>
  {:else if modo === 'dinamico' && slide.fundo}
    <section class="slide-bg-card studio-controls">
      <h4>{txt('Estilo e cores', 'Style and colors')}</h4>
      <DinamicoEstudio dados={dadosDinamico} atualizar={atualizarDinamico} ferramenta="dynamicStyle" comoFundo />
      {#if dadosDinamico.estilo === 'vetores'}
        <div class="studio-control-field">
          <label for="slide-bg-area-texto"><b>{txt('Lado livre para o texto', 'Side kept clear for text')}</b></label>
          <select
            id="slide-bg-area-texto"
            class="settings-choice"
            value={slide.fundo.areaTexto ?? ''}
            onchange={(event) => escolherAreaTexto(event.currentTarget.value)}
          >
            <option value="">{txt('Nenhum', 'None')}</option>
            <option value="esquerda">{txt('Esquerda', 'Left')}</option>
            <option value="centro">{txt('Centro', 'Center')}</option>
            <option value="direita">{txt('Direita', 'Right')}</option>
          </select>
        </div>
      {/if}
    </section>
    <section class="slide-bg-card studio-controls">
      <h4>{txt('Movimento', 'Motion')}</h4>
      <DinamicoEstudio dados={dadosDinamico} atualizar={atualizarDinamico} ferramenta="dynamicMotion" comoFundo />
    </section>
  {:else if modo === 'imagem'}
    <section class="slide-bg-card slide-bg-empty">
      <p>
        {txt('Envie uma imagem para usar como fundo deste slide.', 'Upload an image to use as this slide background.')}
      </p>
      <button type="button" disabled={uploading} onclick={() => fileInput?.click()}>
        <Icon name="upload" />
        {uploading ? txt('Enviando…', 'Uploading…') : txt('Escolher imagem', 'Choose image')}
      </button>
    </section>
  {/if}

  {#if modo === 'imagem' && slide.fundo?.imagem}
    <section class="slide-bg-card">
      <div class="slide-bg-scrim-row">
        <span>{txt('Contraste do texto', 'Text contrast')}</span>
        <div class="slide-bg-inline-group" role="group" aria-label={txt('Contraste do texto', 'Text contrast')}>
          <button
            type="button"
            class:is-active={(slide.fundo.texto ?? 'auto') === 'auto'}
            onclick={() => atualizarCampoImagem({ texto: 'auto' })}
          >
            {txt('Automático', 'Auto')}
          </button>
          <button
            type="button"
            class:is-active={slide.fundo.texto === 'claro'}
            onclick={() =>
              atualizarCampoImagem({
                texto: 'claro',
                ...(slide.fundo?.veu?.cor === 'claro'
                  ? { veu: { cor: 'escuro', intensidade: Math.max(0.4, slide.fundo.veu.intensidade) } }
                  : {}),
              })}
          >
            {txt('Claro', 'Light')}
          </button>
          <button
            type="button"
            class:is-active={slide.fundo.texto === 'escuro'}
            onclick={() =>
              atualizarCampoImagem({
                texto: 'escuro',
                ...((slide.fundo?.veu?.cor ?? 'escuro') === 'escuro' && (slide.fundo?.veu?.intensidade ?? 0) > 0
                  ? { veu: { cor: 'claro', intensidade: Math.max(0.4, slide.fundo?.veu?.intensidade ?? 0.4) } }
                  : {}),
              })}
          >
            {txt('Escuro', 'Dark')}
          </button>
        </div>
      </div>
    </section>
  {/if}

  <div class="slide-bg-footer">
    <button type="button" onclick={() => editor.applySlideFundoToAll(slide.fundo)}>
      <Icon name="layers" />
      {txt('Aplicar a todos os slides', 'Apply to all slides')}
    </button>
    {#if slide.fundo}
      <button type="button" class="slide-bg-clear" onclick={() => atualizarFundo(undefined)}>
        {txt('Remover fundo', 'Clear background')}
      </button>
    {/if}
  </div>
</div>

<style>
  .slide-bg-panel {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-bottom: 16px;
  }
  .slide-bg-modes {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px;
    padding: 3px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--surface-sunken);
  }
  .slide-bg-modes button {
    border: 0;
    background: transparent;
    color: var(--muted);
    min-height: 32px;
    border-radius: 6px;
    font-size: 12.5px;
    font-weight: 600;
  }
  .slide-bg-modes button.is-active {
    background: var(--panel);
    color: var(--accent-ink);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.1);
  }
  .slide-bg-card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 16px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  }
  .slide-bg-card :global(.settings-slider-row) {
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
  }
  .slide-bg-card h4 {
    margin: 0;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .slide-bg-swatches {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
    gap: 8px;
  }
  .slide-bg-swatch {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 8px;
    min-height: 32px;
    padding: 4px 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    background: var(--panel);
    color: var(--ink);
    font-size: 12px;
    text-align: left;
  }
  .slide-bg-swatch > span:last-child {
    flex: 1;
    text-align: left;
  }
  .slide-bg-swatch.is-active {
    border-color: var(--accent);
    background: var(--selected);
  }
  .slide-bg-dot {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 18px;
    flex: 0 0 22px;
    border-radius: 4px;
    border: 1px solid var(--line-strong);
    font-size: 10px;
    font-weight: 700;
    line-height: 1;
  }
  .slide-bg-preview-row {
    display: grid;
    grid-template-columns: 160px minmax(0, 1fr);
    gap: 12px;
    align-items: center;
  }
  .slide-bg-thumb {
    position: relative;
    aspect-ratio: 16 / 9;
    border-radius: var(--radius-md);
    overflow: hidden;
    border: 1px solid var(--line);
    background: var(--panel);
  }
  .slide-bg-thumb img,
  .slide-bg-thumb-scrim {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .slide-bg-image-actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .slide-bg-scrim-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--ink);
  }
  .slide-bg-inline-group {
    display: inline-flex;
    gap: 4px;
    padding: 3px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface-sunken);
  }
  .slide-bg-inline-group button {
    min-height: 28px;
    padding: 4px 10px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    font-size: 12px;
    font-weight: 600;
  }
  .slide-bg-inline-group button.is-active {
    background: var(--panel);
    color: var(--accent-ink);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.1);
  }
  .slide-bg-focus-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 12px 16px;
  }
  .slide-bg-empty {
    align-items: flex-start;
  }
  .slide-bg-empty p {
    font-size: 13px;
    color: var(--muted);
  }
  .slide-bg-error {
    padding: 8px 12px;
    border: 1px solid var(--danger-line);
    border-radius: var(--radius-control);
    background: var(--danger-soft);
    color: var(--danger);
    font-size: 12px;
  }
  .slide-bg-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .slide-bg-clear {
    color: var(--danger);
    border-color: var(--danger-line);
  }
  @container composition-settings (max-width: 640px) {
    .slide-bg-preview-row,
    .slide-bg-focus-grid {
      grid-template-columns: 1fr;
    }
  }
  @media (max-width: 560px) {
    .slide-bg-preview-row,
    .slide-bg-focus-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
