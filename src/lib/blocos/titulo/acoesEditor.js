/*
 * Ações do editor de título: cliques em botões `data-*`/`data-action`, histórico,
 * zoom, conversão de tipo, correções de contraste/paleta e espaçamento.
 */

import { theme, clone, toggleMark, editText, removeBreaks, applyPalette, palettesForAccent } from './modelo.js';
import { SPACING_RECIPES } from './constantesEditor.js';
import { activeAccent } from './formatacaoPreview.js';

// prettier-ignore
/* Fábrica das ações: recebe o contexto do editor e liga o clique nos controles. */ export function criarAcoes({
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
/* fim do contexto */ }) {
  function navigateTool(query) {
    ui.compare = false;
    ui.query = query;
    $('#search').value = query;
    renderPanel();
    renderPreview();
    $('#panel-content').scrollTop = 0;
  }
  function applyFormatting(property) {
    if (!selectionValid()) return;
    const selection = clone(ui.selection);
    commit((data) => toggleMark(data, selection.field, selection.start, selection.end, property), {
      message: 'Destaque atualizado',
    });
    renderPreview({ keepEditing: false });
  }
  function closeEditor(apply) {
    if (ui.pendingType && apply) return;
    if (apply) {
      const problem = onapply(clone(store.state));
      if (problem) {
        announce(problem);
        return;
      }
    } else oncancel();
  }
  // --- Cliques em botões com data-*: o primeiro `when` verdadeiro vence (a ordem importa). ---
  function applySpacingRecipe(name) {
    const recipe = SPACING_RECIPES[name];
    commit((data) => Object.assign(data, recipe), {
      message: `Espaçamento ${name.toLowerCase()} aplicado`,
    });
  }
  function applyContrastFix(button) {
    const field = button.dataset.fixField,
      color = button.dataset.fixColor;
    commit(
      (data) => {
        if (button.hasAttribute('data-start')) {
          toggleMark(
            data,
            field,
            Number(button.dataset.start),
            Number(button.dataset.end),
            'color',
            color || theme[field],
          );
        } else data[field === 'title' ? 'titleColor' : 'subtitleColor'] = color;
      },
      { message: 'Sugestão aplicada. Desfazer está disponível no cabeçalho.' },
    );
  }
  function applyPaletteByIndex(index) {
    commit((data) => applyPalette(data, palettesForAccent(activeAccent())[index]), {
      message: 'Combinação de cores aplicada',
    });
  }
  function askConversion(kind) {
    ui.pendingType = kind;
    renderPanel();
    renderPreview();
    syncStatus();
    $('[data-action="confirm-convert"]').focus();
  }
  const datasetClickHandlers = [
    { when: (d) => d.find, run: (b) => navigateTool(b.dataset.find) },
    { when: (d) => d.mode, run: (b) => showMode(b.dataset.mode) },
    {
      when: (d) => d.view,
      run: (b) => {
        ui.view = b.dataset.view;
        renderPreview();
      },
    },
    { when: (d) => d.pin, run: (b) => togglePin(b.dataset.pin) },
    {
      when: (d) => d.set,
      run: (b) => commit((data) => (data[b.dataset.set] = b.dataset.value)),
    },
    { when: (d) => d.spacing, run: (b) => applySpacingRecipe(b.dataset.spacing) },
    {
      when: (d) => d.colorKey,
      run: (b) => commit((data) => (data[b.dataset.colorKey] = b.dataset.color)),
    },
    {
      when: (d) => d.resetColor,
      run: (b) => commit((data) => (data[b.dataset.resetColor] = '')),
    },
    {
      when: (d) => d.moreSuggestions,
      run: (b) => {
        ui.expandedSuggestions.add(b.dataset.moreSuggestions);
        audit();
      },
    },
    { when: (d) => d.fixField, run: applyContrastFix },
    { when: (d) => d.mark, run: (b) => applyFormatting(b.dataset.mark) },
    {
      when: (d) => d.palette !== undefined,
      run: (b) => applyPaletteByIndex(Number(b.dataset.palette)),
    },
    { when: (d) => d.useStyle, run: (b) => applySavedStyle(b.dataset.useStyle) },
    { when: (d) => d.deleteStyle, run: (b) => deleteSavedStyle(b.dataset.deleteStyle) },
    { when: (d) => d.convert, run: (b) => askConversion(b.dataset.convert) },
  ];

  // --- Cliques em botões com data-action. ---
  function stepHistory(action) {
    if (ui.compare) return;
    store[action]();
    ui.pendingType = '';
    ui.selection = null;
    renderPreview({ keepEditing: false });
    renderPanel();
    syncStatus();
    announce(action === 'undo' ? 'Alteração desfeita' : 'Alteração refeita');
  }
  function toggleCompare() {
    ui.compare = !ui.compare;
    ui.selection = null;
    renderPreview({ keepEditing: false });
    syncStatus();
  }
  function changeZoom(action) {
    ui.zoom = action === 'zoom-reset' ? 100 : Math.max(60, Math.min(160, ui.zoom + (action === 'zoom-in' ? 10 : -10)));
    renderPreview();
  }
  function clearMarksInSelection() {
    if (!selectionValid()) return;
    const selection = clone(ui.selection);
    commit(
      (data) => {
        const remaining = [];
        for (const mark of data.marks[selection.field]) {
          if (mark.end <= selection.start || mark.start >= selection.end) remaining.push(mark);
          else {
            if (mark.start < selection.start) remaining.push({ ...mark, end: selection.start });
            if (mark.end > selection.end) remaining.push({ ...mark, start: selection.end });
          }
        }
        data.marks[selection.field] = remaining;
      },
      { message: 'Destaques removidos do trecho' },
    );
    renderPreview({ keepEditing: false });
  }
  function insertBreakAtSelection() {
    if (ui.selection?.field !== 'title') return;
    const at = ui.selection.end;
    commit((data) => editText(data, 'title', data.title.slice(0, at) + '\n' + data.title.slice(at)));
    selectOffsets('title', at + 1, at + 1);
  }
  function fitSpacing() {
    commit(
      (data) =>
        Object.assign(data, {
          padding: Math.min(data.padding, 16),
          gap: Math.min(data.gap, 0.6),
          lineHeight: 1.02,
          subtitleLineHeight: 1.3,
        }),
      {
        message: 'Espaçamento compactado. O aviso permanece se o texto ainda não couber.',
      },
    );
  }
  function confirmConversion() {
    const kind = ui.pendingType;
    ui.pendingType = '';
    commit((data) => (data.kind = kind), {
      message: `Bloco convertido em ${kind.toLowerCase()}`,
    });
    syncStatus();
  }
  function cancelConversion() {
    ui.pendingType = '';
    renderPreview();
    renderPanel();
    syncStatus();
  }
  function resetToBaseline() {
    ui.pendingType = '';
    commit(
      (data) => {
        Object.assign(data, clone(baseline.blocks.find((item) => item.id === data.id)));
      },
      { message: 'Original restaurado.' },
    );
  }
  const actionClickHandlers = new Map([
    ['undo', () => stepHistory('undo')],
    ['redo', () => stepHistory('redo')],
    ['compare', toggleCompare],
    ['zoom-in', () => changeZoom('zoom-in')],
    ['zoom-out', () => changeZoom('zoom-out')],
    ['zoom-reset', () => changeZoom('zoom-reset')],
    ['clear-search', clearSearch],
    ['clear-marks', clearMarksInSelection],
    [
      'balance',
      () =>
        commit((data) => (data.balanced = true), {
          message: 'Distribuição equilibrada ativada',
        }),
    ],
    [
      'remove-breaks',
      () =>
        commit((data) => removeBreaks(data), {
          message: 'Quebras manuais removidas',
        }),
    ],
    ['insert-break', insertBreakAtSelection],
    [
      'locate-overflow',
      () => {
        ui.reveal = !ui.reveal;
        audit();
      },
    ],
    ['fit-spacing', fitSpacing],
    ['restore-opacity', () => commit((data) => (data.opacity = 100), { message: 'Opacidade restaurada' })],
    ['save-style', saveStyle],
    ['copy-style', copyStyleFromSource],
    ['apply-others', applyStyleToOthers],
    ['confirm-convert', confirmConversion],
    ['cancel-convert', cancelConversion],
    ['restore-title', () => commit((data) => (data.kind = 'Título'))],
    ['reset', resetToBaseline],
    ['cancel', () => closeEditor(false)],
    ['close', () => closeEditor(false)],
    ['apply', () => closeEditor(true)],
  ]);
  listen($('.q-studio'), 'click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const datasetHandler = datasetClickHandlers.find(({ when }) => when(button.dataset));
    if (datasetHandler) {
      datasetHandler.run(button);
      return;
    }
    actionClickHandlers.get(button.dataset.action)?.();
  });

  /* devolve */ return {
    applyFormatting,
    closeEditor,
  };
}
