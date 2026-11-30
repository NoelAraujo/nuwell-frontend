// Hook dos testes Node para os módulos de `src/` que dependem do Vite/Svelte.
// Não é um teste: quem precisa dele importa este arquivo ANTES de importar
// dinamicamente o módulo de `src/` (imports estáticos são resolvidos cedo demais).
//
// 1. imports relativos sem extensão passam a tentar `.ts`, como o Vite resolve;
// 2. `modoArmazenamento.svelte.ts` vira um stub em modo servidor: o arquivo usa
//    runes (`$state`) e `import.meta.env`, que só o compilador do Svelte entende.
import { registerHooks } from 'node:module';

const MODO_ARMAZENAMENTO_EM_MODO_SERVIDOR = `
const estado = {
  modo: 'servidor',
  persistente: null,
  usoBytes: null,
  cotaBytes: null,
  get ehServidor() { return true; },
  get ehNavegador() { return false; },
  definirModo() {},
  async garantirPersistencia() {},
  async atualizarCota() {},
};
export const modoArmazenamento = estado;
export default estado;
`;

registerHooks({
  resolve(especificador, contexto, proximo) {
    try {
      return proximo(especificador, contexto);
    } catch (erro) {
      // `./bancoNavegador` e `./modoArmazenamento.svelte` são válidos no Vite, não no Node.
      if (especificador.startsWith('.') && !especificador.endsWith('.ts')) {
        try {
          return proximo(`${especificador}.ts`, contexto);
        } catch {
          // Mantém o erro original, que descreve o import realmente usado.
        }
      }
      throw erro;
    }
  },
  load(url, contexto, proximo) {
    if (url.endsWith('/modoArmazenamento.svelte.ts')) {
      return { format: 'module', source: MODO_ARMAZENAMENTO_EM_MODO_SERVIDOR, shortCircuit: true };
    }
    return proximo(url, contexto);
  },
});
