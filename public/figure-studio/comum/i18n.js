/* Shared interface language. Document text and editable values stay untouched. */
(() => {
  const STORAGE_KEY = "nuwell:block-studios:locale";
  const catalogs = new Map();
  const locales = new Map([
    ["pt", { code: "pt", label: "Português", htmlLang: "pt-BR" }],
    ["en", { code: "en", label: "English", htmlLang: "en" }],
  ]);
  const listeners = new Set();
  const textRecords = new WeakMap();
  const attributeRecords = new WeakMap();
  let aliases = null;
  let locale = "pt";
  let preferredLocale = "pt";
  let scheduled = false;
  const pt = {
    "page.title": "Blocos no slide real · nuwell",
    "page.name": "nuwell.app · estúdios de blocos",
    "page.notice": "Laboratório de edição de blocos",
    "page.slideOne": "Título, texto e indicadores",
    "page.slideTwo": "Figura, lista, equação e citação",
    "page.slideThree": "Título, tabela, código e caixa",
    "page.slideFour": "Fonte preservada",
    "common.language": "Idioma da interface",
    "common.edit": "Editar",
    "common.editBlock": "Editar bloco",
    "common.editType": "Editar {type}",
    "common.blockContext": "Bloco · {type}",
    "common.close": "Fechar editor",
    "common.search": "Buscar ferramenta…",
    "common.searchLabel": "Buscar ferramenta",
    "common.tools": "Ferramentas",
    "common.toolsLabel": "Ferramentas do bloco",
    "common.toolCount": "{count} ferramentas",
    "common.empty": "Nenhuma ferramenta encontrada.",
    "common.preview": "Prévia",
    "common.previewHint": "Ajuste o conteúdo e acompanhe a prévia.",
    "common.error": "Não foi possível abrir esta ferramenta.",
    "common.errorStatus": "Ferramenta indisponível nesta prévia",
    "common.zoomOut": "Diminuir zoom",
    "common.zoomIn": "Aumentar zoom",
    "common.resetZoom": "Redefinir zoom para 100%",
    "common.fit": "Ajustar",
    "common.restore": "Restaurar original",
    "common.cancel": "Cancelar",
    "common.apply": "Aplicar à prévia",
    "common.local": "Edições locais nesta prévia",
    "common.applied": "{type} · prévia atualizada",
    "common.restored": "Exemplo inicial restaurado",
    "common.content": "Conteúdo",
    "common.appearance": "Aparência",
    "common.transform": "Transformar",
    "common.presentation": "Apresentação",
    "common.data": "Dados",
    "common.visualization": "Visualização",
    "common.destination": "Destino",
    "common.reading": "Leitura",
    "common.type.figura": "Figura",
    "common.type.titulo": "Título",
    "common.type.texto": "Texto",
    "common.type.indicador": "Indicador",
    "common.type.lista": "Lista",
    "common.type.equacao": "Equação",
    "common.type.citacao": "Citação",
    "common.type.codigo": "Código",
    "common.type.tabela": "Tabela",
    "common.type.caixa": "Caixa",
    "common.type.fonte": "Fonte preservada",
  };
  const en = {
    "page.title": "Blocks in the actual slide · nuwell",
    "page.name": "nuwell.app · block studios",
    "page.notice": "Block editing lab",
    "page.slideOne": "Title, text and indicators",
    "page.slideTwo": "Figure, list, equation and quote",
    "page.slideThree": "Title, table, code and box",
    "page.slideFour": "Preserved source",
    "common.language": "Interface language",
    "common.edit": "Edit",
    "common.editBlock": "Edit block",
    "common.editType": "Edit {type}",
    "common.blockContext": "Block · {type}",
    "common.close": "Close editor",
    "common.search": "Search tools…",
    "common.searchLabel": "Search tools",
    "common.tools": "Tools",
    "common.toolsLabel": "Block tools",
    "common.toolCount": "{count} tools",
    "common.empty": "No tools found.",
    "common.preview": "Preview",
    "common.previewHint": "Adjust the content and follow the preview.",
    "common.error": "This tool could not be opened.",
    "common.errorStatus": "Tool unavailable in this preview",
    "common.zoomOut": "Zoom out",
    "common.zoomIn": "Zoom in",
    "common.resetZoom": "Reset zoom to 100%",
    "common.fit": "Fit",
    "common.restore": "Restore original",
    "common.cancel": "Cancel",
    "common.apply": "Apply to preview",
    "common.local": "Local edits in this preview",
    "common.applied": "{type} · preview updated",
    "common.restored": "Initial example restored",
    "common.content": "Content",
    "common.appearance": "Appearance",
    "common.transform": "Transform",
    "common.presentation": "Presentation",
    "common.data": "Data",
    "common.visualization": "Visualization",
    "common.destination": "Destination",
    "common.reading": "Reading",
    "common.type.figura": "Figure",
    "common.type.titulo": "Title",
    "common.type.texto": "Text",
    "common.type.indicador": "Metric",
    "common.type.lista": "List",
    "common.type.equacao": "Equation",
    "common.type.citacao": "Quote",
    "common.type.codigo": "Code",
    "common.type.tabela": "Table",
    "common.type.caixa": "Box",
    "common.type.fonte": "Preserved source",
  };
  function normalizeLocale(value) {
    return String(value || "").trim().toLowerCase().replace("_", "-").split("-")[0];
  }
  function register(code, messages) {
    const name = normalizeLocale(code);
    if (!name || !messages || typeof messages !== "object") return;
    const catalog = catalogs.get(name) || Object.create(null);
    for (const [key, value] of Object.entries(messages)) {
      if (typeof value === "string") catalog[key] = value;
    }
    catalogs.set(name, catalog);
    aliases = null;
    scheduleTranslation();
  }
  function registerLocale(code, metadata = {}) {
    const name = normalizeLocale(code);
    if (!name) return;
    locales.set(name, { code: name, label: metadata.label || name, htmlLang: metadata.htmlLang || name });
    if (name === preferredLocale && locale !== name) setLocale(name);
    else syncLanguagePickers();
  }
  function getLocales() { return [...locales.values()].map((item) => ({ ...item })); }
  function t(key, params = {}, fallback = key) {
    const value = catalogs.get(locale)?.[key] ?? catalogs.get("pt")?.[key] ?? fallback;
    return String(value).replace(/\{([\w.]+)\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match);
  }
  function aliasKey(value) {
    if (!aliases) {
      aliases = new Map();
      for (const catalog of catalogs.values()) {
        for (const [key, message] of Object.entries(catalog)) {
          if (!message.includes("{")) aliases.set(message, key);
          if (!key.includes("{")) aliases.set(key, key);
        }
      }
    }
    return aliases.get(value);
  }
  function excluded(element) {
    if (!element || element.closest("[data-i18n-content], [data-i18n-ignore], [contenteditable], textarea, script, style, code, pre, math")) return true;
    if (element.closest(".studio-open")) return false;
    return Boolean(element.closest(".deck-slide, .generic-preview-content, .block-studio-picture, .sample-paper, .sample-slide, .tbl-table, .eq-expression"));
  }
  function translateText(node) {
    const parent = node.parentElement;
    if (excluded(parent) || parent.closest("[data-i18n]")) return;
    const value = node.nodeValue;
    const original = value.trim();
    if (!original) return;
    let record = textRecords.get(node);
    if (!record || record.output !== value) {
      const key = aliasKey(original);
      if (!key) return;
      record = { key, prefix: value.slice(0, value.indexOf(original)), suffix: value.slice(value.indexOf(original) + original.length), output: value };
      textRecords.set(node, record);
    }
    if (parent.tagName === "OPTION" && !parent.hasAttribute("value")) parent.setAttribute("value", original);
    const output = record.prefix + t(record.key) + record.suffix;
    if (node.nodeValue !== output) node.nodeValue = output;
    record.output = output;
  }
  function translateAttribute(element, attribute) {
    if (excluded(element)) return;
    const value = element.getAttribute(attribute);
    if (value === null && !element.hasAttribute(`data-i18n-${attribute}`)) return;
    const records = attributeRecords.get(element) || {};
    let record = records[attribute];
    if (!record || record.output !== value) {
      const key = element.getAttribute(`data-i18n-${attribute}`) || aliasKey(value);
      if (!key) return;
      record = { key, output: value };
      records[attribute] = record;
      attributeRecords.set(element, records);
    }
    const output = t(record.key);
    if (value !== output) element.setAttribute(attribute, output);
    record.output = output;
  }
  function translate(root = document) {
    if (!root?.querySelectorAll) return;
    const elements = root.nodeType === Node.ELEMENT_NODE ? [root, ...root.querySelectorAll("*")] : [...root.querySelectorAll("*")];
    for (const element of elements) {
      if (excluded(element)) continue;
      if (element.dataset.i18n) {
        const value = t(element.dataset.i18n);
        if (element.textContent !== value) element.textContent = value;
      }
      for (const attribute of ["aria-label", "title", "placeholder"]) translateAttribute(element, attribute);
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) translateText(walker.currentNode);
  }
  function syncLanguagePickers() {
    document.querySelectorAll("[data-studio-language]").forEach((select) => {
      const entries = getLocales();
      const signature = entries.map((entry) => `${entry.code}:${entry.label}`).join("|");
      if (select.dataset.localeSignature !== signature) {
        select.replaceChildren(...entries.map(({ code, label }) => {
          const option = document.createElement("option");
          option.value = code;
          option.textContent = label;
          return option;
        }));
        select.dataset.localeSignature = signature;
      }
      select.value = locale;
      select.setAttribute("aria-label", t("common.language"));
    });
  }
  function scheduleTranslation() {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      translate(document);
      syncLanguagePickers();
    });
  }
  function setLocale(value) {
    const next = normalizeLocale(value);
    if (!locales.has(next)) return false;
    const changed = next !== locale;
    locale = next;
    preferredLocale = next;
    document.documentElement.lang = locales.get(locale).htmlLang;
    try { localStorage.setItem(STORAGE_KEY, locale); } catch { /* browser storage is optional */ }
    document.title = t("page.title");
    if (changed) for (const listener of [...listeners]) {
      try { listener(locale); } catch (error) { console.error("Language refresh failed", error); }
    }
    translate(document);
    syncLanguagePickers();
    return true;
  }
  function onChange(callback) {
    if (typeof callback !== "function") return () => {};
    listeners.add(callback);
    return () => listeners.delete(callback);
  }
  register("pt", pt);
  register("en", en);
  try { locale = normalizeLocale(new URLSearchParams(location.search).get("lang") || localStorage.getItem(STORAGE_KEY)) || "pt"; } catch { locale = "pt"; }
  preferredLocale = locale;
  if (!locales.has(locale)) locale = "pt";
  window.NuwellI18n = Object.freeze({ t, register, getLocale: () => locale, setLocale, onChange, translate, registerLocale, getLocales });
  document.addEventListener("change", (event) => {
    if (event.target.matches?.("[data-studio-language]")) setLocale(event.target.value);
  });
  function initialize() {
    const preferred = preferredLocale;
    setLocale(locale);
    preferredLocale = preferred;
    new MutationObserver((records) => {
      if (records.some((record) => record.type !== "attributes" || record.attributeName !== "lang")) scheduleTranslation();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, { once: true });
  else initialize();
})();
