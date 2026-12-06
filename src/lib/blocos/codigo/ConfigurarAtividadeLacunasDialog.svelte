<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { lerPreferenciasAtividade, salvarPreferenciasAtividade } from '../../state/preferenciasAtividade';
  import { canRunLocally } from './execucao/runCodeRuntime';
  import {
    extrairEsqueletoLacunas,
    inserirIntervaloLacuna,
    removerIntervaloLacuna,
    sugerirLacunasPorDificuldade,
    type IntervaloLacuna,
    type NivelDificuldadeLacunas,
  } from './atividades/lacunasCodigo';
  import type { ConfiguracaoAtividadeLacunas } from './atividades/sessaoAtividadeCodigo';

  interface Props {
    open: boolean;
    sourceCode: string;
    language?: string;
    defaultTitle?: string;
    onclose: () => void;
    onstart: (config: ConfiguracaoAtividadeLacunas) => void;
  }

  let { open, sourceCode, language = '', defaultTitle = '', onclose, onstart }: Props = $props();

  const ORDEM_NIVEIS: readonly NivelDificuldadeLacunas[] = ['easy', 'medium', 'hard'];
  const ROTULOS_NIVEL: Record<NivelDificuldadeLacunas, string> = {
    easy: 'Fácil',
    medium: 'Médio',
    hard: 'Desafio',
  };

  let dialogEl = $state<HTMLDialogElement | null>(null);
  let textareaEl = $state<HTMLTextAreaElement | null>(null);
  let markupEl = $state<HTMLPreElement | null>(null);

  let title = $state('');
  let instructions = $state('');
  let level = $state<NivelDificuldadeLacunas | 'custom'>('medium');
  let gaps = $state<IntervaloLacuna[]>([]);
  let selectionStatus = $state('');
  let allowRun = $state(true);
  let allowRetry = $state(true);
  let durationMinutes = $state(10);
  let maxStudents = $state(45);

  const podeExecutarNoNavegador = $derived(canRunLocally(language));
  const esqueleto = $derived(extrairEsqueletoLacunas(sourceCode, gaps));
  const nivelIndex = $derived(level === 'custom' ? -1 : ORDEM_NIVEIS.indexOf(level));
  const linguagemRotulo = $derived((language || 'plaintext').trim());

  const segmentosMarcados = $derived.by(() => {
    const partes: Array<{ tipo: 'texto'; texto: string } | { tipo: 'lacuna'; texto: string; indice: number }> = [];
    let cursor = 0;
    gaps.forEach((gap, indice) => {
      if (gap.start < cursor || gap.end > sourceCode.length) return;
      if (gap.start > cursor) {
        partes.push({ tipo: 'texto', texto: sourceCode.slice(cursor, gap.start) });
      }
      partes.push({ tipo: 'lacuna', texto: sourceCode.slice(gap.start, gap.end), indice });
      cursor = gap.end;
    });
    if (cursor < sourceCode.length) {
      partes.push({ tipo: 'texto', texto: sourceCode.slice(cursor) });
    }
    return partes;
  });

  const linhasPrevia = $derived.by(() => {
    type TokenPrevia = { tipo: 'texto'; texto: string } | { tipo: 'lacuna'; indice: number };
    const linhas: TokenPrevia[][] = [[]];
    const empurrarTexto = (texto: string) => {
      const pedacos = texto.split('\n');
      pedacos.forEach((pedaco, i) => {
        if (i > 0) linhas.push([]);
        if (pedaco) linhas[linhas.length - 1]!.push({ tipo: 'texto', texto: pedaco });
      });
    };

    esqueleto.segments.forEach((seg, i) => {
      empurrarTexto(seg);
      if (i < esqueleto.meta.length) {
        linhas[linhas.length - 1]!.push({ tipo: 'lacuna', indice: i + 1 });
        const linhasExtras = Math.max(0, (esqueleto.meta[i]?.lines ?? 1) - 1);
        for (let k = 0; k < linhasExtras; k += 1) linhas.push([]);
      }
    });
    return linhas;
  });

  function aplicarNivel(novoNivel: NivelDificuldadeLacunas) {
    level = novoNivel;
    gaps = sugerirLacunasPorDificuldade(sourceCode, language, novoNivel);
    selectionStatus =
      gaps.length === 0
        ? 'Nenhuma sugestão automática para este código. Selecione um trecho manualmente e clique em "Marcar seleção".'
        : '';
  }

  function marcarSelecao() {
    if (!textareaEl) return;
    const start = textareaEl.selectionStart ?? 0;
    const end = textareaEl.selectionEnd ?? 0;
    if (start === end) {
      selectionStatus = 'Selecione um trecho no código antes de clicar em "Marcar seleção".';
      return;
    }
    const res = inserirIntervaloLacuna(sourceCode, gaps, { start, end });
    if (!res.ok) {
      selectionStatus =
        res.motivo === 'sobreposto'
          ? 'A seleção sobrepõe uma lacuna já marcada.'
          : 'Selecione um trecho com texto válido.';
      return;
    }
    gaps = res.gaps;
    level = 'custom';
    selectionStatus = '';
  }

  function removerLacuna(indice: number) {
    gaps = removerIntervaloLacuna(gaps, indice);
    level = 'custom';
    selectionStatus = '';
  }

  function limparLacunas() {
    gaps = [];
    level = 'custom';
    selectionStatus = 'Todas as lacunas foram removidas. Selecione um trecho ou ajuste a dificuldade.';
  }

  function sincronizarScroll() {
    if (!textareaEl || !markupEl) return;
    markupEl.scrollTop = textareaEl.scrollTop;
    markupEl.scrollLeft = textareaEl.scrollLeft;
  }

  function confirmarInicio() {
    if (gaps.length === 0) return;
    const durationSeconds = Math.max(60, Math.min(7200, durationMinutes * 60));
    salvarPreferenciasAtividade({ durationSeconds, maxStudents });
    onstart({
      title: title.trim() || defaultTitle.trim() || undefined,
      instructions: instructions.trim() || undefined,
      gaps,
      allowRun: podeExecutarNoNavegador ? allowRun : false,
      allowRetry,
      durationSeconds,
      maxStudents,
    });
  }

  $effect(() => {
    const aberto = open;
    const codigoAtual = sourceCode;
    const langAtual = language;
    const tituloPadrao = defaultTitle;

    untrack(() => {
      if (!aberto) {
        if (dialogEl?.open) dialogEl.close();
        return;
      }
      const lembrado = lerPreferenciasAtividade();
      title = tituloPadrao.trim() || 'Completar código';
      instructions = 'Preencha as lacunas no código e confira sua resposta antes de enviar.';
      durationMinutes = Math.max(1, Math.min(30, Math.round((lembrado.durationSeconds ?? 600) / 60)));
      maxStudents = Math.max(5, Math.min(100, lembrado.maxStudents ?? 45));
      allowRun = canRunLocally(langAtual);
      allowRetry = true;
      level = 'medium';
      const sugeridas = sugerirLacunasPorDificuldade(codigoAtual, langAtual, 'medium');
      gaps = sugeridas;
      selectionStatus =
        sugeridas.length === 0
          ? 'Nenhuma sugestão automática para este código. Selecione um trecho manualmente e clique em "Marcar seleção".'
          : '';

      void tick().then(() => {
        if (dialogEl && !dialogEl.open) dialogEl.showModal();
      });
    });
  });
