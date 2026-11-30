import type { EventoAnalytics } from './analytics';

export interface OpcoesRegistro {
  /** Nome do arquivo; o formato é reduzido dentro do chunk de analytics. */
  arquivo?: string;
}

let modulo: Promise<typeof import('./analytics')> | null = null;

/**
 * Dispara um evento sem carregar o módulo de analytics no bundle inicial.
 * A importação é dinâmica e qualquer falha (inclusive chunk indisponível) é
 * silenciosa: métrica nunca quebra a ação do usuário.
 */
export function registrarEvento(evento: EventoAnalytics, opcoes: OpcoesRegistro = {}): void {
  try {
    modulo ??= import('./analytics');
    void modulo
      .then(({ classificarFormato, track }) => {
        if (opcoes.arquivo) track(evento, { format: classificarFormato(opcoes.arquivo) });
        else track(evento);
      })
      .catch(() => {});
  } catch {
    // Métrica nunca pode quebrar a aplicação.
  }
}
