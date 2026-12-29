import type { HLJSApi, LanguageFn } from 'highlight.js';

const MAX_HIGHLIGHT_CACHE = 120;
const highlightCache = new Map<string, string>();
/** Grafias que aparecem em `language-*` e não são o nome canônico do highlight.js. */
const LANGUAGE_ALIASES: Readonly<Record<string, string>> = {
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  htm: 'html',
  js: 'javascript',
  jsx: 'javascript',
  md: 'markdown',
  rb: 'ruby',
  rs: 'rust',
  sh: 'bash',
  shell: 'bash',
  tex: 'latex',
  text: 'plaintext',
  txt: 'plaintext',
  ts: 'typescript',
  tsx: 'typescript',
  yml: 'yaml',
};
let corePromise: Promise<HLJSApi> | null = null;
let allLanguagesPromise: Promise<HLJSApi> | null = null;
const languagePromises = new Map<string, Promise<void>>();
const pendingHighlights = new Set<Promise<string>>();

const LANGUAGE_LOADERS: Record<string, () => Promise<{ default: LanguageFn }>> = {
  bash: () => import('highlight.js/lib/languages/bash'),
  c: () => import('highlight.js/lib/languages/c'),
  cpp: () => import('highlight.js/lib/languages/cpp'),
  css: () => import('highlight.js/lib/languages/css'),
  go: () => import('highlight.js/lib/languages/go'),
  ini: () => import('highlight.js/lib/languages/ini'),
  java: () => import('highlight.js/lib/languages/java'),
  javascript: () => import('highlight.js/lib/languages/javascript'),
  json: () => import('highlight.js/lib/languages/json'),
  julia: () => import('highlight.js/lib/languages/julia'),
  latex: () => import('highlight.js/lib/languages/latex'),
  markdown: () => import('highlight.js/lib/languages/markdown'),
  plaintext: () => import('highlight.js/lib/languages/plaintext'),
  python: () => import('highlight.js/lib/languages/python'),
  r: () => import('highlight.js/lib/languages/r'),
  ruby: () => import('highlight.js/lib/languages/ruby'),
  rust: () => import('highlight.js/lib/languages/rust'),
  sql: () => import('highlight.js/lib/languages/sql'),
  typescript: () => import('highlight.js/lib/languages/typescript'),
  xml: () => import('highlight.js/lib/languages/xml'),
  yaml: () => import('highlight.js/lib/languages/yaml'),
};

const DERIVED_LANGUAGES: Record<string, { base: string; aliases?: string[] }> = {
  csv: { base: 'plaintext' },
  bibtex: { base: 'latex' },
  html: { base: 'xml', aliases: ['htm'] },
  toml: { base: 'ini' },
  javascript: { base: 'javascript', aliases: ['js', 'jsx'] },
  typescript: { base: 'typescript', aliases: ['ts', 'tsx'] },
  bash: { base: 'bash', aliases: ['sh', 'shell'] },
  plaintext: { base: 'plaintext', aliases: ['text', 'txt'] },
};

function registerLanguage(hljs: HLJSApi, name: string, language: LanguageFn) {
  if (!hljs.getLanguage(name)) hljs.registerLanguage(name, language);
}

function registerAliases(hljs: HLJSApi, aliases: string[], languageName: string) {
  if (typeof hljs.registerAliases === 'function') hljs.registerAliases(aliases, { languageName });
}

export function normalizeHighlightLanguage(language: string | null | undefined) {
  const normalized = String(language || '')
    .trim()
    .toLowerCase()
    .replace(/^language-/, '')
    .replace(/^lang-/, '');
  return LANGUAGE_ALIASES[normalized] || normalized || 'plaintext';
}

function loadCore(): Promise<HLJSApi> {
  corePromise ??= import('highlight.js/lib/core')
    .then(({ default: hljs }) => hljs)
    .catch((err) => {
      corePromise = null;
      throw err;
    });
  return corePromise;
}

async function ensureLanguageLoaded(hljs: HLJSApi, language: string): Promise<boolean> {
  if (hljs.getLanguage(language)) return true;
  const derived = DERIVED_LANGUAGES[language];
  const baseName = derived?.base ?? language;
  const loader = LANGUAGE_LOADERS[baseName];
  if (!loader) return false;

  let pending = languagePromises.get(language);
  if (!pending) {
    pending = loader()
      .then(({ default: grammar }) => {
        registerLanguage(hljs, baseName, grammar);
        if (derived && language !== baseName) registerLanguage(hljs, language, grammar);
        if (derived?.aliases) registerAliases(hljs, derived.aliases, language);
      })
      .catch((err) => {
        languagePromises.delete(language);
        throw err;
      });
    languagePromises.set(language, pending);
  }
  await pending;
  return Boolean(hljs.getLanguage(language));
}

export async function loadHighlighter() {
  if (!allLanguagesPromise) {
    allLanguagesPromise = loadCore()
      .then(async (hljs) => {
        await Promise.all([
          ...Object.keys(LANGUAGE_LOADERS).map((name) => ensureLanguageLoaded(hljs, name)),
          ...Object.keys(DERIVED_LANGUAGES).map((name) => ensureLanguageLoaded(hljs, name)),
        ]);
        return hljs;
      })
      .catch((err) => {
        allLanguagesPromise = null;
        throw err;
      });
  }
  return allLanguagesPromise;
}

function chaveDeCache(language: string, code: string): string {
  return `${language}\n${code}`;
}

function lerDoCache(chave: string): string | null {
  const cached = highlightCache.get(chave);
  if (cached === undefined) return null;
  // Reinserir move a entrada para o fim; `cacheHighlight` descarta a mais antiga.
  highlightCache.delete(chave);
  highlightCache.set(chave, cached);
  return cached;
}

function cacheHighlight(key: string, html: string) {
  highlightCache.delete(key);
  highlightCache.set(key, html);
  if (highlightCache.size > MAX_HIGHLIGHT_CACHE) {
    const maisAntiga = highlightCache.keys().next().value;
    if (maisAntiga !== undefined) highlightCache.delete(maisAntiga);
  }
}

export function getCachedHighlightedCode(code: string, language: string | null | undefined): string | null {
  return lerDoCache(chaveDeCache(normalizeHighlightLanguage(language), code));
}

export function highlightCodeToHtml(code: string, language: string | null | undefined): Promise<string> {
  const normalizedLanguage = normalizeHighlightLanguage(language);
  const key = chaveDeCache(normalizedLanguage, code);
  const cached = lerDoCache(key);
  if (cached !== null) return Promise.resolve(cached);

  const promessa = (async () => {
    const hljs = await loadCore();
    const hasGrammar = await ensureLanguageLoaded(hljs, normalizedLanguage);
    let html: string;
    if (hasGrammar) {
      html = hljs.highlight(code, { language: normalizedLanguage, ignoreIllegals: true }).value;
    } else {
      const full = await loadHighlighter();
      html = full.highlightAuto(code).value;
    }
    cacheHighlight(key, html);
    return html;
  })();

  pendingHighlights.add(promessa);
  promessa.then(
    () => pendingHighlights.delete(promessa),
    () => pendingHighlights.delete(promessa),
  );
  return promessa;
}

export async function aguardarRealcesCodigoPendentes(): Promise<void> {
  while (pendingHighlights.size > 0) {
    await Promise.allSettled([...pendingHighlights]);
  }
}

export function escapeCodeHtml(code: string) {
  return code
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}
