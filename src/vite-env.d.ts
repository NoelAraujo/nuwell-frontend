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
  type Entrada = 'objeto3d' | 'motor' | import('./lib/cenas3d/tipos').IdDisciplina;
  const pacote: {
    inicioObjeto: string;
    inicioCena: string;
    css: string;
    arquivos: Record<string, string>;
    /** Arquivos de que cada entrada precisa, inclusive ela mesma. */
    dependencias: Record<Entrada, string[]>;
  };
  export default pacote;
}
