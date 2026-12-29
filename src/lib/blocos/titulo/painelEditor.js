/*
 * Painel lateral do editor de título: ajustes rápidos, busca, catálogo de
 * ferramentas, controles por ferramenta e biblioteca de estilos salvos.
 */

import { colorLine, titlePalette } from '../../block-studio/cores.ts';
import { esc, normalize, icon, groupIcons, tools } from './ferramentas.js';
import { clone, styleOf, palettesForAccent, applyPalette, pairFor, validStyle } from './modelo.js';
import { SEARCH_STOPWORDS, GROUP_ANIMATION_MS } from './constantesEditor.js';
import { activeAccent, ratioText, unit } from './formatacaoPreview.js';

// prettier-ignore
/* Fábrica do painel: recebe o contexto do editor e devolve os renderizadores e ações. */ export function criarPainel({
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
/* fim do contexto */ }) {
  const toolIds = new Set(tools.map((tool) => tool.id));

  let pins = ['subtitle', 'titleColor', 'align', 'gap'];
  let savedStyles = [];
  try {
    const read = JSON.parse(storage.ler('nuwell-title-quick-pins'));
    if (Array.isArray(read)) pins = [...new Set(read.filter((id) => toolIds.has(id)))];
  } catch {
    // Sem uma lista válida, mantém os atalhos padrão.
  }
  try {
    const read = JSON.parse(storage.ler('nuwell-title-quick-styles'));
    if (Array.isArray(read))
      savedStyles = read
        .filter(
          (item) =>
            typeof item?.id === 'string' &&
            typeof item?.name === 'string' &&
            item.name.length <= 60 &&
            validStyle(item.style),
        )
        .slice(0, 30);
  } catch {
    // Estilos salvos inválidos deixam a lista vazia.
  }

  function rangeField(key, label, min, max, step, suffix = '') {
    return `<div class="range-heading"><label for="field-${key}">${label}</label><output data-output="${key}">${suffix ? unit(block()[key], suffix) : block()[key]}</output></div><input id="field-${key}" type="range" min="${min}" max="${max}" step="${step}" value="${block()[key]}" data-field="${key}" data-unit="${suffix}"/>`;
  }
  function toggleField(key, label, note = '') {
    return `<div class="switch-row"><div><label for="field-${key}">${label}</label>${note ? `<p class="muted">${note}</p>` : ''}</div><input class="switch" id="field-${key}" type="checkbox" role="switch" data-field="${key}" ${block()[key] ? 'checked' : ''}/></div>`;
  }
  function colorControls(key) {
    const label = key === 'background' ? 'Cor de fundo' : key === 'titleColor' ? 'Cor do título' : 'Cor do subtítulo';
    const choices = colorLine({
      layout: 'title',
      items: titlePalette(key === 'background' ? 'background' : 'text'),
      value: block()[key],
      inputValue: resolved(key),
      label,
      customLabel: `Cor personalizada ${key === 'background' ? 'do fundo' : key === 'titleColor' ? 'do título' : 'do subtítulo'}`,
      inputAttrs: `data-field="${key}"`,
      swatchAttrs: (item) => `data-color-key="${key}" data-color="${item.color}"`,
      customIcon: icon('plus'),
      selectedIcon: icon('check'),
    });
    return `${choices}<button class="quiet inherit" data-reset-color="${key}">${key === 'background' ? (block()[key] ? 'Remover fundo' : 'Sem fundo próprio') : block()[key] ? 'Usar cor do tema' : 'Usando a cor do tema'}</button>${key === 'background' ? rangeField('bgAlpha', 'Opacidade do fundo', 0, 100, 5, '%') : `<div class="contrast-feedback" data-contrast="${key === 'titleColor' ? 'title' : 'subtitle'}"></div>`}`;
  }
  function selectionValid() {
    return (
      ui.selection &&
      ui.selection.blockId === ui.blockId &&
      ui.selection.end > ui.selection.start &&
      block()[ui.selection.field].slice(ui.selection.start, ui.selection.end) === ui.selection.text
    );
  }
  function emphasisControls() {
    return `<p class="selection-description muted">${selectionValid() ? `Selecionado: “${esc(ui.selection.text)}”` : 'Selecione um trecho do título ou subtítulo na prévia.'}</p><div class="button-row"><button data-mark="bold" ${selectionValid() ? '' : 'disabled'}>Negrito</button><button data-mark="accent" ${selectionValid() ? '' : 'disabled'}>Cor de destaque</button><button data-mark="highlight" ${selectionValid() ? '' : 'disabled'}>Marca-texto</button></div><div class="mini-colors"><label>Cor de destaque<input type="color" data-field="accentColor" value="${block().accentColor}"/></label><label>Cor do marca-texto<input type="color" data-field="highlightColor" value="${block().highlightColor}"/></label></div><button class="quiet" data-action="clear-marks" ${selectionValid() ? '' : 'disabled'}>Remover destaque do trecho</button><div class="contrast-feedback" data-contrast="marks"></div>`;
  }
  function styleControls() {
    const others = store.state.blocks.filter((item) => item.id !== ui.blockId);
    if (!others.some((item) => item.id === ui.source)) ui.source = others[0]?.id || '';
    return `<section class="style-section" aria-labelledby="use-style-heading">
    <h4 id="use-style-heading">Usar neste título</h4>
    <span class="field-label">Estilos salvos</span>
    <div class="saved-styles">${savedStyles.length ? savedStyles.map((item) => `<div><button data-use-style="${esc(item.id)}" title="Usar este estilo no título atual">${esc(item.name)}</button><button class="icon-button" data-delete-style="${esc(item.id)}" aria-label="Excluir estilo ${esc(item.name)}">${icon('close')}</button></div>`).join('') : '<p class="muted">Nenhum estilo salvo ainda.</p>'}</div>
    <label class="field-label style-source-label" for="style-source">Ou copiar a aparência de outro título</label>
    <select id="style-source">${others.map((item) => `<option value="${esc(item.id)}" ${ui.source === item.id ? 'selected' : ''}>Slide ${item.slide} · ${esc(item.title)}</option>`).join('')}</select>
    <button data-action="copy-style" ${others.length ? '' : 'disabled'}>Usar neste título</button>
  </section>
  <section class="style-section subsection" aria-labelledby="save-style-heading">
    <h4 id="save-style-heading">Salvar a aparência atual</h4>
    <label class="field-label" for="style-name">Nome do estilo</label>
    <div class="input-action"><input id="style-name" maxlength="60" placeholder="Ex.: Título de seção" value="${esc(ui.styleName)}"/><button data-action="save-style">Salvar estilo</button></div>
  </section>
  <section class="style-section subsection" aria-labelledby="apply-style-heading">
    <h4 id="apply-style-heading">Aplicar em outros títulos</h4>
    <p class="muted">Escolha quem recebe a aparência deste título. Os textos e seus destaques são preservados.</p>
    <div class="target-list">${others.map((item) => `<label><span><b>Slide ${item.slide}</b> ${esc(item.title)}</span><input class="switch" type="checkbox" role="switch" data-target="${item.id}" ${ui.selectionTargets.has(item.id) ? 'checked' : ''}/></label>`).join('')}</div>
    <button data-action="apply-others" ${ui.selectionTargets.size ? '' : 'disabled'}>Aplicar aos selecionados (${ui.selectionTargets.size})</button>
  </section>`;
  }
  function contentFor(id) {
    const data = block();
    if (id === 'subtitle') return toggleField('showSubtitle', 'Subtítulo visível', 'Ocultar preserva o texto.');
    if (['titleColor', 'subtitleColor', 'background'].includes(id)) return colorControls(id);
    if (id === 'align')
      return `<div class="segments" role="group" aria-label="Alinhamento">${[
        ['left', 'Esquerda'],
        ['center', 'Centro'],
        ['right', 'Direita'],
      ]
        .map(
          ([value, label]) =>
            `<button data-set="align" data-value="${value}" aria-pressed="${data.align === value}">${icon(value)}${label}</button>`,
        )
        .join('')}</div>`;
    if (id === 'gap') return rangeField('gap', 'Distância', 0, 2, 0.1, 'em');
    if (id === 'vertical')
      return `<div class="segments" role="group" aria-label="Posição vertical">${[
        ['start', 'Topo'],
        ['center', 'Meio'],
        ['end', 'Base'],
      ]
        .map(
          ([value, label]) =>
            `<button data-set="vertical" data-value="${value}" aria-pressed="${data.vertical === value}">${label}</button>`,
        )
        .join('')}</div>`;
    if (id === 'padding') return rangeField('padding', 'Respiro nas bordas', 0, 80, 4, 'px');
    if (id === 'typography')
      return `<div class="segments" role="group" aria-label="Estilo de espaçamento">${['Compacto', 'Padrão', 'Arejado'].map((label) => `<button data-spacing="${label}">${label}</button>`).join('')}</div><div class="subsection">${rangeField('lineHeight', 'Entrelinha do título', 1, 1.6, 0.02)}${rangeField('subtitleLineHeight', 'Entrelinha do subtítulo', 1.1, 2, 0.05)}</div>`;
    if (id === 'breaks')
      return `${toggleField('balanced', 'Equilibrar linhas', 'Distribui as palavras sem mudar o texto.')}<p class="line-info muted"></p><div class="button-row"><button data-action="insert-break" ${ui.selection?.field === 'title' ? '' : 'disabled'}>Inserir quebra no cursor</button><button data-action="remove-breaks">Remover quebras manuais</button></div><p class="muted">Você também pode usar Enter diretamente no título.</p>`;
    if (id === 'emphasis') return emphasisControls();
    if (id === 'palettes')
      return `<p class="muted">Combinações derivadas da cor de destaque atual do editor. O contraste base é verificado; destaques de palavras são avaliados à parte.</p><div class="palette-list">${palettesForAccent(
        activeAccent(),
      )
        .map((palette, i) => {
          const test = clone(data);
          applyPalette(test, palette);
          const title = pairFor(test, 'title'),
            sub = pairFor(test, 'subtitle');
          return `<button data-palette="${i}"><span class="palette-sample" style="background:${palette.background};color:${palette.title}">Aa <small style="color:${palette.subtitle}">Aa</small></span><span><strong>${palette.name}</strong><small>Título ${ratioText(title.ratio)} · subtítulo ${ratioText(sub.ratio)}</small></span>${icon('arrow')}</button>`;
        })
        .join('')}</div><p class="muted">Aplicar uma combinação também restaura a opacidade para 100%.</p>`;
    if (id === 'styles') return styleControls();
    if (id === 'opacity') return rangeField('opacity', 'Visibilidade', 30, 100, 5, '%');
    if (id === 'radius') return rangeField('radius', 'Arredondamento', 0, 32, 2, 'px');
    if (id === 'border') return toggleField('border', 'Mostrar contorno');
    if (id === 'description')
      return `<label for="description" class="field-label">Contexto adicional para leitores de tela</label><textarea id="description" rows="3" data-field="description" placeholder="Descreva o que complementa este título…">${esc(data.description)}</textarea>`;
    if (id === 'convert')
      return `<p class="muted">O texto e seus destaques acompanham o novo bloco.</p><div class="button-row">${['Texto', 'Caixa'].map((kind) => `<button data-convert="${kind}" aria-pressed="${(ui.pendingType || data.kind) === kind}">${kind}</button>`).join('')}</div>${ui.pendingType ? `<div class="conversion-confirm"><strong>Converter em ${ui.pendingType.toLowerCase()}?</strong><p class="muted">Confira a aparência na prévia.</p><button data-action="cancel-convert">Voltar</button><button data-action="confirm-convert">Confirmar conversão</button></div>` : `<p class="muted">Tipo atual: ${data.kind}</p>`}${data.kind !== 'Título' ? '<button class="quiet" data-action="restore-title">Voltar a título</button>' : ''}`;
    return '';
  }
  function toolMarkup(tool) {
    return `<section class="tool" data-tool="${tool.id}"><header><h3>${tool.name}</h3><button class="pin-button icon-button" data-pin="${tool.id}" aria-pressed="${pins.includes(tool.id)}" aria-label="${pins.includes(tool.id) ? 'Desafixar' : 'Fixar'} ${tool.name.toLowerCase()} nos ajustes rápidos" title="${pins.includes(tool.id) ? 'Desafixar' : 'Fixar nos ajustes rápidos'}">${icon('pin')}</button></header><div class="tool-content">${contentFor(tool.id)}</div></section>`;
  }

  function searchWords() {
    return normalize(ui.query)
      .split(/\s+/)
      .filter((word) => word && !SEARCH_STOPWORDS.includes(word));
  }
  function renderSearchResults(container, words) {
    const matches = tools.filter((tool) => {
      const terms = normalize(tool.terms + ' ' + tool.name).split(/\s+/);
      return words.every((word) => terms.some((term) => term.startsWith(word)));
    });
    container.innerHTML =
      `<div class="results-heading"><span>${matches.length} opções encontradas</span><button class="quiet" data-action="clear-search">Limpar</button></div>` +
      (matches.length
        ? matches.map(toolMarkup).join('')
        : '<div class="empty"><h3>Nenhuma opção encontrada</h3><p>Tente “cor”, “texto apagado” ou “mais espaço”.</p><button data-action="clear-search">Ver opções</button></div>');
    $('#search-status').textContent = `${matches.length} opções encontradas`;
  }
  function renderQuickPins(container) {
    container.innerHTML =
      (pins.length
        ? pins.map((id) => toolMarkup(tools.find((tool) => tool.id === id))).join('')
        : '<div class="empty"><h3>Seu painel, do seu jeito.</h3><p>Abra Todas as opções e fixe as ferramentas que você mais usa.</p></div>') +
      '<button class="browse-all" data-mode="all">Explorar todas as opções ' +
      icon('arrow') +
      '</button>';
  }
  function groupMarkup(group) {
    const groupTools = tools.filter((tool) => tool.group === group);
    return `<details class="tool-group" data-group="${group}" ${ui.open.has(group) ? 'open' : ''}><summary><span class="group-icon">${icon(groupIcons[group])}</span><span class="group-name">${group}</span><small>${groupTools.length}</small>${icon('arrow')}</summary>${groupTools.map(toolMarkup).join('')}</details>`;
  }
  function setGroupOpen(details, open) {
    if (open) ui.open.add(details.dataset.group);
    else ui.open.delete(details.dataset.group);
  }
  function wireGroupAnimation(details) {
    const summary = $('summary', details);
    let animation = null;
    let expanded = details.open;
    listen(summary, 'click', (event) => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      event.preventDefault();
      const startHeight = details.getBoundingClientRect().height;
      expanded = !expanded;
      animation?.cancel();
      setGroupOpen(details, expanded);
      details.open = true;
      details.classList.toggle('is-closing', !expanded);
      const endHeight = expanded ? details.scrollHeight + 2 : summary.offsetHeight + 2;
      details.style.overflow = 'hidden';
      animation = details.animate([{ height: `${startHeight}px` }, { height: `${endHeight}px` }], {
        duration: GROUP_ANIMATION_MS,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      });
      animation.onfinish = () => {
        animation = null;
        details.open = expanded;
        details.style.overflow = '';
        details.classList.remove('is-closing');
      };
    });
    listen(details, 'toggle', () => {
      if (animation || !details.isConnected) return;
      expanded = details.open;
      setGroupOpen(details, details.open);
    });
  }
  function renderCatalog(container) {
    container.innerHTML =
      `<p class="catalog-note">Use ${icon('pin')} para trazer uma opção aos ajustes rápidos.</p>` +
      [...new Set(tools.map((tool) => tool.group))].map(groupMarkup).join('');
    $$('.tool-group').forEach(wireGroupAnimation);
  }
  function syncPanelChrome() {
    $('#pin-count').textContent = pins.length;
    $$('[data-mode]').forEach((button) => {
      if (button.closest('.panel-tabs'))
        button.setAttribute('aria-pressed', String(button.dataset.mode === ui.mode && !ui.query));
    });
  }
  function renderPanel() {
    const container = $('#panel-content'),
      scroll = container.scrollTop;
    const words = searchWords();
    if (words.length) renderSearchResults(container, words);
    else if (ui.mode === 'quick') renderQuickPins(container);
    else renderCatalog(container);
    container.scrollTop = scroll;
    syncPanelChrome();
    syncSelection();
    scheduleAudit();
  }

  function showMode(mode) {
    ui.mode = mode;
    ui.query = '';
    $('#search').value = '';
    renderPanel();
    $('#panel-content').scrollTop = 0;
  }
  function togglePin(id) {
    pins = pins.includes(id) ? pins.filter((item) => item !== id) : [...pins, id];
    persist('nuwell-title-quick-pins', pins);
    renderPanel();
    announce(pins.includes(id) ? 'Ferramenta fixada nos ajustes rápidos' : 'Ferramenta desafixada');
  }

  function applySavedStyle(id) {
    const saved = savedStyles.find((item) => item.id === id);
    if (saved)
      commit((data) => Object.assign(data, clone(saved.style)), {
        message: `Estilo “${saved.name}” aplicado`,
      });
  }
  function deleteSavedStyle(id) {
    savedStyles = savedStyles.filter((item) => item.id !== id);
    persist('nuwell-title-quick-styles', savedStyles);
    renderPanel();
    announce('Estilo removido da biblioteca');
  }

  function clearSearch() {
    ui.query = '';
    $('#search').value = '';
    renderPanel();
    $('#search').focus();
  }

  function saveStyle() {
    const input = $('#style-name'),
      name = ui.styleName.trim();
    if (!name) {
      input.setCustomValidity('Dê um nome para o estilo.');
      input.reportValidity();
      input.focus();
      return;
    }
    input.setCustomValidity('');
    const existing = savedStyles.find((item) => normalize(item.name) === normalize(name));
    if (!existing && savedStyles.length >= 30) {
      announce('A biblioteca já tem 30 estilos. Remova um para salvar outro.');
      return;
    }
    const saved = {
      id: existing?.id || crypto.randomUUID(),
      name,
      style: styleOf(block()),
    };
    savedStyles = existing
      ? savedStyles.map((item) => (item.id === existing.id ? saved : item))
      : [...savedStyles, saved];
    const persisted = persist('nuwell-title-quick-styles', savedStyles);
    ui.styleName = '';
    renderPanel();
    if (persisted) announce(`Estilo “${name}” salvo neste navegador`);
  }
  function copyStyleFromSource() {
    const source = store.state.blocks.find((item) => item.id === ui.source);
    commit((data) => Object.assign(data, styleOf(source)), {
      message: `Aparência copiada do slide ${source.slide}`,
    });
  }
  function applyStyleToOthers() {
    const count = ui.selectionTargets.size;
    commit(
      (data, doc) => {
        const style = styleOf(data);
        for (const target of doc.blocks) if (ui.selectionTargets.has(target.id)) Object.assign(target, clone(style));
      },
      {
        message: `Aparência aplicada a ${count} ${count === 1 ? 'título' : 'títulos'}. Você pode desfazer.`,
      },
    );
  }

  /* devolve */ return {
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
  };
}
