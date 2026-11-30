/*
 * Prévia do editor de título: seleção de texto e destaques, aplicação dos
 * estilos do bloco, enquadramento/zoom e avisos de contraste e transbordo.
 */

import { esc, icon } from './ferramentas.js';
import { loadFont } from './fontes.js';
import { theme, clone, rgb, runsFor, auditContrast, colorSuggestions } from './modelo.js';
import { ratioText, renderText } from './formatacaoPreview.js';

// prettier-ignore
/* Fábrica da prévia: recebe o contexto do editor e devolve os renderizadores. */ export function criarPrevia({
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
/* fim do contexto */ }) {
  function captureSelection() {
    const selection = window.getSelection();
    if (!selection?.rangeCount) return null;
    const range = selection.getRangeAt(0),
      element = (
        range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement
      )?.closest('[data-text]');
    if (!element || !root.contains(element) || !element.contains(range.endContainer)) return null;
    const prefix = range.cloneRange();
    prefix.selectNodeContents(element);
    prefix.setEnd(range.startContainer, range.startOffset);
    const start = prefix.toString().length,
      end = start + range.toString().length;
    const rect = range.getBoundingClientRect();
    return {
      field: element.dataset.text,
      start,
      end,
      text: element.textContent.slice(start, end),
      blockId: ui.blockId,
      rect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
    };
  }

  function selectOffsets(field, start, end, focus = true) {
    const element = $(`[data-text="${field}"]`),
      walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT),
      nodes = [];
    let node,
      offset = 0;
    while ((node = walker.nextNode())) {
      nodes.push({ node, start: offset, end: offset + node.length });
      offset += node.length;
    }
    if (!nodes.length) {
      element.append(document.createTextNode(''));
      nodes.push({ node: element.firstChild, start: 0, end: 0 });
    }
    const a = nodes.find((item) => item.end >= start) || nodes.at(-1),
      b = nodes.find((item) => item.end >= end) || nodes.at(-1);
    const range = document.createRange();
    range.setStart(a.node, Math.min(a.node.length, Math.max(0, start - a.start)));
    range.setEnd(b.node, Math.min(b.node.length, Math.max(0, end - b.start)));
    if (focus) element.focus({ preventScroll: true });
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    ui.selection = captureSelection();
    syncSelection();
  }

  function renderTextFields(data, focused, selected, keepEditing) {
    $$('[data-text]').forEach((element) => {
      const field = element.dataset.text;
      if (!focused || focused !== element || !keepEditing) renderText(element, data, field);
      element.contentEditable = ui.compare ? 'false' : 'plaintext-only';
      element.hidden = field === 'subtitle' && !data.showSubtitle;
    });
    if (selected && !keepEditing) selectOffsets(selected.field, selected.start, selected.end);
  }

  function applyBlockStyles(data) {
    const region = $('.block-region'),
      content = $('.block-content');
    const bg = rgb(data.background || theme.slide);
    region.style.background = data.background ? `rgb(${bg.join(' ')} / ${data.bgAlpha / 100})` : 'transparent';
    region.style.opacity = data.opacity / 100;
    region.style.borderRadius = `${data.radius}px`;
    region.classList.toggle('has-border', data.border);
    region.setAttribute('aria-description', data.description);
    region.dataset.kind = ui.pendingType && !ui.compare ? ui.pendingType : data.kind;
    content.style.padding = `${data.padding}px`;
    content.style.justifyContent = {
      start: 'flex-start',
      center: 'center',
      end: 'flex-end',
    }[data.vertical];
    content.style.textAlign = data.align;
    content.style.setProperty('--title-color', resolved('titleColor', data));
    content.style.setProperty('--subtitle-color', resolved('subtitleColor', data));
    content.style.setProperty('--title-line-height', data.lineHeight);
    content.style.setProperty('--subtitle-line-height', data.subtitleLineHeight);
    content.style.setProperty('--gap', `${data.gap}em`);
    content.style.setProperty('--word-accent', data.accentColor);
    content.style.setProperty('--word-highlight', data.highlightColor);
    $('.selection-bar [data-mark="highlight"]').style.setProperty('--marker-color', data.highlightColor);
    $('[data-text="title"]').style.textWrap = data.balanced ? 'balance' : 'wrap';
  }

  function syncPreviewControls(data) {
    $('.sheet').dataset.view = 'block';
    $('.sheet').hidden = ui.view === 'slide';
    $('.sheet').style.background = theme.slide;
    $('.preview').classList.toggle('is-comparing', ui.compare);
    $('.settings-panel').inert = ui.compare;
    $('[data-action="compare"]').textContent = ui.compare ? 'Voltar à edição' : 'Ver original';
    $('[data-action="compare"]').setAttribute('aria-pressed', String(ui.compare));
    $('#block-context').textContent = `Slide ${data.slide} · ${data.title.replace(/\n/g, ' ')}`;

    $('#current-block').innerHTML = store.state.blocks
      .map(
        (item) =>
          `<option value="${esc(item.id)}" ${ui.blockId === item.id ? 'selected' : ''}>Slide ${esc(item.slide)}</option>`,
      )
      .join('');
    $$('button[data-view]').forEach((button) =>
      button.setAttribute('aria-pressed', String(button.dataset.view === ui.view)),
    );
    $('[data-action="zoom-reset"]').textContent = `${ui.zoom}%`;
    $('[data-action="zoom-out"]').disabled = ui.zoom <= 60;
    $('[data-action="zoom-in"]').disabled = ui.zoom >= 160;
  }

  function renderPreview({ keepEditing = true } = {}) {
    const data = shownBlock(),
      focused = root.contains(document.activeElement) ? document.activeElement?.closest('[data-text]') : null,
      selected = focused ? captureSelection() : null;
    renderTextFields(data, focused, selected, keepEditing);
    for (const field of ['title', 'subtitle'])
      for (const mark of data.marks[field]) {
        if (mark.font) loadFont(mark.font).catch(() => {});
      }
    applyBlockStyles(data);
    syncPreviewControls(data);
    onpreview?.(clone(store.state), {
      view: ui.view,
      zoom: ui.zoom,
      compare: ui.compare,
      pendingType: ui.pendingType,
      activeId: ui.blockId,
    });
    fitPreview();
    syncSelection();
    scheduleAudit();
  }

  function fitPreview() {
    const canvas = $('.preview-canvas'),
      slide = ui.view === 'slide',
      width = slide ? 960 : 800,
      height = slide ? 960 / slideRatio : 320;
    const scale =
      (Math.max(0.1, Math.min((canvas.clientWidth - 48) / width, (canvas.clientHeight - 48) / height, 1)) * ui.zoom) /
      100;
    ui.scale = scale;
    $('.scale-wrap').style.width = `${width * scale}px`;
    $('.scale-wrap').style.height = `${height * scale}px`;
    $('.sheet').style.transform = `scale(${scale})`;
    const real = $('.real-slide-preview');
    if (real) {
      real.style.transform = `scale(${scale})`;
      real.style.height = `${960 / slideRatio}px`;
    }
  }

  function positionSelectionToolbar() {
    const toolbar = $('.selection-bar');
    if (!selectionValid() || ui.compare || ui.floatingDismissed) {
      toolbar.hidden = true;
      return;
    }
    const live = captureSelection();
    const rect = live?.text === ui.selection.text ? live.rect : ui.selection.rect;
    if (!rect || rect.bottom <= rect.top) {
      toolbar.hidden = true;
      return;
    }
    const dialog = $('.q-studio').getBoundingClientRect();
    toolbar.hidden = false;
    const width = toolbar.offsetWidth;
    const height = toolbar.offsetHeight;
    const left = Math.max(
      8,
      Math.min((rect.left + rect.right) / 2 - dialog.left - width / 2, dialog.width - width - 8),
    );
    let top = rect.top - dialog.top - height - 10;
    if (top < 8) top = rect.bottom - dialog.top + 10;
    toolbar.style.left = `${left}px`;
    toolbar.style.top = `${Math.max(8, Math.min(top, dialog.height - height - 8))}px`;
  }

  function suggestionContext(field, entry) {
    const data = clone(shownBlock());
    if (!entry?.marked) return data;
    const run = runsFor(data[field], data.marks[field]).find(
      (run) => run.start === entry.start && run.end === entry.end,
    );
    if (run) {
      data[field === 'title' ? 'titleColor' : 'subtitleColor'] =
        run.color || (run.accent ? data.accentColor : resolved(field === 'title' ? 'titleColor' : 'subtitleColor'));
      if (run.highlight) {
        data.background = typeof run.highlight === 'string' ? run.highlight : data.highlightColor;
        data.bgAlpha = 100;
      }
    }
    return data;
  }

  function contrastMarkup(field) {
    const data = shownBlock();
    if (field === 'subtitle' && !data.showSubtitle)
      return '<p class="muted contrast-muted">Subtítulo oculto · contraste não avaliado.</p>';
    const audit = auditContrast(data, field),
      entry = audit.worst;
    if (audit.passing)
      return `<div class="contrast-pass">${icon('check')}<span>Contraste ${ratioText(entry.ratio)} <small>· mínimo ${ratioText(entry.threshold)}</small></span></div>`;
    const suggestions = colorSuggestions(suggestionContext(field, entry), field),
      visible = ui.expandedSuggestions.has(field) ? suggestions : suggestions.slice(0, 1);
    return `<div class="contrast-warning">${icon('alert')}<div><strong>Contraste baixo ${entry.marked ? 'no trecho' : 'no ' + (field === 'title' ? 'título' : 'subtítulo')} · ${ratioText(entry.ratio)}</strong><p>${entry.marked ? `“${esc(entry.text.slice(0, 70))}” · ` : ''}Mínimo de referência: ${ratioText(entry.threshold)}.</p><div class="suggestions">${visible.map((suggestion) => `<button data-fix-field="${field}" data-fix-color="${suggestion.color}" ${entry.marked ? `data-start="${entry.start}" data-end="${entry.end}"` : ''}><i style="background:${suggestion.color || theme[field]}"></i><span>${suggestion.label}<small>${ratioText(suggestion.ratio)}</small></span></button>`).join('')}</div>${suggestions.length > 1 && !ui.expandedSuggestions.has(field) ? `<button class="quiet" data-more-suggestions="${field}">Ver mais sugestões</button>` : ''}${!suggestions.length ? '<p>A transparência limita o contraste.</p><button data-action="restore-opacity">Restaurar opacidade para 100%</button>' : ''}</div></div>`;
  }

  function lineDetails(element) {
    const lines = [],
      nodes = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let node,
      offset = 0;
    while ((node = walker.nextNode())) {
      nodes.push({ node, start: offset, end: offset + node.length });
      offset += node.length;
    }
    for (const match of element.textContent.matchAll(/\S+/g)) {
      const start = match.index,
        end = start + match[0].length;
      const a = nodes.find((item) => item.end > start),
        b = nodes.find((item) => item.end >= end);
      if (!a || !b) continue;
      const range = document.createRange();
      range.setStart(a.node, start - a.start);
      range.setEnd(b.node, end - b.start);
      for (const rect of range.getClientRects()) {
        let line = lines.find((item) => Math.abs(item.top - rect.top) < Math.max(1, ui.scale * 2));
        if (!line) {
          line = { top: rect.top, words: new Set() };
          lines.push(line);
        }
        line.words.add(start);
      }
    }
    lines.sort((a, b) => a.top - b.top);
    return {
      count: lines.length,
      orphan: lines.length > 1 && lines.at(-1).words.size === 1,
    };
  }

  /* devolve */ return {
    captureSelection,
    selectOffsets,
    renderTextFields,
    applyBlockStyles,
    syncPreviewControls,
    renderPreview,
    fitPreview,
    positionSelectionToolbar,
    suggestionContext,
    contrastMarkup,
    lineDetails,
  };
}
