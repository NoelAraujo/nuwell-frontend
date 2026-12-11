/// <reference types="svelte" />
/// <reference types="vite/client" />

/** Versão do `package.json`, injetada no build pelo Vite. */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_BACKEND_ENABLED?: string;
  readonly VITE_COLAB?: string;
}

declare module 'virtual:nuwell-player-3d' {
  const codigo: string;
  export default codigo;
}
