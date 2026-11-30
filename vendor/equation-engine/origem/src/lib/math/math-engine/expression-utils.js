// Fachada `.js` do módulo tipado (`expression-utils.ts`), que é o DONO único.
// Toda exportação pública precisa estar listada aqui: importar um nome que ficou
// de fora devolve `undefined` em tempo de execução (foi o que aconteceu com
// `BUILTIN_CONSTANT_NAMES`, e `isBuiltinSymbol` estourava em `undefined.has`).
export {
  BUILTIN_CONSTANT_NAMES,
  normalizeInputLine,
  injectImplicitVars,
  inferFreeVariables,
} from './expression-utils.ts';
