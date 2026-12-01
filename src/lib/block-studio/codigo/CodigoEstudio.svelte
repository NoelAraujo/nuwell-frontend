<script lang="ts">
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import { interpretarLinhasDestacadas } from '../../blocos/codigo/linhas';
  import { inserirTabNoTextarea } from '../../blocos/codigo/textareaTab';
  import { PADROES_ATIVIDADES_CODIGO, type DadosCodigo } from '../../blocos/codigo/modelo';
  import { interpretarArquivoCodigo } from '../../blocos/codigo/arquivoCodigo';
  import { canRunLocally } from '../../blocos/codigo/execucao/runCodeRuntime';
  import { normalizeRunLanguage } from '../../blocos/codigo/execucao/runCodeLanguages';
  import type { RunResult } from '../../blocos/codigo/execucao/outputBlocks';
  import { executarCodigoDoBloco } from '../executarCodigo';
  import { estadoEstudio } from '../../state/editorStudio.svelte';
  import { lerPreferenciasAtividade, salvarPreferenciasAtividade } from '../../state/preferenciasAtividade';
  import type { BlockAppearance } from '../../types';
  import { colorsMatch, contrastText, palette } from '../cores';
  import { t } from '../i18n';

  let {
    dados,
    aparencia = {},
    ferramenta,
    atualizar,
    atualizarAparencia,
  }: {
    dados: DadosCodigo;
    aparencia?: BlockAppearance;
    ferramenta: string;
    atualizar: (patch: Record<string, unknown>, unset?: string[]) => void;
    atualizarAparencia?: (patch: Partial<BlockAppearance> | null) => void;
  } = $props();

  const CODE_THEMES: Array<{
    id: string;
    label: string;
    corFundo: string;
    corTexto: string;
    corSecundaria: string;
    borda: string;
  }> = [
    {
      id: 'default',
      label: 'Padrão escuro',
      corFundo: '#17212b',
      corTexto: '#e6edf3',
      corSecundaria: '#32445a',
      borda: 'transparent',
    },
    {
      id: 'light',
      label: 'Claro editorial',
      corFundo: '#f8fafc',
      corTexto: '#0f172a',
      corSecundaria: '#dbeafe',
      borda: '#cbd5e1',
    },
    { id: 'nord', label: 'Nord', corFundo: '#2e3440', corTexto: '#eceff4', corSecundaria: '#434c5e', borda: '#4c566a' },
    {
      id: 'dracula',
      label: 'Dracula',
      corFundo: '#282a36',
      corTexto: '#f8f8f2',
      corSecundaria: '#44475a',
      borda: '#6272a4',
    },
    {
      id: 'solarized',
      label: 'Solarized claro',
      corFundo: '#fdf6e3',
      corTexto: '#586e75',
      corSecundaria: '#eee8d5',
      borda: '#d3cbb8',
    },
  ];

  const COLOR_FIELDS: Array<{
    key: 'corFundo' | 'corTexto' | 'corSecundaria' | 'borda';
    labelKey: string;
    kind: 'background' | 'text' | 'annotation';
    fallback: string;
  }> = [
    { key: 'corFundo', labelKey: 'field.background', kind: 'background', fallback: '#17212b' },
    { key: 'corTexto', labelKey: 'field.textColor', kind: 'text', fallback: '#e6edf3' },
    { key: 'corSecundaria', labelKey: 'field.highlight', kind: 'annotation', fallback: '#32445a' },
    { key: 'borda', labelKey: 'field.borderColor', kind: 'annotation', fallback: '#526170' },
  ];

  function applyCodeTheme(themeId: string) {
    if (!atualizarAparencia) return;
    if (themeId === 'default') {
      atualizarAparencia({ corFundo: undefined, corTexto: undefined, corSecundaria: undefined, borda: undefined });
      return;
    }
    const theme = CODE_THEMES.find((item) => item.id === themeId);
    if (!theme) return;
    atualizarAparencia({
      corFundo: theme.corFundo,
      corTexto: theme.corTexto,
      corSecundaria: theme.corSecundaria,
      borda: theme.borda,
    });
  }

  function isThemeActive(theme: (typeof CODE_THEMES)[number]): boolean {
    if (theme.id === 'default') {
      return !aparencia.corFundo && !aparencia.corTexto && !aparencia.corSecundaria && !aparencia.borda;
    }
    return (
      aparencia.corFundo === theme.corFundo &&
      aparencia.corTexto === theme.corTexto &&
      aparencia.corSecundaria === theme.corSecundaria &&
      aparencia.borda === theme.borda
    );
  }

  const LOCAL_LANGUAGES: Array<[string, string]> = [
    ['javascript', 'JavaScript'],
    ['c', 'C'],
    ['python', 'Python'],
  ];

  const REMOTE_LANGUAGES: Array<[string, string]> = [
    ['cpp', 'C++'],
    ['java', 'Java'],
    ['csharp', 'C#'],
    ['go', 'Go'],
    ['rust', 'Rust'],
    ['ruby', 'Ruby'],
    ['php', 'PHP'],
    ['r', 'R'],
    ['fortran', 'Fortran'],
    ['matlab', 'MATLAB'],
  ];

  const HIGHLIGHT_LANGUAGES: Array<[string, string]> = [
    ['typescript', 'TypeScript'],
    ['sql', 'SQL'],
    ['bash', 'Bash / Shell'],
    ['json', 'JSON'],
    ['html', 'HTML'],
    ['css', 'CSS'],
    ['yaml', 'YAML'],
    ['markdown', 'Markdown'],
    ['latex', 'LaTeX'],
    ['plaintext', 'Texto simples (plaintext)'],
  ];

  const KNOWN_LANGUAGE_VALUES = new Set([
    ...LOCAL_LANGUAGES.map(([v]) => v),
    ...REMOTE_LANGUAGES.map(([v]) => v),
    ...HIGHLIGHT_LANGUAGES.map(([v]) => v),
  ]);

  let titleDraft = $state('');
  let codeDraft = $state('');
  let customLanguageMode = $state(false);
  let linesInputDraft = $state('');
  let linesInvalid = $state(false);

  let running = $state(false);
  let runResult = $state<RunResult | null>(null);
  let runController: AbortController | null = null;

  // Sincroniza quando outro bloco/sessão abre ou quando "Redefinir" é acionado fora do campo ativo.
  $effect(() => {
    const incomingTitle = dados.titulo ?? '';
    if (document.activeElement?.getAttribute('data-k') !== 'titulo') {
      titleDraft = incomingTitle;
    }
    const incomingCode = dados.codigo ?? '';
    if (document.activeElement?.getAttribute('data-k') !== 'codigo') {
      codeDraft = incomingCode;
    }
    const incomingLines = Array.isArray(dados.linhasDestacadas) ? dados.linhasDestacadas.join(', ') : '';
    if (document.activeElement?.getAttribute('data-k') !== 'linhasDestacadas') {
      linesInputDraft = incomingLines;
      linesInvalid = false;
    }
  });

  const normalizedLang = $derived((dados.linguagem ?? '').trim().toLowerCase());
  const selectLangValue = $derived(
    customLanguageMode || (normalizedLang && !KNOWN_LANGUAGE_VALUES.has(normalizedLang))
      ? '__custom__'
      : normalizedLang || 'plaintext',
  );

  const totalLines = $derived(Math.max(1, (codeDraft || '').split('\n').length));
  const highlightedSet = $derived(new Set(dados.linhasDestacadas ?? []));

  let ultimaEscolha = $state(lerPreferenciasAtividade());
  $effect(() => {
    void dados;
    ultimaEscolha = lerPreferenciasAtividade();
  });
  const atividades = $derived({
    typing: dados.atividades?.typing ?? PADROES_ATIVIDADES_CODIGO.typing,
    reconstruction: dados.atividades?.reconstruction ?? PADROES_ATIVIDADES_CODIGO.reconstruction,
    durationSeconds:
      dados.atividades?.durationSeconds ?? ultimaEscolha.durationSeconds ?? PADROES_ATIVIDADES_CODIGO.durationSeconds,
    maxStudents: dados.atividades?.maxStudents ?? ultimaEscolha.maxStudents ?? PADROES_ATIVIDADES_CODIGO.maxStudents,
  });

  function onTitleInput(value: string) {
    titleDraft = value;
    atualizar({ titulo: value });
  }

  function onCodeInput(value: string) {
    codeDraft = value;
    const nextTotal = value.split('\n').length;
    const currentHighlights = Array.isArray(dados.linhasDestacadas) ? dados.linhasDestacadas : [];
    const remaining = currentHighlights.filter((line) => line <= nextTotal);
    if (remaining.length !== currentHighlights.length) {
      atualizar({ codigo: value, linhasDestacadas: remaining });
      estadoEstudio.mensagem = t('code.linesRemoved');
    } else {
      atualizar({ codigo: value });
    }
  }

  let arrastando = $state(false);
  let entradaArquivo = $state<HTMLInputElement | null>(null);

  async function carregarArquivo(arquivo: File | undefined) {
    if (!arquivo) return;
    const lido = interpretarArquivoCodigo(arquivo.name, new Uint8Array(await arquivo.arrayBuffer()));
    if (!lido.ok) {
      estadoEstudio.mensagem = t(`code.file.${lido.erro}`);
      return;
    }
    const { codigo, linguagem, nome } = lido.arquivo;
    onCodeInput(codigo);
    const patch: Record<string, unknown> = {};
    if (linguagem !== null) {
      customLanguageMode = false;
      patch.linguagem = linguagem;
    }
    if (!(dados.titulo ?? '').trim()) {
      titleDraft = nome;
      patch.titulo = nome;
    }
    if (Object.keys(patch).length) atualizar(patch);
    estadoEstudio.mensagem = t('code.file.loaded', { name: nome });
  }

  function onSoltarArquivo(event: DragEvent) {
    event.preventDefault();
    arrastando = false;
    void carregarArquivo(event.dataTransfer?.files?.[0]);
  }

  function onCodeKeyDown(event: KeyboardEvent) {
    inserirTabNoTextarea(event, codeDraft, onCodeInput);
  }

  function onSelectLanguage(value: string) {
    if (value === '__custom__') {
      customLanguageMode = true;
      return;
    }
    customLanguageMode = false;
    atualizar({ linguagem: value === 'plaintext' ? '' : value });
  }

  function onLinesInput(value: string, inputEl: HTMLInputElement) {
    linesInputDraft = value;
    const parsed = interpretarLinhasDestacadas(value, totalLines);
    inputEl.setCustomValidity(parsed === null ? t('code.linesInvalid') : '');
    linesInvalid = parsed === null;
    if (parsed === null) {
      estadoEstudio.mensagem = t('code.linesInvalid');
      return;
    }
    estadoEstudio.mensagem = '';
    atualizar({ linhasDestacadas: parsed });
  }

  function toggleLineChip(lineNumber: number) {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- conjunto local usado só para recalcular a lista; não é estado reativo.
    const next = new Set(highlightedSet);
    if (next.has(lineNumber)) next.delete(lineNumber);
    else next.add(lineNumber);
    const sorted = [...next].sort((a, b) => a - b);
    linesInputDraft = sorted.join(', ');
    linesInvalid = false;
    estadoEstudio.mensagem = '';
    atualizar({ linhasDestacadas: sorted });
  }

  function updateAtividades(patch: Partial<typeof atividades>) {
    const proximas = {
      ...atividades,
      ...patch,
    };
    salvarPreferenciasAtividade({
      durationSeconds: proximas.durationSeconds,
      maxStudents: proximas.maxStudents,
    });
    atualizar({ atividades: proximas });
  }

  async function runNow() {
    if (running) return;
    runController?.abort();
    runController = new AbortController();
    running = true;
    try {
      runResult = await executarCodigoDoBloco(dados.codigo ?? '', dados.linguagem ?? '', runController.signal);
    } finally {
      running = false;
      runController = null;
    }
  }

  function cancelRun() {
    runController?.abort();
  }
