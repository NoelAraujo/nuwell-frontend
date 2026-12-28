import { SobDemanda } from '../windows/sobDemanda.svelte';

/** Shared loader so block creation can warm the studio before its first open. */
export const blockStudioDialogLoader = new SobDemanda(() => import('./BlockStudioDialog.svelte'));

/** Start loading the studio in the background; opening it later reuses this import. */
export function preaquecerEstudioDeBloco() {
  void blockStudioDialogLoader.pedir().catch(() => {
    // The normal open path reports the error and retries if this preload fails.
  });
}
