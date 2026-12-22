import { itemOf, valuesOf } from './catalog/registro.js';

// Só grandezas contínuas passam por valores intermediários.
function entre(def, key, de, para, t) {
  if (t === 1 || typeof para !== 'number') return t < 0.5 ? de : para;
  const valor = de + (para - de) * t;
  return def.params.find((p) => p.key === key)?.step === 1 ? Math.round(valor) : valor;
}
/** Leva os parâmetros das peças aos da etapa. Devolve avancar(t), t de 0 a 1; `refazer(id)` redesenha a peça. */
function transicaoDeParametros(objetos, etapa, refazer) {
  const mudancas = [];
  for (const o of objetos) {
    const para = itemOf(o) && etapa.params?.[o.id];
    if (!para) continue;
    const de = valuesOf(o);
    if (Object.keys(para).some((key) => para[key] !== de[key])) mudancas.push([o, de, para]);
  }
  return (t) => {
    for (const [o, de, para] of mudancas) {
      o.params = { ...de };
      for (const key in para) o.params[key] = entre(itemOf(o), key, de[key], para[key], t);
      refazer(o.id);
    }
  };
}

export { transicaoDeParametros };
