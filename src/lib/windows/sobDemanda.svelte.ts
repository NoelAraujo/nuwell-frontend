/**
 * Um componente carregado SOB DEMANDA: o `import()` só acontece no primeiro
 * `pedir()`, e o `componente` (reativo) aparece quando o módulo chega. Falha de
 * download não fica guardada: o próximo `pedir()` tenta de novo.
 *
 * Para as janelas que reabrem sozinhas depois do F5 (`lib/windows`), passe o id:
 * se a sessão diz que ela estava aberta, o carregamento começa na hora — senão a
 * janela não reabriria até alguém clicar no botão dela.
 */
import { janelaEstavaAberta } from './janelas.svelte';

export class SobDemanda<T> {
  componente = $state<T | null>(null);
  #carregar: () => Promise<{ default: T }>;
  #promessa: Promise<T> | null = null;

  constructor(carregar: () => Promise<{ default: T }>, idDaJanela?: string) {
    this.#carregar = carregar;
    if (idDaJanela && janelaEstavaAberta(idDaJanela))
      this.pedir().catch(() => {
        /* o botão tenta de novo */
      });
  }

  pedir(): Promise<T> {
    this.#promessa ??= this.#carregar()
      .then((modulo) => (this.componente = modulo.default))
      .catch((erro: unknown) => {
        this.#promessa = null;
        throw erro;
      });
    return this.#promessa;
  }
}
