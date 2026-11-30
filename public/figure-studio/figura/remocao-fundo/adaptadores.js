// Infraestrutura local para o runtime de remoção de fundo do frontend antigo.
const containers = new Map();
const commits = new WeakMap();
export const EDITOR_COMMON_TEXTS = {
  pt: {
    cancel: "Cancelar",
    reset: "Redefinir",
    apply: "Aplicar",
    restoreOriginal: "Restaurar original",
  },
  en: {
    cancel: "Cancel",
    reset: "Reset",
    apply: "Apply",
    restoreOriginal: "Restore original",
  },
};
export function resolveEditorLanguage(element) {
  const locale =
    window.NuwellI18n?.getLocale() ||
    element?.dataset.lang ||
    document.documentElement.lang;
  return locale?.startsWith("en") ? "en" : "pt";
}
function mountRoot() {
  return document.fullscreenElement instanceof HTMLElement
    ? document.fullscreenElement
    : document.body;
}
export function ensureContainer(id, dialogClass = "block-studio--background") {
  if (containers.has(id)) {
    moveContainerToRoot(id);
    return containers.get(id).container;
  }
  const dialog = document.createElement("dialog");
  dialog.className = dialogClass;
  const container = document.createElement("div");
  container.id = id;
  dialog.append(container);
  const record = {
    dialog,
    container,
    onClose: null,
    returnFocus: null,
    ignoreClose: 0,
  };
  containers.set(id, record);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    record.onClose?.();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    record.onClose?.();
  });
  dialog.addEventListener("close", () => {
    if (record.ignoreClose) {
      record.ignoreClose--;
      return;
    }
    const callback = record.onClose;
    record.onClose = null;
    callback?.();
  });
  mountRoot().append(dialog);
  return container;
}
export function ensureInlineContainer(id, parent) {
  const existing = containers.get(id);
  if (existing?.inline) {
    existing.inlineTarget = parent;
    if (existing.container.parentElement !== parent) parent.append(existing.container);
    return existing.container;
  }
  const container = document.createElement("div");
  container.id = id;
  container.hidden = true;
  const record = {
    dialog: null,
    container,
    inline: true,
    inlineTarget: parent,
    onClose: null,
    returnFocus: null,
    ignoreClose: 0,
  };
  containers.set(id, record);
  parent.append(container);
  return container;
}
export function moveContainerToRoot(id) {
  const record = containers.get(id);
  const root = mountRoot();
  if (!record || record.dialog.parentElement === root) return;
  const wasOpen = record.dialog.open;
  if (wasOpen) {
    record.ignoreClose++;
    record.dialog.close();
  }
  root.append(record.dialog);
  if (wasOpen) record.dialog.showModal();
}
export function showEditorContainer(id, onClose, options = {}) {
  const record = containers.get(id);
  if (!record) throw new Error(`Missing editor container: ${id}`);
  record.onClose = onClose;
  record.returnFocus = document.activeElement;
  const language = resolveEditorLanguage(record.container);
  const defaultTitle =
    options.title?.[language] ||
    (language === "en" ? "Remove background" : "Remover fundo");
  const label = window.NuwellI18n?.t(
    options.titleKey || "backgroundRemoval.title",
    {},
    defaultTitle,
  ) || defaultTitle;
  if (record.inline) {
    record.container.hidden = false;
    record.container.setAttribute("aria-label", label);
    record.inlineTarget.classList.add("is-annotating");
    record.inlineTarget.closest(".block-studio--figure")?.classList.add("is-annotating");
  } else {
    record.dialog.setAttribute("aria-label", label);
    if (!record.dialog.open) record.dialog.showModal();
  }
  const focusSelector = options.focusSelector || '[data-rbg="close"], [data-pcp="close"], [data-ann="close"]';
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (record.inline || record.dialog.open)
        record.container
          .querySelector(focusSelector)
          ?.focus({ preventScroll: true });
    }),
  );
}
export function closeEditorContainer(
  id,
  fallbackSelector = ".block-studio--figure[open] [data-figure-background-editor], .block-studio--figure[open] [data-figure-perspective-editor], .block-studio--figure[open] [data-figure-annotate-editor]",
) {
  const record = containers.get(id);
  if (!record) return;
  record.onClose = null;
  if (record.inline) {
    record.inlineTarget.classList.remove("is-annotating");
    record.inlineTarget.closest(".block-studio--figure")?.classList.remove("is-annotating");
    record.container.remove();
    containers.delete(id);
  } else if (record.dialog.open) record.dialog.close();
  const focus = record.returnFocus;
  record.returnFocus = null;
  if (focus?.isConnected) focus.focus({ preventScroll: true });
  else
    document
      .querySelector(fallbackSelector)
      ?.focus({ preventScroll: true });
}
export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error("Não foi possível carregar os pixels da imagem."));
    image.src = src;
  });
}
export function writeEditCommit(target, { kind }, originalSrc) {
  const previous = commits.get(target) || {};
  if (!(kind in previous)) previous[kind] = originalSrc;
  commits.set(target, previous);
}
export function readEditOriginal(target, kind) {
  return commits.get(target)?.[kind] || null;
}
export function hasEditCommit(target, kind) {
  return Boolean(commits.get(target)?.[kind]);
}
export function addBreadcrumb() {}
export function captureError(error, context) {
  console.error("[background]", context?.scope || "", error);
}
export function traceFallback(scope, error) {
  console.info("[background] CPU fallback", scope, error?.message || "");
}