</script>

<dialog
  bind:this={dialogEl}
  class="gaps-dialog"
  aria-labelledby="gaps-dialog-title"
  oncancel={(e) => {
    e.preventDefault();
    onclose();
  }}
  onclick={(e) => {
    if (e.target === dialogEl) onclose();
  }}
>
  <div class="gaps-layout">
    <header class="gaps-header">
      <div class="gaps-title-group">
        <h2 id="gaps-dialog-title">Configurar atividade de código</h2>
        <p>Marque no código o que a turma vai completar e ajuste as opções da rodada.</p>
      </div>
      <button type="button" class="gaps-close" aria-label="Fechar configurações" onclick={onclose}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"></path></svg>
      </button>
    </header>

    <div class="gaps-content">
      <section class="gaps-subsection" aria-label="Título e orientação">
        <div class="gaps-copy-fields">
          <label class="gaps-field">
            <span>Título da atividade</span>
            <input type="text" bind:value={title} maxlength={240} autocomplete="off" />
          </label>
          <label class="gaps-field">
            <span>Orientação para os alunos</span>
            <input type="text" bind:value={instructions} maxlength={1000} autocomplete="off" />
          </label>
        </div>
      </section>

      <section class="gaps-subsection" aria-label="Dificuldade e lacunas">
        <div class="gaps-toolbar">
          <div class="gaps-difficulty-group">
            <label class="gaps-difficulty-label" for="gaps-difficulty-slider">Dificuldade</label>
            <div class="gaps-slider-control">
              <input
                id="gaps-difficulty-slider"
                type="range"
                min="1"
                max="3"
                step="1"
                value={nivelIndex >= 0 ? nivelIndex + 1 : 2}
                class:is-custom={level === 'custom'}
                aria-valuetext={level === 'custom' ? 'Personalizado' : ROTULOS_NIVEL[level]}
                oninput={(e) => {
                  const idx = Number(e.currentTarget.value) - 1;
                  aplicarNivel(ORDEM_NIVEIS[idx] ?? 'medium');
                }}
              />
              <div class="gaps-slider-ticks">
                {#each ORDEM_NIVEIS as nivel (nivel)}
                  <button
                    type="button"
                    class="gaps-slider-tick"
                    class:is-selected={level === nivel}
                    aria-pressed={level === nivel}
                    onclick={() => aplicarNivel(nivel)}
                  >
                    {ROTULOS_NIVEL[nivel]}
                  </button>
                {/each}
              </div>
            </div>
          </div>

          <div class="gaps-toolbar-actions">
            <button type="button" class="gaps-btn gaps-btn-secondary" onclick={marcarSelecao}> Marcar seleção </button>
            <button type="button" class="gaps-btn gaps-btn-quiet" disabled={gaps.length === 0} onclick={limparLacunas}>
              Limpar lacunas
            </button>
          </div>
        </div>

        <div class="gaps-comparison">
          <div class="gaps-source-pane">
            <header class="gaps-pane-head">
              <div>
                <h3>Código do slide</h3>
                <span>Arraste sobre qualquer trecho para criar ou ajustar lacunas.</span>
              </div>
              <span class="gaps-lang-tag">{linguagemRotulo}</span>
            </header>
            <div class="gaps-source-editor">
              <textarea
                bind:this={textareaEl}
                class="gaps-source-textarea"
                aria-label="Código-fonte de referência"
                value={sourceCode}
                readonly
                spellcheck="false"
                onscroll={sincronizarScroll}></textarea>
              <pre
                bind:this={markupEl}
                class="gaps-source-markup"
                aria-hidden="true">{#each segmentosMarcados as parte, idx (idx)}{#if parte.tipo === 'texto'}<span
                      >{parte.texto}</span
                    >{:else}<span class="gaps-mark"
                      ><span>{parte.texto}</span><button
                        type="button"
                        class="gaps-mark-remove"
                        aria-label={`Remover lacuna ${parte.indice + 1}`}
                        onclick={() => removerLacuna(parte.indice)}
                        ><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"></path></svg></button
                      ></span
                    >{/if}{/each}&#8203;</pre>
            </div>
            {#if selectionStatus}
              <p class="gaps-status" role="status">{selectionStatus}</p>
            {/if}
          </div>

          <div class="gaps-preview-pane">
            <header class="gaps-preview-head">
              <div>
                <h3>Prévia do aluno</h3>
                <span>
                  <strong>{gaps.length} {gaps.length === 1 ? 'campo' : 'campos'}</strong> para preencher
                </span>
              </div>
              <span class="gaps-preview-tag">Visão da turma</span>
            </header>
            <pre class="gaps-preview-code">{#each linhasPrevia as tokens, lineIdx (lineIdx)}<div
                  class="gaps-preview-line"><span class="gaps-line-num">{lineIdx + 1}</span><span class="gaps-line-src"
                    >{#if tokens.length === 0}&nbsp;{:else}{#each tokens as token, tIdx (tIdx)}{#if token.tipo === 'texto'}{token.texto}{:else}<span
                            class="gaps-pill-preview">lacuna</span
                          >{/if}{/each}{/if}</span
                  ></div>{/each}</pre>
          </div>
        </div>
      </section>

      <section class="gaps-subsection" aria-label="Opções para os alunos e rodada ao vivo">
        <div class="gaps-settings-grid">
          <div class="gaps-switches">
            <div class="gaps-switch-row">
              <div>
                <label for="gaps-allow-run"><b>Permitir executar antes de enviar</b></label>
                <p>
                  {#if podeExecutarNoNavegador}
                    O código roda no navegador do aluno para testar a saída.
                  {:else}
                    Execução direta no navegador disponível para Python, JavaScript e C.
                  {/if}
                </p>
              </div>
              <button
                id="gaps-allow-run"
                type="button"
                role="switch"
                class="settings-switch"
                aria-label="Permitir executar antes de enviar"
                aria-checked={podeExecutarNoNavegador && allowRun}
                disabled={!podeExecutarNoNavegador}
                onclick={() => {
                  allowRun = !allowRun;
                }}
              >
                <span></span>
              </button>
            </div>

            <div class="gaps-switch-row">
              <div>
                <label for="gaps-allow-retry"><b>Permitir novas tentativas</b></label>
                <p>O aluno pode corrigir o preenchimento e enviar novamente.</p>
              </div>
              <button
                id="gaps-allow-retry"
                type="button"
                role="switch"
                class="settings-switch"
                aria-label="Permitir novas tentativas"
                aria-checked={allowRetry}
                onclick={() => {
                  allowRetry = !allowRetry;
                }}
              >
                <span></span>
              </button>
            </div>
          </div>

          <div class="gaps-sliders">
            <div class="gaps-slider-field">
              <div class="gaps-slider-head">
                <label for="gaps-duration">Duração</label>
                <output for="gaps-duration">{durationMinutes} min</output>
              </div>
              <input id="gaps-duration" type="range" min="1" max="30" step="1" bind:value={durationMinutes} />
            </div>
            <div class="gaps-slider-field">
              <div class="gaps-slider-head">
                <label for="gaps-max-students">Máximo de alunos</label>
                <output for="gaps-max-students">{maxStudents} alunos</output>
              </div>
              <input id="gaps-max-students" type="range" min="5" max="100" step="5" bind:value={maxStudents} />
            </div>
          </div>
        </div>
      </section>
    </div>

    <footer class="gaps-footer">
      <span class="gaps-footer-hint">O gabarito fica oculto para os alunos durante a atividade.</span>
      <div class="gaps-footer-actions">
        <button type="button" class="gaps-btn gaps-btn-secondary" onclick={onclose}>Cancelar</button>
        <button type="button" class="gaps-btn gaps-btn-primary" disabled={gaps.length === 0} onclick={confirmarInicio}>
          Iniciar para a turma
        </button>
      </div>
    </footer>
  </div>
</dialog>

<style>
  dialog.gaps-dialog {
    position: fixed;
    z-index: var(--layer-modal, 11000);
    width: min(1080px, calc(100vw - 40px));
    max-height: min(860px, calc(100dvh - 36px));
    margin: auto;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-window, 12px);
    background: var(--panel);
    color: var(--ink);
    box-shadow: var(--shadow-dialog, 0 12px 36px rgb(0 0 0 / 16%));
    font-family: var(--font-ui);
    overflow: hidden;
  }

  dialog.gaps-dialog[open] {
    display: flex;
    flex-direction: column;
  }

  dialog.gaps-dialog::backdrop {
    background: var(--overlay, rgb(38 56 63 / 28%));
  }

  .gaps-layout {
    display: flex;
    flex-direction: column;
    min-height: 0;
    max-height: min(860px, calc(100dvh - 36px));
  }

  .gaps-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 20px;
    border-bottom: 1px solid var(--line-mid);
    background: var(--panel);
    flex: 0 0 auto;
  }

  .gaps-title-group h2 {
    margin: 0 0 2px;
    font-size: 18px;
    font-weight: 700;
    line-height: 1.3;
    color: var(--ink);
  }

  .gaps-title-group p {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }

  .gaps-close {
    width: 36px;
    height: 36px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: var(--radius-sm, 4px);
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    flex: 0 0 auto;
  }

  .gaps-close:hover {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .gaps-close svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
  }

  .gaps-content {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 4px 20px 14px;
  }

  .gaps-subsection {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 0;
    border-bottom: 1px solid var(--line-soft);
  }

  .gaps-subsection:last-child {
    border-bottom: 0;
    padding-bottom: 4px;
  }

  .gaps-copy-fields {
    display: grid;
    grid-template-columns: minmax(0, 0.75fr) minmax(0, 1.25fr);
    gap: 14px;
  }

  .gaps-field {
    display: grid;
    gap: 6px;
    font-size: 13px;
    font-weight: 650;
    color: var(--ink);
  }

  .gaps-field input {
    width: 100%;
    min-height: 36px;
    padding: 8px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm, 4px);
    background: var(--panel);
    color: var(--ink);
    font: 400 13px/1.4 var(--font-ui);
    box-sizing: border-box;
    caret-color: var(--accent);
  }

  .gaps-field input:focus {
    outline: 2px solid color-mix(in srgb, var(--accent) 22%, transparent);
    border-color: var(--accent);
  }

  .gaps-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px 20px;
    padding: 10px 14px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm, 4px);
    background: var(--surface-sunken);
  }

  .gaps-difficulty-group {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .gaps-difficulty-label {
    font-size: 13px;
    font-weight: 650;
    color: var(--ink);
    white-space: nowrap;
  }

  .gaps-slider-control {
    display: grid;
    gap: 4px;
    width: 190px;
    max-width: 100%;
  }

  .gaps-slider-control input[type='range'] {
    display: block;
    width: 100%;
    height: 22px;
    min-height: 0;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    accent-color: var(--accent);
    cursor: pointer;
  }

  .gaps-slider-control input[type='range'].is-custom {
    accent-color: var(--muted);
  }

  .gaps-slider-ticks {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }

  .gaps-slider-tick {
    padding: 0;
    min-height: 0;
    border: 0;
    background: transparent;
    color: var(--muted);
    font: 500 11px/1.2 var(--font-ui);
    cursor: pointer;
  }

  .gaps-slider-tick:hover {
    color: var(--ink);
  }

  .gaps-slider-tick.is-selected {
    color: var(--accent);
    font-weight: 650;
  }

  .gaps-toolbar-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .gaps-btn {
    min-height: 36px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 8px 14px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm, 4px);
    font: 600 13px/1.2 var(--font-ui);
    cursor: pointer;
  }

  .gaps-btn:disabled {
    opacity: 0.48;
    cursor: not-allowed;
  }

  .gaps-toolbar-actions .gaps-btn {
    min-height: 32px;
    padding: 4px 11px;
    font-size: 12px;
  }

  .gaps-btn-primary {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--ink-inverse, #fff);
  }

  .gaps-btn-primary:hover:not(:disabled) {
    border-color: var(--accent-hover);
    background: var(--accent-hover);
  }

  .gaps-btn-secondary {
    border-color: var(--line);
    background: var(--panel);
    color: var(--ink);
    font-weight: 500;
  }

  .gaps-btn-secondary:hover:not(:disabled) {
    border-color: var(--line-strong);
    background: var(--surface-hover);
  }

  .gaps-btn-quiet {
    background: transparent;
    color: var(--muted);
    font-weight: 500;
    padding-inline: 10px;
  }

  .gaps-btn-quiet:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .gaps-comparison {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
    gap: 16px;
    align-items: stretch;
  }

  .gaps-source-pane {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .gaps-pane-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .gaps-pane-head h3,
  .gaps-preview-head h3 {
    margin: 0;
    font-size: 13px;
    font-weight: 650;
    color: var(--ink);
  }

  .gaps-pane-head span,
  .gaps-preview-head > div > span {
    display: block;
    font-size: 12px;
    color: var(--muted);
  }

  .gaps-preview-head > div > span strong {
    color: var(--accent);
    font-weight: 700;
  }

  .gaps-lang-tag {
    padding: 4px 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm, 4px);
    background: var(--surface-sunken);
    color: var(--muted);
    font: 500 11px/1.2 var(--font-mono);
    white-space: nowrap;
  }

  .gaps-source-editor {
    position: relative;
    height: clamp(210px, 28vh, 270px);
    border: 1px solid var(--code-default-border, #cbd5e1);
    border-radius: var(--radius-sm, 4px);
    background: var(--code-default-bg, #f8fafc);
    overflow: hidden;
  }

  .gaps-source-markup,
  .gaps-source-textarea {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 12px 14px;
    border: 0;
    overflow: auto;
    font: 12px/1.65 var(--font-mono);
    tab-size: 4;
    white-space: pre;
    box-sizing: border-box;
  }

  .gaps-source-markup {
    color: var(--code-default-fg, #0f172a);
    pointer-events: none;
    scrollbar-width: none;
  }

  .gaps-source-textarea {
    resize: none;
    color: transparent;
    -webkit-text-fill-color: transparent;
    caret-color: var(--accent);
    background: transparent;
  }

  .gaps-source-textarea::selection {
    color: transparent;
    background: color-mix(in srgb, var(--accent) 24%, transparent);
  }

  .gaps-mark {
    position: relative;
    border-radius: 3px;
    outline: 1px dashed var(--accent);
    background: var(--accent-soft);
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
  }

  .gaps-mark-remove {
    position: absolute;
    top: -8px;
    right: 0;
    width: 16px;
    height: 16px;
    min-width: 16px;
    min-height: 16px;
    line-height: 1;
    display: grid;
    place-items: center;
    padding: 0;
    transform: translateX(50%);
    border: 1px solid var(--panel);
    border-radius: 50%;
    background: var(--accent);
    color: #fff;
    pointer-events: auto;
    cursor: pointer;
  }

  .gaps-mark-remove svg {
    width: 10px;
    height: 10px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }

  .gaps-status {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }

  .gaps-preview-pane {
    min-width: 0;
    display: flex;
    flex-direction: column;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm, 4px);
    background: var(--panel);
    overflow: hidden;
  }

  .gaps-preview-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--line-soft);
    background: var(--surface-sunken);
  }

  .gaps-preview-tag {
    padding: 3px 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm, 4px);
    background: var(--panel);
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
  }

  .gaps-preview-code {
    flex: 1;
    min-height: 210px;
    max-height: 270px;
    margin: 0;
    padding: 12px 10px;
    overflow: auto;
    background: var(--code-default-bg, #f8fafc);
    color: var(--code-default-fg, #0f172a);
    font: 12px/1.8 var(--font-mono);
  }

  .gaps-preview-line {
    display: flex;
    white-space: pre;
  }

  .gaps-line-num {
    width: 24px;
    flex: 0 0 24px;
    padding-right: 8px;
    text-align: right;
    color: var(--muted);
    user-select: none;
  }

  .gaps-pill-preview {
    display: inline-block;
    min-width: 68px;
    padding: 0 6px;
    border: 1px solid var(--accent);
    border-radius: var(--radius-sm, 4px);
    background: var(--accent-soft);
    color: var(--accent);
    text-align: center;
    line-height: 1.5;
  }

  .gaps-settings-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
    gap: 24px;
    align-items: start;
  }

  .gaps-switches {
    display: flex;
    flex-direction: column;
  }

  .gaps-switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 10px 0;
    border-bottom: 1px solid var(--line-soft);
  }

  .gaps-switch-row:first-child {
    padding-top: 2px;
  }

  .gaps-switch-row:last-child {
    border-bottom: 0;
    padding-bottom: 2px;
  }

  .gaps-switch-row label {
    display: block;
    font-size: 13px;
    color: var(--ink);
    cursor: pointer;
  }

  .gaps-switch-row p {
    margin: 2px 0 0;
    font-size: 12px;
    color: var(--muted);
  }

  .gaps-sliders {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .gaps-slider-field {
    display: grid;
    gap: 6px;
  }

  .gaps-slider-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    font-size: 13px;
  }

  .gaps-slider-head label {
    font-weight: 650;
    color: var(--ink);
  }

  .gaps-slider-head output {
    font-size: 12px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  .gaps-slider-field input[type='range'] {
    width: 100%;
    height: 22px;
    margin: 0;
    accent-color: var(--accent);
    cursor: pointer;
  }

  .gaps-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 20px;
    border-top: 1px solid var(--line-mid);
    background: var(--panel);
    flex: 0 0 auto;
  }

  .gaps-footer-hint {
    font-size: 12px;
    color: var(--muted);
  }

  .gaps-footer-actions {
    display: flex;
    gap: 8px;
  }

  @media (max-width: 820px) {
    .gaps-copy-fields,
    .gaps-comparison,
    .gaps-settings-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
