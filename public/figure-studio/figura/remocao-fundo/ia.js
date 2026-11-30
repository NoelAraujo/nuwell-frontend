const VERSION = "1.7.0";
const DEFAULT_PUBLIC_PATH = `https://staticimgly.com/@imgly/background-removal-data/${VERSION}/dist/`;
const MODEL_CACHE = `imgly-background-removal-${VERSION}`;
let modulePromise;
let cacheScope;

function loadModule() {
  if (!modulePromise) {
    modulePromise = import("./vendor/background-removal.mjs").catch((error) => {
      modulePromise = undefined;
      throw error;
    });
  }
  return modulePromise;
}

function configWithDefaults(config = {}) {
  const supportsWebGPU =
    typeof navigator !== "undefined" && typeof navigator.gpu !== "undefined";
  return {
    model: "isnet_fp16",
    device: supportsWebGPU ? "gpu" : "cpu",
    output: { format: "image/png" },
    publicPath: DEFAULT_PUBLIC_PATH,
    ...config,
    output: { format: "image/png", ...config.output },
  };
}

function cacheableUrl(input, prefix) {
  const url = input instanceof Request ? input.url : String(input);
  return url.startsWith(prefix);
}

async function withPersistentAssetCache(config, run) {
  if (
    typeof window === "undefined" ||
    !window.caches ||
    typeof window.fetch !== "function"
  ) {
    return run();
  }

  const prefix = new URL(config.publicPath).href;
  if (!cacheScope) {
    const originalFetch = window.fetch;
    let wrappedFetch;
    let cachePromise;
    let users = 0;
    wrappedFetch = async (input, init) => {
      if (
        (init?.method && init.method.toUpperCase() !== "GET") ||
        (input instanceof Request && input.method !== "GET") ||
        !cacheableUrl(input, prefix)
      ) {
        return originalFetch.call(window, input, init);
      }

      const url = input instanceof Request ? input.url : String(input);
      try {
        cachePromise ??= window.caches.open(MODEL_CACHE);
        const cache = await cachePromise;
        const cached = await cache.match(url);
        if (cached) return cached;
      } catch {
        return originalFetch.call(window, input, init);
      }
      const response = await originalFetch.call(window, input, init);
      if (response.ok && response.type !== "opaque") {
        try {
          const cache = await cachePromise;
          await cache.put(url, response.clone());
        } catch {
          // Storage quota and private browsing must not block AI inference.
        }
      }
      return response;
    };
    cacheScope = {
      acquire() {
        users += 1;
        if (users === 1) {
          window.fetch = wrappedFetch;
        }
      },
      release() {
        users -= 1;
        if (users === 0) {
          if (window.fetch === wrappedFetch) window.fetch = originalFetch;
          cacheScope = undefined;
        }
      },
    };
  }

  const scope = cacheScope;
  scope.acquire();
  try {
    return await run();
  } finally {
    scope.release();
  }
}

/** Warm the model and runtime; call only when the user asks for AI removal. */
export async function preload(config) {
  const normalized = configWithDefaults(config);
  const module = await loadModule();
  return withPersistentAssetCache(normalized, () => module.preload(normalized));
}

/** Remove a source image's background and return a transparent PNG Blob. */
export async function removeBackground(source, config) {
  const normalized = configWithDefaults(config);
  const module = await loadModule();
  return withPersistentAssetCache(normalized, () =>
    module.removeBackground(source, normalized),
  );
}