</script>

<div class="codigo-estudio">
  {#if ferramenta === 'editCode'}
    <div class="settings-subsection">
      <div class="codigo-field-row">
        <label for="codigo-studio-title"><b>{t('field.title')}</b></label>
        <input
          id="codigo-studio-title"
          type="text"
          data-k="titulo"
          value={titleDraft}
          placeholder="Ex.: Busca binária"
          oninput={(e) => onTitleInput(e.currentTarget.value)}
        />
      </div>

      <div class="codigo-field-row">
        <div class="codigo-source-head">
          <label for="codigo-studio-source"><b>{t('field.code')}</b></label>
          <button type="button" class="codigo-carregar" data-carregar-arquivo onclick={() => entradaArquivo?.click()}>
            {t('code.file.button')}
          </button>
          <input
            bind:this={entradaArquivo}
            type="file"
            hidden
            data-entrada-arquivo-codigo
            onchange={(e) => {
              void carregarArquivo(e.currentTarget.files?.[0]);
              e.currentTarget.value = '';
            }}
          />
        </div>
        <textarea
          id="codigo-studio-source"
          rows="10"
          data-k="codigo"
          class="codigo-textarea"
          class:is-arrastando={arrastando}
          ondragover={(e) => {
            if (!e.dataTransfer?.types.includes('Files')) return;
            e.preventDefault();
            arrastando = true;
          }}
          ondragleave={() => (arrastando = false)}
          ondrop={onSoltarArquivo}
          value={codeDraft}
          spellcheck={false}
          autocapitalize="off"
          autocomplete="off"
          oninput={(e) => onCodeInput(e.currentTarget.value)}
          onkeydown={onCodeKeyDown}></textarea>
        <p class="codigo-help">
          Tab insere tabulação literal. Espaços, acentos e quebras são preservados. Arraste um arquivo de código aqui ou
          use "{t('code.file.button')}".
        </p>
      </div>
    </div>
  {:else if ferramenta === 'language'}
    <div class="settings-subsection">
      <div class="codigo-field-row">
        <label for="codigo-studio-language"><b>{t('field.language')}</b></label>
        <select
          id="codigo-studio-language"
          class="codigo-select"
          data-k="linguagem"
          value={selectLangValue}
          onchange={(e) => onSelectLanguage(e.currentTarget.value)}
        >
          <optgroup label="Execução local disponível">
            {#each LOCAL_LANGUAGES as [val, label] (val)}
              <option value={val}>{label}</option>
            {/each}
          </optgroup>
          <optgroup label="Execução remota (Judge0 / Wandbox)">
            {#each REMOTE_LANGUAGES as [val, label] (val)}
              <option value={val}>{label}</option>
            {/each}
          </optgroup>
          <optgroup label="Destaque de sintaxe">
            {#each HIGHLIGHT_LANGUAGES as [val, label] (val)}
              <option value={val}>{label}</option>
            {/each}
          </optgroup>
          <option value="__custom__">Outra linguagem…</option>
        </select>

        {#if selectLangValue === '__custom__'}
          <input
            type="text"
            class="codigo-custom-lang"
            aria-label="Nome da linguagem personalizada"
            value={dados.linguagem ?? ''}
            placeholder="Ex.: kotlin, scala, zig"
            oninput={(e) => atualizar({ linguagem: e.currentTarget.value })}
          />
        {/if}

        <p class="codigo-help">
          {#if canRunLocally(dados.linguagem ?? '')}
            Esta linguagem possui execução local em Worker isolado (com fallback remoto).
          {:else if normalizeRunLanguage(dados.linguagem ?? '') !== null}
            Execução remota via compilador externo (Judge0 / Wandbox).
          {:else}
            Apenas destaque de sintaxe; não possui compilador/executor conectado.
          {/if}
        </p>
      </div>
    </div>
  {:else if ferramenta === 'highlightLines'}
    <div class="settings-subsection">
      <div class="codigo-field-row">
        <label for="codigo-studio-highlights"><b>{t('field.highlight')}</b></label>
        <input
          id="codigo-studio-highlights"
          type="text"
          data-k="linhasDestacadas"
          aria-invalid={linesInvalid}
          value={linesInputDraft}
          placeholder="Ex.: 1, 3-5"
          oninput={(e) => onLinesInput(e.currentTarget.value, e.currentTarget)}
        />
        <p class="codigo-help">{t('code.linesHint')}</p>
      </div>

      {#if totalLines <= 40}
        <div class="codigo-field-row">
          <span class="codigo-label-inline">Selecionar linhas (1–{totalLines})</span>
          <div class="codigo-line-chips">
            {#each Array.from({ length: totalLines }, (_, i) => i + 1) as num (num)}
              <button
                type="button"
                class="codigo-line-chip"
                class:is-active={highlightedSet.has(num)}
                aria-pressed={highlightedSet.has(num)}
                onclick={() => toggleLineChip(num)}
              >
                {num}
              </button>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  {:else if ferramenta === 'spacing'}
    <div class="settings-subsection">
      <div class="settings-row codigo-switch-row">
        <div>
          <label for="codigo-sw-numeracao"><b>{t('field.lineNumbers')}</b></label>
          <p>Exibe numeração lateral sem interferir na cópia do código.</p>
        </div>
        <button
          id="codigo-sw-numeracao"
          type="button"
          role="switch"
          class="settings-switch studio-settings-switch"
          data-k="numeracao"
          aria-label={t('field.lineNumbers')}
          aria-checked={dados.numeracao === true}
          onclick={() => atualizar({ numeracao: !(dados.numeracao === true) })}
        >
          <span></span>
        </button>
      </div>

      <div class="settings-row codigo-switch-row">
        <div>
          <label for="codigo-sw-wrap"><b>{t('field.wrap')}</b></label>
          <p>Quebra linhas longas automaticamente para caber no bloco.</p>
        </div>
        <button
          id="codigo-sw-wrap"
          type="button"
          role="switch"
          class="settings-switch studio-settings-switch"
          data-k="quebraDeLinha"
          aria-label={t('field.wrap')}
          aria-checked={dados.quebraDeLinha === true}
          onclick={() => atualizar({ quebraDeLinha: !(dados.quebraDeLinha === true) })}
        >
          <span></span>
        </button>
      </div>

      <div class="settings-row codigo-switch-row">
        <div>
          <label for="codigo-sw-compact"><b>{t('code.compact')}</b></label>
          <p>Inicia recolhido no slide com botão para expandir.</p>
        </div>
        <button
          id="codigo-sw-compact"
          type="button"
          role="switch"
          class="settings-switch studio-settings-switch"
          data-k="compacto"
          aria-label={t('code.compact')}
          aria-checked={dados.compacto === true}
          onclick={() => atualizar({ compacto: !(dados.compacto === true) })}
        >
          <span></span>
        </button>
      </div>
    </div>
  {:else if ferramenta === 'run'}
    <div class="settings-subsection">
      <div class="settings-row codigo-switch-row">
        <div>
          <label for="codigo-sw-executar"><b>{t('code.allowRun')}</b></label>
          <p>Exibe o botão Executar na barra e no menu do bloco.</p>
        </div>
        <button
          id="codigo-sw-executar"
          type="button"
          role="switch"
          class="settings-switch studio-settings-switch"
          data-k="executar"
          aria-label={t('code.allowRun')}
          aria-checked={dados.executar !== false}
          onclick={() => atualizar({ executar: dados.executar === false })}
        >
          <span></span>
        </button>
      </div>

      <div class="codigo-field-row">
        <p class="codigo-help">{t('notice.runtimeLocal')}</p>
        <div class="codigo-run-actions">
          <button type="button" class="primary" data-action="run-code" disabled={running} onclick={runNow}>
            {running ? 'Executando…' : t('tool.run')}
          </button>
          {#if running}
            <button type="button" class="quiet" onclick={cancelRun}>Cancelar</button>
          {/if}
        </div>

        {#if runResult}
          <div class="codigo-run-output" data-run-output aria-live="polite">
            {#if runResult.blocks.length === 0}
              <p class="codigo-help">Execução concluída sem saída.</p>
            {:else}
              {#each runResult.blocks as blk, idx (idx)}
                <div class="codigo-output-block" data-kind={blk.kind}>
                  {#if blk.label}<span class="codigo-output-label">{blk.label}</span>{/if}
                  <pre>{blk.text}</pre>
                </div>
              {/each}
            {/if}
          </div>
        {/if}
      </div>
    </div>
  {:else if ferramenta === 'activities'}
    <div class="settings-subsection">
      <SettingsSlider
        id="codigo-duration-slider"
        label={t('code.durationSeconds')}
        min={30}
        max={7200}
        step={30}
        value={atividades.durationSeconds}
        format={(v) => (v >= 60 ? `${Math.floor(v / 60)} min ${v % 60 ? `${v % 60} s` : ''}`.trim() : `${v} s`)}
        oninput={(v) => updateAtividades({ durationSeconds: v })}
      />

      <SettingsSlider
        id="codigo-max-students-slider"
        label={t('code.maxStudents')}
        min={1}
        max={1000}
        step={1}
        value={atividades.maxStudents}
        format={(v) => `${v} alunos`}
        oninput={(v) => updateAtividades({ maxStudents: v })}
      />

      <p class="codigo-help">{t('code.activitiesPreview')}</p>
    </div>
  {:else if ferramenta === 'codeStyle'}
    <div class="settings-subsection">
      <div class="codigo-field-row">
        <span class="codigo-label-inline">Tema rápido</span>
        <div class="codigo-theme-grid" role="group" aria-label="Tema rápido do bloco de código">
          {#each CODE_THEMES as theme (theme.id)}
            <button
              type="button"
              class="codigo-theme-chip"
              class:is-active={isThemeActive(theme)}
              aria-pressed={isThemeActive(theme)}
              onclick={() => applyCodeTheme(theme.id)}
            >
              <span
                class="codigo-theme-swatch"
                aria-hidden="true"
                style:background={theme.corFundo}
                style:color={theme.corTexto}
                style:border-color={theme.borda === 'transparent' ? '#304050' : theme.borda}
              >
                Aa
              </span>
              <span>{theme.label}</span>
            </button>
          {/each}
        </div>
      </div>

      {#each COLOR_FIELDS as field (field.key)}
        {@const current = aparencia[field.key]}
        {@const displayColor = current ?? field.fallback}
        <section class="studio-color-field">
          <span class="studio-field-label">{t(field.labelKey)}</span>
          <div class="studio-color-line">
            <label
              class="studio-color-custom studio-color-custom--trigger"
              style="--custom-color-preview: {displayColor}"
            >
              <input
                type="color"
                value={displayColor}
                aria-label={t(field.labelKey)}
                data-ak={field.key}
                oninput={(e) => atualizarAparencia?.({ [field.key]: e.currentTarget.value })}
              />
              <span class="studio-color-preview" aria-hidden="true"></span>
            </label>
            <div class="studio-swatches" role="group" aria-label={t(field.labelKey)}>
              {#each palette(field.kind) as item (item.label)}
                <button
                  type="button"
                  class="studio-swatch"
                  style="--studio-swatch-color: {item.color}; --studio-swatch-ink: {contrastText(item.color)}"
                  aria-label={item.label}
                  title={item.label}
                  aria-pressed={Boolean(current && colorsMatch(current, item.color))}
                  onclick={() => atualizarAparencia?.({ [field.key]: item.color })}
                ></button>
              {/each}
            </div>
            <output class="studio-color-hex">{displayColor.toUpperCase()}</output>
          </div>
          {#if current}
            <button
              type="button"
              class="quiet studio-color-reset"
              onclick={() => atualizarAparencia?.({ [field.key]: undefined })}
            >
              {t('color.useTheme')}
            </button>
          {:else}
            <button type="button" class="quiet studio-color-reset" disabled>
              {t('color.usingTheme')}
            </button>
          {/if}
        </section>
      {/each}

      <SettingsSlider
        id="codigo-padding-slider"
        label={t('field.spacing')}
        min={0}
        max={2}
        step={0.1}
        value={aparencia.espaco ?? 1.1}
        format={(v) => `${v.toFixed(1)} em`}
        oninput={(v) => atualizarAparencia?.({ espaco: Math.abs(v - 1.1) < 0.05 ? undefined : v })}
      />
    </div>
  {/if}
</div>

<style>
  .codigo-estudio {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .codigo-field-row {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    padding: 10px 0;
  }
  .codigo-field-row label b,
  .codigo-label-inline {
    font-size: var(--font-size-md);
    font-weight: 650;
    color: var(--ink);
  }
  .codigo-field-row input[type='text'],
  .codigo-select,
  .codigo-textarea {
    width: 100%;
    max-width: none;
    padding: 9px 11px;
    border: 1px solid var(--line-strong, var(--border));
    border-radius: var(--radius-sm);
    background-color: var(--panel);
    color: var(--ink);
    font: inherit;
    font-size: var(--font-size-md);
    transition:
      border-color 0.15s ease,
      background-color 0.15s ease;
  }
  .codigo-select {
    appearance: none;
    min-height: 38px;
    padding-inline-end: 34px;
    cursor: pointer;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 10px center;
    background-size: 16px 16px;
  }
  .codigo-select:hover {
    border-color: var(--accent);
    background-color: var(--surface-hover);
  }
  .codigo-textarea {
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 13px;
    line-height: 1.5;
    resize: vertical;
    tab-size: 2;
  }
  .codigo-field-row input[type='text']:focus-visible,
  .codigo-select:focus-visible,
  .codigo-textarea:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .codigo-field-row input[aria-invalid='true'] {
    border-color: var(--danger);
  }
  .codigo-custom-lang {
    margin-top: 4px;
  }
  .codigo-switch-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 12px;
  }
  .codigo-switch-row b {
    display: block;
    font-size: var(--font-size-md);
    color: var(--ink);
  }
  .codigo-switch-row p,
  .codigo-help {
    margin: 2px 0 0;
    font-size: var(--font-size-sm);
    color: var(--muted);
    line-height: 1.4;
  }
  .codigo-line-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .codigo-line-chip {
    min-width: 32px;
    height: 30px;
    padding: 0 8px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  .codigo-line-chip.is-active {
    background: var(--selected);
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 700;
  }
  .codigo-run-actions {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .codigo-run-output {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 4px;
  }
  .codigo-output-block {
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg);
    padding: 8px 10px;
  }
  .codigo-output-block[data-kind='stderr'],
  .codigo-output-block[data-kind='build'] {
    border-color: var(--danger);
  }
  .codigo-output-label {
    display: block;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
    margin-bottom: 4px;
  }
  .codigo-output-block pre {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 12px;
  }
  .codigo-theme-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .codigo-theme-chip {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 5px 9px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-sm);
    cursor: pointer;
  }
  .codigo-theme-chip.is-active {
    border-color: var(--accent);
    background: var(--selected);
    color: var(--accent);
    font-weight: 650;
  }
  .codigo-theme-swatch {
    display: inline-grid;
    place-items: center;
    width: 22px;
    height: 18px;
    border: 1px solid transparent;
    border-radius: 4px;
    font-family: var(--font-mono, monospace);
    font-size: 10px;
    font-weight: 700;
  }
  .codigo-source-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .codigo-carregar {
    font: inherit;
    padding: 4px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    cursor: pointer;
  }
  .codigo-carregar:hover {
    border-color: var(--accent);
  }
  .codigo-textarea.is-arrastando {
    outline: 2px dashed var(--accent);
    outline-offset: -2px;
  }
</style>
