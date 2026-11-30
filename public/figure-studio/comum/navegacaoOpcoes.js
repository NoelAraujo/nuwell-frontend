import { detalheFerramenta } from "./catalogoFerramentas.js";
import { iconeFerramenta } from "./iconesFerramentas.js";

const strings = {
  pt: { category: "Categoria", all: "Todas as categorias", back: "Voltar às opções", count: "{count} opções", results: "{count} resultados", empty: "Nenhuma opção encontrada.", clear: "Limpar busca", open: "Abrir {name}" },
  en: { category: "Category", all: "All categories", back: "Back to options", count: "{count} options", results: "{count} results", empty: "No matching options.", clear: "Clear search", open: "Open {name}" },
};
for (const [locale, messages] of Object.entries(strings)) {
  window.NuwellI18n?.register(locale, Object.fromEntries(Object.entries(messages).map(([key, value]) => ["optionsNav." + key, value])));
}
const registeredDescriptions = new Set();
const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const normalize = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const arrow = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
const fallbackIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M10 15v6"/></svg>';

/** Keeps the original controls and event handlers; replaces only catalogue navigation. */
export function melhorarNavegacaoOpcoes({ root, type, getMode, getQuery, getLocale, onActivate, scrollRoot = root, initialSelected = "" }) {
  let selected = initialSelected, category = "all", lastQuery = "", overviewScroll = 0;
  let destroyed = false, scheduled = false, generated = null, moved = null, focusAfter = null;
  const hidden = new Map();
  const previous = new Map();
  const locale = () => getLocale?.() || window.NuwellI18n?.getLocale() || "pt";
  const tr = (key, params = {}) => {
    const fallback = strings[locale().startsWith("en") ? "en" : "pt"][key] || key;
    return window.NuwellI18n?.t("optionsNav." + key, params, fallback) || fallback.replace(/\{(\w+)\}/g, (_, name) => params[name] ?? "");
  };
  function restore() {
    if (moved) {
      moved.heading?.remove();
      if (moved.marker.parentNode && root.contains(moved.marker)) moved.marker.replaceWith(moved.section);
      if (moved.body) moved.body.hidden = moved.bodyHidden;
      moved = null;
    }
    generated?.remove();
    generated = null;
    for (const [node, wasHidden] of hidden) if (root.contains(node)) node.hidden = wasHidden;
    hidden.clear();
  }
  function readTools() {
    const found = new Map();
    for (const section of root.querySelectorAll(".tool")) {
      const button = section.querySelector("[data-module-tool], [data-figure-tool]");
      const id = section.dataset.tool || section.dataset.activeTool || button?.dataset.moduleTool || button?.dataset.figureTool;
      if (!id || found.has(id)) continue;
      const header = section.querySelector(":scope > header");
      const name = header?.querySelector("h3")?.textContent?.trim() ||
        header?.querySelector(".studio-tool-toggle > span, .block-studio-tool-option > span")?.textContent?.trim() || id;
      const group = section.closest("[data-host-group], [data-group]");
      const known = previous.get(id);
      const groupId = group?.dataset.hostGroup || group?.dataset.group || known?.groupId || "all";
      const groupName = group?.querySelector(":scope > summary .group-name")?.textContent?.trim() || known?.groupName || tr("all");
      // Ícone da ferramenta: ignora botões utilitários (pin, fechar) que só têm SVG auxiliar.
      const headerIcon = header
        ? [...header.querySelectorAll("svg")].find(
            (svg) => !svg.closest(".pin-button, .icon-button, .block-studio-close"),
          )
        : null;
      const svg = headerIcon || group?.querySelector(":scope > summary .group-icon svg");
      const meta = detalheFerramenta(type, id, locale());
      const descriptionKey = "optionsTool." + type + "." + id;
      if (!registeredDescriptions.has(descriptionKey)) {
        registeredDescriptions.add(descriptionKey);
        for (const language of ["pt", "en"]) {
          const description = detalheFerramenta(type, id, language).description;
          if (description) window.NuwellI18n?.register(language, { [descriptionKey]: description });
        }
      }
      const description = window.NuwellI18n?.t(descriptionKey, {}, meta.description) || meta.description;
      const tool = { id, name, groupId, groupName, section, description, terms: meta.terms, icon: svg?.outerHTML || known?.icon || iconeFerramenta(id) };
      previous.set(id, { groupId, groupName, icon: tool.icon });
      found.set(id, tool);
    }
    return [...found.values()];
  }
  function row(tool) {
    return '<button type="button" class="studio-options-row" data-options-open="' + escape(tool.id) + '" aria-label="' + escape(tr("open", { name: tool.name })) + '"><span class="studio-options-icon">' + tool.icon + '</span><span class="studio-options-copy"><span class="studio-options-name">' + escape(tool.name) + '</span>' + (tool.description ? '<span class="studio-options-description">' + escape(tool.description) + "</span>" : "") + '</span><span class="studio-options-arrow">' + arrow + "</span></button>";
  }
  function render() {
    if (destroyed || !root.isConnected) return;
    const focused = root.contains(document.activeElement) ? document.activeElement : null;
    const textSelection = focused && Number.isInteger(focused.selectionStart)
      ? [focused.selectionStart, focused.selectionEnd, focused.selectionDirection]
      : null;
    const mathSelection = focused?.tagName === "MATH-FIELD" && focused.selection?.ranges
      ? { ranges: focused.selection.ranges.map((range) => [...range]), direction: focused.selection.direction }
      : null;
    const restoreFocus = () => {
      if (!focused?.isConnected || !root.contains(focused)) return;
      focused.focus({ preventScroll: true });
      if (textSelection) focused.setSelectionRange(...textSelection);
      if (mathSelection) focused.selection = mathSelection;
    };
    observer.disconnect();
    restore();
    const query = String(getQuery?.() || "").trim();
    const allMode = getMode?.() === "all" || Boolean(query);
    if (!allMode) { selected = ""; lastQuery = query; restoreFocus(); observe(); return; }
    if (query !== lastQuery) { selected = ""; category = "all"; overviewScroll = 0; lastQuery = query; }
    const tools = readTools();
    const groups = new Map(tools.map((tool) => [tool.groupId, tool.groupName]));
    if (category !== "all" && !groups.has(category)) category = "all";
    for (const child of [...root.children]) { hidden.set(child, child.hidden); child.hidden = true; }
    generated = document.createElement("div");
    generated.className = "studio-options-browser";
    generated.dataset.optionsGenerated = "";
    root.append(generated);
    const current = tools.find((tool) => tool.id === selected);
    if (current) {
      generated.innerHTML = '<div class="studio-options-backbar"><button type="button" data-options-back>' + arrow + '<span>' + escape(tr("back")) + '</span></button><span class="studio-options-context">' + escape(current.groupName) + '</span></div><div class="studio-options-detail"></div>';
      const marker = document.createComment("original-tool-location");
      current.section.before(marker);
      const body = current.section.querySelector(":scope > .tool-content");
      moved = { section: current.section, marker, body, bodyHidden: body?.hidden };
      current.section.hidden = false;
      if (body) body.hidden = false;
      const header = current.section.querySelector(":scope > header");
      if (header && !header.querySelector("h3")) {
        const heading = document.createElement("h3");
        heading.textContent = current.name;
        header.prepend(heading);
        moved.heading = heading;
      }
      generated.querySelector(".studio-options-detail").append(current.section);
      scrollRoot.scrollTop = 0;
    } else {
      selected = "";
      const words = normalize(query).split(/\s+/).filter(Boolean);
      const visible = tools.filter((tool) => (category === "all" || tool.groupId === category) && words.every((word) => normalize(tool.name + " " + tool.groupName + " " + tool.description + " " + tool.terms).includes(word)));
      const choices = '<option value="all">' + escape(tr("all")) + "</option>" + [...groups].map(([id, name]) => '<option value="' + escape(id) + '"' + (category === id ? " selected" : "") + ">" + escape(name) + "</option>").join("");
      generated.innerHTML = '<div class="studio-options-filter"><label><span>' + escape(tr("category")) + '</span><select data-options-category>' + choices + '</select></label><span class="studio-options-count" role="status">' + escape(tr(query ? "results" : "count", { count: visible.length })) + "</span></div>";
      for (const [id, name] of groups) {
        const members = visible.filter((tool) => tool.groupId === id);
        if (!members.length) continue;
        const section = document.createElement("section");
        section.className = "studio-options-group";
        section.innerHTML = '<header><h3>' + escape(name) + '</h3><span>' + members.length + "</span></header>" + members.map(row).join("");
        generated.append(section);
      }
      if (!visible.length) {
        const empty = document.createElement("div");
        empty.className = "studio-options-empty";
        empty.innerHTML = "<p>" + escape(tr("empty")) + "</p>" + (query ? '<button type="button" data-options-clear>' + escape(tr("clear")) + "</button>" : "");
        generated.append(empty);
      }
      scrollRoot.scrollTop = overviewScroll;
    }
    if (focusAfter === "detail") generated.querySelector("[data-options-back]")?.focus({ preventScroll: true });
    else if (focusAfter) {
      const row = [...generated.querySelectorAll("[data-options-open]")].find((node) => node.dataset.optionsOpen === focusAfter);
      row?.focus({ preventScroll: true });
    } else restoreFocus();
    focusAfter = null;
    observe();
  }
  function schedule() {
    if (scheduled || destroyed) return;
    scheduled = true;
    queueMicrotask(() => { scheduled = false; render(); });
  }
  const observer = new MutationObserver((records) => {
    if (records.some((record) => record.target === root || !record.target.closest?.("[data-options-generated]"))) schedule();
  });
  function observe() { if (!destroyed) observer.observe(root, { childList: true, subtree: true }); }
  function click(event) {
    const target = event.target.closest("[data-options-open], [data-options-back], [data-options-clear]");
    if (!target || !generated?.contains(target)) return;
    event.preventDefault();
    event.stopPropagation();
    if (target.hasAttribute("data-options-open")) {
      overviewScroll = scrollRoot.scrollTop;
      selected = target.dataset.optionsOpen;
      focusAfter = "detail";
      const section = readTools().find((tool) => tool.id === selected)?.section;
      onActivate?.(selected, section);
      schedule();
    } else if (target.hasAttribute("data-options-back")) {
      focusAfter = selected;
      selected = "";
      render();
    } else {
      const field = root.closest(".settings-panel")?.querySelector('input[type="search"]');
      if (field) { field.value = ""; field.dispatchEvent(new Event("input", { bubbles: true })); field.focus(); }
      selected = ""; category = "all"; schedule();
    }
  }
  function change(event) {
    if (!event.target.matches("[data-options-category]")) return;
    event.stopPropagation();
    category = event.target.value; selected = ""; overviewScroll = 0;
    render();
    generated.querySelector("[data-options-category]")?.focus({ preventScroll: true });
  }
  root.addEventListener("click", click);
  root.addEventListener("change", change);
  render();
  return {
    showOverview(id = selected) { selected = ""; focusAfter = id || null; render(); },
    refresh: schedule,
    refreshNow: render,
    destroy() { destroyed = true; observer.disconnect(); root.removeEventListener("click", click); root.removeEventListener("change", change); restore(); previous.clear(); },
  };
}
