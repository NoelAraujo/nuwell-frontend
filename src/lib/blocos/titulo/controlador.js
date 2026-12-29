import { armazenamentoLocal } from '../../windows/armazenamento.ts';
import { fonts, fontFor, loadFont } from './fontes.js';
import { esc, icon } from './ferramentas.js';
import { theme, clone, historyStore, auditContrast, runsFor, toggleMark, editText } from './modelo.js';
import { normalizeInitial } from './normalizacao.js';
import { unit, renderText } from './formatacaoPreview.js';
import { criarPainel } from './painelEditor.js';
import { criarPrevia } from './previaEditor.js';
import { criarAcoes } from './acoesEditor.js';

export function montarEditorTitulo(root, options = {}) {
  let { initial, onapply, oncancel, onpreview, activeId, slideRatio = 16 / 9 } = options || {};
  if (!root?.querySelector || !root.querySelector('.q-studio'))
    throw new TypeError('A raiz do editor de título não contém o markup esperado.');
  if (typeof onapply !== 'function' || typeof oncancel !== 'function' || typeof onpreview !== 'function')
    throw new TypeError('O editor de título precisa dos callbacks apply, cancel e preview.');
  initial = normalizeInitial(initial);
  slideRatio = Number.isFinite(slideRatio) && slideRatio > 0 ? slideRatio : 16 / 9;
  let destroyed = false;
  const storage = armazenamentoLocal();
  const listeners = [];
  function listen(target, type, callback, options) {
    target.addEventListener(type, callback, options);
    if (target === document || target === window)
      listeners.push(() => target.removeEventListener(type, callback, options));
  }
  const $ = (selector, scope = root) => scope.querySelector(selector);
  const $$ = (selector, scope = root) => [...scope.querySelectorAll(selector)];
  const store = historyStore(initial);
  let baseline = clone(store.state);
  const ui = {
    blockId: initial.blocks.some((item) => item.id === activeId) ? activeId : initial.blocks[0].id,
    mode: 'quick',
    query: '',
    view: 'block',
    zoom: 100,
    compare: false,
    selection: null,
    open: new Set(),
    pendingType: '',
    expandedSuggestions: new Set(),
    selectionTargets: new Set(),
    source: initial.blocks[1]?.id || '',
    styleName: '',
    overflow: false,
    reveal: false,
    scale: 1,
  };
  const block = () => store.state.blocks.find((item) => item.id === ui.blockId) || store.state.blocks[0];
  const shownBlock = () =>
    ui.compare
      ? baseline.blocks.find((item) => item.id === ui.blockId) || baseline.blocks[0]
      : { ...block(), kind: ui.pendingType || block().kind };
  const resolved = (key, data = block()) =>
    data[key] || (key === 'background' ? theme.slide : key === 'titleColor' ? theme.title : theme.subtitle);

  // prettier-ignore
  /* Painel do editor */ const {
    renderPanel,
    selectionValid,
    showMode,
    togglePin,
    clearSearch,
    saveStyle,
    deleteSavedStyle,
    applySavedStyle,
    copyStyleFromSource,
    applyStyleToOthers,
  /* liga o painel */ } = criarPainel({
    $,
    $$,
    ui,
    store,
    storage,
    block,
    resolved,
    listen,
    commit,
    persist,
    announce,
    syncSelection,
    scheduleAudit,
  });
  // prettier-ignore
  /* Prévia do editor */ const {
    captureSelection,
    selectOffsets,
    renderPreview,
    fitPreview,
    positionSelectionToolbar,
    contrastMarkup,
    lineDetails,
  /* liga a prévia */ } = criarPrevia({
    $,
    $$,
    ui,
    store,
    root,
    shownBlock,
    resolved,
    selectionValid,
    syncSelection,
    scheduleAudit,
    onpreview,
    slideRatio,
  });
  // prettier-ignore
  /* Ações do editor */ const {
    applyFormatting,
    closeEditor,
  /* liga as ações */ } = criarAcoes({
    $,
    ui,
    store,
    baseline,
    commit,
    announce,
    syncStatus,
    renderPanel,
    renderPreview,
    audit,
    selectionValid,
    selectOffsets,
    listen,
    onapply,
    oncancel,
    showMode,
    togglePin,
    clearSearch,
    saveStyle,
    deleteSavedStyle,
    applySavedStyle,
    copyStyleFromSource,
    applyStyleToOthers,
  });
  let auditFrame, toastTimer;
  let observer;
  let fontRequest = 0;
  let fontLoading = false;
  function announce(message) {
    $('#toast').textContent = message;
    $('#toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ($('#toast').hidden = true), 3600);
  }
  function persist(key, value) {
    try {
      storage.gravar(key, JSON.stringify(value));
      return true;
    } catch {
      announce('Disponível nesta sessão. O navegador não permitiu salvar.');
      return false;
    }
  }
  function commit(mutator, { group = '', message = '', panel = true } = {}) {
    if (ui.compare) return;
    const changed = store.commit(
      (doc) =>
        mutator(
          doc.blocks.find((item) => item.id === ui.blockId),
          doc,
        ),
      group,
    );
    if (!changed) return;
    renderPreview();
    if (panel) renderPanel();
    syncStatus();
    if (message) announce(message);
  }
  function syncSelection() {
    const valid = selectionValid() && !ui.compare;
    const fontSelect = $('[data-selection-font]');
    fontSelect.disabled = !valid || fontLoading;
    fontSelect.setAttribute('aria-busy', String(fontLoading));
    $('.font-loading').hidden = !fontLoading;
    if (!fontLoading) {
      let selectedFont = '';
      if (valid) {
        const { field, start, end } = ui.selection;
        const selectedRuns = runsFor(block()[field], block().marks[field]).filter(
          (run) => run.start < end && run.end > start,
        );
        const firstFont = selectedRuns[0]?.font || '';
        selectedFont = selectedRuns.every((run) => (run.font || '') === firstFont) ? firstFont : '__mixed';
      }
      fontSelect.value = selectedFont;
    }
    $('#selection-description').textContent = valid ? `“${ui.selection.text}”` : '';
    $$('.selection-description').forEach(
      (el) => (el.textContent = valid ? `Selecionado: “${ui.selection.text}”` : 'Selecione um trecho na prévia.'),
    );
    $$('[data-mark], [data-action="clear-marks"]').forEach((button) => (button.disabled = !valid));
    $$('[data-mark]').forEach((button) => {
      const selectedRuns = valid
        ? runsFor(block()[ui.selection.field], block().marks[ui.selection.field]).filter(
            (run) => run.start < ui.selection.end && run.end > ui.selection.start,
          )
        : [];
      button.setAttribute(
        'aria-pressed',
        String(selectedRuns.length > 0 && selectedRuns.every((run) => Boolean(run[button.dataset.mark]))),
      );
    });
    const colorInput = $('[data-selection-color]');
    colorInput.disabled = !valid;
    colorInput.closest('label').classList.toggle('is-disabled', !valid);
    let currentColor = block().accentColor;
    if (valid) {
      const { field, start, end } = ui.selection;
      const selectedRuns = runsFor(block()[field], block().marks[field]).filter(
        (run) => run.start < end && run.end > start,
      );
      const colors = selectedRuns.map((run) => run.color).filter(Boolean);
      if (colors.length && colors.length === selectedRuns.length && colors.every((color) => color === colors[0]))
        currentColor = colors[0];
    }
    colorInput.value = currentColor;
    $('[data-selection-color-swatch]').style.backgroundColor = currentColor;
    const highlightInput = $('[data-selection-highlight]');
    highlightInput.disabled = !valid;
    highlightInput.closest('label').classList.toggle('is-disabled', !valid);
    let highlightColor = block().highlightColor;
    if (valid) {
      const { field, start, end } = ui.selection;
      const runs = runsFor(block()[field], block().marks[field]).filter((run) => run.start < end && run.end > start);
      if (
        runs.length &&
        typeof runs[0].highlight === 'string' &&
        runs.every((run) => run.highlight === runs[0].highlight)
      )
        highlightColor = runs[0].highlight;
    }
    highlightInput.value = highlightColor;
    $('.selection-bar [data-mark="highlight"]').style.setProperty('--marker-color', highlightColor);
    const insert = $('[data-action="insert-break"]');
    if (insert) insert.disabled = !ui.selection || ui.selection.field !== 'title' || ui.compare;
    positionSelectionToolbar();
  }
  function syncStatus() {
    $('[data-action="apply"]').disabled = !!ui.pendingType;
    $('[data-action="undo"]').disabled = !store.canUndo || ui.compare;
    $('[data-action="redo"]').disabled = !store.canRedo || ui.compare;
  }
  function scheduleAudit() {
    cancelAnimationFrame(auditFrame);
    auditFrame = requestAnimationFrame(audit);
  }
  function audit() {
    if (destroyed) return;
    const data = shownBlock(),
      title = auditContrast(data, 'title'),
      sub = data.showSubtitle ? auditContrast(data, 'subtitle') : null;
    const failures = [!title.passing ? 'título' : null, sub && !sub.passing ? 'subtítulo' : null].filter(Boolean);
    $('#audit-summary').innerHTML = failures.length
      ? `<button class="audit-link is-warning" data-find="contraste">${icon('alert')} Contraste a revisar: ${failures.join(' e ')} ${icon('arrow')}</button>`
      : `<span class="audit-ok">${icon('check')} Contraste adequado${data.showSubtitle ? ' no título e subtítulo' : ''}</span>`;
    if (!ui.compare)
      $$('[data-contrast]').forEach((el) => {
        el.innerHTML =
          el.dataset.contrast === 'marks'
            ? ['title', ...(data.showSubtitle ? ['subtitle'] : [])]
                .filter((field) => !auditContrast(data, field).passing)
                .map(contrastMarkup)
                .join('')
            : contrastMarkup(el.dataset.contrast);
      });
    for (const field of ['title', 'subtitle'])
      for (const mark of data.marks[field]) {
        if (mark.font) loadFont(mark.font).catch(() => {});
      }
    const region = $('.block-region'),
      content = $('.block-content'),
      r = region.getBoundingClientRect();
    const elements = $$('[data-text]').filter((el) => !el.hidden),
      bounds = elements.map((el) => el.getBoundingClientRect());
    ui.overflow =
      content.scrollHeight > content.clientHeight + 1 ||
      elements.some((el) => el.scrollWidth > el.clientWidth + 1) ||
      bounds.some((b) => b.top < r.top - 1 || b.bottom > r.bottom + 1 || b.left < r.left - 1 || b.right > r.right + 1);
    region.classList.toggle('has-overflow', ui.overflow);
    region.classList.toggle('reveal-overflow', ui.reveal && ui.overflow);
    const line = lineDetails($('[data-text="title"]'));
    $$('.line-info').forEach(
      (el) =>
        (el.textContent = `${line.count} ${line.count === 1 ? 'linha' : 'linhas'} no título${line.orphan ? ' · a última ficou com uma palavra.' : '.'}`),
    );
    $('#overflow-feedback').innerHTML = ui.overflow
      ? `<div class="overflow-warning"><strong>${icon('alert')} Há texto fora da área do bloco.</strong><div><button data-action="locate-overflow">${ui.reveal ? 'Ocultar excesso' : 'Localizar excesso'}</button><button data-action="fit-spacing">Ajustar espaçamento</button><button data-find="quebras">Rever quebras</button></div></div>`
      : line.orphan
        ? '<button class="orphan-hint" data-action="balance">Uma palavra ficou sozinha na última linha. <b>Equilibrar linhas</b></button>'
        : '';
    $('.preview-feedback').hidden = !$('#overflow-feedback').innerHTML;
  }
  configurarEventosDoEditor();

  function configurarEventosDoEditor() {
    listen($('#search'), 'input', (event) => {
      ui.query = event.target.value;
      renderPanel();
      $('#panel-content').scrollTop = 0;
    });
    listen($('#current-block'), 'change', (event) => {
      ui.blockId = event.target.value;
      ui.selection = null;
      ui.pendingType = '';
      ui.selectionTargets.clear();
      ui.reveal = false;
      store.endGroup();
      renderPreview({ keepEditing: false });
      renderPanel();
      syncStatus();
    });
    listen($('.q-studio'), 'input', (event) => {
      const input = event.target;
      if (input.id === 'style-name') {
        ui.styleName = input.value;
        input.setCustomValidity('');
        return;
      }
      if (input.matches('[data-text]')) {
        if (event.isComposing) return;
        const field = input.dataset.text,
          value = input.textContent;
        commit((data) => editText(data, field, value), {
          group: `typing-${ui.blockId}-${field}`,
          panel: false,
        });
        ui.selection = captureSelection();
        syncSelection();
        return;
      }
      if (input.matches('[data-selection-color], [data-selection-highlight]')) {
        if (!selectionValid()) return;
        const { field, start, end } = ui.selection;
        const color = input.value;
        const property = input.hasAttribute('data-selection-highlight') ? 'highlight' : 'color';
        if (property === 'color') $('[data-selection-color-swatch]').style.backgroundColor = color;
        else $('.selection-bar [data-mark="highlight"]').style.setProperty('--marker-color', color);
        const selectedRuns = runsFor(block()[field], block().marks[field]).filter(
          (run) => run.start < end && run.end > start,
        );
        if (selectedRuns.length && selectedRuns.every((run) => run[property] === color)) return;
        commit((data) => toggleMark(data, field, start, end, property, color), {
          group: `selection-${property}-${ui.blockId}-${field}`,
          panel: false,
        });
        return;
      }
      if (!input.dataset.field) return;
      const key = input.dataset.field,
        value = input.type === 'checkbox' ? input.checked : input.type === 'range' ? Number(input.value) : input.value;
      commit((data) => (data[key] = value), {
        group: input.type === 'range' || input.type === 'color' ? `field-${key}` : '',
        panel: false,
      });
      const output = $(`[data-output="${key}"]`);
      if (output) output.textContent = input.dataset.unit ? unit(value, input.dataset.unit) : value;
      if (input.type === 'color') {
        const tool = input.closest('[data-tool]');
        if (tool) {
          $$('[data-color]', tool).forEach((button) =>
            button.setAttribute('aria-pressed', String(button.dataset.color === value)),
          );
          const reset = $('[data-reset-color]', tool);
          if (reset) reset.textContent = key === 'background' ? 'Remover fundo' : 'Usar cor do tema';
        }
      }
    });
    listen($('.q-studio'), 'change', async (event) => {
      const input = event.target;
      if (input.matches('[data-selection-font]')) {
        if (!selectionValid() || ui.compare || !fontFor(input.value)) return;
        const selected = clone(ui.selection);
        const fontId = input.value;
        const request = ++fontRequest;
        fontLoading = true;
        syncSelection();
        try {
          await loadFont(fontId);
          if (
            request !== fontRequest ||
            destroyed ||
            ui.compare ||
            ui.blockId !== selected.blockId ||
            !selectionValid() ||
            ui.selection.field !== selected.field ||
            ui.selection.start !== selected.start ||
            ui.selection.end !== selected.end ||
            ui.selection.text !== selected.text
          )
            return;
          const { field, start, end } = selected;
          const selectedRuns = runsFor(block()[field], block().marks[field]).filter(
            (run) => run.start < end && run.end > start,
          );
          if (!selectedRuns.every((run) => (run.font || '') === fontId)) {
            store.endGroup();
            commit((data) => toggleMark(data, field, start, end, 'font', fontId), {
              panel: false,
            });
            renderPreview({ keepEditing: false });
            selectOffsets(field, start, end);
            scheduleAudit();
          }
        } catch {
          if (request === fontRequest)
            announce('Não foi possível carregar a fonte. Confira sua conexão e tente novamente.');
        } finally {
          if (request === fontRequest) {
            fontLoading = false;
            syncSelection();
          }
        }
        return;
      }
      if (input.id === 'style-source') ui.source = input.value;
      if (input.dataset.target) {
        if (input.checked) ui.selectionTargets.add(input.dataset.target);
        else ui.selectionTargets.delete(input.dataset.target);
        const apply = $('[data-action="apply-others"]');
        apply.disabled = !ui.selectionTargets.size;
        apply.textContent = `Aplicar aos selecionados (${ui.selectionTargets.size})`;
      }
      if (input.type === 'range' || input.type === 'color') store.endGroup();
    });
    listen($('.q-studio'), 'compositionend', (event) => {
      const input = event.target;
      if (input.matches('[data-text]')) {
        commit((data) => editText(data, input.dataset.text, input.textContent), {
          group: `typing-${ui.blockId}-${input.dataset.text}`,
          panel: false,
        });
        ui.selection = captureSelection();
      }
    });
    listen($('.q-studio'), 'focusout', (event) => {
      const element = event.target;
      if (element.matches('[data-text]')) {
        const selected = captureSelection();
        if (selected) ui.selection = selected;
        store.endGroup();
        syncSelection();
        scheduleAudit();
      }
    });
    function insertPlainText(element, text) {
      let selection = captureSelection();
      if (!selection)
        selection = {
          start: block()[element.dataset.text].length,
          end: block()[element.dataset.text].length,
        };
      const field = element.dataset.text,
        previous = block()[field],
        next = previous.slice(0, selection.start) + text + previous.slice(selection.end);
      commit((data) => editText(data, field, next), {
        group: `typing-${ui.blockId}-${field}`,
        panel: false,
      });
      renderText(element, block(), field);
      selectOffsets(field, selection.start + text.length, selection.start + text.length);
      scheduleAudit();
    }
    listen($('.q-studio'), 'beforeinput', (event) => {
      if (event.target.matches('[data-text]') && ['insertParagraph', 'insertLineBreak'].includes(event.inputType)) {
        event.preventDefault();
        insertPlainText(event.target, '\n');
      }
    });
    listen($('.q-studio'), 'paste', (event) => {
      if (event.target.matches('[data-text]')) {
        event.preventDefault();
        insertPlainText(event.target, event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n'));
      }
    });
    listen(document, 'selectionchange', () => {
      if (!root.contains(document.activeElement) || !document.activeElement?.closest('[data-text]')) return;
      const selection = captureSelection();
      if (selection) {
        ui.selection = selection;
        ui.floatingDismissed = false;
        syncSelection();
      }
    });
    listen(document, 'pointerdown', (event) => {
      if (root.contains(event.target) && event.target.closest('.selection-bar, [data-text]')) return;
      ui.floatingDismissed = true;
      positionSelectionToolbar();
    });
    listen($('.selection-bar'), 'mousedown', (event) => {
      if (event.target.closest('button')) event.preventDefault();
    });
    listen(window, 'resize', positionSelectionToolbar);
    listen(document, 'scroll', positionSelectionToolbar, true);
    listen(document, 'keydown', (event) => {
      if (destroyed || !root.contains(event.target) || event.isComposing) return;
      const editable = event.target.closest('[data-text]'),
        form = event.target.matches('input,textarea,select');
      if ((event.ctrlKey || event.metaKey) && !form && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        $(`[data-action="${event.shiftKey ? 'redo' : 'undo'}"]`).click();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && editable && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        applyFormatting('bold');
        return;
      }
      if (event.key === '/' && !editable && !form) {
        event.preventDefault();
        $('#search').focus();
      }
      if (event.key === 'Escape') {
        if (!$('.selection-bar').hidden) {
          ui.floatingDismissed = true;
          positionSelectionToolbar();
          if (event.target.closest('.selection-bar') && selectionValid()) {
            $(`[data-text="${ui.selection.field}"]`).focus({ preventScroll: true });
          }
          event.preventDefault();
          return;
        }
        if (ui.compare) {
          ui.compare = false;
          renderPreview();
          syncStatus();
        } else if (editable) editable.blur();
        else if (ui.query) {
          ui.query = '';
          $('#search').value = '';
          renderPanel();
        } else closeEditor(false);
      }
    });
    for (const [selector, name] of [
      ['[data-action="undo"]', 'undo'],
      ['[data-action="redo"]', 'redo'],
      ['[data-action="zoom-out"]', 'minus'],
      ['[data-action="zoom-in"]', 'plus'],
      ['#search-icon', 'search'],
      ['.selection-bar [data-mark="highlight"]', 'highlight'],
      ['.selection-bar [data-action="clear-marks"]', 'clear'],
    ])
      $(selector).innerHTML = icon(name);
    observer = new ResizeObserver(() => {
      fitPreview();
      scheduleAudit();
    });
    $('.q-studio').append($('.selection-bar'));
    $('[data-selection-font]').innerHTML =
      fonts.map((font) => `<option value="${font.id}">${esc(font.name)}</option>`).join('') +
      '<option value="__mixed" disabled>Fontes diferentes</option>';
    observer.observe($('.preview-canvas'));
    renderPreview();
    renderPanel();
    syncStatus();

  }

  return {
    destroy() {
      destroyed = true;
      fontRequest++;
      observer.disconnect();
      cancelAnimationFrame(auditFrame);
      clearTimeout(toastTimer);
      for (const remove of listeners) remove();
      for (const animation of root.getAnimations({ subtree: true })) animation.cancel();
    },
  };
}
